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
