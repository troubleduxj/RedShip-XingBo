# P2 全量验证报告（FEAT-004 收尾，覆盖 FEAT-001–004）

FEAT-001 的分项记录见 `p2-verify.md`，FEAT-002/003 的分项记录见各自 FEAT 的 findings。本文件是 P2 收尾时重新采集的全量证据；第 0 节是集成步骤第 1 轮的复核结果（源码自 FEAT-004 以来未改动）。

## 0'. 集成第 2 轮：p2-review.md 两条发现的修复

原始数据：`.agents/tasks/p2-int-data/round2.json`。截图前缀 `int2-`。

**发现 1：动效参数没有全部集中到 fx.config（已修，数值不变，画面不变）**
- `fx.config.ts` 新增 `FX.xin { base 2.2, amp 0.6, freq 1.6, eyeSpin 0.6 }`、`FX.medMonitor { sweep 0.22 }`、`FX.gauge { swingAmp 0.22, swingFreq 0.8, swingFreqVar 1.4, jitterAmp 0.04, jitterFreq 9.0 }`；补 `FX.holo.twinkle 3.1`、`FX.hydro.mistSway { freqX 0.6, freqZ 0.45, amp 0.18 }`。
- 顺带处理同类遗漏：核心等离子体噪声演化速率 `uTime * 0.4 / 0.7` 移到 `FX.core.churn [0.4, 0.7]`。
- 着色器改成读 uniform：`CommandProps.tsx`（uTwinkle、「薪」环 / 眼的 uBase / uAmp / uFreq / uEyeSpin）、`LivingProps.tsx`（uSwayX / uSwayZ / uSwayAmp、uSweep）、`PowerProps.tsx`（uSwingAmp / uSwingFreq / uSwingFreqVar / uJitterAmp / uJitterFreq、uChurn）。
- `config.test.ts` 新增 2 例：
  - 新字段的数值与迁移前的字面量一致；
  - 用 `?raw` 读三个道具文件的源码，断言不再出现 `uTime * <数字>`，且「薪」uniform 不再写死数值。

**发现 2：`postprocessing` 是幽灵依赖（非阻塞，用注释方案）**
- `Effects.tsx` 文件头写明锁定前提：`@react-three/postprocessing@2.19.1` 的 dependencies 声明了 `postprocessing ^6.32.1`，lockfile 锁到 6.39.5 并 hoist 到顶层。
- 同时写明：重建 lockfile、升级或改用严格的包管理器之前，要先在 package.json 精确声明 `6.39.5`。改 package.json 需要用户确认，所以这次没有改（原注释里的「peer」也更正为 dependency）。

**验证**
- `npm test`：11 个文件，76 个测试全部通过（比第 1 轮多了 config.test 的 2 例）。`npm run build`：0 类型错误（只有 P1 就有的 chunk > 500 kB 警告）。
- Playwright 1.55.0 + swiftshader，dev server 用 5174（由脚本 spawn，结束时 taskkill /T /F），竖屏 540×960、横屏 960×540，每个机位等 20 帧再隔 3 帧读数：

| 机位 | 竖屏 | 横屏 |
|---|---|---|
| CAM-SEC-01 剖面全景 | 336 | 336 |
| CAM-EXT-01 外观全景 | 97 | 97 |
| CAM-D4-00 D4 楼层 | 270 | 194 |
| CAM-D10-00 D10 楼层 | 139 | 114 |
| 跟随乘梯（周慎行，riding，12 帧读数） | 135 | 117 |
| CAM-D1-01 穹顶（全息闪烁） | 93 | 97 |
| CAM-D2-01 / D2-02 舰桥（「薪」环 / 眼） | 103 / 96 | 101 / 95 |
| CAM-D3-01 农场（水雾横摆） | 177 | 160 |
| CAM-D5-01 医疗（心电扫描） | 145 | 172 |
| CAM-D9-02 轮机（指针仪表） | 105 | 108 |
| CAM-D10-01 / D10-02 核心（仪表、等离子体） | 114 / 92 | 113 / 92 |

  最大 336，全部 ≤ 400，和第 1 轮一致。只改了 uniform，没有改材质数量或几何。
- 控制台：两种布局的 3D 舞台会话 console error / warning 0 条，pageerror 0 个。三个文件的着色器都编译通过，没有 `THREE.WebGLProgram` 报错。
- 目视：`int2-l-room-bridge-0` 与 `room-bridge-landscape` 一致（琥珀「薪」环、井前「眼」）；`int2-*-room-engine_control-0` 的 5 块指针仪表、`int2-*-room-medbay-0` 的心电波形都正常渲染。截图：`int2-{p,l}-{cutaway, exterior, room-*, follow-riding}`。
- `?page=toString`、`?page=__proto__` 都渲染 Live 页（有 `<main>`），pageerror 0。
- 基线哈希：新增 19、修改 35、未改 26、删除 0，和第 1 轮相同（本轮改动的文件都已在新增 / 修改列表里）。`CryoProps.tsx`、`package.json`、`Viewport3D.tsx`、`src/sim/**`、`src/pages/**` 未改；D8 相关代码没有改动。
- 端口：5174 无监听。5173 仍由用户在 2:26 手动启动的 vite（pid 114716）监听，不是本步骤的进程，没有关闭。临时目录 `%TEMP%\ship3d-p2-verify` 已删除。

## 0. 集成第 1 轮复核（跨 FEAT）

原始数据：`.agents/tasks/p2-int-data/{sweep-portrait-half, sweep-landscape-half, extra, follow}.json`。截图前缀 `int-`。

- `npm test`：10 个文件，70 个测试全部通过（5.8 s）。`npm run build`：0 类型错误，748 个模块（只有 P1 就有的 chunk > 500 kB 警告）。
- DC 全机位扫描（Playwright 1.55.0 + swiftshader，dev server 5173，由脚本 spawn、结束 taskkill /T /F）：竖屏 540×960（4.1 fps）、横屏 960×540（2.2 fps），每个机位等 20 帧后再隔 3 帧读第二次。
  - 全分辨率复核：竖屏 1080×1920 与横屏 1920×1080 的剖面全景都是 336，和半分辨率一致（DC 与分辨率无关）。
  - 覆盖全部 10 个楼层机位、全部 25 个舱室机位（含 D8 两个）、剖面、外观、跟随乘梯、外观↔剖面往返两次后的剖面、运行时 `setLayout` 切换。**最大值 336，全部 ≤ 400。**

| 机位 | 竖屏 | 横屏 |
|---|---|---|
| CAM-SEC-01 剖面全景 | 336 | 336 |
| CAM-EXT-01 外观全景 | 97 | 97 |
| 跟随乘梯（第一次 12 帧读数） | 174 | 184 |
| 跟随乘梯（从候梯开始跟随，riding 段 3 次） | 169 / 169 / 188 | 149 / 151 / 153 |
| D1 / D2 / D3 / D4 / D5 楼层 | 162 / 198 / 246 / 258 / 255 | 100 / 111 / 155 / 182 / 200 |
| D6 / D7 / D8 / D9 / D10 楼层 | 277 / 287 / 260 / 176 / 141 | 226 / 199 / 160 / 118 / 116 |
| D1-01 / D1-02 | 94 / 94 | 97 / 94 |
| D2-01 / D2-02 / D2-03 | 115 / 100 / 99 | 113 / 104 / 106 |
| D3-01 / D3-02 | 173 / 112 | 161 / 114 |
| D4-01 / D4-02 / D4-03 | 137 / 124 / 150 | 149 / 128 / 168 |
| D5-01 / D5-02 | 142 / 151 | 171 / 174 |
| D6-01 / D6-02 | 138 / 144 | 152 / 156 |
| D7-01 / D7-02 / D7-03 | 109 / 129 / 128 | 131 / 134 / 129 |
| D8-01 / D8-02 | 199 / 99 | 158 / 79 |
| D9-01 / D9-02 | 96 / 107 | 107 / 108 |
| D10-01 / D10-02 | 116 / 92 | 113 / 92 |
| 往返后 resetView | 336 | 199（横屏默认 D4） |
| 运行时切到另一布局 + resetView | 207（横屏 D4） | 336（竖屏剖面） |

- 控制台：3D 舞台全部会话（两次扫描、全分辨率、拾取、跟随）console error / warning 0 条，pageerror 0 个。
- `?page=` 原型键：`toString`、`__proto__`、`constructor`、`hasOwnProperty` 都渲染 Live 页（有 `<main>`，正文 2940–3147 字），pageerror 0。每页 2 条 warning 是 `ws://localhost:5173/ws/live` 连接失败，`?page=live` 同样出现，属于 P1 已知；`__proto__` 和 `hasOwnProperty` 另有 React 重复 key（`Viewport3D`，P1 已知，文件哈希未变）。
- 调试拾取：隐藏调试面板的指针事件后，在剖面画布点 6 个位置，4 个切到舱室机位（D6-01、D3-01、D8-01、D5-02），另 2 个落在电梯井 / 楼板等无拾取处理的区域，属正常。
- D8：`int-l-room-CAM-D8-01/02`、`int-p-room-CAM-D8-01/02` 与 P1 的 08 / 09 目视一致（休眠舱、结霜舱、走道栏杆、红灯带、霜地、封锁闸、4 根封锁横杆、破口）。背景多出的淡星云是 B6 全局改动，不属于 D8。
- 基线哈希：修复前为新增 17、修改 35、未改 26、删除 0（与第 8 节一致）。跟随修复后为新增 19（加 `scene/cameraStep.ts`、`__tests__/followCamera.test.ts`）、修改 35（`CameraRig.tsx` 本来就在修改列表里）、未改 26、删除 0；`CryoProps.tsx`、`src/sim/**`、`src/pages/**`、`Viewport3D.tsx`、`package.json` 未改。
- **跟随乘梯修复（父会话选 A，已改）**：新增 `scene/cameraStep.ts`（纯函数 `stepCamera` / `dampFactor`）。`CameraRig` 在电梯流程（候梯 / 上梯 / 乘梯 / 出梯）中，先把镜头和看点整体平移被跟随者本帧的纵向位移，再对剩余偏差阻尼；非电梯状态和其他机位不变。
  - 新增 `__tests__/followCamera.test.ts`（4 例），用真实 `Elevator` 跑 D7→D4、D6→D2，dt 取 1/60 和 0.1：
    - 匀速段速度 > 0.95 × ELEVATOR.speed 时，镜头和设计机位偏差 < 2 cm，6 个站位到头部的视线都不被同乘者挡住；
    - 对照组只对绝对位置阻尼，偏差 > 1.5 m；
    - 跨 6 m 层高时，每帧相对位移不超过阻尼步长，停站 2 s 后偏差 < 5 cm；
    - 乘梯途中从剖面切入跟随，误差单调下降、无跳切，3 s 内收敛。
  - `npm test`：11 个文件，74 个测试全部通过。`npm run build`：0 错误（749 个模块）。
  - 视线诊断（临时脚本，竖屏 back-row 站位，逐帧采样，已删除）：被同乘者挡住的帧占比从 58–63% 降到 0%。但视线穿过楼板（井洞以外）的帧占比为 12–36%，修复前是 9–49%。
  - 复拍：`int-{p,l}-follow-ride-seq-NN`（riding 段连续截图），`int-*-follow-riding-0…2` 取自序列的 25% / 50% / 75%。DC 101–247，控制台 0 条。dev server 用 5174（5173 被用户的 vite 占用），已 taskkill。
  - **仍未满足「乘梯全程不被遮挡」**：
    - 轿厢在两层之间时，上一层楼板会从镜头和轿厢之间扫过，挡住小人下半身（`int-p-follow-ride-seq-08`）。机位在井洞之外（z ≈ 2.6–3.1 m），只要镜头随轿厢移动就一定会穿过楼板。
    - 停靠层的半透明楼层门玻璃会叠在画面上（`int-p-follow-ride-seq-03`）。
    - 父会话选 B3：两项保持现状，记为已知问题（`p2-verify.md`「已知问题」与本文第 9 节）。下一轮船体改为水平舰体后，乘梯机位会整体重做。
- 原发现：跟随乘梯时镜头被同乘者 / 本层候梯者挡住。见 `int-l-follow-riding-0…2`、`int-p-follow-riding-0…2`。原因是 CameraRig 对绝对位置做指数阻尼，轿厢匀速 ≈ 6.06 m/s、阻尼 2.6 时镜头稳态落后 v / damping ≈ 2.3 m，乘梯段机位实际处在乘客头部高度附近，而不是 followShot 设计的天花高度俯拍；followShot.test 只验证收敛后的机位，没覆盖这段滞后。修复会改变乘梯时的镜头运动，已提交确认。
- 端口：本步骤 spawn 的 dev server 都已 taskkill，5174 无监听。收尾时 5173 上有 pid 114716（`vite`，无端口参数），由 2:26 从资源管理器打开的 cmd 窗口执行 `npm run dev` 启动，是用户手动起的，不是本步骤的进程，未关闭。临时目录 `%TEMP%\ship3d-p2-verify` 已删除。

## 1. 构建与单测

- `npm run build`：0 类型错误，748 个模块（只有 P1 就有的 chunk > 500 kB 警告）。
- `npm test`：10 个文件，70 个测试全部通过。最后一次全量 6.3 s。
  - 覆盖：elevator（集选 / 顺路 / 容量 / 超时 / D8）、scheduler（多种子 600 s、候梯 p90 / 最长、站位间距）、crewAgent（呼梯失败回退）、config（checkLayout 正反例、候梯位、轿厢站位、核心净空、LIGHTS ≤ 8、FX 只由 fx.config 导出）、followShot、shots（信标安全区）、shotLabel（同名去重）、pageParam（原型键）、buildBatches（合批规则）、navigation。
  - FEAT-004 新登记的家具（餐厅长凳、输液架、疏导室沙发 / 落地灯、EVA 服架加深）由 `validateShipConfig()` / `checkLayout` 用例覆盖，返回 []。
- `scheduler.test.ts` 的 describe 超时从 30 s 放宽到 90 s。验证期间本机另有一个项目的 headless chrome 占满约 10 核，600 s 用例单跑要 32 s。断言没有改动，负载消失后全量只要 6 s。

## 2. Draw call（`[data-testid=draw-calls]`，Playwright 1.55.0 + swiftshader）

镜头阻尼在 swiftshader 下收敛很慢（0.4–1 fps，dt 截断 0.1）。所以每个机位按渲染帧数等待：切机位后等 ≥ 20 帧（误差 < 1%），再隔 2 帧读两次 DC，表中取第二次读数。

### 竖屏 1080×1920

| 机位 | 截图 | DC |
|---|---|---|
| CAM-SEC-01 剖面全景 | 01-portrait-cutaway | **336** |
| CAM-SEC-01 剖面全景（会话末尾） | 14-portrait-after-run | 336 |
| CAM-EXT-01 外观全景 | 02-portrait-exterior | 97 |
| CAM-D4-00 D4 楼层 | deck-D4-portrait | 270 |
| CAM-D2-01 舰桥 | 03-portrait-room-bridge | 112 |
| 跟随乘梯（苏砚，riding） | 13-follow-riding-elevator | 221 |
| CAM-D8-01 / D8-02 | cryo-0-portrait / cryo-1-portrait | 198 / 99 |

13 个非 D8 舱主机位（`focusRoom(room, 0)`）：

| 舱 | 机位 | 竖屏 DC | 横屏 DC |
|---|---|---|---|
| dome | CAM-D1-01 | 93 | 97 |
| bridge | CAM-D2-01 | 104 | 101 |
| hydro | CAM-D3-01 | 180 | 146 |
| galley | CAM-D4-01 | 143 | 147 |
| mess | CAM-D4-02 | 133 | 127 |
| medbay | CAM-D5-01 | 142 | 188 |
| counsel | CAM-D5-02 | 144 | 188 |
| quarters | CAM-D6-01 | 145 | 154 |
| logistics | CAM-D7-01 | 120 | 120 |
| security | CAM-D7-02 | 136 | 134 |
| workshop | CAM-D9-01 | 96 | 107 |
| engine_control | CAM-D9-02 | 105 | 108 |
| core | CAM-D10-01 | 114 | 113 |

### 横屏 1920×1080

| 机位 | 截图 | DC |
|---|---|---|
| CAM-SEC-01 剖面全景（exterior → cutaway） | landscape-cutaway | **336** |
| CAM-EXT-01 外观全景 | landscape-exterior | 97 |
| CAM-D4-00 D4 楼层（默认视图） | 04-landscape-deck-D4 | 196 |
| CAM-D10-01 核心 | 10-landscape-room-core | 113 |
| CAM-D2-01 / D2-03 | 05-…-captain / 06-…-altar | 103 / 99 |
| CAM-D4-02 誓约墙 | 07-landscape-room-mess-oath | 138 |
| CAM-D8-01 / D8-02 | 08-…-cryo / 09-…-cryo-breach | 155 / 79 |
| CAM-D3-01 | 11-landscape-room-hydro | 152 |
| CAM-D9-00（点击左侧导航 D9） | 12-landscape-nav-click-D9 | 116 |
| 跟随乘梯（周慎行，riding，同乘陆野） | 13-follow-riding-elevator-landscape | 128 |

- 门开合连拍会话里，楼层机位 D7 为 273–287，D9 为 169–183。
- **全部读数中最大值为 341**：第一轮剖面全景（当时还保留 P1 后墙压条），去掉压条后为 336。全部 ≤ 400。
- 对比：FEAT-003 结束时剖面为 253。FEAT-004 的舱壳与道具增加了 83，余量还有 64。

## 3. 截图清单（`.agents/screenshots/p2/`）

- 与 P1 同名的机位已全部重拍：
  - `01-portrait-cutaway`、`02-portrait-exterior`、`03-portrait-room-bridge`
  - `04-landscape-deck-D4`、`05-landscape-room-bridge-captain`、`06-landscape-room-bridge-altar`、`07-landscape-room-mess-oath`、`08-landscape-room-cryo`、`09-landscape-room-cryo-breach`、`10-landscape-room-core`、`11-landscape-room-hydro`、`12-landscape-nav-click-D9`
  - `13-follow-riding-elevator`（竖屏）、`13-follow-riding-elevator-landscape`
  - `14-portrait-after-run`
  - P1 的 20–25 是 Shell 页面截图，不是 3D 机位，未重拍。
- 全景补拍：`landscape-cutaway`、`landscape-exterior`、`deck-D4-portrait`。
- 引擎特写（从外观全景裁切）：`engine-closeup-portrait`、`engine-closeup-landscape`。
- 13 舱主机位：`room-<id>-portrait`、`room-<id>-landscape`，id 为 dome / bridge / hydro / galley / mess / medbay / counsel / quarters / logistics / security / workshop / engine_control / core。
- D8：`cryo-0-portrait`、`cryo-1-portrait`、`08-…`、`09-…`。
- 门开合：
  - `door-D7-00…08(-after1…4)`、`door-D5-00…09(-after1…4)`：楼层机位，看楼层门
  - `doorroom-D5-00…10(-after1…4)`、`doorroom-D4-00…05`：舱室机位斜看分舱门

### 目视结论：13 舱辨识道具与复古风格

除 dome 是开放穹顶、不加舱壳外，其余 12 舱都能看到这些共同元素：
- 0.25 厚面板贴图墙（铆钉 / 检修盖）、顶部两根外露管道和托架
- 2–3 盏钨丝壁灯、地板格栅
- 门洞粗门框 + 黄黑警示条 + 门顶门牌（如「D7-R 安保室」），以及后墙舱号（「D4-R」「D2 舰桥」）

各舱的辨识道具：

| 舱 | 辨识道具 |
|---|---|
| D1 dome | 线框星图 + 扫描带、数据点、倾斜轨道环带琥珀卫星；望远镜 |
| D2 bridge | 空船长椅（誓约红坐垫、金属骨架、扶手 CRT）；导航席 CRT 双屏 + 拨杆排；「薪」环；井前琥珀「眼」 |
| D3 hydro | 种植架、滴灌横管 / 竖管、粉色补光、上升水雾粒子 |
| D4 galley | 灶台（橙色烤箱视窗、旋钮、汤锅）、排风罩 + 罩下灯、调料架、挂杆炊具、冷藏柜 |
| D4 mess | 誓约墙「船不灭 · 人不绝 · 薪火不熄」（金色自发光，竖屏和横屏都完整可读）、6 盏誓约灯、签名条；长桌、长凳、吊灯、餐盘 |
| D5 medbay | 诊疗床 + 扫描拱 + 输液架；青色心电 / 脉搏波监护屏；药品柜（药架、药瓶、红十字） |
| D5 counsel | 两把扶手椅、沙发、落地灯、书架（彩色书脊）、茶几台灯、舷窗屏 |
| D6 quarters | 6 张床（船员色毯子）、图集铭牌（周慎行 / 林知晚 / 苏砚…）、床头钨丝灯 |
| D7 logistics | 货架 + 货签箱、圆形气闸（红色转轮 + 警示框 + AIRLOCK）、2 套 EVA 服（头盔 / 面罩 / 背包） |
| D7 security | 4×2 CRT 监控墙（机壳、滚动文字）、封锁闸台（红色拉杆 + 黄黑护框）、黄黑立柱 |
| D9 workshop | 扳手墙（14 把）、工作台 + 虎钳、车床（主轴箱 / 卡盘 / 尾座 / 手轮）、零件架 |
| D9 engine_control | 5 块指针仪表（着色器指针）、拨杆排、CRT、管线法兰、竖管阀门手轮、外墙红色手轮 |
| D10 core | 核心本体（FEAT-003 状态），控制台加 CRT 机壳、拨杆、2 块指针表、红色急停、警示条 |

D6 的个人物件在主机位里尺寸较小，只能看出扳手、星图板和床上物件。要看清细节，需要更近的机位。

## 4. D8 与 P1 08 / 09 的对比

- 舱内内容一致：休眠舱（含右侧结霜舱）、两层检修走道和黄色栏杆、地面红灯带、破口下结霜地面、顶部封锁闸、停靠口 4 根红色封锁横杆、破口外壳都和 P1 相同。
- `CryoProps.tsx` 未改（哈希见第 8 节）；cryo 外壳走 `LegacyRoomShell`（P1 代码原样保留）。
- 新导轨 / 配重、楼层门、船壳细节都避开了 D8 的 y 区间。
- D8 停靠指示灯改由楼层指示灯 InstancedMesh 绘制：位置、尺寸不变，常红 ×3，与 P1 的 emissive ei 3 等效。
- 构图差异：本次按 20 帧收敛后拍摄，P1 和 FEAT-002 等待时间较短。所以本次 08 的取景比 P1 稍远，上下多露出一点 D7 / D9 楼板。这是镜头收敛程度不同，不是 D8 内容变化。
- 08 中轿厢在 D8 井段内显示为复古新样式：轿厢是移动件，经过 D8 时必然可见。

## 5. 运行 120 s 的事件日志（竖屏 540×960，4.2 fps，模拟时间 126 s，真实 431 s）

| 船员 | 候梯 | 乘梯 | 间隔 | 同乘 |
|---|---|---|---|---|
| 阿荔 | 8.2 s D6→D3 | 11.3 s | 3.1 s | 1 人 |
| 陈默 | 9.3 s D6→D1 | 12.0 s | 2.7 s | 2 人 |
| 苏砚 | 11.0 s D6→D2 | 12.6 s | 1.6 s | 3 人 |
| 林知晚 | 11.1 s D6→D5 | 12.7 s | 1.6 s | **4 人** |
| 周慎行 | 9.4 s D6→D9 | 45.2 s | **35.8 s** | 1 人 |
| 陆野 | 9.0 s D6→D7 | 46.3 s | **37.3 s** | 2 人 |
| 苏砚 | 96.5 s D2→D1 | 105.7 s | 9.2 s | 1 人 |
| 陈默 | 96.3 s D1→D3 | 114.8 s | 18.5 s | 1 人 |

- 出现多人同乘：最多 4 人同乘一趟，调试面板 load 最大为 4。另两个会话分别出现「陆野 乘梯 D6→D4 · 轿厢 4 人」，以及横屏跟随时周慎行与陆野同乘。
- **「候梯→乘梯 < 35 s」没有全部满足**：8 次中有 2 次超出（35.8 s、37.3 s）。两次都出在开场同一波：6 人同时从 D6 出发，4 人上行、2 人下行，下行者要等上行一圈。
  - 这和 FEAT-001 记录的单轿厢上限一致。当时经父会话确认，阈值改为每个种子 p90 < 35 s、最长 < 60 s，`scheduler.test` 用 5 个种子各跑 600 s 验证并通过。
  - FEAT-004 没有改动 sim/**。
- 没有出现长期排队。第 120 s 之后没有候梯者滞留，日志最后几条都是「到达」或「出发」。

## 6. 门开合

- 分舱门（`doorroom-D5-*`，医疗舱机位斜看 D5-L 门洞）：
  - 林知晚出梯、走向医疗舱时，门扇滑进加厚隔墙，门洞可以直接看到电梯井和井里的乘客（`doorroom-D5-09`）。
  - 她到达后（离门 > 1.6 m），门扇合拢成深色门板（`doorroom-D5-10-after4`）。
  - `doorroom-D4-*` 是陆野进入餐厅的过程。
- 电梯楼层门（`door-D7-*`）：
  - 轿厢停在 D7、三人同乘出梯时，D7 停靠口的楼层门和轿厢铜栅条一起向两侧收拢（`door-D7-05`）。
  - 轿厢离开后，D7 楼层门关闭（`door-D7-08-after4`）。
  - 其他层的楼层门始终关闭。门扇是半透明玻璃，所以轿厢经过时仍能看见里面的乘客。
- D8 不放门：停靠口仍是红色封锁横杆。

## 7. 控制台与 `?page=` 回退

- 3D 舞台共 7 个会话：竖屏 ×2、横屏 ×2、长时运行、门连拍 ×2。console error / warning 均为 0 条，pageerror 均为 0 个。
- `/?page=toString`：渲染 Live 页（有 `<main>`，正文 4368 字），0 error。
- `/?page=__proto__`：渲染 Live 页（有 `<main>`，正文 4798 字），没有 pageerror。有 6 条 React「Encountered two children with the same key」，来自 Live 页的 `Viewport3D`，是 P1 已知问题，与本轮无关（该文件哈希未变）。

## 8. 基线哈希比对（`p2-baseline.sha256.json`，src/** + package.json）

- **新增 17 个**：
  - `src/pageParam.ts`
  - `src/__tests__/pageParam.test.ts`
  - `ship3d/fx.config.ts`
  - `ship3d/scene/batch/{buildBatches.ts, StaticBatch.tsx}`
  - `ship3d/scene/fx/{fxClock.ts, glsl.ts, materials.ts}`
  - `ship3d/scene/hull/{HullDetails.tsx, OathBeacon.tsx}`
  - `ship3d/scene/textures/procedural.ts`
  - `ship3d/scene/decks/{decor.tsx, Doors.tsx}`（FEAT-004）
  - `ship3d/__tests__/{buildBatches, crewAgent, followShot, shots}.test.ts`
- **修改 35 个**，全部在 `src/ship3d/**` 内，另外还有 `src/App.tsx`。
  - FEAT-004 改动的是：`RoomShell.tsx`、`Decks.tsx`、`ElevatorShaft.tsx`、`props/{Command, Living, Guard, Power}Props.tsx`、`textures/procedural.ts`（新增 `gratingTexture`）、`ship.config.ts`（只动了 FURNITURE），以及 `__tests__/scheduler.test.ts`（超时）。
- **未改 26 个**：
  - `package.json`
  - `src/components/Viewport3D.tsx`
  - `src/sim/**`
  - `src/pages/**`（包括其他 4 个页面和 ShipStagePage）
  - `ship3d/scene/decks/props/CryoProps.tsx`、`primitives.tsx`、`Lights.tsx`、`ShipStageContext.tsx`、`navigation.ts`、`rng.ts`、`SimDriver.tsx`、`index.ts` 等
- **`CryoProps.tsx`**：SHA256 = `182340EB902402530366841E30F1F252F8BEA513D2A906FE9B901F0AAFB60B05`，与基线一致。
- 删除 0 个。
- `ship.config.ts` 中的 `ROOMS.cryo`、`DECKS.D8`、`BLAST_HATCH`、`ELEVATOR_DECKS` / `isDeckLocked` 本轮都没有改动。
- `LIGHTS` 仍为 8 盏，测试断言 ≤ 8。FEAT-004 没有新增光源，舱内氛围全部来自自发光 + Bloom。

## 9. 不能验证的项

- 真 GPU 下的帧率（本机只有 swiftshader，0.4–4 fps）和 OBS 实测。
- 常驻动效是否真的在动：CRT 滚动、誓约灯 /「薪」环 / 眼的呼吸、指针摆动、全息自转、水雾上升，都只由 uTime 着色器驱动。静态截图只能佐证一部分，例如多张截图里水雾粒子位置、心电扫描头位置不同。
- Glitch 偶发故障的观感。
- 跟随乘梯截图是在乘梯段中途拍的：跟随机位每帧更新，只能等 12 帧，镜头可能还没完全收敛到最终构图。（集成第 1 轮已修正滞后，重拍见第 0 节。）
- **已知问题（B3，不修）**：跟随乘梯时，层间运行会有楼板扫过视线（12–36% 的帧）；停靠时楼层门玻璃会叠在画面上。竖塔专属，下一轮水平舰体重做。

## 10. 环境与清理

- dev server 由验证脚本在 5174 端口 spawn，每个会话结束时 `taskkill /T /F`。
- 收尾时用 `netstat` 确认 5173 和 5174 都没有监听。FEAT-001–003 记录的预先存在的 vite（pid 41604）已经不在了，不是本步骤关闭的。
- 临时目录 `%TEMP%\ship3d-p2-verify` 已删除。

## 11. 收尾（最终复核）

- `npm test`：11 个文件，76 个测试全部通过（6.3 s）。`npm run build`：0 类型错误，只有 P1 就有的 chunk > 500 kB 警告。
- 基线哈希最终比对（`p2-baseline.sha256.json` 共 61 项，比对范围 src/** + package.json）：**新增 19、修改 35、未改 26、删除 0**。
  - 新增：`src/pageParam.ts`、`src/__tests__/pageParam.test.ts`；`src/ship3d/` 下 `fx.config.ts`、`scene/cameraStep.ts`、`scene/batch/{buildBatches.ts, StaticBatch.tsx}`、`scene/fx/{fxClock.ts, glsl.ts, materials.ts}`、`scene/hull/{HullDetails.tsx, OathBeacon.tsx}`、`scene/textures/procedural.ts`、`scene/decks/{decor.tsx, Doors.tsx}`、`__tests__/{buildBatches, crewAgent, followCamera, followShot, shots}.test.ts`。
  - 修改：`src/App.tsx`；`src/ship3d/` 下 `crew.config.ts`、`ship.config.ts`、`ShipStage.tsx`、`__tests__/{config, elevator, navigation, scheduler, shotLabel}.test.ts`、`scene/{CameraRig, Effects, ShipScene, Starfield}.tsx`、`scene/crew/Crew.tsx`、`scene/decks/{Decks, ElevatorShaft, RoomShell, Screen}.tsx`、`scene/decks/props/{Command, Guard, Living, Power}Props.tsx`、`scene/hull/{Dome, Engine, Hull, Radiators}.tsx`、`sim/{crewAgent, elevator, scheduler}.ts`、`stage/{shotLabel.ts, types.ts, WorldContext.tsx}`、`ui/{DebugPanel, DeckNavigator, XinTicker}.tsx`。
  - 未改：`package.json`；`src/{index.css, main.tsx, types.ts, vite-env.d.ts}`；`src/api/{client, ws}.ts`；`src/components/{Shell, ui, Viewport3D}.tsx`；`src/data/mock.ts`；`src/pages/{Developer, Director, Live, ShipStage, WorldMonitor}Page.tsx`；`src/sim/{engine.ts, SimulationContext.tsx}`；`src/ship3d/` 下 `index.ts`、`scene/Lights.tsx`、`scene/crew/SimDriver.tsx`、`scene/decks/primitives.tsx`、`scene/decks/props/CryoProps.tsx`、`sim/{navigation, rng}.ts`、`stage/ShipStageContext.tsx`。
  - 删除：无。
  - `CryoProps.tsx` SHA256 仍为 `182340EB902402530366841E30F1F252F8BEA513D2A906FE9B901F0AAFB60B05`，与基线一致。
- 清理：`%TEMP%\ship3d-p2-verify` 不存在；仓库 src/ 与 .agents/ 下没有 P2 验证留下的临时脚本。`art/ship/_tmp/probe*.py` 是另一项 Blender 美术工作（bpy 探测脚本，11:30 以后创建），不属于 P2，未删除。
- 端口：5174 无监听。5173 仍是用户 2:26 手动启动的 vite（pid 114716，命令行无端口参数），Edge 正连着它，不是 P2 步骤的进程，未关闭。
- `task-ship3d-p2/task.json` 的 status 为 `completed`。
