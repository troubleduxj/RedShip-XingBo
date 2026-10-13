# -*- coding: utf-8 -*-
"""姿态 DSL → 逐帧 keyframe_insert；7 个共用片段 + 6 个信物片段；NLA 轨道收纳；步幅 / 坐卧贴合测量。

姿态 DSL：{t 秒: {bone: spec | [spec, ...], 'ik.arm.L': (腕目标, 肘方向), 'ik.leg.R': (踝目标, 膝方向)}}
  spec = (rx, ry, rz)            旋转（度，XYZ 欧拉），轴 = 骨骼静止朝向下的骨架轴，随父骨一起转
       | ('loc', x, y, z)       平移（同上轴系，m）
       | ('scale', s)           等比缩放（道具骨显隐）
       | ('aim', (dx,dy,dz), roll) 让骨骼 Y 轴指向骨架空间方向，再绕自身 Y 轴转 roll 度
       | ('abs', rx, ry, rz)    骨架空间的绝对朝向（相对静止姿态；脚掌放平用）
轴向速记（Blender 骨架空间，角色面向 -Y，左 = +X）：
  rx > 0：向上的骨（躯干 / 头）前倾，向下的骨（四肢）向后摆；ry > 0：躯干向左（+X）侧倾、左臂内收；rz > 0：向左转。
  镜像到 .R：(rx, ry, rz) → (rx, -ry, -rz)。
"""
import math
import bpy
from mathutils import Euler, Matrix, Quaternion, Vector
from . import params as P

FPS = P.FPS
FEET = {"L": Vector(P.BONE["foot.L"][1]), "R": Vector(P.BONE["foot.R"][1])}
CHAINS = {"arm": ("upper_arm", "forearm", "hand"), "leg": ("thigh", "shin", "foot")}
POLE = {"arm": (0.55, 0.75, -0.35), "leg": (0.0, -1.0, 0.15)}     # .L 的肘 / 膝朝向（.R 镜像 x）


def _fcurves(act):
    """All F-curves of an action (slotted actions keep them in layer/strip channelbags)."""
    out = list(getattr(act, "fcurves", []) or [])
    for layer in getattr(act, "layers", []):
        for strip in layer.strips:
            for cb in getattr(strip, "channelbags", []):
                out += list(cb.fcurves)
    return out


def sym(base, spec, spec_r=None):
    """{base.L: spec, base.R: 镜像(spec)}。"""
    return {base + ".L": spec, base + ".R": spec_r if spec_r is not None else mirror_spec(spec)}


def mirror_spec(spec):
    if isinstance(spec, list):
        return [mirror_spec(s) for s in spec]
    if isinstance(spec[0], str):
        k = spec[0]
        if k == "loc":
            return ("loc", -spec[1], spec[2], spec[3])
        if k == "aim":
            d = spec[1]
            return ("aim", (-d[0], d[1], d[2]), -spec[2] if len(spec) > 2 else 0)
        if k == "abs":
            return ("abs", spec[1], -spec[2], -spec[3])
        return spec
    return (spec[0], -spec[1], -spec[2])


def merge(*ds):
    out = {}
    for d in ds:
        out.update(d)
    return out


def _rot(e):
    return Euler([math.radians(a) for a in e], 'XYZ').to_matrix()


class Rig:
    def __init__(self, ob):
        self.ob = ob
        bones = ob.data.bones
        self.rest = {b.name: b.matrix_local.copy() for b in bones}
        self.parent = {b.name: (b.parent.name if b.parent else None) for b in bones}
        self.order = list(P.BONE_NAMES)

    def _len(self, a, b):
        return (self.rest[b].translation - self.rest[a].translation).length

    def solve(self, pose):
        """姿态 → {bone: (loc, quat, scale)}（pose bone 局部值）。自带正向运动学，不依赖场景求值。"""
        M, out, forced = {}, {}, {}
        for b in self.order:
            p = self.parent[b]
            R = self.rest[b].to_3x3()
            M0 = (M[p] @ self.rest[p].inverted() @ self.rest[b]) if p else self.rest[b].copy()
            M0r = M0.to_3x3().normalized()
            loc, q, s = Vector(), Quaternion(), 1.0
            specs = pose.get(b, [])
            if not isinstance(specs, list):
                specs = [specs]
            for sp in specs:
                if not isinstance(sp[0], str):
                    q = (R.inverted() @ _rot(sp) @ R).to_quaternion()
                elif sp[0] == "loc":
                    loc = R.inverted() @ Vector(sp[1:4])
                elif sp[0] == "scale":
                    s = sp[1]
                elif sp[0] == "abs":
                    q = (M0r.inverted() @ _rot(sp[1:4]) @ R).to_quaternion()
                elif sp[0] == "aim":
                    q = self._aim(M0r, sp[1], sp[2] if len(sp) > 2 else 0.0)
            side = b[-1] if b[-2:] in (".L", ".R") else None
            base = b.split(".")[0]
            for kind, (c1, c2, c3) in CHAINS.items():
                key = "ik.%s.%s" % (kind, side)
                if side and base == c1 and key in pose:
                    tgt, pole = pose[key]
                    q, forced[c2 + "." + side] = self._ik(M0, b, c2 + "." + side, c3 + "." + side, Vector(tgt), Vector(pole))
            if b in forced:
                q = forced[b](M0)
            M[b] = M0 @ Matrix.Translation(loc) @ q.to_matrix().to_4x4() @ Matrix.Diagonal((s, s, s, 1))
            out[b] = (loc, q, s)
        self.M = M
        return out

    def _aim(self, M0r, d, roll):
        y0 = M0r.col[1].normalized()
        rd = y0.rotation_difference(Vector(d).normalized()).to_matrix()
        q = (M0r.inverted() @ rd @ M0r).to_quaternion()
        if roll:
            q = q @ Quaternion((0, 1, 0), math.radians(roll))
        return q

    def _ik(self, M0, b1, b2, b3, T, pole):
        """两骨解析 IK：b1 头 = 当前姿态下的肩 / 髋，目标 T = b3 头（腕 / 踝）。"""
        S = M0.translation.copy()
        L1, L2 = self._len(b1, b2), self._len(b2, b3)
        d = T - S
        D = max(abs(L1 - L2) + 1e-4, min(d.length, (L1 + L2) * 0.9995))
        u = d.normalized()
        a = (L1 * L1 - L2 * L2 + D * D) / (2 * D)
        h = math.sqrt(max(0.0, L1 * L1 - a * a))
        pv = pole - u * pole.dot(u)
        pv = pv.normalized() if pv.length > 1e-6 else Vector((0, 0, 1))
        E = S + u * a + pv * h
        Tp = S + u * D
        q1 = self._aim(M0.to_3x3().normalized(), E - S, 0)
        rest = self.rest

        def second(M0b):
            return self._aim(M0b.to_3x3().normalized(), Tp - E, 0)
        return q1, second


# ----------------------------------------------------------------- 基础姿态
ARM_RY = 28.0


def props(held_r=0, held_l=0, holster=1):
    return {"prop.R": ("scale", held_r), "prop.L": ("scale", held_l), "holster": ("scale", holster)}


def legs_planted():
    out = {}
    for s in ("L", "R"):
        pole = Vector(POLE["leg"])
        out["ik.leg." + s] = (FEET[s].copy(), pole)
        out["foot." + s] = ("abs", 0, 0, 0)
    return out


def stand(hx=0.0, hz=-0.012, breath=0.0, head=(0, 0, 0), arm_rx=-4.0):
    return merge(
        {"root": [(0, 0, 0), ("loc", 0, 0, 0)], "hips": [(0, 0, 0), ("loc", hx, 0, hz)],
         "spine": (0, -hx * 70, 0), "chest": (breath, 0, 0), "neck": (0, 0, 0), "head": head},
        sym("upper_arm", (arm_rx, ARM_RY, 0)), sym("forearm", (-12, 0, 0)), sym("hand", (0, 0, 0)),
        legs_planted(), props())


def arm_ik(side, palm, aim, roll=0.0, pole=None):
    """手掌中心（prop 骨头）到 palm；腕目标 = palm - 0.07·aim。"""
    aim = Vector(aim).normalized()
    wrist = Vector(palm) - aim * 0.07
    pl = Vector(pole) if pole else Vector(POLE["arm"])
    if side == "R" and not pole:
        pl.x = -pl.x
    return {"ik.arm." + side: (wrist, pl), "hand." + side: ("aim", tuple(aim), roll)}


def idle0():
    return stand()


# ----------------------------------------------------------------- 片段
def clip_idle():
    return [(0.0, idle0()),
            (1.0, stand(hx=0.012, breath=1.6, head=(0, 0, 4), arm_rx=-5)),
            (2.0, stand(hx=0.0, breath=0.0, head=(1, 0, 0))),
            (3.0, stand(hx=-0.010, breath=1.6, head=(0, 0, -3), arm_rx=-3)),
            (4.0, idle0())]


def walk_params(rig):
    W = P.WALK
    L1 = rig._len("thigh.L", "shin.L")
    L2 = rig._len("shin.L", "foot.L")
    return W, (L1 + L2) * W["reach"]


def clip_walk(rig):
    W, reach = walk_params(rig)
    s, H = W["stride"], W["lift"]
    hip0 = Vector(P.BONE["thigh.L"][1])
    keys = []
    n = int(round(1.0 * FPS))
    for f in range(n + 1):
        p = f / n
        feet, stance_y = {}, []
        abs_rx = {}
        for side, off in (("L", 0.0), ("R", 0.5)):
            ph = (p + off) % 1.0
            if ph < W["stance"]:
                y = -s / 2 + s * (ph / W["stance"])
                h = 0.0
                abs_rx[side] = 0.0
            else:
                u = (ph - W["stance"]) / (1 - W["stance"])
                y = s / 2 - s * (1 - math.cos(math.pi * u)) / 2
                h = H * math.sin(math.pi * u) ** 0.6
                abs_rx[side] = 16.0 * math.sin(2 * math.pi * u)
            if h < 1e-6:
                stance_y.append(y)            # 含离地瞬间（u = 0）：双脚支撑时两只脚都要够得着
            # 着地段以髋关节正下方为中点前后对称（脚的 y 用绝对值，不叠加静止踝的 0.02 偏移）
            feet[side] = Vector((FEET[side].x, y, FEET[side].z + h))
        hz = W["hip_mid"]
        for y in stance_y:
            dy = y - hip0.y
            hz = min(hz, FEET["L"].z + math.sqrt(max(0.0, reach ** 2 - dy ** 2 - 0.005 ** 2)))
        c = math.cos(2 * math.pi * p)
        A = W["arm_swing"]
        pose = merge(
            {"root": [(0, 0, 0), ("loc", 0, 0, 0)], "hips": [(0, 0, 0), ("loc", 0, 0, hz - hip0.z)],
             "spine": (3, 0, 0), "chest": (1, 0, 5 * c), "neck": (0, 0, -2 * c), "head": (0, 0, -2 * c)},
            {"upper_arm.L": (A * c, ARM_RY, 0), "upper_arm.R": (-A * c, -ARM_RY, 0),
             "forearm.L": (-14 - 10 * max(0.0, -c), 0, 0), "forearm.R": (-14 - 10 * max(0.0, c), 0, 0)},
            sym("hand", (0, 0, 0)), props())
        for side in ("L", "R"):
            pole = Vector(POLE["leg"])
            pose["ik.leg." + side] = (feet[side], pole)
            pose["foot." + side] = ("abs", abs_rx[side], 0, 0)
        keys.append((f / FPS, pose))
    return keys


def sit_base(hz, breath=0.0, head=(0, 0, 0), dx=0.0):
    hipz = P.BONE["thigh.L"][1][2] + hz
    pose = merge(
        {"root": [(0, 0, 0), ("loc", 0, 0, 0)], "hips": [(0, 0, 0), ("loc", 0, 0.06, hz)],
         "spine": (-3, 0, 0), "chest": (2 + breath, 0, 0), "neck": (2, 0, 0), "head": head}, props())
    for s in ("L", "R"):
        sx = 1 if s == "L" else -1
        # 小腿比坐面高度短：踝略抬、脚尖下压点地，大腿接近水平
        pose["ik.leg." + s] = (Vector((sx * 0.12, -0.40, FEET[s].z + 0.035)), Vector((0, -1, 0.6)))
        pose["foot." + s] = ("abs", 14, 0, 0)
        pose.update(arm_ik(s, (sx * (0.13 + dx), -0.27, hipz + 0.10), (sx * -0.15, -0.9, -0.35), 0,
                           pole=(sx * 0.6, 0.55, -0.4)))
    return pose


def clip_sit(hz):
    return [(0.0, sit_base(hz)),
            (1.3, sit_base(hz, breath=1.6, head=(2, 0, 5))),
            (2.6, sit_base(hz, breath=0.3, head=(0, 0, -4), dx=0.01)),
            (4.0, sit_base(hz))]


CONSOLE_ROLL = 90.0


def console_base(l=(0.16, -0.42, 0.0), r=(-0.16, -0.42, 0.0), head=(10, 0, 0)):
    pz = P.CONSOLE_H + 0.022       # 掌心中心 = 台面 + 半个手掌厚
    aim_l, aim_r = (-0.1, -0.75, -0.65), (0.1, -0.75, -0.65)
    pose = merge(
        {"root": [(0, 0, 0), ("loc", 0, 0, 0)], "hips": [(0, 0, 0), ("loc", 0, 0.04, -0.02)],
         "spine": (8, 0, 0), "chest": (8, 0, 0), "neck": (6, 0, 0), "head": head},
        legs_planted(), props())
    pose.update(arm_ik("L", (l[0], l[1], pz + l[2]), aim_l, CONSOLE_ROLL))      # 掌心朝下
    pose.update(arm_ik("R", (r[0], r[1], pz + r[2]), aim_r, -CONSOLE_ROLL))
    return pose


def clip_console():
    tap = -0.022
    return [(0.0, console_base()),
            (0.4, console_base(l=(0.16, -0.42, tap))),
            (0.75, console_base(r=(-0.20, -0.44, 0.0))),
            (1.1, console_base(r=(-0.20, -0.44, tap), head=(10, 0, -4))),
            (1.5, console_base(l=(0.21, -0.40, 0.0), r=(-0.18, -0.43, 0.0), head=(10, 0, 3))),
            (1.9, console_base(l=(0.21, -0.40, tap), r=(-0.18, -0.43, 0.0), head=(11, 0, 3))),
            (2.3, console_base(l=(0.18, -0.42, 0.0), r=(-0.13, -0.41, tap))),
            (3.0, console_base())]


def sleep_base(z, breath=0.0, head_rz=0.0):
    return merge(
        {"root": [(-90, 0, 180), ("loc", 0, 0.84, z)], "hips": [(0, 0, 0), ("loc", 0, 0, 0)],
         "spine": (breath * 0.5, 0, 0), "chest": (breath, 0, 0), "neck": (8, 0, 0), "head": (6, 0, head_rz)},
        sym("upper_arm", (0, 32, 0)), sym("forearm", (-14, 0, 0)), sym("hand", (0, 0, 0)),
        sym("thigh", (-4, -3, 0)), sym("shin", (7, 0, 0)), sym("foot", (25, 0, 0)), sym("toe", (0, 0, 0)), props())


def clip_sleep(z):
    return [(0.0, sleep_base(z)), (1.5, sleep_base(z, 1.8)), (3.0, sleep_base(z, 0.0, 4)),
            (4.5, sleep_base(z, 1.8, 2)), (6.0, sleep_base(z))]


def _with(base, *ds):
    return merge(base, *ds)


def clip_talk():
    st = stand()
    return [(0.0, idle0()),
            (0.5, _with(st, {"chest": (1, 0, -4), "head": (3, 0, -5)},
                        arm_ik("R", (-0.22, -0.32, 1.10), (-0.2, -0.8, 0.55), 70))),
            (1.1, _with(st, {"chest": (1.5, 0, -2), "head": (7, 0, -2)},
                        arm_ik("R", (-0.19, -0.36, 1.15), (-0.1, -0.85, 0.5), 80),
                        arm_ik("L", (0.22, -0.30, 1.06), (0.2, -0.85, 0.45), -70))),
            (1.7, _with(st, {"chest": (1, 0, 0), "head": (-2, 0, 3)},
                        arm_ik("R", (-0.21, -0.34, 1.03), (-0.1, -0.8, 0.3), 60),
                        arm_ik("L", (0.24, -0.30, 1.09), (0.2, -0.8, 0.5), -80))),
            (2.3, _with(st, {"chest": (1, 0, 3), "head": (3, 0, 5)},
                        arm_ik("L", (0.26, -0.32, 1.13), (0.15, -0.8, 0.55), -80))),
            (3.0, idle0())]


def clip_elevator():
    def base(head=(0, 0, 0), neck=(0, 0, 0), hx=0.0):
        p = stand(hx=hx, head=head)
        p["neck"] = neck
        p.update(arm_ik("L", (0.035, -0.17, 0.89), (-0.55, -0.3, -0.75), 0, pole=(0.7, 0.6, -0.3)))
        p.update(arm_ik("R", (-0.035, -0.18, 0.875), (0.55, -0.3, -0.75), 0, pole=(-0.7, 0.6, -0.3)))
        return p
    return [(0.0, base()), (1.4, base(hx=0.006)), (2.0, base((-16, 0, 2), (-6, 0, 0), 0.006)),
            (2.8, base((-15, 0, -2), (-6, 0, 0), 0.004)), (3.4, base(hx=0.002)), (4.0, base())]


# ---- 信物片段 ----
def _f(t):
    return round(t * FPS) / FPS


def clip_token(cid, anchors, dur):
    st = stand()
    a = anchors.get(cid, {})
    t0, t1 = _f(P.TOKEN_SWAP[0] * dur), _f(P.TOKEN_SWAP[1] * dur)
    if cid == "zhou_shenxing":
        stow = Vector(a["stow"][1])
        grab = arm_ik("R", stow, (0.1, -0.25, -1.0), 0)
        held = lambda roll=0: _with(st, {"chest": (5, 0, 0), "neck": (6, 0, 0), "head": (24, 0, 0)},  # noqa: E731
                                    arm_ik("R", (-0.07, -0.27, 1.12), (0.85, -0.35, 0.25), roll),
                                    arm_ik("L", (0.08, -0.33, 1.16), (-0.7, -0.5, 0.3), 0), props(1, 0, 0))
        return [(0.0, idle0()),
                (t0, _with(st, {"chest": (4, 0, -6), "head": (14, 0, -8)}, grab, props(1, 0, 0))),
                (1.4, held()), (2.0, held(14)), (2.5, held(-8)), (3.0, held(12)),
                (t1, _with(st, {"chest": (4, 0, -6), "head": (12, 0, -8)}, grab, props(0, 0, 1))),
                (dur, idle0())]
    if cid == "lin_zhiwan":
        cp = Vector(a["chest"][1])
        hold = lambda hd: _with(st, {"neck": (8, 0, 0), "head": hd, "chest": (3, 0, 0)},  # noqa: E731
                                arm_ik("R", cp + Vector((0.0, -0.025, -0.01)), (0.35, -0.3, 0.88), 0,
                                       pole=(-0.8, 0.4, -0.5)),
                                arm_ik("L", cp + Vector((-0.02, -0.06, -0.09)), (-0.6, -0.45, 0.6), 0))
        return [(0.0, idle0()),
                (0.9, _with(st, {"head": (10, 0, 0)}, arm_ik("R", cp + Vector((0, -0.03, -0.01)), (0.35, -0.3, 0.88), 0,
                                                             pole=(-0.8, 0.4, -0.5)))),
                (1.6, hold((26, 0, -4))), (3.1, hold((24, 0, -2))), (dur, idle0())]
    if cid == "su_yan":
        stow = Vector(a["stow"][1])
        grab = arm_ik("R", stow, (0.05, -0.25, 1.0), 0, pole=(-0.8, 0.4, -0.5))
        show = lambda roll, hd=(2, 0, -4): _with(st, {"head": hd},  # noqa: E731
                                                 arm_ik("R", (-0.04, -0.38, 1.43), (0.25, -0.35, 0.9), roll,
                                                        pole=(-0.8, 0.3, -0.5)), props(1, 0, 0))
        return [(0.0, idle0()),
                (t0, _with(st, {"head": (10, 0, -6)}, grab, props(1, 0, 0))),
                (1.25, show(0)), (1.75, show(180)), (2.25, show(0, (3, 0, -3))), (2.8, show(0, (3, 0, -4))),
                (t1, _with(st, {"head": (10, 0, -6)}, grab, props(0, 0, 1))),
                (dur, idle0())]
    if cid == "a_li":
        stow = Vector(a["stow"][1])
        grab = arm_ik("R", stow, (0.1, -0.25, -1.0), 0)
        up = lambda p, roll: _with(st, {"chest": (-4, 0, 0), "neck": (-10, 0, 0), "head": (-28, 0, 0)},  # noqa: E731
                                   arm_ik("R", p, (0.0, -0.12, 1.0), roll, pole=(-0.8, 0.3, -0.3)), props(1, 0, 0))
        return [(0.0, idle0()),
                (t0, _with(st, {"head": (12, 0, -6)}, grab, props(1, 0, 0))),
                (1.5, up((-0.08, -0.24, 1.86), 0)), (2.3, up((-0.06, -0.25, 1.88), 20)), (3.0, up((-0.08, -0.24, 1.86), -10)),
                (t1, _with(st, {"head": (12, 0, -6)}, grab, props(0, 0, 1))),
                (dur, idle0())]
    if cid == "chen_mo":
        stow = Vector(a["stow"][1])
        grabs = merge(arm_ik("L", stow, (0.0, -0.15, -1.0), 0),
                      arm_ik("R", stow + Vector((-0.06, -0.05, 0.0)), (0.35, -0.25, -0.9), 0))
        book = lambda rp, hd=(26, 0, 0): _with(st, {"head": hd, "neck": (6, 0, 0)},  # noqa: E731
                                               arm_ik("L", (0.05, -0.30, 1.05), (-0.45, -0.85, 0.25), -80),
                                               arm_ik("R", rp, (0.35, -0.7, -0.45), 0), props(1, 1, 0))
        return [(0.0, idle0()),
                (t0, _with(st, {"head": (14, 0, 8), "chest": (3, 0, 4)}, grabs, props(1, 1, 0))),
                (1.5, book((-0.05, -0.29, 1.12))), (2.2, book((-0.03, -0.31, 1.10))),
                (2.9, book((0.07, -0.31, 1.10), (27, 0, 2))), (3.4, book((0.02, -0.28, 1.13))),
                (t1, _with(st, {"head": (14, 0, 8), "chest": (3, 0, 4)}, grabs, props(0, 0, 1))),
                (dur, idle0())]
    if cid == "lu_ye":
        k0 = Vector(a["chest"][1])
        press = lambda dy, hd: _with(st, {"head": hd, "neck": (8, 0, 0), "chest": (4, 0, 0)},  # noqa: E731
                                     arm_ik("R", k0 + Vector((0.0, dy, 0.005)), (0.45, -0.2, 0.87), 0,
                                            pole=(-0.8, 0.4, -0.5)))
        return [(0.0, idle0()), (0.9, press(-0.03, (10, 0, 0))), (1.5, press(-0.012, (28, 0, 0))),
                (3.2, press(-0.012, (27, 0, 0))), (dur, idle0())]
    raise ValueError(cid)


# ----------------------------------------------------------------- 写入 action
def _assign(ob, act):
    adt = ob.animation_data or ob.animation_data_create()
    adt.action = act
    if act is not None and adt.action_slot is None and len(act.slots):
        adt.action_slot = act.slots[0]


def make_action(rig, name, keys, dur, loop, linear=False):
    ob = rig.ob
    old = bpy.data.actions.get(name)
    if old:
        bpy.data.actions.remove(old)
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    _assign(ob, act)
    pbs = ob.pose.bones
    prev = {}
    for t, pose in keys:
        frame = int(round(t * FPS))
        basis = rig.solve(pose)
        for b, (loc, q, s) in basis.items():
            if b in prev and prev[b].dot(q) < 0:
                q = Quaternion((-q.w, -q.x, -q.y, -q.z))
            prev[b] = q
            pb = pbs[b]
            pb.rotation_quaternion = q
            pb.keyframe_insert("rotation_quaternion", frame=frame, group=b)
            if b in ("root", "hips"):
                pb.location = loc
                pb.keyframe_insert("location", frame=frame, group=b)
            if b in P.PROP_BONES:
                pb.scale = (s, s, s)
                pb.keyframe_insert("scale", frame=frame, group=b)
    for fc in _fcurves(act):
        const = fc.data_path.endswith(".scale")
        for kp in fc.keyframe_points:
            if const:
                kp.interpolation = 'CONSTANT'
            elif linear:
                kp.interpolation = 'LINEAR'
    act.use_frame_range = True
    act.frame_start, act.frame_end = 0, int(round(dur * FPS))
    act.use_cyclic = loop
    return act


def stash(rig, acts):
    """每个 action 推入单独的 NLA 轨道收纳（静音），活动 action 清空。"""
    adt = rig.ob.animation_data
    _assign(rig.ob, None)
    for tr in list(adt.nla_tracks):
        adt.nla_tracks.remove(tr)
    for act in acts:
        tr = adt.nla_tracks.new()
        tr.name = act.name
        st = tr.strips.new(act.name, 0, act)
        st.name = act.name
        tr.mute = True


def build_all(rig, anchors, calib):
    acts = {}
    clips = dict((n, (d, lp)) for n, d, lp in P.CLIPS)
    gens = {"idle": lambda: clip_idle(), "walk": lambda: clip_walk(rig), "sit_idle": lambda: clip_sit(calib["sit_hz"]),
            "console_operate": clip_console, "sleep": lambda: clip_sleep(calib["sleep_z"]),
            "talk_gesture": clip_talk, "elevator_idle": clip_elevator}
    for name in P.CLIP_NAMES:
        dur, loop = clips[name]
        if name.startswith("token_"):
            keys = clip_token(name[6:], anchors, dur)
        else:
            keys = gens[name]()
        acts[name] = make_action(rig, name, keys, dur, loop, linear=(name == "walk"))
    return acts


def rebuild(rig, acts, name, keys):
    dur = dict((n, d) for n, d, _ in P.CLIPS)[name]
    loop = dict((n, lp) for n, _, lp in P.CLIPS)[name]
    acts[name] = make_action(rig, name, keys, dur, loop)


# ----------------------------------------------------------------- 测量
def pose_at(rig, act, frame):
    _assign(rig.ob, act)
    bpy.context.scene.frame_set(frame)
    bpy.context.view_layer.update()


def bone_world(rig, name, tail=False):
    pb = rig.ob.pose.bones[name]
    return rig.ob.matrix_world @ (pb.tail if tail else pb.head)


def measure_walk(rig, act):
    """foot.L / foot.R 逐帧世界坐标；着地 = 踝高 - 静止踝高 < 0.03 m；
    speed = 着地帧间水平速度均值；cycleDist = 一个循环内着地脚位移按帧积分（双脚同时着地时取均值，不重复计）。"""
    n = int(round(act.frame_end))
    tr = {"L": [], "R": []}
    for f in range(n + 1):
        pose_at(rig, act, f)
        for s in ("L", "R"):
            tr[s].append(bone_world(rig, "foot." + s))
    vs, dist = [], 0.0
    for f in range(n):
        step = []
        for s in ("L", "R"):
            a, b = tr[s][f], tr[s][f + 1]
            if a.z - FEET[s].z < 0.03 and b.z - FEET[s].z < 0.03:
                v = (Vector((b.x - a.x, b.y - a.y))).length
                vs.append(v * FPS)
                step.append(v)
        if step:
            dist += sum(step) / len(step)
    lift = max(max(p.z for p in tr[s]) - FEET[s].z for s in ("L", "R"))
    return {"speed": sum(vs) / len(vs), "cycleDist": dist, "contactSamples": len(vs),
            "speedMin": min(vs), "speedMax": max(vs), "maxLift": lift}


def contact_min(rig, act, meshes, frame, zlo, zhi, xmax=0.25):
    """该帧各网格中（静止 z 在 [zlo, zhi]、|x| ≤ xmax 的身体顶点）求值后的最低 z。"""
    from .core import evaluated_verts
    pose_at(rig, act, frame)
    out = {}
    for cid, ob in meshes.items():
        rule = [0] * len(ob.data.vertices)
        ob.data.attributes["rule"].data.foreach_get("value", rule)
        ev = evaluated_verts(ob)
        zs = [ev[i].z for i, v in enumerate(ob.data.vertices)
              if rule[i] == 0 and zlo <= v.co.z <= zhi and abs(v.co.x) <= xmax]
        out[cid] = min(zs)
    return out


def extent(rig, act, meshes, frame):
    from .core import evaluated_verts
    pose_at(rig, act, frame)
    out = {}
    for cid, ob in meshes.items():
        ev = evaluated_verts(ob)
        out[cid] = (Vector((min(v.x for v in ev), min(v.y for v in ev), min(v.z for v in ev))),
                    Vector((max(v.x for v in ev), max(v.y for v in ev), max(v.z for v in ev))))
    return out
