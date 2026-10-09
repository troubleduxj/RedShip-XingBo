# -*- coding: utf-8 -*-
"""Fuselage loft, cockpit canopy, oath-red stripe."""
import math
from mathutils import Vector
from .core import MB, clamp, lerp
from .shapes import section, hull_pt, hull_nrm, th_side
from . import prims as G
from . import params as P

SUBD = ("SUBSURF", {"levels": 1, "render_levels": 2})


def stations():
    xs = sorted(P.STERN_STEPS)                                       # stepped / chamfered stern section
    xs += [(0.25 * i, 1.0) for i in range(0, 17)]                    # 0..4
    xs += [(4.0 + 0.75 * i, 1.0) for i in range(1, 41)]             # 4..34
    xs += [(34.0 + 0.3 * i, 1.0) for i in range(1, 35)]             # 34..44.2
    for k in range(1, 6):
        a = math.pi / 2 * k / 6
        xs.append((P.X_NOSE_END + (P.HULL_LEN - P.X_NOSE_END) * math.sin(a), math.cos(a)))
    return xs


def build_fuselage():
    mb = MB("HULL_fuselage")
    N = P.HULL_RING
    st = stations()
    verts, faces = [], []
    for x, s in st:
        xs = min(max(x, 0.0), P.X_NOSE_END)
        for j in range(N):
            verts.append(hull_pt(x, 2 * math.pi * j / N, s, xs))
    fm = []
    for i in range(len(st) - 1):
        for j in range(N):
            k = (j + 1) % N
            faces.append((i * N + j, i * N + k, (i + 1) * N + k, (i + 1) * N + j))
            fm.append(ring_mat(2 * math.pi * (j + 0.5) / N))
    rear = len(verts)
    verts.append(Vector((min(P.STERN_STEPS)[0] - 0.02, 0, section(0.0)[5])))
    tip = len(verts)
    verts.append(Vector((P.HULL_LEN, 0, section(P.X_NOSE_END)[5])))
    last = (len(st) - 1) * N
    for j in range(N):
        k = (j + 1) % N
        faces.append((rear, k, j))
        faces.append((tip, last + j, last + k))
        fm += ["M_HullWhite", ring_mat(2 * math.pi * (j + 0.5) / N)]
    mb.add(verts, faces, "M_HullWhite", True, fmats=fm)
    return mb.build(mods=[SUBD])


def ring_mat(th):
    """v4.2 two-tone (R9.9): white above the chine, dark tile belt below it, dark-grey belly tiles."""
    if not P.BELT_ON:
        return "M_HullWhite"
    th %= 2 * math.pi
    if th <= math.pi:
        return "M_HullWhite"
    b = th - math.pi if th < 1.5 * math.pi else 2 * math.pi - th      # angle below the chine
    return "M_HullBelt" if b < P.BELT_TH else "M_HullBelly"


# ---------------------------------------------------------------- canopy
def _th_low(x, zedge):
    return th_side(x, zedge, +1)


def canopy_pt(u, v, d=0.0, lift=0.015):
    """u in [0,1] rear->front, v in [-1,1] stbd edge->top->port edge; d expands (m)."""
    xr = P.CANOPY_X0 + 1.8 * abs(v) ** 1.5 - d
    xf = P.CANOPY_X1 - 1.1 * abs(v) ** 2 + d
    x = lerp(xr, xf, u)
    tl = _th_low(x, P.CANOPY_ZLOW - d)
    th = math.pi / 2 - v * (math.pi / 2 - tl)
    return hull_pt(x, th) + hull_nrm(x, th) * lift


def build_canopy():
    glass = MB("GLASS_canopy")
    G.grid(glass, lambda u, v: canopy_pt(u, 1 - 2 * v), 30, 40, "M_Glass")
    gob = glass.build(fx=False)
    fr = MB("CANOPY_frame")
    n = 48
    # border
    loop = [(0.0, -1 + 2 * k / n) for k in range(n)] + [(k / n * 1.0, 1.0) for k in range(n)] + \
           [(1.0, 1 - 2 * k / n) for k in range(n)] + [(1 - k / n, -1.0) for k in range(n + 1)]
    # v4.2 (R9.8): glass flush with the skin, frame bars half-sunk (inlaid) instead of proud tubes
    G.tube(fr, [canopy_pt(u, v, 0.0, 0.02) for u, v in loop], 0.075, "M_StructGray", 8)
    for vv in (-0.5, 0.0, 0.5):                                   # mullions
        G.tube(fr, [canopy_pt(k / 30, vv, 0.0, 0.015) for k in range(31)], 0.05, "M_StructGray", 6)
    G.tube(fr, [canopy_pt(0.42, -1 + 2 * k / 60, 0.0, 0.015) for k in range(61)], 0.05, "M_StructGray", 6)
    fob = fr.build()
    red = MB("CANOPY_trim_red")
    m = len(loop)
    inner = [canopy_pt(u, v, 0.12, 0.012) for u, v in loop]
    outer = [canopy_pt(u, v, 0.38, 0.012) for u, v in loop]
    vs = inner + outer
    fs = [(m + i, i, i + 1, m + i + 1) for i in range(m - 1)]
    red.add(vs, fs, "M_OathRed", True, out=HULL_OUT)
    rob = red.build()
    return gob, fob, rob


def HULL_OUT(c):
    """Approximate outward direction from the hull axis."""
    return Vector((0.0, c.y, c.z - P.Z_CENTER))


# ---------------------------------------------------------------- chine strake (R1)
def _chine_gap(x, side):
    if side < 0 and P.DINING_X[0] - 0.35 < x < P.DINING_X[1] + 0.35:
        return True
    if side > 0 and P.AIRLOCK_X[0] - 0.75 < x < P.AIRLOCK_X[1] + 0.75:
        return True
    return False


def build_chine():
    """Hard horizontal chine strake along the widest line: white upper face, dark under-shadow."""
    mb = MB("HULL_chine")
    for side in (-1, 1):
        th0 = 0.0 if side > 0 else math.pi
        xs = [5.2 + 0.3 * i for i in range(int((43.9 - 5.2) / 0.3) + 1)]
        run = []
        for x in xs + [None]:
            if x is None or _chine_gap(x, side):
                if len(run) > 1:
                    n = len(run)
                    vs = [p for q in run for p in q]
                    fs, fm = [], []
                    for i in range(n - 1):
                        a, b = 4 * i, 4 * (i + 1)
                        fs += [(a, b, b + 1, a + 1), (a + 1, b + 1, b + 2, a + 2), (a + 2, b + 2, b + 3, a + 3)]
                        fm += ["M_HullWhite", "M_StructGray", "M_StructGray"]
                    fs += [(0, 1, 2, 3), (4 * (n - 1) + 3, 4 * (n - 1) + 2, 4 * (n - 1) + 1, 4 * (n - 1))]
                    fm += ["M_StructGray"] * 2
                    mb.add(vs, fs, "M_HullWhite", False, fmats=fm, out=HULL_OUT)
                run = []
                continue
            taper = clamp((x - 5.2) / 1.5) * (1 - 0.55 * clamp((x - 36.0) / 7.9)) * (1 - clamp((x - 43.0) / 0.9))
            w = max(P.CHINE_W * taper, 0.01)
            p, n = hull_pt(x, th0), hull_nrm(x, th0)
            up = Vector((0, 0, 1))
            run.append((p + up * 0.16 - n * 0.02, p + n * w + up * 0.015, p + n * (w - 0.03) - up * 0.05,
                        p - up * 0.12 - n * 0.02))
    return mb.build()


# ---------------------------------------------------------------- stripe
def build_stripe():
    mb = MB("PAINT_oath_stripe")
    for side in (-1, 1):
        xs = [4.0 + 0.3 * i for i in range(0, 133)]
        top, bot = [], []
        segs = []
        for x in xs:
            if x > 43.6:
                break
            if side < 0 and len(P.DINING_BANDS) > 1 and P.DINING_X[0] - 0.25 < x < P.DINING_X[1] + 0.25:
                segs.append(None)          # v4.3: only the old low C-deck band cut the stripe
                continue
            a, zt, zb, _, _, zc = section(min(x, P.X_NOSE_END))
            zm = zc - min(P.Z_CHINE - P.STRIPE_Z, 0.5 * (zc - zb))
            w = P.STRIPE_W * clamp((x - 4.0) / 1.2) * (1 - 0.72 * clamp((x - 30) / 13.6))
            w = max(w, 0.02)
            t1, t2 = th_side(x, zm + w / 2, side), th_side(x, zm - w / 2, side)
            segs.append((hull_pt(x, t1) + hull_nrm(x, t1) * 0.025, hull_pt(x, t2) + hull_nrm(x, t2) * 0.025))
        run = []
        for s in segs + [None]:
            if s is None:
                if len(run) > 1:
                    vs = [p for pr in run for p in pr]
                    fs = [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(len(run) - 1)]
                    mb.add(vs, fs, "M_OathRed", True, out=HULL_OUT)
                run = []
            else:
                run.append(s)
    return mb.build()
