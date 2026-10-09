# Implementation Plan：红船号 3D 舞台 · P1 修复 + P2（美术与常驻动效）

## 0. 前提与约定（所有步骤通用）

- 根目录 `d:\Projects\redship`（Windows / PowerShell / Node v24）。**不是 git 仓库**：不要 git init、不要提交。**不使用 worktree**，所有路径都写绝对路径。
- 改动基线已记录：`d:\Projects\redship\.agents\tasks\p2-baseline.sha256.json`（`src/**` 共 60 个文件加 `package.json`，规划阶段生成）。不要覆盖这份基线；收尾时用它比对改动范围。
- 构建：`npm run build`（`tsc -b && vite build`）。单测：`npm test`（`vitest run`，node 环境，测试位置 `src/**/__tests__/*.test.ts`）。两者每个 FEAT 结束都必须通过。
- 浏览器验证：临时 Playwright 脚本放 `%TEMP%\ship3d-p2-verify\`，在那里执行 `npm i playwright@1.55.0`（浏览器已缓存在 `%LOCALAPPDATA%\ms-playwright`）。用后台子进程启动 `npm run dev -- --port 5173 --strictPort`，Chromium 加 `--use-angle=swiftshader --enable-unsafe-swiftshader`，带 `?page=ship&debug=1&layout=portrait|landscape` 打开，从 `[data-testid=draw-calls]` 读 DC。截图存 `d:\Projects\redship\.agents\screenshots\p2\`，结束时 `taskkill` 关掉 dev server，再确认 5173 端口已经没有监听，最后删掉临时目录。
- 源码是 UTF-8（含中文）。用编辑工具改，不要用 PowerShell 重定向写源码。
- 不引入外部模型 / 贴图 / 新 npm 依赖。贴图用 `CanvasTexture` 或着色器程序化生成。后期效果只用 `@react-three/postprocessing@2.19.1` 已导出的 `Scanline` / `Noise` / `Glitch` / `Vignette` / `Bloom`。
- 光源总数 ≤ 8（`LIGHTS` + `config.test.ts` 已有断言），新增氛围一律用自发光 + Bloom。

## 1. D8（休眠墓园）冻结清单：本轮视觉与逻辑必须保持不变

用户正在重新设计 D8 的剧情。以下内容**不改几何、不改道具、不改 RoomId / 封锁逻辑，不加美术和动效**；只允许为了性能被 StaticBatch 合并，合并后外观必须一致：

- `src/ship3d/scene/decks/props/CryoProps.tsx`：`CryoProps`、`FrostPods`、`TIERS` / `BACK_X` / `SIDE_Z`、`POD_GEO`。整个文件只允许包一层 `<StaticBatch>`（InstancedMesh 本来就保持原样）。
- `ship.config.ts` 中的 `ROOMS.cryo`（id、zh、sealed:true、anchors:[]、cams）、`DECKS.D8`、`BLAST_HATCH`、`ELEVATOR_DECKS` 和 `isDeckLocked` 的推导逻辑。
- `scene/hull/Hull.tsx`：`BACK_D8`、`BREACH`、`Breach()`（破口面板、撕裂碎片、冷霜光），以及 `deckRadius('D8')` 的装甲加厚。新的船壳细节（面板线贴图、铆钉、编号、警示条、管线、航行灯）**不得**放在 D8 段（y ∈ [deckFloorY('D8'), deckTopY('D8')]）。D8 段的船壳材质继续用 P1 的无贴图材质：给 D8 单独建一个材质实例，或者不给它 map。
- `scene/decks/ElevatorShaft.tsx`：D8 停靠口的 4 根红色封锁横杆、`BlastHatch()`（封锁闸属于封锁逻辑的视觉呈现，保持原样）。
- `RoomShell` 对 `cryo` 必须渲染与 P1 完全相同的外壳。实现方式：把 P1 的 RoomShell 原样保留为 `LegacyRoomShell`，`cryo` 走它。
- 不做墓园冷雾和其他 D8 专属动效。

## 2. 关键设计决策

1. **静态几何合批：自研 `<StaticBatch>`，不改各 props 的写法。** 新建 `scene/batch/StaticBatch.tsx` 和纯函数 `scene/batch/buildBatches.ts`。挂载后（useLayoutEffect）遍历子树，把静态 Mesh 按「批次键」分组，用 `BufferGeometryUtils.mergeGeometries` 合并成每组一个 Mesh，原 Mesh 设 `visible=false`。批次键规则：
   - `MeshStandardMaterial`、不透明、无贴图：键为 `std|metal|rough|emissive|ei|toneMapped|side|flat`，底色烘进顶点色（`vertexColors: true`）。这样同一舱内不同颜色的灰盒会合成一两个 draw call。
   - 其它材质（ShaderMaterial / MeshBasic / 带贴图）：按 `material.uuid` 分组，原材质直接复用。所以共享的着色器材质（CRT 屏、热光等）也能合批。
   - 排除：`InstancedMesh`、`Points`、`Line`、`transparent`、`userData.noBatch`、嵌套在另一个 StaticBatch 里的节点。
   - 几何统一转成非索引，只保留 `position` / `normal` / `uv`（缺 uv 的补 0），再加 `color`。合并几何相对 batch 根节点计算矩阵，所以 batch 可以放在会旋转的组里（例如核心环）。
   - 卸载或 StrictMode 二次执行 effect 时，dispose 合并几何并恢复原 Mesh 的可见性。
   - 理由：P1 有约 600 个独立 `<B>/<Cy>/<Sp>` mesh，这是 672 DC 的主体。drei `<Merged>` 要改写全部道具，InstancedMesh 不适合异形件；按材质 / 顶点色合批对现有写法零侵入，测试也只需针对一个纯函数。
2. **所有常驻动效都由一个共享时间 uniform 驱动。** 新建 `scene/fx/fxClock.ts`，导出 `FX_UNIFORMS = { uTime, uPower }`，由 `<FxClock/>` 每帧更新一次。CRT 屏、尾焰、热光、核心能量、星云、航行灯、全息、誓约灯都引用这个对象。每块屏的相位在着色器里由世界坐标哈希得出，不需要逐屏的 JS 材质，所以能合批。
3. **动效参数集中到新文件 `src/ship3d/fx.config.ts`**，不 import 任何东西，避免和 ship.config 循环引用。原 `ship.config.ts` 里的 `FX` 整段移过去，消费方改成从 `../fx.config` import，ship.config 不 re-export。颜色在组件里取 `PALETTE`。
4. **多人轿厢采用「集选控制」（collective control）**：同向运行时停靠沿途有同向呼叫、且未满载的楼层。候梯位和轿厢站位都按船员序号固定分配（`index → slot`），保证唯一，同时走位是直线列，不会交叉穿模（详见 A1 / A2）。
5. **候梯区布局：** 门线 `DOOR_Z=2.7` 是层内横移的通道，必须保持畅通，所以两排候梯位分在门线两侧：A 排在电梯井前厅 z = DOOR_Z − 0.8 = 1.9，B 排在门线前方 z = DOOR_Z + 0.8 = 3.5；列 x ∈ {−0.8, 0, 0.8}。两排都从门线直接进出，互不穿越；|x|+0.35 ≤ 1.15 < 1.3，排距 1.6、列距 0.8 都 ≥ 0.8。D2 空船长椅原在 z=3.85，会和 B 排冲突，移到 z=4.8（底座半径 0.85，前沿 3.95 > 3.85），由碰撞校验保证。
6. **跟随镜头防遮挡：** 角色处于 `waitingElevator | boarding | riding | exiting` 时，机位抬高并俯视（`FOLLOW_OFFSET[layout].elevatorPos`）。由纯函数 `followShot()` 计算（移进 ship.config，与其它 shot 函数并列），并用单测验证视线不被候梯人群挡住。
7. **`?page=` 解析：** 抽出纯函数 `src/pageParam.ts`，内部用 `Object.hasOwn`。`tsconfig.app.json` 的 `lib` 补 `"ES2022.Object"`，target 不变。
8. **WorldContext 拆成两个 context：** `WorldCtx`（world 和 setSnapshot，value 用 useMemo 固定，永不变化）与 `SnapshotCtx`（4 Hz）。`useShipWorld()` 只返回稳定部分，新增 `useWorldSnapshot()`。Canvas 内只有不需要快照的组件（Crew、CameraRig、ElevatorCar、门、指示灯）读 world，不再 4 Hz 重渲染。
9. **监控滤镜**用 `Scanline` + `Noise` + `Glitch`（`GlitchMode.SPORADIC`，强度极低）+ 现有 `Vignette`，全部放在同一个 EffectComposer 里。postprocessing 会把它们合并进一个 EffectPass，不额外增加 draw call。`FX.monitor.enabled` 可以关掉整组滤镜。
10. **调试自动化钩子：** 仅在 `?debug=1` 时 `window.__ship3d = api`，供 Playwright 精确切机位并读取 DC。

## 3. Draw call ≤ 400 的具体手段与预算（剖面全景 CAM-SEC-01，竖屏）

| 组 | P1 估计 | P2 手段 | P2 预算 |
|---|---|---|---|
| 舱室外壳和道具（13 舱，D8 除外） | ~450 | 每舱一个 `<StaticBatch>`，顶点色合批；屏幕用共享 CRT 材质（每色 1 个）；誓约灯 / 「薪」环等逐帧动画改成 uTime 着色器后一并合批 | 13 × ≤ 9 ≈ 120 |
| D8（冻结） | ~25 | 只包一层 StaticBatch（外观不变） | ≤ 12 |
| 楼板 + 电梯井 + 轿厢 + 封锁闸 | ~90 | 楼板 / 前沿亮边合成 1 个几何；井框、门框、指示灯合批；轿厢内部合批；轿厢门、楼层门、指示灯各用 1 个 InstancedMesh | ≤ 25 |
| 船壳 + 环带 + 窗带 + 管线 | ~45 | 前 / 后壳各合成 1 个几何（D8 段单独材质）；面板线和编号走贴图（0 DC）；铆钉 / 加强筋 / 航行灯用 InstancedMesh；线缆束和天线合批 | ≤ 30 |
| 穹顶 + 誓约信标 | ~12 | 肋条合批；信标结构合批；光晕 sprite 和光锥各 1 | ≤ 10 |
| 引擎 + 尾焰 + 激波环 | ~16 | 4 道尾焰合成 1 个几何（着色器按顶点属性 flameId 计算脉动），焰芯 1、激波环 1、喷口结构合批 | ≤ 10 |
| 散热翼 | ~16 | 框架、肋、连接臂合批；热光板 1（着色器） | ≤ 6 |
| 星空 + 星云 | 3 | 3 层 Stars + 1 个星云球 | 4 |
| 船员 | 12 | 保持（6 × 2） | 12 |
| 后期 | ~15 | Bloom mipmap 加 1 个 EffectPass（扫描线、噪点、故障、暗角、色调映射） | ≤ 20 |
| **合计** | 672 | | **≤ 250，留 150 余量** |

外观模式下舱室组隐藏（P1 已有）。楼层 / 舱室特写依靠 three 的视锥裁剪：合并几何按舱划分，`computeBoundingSphere` 必须正确。DC 的证据来自 Playwright 读到的 `[data-testid=draw-calls]`，必须覆盖：剖面全景（竖屏 / 横屏）、外观全景、D4 楼层、D10 核心、跟随乘梯。所有数字都要 ≤ 400。

## 4. 实现步骤（按依赖排序；一个 FEAT 对应一组）

### A. P1 审查问题修复 + 配置基础（FEAT-001，纯逻辑 / 配置，全部有单测）

- [ ] A0. 新建 `src/ship3d/fx.config.ts`，把 `FX` 整段从 ship.config 移入，并补齐 P2 各段的默认值（见第 5 节）。更新所有 `FX` 消费者的 import：`scene/hull/Dome.tsx`、`Engine.tsx`、`Radiators.tsx`、`scene/Starfield.tsx`、`scene/Effects.tsx`、`scene/decks/Screen.tsx`、`props/LivingProps.tsx`、`props/PowerProps.tsx`、`scene/crew/Crew.tsx`。
      Files: `src/ship3d/fx.config.ts`（新）、`src/ship3d/ship.config.ts`，以及上述消费者。
      Verify: `npm run build` 0 错误；`npm test` 全绿。
- [ ] A1+A2. **候梯位 + 多人轿厢**（review #1 #2）。
      - `ship.config.ts`：`ELEVATOR` 改为 `{ car:{w:2.6,h:3.0,d:2.6}, capacity:6, speed:4, accel:2.5, dwell:1.2, doorRate:1.6, boardTimeout:6, boardStagger:0.5 }`，删除 `waitSpacing`。新增 `WAIT_SLOTS: Vec3[]`（相对本层地板；下标 0–2 是 A 排 z=DOOR_Z−0.8，下标 3–5 是 B 排 z=DOOR_Z+0.8；列 x = (i%3−1)·0.8）和 `RIDE_SLOTS: Vec3[]`（相对轿厢；下标 0–2 后排 z=−0.45，下标 3–5 前排 z=+0.45；列 x 同上）。新增 `ELEVATOR_DOOR = { halfOpen: car.w/2 − 0.1, frameX: car.w/2 + 0.05, frameH: car.h + 0.1 }`，全部由 `ELEVATOR` / `SHAFT` 派生。
      - `sim/elevator.ts` 重写为集选控制。状态：`dir: 'up'|'down'|null`；`requests: Map<CrewId,{from,to,state:'waiting'|'onboard'}>`；`stopDeck`。规则：
        - 目标：当前方向前方最近的「有 onboard 乘客到站」或「有同向 waiting 且未满载」的楼层。前方没有时，若后方有请求则反向，否则 idle。
        - 运行中出现可停靠的新同向呼叫，且剩余距离 ≥ v²/(2·accel) 时，改停该层（顺路接人）。
        - 到站后先下后上：`isArrived` 只对本层下客者为真，全部 `release` 之后 `isBoardable` 才对本层同向（或空载时任意方向）、未超载的等候者为真。
        - 关门条件：下客全部完成、上客全部完成或超过 `boardTimeout` 被剔除（剔除者保持 waiting），再停留 `dwell`。
        - 封锁层、同层、重复请求一律拒绝。
        - 保留 `y`、`v`、`phase`、`door`，新增 `passengers(): CrewId[]`、`load`、`dir`、`targetDeck`。
      - `sim/crewAgent.ts`：`waitSlot(deck)` 改用 `WAIT_SLOTS[index]`。上梯路径 = `[(slot.x, DOOR_Z)?, (ride.x, z_ride)]`：A 排直接 −z 进入，B 排先到门线再 −z 进入。B 排在 `isBoardable` 后延迟 `boardStagger`，避免和 A 排同列追尾。乘梯时 `pos = (ride.x, elevator.y, ride.z)`。出梯路径 = `(ride.x, DOOR_Z)`，前排先出，后排延迟 `boardStagger`，之后 `planWalk`。
      - `sim/scheduler.ts`：`WorldSnapshot.elevator.passenger` 改为 `passengers: CrewId[]`，再加 `load`、`dir`。同步修改 `ui/DebugPanel.tsx` 的显示。`CREW_BODY.dwell` 调到 `[10, 26]`。
      - `scene/decks/ElevatorShaft.tsx`：门框的位置和高度改用 `ELEVATOR_DOOR`，轿厢尺寸跟随 `ELEVATOR.car`（仅做尺寸派生，美术留给 FEAT-004）。
      - 测试：重写 `__tests__/elevator.test.ts`，覆盖单程单调且不超速、顺路接同向（上行途中 D5→D3 的请求在 D2 之前被接上，且全程 y 不回头）、反向请求不在途中停靠、容量（构造参数 capacity=2 时第 3 人不可上）、拒绝 D8 / 重复 / 同层请求、D8 从不开门、上梯超时后关门且该请求之后仍会被服务。扩展 `scheduler.test.ts`：保留原断言，并对 seed 1..5 各跑 600 s，要求单次候梯时长 < 35 s；同层 waiting 船员两两间距 ≥ 0.8；同轿厢乘客两两间距 ≥ 0.8；waiting 船员 |x| < 1.3。新增 `config.test.ts` 用例：RIDE_SLOTS 加胶囊半径在轿厢内，轿厢在井内，WAIT_SLOTS 两两 ≥ 0.8、|x|+r < 1.3，且距门线 |z−DOOR_Z| ≥ 0.7。
      Files: `ship.config.ts`、`crew.config.ts`、`sim/elevator.ts`、`sim/crewAgent.ts`、`sim/scheduler.ts`、`ui/DebugPanel.tsx`、`scene/decks/ElevatorShaft.tsx`、`__tests__/elevator.test.ts`、`__tests__/scheduler.test.ts`、`__tests__/config.test.ts`。
      Verify: `npm test` 全绿；`npm run build` 通过。
- [ ] A6. **呼梯失败回退**（review #6）。`CrewAgent.update` 返回 `'arrived' | 'aborted' | null`。`elevator.request()` 返回 false 时清空 target 和 path，回到 idle，`dwell = 1~2 s`，返回 `'aborted'`；调度器收到后删除目标锚点的占用。测试 `__tests__/crewAgent.test.ts`：手动 `startTrip` 到 D8（用自造的 target pos），推进到候梯位后断言回到 idle 并返回 aborted；用 world 验证占用表被释放，下一轮能重新选目标。
      Files: `sim/crewAgent.ts`、`sim/scheduler.ts`、`__tests__/crewAgent.test.ts`（新）。Verify: `npm test`。
- [ ] A4. **家具 / 锚点解耦 + 碰撞校验**（review #4）。`ship.config.ts` 新增 `FURNITURE: Partial<Record<RoomId, FurnDef[]>>`，`FurnDef = { id, pos: Vec3, size: Vec3, solid?: boolean }`，相对本层地板，pos 是底面中心。所有落地家具都登记在这里：导航席、舵控台、观测台、空船长椅、祭台、灶台、备餐台、冷藏柜、长桌、诊疗床、医护台、药品柜、扶手椅（solid:false）、茶几、书架、床、隔板、沙发、货架、箱子、EVA 服架、终端、控制台、闸门控制柱、工作台、车床、零件架、仪表台、读数柱、核心控制台。`BRIDGE_FEATURES.captainSeat` 改为 `[0,0,4.8]`，并引用 FURNITURE。各 props 文件里的这些家具位置改为从 `furn(room, id)` 读取，不再写字面量。新增导出纯函数 `checkLayout(rooms, furniture, waitSlots): string[]` 并在 `validateShipConfig` 里调用。校验内容：
      1. 锚点中心不在任何 solid 家具的包围盒内（盒向内收缩 0.05）；
      2. 锚点到门线的竖直路径（x 不变、z 从锚点到 DOOR_Z、半宽 0.3）不穿过 solid 家具；
      3. 门线通道（z ∈ DOOR_Z ± 0.35，x 覆盖整层）不碰 solid 家具；
      4. 每个非封锁层的 WAIT_SLOTS（半径 0.35）不碰家具；
      5. 家具在舱室 bounds 内，或在前厅可行区内（captain_seat 允许 z 到 5.7）。

      测试：`validateShipConfig()` 为空；构造反例（锚点放进家具、家具挡在门线上）时 `checkLayout` 返回非空。
      Files: `ship.config.ts`、`props/CommandProps.tsx`、`LivingProps.tsx`、`GuardProps.tsx`、`PowerProps.tsx`（不改 CryoProps）、`__tests__/config.test.ts`。Verify: `npm test`、`npm run build`。
- [ ] A7. **核心约束环净空**（review #7）。`ship.config.ts` 新增 `CORE = { y:3.0, R:3.6, ringOffset:1.1, lowerRingLift:0.25, tube:0.07, tickH:0.18 }`，`PowerProps.CoreProps` 改为读取它（下约束环 y = y − ringOffset + lowerRingLift）。测试：下约束环底面 ≥ 胶囊总高 + `FX.walkBob.amp` + 0.1。Files: `ship.config.ts`、`PowerProps.tsx`、`config.test.ts`。
- [ ] A3. **`?page=` 原型键**（review #3）。新建 `src/pageParam.ts`，导出 `parsePageParam<T extends object>(search: string, table: T): keyof T | null`，内部用 `Object.hasOwn(table, v)`。`App.tsx` 改用它，`INITIAL_PAGE` 回退到 `'live'`，standalone 判断仍为 `=== 'ship'`。`tsconfig.app.json` 的 lib 补 `"ES2022.Object"`。测试 `src/__tests__/pageParam.test.ts`：`toString`、`__proto__`、`constructor`、`hasOwnProperty`、空串、`foo` 返回 null，`ship`、`dev` 返回原值。浏览器手测 `/?page=toString`、`/?page=__proto__` 渲染 Live 页、无白屏，控制台没有新增 error。
      Files: `src/pageParam.ts`（新）、`src/App.tsx`、`tsconfig.app.json`、`src/__tests__/pageParam.test.ts`（新）。
- [ ] A8. **播报文本去重**（review #8）。`shotLabel` 的 room 分支在 `cam.label === r.zh` 时只输出 `[薪] id · 舱名`。测试补「休眠墓园」「聚变核心」「垂直农场」三例，并保留原有用例。Files: `stage/shotLabel.ts`、`__tests__/shotLabel.test.ts`。
- [ ] A9. **WorldContext 拆分**：按决策 8 实现。`DebugPanel`、`DeckNavigator`、`XinTicker` 改用 `useWorldSnapshot()`；`SimDriver`、`Crew`、`CameraRig`、`ElevatorCar` 继续用 `useShipWorld()`。Files: `stage/WorldContext.tsx`、`ui/*.tsx`、`scene/crew/SimDriver.tsx`。
- [ ] A10. **跟随机位**：把 CameraRig 的 follow 分支抽成 `ship.config.ts` 的 `followShot(p: {x,y,z}, inElevator: boolean, layout)`，`FOLLOW_OFFSET` 增加 `elevatorPos`（竖屏约 `[0, 5.2, 12]`，横屏约 `[0, 4.6, 9.5]`）。CameraRig 根据 `world.byId[id].state` 判断是否在电梯流程中。测试：对每个 RIDE_SLOT，从 followShot 机位到乘客头部（y+1.5）的线段，与 6 个 WAIT_SLOT 上的胶囊（半径 0.35，高 1.8 + 名牌 0.4）不相交。顺带在 `ShipStage.tsx` 加上 debug 时的 `window.__ship3d = api`（类型声明写在 `stage/types.ts`）。
      Files: `ship.config.ts`、`scene/CameraRig.tsx`、`ShipStage.tsx`、`stage/types.ts`、`__tests__/followShot.test.ts`（新）。

### B + 性能基础（FEAT-002：StaticBatch、共享 FX 时钟、全船合批，视觉保持 P1 外观）

- [ ] P1. 新建 `src/ship3d/scene/batch/buildBatches.ts`（纯函数 `buildBatches(root: THREE.Object3D): { meshes: THREE.Mesh[]; hidden: THREE.Mesh[] }`，规则见决策 1）和 `StaticBatch.tsx`（`<StaticBatch>{children}</StaticBatch>`，在 useLayoutEffect 里调用它，把合并结果 add 到根 group，cleanup 时 dispose 并恢复可见性）。`mergeGeometries` 从 `three/examples/jsm/utils/BufferGeometryUtils.js` 引入。测试 `__tests__/buildBatches.test.ts`（node 环境直接 new three 对象）：两种颜色、同 metal/rough 的 10 个盒子合成 1 个 mesh，顶点色正确；不同 emissive 分成 2 组；transparent、InstancedMesh、`userData.noBatch` 被排除；合并后的包围盒等于原世界包围盒（相对根）；嵌套 StaticBatch 不重复合并。
- [ ] P2. 新建 `scene/fx/fxClock.ts`（`FX_UNIFORMS`）和 `<FxClock/>`，挂到 ShipScene。新建 `scene/fx/materials.ts`，按颜色缓存工厂 `crtMaterial(color, intensity)`：ShaderMaterial，内容包括扫描线、按世界坐标哈希的相位闪烁、滚动的程序化「文字行」（uv 方向的条块噪声），参数取 `FX.screen`。`Screen.tsx` 改用它，删掉逐屏 useFrame。
- [ ] P3. 合批落地：`Decks.tsx` 里每个 `RoomShell + Props` 包一层 `<StaticBatch>`（cryo 也包，但内部不改）。`Slabs` 的楼板和前沿亮边合并（holed 层 1 个几何 + D10 solid 1 个 + 亮边 1 个合批）。`ElevatorShaft` 合批，玻璃井壁保持透明独立（3 面合成 1 个几何）。船壳的 `DeckShell` 前 / 后分别合成 1 个几何，D8 段单独用 P1 材质；`Bands`、`BackPipes`、`Radiators` 的框架、`Dome` 的肋条、`Engine` 的裙和喷口都包 StaticBatch。逐帧改 emissiveIntensity 的材质（誓约灯、「薪」环、核心等离子）先保持独立，FEAT-003 / 004 再改成着色器。debug 点选舱室：合批后原 mesh 隐藏，如果 R3F 点击失效，就给每舱加一个 `material.visible=false` 的包围盒作为拾取体。
      Verify: `npm test`（含 buildBatches）、`npm run build`；Playwright 读剖面全景 DC 应 ≤ 300，截图和 P1 的 01、02、04、08、10 目视一致（D8 外观不变）；debug 下点击舱室仍能 focusRoom。

### B. 外观视觉（FEAT-003）

- [ ] B1. **誓约信标**（`scene/hull/Dome.tsx` 或新建 `scene/hull/OathBeacon.tsx`）：八边基座、立柱、灯头罩笼（4 根护条加顶盖，合批）；发光核心用 uTime 着色器按 `FX.oathLight` 呼吸；billboard 光晕 sprite（径向渐变，加法混合，随呼吸放大）；向上 ~6 m 的柔光锥（开口锥体，着色器沿长度和 fresnel 衰减，加法混合，depthWrite=false）。同时把 `CAMERA.towerBounds.maxY` 改为包含信标顶，并加 `CAMERA.safeTop`（竖屏 0.07、横屏 0.09，即 XinTicker 高度占画面的比例）。`exteriorShot` / `cutawayShot` 把取景中心下移，给顶部留白。测试 `__tests__/shots.test.ts`：用 `THREE.PerspectiveCamera` 按两种布局的 exterior / cutaway 机位投影信标顶点，NDC y < 1 − 2·safeTop，且尾焰底端（`-12`）的 NDC y > −1。
- [ ] B2. **尾焰**（`Engine.tsx`）：4 道尾焰合成 1 个开口圆锥几何，带 `aFlame` 属性。ShaderMaterial 内容：3D 值噪声沿 −y 滚动、沿长度 smoothstep 渐隐、径向核心更亮（蓝白→蓝渐变）、加法混合。mach diamonds 在同一着色器里沿长度做周期亮节，另用 1 个 InstancedMesh（4×4 个加法发光扁环）叠加激波环，随 uTime 脉动。脉动频率和长度抖动取 `FX.thruster`，亮度乘 `uPower`。
- [ ] B3. **散热翼**（`Radiators.tsx`）：外框、横纵肋条、6 段分段面板（面板间留缝）、2 根带关节的连接臂、根部管线，都放进 StaticBatch。面板用热光 ShaderMaterial：沿板面从根部向外缓慢流动的条带，加边缘降温渐变，亮度 = `FX.radiator.min..max × uPower`。`FX.engine.power`（默认 1）写入 `FX_UNIFORMS.uPower`。
- [ ] B4. **船壳细节**（`Hull.tsx`，以及新建 `scene/hull/HullDetails.tsx`、`scene/textures/procedural.ts`）：
      - `procedural.ts` 用 canvas 生成并缓存：面板分割线和铆钉点贴图（灰度，用作 map 或 bumpMap），黄黑警示条贴图，文字图集（"RS-07"、"D2"–"D10"、"薪"、箭头、"HATCH" 等，等宽字体加 Noto/系统中文字体）。
      - 船壳前 / 后材质加 map，D8 段不加。
      - 用 InstancedMesh 实现：沿甲板环带的铆钉（1 DC）、竖向加强筋（1 DC）、航行灯（左舷红、右舷绿、顶 / 底白色频闪，用 1 个 InstancedMesh 加 uTime 着色器，相位和颜色走 instance 属性）。
      - 用 StaticBatch 实现：后侧和侧面的外露管线与线缆束（TubeGeometry）、天线和传感器（D1 / D2 外侧）、编号贴片（每个非 D8 甲板 1 个 "D?"，D2 再加 "RS-07"）、警示条贴片、D2 / D7 誓约红带上的白色描边。
      - 前半壳的细节放进 `frontDeco` 组，随剖面隐藏。
      - 所有新细节跳过 D8 的 y 区间。
- [ ] B5. **聚变核心降曝**（`PowerProps.CoreProps`、`fx.config.ts`）：等离子体改用能量流动着色器（沿环向流动的噪声条带，加中心亮、边缘暗的径向渐变）。亮度峰值降到 ~2.2；`FX.bloom` 调为 `threshold 0.78、intensity 0.95、radius 0.65`；`LIGHTS.core.intensity` 降到 ~45。线圈、刻度块在 Bloom 下要能分辨。
- [ ] B6. **星空与星云**（`Starfield.tsx`）：保留 3 层 Stars 视差旋转，加 1 个半径 600 的星云球（BackSide，fbm 噪声，深蓝和暗红紫，低亮度不触发 Bloom，缓慢漂移）。
- [ ] B7. **监控滤镜**（`Effects.tsx`）：`Scanline(density=FX.monitor.scanlineDensity, opacity)`、`Noise(premultiply, opacity)`、`Glitch(delay, duration, strength, mode=SPORADIC, ratio)`、`Vignette`，`FX.monitor.enabled` 控制整体开关。默认值要克制：scanline opacity 0.06、noise 0.035、glitch strength [0.008, 0.02]、delay [7, 16] s、duration [0.04, 0.09] s。
      Verify: `npm test`（含 shots.test）、`npm run build`；Playwright 截外观全景、剖面全景（两种布局）、D10 核心、引擎特写（外观模式）。剖面 DC ≤ 400、外观 DC ≤ 400；信标在顶部清楚可见且不被播报条遮挡；尾焰呈流动焰而不是实心锥；核心 bright% 低于 P1 的 5.23。

### C + D. 舱室美术与舱内常驻动效（FEAT-004）

- [ ] C1. **通用舱壳**（`RoomShell.tsx`）：P1 版本保留为 `LegacyRoomShell`，cryo 使用它。新版内容：
      - 加厚墙板（0.25），后墙加 canvas 面板贴图；
      - 顶部外露管道 2 根 + 线缆托架；
      - 钨丝壁灯具：金属罩 + 自发光灯泡，每舱 2–3 个，灯色取 `ZONE_STYLE`；
      - 地板格栅贴片（canvas 格栅贴图，舱内地板上方 0.01）；
      - 方正舱门框：粗框 + 警示条 + 门顶编号牌（文字图集，如 "D4-L 厨房"；中文用 canvas 绘制）；
      - 后墙舱号。

      全部在 StaticBatch 内。
- [ ] C2. **分舱门随人开合**（新建 `scene/decks/Doors.tsx`）：D4 / D5 / D7 / D9 每个分舱门洞放 2 扇推拉门，用 1 个 InstancedMesh。useFrame 读 `world.crew`：同层船员到门洞中心（x = ±(SHAFT.halfX + WALL_T/2)，z = DOOR_Z）的水平距离 < `FX.doors.openRadius`（1.6）时门目标为开，按 `FX.doors.speed` 阻尼。D8 无门，不动。另外为每个非封锁层的电梯停靠口加 1 组楼层门（同一 InstancedMesh 或另 1 个），与 `elevator.door` 同步，只有 `elevator` 停在该层时才开。
- [ ] C3. **电梯**（`ElevatorShaft.tsx`）：
      - 轿厢 2.6×2.6 复古化：栅格门、铆钉框、钨丝顶灯、楼层读数屏；
      - 井道每层楼层指示灯：1 个 InstancedMesh，useFrame 用 setColorAt 写颜色。轿厢所在层亮琥珀，运行方向箭头上 / 下闪烁，D8 常红；
      - 井道导轨、配重。

      轿厢静态部分合批。
- [ ] C4. **各舱道具精修**（家具位置一律取 `FURNITURE`，不改锚点）：
      - D1（`DomeProps`）：全息星图改为 uTime 着色器（自转 + 扫描），数据点用 Points，倾斜轨道环；望远镜加支架和配重。
      - D2（`BridgeProps`）：空船长椅（z=4.8）加金属骨架、誓约红坐垫、扶手终端；投票祭台位置保留（静态，不做交互）；导航席加 CRT 双屏和拨杆；「薪」主控核心环改为 uTime 着色器呼吸，并加中央「眼」。
      - D3（`HydroProps`）：种植架加滴灌管；补光灯 InstancedMesh 的材质按 `FX.hydro.growPeriod` 呼吸（共享 1 个材质，每帧改一次）；水雾粒子用 1 个 Points，uTime 着色器上升、漂移、淡出，数量取 `FX.hydro.mistCount`。
      - D4（`GalleyProps` / `MessProps`）：厨房复古灶台、排风罩、调料架、餐具；长桌加长凳和吊灯；誓约墙加 canvas 文字「船不灭 · 人不绝 · 薪火不熄」（自发光红金），6 盏誓约灯改为共享 uTime 着色器，6 条船员签名条保留。
      - D5：诊疗床、扫描拱、监护屏（CRT 青色波形，uTime 着色器）、药品柜；疏导室的扶手椅改成沙发、落地灯、书架。
      - D6（`QuartersProps`）：6 间宿舍加个人物件——老周的扳手，林知晚的听诊器，苏砚的星图卷轴和六分仪，阿荔的盆栽幼苗，陈默的清单夹板和收纳箱，陆野的头盔和警棍。每人一个床头钨丝灯，铭牌改为 canvas 名字。
      - D7（`LogisticsProps` / `SecurityProps`）：后勤货架、气闸门（转轮和警示条）、EVA 服架（2 套服）；安保监控墙 4×2 CRT（滚动画面）、封锁闸控制台（红色拉杆、黄黑立柱）。
      - D9（`WorkshopProps` / `EngineControlProps`）：扳手工具墙（多把扳手的剪影，InstancedMesh）、工作台、虎钳、车床；轮机控制台加指针仪表、CRT、阀门手轮、管线。
      - D10：保留 B5 的核心，控制台复古化。

      每层光色氛围通过灯带、灯具的自发光颜色加 Bloom 实现，不新增光源。
- [ ] C5. **终端屏滚动文字**：所有 `Screen` 都走 P2 的 `crtMaterial`。确认绿 / 琥珀 / 青三色都有扫描线、闪烁、滚动文字。
      Verify: `npm test`、`npm run build`；Playwright 截全部 13 个非 D8 舱的主机位（`__ship3d.focusRoom`），外加剖面全景、D4 楼层、跟随乘梯。剖面全景两种布局的 DC 都 ≤ 400，所有截图机位的 DC 都 ≤ 400；D8 两个机位截图与 P1 的 08、09 目视一致；运行 120 s 不出现 3 人以上长期排队（事件日志里「候梯→乘梯」间隔 < 35 s）；控制台 0 error / warning；门随人开合可以从截图或事件看出。

## 5. 新增配置段（`src/ship3d/fx.config.ts`，FEAT-001 建好全部默认值）

```ts
export const FX = {
  oathLight: { period: 3, min: 1.2, max: 6, haloScale: [1.6, 2.6], coneLength: 6, coneOpacity: 0.22 },
  thruster: { freq: 7.5, lengthJitter: 0.12, baseLength: 7, opacity: 0.75, flowSpeed: 2.2, noiseScale: 3.0, machCount: 4, machSpacing: 1.3 },
  engine: { power: 1 },                       // 预留：散热翼 / 尾焰亮度
  core: { ringSpeed: [0.35, -0.55, 0.8] as [number, number, number], glowMin: 1.2, glowMax: 2.2, glowFreq: 1.3, flowSpeed: 0.6 },
  radiator: { min: 0.5, max: 1.6, period: 6, flowSpeed: 0.15, bands: 5 },
  stars: [ /* 原 3 层 */ ],
  nebula: { radius: 600, intensity: 0.35, drift: 0.002 },
  navLights: { period: 1.4, duty: 0.18, strobePeriod: 2.2, intensity: 4 },
  holo: { spin: 0.25, scanSpeed: 0.8 },
  hydro: { growPeriod: 8, growMin: 1.4, growMax: 2.6, mistCount: 160, mistRise: 0.25 },
  screen: { base: 1.6, amp: 0.18, freq: 23, scanlines: 220, scrollSpeed: 0.12 },
  elevatorIndicator: { blinkPeriod: 0.8 },
  doors: { openRadius: 1.6, speed: 4 },
  monitor: { enabled: true, scanlineDensity: 1.6, scanlineOpacity: 0.06, noiseOpacity: 0.035,
             glitch: { delay: [7, 16], duration: [0.04, 0.09], strength: [0.008, 0.02] } },
  bloom: { intensity: 0.95, threshold: 0.78, smoothing: 0.25, radius: 0.65 },
  vignette: { offset: 0.28, darkness: 0.72 },
  walkBob: { amp: 0.05, freq: 8 },
};
```
（bloom 的新数值在 FEAT-003 B5 里落地。FEAT-001 先保留 P1 的 bloom 数值，避免中途画面变化。）

`ship.config.ts` 新增：`ELEVATOR`（capacity / boardTimeout / boardStagger）、`ELEVATOR_DOOR`、`WAIT_SLOTS`、`RIDE_SLOTS`、`FURNITURE` + `furn()`、`CORE`、`FOLLOW_OFFSET[*].elevatorPos`、`followShot()`、`CAMERA.safeTop`、`checkLayout()`。

## 6. 验证清单（收尾必须全部给出证据）

1. `npm run build` 通过，0 类型错误。
2. `npm test` 全绿。至少新增或扩展这些测试：elevator（集选 / 顺路 / 容量 / 超时 / D8）、scheduler（多种子、候梯时长、间距）、crewAgent（呼梯失败回退）、config（家具碰撞、候梯位、轿厢站位、核心净空）、followShot（视线不被遮挡）、shots（信标在安全区内）、shotLabel（同名去重）、pageParam（原型键）、buildBatches（合批规则）。
3. DC 表：剖面全景竖屏和横屏、外观全景、D4 楼层、D10 核心、跟随乘梯，**全部 ≤ 400**，数值来自 `[data-testid=draw-calls]`。
4. 截图 `.agents/screenshots/p2/`：与 P1 同名的机位全部重拍，另加引擎特写和 13 个舱室主机位。D8 的两张与 P1 目视一致。
5. `/?page=toString`、`/?page=__proto__` 都回退到 Live 页，没有白屏。
6. 3D 舞台的会话里控制台 0 error / warning（`Viewport3D` 的重复 key 和 ws 警告属于 P1 已知、与本轮无关，单独列出）。
7. 光源 ≤ 8（测试断言）。
8. 用 `p2-baseline.sha256.json` 比对，列出新增、修改、未改的文件；确认 `CryoProps.tsx` 只加了 StaticBatch 包裹（或完全未改），`src/sim/**`、`src/pages/` 下的其它页面、`Viewport3D.tsx` 都没有改动。
9. 不能验证的项目要如实写出：真 GPU 帧率、OBS 实测。
10. 证据写入 `d:\Projects\redship\.agents\tasks\verify-p2.md`；临时脚本和 dev server 清理干净。

## 7. 已知假设与风险

- R3F 对 `visible=false` 的 mesh 是否仍会命中射线未做验证。合批后如果点选舱室失效，就按 P3 的方案给每舱加不可见的拾取盒。
- 走动中的人在门线上与上下梯的人可能短暂交错（行走中的穿插），本轮不做避让，只保证站立的候梯位和轿厢站位不重叠。
- 长椅移到 z=4.8 后，舰桥「空船长椅」机位的 target 跟着前移（`[0,1.5,3.0]`），以截图确认构图。
- Glitch 效果在 swiftshader 下有可能不明显，以参数和代码审查为准。
