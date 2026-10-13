# -*- coding: utf-8 -*-
"""人体：Skin 修改器（骨架关键点顶点图 + 半径）→ 1 级 Subsurf → 合并头 / 手 / 靴；
工装分区着色、誓约红滚边（袖口 / 领口 / 侧缝）、左胸红船徽章、右上臂臂章环。"""
import math
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from . import params as P
from .core import ell_point, frame_from_axis

# 权重规则（core.Builder.rules 的规格）
BODY_BONES = ("hips", "spine", "chest", "neck", "head", "shoulder.L", "upper_arm.L", "forearm.L", "hand.L",
              "thigh.L", "shin.L", "foot.L", "shoulder.R", "upper_arm.R", "forearm.R", "hand.R",
              "thigh.R", "shin.R", "foot.R")
R_BODY = ("dist", BODY_BONES, True)
R_HEAD = ("fixed", "head")
R_CHEST = ("fixed", "chest")
R_HIPS = ("fixed", "hips")
R_HOLSTER = ("fixed", "holster")
R_PROP_R = ("fixed", "prop.R")
R_PROP_L = ("fixed", "prop.L")
R_NECK = ("dist", ("neck", "chest"), False)
R_TORSO = ("dist", ("hips", "spine", "chest", "shoulder.L", "shoulder.R"), False)
R_COAT = ("dist", ("hips", "spine", "thigh.L", "thigh.R"), False)


def R_HAND(s):
    return ("fixed", "hand." + s)


def R_BOOT(s):
    return ("dist", ("shin." + s, "foot." + s, "toe." + s), False)


def arm_dir(s):
    d = Vector(P._ARM_DIR)
    if s == "R":
        d.x = -d.x
    return d


def bone_head(name):
    return Vector(P.BONE[name][1])


def bone_tail(name):
    return Vector(P.BONE[name][2])


class Surf:
    """身体表面射线查询（从体内轴心向外打，取第一个交点）。"""

    def __init__(self, bm):
        self.bvh = BVHTree.FromBMesh(bm)

    def hit(self, origin, d, fallback=0.1):
        o, d = Vector(origin), Vector(d).normalized()
        loc, nor, _, _ = self.bvh.ray_cast(o, d, 1.0)
        if loc is None:
            return o + d * fallback, d
        return loc, d

    def ring(self, center, axis, n=12, ref=(0, -1, 0)):
        fr = frame_from_axis(axis, ref)
        pts, nors = [], []
        for k in range(n):
            a = 2 * math.pi * k / n
            d = fr @ Vector((math.cos(a), math.sin(a), 0))
            p, nn = self.hit(center, d)
            pts.append(p)
            nors.append(nn)
        return pts, nors

    def around(self, guide, axis_y=0.0, extra=0.0):
        """guide: [(角度°，0 = 正前 -Y、90 = 左 +X), z]；返回贴体表面的点。"""
        out = []
        for a, z in guide:
            r = math.radians(a)
            d = Vector((math.sin(r), -math.cos(r), 0))
            p, nn = self.hit((0, axis_y, z), d)
            out.append((p + nn * extra, nn))
        return out


def _skin_graph(c):
    sh, ch, wa, hp, lb = c["shoulder"], c["chest"], c["waist"], c["hip"], c["limb"]
    k = 1.16                       # Subsurf 收缩补偿
    V, E = [], []

    def add(p, r, parent=None):
        V.append((Vector(p), (r[0] * k, r[1] * k)))
        if parent is not None:
            E.append((parent, len(V) - 1))
        return len(V) - 1

    pel = add((0, 0.008, 0.93), (0.138 * hp, 0.108 * hp))
    wai = add((0, 0.0, 1.07), (0.122 * wa, 0.096 * wa), pel)
    che = add((0, -0.012, 1.23), (0.136 * ch, 0.108 * ch), wai)
    up = add((0, 0.0, 1.355), (0.146 * sh, 0.100 * ch), che)
    n0 = add((0, 0.006, 1.45), (0.050, 0.052), up)
    add((0, 0.0, 1.555), (0.046, 0.048), n0)
    for s in ("L", "R"):
        sx = 1 if s == "L" else -1
        d = arm_dir(s)
        shp = bone_head("upper_arm." + s)
        a0 = add((shp.x - sx * 0.012, 0, 1.40), (0.062 * lb, 0.062 * lb), up)
        a1 = add(shp + d * 0.15, (0.052 * lb, 0.052 * lb), a0)
        a2 = add(shp + d * P.UPPER_ARM, (0.044 * lb, 0.044 * lb), a1)
        a3 = add(shp + d * (P.UPPER_ARM + 0.12), (0.042 * lb, 0.040 * lb), a2)
        add(shp + d * (P.UPPER_ARM + P.FOREARM - 0.005), (0.032 * lb, 0.030 * lb), a3)
        l0 = add((sx * 0.092, 0.0, 0.87), (0.088 * lb * hp ** 0.5, 0.088 * lb), pel)
        l1 = add((sx * 0.097, 0.0, 0.69), (0.074 * lb, 0.076 * lb), l0)
        l2 = add((sx * 0.100, 0.0, 0.48), (0.055 * lb, 0.057 * lb), l1)
        l3 = add((sx * 0.100, 0.008, 0.35), (0.054 * lb, 0.058 * lb), l2)
        add((sx * 0.100, 0.018, 0.13), (0.040 * lb, 0.042 * lb), l3)
    return V, E


def skin_mesh(c):
    """Skin 修改器 + 1 级 Subsurf，返回求值后的网格（临时对象随后删除）。"""
    V, E = _skin_graph(c)
    me = bpy.data.meshes.new("_skin_" + c["id"])
    me.from_pydata([tuple(v[0]) for v in V], E, [])
    ob = bpy.data.objects.new("_skin_" + c["id"], me)
    bpy.context.scene.collection.objects.link(ob)
    sk = ob.modifiers.new("skin", 'SKIN')
    sk.branch_smoothing = 0.25
    sk.use_smooth_shade = True
    sv = me.skin_vertices[0].data
    for i, (_, r) in enumerate(V):
        sv[i].radius = r
        sv[i].use_root = (i == 0)
    ss = ob.modifiers.new("subsurf", 'SUBSURF')
    ss.levels = ss.render_levels = 1
    dg = bpy.context.evaluated_depsgraph_get()
    ev = ob.evaluated_get(dg)
    out = bpy.data.meshes.new_from_object(ev)
    bpy.data.objects.remove(ob)
    bpy.data.meshes.remove(me)
    return out


def _arm_t(p, s):
    shp = bone_head("upper_arm." + s)
    return (p - shp).dot(arm_dir(s))


def color_body(B, c):
    """按区域给 Skin 身体着色：颈部肤色、老周卷袖前臂肤色、脚踝靴色、林知晚白大褂。"""
    rolled = "sleeves_rolled" in c["extras"]
    coat = "coat" in c["extras"]
    collar_top = 1.53 if "high_collar" in c["extras"] else 1.445
    for f in B.bm.faces:
        p = f.calc_center_median()
        col = "work"
        side = "L" if p.x > 0 else "R"
        on_arm = abs(p.x) > 0.2 and p.z > 0.9
        if p.z > collar_top and abs(p.x) < 0.09:
            col = "skin"
        elif p.z < 0.17:
            col = "boot"
        elif on_arm and rolled and _arm_t(p, side) > P.UPPER_ARM + 0.035:
            col = "skin"
        elif coat and ((on_arm) or (0.86 < p.z < 1.44 and not (abs(p.x) < 0.032 and p.y < 0))):
            col = "coat"
        f[B.L_col] = B.cidx(col)


def piping(B, c, S):
    """誓约红滚边：袖口环、领口环、躯干与裤腿外侧缝；腰带；左胸红船徽章；右上臂臂章环。"""
    lb = c["limb"]
    for s in ("L", "R"):
        d = arm_dir(s)
        shp = bone_head("upper_arm." + s)
        if "sleeves_rolled" in c["extras"]:
            cen = shp + d * (P.UPPER_ARM + 0.03)
            pts, nn = S.ring(cen, d, 10)
            B.ring_band(pts, nn, d, 0.045, R_BODY, "work", lip=0.009)
            pts, nn = S.ring(cen - d * 0.024, d, 10)
            B.ring_band(pts, nn, d, 0.009, R_BODY, "red", lip=0.010)
        else:
            cen = shp + d * (P.UPPER_ARM + P.FOREARM - 0.03)
            pts, nn = S.ring(cen, d, 10)
            B.ring_band(pts, nn, d, 0.016, R_BODY, "red", lip=0.004)
        # 侧缝（躯干）与裤腿外侧缝
        sx = 1 if s == "L" else -1
        seam = [S.hit((0, 0.0, z), (sx, 0, 0)) for z in [0.96 + 0.034 * i for i in range(10)]]
        B.ribbon([p for p, _ in seam], [n for _, n in seam], 0.010, R_BODY, "red")
        leg = []
        for i in range(12):
            t = i / 11
            ax = Vector((sx * 0.094, 0.0, 0.86)).lerp(Vector((sx * 0.100, 0.016, 0.19)), t)
            leg.append(S.hit(ax, (sx, 0, 0)))
        B.ribbon([p for p, _ in leg], [n for _, n in leg], 0.010, R_BODY, "red")
    # 领口
    if "high_collar" in c["extras"]:
        pts, nn = S.ring(Vector((0, 0.004, 1.485)), (0, 0, 1), 12)
        B.ring_band(pts, nn, (0, 0, 1), 0.085, R_NECK, "work", lip=0.012)
        pts, nn = S.ring(Vector((0, 0.004, 1.523)), (0, 0, 1), 12)
        B.ring_band(pts, nn, (0, 0, 1), 0.012, R_NECK, "red", lip=0.0135)
    else:
        pts, nn = S.ring(Vector((0, 0.004, 1.448)), (0, 0, 1), 12)
        B.ring_band(pts, nn, (0, 0, 1), 0.022, R_NECK, "red", lip=0.006)
    # 腰带（白大褂盖住的林知晚不加）
    if "coat" not in c["extras"]:
        pts, nn = S.ring(Vector((0, 0.008, 0.955)), (0, 0, 1), 14)
        B.ring_band(pts, nn, (0, 0, 1), 0.034, R_TORSO, "belt", lip=0.006)
        p, n = S.hit((0, 0.0, 0.955), (0, -1, 0))
        B.box(p + n * 0.009, (0.036, 0.006, 0.03), R_HIPS, "metal")
    # 左胸徽章（角色左 = +X）
    p, n = S.hit((0.078, 0.0, 1.305), (0.15, -1, 0.0))
    rot = frame_from_axis(n, (0, 0, 1))
    B.cyl(p + n * 0.002, 0.025, 0.004, R_CHEST, "gold", seg=12, rot=rot)
    B.cyl(p + n * 0.0045, 0.020, 0.003, R_CHEST, "red", seg=12, rot=rot)
    # 右上臂臂章环（角色右 = -X）
    d = arm_dir("R")
    cen = bone_head("upper_arm.R") + d * 0.11
    pts, nn = S.ring(cen, d, 12)
    B.ring_band(pts, nn, d, 0.055 * lb ** 0.5, ("dist", ("upper_arm.R", "shoulder.R"), False), "arm", lip=0.005)


def head(B, c):
    """头（椭球 + 下颌收窄）、鼻、眼、眉、耳、嘴；返回 (中心, 半轴) 供发型与眼镜使用。"""
    hf = c["head"]
    hc = Vector((0, -0.012, 1.54 + 0.105 * hf))
    r = (0.084 * hf, 0.099 * hf, 0.112 * hf)
    vs = B.sphere(hc, r, R_HEAD, "skin", seg=16, rings=10)
    for v in vs:
        t = max(0.0, min(1.0, (hc.z - v.co.z) / r[2]))
        v.co.x = hc.x + (v.co.x - hc.x) * (1 - 0.24 * t)
        if v.co.y < hc.y:
            v.co.y = hc.y + (v.co.y - hc.y) * (1 - 0.08 * t)
    B.sphere(ell_point(hc, r, (0, -1, -0.12)) + Vector((0, -0.006, 0)), (0.011, 0.014, 0.019), R_HEAD, "skin", 6, 4)
    for sx in (1, -1):
        e = ell_point(hc, r, (sx * 0.40, -1, 0.10)) + Vector((0, 0.004, 0))
        B.sphere(e, (0.011, 0.006, 0.008), R_HEAD, "eye", 6, 4)
        b = ell_point(hc, r, (sx * 0.40, -1, 0.30)) + Vector((0, 0.002, 0))
        B.box(b, (0.03, 0.006, 0.0065), R_HEAD, "brow", rot=Matrix.Rotation(math.radians(-sx * 6), 3, 'Y'))
        B.sphere(ell_point(hc, r, (sx, 0.08, 0.0)), (0.011, 0.02, 0.029), R_HEAD, "skin", 6, 4)
    B.box(ell_point(hc, r, (0, -1, -0.46)) + Vector((0, 0.003, 0)), (0.032, 0.006, 0.006), R_HEAD, "lip")
    return hc, r


def hands(B, c):
    lb = c["limb"]
    for s in ("L", "R"):
        d = arm_dir(s)
        w = bone_head("hand." + s)
        y = Vector((0, -1, 0))
        x = y.cross(d).normalized()
        rot = Matrix((x, y, d)).transposed()
        B.sphere(w + d * 0.062, (0.022 * lb, 0.043 * lb, 0.072), R_HAND(s), "skin", 8, 6, rot=rot)
        td = (d + Vector((0, -0.9, 0))).normalized()
        tx = Vector((1, 0, 0)).cross(td).normalized()
        trot = Matrix((tx, td.cross(tx), td)).transposed()
        B.sphere(w + d * 0.03 + Vector((0, -0.034 * lb, 0)), (0.014, 0.014, 0.033), R_HAND(s), "skin", 6, 4, rot=trot)


def boots(B, c):
    k = c["limb"] ** 0.5
    for s in ("L", "R"):
        sx = 1 if s == "L" else -1
        B.cyl((sx * 0.100, 0.018, 0.125), 0.052 * k, 0.15, R_BOOT(s), "boot", seg=8)
        vs = B.sphere((sx * 0.100, -0.045, 0.058), (0.052 * k, 0.125 * k, 0.058), R_BOOT(s), "boot", 10, 6)
        for v in vs:
            v.co.z = max(v.co.z, 0.014)
        B.box((sx * 0.100, -0.042, 0.008), (0.090 * k, 0.228 * k, 0.016), R_BOOT(s), "sole")


def hunch(B, c):
    """驼背：上背、颈、头整体前移（老周 54 岁略驼）。"""
    h = c["hunch"]
    if h <= 0:
        return
    for v in B.bm.verts:
        z = v.co.z
        if z > 1.15:
            t = min(1.0, (z - 1.15) / 0.40)
            v.co.y -= h * t ** 1.6
