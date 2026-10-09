# 《红船·星泊》3D 舞台 P1：10 层剖面飞船、电梯驱动的船员移动与导播接口

这次改动新增了一个基于 R3F 的 3D 舞台（`src/ship3d/**`）。内容包括：10 层八边形塔式飞船，有外观和剖面两种模式；6 个胶囊小人由纯 TS 模拟层驱动，靠单轿厢电梯跨层；一套导播 API 加「薪」播报条；横屏左侧楼层导航；`?debug=1` 调试面板。接入方式有两种：`/?page=ship` 是无 Shell 的全屏独立页，可直接给 OBS 当源；Shell 里新增 05 号页面。three.js 栈走 `React.lazy` 单独打包。build 和 14 个单测在 verify.md 里记为通过。截图里没有黑屏，Bloom 生效，D6→D7 的乘梯过程有事件日志和截图佐证。

Watch for：候梯位间距 0.55 m 小于胶囊直径 0.7 m，排队的小人会互相穿模，跟随镜头还会被人墙挡住（confirmed）。单人电梯的吞吐跟不上 6 人的跨层需求，直播画面会长期出现排队（likely）。剖面 draw call 672，超过 400 的目标，真机帧率还没测（confirmed 超标，帧率未验证）。

**Verdict**: APPROVED

## High-level view

结构上完全按计划落地。D1 穹顶、D2 舰桥、D3 垂直农场（1.5 倍层高）、D4 厨房｜餐厅、D5 医疗｜咨询、D6 船员舱、D7 后勤·气闸｜安保、D8 休眠墓园（3 倍层高）、D9 工坊｜轮机、D10 聚变核心，共 14 个 RoomId，中文名齐全。墓园夹在生活区和动力区之间，D7/D8 之间有红色防爆封锁闸，D8 停靠口用红色横杆封死。每舱至少有一个辨识道具，截图里都能认出来。

跨层移动的路径严格是：走到本层候梯位 → 呼梯 → 门全开后进轿厢 → 随轿厢运行 → 门开后走出到门线 → 门线曼哈顿寻路到锚点。层内路径只沿 `DOOR_Z` 横移，穿过分舱隔墙的门洞。问题出在人与人之间：候梯位挤在门线中段，彼此重叠。上下梯的人也会直接穿过正在排队的人。

结构性数值都集中在 `ship.config.ts`，包括层高、舱室 bounds、电梯井、门线、船壳、电梯、机位、光源和 FX。家具摆放写在各 props 文件里，和锚点坐标是靠重复的字面量隐式对齐的。这在计划允许的范围内，但以后调锚点很容易让人站进家具里。

`ShipStageAPI` 签名完整，`playCue` 和 `setGravity` 是空实现，带 DEV 日志。`?page=` 的合法性校验用了 `in` 运算符，原型链上的键会让整个应用崩溃。

<details>
<summary>Issues (8)</summary>

1. **候梯位穿模与遮挡** — `ELEVATOR.waitSpacing` 0.55 m 小于胶囊直径 0.7 m，6 人排队时相互重叠，还会挡住跟随镜头看轿厢的视线。建议改成两排候梯位（z 方向错开），或间距不小于 0.8 m，且限制在 |x| < 1.3 内。
2. **单人电梯吞吐不足** — 每趟服务约 15–25 s，驻留 6–18 s，6 人里大多数行程要跨层，队列会长期积压（verify.md 也看到其余船员都在排队）。可以调低跨层概率、加长驻留，或者在 P2 前实现顺路拼车。
3. **`?page=` 原型键崩溃** — `URL_PAGE in PAGE_COMPONENTS` 对 `toString`、`constructor` 也返回 true，`Page` 变成非组件后白屏。改用 `Object.hasOwn(PAGE_COMPONENTS, URL_PAGE)`。
4. **家具与锚点隐式耦合** — props 文件里的家具坐标（导航席、医护台、工作台等）手工对齐配置里的锚点，电梯门框高度 3.1 也没有取自 `ELEVATOR.car.h`。建议把家具位置挂到锚点或配置上派生，或者在 `validateShipConfig` 里加碰撞校验。
5. **draw call 超标** — 剖面全景每帧 672 次 draw call，目标是 400 以下，60 fps 也还没在真 GPU 上测。上直播前需要实测，必要时合并静态舱室几何。
6. **呼梯失败后永久卡住** — `CrewAgent` 忽略了 `elevator.request()` 的返回值，请求被拒后就一直停在 `waitingElevator`。现在调度器不会触发这条路径，但 P2 导播指令可能会。失败时应该回退到 idle。
7. **核心约束环净空不足** — D10 下约束环底面约 1.81 m，胶囊顶加行走摆动约 1.85 m，在门线上 |x| > 2.4 的区段走过会穿模。把约束环抬高约 0.2 m 即可。
8. **播报文本重复** — 机位 label 和舱名相同时，会显示「休眠墓园 · 休眠墓园」「聚变核心 · 聚变核心」。`shotLabel` 遇到同名时应省略机位名。

</details>

<details><summary>Details</summary>

## 舱室布局与封锁闸

`ELEVATOR_DECKS` 由 sealed 舱推导出 D8 locked，封锁状态只有一个来源。剖面截图（01）里能看到红色封锁横杆，墓园特写（08）能看到安保室地板下的红色闸板，破口一侧有结霜休眠舱。

## 门线寻路与电梯状态机

```
锚点 ──(x 不变)──▶ (x, DOOR_Z) ──(沿门线)──▶ 候梯位 ──▶ (0, DOOR_Z) ──▶ 轿厢 (0,0)
                                                   ▲
                       电梯：idle → moving → doorsOpen(等 boarded) → closing → moving → doorsOpen(等 released) → closing
```

门的停留计时要等 `boarded` / `released` 之后才开始，所以人没走进或走出轿厢时门不会关上。

问题在候梯位。`waitSlot` 的 x = (index − 2.5) × 0.55，6 个位置分布在 [-1.375, 1.375]，胶囊直径 0.7，相邻两人重叠 0.15 m（confirmed）。13 号截图里 5 个人挤成一排站在 D6 电梯门前，陈默在轿厢里被完全挡住，跟随镜头拍到的是一堵彩色胶囊墙。走向 `(0, DOOR_Z)` 的上梯者和出梯后沿门线横移的人，也会穿过排队的人。间距不能简单加大：6 × 0.8 m 会把候梯位推到 |x| = 2.0，进入分舱隔墙的门洞，所以需要两排候梯位或者限制同时排队的人数。

吞吐方面，一趟服务包括开门 0.6 s、走入 1.7 s、停留 1.2 s、关门 0.6 s、运行（最长约 55 m，约 14 s）、开门、走出 1.7 s、停留、关门，合计约 15–25 s。驻留 6–18 s，主场和公共舱大多不在同一层，6 人的跨层需求超过了单轿厢的能力（likely）。verify.md 也记录了「其余船员都还在排队」。计划里写明了 P1 不拼车，这个取舍我尊重；但它对直播画面的影响（长期排队）在计划里没有被讨论到。

`crewAgent` 在 `walking → waitingElevator` 时调用了 `elevator.request()`，但没检查返回值（confirmed）。封锁层、同层、重复请求都会返回 false，代理就永远停在候梯位。现在调度器从不选 sealed 舱，这条路径到不了，但 P2 一旦接入导播指令的「去某层」就可能触发。

## 道具与路径的隐式对齐

我逐个核对了各舱锚点的竖直路径（锚点 → 门线）和 props 坐标，比如导航席控制台 z∈[-1.8,-1.0] 对 `bridge_nav` z=-0.2，医护台 z∈[-0.8,0] 对 `medbay_desk` z=0.7，没有路径穿过家具。但这种正确性完全靠两个文件里重复的数字维持（confirmed），配置校验也不知道家具的存在。电梯井门框高度（3.1/3.12）和门框 x（±1.25）是写死的，没有取自 `ELEVATOR.car` 或 `SHAFT`。

D10 有一处净空问题（likely）：下约束环在 y = 3.0 − 1.1 = 1.9，管径 0.07，上面还有 0.18 高的刻度块，底面约 1.81 m。胶囊总高 1.8 m，加上 0.05 m 的行走摆动。门线在半径 3.6 的环下方的区段（|x| > 2.38）走过时，头顶和名牌会擦穿约束环。

## 导播接口、URL 参数与接入

`App.tsx` 的合法性校验 `URL_PAGE in PAGE_COMPONENTS` 会把原型链上的键当成合法页面（confirmed）：`?page=toString` 时 `PAGE_COMPONENTS[page]` 是一个函数而不是组件，`?page=__proto__` 时是对象，渲染时都会崩溃。

`WorldProvider` 每 250 ms 用新快照 setState，Provider 的 value 每次都是新对象，没有 memo，`world` 和 `snapshot` 共用一个 context。结果是 Canvas 里所有 `useShipWorld()` 消费者（6 个 CrewAvatar 加 Html 名牌、CameraRig、ElevatorCar）都会 4 Hz 重渲染（likely）。单次开销不大，但会和 672 的 draw call 一起挤占帧预算。

## 依赖与验证证据

`package.json` 里新增的 6 个包都是精确版本（three/@types/three 0.170.0、fiber 8.18.0、drei 9.122.0、postprocessing 2.19.1、vitest 3.2.4），peer 区间互相兼容。实现者记录 `npm run build` 通过，类型错误为 0，three 栈在 `ShipStagePage-*.js` 懒加载 chunk 里。这个结果我没有重跑。这个工作区不是 git 仓库，我没法直接 diff。`mock.ts` 和原有页面未改动这一点依据的是 verify.md 里的 SHA256 比对记录。

我实际看过的截图有：01（10 层剖面，6 人在 D6）、02（外观：暖窗带、两道誓约红带、+X 破口、散热翼、尾焰）、04（横屏 D4 特写和左侧导航）、05（舰桥空船长椅）、08（墓园）、10（聚变核心，Bloom 明显）、13（乘梯跟随）、14（陈默到达 D7 后勤·气闸）、24（Shell 内 05 页）。跨层证据由三部分组成：13 号播报条显示「D6 电梯井 → D7」、14 号显示到达 D7、verify.md 里有事件日志。13 号画面里轿厢中的陈默被排队人群挡住了，这正好是 Issue 1 的直接表现。

剖面 draw call 672 比目标高 68%（confirmed），swiftshader 下的 1.4 fps 说明不了真机性能，OBS 也没有实测。这几项要在第一次开播前用真 GPU 补测。

</details>

<details>
<summary>File map</summary>

- `package.json` / `package-lock.json`：新增 three/R3F/drei/postprocessing/vitest 精确版本，新增 `test` 脚本
- `src/App.tsx`：`PageId` 加 `ship`，`?page=` 解析，独立全屏渲染，lazy 加 Suspense
- `src/components/Shell.tsx`：`PAGES` 追加 05「3D Stage」
- `src/pages/ShipStagePage.tsx`：standalone 与 Shell 内两种容器
- `src/ship3d/ship.config.ts`：甲板、舱室、锚点、机位、电梯、光源、FX、配置校验
- `src/ship3d/crew.config.ts`：6 名船员、公共舱、出生点、身体参数
- `src/ship3d/sim/*`：RNG、门线寻路、电梯状态机、船员状态机、调度器
- `src/ship3d/stage/*`：导播类型与 API、World context、播报文本
- `src/ship3d/scene/**`：船壳、穹顶、引擎、散热翼、舱室外壳、电梯井、5 组道具、小人、镜头、灯光、后期、星空
- `src/ship3d/ui/*`：「薪」播报条、楼层导航、调试面板
- `src/ship3d/ShipStage.tsx` / `index.ts`：URL 参数、letterbox、Canvas
- `src/ship3d/__tests__/*`：配置、寻路、电梯、调度、播报文本 5 组单测

这个工作区没有 git，所以没有完整 diff，改动范围见 verify.md 第 5 节的哈希比对。

</details>
