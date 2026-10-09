# 星泊号 3D 舞台：竖塔 → 水平舰体 + 右舷剖面娃娃屋（P3）

P3 把 3D 舞台从 P2 的十层竖塔重建为水平舰体：外观用烘焙版 glb，按节点 / 连通块分组做 clipping 剖面并实时生成切口描边；内部按 v4.3 甲板规格重排 A/B/C 三层加封锁火种库；寻路改成「门—廊道」，电梯在 A/B/C 三层集选；导播增加外观 4 机位、起落架和监控墙分配；横屏是剖面全景加 ShipMap，竖屏是 FBO 三路「薪」监控墙。我自己重跑了 `npm test`（17 个文件，227 例全过）和 `npm run build`（0 错误，只有已知的 chunk 警告）。对照基线的哈希比对与 verify-p3.md 一致：`package.json` 未改，art/** 没有本工作流的写入。舱室表、禁入规则、电梯停靠层、DC 预算和动态光数量都与计划和甲板规格对得上。

Watch for:
- 竖屏默认第三路 CAM-A-03 生态中庭，机位正对中庭的门。闭合的栅格门扇就在画面正中，挡住垂直农场。confirmed
- 默认第一路 CAM-B-07 誓约墙，左侧约 1/4 画面被近景门框占着。confirmed
- cameraOcclusion 只用稀疏射线采样，测不出这两类问题。confirmed

**Verdict**: NEEDS_CHANGES

## High-level view

外观与剖面共用一个 glb。按「材质 × 裁切组」合批，shell / belly 两组挂凸盒裁切，模式切换只推平面常量，不触发重编译。集成轮又加了 stbd 组：剖面模式下，03 / 04 右舷引擎舱用抖动方式淡出。用户选的方案 A 已落地，代价是全景里只能看到两台左舷引擎和主喷口。glb 来源是 web 版（`xingbo_web.glb`，sha256 91de168d…），与 art 内源文件和 source.json 三方一致。

内部布局由 ship.config 唯一定义。22 个舱室加火种库的 x / z / y、所属层、主人、access 都和 p3-plan §3 一致，换算到甲板规格的 Y→z 也逐项吻合。偏差都已记录在 findings 里：火种库顶面取 −4.75（规格写的 −4.4 会和 C 层楼板重叠），A 层门线从 5.35 调到 5.25（净空测试要求）。`canEnter` 是唯一的禁入实现，调度、门开合、测试都调用它。600 s × 5 个种子的调度测试逐帧断言：没人进别人的居住舱，没人进 vault 或 escape_bay，armory 只有陆野进过。电梯只停 A/B/C，V 登记为 locked 并拒绝请求，井底有封锁闸。

DC 证据齐全，而且都在预算内：横屏全景 195（≤ 400）；竖屏墙默认 333，最坏情况 556（≤ 600）；外观 65，起落架展开时 84（≤ 300）。动态光是 8 盏，由测试断言。为了守住竖屏预算，舱段合批并成了整船一段，结构件因此失去分段视锥剔除。这是记录在案的取舍。

舱室镜头是这轮剩下的主要问题。P2 餐厅遮挡（门牌、警示条）的根因已经从结构上排除，誓约墙本身没有被挡。但 §6 机位规则只按锚点、舱心、后墙 3×3 采样，并允许细立柱挡 10%。所以「机位正对门洞，门扇占据画面中央」这种情况能通过测试，而它就出现在默认监控墙上。

<details>
<summary>Issues (7)</summary>

1. **中庭默认机位被门扇挡住**（blocking）：CAM-A-03 在 x 14.4，正对 x 14.2 的中庭门，闭合的栅格门扇横在画面正中。把机位挪离门洞（例如 x ≈ 12.3 或 16.4，再微调看点），并重跑 cameraOcclusion 和截图。
2. **遮挡测试量不出画面占比**：cameraOcclusion 只看稀疏射线，门扇、门框的屏幕占比没有约束。给前脸门框和门扇加投影面积检查（比如画面中心 60% 区域内细件投影 ≤ 5%），或者按门洞中心 x 和机位 x 的距离设下限。
3. **誓约墙机位左侧被门框占据**：CAM-B-07 左侧约 25% 画面是近景门框和门扇，誓约墙本身清楚。可以把机位往 +x 挪，或在构图上接受；建议与第 1 条一起处理。
4. **横屏舱室和楼层机位压在 ShipMap 下**：只有全景留了 safeBottom，舱室和楼层画面下方 19% 被导航条覆盖（例如餐厅长凳）。给 room / deck shot 也加横屏安全区取景。
5. **舱室镜头透过楼板看到邻层**：舱室画面上沿能看到上层的管线和设备，火种库画面上半部是 C 层居住舱。可以考虑给舱室镜头加上下裁切平面。
6. **前起落架舱 Filler 与 v4.3 实测值有偏差**：规格（10-05 更新）写舱体在 X 35.43 → 41.11、铰点 X 36.2；config 是 35.4 → 40.7，注释写铰点 ≈ 35.5。按规格更新 `nose_gear_bay`。
7. **电火花缺少可见截图证据**：f4-spark-0..2 在 SwiftShader 下没有捕到可辨认的火花，证据只有代码和 DC。在真 GPU 或放慢爆发节奏的调试模式下补一张。

</details>

<details><summary>Details</summary>

### 剖面切法与右舷引擎舱

剖面按 p3-plan §2 实现。shell 裁切盒是 `z > 4.6 且 1 < x < 45.5`，belly 是 `z > 2 且 11.5 < x < 26.5`。烘焙版把静态件合成了 XB_hull / XB_details / XB_engines 三个 mesh，节点前缀分不开，所以 `GLB.islandRules` 改按焊接后的连通块包围盒来分组。这条路比计划多了一层，但不依赖具体材质名或节点名，替换 glb 后只需要重新核对规则。

集成轮的 stbd 组解决了「近裁面 z = 9 把右舷引擎舱切成空心半壳、挡住船尾舱室」的接缝。淡出用共享 uniform `STBD_FADE` 驱动，04 号尾焰、03 号电火花、右舷航行灯光晕一起乘这个系数，降到 0 时隐藏对应 mesh。DC 测试结果是剖面不变，外观 +6。后果要明确：剖面全景、竖屏全景那一路、三个楼层镜头里都看不到 03 号的残缺引擎和电火花，只有外观模式能看到。这符合用户选的方案 A，记在这里供之后导播编排参考。

```
外观模式           剖面模式
01 02 03 04 主     01 02 主   （03/04 抖动淡出 0.5 s，= 0 时隐藏）
03：无尾焰 + 电火花  电火花亮度 × STBD_FADE → 0
```

### 舱室表、禁入与电梯

舱室坐标、门的 x、access、owner/allow 都逐项对照过 p3-plan §3 和甲板规格（Y→z 换算后），没有发现偏差。居住舱尺寸：船尾 3 间各 3.5 m，船首 3 间各 3.1 m，深度都是 4 m（z 0.9 → 4.9）。escape_bay 和 vault 的 `door` 都是 null，`validateShipConfig` 强制要求 sealed 和「无门」一一对应。默认监控路编号用 CAM-B-07，而不是计划里写的 CAM-B-01，这是因为编号规则是按声明顺序排的，findings 里已经说明。

`ELEVATOR_DECKS` 把 V 登记为 locked。elevator.test 覆盖拒绝 V、集选、顺路改停、容量、超时，以及相邻层 / 全程的行程时长（实测 4.05 s 和 6.72 s）。跟随乘梯机位从计划的 (carY + 1.6, z 10) 改成了 (carY + 3.0, z 8.2)，因为原机位下后排乘客会被前排挡住，followShot.test 有对照用例证明这一点。

### 舱室机位遮挡：测试与画面不一致

P2 餐厅的问题是门牌和警示门楣横在誓约墙前面，这一类在结构上已经排除：`signDefs()` 是标牌的唯一来源，测试断言没有 z > 4.6 的竖直标牌。但新外壳的前脸保留了 0.1 m 的门框，还有闭合时的栅格门扇（竖梃加三道横档，门洞 1.0 × 2.1）。舱室机位在 z 8–9，近裁面截在 z ≈ 5.15，门扇在 z ≈ 4.97，所以门扇一定会被渲染出来。

只要机位 x 接近门中心，距离又只有 3–4 m，门扇就会占据画面中央。CAM-A-03（x 14.4，门在 x 14.2）就是这种情况，i2-room-hydro-0.png 和 i2-portrait-wall.png 第三路里，门扇正好挡在种植架前面。CAM-B-07（x 31.5，门在 x 30.4）则是门框和门扇落在画面左侧近景。cameraOcclusion 只测锚点、舱心、后墙 3×3 这几条射线，细件挡住的比例 ≤ 10% 就算通过，量不出屏幕占比。这两路都在竖屏默认监控墙里，而且用户在 P2 已经对同类问题提过意见，所以我把中庭这一路定为 blocking。

另外两个已知限制会影响画面质量，但 FEAT-003 / 004 已经如实记录。第一，横屏舱室和楼层机位没有为 ShipMap 留安全区。第二，舱室镜头会透过楼板看到邻层（例如餐厅上沿露出 A 层管线）。

### 预算与合批取舍

FEAT-004 的降级用的是 §8 第 2 步，把 10 段合并成整船一段，竖屏最坏情况从 611 降到 395。归因方法（拦截 onBeforeRender，按合批根统计）和每一步前后的数值都写进了 findings，符合计划要求。代价是结构件不再按段做视锥剔除，每个镜头都会提交整船的结构三角形。竖屏 3 路加上主场景，每帧要提交 3 遍，SwiftShader 下帧率 1–4 fps，没有真 GPU 的帧时间数据。这是 likely 的性能风险，还没有证据表明它会造成问题，所以没有列入 Issues。

### 配置与 FX 集中

尺寸、机位、光源、glb 分组都在 ship.config，动效参数在 fx.config。我用 grep 扫了 `uTime / elapsedTime × 数字` 的字面量，src/ship3d 下没有命中（LivingProps 的 `2 * Math.PI / growPeriod` 来自 FX）。灯光只在 Lights.tsx 里从 `LIGHTS` 生成。`?layout`、`?debug`、`?page=ship` 的入口文件（App.tsx、ShipStagePage.tsx、pageParam.ts）哈希与基线一致，verify-p3 有横竖屏往返、`?page=toString` / `__proto__` 回退的实测记录。

</details>

<details>
<summary>File map</summary>

- `src/ship3d/ship.config.ts`：重写。新甲板、舱室、Filler、船壳表、电梯、裁切 / glb 分组、机位函数、LIGHTS、校验。
- `src/ship3d/crew.config.ts`、`fx.config.ts`：homeRooms 与权重池；cutaway / sparks / glb / gear / monitorWall / stbdFade。
- `src/ship3d/scene/hull/*`（新）：glbProcess、cutaway、sectionSlice、ShipModel、Thrusters、DamageSparks、Beacon、NavLights、Gear、SectionEdge。
- `src/ship3d/scene/interior/*`（新）：layout / geometry 纯函数、舱壳、楼板、廊道、门、井道、爬梯、各舱道具。
- `src/ship3d/scene/monitor/*`（新）：feedLayout、MonitorWall（FBO 3 路加合成）。
- `src/ship3d/scene/{CameraRig,Effects,Lights,ShipScene}.tsx`、`batch/*`、`crew/Crew.tsx`：共用 shot 相机、Effects 参数化、layer 合批。
- `src/ship3d/sim/*`：门—廊道寻路、A/B/C 电梯、加权调度。
- `src/ship3d/stage/*`：stageReducer（feeds / gear / exterior）、shotLabel。
- `src/ship3d/ui/{ShipMap,FeedTags}.tsx`（新），`DebugPanel`、`XinTicker` 修改，`DeckNavigator` 删除。
- 删除：`scene/decks/{Decks,Doors,ElevatorShaft,RoomShell}.tsx`、`decks/props/*`、竖塔 `scene/hull/*`。原文件在 `.agents/tasks/task-ship3d-p3/p2-src-snapshot/`。
- `public/models/xingbo.glb`、`xingbo.source.json`（新，web 版）。
- 测试：新增 6 个，修改 10 个。完整差异：对照 `.agents/tasks/p3-baseline.sha256.json` 和 p2-src-snapshot。

</details>
