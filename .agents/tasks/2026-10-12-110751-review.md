# P4：舱室机位 3/4 斜拍重构、程序化 glb 船员与动作状态机

P4 把 40 个舱室机位改到右舷廊道里、贴着本舱前脸斜拍；side 遮罩的 x 范围从船体首尾收窄到本舱 x 内缩隔墙厚，并加了一项近裁面判定。这样同时解决了"相邻舱入画"和餐厅左侧亮白竖条：运行期探针确认竖条是厨房冷藏柜，不是隔墙端面。舱室镜头里的悬浮舱名牌换成贴横隔墙的小号舱号牌，舱名牌移到新的 NAME 层，只在全景和楼层镜头画。角色方面，新增可重复运行的 Blender 流水线，产出单个 crew.glb（共用 25 骨、6 网格、1 材质、13 片段）。前端用 SkeletonUtils.clone + AnimationMixer + 纯 TS 状态机替换了胶囊小人，并加入压力环名牌、playToken / setTalking / setStress 和降频。

Watch for：火种库两个机位上方约 40% 是没打光的天花（confirmed，截图），构图偏弱；同一画面里有两套 "X-NN" 编号（CAM-B-09 与舱号牌 B-06），容易混淆（confirmed）。都不阻塞。

**Verdict**: APPROVED

## High-level view

机位规则全部由测试强制检查：gap、偏航/俯仰、offCenter、只拍一间舱（邻舱采样点必须在画外或被遮罩）、遮罩覆盖率、主体入画，横屏和监控两种 aspect 都测。运行期 40 张横屏截图和竖屏组合与测试一致。火种库实测遮罩覆盖率 21.4% / 17.1%，餐厅 B-09 / B-10 左 20% 列已经没有亮竖条。

遮罩在本舱 x 外缩之外再加了近裁面交点判定，补上斜拍时近裁面切掉隔墙前端、视线漏进邻舱（舰桥船长席）的情况。着色器和 `layout.sideMasked` 共用同一公式。

Blender 流水线连续两次 `--install` 产出的 glb sha256 一致（自建原语替换了顺序不稳定的 bmesh uvsphere）。6 人三角面 3084–3596，1.61 MB，无 Draco，walk.speed 1.400 m/s 实测。前端每人一个 SkinnedMesh，共用一个材质。跨门淡出改成在顶点着色器里按本 mesh 的 `modelMatrix[3].z` 计算，绕开了共享 MeshStandardMaterial 不重传 uniform 的问题，有理由地偏离了计划。

DC 全部在预算内：全景 193、舱室最大 192、竖屏墙最大 546、外观 65。anim-updates 外观为 0，全景 83/s。本轮重跑 `npm test` 23 文件 923 例全过，`npm run build` 0 错误。HEAD 仍是 561d1b2，reflog 和 stash 没有新条目；backend、art/ship、docs、package.json、xingbo.glb 的 diff 为空。

<details>
<summary>Issues (6)</summary>

1. **火种库天花占画** — V-01 / V-02 画面上方约 40% 是没打光的黑色天花，近处储存罐被横切。建议把眼高降 0.2–0.3 m 或稍微上仰，或者给天花补一盏暗灯。
2. **双套编号同画** — 舱室镜头角标 `CAM-B-09` 和贴墙舱号牌 `B-06` 都是 "X-NN" 格式，但含义不同。建议舱号牌加前缀或换格式（如「B·06」），或者在文档里说明。
3. **A-03 前景遮挡** — 工坊扳手墙 detail 机位左侧约 18% 被近处大柜体占据。建议把机位 x 往船尾挪一些，或收窄 fov。
4. **信物墙钟时长随帧率拉长** — dt 夹到 0.1 s，信物播放时间由状态机累加，低帧率时一段 4.5 s 的信物会被拉到约 6.9 s。真机影响小，可以记作已知限制，或者改成按 mixer 时间推进。
5. **信物 30 s 超时只有单测** — 运行期没有复现 tokenDropped。可以在后续验证中补一次坐/睡状态下的超时实拍。
6. **FEAT-001 findings 记录笔误** — 写成「卫浴实际为 C-07」，与代码和计划（C-13）不符，verify-p4 §8.2 已指出。建议改正 findings 文本。

</details>

<details>
<summary>Details</summary>

### 本舱 x 遮罩与近裁面补丁

`roomMaskEdges` 的 side 改为 `[shell.x0 + sideInset, shell.x1 − sideInset]` 与船体首尾的交集，`planeZ` 换成 `roomFrontZ`。站位采样也收到本舱 x 内，避免舱外切线点把下沿折线拉进舱内。新增的近裁面项取 `max(tp, near)` 处的 x：机位贴近前脸斜拍时，画面侧缘的近裁面会落在前脸以内约 0.5 m，单靠前脸平面判定会漏掉隔墙前端。这个补丁同时改了 GLSL 和 TS，判定在两处一致（confirmed）。

### 构图实拍观察

餐厅 B-09（誓约墙 + 长桌 + 林知晚坐姿）、舰桥 B-11、居住舱 C-01 / C-11、后勤 B-04 的截图里都看不到相邻舱，主体在画内，贴墙舱号牌是小号，没有悬浮舱名。火种库的问题在于构图本身：舱高只有 2 m，机位眼高 −5.3，离天花只有约 0.5 m，所以地平线以上全是天花底面。它没有打光，呈现为大块黑区，前排高罐也在地平线处被截断（confirmed，`f4-room-vault-0/1.png`）。这一项满足遮罩 ≤ 25% 的指标，但没有达到"构图合理"的观感要求。工坊 A-03 左侧的近景大柜体同理（`f4-room-workshop-1.png`）。

### 编号体系

`roomCode('mess')` 是 B-06（B 层第 6 间舱），`roomCamId('mess', 0)` 是 CAM-B-09（B 层第 9 个机位）。两者同时出现在舱室镜头里，只差一个 "CAM-" 前缀（confirmed，`f4-room-mess-0.png`）。居住舱 C-01 恰好两者相同，更容易让人误以为是同一套编号。

### 角色与状态机

`stepAnim` 的基础层从当前混合继续淡化，权重和为 1。信物在 walk 时用 toWalk 淡出，sleep 时 talk 的目标为 0。tokenStart 时 `holdCrew` 防止船员被派走，运行期 6 人都回到当时的基础动作（console 上回到 console_operate）。信物 action 设为 paused，时间由状态机写入 `action.time`。因为 `useFrame` 把 dt 夹到 0.1 s，长帧时信物会慢于墙钟（confirmed，verify §8.1 和集成第 1 轮记录 6.89 s）。共享材质的淡出按角色根 z 统一计算，不是逐顶点，所以跨门时整个人一起淡出，与 P3 胶囊的行为一致。

### 测试覆盖

新增 actionMachine、anchorPoses、crewPerf、stageApi、crewRig 五个测试文件，并更新了机位和遮罩规则测试。Not tested：信物 30 s 超时丢弃的运行期行为；监控墙不显示名牌和压力环（沿用 P3，属于已知限制）。

</details>

<details>
<summary>File map</summary>

- `src/ship3d/ship.config.ts` — CamDef kind/subject/tag、40 个新机位、CAMERAS.room 规则参数、LAYERS.NAME
- `src/ship3d/scene/interior/layout.ts` — side 遮罩改为本舱 x 并加近裁面项；plate 标牌与 plateWall
- `src/ship3d/scene/interior/RoomCutMask.tsx` — 着色器同步 side 公式（uNear）
- `src/ship3d/scene/interior/Interior.tsx`、`RoomShell.tsx`、`props/*` — NAME 层根、舱名牌缩小、柜门名牌、补凳子
- `src/ship3d/scene/batch/StaticBatch.tsx`、`scene/debug/` — 调试探针
- `src/ship3d/scene/CameraRig.tsx` — camera.userData.tagMode
- `src/ship3d/scene/crew/*` — glb 角色、actionMachine、anchorPoses、crewMaterial、CrewTag、crewRig.gen.ts
- `src/ship3d/stage/*`、`sim/scheduler.ts`、`ui/DebugPanel.tsx`、`crew.config.ts` — API、CrewPerfStore、holdCrew、调试面板船员区
- `src/ship3d/__tests__/*` — 5 个新测试文件，8 个更新
- `art/characters/**` — Blender 流水线与产物；`public/models/crew.glb`、`crew.source.json`

完整 diff：`git diff 561d1b2` 加 `git status --short` 中的未跟踪文件。

</details>
