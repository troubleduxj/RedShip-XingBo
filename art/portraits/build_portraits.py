"""《红船·星泊》船员立绘生成器（矢量插画 v1）。

依据 art/portraits/portrait_prompts.md 与 art/characters 的 3D 定妆：
灰白工装 + 誓约红滚边、左胸红船徽章、右臂岗位色臂章、各自的信物。
每人 8 种表情，输出：
  art/portraits/svg/<id>_<expr>.svg      源文件（可在 Inkscape 里继续精修）
  public/portraits/<id>_<expr>.png       1024×1536 透明 PNG（舞台直接加载）
  art/portraits/renders/portrait_sheet.png  总览图

用法（需要 Inkscape 1.x 在 PATH 上）：
  py -3.12 art/portraits/build_portraits.py            # 全部
  py -3.12 art/portraits/build_portraits.py --only lu_ye --svg-only
"""
from __future__ import annotations

import argparse
import math
import shutil
import subprocess
import sys
from dataclasses import dataclass, field, replace
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
SVG_DIR = HERE / 'svg'
PNG_DIR = ROOT / 'public' / 'portraits'
SHEET_SVG = HERE / 'renders' / 'portrait_sheet.svg'
SHEET_PNG = HERE / 'renders' / 'portrait_sheet.png'

# ---------- 画布与头部基准（400×600，2:3） ----------
W, H = 400, 600
NECK_LIFT = 34
VIEW = (24, 92, 352, 528)   # 实际取景（2:3），头顶留少量空，胸口以下淡出
CX = 200          # 头部中轴
FX = CX + 6       # 五官中轴（脸略转向画面右侧 = 对话框内侧）
TY = 140          # 头顶
CHIN = 338
HW = 74           # 颅骨半宽
EYE_Y, BROW_Y, MOUTH_Y = 258, 234, 314
EYE_L, EYE_R = FX - 33, FX + 31   # 近侧眼 / 远侧眼

OUT = '#1d2129'
FEAT = '#2a1c16'
SKIN_LINE = '#4a3426'
SUIT, SUIT_SHADE, SUIT_LINE = '#ECEDE9', '#C3C7C4', '#59606a'
RED, RED_DARK = '#C8102E', '#8E0B20'
EXPRS = ('neutral', 'focused', 'warm', 'worried', 'stressed', 'breaking', 'angry', 'token')
EXPR_ZH = {'neutral': '平静', 'focused': '专注', 'warm': '温和', 'worried': '担忧',
           'stressed': '高压', 'breaking': '濒临崩溃', 'angry': '愤怒', 'token': '信物'}


def f(v: float) -> str:
    return f'{v:.1f}'.rstrip('0').rstrip('.')


def el(name: str, body: str | None = None, **a) -> str:
    attrs = ' '.join(f'{k.rstrip("_").replace("_", "-")}="{v}"' for k, v in a.items() if v is not None)
    return f'<{name} {attrs}>{body}</{name}>' if body is not None else f'<{name} {attrs}/>'


def g(parts: list[str], **a) -> str:
    return el('g', ''.join(p for p in parts if p), **a)


def path(d: str, **a) -> str:
    return el('path', d=d, **a)


def stroke(d: str, color: str, w: float, **a) -> str:
    return path(d, fill='none', stroke=color, stroke_width=f(w), stroke_linecap='round', stroke_linejoin='round', **a)


# ---------- 角色 ----------
@dataclass(frozen=True)
class Crew:
    id: str
    name: str
    skin: str
    skin_shade: str
    lip: str
    hair: str
    hair_shade: str
    brow: str
    patch: str
    jaw: float
    chin: float
    shoulder: float
    neck: float
    brow_w: float
    mouth_w: float
    eye: str = '#2B1D16'
    female: bool = False
    forearm_skin: bool = False   # 老周卷袖：前臂露出皮肤
    glasses: str = 'none'        # 默认眼镜状态：none / face / hang


CREW = [
    Crew('zhou_shenxing', '周慎行', '#C48A5C', '#9C6842', '#8a5a40', '#8E9399', '#6B7077', '#6f737a', '#F0B429',
         jaw=70, chin=27, shoulder=164, neck=30, brow_w=6.5, mouth_w=34, forearm_skin=True),
    Crew('lin_zhiwan', '林知晚', '#F1D3BA', '#D8AE92', '#c98a86', '#1C1C22', '#33333d', '#2a2226', '#5EEAD4',
         jaw=54, chin=16, shoulder=150, neck=23, brow_w=4, mouth_w=27, female=True),
    Crew('su_yan', '苏砚', '#EECDB3', '#D3A98C', '#b98078', '#141419', '#2c2c36', '#1e1a1c', '#A78BFA',
         jaw=47, chin=12, shoulder=146, neck=22, brow_w=3.6, mouth_w=26, female=True, glasses='face'),
    Crew('a_li', '阿荔', '#D9A276', '#B67F55', '#b06a5a', '#2B1F19', '#46342a', '#2b1f19', '#A3E635',
         jaw=63, chin=24, shoulder=148, neck=23, brow_w=4.4, mouth_w=31, female=True),
    Crew('chen_mo', '陈默', '#E2BF9F', '#C29C7C', '#a8786a', '#45464C', '#2f3034', '#4a4a50', '#94A3B8',
         jaw=57, chin=18, shoulder=160, neck=26, brow_w=4.6, mouth_w=30, glasses='hang'),
    Crew('lu_ye', '陆野', '#C9956C', '#A3724D', '#8d5c46', '#1E1F23', '#111215', '#1a1a1d', '#7DD3FC',
         jaw=73, chin=32, shoulder=170, neck=33, brow_w=6.5, mouth_w=34),
]
CREW_BY_ID = {c.id: c for c in CREW}


# ---------- 表情参数 ----------
@dataclass(frozen=True)
class Face:
    open: float = 1.0                  # 睁眼程度
    shape: str = 'open'                # open / closed / smile
    gaze: tuple[float, float] = (2, 0)
    lower: float = 0.0                 # 下眼睑上推（笑眼）
    brow_in: float = 0.0               # 眉头位移（负 = 上扬）
    brow_out: float = 0.0
    knit: float = 0.0                  # 眉头向中间收
    mouth: str = 'line'
    curve: float = 0.0                 # 嘴角（正 = 上扬）
    extras: frozenset[str] = field(default_factory=frozenset)
    pose: str | None = None
    glasses: str | None = None         # None = 角色默认
    head_dy: float = 0.0
    head_rot: float = 0.0


def fs(*xs: str) -> frozenset[str]:
    return frozenset(xs)


BASE: dict[str, Face] = {
    'neutral': Face(),
    'focused': Face(open=.74, gaze=(2, 3), brow_in=4, knit=3, curve=-.1, extras=fs('frown')),
    'warm': Face(open=.82, lower=.6, brow_in=-3, brow_out=-1, curve=.6),
    'worried': Face(open=1.05, gaze=(6, 1), brow_in=-8, brow_out=3, curve=-.4),
    'stressed': Face(open=.64, gaze=(1, 2), brow_in=-4, brow_out=2, curve=-.55, extras=fs('circles', 'sweat')),
    'breaking': Face(open=.95, gaze=(7, 2), brow_in=-10, brow_out=5, curve=-.7, extras=fs('circles', 'redrim')),
    'angry': Face(open=.76, gaze=(1, 0), brow_in=9, brow_out=-3, knit=4, mouth='clench', curve=-.4, extras=fs('frown')),
    'token': Face(open=.55, gaze=(0, 6), brow_in=-3, curve=.15, pose='token'),
}

# 按 portrait_prompts.md 第 3 节逐人调整（老周克制、林知晚不冷、陆野不笑……）
OVERRIDES: dict[str, dict[str, dict]] = {
    'zhou_shenxing': {
        'neutral': dict(mouth='pressed', curve=-.1),
        'focused': dict(gaze=(2, 5)),
        'warm': dict(open=.9, lower=.4, brow_in=-1, curve=.18),
        'worried': dict(gaze=(-8, 1), brow_in=-5, brow_out=2, mouth='pressed', curve=-.3),
        'stressed': dict(mouth='pressed'),
        'breaking': dict(open=1.0, gaze=(0, 0), mouth='pressed', curve=-.5, pose='fist'),
        'angry': dict(mouth='pressed', curve=-.45, open=.7, brow_in=8),
    },
    'lin_zhiwan': {
        'neutral': dict(curve=.18),
        'focused': dict(head_rot=5, gaze=(3, 1), brow_in=1, knit=1, curve=0, extras=fs()),
        'warm': dict(open=.72, lower=.9, curve=.85),
        'worried': dict(pose='hand_chest', curve=-.3),
        'stressed': dict(mouth='wobble', curve=.3, extras=fs('circles')),
        'breaking': dict(mouth='wobble', curve=.25, gaze=(2, 1), extras=fs('glisten', 'redrim', 'circles')),
        'angry': dict(brow_in=4, brow_out=0, knit=2, mouth='pressed', curve=-.25, open=.85, extras=fs()),
    },
    'su_yan': {
        'neutral': dict(open=.88),
        'focused': dict(open=.8, gaze=(3, 1), brow_in=3, extras=fs('holo')),
        'warm': dict(glasses='low', curve=.35, open=.85, lower=.5),
        'worried': dict(gaze=(0, 6), open=.75, mouth='parted', brow_in=-6),
        'stressed': dict(extras=fs('pale', 'messy', 'circles')),
        'breaking': dict(shape='closed', head_dy=12, glasses='none', pose='glasses_off', brow_in=-7, curve=-.5, extras=fs()),
        'angry': dict(head_dy=-5, brow_in=6, brow_out=-2, mouth='line', curve=-.15, open=.7, extras=fs()),
        'token': dict(gaze=(6, 5)),
    },
    'a_li': {
        'neutral': dict(curve=.55),
        'focused': dict(gaze=(2, 7), open=.7, mouth='tongue', curve=.1, brow_in=2, extras=fs()),
        'warm': dict(shape='smile', mouth='grin', brow_in=-4, extras=fs('blush')),
        'worried': dict(brow_in=-9, brow_out=-4, mouth='bite', open=1.1),
        'stressed': dict(curve=-.2, brow_in=3, knit=2, extras=fs('smudge', 'circles', 'sweat')),
        'breaking': dict(shape='closed', brow_in=-10, mouth='cry', extras=fs('tears', 'flush', 'smudge')),
        'angry': dict(open=.85, extras=fs('flush', 'frown')),
        'token': dict(gaze=(7, -6), open=.85, curve=.4, brow_in=-2),
    },
    'chen_mo': {
        'focused': dict(glasses='face', gaze=(1, 7), open=.65),
        'warm': dict(mouth='asym', curve=0),
        'worried': dict(pose='pinch', shape='closed', brow_in=-6, knit=3),
        'stressed': dict(brow_in=-2, knit=3, extras=fs('circles', 'frown')),
        'breaking': dict(open=1.0, gaze=(0, 0), curve=-.2, pose='ledger', brow_in=-4, brow_out=2, extras=fs('circles')),
        'angry': dict(brow_in=4, brow_out=0, knit=2, mouth='line', curve=-.2, open=.85, extras=fs()),
        'token': dict(glasses='face', gaze=(1, 7)),
    },
    'lu_ye': {
        'neutral': dict(brow_in=3, knit=1, curve=-.1),
        'focused': dict(gaze=(8, 0), brow_in=5),
        'warm': dict(open=.9, curve=.1, lower=.2),
        'worried': dict(gaze=(-9, 2), mouth='pressed', curve=-.25),
        'stressed': dict(open=.7, brow_in=2, extras=fs('redrim', 'circles')),
        'breaking': dict(head_dy=10, gaze=(0, 7), open=.6, brow_in=-6, brow_out=3, pose='key', curve=-.4),
        'angry': dict(brow_in=10),
        'token': dict(shape='closed', pose='key', brow_in=-2, curve=0),
    },
}


def face_for(c: Crew, expr: str) -> Face:
    return replace(BASE[expr], **OVERRIDES.get(c.id, {}).get(expr, {}))


# ---------- 头部 ----------
def face_path(c: Crew) -> str:
    l, r = CX - HW, CX + HW
    return (f'M{CX} {TY} C{l - 4} {TY} {l} {TY + 50} {l} 245 '
            f'C{l} 292 {CX - c.jaw} {CHIN - 16} {CX - c.chin} {CHIN - 4} '
            f'Q{CX} {CHIN + 5} {CX + c.chin} {CHIN - 4} '
            f'C{CX + c.jaw} {CHIN - 16} {r} 292 {r} 245 '
            f'C{r} {TY + 50} {r + 4} {TY} {CX} {TY} Z')


def hair_back(c: Crew) -> str:
    h = c.hair
    if c.id == 'su_yan':   # 齐肩波波头
        return path('M200 122 C110 122 100 212 106 300 C108 342 110 368 116 382 L284 382 '
                    'C290 368 292 342 294 300 C300 212 290 122 200 122 Z', fill=h, stroke=OUT, stroke_width=2.5)
    if c.id == 'lin_zhiwan':   # 低马尾，从颈后偏右垂下
        return g([
            path('M200 124 C128 124 114 180 118 250 C120 280 128 300 140 312 L262 312 C274 300 282 280 284 250 '
                 'C288 180 272 124 200 124 Z', fill=h),
            path('M258 270 C292 300 296 352 282 404 C278 418 262 418 262 404 C270 356 266 312 246 288 Z',
                 fill=h, stroke=OUT, stroke_width=2.5),
            stroke('M266 300 C280 330 282 362 274 396', c.hair_shade, 3),
        ])
    if c.id == 'a_li':   # 短乱发，下缘碎发
        return path('M200 124 C134 124 112 172 116 240 L112 292 L126 280 L130 306 L140 288 L146 300 L150 262 '
                    'L250 262 L256 300 L262 286 L272 306 L276 280 L290 292 L284 240 C288 172 266 124 200 124 Z',
                    fill=h, stroke=OUT, stroke_width=2.5)
    return ''


def hair_front(c: Crew, fc: Face) -> str:
    h, hs = c.hair, c.hair_shade
    o = dict(stroke=OUT, stroke_width=2.5, stroke_linejoin='round')
    if c.id == 'zhou_shenxing':   # 灰色平头，太阳穴后退
        return g([
            path('M124 240 C118 186 130 130 200 127 C270 130 282 186 276 240 L268 238 C266 214 264 200 258 194 '
                 'C252 186 248 178 240 176 C226 182 214 190 200 190 C186 190 172 182 160 176 C152 178 146 188 140 196 '
                 'C134 206 132 220 132 238 Z', fill=h, **o),
            stroke('M150 160 Q172 140 206 138', '#b9bec4', 6, opacity=.5),
            stroke('M136 222 L134 196 M268 222 L266 198', hs, 2.5, opacity=.8),
        ])
    if c.id == 'lu_ye':   # 寸头
        return g([
            path('M126 238 C120 180 136 133 200 131 C264 133 280 180 274 238 L268 236 C266 206 262 192 254 186 '
                 'Q200 174 146 186 C138 192 134 206 132 236 Z', fill=h, **o),
            stroke('M152 158 Q176 142 208 141', '#4a4c53', 5, opacity=.6),
        ])
    if c.id == 'chen_mo':   # 侧分短发，两鬓花白
        return g([
            path('M124 252 C118 204 128 160 156 144 L168 196 C150 204 136 222 132 252 Z', fill='#A2A6AC', **o),
            path('M276 252 C282 204 272 160 244 144 L232 196 C250 204 264 222 268 252 Z', fill='#A2A6AC', **o),
            path('M128 214 C126 150 160 124 206 124 C252 126 280 156 274 216 C264 196 252 186 232 182 '
                 'C208 176 186 186 168 180 C154 188 140 198 128 214 Z', fill=h, **o),
            stroke('M168 180 C166 160 170 140 182 128', '#6d6e74', 2.5),
            stroke('M190 150 Q226 134 258 150', '#6d6e74', 3, opacity=.7),
        ])
    if c.id == 'lin_zhiwan':   # 中分，两侧收向脑后，几缕碎发
        return g([
            path('M200 126 C140 124 116 170 120 250 C122 268 130 280 136 284 C134 240 140 206 160 186 '
                 'C176 172 192 168 200 158 C210 170 232 178 248 190 C264 210 268 240 266 284 '
                 'C272 274 280 252 280 232 C284 168 260 126 200 126 Z', fill=h, **o),
            stroke('M200 160 C196 146 198 134 202 128', hs, 2.5),
            stroke('M146 198 C134 230 130 266 136 304', h, 2.2),
            stroke('M258 206 C268 236 272 268 266 300', h, 2.2),
            stroke('M160 150 Q182 136 206 136', '#4a4a56', 5, opacity=.55),
        ])
    if c.id == 'su_yan':   # 斜刘海
        parts = [
            path('M118 262 C110 170 140 126 200 124 C262 124 292 170 284 262 L274 262 C272 222 266 198 254 184 '
                 'C232 198 198 204 168 198 C150 208 136 228 130 262 Z', fill=h, **o),
            stroke('M168 198 C188 176 220 160 250 150', hs, 3),
            stroke('M158 150 Q184 134 212 134', '#3a3a46', 5, opacity=.6),
        ]
        if 'messy' in fc.extras:
            parts += [stroke('M190 198 C196 214 192 230 200 244', h, 2), stroke('M232 192 C240 206 236 222 244 234', h, 2)]
        return g(parts)
    if c.id == 'a_li':   # 碎刘海 + 绿头巾 + 一片叶子
        return g([
            path('M124 236 C120 180 146 136 200 134 C256 136 282 178 278 236 L270 228 L266 204 L254 214 L246 196 '
                 'L232 210 L222 192 L208 206 L196 190 L184 206 L172 194 L162 212 L150 200 L142 220 L134 214 Z',
                 fill=h, **o),
            path('M120 200 C126 150 166 134 200 134 C236 134 274 150 282 200 L278 214 C268 180 240 166 200 166 '
                 'C160 166 132 180 124 216 Z', fill='#4F8F2C', **o),
            stroke('M128 196 C140 168 170 154 200 154 C232 154 262 166 276 194', '#6fb043', 3, opacity=.8),
            path('M280 196 L306 214 L298 222 L282 210 Z M282 204 L300 236 L290 238 L280 214 Z', fill='#3f7a22', **o),
            g([path('M0 0 C6 -10 18 -12 26 -8 C20 2 8 6 0 0 Z', fill='#7CC242', stroke='#3f7a22', stroke_width=1.5),
               stroke('M2 -1 L22 -8', '#3f7a22', 1.2)], transform='translate(150 214) rotate(-30)'),
        ])
    return ''


def eye(c: Crew, fc: Face, x: float, far: bool, uid: str) -> str:
    w = 27 if far else 30
    side = 1 if far else -1
    y = EYE_Y
    gx, gy = fc.gaze
    if far:
        gx *= .9
    parts: list[str] = []
    if fc.shape == 'closed':
        parts.append(stroke(f'M{f(x - w / 2)} {y} Q{f(x)} {y + 6} {f(x + w / 2)} {y}', FEAT, 3.4))
        if c.female:
            parts.append(stroke(f'M{f(x + side * w / 2)} {y} l{side * 5} 3', FEAT, 2.2))
        return g(parts)
    if fc.shape == 'smile':
        return stroke(f'M{f(x - w / 2)} {y + 3} Q{f(x)} {y - 10} {f(x + w / 2)} {y + 3}', FEAT, 3.6)
    o = fc.open
    top = y - 13 * o
    bot = y + 7 * min(o, 1) * (1 - fc.lower * .55)
    almond = f'M{f(x - w / 2)} {y} Q{f(x)} {f(top)} {f(x + w / 2)} {y} Q{f(x)} {f(bot)} {f(x - w / 2)} {y} Z'
    white = '#F1D9D4' if 'redrim' in fc.extras else '#F4F1EC'
    cid = f'eye{uid}'
    ix, iy = x + gx, y + gy + 1
    parts += [
        el('clipPath', path(almond), id=cid),
        path(almond, fill=white),
        g([el('circle', cx=f(ix), cy=f(iy), r=8.5, fill=c.eye),
           el('circle', cx=f(ix), cy=f(iy), r=4, fill='#0d0a09'),
           el('circle', cx=f(ix - 3), cy=f(iy - 3), r=2.4, fill='#fff'),
           el('circle', cx=f(ix + 3), cy=f(iy + 3), r=1.4, fill='#fff', opacity=.8 if 'glisten' in fc.extras else 0),
           # 上眼睑投影
           path(f'M{f(x - w / 2)} {y} Q{f(x)} {f(top)} {f(x + w / 2)} {y} L{f(x + w / 2)} {f(top - 4)} L{f(x - w / 2)} {f(top - 4)} Z',
                fill='#000', opacity=.0)],
          clip_path=f'url(#{cid})'),
        stroke(f'M{f(x - w / 2 - 2)} {y + 1} Q{f(x)} {f(top - 1.5)} {f(x + w / 2 + 1)} {y - 1}', FEAT, 3.6),
        stroke(f'M{f(x - w / 2 + 3)} {y + 1.5} Q{f(x)} {f(bot + 1)} {f(x + w / 2 - 2)} {y + 1}', c.skin_shade, 2, opacity=.9),
    ]
    if c.female:
        parts.append(stroke(f'M{f(x + side * (w / 2 + 1))} {y - 1} l{side * 6} -4', FEAT, 2.4))
    if fc.lower > .3:
        parts.append(stroke(f'M{f(x - w / 2 + 2)} {y + 7} Q{f(x)} {y + 4} {f(x + w / 2 - 2)} {y + 7}', c.skin_shade, 2, opacity=.8))
    if 'glisten' in fc.extras:
        parts.append(stroke(f'M{f(x - w / 2 + 3)} {f(bot)} Q{f(x)} {f(bot + 2)} {f(x + w / 2 - 3)} {f(bot - 1)}', '#9FD4F0', 2.4))
    return g(parts)


def brow(c: Crew, fc: Face, x: float, far: bool) -> str:
    side = 1 if far else -1
    inner_x = x - side * (11 + fc.knit)
    outer_x = x + side * (16 if far else 18)
    iy, oy = BROW_Y + fc.brow_in, BROW_Y + fc.brow_out - 1
    mx, my = (inner_x + outer_x) / 2, min(iy, oy) - 5
    return stroke(f'M{f(inner_x)} {f(iy)} Q{f(mx)} {f(my)} {f(outer_x)} {f(oy)}', c.brow, c.brow_w)


def mouth(c: Crew, fc: Face) -> str:
    x, y, w = FX, MOUTH_Y, c.mouth_w
    k = fc.curve
    lo = stroke(f'M{f(x - 8)} {y + 8} Q{f(x)} {y + 11} {f(x + 8)} {y + 8}', c.lip, 2.6, opacity=.8)
    m = fc.mouth
    if m == 'pressed':
        return g([stroke(f'M{f(x - w / 2)} {f(y - k * 4)} Q{f(x)} {f(y + k * 9)} {f(x + w / 2)} {f(y - k * 4)}', FEAT, 4.2),
                  stroke(f'M{f(x - w / 2 - 3)} {f(y - k * 4 - 2)} l-2 5 M{f(x + w / 2 + 3)} {f(y - k * 4 - 2)} l2 5', c.skin_shade, 2),
                  lo])
    if m == 'grin':
        d = f'M{f(x - w / 2 - 3)} {y - 4} Q{f(x)} {y + 24} {f(x + w / 2 + 3)} {y - 4} Q{f(x)} {y + 1} {f(x - w / 2 - 3)} {y - 4} Z'
        return g([el('clipPath', path(d), id='mgrin'), path(d, fill='#7A2430'),
                  el('rect', x=f(x - w), y=y - 6, width=w * 2, height=9, fill='#F7F3EE', clip_path='url(#mgrin)'),
                  el('ellipse', cx=f(x), cy=y + 14, rx=10, ry=5, fill='#D2646C', clip_path='url(#mgrin)'),
                  path(d, fill='none', stroke=FEAT, stroke_width=3, stroke_linejoin='round')])
    if m == 'cry':
        d = f'M{f(x - w / 2)} {y + 6} Q{f(x)} {y - 9} {f(x + w / 2)} {y + 6} Q{f(x)} {y + 20} {f(x - w / 2)} {y + 6} Z'
        return g([path(d, fill='#6E1E28', stroke=FEAT, stroke_width=3, stroke_linejoin='round'),
                  el('rect', x=f(x - 9), y=y - 2, width=18, height=4, rx=2, fill='#F2ECE6')])
    if m == 'clench':
        yy = y - k * 2
        return g([el('rect', x=f(x - w / 2 + 2), y=f(yy - 5), width=w - 4, height=11, rx=4.5, fill='#F4EFE8', stroke=FEAT, stroke_width=2.8),
                  stroke(f'M{f(x - w / 2 + 4)} {f(yy + .5)} L{f(x + w / 2 - 4)} {f(yy + .5)}', '#9a8f88', 1.4),
                  stroke(f'M{f(x - w / 2 + 1)} {f(yy + 7)} l-3 4 M{f(x + w / 2 - 1)} {f(yy + 7)} l3 4', c.skin_shade, 2.2)])
    if m == 'wobble':   # 强撑的微笑
        e = y - k * 5
        return g([stroke(f'M{f(x - w / 2)} {f(e)} q5 4 9 2 t9 1 t9 -1 t{f(w - 27)} -3', FEAT, 3), lo])
    if m == 'parted':
        return g([stroke(f'M{f(x - w / 2 + 2)} {y} Q{f(x)} {y - 2} {f(x + w / 2 - 2)} {y}', FEAT, 2.8),
                  el('ellipse', cx=f(x), cy=y + 2.5, rx=f(w * .2), ry=3.4, fill='#5a1e24'), lo])
    if m == 'asym':   # 一侧嘴角微挑
        return g([stroke(f'M{f(x - w / 2)} {y + 1} Q{f(x + 2)} {y + 3} {f(x + w / 2)} {y - 6}', FEAT, 3.2),
                  stroke(f'M{f(x + w / 2 + 2)} {y - 8} l3 3', c.skin_shade, 2), lo])
    if m == 'tongue':
        return g([stroke(f'M{f(x - w / 2)} {y - 1} Q{f(x)} {y + 4} {f(x + w / 2)} {y - 2}', FEAT, 3),
                  path(f'M{f(x + 4)} {y + 1} q4 9 12 4 q-2 -4 -2 -5 Z', fill='#E07C86', stroke=FEAT, stroke_width=2)])
    if m == 'bite':   # 咬下唇
        return g([stroke(f'M{f(x - w / 2)} {y} Q{f(x)} {y - 3} {f(x + w / 2)} {y}', FEAT, 3),
                  el('rect', x=f(x - 7), y=y - 1, width=14, height=5, rx=1.5, fill='#F4EFE8', stroke=FEAT, stroke_width=1.5),
                  stroke(f'M{f(x - 10)} {y + 9} Q{f(x)} {y + 12} {f(x + 10)} {y + 9}', c.lip, 3)])
    # line
    ends = y - k * 5
    return g([stroke(f'M{f(x - w / 2)} {f(ends)} Q{f(x)} {f(y + k * 11)} {f(x + w / 2)} {f(ends)}', FEAT, 3.2), lo])


def glasses(c: Crew, mode: str, fc: Face) -> str:
    if mode not in ('face', 'low'):
        return ''
    dy = 9 if mode == 'low' else 0
    y = EYE_Y + 1 + dy
    rimless = c.id == 'su_yan'
    col = '#C2CAD4' if rimless else '#34343A'
    parts = []
    for x, w in ((EYE_L, 38), (EYE_R, 34)):
        lens = el('rect', x=f(x - w / 2), y=f(y - 13), width=w, height=25, rx=8,
                  fill='#cfe9ff' if 'holo' in fc.extras else '#ffffff', fill_opacity=.35 if 'holo' in fc.extras else .08,
                  stroke=col, stroke_width=1.8 if rimless else 2.2)
        parts.append(lens)
        parts.append(stroke(f'M{f(x - w / 2 + 6)} {f(y + 6)} L{f(x - w / 2 + 16)} {f(y - 8)}', '#ffffff', 2.4, opacity=.45))
        if not rimless:
            parts.append(stroke(f'M{f(x - w / 2)} {f(y - 11)} Q{f(x)} {f(y - 15)} {f(x + w / 2)} {f(y - 11)}', col, 4))
        if 'holo' in fc.extras:
            parts.append(stroke(f'M{f(x - 10)} {f(y - 2)} h12 M{f(x - 6)} {f(y + 3)} h14', '#5EE6FF', 1.6, opacity=.85))
    parts += [stroke(f'M{f(EYE_L + 19)} {f(y - 4)} Q{f(FX - 1)} {f(y - 9)} {f(EYE_R - 17)} {f(y - 4)}', col, 2),
              stroke(f'M{f(EYE_L - 19)} {f(y - 6)} L{CX - HW + 3} {f(y - 10)}', col, 2),
              stroke(f'M{f(EYE_R + 17)} {f(y - 6)} L{CX + HW - 4} {f(y - 10)}', col, 2)]
    if c.id == 'chen_mo':   # 眼镜绳挂在镜腿上
        parts += [stroke(f'M{CX - HW + 3} {f(y - 10)} C{CX - HW - 6} 330 {CX - 50} 380 {CX - 30} 404', '#5c4a3a', 1.6),
                  stroke(f'M{CX + HW - 4} {f(y - 10)} C{CX + HW + 4} 330 {CX + 50} 380 {CX + 30} 404', '#5c4a3a', 1.6)]
    return g(parts)


def head(c: Crew, fc: Face, uid: str) -> str:
    fp = face_path(c)
    parts = [
        el('clipPath', path(fp), id='faceClip'),
        # 耳
        el('ellipse', cx=CX - HW + 1, cy=262, rx=11, ry=21, fill=c.skin, stroke=SKIN_LINE, stroke_width=2.2),
        el('ellipse', cx=CX + HW - 1, cy=262, rx=9, ry=20, fill=c.skin_shade, stroke=SKIN_LINE, stroke_width=2.2),
        stroke(f'M{CX - HW - 3} 252 Q{CX - HW + 4} 262 {CX - HW - 1} 274', c.skin_shade, 2.4),
        path(fp, fill=c.skin),
        g([el('ellipse', cx=CX + HW + 14, cy=252, rx=44, ry=150, fill=c.skin_shade, opacity=.7, filter='url(#soft)'),
           el('ellipse', cx=CX, cy=CHIN + 18, rx=90, ry=24, fill=c.skin_shade, opacity=.35, filter='url(#soft)'),
           el('ellipse', cx=FX - 42, cy=292, rx=16, ry=9, fill='#E58C84', opacity=.14),
           el('ellipse', cx=FX + 40, cy=292, rx=13, ry=8, fill='#E58C84', opacity=.12)],
          clip_path='url(#faceClip)'),
        path(fp, fill='none', stroke='url(#rim)', stroke_width=7, clip_path='url(#faceClip)'),
        path(fp, fill='none', stroke=SKIN_LINE, stroke_width=2.6),
    ]
    if 'pale' in fc.extras:
        parts.append(path(fp, fill='#ffffff', opacity=.16))
    # 角色特征
    if c.id == 'zhou_shenxing':
        stub = [el('circle', cx=f(FX + dx), cy=f(dy), r=1.1, fill='#4d4743', opacity=.45)
                for dx in range(-50, 52, 7) for dy in range(300, 340, 6)
                if ((dx / 54) ** 2 + ((dy - 330) / 34) ** 2) < 1 and not (abs(dx) < 22 and 306 < dy < 322) and (dx * 7 + dy) % 3]
        parts += [g([el('ellipse', cx=FX, cy=328, rx=62, ry=30, fill='#5d5753', opacity=.1, filter='url(#soft)'), *stub],
                    clip_path='url(#faceClip)'),
                  stroke(f'M{CX - 30} 208 Q{CX} 202 {CX + 34} 208 M{CX - 22} 217 Q{CX + 2} 212 {CX + 26} 217', c.skin_shade, 2.2, opacity=.75),
                  stroke(f'M{FX - 22} 288 Q{FX - 32} 304 {FX - 26} 324 M{FX + 22} 288 Q{FX + 32} 304 {FX + 27} 324', c.skin_shade, 2.6),
                  stroke(f'M{EYE_L - 18} 262 l-6 3 M{EYE_L - 18} 256 l-6 -2 M{EYE_R + 16} 262 l5 3', c.skin_shade, 1.8)]
    elif c.id == 'chen_mo':
        parts.append(stroke(f'M{FX - 20} 290 Q{FX - 28} 304 {FX - 24} 320 M{FX + 20} 290 Q{FX + 28} 304 {FX + 24} 320', c.skin_shade, 2, opacity=.7))
    elif c.id == 'lu_ye':
        parts.append(stroke(f'M{CX - 60} 300 Q{CX - 50} 326 {CX - 28} 334', c.skin_shade, 2, opacity=.6))
    elif c.id == 'a_li':
        for i, (dx, dy) in enumerate(((-46, 284), (-38, 290), (-52, 292), (-30, 282), (36, 284), (44, 290), (30, 290), (50, 284), (-8, 276), (10, 276))):
            parts.append(el('circle', cx=FX + dx, cy=dy, r=1.8 if i % 2 else 1.4, fill='#8E4E30', opacity=.55))
    if 'smudge' in fc.extras or c.id == 'a_li':
        parts.append(g([el('ellipse', cx=FX + 46, cy=300, rx=11, ry=5, fill='#6B4E33', opacity=.3, transform=f'rotate(-15 {FX + 46} 300)')],
                       clip_path='url(#faceClip)'))
    if 'smudge' in fc.extras:
        parts.append(el('ellipse', cx=FX - 50, cy=280, rx=9, ry=4, fill='#6B4E33', opacity=.32))
    if 'blush' in fc.extras or 'flush' in fc.extras:
        op = .45 if 'flush' in fc.extras else .32
        parts += [el('ellipse', cx=FX - 44, cy=292, rx=15, ry=8, fill='#E8686E', opacity=op),
                  el('ellipse', cx=FX + 42, cy=292, rx=13, ry=7, fill='#E8686E', opacity=op)]
    # 鼻
    parts += [stroke(f'M{FX + 3} 266 Q{FX + 10} 284 {FX + 8} 291 Q{FX + 2} 296 {FX - 6} 292', c.skin_shade, 2.8),
              el('ellipse', cx=FX - 4, cy=291, rx=3, ry=1.8, fill=SKIN_LINE, opacity=.5)]
    if 'circles' in fc.extras:
        for x in (EYE_L, EYE_R):
            parts.append(stroke(f'M{x - 12} {EYE_Y + 10} Q{x} {EYE_Y + 18} {x + 13} {EYE_Y + 9}', '#6B4A5A', 3.2, opacity=.38))
    if fc.pose != 'pinch':
        parts.append(mouth(c, fc))
    parts += [eye(c, fc, EYE_L, False, uid + 'l'), eye(c, fc, EYE_R, True, uid + 'r')]
    if 'redrim' in fc.extras and fc.shape == 'open':
        for x in (EYE_L, EYE_R):
            parts.append(stroke(f'M{x - 14} {EYE_Y + 3} Q{x} {EYE_Y + 13} {x + 14} {EYE_Y + 2}', '#D2555A', 2.4, opacity=.55))
    parts += [brow(c, fc, EYE_L, False), brow(c, fc, EYE_R, True)]
    if 'frown' in fc.extras:
        parts.append(stroke(f'M{FX - 5} {BROW_Y + 4} l1 10 M{FX + 4} {BROW_Y + 4} l-1 10', c.skin_shade, 2, opacity=.8))
    if c.id == 'lu_ye':   # 左眉旧疤
        sx = EYE_R + 4
        parts += [stroke(f'M{sx - 3} {BROW_Y - 12 + fc.brow_out} L{sx + 5} {BROW_Y + 14}', c.skin, 4),
                  stroke(f'M{sx - 3} {BROW_Y - 12 + fc.brow_out} L{sx + 5} {BROW_Y + 14}', '#E7C3A4', 2.2)]
    parts.append(hair_front(c, fc))
    gm = fc.glasses if fc.glasses is not None else c.glasses
    parts.append(glasses(c, gm, fc))
    if c.id == 'chen_mo':   # 耳后的铅笔
        parts += [stroke(f'M{CX + HW - 22} 212 L{CX + HW + 12} 250', '#E9B949', 7),
                  stroke(f'M{CX + HW - 22} 212 l-4 -5', '#E59AA0', 7),
                  stroke(f'M{CX + HW + 12} 250 l4 5', '#3a3a3a', 3)]
    if 'sweat' in fc.extras:
        for x, y in ((CX + 60, 214), (CX + 66, 240)):
            parts.append(path(f'M{x} {y} q6 9 0 13 q-6 -4 0 -13 Z', fill='#CDEBFA', stroke='#7FB6D6', stroke_width=1.4))
    if 'tears' in fc.extras:
        for x in (EYE_L + 2, EYE_R):
            parts += [stroke(f'M{x} {EYE_Y + 8} C{x - 2} {EYE_Y + 24} {x + 2} {EYE_Y + 36} {x - 1} {EYE_Y + 52}', '#A9DCF5', 4, opacity=.85),
                      path(f'M{x - 1} {EYE_Y + 50} q5 8 0 11 q-5 -3 0 -11 Z', fill='#CDEBFA', stroke='#7FB6D6', stroke_width=1.2)]
    tf = []
    if fc.head_dy:
        tf.append(f'translate(0 {f(fc.head_dy)})')
    if fc.head_rot:
        tf.append(f'rotate({f(fc.head_rot)} {CX} {CHIN})')
    return g(parts, transform=' '.join(tf) or None)


# ---------- 身体 ----------
def torso_path(c: Crew) -> str:
    s = c.shoulder
    return (f'M{CX - s - 12} 660 C{CX - s - 8} 520 {CX - s} 452 {CX - s + 40} 426 '
            f'C{CX - s + 70} 408 {CX - 64} 402 {CX - 50} 398 Q{CX} 446 {CX + 50} 398 '
            f'C{CX + 64} 402 {CX + s - 70} 408 {CX + s - 40} 426 C{CX + s} 452 {CX + s + 8} 520 {CX + s + 12} 660 Z')


def badge(x: float, y: float) -> str:
    return g([el('circle', cx=x, cy=y, r=13, fill=RED, stroke=RED_DARK, stroke_width=2),
              path(f'M{x - 8} {y + 2} L{x + 8} {y + 2} L{x + 4} {y + 7} L{x - 4} {y + 7} Z', fill='#F6D9A0'),
              path(f'M{x - 1} {y + 1} L{x - 1} {y - 8} L{x + 6} {y + 1} Z', fill='#F6D9A0')])


def key(x: float, y: float) -> str:
    m = '#B9C0C6'
    return g([el('circle', cx=x, cy=y, r=9, fill='none', stroke=m, stroke_width=5),
              el('circle', cx=x, cy=y, r=9, fill='none', stroke='#6f777f', stroke_width=1.2),
              el('rect', x=x - 3, y=y + 8, width=6, height=34, rx=2, fill=m, stroke='#6f777f', stroke_width=1.2),
              el('rect', x=x + 2, y=y + 30, width=8, height=4, fill=m, stroke='#6f777f', stroke_width=1),
              el('rect', x=x + 2, y=y + 37, width=6, height=4, fill=m, stroke='#6f777f', stroke_width=1)])


def body(c: Crew, fc: Face) -> str:
    s = c.shoulder
    tp = torso_path(c)
    nk = c.neck
    dy = fc.head_dy
    neck = f'M{CX - nk} {300 + dy} L{CX - nk - 4} 430 L{CX + nk + 4} 430 L{CX + nk} {300 + dy} Z'
    parts = [
        # 颈（下巴投影只落在颈上）
        el('clipPath', path(neck), id='neckClip'),
        path(neck, fill=c.skin),
        g([el('ellipse', cx=CX + 6, cy=CHIN + 4 + dy, rx=nk + 14, ry=26, fill=c.skin_shade, opacity=.9, filter='url(#soft)'),
           el('rect', x=CX + nk - 12, y=300 + dy, width=20, height=140, fill=c.skin_shade, opacity=.6, filter='url(#soft)')],
          clip_path='url(#neckClip)'),
        path(neck, fill='none', stroke=SKIN_LINE, stroke_width=2.4),
        el('clipPath', path(tp), id='torsoClip'),
        path(tp, fill=SUIT),
        path(tp, fill='url(#suitShade)'),
        path(tp, fill='none', stroke='url(#rim)', stroke_width=8, clip_path='url(#torsoClip)'),
        path(tp, fill='none', stroke=SUIT_LINE, stroke_width=2.6),
        # 手臂分界、肩缝滚边、领口
        stroke(f'M{CX - s + 30} 470 Q{CX - s + 38} 540 {CX - s + 36} 660', SUIT_LINE, 2, opacity=.7),
        stroke(f'M{CX + s - 30} 470 Q{CX + s - 38} 540 {CX + s - 36} 660', SUIT_LINE, 2, opacity=.7),
        stroke(f'M{CX - 54} 402 Q{CX - s + 50} 418 {CX - s + 30} 472', RED, 3),
        stroke(f'M{CX + 54} 402 Q{CX + s - 50} 418 {CX + s - 30} 472', RED, 3),
        stroke(f'M{CX - 50} 398 Q{CX} 446 {CX + 50} 398', RED, 7),
        stroke(f'M{CX} 446 L{CX} 660', '#b9bdba', 2),
    ]
    if c.id == 'lu_ye':   # 拉链拉到顶的高领
        parts += [path(f'M{CX - nk - 4} 346 L{CX + nk + 4} 346 L{CX + nk + 14} 404 Q{CX} 420 {CX - nk - 14} 404 Z',
                       fill=SUIT, stroke=SUIT_LINE, stroke_width=2.4),
                  path(f'M{CX + 8} 348 L{CX + nk + 4} 348 L{CX + nk + 14} 404 L{CX + 10} 412 Z', fill=SUIT_SHADE, opacity=.6),
                  stroke(f'M{CX - nk - 4} 349 L{CX + nk + 4} 349', RED, 5),
                  stroke(f'M{CX} 352 L{CX} 660', '#9aa0a6', 3),
                  el('rect', x=CX - 4, y=354, width=8, height=12, rx=2, fill='#9aa0a6')]
    if c.id == 'lin_zhiwan':   # 白大褂
        coat = '#F9FBFC'
        for sg in (-1, 1):
            parts.append(path(f'M{CX + sg * (s + 16)} 660 C{CX + sg * (s + 12)} 520 {CX + sg * (s + 4)} 450 {CX + sg * (s - 38)} 424 '
                              f'C{CX + sg * (s - 68)} 406 {CX + sg * 72} 398 {CX + sg * 50} 392 L{CX + sg * 34} 470 L{CX + sg * 14} 660 Z',
                              fill=coat, stroke=SUIT_LINE, stroke_width=2.4))
            parts.append(stroke(f'M{CX + sg * 50} 394 L{CX + sg * 34} 470 L{CX + sg * 66} 444', SUIT_LINE, 2))
        parts.append(path(f'M{CX + 14} 660 L{CX + 34} 470 L{CX + 50} 392 C{CX + 72} 398 {CX + s - 68} 406 {CX + s - 38} 424 '
                          f'C{CX + s + 4} 450 {CX + s + 12} 520 {CX + s + 16} 660 Z', fill='url(#suitShade)'))
    # 臂章（右臂 = 画面左）与徽章（左胸 = 画面右）
    parts.append(path(f'M{CX - s - 5} 482 Q{CX - s + 14} 472 {CX - s + 33} 476 L{CX - s + 36} 508 Q{CX - s + 14} 504 {CX - s - 7} 514 Z',
                      fill=c.patch, stroke=OUT, stroke_width=2))
    parts.append(badge(CX + 58 if c.id == 'lin_zhiwan' else CX + s * .44, 468))
    # 随身物
    if c.id == 'lin_zhiwan' and fc.pose != 'token':
        parts += [stroke(f'M{CX - 46} 400 C{CX - 64} 440 {CX - 58} 492 {CX - 46} 522', '#4A5560', 4.5),
                  stroke(f'M{CX + 46} 400 C{CX + 64} 440 {CX + 60} 482 {CX + 54} 504', '#4A5560', 4.5),
                  el('circle', cx=CX + 54, cy=514, r=11, fill='#C9CED3', stroke='#6f777f', stroke_width=2),
                  el('circle', cx=CX + 54, cy=514, r=5, fill='#9aa2a9'),
                  stroke(f'M{CX - 46} 522 l-6 10 M{CX - 46} 522 l6 10', '#6f777f', 3)]
    if c.id == 'lu_ye' and fc.pose != 'key':
        parts += [stroke(f'M{CX - 30} 352 L{CX} 462 L{CX + 30} 352', '#9AA3AB', 2.6, stroke_dasharray='4 2'), key(CX, 470)]
    if c.id == 'chen_mo':
        parts.append(stroke(f'M{CX - s + 46} 418 L{CX + s - 20} 660', '#7A5232', 13))
        parts.append(stroke(f'M{CX - s + 46} 418 L{CX + s - 20} 660', '#5a3a22', 1.5, opacity=.8))
        gm = fc.glasses if fc.glasses is not None else c.glasses
        if gm == 'hang' and fc.pose != 'ledger':
            parts += [stroke(f'M{CX - 32} 404 Q{CX - 10} 470 {CX + 22} 480', '#5c4a3a', 1.6),
                      stroke(f'M{CX + 34} 404 Q{CX + 50} 450 {CX + 46} 478', '#5c4a3a', 1.6),
                      el('rect', x=CX + 14, y=474, width=22, height=15, rx=5, fill='#fff', fill_opacity=.25, stroke='#34343A', stroke_width=2.2),
                      el('rect', x=CX + 38, y=470, width=20, height=15, rx=5, fill='#fff', fill_opacity=.25, stroke='#34343A', stroke_width=2.2)]
    if c.id == 'su_yan':
        px = CX - s * .5
        parts += [el('rect', x=px - 12, y=446, width=20, height=14, fill='#2B3550', stroke=OUT, stroke_width=1.5),
                  el('rect', x=px - 20, y=454, width=40, height=30, rx=3, fill=SUIT, stroke=SUIT_LINE, stroke_width=2),
                  stroke(f'M{px - 20} 462 L{px + 20} 462', SUIT_LINE, 1.5)]
    if c.id == 'zhou_shenxing':
        parts += [el('ellipse', cx=CX - 90, cy=520, rx=14, ry=6, fill='#4b443d', opacity=.25, transform=f'rotate(-20 {CX - 90} 520)'),
                  el('ellipse', cx=CX + 40, cy=560, rx=10, ry=5, fill='#4b443d', opacity=.2)]
    return g(parts)


# ---------- 手与姿态 ----------
def sleeve(c: Crew, bx: float, wx: float, wy: float, width: float = 50) -> str:
    by = 680
    dx, dy = wx - bx, wy - by
    L = math.hypot(dx, dy)
    ux, uy = dx / L, dy / L
    nx, ny = -uy * width / 2, ux * width / 2
    k = .78
    pts = [(bx + nx, by + ny), (wx + nx * k, wy + ny * k), (wx - nx * k, wy - ny * k), (bx - nx, by - ny)]
    d = 'M' + ' L'.join(f'{f(x)} {f(y)}' for x, y in pts) + ' Z'
    if c.forearm_skin:   # 卷起的袖子，前臂露在外面
        rx, ry = wx - ux * L * .72, wy - uy * L * .72
        return g([path(d, fill=c.skin, stroke=SKIN_LINE, stroke_width=2.4),
                  stroke(f'M{f(wx - ux * 40 + nx * .5)} {f(wy - uy * 40 + ny * .5)} l{f(-ux * 30)} {f(-uy * 30)}', c.skin_shade, 5, opacity=.6),
                  stroke(f'M{f(rx + nx * 1.05)} {f(ry + ny * 1.05)} L{f(rx - nx * 1.05)} {f(ry - ny * 1.05)}', SUIT, 30),
                  stroke(f'M{f(rx + nx * 1.05)} {f(ry + ny * 1.05)} L{f(rx - nx * 1.05)} {f(ry - ny * 1.05)}', RED, 3, transform=f'translate({f(ux * 14)} {f(uy * 14)})')])
    cx_, cy_ = wx - ux * 10, wy - uy * 10
    fill = '#F9FBFC' if c.id == 'lin_zhiwan' else SUIT
    return g([path(d, fill=fill, stroke=SUIT_LINE, stroke_width=2.4),
              stroke(f'M{f(cx_ + nx * k)} {f(cy_ + ny * k)} L{f(cx_ - nx * k)} {f(cy_ - ny * k)}', RED, 4)])


def fist(c: Crew, x: float, y: float, rot: float = 0, s: float = 1.0, extra: str = '') -> str:
    return g([el('rect', x=-24, y=-20, width=48, height=40, rx=15, fill=c.skin, stroke=SKIN_LINE, stroke_width=2.4),
              path('M10 -20 L24 -6 L24 8 Q20 20 8 20 Z', fill=c.skin_shade, opacity=.5),
              stroke('M-12 -20 L-12 -7 M0 -20 L0 -6 M12 -20 L12 -7', c.skin_shade, 2.2),
              # 拇指压在握拳正面
              el('rect', x=-22, y=-1, width=32, height=13, rx=6.5, fill=c.skin, stroke=SKIN_LINE, stroke_width=2.2, transform='rotate(-8)'),
              extra],
             transform=f'translate({f(x)} {f(y)}) rotate({f(rot)}) scale({f(s)})')


def pinch_hand(c: Crew, x: float, y: float, rot: float = 0, ink: bool = False) -> str:
    """食指与拇指向上伸出的手（捏东西）。"""
    return g([el('rect', x=2, y=-52, width=12, height=40, rx=6, fill=c.skin, stroke=SKIN_LINE, stroke_width=2.2),
              el('rect', x=-16, y=-44, width=12, height=30, rx=6, fill=c.skin, stroke=SKIN_LINE, stroke_width=2.2, transform='rotate(-14 -10 -14)'),
              el('rect', x=-24, y=-20, width=48, height=40, rx=15, fill=c.skin, stroke=SKIN_LINE, stroke_width=2.4),
              stroke('M0 -20 L0 -8 M12 -20 L12 -8', c.skin_shade, 2.2),
              path('M10 -20 L24 -6 L24 8 Q20 20 8 20 Z', fill=c.skin_shade, opacity=.5),
              el('ellipse', cx=8, cy=-40, rx=4, ry=3, fill='#2a3550', opacity=.55) if ink else ''],
             transform=f'translate({f(x)} {f(y)}) rotate({f(rot)})')


def wrench(x: float, y: float, rot: float, L: float = 190) -> str:
    m, md, ml = '#80878E', '#4f555b', '#B4BBC1'
    return g([el('rect', x=0, y=-9, width=L, height=18, rx=7, fill=m, stroke=md, stroke_width=2.2),
              stroke(f'M8 -4 L{L - 14} -4', ml, 3, opacity=.8),
              el('rect', x=16, y=-10, width=70, height=20, rx=7, fill='#5E6368', stroke=md, stroke_width=2),
              stroke('M26 -6 l10 10 M44 -7 l8 12 M62 -6 l10 10', '#8a9096', 1.6),
              path(f'M{L - 12} -18 L{L + 22} -22 L{L + 26} -9 L{L + 8} -7 L{L + 8} 7 L{L + 26} 9 L{L + 22} 22 L{L - 12} 18 Z',
                   fill=m, stroke=md, stroke_width=2.2),
              el('circle', cx=0, cy=0, r=13, fill=m, stroke=md, stroke_width=2.2),
              el('circle', cx=0, cy=0, r=5, fill=md)],
             transform=f'translate({f(x)} {f(y)}) rotate({f(rot)})')


def glasses_small(x: float, y: float, rot: float, rimless: bool) -> str:
    col = '#C2CAD4' if rimless else '#34343A'
    return g([el('rect', x=-30, y=-10, width=26, height=19, rx=6, fill='#fff', fill_opacity=.2, stroke=col, stroke_width=2),
              el('rect', x=4, y=-10, width=26, height=19, rx=6, fill='#fff', fill_opacity=.2, stroke=col, stroke_width=2),
              stroke('M-4 -4 Q0 -8 4 -4', col, 2), stroke('M30 -6 l16 8 M-30 -6 l-14 10', col, 2)],
             transform=f'translate({f(x)} {f(y)}) rotate({f(rot)})')


def pose_layer(c: Crew, fc: Face) -> str:
    p = fc.pose
    if p is None:
        return ''
    if p == 'fist':   # 老周：攥紧的拳
        return g([sleeve(c, 330, 314, 548, 54), fist(c, 314, 538, -8, 1.1)])
    if p == 'hand_chest':   # 林知晚：手按在胸口
        return g([sleeve(c, 300, 236, 500, 46), fist(c, 232, 486, -30, .95)])
    if p == 'pinch':   # 陈默：捏鼻梁
        return g([sleeve(c, 330, FX + 24, 330, 50), pinch_hand(c, FX + 18, 318, -8)])
    if p == 'glasses_off':   # 苏砚：摘下的眼镜在手里
        return g([sleeve(c, 70, 112, 540, 46), pinch_hand(c, 112, 530, 6), glasses_small(120, 470, 12, True)])
    if p == 'ledger':   # 陈默：合上的账本抵在胸前
        return g([g([el('rect', x=-62, y=-78, width=124, height=156, rx=6, fill='#5A3B28', stroke=OUT, stroke_width=2.4),
                     el('rect', x=56, y=-74, width=8, height=148, fill='#E9DFC6', stroke=OUT, stroke_width=1.5),
                     stroke('M-50 -60 L44 -60', '#7a5640', 3), el('rect', x=-30, y=-40, width=60, height=20, rx=3, fill='#7a5640')],
                    transform=f'translate({CX + 4} 526) rotate(-6)'),
                  sleeve(c, 110, 146, 540, 46), fist(c, 146, 528, 70, .95),
                  sleeve(c, 300, 266, 526, 46), fist(c, 266, 514, -70, .95)])
    if p == 'key':   # 陆野：攥着钥匙按在胸口
        chain = stroke(f'M{CX - 30} 352 L{CX + 6} 452 M{CX + 30} 352 L{CX + 12} 452', '#9AA3AB', 2.6, stroke_dasharray='4 2')
        tail = g([el('rect', x=CX + 6, y=484, width=6, height=30, rx=2, fill='#B9C0C6', stroke='#6f777f', stroke_width=1.2),
                  el('rect', x=CX + 11, y=504, width=8, height=4, fill='#B9C0C6', stroke='#6f777f', stroke_width=1)])
        return g([chain, tail, sleeve(c, 110, 196, 488, 54), fist(c, CX + 8, 470, -40, 1.12)])
    if p == 'token':
        if c.id == 'zhou_shenxing':   # 旧合金扳手
            return g([wrench(118, 590, -48, 200), sleeve(c, 110, 162, 560, 54), fist(c, 166, 548, -48, 1.05),
                      sleeve(c, 320, 232, 492, 54), fist(c, 226, 482, -48, 1.05)])
        if c.id == 'lin_zhiwan':   # 掌心里的旧听诊器
            return g([stroke(f'M{CX + 46} 400 C{CX + 70} 440 {CX + 40} 470 {CX + 10} 486', '#4A5560', 4.5),
                      stroke(f'M{CX - 46} 400 C{CX - 64} 440 {CX - 58} 492 {CX - 46} 522', '#4A5560', 4.5),
                      sleeve(c, 300, 236, 516, 46),
                      path('M176 500 C178 520 236 528 248 506 L246 492 C226 500 196 500 178 490 Z', fill=c.skin, stroke=SKIN_LINE, stroke_width=2.4),
                      el('circle', cx=206, cy=492, r=17, fill='#C9CED3', stroke='#6f777f', stroke_width=2.2),
                      el('circle', cx=206, cy=492, r=9, fill='#E3E7EA', stroke='#9aa2a9', stroke_width=1.5),
                      stroke('M200 486 l6 -3', '#ffffff', 2, opacity=.7),
                      path('M172 492 C168 500 170 508 178 510 L184 498 Z', fill=c.skin, stroke=SKIN_LINE, stroke_width=2)])
        if c.id == 'su_yan':   # 两指夹着的旧数据卡
            return g([sleeve(c, 330, 264, 494, 46), pinch_hand(c, 264, 480, -6, ink=True),
                      g([el('rect', x=-22, y=-14, width=44, height=28, rx=3, fill='#2B3550', stroke=OUT, stroke_width=2),
                         el('rect', x=-16, y=-6, width=12, height=10, rx=1.5, fill='#D9B35A'),
                         stroke('M2 -6 h14 M2 0 h10', '#7f8fb8', 2), path('M14 14 L22 6 L22 14 Z', fill='#1a2034')],
                        transform='translate(266 420) rotate(-18)')])
        if c.id == 'a_li':   # 举到光下的稻种玻璃瓶
            return g([el('circle', cx=296, cy=300, r=46, fill='url(#warmGlow)'),
                      sleeve(c, 360, 300, 392, 48), fist(c, 298, 376, -10, .95),
                      el('rect', x=286, y=296, width=22, height=60, rx=7, fill='#E8F6FF', fill_opacity=.6, stroke='#8DB9CF', stroke_width=2),
                      el('rect', x=288, y=286, width=18, height=12, rx=3, fill='#B88A5A', stroke='#7a5a38', stroke_width=1.5),
                      el('ellipse', cx=297, cy=330, rx=3.5, ry=6, fill='#E9D9A6', stroke='#b39a5a', stroke_width=1, transform='rotate(20 297 330)'),
                      stroke('M291 304 L291 346', '#ffffff', 2.4, opacity=.7)])
        if c.id == 'chen_mo':   # 手写纸账本，用铅笔划掉一行
            book = g([path('M106 530 L200 548 L200 640 L98 640 Z', fill='#F1E6CC', stroke=OUT, stroke_width=2.2),
                      path('M200 548 L296 530 L304 640 L200 640 Z', fill='#EADDC0', stroke=OUT, stroke_width=2.2),
                      stroke('M116 556 L190 568 M114 572 L190 584 M112 588 L190 600 M210 568 L286 554 M210 584 L288 570 M210 600 L290 586',
                             '#9b8f7a', 1.6),
                      stroke('M214 582 L286 568', '#3a3a3a', 2.4)])
            pencil = g([el('rect', x=-4, y=-44, width=8, height=56, rx=2, fill='#E9B949', stroke=OUT, stroke_width=1.5),
                        path('M-4 12 L4 12 L0 22 Z', fill='#3a3a3a')], transform='translate(262 552) rotate(-140)')
            return g([book, sleeve(c, 70, 110, 576, 46), fist(c, 112, 566, 80, .9),
                      pencil, sleeve(c, 340, 276, 586, 46), pinch_hand(c, 272, 572, -60)])
        if c.id == 'lu_ye':
            return ''
    return ''


# ---------- 组装 ----------
DEFS = (
    '<defs>'
    '<filter id="soft" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="7"/></filter>'
    '<linearGradient id="rim" x1="0" y1="0" x2="1" y2="0">'
    '<stop offset="0.62" stop-color="#cfe7ff" stop-opacity="0"/><stop offset="1" stop-color="#cfe7ff" stop-opacity="0.85"/></linearGradient>'
    '<linearGradient id="suitShade" x1="0" y1="0" x2="1" y2="0">'
    f'<stop offset="0.5" stop-color="{SUIT_SHADE}" stop-opacity="0"/><stop offset="0.9" stop-color="{SUIT_SHADE}" stop-opacity="0.85"/></linearGradient>'
    '<radialGradient id="warmGlow"><stop offset="0" stop-color="#FFE7A8" stop-opacity="0.9"/>'
    '<stop offset="1" stop-color="#FFE7A8" stop-opacity="0"/></radialGradient>'
    '<linearGradient id="fade" x1="0" y1="0" x2="0" y2="1">'
    '<stop offset="0.86" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>'
    f'<mask id="bottomFade" maskUnits="userSpaceOnUse" x="0" y="0" width="{W}" height="{H}">'
    f'<rect width="{W}" height="{H}" fill="url(#fade)"/></mask>'
    '</defs>'
)


def build_svg(c: Crew, expr: str) -> str:
    fc = face_for(c, expr)
    back = hair_back(c)
    if back and (fc.head_dy or fc.head_rot):
        tf = (f'translate(0 {f(fc.head_dy)}) ' if fc.head_dy else '') + (f'rotate({f(fc.head_rot)} {CX} {CHIN})' if fc.head_rot else '')
        back = g([back], transform=tf)
    up = f'translate(0 {-NECK_LIFT})'   # 肩线上提，缩短脖子
    content = g([back, g([body(c, fc)], transform=up), head(c, fc, expr[:2]), g([pose_layer(c, fc)], transform=up)],
                mask='url(#bottomFade)')
    title = f'{c.name} · {EXPR_ZH[expr]}'
    vx, vy, vw, vh = VIEW
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{vw}" height="{vh}" viewBox="{vx} {vy} {vw} {vh}">'
            f'<title>{title}</title>{DEFS}{content}</svg>\n')


def find_inkscape() -> str:
    exe = shutil.which('inkscape')
    if not exe:
        sys.exit('找不到 inkscape，请安装 Inkscape 1.x 并加入 PATH，或用 --svg-only 只生成 SVG')
    return exe


def export_png(ink: str, svg: Path, png: Path, w: int, h: int) -> None:
    cmd = [ink, str(svg), '--export-type=png', f'--export-filename={png}', f'--export-width={w}', f'--export-height={h}']
    for attempt in range(3):   # Inkscape 偶尔卡住不退出：限时并重试
        try:
            subprocess.run(cmd, check=True, capture_output=True, timeout=90)
            return
        except subprocess.TimeoutExpired:
            print(f'  {svg.name} 导出超时，重试 {attempt + 1}/3', flush=True)
    raise RuntimeError(f'Inkscape 导出失败：{svg}')


def build_sheet(ink: str, crews: list[Crew]) -> None:
    cw, ch, pad, top = 200, 300, 16, 40
    sw = 120 + len(EXPRS) * (cw + pad)
    sh = top + len(crews) * (ch + pad) + pad
    cells = [f'<rect width="{sw}" height="{sh}" fill="#3b4250"/>']
    for j, e in enumerate(EXPRS):
        cells.append(el('text', f'{EXPR_ZH[e]} · {e}', x=120 + j * (cw + pad) + cw / 2, y=28, fill='#e5e7eb',
                        font_size=18, text_anchor='middle', font_family='Microsoft YaHei, sans-serif'))
    for i, c in enumerate(crews):
        y = top + i * (ch + pad)
        cells.append(el('text', c.name, x=60, y=y + ch / 2, fill='#fff', font_size=22, text_anchor='middle',
                        font_family='Microsoft YaHei, sans-serif'))
        for j, e in enumerate(EXPRS):
            x = 120 + j * (cw + pad)
            cells.append(el('rect', x=x, y=y, width=cw, height=ch, fill='#BFC3C9'))
            href = (PNG_DIR / f'{c.id}_{e}.png').as_uri()
            cells.append(el('image', href=href, x=x, y=y, width=cw, height=ch))
    SHEET_SVG.parent.mkdir(parents=True, exist_ok=True)
    SHEET_SVG.write_text(f'<svg xmlns="http://www.w3.org/2000/svg" width="{sw}" height="{sh}">{"".join(cells)}</svg>', encoding='utf-8')
    export_png(ink, SHEET_SVG, SHEET_PNG, sw, sh)
    SHEET_SVG.unlink()


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--only', nargs='*', help='只生成这些角色 id')
    ap.add_argument('--svg-only', action='store_true', help='只写 SVG，不导出 PNG')
    ap.add_argument('--no-sheet', action='store_true', help='不生成总览图')
    args = ap.parse_args()
    crews = [CREW_BY_ID[i] for i in args.only] if args.only else CREW
    SVG_DIR.mkdir(parents=True, exist_ok=True)
    ink = None if args.svg_only else find_inkscape()
    if ink:
        PNG_DIR.mkdir(parents=True, exist_ok=True)
    for c in crews:
        for e in EXPRS:
            svg = SVG_DIR / f'{c.id}_{e}.svg'
            svg.write_text(build_svg(c, e), encoding='utf-8')
            if ink:
                export_png(ink, svg, PNG_DIR / f'{c.id}_{e}.png', 1024, 1536)
        print(f'{c.id}: {len(EXPRS)} 张')
    if ink and not args.no_sheet:
        build_sheet(ink, CREW)
        print(f'sheet: {SHEET_PNG.relative_to(ROOT)}')


if __name__ == '__main__':
    main()
