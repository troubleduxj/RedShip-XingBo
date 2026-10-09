# -*- coding: utf-8 -*-
"""Side features: gallery windows, atrium/dining windows, airlock, escape hatches, RCS."""
import math, random
from mathutils import Vector
from .core import MB, lerp, T, R, S, frame
from .shapes import hull_pt, hull_nrm, th_side, side_frame, on_hull
from . import prims as G
from . import params as P


def hull_map(xc, zc, side):
    """Local (lx, ly, h) -> world point conforming to the hull side. lx = viewer's right
    (+X on starboard, -X on port), ly = up, h = along the outward normal."""
    sx = 1 if side < 0 else -1
    def f(lx, ly, h=0.0):
        x, z = xc + sx * lx, zc + ly
        th = th_side(x, z, side)
        return hull_pt(x, th) + hull_nrm(x, th) * h
    return f


def rr_dense(w, h, r, nx, ny, seg=4):
    """Rounded-rect outline with nx / ny extra points on the straight sides (index-aligned for any size)."""
    base = G.rrect_pts(w, h, r, seg)
    out = []
    k = seg + 1
    for c in range(4):
        arc = base[c * k:(c + 1) * k]
        out += arc
        a, b = arc[-1], base[((c + 1) % 4) * k]
        n = nx if c in (0, 2) else ny          # after corner 0 / 2 comes a horizontal side
        for i in range(1, n + 1):
            t = i / (n + 1)
            out.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))
    return out


def _loop(f, w, h, r, hgt, nx=0, ny=0, seg=4):
    return [f(x, y, hgt) for x, y in rr_dense(w, h, r, nx, ny, seg)]


def _rr_clamp(x, y, w, h, r):
    ax, ay = w / 2 - r, h / 2 - r
    if abs(x) > ax and abs(y) > ay:
        cx, cy = math.copysign(ax, x), math.copysign(ay, y)
        dx, dy = x - cx, y - cy
        d = math.hypot(dx, dy)
        if d > r:
            return cx + dx * r / d, cy + dy * r / d
    return x, y


def _bridge(mb, A, B, mat):
    n = len(A)
    o = len(mb.v)
    mb.add(A + B, [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)], mat, False)


def mapped_box(mb, f, x0, x1, y0, y1, h0, h1, mat):
    v = [f(x, y, h) for x in (x0, x1) for y in (y0, y1) for h in (h0, h1)]
    mb.add(v, [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)], mat, False)


def viewport(em, fr, f, cx, cy, w, h, r, emat, fw=0.16, depth=0.12, ht=0.1, bolts=10, mull=(), mull_w=0.12):
    """Heavy ship viewport at local (cx, cy): recessed pane, deep chamfered frame, flat bezel, skirt,
    bolt ring and optional thick mullions [(axis, pos)]."""
    # the pane sits just proud of the skin (hull is not cut); the bezel rises `depth` above it,
    # so the glass reads as recessed inside a deep chamfered frame
    g = lambda x, y, hh=0.0: f(cx + x, cy + y, hh)
    p0 = 0.015
    ht = p0 + depth
    # pane: dense grid clamped into the rounded rect and mapped onto the hull, so it follows the
    # curvature instead of cutting chords that sink below the skin
    step = 0.22
    nu, nv = max(2, int(math.ceil(w / step))), max(2, int(math.ceil(h / step)))
    pv = []
    for i in range(nu + 1):
        for j in range(nv + 1):
            x, y = _rr_clamp(-w / 2 + w * i / nu, -h / 2 + h * j / nv, w, h, r)
            pv.append(g(x, y, p0))
    pf = [(i * (nv + 1) + j, (i + 1) * (nv + 1) + j, (i + 1) * (nv + 1) + j + 1, i * (nv + 1) + j + 1)
          for i in range(nu) for j in range(nv)]
    em.add(pv, pf, emat, False)
    ch = 0.08
    nx, ny = int(w / step), int(h / step)
    L1 = _loop(g, w, h, r, p0 + 0.003, nx, ny)
    L2 = _loop(g, w + 2 * ch, h + 2 * ch, r + ch, ht, nx, ny)                # chamfer top edge
    L3 = _loop(g, w + 2 * fw, h + 2 * fw, r + fw, ht, nx, ny)                # bezel outer edge
    L4 = _loop(g, w + 2 * fw + 0.04, h + 2 * fw + 0.04, r + fw, -0.05, nx, ny)
    for A, B in ((L1, L2), (L2, L3), (L3, L4)):
        _bridge(fr, A, B, "M_StructGray")
    pts = G.rrect_pts(w + ch + fw, h + ch + fw, r + (ch + fw) / 2, 3)
    step = max(1, len(pts) // bolts)
    for x, y in pts[::step]:
        p, q = g(x, y, ht), g(x, y, ht + 0.1)
        G.cyl(fr, frame(p, q - p), 0.035, 0.035, "M_DarkMetal", 6)
    for axis, pos in mull:
        if axis == "x":
            mapped_box(fr, g, pos - mull_w / 2, pos + mull_w / 2, -h / 2, h / 2, p0, ht * 0.8, "M_StructGray")
        else:
            mapped_box(fr, g, -w / 2, w / 2, pos - mull_w / 2, pos + mull_w / 2, p0, ht * 0.8, "M_StructGray")


def build_windows():
    """Grouped portholes (R2): starboard A band + B medbay/galley + one per C-deck cabin; few on port."""
    em, fr = MB("EMI_windows"), MB("WIN_frames")
    n = 0
    for side, lst in ((-1, P.WIN_STBD), (1, P.WIN_PORT)):
        for row, x in lst:
            f = hull_map(x, P.ROW_Z[row], side)
            viewport(em, fr, f, 0, 0, P.WIN_W, P.WIN_H, 0.16, "E_Window", fw=0.12, depth=0.08, ht=0.06, bolts=8)
            n += 1
    # A deck: one continuous narrow star-chart-room band with heavy mullions every ~1.2 m
    x0, x1 = P.A_BAND_X
    L = x1 - x0
    f = hull_map((x0 + x1) / 2, P.ROW_Z["A"], -1)
    k = int(L / 1.2)
    viewport(em, fr, f, 0, 0, L, P.A_BAND_H, 0.18, "E_Window", fw=0.16, depth=0.1, ht=0.08, bolts=28,
             mull=[("x", -L / 2 + L * i / k) for i in range(1, k)], mull_w=0.1)
    return em.build(fx=False), fr.build(), n + 1


def _big_window(name, xr, zr, side, emat, cols, rows, split=None):
    """Big armoured window wall: a raised surround plate holding cols x rows heavy viewports."""
    em, fr = MB("EMI_" + name), MB("WIN_" + name + "_frame")
    xc, zc = (xr[0] + xr[1]) / 2, (zr[0] + zr[1]) / 2
    f = hull_map(xc, zc, side)
    W, H = xr[1] - xr[0], zr[1] - zr[0]
    # surround plate (conforming slab) with red keyline
    def Fp(u, v):
        return f(lerp(-W / 2 - 0.35, W / 2 + 0.35, u), lerp(-H / 2 - 0.35, H / 2 + 0.35, v), 0.0)
    def Np(u, v):
        a, b = Fp(u, v), f(lerp(-W / 2 - 0.35, W / 2 + 0.35, u), lerp(-H / 2 - 0.35, H / 2 + 0.35, v), 1.0)
        return (b - a).normalized()
    G.slab(fr, Fp, Np, 10, 10, 0.05, "M_StructGray", 0.0)
    red = [f(x, y, 0.06) for x, y in rr_dense(W + 0.62, H + 0.62, 0.3, int(W / 0.25), int(H / 0.25))]
    G.tube(fr, red + red[:1], 0.035, "M_OathRed", 5, caps=False)
    gx, gy = 0.3, 0.34
    cw, chh = (W - gx * (cols - 1)) / cols, (H - gy * (rows - 1)) / rows
    for i in range(cols):
        for j in range(rows):
            cx = -W / 2 + cw / 2 + i * (cw + gx)
            cy = -H / 2 + chh / 2 + j * (chh + gy)
            mull = [("y", 0.0)] if (split and chh > 2.0) else []
            viewport(em, fr, lambda x, y, h=0.0: f(x, y, h + 0.05), cx, cy, cw, chh, 0.32, emat,
                     fw=0.2, depth=0.16, ht=0.12, bolts=14, mull=mull, mull_w=0.16)
    return em.build(fx=False), fr.build()


def hull_map_arc(xc, thc):
    """Starboard mapping that follows the hull ring: lx = +X, ly = arc length toward the roof, h = normal."""
    e = 1e-3
    k = 1.0 / (hull_pt(xc, thc + e) - hull_pt(xc, thc - e)).length * 2 * e
    def f(lx, ly, h=0.0):
        x, th = xc + lx, thc - ly * k
        return hull_pt(x, th) + hull_nrm(x, th) * h
    return f


def _band(em, fr, f, W, H, emat, pitch, bolts):
    """Armoured panoramic band: dark surround plate, deep viewport, heavy mullions, red keyline."""
    def Fp(u, v):
        return f(lerp(-W / 2 - 0.45, W / 2 + 0.45, u), lerp(-H / 2 - 0.4, H / 2 + 0.4, v), 0.0)
    def Np(u, v):
        a = Fp(u, v)
        b = f(lerp(-W / 2 - 0.45, W / 2 + 0.45, u), lerp(-H / 2 - 0.4, H / 2 + 0.4, v), 1.0)
        return (b - a).normalized()
    G.slab(fr, Fp, Np, 14, 4, 0.04, "M_PaintDark", 0.0)
    red = [f(x, y, 0.05) for x, y in rr_dense(W + 0.78, H + 0.68, 0.3, int(W / 0.25), int(H / 0.25))]
    G.tube(fr, red + red[:1], 0.03, "M_OathRed", 5, caps=False)
    n = max(2, int(round(W / pitch)))
    r = min(0.3, H / 2 - 0.02)
    g = lambda x, y, h=0.0: f(x, y, h + 0.04)
    # deep armoured reveal (0.36 m) so the pane reads as set well back inside the frame
    viewport(em, fr, g, 0, 0, W, H, r, emat,
             fw=0.26, depth=0.36, ht=0.15, bolts=bolts, mull=[("x", -W / 2 + W * i / n) for i in range(1, n)],
             mull_w=0.22)
    # inner frame shadow: dark lip just above the pane edge + a deeper sill under the bottom edge
    nx, ny = int(W / 0.22), int(H / 0.22)
    i0 = _loop(g, W - 0.26, H - 0.22, max(r - 0.12, 0.02), 0.024, nx, ny)
    i1 = _loop(g, W + 0.01, H + 0.01, r, 0.024, nx, ny)
    _bridge(fr, i0, i1, "M_DarkMetal")
    mapped_box(fr, g, -W / 2, W / 2, -H / 2 - 0.02, -H / 2 + 0.16, 0.015, 0.2, "M_DarkMetal")
    _interior(em, fr, g, W, H, pitch, emat)


def _interior(em, fr, g, W, H, pitch, emat):
    """v4.2 (R10.4): a shallow room set inside the 0.36 m reveal — lit back wall (the pane), a brighter
    ceiling light strip, inner frame ribs, furniture / crew silhouettes at different depths, and a thin
    tinted outer glass near the bezel top. All real geometry, so it survives the glTF export and shows
    parallax up close."""
    rnd = random.Random(int(W * 100 + H * 10))
    yt = H / 2
    mapped_box(em, g, -W / 2 + 0.05, W / 2 - 0.05, yt - 0.13, yt - 0.05, 0.02, 0.05, emat)         # ceiling strip
    mapped_box(fr, g, -W / 2, W / 2, yt - 0.2, yt - 0.13, 0.02, 0.2, "M_DarkMetal")                 # light valance
    n = max(2, int(round(W / pitch)))
    for i in range(n):                                                                              # inner ribs
        xr = -W / 2 + W * (i + 0.5) / n
        mapped_box(fr, g, xr - 0.035, xr + 0.035, -H / 2, yt - 0.13, 0.02, 0.1, "M_DarkMetal")
    x = -W / 2 + 0.15
    while x < W / 2 - 0.3:                                                                          # furniture
        w = rnd.uniform(0.35, 0.9)
        hgt = H * rnd.uniform(0.18, 0.38)
        d0 = rnd.uniform(0.02, 0.08)
        mapped_box(fr, g, x, min(x + w, W / 2 - 0.1), -H / 2, -H / 2 + hgt, d0, d0 + rnd.uniform(0.06, 0.14),
                   "M_PaintDark")
        x += w + rnd.uniform(0.15, 0.6)
    if H > 0.8:                                                                                     # crew silhouettes
        for k in range(max(1, int(W / 2.2))):
            xc = rnd.uniform(-W / 2 + 0.4, W / 2 - 0.4)
            hc = H * rnd.uniform(0.55, 0.7)
            mapped_box(fr, g, xc - 0.11, xc + 0.11, -H / 2, -H / 2 + hc, 0.1, 0.17, "M_PaintDark")
            mapped_box(fr, g, xc - 0.08, xc + 0.08, -H / 2 + hc + 0.02, -H / 2 + hc + 0.2, 0.11, 0.16, "M_PaintDark")
    # outer glass pane just under the bezel top
    nu, nv = max(2, int(W / 0.25)), 3
    v = [g(-W / 2 + W * i / nu, -H / 2 + H * j / nv, 0.3) for i in range(nu + 1) for j in range(nv + 1)]
    f = [(i * (nv + 1) + j, (i + 1) * (nv + 1) + j, (i + 1) * (nv + 1) + j + 1, i * (nv + 1) + j + 1)
         for i in range(nu) for j in range(nv)]
    fr.add(v, f, "M_GlassWin", True)


def build_big_windows():
    # eco-atrium: curved skylight band on the starboard shoulder (R2 "弧形观景窗带")
    ea, fa = MB("EMI_atrium"), MB("WIN_atrium_frame")
    x0, x1 = P.ATRIUM_X
    _band(ea, fa, hull_map_arc((x0 + x1) / 2, P.ATRIUM_TH), x1 - x0, P.ATRIUM_ARC, "E_Atrium", 1.3, 30)
    # dining: panoramic B-deck band + short low C-deck band, both deep-framed
    ed, fd = MB("EMI_dining"), MB("WIN_dining_frame")
    x0, x1 = P.DINING_X
    for k, (zc, h) in enumerate(P.DINING_BANDS):
        w = (x1 - x0) * (1.0 if k == 0 else 0.62)
        xc = (x0 + x1) / 2 - (0 if k == 0 else 0.55)
        _band(ed, fd, hull_map(xc, zc, -1), w, h, "E_Dining", 1.25 if k == 0 else 0.8, 24)
    return ea.build(fx=False), fa.build(), ed.build(fx=False), fd.build()


def _annulus(mb, M, r0, r1, h, mat, seg=32):
    v = [(r * math.cos(2 * math.pi * j / seg), r * math.sin(2 * math.pi * j / seg), z)
         for r, z in ((r0, h), (r1, h), (r1, -0.03)) for j in range(seg)]
    f = []
    for j in range(seg):
        k = (j + 1) % seg
        f.append((j, seg + j, seg + k, k))
        f.append((seg + j, 2 * seg + j, 2 * seg + k, seg + k))
    mb.add(v, f, mat, True, M)


def build_port_hatches():
    rnd = random.Random(9)
    mb = MB("HATCH_port_side")
    # airlock outer door, B deck
    xc, zc = sum(P.AIRLOCK_X) / 2, sum(P.AIRLOCK_Z) / 2
    w, h = P.AIRLOCK_X[1] - P.AIRLOCK_X[0], P.AIRLOCK_Z[1] - P.AIRLOCK_Z[0]
    M = side_frame(xc, zc, 1, 0.015)
    G.rrect_ring(mb, M, w, h, 0.18, 0.08, 0.01, "M_PaintDark")
    G.rrect(mb, M, w - 0.06, h - 0.06, 0.15, "M_HullPatch", 0.012)
    G.box(mb, M @ T(0, 0, 0.02), 0.03, h - 0.1, 0.02, "M_PaintDark")
    for yy in (h / 2 + 0.24, -h / 2 - 0.24):
        G.hazard(mb, M @ T(0, yy, 0.012), w + 0.6, 0.22, pitch=0.28)
    for xx in (w / 2 + 0.24, -w / 2 - 0.24):
        G.hazard(mb, M @ T(xx, 0, 0.012) @ R(90, 'Z'), h, 0.22, pitch=0.28)
    for xx in (-w / 2 - 0.55, w / 2 + 0.55):
        G.tube(mb, [M @ Vector((xx, -0.8, 0.0)), M @ Vector((xx, -0.8, 0.12)), M @ Vector((xx, 0.8, 0.12)), M @ Vector((xx, 0.8, 0.0))],
               0.03, "M_HazardY", 6)
    G.box(mb, M @ T(w / 2 + 0.55, 1.05, 0.05), 0.3, 0.4, 0.1, "M_StructGray")
    em = MB("EMI_airlock_lamp")
    G.rrect(em, M @ T(0, 0.55, 0.03), 0.6, 0.4, 0.15, "E_Window")
    G.sphere(em, M @ T(w / 2 + 0.55, 1.05, 0.11), 0.06, "E_NavRed", 8, 4)
    # escape pod hatches, C deck
    r = P.ESCAPE_D / 2
    for i, x in enumerate(P.ESCAPE_X):
        M = side_frame(x, P.ESCAPE_Z, 1, 0.012)
        _annulus(mb, M, r, r + 0.17, 0.035, "M_OathRed")
        _annulus(mb, M, r - 0.04, r + 0.005, 0.02, "M_PaintDark")
        if i == 0:
            G.cyl(mb, M, r - 0.05, 0.045, "M_HullPatch", 32)
            G.box(mb, M @ T(0, 0, 0.06), 0.5, 0.08, 0.04, "M_HazardY")
        else:   # 02: deformed, cocked open, scorched
            D = M @ T(0.12, -0.08, 0.1) @ R(16, 'Y') @ R(-7, 'X')
            o = len(mb.v)
            G.cyl(mb, D, r - 0.03, 0.05, "M_HullPatch", 32)
            for k in range(o, len(mb.v)):
                p = mb.v[k]
                mb.v[k] = p + (M.to_3x3() @ Vector((0, 0, 1))) * (-0.09 * rnd.random() if (p - M.translation).length < 0.45 else 0)
            G.box(mb, D @ T(0, 0.15, 0.07) @ R(25, 'Z'), 0.5, 0.08, 0.04, "M_HazardY")
            G.cyl(mb, M @ T(0, 0, -0.05), r - 0.06, 0.06, "M_Burn", 24)
    return mb.build(), em.build(fx=False)


def build_rcs():
    mb = MB("RCS_thrusters")
    spots = [(34.4, 50), (34.4, 130), (40.2, -40), (40.2, 220),
             (1.6, 45), (1.6, 135), (1.6, -45), (1.6, 225)]
    for x, deg in spots:
        M = on_hull(x, math.radians(deg), -0.05)
        G.box(mb, M, 0.7, 0.6, 0.32, "M_StructGray", z0=True)
        for (dx, dy) in ((0.36, 0), (0, 0.31), (0, -0.31), (-0.36, 0)):
            G.box(mb, M @ T(dx, dy, 0.16), 0.06 if dx else 0.22, 0.22 if dx else 0.06, 0.2, "M_DarkMetal")
        G.box(mb, M @ T(0, 0, 0.32), 0.24, 0.24, 0.04, "M_DarkMetal")
        G.box(mb, M @ T(-0.22, 0.2, 0.33), 0.12, 0.12, 0.02, "M_OathRed")
    return mb.build(mods=[("BEVEL", {"width": 0.02, "segments": 1, "limit_method": 'ANGLE'})])
