# P3 实施计划：星泊号 3D 舞台改为水平舰体 + 右舷剖面

这份计划是 P3 各步骤的唯一施工依据。执行时拆成 4 个 FEAT，文件在 `.agents/tasks/task-ship3d-p3/`，每个 FEAT 写了自己的步骤和验收项。内部布局一律以 `art/ship/xingbo_v4_decks.md`（含 v4.3 修订）为准。本文写的是决策和映射关系。如果和甲板规格有冲突，以甲板规格为准，并把冲突记进 FEAT 的 findings。

## 0. 硬约束（每一步都适用）

- **代理与流程：** 只使用已注册的代理：wf-planner、wf-coder、semantic_reviewer。
  - 实现—审查循环最多 3 轮，比上限 5 轮更紧。
  - 每一轮的最后一步都是 semantic_reviewer。它负责写 `d:\Projects\redship\.agents\tasks\p3-review.json`，格式为 `{"verdict":"APPROVED"|"CHANGES_REQUESTED", ...}`。
- **版本库：** 工作区不是 git 仓库。不要 `git init`，也不要 commit。
- **art 目录：** `d:\Projects\redship\art\**` 只读，因为另一个工作流正在往里写 glb。要用的 glb 先复制到 `public/models/`。
- **依赖：** 不新增，`package.json` 不改（基线在 `p3-baseline.sha256.json`）。
  - 可以用的现有依赖：three 0.170、@react-three/fiber 8.18、drei 9.122（提供 useGLTF / useAnimations）、@react-three/postprocessing 2.19.1，以及它的传递依赖 postprocessing 6.39.5（P2 已经在用）。
- **命令：**
  - 构建：`npm run build`（即 `tsc -b && vite build`）。
  - 测试：`npm test`（即 `vitest run`，node 环境，没有 jsdom）。
  - 开发服务器：`npx vite --port 5174 --strictPort`。5173 可能是用户手动启动的 vite，不要关它。
  - 截图和 DC 读数：Playwright + swiftshader 脚本，放在 `%TEMP%\ship3d-p3-verify`，用完删除。截图存到 `.agents/screenshots/p3/`。
  - 验证脚本自己 spawn 的进程，结束时用 `taskkill /T /F` 清理。

## 1. 坐标系（全部代码统一）

three.js 世界坐标就是船体坐标，船体 group 不做任何变换：
- 船尾端面在 x = 0，船首在 x = 45，+x 指向船首。
- +y 向上。
- +z 是右舷，也就是剖面镜头所在的一侧。−z 是左舷。
- 换算：spec(X, Y, Z) → three(x = X, y = Z, z = −Y)。甲板规格里的「Y +6.5 → −4.9」对应 z −6.5 → +4.9。

glb 已经是 Y-up，实测锚点：`ANCHOR_exhaust_lower_stbd` 在 z = +11.6，`ANCHOR_spark_damaged` 在 (6.41, 3.06, 13.66)。所以加载后直接使用，不需要再旋转。

### 实测船壳截面

数据来自 `HULL_fuselage` 顶点，取 X ≈ 12 / 24.75 / 33 三个截面。船壳是单层曲面，下表是右舷半宽 z 与高度 y 的对应：

| y | −4.6 | −4.2 | −3.6 | −1 ~ +1 | +1.8 | +3.0 | +3.6 | +4.0 | +4.4 | +5.0 |
|---|---|---|---|---|---|---|---|---|---|---|
| 半宽 z | 5.4 | 6.0 | 6.6 | 6.9 ~ 7.1 | 6.7 | 6.2 | 5.7 | 5.3 | 4.8 | 3.7 |

由此得出两条结论：
- **A、C 两层的舱室上下角会被船壳削掉。** 舱室外壳必须按「矩形 ∩ 船壳内轮廓」生成截面（见 §4），不能直接做成长方体。
- **A、C 两层的廊道实际只有一条单行道宽**（约 4.9 → 5.6）。只有 B 层廊道是完整的 1.6 m。

FEAT-001 要写一个一次性的 node 脚本（放在 `%TEMP%`，用完删除），从 glb 采样 x ∈ {1, 4, 8, 12, 16, 20, 24.75, 28, 32, 35, 38, 41, 44}、y 步长 0.2 的半宽，结果固化到 `ship.config.ts` 的 `HULL_PROFILE` 表。之后通过 `hullHalfWidth(x, y)`（双线性插值）和 `hullInner(x, y) = hullHalfWidth − HULL_SKIN(0.15)` 两个函数使用。

## 2. 剖面方案（已定：按节点分组的 clipping box + 实时切口描边）

**做法：**
1. **合批：** glb 加载后，按顶层节点名把 mesh 分成 3 个裁切组，然后按「材质 × 裁切组」合批。
2. **裁切：** 每个组克隆一份材质，挂上各自的 `clippingPlanes`，并设 `clipIntersection = true`。这样被裁掉的区域就是几个平面负侧的交集，即一个凸盒。renderer 打开 `localClippingEnabled`。
   - `shell`：HULL_fuselage、HULL_chine、HULL_repair_patches、CANOPY_*、GLASS_canopy、WIN_*、EMI_windows、EMI_atrium、EMI_dining、EMI_hull_lamps、EMI_airlock_lamp、EMI_bow_lamps、DECAL_name_stbd、DECAL_stencils、GRB_hull、PAINT_oath_stripe、HATCH_port_side、RCS_thrusters，以及起落架舱门代理件和 GEAR_*。裁切盒为 `z > 4.6 且 1.0 < x < 45.5`。
   - `belly`：BELLY_*、EMI_cryo_tanks。裁切盒为 `z > 2.0 且 11.5 < x < 26.5`。火种库宽 ±4，用这个更深的切面才能露出库内。
   - `none`（不裁切）：ENG_*、ENG_pylons、HULL_pylon_fillets、HULL_fin_fillet、FIN_*、DORSAL_*、ANT_dish、DOCK_ring_broken、EMI_exhaust_*、EMI_fin_grille、EMI_navlights、EMI_ember_damaged、GLASS_obs_bubble、GLASS_turret_lens、DECAL_name_port、ANCHOR_*。
   - 引擎舱、挂架、垂尾、尾段（x < 1）因此完整保留。
3. **内壁：** 被裁开的 shell 材质改为 `side = DoubleSide`，再用 `onBeforeCompile` 把背面压暗成深灰内壁色（`!gl_FrontFacing → diffuse × FX.cutaway.innerShade`）。左舷内壁从剖面里看过去就是一面深色舱壁，不额外增加 draw call。
4. **切口描边：** 加载时把 `shell` 和 `belly` 的三角形用纯函数 `sliceTriangles(positions, plane, keep)` 与裁切盒的边界面求交，得到线段，再生成 0.12 m 宽、向 −z 有 0.2 m 厚度的描边带。材质是暗钢色加一条誓约红自发光细线，合成 1 个 draw call。这样切面边缘是干净的实心轮廓，而不是空心薄壳。
5. **模式切换：** 不改 `clippingPlanes` 数组的长度（改了会触发着色器重编译），只改 `plane.constant`：
   - 外观模式：把 z 平面推到 z = 30，相当于不裁切。
   - 切到剖面：在 `FX.cutaway.revealTime`（1.2 s）内从 z = 8 平滑推进到 4.6，描边跟着淡入。

**为什么这样做：**
- 一个平面无限延伸，会把右舷两台引擎舱（z ≈ 9.4 → 13.8）一起切掉。按节点分组后，引擎和尾段不受影响。
- 模板缓冲做封口（stencil cap）要和 EffectComposer 的 buffer 配合，风险高，而且每个材质都要多渲染 2 遍。
- 单独再做一个程序化剖面壳，会和 glb 外形对不齐，用户会在烘焙版 glb 上看到错位。

实时切线的位置完全由 glb 本身决定，所以替换成 `xingbo_web.glb` 后不用改任何代码。

## 3. 新舱室表（三层 + 腹部，three.js 坐标）

### 甲板

| DeckId | 名称 | 地板 y → 天花 y | 门线 z（DOOR_LINE_Z） | 候梯排 z（WAIT_Z） | 廊道 x 范围 |
|---|---|---|---|---|---|
| A | 指挥层 | 1.8 → 5.0 | 5.35（单行道） | 5.35 | 1 → 35（尽头是俯瞰舰桥的栏杆） |
| B | 生活层 | −1.4 → 1.8 | 6.05 | 5.30 | 1 → 35（尽头是舰桥门） |
| C | 居住层 | −4.6 → −1.4 | 5.25（单行道） | 5.25 | 11 → 35.3 |
| V | 火种库（封锁） | −6.8 → −4.75 | — | — | — |

- 楼板厚 0.25，顶面就是本层地板 y。
- 廊道位于 z 4.9 → 外边界，外边界取 min(6.5, hullInner(x, 地板 y + 0.3))。
- A、C 两层的门线和候梯排是同一条线，也就是单行道。路过的人和候梯的人会短暂重叠，这是已知取舍，原因是船壳截面不够宽。B 层有两条车道。
- 三个门线值必须通过 §9 的船壳净空测试（测试会对照胶囊半径 0.35 和 hullInner 检查）。如果测试不过，只允许以 ±0.1 的幅度微调，并把调整写进 findings。

### 舱室（RoomId / 主人 / 进入规则）

`access` 的取值：
- `open`：工作舱，任何人都可以进，但调度器只派主人去。
- `public`：公共舱。
- `private`：只有主人能进。
- `restricted`：只有白名单里的人能进。
- `sealed`：任何人都不能进。

| RoomId | 中文 | 所属层（门 / 锚点地板） | x | z | y（竖向范围） | 主人 / access | 门（中心，开向） |
|---|---|---|---|---|---|---|---|
| engine_control | 轮机控制室 | A | 1 → 5 | −6.5 → 4.9 | 1.8 → 5.0 | zhou_shenxing · open | x 3.0，廊道 |
| workshop | 维修工坊 | A | 5 → 9 | 同上 | 同上 | zhou_shenxing · open | x 7.6 |
| hydro | 生态中庭 | A | 11 → 17.5 | 同上 | 同上 | a_li · public | x 14.2 |
| security | 安保室 | A | 17.5 → 21 | 同上 | 同上 | lu_ye · open | x 19.6 |
| armory | 武器库 | A | 21 → 23.5 | 同上 | 同上 | lu_ye · **restricted [lu_ye]**，双重门锁 | x 21.9 |
| dome | 观星舱 | A | 26 → 29.5 | 同上 | 同上 | su_yan · public | x 28.4 |
| nav | 导航 ·「薪」核心 | A | 29.5 → 35 | 同上 | 同上 | su_yan · open | x 31.0 |
| bridge | 舰桥（A+B 挑高） | B | 35 → 45 | −6.5 → 6.5（按船壳收窄） | −1.4 → 5.0 | su_yan · open | x = 35 横隔壁上，z = 门线 B（开向 +x） |
| core | 聚变核心（B+C 挑高） | B（右舷侧有 B 层高度的检修走道） | 1 → 9 | −6.5 → 4.9 | −4.6 → 1.8 | zhou_shenxing · open | x 6.8，B 层廊道 |
| logistics | 后勤库 · 气闸 | B | 11 → 17.5 | −6.5 → 4.9 | −1.4 → 1.8 | chen_mo · open | x 15.8 |
| medbay | 医疗舱 | B | 17.5 → 21 | 同上 | 同上 | lin_zhiwan · open | x 19.4 |
| counsel | 心理疏导室 | B | 21 → 23.5 | 同上 | 同上 | lin_zhiwan · open | x 21.9 |
| galley | 厨房 | B | 26 → 29 | 同上 | 同上 | public | x 28.2 |
| mess | 餐厅 · 誓约墙 | B | 29 → 35 | 同上 | 同上 | public | x 30.4 |
| cabin_zhou | 老周居住舱 | C | 11 → 14.5 | 0.9 → 4.9 | −4.6 → −1.4 | zhou_shenxing · private | x 12.0 |
| cabin_lu | 陆野居住舱 | C | 14.5 → 18 | 同上 | 同上 | lu_ye · private | x 15.5 |
| cabin_lin | 林知晚居住舱 | C | 18 → 21.5 | 同上 | 同上 | lin_zhiwan · private | x 19.0 |
| washroom | 公共卫浴 | C | 21.5 → 23.5 | 同上 | 同上 | public | x 22.2 |
| cabin_ali | 阿荔居住舱（3.1 m） | C | 26 → 29.1 | 同上 | 同上 | a_li · private | x 28.3 |
| cabin_su | 苏砚居住舱（3.1 m） | C | 29.1 → 32.2 | 同上 | 同上 | su_yan · private | x 30.0 |
| cabin_chen | 陈默居住舱（3.1 m） | C | 32.2 → 35.3 | 同上 | 同上 | chen_mo · private | x 33.1 |
| escape_bay | 逃生舱坞 | C | 13 → 18.5 | −6.5 → −2.1 | −4.6 → −1.4 | **sealed**（不可进入；2 个逃生舱，各 3 座，01 完好、02 受损，弹射口在左舷） | 从左舷应急通道进（不做寻路） |
| vault | 火种库 | V | 12 → 26 | −4 → 4 | −6.8 → −4.75 | **sealed** | 无（升降井停靠口被封锁闸封死） |

门的位置要求：
- 门宽 1.0，门洞高 2.1。
- 门中心离舱室 x 边界至少 0.6。
- 候梯位所在的 x 区间 22.75 → 27.5 内不能有其他门，由测试保证。

### 非舱室区（FILLERS）

这些区域只有几何和道具，没有 RoomId，不放锚点：
- 应急爬梯井：x 9 → 11，A/B/C 三层贯通。
- 升降井设备间：A、B 层，x 23.5 → 26，z −6.5 → 2.4。
- 升降井门厅：C 层，同一范围。
- 生命维持：C 层，x 11 → 13，z −6.5 → 0.9。
- 水循环 · 储物：C 层，x 18.5 → 23.5，z −6.5 → −2.1。
- 左舷应急通道：C 层，x 13 → 25.5，z −2.1 → 0.9。
- 食品冷藏 · 备件 · 管线夹层：C 层，x 26 → 35.3，z −6.5 → 0.9。
- 前起落架舱 / 前部传感器：C 层，x 35.3 → 45。起落架舱体在 x 35.4 → 40.7、|z| 1.6 → 4.8，顶面 y −1.6，位于舰桥地板之下。
- 后起落架舱：x 7 → 11，|z| 2.5 → 6.3，舱底朝下。

### 升降井

- 井道：x 23.5 → 26，z 2.4 → 4.9，门开向 +z 廊道。
- 轿厢：外尺寸 2.4 × 3.0 × 2.4，中心 (24.75, 3.65)。
- 停靠层：A、B、C。V 在 `ELEVATOR_DECKS` 里登记为 locked，轿厢不会下去，请求会被拒绝。

### 船员与房间的关系

- **出生点：** 6 人分别出生在自己居住舱的床位锚点 `cabin_<x>_bed`。
- **主场 homeRooms：**
  - 老周：engine_control / workshop / core
  - 林知晚：medbay / counsel
  - 苏砚：nav / bridge / dome
  - 阿荔：hydro
  - 陈默：logistics
  - 陆野：security / armory
- **公共池：** mess / hydro / dome / galley / washroom。
- **私人池：** 只有自己的居住舱。
- **调度权重：** 选择目标时按 `CREW_BODY.pools = { home 0.5, public 0.3, cabin 0.2 }` 抽取。
- **禁入规则：** `canEnter(crew, room)` 是禁入规则的唯一实现，调度器、门开合、测试都调用它。
  - 不能进别人的居住舱。
  - 不能进 vault 和 escape_bay。
  - armory 只有 lu_ye 能进。
- **跨层：** 只能乘电梯。应急爬梯不进寻路。

## 4. src/ship3d 模块改动表

**删除**（竖塔专用，不再使用）：
- `scene/hull/{Hull, HullDetails, Dome, Radiators, Engine, OathBeacon}.tsx`
- `scene/decks/props/CryoProps.tsx`
- `ui/DeckNavigator.tsx`
- D1–D10 相关的全部常量和函数：`DECK_ORDER` 旧值、`deckFloorY` 竖塔累加、`HULL.radius`、`ROOM_EXTENT`、`SHAFT`、`DOOR_Z`、`BLAST_HATCH`、`towerBounds`、`followCeilingHeight` 等。
- 其中的着色器片段先搬进新文件再删旧文件：尾焰进 `Thrusters.tsx`，誓约灯光晕进 `Beacon.tsx`。

| 模块 | 改动 |
|---|---|
| `ship.config.ts` | 重写。<br>• 类型：`DeckId = 'A' \| 'B' \| 'C' \| 'V'`；`RoomId` 用 §3 的 22 个；`RoomDef { id, zh, deck, x:[x0,x1], z:[z0,z1], y:[y0,y1], door, access, owner?, allow?, anchors, cams, zone }`。<br>• `DECKS`、`DECK_ORDER = ['A','B','C','V']`、`DOOR_LINE_Z`、`WAIT_Z`、`CORRIDOR`、`FILLERS`。<br>• 船壳：`HULL_PROFILE` / `hullHalfWidth` / `hullInner`；`roomSection(room)`，即 (z, y) 平面里「矩形 ∩ 船壳内轮廓」的多边形，x 方向取舱室范围内的最小半宽。<br>• `SHAFT_BOX`、`ELEVATOR`（§5）、`WAIT_SLOTS` / `RIDE_SLOTS`（世界坐标 x / z）。<br>• `CUTAWAY`（裁切盒、描边宽度）、`GLB`（url `/models/xingbo.glb`、节点分组前缀、锚点回退值、引擎编号映射）、`THRUSTERS`。<br>• 镜头：`CAMERAS` 与 shot 函数，改为以 aspect 为参数（§6）；`MONITOR_WALL` / `LANDSCAPE_MAP` 版面（§7）；`LIGHTS`（≤ 8）、`FURNITURE`。<br>• 校验：`checkLayout` 改为门线版；`validateShipConfig`；`canEnter`。 |
| `crew.config.ts` | 新的 homeRooms、`PUBLIC_ROOMS`；`CABIN_OF`（crew → cabin RoomId）；`CREW_SPAWN` 指向 `cabin_*_bed`；`CREW_BODY.pools`；dwell 重新调。 |
| `fx.config.ts` | 保留 P2 字段，删掉 radiator 和竖塔专用的部分。新增：<br>• `cutaway { revealTime 1.2, innerShade 0.22, edgeColor, edgeIntensity }`<br>• `sparks { burstInterval [0.5, 2.4], burstDuration 0.22, count 48, speed 2.5, spread 0.9, size, color '#bfe4ff' }`<br>• `glb { emissiveGain 1, emissive: Record<材质名, 强度>, intake 2.4 }`<br>• `gear { duration 2.5 }`<br>• `exteriorCam { orbitPeriod 40, flybyPeriod 24 }`<br>• `monitorWall { vignette, jitter { interval [6, 14], duration [0.08, 0.2], strength 0.012 }, noise }` |
| `sim/navigation.ts` | 重写为「门—廊道」寻路：锚点 → 舱内门口点 → 门外门线点 → 沿门线 → 目标门外 → 目标门内 → 锚点。同舱则直接走直线。<br>`findRoomAt(deck, x, z)` 改为按新 bounds 判断（core 和 bridge 按锚点所属层判断）。 |
| `sim/elevator.ts` | 集选控制逻辑保持不变，包括顺路改停、容量、上客窗口超时、先下后上、关门途中重开。<br>只替换坐标来源：`deckFloorY` 来自新 DECKS，V 锁定。默认起始层改为 C。 |
| `sim/crewAgent.ts` | 候梯路径：门线 → `WAIT_SLOTS[i]`。<br>上梯路径：`(ride.x, WAIT_Z)` → `(ride.x, ride.z)`，后排（i < 3）先上、前排延后 `boardStagger`。<br>出梯路径：`(ride.x, DOOR_LINE_Z)`。<br>其余状态机不变。 |
| `sim/scheduler.ts` | 按三个池加权抽取，所有候选都经过 `canEnter` 过滤，只能去自己的居住舱。<br>`pickNear` 按 DECK_ORDER 的层距加权。<br>`CrewSnapshot` 增加 `pos { x, y, z }`，供缩略导航画点用。 |
| `stage/types.ts`、`stage/ShipStageContext.tsx` → 新增 `stage/stageReducer.ts`（纯函数，可单测） | `ShotKind` 增加 `exterior` 的 `extId: 'front34' \| 'rear34' \| 'flyby' \| 'orbit'`。<br>`StageState` 增加 `gear: boolean` 和 `feeds: [ShotState, ShotState, ShotState]`。<br>API 保留：setMode / setLayout / focusDeck('A' \| 'B' \| 'C') / focusRoom / followCharacter / resetView / playCue / setGravity（后两个仍是空实现）。<br>API 新增：`setGear(deployed)`、`focusExterior(extId)`、`assignFeed(slot, shot)`。<br>导播调用 focus* 时，新机位放进 feeds[0]，原来的 feeds[0]、feeds[1] 依次下移。 |
| `stage/shotLabel.ts` | 新文案，例如「[薪] CAM-SEC-01 · 全舰剖面」「CAM-B-00 · B 生活层 · …」「CAM-EXT-03 · 右舷掠飞」。 |
| `stage/WorldContext.tsx` | 不变。如果因为类型改动需要调整，只改类型。 |
| `scene/ShipScene.tsx` | 新的组合：Starfield、Lights、`ShipModel`（glb）、`Thrusters`、`DamageSparks`、`Beacon`、`NavLights`、`SectionEdge`、`Interior`、`Crew`、`CameraRig` 或 `MonitorWall`、`Effects`、RenderStats。 |
| `scene/hull/`（新） | `ShipModel.tsx`：useGLTF 加载，调 `glbProcess.ts`；它是纯函数，负责分组、按材质 × 组合批、克隆裁切材质、生成舱门代理件、建立材质注册表。<br>`sectionSlice.ts`：纯函数，三角形切线和描边带几何。<br>`SectionEdge.tsx`。<br>`Thrusters.tsx`：沿用 P2 尾焰着色器，轴向改为 `aAxis`，长度改为 `aLen` 属性。<br>`DamageSparks.tsx`。<br>`Beacon.tsx`：E_Beacon 呼吸，加上 P2 光晕和光锥。<br>`NavLights.tsx`：EMI_navlights 的材质单独克隆后闪烁，加光晕。<br>`Gear.tsx`：useAnimations('gear_deploy')。 |
| `scene/interior/`（新，替换 `scene/decks/`） | `Interior.tsx`：分舱段合批（§8）。<br>`RoomShell.tsx`：按 roomSection 挤出的贴船壳内衬墙、横隔墙、只保留门框的前脸、地板格栅。<br>`Slabs.tsx`：按船壳平面轮廓生成楼板，升降井位置开洞。<br>`Corridor.tsx`。<br>`Fillers.tsx`。<br>`ElevatorShaft.tsx`：从 P2 改写，保留导轨、指示灯 InstancedMesh、复古轿厢。<br>`Doors.tsx`：门沿 x 方向滑开；armory 的门只对 lu_ye 打开，并带双锁指示灯。<br>`Ladder.tsx`。<br>`props/*`：P2 道具迁移进来，§8 写了每个舱的清单。<br>`decor.tsx`、`primitives.tsx`、`Screen.tsx` 原样复用，只更新 LABELS 全集。 |
| `scene/CameraRig.tsx`、`scene/cameraStep.ts` | 抽出 `useShotCamera(camera, shotState, aspect)`，主视图和监控墙的每一路画面共用。保留随轿厢同步升降的纵向 carry 逻辑。每个 Shot 可以带 `near` 和 `layers`（§6）。 |
| `scene/monitor/`（新） | `MonitorWall.tsx`：3 路 FBO 加合成场景，以及合成用的着色器（每路独立暗角和信号抖动）。`feedLayout.ts`：纯函数，计算版面矩形。 |
| `scene/Effects.tsx` | 接受 `scene` 和 `camera` 参数。竖屏监控墙时传入合成场景和正交相机，并设 `renderPriority = 2`。滤镜链不变。 |
| `scene/crew/Crew.tsx` | Html 名牌只在单视图时显示（横屏，或竖屏外观模式）。监控墙时不显示，改由每路画面角标上的「在场」名单代替。 |
| `scene/Lights.tsx` | 读新的 `LIGHTS`。 |
| `scene/batch/*` | `StaticBatch` 增加 `layer` 参数，合并出来的 mesh 设到这个 layer，原 mesh 仍在 layer 0，方便拾取。规则不变。 |
| `ui/ShipMap.tsx`（新，替换 DeckNavigator） | SVG 侧视剖面缩略图：船体剪影（来自 `HULL_SILHOUETTE`）、三层舱室矩形（按 zone 上色，封锁舱画红色斜纹）、船员色点（4 Hz 快照）、当前机位高亮。<br>点击舱室调 focusRoom，点击层标调 focusDeck，点击色点调 followCharacter。 |
| `ui/FeedTags.tsx`（新） | 每路监控画面的角标：「● REC CAM-B-03 · 餐厅 · 誓约墙」，加在场船员色签。 |
| `ui/XinTicker.tsx` | 文案改用新的 shotLabel。竖屏时位置不变（顶部 7%）。 |
| `ui/DebugPanel.tsx` | 楼层按钮改为 A / B / C。<br>新增：外观 4 个机位、起落架开关、进气环亮度和自发光增益滑条（写进运行时 FX 覆盖值）、监控墙 3 路分配下拉框、glb 来源（temp / web）显示。<br>DC 读数分别显示总计和各路（`data-testid="draw-calls"` 和 `draw-calls-feeds`）。 |
| `ShipStage.tsx` | 竖屏剖面模式渲染 `MonitorWall`，横屏和外观模式渲染单视图。glb 加载期间显示「信号接入中」占位（Suspense）。`readStageParams` 不变。 |
| `src/pages/ShipStagePage.tsx`、`src/App.tsx` | 不改。`?page=ship` 全屏，Shell 内仍是第 05 页。 |
| `public/models/xingbo.glb`（新） | glb 接入方式见 §10。 |

## 5. 电梯参数重调

行程从 P2 的约 48 m 缩短到 6.4 m（C → A），相邻两层之间只有 3.2 m。

P2 的 `ELEVATOR_TUNING.fullRunTime` 推导方式会得出 0.8 m/s，太慢，所以改为直接写绝对值：
- `speed` 1.2 m/s
- `accel` 0.8 m/s²
- `dwell` 1.5 s
- `doorRate` 1.25 /s（开或关一次约 0.8 s）
- `boardTimeout` 6 s
- `boardStagger` 0.5 s
- `capacity` 6

按梯形速度曲线推算：相邻两层约 4.2 s，C ↔ A 约 6.8 s。

`elevator.test` 用真实的 `Elevator` 跑出这些行程时长，断言：相邻层行程在 3–6 s 之间，全程 ≤ 8 s。

`scheduler.test` 的吞吐阈值按更短的行程收紧：5 个种子各跑 600 s，每个种子的候梯 p90 < 20 s，最长 < 40 s。
- 如果实测不达标，先调 `CREW_BODY.dwell` 和 `pools` 权重，不要放宽阈值。
- 调参过程和最终数值写进 FEAT-001 的 findings。

## 6. 镜头列表

所有 shot 函数都接收 `aspect`（数值），不再接收 `layout`，这样同一套函数可以给不同宽高比的监控画面用。每个 Shot 的字段是 `{ pos, target, fov, near?, layers }`。

layers 的用途：
- `L_GLB = 1`：glb 船体。
- `L_DETAIL = 2`：小道具。
- 各类镜头启用的层：
  - 外观、剖面全景、楼层特写：0 + 1。
  - 舱室、跟随：0 + 2。

### 外观（mode = exterior）

| 机位 | 说明 |
|---|---|
| CAM-EXT-01 · 3/4 前视 | 默认外观机位。右舷前上方，能看到座舱、右舷舷窗和腹部破口。 |
| CAM-EXT-02 · 3/4 后视 | 右舷后上方，能看到 4 台引擎的尾焰和残缺的 03 号电火花。 |
| CAM-EXT-03 · 右舷掠飞 | 沿 x 方向往返推轨，周期为 `FX.exteriorCam.flybyPeriod`。 |
| CAM-EXT-04 · 开场环绕 | 绕 (22, 0, 0) 水平环绕，周期为 `orbitPeriod`。 |

- 掠飞和环绕两个机位的位置由时间 t 决定，`computeShot` 接收 t 作为参数。
- 机位之间的切换沿用 P2 的指数阻尼。
- 外观机位的取景范围要包住船体包围盒：x −11（含尾焰）→ 45，y −7 → 9.8，z −14 → 14。

### 剖面

**CAM-SEC-01 · 全舰剖面：**
- 从 +z 正面看，机位略高于中线。
- 取景范围：x −4 → 46，y −7 → 9.8，按 aspect 计算距离。
- 横屏要给顶部播报条留出 `safeTop` 0.09，给底部缩略导航留出 `safeBottom` 0.19。
- `near` 取到 z = 9 平面之前。

### 楼层特写

**CAM-A-00 / CAM-B-00 / CAM-C-00：** 从本层的船尾—右舷侧，以 3/4 斜角顺着甲板看过去。
- 机位：约 (中心 x − 14, 层中线 y + 0.6, 16)。
- 看点：(中心 x + 4, 层中线 y − 0.2, −1)。
- 竖屏和横屏各用一个 fov。具体数值写在 `CAMERAS.deck` 里，以截图为准微调。

### 舱室

**CAM-<层>-NN：** 每个舱室至少 1 个机位，编号在同一层内按舱室顺序连续排。火种库是 CAM-V-01 和 CAM-V-02。

机位规则（由 §9 的 cameraOcclusion 测试强制检查）：
1. 机位放在切面外侧，z ≥ 7.0。y 在舱室竖向范围之内。x 在舱室 x 范围之内，可以向两侧各外扩 1 m。偏航角 ≤ 25°。
2. 机位的 `near` 等于沿视线方向到 z = 5.05 平面的距离减 0.1，这样廊道上的东西不会挡在镜头前。
3. 镜头到舱内采样点的连线不能穿过任何遮挡物。采样点是：各锚点的头部高度、舱室中心、后墙 3×3 网格。遮挡物包括：门框立柱和门楣、横隔墙端头包边、廊道栏杆、Filler 方块、井道框。
   - 细立柱最多允许挡住 10% 的连线。
   - 门牌和警示条一律不允许挡。

各舱建议的机位：
- 每间居住舱：1 个（床与信物）。
- mess：2 个（「誓约墙」正对左舷后墙，「长桌」斜俯）。
- bridge：3 个（空船长席、投票祭台、驾驶席看座舱玻璃）。
- core：2 个。
- security：2 个（监控墙；对接口和脱离闸）。
- vault：2 个（储存罐长廊；破口和纪念墙）。
- 其余舱室：各 1 个。

### 跟随

**CAM-TRK-<crew>：**
- 走动时：机位 (p.x, p.y + 1.8, max(p.z, 4.9) + 6.5)，看向 (p.x, p.y + 1.0, p.z − 0.5)。`near` 截到 z = max(p.z + 0.8, 5.05) 之前。
- 电梯流程中（候梯、上梯、乘梯、出梯）：机位 (24.75, carY + 1.6, 10)，看向 (24.75, carY + 1.0, 3.65)，正对 −z。`near` 截到 z = 5.0。这样廊道楼板的前沿和门框都在近裁面之前，P2 那种「楼板扫过画面」的问题从几何上就不会出现。
- 乘梯时沿用 `cameraStep` 的纵向 carry。

## 7. 两种布局

### 横屏 landscape 16:9（1920×1080）

- 单个 Canvas 单视图。默认机位是 CAM-SEC-01，剖面模式。
- 底部是 `ShipMap` 条，`LANDSCAPE_MAP` 矩形为 x 0，y 880，w 1920，h 200，背景半透明。
  - 显示各船员当前所在位置。
  - 舱室、层标、色点都可以点击，分别调用 focusRoom、focusDeck、followCharacter。
- 船员 Html 名牌照常显示。
- 后期效果沿用 P2 的完整链：Bloom、扫描线、噪点、偶发 Glitch、暗角、色调映射。

### 竖屏 portrait 9:16（1080×1920），「薪」监控墙

版面（设计坐标）：

| 区域 | 位置 | 内容 |
|---|---|---|
| 顶部 0 → 134 | — | XinTicker 播报条 |
| 134 → 384 | x 0，w 1080，h 250 | `ShipMap` 横向全舰缩略导航：迷你剖面加船员位置点 |
| feed 0 | x 24，y 400，w 1032，h 488 | 监控画面 |
| feed 1 | y 904，其余同上 | 监控画面 |
| feed 2 | y 1408，其余同上 | 监控画面 |

**实现（已定：FBO 多相机加合成场景）：**
- 每路画面一个 `PerspectiveCamera`，加一个 `WebGLRenderTarget`（HalfFloatType，尺寸 = 画面像素 × dpr）。
- `useFrame(priority 1)` 里按各路 shot 把主场景渲染进各自的 FBO。
- 合成场景是一个独立的 `THREE.Scene`，里面放 3 张带 FBO 贴图的四边形和一个正交相机。合成着色器负责每路的暗角、偶发的横向撕裂和信号抖动（参数在 `FX.monitorWall`）。
- `EffectComposer` 的参数设为 `scene = 合成场景`、`camera = 正交相机`、`renderPriority = 2`。这样 Bloom、扫描线、噪点、Glitch 在整块墙上只跑一次。
- 角标和在场名单（`FeedTags`）是 DOM 叠层。

**为什么不用 drei View 或直接 scissor：**
- drei View 与 EffectComposer 不兼容，后期只会作用在默认场景上。
- 直接 scissor 绘制会绕过后期效果。
- FBO 方案下，`gl.info`（autoReset = false）会把 3 路画面一起计入 DC 读数，正好可以拿来做性能证据。

**各路画面的来源与切换：**
- 默认 3 路：CAM-B-01 餐厅誓约墙、CAM-B-?? 舰桥空船长席、CAM-A-?? 生态中庭。
- 导播接口 focus* 和调试面板会把新机位推进 feeds[0]，原来的画面依次下移。`assignFeed(slot, shot)` 可以直接指定某一路。
- 竖屏外观模式：退回单视图全幅外观，缩略导航保留。

**其他：**
- `?layout=portrait|landscape` 和 `?debug=1` 的行为不变。
- 运行时 `setLayout` 会在单视图和监控墙之间切换。

## 8. 美术迁移与 draw-call 预算

### 预算与手段

预算目标：
- 横屏剖面全景 ≤ 400。
- 竖屏监控墙 3 路合计 ≤ 600。
- 外观 ≤ 300。
- 动态光 ≤ 8。

手段：
- **glb：** 按「材质 × 裁切组」合并静态部分，约 45 个 DC。起落架收起且没有在播放动画时，把 4 条腿设为不可见，舱门用合并进 shell 组的静态代理件代替。只有展开或收起的过程中才显示带动画的原件（临时多约 130 个 DC，仍然 ≤ 300）。
- **内部合批：** 按「层 × 舱段」划分，每层分为船尾段（x < 23.5）和船首段（x > 26）两段，舰桥、核心、火种库、升降井和廊道各自单独一段，共约 10 段。每段两个 `StaticBatch` 根：
  - `structure`（layer 0）：墙、楼板、大家具、屏幕、灯。
  - `detail`（layer 2）：工具、书、瓶子、叶片、线缆、小仪表、铭牌。
- **各镜头的 layers：** 全景和楼层镜头不渲染 detail 层，舱室和跟随镜头不渲染 glb 层（舱室后墙已经挡住了船壳）。
- **重复件：** 储存罐、爬梯横档、居住舱的同款家具、廊道灯，用 InstancedMesh 或在合批里合并。
- **材质：** 尽量共用 P2 的缓存材质（`panelMaterial(zone)`、`crtMaterial`、`signMaterial` 文字图集、`hazardMaterial`），不要为每个舱室新建材质。

预估：全景约 45 + 10 × 22 + 动态 30 ≈ 300，每路舱室画面约 120，竖屏最坏情况（feed 0 放全景）约 300 + 2 × 120 = 540。

**降级顺序：** 如果实测超出预算，按以下顺序处理：
1. 把更多小件移到 detail 层。
2. 把舱段合并成整层，作为 structure 的合批根。
3. 竖屏监控画面的渲染比例降到 0.75。

每一步都要在 FEAT findings 里记录调整前后的 DC。

### 光源

LIGHTS 共 8 盏：
- ambient、hemisphere、星光 directional
- 点光：hydro（A）、mess（B）、core、bridge、C 层居住廊道中段

其余照明全部用自发光加 Bloom。

### 各舱道具（迁移自 P2 的组件 → 新的舱内局部坐标）

局部坐标的约定：原点在舱室地板中心，+x 指向船首，+z 指向廊道一侧。

| 舱室 | 道具 |
|---|---|
| engine_control | P2 EngineControlProps：5 块指针仪表、拨杆排、CRT、阀门手轮。另加推力 / 重力总控台。 |
| workshop | P2 WorkshopProps：扳手墙、工作台加虎钳、车床、零件架。 |
| hydro | P2 HydroProps：种植架、滴灌管、补光、水雾粒子。顶部天窗对应外观的中庭窗带。 |
| security | P2 SecurityProps：4×2 CRT 监控墙、封锁闸台。另加：脱离闸红色拉杆；天花 x ≈ 19.3 处已封死的对接口（圆形舱盖加 4 根封焊横杆）；火种库封锁闸控制台。 |
| armory | 新做：双重门锁（门两侧红绿锁灯、读卡器）、2 排武器架（程序化步枪轮廓盒）、弹药柜（编号抽屉）、黄黑地贴。门常闭，只为 lu_ye 打开。 |
| dome | P2 DomeProps：全息星图、望远镜。另加通往观星泡的爬梯（外观 x 27.4）。 |
| nav | 苏砚的全息星图台，P2「薪」环和「眼」移到这里（「薪」核心），拨杆排，誓约灯桅杆和传感器转塔的根部管线（x 31.3 / 33.3）。 |
| bridge | P2 BridgeProps：空船长席放在 x ≈ 37.5，投票祭台在 x ≈ 40，两个驾驶席面向座舱。A 层高度有栏杆和楼梯平台。 |
| core | P2 CoreProps：环形反应堆放在 B+C 挑高的坑里，B 层高度有检修走道和栏杆，控制台和仪表。 |
| logistics | P2 LogisticsProps：货架、货签箱、配给台、EVA 服架。左舷气闸圆门在 x 13 → 15.5，贴后墙。 |
| medbay | P2 MedbayProps：诊疗床、扫描拱、输液架、心电监护屏、药品柜。 |
| counsel | P2 CounselProps：两张对坐的沙发或扶手椅、书架、落地灯。 |
| galley | P2 GalleyProps。 |
| mess | P2 MessProps：长桌、长凳、吊灯、餐盘。誓约墙在左舷后墙（z = −6.5 一侧），「船不灭 · 人不绝 · 薪火不熄」正对剖面镜头。 |
| washroom | 新做：2 个淋浴隔间（磨砂板）、洗手台加镜子、毛巾架、排风格栅。 |
| 6 间居住舱（共用 `CabinBase`） | 床、小桌、储物柜、个人终端、舷窗内侧框。个人信物如下：<br>• 老周：床头挂一把磨穿纹路的合金扳手，其余极简。<br>• 陆野：封锁闸的物理钥匙挂在墙钩上，床铺叠成军营式的方块。<br>• 林知晚：褪色的听诊器、一摞书、一盆小盆栽。<br>• 阿荔：满舱植物、补光灯条。<br>• 苏砚：墙上贴满手绘星图（程序化线稿贴片）、冷色台灯。<br>• 陈默：整齐的编号收纳箱、标签。 |
| escape_bay | 2 个逃生舱（圆柱舱体，各 3 座，舱门朝左舷弹射口）。01 完好，绿灯。02 受损：舱门变形、灼痕、红色故障灯闪烁。舱坞门锁闭。 |
| vault（封锁） | 新 `VaultProps`：<br>• 储存罐：冷蓝色，InstancedMesh，分基因库、冷冻胚胎、种子样本三区。<br>• 左端（船尾侧 x ≈ 12.5）：文明档案机柜。<br>• 右端（x ≈ 25.5）：纪念墙，210 个名字用程序化文字图集排成细小的行。<br>• 长明灯：暖色，FX 呼吸。<br>• 破口在右舷下角，x ≈ 18.2，z ≈ +3.6，y ≈ −6.3：附近的储存罐熄灭、结霜，地面有霜贴片。<br>• 升降井停靠口：封锁闸加 4 根红色横杆。 |

### P2 餐厅特写被遮挡的原因与修法

**原因：**
- 在 P2 的 `RoomShell.tsx` 里，右侧分舱（餐厅是 D4-R）靠电梯井的隔墙在 x ≈ +1.5 → 1.75。门洞开在 `DOOR_Z = 2.7`，只比敞开的前沿 z = 4.5 靠后 1.8 m。
- 门洞上有粗门框、门楣两面的黄黑警示条，还有门牌「D4-R 餐厅」，挂在 y = DOORWAY.height + 0.42 ≈ 2.82。
- 餐厅机位 0（「誓约墙」）在 pos [4.5, 2.2, 6.5]，fov 50，到这道门洞只有 3.8 m。横屏下水平半视角约 40°，所以 x ≈ 1.6 的门牌和警示门楣落在画面左侧的近景里，高度又接近机位，正好横在誓约墙前面。
- 竖屏的 `roomPullback` 1.45 会把机位拉远，所以这个问题主要出现在横屏。

**修法**（新外壳从结构上排除这种情况）：
1. 朝镜头的前脸（z = 4.9）只有细门框。门牌、舱号、警示条一律不放在 z > 4.6 的竖直面上：
   - 舱号挂在左舷后墙上。
   - 门号做成廊道地面贴片。
   - 警示条只铺在门槛地面上。
2. 舱室之间的横隔墙在前脸处只做 0.12 m 的薄包边，不挂任何东西。
3. 所有舱室机位都要满足 §6 的规则 1 和规则 2，并通过 cameraOcclusion 测试。餐厅的两个机位作为显式用例写进测试。

## 9. 测试改动清单（`src/ship3d/__tests__/`）

| 文件 | 处理 |
|---|---|
| `config.test.ts` | 重写。<br>• 把甲板规格表逐行转写成测试里的期望表（Y→z 已换算），断言每个 RoomId 的 x / z / y 范围、所属层、主人、access 与表一致。<br>• 三层的 y 范围、升降井和爬梯范围、居住舱尺寸（船尾 3 间 3.5 × 4，船首 3 间 3.1 × 4）。<br>• 同层舱室互不重叠；门在舱室前脸上，且离边界 ≥ 0.6；候梯区内没有门。<br>• `roomSection` 的多边形全部落在 hullInner 之内；廊道门线和胶囊的净空。<br>• LIGHTS ≤ 8；FX 只由 fx.config 导出；`?raw` 读源码，确认没有 `uTime * 数字` 这样的字面量，扫描范围扩展到新的着色器文件。<br>• checkLayout 的正例和反例。 |
| `navigation.test.ts` | 重写。<br>• 任意两锚点之间的路径都经过门，且路径线段不穿过任何墙段的包围盒。<br>• 每个锚点都可达。<br>• 路径点都在本层的廊道或舱内，并且在 hullInner 之内。<br>• `findRoomAt` 的判断正确。 |
| `elevator.test.ts` | 改为 A / B / C 三层，V 锁定，覆盖集选、顺路改停、容量、超时、关门途中重开。新增行程时长断言（§5）。 |
| `crewAgent.test.ts` | 更新：呼梯被拒（目标是 V）后回到 idle；上下梯的路径都经过门线。 |
| `scheduler.test.ts` | 重写。<br>• 6 人出生在各自的居住舱。<br>• 600 s × 5 个种子：每一帧 `roomOf(a)` 都满足 `canEnter`，即不进别人的居住舱、不进 vault 和 escape_bay，armory 只有 lu_ye 进过。<br>• 跨层必须经过 waitingElevator → riding → exiting；不出现瞬移。<br>• 每人至少移动 2 次；p90 < 20 s，最长 < 40 s。<br>• 候梯者之间、乘梯者之间间距 ≥ 0.8。 |
| `followShot.test.ts`、`followCamera.test.ts` | 更新为新的跟随机位：电梯流程的 carry 偏差 < 2 cm；`near` 平面始终位于被跟随者之前；视线不被同乘者遮挡。 |
| `shots.test.ts` | 更新。<br>• 全景在横屏、竖屏监控画面两种 aspect 下都包住船体包围盒，且避开安全区。<br>• 4 个外观机位都包住船体。<br>• 楼层镜头能看到本层全部舱室中心。 |
| `cameraOcclusion.test.ts`（新） | 按 §6 的规则 1–3，对每个舱室机位做射线与 AABB 遮挡检测。餐厅两个机位是显式用例。 |
| `shotLabel.test.ts` | 更新文案。 |
| `buildBatches.test.ts` | 保留，新增 `layer` 参数的用例。 |
| `glbProcess.test.ts`（新） | 用合成的 Group 测试：节点分组、按「材质 × 组」合批的数量、裁切材质是克隆出来的（不污染源材质）、起落架代理件、导航灯材质被隔离。 |
| `sectionSlice.test.ts`（新） | 立方体和圆柱的平面切线：线段数量、闭合、位置。 |
| `stageReducer.test.ts`（新） | feeds 下移、assignFeed、setGear、setMode 和 resetView 的默认值、外观机位。 |
| `feedLayout.test.ts`（新） | 监控墙的 3 路画面矩形互不重叠，在画布内，并避开播报条和缩略导航。 |
| `src/__tests__/pageParam.test.ts` | 不动，必须继续通过。 |

## 10. glb 接入与临时 glb

1. **FEAT-002 开始时：** 检查 `art/ship/export/READY.json`。
   - 存在：读取它（材质、锚点、坐标说明），把 `art/ship/export/xingbo_web.glb` 复制到 `public/models/xingbo.glb`。
   - 不存在（规划时就不存在）：先把 `art/ship/xingbo_v4.glb`（14.6 MB，89 个节点、307 个 primitive、33.7 万个三角面、40 个材质，含 `gear_deploy` 动画）复制过去。
   - 两种情况都要写 `public/models/xingbo.source.json`：`{ source, sha256, copiedAt, ready: bool }`。调试面板会显示这个来源。
2. **代码不依赖具体材质名：**
   - 节点分组按前缀匹配。
   - 材质注册表按名字取：自发光材质名以 `E_` 开头。如果 READY.json 里给了别名，就加进 `GLB.materialAlias`。
   - 锚点用 `getObjectByName` 读取。读不到就用 config 里的回退值，并在开发模式下 `console.warn`。
3. **最终验证之前（FEAT-004 收尾和 finalize 步骤各做一次）：** 重新检查 READY.json。
   - 存在：换成 `xingbo_web.glb`，更新 source.json，然后重跑构建、测试、DC 扫描和截图。
   - 不存在：在报告里写明「仍在使用临时 glb（xingbo_v4.glb）」。
4. **v4.3 改动：** 前起落架改为向前折叠、铰点在 x ≈ 35.5，右舷舰名上移。这些是外观模型的事。当前的临时 glb 里 `GEAR_fl/fr` 仍在 x = 33，内部布局不依赖起落架的具体位置。只要求起落架舱的 Filler 与 v4.3 一致。

## 11. 交付与验证证据（汇总到 `.agents/tasks/verify-p3.md`）

- `npm run build` 0 错误；`npm test` 全部通过。
- **DC 表：** 读数来自 `[data-testid=draw-calls]`，竖屏另外看 `draw-calls-feeds`。每个机位等 ≥ 20 帧后读数。覆盖：
  - 横屏全景
  - 竖屏监控墙：默认 3 路，以及最坏情况 feed 0 放全景
  - 4 个外观机位，以及起落架展开过程中
  - 3 个楼层镜头
  - 全部舱室机位
  - 跟随乘梯
- **截图**（`.agents/screenshots/p3/`）：
  - 外观 4 个机位，加一张起落架放下的
  - 横屏全景
  - 竖屏监控墙
  - 3 个楼层镜头
  - 全部舱室主机位，餐厅两个机位必须单独看，确认没有遮挡
  - 火种库 2 个机位
  - 跟随乘梯序列
  - 03 号引擎电火花特写
- **控制台：** console error 和 pageerror 均为 0。`?page=toString` 和 `?page=__proto__` 都回退到 Live 页。
- **基线哈希比对：** 对照 `p3-baseline.sha256.json`，列出新增、修改、删除的文件。`package.json` 必须未改；`art/**` 没有被本工作流写入。
- **glb 来源：** 写明是 temp 还是 web。
- **清理：** 临时脚本和临时目录都已删除，5174 端口无监听。
