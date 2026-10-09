# -*- coding: utf-8 -*-
"""Engines (R3 / R4): main nozzle, segmented engine pods with fan intakes, heat-tinted titanium
aft sections, fish-scale C-D nozzles, long ribbed pylons (upper pair forms one yoke over the tail),
the wrecked-but-present starboard-upper pod, tie struts, nav lights, exhaust / intake anchors."""
import math, random
import bpy
from mathutils import Vector, Matrix, noise
from .core import MB, coll, SHIP_COLL, clamp, lerp, T, R, S, frame
from .shapes import section, hull_pt, th_side, inside_hull, hull_closest
from .fillet import span_fillet
from . import prims as G
from . import params as P

WN = ("WEIGHTED_NORMAL", {"keep_sharp": True})
TAU = 2 * math.pi


def anchor(name, loc, size=0.8, rot=(0, -math.pi / 2, 0)):
    e = bpy.data.objects.new(name, None)
    e.empty_display_type = 'SINGLE_ARROW'
    e.empty_display_size = size
    e.location = loc
    e.rotation_euler = rot        # default: arrow (+Z) points along -X = exhaust direction
    coll(SHIP_COLL).objects.link(e)
    return e


def xf(mb, o, W):
    """Transform every vertex appended since index o."""
    for k in range(o, len(mb.v)):
        mb.v[k] = W @ mb.v[k]


def lathe2(mb, prof, segs, fmat, mask=None, smooth=True):
    """Revolve [(x, r)] about local X. fmat(xm, rm, ang) -> material; mask(xm, rm, ang) -> skip face.
    ang: 0 = +Y, pi/2 = +Z, pi = -Y."""
    v, f, fm = [], [], []
    for x, r in prof:
        for j in range(segs):
            a = TAU * j / segs
            v.append((x, r * math.cos(a), r * math.sin(a)))
    for i in range(len(prof) - 1):
        xm, rm = (prof[i][0] + prof[i + 1][0]) / 2, (prof[i][1] + prof[i + 1][1]) / 2
        for j in range(segs):
            k = (j + 1) % segs
            am = TAU * (j + 0.5) / segs
            if mask and mask(xm, rm, am):
                continue
            f.append((i * segs + j, i * segs + k, (i + 1) * segs + k, (i + 1) * segs + j))
            fm.append(fmat(xm, rm, am))
    mb.add(v, f, fm[0] if fm else "M_DarkMetal", smooth, fmats=fm)


def ring(mb, x, r, w, h, mat, segs=48, arc=None):
    """Raised band at x (width w, height h) on radius r; arc=(a0, a1) keeps a partial band."""
    prof = [(x - w / 2, r - 0.01), (x - w / 2 + 0.03, r + h), (x + w / 2 - 0.03, r + h), (x + w / 2, r - 0.01)]
    m = None
    if arc:
        a0, a1 = arc
        m = lambda xm, rm, a: (a - a0) % TAU > (a1 - a0)
    lathe2(mb, prof, segs, lambda *_: mat, m)


def cpt(x, r, a):
    return Vector((x, r * math.cos(a), r * math.sin(a)))


def dmg_hash(*k):
    return (math.sin(sum(v * c for v, c in zip(k, (12.9898, 78.233, 37.719)))) * 43758.5453) % 1.0


# ---------------------------------------------------------------- nozzle (shared by pods + main)
def nozzle(mb, em, sc, rnd=None, dmg=False):
    """C-D nozzle in local coords (exit toward -X): collar, fish-scale petals, actuators, tail cone,
    glowing inner wall. sc scales the pod-size nozzle (exit r 1.42)."""
    s = sc
    lathe2(mb, [(0.35 * s, 2.0 * s), (0.3 * s, 2.06 * s), (-0.05 * s, 2.06 * s), (-0.1 * s, 1.96 * s)], 48,
           lambda *_: "M_EngineTi")
    n = 18
    w = TAU / n * 1.12
    for k in range(n):
        if dmg and rnd.random() < 0.5:
            continue                                                      # missing petal
        ac = TAU * (k + 0.5) / n
        tw = rnd.uniform(-0.25, 0.25) if dmg else 0.0                     # twisted petal
        sag = rnd.uniform(0.0, 0.35) if dmg else 0.0
        lift = 0.018 * (k % 2)                                            # overlapping scales
        def F(u, v, inner=0.0):
            x = lerp(-0.1, -2.25, u) * s
            r = (lerp(1.95, 1.43, u ** 0.85) + lift - inner + sag * u * u) * s
            a = ac + (v - 0.5) * w + tw * u
            return cpt(x, r, a)
        G.grid(mb, F, 4, 2, "M_NozzleHeat", smooth=True)
        G.grid(mb, lambda u, v: F(1 - u, v, 0.05), 4, 2, "M_NozzleHeat", smooth=True)
        G.tube(mb, [F(u / 4, 0.5, -0.025) for u in range(5)], 0.03 * s, "M_EngineTi", 4)   # scale rib
        G.grid(mb, lambda u, v: F(1.0, v, u * 0.05), 1, 2, "M_NozzleHeat", smooth=False)  # trailing lip
    for k in range(8):                                                    # actuators
        a = TAU * k / 8
        p0, p1 = cpt(0.2 * s, 2.12 * s, a), cpt(-1.25 * s, 1.84 * s, a)
        if dmg and k in (2, 5):
            p1 = p0.lerp(p1, 0.45) + Vector((0, 0, -0.3))
        G.tube(mb, [p0, p1], 0.05 * s, "M_StructGray", 6)
        G.tube(mb, [p0, p0.lerp(p1, 0.45)], 0.085 * s, "M_DarkMetal", 6)
    cone = [(-0.1, 0.78), (-0.7, 0.76), (-1.05, 0.71), (-1.4, 0.64), (-1.75, 0.54), (-2.1, 0.42), (-2.35, 0.31),
            (-2.6, 0.18), (-2.75, 0.09), (-2.85, 0.0)]                       # r2: denser rings = smoother GLOW ramp
    o = len(mb.v)
    # v4.2 (R10.1): the tail cone of a live nozzle is white-hot at its root and cools toward the tip
    # (E_ExhaustCone x GLOW) instead of reading as a black notch in the glow
    lathe2(mb, [(x * s, r * s) for x, r in cone], 24, lambda *_: "E_ExhaustCone" if em is not None else "M_NozzleHeat")
    if em is not None:
        mb.set_glow(o, lambda p: 0.14 + 0.86 * clamp((p.x / s + 2.85) / 2.75) ** 1.8)   # r2: darker tip
    if dmg:
        xf(mb, o, R(13, 'Z') @ R(-6, 'Y'))                                 # skewed tail cone
    # inner wall: chamber -> throat -> diverging bell. The glow falls off from the deep chamber
    # (GLOW 1) to the exit lip (GLOW ~0.1) so the duct reads with depth, not as a flat white disc.
    wall = [(-0.2, 1.62), (-0.38, 1.52), (-0.55, 1.42), (-0.75, 1.3), (-0.95, 1.22), (-1.2, 1.24), (-1.5, 1.28),
            (-1.85, 1.33), (-2.2, 1.38)]
    if em is not None:
        o = len(em.v)
        lathe2(em, [(x * s, r * s) for x, r in wall], 40, lambda *_: "E_Exhaust")
        # r2 (review #3): steeper falloff and a darker floor — in the 3/4 rear views the outer half of the
        # bell is what you see, and it read as a bright silver cone
        # v4.3: between v4.1 (white disc) and v4.2 (dead): floor 0.1, exponent 2.3 -> blue glow reaches the lip
        em.set_glow(o, lambda p: 0.2 + 0.8 * clamp((p.x / s + 2.2) / 2.0) ** 1.8)
        # recessed injector bowl (deeper than the old flat disc), brightest at the centre
        bowl = [(-0.2, 1.62), (-0.02, 1.45), (0.12, 1.15), (0.2, 0.78)]
        o = len(em.v)
        lathe2(em, [(x * s, r * s) for x, r in bowl], 40, lambda *_: "E_ExhaustCore")
        em.set_glow(o, lambda p: 0.55 + 0.45 * clamp(1.0 - (math.hypot(p.y, p.z) / s - 0.78) / 0.84))
        # depth cues: dark injector rings on the bowl and radial throat struts silhouetted against the glow
        for xr, rr in ((0.03, 1.38), (0.16, 1.05)):
            lathe2(mb, [(xr * s, (rr - 0.03) * s), (xr * s - 0.03 * s, rr * s), (xr * s, (rr + 0.03) * s)], 40,
                   lambda *_: "M_DarkMetal")
        for k in range(8):
            a = TAU * (k + 0.5) / 8
            G.box(mb, R(math.degrees(a), 'X') @ T(-0.62 * s, 0, 1.08 * s), 0.08 * s, 0.07 * s, 0.6 * s, "M_DarkMetal")
    else:
        lathe2(mb, [(x * s, r * s) for x, r in wall], 40, lambda *_: "M_Burn")


# ---------------------------------------------------------------- engine pod
BODY = [(-0.12, 1.86), (0.0, 1.95), (0.3, 1.97), (1.2, 2.0), (3.35, 2.06), (3.45, 2.09), (3.5, 2.2), (5.0, 2.2),
        (5.04, 2.23), (7.4, 2.23), (7.44, 2.27), (10.2, 2.27), (10.55, 2.25), (10.82, 2.18), (10.98, 2.07),
        (11.02, 1.95), (10.96, 1.86), (10.75, 1.8), (10.3, 1.77), (9.6, 1.75), (9.2, 1.75)]


def pod_W(name):
    y, z, ok = P.PODS[name]
    W = T(0, y, z) @ S(P.POD_SCALE)
    if not ok:
        W = bend_matrix() @ W
    return W


def bend_matrix():
    """Rotation of the wrecked starboard-upper pylon + pod about its bent root."""
    piv = pylon_pivot()
    return T(*piv) @ R(P.DAMAGE_BEND_DEG, 'X') @ T(*(-piv))


def build_pod(name):
    y, z, ok = P.PODS[name]
    side = 1 if y > 0 else -1
    out_a = 0.0 if side > 0 else math.pi                     # outboard angle in pod-local
    dmg = not ok
    rnd = random.Random(31 + len(name))
    mb = MB("ENG_pod_" + name)
    em = None if dmg else MB("EMI_exhaust_" + name)

    # sectors for damage (pod-local angles)
    LIP = (1.55, 3.2)                       # ~1/4 of the intake lip, top-outboard (stbd)
    TEAR_X, TEAR_A = (4.25, 6.8), (math.pi - 0.75, math.pi + 0.5)

    def jag(xm, a, lo, hi, amp):
        return lo - amp * dmg_hash(xm, a, 1) <= a <= hi + amp * dmg_hash(xm, a, 2)

    def body_mask(xm, rm, a):
        if not dmg:
            return False
        if xm > 9.95 and jag(xm, a, LIP[0], LIP[1], 0.35):
            return True
        if TEAR_X[0] - 0.4 * dmg_hash(a, 3, 4) < xm < TEAR_X[1] + 0.4 * dmg_hash(a, 5, 6) and \
                jag(xm, a, TEAR_A[0], TEAR_A[1], 0.25):
            return True
        return False

    def body_mat(xm, rm, a):
        if rm < 1.9 and xm > 9.0:
            return "M_DarkMetal"                                 # inner duct
        if xm < 3.45:
            return "M_HeatTint"
        if xm < 5.02:
            return "M_EngineTi"
        if dmg:
            # peeled paint: smooth noise mask in the shader (white -> primer rim -> bare metal), biased by
            # the burn FX colour around the tear / torn lip — no per-face stair-stepping
            return "M_HullPeel"
        return "M_HullWhite"

    prof = [BODY[0]]
    for (x0, r0), (x1, r1) in zip(BODY, BODY[1:]):      # densify long spans so damage / paint loss is patchy
        n = max(1, int(abs(x1 - x0) / (0.5 if dmg else 1.2)))
        prof += [(lerp(x0, x1, k / n), lerp(r0, r1, k / n)) for k in range(1, n + 1)]
    lathe2(mb, prof, 64 if dmg else 48, body_mat, body_mask)
    # --- mid section: ribs, step rings, hatches, external pipes & cable looms
    for x in (3.47, 5.02, 7.42):
        ring(mb, x, 2.2 if x < 7 else 2.23, 0.12, 0.06, "M_StructGray")
    for x in (6.2,):
        ring(mb, x, 2.23, 0.22, 0.05, "M_DarkMetal",
             arc=None if not dmg else (TEAR_A[1] + 0.3, TEAR_A[0] - 0.3 + TAU))
    for x0, ang in ((6.3, math.pi / 2), (6.3, out_a + side * 0.9), (8.4, math.pi / 2 + side * 0.7), (4.25, out_a - side * 0.6)):
        if dmg and TEAR_A[0] - 0.4 < ang % TAU < TEAR_A[1] + 0.4:
            continue
        nrm = Vector((0, math.cos(ang), math.sin(ang)))
        F = frame(nrm * 2.23, nrm, (1, 0, 0))
        G.rrect_ring(mb, F, 1.3, 0.75, 0.08, 0.04, 0.015, "M_DarkMetal")
        G.box(mb, F @ T(0.45, 0, 0.03), 0.06, 0.26, 0.04, "M_StructGray")
    for q, (ang, rr, mat) in enumerate(((out_a - side * 1.9, 2.3, "M_Copper"), (out_a - side * 2.05, 2.29, "M_StructGray"),
                                        (out_a - side * 2.2, 2.31, "M_DarkMetal"))):
        pts = [cpt(1.6, 2.0 + 0.11, ang), cpt(3.2, 2.06 + 0.11, ang), cpt(3.6, rr, ang), cpt(7.2, rr, ang),
               cpt(7.6, rr + 0.03, ang)]
        G.tube(mb, pts, 0.055 if q == 0 else 0.04, mat, 6)
    for x in (2.4, 4.2, 5.6, 7.0):                                        # pipe clamps
        a = out_a - side * 2.05
        G.box(mb, frame(cpt(x, 2.25 if x > 3.5 else 2.1, a), cpt(0, 1, a), (1, 0, 0)), 0.12, 0.6, 0.08, "M_StructGray")
    # --- aft section: radiator fin ring (heat-tinted titanium)
    for k in range(36):
        a = TAU * (k + 0.5) / 36
        if dmg and rnd.random() < 0.25:
            continue
        nrm = cpt(0, 1, a)
        G.box(mb, frame(cpt(1.75, 2.0, a), nrm, (1, 0, 0)), 2.1, 0.035, 0.26, "M_HeatTint", z0=True)
    for x in (0.65, 2.85):
        ring(mb, x, 2.0, 0.14, 0.27, "M_EngineTi")
    # --- front section: red oath band + pod number
    ring(mb, 9.2, 2.27, 0.6, 0.012, "M_OathRed", arc=(0.25, 1.65) if dmg else None)
    from .p_text import fonts, geo_h
    F_ = fonts()
    v, f, wtxt = geo_h(P.POD_NUM[name], F_["latin"], 0.62)
    nrm = Vector((0, side, 0))
    Mt = frame(Vector((8.3, 0, -0.31)) + nrm * 2.285, nrm, (1, 0, 0) if side < 0 else (-1, 0, 0)) @ T(-wtxt / 2, 0, 0)
    mb.add(v, f, "M_PaintDark", False, Mt)
    # --- fan: spinner, rotor blades, stator vanes
    lathe2(mb, [(9.15, 0.62), (9.6, 0.6), (10.1, 0.42), (10.45, 0.16), (10.55, 0.0)], 24,
           lambda xm, rm, a: "M_HullWhite" if xm > 10.0 else "M_StructGray")
    lathe2(mb, [(9.0, 1.76), (9.0, 0.55)], 48, lambda *_: "M_DarkMetal")                 # fan case back wall
    # dense dark rotor (blades overlap so the blue glow only shows through the gaps / hub ring)
    nb = 24
    for k in range(nb):
        a = TAU * k / nb
        if dmg and (LIP[0] - 0.2 < a < LIP[1] + 0.1 or k in (3, 9, 14, 15)):
            continue
        Lb = 1.14 if not (dmg and k % 4 == 1) else rnd.uniform(0.35, 0.7)
        G.box(mb, R(math.degrees(a), 'X') @ T(9.55, 0, 0.6 + Lb / 2) @ R(40, 'Z'), 0.42, 0.035, Lb,
              "M_DarkMetal")
    lathe2(mb, [(9.7, 1.7), (9.7, 1.745), (9.42, 1.745), (9.42, 1.7), (9.7, 1.7)], 48, lambda *_: "M_EngineTi")  # blade tip shroud
    for k in range(16):
        a = TAU * (k + 0.5) / 16
        G.box(mb, R(math.degrees(a), 'X') @ T(9.18, 0, 1.17) @ R(-12, 'Z'), 0.22, 0.03, 1.12, "M_StructGray")
    if not dmg:
        gl = MB("ANCHOR_intake_" + name)                       # blue glow behind the blades (R3 naming)
        lathe2(gl, [(9.03, 0.58), (9.03, 1.74)], 48, lambda *_: "E_Intake")
        lathe2(gl, [(10.96, 1.86), (10.75, 1.81), (10.3, 1.78)], 48, lambda *_: "E_Intake")
    # --- nozzle
    nozzle(mb, em, 1.0, rnd, dmg)
    # --- damage: torn lip shards, open mid-shell, ribs, pipes, hanging cables, embers
    if dmg:
        for k in range(9):                                                         # curled lip shards
            a = lerp(LIP[0] - 0.25, LIP[1] + 0.25, k / 8) + rnd.uniform(-0.08, 0.08)
            edge = LIP[0] if k < 4 else LIP[1]
            if 2 <= k <= 6:
                a, x0 = lerp(LIP[0], LIP[1], (k - 2) / 4), 9.95
            else:
                x0 = rnd.uniform(10.0, 10.9)
            nrm = cpt(0, 1, a)
            M = frame(cpt(x0, 2.2, a), nrm, (1, 0, 0)) @ R(rnd.uniform(25, 70), 'Y') @ R(rnd.uniform(-30, 30), 'Z')
            G.box(mb, M @ T(0.18, 0, 0.05), rnd.uniform(0.3, 0.6), rnd.uniform(0.2, 0.4), 0.04,
                  "M_HullWhite" if k % 3 else "M_Burn")
        lathe2(mb, [(TEAR_X[0] - 0.6, 1.86), (TEAR_X[1] + 0.6, 1.86)], 32, lambda *_: "M_DarkMetal",
               lambda xm, rm, a: not (TEAR_A[0] - 0.6 < a < TEAR_A[1] + 0.6))     # inner liner behind the tear
        for x in (4.55, 5.25, 5.95, 6.6):                                          # exposed frame ribs
            pts = [cpt(x, 2.15, lerp(TEAR_A[0] - 0.4, TEAR_A[1] + 0.4, q / 10)) for q in range(11)]
            if x == 5.95:
                pts = pts[:6] + [pts[5] + Vector((0.15, 0, -0.35))]                 # one buckled rib
            G.tube(mb, pts, 0.07, "M_StructGray", 6, caps=True)
        for q in range(4):                                                         # internal pipes
            a = lerp(TEAR_A[0] - 0.2, TEAR_A[1] + 0.2, q / 3)
            G.tube(mb, [cpt(3.8, 1.75 - 0.05 * q, a), cpt(7.2, 1.75 - 0.05 * q, a)], 0.07 - 0.01 * q,
                   "M_Copper" if q % 2 else "M_DarkMetal", 8)
        for q in range(6):                                                         # cables hanging out
            x0 = lerp(TEAR_X[0] + 0.2, TEAR_X[1] - 0.2, q / 5)
            p0 = cpt(x0, 2.0, TEAR_A[1] - 0.05)
            outv = cpt(0, 1, TEAR_A[1])
            drop = rnd.uniform(0.8, 1.9)
            pts = [p0 + outv * 0.0, p0 + outv * 0.25 + Vector((0.05, 0, -0.2)),
                   p0 + outv * 0.35 + Vector((0.1, 0, -drop * 0.6)), p0 + outv * 0.3 + Vector((0.12, 0, -drop))]
            G.tube(mb, pts, rnd.uniform(0.025, 0.045), ("M_Copper", "M_DarkMetal", "M_OathRed")[q % 3], 5)
        emb = MB("EMI_ember_damaged")
        for x0, a in ((5.3, math.pi - 0.1), (5.9, math.pi + 0.15), (4.8, math.pi - 0.35)):
            G.sphere(emb, T(*cpt(x0, 1.7, a)), 0.12, "E_Ember", 8, 4)
        W = pod_W(name)
        xf(emb, 0, W)
        emb.build(fx=False)
        sp = W @ cpt(sum(TEAR_X) / 2, 2.0, math.pi - 0.1)
        anchor("ANCHOR_spark_damaged", sp, 0.5, (0, 0, 0))
        anchor("ANCHOR_intake_" + name, W @ Vector((10.9, 0, 0)), 0.8, (0, math.pi / 2, 0))
    W = pod_W(name)
    xf(mb, 0, W)
    ob = mb.build(mods=[WN])
    if em is not None:
        xf(em, 0, W)
        em.build(fx=False)
        xf(gl, 0, W)
        g = gl.build(fx=False)
    anchor("ANCHOR_exhaust_" + name, W @ Vector((-2.4, 0, 0)), 1.4)
    return ob


def build_main_nozzle():
    zc = P.Z_CENTER
    mb, em = MB("ENG_main_nozzle"), MB("EMI_exhaust_main")
    G.lathe(mb, [(-0.5, 2.3), (-0.5, 2.95), (0.1, 2.95)], "M_EngineTi", 56)          # thrust collar
    for k in range(10):                                                                 # collar bolts / brackets
        a = TAU * (k + 0.5) / 10
        G.box(mb, frame(cpt(-0.25, 2.97, a), cpt(0, 1, a), (1, 0, 0)), 0.4, 0.3, 0.12, "M_StructGray")
    G.lathe(mb, [(0.1, 2.7), (0.1, 2.8), (0.6, 2.8), (0.6, 2.6)], "M_StructGray", 56)       # mount ring into the stern
    nozzle(mb, em, 1.3, random.Random(4), False)
    W = T(P.NOZZLE_SHIFT, 0, zc)
    xf(mb, 0, W); xf(em, 0, W)
    # four auxiliary thrusters clustered on the stern step around the main nozzle (reference rear view)
    for k, th in enumerate((0.72, math.pi - 0.72, math.pi + 0.72, TAU - 0.72)):
        p = hull_pt(0.0, th, 0.86)
        o, oe = len(mb.v), len(em.v)
        lathe2(mb, [(0.0, 0.5), (0.0, 0.66), (0.38, 0.66), (0.38, 0.55)], 24, lambda *_: "M_StructGray")
        nozzle(mb, em, 0.3, random.Random(40 + k), False)
        Wa = T(-0.42, p.y, p.z)
        xf(mb, o, Wa); xf(em, oe, Wa)
    ob = mb.build(mods=[WN])
    eob = em.build(fx=False)
    anchor("ANCHOR_exhaust_main", (P.NOZZLE_X0 + P.NOZZLE_SHIFT, 0, zc), 2.0)
    return ob, eob


# ---------------------------------------------------------------- pylons
def pylon_pts(kind, side):
    (rle, rte, ry, rz), (tle, tte, ty, tz), t0, t1 = P.PYLON[kind]
    return (Vector((rle, side * ry, rz)), Vector((rte, side * ry, rz)),
            Vector((tle, side * ty, tz)), Vector((tte, side * ty, tz)), t0, t1)


def wing_up(le0, te0, le1, te1):
    span = ((le1 + te1) - (le0 + te0)) / 2
    up = span.cross(te0 - le0).normalized()
    return up if up.z >= 0 else -up


def wpt(geo, s, c, sg=0, lift=0.0):
    le0, te0, le1, te1, t0, t1 = geo
    le, te = le0.lerp(le1, s), te0.lerp(te1, s)
    up = wing_up(le0, te0, le1, te1)
    return le + (te - le) * c + up * (sg * (lerp(t0, t1, s) * G.naca(c) + lift))


def hull_exit(geo):
    s = 1.0
    while s > 0 and not inside_hull(wpt(geo, s, 0.5)):
        s -= 0.01
    return s


def pylon_pivot():
    geo = pylon_pts("upper", -1)
    s = hull_exit(geo) + 0.04
    return wpt(geo, s, 0.5)


def sub_geo(geo, s0, s1):
    le0, te0, le1, te1, t0, t1 = geo
    return (le0.lerp(le1, s0), te0.lerp(te1, s0), le0.lerp(le1, s1), te0.lerp(te1, s1), lerp(t0, t1, s0), lerp(t0, t1, s1))


def wing_seg(mb, geo, s0, s1, mat="M_HullWhite", jit=None, reverse=False, cap="M_Burn", ns=6, K=14, scale=1.0):
    le0, te0, le1, te1, t0, t1 = sub_geo(geo, s0, s1)
    # v4.2 r2 (review #1): no full-span dark leading edge — head-on it read as a grey tube; the skin is
    # white to the nose of the airfoil, dark only on the narrow root / tip hoops (pylon_details)
    fm = lambda c, sg: mat
    if reverse:
        G.wing(mb, le1, te1, le0, te0, t1 * scale, t0 * scale, (0, 0, 1), mat, ns=ns, K=K, fmat_fn=fm,
               jitter_last=jit, cap_mat=cap)
    else:
        G.wing(mb, le0, te0, le1, te1, t0 * scale, t1 * scale, (0, 0, 1), mat, ns=ns, K=K, fmat_fn=fm,
               jitter_last=jit, cap_mat=cap)


def pylon_details(mb, geo, s_exit, side, rnd, broken=False):
    """Root fairing, rib bands, pipe bundle, service hatch on a pylon span segment."""
    le0, te0, le1, te1, t0, t1 = geo
    up = wing_up(le0, te0, le1, te1)
    spanv = ((le1 + te1) - (le0 + te0)).normalized()
    # (v4.2: the old ellipsoid root blob is replaced by real blend fillets, see build_fillets)
    # v4.2 r2 (review #1): only two narrow dark hoops, one just outboard of the root fillet and one just
    # inboard of the pod fillet; the span between them stays a clean white airfoil
    L = ((le1 + te1) / 2 - (le0 + te0) / 2).length
    s_pod = 1.0 - BODY_OUT[-1][1] * P.POD_SCALE / L                                # where the span enters the pod
    hs = (P.FILLET_HULL_UP if le0.y == 0 else P.FILLET_HULL)[1] / L
    ps = (P.FILLET_POD_UP if le0.y == 0 else P.FILLET_POD)[1] / L
    # v4.3: the wrecked pylon gets no root hoop / root pipe bundle — next to the tear they read as a
    # second dark slash and straight "claw" sticks; the tear itself carries the damage (build_broken_pylon)
    for s in ((s_pod - ps - 0.03,) if broken else (s_exit + hs + 0.03, s_pod - ps - 0.03)):
        if not s_exit + 0.02 < s < s_pod:
            continue
        wing_seg(mb, geo, s - 0.008, s + 0.008, "M_StructGray", cap="M_StructGray", ns=1, K=18, scale=1.04)
    # short pipe bundle at the root only, diving back into the skin (no full-span "handrail")
    s_a = s_exit + 0.02
    s_b = min(s_a + 0.16, s_pod - 0.1)
    for q, (c, mat, r) in enumerate(((0.42, "M_Copper", 0.06), (0.5, "M_DarkMetal", 0.05), (0.58, "M_StructGray", 0.045))):
        if broken:
            break
        pts = [wpt(geo, lerp(s_a, s_b, k / 6), c, 1, (0.07 + r) * min(1.0, (6 - k) / 2.5) - 0.02) for k in range(7)]
        G.tube(mb, pts, r, mat, 6)
    for s in (() if broken else (lerp(s_a, s_b, 0.35),)):
        p = wpt(geo, s, 0.5, 1, 0.12)
        G.box(mb, frame(p, up, (1, 0, 0)), 0.55, 0.12, 0.1, "M_StructGray")
    sh = (s_exit + hs + s_pod - ps) / 2                                          # service hatches mid-span
    p = wpt(geo, sh, 0.2, 1, 0.005)
    F = frame(p, up, (1, 0, 0))
    G.rrect_ring(mb, F, 1.1, 0.6, 0.06, 0.035, 0.015, "M_DarkMetal")
    G.box(mb, F @ T(0.38, 0, 0.03), 0.05, 0.22, 0.04, "M_HazardY")
    p = wpt(geo, sh, 0.6, -1, 0.005)
    G.rrect_ring(mb, frame(p, -up, (1, 0, 0)), 1.4, 0.5, 0.06, 0.035, 0.015, "M_DarkMetal")


def build_pylons():
    rnd = random.Random(17)
    mb = MB("ENG_pylons")
    nav = MB("EMI_navlights")
    for name, (y, z, ok) in P.PODS.items():
        kind = "upper" if z > 0 else "lower"
        side = 1 if y > 0 else -1
        geo = pylon_pts(kind, side)
        se = hull_exit(geo)
        if ok:
            wing_seg(mb, geo, 0.0, 1.0, ns=12, K=18, cap="M_StructGray")
            pylon_details(mb, geo, se, side, rnd)
        else:
            build_broken_pylon(mb, geo, se, rnd)
        if kind == "lower":                                 # wingtip nav-light fairing on pod flank
            p = Vector((P.NAV_X, y + side * 2.05 * P.POD_SCALE, z))
            G.sphere(mb, T(*p) @ S(0.9, 0.22, 0.28), 1.0, "M_StructGray", 14, 6)
            q = (p.x + 0.55, p.y + side * 0.02, p.z)
            G.sphere(nav, T(*q), 0.15, "E_NavRed" if side > 0 else "E_NavGreen", 10, 5)
            anchor("ANCHOR_navlight_" + ("port" if side > 0 else "stbd"), q, 0.4, (0, 0, 0))
    build_tie_struts(mb, rnd)
    return mb.build(mods=[WN]), nav.build(fx=False), build_fillets()


# ---------------------------------------------------------------- v4.2 fillets (R9.1 / R9.2)
FK = 18                                     # airfoil ring resolution of the fillets (= pylon K)


def wing_ring(K=FK):
    cs = [0.5 * (1 - math.cos(math.pi * k / K)) for k in range(K + 1)]
    return list(zip(cs + cs[-2:0:-1], [1] * (K + 1) + [-1] * (K - 1)))


BODY_OUT = BODY[:15]                       # outer skin radius profile (monotonic in x)


def body_r(xl):
    if xl <= BODY_OUT[0][0]:
        return BODY_OUT[0][1]
    for (x0, r0), (x1, r1) in zip(BODY_OUT, BODY_OUT[1:]):
        if xl <= x1:
            return lerp(r0, r1, (xl - x0) / max(x1 - x0, 1e-6))
    return BODY_OUT[-1][1]


def pod_host(name):
    """-> (inside, closest) for the pod's outer skin, in world space."""
    W = pod_W(name)
    Wi = W.inverted()
    R3 = W.to_3x3()

    def inside(p):
        q = Wi @ p
        return -0.1 < q.x < 11.0 and math.hypot(q.y, q.z) < body_r(q.x)

    def closest(p):
        q = Wi @ p
        a = math.atan2(q.z, q.y)
        r = body_r(q.x)
        pt = W @ Vector((q.x, r * math.cos(a), r * math.sin(a)))
        n = (R3 @ Vector((0.0, math.cos(a), math.sin(a)))).normalized()
        return a, pt, n
    return inside, closest


def build_fillets():
    """Blend fillets where every pylon meets the hull (except the torn root of the wrecked one) and where
    every pylon meets its pod, so hull -> pylon -> pod reads as one continuous structure."""
    mb = MB("HULL_pylon_fillets")
    ring = wing_ring()
    m = len(ring)
    Bm = bend_matrix()
    hull_host = (inside_hull, hull_closest)
    n = 0
    for name, (y, z, ok) in P.PODS.items():
        kind = "upper" if z > 0 else "lower"
        side = 1 if y > 0 else -1
        geo = pylon_pts(kind, side)
        sp = hull_exit(geo) + 0.04
        hf, hs = P.FILLET_HULL_UP if kind == "upper" else P.FILLET_HULL
        pf, ps = P.FILLET_POD_UP if kind == "upper" else P.FILLET_POD
        def rf(j, s, M=None):
            c, sg = ring[j]
            p = wpt(geo, s, c, sg)
            return p if M is None else M @ p
        ctr = lambda s: wpt(geo, s, 0.45)
        if ok:
            n += span_fillet(mb, rf, m, 0.0, 1.0, *hull_host, hf, hs, centre_fn=ctr, xmin=0.4)
            n += span_fillet(mb, rf, m, 1.0, 0.0, *pod_host(name), pf, ps, centre_fn=ctr)
        else:                                                    # bent outer half: pod fillet only
            n += span_fillet(mb, lambda j, s: rf(j, s, Bm), m, 1.0, sp + 0.03, *pod_host(name), pf, ps,
                             centre_fn=lambda s: Bm @ wpt(geo, s, 0.45))
    print("[XB] pylon fillets: %d quads" % n)
    return mb.build()


def build_broken_pylon(mb, geo, se, rnd):
    """Starboard-upper: pylon intact but bent ~8 deg down outboard of a torn root."""
    sp = se + 0.04
    # v4.3: ragged, interleaved tear edges (saw-tooth along the chord, not a straight slit) ...
    def rag(side):
        return lambda c, sg: Vector(((rnd.random() - 0.5) * 0.18, rag_y(c, sg, side), (rnd.random() - 0.5) * 0.08))
    wing_seg(mb, geo, 0.0, sp - 0.012, ns=10, K=18, jit=rag(0))
    o = len(mb.v)
    wing_seg(mb, geo, sp + 0.012, 1.0, ns=8, K=18, jit=rag(1), reverse=True)
    pylon_details(mb, geo, se, -1, rnd, broken=True)
    _curled_lips(mb, geo, sp + 0.012, 1, rnd)                                      # outer lip (bent with the span)
    xf(mb, o, bend_matrix())
    _curled_lips(mb, geo, sp - 0.012, 0, rnd)                                      # root lip
    Bm = bend_matrix()
    # ... a few cables sagging INSIDE the gap (none crossing on top of the skin) ...
    for k, c in enumerate((0.3, 0.47, 0.63)):
        p0 = wpt(geo, sp - 0.02, c, 1, -0.35 * lerp(P.PYLON["upper"][2], P.PYLON["upper"][3], sp))
        p1 = Bm @ wpt(geo, sp + 0.02, c + 0.03, 1, -0.35 * lerp(P.PYLON["upper"][2], P.PYLON["upper"][3], sp))
        mid = (p0 + p1) / 2 + Vector((0.05, 0.0, -0.45 - 0.25 * k))
        G.tube(mb, [p0, mid, p1], 0.045 if k != 1 else 0.06, "M_Copper" if k == 1 else "M_DarkMetal", 6)
    for k in range(4):                                                             # loose cables hanging
        p0 = wpt(geo, sp, 0.2 + 0.18 * k, -1)
        G.tube(mb, [p0, p0 + Vector((0.1, -0.15, -0.6)), p0 + Vector((0.15, -0.1, -1.1 - 0.4 * rnd.random()))],
               0.03, "M_DarkMetal" if k % 2 else "M_OathRed", 5)


def rag_y(c, sg, side):
    """World-Y offset of the torn edge (stbd pylon: -Y = outboard). side 0 = root stub (teeth reach
    outboard), 1 = bent outer part (teeth reach inboard); the two tooth rows interleave."""
    k = int(c * 11 + (3 if sg < 0 else 0))
    big = (k % 2) == (1 - side)
    a = (0.08 + 0.24 * dmg_hash(c * 7.0, sg, side + 2)) if big else 0.03
    return -a if side == 0 else a


def _curled_lips(mb, geo, s, side, rnd):
    """v4.3: torn skin petals along a tear lip, peeled up and back over their own skin, white paint on
    top, burnt underside. side 0 = root stub lip, 1 = bent outer lip."""
    le0, te0, le1, te1, t0, t1 = geo
    spanv = (((le1 + te1) - (le0 + te0)) / 2).normalized()
    sgn = -1 if side == 0 else 1
    up = wing_up(le0, te0, le1, te1)
    chord = (te0 - le0).normalized()
    c = 0.06
    while c < 0.94:
        w = rnd.uniform(0.07, 0.15)
        for sg in (1, -1):
            if rnd.random() < 0.3:
                continue
            L = rnd.uniform(0.18, 0.5)
            curl = math.radians(rnd.uniform(35, 110))
            tw = rnd.uniform(-0.25, 0.25)
            nrm = up * sg
            def F(u, v, off=0.0):
                cc = c + (v - 0.5) * w
                base = wpt(geo, s, cc, sg) + Vector((0.0, rag_y(cc, sg, side), 0.0))
                a = u * curl
                d = spanv * sgn                              # petals peel back over their own skin
                return base + d * (math.sin(a) * L / curl * 1.6) + nrm * ((1 - math.cos(a)) * L / curl * 1.6 + off) \
                    + chord * (tw * u * L)
            G.grid(mb, lambda u, v: F(u, v, 0.012), 3, 1, "M_HullWhite", smooth=True)
            G.grid(mb, lambda u, v: F(u, 1 - v, -0.012), 3, 1, "M_Burn", smooth=True)
        c += w + rnd.uniform(0.0, 0.08)


def build_tie_struts(mb, rnd):
    """Vertical tie strut between each side's upper and lower pods (visible in the side-view gap)."""
    for side in (1, -1):
        y = side * P.POD_Y
        ext = 1.9 * P.POD_SCALE
        zl, zu = P.PODS["lower_port"][1] + ext, P.PODS["upper_port"][1] - ext
        x = P.TIE_X
        if side > 0:
            G.box(mb, T(x, y, (zl + zu) / 2), 0.8, 0.32, zu - zl, "M_StructGray")
            G.box(mb, T(x + 0.42, y, (zl + zu) / 2), 0.12, 0.2, zu - zl, "M_HullWhite")
            G.cyl(mb, T(x - 0.55, y, zl), 0.11, zu - zl, "M_EngineTi", 10)
            G.cyl(mb, T(x - 0.55, y, zl + 0.2), 0.16, (zu - zl) * 0.45, "M_DarkMetal", 10)
            for zz in (zl + 0.1, zu - 0.1):
                G.box(mb, T(x - 0.2, y, zz), 1.3, 0.45, 0.22, "M_DarkMetal")
        else:                                                                     # snapped strut, two stubs
            h = 0.85
            G.box(mb, T(x, y, zl + h / 2), 0.8, 0.32, h, "M_StructGray")
            G.cyl(mb, T(x - 0.55, y, zl), 0.11, h * 0.8, "M_EngineTi", 10)
            G.box(mb, T(x - 0.2, y, zl + 0.1), 1.3, 0.45, 0.22, "M_DarkMetal")
            for k in range(4):
                G.box(mb, T(x - 0.3 + 0.2 * k, y, zl + h + 0.1) @ R(rnd.uniform(-35, 35), 'Y'), 0.18, 0.3,
                      0.25 + 0.2 * rnd.random(), "M_Burn" if k % 2 else "M_StructGray")
            o = len(mb.v)
            zu_l = P.PODS["upper_stbd"][1] - ext
            G.box(mb, T(x, y, zu_l - 0.35), 0.8, 0.32, 0.7, "M_StructGray")
            G.box(mb, T(x - 0.2, y, zu_l - 0.1), 1.3, 0.45, 0.22, "M_DarkMetal")
            for k in range(3):
                G.box(mb, T(x - 0.25 + 0.25 * k, y, zu_l - 0.75) @ R(rnd.uniform(-35, 35), 'Y'), 0.2, 0.3, 0.3,
                      "M_Burn")
            xf(mb, o, bend_matrix())
