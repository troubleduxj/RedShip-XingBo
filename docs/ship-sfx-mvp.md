# Ship 页音效 MVP（ship-sfx-mvp）

氛围底噪 + 紧急告警 one-shot。与 `?voice=1` / voiceCast 共存；**不占用** TTS HTTP `8766`。

## 怎么开

1. Ship 页加 `?voice=1`（或 `localStorage redship.voice=1`）→ 自动循环底噪。
2. 对白仍走 voice serve（默认 `8766`）；TTS 播放时底噪自动 duck 一档。
3. 本轮不做：分舱多轨 BGM、主题曲、告警多级音色库。

示例：`/?page=ship&interior=v2&voice=1&debug=1`

## 告警如何触发

| 入口 | 说明 |
|---|---|
| Live `xin` 且 `kind === 'alert'` | 自动 one-shot（按 stream/key 去重） |
| Live 事件 `kind === 'major'` 进入 preview | 自动 one-shot（按 event_id 去重） |
| `window.__ship3d.playCue('alarm')` | 既有桩；debug 面板也有按钮 |
| `window.__redshipSfx.playAlarm()` | debug 手动听感（`?debug=1` 时挂上） |

告警 ≤3s，可盖过底噪，**不打断** TTS。

## 素材路径

| 用途 | 仓内规范路径 | 浏览器 URL |
|---|---|---|
| 船通用底噪（可换） | `art/audio/ship_ambient.wav` | `/audio/ship_ambient.wav`（`public/audio/`） |
| 紧急告警（可换） | `art/audio/alarm_short.wav` | `/audio/alarm_short.wav` |

替换时请同步更新 `art/audio/` 与 `public/audio/` 同名文件。

## 音量

- 底噪默认约 TTS 的 20%–25%；对白期间再降到约 8%。
- 告警独立 one-shot，音量高于底噪。
