# -*- coding: utf-8 -*-
"""Greebles (hatches, vents, domes, whips, rivets, walkway marks) and repair patch plates."""
import math, random
from mathutils import Vector
from .core import MB, lerp, T, R, S, frame
from .shapes import hull_pt, hull_nrm, th_side, th_top, th_bot, on_hull, top_frame, bot_frame, side_frame
from . import prims as G
from . import params as P

BEV = ("BEVEL", {"width": 0.015, "segments": 1, "limit_method": 'ANGLE', "harden_normals": True})
WN = ("WEIGHTED_NORMAL", {"keep_sharp": True})


def hatch(mb, M, w, l):
    G.rrect_ring(mb, M, l, w, 0.08, 0.04, 0.012, "M_PaintDark")
    G.box(mb, M @ T(l * 0.32, 0, 0.03), 0.06, w * 0.35, 0.05, "M_StructGray")


def vent(mb, M, w, l, n=7):
    G.box(mb, M, l, w, 0.06, "M_StructGray", z0=True)
    for k in range(n):
        G.box(mb, M @ T(-l * 0.4 + k * l * 0.8 / (n - 1), 0, 0.06), 0.05, w * 0.8, 0.05, "M_DarkMetal")


def whip(mb, M, h):
    G.cyl(mb, M, 0.06, 0.12, "M_StructGray", 8)
    G.cyl(mb, M, 0.02, h, "M_StructGray", 6, r2=0.008)


def dome(mb, M, r, mat="M_DarkMetal"):
    G.cyl(mb, M @ T(0, 0, -0.05), r + 0.06, 0.08, "M_StructGray", 16)
    G.sphere(mb, M, r, mat, 16, 5, hemi=True)


def build_greebles():
    mb = MB("GRB_hull")
    # --- top: hull shoulders outboard of the upper-deck fairing ----------
    for x, y in ((14.3, 5.0), (20.6, -5.0), (31.4, 4.3), (31.4, -4.3), (24.0, 5.0)):   # v4.2: clear of the pylon fillets
        hatch(mb, top_frame(x, y, 0.005), 1.0, 1.5)
    vent(mb, top_frame(16.4, -5.3, -0.01), 0.6, 2.1, 11)
    vent(mb, top_frame(27.6, 5.2, -0.01), 0.5, 0.9, 5)
    for x in [15.5 + 1.0 * k for k in range(15)]:        # walkway edge marks along the hump foot
        for y in (P.FAIR_HW + 0.4, -P.FAIR_HW - 0.4):
            G.box(mb, top_frame(x, y, 0.004), 0.5, 0.08, 0.01, "M_HazardY")
    for x, y, h in ((33.6, 2.0, 1.2), (33.9, -2.1, 0.8)):
        whip(mb, top_frame(x, y, -0.02), h)
    for x, y, r in ((16.2, 5.6, 0.22),):
        dome(mb, top_frame(x, y, 0.0), r)
    # --- sides ---------------------------------------------------------
    for side in (-1, 1):
        for x, za, zb in ((4.0, -4.2, 4.6), (36.0, -3.8, -0.6)):     # rivet bands
            for k in range(60):
                z = lerp(za, zb, k / 59)
                G.cyl(mb, side_frame(x, z, side, -0.01), 0.035, 0.03, "M_StructGray", 6, caps=(False, True))
        if side > 0:                                     # port C deck service hatches (stbd has windows)
            for x, w, l in ((19.4, 0.9, 1.4), (20.9, 0.9, 0.9), (24.2, 1.1, 2.2), (30.8, 0.8, 1.2)):
                hatch(mb, side_frame(x, -3.3, side, 0.005), w, l)
        for x, l in ((19.0, 1.8), (20.6, 0.7), (27.8, 1.2)):
            vent(mb, side_frame(x, -4.15, side, -0.01), 0.45, l, 6)
    for x, z, w, l in ((18.3, 1.95, 0.8, 2.2), (20.0, 1.95, 0.8, 0.9), (25.1, 2.1, 1.1, 1.6), (31.5, 0.4, 0.8, 1.8)):
        hatch(mb, side_frame(x, z, 1, 0.005), w, l)       # port equipment bay doors (few windows here)
    # --- bottom --------------------------------------------------------
    for x, y in ((31.6, 2.6), (31.6, -2.6), (10.5, 1.6), (10.5, -1.6), (28.0, 0.0), (5.0, 0.0)):   # v4.3: fwd pair moved off the new front bays
        vent(mb, bot_frame(x, y, -0.01), 0.7, 1.3)
    for x, y, r in ((34.4, 0.0, 0.35), (30.5, 1.0, 0.2), (30.5, -1.0, 0.2), (40.0, 0.0, 0.3), (6.0, 2.2, 0.25)):
        dome(mb, bot_frame(x, y, 0.0), r)
    for x, y in ((10.0, 0.0), (28.6, 0.0)):
        G.box(mb, bot_frame(x, y, -0.02) @ T(0, 0, 0.35), 1.1, 0.06, 0.7, "M_StructGray")
    # --- stern engine section: radial structure ribs on the inner block, equipment on the step ----
    aux = (0.72, math.pi - 0.72, math.pi + 0.72, 2 * math.pi - 0.72)
    for k in range(20):
        th = 2 * math.pi * (k + 0.5) / 20
        if min(abs(((th - a + math.pi) % (2 * math.pi)) - math.pi) for a in aux) < 0.26:
            continue
        p = hull_pt(0.0, th, 0.645)
        n = hull_nrm(0.0, th); n = Vector((0, n.y, n.z)).normalized()
        M = frame(Vector((-0.62, p.y, p.z)), n, (1, 0, 0))
        G.box(mb, M, 0.5, 0.12, 0.2, "M_StructGray", z0=True)
    # dark structural frame ring on the stern step + radial gussets
    s0, s1 = P.STERN_FRAME
    nr = 64
    ring = [(hull_pt(0.0, 2 * math.pi * j / nr, s0), hull_pt(0.0, 2 * math.pi * j / nr, s1)) for j in range(nr)]
    vs = [Vector((-0.39, a.y, a.z)) for a, b in ring] + [Vector((-0.39, b.y, b.z)) for a, b in ring]
    mb.add(vs, [(j, (j + 1) % nr, nr + (j + 1) % nr, nr + j) for j in range(nr)], "M_StructGray", False)
    for k in range(16):
        th = 2 * math.pi * (k + 0.5) / 16
        if min(abs(((th - a + math.pi) % (2 * math.pi)) - math.pi) for a in aux) < 0.3:
            continue
        a, b = hull_pt(0.0, th, s0 + 0.01), hull_pt(0.0, th, s1 - 0.01)
        c = (a + b) / 2
        d = b - a
        M = frame(Vector((-0.39, c.y, c.z)), (-1, 0, 0), (0, d.y, d.z))
        G.box(mb, M, d.length, 0.14, 0.16, "M_DarkMetal", z0=True)
    for th, l, w in ((math.pi / 2, 1.6, 0.42), (1.5 * math.pi, 1.3, 0.4), (0.0, 0.9, 0.5), (math.pi, 0.9, 0.5)):
        p = hull_pt(0.0, th, 0.84)
        n = hull_nrm(0.0, th); tg = Vector((0, -n.z, n.y))
        M = frame(Vector((-0.4, p.y, p.z)), (-1, 0, 0), tg)
        G.box(mb, M, l, w, 0.16, "M_StructGray", z0=True)
        for q in range(int(l / 0.22)):
            G.box(mb, M @ T(-l / 2 + 0.15 + q * 0.22, 0, 0.16), 0.06, w * 0.7, 0.04, "M_DarkMetal")
    for th in (math.pi / 2 - 0.5, math.pi / 2 + 0.5):                 # stern hatches on the outer chamfer
        p = hull_pt(0.0, th, 0.95)
        M = frame(Vector((-0.2, p.y, p.z)), (-1, 0.0, 0.0), (0, 1, 0))
        G.rrect_ring(mb, M, 0.9, 0.5, 0.06, 0.04, 0.02, "M_PaintDark")
    # --- nose ----------------------------------------------------------
    G.cyl(mb, T(44.75, 0, P.TIP_ZC) @ R(90, 'Y'), 0.42, 0.4, "M_StructGray", 24, r2=0.14)      # nose sensor
    G.cyl(mb, T(45.1, 0, P.TIP_ZC) @ R(90, 'Y'), 0.03, 0.9, "M_StructGray", 6, r2=0.012)       # pitot probe
    for s in (-1, 1):
        G.tube(mb, [hull_pt(42.0, th_side(42.0, -1.7, s)), hull_pt(42.0, th_side(42.0, -1.7, s)) + Vector((1.0, s * 0.2, 0))],
               0.025, "M_StructGray", 6)
    return mb.build(mods=[BEV, WN])


def build_lamps():
    em = MB("EMI_hull_lamps")
    for s in (-1, 1):
        M = side_frame(41.6, -1.75, s, 0.02)
        G.rrect(em, M, 0.5, 0.22, 0.1, "E_Lamp")
    G.sphere(em, bot_frame(33.9, 0.0, 0.02), 0.12, "E_Lamp", 10, 4)
    # v4.2 (R9.8): row of small blue lamps along the lower bow edge, just under the jaw / chine line
    bl = MB("EMI_bow_lamps")
    for s in (-1, 1):
        for x in P.BOW_LAMPS:
            th = -P.BOW_LAMP_TH if s > 0 else math.pi + P.BOW_LAMP_TH
            M = on_hull(x, th, 0.02, (1, 0, 0))
            G.rrect(bl, M, 0.34, 0.12, 0.05, "E_BowLamp")
    bl.build(fx=False)
    for th in (math.pi / 2 - 0.28, math.pi / 2 + 0.28):
        p = hull_pt(0.0, th, 0.86)
        G.sphere(em, frame((-0.42, p.y, p.z), (-1, 0, 0)), 0.12, "E_NavRed", 8, 4)
    return em.build(fx=False)


def _patch(mb, x0, x1, t0, t1, mat="M_HullPatch"):
    F = lambda u, v: hull_pt(lerp(x0, x1, u), lerp(t0, t1, v))
    N = lambda u, v: hull_nrm(lerp(x0, x1, u), lerp(t0, t1, v))
    G.slab(mb, F, N, 6, 6, 0.035, mat, 0.0)
    n = 10
    for k in range(n):
        for u, v in ((k / n, 0.06), (k / n, 0.94), (0.04, k / n), (0.96, k / n)):
            p, nn = F(u, v), N(u, v)
            G.cyl(mb, frame(p + nn * 0.03, nn), 0.03, 0.025, "M_StructGray", 6, caps=(False, True))


def build_patches():
    mb = MB("HULL_repair_patches")
    _patch(mb, 4.2, 5.9, th_side(5.0, 3.5, -1), th_side(5.0, 0.5, -1))
    _patch(mb, 1.0, 3.6, math.radians(103), math.radians(122))
    _patch(mb, 0.9, 3.4, th_side(2.0, -0.2, -1), th_side(2.0, -1.5, -1))
    _patch(mb, 15.6, 19.0, th_bot(17.0, -6.0), th_bot(17.0, -4.6))
    _patch(mb, 21.0, 23.0, th_bot(22.0, -5.8), th_bot(22.0, -4.5))
    return mb.build(mods=[WN])
