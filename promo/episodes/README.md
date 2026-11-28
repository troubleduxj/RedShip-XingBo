# 短剧分集（P0 样片管线）

每集一个 JSON 分镜，放在 `promo/episodes/<单元>/`。产物写到 `promo/out/<单元>/`（已 gitignore）。
剧情依据是 [`docs/04第一季大纲.md`](../../docs/04第一季大纲.md)，人设以 [`docs/03故事背景与船员设定.md`](../../docs/03故事背景与船员设定.md) 为准。

## 流程

先 `npm run build`，再起不带热更新的预览服务（开发服务器会在录制中途整页刷新）：

```powershell
npm run preview -- --port 4173 --strictPort
```

然后在仓库根目录依次跑：

```powershell
backend\.venv\Scripts\python.exe promo\tools\ep_voice.py promo\episodes\s1e01\ep1_encounter.json promo\out\s1e01
```

```powershell
python promo\tools\ep_capture.py promo\episodes\s1e01\ep1_encounter.json promo\out\s1e01
```

```powershell
python promo\tools\ep_compose.py promo\episodes\s1e01\ep1_encounter.json promo\out\s1e01
```

| 步骤 | 工具 | 产物 | 耗时（45 s 竖屏） |
|---|---|---|---|
| 配音 + 排时间线 | `ep_voice.py`（edge-tts，音色取 `voice_cast.yaml`） | `voice/*.wav`、`timeline.json` | 约 10 s |
| 逐帧录制 | `ep_capture.py`（虚拟时钟，每帧一张截图） | `frames/<镜头>/f0000.jpg…` | 约 7 min |
| 合成 | `ep_compose.py`（字幕、「薪」日志、立绘、片尾、AI 标识、配乐） | `<id>.mp4`、`audio.wav` | 约 20 min |

- **镜头时长由配音决定**：每个镜头取 `max(min_dur, 台词总长 + 留白)`。改台词要重跑三步。
- **只改字幕、立绘、裁切等叠层**，不用重录：合成时这些字段直接读分镜文件，时间线只管时长。
- **只改某个镜头的机位**：`ep_capture.py … s3_su_hears,s7_su_token` 只重录这几个镜头。录到一半崩了，不带参数重跑会跳过已录好的镜头。
- **预览**：`ep_compose.py … 1.5,6.0,11` 只输出这几个时刻的 PNG 到 `preview/`，不编码视频。

## 分镜字段

| 字段 | 含义 |
|---|---|
| `setup` | 录制前执行一次：切到 remote 调度，把船员派到指定舱室并快进模拟 |
| `camera` | 镜头开始时执行的舞台 API（`window.__ship3d`，需要 `debug=1`） |
| `settle` | 机位切换后先跑这么多秒不录，等镜头过渡和船员动作稳定 |
| `lines` | 台词：`speaker` 是 CrewId，`gap_before` 可加停顿 |
| `crop` | `{zoom, ax, ay}`：舱室机位按横屏取景，竖屏会拍到天花板外的黑空，放大并贴底裁切 |
| `hook` / `xin` / `place` / `portrait` / `alarm_glow` / `end_card` | 叠层：开场钩子、「薪」打字机日志、地点条、立绘、红色警报边光、片尾问题 |

## 已知限制

- **舱室机位为横屏设计**：`bridge` 0 号、`briefing` 0 号机位在竖屏下会拍到场景外的黑色区域。分镜里用 `crop` 绕开，或换用 `bridge` 1、2 号机位。
- **船员没有口型**：说话时只有 `setTalking` 的身体动作，表演主要靠立绘。
- **合成慢**：每帧在 CPU 上用 numpy 叠层，约 1 帧/秒。批量出片前值得改成按镜头缓存静态叠层，或交给 ffmpeg 滤镜做。
- **配音授权**：edge-tts 调用的是 Edge 的在线朗读服务，没有商用授权。账号商业化前要换成有授权的 TTS。
- **AI 标识**：画面右上角常驻「AI 生成内容」。发布时还要在平台上勾选 AIGC 声明。
