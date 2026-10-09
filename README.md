# RED SHIP AI LIVE 2.0 — AI 深空生命模拟直播平台

> 观众不是玩家，而是**观察者（Observer）**：观看深空探索舰 RED-01 上的 AI 船员
> 自主生活、工作、结怨与和解，由 **AI Director** 自动选择最值得观看的剧情。
> 打开页面的第一感觉应该是——"这里正在直播一个 AI 文明的真实生活。"

![stack](https://img.shields.io/badge/React_18-TypeScript-blue) ![tailwind](https://img.shields.io/badge/Tailwind_v4-darkblue) ![vite](https://img.shields.io/badge/Vite_6-green)

融合：AI Society Simulation · Space Colony Simulator · AI Character Life Simulation · Interactive Live Streaming
风格：NASA Mission Control × The Sims Observer Mode × Twitch Live × Sci-Fi Documentary（克制科幻，无血条、无 RPG 感）

## 快速开始

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # tsc -b && vite build
```

无需后端即可完整演示：内置客户端模拟引擎（Mock），自动探测真实接口，失败即回退（顶栏 `MOCK ENGINE` / `WS LIVE`）。

## 页面

### 01 · Live Broadcast（核心）

- **3D SHIP VIEWPORT**：RED-01 内部 3D 场景窗口（占位级 2.5D 渲染：透视地板、景深缩放、
  视差跟随鼠标、切镜闪帧、扫描线、尘埃颗粒、暗角、胶片噪点）。五个房间各有独立美术：
  Bridge（星野舷窗 + 行星）/ Reactor（脉动堆芯 + 警示条纹）/ Habitat（生长灯架）/
  Mess Hall（吊灯餐桌）/ Medical Bay（监护仪波形）。
  未来可无缝替换 Three.js / React Three Fiber / Unreal——只要实现同形的
  `<Viewport3D>` 渲染接口（输入 room + characters + focus，输出画面）。
- **摄像机**：CAM01 Bridge · CAM02 Habitat · CAM03 Mess Hall · CAM04 Reactor · CAM05 Medical Bay，
  以及 **◉ AUTO AI DIRECTOR** 自动运镜（按 Drama 与张力挑机位；目标不在场时镜头跟随目标实际位置；
  手动切机位自动转为 MANUAL，可一键交还导演）。
- **AI 角色（纪录片式观察，无血条）**：SVG 立绘按行为状态播放动画
  （Walking / Working / Talking / Observing）；名牌显示当前行为；
  **Emotion Bubble** 分两种——台词气泡与虚线斜体的 *inner voice* 内心独白
  （如 "Commander ignored my warning again."）。
- **CHARACTER SPOTLIGHT（CURRENT STORY FOCUS）**：AI 导演正关注的角色——
  Current Action / Emotional State / Conflict / Drama Score，可一键跟随机位。
- **CREW TELEMETRY & PSYCH**：每位船员的 Current Emotion（Frustrated / Hopeful / Anxious…）、
  **Inner Thought**、**Hidden Motivation**、**Recent Memory**（Day 412: …）、
  压力四档、行为状态、Observer 支持率。
- **OBSERVER INFLUENCE**：观众不直接控制角色，只产生 **Collective Influence**——
  Crew Morale / Social Atmosphere 两条指标 + 各角色支持率堆叠条；
  集体支持会轻微影响目标船员的压力与未来决策。
- **LIVE STREAM CHAT**：弹幕聊天 + 舞台浮层弹幕。

### 02 · World Monitor

- **SHIP STATE**：Hull Integrity / Oxygen / Fuel / Reactor / Environment 五系统分段仪表
  （反应堆检修中会有闪烁标记）、深空环境（辐射带/乱流/尘带）、消耗品。
- **AI PSYCHOLOGY**：OCEAN BIG FIVE 雷达（出厂固化）+ **Personality Growth**
  （Day 1 → Day 418 五维成长折线，如 Neuroticism 45 → 66）+ **Emotional History**
  价效趋势 + **Psychological Trend** 判定 + 记忆检索流。
- **RELATIONSHIP GRAPH**：关系升级为五维模型——**Trust / Respect / Tension / Resentment / Memory Bond**
  （悬停查看五维读数），着色：绿=Positive、红=Conflict、黄虚线=Unresolved Event；
  可按单维（TRST/RSPT/TENS/RESN/BOND）重投影边权。

### 03 · AI Director（核心）

- **CURRENT FOCUS** 主卡：Character / Location / Reason（引语，如
  "High tension between Kai and Commander Zhao"）/ Drama Score / Recommended Camera（一键跟随）/
  Conflict With / Narrative Summary。
- **Drama Score** 仪表 + 60-tick 走势 + PEAK TV / RISING / SIMMER 区间判定。
- **Event Stream**：STORY / SOCIAL / SYSTEM / ENV 分类，SEV 1-4 分级。
- **Event Queue**：已排队事件与触发条件（如 "Reactor core temp > threshold"，T-x ticks 倒计时）。
- **Recommended Cameras**：导演偏好权重排序，与直播页机位联动。
- **Storylines / Narrative Planning**：剧情线 beats 时间轴（含 PREDICTED 预测节点）与导演干预提案。

### 04 · Developer Mode

- **Simulation Debug Panel**：Current Tick（暂停/1x/2x/4x/单步/注入事件/重置）、船内时间修改；
- **World State JSON**：`GET /api/world` 全量载荷实时高亮 + 复制；
- **Event Queue**：触发器队列；
- **Memory Retrieval**：按角色 + 关键词检索记忆；
- **Agent Decision**：决策推理链——例如
  `Current Event: REACTOR_FAILURE` → `Kai chooses: Repair Alone` →
  reasons: `PERSONALITY High conscientiousness (C 82)` ·
  `MEMORY Day 409: previous failure experience` · `RELATION Trust toward Wei at 32`。
- **Event Log**：分类过滤的完整事件表。

## 世界设定

RED-01 深空探索舰，航行第 418 天，6 名 AI 船员：

| 船员 | 岗位 | 戏剧锚点 |
|------|------|----------|
| **Kai Thorne** | Chief Engineer | 与指挥官的反应堆之争；隐藏动机 "Gain recognition from Commander Zhao" |
| **Wei Zhao** | Commander | 维持任务排期，代价是人心 |
| **Dr. Mira Vale** | Medical Officer | 为指挥官开出不入账的镇静剂 |
| **Sora Ito** | Habitat Botanist | 希望线：出航后第一次开花 |
| **Juna Park** | Navigator | 未上报的信号回波与无人敢提的捷径 |
| **Elias Ward** | Crew Welfare Officer | 用晚餐把船员缝在一起 |

核心剧情线：The Reactor Argument（主冲突）· The Unlogged Echo · Off the Record · Something Earth-Green · Movie Night。

## 架构

```
src/
├── types.ts                  # 领域类型 = 前后端契约（五维关系/心理史/事件队列/Agent决策/影响力）
├── data/mock.ts              # Mock 世界：船员/心理轨迹/关系矩阵/事件池/事件队列/剧情线/台词与独白池
├── sim/
│   ├── engine.ts             # 模拟引擎：tick 推进 · AI Director 自动运镜 · 观察者影响力 · Agent 决策
│   └── SimulationContext.tsx # 全站状态分发；WS 优先、Mock 回退
├── api/
│   ├── client.ts             # GET /api/world · /api/story · /api/crew（超时自动回退 mock）
│   └── ws.ts                 # WS /ws/live 连接器（失败回退本地引擎，上层无感）
├── components/
│   ├── Shell.tsx             # 顶栏 / 导航 / 遥测条
│   ├── Viewport3D.tsx        # 3D 直播视口（占位 2.5D，可替换 R3F/Three.js）
│   └── ui.tsx                # Panel / SegBar / DialGauge / RadarChart / Sparkline …
└── pages/                    # LivePage / WorldMonitorPage / DirectorPage / DeveloperPage
```

## 预留后端接口（FastAPI）

| 端点 | 返回 |
|------|------|
| `GET /api/world` | `WorldState` 全量（船况/船员心理/五维关系/事件/队列/决策/影响力） |
| `GET /api/story` | `DirectorSnapshot`（focus / drama / storylines / shots / narratives） |
| `GET /api/crew` | `CrewRosterEntry[]`（姓名/岗位/压力/情绪/内心独白/隐藏动机） |
| `WS /ws/live` | `snapshot` / `tick` / `dialogue` / `event` / `danmaku` / `decision` / `story` |

类型契约见 `src/types.ts`。环境变量：`VITE_API_BASE`（默认 `/api`）、`VITE_WS_URL`（默认同源 `/ws/live`）。
前端启动自动探测，2.5s 超时回退 Mock。

## 设计语言

NASA Mission Control 的深色工业底座（近黑 `#07090d`、钢灰面板、等宽读数、微型大写标签、
分段仪表）× 真人秀直播感（LIVE 徽标、floating chat、机位切换闪帧、TC 时码、观看数）×
电影镜头感（暗角、颗粒、景深、纪录片字幕条、DIRECTOR FOCUS 取景框）。信号红 / 遥测青 / 警戒琥珀三色体系。
