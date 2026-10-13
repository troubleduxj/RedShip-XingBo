# -*- coding: utf-8 -*-
"""船员参数表：6 人体型 / 配色 / 信物、共享骨架、动画片段表、渲染设置（p4-plan §3.2）。

坐标（Blender，Z 向上）：角色面向 -Y，角色左手在 +X（.L 骨在 +X）。
导出 glTF（export_yup）后 (x, y, z)_gl = (x, z, -y)_blender，所以角色面向 glTF +Z。
所有长度单位 m，按 1.75 m 基准身高建模；各人身高由前端整体等比缩放（系数 = height / BASE_H）。
"""
import math

BASE_H = 1.75          # 骨架基准身高
SEAT_H = 0.45          # sit_idle 臀部（坐面）高度
BED_H = 0.56           # sleep 床面高度
CONSOLE_H = 0.95       # console_operate 台面高度
FPS = 30
TRI_RANGE = (3000, 5000)   # 单人三角面区间（verify 越界即失败）
MAX_GLB_BYTES = 3_000_000
SMOOTH_ANGLE = 35.0        # Smooth by Angle 阈值（度）
SEED = 20240613            # 程序化扰动（乱发）的固定随机种子，保证可重复

# ---- 全局配色（sRGB hex）----
WORK = "#D9DBD6"       # 灰白工装
RED = "#C8102E"        # 誓约红滚边 / 徽章
BOOT = "#2B2D31"       # 靴子
COLORS = {
    "work": WORK, "red": RED, "boot": BOOT,
    "sole": "#1C1D20", "belt": "#3A3D42", "gold": "#D4A94A", "eye": "#1A1614", "brow": "#2A221C",
    "metal": "#9CA1A8", "steel": "#7E848C", "dark": "#2E3236", "coat": "#F4F4F0", "pocket": "#C7CAC4",
    "leather": "#6B4A2E", "paper": "#E8E0CC", "wood": "#C99A4B", "glass": "#BFE3DF", "cork": "#8A6A45",
    "seed": "#E2C35A", "olive": "#5B6B3A", "card": "#2F3A4A", "cardline": "#5EEAD4", "lip": "#9C5E52",
    "book": "#3E4A5C",
}


def palette(c):
    """该船员的颜色名 -> hex（全局色 + 肤色 / 发色 / 第二发色 / 臂章色）。"""
    p = dict(COLORS)
    p["skin"] = c["skin"]
    p["hair"] = c["hair_color"]
    p["hair2"] = c["hair2"] or c["hair_color"]
    p["arm"] = c["armband"]
    p["brow"] = c["hair_color"] if c["id"] != "zhou_shenxing" else "#6E6E6A"
    return p

# ---- 6 人参数表（p4-plan §3.2；armband 必须与 src/ship3d/crew.config.ts CREW[].color 一致）----
# shoulder/chest/waist/hip/limb：体型宽度系数；head：头部大小系数；hunch：上背前倾量（m）
CREW = [
    dict(id="zhou_shenxing", name="周慎行", height=1.74, shoulder=1.10, chest=1.12, waist=1.10, hip=1.02,
         limb=1.12, head=1.00, hunch=0.035, skin="#B07A55", hair="crew", hair_color="#9A9A96", hair2=None,
         armband="#F0B429", token="wrench", swap=True, extras=["sleeves_rolled"]),
    dict(id="lin_zhiwan", name="林知晚", height=1.63, shoulder=0.90, chest=0.92, waist=0.84, hip=0.98,
         limb=0.84, head=1.05, hunch=0.0, skin="#E8C4A6", hair="low_tie", hair_color="#1B1714", hair2=None,
         armband="#5EEAD4", token="stethoscope", swap=False, extras=["coat"]),
    dict(id="su_yan", name="苏砚", height=1.68, shoulder=0.92, chest=0.88, waist=0.82, hip=0.92,
         limb=0.82, head=1.03, hunch=0.0, skin="#E2B996", hair="bob", hair_color="#141210", hair2=None,
         armband="#A78BFA", token="datacard", swap=True, extras=["glasses"]),
    dict(id="a_li", name="阿荔", height=1.60, shoulder=0.98, chest=1.00, waist=1.00, hip=1.04,
         limb=0.98, head=1.07, hunch=0.0, skin="#C99068", hair="messy", hair_color="#2A1E16", hair2="#3F7D2A",
         armband="#A3E635", token="seedvial", swap=True, extras=["bandana", "pouch"]),
    dict(id="chen_mo", name="陈默", height=1.76, shoulder=0.96, chest=0.92, waist=0.88, hip=0.92,
         limb=0.88, head=0.98, hunch=0.01, skin="#D9AE8C", hair="side_part", hair_color="#3A3A38",
         hair2="#8E8E8A", armband="#94A3B8", token="ledger", swap=True, extras=["reading_glasses", "satchel"]),
    dict(id="lu_ye", name="陆野", height=1.85, shoulder=1.16, chest=1.14, waist=1.04, hip=1.02,
         limb=1.14, head=0.96, hunch=0.0, skin="#C8956E", hair="flat", hair_color="#151311", hair2=None,
         armband="#7DD3FC", token="key", swap=False, extras=["high_collar"]),
]
CREW_IDS = [c["id"] for c in CREW]
CREW_BY_ID = {c["id"]: c for c in CREW}

# ---- 共享骨架（25 根）：name, head, tail, parent ----
_ARM_DIR = (math.sin(math.radians(40)), 0.0, -math.cos(math.radians(40)))    # A-pose：上臂离竖直 40°
_SH = (0.18, 0.0, 1.41)                                                     # 肩关节（upper_arm 头）
UPPER_ARM, FOREARM, HAND_LEN = 0.31, 0.26, 0.09


def _along(p, d, k):
    return tuple(round(p[i] + d[i] * k, 4) for i in range(3))


_ELBOW = _along(_SH, _ARM_DIR, UPPER_ARM)
_WRIST = _along(_ELBOW, _ARM_DIR, FOREARM)
_HAND_T = _along(_WRIST, _ARM_DIR, HAND_LEN)
_PROP_H = _along(_WRIST, _ARM_DIR, 0.07)         # 掌心（握持点）
_PROP_T = _along(_WRIST, _ARM_DIR, 0.12)

_BONES_C = [   # 中轴骨
    ("root", (0, 0, 0), (0, 0, 0.25), None),
    ("hips", (0, 0, 0.93), (0, 0, 1.06), "root"),
    ("spine", (0, 0, 1.06), (0, 0, 1.22), "hips"),
    ("chest", (0, 0, 1.22), (0, 0, 1.42), "spine"),
    ("neck", (0, 0, 1.44), (0, -0.005, 1.54), "chest"),
    ("head", (0, -0.005, 1.54), (0, -0.005, 1.75), "neck"),
]
_BONES_L = [   # 左侧（+X），右侧镜像
    ("shoulder.L", (0.03, 0, 1.40), (0.165, 0, 1.41), "chest"),
    ("upper_arm.L", _SH, _ELBOW, "shoulder.L"),
    ("forearm.L", _ELBOW, _WRIST, "upper_arm.L"),
    ("hand.L", _WRIST, _HAND_T, "forearm.L"),
    ("prop.L", _PROP_H, _PROP_T, "hand.L"),
    ("thigh.L", (0.095, 0, 0.90), (0.10, 0, 0.48), "hips"),
    ("shin.L", (0.10, 0, 0.48), (0.10, 0.02, 0.09), "thigh.L"),
    ("foot.L", (0.10, 0.02, 0.09), (0.10, -0.10, 0.025), "shin.L"),
    ("toe.L", (0.10, -0.10, 0.025), (0.10, -0.165, 0.02), "foot.L"),
]


def _mirror(name):
    return name[:-2] + ".R" if name.endswith(".L") else name


BONES = list(_BONES_C)
for _n, _h, _t, _p in _BONES_L:
    BONES.append((_n, _h, _t, _p))
for _n, _h, _t, _p in _BONES_L:
    BONES.append((_mirror(_n), (-_h[0], _h[1], _h[2]), (-_t[0], _t[1], _t[2]), _mirror(_p)))
BONES.append(("holster", (0, 0, 0.97), (0, 0, 1.03), "hips"))
BONE_NAMES = [b[0] for b in BONES]
BONE = {b[0]: b for b in BONES}
assert len(BONES) == 25, len(BONES)

# 权重计算用的骨段「肉厚」半径（距离 = 到骨段距离 - 半径）
BONE_RADIUS = {"hips": 0.14, "spine": 0.13, "chest": 0.15, "neck": 0.05, "head": 0.10,
               "shoulder": 0.06, "upper_arm": 0.05, "forearm": 0.04, "hand": 0.03,
               "thigh": 0.08, "shin": 0.055, "foot": 0.04, "toe": 0.03}
UPPER_BODY_BONES = ["chest", "neck", "head", "shoulder.L", "upper_arm.L", "forearm.L", "hand.L",
                    "shoulder.R", "upper_arm.R", "forearm.R", "hand.R"]
PROP_BONES = ["prop.R", "prop.L", "holster"]
TOKEN_SWAP = (0.15, 0.85)   # swap 角色：信物片段在 15% 切到手持，85% 切回

# ---- 动画片段表（名称、时长 s、是否循环）----
SHARED_CLIPS = [("idle", 4.0, True), ("walk", 1.0, True), ("sit_idle", 4.0, True), ("console_operate", 3.0, True),
                ("sleep", 6.0, True), ("talk_gesture", 3.0, True), ("elevator_idle", 4.0, True)]
TOKEN_DUR = {"zhou_shenxing": 4.5, "lin_zhiwan": 4.0, "su_yan": 4.0, "a_li": 4.5, "chen_mo": 5.0, "lu_ye": 4.0}
CLIPS = SHARED_CLIPS + [("token_" + cid, TOKEN_DUR[cid], False) for cid in CREW_IDS]
CLIP_NAMES = [c[0] for c in CLIPS]

# ---- 步态参数（walk）----
WALK = dict(stride=0.70, stance=0.5, lift=0.10, hip_mid=0.862, reach=0.995, arm_swing=18.0)

# ---- 渲染 ----
RENDER = dict(lineup=(1920, 1080), thumb=256, bg="#BFC3C9", floor="#B2B6BC", spacing=0.85,
              samples_lineup=32, samples_thumb=12, jpeg_quality=85, max_preview=1_000_000)
