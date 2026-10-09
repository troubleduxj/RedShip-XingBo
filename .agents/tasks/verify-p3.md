# P3 验证记录（FEAT-004 收尾）

验证日期 2026-10-06。环境：Windows，vite 6（`npx vite --port 5174 --strictPort`，由验证脚本 spawn，结束时 `taskkill /T /F`），Playwright 1.55.0 + Chromium headless + SwiftShader（`ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)))`，1–4 fps）。横屏视口 1280×720，竖屏 540×960，dpr 1，均为 `?page=ship&layout=…&debug=1`。

## 1. 构建与测试

- `npm test`：17 个文件，224 个用例全部通过。新增 `__tests__/feedLayout.test.ts`；`stageReducer.test`、`shots.test`、`shotLabel.test`、`config.test`、`interiorLayout.test` 有补充。
- `npm run build`：0 个错误。只有已知的 chunk > 500 kB 警告（P1 起就有）。

## 2. glb 来源

当前用的是烘焙版：`art/ship/export/READY.json` 存在（generated 2026-10-05 07:46:17）。

- `public/models/xingbo.glb` 就是 `art/ship/export/xingbo_web.glb`，sha256 `91de168dd7ba52708861f7266ea0fce9949cba487bb497a9d34ce50d0b398764`，19,295,260 B，`kind: web`，`ready: true`。
- 本步骤复查了 READY.json（sha256 `738ecaf1…`）和 xingbo_web.glb 的哈希，都与 FEAT-002 复制时记录在 `public/models/xingbo.source.json` 里的值一致。源文件没变，所以没有重新复制，source.json 也没改。
- 调试面板显示「glb：web · art/ship/export/xingbo_web.glb · 91de168d」。

## 3. Draw call

读数来自 `[data-testid=draw-calls]`（总计）和 `[data-testid=draw-calls-feeds]`（竖屏各路，等于每路 `gl.render` 前后 `gl.info.render.calls` 的差值）。每次切换机位后先等 ≥ 22 帧，再等 0.7 s，然后读数。

### 3.1 FEAT-004 降级（p3-plan §8 第 2 步：把舱段并成更大的合批根）

FEAT-003 的 10 段合批下，竖屏监控墙的最坏情况（feed0 = 全景）实测 **611 > 600**。

用临时 DC 归因脚本（拦截 `Object3D.onBeforeRender`，按合批根统计）查了原因：

- 全景里舱内 structure 占 205 个 DC：A-aft 32、B-aft 28、C-aft 25、B-fore 22、A-fore 22……
- 同一个材质键在各段里重复出现。
- 舱室镜头也会透过上下层看到相邻的段。

所以并段能让每个镜头的 DC 都下降。实测结果（竖屏各路 DC）：

| 镜头 | 10 段（FEAT-003） | 按层并段 | 整船一段（最终） |
|---|---|---|---|
| 全景 CAM-SEC-01（feed） | 269 | 242 | 178 |
| 餐厅 CAM-B-07 | 191 | 162 | 107 |
| 舰桥 CAM-B-09 | 131 | 125 | 89 |
| 中庭 CAM-A-03 | 193 | 181 | 117 |
| 心理疏导 CAM-B-05 | — | 221 | 152 |
| 厨房 CAM-B-06 | — | 204 | 143 |
| 楼层 CAM-A-00 | 270 | 243 | 179 |
| 墙合计：feed0 = 全景 | 611 | 568 | **395** |

改动只有一处：`ship.config.ts` 的 `SEGMENTS` 改成整船一段（`shared: true`，楼板 / 廊道 / 爬梯 / 井道也挂在这一段）。画面不变，只是结构件不再按段做视锥剔除。第 1 步（把更多小件移到 detail 层）和第 3 步（降低渲染比例，它不减少 DC）都没用上。

### 3.2 横屏（单视图，预算：全景 ≤ 400，外观 ≤ 300）

| 机位 | DC | 机位 | DC |
|---|---|---|---|
| **CAM-SEC-01 全舰剖面** | **195**（重置后复读 195） | CAM-B-05 心理疏导室 | 169 |
| CAM-A-00 指挥层 | 196 | CAM-B-06 厨房 | 158 |
| CAM-B-00 生活层 | 197 | CAM-B-07 餐厅 · 誓约墙 | 122 |
| CAM-C-00 居住层 | 174 | CAM-B-08 餐厅 · 长桌 | 115 |
| CAM-A-01 轮机控制室 | 93 | CAM-B-09 舰桥 · 空船长席 | 88 |
| CAM-A-02 维修工坊 | 107 | CAM-B-10 舰桥 · 投票祭台 | 72 |
| CAM-A-03 生态中庭 | 133 | CAM-B-11 舰桥 · 驾驶席 | 45 |
| CAM-A-04 安保室 · 监控墙 | 148 | CAM-C-01 老周居住舱 | 123 |
| CAM-A-05 安保室 · 对接口 | 142 | CAM-C-02 陆野居住舱 | 127 |
| CAM-A-06 武器库 | 157 | CAM-C-03 林知晚居住舱 | 141 |
| CAM-A-07 观星舱 | 148 | CAM-C-04 阿荔居住舱 | 128 |
| CAM-A-08 导航室 ·「薪」核心 | 116 | CAM-C-05 苏砚居住舱 | 115 |
| CAM-B-01 聚变核心 | 102 | CAM-C-06 陈默居住舱 | 104 |
| CAM-B-02 核心控制台 | 71 | CAM-C-07 公共卫浴 | 150 |
| CAM-B-03 后勤库 · 气闸 | 139 | CAM-C-08 逃生舱坞 | 122 |
| CAM-B-04 医疗舱 | 158 | CAM-V-01 / V-02 火种库 | 134 / 114 |

外观：

| 外观机位 | DC |
|---|---|
| front34 | 59 |
| rear34 | 59 |
| flyby | 59 |
| orbit | 59 |
| 起落架展开中 | 78 |
| 起落架放下 | 78 |
| 起落架收回后 | 59 |

跟随乘梯（CAM-TRK-zhou_shenxing，先快进 87.6 s 模拟时间到他候梯，再实时跟拍）：

| 时刻 | 状态 | DC |
|---|---|---|
| k0 | 乘梯，A 层（y 1.8）→ C | 163 |
| k1 | 乘梯，到达 C（y −4.6） | 119 |
| k2 | 出梯后在 C 层廊道行走 | 155 |

### 3.3 竖屏「薪」监控墙（预算：3 路合计 ≤ 600）

| 3 路组合 | 总计 | 各路 |
|---|---|---|
| **默认**：B-07 誓约墙 / B-09 空船长席 / A-03 中庭 | **333** | 107 / 89 / 117 |
| **最坏情况**：feed0 = 全景（外观 → 剖面），B-07 / B-09 | **395** | 178 / 108 / 89 |
| 全景 + 两个最重的舱室（B-05、B-06） | 494 | 178 / 152 / 143 |
| 3 个楼层镜头 A-00 / B-00 / C-00 | 537 | 179 / 179 / 159 |
| 全景 + A-00 + B-00 | 556 | 178 / 179 / 179 |
| A-00 / 跟随阿荔 / C-05（点击 ShipMap 后） | 459 | 179 / 141 / 119 |
| V-01 / V-02 / B-11 | 278 | 121 / 104 / 33 |
| 跟随陆野 / C-02 / C-03 | 426 | 148 / 129 / 129 |
| resetView 后 | 339 | 107 / 89 / 123 |

- 合成场景加后期链（Bloom 的 mip 链、EffectPass、3 个画面四边形）一共约 20 DC，整面墙只跑一次。
- 所有组合都 ≤ 600，目前测到的最大值是 556。
- 竖屏外观（单视图全幅外观）：59 DC。

动态光没有改，仍是 8 盏（LIGHTS，config.test 断言）。

## 4. 交互与布局（Playwright 实测）

横屏：

- 默认显示剖面全景加底部 ShipMap，播报条为「[薪] CAM-SEC-01 · 全舰剖面」。
- 点击 ShipMap：
  - 舱室「餐厅」→ CAM-B-07 · 餐厅 · 誓约墙
  - 层标 B → CAM-B-00
  - 色点「陆野」→ CAM-TRK-lu_ye
- 键盘：聚焦「生态中庭」后按 Enter → CAM-A-03。焦点停在 `data-room=hydro` 上，有 focus-visible 虚线高亮。

竖屏：

- 默认 3 路为 CAM-B-07 / B-09 / A-03，每路都有角标「● REC CAM-… · 舱名 · 机位名」和在场船员色签。
- 监控墙模式下 Html 名牌数为 0。
- 播报条显示 feeds[0]。
- feeds 依次下移（均为实测）：

| 操作 | 操作后 feeds |
|---|---|
| focusRoom(vault) | V-01 / B-07 / B-09 |
| 点击 ShipMap 苏砚居住舱 | C-05 / V-01 / B-07 |
| 点击阿荔色点 | TRK-a_li / C-05 / V-01 |
| 点击层标 A | A-00 / TRK-a_li / C-05 |
| 调试面板下拉框把 F2 改为 CAM-B-05（assignFeed） | A-00 / TRK-a_li / B-05 |

- setMode('exterior')：退回单视图全幅外观，不显示角标，ShipMap 保留。
- setMode('cutaway')：全景推入 feeds[0]。

其他：

- 运行时 `setLayout`：横屏 → 竖屏 → 横屏、竖屏 → 横屏 → 竖屏，`data-layout` 都正确，没有报错。
- `?page=toString`、`?page=__proto__`：都回退到 Live 页（没有 ship-stage，`main` 里显示 Live 页内容）。

## 5. 控制台

- 横屏和竖屏的全部扫描中，console error 为 0，pageerror 为 0，ship 页的 warning 也为 0。
- 只有 `?page=toString` / `?page=__proto__` 打开的 Live 页有 4 条 warning：本地没有后端，`ws://localhost:5174/ws/live` 连不上。它们不是 error，是 Live 页本来的行为，与 3D 舞台无关。

## 6. 截图（`.agents/screenshots/p3/`，本步骤 f4-* 共 54 张）

外观与起落架：

- 外观 4 机位：`f4-ext-front34.png`、`f4-ext-rear34.png`、`f4-ext-flyby.png`、`f4-ext-orbit.png`
- 起落架：`f4-gear-mid.png`、`f4-gear-down.png`
- 03 号引擎电火花特写：`f4-spark-0..2.png`（rear34 下按 exteriorShot 投影 ANCHOR_spark_damaged 裁切）

横屏：

- 全景加 ShipMap：`f4-landscape-cutaway.png`
- 点击 ShipMap 餐厅后：`f4-landscape-map-click-mess.png`
- 楼层镜头：`f4-deck-A.png`、`f4-deck-B.png`、`f4-deck-C.png`
- 全部舱室机位：`f4-room-<id>-<i>.png`，共 29 张
  - 餐厅两个机位单独看了：`f4-room-mess-0.png`（誓约墙）、`f4-room-mess-1.png`（长桌）。近景没有门牌或警示条，只有细门框立柱，在 cameraOcclusion 允许的范围内。
  - 火种库两个机位：`f4-room-vault-0.png`、`f4-room-vault-1.png`
- 跟随乘梯序列：`f4-follow-elevator-0..2.png`

竖屏：

- 监控墙：`f4-portrait-wall.png`（默认）
- `f4-portrait-wall-panorama.png`（feed0 = 全景）
- `f4-portrait-wall-shifted.png`（点击后下移）
- 各组合：`f4-portrait-wall-panorama+B-05+B-06.png`、`…-decks-A-B-C.png`、`…-panorama+deckA+deckB.png`、`…-vault-0-1+bridge-2.png`、`…-follow-lu_ye+cabins.png`
- 竖屏外观单视图：`f4-portrait-exterior.png`

## 7. 基线哈希比对（对照 `p3-baseline.sha256.json`）

范围是基线覆盖的 `src/**` 和 `package.json`，另加新建的 `public/**`。

**package.json：未改**（`a47e07cf…`，与基线一致）。

**新增 44 个：**

- `public/models/xingbo.glb`、`public/models/xingbo.source.json`
- 测试：`src/ship3d/__tests__/{cameraOcclusion,feedLayout,glbProcess,interiorLayout,sectionSlice,stageReducer}.test.ts`
- `src/ship3d/scene/hull/{Beacon,DamageSparks,Gear,NavLights,SectionEdge,ShipModel,Thrusters}.tsx` 与 `{cutaway,fxOverrides,glbProcess,glbStatus,sectionSlice}.ts`
- `src/ship3d/scene/interior/{Corridor,Doors,ElevatorShaft,Fillers,Interior,Ladder,RoomShell,Slabs}.tsx`、`{geometry,layout}.ts`、`props/{CabinProps,CommandProps,common,GuardProps,LivingProps,parts,PowerProps,SealedProps}.tsx`、`props/shaders.ts`
- `src/ship3d/scene/monitor/{feedLayout.ts,MonitorWall.tsx}`
- `src/ship3d/stage/stageReducer.ts`
- `src/ship3d/ui/{FeedTags,ShipMap}.tsx`

**删除 16 个：**

- `src/ship3d/scene/decks/{Decks,Doors,ElevatorShaft,RoomShell}.tsx`
- `src/ship3d/scene/decks/props/{Command,Cryo,Guard,Living,Power}Props.tsx`
- `src/ship3d/scene/hull/{Dome,Engine,Hull,HullDetails,OathBeacon,Radiators}.tsx`
- `src/ship3d/ui/DeckNavigator.tsx`

原样副本在 `.agents/tasks/task-ship3d-p3/p2-src-snapshot/`。

**修改 32 个：**

- 测试：`src/ship3d/__tests__/{buildBatches,config,crewAgent,elevator,followCamera,followShot,navigation,scheduler,shotLabel,shots}.test.ts`
- 配置：`src/ship3d/{crew.config,fx.config,ship.config}.ts`、`src/ship3d/ShipStage.tsx`
- 场景：`src/ship3d/scene/{CameraRig,Effects,Lights,ShipScene}.tsx`、`scene/batch/{buildBatches.ts,StaticBatch.tsx}`、`scene/crew/Crew.tsx`、`scene/decks/decor.tsx`、`scene/textures/procedural.ts`
- 模拟：`src/ship3d/sim/{crewAgent,elevator,navigation,scheduler}.ts`
- 导播：`src/ship3d/stage/{ShipStageContext.tsx,shotLabel.ts,types.ts}`
- 界面：`src/ship3d/ui/{DebugPanel,XinTicker}.tsx`

**未改 32 个**，包括 `src/App.tsx`、`src/pages/ShipStagePage.tsx`、`src/pageParam.ts`、`src/__tests__/pageParam.test.ts`、`src/ship3d/index.ts`、`src/ship3d/stage/WorldContext.tsx`、`scene/cameraStep.ts`、`scene/fx/*`、`scene/Starfield.tsx` 等。

**art/\*\*：** 本工作流只读过 READY.json 和 glb 的哈希，没有写入。art 下 2026-10-05 07:47 之后修改的文件（`xingbo_v4_decks.md`、`xb_lib/params.py`、`p_gear.py`、`v4-verify.md`、`portraits/portrait_prompts.md`）都出自并行的美术工作流。

## 8. 清理

- `%TEMP%\ship3d-p3-verify`（Playwright 临时安装、验证脚本、DC 归因脚本、JSON 结果）已删除。
- 5174 端口无监听。5173 未触碰。
- 临时冒烟截图已删除。
- 归因实验时临时改过 `ship.config.ts`，已从备份恢复，之后才正式写入 SEGMENTS。


## 集成验证 · 第 1 轮（2026-10-08 ~ 10-09，finalize 前，fixer）

环境同上（Playwright 1.55.0 + SwiftShader，横屏 1280×720、竖屏 540×960，dpr 1）。vite 改为在验证脚本进程内用项目 `vite.config.ts` 启动（5174、strictPort、host 127.0.0.1），watch 忽略 `backend/**`、`art/**`、`.agents/**`、`dist/**`。原因：第一次扫描被并行工作流写 `backend/out/tune/*` 触发的整页重载打断（execution context destroyed），这是环境问题，不是 P3 缺陷。截图时用临时 style 隐藏调试面板与 FPS 角标，DC 照常读取。

### 1. 构建、测试、glb

- 修复前：`npm test` 17 个文件 224 例全过，`npm run build` 0 错误。
- 修复后：`npm test` 17 个文件 **227 例**全过（glbProcess.test 新增右舷 stbd 组 / 淡出步进 / 03·04 名单 3 例，并扩充分类与连通块用例）；`npm run build` 0 错误（只有已知 chunk > 500 kB 警告）。
- glb：`READY.json` 存在，`public/models/xingbo.glb` 就是 `xingbo_web.glb`（sha256 `91de168d…`，与 art 内源文件及 source.json 一致），无需换文件。

### 2. 修复的接缝：剖面全景里右舷 03 / 04 引擎舱被近裁面切成空心半壳

问题（跨 FEAT-001 / FEAT-002）：CAM-SEC-01 的 near 截在 z = 9（FEAT-001 机位），右舷引擎舱 z ≈ 9.4 → 13.8 属于不裁切的 none 组（FEAT-002）。全景画面左侧两台引擎舱被横切成空心半壳，正好挡住船尾的轮机控制室、维修工坊、聚变核心；竖屏墙的全景那一路一样。按用户选择方案 A 修复（只在剖面模式隐藏，外观不变）：

- `ship.config`：`ClipGroup` 新增 `stbd`；`GLB.groups.stbd`（04 号喷口自发光、04 号 / 03 号进气环、03 号余烬、v4 的右舷引擎舱节点）；`GLB.islandRules` 新增：XB_engines 中整块 z > 3 的连通块 → stbd（实测烘焙版 500 块 / 30,108 三角；唯一跨 z = 3 的块是左舷上挂架越顶的横梁，z −11.8 → 4.3，在近裁面之内，保留），XB_hull 中右舷挂架整流罩（|z| > 7.8 且整块 z > 0）→ stbd，左舷仍为 none；`CUTAWAY.stbdEngines = ['03', '04']`。
- `fx.config`：`FX.cutaway.stbdFade = 0.5` s。
- `cutaway.ts`：共享 uniform `STBD_FADE`、纯函数 `stepStbdFade`、4×4 有序抖动丢弃钩子 `stbdFadeHook`（不透明材质保持不透明，不改排序、不重编译）。
- `glbProcess`：stbd 组克隆材质挂抖动钩子（源材质不变、不裁切）；右舷航行灯（装在 04 号舱外端）的克隆也进 stbd 组；返回 `stbdMeshes`。
- `ShipModel`：每帧按模式推进 STBD_FADE（剖面 → 0、外观 → 1，0.5 s 线性；首帧直接落到目标，默认剖面加载时不播淡出），= 0 时 stbd mesh `visible = false` 省 DC。
- `Thrusters`：04 号尾焰（外焰 / 焰芯 / 激波环 / 喉部盘）带 `aStbd` 属性，亮度 × STBD_FADE（同一几何内，不增 DC）；`DamageSparks`：03 号电火花亮度 × STBD_FADE，= 0 时隐藏；`NavLights`：右舷光晕 × STBD_FADE。
- 规则是全局的（模式驱动的共享 uniform），所以横屏全景、竖屏墙全景那一路、3 个楼层镜头（都渲染 glb 层）自动一致；舱室 / 跟随镜头本来就不渲染 glb 层，不受影响。左舷 01 / 02 引擎舱、主喷口与其尾焰不在名单内，剖面里照常显示（单测断言名单只有 03 / 04、stbd 前缀不含 port / main）。

淡出过程实测（逐帧采样应用内 `STBD_FADE`，SwiftShader 1–4 fps、单帧 dt 上限 0.1 s，所以每帧 0.2；真 GPU 60 fps 下为 0.5 s 平滑溶解）：

| 切换 | 逐帧值 |
|---|---|
| 剖面 → 外观 | 0 → 0.2 → 0.4 → 0.6 → 0.8 → 0.842 → 1 |
| 外观 → 剖面 | 1 → 0.8 → 0.6 → 0.4 → 0.2 → 0 |

对比图：

- 横屏全景：`.agents/screenshots/p3/i2-compare-landscape-cutaway.png`（上 = 修改前 `i1-landscape-cutaway.png`，下 = 修改后 `i2-landscape-cutaway.png`）。修改后轮机控制室、维修工坊、聚变核心完整可见，船尾主喷口与左舷尾焰仍在。
- 竖屏墙全景：`.agents/screenshots/p3/i2-compare-portrait-panorama.png`（左 = `i1-portrait-wall-panorama.png`，右 = `i2-portrait-wall-panorama.png`）。
- 外观回来后 4 台引擎舱完整、03 号残缺：`i2-ext-rear34-after.png`；楼层镜头：`i2-deck-A/B/C.png`。

### 3. DC（修复后，`[data-testid=draw-calls]` / `draw-calls-feeds`，每次切换等 ≥ 22 帧 + 0.7 s）

| 项目 | 修复前（i1） | 修复后（i2） | 预算 |
|---|---|---|---|
| 横屏全景 CAM-SEC-01 | 195 | **195** | ≤ 400 |
| 楼层 A / B / C | 196 / 197 / 174 | 194 / 194 / 172 | — |
| 29 个舱室机位 | 45–164 | 45–163 | — |
| 外观 4 机位 | 59 | **65**（stbd 拆组 +6） | ≤ 300 |
| 起落架展开中 / 放下 / 收回 | 59* / 78 / 59 | 83 / 84 / 65 | ≤ 300 |
| 跟随乘梯（林知晚 B → A：乘梯 / 出梯 / 行走） | 160 / 161 / 152 | 160 / 158 / 163 | — |
| 竖屏墙默认 B-07 / B-09 / A-03 | 333（107 / 89 / 117） | **333**（107 / 89 / 117） | ≤ 600 |
| 竖屏墙最坏情况 feed0 = 全景 | 394（178 / 107 / 89） | **394**（178 / 107 / 89） | ≤ 600 |
| 全景 + B-05 + B-06 | 497 | 486 | ≤ 600 |
| 3 个楼层镜头 | 537 | 530 | ≤ 600 |
| 竖屏外观单视图 | 59 | 65 | ≤ 300 |

\* i1 的「展开中」读数落在动画开始前一帧。外观多出的 6 个 DC 是右舷件从 none 组拆到 stbd 组后多出的「材质 × 组」桶；剖面模式下它们 visible = false，所以剖面 DC 不变或略降。

### 4. 交互、控制台、回退

- 横屏 ShipMap：点餐厅 → CAM-B-07，点层标 B → CAM-B-00，点陆野色点 → CAM-TRK-lu_ye。
- 竖屏 feeds 下移：focusRoom(vault) → V-01 / A-00 / B-00；点苏砚居住舱 → C-05 / V-01 / A-00；点阿荔色点 → TRK-a_li / C-05 / V-01。setLayout 横 ↔ 竖往返正确，resetView 回默认 3 路。监控墙 Html 名牌 0。
- console error 0、pageerror 0（i1、i2、淡出采样三次运行）；`?page=toString`、`?page=__proto__` 都回退 Live 页（无 ship-stage）。

### 5. 哈希与清理

- `package.json` sha256 `a47e07cf…` 与基线一致。本轮修改 `src/ship3d/{ship.config,fx.config}.ts`、`scene/hull/{cutaway.ts,glbProcess.ts,ShipModel.tsx,Thrusters.tsx,DamageSparks.tsx,NavLights.tsx}`、`__tests__/glbProcess.test.ts`，无新增 / 删除源文件。
- `art/**` 未写入（只读了 READY.json 和 glb 哈希；art 下 2026-10-08 22:10 之后无文件变动）。
- 新截图 `i1-*`（修复前，部分带调试面板）、`i2-*`（修复后，无调试面板）、`i2-compare-*`；`%TEMP%\ship3d-p3-verify`（Playwright、扫描 / glb 采样脚本、结果 JSON、Thrusters 备份）已删除，5174 无监听，5173 未触碰。


## 集成验证 · 第 2 轮（2026-10-09 ~ 10-10，fixer，对应 p3-review.json 7 条 findings）

环境同第 1 轮（Playwright 1.55.0 + SwiftShader，横屏 1280×720、竖屏 540×960，dpr 1；vite 在脚本进程内以项目 vite.config.ts 启动在 5174，watch 忽略 backend / art / .agents / dist）。截图隐藏调试面板与 FPS 角标。用户在本轮中途做了两项选择（**1A**：舱室镜头不画朝镜头一侧的前脸门框 / 门扇 / 包边；**2A**：舱室镜头加剖切面遮罩），并补充：舱内其他门照常、跨门不穿帮（淡入淡出）、遮罩与切口描边同色同质感、贴天花 / 地板不露缝、挑高舱按实际高度、重拍 6 组前后对比并复核 DC。

### 1. 构建、测试、glb

- `npm test`：18 个文件 **419 例**全过（第 1 轮 227 例）。新增 `__tests__/roomMask.test.ts`（127 例）；`cameraOcclusion.test` 增加画面中心 60% 细件投影占比检查（横屏 + 监控画面 × 29 机位）与对照用例；`shots.test` 增加横屏安全区取景；`config.test` / `followShot.test` 更新。
- `npm run build`：0 错误（只有已知 chunk > 500 kB 警告）。
- glb：READY.json 仍在，`public/models/xingbo.glb` = `xingbo_web.glb`（sha256 `91de168d…`），未换文件。
- 注：有一次全量测试与浏览器扫描并发运行，3 例 5 s 超时（CPU 争用）；单独重跑全绿，上面是单独运行的结果。

### 2. 逐条修复

| # | finding | 处理 |
|---|---|---|
| 1 | 中庭 CAM-A-03 门扇挡画面中央（blocking） | 用户选 1A：`LAYERS.FRONT`（3）新层放前脸件——横隔墙端头包边 + 前脸门门框（`FrontFace.tsx`，单独 StaticBatch 根）、前脸门扇与武器库双锁灯（`Doors.tsx` 拆成前脸 / 舰桥两个 InstancedMesh）。`SHOT_LAYERS.room = [0, 2, MASK]` 不含 FRONT；全景 / 楼层 / 外观 / 跟随含 FRONT，门照常显示和开合。舰桥门（x = 35 横隔壁，不朝镜头）留在 layer 0，舱室镜头里照常画。机位不动。 |
| 2 | 遮挡测试量不出画面占比 | `cameraOcclusion.test` 新增：画面中心 60% 区域 60 × 60 条射线，统计近裁面之后被**实际渲染的**细件挡住的比例，29 个机位 × 横屏（安全区取景）/ 监控画面两种 aspect，全部 ≤ 5%。对照用例：照常画前脸时，中庭 / 苏砚居住舱 / 餐厅都 > 5%（修复前实测 8.6–34%）。另断言 FRONT 层成员清单与舰桥门不在其中。 |
| 3 | 誓约墙 CAM-B-07 左侧门框 | 同第 1 条，前脸门框不画后左侧近景消失（见对比图）。 |
| 4 | 横屏舱室 / 楼层镜头压在 ShipMap 下 | `ship.config.fitSafeFrame(pos, target, fov, safe)`：机位不动，视线下俯、视角放大，把原构图整幅放进 NDC y ∈ [−1 + 2·0.19, 1 − 2·0.09]。`roomShot` / `deckShot` 增加 `safe` 参数（缺省 `NO_SAFE`，监控画面不变），`CameraRig.computeShot` 横屏时传 `CAMERAS.safe.landscape`，near 按新视线重算。代价：横屏舱室 / 楼层画面里的内容约缩小 28%。 |
| 5 | 舱室镜头透过楼板看到邻层 | 用户选 2A：`RoomCutMask.tsx`（LAYERS.MASK = 4，只在舱室镜头）：1 个全屏四边形，onBeforeRender 按正在渲染的相机（主视图或监控墙某一路，`camera.userData.roomCut`）用 `layout.roomMaskEdges` 求本舱截面（矩形 ∩ 船壳内轮廓，舰桥 A+B、聚变核心 B+C、火种库按实际竖向范围）的上 / 下切线折线；折线外画暗钢面 + 贴边亮钢条 + 中线誓约红（`FX.cutaway.roomMask`，颜色 / 强度取切口描边的 `PALETTE.steel` / `FX.cutaway.edgeColor` / `edgeIntensity`）。补了三处边界：切线点按近裁面收进（俯拍时天花楼板被近裁面切成空心夹层，否则上沿露缝）；船首端面外整列封口；船尾端面加深度测试挡板 `STERN_PLATE`（x = 0.95，只挡从船尾端面外穿过的视线，舱内隔墙 / 天花在它之前）。另加前脸平面越出船体 x 范围的判定（横屏放大视角后聚变核心左缘越过 x = 1）。每个舱室镜头 +1–2 DC。 |
| 6 | 前起落架舱 Filler 与 v4.3 实测不符 | `nose_gear_bay.x` 改为 35.43 → 41.11，注释写铰点 X 36.2（甲板规格 10-05 实测）；config.test 断言同步。 |
| 7 | 电火花缺少可见截图 | 调试面板新增「电火花慢放」滑条（`fxOverrides.sparkTimeScale`，`data-testid=fx-spark-scale`，默认 1 = 实时，只在 ?debug=1 出现）；DamageSparks 爆发节奏改用本地时钟 × 倍率。慢放 0.05 下外观 3/4 后视每 0.9 s 截一次 03 号残缺引擎附近 120 × 80 区域，40 帧里有 6 帧捕到爆发（亮像素 34–57 个，空闲帧 15 个）。 |

### 3. 跨门不穿帮（1A 的副作用处理）

前脸门框不画后，进出门的人会被舱室镜头的近裁面（z ≈ 5.05）切开。处理：`layout.crewDoorFade(z)`，船员身体中心离前脸 ≥ 0.75 m 完全可见，≤ 0.25 m 完全隐藏（此时胶囊前沿 5.0 仍在近裁面之前），中间按 4×4 有序抖动淡出（与右舷引擎舱淡出同一套 dither，不透明、不重编译）。只在舱室镜头生效（按渲染相机的 `userData.roomCut`），所以监控墙里同一个人可以在别的路照常可见。名牌：舱室镜头里跨门淡出中、在本舱天花以上 / 地板以下、不在本舱 x 范围（隔壁舱）的船员不显示。单测断言全部锚点都在完全可见区。

实测（冻结模拟，阿荔放在中庭门中心 x 14.2，z 逐步从舱内走到廊道，CAM-A-03 横屏）：`i3-door-fade-0..7.png` 对应 z = 3.9 / 4.15 / 4.3 / 4.45 / 4.6 / 4.75 / 4.9 / 5.25：3.9–4.15 完整，4.3–4.6 抖动渐隐，4.75 起完全不见、名牌同时隐藏；同一时刻 A 层楼层镜头 `i3-door-fade-deckA.png` 里她和前脸门框 / 门扇照常可见。

### 4. 前后对比（左 = 第 1 轮 i2，右 = 本轮 i3，横屏）

- `i3-compare-room-cabin_su-0.png`：苏砚居住舱，修改前横着三扇门，修改后只剩本舱（床、星图墙、台灯），上下贴边是剖切面。
- `i3-compare-room-hydro-0.png`：中庭 CAM-A-03，门扇不再挡垂直农场。
- `i3-compare-room-mess-0.png`：餐厅 CAM-B-07，左侧门框消失，上沿 A 层管线被剖切面盖住。
- `i3-compare-room-vault-0.png`：火种库，上半部 C 层居住舱被盖住，只剩储存罐长廊。
- `i3-compare-room-bridge-0.png`：舰桥，挑高 A+B 完整（A 层挑台栏杆在画内），船首端面外封口。
- `i3-compare-room-core-0.png`：聚变核心，B+C 挑高坑完整，左缘船尾端面外由挡板 / 遮罩盖住。
- 竖屏监控墙默认 3 路：`i3-compare-portrait-wall.png`；另有 `i3-portrait-wall-vault-bridge.png`（V-01 / V-02 / B-11）、`i3-portrait-wall-bridge-su-core.png`（B-09 / C-05 / B-01），遮罩与「薪」滤镜（暗角、扫描线、噪点）叠加正常。
- 其余：全部 29 个舱室机位 `i3-room-<id>-<i>.png`、楼层 `i3-deck-A/B/C.png`（横屏安全区取景，门照常）、全景 `i3-landscape-cutaway.png`、跟随 `i3-follow-lin.png`、电火花 `i3-spark-compare.png`（左空闲 / 右爆发，4× 放大）、`i3-spark-burst-crop.png`、`i3-spark-idle-crop.png`、`i3-ext-rear34-sparkslow.png`。

已知取舍（记录）：舰桥驾驶席 / 空船长席画面里，座舱玻璃外的星空保留（room 层不画 glb 座舱玻璃，读作舷窗外的太空）；船首端面之外封口。聚变核心横屏画面左上角一小块是船尾挡板的平涂钢色，没有誓约红描边线。

### 5. DC（修复后，最后一轮扫描；每次切换等 ≥ 22 帧 + 0.7 s）

| 项目 | 第 1 轮（i2） | 本轮（i3） | 预算 |
|---|---|---|---|
| 横屏全景 CAM-SEC-01 | 195 | **197** | ≤ 400 |
| 楼层 A / B / C | 194 / 194 / 172 | 197 / 197 / 183 | — |
| 29 个舱室机位（横屏） | 45–163 | 53–184 | — |
| 外观 4 机位 | 65 | **65** | ≤ 300 |
| 起落架展开中 / 放下 / 收回 | 83 / 84 / 65 | 84 / 84 / 65 | ≤ 300 |
| 跟随林知晚（走动 3 次读数） | — | 172 / 172 / 171 | — |
| 竖屏墙默认 B-07 / B-09 / A-03 | 333 | **339**（109 / 91 / 119） | ≤ 600 |
| 竖屏墙 feed0 = 全景 | 394 | **398**（180 / 108 / 90） | ≤ 600 |
| 全景 + A-00 + B-00 | 556（第 0 轮） | **558**（180 / 179 / 179） | ≤ 600 |
| 3 个楼层镜头 | 530 | 536 | ≤ 600 |
| 全景 + B-05 + B-06 | 486 | 491 | ≤ 600 |
| V-01 / V-02 / B-11 | 278（第 0 轮） | 294 | ≤ 600 |
| B-09 / C-05 / B-01 | — | 323 | ≤ 600 |
| 竖屏外观单视图 | 65 | 66 | ≤ 300 |

舱室镜头的增量来自：前脸件不画（−）、舱室镜头多画遮罩四边形 + 船尾挡板（+1–2）、横屏安全区取景放大视角后画面里多出的舱内件（+）。动态光仍为 8 盏。所有组合都在预算内，实测最大 558。

### 6. 交互、控制台、回退

- 横竖屏往返（setLayout）`data-layout` 正确；resetView 回默认 3 路（B-07 / B-09 / A-03）。
- 四次扫描（含近裁面 / 端面修正后的复扫）console error 0、pageerror 0；`?page=toString` / `?page=__proto__` 回退 Live 页（只有 Live 页连不上 `ws://…/ws/live` 的 4 条 warning，与 3D 舞台无关）。

### 7. 哈希、文件与清理

- `package.json` sha256 `a47e07cf…` 与基线一致。`art/**` 未写入（只读 READY.json 与 glb 哈希）。工作区本轮中途变成 git 仓库（编排者建的基线提交 6a0d9cd）；本步骤没有执行任何 git 写操作。
- 本轮新增：`src/ship3d/scene/interior/{FrontFace,RoomCutMask}.tsx`、`src/ship3d/__tests__/roomMask.test.ts`。修改：`ship.config.ts`（LAYERS.FRONT / MASK、SHOT_LAYERS.room、fitSafeFrame / NO_SAFE、roomShot / deckShot 的 safe 参数、CAMERAS.room.crewFade、nose_gear_bay）、`fx.config.ts`（cutaway.roomMask）、`scene/CameraRig.tsx`、`scene/crew/Crew.tsx`、`scene/interior/{Doors,Interior,RoomShell}.tsx`、`scene/interior/layout.ts`、`scene/hull/{DamageSparks.tsx,fxOverrides.ts}`、`ui/DebugPanel.tsx`、`__tests__/{cameraOcclusion,config,followShot,shots}.test.ts`。
- `%TEMP%\ship3d-p3-verify`（Playwright、扫描脚本 sweep / sweep2 / sweep3、结果 JSON）已删除；临时诊断测试 `zz_diag.test.ts` 已删除；5174 无监听，5173 未触碰。

## Finalize（2026-10-10，最终收尾）

### 1. 评审结论
- `p3-review.json` verdict = **APPROVED**（另有 3 条 non-blocking，列在下面的已知限制里）。

### 2. glb 来源
- `art/ship/export/READY.json` 存在（sha256 `738ecaf1…`）。`public/models/xingbo.source.json` 已指向 `art/ship/export/xingbo_web.glb`（`kind: web`，`ready: true`），不是临时的 `xingbo_v4.glb`。
- `public/models/xingbo.glb` 与 `art/ship/export/xingbo_web.glb` 的 sha256 都是 `91de168d…0b398764`（19,295,260 B），和 source.json 一致。没有换文件，source.json 未改，所以按规则不需要重新做浏览器检查（DC / 控制台以第 2 轮的结果为准：全景 197，竖屏墙默认 339，外观 65，console error 0）。

### 3. 构建与测试（最终一次）
- `npm test`：18 个文件 **419 例**全过。
- `npm run build`：0 错误，只有已知的 chunk > 500 kB 警告（ShipStagePage 1,213.79 kB / gzip 344.85 kB）。

### 4. 基线哈希比对（对照 `p3-baseline.sha256.json`，范围 `src/**` + `package.json`）
- 新增 **45**：`scene/hull/*`（Beacon、cutaway、DamageSparks、fxOverrides、Gear、glbProcess、glbStatus、NavLights、SectionEdge、sectionSlice、ShipModel、Thrusters）、`scene/interior/**`（含 props/ 9 个）、`scene/monitor/{feedLayout.ts,MonitorWall.tsx}`、`stage/stageReducer.ts`、`ui/{FeedTags,ShipMap}.tsx`，以及 7 个新测试（cameraOcclusion、feedLayout、glbProcess、interiorLayout、roomMask、sectionSlice、stageReducer）。
- 修改 **32**：config（ship / crew / fx）、sim（crewAgent、elevator、navigation、scheduler）、scene（CameraRig、ShipScene、Effects、Lights、crew/Crew、decks/decor、batch/*、textures/procedural）、stage（ShipStageContext、shotLabel、types）、ShipStage、ui（DebugPanel、XinTicker），以及 10 个已有测试。
- 删除 **16**：`scene/decks/{Decks,Doors,ElevatorShaft,RoomShell}.tsx`、`scene/decks/props/*`（5 个，含 CryoProps）、`scene/hull/{Dome,Engine,Hull,HullDetails,OathBeacon,Radiators}.tsx`、`ui/DeckNavigator.tsx`。P2 原件在 `.agents/tasks/task-ship3d-p3/p2-src-snapshot/` 留有快照，可以回退。
- `package.json`：与基线一致，**未修改**。`art/**` 未写入。

### 5. 清理
- `%TEMP%` 下没有本工作流的验证脚本或目录（`ship3d-p3-verify` 已在第 2 轮删除）。
- 5174 端口无监听。
- `src/` 与 `.agents/` 下没有 .tmp / .bak / .log / 临时脚本，也没有临时诊断测试。`p2-src-snapshot` 是有意保留的回退快照。

### 6. 已知限制
- A、C 两层廊道只有单行道宽（约 z 4.9 → 5.6），门线和候梯排在同一条线上，路过的人和候梯的人会短暂重叠。只有 B 层是 1.6 m 双车道。原因是船壳截面不够宽。
- 餐厅 CAM-B-07 左侧门洞附近有一块亮白竖条（来源未定位，non-blocking）。
- 火种库 V-01 横屏画面上下各约 30% 是剖切遮罩，储存罐长廊只占中间一条带（non-blocking，可以压低机位或收窄 fov）。
- `xingbo_v4_decks.md` 里前起落架数值前后不一致，归美术工作流更新。config 跟的是实测值 36.2 / 35.43 → 41.11。
- 舰桥画面座舱玻璃外保留星空。聚变核心横屏画面左上角的船尾挡板是平涂钢色，没有誓约红描边。
- 构建有 chunk > 500 kB 警告（ShipStagePage），P1 起就有。
