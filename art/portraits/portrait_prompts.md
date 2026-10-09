# 《红船·星泊》6 名船员 · AI 立绘提示词包 v1

> 用途：直播对话框旁弹出的 2D 立绘（每人 8 种表情）。依据 docs/03故事背景与船员设定.md 第二部分、第八部分。
> 提示词用英文写，主流图像模型（Midjourney / Stable Diffusion / Flux / 即梦等）对英文理解更稳定；中文说明供人工核对。

## 1. 统一规格

| 项目 | 要求 |
|---|---|
| 构图 | 半身像（胸部以上到腰部），正面略侧 3/4，视线朝画面内侧 |
| 画幅 | 2:3 竖图，生成 1024×1536 或更高 |
| 背景 | 纯色浅灰（#BFC3C9），方便抠成透明 PNG |
| 光照 | 统一左上方主光 + 右侧冷色轮廓光，所有角色、所有表情一致 |
| 画风 | 写实偏插画的科幻角色设定，复古未来主义，细腻但不过度磨皮 |
| 服装 | 星泊号船员制服：灰白色工装连体服，誓约红（#C8102E）滚边，左胸有「红船」红色圆形徽章，右肩是岗位色臂章 |
| 交付 | 去背景透明 PNG，命名 `<角色id>_<表情>.png`，例如 `zhou_shenxing_neutral.png` |

### 统一风格前缀（每条提示词开头都加）

```
retro-futurist hard sci-fi character portrait, half body, 3/4 view, realistic illustration, subtle film grain, soft key light from upper left, cool rim light from right, plain light grey background, wearing an off-white utility jumpsuit of a deep-space survival ship with crimson red piping, a small round red emblem on the left chest, role-colored shoulder patch, worn but well kept fabric,
```

### 统一负面提示词

```
anime, chibi, cartoon, 3d render, plastic skin, heavy makeup, glamour, fantasy armor, weapons pointed at viewer, text, watermark, logo, extra fingers, deformed hands, busy background, cyberpunk neon city
```

## 2. 表情清单（每人 8 种）

| 文件后缀 | 表情 | 用于 |
|---|---|---|
| neutral | 平静 / 默认 | 日常对话 |
| focused | 专注工作 | 操作、演算、抢修 |
| warm | 温和 / 微笑（按人设克制程度） | 被关心、和解 |
| worried | 担忧 | 压力 elevated |
| stressed | 高压 / 疲惫 | 压力 high |
| breaking | 濒临崩溃（按人设方式表现） | 压力 critical |
| angry | 愤怒 / 抵触 | 冲突、被否决 |
| token | 信物时刻：手持信物的特写姿态 | 信物触发（压力 ≥70 或创伤记忆激活） |

每个表情的提示词写法：风格前缀 + 角色基础描述 + 表情描述。

## 3. 角色基础描述

### 周慎行（老周）· zhou_shenxing · 臂章琥珀色 #F0B429
54 岁总运维工程师，寡言固执，把船当成最后的家人。
```
a 54-year-old East Asian man, chief engineer, weathered tanned face, deep nasolabial lines, short grey crew cut with receding temples, heavy-lidded tired eyes, stubble, broad shoulders, sleeves rolled up, grease stains on forearms, amber shoulder patch, an old worn alloy wrench clipped to his belt,
```
- neutral: `stoic expressionless face, lips pressed together`
- focused: `narrowed eyes looking down at work, slight frown`
- warm: `barely visible softening around the eyes, almost a smile, still restrained`
- worried: `brows slightly knit, jaw tight, looking off to the side`
- stressed: `dark circles, sweat on temples, exhausted but upright`
- breaking: `eyes red-rimmed but no tears, staring into the distance, fist clenched`
- angry: `cold hard stare, jaw clenched, refusing`
- token: `holding the old worn alloy wrench in both hands close to his chest, thumb rubbing its worn grip, looking down at it`

### 林知晚 · lin_zhiwan · 臂章青色 #5EEAD4
29 岁首席医疗官，温柔，照顾所有人，从不照顾自己。
```
a 29-year-old East Asian woman, chief medical officer, gentle oval face, soft dark eyes with faint tiredness, shoulder-length black hair loosely tied back with a few strands loose, no makeup, a thin medical coat over the jumpsuit, teal shoulder patch, a faded old stethoscope around her neck,
```
- neutral: `calm gentle expression, attentive eyes`
- focused: `concentrating, slightly tilted head, listening carefully`
- warm: `soft kind smile, eyes warm`
- worried: `concerned eyes, slight frown, hand near her chest`
- stressed: `forced small smile hiding exhaustion, dark circles`
- breaking: `eyes glistening with held-back tears, still trying to smile`
- angry: `firm but still gentle, disappointed look, lips tightened` （她不爆发，只是坚定）
- token: `holding the faded old stethoscope chestpiece in her palm, looking at it quietly`

### 苏砚 · su_yan · 臂章紫色 #A78BFA
34 岁导航官，冷静精确，背负母船航线的愧疚。
```
a 34-year-old East Asian woman, navigation officer, sharp angular face, cool composed eyes, straight black bob haircut just above the shoulders, thin rimless glasses, slim build, violet shoulder patch, faint ink smudges on fingers from hand-drawn star charts,
```
- neutral: `cool detached expression`
- focused: `eyes reflecting faint holographic light, calculating`
- warm: `a rare faint smile, glasses lowered`
- worried: `looking down, lips slightly parted, thinking hard`
- stressed: `pale, tired eyes behind glasses, hair slightly messy`
- breaking: `glasses off in hand, eyes closed, head lowered`
- angry: `icy stare, chin raised, precise and cold`
- token: `holding a small worn data card between two fingers, turning it, staring at it`

### 阿荔 · a_li · 臂章绿色 #A3E635
26 岁生态官，开朗热情，对"放弃"寸步不让。
```
a 26-year-old East Asian woman, ecology officer, round bright face, freckles, lively big eyes, short messy hair with a green bandana, sun-kissed skin, soil smudges on cheeks and gloves, green shoulder patch, small leaf caught in her hair,
```
- neutral: `cheerful relaxed expression`
- focused: `tongue slightly out in concentration, looking at plants below frame`
- warm: `big open smile, eyes crescent-shaped`
- worried: `biting lower lip, brows raised`
- stressed: `smile gone, tired and dirty, determined`
- breaking: `crying openly, tears on soil-smudged cheeks`
- angry: `fiery glare, cheeks flushed, leaning forward`
- token: `holding a small sealed glass vial with a single rice seed up to the light, eyes soft`

### 陈默 · chen_mo · 臂章灰色 #94A3B8
50 岁后勤官，老周的旧同僚，冷静务实，总得有人说不。
```
a 50-year-old East Asian man, logistics officer, lean face, neatly combed short hair greying at the sides, reading glasses on a cord around his neck, clean-shaven, meticulous appearance, jumpsuit perfectly tidy, grey shoulder patch, a pencil behind his ear,
```
- neutral: `calm unreadable expression`
- focused: `glasses on, looking down at a ledger below frame`
- warm: `dry slight smile at one corner of the mouth`
- worried: `fingers pinching the bridge of his nose`
- stressed: `tired eyes, deep frown lines, sleeves slightly creased`
- breaking: `staring blankly, ledger closed against his chest`
- angry: `flat firm refusal, steady eyes, no raised voice`
- token: `holding an old handwritten paper ledger open, crossing out a line with a pencil`

### 陆野 · lu_ye · 臂章天蓝色 #7DD3FC
38 岁安保官，铁律克制，亲手拉下了脱离闸。
```
a 38-year-old East Asian man, security officer, square jaw, short military buzz cut, a thin old scar across the left eyebrow, intense guarded eyes, muscular build, jumpsuit zipped fully up, sky-blue shoulder patch, a heavy metal key on a chain around his neck,
```
- neutral: `stern neutral expression, standing at attention`
- focused: `alert eyes scanning, slight frown`
- warm: `almost imperceptible nod, eyes slightly softer` （极度克制）
- worried: `jaw tight, eyes avoiding the viewer`
- stressed: `sleep-deprived, red eyes, still rigid posture`
- breaking: `head bowed, fist against the chest over the key, shoulders tense`
- angry: `hard commanding glare, stepping forward`
- token: `gripping the heavy metal key on his chain, pressing it against his chest, eyes closed`

## 4. 保持同一角色一致的做法

1. **先定"角色标准像"：** 每人先用 neutral 提示词生成 8–16 张，挑 1 张作为标准像。
2. **用标准像做参考：** 后续表情都以它为参考图生成。Midjourney 用 `--cref <标准像URL> --cw 100`；Stable Diffusion / Flux 用 IP-Adapter 或 InstantID；即梦等国产工具用"参考图 / 角色一致性"功能。
3. **数量较多时训练 LoRA：** 如果以后要大量生成，可以用 10–20 张定稿图给每人训练一个 LoRA。
4. **固定参数：** 同一个人的所有表情使用相同的光照描述、背景色和画幅。
5. **人工核对：** 每批出图对照文档C 的人设核对：信物必须正确、年龄感对、制服统一；老周不能显得柔软，林知晚不能显得冷漠，陆野不能嬉笑。

## 5. 版权与使用

- 按所用工具的商用条款确认直播商用权限。
- 不在提示词里使用真实明星或演员的名字，避免肖像权问题。
