# 立绘目录

直播对话框旁的 2D 立绘放在这里。放入即生效，不用改代码。缺图时舞台自动画 SVG 占位立绘。

## 命名

`<角色id>_<表情>.png`，例如 `zhou_shenxing_neutral.png`。

角色 id（6 个）：

| id | 姓名 |
|---|---|
| zhou_shenxing | 周慎行 |
| lin_zhiwan | 林知晚 |
| su_yan | 苏砚 |
| a_li | 阿荔 |
| chen_mo | 陈默 |
| lu_ye | 陆野 |

表情后缀（8 个）：

| 后缀 | 表情 | 什么时候用 |
|---|---|---|
| neutral | 平静 | 其余情况 |
| focused | 专注 | 工作 / 值班，或抢修、巡航类事件 |
| warm | 温和 | 用餐 / 休息，或晚餐事件 |
| worried | 担忧 | 压力 elevated |
| stressed | 高压 | 压力 high |
| breaking | 濒临崩溃 | 压力 critical |
| angry | 愤怒 | 冲突事件的当事人，压力 ≥ elevated |
| token | 信物 | 本回合信物触发 |

每人 8 张，共 48 张。映射规则在 `src/live/expression.config.ts`。

## 规格

- 2:3 竖图，透明背景 PNG（推荐 1024 × 1536）。
- 横屏对话框按 180 × 270、竖屏按 160 × 240 显示，等比缩放不裁切。

## 来源

提示词与出图规范见 `art/portraits/portrait_prompts.md`。

当前这 48 张是矢量插画 v1，由 `art/portraits/build_portraits.py` 生成（SVG 源文件在 `art/portraits/svg/`，总览图 `art/portraits/renders/portrait_sheet.png`）。重新生成需要 Inkscape 1.x：`py -3.12 art/portraits/build_portraits.py`。以后换成 AI 出图或手绘稿时，直接覆盖同名 PNG 即可。

## 说明

- 每个文件一次会话只探测一次。缺图会在浏览器控制台留下 404 资源日志，属正常现象。
- 换图后刷新页面生效。
