# -*- coding: utf-8 -*-
"""信物与附件：扳手、听诊器、数据卡、稻种玻璃瓶、账本 + 铅笔、钥匙 + 链；眼镜、老花镜绳、白大褂下摆、挎包、腰包。

道具骨约定：收起的那份权重给 holster（共用片段缩放 1），手持的那份给 prop.R / prop.L（共用片段缩放 0）；
挂颈信物（听诊器、钥匙）权重给 chest / neck，永远可见。返回的 anchors 供 anim.py 求信物片段的手部目标。"""
import math
import bmesh
from mathutils import Matrix, Vector
from . import params as P
from .body import (R_CHEST, R_HEAD, R_HIPS, R_HOLSTER, R_NECK, R_PROP_L, R_PROP_R, R_TORSO, R_COAT,
                   arm_dir, bone_head)
from .core import ell_point, frame_from_axis


def _place(B, origin, rot, parts, rule):
    """parts: [(kind, local_center, size_or_(r,depth), col)]，按 rot 摆到 origin。"""
    for kind, lc, sz, col in parts:
        c = Vector(origin) + rot @ Vector(lc)
        if kind == "box":
            B.box(c, sz, rule, col, rot=rot)
        elif kind == "cyl":         # 轴向为局部 Z
            B.cyl(c, sz[0], sz[1], rule, col, seg=sz[2] if len(sz) > 2 else 8, rot=rot)
        elif kind == "cylY":        # 轴向为局部 Y
            B.cyl(c, sz[0], sz[1], rule, col, seg=sz[2] if len(sz) > 2 else 8,
                  rot=rot @ Matrix.Rotation(math.radians(90), 3, 'X'))
        elif kind == "sph":
            B.sphere(c, sz, rule, col, 6, 4, rot=rot)


WRENCH = [("box", (0, 0, 0), (0.026, 0.013, 0.20), "steel"),       # 约 0.27 m 的旧合金扳手
          ("box", (0, 0, 0.113), (0.064, 0.016, 0.032), "metal"),
          ("box", (0.024, 0, 0.146), (0.016, 0.016, 0.040), "metal"),
          ("box", (-0.024, 0, 0.146), (0.016, 0.016, 0.040), "metal"),
          ("cylY", (0, 0, -0.113), (0.022, 0.016, 8), "metal")]


def _hand_frame(s):
    """手部局部基：z = 手指方向，y = 世界 -Y（掌宽方向朝前），x = 掌心法线（A-pose 下指向身体内侧）。"""
    d = arm_dir(s)
    y = Vector((0, -1, 0))
    x = y.cross(d).normalized()
    medial = Vector((-1 if s == "L" else 1, 0, 0))
    if x.dot(medial) < 0:             # 让 x 指向身体内侧（掌心朝大腿），同时翻 y 保持右手系
        x, y = -x, -y
    return Matrix((x, y, d)).transposed(), d, x


def _smooth_path(pts, n_sub=2):
    out = []
    for i in range(len(pts) - 1):
        for k in range(n_sub):
            out.append(pts[i].lerp(pts[i + 1], k / n_sub))
    out.append(pts[-1])
    return out


def _neck_path(S, c, guide, extra):
    pts = []
    hc = "high_collar" in c["extras"]
    for p, n in S.around(guide, 0.004, extra):
        if hc and 1.44 < p.z < 1.535:
            p = p + n * 0.013
        pts.append(p)
    return _smooth_path(pts, 2)


def build(B, c, S, hc, r):
    tok = c["token"]
    ex = c["extras"]
    anchors = {}
    pr, pl = bone_head("prop.R"), bone_head("prop.L")
    if "glasses" in ex:               # 苏砚：无框细眼镜（细线）
        for sx in (1, -1):
            e = ell_point(hc, r, (sx * 0.40, -1, 0.10)) + Vector((0, -0.013, 0.002))
            ring = [e + Vector((math.cos(a) * 0.021, 0, math.sin(a) * 0.015))
                    for a in [2 * math.pi * k / 8 for k in range(9)]]
            B.tube(ring, 0.0016, R_HEAD, "metal", sides=3)
            ear = ell_point(hc, r, (sx, 0.05, 0.08)) + Vector((sx * 0.004, 0, 0))
            out = e + Vector((sx * 0.021, 0, 0.002))
            B.tube([out, out.lerp(ear, 0.5) + Vector((sx * 0.004, 0, 0)), ear], 0.0016, R_HEAD, "metal", sides=3)
        a = ell_point(hc, r, (0.40, -1, 0.10)) + Vector((-0.021, -0.013, 0.004))
        b = ell_point(hc, r, (-0.40, -1, 0.10)) + Vector((0.021, -0.013, 0.004))
        B.tube([a, (a + b) / 2 + Vector((0, -0.004, 0.004)), b], 0.0018, R_HEAD, "metal", sides=3)
    if "coat" in ex:                  # 林知晚：白大褂下摆（前襟开口，双面）
        n, levels = 20, [0.99, 0.86, 0.73, 0.61]
        base = []
        for k in range(n):
            a = 2 * math.pi * k / n
            d = Vector((math.sin(a), -math.cos(a), 0))
            p, _ = S.hit((0, 0.008, 0.99), d)
            base.append((d, (p - Vector((0, 0.008, 0.99))).length))
        rings = []
        for z in levels:
            t = (0.99 - z) / 0.38
            rings.append([Vector((0, 0.008, z)) + d * (r0 * (1 + 0.32 * t) + 0.011) for d, r0 in base])
        bm = B.bm
        vr = [[bm.verts.new(p) for p in ring] for ring in rings]
        faces = []
        for i in range(len(vr) - 1):
            for k in range(n):
                kk = (k + 1) % n
                mid = 360.0 * (k + 0.5) / n
                if min(mid, 360 - mid) < 16:          # 前襟开口
                    continue
                faces.append(bm.faces.new((vr[i][k], vr[i][kk], vr[i + 1][kk], vr[i + 1][k])))
        for f in faces:
            f.normal_update()
            cc = f.calc_center_median()
            if f.normal.dot(Vector((cc.x, cc.y - 0.008, 0))) < 0:
                f.normal_flip()
        allv = [v for ring in vr for v in ring]
        B.tag(allv, R_COAT, "coat")
        res = bmesh.ops.duplicate(bm, geom=faces)
        nv = [g for g in res["geom"] if isinstance(g, bmesh.types.BMVert)]
        nf = [g for g in res["geom"] if isinstance(g, bmesh.types.BMFace)]
        for v in nv:
            off = Vector((v.co.x, v.co.y - 0.008, 0))
            v.co -= off.normalized() * 0.004
        bmesh.ops.reverse_faces(bm, faces=nf)
        B.tag(nv, R_COAT, "coat")

    if tok == "wrench":               # 老周：腰间合金扳手（收起）/ 手持
        p, n = S.hit((0, 0.0, 0.86), (-1, -0.25, 0))
        rot = frame_from_axis((0, 0, 1), n)
        o = p + n * 0.012 + Vector((0, 0, -0.035))
        _place(B, o, rot, WRENCH, R_HOLSTER)
        anchors["stow"] = ("R", tuple(o + Vector((0, 0, 0.05))))
        rot, d, x = _hand_frame("R")          # 手持：握住手柄下段，扳手沿手指方向伸出
        _place(B, pr + d * 0.05, rot, WRENCH, R_PROP_R)
    elif tok == "stethoscope":        # 林知晚：颈上旧听诊器（挂颈，不切换）
        guide = [(25, 1.20), (45, 1.30), (75, 1.41), (110, 1.47), (150, 1.475), (180, 1.475), (210, 1.475),
                 (250, 1.47), (285, 1.41), (315, 1.30), (335, 1.22)]
        path = _neck_path(S, c, guide, 0.007)
        B.tube(path, 0.0045, R_NECK, "dark", sides=4)
        end = path[-1]
        p, n = S.hit((0, 0, end.z - 0.03), (end.x, end.y, 0))
        rot = frame_from_axis(n, (0, 0, 1))
        cp = p + n * 0.008
        B.cyl(cp, 0.018, 0.009, R_CHEST, "metal", seg=10, rot=rot)
        B.tube([end, cp + Vector((0, 0, 0.012))], 0.0045, R_NECK, "dark", sides=4)
        st = path[0]
        B.sphere(st + Vector((0.006, -0.004, -0.008)), (0.006, 0.006, 0.006), R_CHEST, "metal", 6, 4)
        B.sphere(st + Vector((-0.006, -0.004, -0.010)), (0.006, 0.006, 0.006), R_CHEST, "metal", 6, 4)
        anchors["chest"] = ("R", tuple(cp))
    elif tok == "datacard":           # 苏砚：右胸袋数据卡（左胸是徽章）
        p, n = S.hit((-0.085, 0.0, 1.30), (-0.12, -1, 0))
        rot = frame_from_axis((0, 0, 1), n)
        B.box(p + n * 0.003, (0.072, 0.006, 0.08), R_CHEST, "pocket", rot=rot)
        B.box(p + n * 0.0065 + Vector((0, 0, 0.033)), (0.074, 0.004, 0.014), R_CHEST, "red", rot=rot)
        sc = p + n * 0.002 + Vector((0, 0, 0.03))
        B.box(sc, (0.05, 0.003, 0.07), R_HOLSTER, "card", rot=rot)
        anchors["stow"] = ("R", tuple(sc + Vector((0, 0, 0.03))))
        rot, d, x = _hand_frame("R")
        _place(B, pr + d * 0.05, rot, [("box", (0, 0, 0), (0.003, 0.054, 0.085), "card"),
                                       ("box", (0, 0, 0.03), (0.0036, 0.054, 0.008), "cardline")], R_PROP_R)
    elif tok == "seedvial":           # 阿荔：腰包里的稻种玻璃瓶
        p, n = S.hit((0, 0.0, 0.93), (-0.55, -1, 0))
        rot = frame_from_axis((0, 0, 1), n)
        pc = p + n * 0.024
        B.box(pc, (0.075, 0.045, 0.065), R_HIPS, "olive", rot=rot)
        B.box(pc + n * 0.003 + Vector((0, 0, 0.03)), (0.079, 0.047, 0.012), R_HIPS, "olive", rot=rot)
        vial = [("cyl", (0, 0, 0), (0.011, 0.05, 8), "glass"), ("cyl", (0, 0, 0.03), (0.0125, 0.012, 8), "cork"),
                ("sph", (0.0, -0.0105, -0.004), (0.0035, 0.0035, 0.008), "seed")]
        o = pc + Vector((0, 0, 0.045))
        _place(B, o, rot, vial, R_HOLSTER)
        anchors["stow"] = ("R", tuple(o + Vector((0, 0, 0.03))))
        hrot, d, x = _hand_frame("R")
        _place(B, pr + d * 0.055, hrot, vial, R_PROP_R)
    elif tok == "ledger":             # 陈默：挎包里的账本 + 铅笔
        p, n = S.hit((0, 0.0, 0.94), (1, -0.08, 0))
        bc = p + Vector((0.03, 0, 0))
        B.box(bc, (0.05, 0.20, 0.16), R_HIPS, "leather")
        B.box(bc + Vector((0.004, 0, 0.055)), (0.056, 0.205, 0.055), R_HIPS, "leather")
        B.box(bc + Vector((0.032, -0.0, 0.04)), (0.004, 0.03, 0.02), R_HIPS, "metal")
        # 斜挎背带：左胯包 → 胸前 → 右肩 → 背后 → 左胯
        front = [Vector((0.17, -0.06, 1.0)).lerp(Vector((-0.12, -0.05, 1.42)), i / 8) for i in range(9)]
        back = [Vector((-0.12, 0.05, 1.42)).lerp(Vector((0.17, 0.07, 1.0)), i / 8) for i in range(9)]
        pts, nors = [], []
        for q in front:
            hp, hn = S.hit((0, 0, q.z), (q.x, q.y, 0))
            pts.append(hp)
            nors.append(hn)
        tp, _ = S.hit((-0.13, 0.0, 1.62), (0, 0, -1), 0.0)
        pts.append(tp)
        nors.append(Vector((0, 0, 1)))
        for q in back:
            hp, hn = S.hit((0, 0, q.z), (q.x, q.y, 0))
            pts.append(hp)
            nors.append(hn)
        B.ribbon(pts, nors, 0.03, R_TORSO, "leather", lift=0.005)
        B.box(bc + Vector((0, 0.02, 0.09)), (0.024, 0.13, 0.03), R_HOLSTER, "book")
        B.cyl(bc + Vector((0, -0.07, 0.10)), 0.004, 0.05, R_HOLSTER, "wood", seg=6)
        anchors["stow"] = ("L", tuple(bc + Vector((0, 0, 0.11))))
        rot, d, x = _hand_frame("L")
        _place(B, pl, rot, [("box", (0.030, 0, 0.02), (0.014, 0.17, 0.13), "book"),
                            ("box", (0.038, 0, 0.02), (0.004, 0.16, 0.12), "paper")], R_PROP_L)
        rot, d, x = _hand_frame("R")
        _place(B, pr + d * 0.04, rot, [("cyl", (0, 0, 0), (0.0035, 0.12, 6), "wood"),
                                       ("cyl", (0, 0, 0.062), (0.002, 0.006, 6), "dark")], R_PROP_R)
    elif tok == "key":                # 陆野：颈上钥匙 + 链（挂颈，不切换）
        guide = [(0, 1.255), (35, 1.32), (70, 1.42), (110, 1.475), (150, 1.48), (180, 1.48), (210, 1.48),
                 (250, 1.475), (290, 1.42), (325, 1.32), (360, 1.255)]
        path = _neck_path(S, c, guide, 0.004)
        B.tube(path, 0.0028, R_NECK, "steel", sides=4)
        p, n = S.hit((0, 0, 1.225), (0, -1, 0))
        rot = frame_from_axis((0, 0, 1), n)
        k0 = p + n * 0.006
        _place(B, k0, rot, [("cylY", (0, 0, 0.012), (0.011, 0.004, 8), "metal"),
                            ("box", (0, 0, -0.02), (0.008, 0.004, 0.05), "metal"),
                            ("box", (0.007, 0, -0.038), (0.008, 0.004, 0.012), "metal")], R_CHEST)
        anchors["chest"] = ("R", tuple(k0))
    if "reading_glasses" in ex:       # 陈默：颈挂老花镜绳
        guide = [(0, 1.29), (40, 1.35), (75, 1.43), (110, 1.47), (150, 1.475), (180, 1.475), (210, 1.475),
                 (250, 1.47), (285, 1.43), (320, 1.35), (360, 1.29)]
        path = _neck_path(S, c, guide, 0.006)
        B.tube(path, 0.002, R_NECK, "dark", sides=3)
        p, n = S.hit((0, 0, 1.27), (0, -1, 0))
        for sx in (1, -1):
            e = p + n * 0.008 + Vector((sx * 0.02, 0, 0))
            ring = [e + Vector((math.cos(a) * 0.017, 0, math.sin(a) * 0.012))
                    for a in [2 * math.pi * k / 8 for k in range(9)]]
            B.tube(ring, 0.0022, R_CHEST, "dark", sides=3)
    return anchors
