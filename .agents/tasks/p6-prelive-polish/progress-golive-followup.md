# Progress: golive checklist follow-up（§1 之后）

**时间**: 2026-10-24 ~17:02 Asia/Shanghai  
**触发**: 晓声明 `docs/golive-checklist.md`「1 开播前」已做完，继续后续。

## 章节结构（摘要）

| 节 | 含义 | 谁做 |
|---|---|---|
| 1 开播前 | install / 测试 / LLM key / 端口策略 | 晓已完成；工程复验测试 |
| 2 启动/停止 | `dev.ps1` 启停与 URL 打印 | 工程可冒烟；正式开播晓执行 |
| 3 OBS 浏览器源 | 横 1920×1080 / 竖 1080×1920 | 工程可预检 URL；**真机 OBS = 晓** |
| 4 环境变量 | 只列名字 | mock 可跳过；真实 key = 晓 |
| 5 常见故障 | 参考手册 | 不勾 |
| 6 安全 | 绑定/鉴权/密钥纪律 | 不勾 |

## 本次已完成（有证据）

1. `npm test`：35 files / 1113 passed（exit 0）
2. backend pytest：971 passed + 2 skipped（exit 0）
3. `dev.ps1 -Llm mock -Port 8765 -FrontPort 5180` 启动；打印 portrait/landscape URL；`-Stop` 释放端口
4. 布局预检（Playwright headless，非 OBS）：
   - landscape canvas 1920×1080；portrait 1080×1920
   - 截图：`.agents/screenshots/p6/p6-golive-precheck-*.png`（gitignore）
   - JSON/HTTP：`%TEMP%\redship-golive-smoke\evidence\`
5. 更新 `docs/golive-checklist.md` 勾选（仅证据项）；**未**勾真机 OBS

## 仍需晓本人

1. 正式开播时再跑 `dev.ps1`（按需真实 LLM）
2. 真机 OBS：横 1920×1080 + 竖 1080×1920 过 §3b 并签字（阶段 B）
3. 若用真实 LLM：配置环境变量 / `backend\.env`（勿提交）

## 阶段 B 进展口径（可向产品官）

- 工程侧：§2 冒烟 + §3a URL/布局预检 **已完成**；浸泡门此前已 PASS（soak-report）。
- 阶段 B **未关闭**：缺晓真机 OBS 横/竖签字。agent 未伪造 OBS。

## 禁止事项遵守

- 未 push；未动密钥；未勾 OBS 签字。

## 2026-10-24 ~17:22 Asia/Shanghai — A+B 关门

晓在软件产品研发群确认「§3b 过了」；已勾选 §3b 横/竖/阶段 B 签字。本轮 A+B（浸泡+工程预检+真机 OBS）关门。

## 2026-10-24 ~18:07 Asia/Shanghai — MVP P0 关门

晓经狗蛋确认 OBS 真 LLM（DeepSeek）彩排看着没问题；已勾 §1 真 LLM key、§2 启动进 OBS、§4 真 LLM/token。MVP P0（工程预检 + 真机 OBS A+B + 真 LLM 彩排）关门。
