# 《红船·星泊》 / RED SHIP

AI 驱动的深空船员生活模拟直播。观众是**观察者（Observer）**，由 AI Director 挑最值得看的戏。

![stack](https://img.shields.io/badge/React_18-TypeScript-blue) ![tailwind](https://img.shields.io/badge/Tailwind_v4-darkblue) ![vite](https://img.shields.io/badge/Vite_6-green) ![python](https://img.shields.io/badge/Python_3.12-pytest-yellow)

## 主路径（开播 / OBS）

**唯一推荐入口**：3D 舞台（全屏，无旧四页壳）。根路径 `/` 默认即舞台；`?page=ship` 仍可用，等价于默认，已有 OBS 源无需改。

| 布局 | 分辨率 | URL |
|------|--------|-----|
| 竖屏 | 1080×1920 | `http://localhost:5173/?page=ship&layout=portrait` |
| 横屏 | 1920×1080 | `http://localhost:5173/?page=ship&layout=landscape` |
| 调试 | — | 同上追加 `&debug=1` |

### 导播控制台

`http://localhost:5173/?page=console` —— 自持一条 WS `/ws/stage` 连接（`role=debug`），与舞台页互不影响；后端不可达时只显示占位，不回退 Mock。两个视图，顶栏切换（`&view=director|monitor`，默认导播台）：

- **导播台**：当前事件的阶段进度（预告 → 投票 → 缓冲 → 结算 → 决议）、情境文本、A–D 实时计票与份额、决议的来源和融合拆解；暂停 / 继续 / 单步；导播指令（自动 / 全舰剖面 / 舱室 + 机位 / 跟随船员 / 楼层，可选保持时长），由后端广播给所有舞台，OBS 端跟着切镜。操作日志显示每条指令是已发送还是被后端拒绝。
- **船员监测**：船员压力 / 位置 / 意图表、近 40 回合压力走势、6×6 有向亲和矩阵与本回合变化。

控制类操作需要后端授予控制权（`serve.yaml` 的 `auth.controls_require_debug_role` 为 true 时只给 `role=debug`，控制台默认就用 debug）。非默认端口同样追加 `&ws=…`，需 token 时追加 `&token=…`。代码在 `src/console/`。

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
npm run dev        # Vite（经 scripts/dev.mjs，钉住项目自带 esbuild）
npm test           # vitest run（经 scripts/test.mjs，同上）
npm run build      # tsc -b && vite build
```

## 原型壳（旧页面，勿当主路径）

下列页面是 **2.0 原型壳**，保留供对照与 Mock 演示，将按页迁到实时协议层后删除。已迁走：Live Broadcast（被 3D 舞台取代）、World Monitor 与 AI Director（迁到 `?page=console`）。只有显式带下表 `?page=` 才进入原型壳，顶栏有琥珀色 `MOCK · 非直播` 标记。原型壳是纯本地 Mock 引擎，**不连接后端**；原型代码按需加载，不会打进舞台 bundle。

| `?page=` | 壳 | 说明 |
|----------|----|------|
| `dev` | Developer Mode | Tick 调试 / World JSON |

壳内导航栏只剩 01 Developer Mode 和 02 3D Stage（壳内嵌入，仅对照用）；开播用的全屏舞台不走 Shell。`?page=live`、`?page=monitor`、`?page=director` 现在回落到默认舞台。

边界由 `src/__tests__/architecture.test.ts` 守护：`src/ship3d`、`src/live`、`src/console`、`ShipStagePage` 不得 import 任何原型壳模块。

## 双轨命名：英文 Mock vs 中文 CrewId

仓库里有**两套互不互通**的船员 ID，读代码 / 写协议时务必分清：

| 轨道 | 用途 | ID | 显示名示例 |
|------|------|-----|------------|
| **Canonical（主）** | `/?page=ship`、`?page=console`、WS `/ws/stage`、`src/ship3d/*`、`src/console/*`、`src/live/protocol.ts`、backend 规则引擎 | `zhou_shenxing` `lin_zhiwan` `su_yan` `a_li` `chen_mo` `lu_ye` | 周慎行 / 林知晚 / 苏砚 / 阿荔 / 陈默 / 陆野 |
| **Mock 原型壳** | Dev + `src/data/mock.ts` + `src/sim/engine.ts` | `kai` `zhao` `mira` `sora` `juna` `elias` | Kai Thorne / Wei Zhao / Mira Vale / Sora Ito / Juna Park / Elias Ward |

- **不要**把 Mock 英文 id 塞进 WS / ship 协议，也**不要**把拼音 CrewId 写进 Mock 引擎状态。
- 两套剧情与岗位仅「角色职能上可对照」，**不是**同一批角色的别名映射；船长席在 Canonical 轨空置（无 Commander 角色）。
- 代码旁注释：`src/data/mock.ts`（Mock 轨）、`src/ship3d/crew.config.ts`（Canonical 轨）。

## CI

GitHub Actions：`.github/workflows/ci.yml`

- 前端：`npm ci` → `npm test` → `npm run build`
- 后端：`pip install -r backend/requirements.txt` → `pytest -q`（working-directory `backend`）

触发：`push` / `pull_request` 到 `main`，以及 `workflow_dispatch`。仓库尚无 remote 时，workflow 已入库，连上 GitHub 并 push 后自动跑。

## 架构速览

```
/（默认，或 ?page=ship）  →  ShipStagePage（R3F 3D）← WS /ws/stage ← backend redship_engine serve
?page=console  →  ConsoleApp 控制台（导播台 / 船员监测）⇄ WS /ws/stage（role=debug，可发 control / director）
?page=dev      →  PrototypeApp 原型壳 ← 本地 Mock 引擎（不连后端）
```

更细的后端说明见 [`backend/README.md`](backend/README.md)；WS 协议见 [`backend/docs/ws-protocol.md`](backend/docs/ws-protocol.md)；开播清单见 [`docs/golive-checklist.md`](docs/golive-checklist.md)。

## 许可证 / 密钥

勿提交 `.env`、API key。本地 LLM key 走环境变量或 `backend/.env`（已 gitignore；模板见 `backend/.env.example`）。开播安全与断线说明见 [`docs/golive-checklist.md`](docs/golive-checklist.md) §5–§6。
