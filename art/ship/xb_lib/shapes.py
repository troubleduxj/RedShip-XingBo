# -*- coding: utf-8 -*-
"""Analytic hull surface: superellipse sections lofted along X.
Ring parameter th: 0 -> +Y (port), pi/2 -> top, pi -> -Y (stbd), 3pi/2 -> bottom.
Outward normal = d/dth x d/dx."""
import math
from mathutils import Vector
from .core import clamp, lerp, sstep, spow, frame
from . import params as P


def keyed(keys, x):
    """Smoothstep interpolation through (x, value) keys (clamped at the ends)."""
    if x <= keys[0][0]:
        return keys[0][1]
    for (x0, v0), (x1, v1) in zip(keys, keys[1:]):
        if x <= x1:
            return lerp(v0, v1, sstep((x - x0) / (x1 - x0)))
    return keys[-1][1]


_SPL = {}


def _spline_coef(keys):
    """Clamped cubic spline (zero end slopes) -> second derivatives M_i. C2 everywhere inside."""
    n = len(keys)
    xs, ys = [k[0] for k in keys], [k[1] for k in keys]
    h = [xs[i + 1] - xs[i] for i in range(n - 1)]
    # tridiagonal system for M (clamped: s'(x0) = s'(xn) = 0)
    a, b, c, d = [0.0] * n, [0.0] * n, [0.0] * n, [0.0] * n
    b[0], c[0], d[0] = 2 * h[0], h[0], 6 * ((ys[1] - ys[0]) / h[0])
    for i in range(1, n - 1):
        a[i], b[i], c[i] = h[i - 1], 2 * (h[i - 1] + h[i]), h[i]
        d[i] = 6 * ((ys[i + 1] - ys[i]) / h[i] - (ys[i] - ys[i - 1]) / h[i - 1])
    a[-1], b[-1], d[-1] = h[-1], 2 * h[-1], -6 * ((ys[-1] - ys[-2]) / h[-1])
    for i in range(1, n):
        w = a[i] / b[i - 1]
        b[i] -= w * c[i - 1]
        d[i] -= w * d[i - 1]
    M = [0.0] * n
    M[-1] = d[-1] / b[-1]
    for i in range(n - 2, -1, -1):
        M[i] = (d[i] - c[i] * M[i + 1]) / b[i]
    return xs, ys, h, M


def spline(keys, x):
    """C2 clamped cubic spline through (x, value) keys; constant beyond the ends (slope 0 there)."""
    k = id(keys)
    if k not in _SPL:
        _SPL[k] = _spline_coef(keys)
    xs, ys, h, M = _SPL[k]
    if x <= xs[0]:
        return ys[0]
    if x >= xs[-1]:
        return ys[-1]
    i = 0
    while x > xs[i + 1]:
        i += 1
    t0, t1, hi = xs[i + 1] - x, x - xs[i], h[i]
    return (M[i] * t0 ** 3 + M[i + 1] * t1 ** 3) / (6 * hi) + (ys[i] / hi - M[i] * hi / 6) * t0 + \
        (ys[i + 1] / hi - M[i + 1] * hi / 6) * t1


def hump(x, y):
    """Extra roof height of the dorsal hump at (x, |y|): C2 lateral falloff (1 - u^p)^3."""
    H = spline(P.HUMP_KEYS, x)
    if H <= 0.0:
        return 0.0
    u = abs(y) / spline(P.HUMP_HW_KEYS, x)
    if u >= 1.0:
        return 0.0
    return H * (1.0 - u ** P.HUMP_P) ** 3


def section(x):
    """-> (half_width, z_top, z_bot, n_top, n_bot, z_chine) of the BASE hull (dorsal hump excluded).
    The widest line sits at z_chine; curvature differs above (rounder) and below (slab-sided) it."""
    if x <= P.X_NOSE0:
        a = spline(P.WIDTH_KEYS, x) / 2
        return a, spline(P.TOP_KEYS, x), spline(P.BOT_KEYS, x), P.N_TOP, P.N_BOT, P.Z_CHINE
    t = clamp((x - P.X_NOSE0) / (P.X_NOSE_END - P.X_NOSE0))
    tip_top, tip_bot = P.TIP_ZC + P.TIP_H / 2, P.TIP_ZC - P.TIP_H / 2
    a = P.TIP_W / 2 + (P.MAIN_W / 2 - P.TIP_W / 2) * (1 - t ** 2.0) ** 0.6
    zt = tip_top + (P.MAIN_TOP - tip_top) * (1 - t ** 1.6) ** 0.8      # smooth falling arc from canopy roof
    tj = (P.JAW_X - P.X_NOSE0) / (P.X_NOSE_END - P.X_NOSE0)
    if t <= tj:                                                        # flat belly up to the jaw break
        zb = P.MAIN_BOT + (tip_bot - P.MAIN_BOT) * 0.06 * (t / tj) ** 2
    else:                                                              # jaw: straight-ish rake to the tip
        q = (t - tj) / (1 - tj)
        zb = lerp(P.MAIN_BOT + (tip_bot - P.MAIN_BOT) * 0.06, tip_bot, q ** 0.9)
    zm = lerp(P.Z_CHINE, P.TIP_ZC, t ** 1.3)
    return a, zt, zb, lerp(P.N_TOP, 2.2, t), lerp(P.N_BOT, 2.8, t ** 0.8), zm


def hull_pt(x, th, s=1.0, xs=None):
    """Point on hull at station x (section taken at xs if given) scaled by s about the chine line."""
    xq = x if xs is None else xs
    a, zt, zb, nt, nb, zm = section(xq)
    c, sn = math.cos(th), math.sin(th)
    if sn >= 0:
        y = a * spow(c, 2 / nt)
        z = zm + (zt - zm) * spow(sn, 2 / nt) + hump(xq, y)
    else:
        y = a * spow(c, 2 / nb)
        z = zm + (zm - zb) * spow(sn, 2 / nb)
    return Vector((x, y * s, zm + (z - zm) * s))


def hull_nrm(x, th):
    e = 1e-3
    dth = hull_pt(x, th + e) - hull_pt(x, th - e)
    dx = hull_pt(x + e, th) - hull_pt(x - e, th)
    n = dth.cross(dx)
    return n.normalized()


def _bisect(f, lo, hi, target, increasing=True, it=44):
    for _ in range(it):
        mid = (lo + hi) / 2
        v = f(mid)
        if (v < target) == increasing:
            lo = mid
        else:
            hi = mid
    return (lo + hi) / 2


def th_side(x, z, side):
    """Ring angle where hull reaches height z on port (side=+1) / stbd (-1)."""
    if side > 0:
        return _bisect(lambda t: hull_pt(x, t).z, -math.pi / 2, math.pi / 2, z, True)
    return _bisect(lambda t: hull_pt(x, t).z, math.pi / 2, 1.5 * math.pi, z, False)


def th_top(x, y):
    return _bisect(lambda t: hull_pt(x, t).y, 0.0, math.pi, y, False)


def th_bot(x, y):
    return _bisect(lambda t: hull_pt(x, t).y, math.pi, 2 * math.pi, y, True)


def z_top(x, y):
    return hull_pt(x, th_top(x, y)).z


def z_bot(x, y):
    return hull_pt(x, th_bot(x, y)).z


# ---------------------------------------------------------------- dorsal hump helpers (v4.2)
# The upper-deck fairing is no longer a separate object: it is the hump term inside hull_pt, so the
# roof is one continuous surface. These helpers keep the old fairing API for the detail modules.
FAIR_ZB = 4.0


def fair_sec(x):
    """-> (hump half width, crest z) where the hump exists, else None."""
    if spline(P.HUMP_KEYS, x) <= 0.02:
        return None
    return spline(P.HUMP_HW_KEYS, x), z_top(x, 0.0)


def fair_z(x, y):
    """Roof height at (x, y) when (x, y) is on the dorsal hump, else None."""
    if hump(x, y) <= 0.02:
        return None
    return z_top(x, y)


def inside_fair(p):
    return False


def fair_side(x, z, side, lift=0.0, xhint=None):
    """Frame on the hump / hull side at (x, z): local Z = outward normal, local Y ~ up,
    local X = viewer's right (+X on starboard, -X on port)."""
    xh = xhint or ((1, 0, 0) if side < 0 else (-1, 0, 0))
    zc = min(z, z_top(x, 0.0) - 0.05)
    return on_hull(x, th_side(x, zc, side), lift, xh)


def crest(x):
    return z_top(x, 0.0)


def deck_top(x, y):
    """Highest exterior surface at (x, y) (the hump is part of the hull)."""
    return z_top(x, y)


def hull_closest(p, n=96):
    """Closest hull point in the section plane at p.x -> (th, point, outward normal)."""
    x = p.x
    best, bt = 1e18, 0.0
    for k in range(n):
        th = 2 * math.pi * k / n
        d = (hull_pt(x, th) - p).length_squared
        if d < best:
            best, bt = d, th
    lo, hi = bt - 2 * math.pi / n, bt + 2 * math.pi / n
    for _ in range(30):                                   # golden-section refine
        a = hi - (hi - lo) * 0.618
        b = lo + (hi - lo) * 0.618
        if (hull_pt(x, a) - p).length_squared < (hull_pt(x, b) - p).length_squared:
            hi = b
        else:
            lo = a
    th = (lo + hi) / 2
    return th, hull_pt(x, th), hull_nrm(x, th)


def inside_hull(p):
    if p.x < 0.0 or p.x > P.HULL_LEN:
        return False
    th, q, n = hull_closest(p, 64)
    return (p - q).dot(n) < 0.0


def on_hull(x, th, lift=0.0, xhint=(1, 0, 0)):
    """Frame on the hull surface: local Z = outward normal, local X ~ +X."""
    p = hull_pt(x, th)
    n = hull_nrm(x, th)
    return frame(p + n * lift, n, xhint)


def side_frame(x, z, side, lift=0.0):
    """Side frame with local +Y always ~up; local +X = viewer's right
    (+X on starboard, -X on port)."""
    xh = (1, 0, 0) if side < 0 else (-1, 0, 0)
    return on_hull(x, th_side(x, z, side), lift, xh)


def top_frame(x, y, lift=0.0):
    return on_hull(x, th_top(x, y), lift)


def bot_frame(x, y, lift=0.0):
    return on_hull(x, th_bot(x, y), lift)
