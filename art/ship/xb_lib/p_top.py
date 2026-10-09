# -*- coding: utf-8 -*-
"""Dorsal (R5): upper-deck fairing, grouped service bays, round top hatch, walkway, dish,
observation bubble, sensor turret, oath mast + beacon."""
import math, random
from mathutils import Vector, Matrix
from .core import MB, clamp, lerp, sstep, spow, frame, T, R, S
from .shapes import z_top, deck_top, fair_z, fair_side, crest
from . import prims as G
from . import params as P

BEV1 = ("BEVEL", {"width": 0.02, "segments": 1, "limit_method": 'ANGLE', "harden_normals": True})
WN = ("WEIGHTED_NORMAL", {"keep_sharp": True})


def _fz(x, y):
    z = fair_z(x, y)
    return deck_top(x, y) if z is None else z


def panel_bay(mb, x0, x1, y0, y1, rnd, kind=0):
    """Recessed service-panel group: dark well, raised rim, sub-panels, grille, pipes, handles."""
    xc, yc = (x0 + x1) / 2, (y0 + y1) / 2
    L, W = x1 - x0, y1 - y0
    z = max(_fz(x0, y0), _fz(x1, y1), _fz(x0, y1), _fz(x1, y0), _fz(xc, yc)) + 0.01
    base = T(xc, yc, z)
    G.box(mb, base @ T(0, 0, -0.02), L, W, 0.04, "M_PaintDark", z0=True)            # well floor
    for sx in (-1, 1):                                                                 # rim
        G.box(mb, base @ T(sx * (L / 2 + 0.05), 0, 0), 0.1, W + 0.2, 0.09, "M_StructGray", z0=True)
    for sy in (-1, 1):
        G.box(mb, base @ T(0, sy * (W / 2 + 0.05), 0), L + 0.2, 0.1, 0.09, "M_StructGray", z0=True)
    n = 3 if L > 3.2 else 2
    pw = (L - 0.15 * (n + 1)) / n
    for i in range(n):
        cx = -L / 2 + 0.15 + pw / 2 + i * (pw + 0.15)
        h = 0.03 + 0.03 * ((i + kind) % 2)
        G.box(mb, base @ T(cx, 0, 0.02), pw, W - 0.3, h, "M_StructGray", z0=True)
        if (i + kind) % 3 == 0:                                                        # grille panel
            m = int(pw / 0.14)
            for k in range(m):
                G.box(mb, base @ T(cx - pw / 2 + 0.1 + k * (pw - 0.2) / max(m - 1, 1), 0, 0.02 + h),
                      0.05, W - 0.55, 0.04, "M_DarkMetal", z0=True)
        elif (i + kind) % 3 == 1:                                                      # access door + handle
            G.rrect_ring(mb, base @ T(cx, 0, 0.02 + h), pw - 0.3, W - 0.7, 0.06, 0.03, 0.012, "M_DarkMetal")
            G.box(mb, base @ T(cx + pw * 0.3, 0, 0.04 + h), 0.05, 0.3, 0.05, "M_HazardY")
        else:                                                                          # equipment can
            G.cyl(mb, base @ T(cx, 0, 0.02 + h) @ R(90, 'X') @ T(0, 0.22, -(W - 0.6) / 2), 0.2, W - 0.6,
                  "M_DarkMetal", 12)
    for q in range(2):                                                                 # pipe runs across the bay
        yy = -W / 2 + 0.35 + q * 0.28
        pts = [base @ Vector((-L / 2 - 0.3, yy, 0.0)), base @ Vector((-L / 2 + 0.1, yy, 0.16)),
               base @ Vector((L / 2 - 0.1, yy, 0.16)), base @ Vector((L / 2 + 0.3, yy, 0.0))]
        G.tube(mb, pts, 0.045, "M_Copper" if q == 0 else "M_StructGray", 6)
        for k in range(4):
            G.box(mb, base @ T(-L / 2 + 0.4 + k * (L - 0.8) / 3, yy, 0.16), 0.08, 0.14, 0.12, "M_DarkMetal")
    for sx, sy in ((-1, -1), (1, 1)):                                                  # hazard corner marks
        c = base @ T(sx * (L / 2 + 0.28), sy * (W / 2 + 0.28), 0.005)
        G.box(mb, c @ T(-sx * 0.2, 0, 0), 0.5, 0.1, 0.01, "M_HazardY")
        G.box(mb, c @ T(0, -sy * 0.2, 0), 0.1, 0.5, 0.01, "M_HazardY")


def side_panel(mb, side, x0, x1, d0, d1, kind):
    """Recessed panel group on the dorsal hump flank, d0 / d1 = depth below the local crest (v4.2: the
    hump is part of the hull, so heights follow its smooth roof line). kind 0 louvre bank, 1 access door,
    2 narrow conduit chase, 3 multi-door equipment bay."""
    xc = (x0 + x1) / 2
    z0, z1 = crest(xc) - d1, crest(xc) - d0
    xc, zc = (x0 + x1) / 2, (z0 + z1) / 2
    L, H = x1 - x0, z1 - z0
    M = fair_side(xc, zc, side, 0.0)
    G.box(mb, M @ T(0, 0, -0.03), L, H, 0.06, "M_PaintDark", z0=True)                      # recess floor
    for sy in (-1, 1):                                                                      # rim
        G.box(mb, M @ T(0, sy * (H / 2 + 0.04), 0), L + 0.16, 0.08, 0.07, "M_StructGray", z0=True)
    for sx in (-1, 1):
        G.box(mb, M @ T(sx * (L / 2 + 0.04), 0, 0), 0.08, H + 0.16, 0.07, "M_StructGray", z0=True)
    if kind == 0:
        n = int(L / 0.16)
        for k in range(n):
            G.box(mb, M @ T(-L / 2 + 0.1 + k * (L - 0.2) / max(n - 1, 1), 0, 0.03) @ R(18, 'Y'), 0.05, H - 0.16,
                  0.06, "M_DarkMetal", z0=True)
        G.box(mb, M @ T(0, -H / 2 - 0.16, 0.0), L * 0.5, 0.07, 0.015, "M_HazardY", z0=True)
    elif kind == 1:
        G.rrect_ring(mb, M @ T(0, 0, 0.03), L - 0.2, H - 0.18, 0.07, 0.035, 0.02, "M_StructGray")
        G.box(mb, M @ T(L * 0.3, 0, 0.05), 0.06, H * 0.35, 0.05, "M_HazardY")
        G.box(mb, M @ T(-L * 0.25, H * 0.15, 0.04), 0.3, 0.12, 0.02, "M_OathRed")
    elif kind == 2:
        for q in range(3):
            G.tube(mb, [M @ Vector((-L / 2 + 0.12 + q * (L - 0.24) / 2, -H / 2 - 0.1, 0.05)),
                        M @ Vector((-L / 2 + 0.12 + q * (L - 0.24) / 2, H / 2 + 0.1, 0.05))], 0.04,
                   ("M_Copper", "M_StructGray", "M_DarkMetal")[q], 6)
    else:
        ws = [0.38, 0.22, 0.4]
        tot = sum(ws)
        cx = -L / 2 + 0.06
        for w in ws:
            pw = (L - 0.12 - 0.08 * (len(ws) - 1)) * w / tot
            G.box(mb, M @ T(cx + pw / 2, 0, 0.0), pw, H - 0.14, 0.05 if w > 0.3 else 0.07, "M_StructGray", z0=True)
            if w < 0.3:
                for k in range(4):
                    G.box(mb, M @ T(cx + pw / 2, -H / 2 + 0.2 + k * (H - 0.4) / 3, 0.07), pw - 0.1, 0.04, 0.02,
                          "M_DarkMetal", z0=True)
            else:
                G.box(mb, M @ T(cx + pw * 0.8, 0, 0.05), 0.05, 0.22, 0.04, "M_DarkMetal")
            cx += pw + 0.08
    for sx in (-1, 1):                                                                      # corner bolts
        for sy in (-1, 1):
            G.cyl(mb, M @ T(sx * (L / 2 + 0.04), sy * (H / 2 + 0.04), 0.06), 0.03, 0.03, "M_DarkMetal", 6)


def build_dorsal_kit():
    rnd = random.Random(11)
    mb = MB("GRB_dorsal")
    # v4.3: dock ring moved to X 19.3 -> the small bay takes its old place (X 14.4-16.1)
    panel_bay(mb, 14.4, 16.1, 1.1, 2.9, rnd, 0)
    panel_bay(mb, 22.0, 25.8, -2.9, -0.95, rnd, 1)
    panel_bay(mb, 22.8, 25.4, 0.95, 2.9, rnd, 2)
    # walkway: anti-slip strip with yellow edge dashes (fwd run clear of the dock ring, aft run to the hatch)
    for xa, xb in ((14.2, 16.9), (21.6, 26.8)):
        L = xb - xa
        z = _fz((xa + xb) / 2, 0.0)
        G.box(mb, T((xa + xb) / 2, 0, z - 0.01), L, 1.0, 0.025, "M_PaintDark", z0=True)
        for k in range(int(L / 0.35)):
            G.box(mb, T(xa + 0.2 + k * 0.35, 0, z + 0.012), 0.08, 0.8, 0.012, "M_StructGray", z0=True)
        for s in (-1, 1):
            for k in range(int(L / 0.8)):
                G.box(mb, T(xa + 0.3 + k * 0.8, s * 0.62, z - 0.005), 0.42, 0.07, 0.02, "M_HazardY", z0=True)
    # fairing side walls: grouped, differently sized panel groups (no evenly spaced boxes) + handrails
    # (x0, x1, depth below crest top, bottom, kind) — all on the smooth hump flank
    for side, groups in ((-1, ((15.2, 17.0, 0.75, 1.35, 1), (17.3, 17.75, 0.7, 1.45, 2),
                              (23.4, 27.2, 0.75, 1.25, 3))),
                         (1, ((12.6, 15.0, 0.8, 1.4, 3), (20.2, 21.6, 0.75, 1.3, 1),
                              (26.0, 26.5, 0.7, 1.3, 2)))):
        for g in groups:
            side_panel(mb, side, *g)
        for xa in (14.4, 19.0, 21.8, 26.6):
            yy = side * (P.FAIR_HW - 0.45)
            z = _fz(xa, yy)
            G.tube(mb, [(xa, yy, z - 0.02), (xa, yy, z + 0.28), (xa + 1.2, yy, z + 0.28), (xa + 1.2, yy, z - 0.02)],
                   0.025, "M_OathRed", 6)
    # whips + small sensor domes
    for x0, y0, h in ((14.6, -3.2, 1.5), (19.6, 3.4, 1.0), (26.9, -3.0, 1.8), (13.6, 2.7, 0.9)):
        z = _fz(x0, y0)
        G.cyl(mb, T(x0, y0, z - 0.02), 0.07, 0.1, "M_StructGray", 8)
        G.cyl(mb, T(x0, y0, z), 0.025, h, "M_StructGray", 6, r2=0.01)
        G.sphere(mb, T(x0, y0, z + h), 0.045, "M_OathRed", 8, 4)
    for x0, y0 in ((26.7, 2.7), (26.7, -1.6), (19.8, -3.0)):
        z = _fz(x0, y0)
        G.cyl(mb, T(x0, y0, z - 0.04), 0.3, 0.08, "M_StructGray", 14)
        G.sphere(mb, T(x0, y0, z + 0.04), 0.22, "M_DarkMetal", 12, 5, hemi=True)
    # round top hatch (X ~20) with hazard ring + hand wheel
    hx, hy, hr = P.HATCH_X, P.HATCH_Y, P.HATCH_R
    z = _fz(hx, hy)
    G.cyl(mb, T(hx, hy, z - 0.05), hr + 0.14, 0.1, "M_StructGray", 40)     # v4.3: slimmer rim (bubble collar)
    for k in range(16):
        a = 2 * math.pi * k / 16
        G.box(mb, T(hx + (hr + 0.06) * math.cos(a), hy + (hr + 0.06) * math.sin(a), z + 0.05) @ R(math.degrees(a), 'Z'),
              0.13, 0.26, 0.012, "M_HazardY" if k % 2 else "M_HazardK", z0=True)
    G.cyl(mb, T(hx, hy, z + 0.03), hr - 0.05, 0.06, "M_HullPatch", 40)
    rw = min(0.5, hr - 0.2)
    ring = [Vector((hx + rw * math.cos(2 * math.pi * k / 24), hy + rw * math.sin(2 * math.pi * k / 24), z + 0.2))
            for k in range(25)]
    G.tube(mb, ring, 0.035, "M_StructGray", 6, caps=False)
    for k in range(3):
        a = 2 * math.pi * k / 3
        G.tube(mb, [(hx, hy, z + 0.2), (hx + rw * math.cos(a), hy + rw * math.sin(a), z + 0.2)], 0.025, "M_StructGray", 5)
    G.cyl(mb, T(hx, hy, z + 0.09), 0.08, 0.13, "M_OathRed", 10)
    for a in (40, 160, 280):
        a = math.radians(a)
        G.box(mb, T(hx + (hr + 0.05) * math.cos(a), hy + (hr + 0.05) * math.sin(a), z + 0.05) @ R(math.degrees(a), 'Z'),
              0.3, 0.16, 0.12, "M_OathRed", z0=True)
    return mb.build(mods=[BEV1, WN])


def build_dish():
    mb = MB("ANT_dish")
    zt = _fz(P.DISH_X, P.DISH_Y)
    base = T(P.DISH_X, P.DISH_Y, zt)
    G.cyl(mb, base @ T(0, 0, -0.05), 0.55, 0.25, "M_StructGray", 16)
    G.cyl(mb, base, 0.16, 0.85, "M_StructGray", 12)
    tilt = R(P.DISH_TILT_DEG, 'X')          # +X rotation tips the +Z axis toward -Y (starboard)
    M = T(P.DISH_X, P.DISH_Y, zt + 0.95) @ tilt
    r = P.DISH_D / 2
    prof = [(0.36 * (1 - (k / 10) ** 2) * -1 + 0.36, r * k / 10) for k in range(11)]
    v, f = [], []
    seg = 32
    for zz, rr in prof:
        for j in range(seg):
            a = 2 * math.pi * j / seg
            v.append((rr * math.cos(a), rr * math.sin(a), zz))
    for i in range(len(prof) - 1):
        for j in range(seg):
            k = (j + 1) % seg
            f.append((i * seg + j, i * seg + k, (i + 1) * seg + k, (i + 1) * seg + j))
    mb.add(v, f, "M_PaintWhite", True, M)
    G.cyl(mb, M @ T(0, 0, 0.36), r + 0.02, 0.06, "M_StructGray", 32, caps=(False, False))
    for k in range(3):
        a = 2 * math.pi * k / 3
        p0 = M @ Vector((r * 0.92 * math.cos(a), r * 0.92 * math.sin(a), 0.36))
        G.tube(mb, [p0, M @ Vector((0, 0, 1.05))], 0.02, "M_StructGray", 5)
    G.cyl(mb, M @ T(0, 0, 0.98), 0.09, 0.22, "M_DarkMetal", 10)
    G.sphere(mb, M @ T(0, 0, 0.0), 0.2, "M_StructGray", 10, 4)
    return mb.build(mods=[WN])


def build_bubble():
    g = MB("GLASS_obs_bubble")
    base = T(P.BUBBLE_X, 0, _fz(P.BUBBLE_X, 0.0) + 0.05)
    G.sphere(g, base, P.BUBBLE_R, "M_GlassBubble", 32, 12, hemi=True)
    gob = g.build(fx=False)
    fr = MB("DORSAL_bubble_frame")
    G.cyl(fr, base @ T(0, 0, -0.2), P.BUBBLE_R + 0.22, 0.28, "M_StructGray", 40)
    G.cyl(fr, base @ T(0, 0, 0.06), P.BUBBLE_R + 0.06, 0.07, "M_OathRed", 40, caps=(False, False))
    for k in range(4):
        a = math.pi * k / 4
        pts = [base @ Vector(((P.BUBBLE_R + 0.03) * math.cos(t) * math.cos(a), (P.BUBBLE_R + 0.03) * math.cos(t) * math.sin(a),
                              (P.BUBBLE_R + 0.03) * math.sin(t))) for t in [math.pi * i / 24 for i in range(25)]]
        G.tube(fr, pts, 0.045, "M_StructGray", 6, caps=False)
    for k in range(16):                                                     # bolt ring
        a = 2 * math.pi * k / 16
        G.cyl(fr, base @ T((P.BUBBLE_R + 0.14) * math.cos(a), (P.BUBBLE_R + 0.14) * math.sin(a), 0.08), 0.04, 0.04,
              "M_DarkMetal", 6)
    fob = fr.build()
    em = MB("EMI_bubble_interior")
    G.cyl(em, base @ T(0, 0, 0.09), P.BUBBLE_R * 0.55, 0.03, "E_Dining", 24)
    eob = em.build(fx=False)
    return gob, fob, eob


def build_turret():
    """Low sensor / observation turret just aft-above the canopy (R5)."""
    mb = MB("DORSAL_sensor_turret")
    x, r = P.TURRET_X, P.TURRET_R
    z0 = deck_top(x, 0.0) - 0.08
    G.cyl(mb, T(x, 0, z0), r + 0.18, 0.12, "M_StructGray", 32)
    G.cyl(mb, T(x, 0, z0 + 0.1), r, 0.3, "M_HullWhite", 32)
    G.cyl(mb, T(x, 0, z0 + 0.38), r + 0.03, 0.06, "M_OathRed", 32, caps=(False, False))
    dome = T(x, 0, z0 + 0.42) @ S(1.0, 1.0, 0.72)
    G.sphere(mb, dome, r * 0.92, "M_HullWhite", 28, 8, hemi=True)
    G.cyl(mb, T(x, 0, z0 + 0.5) @ R(90, 'Y') @ T(0, 0, r * 0.55), 0.17, 0.32, "M_StructGray", 16)   # sensor barrel
    G.cyl(mb, T(x, 0, z0 + 0.5) @ R(90, 'Y') @ T(0, 0, r * 0.55 + 0.3), 0.12, 0.04, "M_DarkMetal", 16)
    lens = MB("GLASS_turret_lens")
    G.sphere(lens, T(x + r * 0.55 + 0.35, 0, z0 + 0.5) @ S(0.4, 1, 1), 0.11, "M_Glass", 12, 6)
    for k in range(10):
        a = 2 * math.pi * (k + 0.5) / 10
        G.box(mb, T(x + (r + 0.1) * math.cos(a), (r + 0.1) * math.sin(a), z0 + 0.1) @ R(math.degrees(a), 'Z'),
              0.12, 0.08, 0.06, "M_DarkMetal", z0=True)
    return mb.build(mods=[WN]), lens.build(fx=False)


def build_mast():
    mb = MB("DORSAL_oath_mast")
    z0 = deck_top(P.MAST_X, 0.0) - 0.08
    G.sphere(mb, T(P.MAST_X, 0, z0) @ S(0.65, 0.42, 0.35), 1.0, "M_HullWhite", 20, 6, hemi=True)
    G.cyl(mb, T(P.MAST_X, 0, z0), 0.2, P.MAST_TOP - z0 - 0.45, "M_StructGray", 12, r2=0.08)
    for zz, w in ((7.6, 1.3), (8.6, 0.8)):
        G.box(mb, T(P.MAST_X, 0, zz), 0.08, w, 0.08, "M_StructGray")
        for s in (-1, 1):
            G.sphere(mb, T(P.MAST_X, s * w / 2, zz), 0.06, "M_OathRed", 8, 4)
    G.cyl(mb, T(P.MAST_X, 0, P.MAST_TOP - 0.5), 0.24, 0.06, "M_StructGray", 16)
    for k in range(4):
        a = math.pi / 2 * k
        G.tube(mb, [(P.MAST_X + 0.24 * math.cos(a), 0.24 * math.sin(a), P.MAST_TOP - 0.45),
                    (P.MAST_X + 0.2 * math.cos(a), 0.2 * math.sin(a), P.MAST_TOP + 0.3)], 0.018, "M_StructGray", 5)
    ob = mb.build(mods=[WN])
    bc = MB("ANCHOR_beacon")
    G.sphere(bc, T(0, 0, 0), 0.24, "E_Beacon", 16, 8)
    b = bc.build(fx=False)
    b.location = (P.MAST_X, 0, P.MAST_TOP)
    return ob, b
