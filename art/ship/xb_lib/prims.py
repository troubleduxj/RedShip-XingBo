# -*- coding: utf-8 -*-
"""Primitive generators that append into an MB."""
import math
from mathutils import Vector, Matrix
from .core import lerp


def box(mb, M, sx, sy, sz, mat, z0=False):
    """Box centred at origin (or sitting on z=0 if z0) in frame M."""
    zo = sz / 2 if z0 else 0.0
    v = [(x * sx / 2, y * sy / 2, z * sz / 2 + zo)
         for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]
    f = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    mb.add(v, f, mat, False, M)


def cyl(mb, M, r, h, mat, segs=16, r2=None, caps=(True, True), smooth=True, z0=0.0):
    """Cylinder/cone along local Z from z0 to z0+h."""
    r2 = r if r2 is None else r2
    v, f = [], []
    for z, rr in ((z0, r), (z0 + h, r2)):
        for j in range(segs):
            a = 2 * math.pi * j / segs
            v.append((rr * math.cos(a), rr * math.sin(a), z))
    for j in range(segs):
        k = (j + 1) % segs
        f.append((j, k, segs + k, segs + j))
    fm = None
    o = mb.add(v, f, mat, smooth, M)
    if caps[0]:
        mb.f.append([o + j for j in reversed(range(segs))]); mb.fm.append(mb.mi(mat)); mb.fs.append(False)
    if caps[1]:
        mb.f.append([o + segs + j for j in range(segs)]); mb.fm.append(mb.mi(mat)); mb.fs.append(False)


def lathe(mb, prof, mat, segs=48, M=None, smooth=True, fmat_fn=None, close_ends=False):
    """Revolve profile [(x, r), ...] about the local X axis.
    Traverse +x for outward-facing outer skins, -x for inner (duct) skins."""
    v, f, fm = [], [], []
    n = len(prof)
    for x, r in prof:
        for j in range(segs):
            a = 2 * math.pi * j / segs
            v.append((x, r * math.cos(a), r * math.sin(a)))
    for i in range(n - 1):
        for j in range(segs):
            k = (j + 1) % segs
            f.append((i * segs + j, i * segs + k, (i + 1) * segs + k, (i + 1) * segs + j))
            fm.append(fmat_fn(i, prof[i], prof[i + 1]) if fmat_fn else mat)
    mb.add(v, f, mat, smooth, M, fmats=fm)


def tube(mb, pts, r, mat, segs=8, caps=True, smooth=True):
    """Sweep circle along polyline pts (world coords)."""
    pts = [Vector(p) for p in pts]
    n = len(pts)
    tans = []
    for i in range(n):
        a, b = pts[max(i - 1, 0)], pts[min(i + 1, n - 1)]
        tans.append((b - a).normalized())
    nrm = tans[0].orthogonal().normalized()
    v, f = [], []
    for i in range(n):
        t = tans[i]
        nrm = (nrm - t * nrm.dot(t)).normalized()
        b = t.cross(nrm)
        for j in range(segs):
            a = 2 * math.pi * j / segs
            v.append(pts[i] + (nrm * math.cos(a) + b * math.sin(a)) * r)
    for i in range(n - 1):
        for j in range(segs):
            k = (j + 1) % segs
            f.append((i * segs + j, i * segs + k, (i + 1) * segs + k, (i + 1) * segs + j))
    if caps:
        f.append(tuple(reversed(range(segs))))
        f.append(tuple((n - 1) * segs + j for j in range(segs)))
    mb.add(v, f, mat, smooth)


def grid(mb, F, nu, nv, mat, smooth=True, mask=None, fmat_fn=None):
    """Surface patch from F(u, v) -> Vector, u,v in [0,1]. Face order gives
    normal = dF/dv x dF/du (matches hull convention u=x, v=theta)."""
    v = [F(i / nu, j / nv) for i in range(nu + 1) for j in range(nv + 1)]
    f, fm = [], []
    for i in range(nu):
        for j in range(nv):
            uc, vc = (i + 0.5) / nu, (j + 0.5) / nv
            if mask and mask(uc, vc):
                continue
            a = i * (nv + 1) + j
            f.append((a, a + 1, a + nv + 2, a + nv + 1))
            fm.append(fmat_fn(uc, vc) if fmat_fn else mat)
    mb.add(v, f, mat, smooth, fmats=fm)


def slab(mb, F, N, nu, nv, thick, mat, lift=0.0, mask=None, smooth=True):
    """Thick plate on surface F with outward normal N(u,v): top + 4 side walls."""
    top = [[F(i / nu, j / nv) + N(i / nu, j / nv) * (lift + thick) for j in range(nv + 1)] for i in range(nu + 1)]
    bot = [[F(i / nu, j / nv) + N(i / nu, j / nv) * (lift - 0.03) for j in range(nv + 1)] for i in range(nu + 1)]
    v, f = [], []
    idx = {}
    def vi(kind, i, j):
        key = (kind, i, j)
        if key not in idx:
            idx[key] = len(v)
            v.append((top if kind == 0 else bot)[i][j])
        return idx[key]
    for i in range(nu):
        for j in range(nv):
            if mask and mask((i + 0.5) / nu, (j + 0.5) / nv):
                continue
            f.append((vi(0, i, j), vi(0, i, j + 1), vi(0, i + 1, j + 1), vi(0, i + 1, j)))
    loop = [(0, j) for j in range(nv)] + [(i, nv) for i in range(nu)] + \
           [(nu, j) for j in range(nv, 0, -1)] + [(i, 0) for i in range(nu, 0, -1)]
    for k in range(len(loop)):
        a, b = loop[k], loop[(k + 1) % len(loop)]
        f.append((vi(0, *a), vi(1, *a), vi(1, *b), vi(0, *b)))
    mb.add(v, f, mat, smooth)


def naca(c):
    c = max(c, 0.0)
    return 5 * (0.2969 * math.sqrt(c) - 0.1260 * c - 0.3516 * c ** 2 + 0.2843 * c ** 3 - 0.1036 * c ** 4)


def wing(mb, le0, te0, le1, te1, t0, t1, up_hint, mat, ns=8, K=14, fmat_fn=None,
         jitter_last=None, cap_mat=None):
    """Airfoil-section wing from root (le0, te0) to tip (le1, te1)."""
    le0, te0, le1, te1 = map(Vector, (le0, te0, le1, te1))
    span = ((le1 + te1) - (le0 + te0)) / 2
    up = span.cross(te0 - le0).normalized()
    if up.dot(Vector(up_hint)) < 0:
        up = -up
    cs = [0.5 * (1 - math.cos(math.pi * k / K)) for k in range(K + 1)]
    ring_c = cs + cs[-2:0:-1]
    ring_s = [1] * (K + 1) + [-1] * (K - 1)
    v, f, fm = [], [], []
    m = len(ring_c)
    for i in range(ns + 1):
        s = i / ns
        le, te = le0.lerp(le1, s), te0.lerp(te1, s)
        th = lerp(t0, t1, s)
        for c, sg in zip(ring_c, ring_s):
            p = le + (te - le) * c + up * (sg * th * naca(c))
            if jitter_last and i == ns:
                p = p + jitter_last(c, sg)
            v.append(p)
    for i in range(ns):
        for j in range(m):
            k = (j + 1) % m
            f.append((i * m + j, i * m + k, (i + 1) * m + k, (i + 1) * m + j))
            fm.append(fmat_fn(ring_c[j], ring_s[j]) if fmat_fn else mat)
    f.append(tuple(range(m))); fm.append(mat)
    f.append(tuple(ns * m + j for j in range(m))); fm.append(cap_mat or mat)
    mb.add(v, f, mat, True, fmats=fm, recalc=True)


def rrect_pts(w, h, r, seg=4):
    r = min(r, w / 2 - 1e-4, h / 2 - 1e-4)
    out = []
    for cx, cy, a0 in ((w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90),
                       (-w / 2 + r, -h / 2 + r, 180), (w / 2 - r, -h / 2 + r, 270)):
        for k in range(seg + 1):
            a = math.radians(a0 + 90 * k / seg)
            out.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return out


def rrect(mb, M, w, h, r, mat, z=0.0):
    pts = rrect_pts(w, h, r)
    mb.add([(x, y, z) for x, y in pts], [tuple(range(len(pts)))], mat, False, M)


def rrect_ring(mb, M, w, h, r, fw, ht, mat, z=0.0):
    """Raised frame ring around a rounded rect (inner w x h, frame width fw)."""
    a = rrect_pts(w, h, r)
    b = rrect_pts(w + 2 * fw, h + 2 * fw, r + fw)
    n = len(a)
    v = [(x, y, z + ht) for x, y in a] + [(x, y, z + ht) for x, y in b] + [(x, y, z - 0.03) for x, y in b]
    f = []
    for i in range(n):
        k = (i + 1) % n
        f.append((i, n + i, n + k, k))
        f.append((n + i, 2 * n + i, 2 * n + k, n + k))
    mb.add(v, f, mat, False, M)


def hazard(mb, M, L, W, mat_a="M_HazardY", mat_b="M_HazardK", pitch=0.3, z=0.0):
    """Diagonal yellow/black stripes along local X, length L, width W."""
    n = max(1, int(L / pitch))
    pitch = L / n
    for k in range(n):
        x0 = -L / 2 + k * pitch
        v = [(x0, -W / 2, z), (x0 + pitch, -W / 2, z), (min(x0 + pitch + W * 0.6, L / 2 + W * 0.6), W / 2, z), (x0 + W * 0.6, W / 2, z)]
        v = [(max(min(p[0], L / 2), -L / 2), p[1], p[2]) for p in v]
        mb.add(v, [(0, 1, 2, 3)], mat_a if k % 2 == 0 else mat_b, False, M)


def sphere(mb, M, r, mat, seg=16, rings=8, hemi=False, smooth=True):
    v, f = [], []
    r0 = 0 if hemi else -rings
    rows = list(range(r0, rings + 1))
    for i in rows:
        phi = math.pi / 2 * i / rings
        for j in range(seg):
            a = 2 * math.pi * j / seg
            v.append((r * math.cos(phi) * math.cos(a), r * math.cos(phi) * math.sin(a), r * math.sin(phi)))
    for i in range(len(rows) - 1):
        for j in range(seg):
            k = (j + 1) % seg
            f.append((i * seg + j, i * seg + k, (i + 1) * seg + k, (i + 1) * seg + j))
    if hemi:
        f.append(tuple(reversed(range(seg))))
    mb.add(v, f, mat, smooth, M)
