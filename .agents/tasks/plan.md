# Implementation Plan —《红船·星泊》3D 舞台 · P1（骨架 + 基础动效）

工作区：`d:\Projects\redship`（Windows / PowerShell）。直接在工作区修改，不用 worktree，不提交 commit。
构建命令：`npm run build`（= `tsc -b && vite build`）。开发：`npm run dev`（http://localhost:5173）。
现有项目没有测试框架；本计划新增 vitest 只用于纯逻辑模块（配置校验、寻路、电梯、调度器）。

## 探索结论（据此决策）

- `src/App.tsx`：`useState<PageId>('live')` 切页，`PAGE_COMPONENTS` 映射；外层固定渲染 `SimulationProvider` + `TopBar/NavRail/MobileNav/StatusStrip`。没有路由库，也不读 URL。
- `src/components/Shell.tsx`：`PAGES` 数组（类型 `{id: PageId; num; zh; en; icon}[]`）驱动 `NavRail` 与 `MobileNav`；`PageId` 从 `@/App` 导入。
- `src/main.tsx`：`React.StrictMode` 包裹 → 所有 3D 逻辑不得依赖 `useEffect` 只跑一次的副作用（定时器、全局单例），模拟一律由 `useFrame(delta)` 推进。
- `src/components/Viewport3D.tsx`、`src/types.ts` 里已有 `RoomId` 等类型（旧 demo 房间）。新模块自定义类型，不引用、不修改旧类型，避免冲突。`src/data/mock.ts` 与现有页面不动。
- Tailwind 4 主题在 `src/index.css` 的 `@theme`（`--color-void`、`--color-caution #f0b429`、`--color-telemetry`、`--font-mono` 等），HUD 可直接用 `font-mono`、`text-caution` 等类。
- tsconfig.app：`strict`、`noUnusedLocals: false`、`moduleResolution: bundler`、别名 `@/*`。Node v24，已有 node_modules（vite 6.4.3、react 18.3.1、TS 5.7.3）。

## 关键设计决策

1. **依赖版本（已在 npm 核实）**：`three@0.170.0`、`@types/three@0.170.0`、`@react-three/fiber@8.18.0`（peer react >=18 <19）、`@react-three/drei@9.122.0`（peer fiber ^8、three >=0.137）、`@react-three/postprocessing@2.19.1`（peer fiber ^8、three >=0.138；传递依赖 `postprocessing@^6.32.1` 当前解析到 6.39.5，其 peer three `>=0.168 <0.187`，0.170 满足）、`vitest@3.2.4`（dev，兼容 vite 6）。选 three 0.170 而不是最新 0.186：它落在所有 peer 区间中间，是 fiber8/drei9 生态长期被验证的组合。用 `npm install --save-exact` 写死精确版本，提交 `package-lock.json` 变更（不 commit，只保留文件改动）。
2. **接入方式**：`App.tsx` 在渲染前读取 `new URLSearchParams(window.location.search)`。`page=ship` 时**直接返回** `<ShipStagePage standalone />`（不包 Shell、不包 SimulationProvider，背景纯黑，全屏，OBS 浏览器源用 `/?page=ship&layout=portrait`）。同时把 `'ship'` 加入 `PageId` 和 Shell 的 `PAGES`（编号 05「3D Stage / 3D 舞台」），使其在 Shell 内也能作为第 5 个页面打开（非 standalone 时填满 `<main>`）。`?page=` 取其它合法 PageId 时作为初始页（零成本的附带好处，不改变默认行为）。ShipStagePage 通过 `React.lazy` 加载，three.js 包只在打开 3D 页时下载，现有页面首屏体积不变。
3. **坐标系与尺寸**：Y 向上，船首 +Y；观众/剖面镜头在 +Z 一侧。D10 地板 y=0，向上逐层累加（层高在配置中）。每层舱室区域 x∈[-7.5,7.5]、z∈[-4.5,4.5]；电梯井 x∈[-1.5,1.5]、z∈[-1.5,1.5]；船壳是 8 边形柱（`CylinderGeometry` radialSegments=8，半径 10，内切半径 9.24 > 舱室角点距离 8.75）。全部数值集中在 `ship.config.ts`。
4. **层内移动规则（不穿墙）**：采用「门线曼哈顿路径」。每层有一条门线 `DOOR_Z = 2.7`（位于电梯井前沿 1.5 之外），电梯停靠点 `(0, floorY, DOOR_Z)`。左右分舱的层在 x=±1.5 处有隔墙，墙上门洞中心在 z=DOOR_Z。路径：锚点 → (锚点.x, DOOR_Z) → (目标.x, DOOR_Z) → 目标锚点；同舱内若两点 z 都 > 1.5 或在同侧（同号 x 且同舱）则直线。配置校验保证：分舱层锚点 |x| ≥ 2.0、所有锚点在舱室 bounds 内、门线上不放道具。这比导航网格简单得多，且对这种「左舱|井|右舱」拓扑是严格正确的。
5. **电梯**：单轿厢，FIFO 请求队列，每次服务一个乘客（P1 不拼车，其他人在停靠点排队等待）。状态：idle → moveToPickup → doorsOpen(dwell) → moveToDropoff → doorsOpen → idle。墓园 D8 停靠点存在但 `sealed`，调度器永不以 D8 为目标，轿厢可穿过。
6. **模拟与渲染解耦**：寻路/电梯/调度器是纯 TS 类（`src/ship3d/sim/`），不依赖 React/three（位置用 `{x,y,z}` 普通对象），可被 vitest 测试；R3F 组件在 `useFrame` 中调用 `world.update(dt)` 并把位置写入 mesh ref（不触发 React 重渲染）。UI 需要的「船员所在楼层」以 4Hz 节流写入 React state。随机数用可注入的种子 RNG（mulberry32），测试可复现。
7. **镜头**：自写 `CameraRig`（不使用 CameraControls/OrbitControls），每帧对 position / target / fov 做指数阻尼 `1 - exp(-k·dt)` 平滑过渡；跟随模式每帧以角色当前位置（含乘电梯时的轿厢 y）更新目标。镜头 ID 命名：`CAM-EXT-01`（外观全景）、`CAM-SEC-01`（全塔剖面）、`CAM-D4-00`（楼层特写）、`CAM-D4-01..`（舱室机位，按层内顺序编号）、`CAM-TRK-<crewId>`（跟随）。横/竖屏各用不同的全景/剖面距离与 fov（配置中按 layout 给两套）。
8. **剖面模式**：舱室是无前墙的「娃娃屋」盒子。船壳拆成前半（θ∈[-π/2,π/2]，即 z>0 一侧；three 的柱体 θ=0 在 +Z）与后半两组网格。exterior：前后壳都不透明，舱室组 `visible=false`（省 draw call），生活区窗带自发光可见；cutaway：前半壳透明度阻尼到 0.06（`depthWrite=false`），后半壳保持，舱室组可见。
9. **画幅**：舞台容器按 layout 固定宽高比（portrait 9:16、landscape 16:9），在窗口内居中 letterbox（黑边）。OBS 设 1080×1920 / 1920×1080 时正好铺满。Canvas `dpr={[1, 2]}`。
10. **名牌**：drei `<Html center>` DOM 名牌（troika `<Text>` 默认字体不含中文，避免加载 CJK 字体）。6 个，性能无忧。
11. **光源预算**：配置 `LIGHTS` 数组集中定义且总数 ≤ 8：1 ambient、1 hemisphere、1 directional（远恒星主光）、点光：bridge、hydro、D4-D6 生活区暖光（1 盏放在 D5 中部）、core、engine_control（共 8）。其余全部用 `emissive` + `toneMapped={false}` + Bloom。配置校验断言数量。
12. **测试**：新增 `vitest@3.2.4` 与脚本 `"test": "vitest run"`；测试文件放 `src/ship3d/__tests__/`（tsconfig.app 的 include 是 `src`，测试文件也会被 `tsc -b` 类型检查，故从 `vitest` 显式 import `describe/it/expect`，不使用 globals）。

## 计划拆分说明

不拆分为多个 FEAT：整体是一个共享同一配置与类型的单一子系统，各部分强耦合（镜头依赖舱室配置，导航面板依赖调度器状态），按下面有序步骤在现有实现-审查循环中完成即可。

---

# Implementation Plan

- [ ] 1. 安装并锁定依赖，加入测试脚本。
      在 `d:\Projects\redship` 运行：
      `npm install --save-exact three@0.170.0 @react-three/fiber@8.18.0 @react-three/drei@9.122.0 @react-three/postprocessing@2.19.1`
      `npm install --save-exact -D @types/three@0.170.0 vitest@3.2.4`
      在 package.json `scripts` 中加 `"test": "vitest run"`。确认新增 6 项版本号不带 `^`/`~`（已有依赖的 `^` 保持不动）。若 npm 报 peer 冲突，不要用 `--force`；`--legacy-peer-deps` 仅在冲突来自 fiber 的可选 react-native/expo peer 时才允许，并在计划末尾记录。
      Files: package.json, package-lock.json
      Verify: `npm ls three @react-three/fiber @react-three/drei @react-three/postprocessing postprocessing` 无 `invalid`/`UNMET`；`npm run build` 通过（此时尚未改代码）。

- [ ] 2. 新建静态配置 `src/ship3d/ship.config.ts`（全部尺寸/位置/颜色/机位的唯一来源）。
      内容：
      - 类型：`DeckId = 'D1'..'D10'`；`RoomId = 'dome'|'bridge'|'hydro'|'galley'|'mess'|'medbay'|'counsel'|'quarters'|'logistics'|'security'|'cryo'|'workshop'|'engine_control'|'core'`；`CrewId`（从 crew.config 导入或在此声明并由 crew.config 复用——放在 `ship.config.ts` 声明，避免循环依赖）；`Vec3 = [number, number, number]`；`AnchorKind = 'seat'|'console'|'bed'|'stand'`；`AnchorDef {id; kind; pos: Vec3; owner?: CrewId}`（pos 为舱内相对层地板的坐标 x,z 与 y=0）；`CamDef {pos: Vec3; target: Vec3; fov: number; label: string}`（相对层地板）；`RoomDef {id; zh; deck; side: 'left'|'right'|'full'; bounds: {min: Vec3; max: Vec3}; anchors; cams; sealed: boolean; zone: 'command'|'living'|'guard'|'dead'|'power'}`；`DeckDef {id; zh; zone; height; rooms: RoomId[]}`。
      - 常量：`HULL`（radius 10、segments 8、颜色冷钢灰 #3a4250 / 深蓝黑 #10141c）、`ROOM_EXTENT`（x 7.5、z 4.5）、`SHAFT`（halfX 1.5、halfZ 1.5）、`DOOR_Z = 2.7`、`PALETTE`（oathRed #C8102E、amber #F0B429、medCyan #5EEAD4、hydroGreen #A3E635、crtGreen #33FF66、tungsten #FFB86B、thrusterBlue #9FD8FF、radiatorHot #FF5A1F）。
      - 层高：D1 5、D2 4.5、D3 6（1.5 倍）、D4–D7 4、D8 12（3 倍）、D9 4、D10 6；`DECK_ORDER` 自上而下；导出 `deckFloorY(deck)`（由 D10=0 向上累加计算，不硬编码 y）、`deckTopY`、`SHIP_HEIGHT`。
      - 14 个舱室按任务描述布局（D1 dome、D2 bridge、D3 hydro、D10 core 为 full；D6 quarters 为 full，6 个 bed 锚点 owner 分别对应 6 名船员（左右各 3，z<0 一侧））；每舱 ≥2 个锚点（主场舱每个主人至少 1 个 console/seat），每舱 ≥1 个机位；cryo `sealed: true` 且无锚点被调度。D2 bridge 额外定义 `captainSeat`、`altarSpot`（投票祭台位置，P1 只放道具不交互）。
      - 电梯：`ELEVATOR`（car 尺寸 2.4×3×2.4、速度 4 m/s、dwell 1.2 s）、`elevatorStop(deck)` = `(0, deckFloorY(deck), DOOR_Z)` 世界坐标，`ELEVATOR_DECKS`（全 10 层，D8 标记 locked）。
      - 镜头：`SHOTS` 生成函数 `exteriorShot(layout)`、`cutawayShot(layout)`、`deckShot(deck, layout)`、`roomShots(room)`（世界坐标 = 相对坐标 + deckFloorY），以及 `FOLLOW_OFFSET`、`CAMERA_DAMPING`。
      - 光源：`LIGHTS`（见决策 11，共 8 条，每条 type/color/intensity/pos/deck）。
      - 动效参数：`FX`（誓约灯呼吸周期 3s、尾焰脉动频率、核心环角速度、散热翼热光强度、星空 3 层半径/数量/转速、Bloom intensity/threshold/radius、屏幕闪烁幅度）。
      - 导出 `validateShipConfig(): string[]`（返回错误列表）：锚点在 bounds 内；分舱层锚点 |x| ≥ SHAFT.halfX + 0.5；光源 ≤ 8；每舱 ≥1 机位；锚点 id 全局唯一。
      Files: src/ship3d/ship.config.ts
      Verify: `npx tsc -p tsconfig.app.json --noEmit` 通过。

- [ ] 3. 新建 `src/ship3d/crew.config.ts`。
      `CREW: CrewDef[]`，`CrewDef {id: CrewId; name; short?; role; color; homeRooms: RoomId[]}`，6 人数据严格按任务给定（zhou_shenxing 周慎行/老周/总运维工程师/#F0B429/[engine_control, workshop, core]；lin_zhiwan 林知晚/首席医疗官/#5EEAD4/[medbay, counsel]；su_yan 苏砚/导航官/#A78BFA/[bridge, dome]；a_li 阿荔/生态官/#A3E635/[hydro]；chen_mo 陈默/后勤官/#94A3B8/[logistics]；lu_ye 陆野/安保官/#7DD3FC/[security]）。`PUBLIC_ROOMS = ['mess','hydro','dome','quarters']`；`CREW_SPAWN`（每人初始锚点 = 自己 quarters 床位）；`CREW_BODY`（胶囊半径 0.35、长 1.1、行走速度 1.6 m/s、驻留时间区间 [6, 18] s）。船长席空置不建角色。
      Files: src/ship3d/crew.config.ts
      Verify: `npx tsc -p tsconfig.app.json --noEmit` 通过。

- [ ] 4. 纯逻辑模拟层 `src/ship3d/sim/`（依赖步骤 2、3）。
      - `rng.ts`：`mulberry32(seed)` 返回 `() => number`。
      - `navigation.ts`：`planWalk(fromWorld, toWorld, deck): Vec3[]`（决策 4 的门线曼哈顿规则，返回途经点，世界坐标）；`anchorWorldPos(roomId, anchorId)`；`findRoomAt(deck, x, z)`。
      - `elevator.ts`：`class Elevator`，字段 `y`、`state`、`queue`；`request(crewId, from, to)`、`update(dt)`、`isBoardable(crewId)`、`isArrived(crewId)`、`release(crewId)`；D8 请求直接拒绝（返回 false）。
      - `crewAgent.ts`：每名船员状态机 `idle → walking → waitingElevator → boarding → riding → exiting → walking → idle`；`currentDeck`、`currentRoom`、`pos`（乘梯时 y 跟随 `elevator.y`）、`heading`（朝向用于胶囊转向）。跨层流程严格为：走到本层停靠点 → request → 轿厢到达开门后走入 → 随轿厢运行 → 到层开门后走出到停靠点 → planWalk 到目标锚点。
      - `scheduler.ts`：`class ShipWorld { crew; elevator; update(dt); getSnapshot() }`；演示调度：idle 驻留到期后随机选目的地（60% 自己主场、40% PUBLIC_ROOMS），在该舱选一个未被占用的锚点（锚点占用表），quarters 只去自己的床位；永不选 sealed 舱。
      Files: src/ship3d/sim/rng.ts, src/ship3d/sim/navigation.ts, src/ship3d/sim/elevator.ts, src/ship3d/sim/crewAgent.ts, src/ship3d/sim/scheduler.ts
      Verify: `npx tsc -p tsconfig.app.json --noEmit` 通过（测试在下一步）。

- [ ] 5. 纯逻辑单元测试 `src/ship3d/__tests__/`（依赖步骤 1、4）。从 `vitest` 显式 import。
      - `config.test.ts`：`validateShipConfig()` 返回空数组；`deckFloorY('D10') === 0` 且自上而下严格递减；每个船员的 homeRooms 都存在且未 sealed；LIGHTS ≤ 8。
      - `navigation.test.ts`：同层左舱→右舱路径所有线段在 |x|<SHAFT.halfX 时 z ≥ DOOR_Z − ε（不穿电梯井、只经门洞）；所有途经点在 ROOM_EXTENT 内。
      - `elevator.test.ts`：请求 D9→D4 后若干次 `update` 轿厢到达，y 单调且速度不超过配置；D8 请求被拒绝；两个请求按 FIFO 服务。
      - `scheduler.test.ts`：固定种子模拟 600 s（dt=1/30）：任意帧、任意船员不在电梯外出现「同一帧 y 变化 > 速度·dt」（无瞬移）；每帧位移 ≤ max(walkSpeed, elevatorSpeed)·dt + ε；跨层时状态序列必然包含 waitingElevator→riding；无船员进入 cryo；600 s 内每人至少完成 2 次移动。
      Files: src/ship3d/__tests__/config.test.ts, navigation.test.ts, elevator.test.ts, scheduler.test.ts
      Verify: `npm test` 全部通过；`npm run build` 仍通过（测试文件参与 tsc 类型检查）。

- [ ] 6. 导播接口与状态容器 `src/ship3d/stage/`（依赖步骤 2、3）。
      - `types.ts`：`StageMode = 'exterior'|'cutaway'`；`StageLayout = 'portrait'|'landscape'`；`ShotState = {id: string; kind: 'exterior'|'cutaway'|'deck'|'room'|'follow'; deck?; room?; crew?; camIndex?; label: string}`；`ShipStageAPI { setMode(m); setLayout(l); focusDeck(d: DeckId); focusRoom(r: RoomId, camIndex?: number); followCharacter(c: CrewId); resetView(); playCue(cue: string, target?: string): void; setGravity(g: number): void }`。
      - `ShipStageContext.tsx`：`ShipStageProvider`（props `initialLayout`、`initialMode`）用 `useReducer` 保存 `{mode, layout, shot}`；`useShipStage()` 返回 `{state, api}`；同时支持 `forwardRef` 暴露同一 api（`useImperativeHandle`），供后续导播程序挂载。`resetView()`：portrait → cutaway 全塔剖面；landscape → `focusDeck('D4')`。`playCue`/`setGravity` 空实现，中文注释说明 P2 用途，开发环境 `console.debug` 一行。`focusRoom` 越界 camIndex 回退 0。
      - `shotLabel.ts`：根据 ShotState 生成「薪」播报文本，如 `[薪] CAM-D4-02 · 餐厅 · 誓约墙`、`[薪] CAM-SEC-01 · 全塔剖面`、`[薪] CAM-TRK-lu_ye · 陆野 · D7 安保室`（跟随时舱室随角色实时位置变化）。
      - 在 `__tests__/shotLabel.test.ts` 补 3 个用例（room/deck/follow）。
      Files: src/ship3d/stage/types.ts, src/ship3d/stage/ShipStageContext.tsx, src/ship3d/stage/shotLabel.ts, src/ship3d/__tests__/shotLabel.test.ts
      Verify: `npm test` 通过；`npx tsc -p tsconfig.app.json --noEmit` 通过。

- [ ] 7. 船体外观与剖面 `src/ship3d/scene/hull/`（依赖步骤 2、6）。
      - `Hull.tsx`：按 DECK_ORDER 分段生成 8 边形壳；每段前半/后半两个 mesh（决策 8），前半材质透明度按 mode 阻尼；厚面板感用每段上下加凸出环带（略大半径的扁 8 边柱）+ 竖向外露管线（细圆柱，后半侧）；誓约红涂装带一圈（D2 与 D7 外各一道）。
      - 生活区段（D3–D6）窗带：每面 1–2 个方窗，`meshStandardMaterial emissive=tungsten toneMapped=false`，外观模式全船唯一暖窗段。
      - 墓园段（D8）：厚装甲环（半径 +0.4）；+X 侧 2 面 × 中段若干行面板缺失形成破口，边缘用随机朝外的扁锥体（撕裂金属，`InstancedMesh`），破口后可见结霜舱位（白青微自发光）。
      - `Dome.tsx`：D1 玻璃半球（`meshPhysicalMaterial transmission` 太贵，改用 `meshStandardMaterial transparent opacity 0.18 metalness 0.1` + 8 根经线肋条）；顶端誓约灯（小球 + 自发光，呼吸光由 FX 控制）。
      - `Engine.tsx`：D10 下方推进裙（截锥）+ 3–4 个喷口，尾焰为 additive 混合的锥体（`MeshBasicMaterial` 蓝白，`depthWrite=false`），`useFrame` 做长度/透明度脉动。
      - `Radiators.tsx`：D9–D10 两侧（±X 方向）大型散热翼（薄长方板 + 肋条），自发光橙红，强度缓慢起伏。
      Files: src/ship3d/scene/hull/Hull.tsx, Dome.tsx, Engine.tsx, Radiators.tsx
      Verify: `npm run build` 通过（视觉检查在步骤 12 统一做）。

- [ ] 8. 10 层舱室灰盒与道具 `src/ship3d/scene/decks/`（依赖步骤 2）。
      - `RoomShell.tsx`：通用娃娃屋盒子（地板、天花、后墙、外侧墙，无前墙；分舱层内侧隔墙带门洞，门洞中心 z=DOOR_Z）；地板网格纹理用细线 mesh 或 `gridHelper`，不加载贴图文件。
      - `ElevatorShaft.tsx`：贯穿 D10 地板到 D1 地板的井道框架（4 根立柱 + 每层横梁 + 前侧方正舱门框），轿厢 mesh 由步骤 9 驱动（这里导出 `ElevatorCar` 组件，props 接收 ref）。D7/D8 之间红色防爆封锁闸（D8 顶板上的厚红黄警示条纹板 + 闸门框）。
      - `props/*.tsx`（每舱 ≥1 个辨识道具，简单几何体拼合，复古未来风：粗边框、外露管线、方正面板）：dome 全息星图（青色线框球 + 环）、bridge 空船长椅（誓约红）+ 投票祭台底座 + 导航席 + 「薪」主控核心（琥珀色发光柱）、hydro 多层植物架（绿色自发光叶块）、galley 灶台与柜、mess 长桌 + 誓约墙（红色板）、medbay 诊疗床 + 监护屏、counsel 两把扶手椅 + 小灯、quarters 6 隔间（床 + 隔板 + 船员色标签条）、logistics 货架 + 气闸圆门、security 监控墙（CRT 屏阵列）+ 封锁闸控制台、cryo 熄灭休眠舱 `InstancedMesh`（约 48 个，排成两侧多层，单一几何+材质，1 次 draw call；破口附近 6–8 个用第二个 InstancedMesh 结霜材质）、workshop 扳手工具墙、engine_control 仪表台 + 管线、core 聚变核心环（2–3 个嵌套 torus 旋转 + 中心自发光球）。
      - `Screen.tsx`：终端屏复用组件（CRT 绿/琥珀自发光平面），`useFrame` 以 FX 参数做微弱随机闪烁；所有屏共享一个闪烁时钟。
      - `Decks.tsx`：按 DECK_ORDER 与 `deckFloorY` 组合全部舱室；外层 `group visible={mode==='cutaway'}`。舱室点击事件（`onClick` → `api.focusRoom(id)`）仅在 debug 模式开启。
      Files: src/ship3d/scene/decks/RoomShell.tsx, ElevatorShaft.tsx, Screen.tsx, Decks.tsx, src/ship3d/scene/decks/props/（按舱分文件或合并为 CommandProps.tsx / LivingProps.tsx / GuardProps.tsx / CryoProps.tsx / PowerProps.tsx 五个文件——采用后者，减少文件数）
      Verify: `npm run build` 通过。

- [ ] 9. 角色与电梯渲染 `src/ship3d/scene/crew/`（依赖步骤 4、8）。
      - `SimDriver.tsx`：`useRef(new ShipWorld(seed))`（StrictMode 下仅 ref 初始化，不在 effect 里创建）；`useFrame((_, dt) => world.update(Math.min(dt, 0.1)))`；提供 `ShipWorldContext`（暴露 world ref 给镜头跟随和 UI）；每 250 ms 把 `{crewId → deck, room, state}` 写入 React state（供导航面板/播报条）。
      - `CrewAvatar.tsx`：胶囊体（`capsuleGeometry`，船员色，轻微自发光）+ 头顶 drei `<Html center>` 名牌（名字 + 色点，`pointerEvents: none`，CRT 字体），`useFrame` 从 world 读位置/朝向写入 group ref；行走时轻微上下摆动。
      - `ElevatorCar` 位置同样从 `world.elevator.y` 读取。
      Files: src/ship3d/scene/crew/SimDriver.tsx, CrewAvatar.tsx, Crew.tsx
      Verify: `npm run build` 通过；`npm test` 仍通过。

- [ ] 10. 环境、光照、后期与镜头 `src/ship3d/scene/`（依赖步骤 6、9）。
      - `Starfield.tsx`：3 层 drei `<Stars>`（不同 radius/depth/count/factor，FX 中配置），每层不同角速度缓慢绕 Y 轴转动，形成多层视差。
      - `Lights.tsx`：严格按 `LIGHTS` 配置渲染（不得在其它组件中新增光源）。
      - `Effects.tsx`：`<EffectComposer multisampling={0}>` + `<Bloom mipmapBlur luminanceThreshold intensity radius>` + `<Vignette>`；参数来自 FX。
      - `CameraRig.tsx`：读取 `state.shot` 与 layout，计算目标 `{pos, target, fov}`（来自 ship.config 的镜头函数；follow 时 = 角色位置 + FOLLOW_OFFSET，目标 y 取角色实时 y，乘电梯时随轿厢移动），每帧阻尼插值并 `camera.lookAt`、`updateProjectionMatrix`（仅 fov 变化时）。
      - `ShipScene.tsx`：组合 Starfield/Lights/Hull/Dome/Engine/Radiators/Decks/Crew/CameraRig/Effects；`<color attach="background" args={['#020306']}>`。
      Files: src/ship3d/scene/Starfield.tsx, Lights.tsx, Effects.tsx, CameraRig.tsx, ShipScene.tsx
      Verify: `npm run build` 通过。

- [ ] 11. HTML 叠层与页面 `src/ship3d/ui/` + `src/pages/ShipStagePage.tsx`（依赖步骤 6、9、10）。
      - `XinTicker.tsx`：顶部「薪」播报条，等宽字体、CRT 绿/琥珀、扫描线（CSS repeating-linear-gradient）与轻微闪烁，内容来自 `shotLabel(state.shot, crewSnapshot)`；左侧 `● REC` 与舰时占位。
      - `DeckNavigator.tsx`：landscape 左侧全塔缩略图（SVG 竖塔，10 层按层高比例绘制，当前镜头所在层高亮，各层显示在该层船员的色点；点击层 → `focusDeck`，点击色点 → `followCharacter`）。portrait 不显示。
      - `DebugPanel.tsx`：仅 `?debug=1` 渲染，右下角可折叠（按钮 + 键盘 `H` 切换隐藏）：模式切换、布局切换、10 层按钮、14 舱按钮（含机位序号）、6 船员跟随按钮、resetView；显示 FPS（drei `<Stats>` 只在 debug 时挂载）。
      - `ShipStage.tsx`：解析 URL 参数（`layout` 默认 `portrait`，`debug`），`ShipStageProvider` + 按比例 letterbox 容器（决策 9）+ `<Canvas dpr={[1,2]} gl={{ antialias: false, powerPreference: 'high-performance' }}>`（抗锯齿由 composer 关闭，避免与 Bloom 冲突；若出现明显锯齿再改用 SMAA）+ 叠层组件。
      - `src/pages/ShipStagePage.tsx`：`export function ShipStagePage({ standalone = false })`，standalone 时 `fixed inset-0 bg-black`，否则 `flex-1 min-h-0`；同时 `export default ShipStagePage` 供 `React.lazy` 使用。
      Files: src/ship3d/ui/XinTicker.tsx, DeckNavigator.tsx, DebugPanel.tsx, src/ship3d/ShipStage.tsx, src/ship3d/index.ts（导出 ShipStage、ShipStageAPI 类型、useShipStage）, src/pages/ShipStagePage.tsx
      Verify: `npm run build` 通过。

- [ ] 12. 接入 App 与 Shell（依赖步骤 11）。
      - `src/App.tsx`：`PageId` 增加 `'ship'`；`const ShipStagePage = React.lazy(() => import('@/pages/ShipStagePage'))`；`PAGE_COMPONENTS.ship = ShipStagePage`（类型仍为 `React.ComponentType`，lazy 组件满足）；在组件外解析一次 `const params = new URLSearchParams(window.location.search)`；`App` 中若 `params.get('page') === 'ship'` 则直接 `return <Suspense fallback={<div className="fixed inset-0 bg-black" />}><ShipStagePage standalone /></Suspense>`（不渲染 Shell/SimulationProvider）；否则初始页取合法的 `params.get('page')`，默认仍为 `'live'`；`<main>` 内的 `<Page />` 外包 `<Suspense>`（fallback 用 `micro-label` 的 LOADING 文本）。
      - `src/components/Shell.tsx`：`PAGES` 追加 `{ id: 'ship', num: '05', zh: '3D Stage', en: '3D 舞台', icon: <简单塔形 svg> }`，NavRail/MobileNav 自动带出。
      Files: src/App.tsx, src/components/Shell.tsx
      Verify: `npm run build` 通过；`npm test` 通过；检查 vite 构建输出中 three 相关代码在单独 chunk（`dist/assets/` 中出现 ShipStagePage-*.js，主 index-*.js 体积与改动前相比无数百 KB 级增长）。

- [ ] 13. 端到端手动验证与收尾（依赖全部步骤）。
      运行 `npm run dev`（后台），用浏览器逐项确认并把结果记录在本文件末尾的「验证记录」小节：
      1. `http://localhost:5173/`：默认 Live 页、Shell 正常；01–04 页面切换无报错；05「3D 舞台」在 Shell 内可打开。
      2. `/?page=ship&layout=portrait`：无 Shell 外框，9:16 letterbox，默认全塔剖面，10 层可见，「薪」播报条显示 `[薪] CAM-SEC-01 · 全塔剖面`。
      3. `/?page=ship&layout=landscape`：16:9，默认 D4 楼层特写，左侧缩略导航显示船员所在层，点击层/色点可切镜并平滑过渡。
      4. `/?page=ship&debug=1`：调试面板可隐藏/显示；exterior↔cutaway 切换（外观完整船体、生活区暖窗、墓园破口、散热翼、尾焰可见）；14 舱机位均可切换且播报条文本正确；跟随某船员直到其跨层：先走到电梯停靠点 → 等梯 → 乘梯（镜头随轿厢）→ 出梯 → 走到锚点，无穿墙/瞬移；无人进入墓园。
      5. 动效：誓约灯呼吸、尾焰脉动、核心环旋转发光、散热翼热光、星空视差、Bloom、屏幕闪烁均可见。
      6. 性能：debug Stats 在 1080×1920 画幅下 ≥ 55 fps（中端显卡）；控制台无报错/警告风暴；`renderer.info.render.calls` 在 debug 面板显示，cutaway 下目标 < 400。
      7. 最终 `npm run build` 与 `npm test` 均通过；停止 dev 服务器；删除临时文件；确认 `src/data/mock.ts`、`src/types.ts`、`src/components/Viewport3D.tsx` 及 4 个原有页面未被修改（`git status` / `git diff --stat` 只显示预期文件）。不 commit。
      Files: .agents/tasks/plan.md（追加验证记录）
      Verify: 以上 7 项全部记录为通过；如有无法在当前环境验证的项（如真实 GPU 帧率、OBS 实测），明确写出原因。

## 范围外（P1 不做）

状态驱动动效、事件演出（失重/警报/断电）、投票祭台交互、精细角色模型与动作库、2D 立绘、自动导播、后端接入。`playCue`/`setGravity` 仅保留签名。

## 已知假设

- 任务未给出具体层高/尺寸，计划中的数值（层高、船壳半径、门线 z 等）为初始值，全部集中在 `ship.config.ts`，后续可调。
- 投票祭台 P1 只放静态道具位置（`altarSpot`）。
- 「薪」播报条中的舰时为本地时钟占位，不接 SimulationContext（standalone 模式下不挂 SimulationProvider）。
