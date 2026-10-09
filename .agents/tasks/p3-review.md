# 星泊号 3D 舞台 P3 第 2 轮复审：舱室镜头去前脸 + 剖切面遮罩

这是 P3 的第二轮复审，只看上一轮 7 条 findings 的处理和这轮新加的代码。用户在修复中途选了两个方案。1A：舱室镜头不画朝镜头一侧的前脸，包括门框、门扇和隔墙端头包边。2A：舱室镜头加剖切面遮罩，把上下邻层盖住。上轮唯一的 blocking 项（中庭 CAM-A-03 被门扇挡住）已经解决，i3-compare-room-hydro-0 和竖屏默认墙第三路里，垂直农场都完整露了出来。我自己重跑了 `npm test`（18 个文件，419 例全过）和 `npm run build`（`tsc -b` 加 vite，0 错误，只有已知的 chunk 警告）。`package.json` 的 sha256 仍是 `a47e07cf…`，art 下的文件在 git 基线之后没有变动。

Watch for:
- 餐厅 CAM-B-07 左侧（门洞附近）有一条竖直的亮白色面板。横屏画面和竖屏默认第一路里都能看到，来源我没有追到。confirmed（画面可见）
- 火种库 CAM-V-01 横屏画面约 60% 被遮罩盖住，只剩中间一条带。遮罩是按实际层高算的，结果正确，但构图偏空。confirmed

**Verdict**: APPROVED

## High-level view

前脸件单独放进 `LAYERS.FRONT`，包括 FrontFace 静态合批，以及 Doors 拆出来的前脸门扇和武器库锁灯这一组 InstancedMesh。`SHOT_LAYERS.room` 不含这一层，全景、楼层、跟随和外观镜头照常显示门和开合。舰桥门不朝镜头，所以留在 layer 0。机位都没动。cameraOcclusion 补上了上轮缺的那项检查：在画面中心 60% 区域内，统计真正被渲染出来的细件的投影占比。29 个机位在横屏和监控两种 aspect 下都 ≤ 5%。对照用例证明，前脸照常画时中庭、苏砚居住舱、餐厅都会超过 5%，所以这项检查确实能抓到上轮那类问题。

去掉前脸后，跨门的人会被近裁面切开。`crewDoorFade` 按身体离前脸的距离做抖动淡出，只在 `camera.userData.roomCut` 的镜头里生效，所以监控墙其他路里同一个人照常可见。名牌也按本舱的 x / y / z 范围隐藏。i3-door-fade-0..7 这组截图把淡出的整个过程都拍下来了。

遮罩是一个全屏四边形，上下切线按渲染相机逐帧求。船首端面外整列封口。船尾不在屏幕空间封口，改用一块做深度测试的挡板 `STERN_PLATE`，先打到舱内隔墙或天花的视线不会被误盖。代价是每个舱室镜头多 1–2 个 DC。DC 全部复测过，都在预算内：横屏全景 197（≤ 400），外观 65、起落架展开中 84（≤ 300），竖屏墙最坏 558（≤ 600）。动态光仍是 8 盏。

其余几条都已处理。横屏的舱室和楼层镜头用 `fitSafeFrame` 给 ShipMap 让出安全区，代价是画面内容约缩小 28%。`nose_gear_bay` 按规格实测值改成 35.43 → 41.11。电火花加了只在 debug 下出现的慢放滑条，i3-spark-compare 里可以看到 03 号残缺引擎旁的爆发。

<details>
<summary>Issues (3)</summary>

1. **餐厅机位左侧的亮白竖条**（non-blocking）：CAM-B-07 左侧门洞附近有一块亮白色竖直面板，i3-compare-room-mess-0 和 i3-compare-portrait-wall 第一路里都有。我推测是门洞侧壁，或者是某个没放进 FRONT 层的前脸件被走廊灯照亮。需要查清来源，按情况移到 FRONT 层或压暗。
2. **火种库镜头大部分被遮罩盖住**（non-blocking）：V-01 横屏画面上下各约 30% 是遮罩，储存罐长廊只占中间一条带。可以把机位压低、拉近，或者把 fov 收窄，让火种库的实际高度填满画面。
3. **甲板规格中前起落架数值前后不一致**（non-blocking，归属美术工作流）：`xingbo_v4_decks.md` 舱室表第 66 行是实测值（铰点 36.2，X 35.43 → 41.11），v4.3 修订说明和第 83 行仍是旧的约数（铰点 ≈ 35.5，X 35.4 → 40.7）。config 跟的是实测值。这份规格应由美术工作流统一更新，本工作流不写 art/**。

</details>

<details><summary>Details</summary>

### 前脸分层与遮挡测试

上轮的问题是门扇落在近裁面和舱室之间，稀疏射线测不出它。这轮从两头都处理了。渲染上，`isFrontDoor` 一个判定同时驱动 FrontFace、Doors 的分组和 RoomShell 的过滤，前脸件的归属只在一处定义。测试断言了 FRONT 层成员清单，也断言舰桥门不在里面。投影占比检查用 60 × 60 条射线，只统计近裁面之后、真正会被渲染的细件，和渲染路径用的是同一套层规则。

这套检查只覆盖「细件」。餐厅左侧那块亮白竖条是实心面，不在统计范围内，所以测试抓不到它。从位置看，它在门洞（x 30.4）附近，机位在 x 31.5。likely 是门洞侧壁或前脸残件被走廊灯照亮了，我没有在代码里定位到具体的 mesh。它不挡誓约墙，但在默认监控墙第一路里很显眼。

### 剖切面遮罩的边界处理

`roomMaskEdges` 的折线点数受着色器数组长度 N = 64 约束。调用方传 N − 4，给首尾封口留出余量，roomMask.test 对全部舱室和两种 aspect 断言过不越界。side 判定改了：原来用近裁面上的线性近似，现在算视线和前脸平面 z = planeZ 的交点 x。TS 端的 `sideMasked` 和 GLSL 的 `frontX` 是同一个公式，`isMasked` 也复用它，所以测试测的就是着色器的判定逻辑。视线不朝 −z 时整个像素都盖住，这是 fail-closed 的处理。

船尾挡板只挂在 MASK 层，靠深度测试工作。测试从画面四边取 36 条视线，断言越过 x = 1 的视线都落在挡板范围内。聚变核心画面左缘露出一块平涂钢色的挡板，上面没有誓约红描边。verify 里把它记成了已知取舍。

### 跨门淡出与名牌

淡出逐相机计算：`onBeforeRender` 读渲染相机的 `roomCut`。FBO 三路各自渲染时，同一个船员在舱室镜头里会淡出，在全景那一路里照常显示。淡出只看 z，所以站在舱内前沿（z 4.15–4.75）、并没有在跨门的人也会被淡化。单测断言了全部锚点都在完全可见区，正常的停留点不会碰到这种情况。名牌补了 x 范围判定，隔壁舱的人不再显示名牌（DOM 名牌不会被几何体遮挡）。

</details>

<details>
<summary>File map</summary>

- `src/ship3d/ship.config.ts`：LAYERS.FRONT / MASK、SHOT_LAYERS.room、`fitSafeFrame` / `NO_SAFE`、roomShot / deckShot 的 safe 参数、`CAMERAS.room.crewFade`、`nose_gear_bay`。
- `src/ship3d/fx.config.ts`：`cutaway.roomMask`。
- `src/ship3d/scene/interior/FrontFace.tsx`（新）：前脸包边和门框，单独合批放 FRONT 层。
- `src/ship3d/scene/interior/RoomCutMask.tsx`（新）：全屏遮罩着色器和船尾挡板。
- `src/ship3d/scene/interior/layout.ts`：`roomMaskEdges` / `sideMasked` / `STERN_PLATE` / `crewDoorFade` / `crewTagVisibleInRoom`。
- `src/ship3d/scene/interior/{Doors,Interior,RoomShell}.tsx`：按前脸 / 非前脸拆分门和门框。
- `src/ship3d/scene/{CameraRig.tsx,crew/Crew.tsx}`：横屏安全区取景、`roomCut` 标记、逐相机淡出和名牌。
- `src/ship3d/scene/hull/{DamageSparks.tsx,fxOverrides.ts}`、`ui/DebugPanel.tsx`：电火花慢放。
- 测试：`roomMask.test.ts`（新），`cameraOcclusion` / `config` / `followShot` / `shots` 有修改。
- 完整差异：对照 `.agents/tasks/p3-baseline.sha256.json` 和 git 基线 6a0d9cd（基线之后只有 roomMask.test / RoomCutMask / layout 三个文件还有改动）。

</details>
