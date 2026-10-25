# 船员语音音色 MVP（voice-cast-mvp）

> 产品采纳标准。依据文档 C《世界观与船员人设》+ 音色方向草案。  
> 语言：中文普通话。开播场景：B站 / 抖音 OBS。  
> 「薪」（舰载 AI）、船长：本轮**不做**固定人物音色。

## 实现注记

- MVP 使用 **同一 TTS 引擎**，按 `character_id` 挂音色预设（音高 / 语速 / 稳定性等）。
- 宣发旁白曾用 edge-tts 试过；角色分轨以本表为准另配预设。
- 真人配音未立项；立项后可按同 `character_id` **同轨替换**，不改调用方。
- 口吻硬约束仍以文档 C 的 `speech_style` / `forbidden_voice` 为准；本表管「听感」。

## 六人音色表

| id | 名 | 音色方向 | 禁区（听感） | 例句 |
|---|---|---|---|---|
| `zhou_shenxing` | 周慎行（老周） | 低沉偏哑男声；语速偏慢；句末几乎不扬；干、哑、少气口 | 软糯、感情戏腔、多话倾诉感 | 液压泄漏。先断那个阀。 |
| `lin_zhiwan` | 林知晚 | 中偏柔女声；气声略重；语速中慢；句尾轻落；暖、略湿 | 冷硬播音腔、刻薄、强硬呵斥 | 先坐一下。我看看你的手。 |
| `su_yan` | 苏砚 | 清亮偏冷女声；语速稳偏快；几乎无语气词；数字咬清；干、冷 | 撒娇、黏糊、模糊含混 | 偏航零点三，修正窗口还有四分钟。 |
| `a_li` | 阿荔 | 明亮偏暖女声；语速中快、起伏明显；生气只加快不尖刻 | 阴沉、算计感、长期消沉腔 | 中庭还活着。别说放弃那两个字。 |
| `chen_mo` | 陈默 | 中低稳男声；语速平、少起伏；偶有干幽默；像念账本 | 夸张煽情、大嗓门 | 够七天。第八天不行。 |
| `lu_ye` | 陆野 | 中低偏硬男声；短促；指令词清楚（确认/执行/不行）；情绪压平 | 油滑、嬉笑、玩笑腔 | 确认。闸已锁死。 |

## 主场（配置挂载参考）

| id | 职责 | 主场 |
|---|---|---|
| `zhou_shenxing` | 总运维工程师 | 轮机控制室 · 维修工坊 |
| `lin_zhiwan` | 首席医疗官 | 医疗舱 medbay |
| `su_yan` | 导航官 | 导航室 nav ·「薪」核心 |
| `a_li` | 生态官 | 生态中庭 hydro |
| `chen_mo` | 后勤官 | 后勤库 logistics · 气闸 |
| `lu_ye` | 安保官 | 安保室 security · 武器库 |

## 仓库落地

- 预设：`backend/redship_engine/data/voice_cast.yaml`
- 播报：`python -m redship_engine.voice speak --id <character_id> [--text ...]`
- 六人例句验收：`python -m redship_engine.voice demo`

## 本地 live 播报（端口）

**8765 留给 `redship_engine serve`（WS）**；voice HTTP **默认 8766**，勿共用。

另开终端（在 `backend/`，venv）：

```text
python -m redship_engine.voice serve --port 8766
```

（省略 `--port` 时默认也是 8766。）

前端：`?voice=1`（或 `localStorage redship.voice=1`）只在有**台词事件**时按 `character_id` 请求  
`http://127.0.0.1:8766/speak?id=&text=`。  
`live=0` / 无对话时不会出声。

快速自测（不依赖 live）：

- `python -m redship_engine.voice demo`（本机播放例句）
- 或浏览器直接打开：`http://127.0.0.1:8766/speak?id=lu_ye&text=确认。闸已锁死。`

## 修订

- 2026-10-25：首版 MVP，产品采纳 6 条音色方向；薪/船长不做固定音色。
- 2026-10-25：voice serve 默认端口改为 **8766**，避免与 live WS 8765 冲突。

## 相关

- Ship 页氛围底噪 / 告警：见 `docs/ship-sfx-mvp.md`（`?voice=1` 同门开启；告警不占 8766）。
