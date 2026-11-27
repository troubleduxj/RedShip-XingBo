# 《红船·星泊》 / RED SHIP

AI 驱动的深空船员生活模拟直播。观众是**观察者（Observer）**，由 AI Director 挑最值得看的戏。

![stack](https://img.shields.io/badge/React_18-TypeScript-blue) ![tailwind](https://img.shields.io/badge/Tailwind_v4-darkblue) ![vite](https://img.shields.io/badge/Vite_6-green) ![python](https://img.shields.io/badge/Python_3.12-pytest-yellow)

## 网页体验

根路径 `/` 直接打开**观察者视图**（横屏、自动跟随船员），也可用明确入口 `http://localhost:5173/?page=watch`。预设互动序章保留在 `http://localhost:5173/?page=experience`。只需启动前端即可体验：

```bash
npm install
npm run dev
```

序章（`?page=experience`）提供登船介绍、船员档案、事件对话、选择、分支结果与回顾，复用项目中的飞船和人物模型。进度保存在当前浏览器；选择与结果按预设叙事分支计算。该体验不连接实时后端，不展示虚构的在线人数或观众投票，后续可在此基础上接入实时世界。

## 开播 / OBS

**推荐使用明确入口**：`?page=ship` 打开全屏 3D 舞台。此前省略 `page`、但带有 `layout` / `debug` / `ws` / `token` / `live` / `director` / `voice` 参数的舞台地址继续兼容；原本只使用裸根路径 `/` 的 OBS 源需改为 `/?page=ship`。

| 布局 | 分辨率 | URL |
|------|--------|-----|
| 竖屏 | 1080×1920 | `http://localhost:5173/?page=ship&layout=portrait` |
| 横屏 | 1920×1080 | `http://localhost:5173/?page=ship&layout=landscape` |
| 调试 | — | 同上追加 `&debug=1` |

### 导播控制台

`http://localhost:5173/?page=console` —— 自持一条 WS `/ws/stage` 连接（`role=debug`），与舞台页互不影响；后端不可达时只显示占位和断线前的最后数据。三个视图，顶栏切换（`&view=director|monitor|dev`，默认导播台）：

- **导播台**：当前事件的阶段进度（预告 → 投票 → 缓冲 → 结算 → 决议）、情境文本、A–D 实时计票与份额、决议的来源和融合拆解；暂停 / 继续 / 单步；导播指令（自动 / 全舰剖面 / 舱室 + 机位 / 跟随船员 / 楼层，可选保持时长），由后端广播给所有舞台，OBS 端跟着切镜。操作日志显示每条指令是已发送还是被后端拒绝。
- **船员监测**：船员压力 / 位置 / 意图表、近 40 回合压力走势、6×6 有向亲和矩阵与本回合变化。
- **开发者**：连接读数（协议版本、client_id / 角色 / 控制权、连接与快照次数、last seq、最近关闭码与错误）、LiveState JSON 与 `state_hash`、最近 300 条原始 WS 消息（按类型筛选、点开看完整 JSON）、薪播报与台词日志。

控制类操作需要后端授予控制权（`serve.yaml` 的 `auth.controls_require_debug_role` 为 true 时只给 `role=debug`，控制台默认就用 debug）。非默认端口同样追加 `&ws=…`；需 token 时**用 fragment 写 `#token=…`**——fragment 不会发给服务器，也不进反代日志与 Referer。旧的 `&token=` 仍兼容，但页面读出来后会用 `history.replaceState` 把它从地址栏抹掉。代码在 `src/console/`。

开播前置检查（真实 LLM、OBS、断线重连 / serve 不续档）见 [`docs/golive-checklist.md`](docs/golive-checklist.md)。

### 一键联调（推荐）

```powershell
# 仓库根目录，Windows PowerShell
.\scripts\dev.ps1
# 后端 serve :8765 + 前端 Vite :5173；Ctrl+C 或另开窗口 .\scripts\dev.ps1 -Stop
```

等价拆开跑：

```powershell
# 后端（需先建 backend\.venv 并 pip install -r requirements.txt）
cd backend
.\.venv\Scripts\python.exe -m redship_engine serve --llm mock --port 8765

# 前端（另开终端，仓库根）
npm install
npm run dev        # http://localhost:5173
```

后端非默认端口时，舞台 URL 追加 `&ws=ws://127.0.0.1:<Port>/ws/stage`。详见 `scripts/dev.ps1` 头注释与 `backend/README.md`。

服务默认只绑 `127.0.0.1`，无完整鉴权——**不要对公网暴露**。

### 前端常用命令

```bash
npm install
npm run dev          # Vite（经 scripts/dev.mjs，钉住项目自带 esbuild）
npm run typecheck    # tsc -b，只做类型检查
npm run lint         # eslint（hooks 规则 + 明显错误写法；不重复 tsc 的未使用检查）
npm test             # vitest run（经 scripts/test.mjs，同上）
npm run build        # tsc -b && node scripts/dev.mjs build
npm run bundle:check # 打包体积与模型总量的预算（需先 build）
npm run smoke        # 冒烟：起 vite preview，用 Playwright 打开四个入口（需先 build）
```

`npm run smoke` 是唯一覆盖「浏览器里到底能不能跑」的一层：它检查四个入口是否渲染出 canvas、
控制台三视图是否在、以及 `/models/*.glb` 有没有 404（模型没入库时页面能开，但舱内全是空的）。
想复用已开着的 dev server：`SMOKE_BASE_URL=http://127.0.0.1:5173 npm run smoke`。

`npm run bundle:check` 盯的是两件事：JS 的 gzip 总量/最大 chunk，以及 `public/models` 里
19 个 GLB 的总量（首屏真正的大头，meshopt 压缩后约 23 MB）。超预算就失败，阈值写在脚本顶部。
新导出或替换的 GLB 先跑 `node scripts/compress-glb.mjs`（已压过的自动跳过，比对不过不写入），见脚本头注释。

## 船员 ID

只有一套：拼音 CrewId `zhou_shenxing` `lin_zhiwan` `su_yan` `a_li` `chen_mo` `lu_ye`（周慎行 / 林知晚 / 苏砚 / 阿荔 / 陈默 / 陆野），舞台、控制台、WS 协议与后端规则引擎共用，定义在 `src/ship3d/crew.config.ts`。船长席空置（无 Commander 角色）。

2.0 原型壳（旧 Live / Monitor / Director / Dev 四页、本地 Mock 引擎、英文 Mock ID）已删除，功能迁到舞台与 `?page=console`；`src/__tests__/architecture.test.ts` 防止它们被加回来，也保证舞台不依赖控制台代码。

## CI

GitHub Actions：`.github/workflows/ci.yml`

- 前端：`npm ci` → `npm run typecheck` → `npm run lint` → `npm test` → `npm run build` → `npm run bundle:check` → `npm run smoke`
- 后端：`pip install -r backend/requirements.txt` → `pytest -q`（working-directory `backend`）

触发：`push` / `pull_request` 到 `main`，以及 `workflow_dispatch`。仓库尚无 remote 时，workflow 已入库，连上 GitHub 并 push 后自动跑。

## 架构速览

```
/（默认，或 ?page=watch）      → ShipStagePage 观察者视图（横屏、跟随船员，网页观众席）
?page=experience              → ExperienceApp（预设互动序章，本地浏览器存档）
?page=ship                    → ShipStagePage（R3F 3D 舞台，OBS 源）
?page=console                 → ConsoleApp 控制台（导播台 / 船员监测 / 开发者）⇄ WS /ws/stage（role=debug，可发 control / director）
```

入口解析在 `src/pageParam.ts`：裸根路径 = 观察者视图；带 `layout` / `debug` / `ws` / `token` / `live` / `director` / `voice` 的旧舞台地址仍回落舞台（`interior` 参数已废弃，只剩路由兼容）。

更细的后端说明见 [`backend/README.md`](backend/README.md)；WS 协议见 [`backend/docs/ws-protocol.md`](backend/docs/ws-protocol.md)；开播清单见 [`docs/golive-checklist.md`](docs/golive-checklist.md)。

## 许可证 / 密钥

勿提交 `.env`、API key。本地 LLM key 走环境变量或 `backend/.env`（已 gitignore；模板见 `backend/.env.example`）。开播安全与断线说明见 [`docs/golive-checklist.md`](docs/golive-checklist.md) §5–§6。
