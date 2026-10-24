# P6 验证记录（第 1 轮：条目 1–6、10；浸泡 7–9 由下一步做）

环境：Playwright 1.55.0（`%TEMP%\redship-p6-verify`，不进项目），Chromium 140.0.7339.16，headless。所有运行去代理并带 `--no-proxy-server`。端口：前端 5180，后端 8775 / 8776，5173 未占用。后端一律 `serve --llm mock`。

## P5-R6：3D 视口空白

指标说明：plan D9 的 fill（与背景色距离大于 24 的像素占比）区分不出这种空白。舱室剖切遮罩把整幅铺成暗钢色，所以 fill 约 0.96，但画面上没有任何内容。因此另加 detail 指标：像素与右侧 3 px 处亮度差大于 10 的占比。detail < 0.01 判为空白；判有画面同时要求 detail ≥ 0.02、fill ≥ 5%。用 P5 截图核对：`p5-r2-obs-landscape` 的 fill/detail = 0.916/0.007，`p5-r2-dialogue-landscape` = 0.911/0.0045（都是空白）；`p5-r2-alert` = 0.570/0.086，`p5-r2-preview-landscape` = 0.557/0.086（都正常）。

renderer 字符串：d3d11 和 newheadless 都是 `ANGLE (AMD, AMD Radeon(TM) Graphics (0x00001638) Direct3D11 vs_5_0 ps_5_0, D3D11)`；swiftshader 是 `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)`。

证据（横屏 debug，`focusRoom(room, 0)` 后在不同等待时间采样 fill/detail）：

| 镜头 | mode | 0.2 s | 1 s | 3 s | 8 s |
|---|---|---|---|---|---|
| security | d3d11 | 0.964/0.003 | 0.422/0.026 | 0.422/0.026 | 0.426/0.026 |
| mess | d3d11 | 0.940/0.003 | 0.676/0.057 | 0.671/0.057 | 0.653/0.057 |
| galley | d3d11 | 0.939/0.008 | 0.599/0.032 | 0.584/0.032 | 0.599/0.032 |
| medbay | d3d11 | 0.938/0.011 | 0.531/0.038 | 0.515/0.037 | 0.515/0.037 |
| bridge | d3d11 | 0.952/0 | 0.592/0.078 | 0.588/0.076 | 0.598/0.079 |
| workshop | d3d11 | 0.964/0.003 | 0.240/0.015 | 0.235/0.015 | 0.235/0.015 |
| 剖面 | d3d11 | 0.522/0.028 | 0.656/0.122 | 0.645/0.120 | 0.644/0.118 |
| 外观 front34 | d3d11 | 0.342/0.074 | 0.300/0.034 | 0.299/0.034 | 0.316/0.038 |
| security | newheadless | 0.952/0 | 0.402/0.026 | 0.428/0.026 | 0.393/0.026 |
| mess | newheadless | 0.936/0.008 | 0.661/0.060 | 0.684/0.059 | 0.662/0.059 |
| galley / medbay / bridge / workshop / 剖面 / 外观 | newheadless | 都 ≥ 0.94 / ≤ 0.011 | 与 d3d11 相同量级 | 同左 | 同左 |
| security | swiftshader | 0.965/0.003 | 0.944/0.011 | 0.782/0.052 | 0.575/0.115 |

swiftshader 下每帧要几秒。拍第二个镜头时 `page.screenshot` 超过 30 s，只测到 security，不作为截图方法。

H1（时机），见 `t3.mjs`：按顺序切 security → mess → security → workshop → mess，同时记录页面 rAF 帧数。headless 下只有约 5–9 fps。切换后头 15–20 帧（2–4 s）都是遮罩铺满的空白，之后画面出现并保持稳定。第二次访问 security 时也出现了一次短暂空白（9.3 s 时，DC 从 147 降到 95），对应导播 / 镜头在过渡。8 s 以后，所有 mode 的所有镜头都有画面。
H2：新 headless 与 headless_shell 的结果一致。H3：swiftshader 能出画，只是更慢。H4：没有出现“等待后仍空白”的镜头，所以不是渲染 bug。

**原因（环境 + 时机）**：舱室镜头从上一机位做阻尼过渡（`CameraRig` 的 `CAMERAS.damping = 2.6`）。相机还在舱外时，`RoomCutMask` 按目标舱的切线把整幅盖成暗钢色。60 fps 下这段过渡不到 1 s；headless 只有个位数 fps，同样的帧数被拉长到 2–4 s。P5 的截图正好拍在导播刚切到舱室镜头的时候。项目代码不改。
**P6 截图方法**：用 d3d11 mode，每张截图前循环截屏，直到 3D 区 detail ≥ 0.02 再保存。本轮所有截图都按这个方法拍，数值见下方截图清单。

### H5：WebGL 上下文丢失（发现真问题并修复）

修复前（`r6.json`，d3d11 / newheadless）：执行 `loseContext()` 后，后期链 `EffectComposer.addPass` 读取 `getContextAttributes().alpha`，此时返回 null，抛出 pageerror。错误传出 `<Canvas>`，因为没有错误边界，React 把整棵舞台卸载了：`canvases = 0`、`[data-testid=ship-stage]` 不存在，投票、台词、ShipMap 叠层全部消失，restore 之后也回不来（fill 0）。

修复（`src/ship3d/contextGuard.ts`、`src/ship3d/ShipStage.tsx`）：
- `watchContextLoss`：lost 时调用 `preventDefault`，并立刻回调 `onLost`，ShipStage 先卸下 `ShipScene`，避免后期链在没有上下文时重建。restored 后，或 lost 后 3 s（`CONTEXT_REMOUNT_MS`）仍未恢复时，递增 `<Canvas>` 的 key 重挂。
- `GlBoundary`：给 Canvas 加错误边界，接住画布内抛出的错误，画布区先留空，3 s 后重挂，叠层不受影响。
- 单测：`src/ship3d/__tests__/contextGuard.test.ts`，3 例。

修复后（`h5.mjs`，mess 镜头）：

| 场景 | 丢失前 | +2 s | +5 s | +8 s | +12 s | pageerror |
|---|---|---|---|---|---|---|
| lose，1 s 后 restore | 0.686/0.056 | 0.664/0.059 | 0.662/0.059 | 0.662/0.059 | 0.591/0.079 | 0 |
| lose，不 restore | 0.674/0.058 | 0.002/0.002（重挂前） | 0.663/0.059 | 0.663/0.059 | 0.595/0.079 | 0 |

两种场景下舞台和叠层都一直在。H1–H3 以及 OBS 60 s 采样过程中，自然发生的 context lost 次数为 0。

draw call（debug 面板，改动后实测）：剖面 198（≤ 400）；舱室 security 146；外观 65（≤ 300）；竖屏监控墙合计 297，各路 92 / 56 / 128（≤ 600）。

## P5-R7：叠层 DOM 实测（OBS 口径，无 debug，换算回设计坐标，s = 1）

| 版式 | 投票面板 | 对话框 | 立绘 | 「薪」条 |
|---|---|---|---|---|
| 横屏 1920×1080 | {1540,84,356,780} | {24,866,520,206} | {36,626,160,240} | {0,0,1920,64} |
| 竖屏 1080×1920 | {0,134,1080,250} | {24,1648,1032,248} | {28,1652,160,240} | {0,0,1080,64} |

横屏采样 18 次，竖屏 26 次，覆盖预告、投票、结果三个阶段，其中各有 1 次投票面板与台词框同时在场。所有采样里，下列相交面积的最大值都是 0：投票面板与安全区（横屏 {384,216,1152,648} / 竖屏 {216,384,648,1152}）、投票面板与「薪」条、对话框和立绘与「薪」条、对话框和立绘与投票面板、竖屏投票面板与三路监控画面。实测与 `OVERLAY` 设计值一致，没有改数值。竖屏对话框位于第 3 路画面的下半部分，这是 P5 §6.5 的既定设计，`overlay.test.ts` 已锁住这一点。

## 立绘

(a) 预览（debug 面板 portrait-crew/expr/show）：4 组全部通过。每组 `portrait-img` 的 src = `/portraits/<crew>_<expr>.png`，naturalWidth × naturalHeight = 1024×1536，`dialogue-box` 的 data-crew / data-expr 与所选一致：zhou_shenxing/neutral、lin_zhiwan/stressed、lu_ye/breaking、a_li/token。
(b) 真实台词：后端 8776 用 `--init-state p6-init.yaml` 启动（lu_ye 85、zhou 65、lin 40）。`portrait-b.mjs` 按台词全文精确匹配 WS dialogue 帧，期望表情由项目自己的 `expressionFor` 计算（在页面里 import `/src/live/expression.ts`）。共 7 条台词，7/7 表情一致，7/7 命中真 PNG（1024×1536）：
  a_li elevated→worried、lin_zhiwan high→stressed、zhou_shenxing elevated→worried、chen_mo elevated→worried、su_yan elevated→worried、chen_mo elevated→worried、a_li calm→neutral。
  另外，8775 默认状态下实拍到 zhou_shenxing 的 breaking 台词（`p6-r6-viewport-landscape.png`）。
  说明：第一版脚本 `portrait.mjs` 按同一说话人的最后一帧比对，会错配（拿到下一句台词的档位），报出 3 条假阳性，已用 portrait-b 按台词文本匹配重测。压力档位会随回合衰减，所以运行时 lu_ye 已是 high；`EXPRESSION_RULES` 的映射本身已有单测覆盖。
(c) 缺图兜底：`page.route` 把 lu_ye_breaking.png 拦成 404 后，出现 `portrait-placeholder[data-expr=breaking]`，没有 img，pageerror 0。唯一一条 console error 是故意制造的那次 404。
(d) 整个过程中 `/portraits/` 的 404：0（不含 (c) 的故意拦截）。
失败重探：`portrait.ts` 的失败结果 30 s 后重新探测，见 `expression.test.ts` 新增的 2 例。

## 截图清单（`.agents/screenshots/p6`，fill/detail，全部 ≤ 5 MB）

| 文件 | 大小 | fill/detail | 内容 |
|---|---|---|---|
| p6-r6-before-d3d11.png | 923 KB | 0.964/0.003 | 复现：切入安保室舱室镜头后立刻截图，空白 |
| p6-r6-viewport-landscape.png | 812 KB | 0.383/0.023 | OBS 横屏，安保室镜头 + 周慎行 breaking 台词与立绘 |
| p6-r6-viewport-portrait.png | 1481 KB | 0.482/0.085（三路 0.602/0.075、0.377/0.103、0.452/0.071） | 竖屏监控墙三路 |
| p6-r6-exterior.png | 583 KB | 0.297/0.034 | 外观 front34，船体完整 |
| p6-live-landscape.png / p6-live-portrait.png | 1074 / 1347 KB | 0.516/0.054、0.284/0.051 | live 常态 |
| p6-vote-landscape.png / p6-vote-portrait.png | 1198 / 1483 KB | 0.629/0.090、0.406/0.083 | 投票中，票数在涨 |
| p6-portrait-zhou_shenxing-neutral / lin_zhiwan-stressed / lu_ye-breaking / a_li-token | 1187 / 1194 / 1187 / 750 KB | 0.728/0.128、0.515/0.037、0.595/0.080、0.596/0.080 | 真 PNG 预览 |
| p6-dialogue-real-portrait.png | 1111 KB | 0.689/0.051 | 真实台词：林知晚 高压（stressed） |
| p6-portrait-fallback.png | 1116 KB | 0.728/0.034 | 陆野 breaking 缺图占位 |

## 测试与改动

- `npm test`：35 个文件，1113 例全部通过（brief 给的基线约 1093；P6 新增 13 例：overlay 4、xinSchedule 4、expression 2、contextGuard 3）。
- `npm run build`：0 错误，只有 chunk 大小警告，这是原有警告。
- 后端 `pytest -q`：退出码 0，全部通过。
- LLM 兜底实测：mock 设 `behavior: timeout`，跑 `--run 30` 退出码 0；narrative_log 共 8 个事件回合，stage1 / stage2 全部 `fallback: true`（`budget_exceeded`），回合照常推进。
- dev.ps1 冒烟没跑（留给浸泡步骤一起做）。清单里的命令和 URL 是对照 `scripts/dev.ps1` 源码的 Write-Host 输出核对的。
- 改动文件：`src/live/{portrait.ts,xinSchedule.ts}`、`src/live/__tests__/{expression,overlay,xinSchedule}.test.ts`、`src/ship3d/{ShipStage.tsx,contextGuard.ts}`、`src/ship3d/__tests__/contextGuard.test.ts`、`docs/golive-checklist.md`。受保护路径和 package.json 都没动。
- 本轮停掉了自己起的 8775 / 8776 / 5180 进程。`$V` 保留给浸泡步骤，按条目 11 在最后删除。