# -*- coding: utf-8 -*-
"""Procedural blend fillets (v4.2, R9.1 / R9.2 / R9.6).

A wing-like part (pylon, fin) is described by ring_fn(j, s): point j of its airfoil ring at span
parameter s. The part runs into a host surface (hull or engine pod) described by inside(p) and
closest(p) -> (point, outward normal). For every ring point we find where the span line pierces the
host (C), then sweep a cubic Bezier from a foot point H on the host (offset from C along the host
surface, away from the airfoil) to a point W on the part (`ext` metres up the span). The Bezier
handles follow the host tangent at H and the span tangent at W, so the fillet is tangent-continuous
with both surfaces; custom normals at the two edge rows copy the host / part normals so the shading
runs across the joint without a seam line."""
import math
from mathutils import Vector


def _cross_s(ring_fn, j, s_in, s_out, inside):
    """Span parameter where ring point j leaves the host (march from s_in toward s_out, then bisect)."""
    n = 60
    prev = s_in
    for k in range(1, n + 1):
        s = s_in + (s_out - s_in) * k / n
        if not inside(ring_fn(j, s)):
            lo, hi = prev, s
            for _ in range(30):
                mid = (lo + hi) / 2
                if inside(ring_fn(j, mid)):
                    lo = mid
                else:
                    hi = mid
            return (lo + hi) / 2
        prev = s
    return None


def span_fillet(mb, ring_fn, m, s_in, s_out, inside, closest, foot, ext, mat="M_HullWhite", steps=8,
                lift=0.012, centre_fn=None, xmin=None):
    """Append one closed fillet collar to MB `mb`. m = ring point count (cyclic).
    centre_fn(s) -> chord-line reference point used to orient the part normals outward."""
    dirn = 1.0 if s_out > s_in else -1.0
    rows = []
    for j in range(m):
        sc = _cross_s(ring_fn, j, s_in, s_out, inside)
        if sc is None:
            return 0
        C = ring_fn(j, sc)
        e = 1e-3
        L = (ring_fn(j, sc + dirn * e) - C).length / e
        sw = sc + dirn * ext / max(L, 1e-6)
        Wp = ring_fn(j, sw)
        tW = (ring_fn(j, sw - dirn * e) - ring_fn(j, sw + dirn * e)).normalized()      # toward the host
        # part surface normal at C (ring tangent x span tangent), oriented away from the chord line
        ta = ring_fn((j + 1) % m, sc) - ring_fn((j - 1) % m, sc)
        nw = ta.cross(tW).normalized()
        ref = C - (centre_fn(sc) if centre_fn else C)
        if ref.length > 1e-6 and nw.dot(ref) < 0:
            nw = -nw
        nwW = (ring_fn((j + 1) % m, sw) - ring_fn((j - 1) % m, sw)).cross(tW).normalized()
        if nwW.dot(nw) < 0:
            nwW = -nwW
        _, Hc, nh = closest(C)
        d = nw - nh * nw.dot(nh)
        if d.length < 1e-4:
            d = ref - nh * ref.dot(nh)
        d.normalize()
        Q = C + d * foot
        if xmin is not None and Q.x < xmin:
            Q.x = xmin
        Hp, Hn = closest(Q)[1:]
        H = Hp + Hn * lift
        tH = (C - H) - Hn * (C - H).dot(Hn)
        tH = tH.normalized() if tH.length > 1e-6 else (C - H).normalized()
        a, b = 0.55 * (C - H).length, 0.55 * (C - Wp).length
        P0, P1, P2, P3 = H, H + tH * a, Wp + tW * b, Wp
        row = []
        for i in range(steps + 1):
            t = i / steps
            u = 1 - t
            row.append(P0 * u ** 3 + P1 * 3 * u * u * t + P2 * 3 * u * t * t + P3 * t ** 3)
        rows.append((row, Hn, nwW))
    o = len(mb.v)
    verts = [p for row, _, _ in rows for p in row]
    S = steps + 1
    faces = [(j * S + i, j * S + i + 1, ((j + 1) % m) * S + i + 1, ((j + 1) % m) * S + i)
             for j in range(m) for i in range(steps)]
    # orientation: first face normal must agree with the host normal at its foot
    p0, p1, p2 = verts[faces[0][0]], verts[faces[0][1]], verts[faces[0][2]]
    if (p1 - p0).cross(p2 - p0).dot(rows[0][1]) < 0:
        faces = [tuple(reversed(f)) for f in faces]
    mb.add(verts, faces, mat, True)
    # custom normals: host normal on the foot row, part normal on the top row, geometric in between
    for j, (row, Hn, nW) in enumerate(rows):
        for i in range(S):
            if i == 0:
                n = Hn
            elif i == steps:
                n = nW
            else:
                du = rows[(j + 1) % m][0][i] - rows[(j - 1) % m][0][i]
                dv = row[i + 1] - row[i - 1]
                n = du.cross(dv).normalized()
                k = i / steps
                ref = Hn.lerp(nW, k)
                if n.dot(ref) < 0:
                    n = -n
            mb.nrm[o + j * S + i] = n
    return m * steps
