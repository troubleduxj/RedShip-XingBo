# P1 验证记录：《红船·星泊》3D 舞台

环境：Windows，Node v24.15.0，vite 6.4.3。不是 git 仓库，所以改动前先记了 `src/`、`package.json`、`index.html` 的 SHA256 基线，验证结束后用它比对（基线已删除）。

## 1. 依赖（精确版本）

```
npm install --save-exact three@0.170.0 @react-three/fiber@8.18.0 @react-three/drei@9.122.0 @react-three/postprocessing@2.19.1
npm install --save-exact -D @types/three@0.170.0 vitest@3.2.4
```
先用 `npm view` 核对过 peer 依赖：fiber 8.18 要求 react >=18 <19；drei 9.122 要求 fiber ^8、three >=0.137；postprocessing 2.19.1 要求 fiber ^8、three >=0.138，并带入 postprocessing 6.39.5。`npm ls` 没有 invalid 或 UNMET。没有用 `--force` 或 `--legacy-peer-deps`。新增 `"test": "vitest run"`。原有依赖的 `^` 写法没动。

## 2. 构建与测试

- `npm run build`（`tsc -b && vite build`）**通过**，0 个类型错误。输出：`index-*.js 263.60 kB`，`ShipStagePage-*.js 984.60 kB`（three 及 R3F 栈在懒加载 chunk 中；`WebGLRenderer` 在 ShipStagePage chunk 中能搜到，在 index chunk 中搜不到）。vite 只给了一条大 chunk 提示，不是错误。
- `npm test` **5 个文件、14 个用例全部通过**：配置校验（锚点范围、电梯井净空、光源 ≤ 8、机位编号）、寻路（同层任意两锚点间的路径不穿电梯井、只经门洞过隔墙）、电梯（单调运行、不超速、拒绝 D8 请求、FIFO 顺序）、调度器（固定种子跑 600 s：无瞬移、跨层必须经过 候梯→乘梯→出梯、没人进墓园、每人至少走 2 趟）、播报文本。

## 3. 浏览器验证

用临时 Playwright 1.55 脚本（放在 %TEMP%，已删除）。脚本以**后台子进程**启动 `npm run dev -- --port 5173 --strictPort`，无头 Chromium 加 `--use-angle=swiftshader --enable-unsafe-swiftshader` 参数，结束时 `taskkill` 关掉 dev server（之后确认 5173 端口没有监听）。全部带 `?debug=1` 运行；截图前隐藏调试面板和 Stats，只截舞台元素。

截图在 `.agents/screenshots/p1/`。亮度指标在 270px 缩略图上计算：nonBlack = 亮度 > 18 的像素占比，bright = 亮度 > 200 的像素占比（自发光 + Bloom 高光）。

| 文件 | 内容 | 「薪」播报条 | DC | 平均亮度 | nonBlack% | bright% |
|---|---|---|---|---|---|---|
| 01-portrait-cutaway.png | 竖屏 1080×1920 默认全塔剖面 | [薪] CAM-SEC-01 · 全塔剖面 | 672 | 35.0 | 47.7 | 1.59 |
| 02-portrait-exterior.png | 外观模式 | [薪] CAM-EXT-01 · 外观全景 | 166 | 27.9 | 42.4 | 1.49 |
| 03-portrait-room-bridge.png | 竖屏舰桥 | [薪] CAM-D2-01 · 舰桥 · 空船长椅 | 487 | 66.6 | 77.9 | 3.10 |
| 04-landscape-deck-D4.png | 横屏 1920×1080 默认 D4 楼层特写 + 左侧导航 | [薪] CAM-D4-00 · D4 生活甲板 · 厨房｜餐厅 | 325 | 44.2 | 71.5 | 1.10 |
| 05-landscape-room-bridge-captain.png | 舰桥 · 空船长椅 | [薪] CAM-D2-01 · 舰桥 · 空船长椅 | 248 | 55.4 | 70.8 | 2.79 |
| 06-landscape-room-bridge-altar.png | 舰桥 · 投票祭台 | [薪] CAM-D2-03 · 舰桥 · 投票祭台 | 178 | 55.1 | 79.3 | 1.64 |
| 07-landscape-room-mess-oath.png | 餐厅 · 誓约墙 | [薪] CAM-D4-02 · 餐厅 · 誓约墙 | 188 | 25.3 | 49.8 | 0.28 |
| 08-landscape-room-cryo.png | 休眠墓园 | [薪] CAM-D8-01 · 休眠墓园 · 休眠墓园 | 292 | 27.7 | 43.9 | 0.63 |
| 09-landscape-room-cryo-breach.png | 墓园船体破口 | [薪] CAM-D8-02 · 休眠墓园 · 船体破口 | 200 | 41.9 | 50.2 | 1.80 |
| 10-landscape-room-core.png | 聚变核心 | [薪] CAM-D10-01 · 聚变核心 · 聚变核心 | 205 | 58.5 | 74.6 | 5.23 |
| 11-landscape-room-hydro.png | 垂直农场 | [薪] CAM-D3-01 · 垂直农场 · 垂直农场 | 252 | 27.9 | 55.2 | 0.48 |
| 12-landscape-nav-click-D9.png | 点击左侧导航「D9」后 | [薪] CAM-D9-00 · D9 工程甲板 · 工坊｜轮机控制室 | — | 29.4 | 46.9 | 0.10 |
| 13-follow-riding-elevator.png | 跟随乘梯中的陈默 | [薪] CAM-TRK-chen_mo · 陈默 · D6 电梯井 → D7 | 443 | 44.1 | 57.9 | 1.11 |
| 14-portrait-after-75s.png | 运行 75 s 后（仍在跟随陈默） | [薪] CAM-TRK-chen_mo · 陈默 · D7 后勤·气闸 | 192 | 20.0 | 30.5 | 0.26 |
| 20–25-shell-*.png | Shell：Live / Monitor / Director / Dev / 3D Stage / 回到 Live | — | | | | |

DC 是调试面板读出的每帧 draw call（composer 每帧会渲染多次，所以手动 reset 计数）。剖面全景最多 672，比计划里的 < 400 高，见第 6 节。12 号截图在调试面板隐藏状态下拍，没有读到 DC。

人工查看截图的结论：
- 没有黑屏。剖面里 10 层都能看到：D3 是 1.5 倍层高，D8 是 3 倍层高，D7 与 D8 之间有红色防爆封锁闸；每层的道具都能辨认出来。
- 6 个小人（胶囊体 + 船员色 + 头顶名牌）可见。
- Bloom 有效：核心环、尾焰、暖色窗带、终端屏、誓约灯、散热翼周围都有光晕。
- 外观模式能看到暖色窗带、两道誓约红带、+X 侧墓园破口和撕裂碎片、散热翼、4 道尾焰，以及穹顶里的全息星图。
- 墓园截图里能看到右舷破口旁的结霜休眠舱。

**控制台：** 3D 舞台的竖屏、横屏、长时运行三组会话**都是 0 条 error/warning**。Shell 会话有 12 条，都和本次改动无关：
- 2 条 `ws://localhost:5173/ws/live` 连接失败的 warning，来自现有的 WebSocket 客户端，dev 环境下没有后端。
- 10 条 React「重复 key」error，来自未改动的 `src/components/Viewport3D.tsx`（LivePage 里的 `DanmakuLayer`）。

**独立页面：** `/?page=ship&layout=...` 下没有 `<header>`，即不渲染 Shell 外框。

## 4. 跨层移动（运行 75 s）

调试面板事件日志（括号里是模拟时间）：
```
7.5s 陈默 候梯 D6 → D7
10.6s 陈默 乘梯 D6 → D7
15.3s 陈默 出梯 D7
22.7s 陈默 到达 后勤·气闸
24.1s 林知晚 乘梯 D6 → D5
```
陈默完整走完了：D6 床位 → 门线候梯位 → 进轿厢 → 乘梯 → D7 出梯 → 走到后勤·气闸锚点。13 号截图是镜头跟随他进入轿厢的画面。第一次运行时，阿荔也完成了 D6 → D3 → 垂直农场。

swiftshader 只有约 1.4 fps，单帧 dt 又被截断在 0.1 s，所以 75 s 真实时间只推进了约 25 s 模拟时间。这样仍能看到完整乘梯，但其余船员都还在排队等这一部单人电梯（P1 按计划不拼车）。

## 5. 现有页面

在 Shell 里依次点 Live / World Monitor / AI Director / Developer Mode / 3D Stage / Live，都能正常渲染（`main` 内容见 20–25 号截图）。「3D Stage」作为 05 号页面在 `<main>` 里正常显示。

和基线哈希比对，只有 `package.json`、`src/App.tsx`、`src/components/Shell.tsx` 有改动，其余都是 `src/ship3d/**` 和 `src/pages/ShipStagePage.tsx` 下的新文件。`mock.ts`、`types.ts`、`Viewport3D.tsx` 和 4 个原有页面都没改。

## 6. 未能验证 / 说明

- **帧率：** 没有真实 GPU，无法验证 60 fps（swiftshader 是软件渲染，只有约 1.4 fps）。性能措施已经落实：休眠舱用 InstancedMesh（40 个熄灭的 + 8 个结霜的），种植架、窗带、线圈、破口面板也用 InstancedMesh；光源正好 8 盏，并有测试断言；外观模式下隐藏舱室组。
- **draw call：** 剖面全景每帧 672 次，超过计划的 < 400 目标。需要在真机上量过帧率，再决定是否合并静态几何体。
- 没有在 OBS 里实测。
- 截图后的视觉调整：楼层特写机位降为近乎平视；D6 前侧沙发从电梯井正前方移开，避免挡住跟随镜头。改完后重新跑了 build、测试和截图，以上数据都来自修正后的那一轮。
