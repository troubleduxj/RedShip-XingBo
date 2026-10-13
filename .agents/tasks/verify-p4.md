# P4 运行期整体验证（FEAT-004）

对象：FEAT-001–003 全部完成后的工作区（基线 HEAD 561d1b2，未提交）。本轮**没有改任何项目代码**：验证中没有发现需要修的接缝问题（第 8 节有两处非缺陷的说明）。

## 1. 环境

- Windows + PowerShell；Node 24.15.0；vite 6.4.3（`npm run dev -- --port 5180 --strictPort`，由 `%TEMP%\ship3d-p4-verify\serve.mjs` 后台起，用完 `taskkill /T /F`，netstat 确认 5180 无监听；5173 未触碰）。
- Playwright 1.55.0 + Chromium headless，`--use-angle=d3d11`，渲染器 `ANGLE (AMD, AMD Radeon(TM) Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)`（真 GPU，不是 SwiftShader）。横屏 1280×720、竖屏 540×960，dpr 1，`?page=ship&layout=…&debug=1`。截图前用临时 style 隐藏调试面板与 FPS 角标，DC 照常读。
- 脚本：`f4.mjs`（全量）、`f4tok.mjs`（console 上放信物的长采样）、`f4page.mjs`（`?page=` 回退）、`f4mask.mjs`（火种库遮罩覆盖率复算）；结果 `f4.json` / `f4.log`。临时目录留给修复循环，finalize 删除。
- 不改项目代码的取证手段：页面初始化时挂 `window.__THREE_DEVTOOLS__`（three 自带的 observe 事件）拿到 Scene / WebGLRenderer，包一层 `renderer.render` 记录主场景每次渲染所用相机的 `layers.mask`、`userData.roomCut`、`userData.tagMode`；遮罩覆盖率靠临时改遮罩材质的 uniform（截完图立即恢复）。

## 2. 构建与测试

| 项 | 结果 |
|---|---|
| `npm test` | 23 个文件、**923 例全过**（基线 419 → FEAT-001 861 → FEAT-002 871 → FEAT-003 923） |
| `npm run build` | **0 错误**，只有既有的 chunk > 500 kB 警告（ShipStagePage 1,237.53 kB） |

## 3. glb 来源

| 文件 | sha256 | 字节 |
|---|---|---|
| `art/characters/export/crew.glb` | `6eb2372518a6abc505c4868674183eb3bdc822849bed75286090a90405c7054b` | 1,608,488 |
| `public/models/crew.glb` | 同上 | 1,608,488 |
| `public/models/crew.source.json` | `sha256` 字段同上，`bytes` 1608488，`blender` 5.2.2，`source` art/characters/export/crew.glb | — |
| `public/models/xingbo.glb`（船体，不动） | `91de168d…398764`，`git diff 561d1b2` 为空 | — |

三者一致。

## 4. DC 全表（`[data-testid=draw-calls]` / `draw-calls-feeds`）

每次切换后等 30 帧 + 0.7 s + 3 s 镜头阻尼收敛，再等一次 RenderStats 刷新（0.6 s）才读，满足「≥ 22 帧 + 0.7 s」。P3 对照取 verify-p3.md 集成第 1 轮修复后（i2）的数值；P3 机位编号与 P4 不同，舱室按房间对照意义不大，只列总体范围。

### 4.1 横屏单视图（预算：全景 ≤ 400、外观 ≤ 300）

| 镜头 | P3 | P4（FEAT-004） | 变化 |
|---|---|---|---|
| 全景 CAM-SEC-01 | 195 | **193**（外观往返后复读 193） | −2（胶囊 + 面罩 12 DC → 6 个 SkinnedMesh；NAME 层 +1 个合并网格） |
| 楼层 A / B / C | 194 / 194 / 172 | 193 / 193 / 178 | −1 / −1 / +6 |
| 外观 front34 / rear34 / flyby / orbit | 65 | 65 / 65 / 65 / 65 | 0 |
| 起落架展开中 / 放下 / 收回后 | 83 / 84 / 65 | 84 / 84 / 65 | +1 / 0 / 0 |
| 跟随乘梯（乘梯中 / 到达出梯 / 出梯后行走） | 160 / 158 / 163 | 162 / 125 / 144 | 见 4.3 |
| 舱室机位 | 29 个，45–163 | 40 个，52–192 | 见 4.2 |

### 4.2 横屏 40 个舱室机位

| 机位 | DC | 机位 | DC | 机位 | DC | 机位 | DC |
|---|---|---|---|---|---|---|---|
| A-01 轮机 | 88 | A-11 导航 detail | 116 | B-10 餐厅 detail | 115 | C-07 阿荔 | 166 |
| A-02 工坊 | 104 | B-01 核心 | 94 | B-11 舰桥 | 77 | C-08 阿荔 detail | 108 |
| A-03 工坊 detail | 94 | B-02 核心 detail | 71 | B-12 舰桥 detail | 75 | C-09 苏砚 | 109 |
| A-04 中庭 | 133 | B-03 后勤 | 135 | B-13 驾驶席 | 52 | C-10 苏砚 detail | 113 |
| A-05 中庭 detail | 113 | B-04 后勤 detail | 139 | C-01 老周 | 171 | C-11 陈默 | 90 |
| A-06 安保 | 145 | B-05 医疗 | 158 | C-02 老周 detail | 102 | C-12 陈默 detail | 107 |
| A-07 安保 detail | 138 | B-06 医疗 detail | 153 | C-03 陆野 | 164 | C-13 淋浴间 | 157 |
| A-08 武器库 | 156 | B-07 疏导室 | 159 | C-04 陆野 detail | 114 | C-14 逃生舱坞 | 89 |
| A-09 观星舱 | 180 | B-08 厨房 | 168 | C-05 林知晚 | 145 | V-01 火种库 | 149 |
| A-10 导航 | 114 | B-09 餐厅 | **192**（最大） | C-06 林知晚 detail | 101 | V-02 火种库 | 132 |

与 FEAT-001（胶囊时期）同机位相比普遍 +0 – +8：舱室镜头里船员多数时间不在本舱，DC 随船员实时位置浮动（SkinnedMesh 关了视锥剔除，凡在本舱镜头 layers 内都会画）。最大 192 远低于全景预算。

### 4.3 竖屏监控墙（预算：3 路合计 ≤ 600、外观 ≤ 300）

| 组合 | P3 | P4 合计（各路） |
|---|---|---|
| 默认墙 B-09 / B-11 / A-04 | 333 | **352**（172 / 52 / 108） |
| feed0 = 全景（外观 → 剖面），B-09 / B-11 | 394 | **419**（176 / 171 / 52） |
| 全景 + A-00 + B-00 | 556 | **546**（175 / 175 / 176），最坏情况 |
| 3 个楼层 A-00 / B-00 / C-00 | 530 | **524**（175 / 175 / 154） |
| 全景 + 两个最重舱室 B-09 / A-09 | — | **515**（176 / 171 / 148） |
| 竖屏外观单视图 | 65 | **65** |

默认墙比 P3 高，是因为 FEAT-001 换了默认 3 路机位（P3 B-07 / B-09 / A-03 → P4 B-09 / B-11 / A-04，即新的誓约墙 / 空船长席 / 中庭），不是船员带来的。全部组合 ≤ 600，最大 546。

跟随乘梯 P4 用的是苏砚 A → C（P3 是林知晚 B → A），到达 C 层后的视野不同，所以 125 / 144 不能直接对比；三帧都 < 400。

### 4.4 结论

全部在预算内（全景 193 ≤ 400；竖屏墙最大 546 ≤ 600；外观 65 / 起落架 84 ≤ 300），**没有用到 p4-plan §6 的降级步骤**。动态光没改（config.test 断言 8 盏）。

## 5. anim-updates（`[data-testid=anim-updates]`，每秒 mixer.update 次数，切换后再等 2.6 s 读）

| 场景 | 读数 /s | 验收 |
|---|---|---|
| 横屏全景 | 83 | ≤ 150 ✓ |
| 横屏舱室 B-09（餐厅，林知晚在本舱坐着） | 54；另一轮 63 | 本舱人 60 Hz、其余 5 Hz |
| 跟随乘梯（苏砚） | 49 | — |
| 横屏外观 / 起落架收回后 | 0 / 0 | = 0 ✓ |
| 竖屏默认墙 | 24 | — |
| 竖屏 feed0 = 全景 | 71 | — |
| 竖屏外观 | 0 | = 0 ✓ |

headless 实际帧率约 28–40 fps，20 Hz 档按累计 dt 量化后约每 2 帧一次，所以全景读数低于 6 × 20；60 fps 真机下全景应接近 120 /s，仍 ≤ 150。

## 6. 动作与 API 证据

读数：`anim-<id>` = 调试面板当前动作名（Crew 写入 `perf.debugClip`），与 `__ship3dProbe.crewBones(id).clip` 一致。

### 6.1 状态 → 基础动作

| 场景（`__ship3dWorld` 快进 + 驻留冻结） | anim 读数 | 截图 |
|---|---|---|
| 陆野 A 层门线行走（跟随） | `walk` | `f4-anim-walk.png` |
| 苏砚 A → C 乘梯中（state riding，y 1.8） | `elevator_idle` | `f4-anim-elevator_idle.png`（= `f4-follow-elevator-0.png`） |
| 苏砚到 C 层出梯（state exiting，y −4.6） | `elevator_idle` | `f4-follow-elevator-1.png` |
| 苏砚出梯后 C 层廊道（state walking） | `walk` | `f4-follow-elevator-2.png` |
| 林知晚 → 餐厅长凳 mess_seat_2（B-09） | `sit_idle` | `f4-anim-sit_idle.png` |
| 老周 → 维修工坊工作台 workshop_bench（console） | `console_operate` | `f4-anim-console_operate.png` |
| 陈默 → 居住舱床 cabin_chen_bed（C-11） | `sleep` | `f4-anim-sleep.png`：仰卧在床垫上，没有穿床 |
| 陈默睡眠中 `setTalking('chen_mo', true)` | 仍为 `sleep`（不出 `+talk`） | — |

### 6.2 信物（`playToken`，跟随镜头，站位锚点，每 300 ms 读一次 anim）

| 船员 | 片段时长 s | 读数序列（读数 @ 首次出现的时刻，s） | 中段截图 |
|---|---|---|---|
| 周慎行（workshop_rack） | 4.5 | idle @0 → token_zhou_shenxing @0.30 → idle @4.89 | `f4-anim-token-zhou_shenxing.png` |
| 林知晚（medbay_bedside） | 4.0 | idle → token_lin_zhiwan @0.30 → idle @4.64 | `f4-anim-token-lin_zhiwan.png` |
| 苏砚（nav_xin） | 4.0 | idle → token_su_yan @0.30 → idle @4.38 | `f4-anim-token-su_yan.png` |
| 阿荔（hydro_tend） | 4.5 | idle → token_a_li @0.30 → idle @4.99 | `f4-anim-token-a_li.png`：举瓶仰望 |
| 陈默（logistics_shelf） | 5.0 | idle → token_chen_mo @0.30 → idle @5.57 | `f4-anim-token-chen_mo.png` |
| 陆野（security_hatch） | 4.0 | idle → token_lu_ye @0.30 → idle @4.50 | `f4-anim-token-lu_ye.png` |
| 周慎行在 console 上（workshop_bench，`f4tok.mjs` 12 s 采样） | 4.5 | console_operate → token_zhou_shenxing @0.5 → **console_operate** @5.7（之后 6 s 保持） | — |

6 人播完都回到当前的基础动作；在 console 上放的回到 console_operate，不是 idle。播放期间 agent 位置不变、dwell 正常。

walk 打断（运行期复现单测结论）：苏砚放信物 0.8 s 时读数 `token_su_yan`，随即 `sendTo` 观星舱，0.25 s 后就是 `walking` / `walk`，后续 1.5 s 都保持 `walk`。30 s 超时丢弃仍只有 actionMachine.test 覆盖。

### 6.3 交谈与压力

- 交谈：`setTalking('lu_ye', true)` 1.5 s 后读数 `idle+talk`，调试面板 `talk-lu_ye` 的 aria-pressed = true；关闭 0.9 s 后回到 `idle`。截图 `f4-anim-talk.png`。
- 压力环（A 层楼层镜头，6 人同值）：

| setStress | data-tier | 弧线 stroke | 呼吸脉冲 | aria-label 示例 | 截图 |
|---|---|---|---|---|---|
| 10 | calm ×6 | #4ADE80 | 否 | 周慎行 · 压力 10 · 平稳 | `f4-stress-calm.png` |
| 45 | elevated ×6 | #FACC15 | 否 | … · 压力 45 · 偏高 | `f4-stress-elevated.png` |
| 70 | high ×6 | #FB923C | 否 | … · 压力 70 · 高压 | `f4-stress-high.png` |
| 90 | critical ×6 | #EF4444 | 是 | … · 压力 90 · 临界 | `f4-stress-critical.png` |

### 6.4 脚步打滑（跟随陆野，A 层门线 z 5.25 直线段，每个 rAF 取 `crewBones` foot.L / foot.R；着地帧 = 前后两帧脚高都在最低点 1 cm 以内）

| 段 | 帧数 | 身体前进 | 帧间隔 ms | foot.L 着地帧 / 最大 / 均值 | foot.R 着地帧 / 最大 / 均值 |
|---|---|---|---|---|---|
| 安保室 → 轮机控制室 | 120 | 6.55 m | 8.9–133.5 | 60 / 0.52 cm / 0.017 cm | 55 / 1.10 cm / 0.030 cm |
| 轮机控制室 → 观星舱 | 120 | 4.96 m | 6.6–156.8 | 51 / 1.11 cm / 0.059 cm | 66 / 0.65 cm / 0.014 cm |

全部 < 3 cm，与 FEAT-003 修复后的复测（最大 1.20 cm）一致。

## 7. 遗留问题复核

| 项 | 方法 | 结果 |
|---|---|---|
| 餐厅左侧亮白竖条 | 画面左 20% 列，亮度 > 0.85 的最长连续竖段 / 画高（lib.brightBars） | B-09 横屏 **0.000**、B-10 横屏 **0.000**、竖屏默认墙第一路（B-09，516×244 裁切 `f4-portrait-feed0-mess.png`）**0.000**；阈值 0.30。已修 |
| 火种库遮罩覆盖率（实拍） | 遮罩着色器钢色临时换成纯品红（描边、颗粒、压暗都关掉），截图后数 3D 画面区（去掉顶部播报条与底部 ShipMap 叠层）里的粉紫像素，再恢复；同一分类器在原截图上为 0 | V-01 **21.4%**、V-02 **17.1%**（≤ 25%；roomMask.test 的 40×24 网格横屏为 23% / 19%，基本一致）。遮罩只在右侧，盖的是船壳外 / 腹部装甲切面（`f4-vault-mask-0/1.png`，原图 `f4-room-vault-0/1.png`） |
| 舱室镜头无悬浮舱名牌 | 记录主场景每次渲染所用相机的 layers | 40 个舱室机位相机都**没有** NAME 层（bit 5）；全景 / 楼层相机 layers = 43（0、1、3、5，含 NAME）。截图里舱室镜头只有贴横隔墙的小号舱号牌（如 `f4-anim-sleep.png` 的 C-06） |
| 名牌 wide 缩小 / detail 隐藏 | 主相机 `userData.tagMode` + 林知晚名牌 DOM | 40 个机位中 wide 全部 `small`、detail 全部 `hide`（与 CamDef.kind 一致；火种库 V-01 / V-02 都是 wide）。餐厅 B-09：visibility visible、transform scale(0.72)；B-10：hidden；B 层楼层镜头：`full`、无缩放 |
| console error / pageerror | 全部页面监听 | 横屏两轮、竖屏一轮、两个 `?page=` 页：**error 0、pageerror 0** |
| `?page=toString` / `?page=__proto__` | 打开后查 DOM | 都回退到 Live 页（没有 ship-stage，`main` 里是 Live 页内容）。各有 1 条 warning，是本地没起后端时 Live 页 ws 连不上，与 3D 舞台无关 |

## 8. 验证中发现的问题与处理

本轮没有改项目代码。下面两处是核对时发现的、不属于缺陷的情况：

1. **信物回到当前动作的读数窗口**：`f4.mjs` 首轮在 console 上放信物，只采样了「片段时长 + 2 s」，窗口结束时还读到 token。原因是 Crew 的 `useFrame` 把 dt 夹到 0.1 s，headless 偶发 130–180 ms 长帧时动画时间比墙钟慢。用 `f4tok.mjs` 采样 12 s 复测：5.7 s 回到 console_operate，状态机没问题，所以不改代码。
2. **淋浴间机位编号**：运行期 `roomCamId('washroom', 0)` 为 **CAM-C-13**，阿荔居住舱为 C-07 / C-08，苏砚 C-09 / C-10，陈默 C-11 / C-12。这与 p4-plan §2.3 表一致（卫浴 C-13）。FEAT-001 findings 里写的「卫浴实际为 C-07」是记录错误，代码与测试都以 plan 为准。

## 9. 截图清单（`.agents/screenshots/p4/`，本步骤 f4-* 共 77 张）

- 横屏：`f4-landscape-cutaway`、`f4-deck-A/B/C`；舱室 40 张 `f4-room-<id>-<i>`（engine_control-0、workshop-0/1、hydro-0/1、security-0/1、armory-0、dome-0、nav-0/1、core-0/1、logistics-0/1、medbay-0/1、counsel-0、galley-0、mess-0/1、bridge-0/1/2、cabin_zhou-0/1、cabin_lu-0/1、cabin_lin-0/1、washroom-0、cabin_ali-0/1、cabin_su-0/1、cabin_chen-0/1、escape_bay-0、vault-0/1）。
- 外观：`f4-ext-front34/rear34/flyby/orbit`、`f4-gear-mid`、`f4-gear-down`。
- 跟随乘梯：`f4-follow-elevator-0/1/2`。
- 竖屏：`f4-portrait-wall`（默认墙）、`f4-portrait-wall-feed0-cutaway`、`f4-portrait-wall-cutaway+A+B`、`f4-portrait-wall-decks-A-B-C`、`f4-portrait-wall-cutaway+B-09+A-09`、`f4-portrait-feed0-mess`（像素检查裁切）。
- 动作：`f4-anim-walk`、`f4-anim-elevator_idle`、`f4-anim-sit_idle`、`f4-anim-console_operate`、`f4-anim-sleep`、`f4-anim-talk`、`f4-anim-token-<id>` ×6。
- 压力：`f4-stress-calm/elevated/high/critical`。
- 遮罩取证：`f4-vault-mask-0/1`（品红遮罩）。

## 10. 文件范围

- `git status --short`：46 项。已改 27 个（全部在 `src/ship3d/**`）；新增 `.agents/tasks/p4-plan.md`、`.agents/tasks/task-ship3d-p4/`、`art/characters/`、`public/models/crew.glb`、`public/models/crew.source.json`、`src/ship3d/scene/debug/`、`src/ship3d/scene/crew/{CrewTag.tsx,actionMachine.ts,anchorPoses.ts,crewMaterial.ts,crewRegistry.ts,crewRig.gen.ts}`、`src/ship3d/stage/{api.ts,crewPerf.ts}`、5 个新测试文件；写完本文件后多一项 `?? .agents/tasks/verify-p4.md`。截图目录被 `.gitignore:31 .agents/screenshots/` 忽略。
- `git diff 561d1b2 --stat`：27 个文件，+1321 / −270，全部在 `src/**`。
- `git diff 561d1b2 -- backend art/ship docs package.json public/models/xingbo.glb`：**为空**。
- 未执行 commit / reset / checkout / stash / clean。

## 11. 已知限制

- anim-updates 与信物的墙钟时长受 headless 帧率影响（28–40 fps，偶发 > 100 ms 长帧，dt 夹到 0.1 s），真机 60 fps 下会更接近理论值。
- 信物请求 30 s 超时丢弃只有单测证据；walk 打断和睡眠时交谈无效这两项本轮已在运行期复现。
- 监控墙不显示 Html 名牌（沿用 P3，用每路角标的在场名单代替），压力环只在单视图里看得到。
- 调试用的点击跟随走 SkinnedMesh 射线，three 按 bind pose 求交，坐 / 卧时点击区域和画面略有偏差（只影响 debug）。
- 舱室机位 DC 会随船员实时位置变化几个 DC（SkinnedMesh 不做视锥剔除）。
- 火种库覆盖率是用品红替换 + 像素分类测的，画面边缘的暗角和扫描线会让统计略微偏低（约 1–2 个百分点），和单测网格值对得上。


## 集成验证 · 第 1 轮

p4-review.json 尚不存在，本轮做跨 FEAT 接缝抽查。结论：**没有发现 FEAT 之间的接缝缺陷，本轮未改项目代码**（`git diff 561d1b2 --shortstat` 仍为 27 个文件 +1321 / −270，与 FEAT-004 记录一致）。

### 环境与脚本

- 同 FEAT-004：5180（`serve.mjs` 起，用完 `taskkill /T /F`，netstat 确认 5180 无监听；5173 未触碰）、Playwright 1.55.0 Chromium ANGLE D3D11，横屏 1280×720 / 竖屏 540×960。
- 新脚本 `%TEMP%\ship3d-p4-verify\i1.mjs`，结果 `i1.json` / `i1.log`；截图 `.agents/screenshots/p4/i1-*.png`（15 张）。
- 本轮机器负载高（CPU 64–75%，另有别的进程的 headless Chrome 和桌面应用占 GPU），全景实测只有 13–14 fps（FEAT-004 时 28–40）。头两次运行出了两类假象，都查明是脚本问题，与项目代码无关：
  1. 像素分析时另开一个 Playwright 页面，主页面进后台被节流（rAF 停摆），于是读到「信物 9 s 未结束、关掉交谈后仍是 +talk、setStress(90) 后名牌仍是 43」。改为在主页面内解码 PNG、启动参数加 `--disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows` 之后，三项都正常（见下表）。
  2. `elementHandle.screenshot` 等「元素稳定」超时 30 s。改用 `page.screenshot({ clip, timeout: 180 s })`。

### 构建与测试

| 项 | 结果 |
|---|---|
| `npm test` | 23 个文件、**923 例全过**。首次运行时 vitest 报了 1 个 `Timeout calling "onTaskUpdate"` 的 worker RPC 超时，退出码 1：当时机器负载高，navigation.test 单例跑了 55 s。用例本身全部通过，原样重跑一次退出码 0、923 全过、没有 Errors。判断为环境问题，没有改测试 |
| `npm run build` | 0 错误，只有既有的 chunk > 500 kB 警告（ShipStagePage 1,237.53 kB） |

### 运行期抽查（切换后 ≥ 30 帧 + 0.7 s + 3 s 阻尼收敛，DC 再等一次 RenderStats 刷新）

| 场景 | DC | 相机 layers / roomCut / tagMode | 名牌 / 动作 | 截图 |
|---|---|---|---|---|
| 横屏全景 | **193** | 43（含 NAME）/ null / full | 6 个名牌可见；anim-updates 55 /s（13 fps） | `i1-landscape-cutaway` |
| 餐厅 B-09 wide（林知晚坐 mess_seat_2） | 193 | 21（无 NAME）/ mess / small | 只有林知晚名牌，`scale(0.72)`；`sit_idle`；anim-updates 42 | `i1-room-mess-0` |
| 餐厅 B-10 detail | 115 | 21 / mess / hide | 无名牌 | `i1-room-mess-1` |
| 火种库 V-01 / V-02 | 149 / 132 | 21 / vault / small | 库里没人，无名牌 | `i1-room-vault-0/1` |
| 陈默居住舱 C-11 wide（陈默在床上） | 90 | 21 / cabin_chen / small | 只有陈默名牌，`scale(0.72)`；`sleep`，仰卧在床垫上；anim-updates 48 | `i1-room-cabin_chen-0` |
| 陈默居住舱 C-12 detail | 107 | 21 / cabin_chen / hide | 无名牌 | `i1-room-cabin_chen-1` |
| 外观 | 65 | — | 名牌 0；anim-updates **0** | — |
| 外观 → 剖面往返 | 193 | 43 / null / full | 6 个名牌恢复；anim-updates 47 | — |
| 竖屏默认墙 | **352**（172 / 52 / 108） | — | 3 路角标 CAM-B-09 餐厅·誓约墙 / CAM-B-11 舰桥·空船长席 / CAM-A-04 生态中庭·垂直农场；监控墙不显示 Html 名牌（0 个，沿用 P3）；anim-updates 22（19 fps） | `i1-portrait-wall` |

DC 与 FEAT-004 同机位读数一致（全景 193、B-09 192–193、V-01 149、V-02 132、C-11 90、C-12 107、竖屏墙 352），全部在预算内。

### 动作与 API

| 项 | 读数 |
|---|---|
| `window.__ship3d` 方法 | playToken / setTalking / setStress / focusRoom / focusDeck / followCharacter / setMode 都是 function |
| 老周在工坊工作台（workshop_bench，A-02 舱室镜头，28 fps） | `console_operate` |
| 舱室镜头里 `playToken('zhou_shenxing')` | 0.3 s 后 `token_zhou_shenxing` → 6.89 s 后回到 **`console_operate`**（片段 4.5 s，墙钟偏长的原因同 verify-p4 §8.1）。截图 `i1-anim-token-zhou-room` |
| `setTalking(…, true)` / `false` | 1.3 s 后 `console_operate+talk`；关闭 0.27 s 后回到 `console_operate` |
| `setStress('zhou_shenxing', 90)` | 0.13 s 内 `data-tier = critical`，名牌仍是 small `scale(0.72)`，aria-label「周慎行 · 压力 90 · 临界」。截图 `i1-anim-stress-room` |
| 竖屏默认墙上 `playToken('a_li')` | 调试面板读数正常（监控墙下 API 照常可用） |
| 非 debug（`?page=ship&layout=landscape`，生产路径） | `window.__ship3d`、`__ship3dProbe` 都是 undefined；glb 船员与 6 个压力环名牌照常显示（aria-label 示例「陆野 · 压力 59 · 偏高」，mock 漂移在基线 ±12 内）。截图 `i1-nodebug-cutaway` |
| console error / pageerror | 横屏、竖屏、非 debug 三个页面都是 **0** |

### 接缝专项

| 接缝 | 方法 | 结果 |
|---|---|---|
| 邻舱船员 × 舱室镜头遮罩 / 名牌（FEAT-001 遮罩 + FEAT-003 角色） | 阿荔放到厨房 galley_prep（x 28，贴 x 29 隔墙），切餐厅 B-09 | 她的 hips 投影在 NDC (−0.38, −0.07)，那里画的是 x 29 隔墙的舱内面（视线在 z 2.1 处穿过隔墙平面，在前脸之内），所以人被墙挡住，不靠遮罩，品红遮罩取证 0%；画面里看不到阿荔（`i1-seam-neighbour-galley`）。把她的蒙皮网格隐藏前后截图差异 2334 px，低于同一画面不改任何东西时的背景噪声 2826 px（林知晚呼吸、扫描线）。她的名牌被 `crewTagVisibleInRoom` 隐藏，只剩林知晚的名牌 |
| 廊道上的人 × 舱室镜头（FEAT-001 机位贴近前脸 + P3 跨门淡出） | 陆野快进到 B 层餐厅前廊道（x 31.0、z 6.05、walking）后冻结 | hips 投影 NDC (−1.52, −0.87)，在画外：机位在廊道里贴前脸，廊道上的人落在视锥侧面以外，不会挡镜头；名牌隐藏。楼层 B 镜头对照：隐藏陆野后差异 7522 px（背景噪声 8146 px），他在楼层镜头里是正常画出来的（跨门淡出只对舱室镜头生效）。舱内 z 4.0 / 4.75 的淡出两档由 FEAT-003 实拍覆盖（f3-doorfade-*） |
| tagMode（FEAT-001 CameraRig）× 压力环名牌（FEAT-003 CrewTag） | 主相机 `userData.tagMode` 与名牌 DOM | wide 为 small `scale(0.72)`，detail 为 hide，全景 / 楼层为 full、无缩放；压力档变化不影响缩放 |
| NAME 层（FEAT-001）× 船员 SkinnedMesh（FEAT-003） | 主相机 layers | 舱室 21（0、2、4），全景 43（0、1、3、5）；两种相机下船员都画出来了（船员在 layer 0） |
| 降频（FEAT-003）× 监控墙 3 路（FEAT-001 默认墙） | anim-updates | 竖屏默认墙 22 /s，外观 0；切回剖面后恢复 |

### 文件范围

- `git status --short`：47 项（FEAT-004 的 46 项 + `verify-p4.md`），没有新增。
- `git diff 561d1b2 -- backend art/ship docs package.json public/models/xingbo.glb`：**为空**。
- 没有执行 commit / reset / checkout / stash / clean。p4-review.json / p4-review.md 没有创建也没有改动。

## Finalize

### 评审结论

`p4-review.json` verdict = **APPROVED**，6 条 finding 全部是 non-blocking（P4-R1 – R6，见下面「已知限制」）。

### 最终测试 / 构建

| 项 | 结果 |
|---|---|
| `npm test` | 23 个文件、**923 例全过**，退出码 0（24.1 s） |
| `npm run build` | 退出码 0，0 错误；只有既有的 chunk > 500 kB 警告（ShipStagePage 1,237.53 kB / gzip 353.89 kB） |

### 范围核对

- `git status --short`：50 项 = 27 个已改（全部在 `src/ship3d/**`）+ 23 个未跟踪项（清单见下）。
- `git diff 561d1b2 --stat`：27 个文件，+1321 / −270，全部在 `src/ship3d/**`；没有删除的文件。
- `backend/`、`art/ship/`、`docs/`、`package.json`：diff 和 status 都为空。
- `public/models/crew.glb` 与 `art/characters/export/crew.glb` 的 sha256 都是 `6eb23725…c7054b`，大小 1,608,488 B，与 `public/models/crew.source.json`（sha256、bytes）一致。
- 截图目录 `.agents/screenshots/p4/`（175 张）被 `.gitignore:31` 忽略，`dist/` 被 `.gitignore:3` 忽略。

### 清理

- `%TEMP%\ship3d-p4-verify`（实际位置 `C:\Users\duxia\AppData\Local\Temp`，当前 shell 的 `%TEMP%` 指向 `C:\Windows\TEMP`，那里没有）：500 个文件（验证脚本、Playwright node_modules、日志、pid）已删完。目录本身被别的进程占用（没有进程的命令行引用该路径），删除失败，现在是**空目录**，进程释放后可以手动删掉。
- `%TEMP%` 下没有本工作流的其他临时脚本（`fix_bid_typo*.py` 属于无关项目，没动）。
- 端口：5180 无监听，5173 无监听也没有被触碰。
- `src/`、`.agents/` 下没有 `.tmp` / `.bak` / `.orig` 文件，也没有临时诊断测试。`src/ship3d/scene/debug/Probe.tsx` 是 FEAT-001 计划内的调试探针，只在 `?debug=1` 下挂载，保留。

### 文件清单

已改（27）：
- 测试：`src/ship3d/__tests__/{cameraOcclusion,config,interiorLayout,roomMask,scheduler,shotLabel,shots,stageReducer}.test.ts`
- 配置：`src/ship3d/{crew.config.ts,ship.config.ts}`
- 场景：`src/ship3d/scene/{CameraRig.tsx,ShipScene.tsx}`、`scene/batch/StaticBatch.tsx`、`scene/crew/{Crew.tsx,SimDriver.tsx}`、`scene/interior/{Interior.tsx,RoomCutMask.tsx,RoomShell.tsx,layout.ts}`、`scene/interior/props/{CabinProps.tsx,CommandProps.tsx,common.tsx,parts.tsx}`
- 模拟 / 舞台 / UI：`src/ship3d/sim/scheduler.ts`、`src/ship3d/stage/{ShipStageContext.tsx,types.ts}`、`src/ship3d/ui/DebugPanel.tsx`

新增（23 个 status 项）：
- 前端：`src/ship3d/scene/crew/{CrewTag.tsx,actionMachine.ts,anchorPoses.ts,crewMaterial.ts,crewRegistry.ts,crewRig.gen.ts}`、`src/ship3d/scene/debug/Probe.tsx`、`src/ship3d/stage/{api.ts,crewPerf.ts}`
- 测试：`src/ship3d/__tests__/{actionMachine,anchorPoses,crewPerf,crewRig,stageApi}.test.ts`
- 资产：`public/models/{crew.glb,crew.source.json}`；`art/characters/`（`build_crew.py`、`crew.blend`、`crew_lib/` 11 个模块、`export/{crew.glb,crew.verify.json}`、`renders/` 8 张总览 / 设定图 + 48 张动作缩略图）
- 任务文档：`.agents/tasks/{p4-plan.md,p4-review.json,p4-review.md,verify-p4.md,2026-10-12-110751-review.md}`、`.agents/tasks/task-ship3d-p4/`（context.json、task.json、FEAT-001 – 004.json）

删除：无。

### 已知限制

沿用 §11，另加 p4-review 的 non-blocking 项：

- **P4-R1** 火种库 V-01 / V-02 画面上方约 40% 是没打光的天花，前排储存罐被横切，构图偏弱（遮罩覆盖率达标）。可以把眼高降 0.2–0.3 m、稍微上仰，或者给天花补暗光。
- **P4-R2** 舱室镜头里机位角标（CAM-B-09）和贴墙舱号牌（B-06）是两套 X-NN 编号，容易混。舱号牌可以换格式或加前缀。
- **P4-R3** 工坊 A-03 detail 机位左侧约 18% 被近景柜体挡住。可以把机位往船尾挪一些或收窄 fov。
- **P4-R4** 信物播放时间按夹到 0.1 s 的 dt 累加，低帧率时墙钟时长会被拉长（4.5 s 片段实测 6.89 s）。可以改成按 mixer 时间推进。
- **P4-R5** 信物 30 s 超时丢弃（tokenDropped）只有单测覆盖，没有运行期证据。
- **P4-R6** FEAT-001 findings 把卫浴编号误记为 C-07，正确的是 C-13（§8.2 已说明，代码与测试以 plan 为准）。
- 临时验证目录 `%TEMP%\ship3d-p4-verify` 留下一个空目录（被占用），见上面「清理」。
