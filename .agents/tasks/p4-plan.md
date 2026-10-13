# P4 实施计划：角色与镜头精修

本文是 P4 唯一的施工依据。工作拆成 4 个 FEAT，产物在 `d:\Projects\redship\.agents\tasks\task-ship3d-p4\`（`task.json`、`context.json`、`features/FEAT-00N.json`）。每个 FEAT 文件写了可直接执行的步骤、验收项和验证命令；本文写决策、接口和映射关系。两者冲突时以本文为准，并把冲突记进 FEAT 的 `findings`。

## 0. 改动范围与并发边界

| 路径 | 权限 | 说明 |
|---|---|---|
| `src/**` | 可改 | 3D 舞台代码在 `src/ship3d/` |
| `public/models/` | 可写 | 新增 `crew.glb`、`crew.source.json`；`xingbo.glb` 不动 |
| `art/characters/**` | 新建 | Blender 脚本、导出、渲染 |
| `.agents/tasks/p4-*`、`.agents/tasks/task-ship3d-p4/**`、`.agents/screenshots/p4/` | 可写 | 计划、FEAT、验证记录、截图 |
| `backend/**`、`art/ship/**`、`docs/**` | **只读** | 后端已完成 M3；美术和文档不改 |
| `package.json` | 不改 | 不加依赖。`SkeletonUtils` 用 three 自带的 `three/examples/jsm/utils/SkeletonUtils.js`（已确认存在） |

流程约束：
- 不执行 `git commit / reset / checkout / stash / clean` 等改变历史或工作区的命令。核对范围只用 `git status --short` 和 `git diff 561d1b2 -- <路径>`。基线 HEAD 是 561d1b2，规划时工作区是干净的。
- 用户的 vite 在 5173，不碰。验证用 `npm run dev -- --port 5180 --strictPort`，后台运行，用完 `taskkill /T /F` 关掉。
- 浏览器验证沿用 P3 做法：Playwright 1.55.0 装在 `%TEMP%\ship3d-p4-verify`（不进 package.json）。`%LOCALAPPDATA%\ms-playwright` 里已经缓存了 chromium，不用重新下载。截图存到 `.agents/screenshots/p4/`。临时目录在 finalize 时删除。
- Blender：`"C:\Program Files\Blender Foundation\Blender 5.2\blender.exe" -b --factory-startup -P art\characters\build_crew.py -- <参数>`。只用内置功能，不装插件，不下载外部资源。
- 构建 `npm run build`（`tsc -b && vite build`），测试 `npm test`（`vitest run`，node 环境，没有 jsdom）。基线是 18 个测试文件、419 例全过。

## 1. FEAT 拆分

| FEAT | 类型 | 内容 | 依赖 |
|---|---|---|---|
| FEAT-001 | feat | 舱室镜头重构图、舱名标牌改造、P3 遗留（餐厅亮白竖条、火种库遮罩）、调试探针 `__ship3dProbe` | 无 |
| FEAT-002 | feat | Blender 程序化角色：`build_crew.py` + `crew_lib/`、骨架与动画、导出 `crew.glb`、渲染、安装到 public 与 `crewRig.gen.ts` | 无（与 FEAT-001 互相独立） |
| FEAT-003 | feat | 前端角色系统：glb 角色替换胶囊、动作状态机、锚点姿态、压力环名牌、`playToken / setTalking / setStress`、调试面板、动画降频 | FEAT-002 的 `crew.glb` 和 `crewRig.gen.ts`；FEAT-001 的 `CamDef.kind/tag` |
| FEAT-004 | test | 运行期整体验证：全部机位截图、DC 扫描、动作状态机实拍、写 `verify-p4.md` | FEAT-001–003 |

顺序执行：001 → 002 → 003 → 004。然后进入修复-审查循环（semantic_reviewer 写 `p4-review.json`），最后 finalize。

## 2. 舱室镜头重构图（FEAT-001）

### 2.1 现状与问题根因（读代码确认）

- 现有舱室机位 `cam(label, x, y, tx, ty, tz, fov, z = 8.5)` 都放在 z 7–9，几乎正对 −z 看进舱内（`CAMERAS.room.maxYaw = 25`）。A、B 层舱室进深 11.4 m（z −6.5 → 4.9），宽只有 2.5–6.5 m，正对着看就是单点透视的「隧道」（i3-room-mess-0）。
- `RoomCutMask` 的 side 判定用的是**船体**纵向范围 `x0/x1 = HULL_PROFILE.x` 首尾（1 / 44），不是本舱范围。机位离前脸 3–4 m，fov 50+ 时视线会从相邻舱敞开的前脸穿进去，所以相邻舱入画（i3-room-cabin_zhou-0 右侧的陆野居住舱）。
- 舱名牌 `signDefs()` 的 `code:<id>` 用 `backWallZMax` 取整段后墙离舱内最近的 z。船壳在高处收窄，标牌就离开弯曲的内衬悬在半空，h = 0.24 又偏大，所以显得悬浮、生硬。居住舱里另有一块主人名牌（`CabinProps`，h 0.15）。
- 火种库 V-01 机位在 z 9、y −5.4，离火种库前沿 z = 4 有 5 m，火种库只有 2 m 高，上下切线之外全被遮罩盖住（p3-review 第 2 条）。

### 2.2 新机位规则（已定）

决策：机位放在**右舷廊道里、紧贴本舱前脸**（离前脸 0.4–1.0 m），从舱室一端斜对角看向另一端的后墙角。这样做的理由有两条。第一，前脸开口离镜头很近时，在画面里的张角远大于 fov，整幅画面都落在本舱开口之内，遮罩只会出现在真正的邻层和隔墙切面上。第二，斜角构图能同时看到一面侧隔墙和后墙，透视有两个灭点，不再是单点隧道。备选方案是把机位放进舱内，但放弃了：前脸平面会跑到相机背后，side 判定的「视线与前脸平面交点」会失效，跨门淡出也要重做。

`CamDef` 扩展（`ship.config.ts`）：

```ts
export type CamKind = 'wide' | 'detail';
export type TagMode = 'full' | 'small' | 'hide';
export interface CamDef {
  label: string; pos: Vec3; target: Vec3; fov: number;
  kind: CamKind;          // 每舱 cams[0] 必须是 wide（全景）
  subject: Vec3[];        // 本机位主体（辨识道具 / 人物活动区中心），测试按它检查构图
  tag?: TagMode;          // 名牌：缺省 wide → 'small'，detail → 'hide'
  nearZ?: number;         // 只有 escape_bay 保留
}
```

`cam()` 改为 `cam(label, kind, pos, target, fov, subject, opts?)`，去掉缺省 z 8.5。`CAMERAS.room` 改为：

```ts
room: {
  nearZ: 5.05, nearGap: 0.1,               // 保留：近裁面截到廊道之前
  gap: [0.35, 1.1],                        // 机位 z − 本舱前脸 z 的范围
  yaw: { wide: [8, 60], detail: [0, 65] }, // 视线水平投影与 −z 的夹角（度）
  pitch: [-32, 12],
  offCenter: 0.2,                          // wide：机位 x、看点 x 分处舱室中线两侧，各离中线 ≥ 0.2·宽
  sideInset: INTERIOR.bulkheadHalf,        // side 遮罩的 x 范围 = 本舱 x 内缩
  tagScale: { full: 1, small: 0.72 },
  crewFade: { full: 0.75, gone: 0.25 },
}
```

规则（`cameraOcclusion.test` 和 `roomMask.test` 强制检查，横屏安全区和监控画面两种 aspect 都测）：
1. **位置**：`pos.z − roomFrontZ ∈ gap`，同时 `pos.z ≤ corridorOuterZ(deck, pos.x) + 0.6`。`pos.x ∈ [x0 + 0.3, x1 − 0.3]`，`pos.y` 在本舱竖向范围内。例外是 escape_bay：它在居住舱后面、看不到前脸，保留 P3 的 z 8.5 + `nearZ −2.45`、偏航 ≤ 10°，测试单列。
2. **角度**：偏航角落在 `yaw[kind]` 之内（≤ 60° 保证不是沿船长方向拍），俯仰落在 `pitch` 之内。wide 机位还要满足 `offCenter`，也就是对角构图。
3. **只拍一间舱**：side 遮罩的 x 范围改为本舱 `[x0 + sideInset, x1 − sideInset]`（火种库 / 舰桥 / 核心同样按自己的 shell x）。测试取 40 × 24 的 NDC 网格，对每条视线：
   - 没被遮罩盖住的视线在前脸平面上的 x 必须落在这个范围内（由判定公式保证，测试用来防回归）；
   - 相邻舱的中心点和后墙 3×3 采样点投影到画面里时，要么在画外，要么 `isMasked = true`；
   - 遮罩覆盖率：wide ≤ 0.30，detail ≤ 0.40，火种库 ≤ 0.25。
4. **主体入画**：wide 的 `subject` 全部、本舱锚点头部（y + 1.5）≥ 60%，投影后都要落在 |x| ≤ 0.9、|y| ≤ 0.85 之内，并且没被遮罩盖住。detail 的 `subject` 要落在画面中心 60% 区域。
5. **P3 规则保留**：采样点视线不穿墙、不穿标牌、不穿出本舱截面；画面中心 60% 区域内，实际渲染的细件占比 ≤ 5%；`SHOT_LAYERS.room` 不含 FRONT。近裁面规则改为：近裁面与视线中心的交点 z ≥ 5.05 − 0.1（机位本身就在 5.05 附近时 near 取 `CAMERAS.near`）。实现时把 `nearTo` 的下限改成 0.05。

### 2.3 新机位清单（初值，以截图为准微调，微调后的值写进 FEAT-001 findings）

坐标都是 three 世界坐标。机位 z 的取值：A / C 层 5.45，B 层 5.8，舰桥 5.8，火种库 4.55。眼高：A 层 3.7–3.9，B 层 0.4–0.9，C 层 −2.6 到 −3.0，V 层 −5.3 到 −5.5。wide 的 fov 52–60，detail 的 fov 32–44。

| 编号 | 舱室 | 机位名 | kind | pos | target | fov | 构图 / subject |
|---|---|---|---|---|---|---|---|
| A-01 | engine_control | 轮机仪表台 | wide | (4.6, 3.7, 5.45) | (1.6, 2.7, −1.5) | 58 | 船首端斜看船尾后墙角：仪表台 (3.0, 2.3, −3.2)、控制台锚点 |
| A-02 | workshop | 维修工坊 | wide | (8.6, 3.7, 5.45) | (5.6, 2.6, −2.0) | 58 | 工作台 + 车床 |
| A-03 | workshop | 老周的扳手墙 | detail | (8.4, 3.3, 5.45) | (6.3, 2.9, −3.6) | 34 | 扳手墙 / 工作台 |
| A-04 | hydro | 垂直农场 | wide | (16.9, 3.9, 5.45) | (12.8, 2.8, −1.8) | 60 | 种植架、长凳、水箱 |
| A-05 | hydro | 阿荔的苗床 | detail | (15.8, 3.4, 5.45) | (13.0, 2.9, −2.6) | 36 | hydro_tend 锚点 + 种植架 |
| A-06 | security | 监控墙 | wide | (20.6, 3.7, 5.45) | (18.0, 2.8, −2.0) | 56 | 4×2 CRT 墙、控制台 |
| A-07 | security | 对接口 · 脱离闸 | detail | (18.0, 3.5, 5.45) | (19.3, 4.4, −0.5) | 44 | 天花封焊对接口、脱离闸拉杆（陆野专属） |
| A-08 | armory | 武器架 | wide | (23.1, 3.7, 5.45) | (21.6, 2.8, −2.4) | 56 | 武器架、弹药柜 |
| A-09 | dome | 全息星图 | wide | (29.1, 3.8, 5.45) | (26.6, 2.8, −2.0) | 58 | 星图台、望远镜 |
| A-10 | nav | 「薪」核心 | wide | (30.0, 3.9, 5.45) | (33.8, 2.9, −2.2) | 58 | 「薪」核心、全息台 |
| A-11 | nav | 苏砚的星图台 | detail | (33.6, 3.5, 5.45) | (31.5, 2.9, −2.9) | 36 | holo_table |
| B-01 | core | 聚变核心 | wide | (8.4, 0.9, 5.8) | (4.6, −1.6, −1.0) | 60 | 反应堆坑（B+C 挑高）、检修走道 |
| B-02 | core | 核心控制台 | detail | (4.6, 0.4, 5.8) | (2.6, −0.5, 2.6) | 42 | core_panel 锚点 |
| B-03 | logistics | 气闸门 | wide | (16.9, 0.5, 5.8) | (13.2, −0.4, −3.4) | 58 | 左舷气闸圆门、货架 |
| B-04 | logistics | 陈默的货签架 | detail | (12.2, 0.3, 5.8) | (16.2, −0.3, −3.2) | 34 | 货架 + 货签箱 |
| B-05 | medbay | 诊疗床 | wide | (20.6, 0.5, 5.8) | (18.2, −0.5, −2.6) | 56 | 诊疗床、扫描拱、监护屏 |
| B-06 | medbay | 林知晚的诊台 | detail | (18.0, 0.2, 5.8) | (20.2, −0.3, 0.8) | 38 | medbay_desk 锚点 |
| B-07 | counsel | 对谈扶手椅 | wide | (23.1, 0.4, 5.8) | (21.8, −0.6, −1.4) | 56 | 两张扶手椅、书架 |
| B-08 | galley | 灶台 | wide | (28.6, 0.5, 5.8) | (26.8, −0.5, −2.6) | 56 | 灶台、冰箱 |
| B-09 | mess | 誓约墙 | wide | (34.4, 0.7, 5.8) | (31.0, 0.0, −5.0) | 52 | 船首端斜看誓约墙（x 31.5，后墙）+ 长桌 |
| B-10 | mess | 长桌 | detail | (30.0, 1.2, 5.8) | (32.9, −0.7, −1.8) | 44 | 3 个座位锚点 |
| B-11 | bridge | 空船长席 | wide | (43.0, 1.4, 5.8) | (37.5, 0.0, −0.5) | 54 | 船长席、祭台；背景是 x 35 隔壁 |
| B-12 | bridge | 投票祭台 | detail | (38.0, 0.6, 5.8) | (40.0, −0.6, −1.4) | 40 | 祭台 |
| B-13 | bridge | 驾驶席 | detail | (39.0, 0.2, 5.6) | (43.2, −0.4, 0.0) | 46 | 两个驾驶席、座舱玻璃 |
| C-01/03/05/07/09/11 | 6 间居住舱 | 床与信物 | wide | 门侧一端：(门近 x0 ? x0 + 0.5 : x1 − 0.5, −2.6, 5.45) | (cx ± 0.9 朝另一侧, −3.75, 1.5) | 60 | 床、书桌 / 储物柜、后墙舷窗 |
| C-02/04/06/08/10/12 | 6 间居住舱 | <人名>的信物 | detail | 另一端：(x ∓ 0.6, −3.0, 5.45) | 信物位置（读 `CabinProps.Keepsakes` 里各人信物的实际坐标） | 34 | 老周扳手、陆野钥匙挂钩、林知晚听诊器和书、阿荔植物、苏砚星图墙、陈默编号收纳箱 |
| C-13 | washroom | 淋浴间 | wide | (23.1, −2.7, 5.45) | (22.0, −3.6, 1.6) | 60 | 淋浴隔间、洗手台 |
| C-14 | escape_bay | 逃生舱坞 | wide | 保留 P3 机位 + `nearZ −2.45` | — | 52 | 例外（见 2.2 规则 1） |
| V-01 | vault | 储存罐长廊 | wide | (12.8, −5.3, 4.55) | (20.5, −6.0, −1.5) | 56 | 沿长廊 3/4 斜看储存罐三区 |
| V-02 | vault | 破口与纪念墙 | wide | (16.0, −5.4, 4.55) | (23.0, −6.0, −0.5) | 54 | 破口 (18.2, −6.3, 3.6) + 纪念墙 (x ≈ 25.5) |

一共 40 个机位：A 11、B 13、C 14、V 2。每舱 `cams[0]` 都是 wide，`focusRoom(room)` 缺省进全景。有角色专属道具的舱都有 detail：6 间居住舱、工坊、中庭、安保室、导航室、后勤库、医疗舱、核心；餐厅和舰桥沿用 P3 的多机位。编号由 `roomCamId` 按声明顺序自动生成。

竖屏默认 3 路改为 `mess 0`（CAM-B-09 誓约墙）、`bridge 0`（CAM-B-11）、`hydro 0`（CAM-A-04）。`defaultFeeds()` 仍按 `(room, 0)` 取，不用改代码，只需更新测试里的编号。

### 2.4 标牌改造（已定）

- **舱室镜头里**：去掉悬浮在后墙上的舱名牌，换成小号贴墙舱号牌，内容是 `roomCode(id)`（如「B-06」），字高 0.12，带 0.04 边框底板。它**贴在平直的横隔墙内侧面**，不再挂在弯曲的后墙上：位于离 `cams[0].pos.x` 较远的那片横隔墙，x = 隔墙面 ± 0.005，朝舱内；z = 前脸 − 0.7，y = 地板 + 1.9。`signDefs()` 新增 `kind: 'plate'`（`vertical: true`，`rot` 绕 y ±90°），放在 detail 层，舱室和跟随镜头可见。舱名交给画面角标显示（XinTicker / FeedTags 已经显示「CAM-… · 舱名 · 机位名」，不用改）。
- **剖面全景和楼层镜头里**：原来的 `code:<id>` 舱名牌（`roomSign`，「B·餐厅」）统一调小，字高 0.24 → 0.18，底板随之缩小。它移到新层 `LAYERS.NAME = 5`，`SHOT_LAYERS.wide` 加上这一层，`room` 和 `close` 不加。实现方式是在 `Interior.tsx` 的 Segment 里加第三个 StaticBatch 根 `part('name', LAYERS.NAME)`，只放舱名牌，`PartCtx` 增加 `'name'`。代价是全景 / 楼层 +1 DC。
- 居住舱主人名牌（`CabinProps`，h 0.15）改成 h 0.09 的小门牌，贴在储物柜门上（`locker` 朝 +z 的面），不再悬在床头墙上。
- `cameraOcclusion` 的标牌规则保留：z > signMaxZ 的竖直面上没有标牌；新加的 plate 也作为 `sign` 类遮挡物参与视线检查。

### 2.5 遮罩改造（RoomCutMask / layout.roomMaskEdges）

- `roomMaskEdges` 返回的 `side` 改为 `x0 = shell.x[0] + sideInset`、`x1 = shell.x[1] − sideInset`、`planeZ = roomFrontZ`，同时保留船体端面判定：取 `max(x0, HULL x0)` 和 `min(x1, HULL x1)`。舰桥用 `shellOfRoom` 的 x（截到 `INTERIOR.bridgeCanopyX`）。
- 上 / 下切线的逻辑不变。机位贴近前脸时 `dz = eye.z − r` 仍然 > 0.05：gap 下限 0.35 能保证这一点，测试也会断言。
- 着色器不用改结构，只是 uniform 换了值。`isMasked` 和着色器继续共用同一个公式。
- 跨门淡出 `crewDoorFade` 保持不变。机位在廊道里，廊道上的人 z ≈ 5.25，fade = 0，已经隐藏，不会挡镜头。

### 2.6 P3 遗留问题修复

**(a) 餐厅左侧亮白竖条：需在实现期验证。** 我检查了 `MessProps`（誓约墙、吊灯、长桌，都离左侧很远）、`RoomShell`（内衬、隔墙、灯带、壁灯）、`LIGHTS`（mess 点光在 (32, 1.3, −1)）和 `FrontFace` 的分层。没有在代码里找到能确认的来源。最可能的候选是 x = 29 处横隔墙（餐厅一侧和厨房一侧各 0.1）的前端端面：前脸包边放进 FRONT 层后不再画，端面就露了出来，正对机位，又被餐厅点光照亮。其次是门洞附近的内衬或格栅。我不断言它已经消失。处理流程：
1. 在 `?debug=1` 下加一个只在调试模式生效的探针 `window.__ship3dProbe(ndcX, ndcY)`，新建 `src/ship3d/scene/debug/Probe.tsx`。它用当前主相机和当前 layers 做 Raycaster，命中合批前的原 mesh（P3 的 StaticBatch 保留原 mesh 供拾取）后，返回 `{ name, parentChain, materialName, color, emissive, point }`。detail 层的原 mesh 如果不可拾取，就临时启用对应 layer 做射线。
2. FEAT-001 开始时先在**旧机位** CAM-B-07 横屏截图，用探针打竖条中心（约 NDC (−0.75, 0.1)），把命中物体记进 findings。
3. 按命中结果修复：
   - 是横隔墙端面：新的 side 内缩 `sideInset` 会让遮罩切面盖住它，另外把 `bulkheadGeometry` 的前端面材质换成暗钢 `FRAME_C`；
   - 是其他件：移到 FRONT 层或压暗。
4. 在新机位 B-09 / B-10、横屏和竖屏默认墙第一路上复拍，并做像素检查：画面左 20% 的列里，不允许有亮度 > 0.85、连续高度超过画面 30% 的竖条。脚本数值写进 verify-p4.md。

> **实测结论（FEAT-001，运行期探针）**：上面的推测不成立。旧 CAM-B-07 横屏下，`__ship3dProbe` 在 NDC x −0.75、y −0.3 → 0.1 全部命中**厨房冷藏柜**（`GalleyProps` 的 fridge，CHROME `#c9cdd3`，盒 x 26.0–26.8、y −1.4–0.6、z 1.2–2.0），是从厨房敞开的前脸看进去的邻舱物件；x 29 横隔墙前端端面（`#3e352b`）也被命中，但在 x −0.70 / −0.65 一列，不亮。修复方式就是 side 遮罩改成本舱 x 内缩（第 2.5 节），`bulkheadGeometry` 没改。竖条亮度只有 ~0.52，所以 0.85 阈值修复前也查不出来；FEAT-001 另外加了一组 L > 0.45 的前后对比，数值见 FEAT-001 findings。

**(b) 火种库遮罩占比过大。** 新机位 V-01 / V-02 都在 z 4.55，离火种库前沿 0.55 m。`roomMask.test` 断言两个机位在两种 aspect 下遮罩覆盖率 ≤ 25%。运行期再截图确认，遮罩只盖 C 层楼板和腹部装甲（火种库的真正邻层）。

**(c) 前起落架数值**：已经在文档里修正，本轮不涉及。

## 3. Blender 角色流水线（FEAT-002）

### 3.1 文件结构

```
art/characters/
├── build_crew.py          # 入口；参数：--no-render --quick --verify --install --only <crewId>
├── crew_lib/
│   ├── __init__.py
│   ├── params.py          # 6 人参数表 + 骨骼表 + 动画时长 + 渲染设置
│   ├── core.py            # 场景重置、集合、颜色属性、网格合并、三角面统计
│   ├── body.py            # Skin 修改器人体 + 头 / 手 / 靴 + 工装分区着色、滚边、徽章、臂章
│   ├── hair.py            # 发型（寸头 / 波波头 / 束发 / 短乱发 + 头巾 / 侧分 / 平头）
│   ├── props.py           # 扳手、听诊器、数据卡、稻种瓶、账本 + 铅笔、钥匙 + 链；眼镜
│   ├── rig.py             # 共享骨架 + 程序化权重（骨段距离衰减 + 左右侧门控）
│   ├── anim.py            # 姿态 DSL、7 个共用片段 + 6 个信物片段、NLA 收纳
│   ├── export.py          # glTF 导出、回读校验 JSON、crewRig.gen.ts 生成、安装复制
│   └── render.py          # EEVEE 并排图、动作缩略图、联系表、≤ 1 MB 预览
├── crew.blend             # 生成物（便于人工打开检查）
├── export/crew.glb、crew.verify.json
└── renders/crew_lineup.png、crew_lineup_preview.jpg（≤ 1 MB）、thumbs/<crewId>_<clip>.png、sheet_<crewId>.jpg（各 ≤ 1 MB）
```

入口写法沿用 `art/ship/build_xingbo.py`：`sys.path` 插入脚本目录，`importlib.reload` 各模块，`--` 后解析参数，可重复运行（每次 `read_factory_settings(use_empty=True)` 从空场景开始）。

### 3.2 关键决策

- **合并成一个 `crew.glb`，共用一副骨架。** 文件里有 1 个 armature `crew_rig`、6 个蒙皮网格 `crew_<crewId>`、1 个材质 `M_crew`，以及 13 个动画片段。骨架按 1.75 m 基准建；各人的身高在前端用整体等比缩放实现，系数 = 身高 / 1.75，写进 meta。体型差异（肩宽、胸腰臀、头身比、四肢粗细）做在网格上，骨骼位置不变。这样共用片段只存一份，前端用 `SkeletonUtils.clone` 给每人克隆一份，删掉另外 5 个网格就行。备选方案是每人一个 glb、各自一副骨架，但动画要存 6 份，片段在不同骨长之间也不能直接共用。
- **一个材质，靠顶点色区分。** 工装灰白 `#D9DBD6`、誓约红滚边 `#C8102E`、红船徽章、臂章色（老周 `#F0B429`、林知晚 `#5EEAD4`、苏砚 `#A78BFA`、阿荔 `#A3E635`、陈默 `#94A3B8`、陆野 `#7DD3FC`）、肤色、发色、靴子、信物全部写进 `COLOR_0`。导出参数用 `export_vertex_color='ACTIVE'`（规划时已在 5.2.2 上确认这个枚举存在）。前端 6 人共用 1 个材质，每人 1 个 draw call。
- **人体用 Skin 修改器加 1 级细分。** 先建骨架形状的顶点图，每个点设半径，应用 Skin 修改器得到四边形人体，再按需加 1 级 Subsurf 并应用。头、手、靴子、头发、信物用低面数原语合并进来。平滑与平直结合：用 `Smooth by Angle`（约 35°）。脸只做两点眼窝和鼻梁凸起，或者干脆不做。单人目标 3,000–5,000 三角面，超出时下调 Skin 细分或用 Decimate（Collapse）压回去。`crew.verify.json` 记录每人的三角面数。
- **权重程序化计算，不用骨骼热量法。** 每个顶点到各骨段（head–tail 线段）求距离，取最近的 2–3 根骨，按 `1/(d+ε)^4` 归一化；四肢顶点按 x 符号只允许分给同侧链；头发和眼镜 100% 给 head；信物 100% 给对应的道具骨。理由：后台模式下热量法在非流形接缝处会失败，距离法结果确定、可重复。
- **骨骼（25 根）**：`root`（地面原点）、`hips`、`spine`、`chest`、`neck`、`head`，`shoulder/upper_arm/forearm/hand .L/.R`，`thigh/shin/foot/toe .L/.R`，以及道具骨 `prop.R`（hand.R 子骨）、`prop.L`（hand.L 子骨）、`holster`（hips 子骨）。导出参数 `export_def_bones=True`、`export_leaf_bone=False`。
- **信物的显隐用道具骨缩放切换。** 需要「从腰间 / 口袋取出」的人（老周扳手、苏砚数据卡、阿荔稻种瓶、陈默账本 + 铅笔）有两份信物几何：收起的那份权重给 `holster`，拿在手里的那份给 `prop.R/L`。所有共用片段里 `prop.*` 缩放为 0、`holster` 为 1；信物片段在约 15% 处切到「手里 1 / 收起 0」，在约 85% 处切回。这样片段首尾的道具骨缩放与共用片段一致，前端交叉淡化时不会看到道具缩放的过程。林知晚的听诊器、陆野的钥匙一直挂在颈上，权重给 `chest`，信物片段只让手去握。
- **动画用 bpy 程序化写关键帧。** 30 fps。`anim.py` 用姿态 DSL：`{t: {bone: (rx, ry, rz) 度 | ('loc', x, y, z)}}`，逐帧 `keyframe_insert`。循环片段首尾帧相同；不依赖 Cycles 修改器，因为导出不带它。每个 action 建好后 push 到 NLA 轨道收纳，导出用 `export_animation_mode='ACTIONS'`、`export_force_sampling=True`、`export_optimize_animation_size=True`。Blender 5.x 的 action 是 slotted action，读 F 曲线要用 `art/ship/xb_lib/export.py` 里 `_fcurves` 的写法（只读参考，代码复制到 `crew_lib/export.py`）。

| 片段 | 时长 | 循环 | 要点 |
|---|---|---|---|
| idle | 4.0 s | 是 | 呼吸、重心轻微左右移、手臂下垂微摆 |
| walk | 1.0 s（2 步） | 是 | 原地循环，root 不前移，hips 上下起伏；脚着地段测步幅 |
| sit_idle | 4.0 s | 是 | 臀部高度 = `SEAT_H` 0.45（1.75 m 基准），大腿水平，双手放膝上 |
| console_operate | 3.0 s | 是 | 前倾，双手在 0.95 m 高台面上交替按键 |
| sleep | 6.0 s | 是 | 仰卧在 `BED_H` 0.56 的床面上，身体沿 root −Z → +Z 方向（头在 +Z），胸口起伏 |
| talk_gesture | 3.0 s | 是 | 只动上半身（chest / neck / head / 双臂 / 双手）；首帧等于 idle 首帧（前端用来做 additive 参考） |
| elevator_idle | 4.0 s | 是 | 站姿双手交握，偶尔抬头看楼层指示 |
| token_zhou_shenxing | 4.5 s | 否 | 从腰间取扳手，双手捧在胸前，拇指摩挲，收回 |
| token_lin_zhiwan | 4.0 s | 否 | 右手握住颈前听诊器胸件，低头凝视 |
| token_su_yan | 4.0 s | 否 | 从胸袋取数据卡，两指夹住翻转两次，收回 |
| token_a_li | 4.5 s | 否 | 从腰包取稻种瓶，举到头顶灯下仰望，收回 |
| token_chen_mo | 5.0 s | 否 | 从挎包取账本，左手托，右手铅笔划掉一行，合上收回 |
| token_lu_ye | 4.0 s | 否 | 右手握颈上钥匙按在胸口，低头闭眼 |

- **步幅**：脚本按帧求 `foot.L` / `foot.R` 的世界坐标，着地段（脚高 < 0.03 m）的平均水平速度就是 `walk.speed`（米 / 秒，1.75 m 基准），目标 1.35–1.45 m/s；一个循环内两只脚着地段位移之和是 `walk.cycleDist`。两者都写进 meta。前端行走速度是 1.6 m/s，靠 timeScale ≈ 1.1–1.3 匹配。
- **6 人参数**（`params.py`，身高单位 m）：

| crewId | 身高 | 体型 | 肤色 | 发型 / 发色 | 其他 |
|---|---|---|---|---|---|
| zhou_shenxing | 1.74 | 宽肩、厚实，54 岁略驼 | 晒黑 `#B07A55` | 灰白寸头、发际后退 `#9A9A96` | 袖子卷起（前臂肤色）、腰间合金扳手 |
| lin_zhiwan | 1.63 | 纤细 | 白皙 `#E8C4A6` | 黑色齐肩低束发 `#1B1714` | 工装外罩一层薄白大褂（躯干下摆加长片）、颈上旧听诊器 |
| su_yan | 1.68 | 瘦削、挺拔 | `#E2B996` | 黑色齐肩波波头 `#141210` | 无框细眼镜（细框线）、胸袋数据卡 |
| a_li | 1.60 | 结实、偏圆 | 小麦色 `#C99068` | 短乱发 + 绿色头巾 `#3F7D2A` / 发 `#2A1E16` | 腰包稻种玻璃瓶 |
| chen_mo | 1.76 | 偏瘦、端正 | `#D9AE8C` | 梳整短发、两鬓灰 `#3A3A38` | 颈挂老花镜绳、挎包账本 + 铅笔 |
| lu_ye | 1.85 | 魁梧 | `#C8956E` | 平头 `#151311` | 工装拉链拉到顶（高领）、颈上钥匙 + 链 |

### 3.3 导出与安装

- 导出 `export/crew.glb`：`export_format='GLB'`、`use_selection=True`（armature + 6 网格）、`export_yup=True`、`export_skins=True`、`export_animations=True`、`export_draco_mesh_compression_enable=False`。目标 ≤ 3 MB。超出时依次处理：降低采样帧率（片段改为 20 fps 采样）、开启 `export_optimize_animation_size`、压低三角面。
- `--verify`：回读 glb，写 `export/crew.verify.json`，内容有每人三角面数、网格 / 材质 / 骨骼数、glTF 动画列表（名称、通道数）、有没有 draco 扩展、文件大小。
- `--install`：
  1. 复制到 `public/models/crew.glb`，写 `public/models/crew.source.json`：`{ source, sha256, bytes, generatedAt, blender: "5.2.2" }`。
  2. 生成 `src/ship3d/scene/crew/crewRig.gen.ts`（文件头注明「由 art/characters/build_crew.py 生成，勿手改」）：

```ts
export const CREW_RIG = {
  url: '/models/crew.glb',
  baseHeight: 1.75,
  meshName: { zhou_shenxing: 'crew_zhou_shenxing', ... },
  height: { zhou_shenxing: 1.74, ... },
  armband: { zhou_shenxing: '#F0B429', ... },
  tris: { zhou_shenxing: 4210, ... },
  clips: { idle: { duration: 4, loop: true }, walk: {...}, ..., token_lu_ye: { duration: 4, loop: false } },
  walk: { speed: 1.4, cycleDist: 1.4 },
  seatH: 0.45, bedH: 0.56,
  upperBodyBones: ['chest', 'neck', 'head', 'shoulder.L', ...],
  propBones: ['prop.R', 'prop.L', 'holster'],
  tokenSwap: { start: 0.15, end: 0.85 },
} as const;
```

  前端测试读的是这个文件。
- 渲染（EEVEE，引擎枚举在运行时读 `bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items` 确认）：
  - 并排展示图 1920×1080，6 人按身高等比，idle 第 0 帧，3/4 前视，浅灰背景；
  - 每人 8 张动作缩略图，256×256，取各片段中点；拼成每人一张联系表 `sheet_<id>.jpg`；
  - `crew_lineup_preview.jpg`（JPEG 85，≤ 1 MB）用于人工核对。read_file 读图时单张必须 ≤ 5 MB。
- 渲染场景里每个角色单独复制一份 armature + 网格，按 x 错开，所以共用骨架不影响并排摆放。

## 4. 前端角色系统（FEAT-003）

### 4.1 模块与接口

| 文件 | 内容 |
|---|---|
| `src/ship3d/scene/crew/crewRig.gen.ts` | FEAT-002 生成（见 3.3） |
| `src/ship3d/scene/crew/anchorPoses.ts`（新，纯 TS） | `anchorPose(room, anchorId): { kind, pos: Vec3, yaw, surfaceH?, lie? }`。stand / console 的 `yaw` 朝向最近的家具中心（console 朝台面）；seat 给出座面高度和朝向；bed 给出床中心、床面高度和沿床长方向的 yaw（头朝枕头那端）。显式表 `SEAT_POSES` 覆盖 mess 长凳（朝 −z）、hydro 长凳、counsel 扶手椅、bridge 驾驶席、nav_chart、居住舱书桌凳。函数 `rootOffsetY(surfaceH, authoredH, scale) = surfaceH − authoredH·scale` |
| `src/ship3d/scene/crew/actionMachine.ts`（新，纯 TS，不依赖 three） | 动作状态机（4.2） |
| `src/ship3d/stage/crewPerf.ts`（新，纯 TS） | `CrewPerfStore`：信物请求、交谈标志、压力值（mock 漂移 + 外部驱动）；`stressTier(v)` |
| `src/ship3d/scene/crew/Crew.tsx` | 改写：`useGLTF(CREW_RIG.url)` 加载；每人 `SkeletonUtils.clone`，只保留自己的网格；共享材质；AnimationMixer；把状态机输出应用到 action 权重；名牌 + 压力环；加载中用胶囊占位（保留原 `CapsuleAvatar` 作为 Suspense fallback） |
| `src/ship3d/scene/crew/crewMaterial.ts`（新） | `crewMaterial()`：缓存的 `MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.05 })`，挂 P3 的抖动淡出钩子。每个 mesh 在 `onBeforeRender` 里写入共享 uniform `uStbdFade`，并设 `material.uniformsNeedUpdate = true`（`RoomCutMask` 用的就是这个写法），这样共用材质时每人仍能各自淡出 |
| `src/ship3d/scene/crew/CrewTag.tsx`（新） | 名牌 DOM：SVG 压力环（18 px 轨道 + 弧长 = 压力值 / 100，颜色按档位）、中心是船员色点、姓名；critical 档有呼吸脉冲（`prefers-reduced-motion` 下关闭）。用 ref 在 useFrame 里以 4 Hz 改 style，不触发 React 重渲染。`role="img"`，`aria-label="周慎行 · 压力 55 · 偏高"` |
| `src/ship3d/stage/types.ts`、`ShipStageContext.tsx` | API 新增 `playToken / setTalking / setStress`。API 构造抽成纯函数 `createShipStageApi(dispatch, perf)`，放在新文件 `stage/api.ts`，可单测。Provider 里 `useState(() => new CrewPerfStore())`，context 增加 `perf` |
| `src/ship3d/sim/scheduler.ts` | 新增 `ShipWorld.holdCrew(id, seconds)`：处于 idle 的船员 `dwell = max(dwell, seconds)`，避免播信物动作时被派走 |
| `src/ship3d/crew.config.ts` | 新增 `CREW_ANIM`：交叉淡化时长、转身速率、降频档位、mock 压力基线、token 等待上限 |
| `src/ship3d/ui/DebugPanel.tsx` | 新增「船员」区：每人一行，有「信物」按钮（`data-testid=token-<id>`）、「交谈」开关（`talk-<id>`，`aria-pressed`）、压力滑条 0–100（`stress-<id>`），以及「压力 mock 自动」开关（`stress-mock`）；显示当前动作名（`anim-<id>`，从 Crew 写入的 `perf.debugClip` 读取） |
| `src/ship3d/scene/CameraRig.tsx` | `camera.userData.tagMode` 由当前 shot 决定：room 镜头取 `CamDef.tag ?? (kind === 'wide' ? 'small' : 'hide')`，其余镜头取 `'full'` |
| `src/ship3d/scene/interior/props/CabinProps.tsx`、`CommandProps.tsx` | 给没有座具的 seat 锚点补凳子：居住舱书桌凳 0.45 m；`nav_chart` 如果没有座椅也补一张。补完后 `anchorPoses.test` 断言每个 seat 锚点 0.4 m 内都有座具 |

### 4.2 动作状态机（actionMachine.ts）

```ts
export type BaseClip = 'idle' | 'walk' | 'sit_idle' | 'console_operate' | 'sleep' | 'elevator_idle';
export interface ActorInput {
  agentState: AgentState;      // idle | walking | waitingElevator | boarding | riding | exiting
  moving: boolean;             // CrewAgent.moving
  speed: number;               // 本帧实际位移 / dt（m/s，平滑后）
  atAnchor: AnchorKind | null; // idle 且离锚点 < 0.05 m 时为锚点类型
  talking: boolean;
  tokenRequested: boolean;     // perf 队列里有未处理的请求
  scale: number;               // 身高 / 1.75
}
export interface ActorAnim {
  base: BaseClip; prev: BaseClip | null; fade: number; fadeDur: number;
  token: { t: number; dur: number } | null; tokenWait: number | null;
  talkW: number; rootBlend: number; walkRate: number;
}
export function baseFor(i: ActorInput): BaseClip;                  // 映射规则见下表
export function stepAnim(s: ActorAnim, i: ActorInput, dt: number, crewId: CrewId): { s: ActorAnim; events: ('tokenStart' | 'tokenEnd' | 'tokenDropped')[] };
export function weightsOf(s: ActorAnim, crewId: CrewId): Partial<Record<ClipName, number>>; // 基础层权重和 = 1；talk 为 additive 权重
export function walkTimeScale(speed: number, scale: number): number; // speed / (CREW_RIG.walk.speed · scale)
export function turnToward(cur: number, target: number, dt: number, rate: number): number;
export function crewAnimRate(crew: CrewId, shots: ShotState[], snap: { room: RoomId | 'elevator' | null; deck: DeckId }, mode: StageMode): number; // Hz，0 = 暂停
```

| 输入 | 基础动作 |
|---|---|
| walking / boarding / exiting 且 moving | walk（timeScale = `walkTimeScale`） |
| boarding / exiting 未移动（错峰等待）、waitingElevator、riding | elevator_idle |
| idle 且 atAnchor = seat | sit_idle |
| atAnchor = console | console_operate |
| atAnchor = bed | sleep |
| atAnchor = stand，或 idle 但不在锚点（呼梯被拒后原地等） | idle |

- **交叉淡化**：基础动作切换时 `prev = 旧 base`，在 `fadeDur` 内线性把权重从 prev 移到 base（中途再切换时，从当前混合状态继续，权重和仍为 1）。`CREW_ANIM.fade = { default: 0.3, toWalk: 0.2, toSit: 0.5, toSleep: 0.8, fromSleep: 0.6, tokenIn: 0.25, tokenOut: 0.25 }`。
- **信物**：`playToken` 把请求推进 `perf` 队列。只有基础动作是 idle / console_operate / elevator_idle 时才开始播放，开始时发出 `tokenStart` 事件，Crew 收到后调用 `world.holdCrew(id, dur)`。在 walk / sit / sleep 时请求挂起，最多等 `CREW_ANIM.tokenMaxWait = 30` s，超时就丢弃（`tokenDropped`）。token 是 LoopOnce，播放期间权重 1，基础层降到 0。播完（`t ≥ dur`）发出 `tokenEnd`，用 0.25 s 淡回**当时的**基础动作。如果中途变成 walk（比如电梯来了要上梯），token 立即用 0.2 s 淡出。
- **交谈**：`talkW` 以 0.3 s 趋向 talking ? 1 : 0；sleep 时目标强制为 0。前端用 `AnimationUtils.makeClipAdditive(talk_gesture 只保留 upperBodyBones 的旋转轨道, 0)`，`blendMode = AdditiveAnimationBlendMode`，叠加在任何基础动作上。token 播放期间 talkW 目标为 0。
- **锚点贴合**：`rootBlend` 在 sit / sleep 时以淡化时长趋向 1，其余时间趋向 0。渲染位置 = lerp(agent.pos, `anchorPose.pos` + (0, `rootOffsetY`, 0), rootBlend)；朝向在 rootBlend 和 `turnToward` 之间插值。console / stand 到达后 0.5 s 内转向 `anchorPose.yaw`。
- **转身**：`turnToward` 按最短角差做指数趋近，`rate = CREW_ANIM.turnRate = 8`。行走中目标是 `agent.heading`。
- **降频**：`crewAnimRate`：
  - 外观模式 → 0（整组隐藏，不更新）；
  - 当前任一 shot 是该船员所在舱的 room 镜头，或 follow 他 → 60（每帧）；
  - 当前 shot 里有 cutaway / deck，且船员在该 deck 或 cutaway → 20；
  - 其他 → 5。
  监控墙取 3 路的最大值，单视图取 `state.shot`。实现上每人累计 dt，到达 1/rate 才调用 `mixer.update(acc)`。
- **DC**：每人 1 个 SkinnedMesh，`frustumCulled = false`（蒙皮包围球不随动作更新，关掉剔除，免得躺下或抬手时被误剔除）。每个视图最多 +6 DC，比 P3 胶囊 + 面罩的 12 DC 还少。

### 4.3 压力环

- `stressTier(v)` 与后端 `backend/redship_engine/data/params.yaml` 的 `stress.bands` 一致（下界，左闭右开）：calm [0, 30)、elevated [30, 60)、high [60, 80)、critical [80, 100]。颜色：calm `#4ADE80`、elevated `#FACC15`、high `#FB923C`、critical `#EF4444`。中文：平稳 / 偏高 / 高压 / 临界。
- mock：`CREW_ANIM.stressMock = { zhou_shenxing: 55, lin_zhiwan: 35, su_yan: 48, a_li: 30, chen_mo: 25, lu_ye: 62 }`，围绕基线做 ±12 的慢正弦漂移（周期 40–70 s，各人错相），夹在 [0, 100]。
- 驱动接口：`setStress(id, v)` 把这个人切到外部驱动（不再漂移）。`CrewPerfStore.applyStress(values: Partial<Record<CrewId, number>>)` 留给 P5 后端快照批量写入。`setMock(on)` 可以整体恢复 mock。
- 名牌按 `camera.userData.tagMode` 显示：full（1×）、small（`tagScale.small` 0.72）、hide。P3 的 `crewTagVisibleInRoom` 隐藏规则保留。

### 4.4 API

```ts
interface ShipStageAPI {
  // …P3 已有
  /** 播放该船员的信物动作；播完回到当前状态动作。行走 / 坐 / 睡时排队，最多等 30 s */
  playToken(crewId: CrewId): void;
  /** 叠加交谈手势（上半身 additive），睡眠时不生效 */
  setTalking(crewId: CrewId, talking: boolean): void;
  /** 压力 0–100，驱动名牌压力环四档颜色；调用后该船员退出 mock 漂移 */
  setStress(crewId: CrewId, value: number): void;
}
```

`window.__ship3d`（debug）自动带上这三个方法，Playwright 可以直接调用。

## 5. 测试计划（`src/ship3d/__tests__/`）

| 文件 | 处理 | 断言要点 |
|---|---|---|
| `cameraOcclusion.test.ts` | 改写规则 1–2，保留 P3 的 3、5 | 40 个机位：gap / x / y / yaw / pitch / offCenter；escape_bay 例外；每舱 cams[0] 为 wide；有专属道具的舱有 detail；采样视线不穿墙；中心 60% 细件 ≤ 5%（两种 aspect）；机位计数 A 11 / B 13 / C 14 / V 2 |
| `roomMask.test.ts` | 更新 + 新增 | side 范围 = 本舱 x 内缩；邻舱中心和后墙采样点投影后在画外或被遮罩；遮罩覆盖率（wide ≤ 0.30、detail ≤ 0.40、vault ≤ 0.25）；主体入画规则 4；原有折线不越界的用例保留 |
| `shots.test.ts`、`shotLabel.test.ts`、`stageReducer.test.ts`、`config.test.ts` | 更新编号 | 默认 3 路 = CAM-B-09 / CAM-B-11 / CAM-A-04；`roomCamId('mess', 0) = 'CAM-B-09'`、`('vault', 1) = 'CAM-V-02'`、`('cabin_zhou', 1) = 'CAM-C-02'`；新机位文案 |
| `interiorLayout.test.ts` | 新增 | plate 标牌贴在横隔墙面上（距离 < 0.01）、在 cams[0] 的画面内；NAME 层只在 `SHOT_LAYERS.wide` 里；舱名字高 0.18 |
| `anchorPoses.test.ts`（新） | — | 每个锚点都有姿态；seat 座面高度与家具顶面误差 ≤ 0.03；bed 姿态的头脚两端都在床面内；console 朝向 · 指向家具的向量 > 0.7；`rootOffsetY` 算例 |
| `actionMachine.test.ts`（新） | — | 状态映射表逐条测；淡化中权重和 = 1 且单调；中途切换不跳变；token 的排队 / 开始 / 结束 / 超时丢弃，walk 打断；sleep 时 talk 无效；`walkTimeScale`：v = 1.6，scale 0.91–1.06 时，`CREW_RIG.walk.speed × scale × timeScale` 与 v 的误差 < 1%；`turnToward` 跨 ±π 走最短路径、不超调；`crewAnimRate` 四档 |
| `crewPerf.test.ts`（新） | — | `stressTier` 边界 0 / 29.99 / 30 / 59.99 / 60 / 79.99 / 80 / 100；clamp；mock 漂移在 [0, 100]、被驱动的人不漂移；`applyStress`；token 队列；`setTalking` |
| `stageApi.test.ts`（新） | — | `createShipStageApi(fakeDispatch, perf)`：playToken / setTalking / setStress 写入 perf，原有方法照旧 dispatch |
| `crewRig.test.ts`（新） | — | 读 `public/models/crew.glb`（node fs 解析 GLB JSON 块）：≤ 3 MB；没有 `KHR_draco_mesh_compression`；1 个材质、6 个网格、1 个 skin；动画名集合 = 7 个共用 + 6 个 `token_<crewId>`；`crewRig.gen.ts` 里的 armband 与 `CREW[].color` 完全相等；身高在 [1.6, 1.85]；三角面在 [3000, 5000]；`clips.*.duration > 0` |
| `scheduler.test.ts` | 新增 1 例 | `holdCrew` 只在 idle 时生效 |

每个 FEAT 收尾都跑 `npm test` 和 `npm run build`。

## 6. 绘制调用预算与验证方式（FEAT-004 汇总，FEAT-001 / 003 各自先测一轮）

- 预算不变：横屏剖面全景 ≤ 400；竖屏监控墙 3 路合计 ≤ 600；外观 ≤ 300；动态光 ≤ 8。
- 读数方式同 P3：`[data-testid=draw-calls]`（总计）和 `[data-testid=draw-calls-feeds]`（各路）。每次切换后等 ≥ 22 帧再加 0.7 s 才读。
- 覆盖范围：横屏全景、3 个楼层、40 个舱室机位（横屏）；竖屏默认墙、feed0 = 全景的最坏情况、全景 + A-00 + B-00、3 个楼层；外观 4 机位与起落架展开中；跟随乘梯。
- 预期变化：船员每个视图 12 → ≤ 6 DC；全景 / 楼层因 NAME 层 +1；舱室镜头因机位贴近、视野内舱内件变化会有 ±。超出预算时按 P3 的降级顺序处理（更多小件移到 detail → 舱室镜头不画 NAME → 监控画面降渲染比例），每一步把前后 DC 记进 findings。
- 蒙皮 CPU 开销：在 debug 面板加 `data-testid=anim-updates`，显示每秒 `mixer.update` 次数总和。验收：横屏全景 ≤ 6 × 20 + 余量（≤ 150/s）；外观 = 0；舱室镜头里只有本舱的人是 60 Hz。

## 7. 运行期验证（必须实拍，不能只看代码）

| 项 | 方法 | 证据 |
|---|---|---|
| 新构图：40 个机位 × 横屏，竖屏默认墙 + 若干组合 | Playwright 截图 | `.agents/screenshots/p4/f1-room-<id>-<i>.png` 等；相邻舱不入画、主体在画内 |
| 餐厅亮白竖条 | 探针命中记录 + 像素检查（2.6 a） | 修复前（旧机位）/ 修复后对比图 |
| 火种库遮罩 | 截图 + 覆盖率实测 | `f1-room-vault-0/1.png` |
| 标牌 | 舱室镜头里只有小号贴墙舱号，没有悬浮舱名；全景舱名字变小 | 截图 |
| 角色外观 | Blender 预览图 ≤ 1 MB 人工核对；浏览器内 6 人截图 | `crew_lineup_preview.jpg`、`f3-crew-*.png` |
| 动作切换 | 冻结 / 快进模拟，逐个拍 walk、elevator_idle、sit_idle（餐厅长凳）、console_operate、sleep（居住舱）、token × 6、talk 叠加 | `f3-anim-*.png`；debug 面板 `anim-<id>` 读数 |
| 脚步打滑 | 跟随镜头连续 10 帧，测脚部关节屏幕位移与地面位移之比（脚本取 `__ship3dProbe` 返回的 foot 骨世界坐标，着地帧间位移 < 3 cm） | verify-p4.md 数值 |
| 压力环 | `setStress` 依次设 10 / 45 / 70 / 90，名牌颜色四档 | `f3-stress-*.png` |
| 控制台 | console error = 0，pageerror = 0 | 日志 |

`__ship3dProbe` 在 FEAT-003 里扩展一个 `crewBones(crewId)`，返回 foot.L / foot.R 的世界坐标，供脚步打滑检查使用。

## 8. 已知风险与假设

- **Skin 修改器的三角面数**：顶点图点数和细分级别要试。目标区间写进 params，verify JSON 超出区间时 build 返回非 0。
- **后台 EEVEE 渲染**：用户说 AMD 集显可以跑。如果失败，降级为 Workbench 引擎渲染预览，并在 findings 里说明。
- **文档里没有身高**：docs/03 没写身高。表里的身高是按人设（年龄、体格）推定的，全部落在 1.6–1.85 m 之内。
- **机位初值没有截图核对过**：2.3 的数值是按几何关系推算的，需要在实现期按测试和截图微调。规则以测试为准。
- **SkeletonUtils 路径**：用 `three/examples/jsm/utils/SkeletonUtils.js`。如果 `@types/three` 0.170 对这个路径没有类型，改用 `three/addons/utils/SkeletonUtils.js`。两者都不需要新依赖。
