# -*- coding: utf-8 -*-
"""Seed vault (火种库) armoured belly pod with torn, frosted breach; landing-gear doors."""
import math, random
from mathutils import Vector, noise
from .core import MB, clamp, lerp, sstep, spow, T, R, S, frame
from .shapes import z_bot, bot_frame
from . import prims as G
from . import params as P


def vault_sec(x):
    """-> (half width, keel z). v4.2 (R9.7): the armoured box tapers over VAULT_RAMP inside its ends and
    continues as smooth fairing cones (VAULT_FAIR_AFT / _FWD) that sink back into the belly."""
    x0, x1, rp = P.VAULT_X0, P.VAULT_X1, P.VAULT_RAMP
    if x < x0 or x > x1:
        t = (x - (x0 - P.VAULT_FAIR_AFT)) / P.VAULT_FAIR_AFT if x < x0 else ((x1 + P.VAULT_FAIR_FWD) - x) / P.VAULT_FAIR_FWD
        q = sstep(t)
        # v4.2 r2 (review #2): longer cones whose width pinches in quickly (stays clear of the gear bays)
        # while the depth fades slowly, so the vault runs out fore and aft as a narrow keel ridge
        pw = P.VAULT_CONE_PW[0 if x < x0 else 1]
        hw = P.VAULT_W / 2 * 0.78 * (0.2 + 0.8 * q ** pw)
        zb = P.VAULT_TOP + (P.VAULT_BOT + 0.12 - P.VAULT_TOP) * 0.45 * q ** P.VAULT_CONE_PZ
        return hw, zb
    e = min(sstep((x - x0) / rp), sstep((x1 - x) / rp))
    hw = P.VAULT_W / 2 * (0.78 + 0.22 * e)
    zb = P.VAULT_TOP + (P.VAULT_BOT + 0.12 - P.VAULT_TOP) * (0.45 + 0.55 * e)   # +armour = VAULT_BOT
    return hw, zb


def vault_pt(x, th):
    hw, zb = vault_sec(x)
    zt = P.VAULT_TOP + 0.3
    zc, hh = (zt + zb) / 2, (zt - zb) / 2
    c, s = math.cos(th), math.sin(th)
    return Vector((x, hw * spow(c, 2 / 4.5), zc + hh * spow(s, 2 / 4.5)))


def vault_nrm(x, th):
    e = 1e-3
    return (vault_pt(x, th + e) - vault_pt(x, th - e)).cross(vault_pt(x + e, th) - vault_pt(x - e, th)).normalized()


_BF = {}


def _th_bf(x, target_n):
    best, bt = -2.0, math.pi
    for k in range(181):
        th = math.pi + 0.5 * math.pi * k / 180
        d = vault_nrm(x, th).dot(target_n)
        if d > best:
            best, bt = d, th
    return bt


def breach_frame():
    """-> (O, U, V, N): breach centre on the vault's lower-starboard corner, local axes
    (U = +X, V = across the corner toward the keel, N = outward)."""
    if not _BF:
        n0 = Vector(P.BREACH_NRM).normalized()
        th = _th_bf(P.BREACH_X, n0)
        O = vault_pt(P.BREACH_X, th)
        N = vault_nrm(P.BREACH_X, th)
        U = Vector((1, 0, 0))
        V = U.cross(N).normalized()
        if V.z > 0:
            V = -V
        _BF.update(O=O, U=U, V=V, N=N, th=th)
    return _BF["O"], _BF["U"], _BF["V"], _BF["N"]


def surf_at(u, v):
    """Vault surface point (and normal) at breach-local (u along X, v across the corner)."""
    O, U, V, N = breach_frame()
    x = O.x + u
    tv = O.dot(V) + v
    lo, hi = _BF["th"] - 1.3, _BF["th"] + 1.3
    for _ in range(40):
        mid = (lo + hi) / 2
        if vault_pt(x, mid).dot(V) < tv:
            lo = mid
        else:
            hi = mid
    th = (lo + hi) / 2
    return vault_pt(x, th), vault_nrm(x, th)


def in_breach(p, grow=0.0):
    O, U, V, N = breach_frame()
    d = p - O
    if d.dot(N) < -1.2:
        return False
    du, dv = d.dot(U) / (P.BREACH_W / 2 + grow), d.dot(V) / (P.BREACH_H / 2 + grow)
    return du * du + dv * dv < 1.0 + 0.3 * noise.noise(p * 1.7)


def build_vault():
    core = MB("BELLY_seed_vault_core")
    x0, x1 = P.VAULT_X0, P.VAULT_X1
    xa, xb = x0 - P.VAULT_FAIR_AFT, x1 + P.VAULT_FAIR_FWD
    nu, nv = 84, 48
    F = lambda u, v: vault_pt(lerp(xa, xb, u), 2 * math.pi * v)
    # fairing cones in belly-tile grey (part of the hull), the armoured box core dark (it is covered by the armour slabs)
    G.grid(core, F, nu, nv, "M_DarkMetal", True, mask=lambda u, v: in_breach(F(u, v)),
           fmat_fn=lambda u, v: "M_HullBelly" if not (x0 + 0.1 < lerp(xa, xb, u) < x1 - 0.1) else "M_DarkMetal")
    for xe, s in ((xa, -1), (xb, 1)):
        ring = [vault_pt(xe, 2 * math.pi * j / nv) for j in range(nv)]
        core.add(ring, [tuple(range(nv)) if s > 0 else tuple(reversed(range(nv)))], "M_DarkMetal")
    cob = core.build()
    _vault_fillets(xa, xb)
    arm = MB("BELLY_seed_vault_armor")
    xs = [x0 + 0.1, 14.2, 16.6, 19.8, 22.2, 24.4, x1 - 0.1]
    ths = [(math.pi + 0.04, math.pi + 0.64), (math.pi + 0.66, 1.5 * math.pi - 0.004),
           (1.5 * math.pi + 0.004, 2 * math.pi - 0.66), (2 * math.pi - 0.64, 2 * math.pi - 0.04)]
    for i in range(len(xs) - 1):
        for (t0, t1) in ths:
            a0, a1 = xs[i] + 0.05, xs[i + 1] - 0.05
            Fp = lambda u, v, a0=a0, a1=a1, t0=t0, t1=t1: vault_pt(lerp(a0, a1, u), lerp(t0, t1, v))
            Np = lambda u, v, a0=a0, a1=a1, t0=t0, t1=t1: vault_nrm(lerp(a0, a1, u), lerp(t0, t1, v))
            G.slab(arm, Fp, Np, 8, 6, 0.12, "M_Armor", 0.0, mask=lambda u, v, Fp=Fp: in_breach(Fp(u, v), 0.05))
            for cu, cv in ((0.08, 0.1), (0.92, 0.1), (0.08, 0.9), (0.92, 0.9)):     # corner bolts
                p, n = Fp(cu, cv), Np(cu, cv)
                if not in_breach(p, 0.2):
                    G.cyl(arm, frame(p + n * 0.08, n), 0.07, 0.05, "M_StructGray", 6)
    G.box(arm, T((x0 + x1) / 2, 0, P.VAULT_BOT + 0.08), x1 - x0 - 3.2, 0.7, 0.16, "M_StructGray")   # keel strake
    for xx in (14.2, 16.6, 19.8, 22.2, 24.4):                   # armour seam straps
        G.box(arm, T(xx, 0, P.VAULT_BOT + 0.07), 0.18, 4.6, 0.14, "M_StructGray")
    aob = arm.build(mods=[("WEIGHTED_NORMAL", {"keep_sharp": True})])
    return cob, aob, _breach()


def _vault_th(x, z):
    """Port-side vault ring angle where the vault surface is at height z (th in -pi/2 .. pi/2)."""
    lo, hi = -math.pi / 2, math.pi / 2
    for _ in range(40):
        mid = (lo + hi) / 2
        if vault_pt(x, mid).z < z:
            lo = mid
        else:
            hi = mid
    return (lo + hi) / 2


def _vault_fillets(xa, xb, steps=6):
    """Concave side fillets (R9.7): from the hull belly (tangent) down into the vault side wall (tangent),
    so the vault reads as a keel grown out of the hull. Cubic Bezier per station, custom edge normals;
    interrupted across the starboard breach."""
    from .shapes import th_bot, hull_pt, hull_nrm
    mb = MB("BELLY_vault_fillets")
    xs = [xa + 0.4 + 0.25 * i for i in range(int((xb - xa - 0.8) / 0.25) + 1)]
    for side in (1, -1):
        run = []
        for x in xs + [None]:
            st = None
            if x is not None:
                hw, zb = vault_sec(x)
                # corner: where the vault side meets the hull belly (iterate z = hull bottom at that y)
                zc = -5.0
                for _ in range(6):
                    th = _vault_th(x, zc)
                    yc = vault_pt(x, th).y
                    zc = hull_pt(x, th_bot(x, yc)).z
                prot = zc - zb                                        # how far the vault hangs below the hull
                if prot > 0.12:
                    a = 0.12 * min(1.0, max(0.0, (x - (P.VAULT_X0 + 0.15)) / 0.3),
                                   max(0.0, ((P.VAULT_X1 - 0.15) - x) / 0.3))   # armour plate offset
                    rv = min(0.42, 0.5 * prot)
                    rh = P.VAULT_FILLET * min(1.0, prot / 1.2)
                    tv = _vault_th(x, zc - rv)
                    Vn = vault_nrm(x, tv)
                    Vp = vault_pt(x, tv) + Vn * a
                    yh = yc + rh
                    tb = th_bot(x, yh)
                    Hn = hull_nrm(x, tb)
                    Hp = hull_pt(x, tb) + Hn * 0.012
                    Cc = Vector((x, yc + a, zc))
                    tH = (Cc - Hp) - Hn * (Cc - Hp).dot(Hn)
                    tV = (vault_pt(x, tv + 0.02) - vault_pt(x, tv - 0.02)).normalized()
                    pts = []
                    for i in range(steps + 1):
                        t = i / steps
                        u = 1 - t
                        P1 = Hp + tH.normalized() * 0.55 * (Cc - Hp).length
                        P2 = Vp + tV * 0.55 * (Cc - Vp).length
                        pts.append(Hp * u ** 3 + P1 * 3 * u * u * t + P2 * 3 * u * t * t + Vp * t ** 3)
                    nrms = [Hn] + [None] * (steps - 1) + [Vn]
                    if side < 0:
                        pts = [Vector((p.x, -p.y, p.z)) for p in pts]
                        nrms = [Vector((n.x, -n.y, n.z)) if n is not None else None for n in nrms]
                        if any(in_breach(p, 0.45) for p in pts):
                            pts = None
                    if pts:
                        st = (pts, nrms)
            if st is None:
                if len(run) > 1:
                    o = len(mb.v)
                    S_ = steps + 1
                    vs = [p for pts, _ in run for p in pts]
                    fs = [(k * S_ + i, (k + 1) * S_ + i, (k + 1) * S_ + i + 1, k * S_ + i + 1)
                          for k in range(len(run) - 1) for i in range(steps)]
                    p0, p1, p2 = vs[fs[0][0]], vs[fs[0][1]], vs[fs[0][2]]
                    if (p1 - p0).cross(p2 - p0).dot(run[0][1][0]) < 0:
                        fs = [tuple(reversed(f)) for f in fs]
                    mb.add(vs, fs, "M_HullBelly", True)
                    for k, (pts, nrms) in enumerate(run):
                        for i in range(S_):
                            if nrms[i] is not None:
                                mb.nrm[o + k * S_ + i] = nrms[i]
                            else:
                                a_ = run[max(k - 1, 0)][0][i] - run[min(k + 1, len(run) - 1)][0][i]
                                b_ = pts[i + 1] - pts[i - 1]
                                n = a_.cross(b_).normalized()
                                ref = nrms[0].lerp(nrms[-1], i / steps)
                                mb.nrm[o + k * S_ + i] = n if n.dot(ref) >= 0 else -n
                run = []
                continue
            run.append(st)
    return mb.build()


def _breach():
    """Torn breach through the lower-starboard corner of the vault (R7): a tunnel cut through the armour,
    thick petals peeled outward and curled back, 3 frosted cryo tanks lying across the opening
    (cold-cyan status bands), broken stringers, frost grains on the surrounding armour."""
    rnd = random.Random(3)
    O, U, V, N = breach_frame()
    rx, rz = P.BREACH_W / 2, P.BREACH_H / 2
    mb = MB("BELLY_breach_interior")
    # tunnel wall: rim on the real surface -> shrunken ring 1.35 m inside -> back plate
    n = 40
    rim, deep = [], []
    for k in range(n):
        a = 2 * math.pi * k / n
        p, nn = surf_at(rx * 1.03 * math.cos(a), rz * 1.03 * math.sin(a))
        rim.append(p - nn * 0.02)
        deep.append(O - N * 1.35 + (U * rx * math.cos(a) + V * rz * math.sin(a)) * 0.92)
    vs = rim + deep + [O - N * 1.35]
    fs = [(k, (k + 1) % n, n + (k + 1) % n, n + k) for k in range(n)]
    fs += [(n + k, n + (k + 1) % n, 2 * n) for k in range(n)]
    mb.add(vs, fs, "M_DarkMetal", False)
    for dd in (0.45, 0.95):                                       # interior frame rings
        ring = [p.lerp(q, dd / 1.35) for p, q in zip(rim, deep)]
        G.tube(mb, ring + ring[:1], 0.07, "M_StructGray", 6, caps=False)
    for k in range(6):                                            # longitudinal stringers
        a = 2 * math.pi * (k + 0.3) / 6
        i = int(a / (2 * math.pi) * n) % n
        G.tube(mb, [rim[i].lerp(deep[i], 0.15), deep[i].lerp(rim[i], 0.05)], 0.06, "M_StructGray", 6)
    # torn armour petals: thick plates peeled outward and curled back
    m_p = 15
    for k in range(m_p):
        a = 2 * math.pi * (k + 0.5) / m_p + rnd.uniform(-0.08, 0.08)
        p0, outn = surf_at(rx * math.cos(a), rz * math.sin(a))
        radial = (U * math.cos(a) * rz + V * math.sin(a) * rx).normalized()
        radial = (radial - outn * radial.dot(outn)).normalized()
        tang = outn.cross(radial).normalized()
        L = rnd.uniform(0.6, 1.15) * (0.8 if abs(math.sin(a)) > 0.7 else 1.0)
        w0 = 2 * math.pi * math.hypot(rx * math.sin(a), rz * math.cos(a)) / m_p * 1.08
        curl = rnd.uniform(100, 165)
        m = 7
        rc = L / math.radians(curl)
        pts, ws, nns = [], [], []
        for i in range(m + 1):
            phi = math.radians(curl * i / m)
            pts.append(p0 + (outn * math.sin(phi) + radial * (1 - math.cos(phi))) * rc)
            nns.append(radial * math.cos(phi) - outn * math.sin(phi))
            ws.append(w0 * (1 - 0.65 * i / m) * rnd.uniform(0.9, 1.1))
        th = 0.14
        vs, fs, fm = [], [], []
        for i, (pp, w) in enumerate(zip(pts, ws)):
            nn = nns[i].normalized()
            j = Vector((0, 0, 0)) if i < m else tang * rnd.uniform(-0.1, 0.1)
            vs += [pp - tang * w / 2 + j, pp + tang * w / 2 + j, pp + tang * w / 2 - nn * th + j,
                   pp - tang * w / 2 - nn * th + j]
        for i in range(m):
            a_, b_ = 4 * i, 4 * (i + 1)
            fs += [(a_, a_ + 1, b_ + 1, b_), (a_ + 3, b_ + 3, b_ + 2, a_ + 2), (a_, b_, b_ + 3, a_ + 3),
                   (a_ + 1, a_ + 2, b_ + 2, b_ + 1)]
            fm += ["M_Armor", "M_DarkMetal", "M_Burn", "M_Burn"]
        fs.append((4 * m, 4 * m + 1, 4 * m + 2, 4 * m + 3)); fm.append("M_Burn")
        mb.add(vs, fs, "M_Armor", False, fmats=fm, recalc=True)
    for k in range(9):                                            # broken stringers poking into the hole
        a = 2 * math.pi * k / 9 + 0.2
        p, nn = surf_at(rx * 0.95 * math.cos(a), rz * 0.95 * math.sin(a))
        inward = -(U * math.cos(a) + V * math.sin(a))
        G.box(mb, frame(p - nn * 0.12 + inward * 0.15, inward, nn), rnd.uniform(0.08, 0.12), 0.1,
              rnd.uniform(0.35, 0.6), "M_StructGray")
    # frost grains on the armour around the rim (no glow)
    fr = MB("BELLY_breach_frost")
    cnt = 0
    while cnt < 60:                                               # v4.2: sparser rime (R10.3)
        a = rnd.uniform(0, 2 * math.pi)
        rr = rnd.uniform(1.06, 1.75) ** 1.25
        p, nn = surf_at(rx * rr * math.cos(a), rz * rr * math.sin(a))
        if p.z > P.VAULT_TOP - 0.2:
            continue
        cnt += 1
        s = rnd.uniform(0.03, 0.1) * (1.8 - rr * 0.55)
        M = frame(p + nn * 0.1, nn, (rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-1, 1))) @ R(rnd.uniform(0, 360), 'Z')
        G.box(fr, M, s * 2.5, s, s * 0.8, "M_Frost", z0=True)
    for k in range(6):                                            # icicles off the upper (outboard) lip
        p, nn = surf_at(rnd.uniform(-1.0, 1.0), -rz * 1.02)
        G.cyl(fr, T(*p) @ R(180, 'X'), 0.045, rnd.uniform(0.18, 0.4), "M_Frost", 6, r2=0.0)
    ob = mb.build()
    fob = fr.build(fx=False)
    # cryo storage tanks lying across the opening: frosted steel, cold-cyan status bands, manifold
    tk, em = MB("BELLY_cryo_tanks"), MB("EMI_cryo_tanks")
    for k, uu in enumerate((-0.9, 0.0, 0.9)):
        c = O - N * (0.78 + 0.08 * (k % 2)) + U * uu
        Mt = frame(c - V * 0.85, V, (1, 0, 0))
        G.cyl(tk, Mt, 0.36, 1.7, "M_FrostMetal", 20)
        G.sphere(tk, Mt, 0.36, "M_FrostMetal", 20, 5)
        G.sphere(tk, Mt @ T(0, 0, 1.7), 0.36, "M_FrostMetal", 20, 5)
        for zz in (0.32, 1.25):
            G.cyl(tk, Mt @ T(0, 0, zz), 0.385, 0.12, "M_StructGray", 20)
        for zz in (0.62, 0.98):
            G.cyl(em, Mt @ T(0, 0, zz), 0.375, 0.05, "E_Cryo", 20, caps=(False, False))
        G.tube(tk, [c - N * 0.36, c - N * 0.62, c - N * 0.62 + U * 0.35], 0.05, "M_Copper", 6)
    G.tube(tk, [O - N * 1.2 - U * 1.35, O - N * 1.2 + U * 1.35], 0.08, "M_StructGray", 8)
    return ob, fob, tk.build(), em.build(fx=False)
