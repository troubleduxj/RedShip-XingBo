# 开播检查清单

只列操作步骤。参数细节见 `scripts\dev.ps1` 文件头、`backend\README.md`「实时服务（serve）」和「里程碑 3」两节。

## 1. 开播前

- 项目根目录已执行 `npm install`；`backend\.venv` 已建好（见 backend\README.md）。
- 先跑一遍 `npm test`；在 `backend` 目录跑 `.\.venv\Scripts\python.exe -m pytest -q`，两项都要通过。
- 用真实 LLM 时，在当前 PowerShell 里设置对应的 key 环境变量（第 4 节），或者把 `backend\.env.example` 复制成 `backend\.env` 再填写。
- 5173 端口被其他程序占用时，前端改用 `-FrontPort 5180`。

## 2. 启动 / 停止

在项目根目录执行：

```powershell
.\scripts\dev.ps1 -Llm mock -Port 8765 -FrontPort 5180 -TickSeconds 60 -Danmaku off
# -Llm 可选 mock | openai | deepseek | custom；-Danmaku 可选 off | mock（mock = 模拟弹幕投票）
.\scripts\dev.ps1 -Stop   # 结束上次启动的两个进程树（PID 记录在 %TEMP%\redship-dev.pids）
```

- 脚本会打印 backend / frontend 地址，以及竖屏、横屏、调试三个 URL，可以直接复制到 OBS。
- `custom` 的接口地址和模型 dev.ps1 里没有参数，需要写在 `backend\redship_engine\data\llm.yaml` 的 `providers.custom.base_url` / `model`。也可以不用 dev.ps1，直接运行 `serve --llm custom --model <名> --base-url <地址>`。
- 任一端口被占用时，dev.ps1 会拒绝启动。这时换一个端口，不要去杀别人的进程。

## 3. OBS 浏览器源

| 版式 | 分辨率 | URL |
|---|---|---|
| 竖屏 | 1080×1920 | `http://localhost:<FrontPort>/?page=ship&layout=portrait` |
| 横屏 | 1920×1080 | `http://localhost:<FrontPort>/?page=ship&layout=landscape` |

- 后端端口不是 8765 时，URL 末尾追加 `&ws=ws://127.0.0.1:<Port>/ws/stage`。
- 设置了 `REDSHIP_WS_TOKEN` 时，追加 `&token=<值>`。注意这个值会保存在 OBS 场景配置里。
- FPS 设为 60，并开启 OBS 的浏览器源硬件加速。URL 里不要带 `debug=1`。`live=0` 表示不连后端，只跑本地模拟。

## 4. 环境变量（只列名字）

| 变量 | 何时需要 |
|---|---|
| `OPENAI_API_KEY` | `-Llm openai` |
| `DEEPSEEK_API_KEY` | `-Llm deepseek` |
| `CUSTOM_LLM_API_KEY` | `-Llm custom`（本地无鉴权服务可在 llm.yaml 设 `api_key_required: false`） |
| `REDSHIP_WS_TOKEN` | 可选；有值即启用 WS token。serve 只从进程环境变量读取，不读 `.env` |
| `VITE_STAGE_WS_URL` | 可选；前端默认 WS 地址（优先级低于 URL 的 `ws=` 参数） |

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
