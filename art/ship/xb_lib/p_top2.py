# -*- coding: utf-8 -*-
"""Broken mother-ship docking ring + swept vertical fin with emissive grilles."""
import math, random
from mathutils import Vector
from .core import MB, clamp, lerp, T, R, frame
from .shapes import deck_top as z_top, top_frame
from . import prims as G
from . import params as P


def build_dock_ring():
    rnd = random.Random(5)
    mb = MB("DOCK_ring_broken")
    cx, cy = P.DOCK_X, P.DOCK_Y
    ro, ri, H = P.DOCK_R_OUT, P.DOCK_R_IN, 0.75
    a0, a1 = math.radians(2), math.radians(178)          # surviving arc (port/outboard half)
    n = 90
    cols = []
    for k in range(n + 1):
        a = lerp(a0, a1, k / n)
        e = min(a - a0, a1 - a) / math.radians(34)          # 0 at broken ends
        h = H * (0.25 + 0.75 * clamp(e)) * (1 - (0.45 * rnd.random() if e < 1 else 0))
        jr = (rnd.random() - 0.5) * 0.12 if e < 1 else 0.0
        col = []
        for r, top in ((ri + jr, False), (ro, False), (ro, True), (ri + jr, True)):
            x, y = cx + r * math.cos(a), cy + r * math.sin(a)
            zb = z_top(x, y) - 0.25
            col.append(Vector((x, y, zb + (0.25 + h if top else 0.0))))
        cols.append(col)
    v = [p for c in cols for p in c]
    f = []
    for k in range(n):
        for q in range(4):
            q2 = (q + 1) % 4
            f.append((k * 4 + q, k * 4 + q2, (k + 1) * 4 + q2, (k + 1) * 4 + q))
    f.append((0, 1, 2, 3))
    f.append((n * 4 + 3, n * 4 + 2, n * 4 + 1, n * 4))
    mb.add(v, f, "M_StructGray", True, recalc=True)
    # red collar band on outer wall
    for k in range(n):
        a = lerp(a0, a1, (k + 0.5) / n)
        if min(a - a0, a1 - a) < math.radians(30):
            continue
    # latch claws
    for a in [math.radians(d) for d in (20, 60, 100, 140, 175)]:
        x, y = cx + (ro + 0.08) * math.cos(a), cy + (ro + 0.08) * math.sin(a)
        M = frame((x, y, z_top(x, y) + 0.55), (0, 0, 1), (math.cos(a), math.sin(a), 0))
        G.box(mb, M, 0.3, 0.35, 0.5, "M_DarkMetal")
        G.box(mb, M @ T(0.12, 0, 0.3), 0.18, 0.28, 0.14, "M_OathRed")
    # remnant stubs of the torn-away half, jagged
    for k in range(7):                                    # sparse sheared bolt stubs where the half tore off
        a = lerp(a1 + 0.35, a0 + 2 * math.pi - 0.35, (k + 0.5) / 7) + rnd.uniform(-0.1, 0.1)
        x, y = cx + (ro + ri) / 2 * math.cos(a), cy + (ro + ri) / 2 * math.sin(a)
        M = frame((x, y, z_top(x, y) - 0.05), (0, 0, 1), (-math.sin(a), math.cos(a), 0)) @ R(rnd.uniform(-25, 25), 'X')
        G.box(mb, M, 0.22, 0.18, 0.06 + 0.1 * rnd.random(), "M_DarkMetal", z0=True)
    # sealed hatch disc + hazard ring inside
    zc = z_top(cx, cy)
    G.cyl(mb, T(cx, cy, zc - 0.2), ri - 0.05, 0.32, "M_StructGray", 40)
    G.cyl(mb, T(cx, cy, zc + 0.1), ri - 0.45, 0.06, "M_DarkMetal", 32)
    for k in range(12):
        a = 2 * math.pi * k / 12
        G.box(mb, T(cx + (ri - 0.25) * math.cos(a), cy + (ri - 0.25) * math.sin(a), zc + 0.13) @ R(math.degrees(a), 'Z'),
              0.25, 0.22, 0.02, "M_HazardY" if k % 2 else "M_HazardK")
    # torn cables / pipes from break ends
    for a, sgn in ((a0, -1), (a1, 1)):
        for q in range(3):
            r = lerp(ri, ro, (q + 0.5) / 3)
            p0 = Vector((cx + r * math.cos(a), cy + r * math.sin(a), z_top(cx + r * math.cos(a), cy + r * math.sin(a)) + 0.2))
            tdir = Vector((-math.sin(a), math.cos(a), 0)) * sgn
            pts = [p0, p0 + tdir * 0.4 + Vector((0, 0, 0.25)), p0 + tdir * 0.8 + Vector((0, 0, 0.1 + 0.3 * rnd.random()))]
            G.tube(mb, pts, 0.05, "M_Copper" if q == 1 else "M_DarkMetal", 6)
    return mb.build()


def fin_sec(s):
    """-> (le, te, z, half-thickness scale) at span s. v4.2 (R9.6): inside the dorsal fillet zone the
    leading edge sweeps far forward along the spine (quadratic, tangent to the roof) and the root thickens,
    like a bomber's dorsal fin fillet."""
    z = lerp(P.FIN_ROOT_Z, P.FIN_TIP_Z, s)
    k = max(0.0, 1.0 - s / P.FIN_DORSAL_S) ** 2
    le = lerp(P.FIN_ROOT_LE, P.FIN_TIP_LE, s) + P.FIN_DORSAL_EXT * k
    te = lerp(P.FIN_ROOT_TE, P.FIN_TIP_TE, s)
    th = lerp(P.FIN_T_ROOT, P.FIN_T_TIP, s) * (1.0 + P.FIN_DORSAL_T * k)
    return le, te, z, th


def fin_surf(c, s, sg=1, lift=0.0):
    """Point on the fin surface at chord fraction c of the ACTUAL (filleted) chord."""
    le, te, z, th = fin_sec(s)
    return Vector((lerp(le, te, c), sg * (th * G.naca(c) + lift), z))


def fin_pt(c, s, sg=1, lift=0.0):
    """Point on the fin surface addressed by chord fraction c of the BASE (un-filleted) chord, so the
    grilles keep their v4.1 layout while lying on the real filleted surface."""
    le0, te0 = lerp(P.FIN_ROOT_LE, P.FIN_TIP_LE, s), lerp(P.FIN_ROOT_TE, P.FIN_TIP_TE, s)
    le, te, z, th = fin_sec(s)
    x = lerp(le0, te0, c)
    ca = (x - le) / (te - le)
    return Vector((x, sg * (th * G.naca(ca) + lift), z))


FIN_K = 22
FIN_S = [0.0, 0.03, 0.07, 0.12, 0.18, 0.25, 0.33, 0.42, 0.52, 0.64, 0.76, 0.88, 1.0]


def fin_ring():
    cs = [0.5 * (1 - math.cos(math.pi * k / FIN_K)) for k in range(FIN_K + 1)]
    return list(zip(cs + cs[-2:0:-1], [1] * (FIN_K + 1) + [-1] * (FIN_K - 1)))


def build_fin():
    mb = MB("FIN_vertical")
    ring = fin_ring()
    m = len(ring)
    v, f, fm = [], [], []
    for s in FIN_S:
        for c, sg in ring:
            v.append(fin_surf(c, s, sg))
    for i in range(len(FIN_S) - 1):
        for j in range(m):
            k = (j + 1) % m
            f.append((i * m + j, i * m + k, (i + 1) * m + k, (i + 1) * m + j))
            # oath-red leading edge, running down the dorsal fillet into the roof line
            fm.append("M_OathRed" if (ring[j][0] + ring[k][0]) / 2 < 0.07 else "M_HullWhite")
    f.append(tuple(range(m)))
    fm.append("M_HullWhite")
    f.append(tuple((len(FIN_S) - 1) * m + j for j in range(m)))
    fm.append("M_HullWhite")
    mb.add(v, f, "M_HullWhite", True, fmats=fm, recalc=True)
    fin = mb.build()
    # root blend fillet into the dorsal hump (R9.6)
    from .shapes import inside_hull, hull_closest
    from .fillet import span_fillet
    fl = MB("HULL_fin_fillet")
    span_fillet(fl, lambda j, s: fin_surf(ring[j][0], s, ring[j][1]), m, 0.0, 1.0, inside_hull, hull_closest,
                0.9, 0.45, centre_fn=lambda s: fin_surf(0.45, s, 0), xmin=0.3)
    fl.build()
    em, sl = MB("EMI_fin_grille"), MB("FIN_grille_slats")
    for sg in (-1, 1):
        c0, c1, s0, s1 = 0.34, 0.72, 0.22, 0.7
        G.grid(em, lambda u, v: fin_pt(lerp(c0, c1, u), lerp(s0, s1, v), sg, 0.012), 6, 8, "E_FinGrille",
               smooth=False)
        nsl = 12
        for k in range(nsl + 1):
            s = lerp(s0, s1, k / nsl)
            pts = [fin_pt(lerp(c0 - 0.02, c1 + 0.02, q / 6), s, sg, 0.05) for q in range(7)]
            G.tube(sl, pts, 0.035, "M_StructGray", 4)
        for c in (c0 - 0.02, c1 + 0.02):
            G.tube(sl, [fin_pt(c, lerp(s0, s1, q / 8), sg, 0.05) for q in range(9)], 0.05, "M_StructGray", 4)
        # fin tip light + small sensor
    G.sphere(sl, T(lerp(P.FIN_TIP_LE, P.FIN_TIP_TE, 0.4), 0, P.FIN_TIP_Z + 0.05), 0.12, "E_Lamp", 8, 4)
    G.cyl(sl, T(P.FIN_TIP_LE - 0.3, 0, P.FIN_TIP_Z - 0.1), 0.03, 0.55, "M_StructGray", 6, r2=0.01)
    return fin, em.build(fx=False), sl.build()
