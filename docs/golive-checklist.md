# 开播检查清单

只列操作步骤。参数细节见 `scripts\dev.ps1` 文件头、`backend\README.md`「实时服务（serve）」和「里程碑 3」两节。

> 勾选说明：`[x]` = 有工程证据；晓本人声明已完成的开播前项亦标 `[x]`。真机 OBS 签字项不得由 agent 代勾。

## 1. 开播前

- [x] 项目根目录已执行 `npm install`；`backend\.venv` 已建好（见 backend\README.md）。（晓声明已完成；2026-10-24 复验：`node_modules` / `backend\.venv\Scripts\python.exe` 存在）
- [x] 先跑一遍 `npm test`；在 `backend` 目录跑 `.\.venv\Scripts\python.exe -m pytest -q`，两项都要通过。（晓声明已完成；2026-10-24 复验：`npm test` 35 files / 1113 passed；pytest 971 passed + 2 skipped，exit 0；日志 `%TEMP%\redship-golive-smoke\`）
- [x] 用真实 LLM 时，在当前 PowerShell 里设置对应的 key 环境变量（第 4 节），或者把 `backend\.env.example` 复制成 `backend\.env` 再填写。（mock 开播可不做；真实 LLM 须晓本人配置，勿把 key 写入仓库）（2026-10-24 晓经狗蛋确认 OBS DeepSeek 彩排 OK → DeepSeek key 已配置）
- [x] 5173 端口被其他程序占用时，前端改用 `-FrontPort 5180`。（2026-10-24 冒烟：5173 被占用，已用 5180 + 8765）

## 2. 启动 / 停止

在项目根目录执行：

```powershell
.\scripts\dev.ps1 -Llm mock -Port 8765 -FrontPort 5180 -TickSeconds 60 -Danmaku off
# -Llm 可选 mock | openai | deepseek | custom；-Danmaku 可选 off | mock（mock = 模拟弹幕投票）
.\scripts\dev.ps1 -Stop   # 结束上次启动的两个进程树（PID 记录在 %TEMP%\redship-dev.pids）
```

- [x] 工程冒烟：`dev.ps1` mock 启动成功，打印 backend / frontend / 竖屏 / 横屏 / debug URL；`-Stop` 后 5180、8765 已释放。（证据：`%TEMP%\redship-golive-smoke\dev.out`，2026-10-24 17:00 Asia/Shanghai）
- [x] 正式开播时由晓本人再执行一次启动（按需改 `-Llm` / 端口 / `-Danmaku`），并把打印的 URL 复制进 OBS。（2026-10-24 晓经狗蛋确认 OBS DeepSeek 彩排 OK：真 LLM 启动进 OBS 看着没问题）
- `custom` 的接口地址和模型 dev.ps1 里没有参数，需要写在 `backend\redship_engine\data\llm.yaml` 的 `providers.custom.base_url` / `model`。也可以不用 dev.ps1，直接运行 `serve --llm custom --model <名> --base-url <地址>`。
- 任一端口被占用时，dev.ps1 会拒绝启动。这时换一个端口，不要去杀别人的进程。

## 3. OBS 浏览器源

| 版式 | 分辨率 | URL |
|---|---|---|
| 竖屏 | 1080×1920 | `http://localhost:<FrontPort>/?page=ship&layout=portrait` |
| 横屏 | 1920×1080 | `http://localhost:<FrontPort>/?page=ship&layout=landscape` |

- 后端端口不是 8765 时，URL 末尾追加 `&ws=ws://127.0.0.1:<Port>/ws/stage`。
- 设置了 `REDSHIP_WS_TOKEN` 时，用 fragment 追加 `#token=<值>`（不会被发到服务端，也不进反代日志/Referer）。
  旧的 `&token=<值>` 仍可用，但页面读出来后会自动从地址栏清掉。无论哪种写法，这个值都会明文保存在 OBS 场景配置里。
- FPS 设为 60，并开启 OBS 的浏览器源硬件加速。URL 里不要带 `debug=1`。`live=0` 表示不连后端，只跑本地模拟。

### 3a. 工程预检（非 OBS 签字）

- [x] HTTP：竖/横 URL 均 200。（`%TEMP%\redship-golive-smoke\evidence\http.txt`）
- [x] Playwright headless 布局预检：横屏 viewport/canvas 1920×1080；竖屏 1080×1920；截图 `.agents/screenshots/p6/p6-golive-precheck-landscape.png` / `p6-golive-precheck-portrait.png` + `layout-precheck.json`。（**不等于**真机 OBS 签字）

### 3b. 阶段 B 真机 OBS（须晓本人）

- [x] OBS 浏览器源 · **横屏 1920×1080**：粘贴 landscape URL，FPS 60，硬件加速开；确认无长时间空白、弹幕/台标可见。（2026-10-24 晓群内确认）
- [x] OBS 浏览器源 · **竖屏 1080×1920**：粘贴 portrait URL，同上确认。（2026-10-24 晓群内确认）
- [x] 阶段 B 签字：横 + 竖均过 checklist 后由晓确认（agent 不得代签）。（2026-10-24 晓群内确认「§3b 过了」）

## 4. 环境变量（只列名字）

| 变量 | 何时需要 |
|---|---|
| `OPENAI_API_KEY` | `-Llm openai` |
| `DEEPSEEK_API_KEY` | `-Llm deepseek` |
| `CUSTOM_LLM_API_KEY` | `-Llm custom`（本地无鉴权服务可在 llm.yaml 设 `api_key_required: false`） |
| `REDSHIP_WS_TOKEN` | 可选；有值即启用 WS token。serve 只从进程环境变量读取，不读 `.env` |
| `VITE_STAGE_WS_URL` | 可选；前端默认 WS 地址（优先级低于 URL 的 `ws=` 参数） |

- [x] mock 冒烟无需真实 key。（本次 `-Llm mock`）
- [x] 真实 LLM / token：由晓本人配置环境变量或 `backend\.env`（已 gitignore）；勿写入 llm.yaml 或 OBS 场景。（2026-10-24 晓经狗蛋确认 OBS DeepSeek 彩排 OK）

## 5. 常见故障

- **断线**：左上角回到机位标签，「薪」条和舰时停止更新。前端会按 1 / 2 / 4 / 8 / 15 s 退避自动重连，重连后按快照恢复。后端重启后剧情从初始状态重新开始（serve 不续档）。
- **LLM 超时或报错**：该阶段自动改用模板兜底，回合照常推进。超时参数是 llm.yaml 的 `timeout_seconds`、`stream_idle_timeout_seconds`、`budget`。如果持续失败，`-Stop` 后用 `-Llm mock` 重新启动。
- **票数不足**：决议显示「票数不足·自动决策」（`auto_agent_fallback`），由船长风格自动决策。属于正常行为。
- **刚切镜头时 3D 画面短暂是一片暗色**：这是进舱镜头在过渡，镜头到位后（60 fps 下约 1 s）画面会出现。如果长时间空白，刷新浏览器源，并确认 OBS 的硬件加速已开启。WebGL 上下文丢失时，舞台会在 3 s 内自动重建画布。
- **立绘显示为占位剪影**：检查 `public/portraits/<船员id>_<表情>.png` 是否存在。加载失败的立绘会在 30 s 后自动重试。
- **端口被占用**：dev.ps1 会拒绝启动并提示，换一个端口即可。

## 6. 安全

- 服务只绑定 127.0.0.1，没有完整鉴权，也没有加密，不要暴露到公网。
- `--allow-remote` 只能在可信局域网里用，并且同时设置 `REDSHIP_WS_TOKEN`（可加 `--require-token`）。
- key 只放在环境变量或 `backend\.env` 里（`.env` 已被 gitignore 忽略），不要写进 llm.yaml，也不要写进 OBS 场景配置。
