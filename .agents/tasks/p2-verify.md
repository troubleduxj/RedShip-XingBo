# P2 验证记录

## FEAT-001（P1 审查修复 + 配置基础）

### 构建与单测

- `npm run build`：0 类型错误（只有原有的 chunk > 500 kB 警告）。
- `npm test`：8 个文件，58 个测试全部通过，连续跑 3 次都稳定。
  - 新增文件：`crewAgent.test.ts`、`followShot.test.ts`、`src/__tests__/pageParam.test.ts`
  - 重写：`elevator.test.ts`
  - 扩展：`scheduler.test.ts`、`config.test.ts`、`shotLabel.test.ts`

### 候梯时长（单轿厢集选控制，每个种子跑 600 s，dt = 1/30）

参数：
- 驻留 `CREW_BODY.dwell = [30, 60]`，近层偏好 `nearBias = 0.6`
- 速度 / 加速度由井道长度推导：`ELEVATOR_TUNING = { fullRunTime: 8, accelTime: 1.5 }`。行程 48.5 m 时约为 6.06 m/s、4.04 m/s²
- 开门速率 `doorRate = 2.5`，容量 6

| seed | 候梯次数 | p50 | p90 | 最长 | 最大载客 |
|---|---|---|---|---|---|
| 1 | 33 | 6.1 s | 29.0 s | 30.8 s | 4 |
| 2 | 31 | 8.0 s | 25.4 s | 33.1 s | 4 |
| 3 | 34 | 6.9 s | 16.9 s | 28.7 s | 4 |
| 4 | 36 | 5.5 s | 19.9 s | 38.3 s | 5 |
| 5 | 39 | 8.3 s | 17.5 s | 29.0 s | 5 |

测试阈值：每个种子 p90 < 35 s，最长 < 60 s。

对照组（计划原参数：驻留 [10,26]、速度 4、加速度 2.5、开门速率 1.6，8 个种子）：p50 24.6 s，p90 46 s，最长 77.5 s，28% 的等待超过 35 s，轿厢忙碌 98%。

单轿厢跑完井道一圈往返就要 60–70 s，所以「每次等待都 < 35 s」这种硬上限做不到，改用统计阈值。

### 浏览器（Playwright 1.55.0 + swiftshader，dev server 用 5174 端口）

- `/?page=toString`、`/?page=__proto__`：都渲染出 Live 页（存在 `<main>`，正文约 3000 字），没有 pageerror，也没有 console error。
- `/?page=ship&debug=1&layout=portrait`：跑了 115 s 真实时间。swiftshader 只有 1–2 fps，模拟 dt 截断到 0.1 s，所以只推进了约 12 s 的模拟时间。
  - 多人同乘：调试面板 load 最高 4（第一次运行）和 3（第二次）。事件日志里有「林知晚 乘梯 D6 → D5 · 轿厢 2 人」「陆野 乘梯 D6 → D3 · 轿厢 3 人」「林知晚 乘梯 D6 → D5 · 轿厢 4 人」。
  - 控制台：0 error，0 warning。
  - draw call（尚未合批，FEAT-002 处理）：

    | 机位 | DC |
    |---|---|
    | 剖面全景 | 627–672 |
    | 跟随候梯 | 645 |
    | 跟随上梯 | 277 |
    | 跟随乘梯 | 214–265 |

- 截图在 `.agents/screenshots/p2/`：
  - `feat1-queue.png`：剖面全景，D6 前厅两排候梯
  - `feat1-queue-debug.png`：带调试面板，含事件日志和乘客列表
  - `feat1-follow-su_yan-waitingElevator-D6.png`：候梯跟随。6 人分两排站，互不重叠，名牌都可读
  - `feat1-follow-su_yan-boarding-D6.png`
  - `feat1-follow-su_yan-riding-D6.png`：乘梯近距俯拍（竖屏 FOV 70），轿厢内两人和名牌清楚可读

### 改动范围（对照 `p2-baseline.sha256.json`）

- 未改动：
  - `CryoProps.tsx`、`Hull.tsx`、`RoomShell.tsx`、`Decks.tsx`
  - `src/sim/**`、`src/pages/**`、`Viewport3D.tsx`、`package.json`
  - `ship.config.ts` 中的 `ROOMS.cryo`、`DECKS.D8`、`BLAST_HATCH`、`ELEVATOR_DECKS` / `isDeckLocked`（逐字核对过）
- 新增 5 个文件：
  - `src/pageParam.ts`
  - `src/ship3d/fx.config.ts`
  - 3 个测试文件
- 修改 30 个文件：都在 `src/ship3d/**` 范围内，另外还有 `src/App.tsx`。

### 未能验证

- 真 GPU 帧率
- OBS 实测
- D2 和 D10 的乘梯跟随画面：模拟只推进约 12 s，船员还没到这两层。视线已用测试覆盖：候梯者 + 名牌、同轿厢其他乘客、上层楼板。D2「薪」环和 D10 线圈是按几何手算回避的，还没有截图确认。

### 已知问题（集成第 1 轮，父会话选 B3：保持现状，不再优化）

跟随乘梯的镜头已改为随轿厢同步升降，只对相对偏移做阻尼（`scene/cameraStep.ts`，测试 `followCamera.test.ts`），被同乘者遮挡的帧从约 60% 降到 0%。剩余两处遮挡保持现状：

1. **楼板扫过**：轿厢在两层之间时，上一层或下一层楼板会从镜头和轿厢之间扫过，挡住小人下半身，约占乘梯帧数的 12–36%（修复前 9–49%）。示例截图 `int-p-follow-ride-seq-08`。原因是机位在井洞外（z ≈ 2.6–3.1 m），镜头只要跟着轿厢移动就必然穿过楼板。
2. **停靠时楼层门玻璃遮挡**：轿厢停在某层时，该层半透明的楼层门玻璃（Doors.tsx，opacity 0.24）会叠在画面上。示例截图 `int-p-follow-ride-seq-03`。

不处理的原因：下一轮船体会从竖塔改成水平舰体（3 层甲板，升降井行程约 8 m），竖塔的乘梯跟随机位届时整体重做。

### 环境说明

- 验证开始前，5173 端口上已经有一个 vite dev server（pid 41604，10:37 启动，不是本步骤起的），我没有动它。
- 本步骤自己的 dev server 用 5174 端口，由脚本 spawn，结束时 `taskkill /T /F`。已确认 5174 没有监听，临时目录 `%TEMP%\ship3d-p2-verify` 已删除。
