# -*- coding: utf-8 -*-
"""Retractable landing gear (R6): 4 Z-fold multi-joint legs, bays cut into the hull, twin doors per bay,
Blender action `gear_deploy` (frame 0 stowed -> frame 60 landed).

Deployed leg (side view): the armoured upper strut leans aft/outboard from the hinge to a protruding knee,
the lower strut (oleo housing + chrome piston) leans back the other way to the ankle -> a readable "Z".
A drag brace runs from the bay roof to the knee, a side brace from the inboard bracket to the knee.
Stowed: the upper strut swings flat into the bay, the lower strut jack-knifes back along it and the
pad stays level, hanging under the ankle — everything above the hull skin, doors flush.

Hierarchy per leg <pos> in fl / fr / rl / rr (all joints rotate about world Y):
  GEAR_<pos>            hinge bracket + upper strut + braces (origin = hinge)
    GEAR_<pos>_oleo     knee joint + lower strut / shock absorber + torque links (origin = knee)
      GEAR_<pos>_foot   ankle + articulated Ø2.8 m foot pad (origin = ankle)
  GEAR_DOOR_<pos>_a/b   bay doors (origin on the outer hinge line, rotate about X)
"""
import math
import bpy
from mathutils import Vector, Matrix
from .core import MB, lerp, T, R, frame
from .shapes import hull_pt, hull_nrm, th_bot, z_bot
from . import prims as G
from . import params as P

H1_MIN = 2.4             # minimum upper strut drop (hinge -> knee); the upper strut takes 55% of the drop
KNEE_X = 1.8             # knee protrudes this far toward the stow side (fd)
ANKLE_X = 1.3            # ankle swings back this far (opposite side)
Y_HINGE, Y_KNEE, Y_ANKLE = -0.2, 0.5, 0.1    # lateral offsets (x outboard sign) — legs splay outboard
PAD_DROP = 0.55          # ankle -> sole
BAY_AFT, BAY_FWD = 5.2, 1.75                # bay extent from the hinge toward / away from the stow side
DOOR_OPEN = 90.0
DOOR_OUT_W = 1.05        # outboard door width (inboard door takes the rest of the bay)
ACTION = "gear_deploy"
CUTTER_COLL = "XINGBO_CUTTERS"


def _wrap(a):
    return (a + math.pi) % (2 * math.pi) - math.pi


def _fitted(pos):
    return pos in getattr(P, "GEAR_BAY_FIT", ())


def _knee_x(pos):
    return P.GEAR_KNEE_X_FRONT if _fitted(pos) else KNEE_X


def _joints(pos, hz):
    """Deployed hinge / knee / ankle for a given hinge height."""
    hx, hy, fd, pr, gk = P.GEAR[pos]
    sy = 1 if hy > 0 else -1
    o = Vector((hx, hy + sy * Y_HINGE, hz))
    H1 = max(H1_MIN, (hz - P.GROUND_Z - PAD_DROP) * 0.55)
    yk = Y_KNEE + 1.4 * (gk - 1.0)             # heavy rear legs splay their knee further outboard
    if _fitted(pos):                           # v4.3: front knees tuck inboard -> stowed knee clears the jaw bilge
        yk = P.GEAR_KNEE_Y_FRONT
    knee = o + Vector((fd * _knee_x(pos), sy * (yk - Y_HINGE), -H1))
    h2 = hz - P.GROUND_Z - H1 - PAD_DROP
    ankle = knee + Vector((-fd * ANKLE_X, sy * (Y_ANKLE - yk), -h2))
    return o, knee, ankle


def stow_extent(pos, hz):
    """(rear, front) distance of the stowed leg from the hinge along the fold direction: the upper strut
    lies flat toward the stow side, the lower strut folds back along it, the level pad hangs at the ankle."""
    hx, hy, fd, pr, gk = P.GEAR[pos]
    o, knee, ankle = _joints(pos, hz)
    lk, ll = (knee - o).length, (ankle - knee).length
    a_s = lk - ll                                         # stowed ankle along the fold direction
    front = max(lk + 0.7 * gk, a_s + pr + 0.15)           # knee barrel / pad rim
    rear = min(-0.75, a_s - pr - 0.15)                    # hinge bracket / pad rim
    return rear, front


def _xrange(pos):
    hx, hy, fd, pr, gk = P.GEAR[pos]
    if _fitted(pos):                                      # v4.3: bay fitted to the stowed leg
        r, f = stow_extent(pos, P.GEAR_CEIL_MAX - 1.0)
        a, b = hx + fd * f, hx + fd * r
        assert min(a, b) >= P.GEAR_BAY_MIN_X, "front bay %s reaches X %.2f (< %.2f, C-deck cabins)" % (
            pos, min(a, b), P.GEAR_BAY_MIN_X)
    else:
        a, b = hx + fd * BAY_AFT, hx - fd * BAY_FWD
    return min(a, b), max(a, b)


def bay_box(pos):
    hx, hy, fd, pr, gk = P.GEAR[pos]
    xa, xb = _xrange(pos)
    w = P.GEAR_BAY_W_REAR if gk > 1.0 else P.GEAR_BAY_W
    return xa, xb, hy - w / 2, hy + w / 2


def leg_geo(pos):
    """Deployed joint positions + stow angles. -> dict(o, knee, ankle, hz, thL, thO, thF)."""
    hx, hy, fd, pr, gk = P.GEAR[pos]
    sy = 1 if hy > 0 else -1
    xa, xb, ya, yb = bay_box(pos)
    skin = max(z_bot(lerp(xa, xb, i / 8), lerp(ya, yb, j / 4)) for i in range(9) for j in range(5))
    hz = skin + 0.95 * gk                      # stowed strut housing (r 0.8 gk) / hanging pad clear the skin
    if _fitted(pos):                           # v4.3: front bays stay below the bridge floor (Z -1.4)
        hz = P.GEAR_CEIL_MAX - 1.0
    o, knee, ankle = _joints(pos, hz)
    k, l = knee - o, ankle - knee
    ak, al = math.atan2(k.z, k.x), math.atan2(l.z, l.x)
    tgt = 0.0 if fd > 0 else math.pi             # upper strut lies flat toward the stow side
    thL = _wrap(ak - tgt)
    thO = _wrap(al - (tgt + math.pi) - thL)       # lower strut folds back along the upper one
    thF = -(thL + thO)                            # pad stays level
    return {"o": o, "knee": knee, "ankle": ankle, "hz": hz, "skin": skin, "thL": thL, "thO": thO, "thF": thF,
            "sy": sy, "fd": fd, "pr": pr, "k": gk}


def _obj(name, mb, origin):
    """Build mb with its object origin at `origin` (verts were authored in world coords)."""
    for k in range(len(mb.v)):
        mb.v[k] = mb.v[k] - Vector(origin)
    ob = mb.build(fx=False)
    ob.location = origin
    return ob


def _bot(x, y, lift=0.0):
    th = th_bot(x, y)
    return hull_pt(x, th) + hull_nrm(x, th) * lift


def build_bays_and_cutters():
    """Static bay interiors + boolean cutters (hidden, not exported) applied to the fuselage."""
    mb = MB("BELLY_gear_bays")
    cc = bpy.data.collections.get(CUTTER_COLL) or bpy.data.collections.new(CUTTER_COLL)
    if cc.name not in bpy.context.scene.collection.children:
        bpy.context.scene.collection.children.link(cc)
    hull = bpy.data.objects["HULL_fuselage"]
    for pos in P.GEAR:
        g = leg_geo(pos)
        xa, xb, ya, yb = bay_box(pos)
        zc = g["hz"] + 1.0
        zlo = min(z_bot(x, y) for x in (xa, xb) for y in (ya, yb)) + 0.02
        # bay box (open at the bottom): ceiling + 4 walls. v4.3: the wall bottom edges follow the hull skin
        # (under the raked jaw a flat-bottomed box would hang out of the hull)
        v = [(x, y, zc) for x in (xa, xb) for y in (ya, yb)]
        mb.add(v, [(0, 1, 3, 2)], "M_DarkMetal", False)
        corners = [(xa, ya), (xb, ya), (xb, yb), (xa, yb)]
        for (x0, y0), (x1, y1) in zip(corners, corners[1:] + corners[:1]):
            n = 12
            pts = [(lerp(x0, x1, k / n), lerp(y0, y1, k / n)) for k in range(n + 1)]
            wv = [(x, y, min(z_bot(x, y) + 0.03, zc - 0.05)) for x, y in pts] + [(x, y, zc) for x, y in pts]
            mb.add(wv, [(k, k + 1, n + 2 + k, n + 1 + k) for k in range(n)], "M_DarkMetal", False)
        n = int((xb - xa) / 0.6)
        for k in range(1, n):                                                       # ceiling frames
            x = lerp(xa, xb, k / n)
            G.box(mb, T(x, (ya + yb) / 2, zc - 0.1), 0.12, yb - ya - 0.05, 0.2, "M_StructGray")
        for s in (ya + 0.35, yb - 0.35):                                            # ceiling longerons
            G.box(mb, T((xa + xb) / 2, s, zc - 0.16), xb - xa - 0.1, 0.16, 0.3, "M_StructGray")
        for q, yy in enumerate((ya + 0.12, yb - 0.12)):                             # wall pipes
            for r in range(2):
                G.tube(mb, [(xa + 0.1, yy, zc - 0.4 - 0.14 * r - 0.07 * q), (xb - 0.1, yy, zc - 0.4 - 0.14 * r - 0.07 * q)],
                       0.045, "M_Copper" if (q + r) % 2 else "M_StructGray", 6)
        for yy in (ya + 0.04, yb - 0.04):                                           # wall ribs (down to the skin)
            for k in range(1, n, 2):
                xr = lerp(xa, xb, k / n)
                zb_ = min(z_bot(xr, yy) + 0.06, zc - 0.3)
                G.box(mb, T(xr, yy, (zc + zb_) / 2), 0.1, 0.08, zc - zb_ - 0.05, "M_StructGray")
        for yy in (ya + 0.06, yb - 0.06):                                           # hazard band (inside the skin only)
            nseg = 8
            Ls = (xb - xa - 0.3) / nseg
            for k in range(nseg):
                xs_ = xa + 0.15 + Ls * (k + 0.5)
                if max(z_bot(xs_ - Ls / 2, yy), z_bot(xs_ + Ls / 2, yy)) > zc - 0.95:
                    continue
                G.box(mb, T(xs_, yy, zc - 0.85), Ls, 0.06, 0.14, "M_HazardY")
        for xx in (xa + 0.3, xb - 0.3):                                             # bay flood lamps (unlit)
            G.box(mb, T(xx, (ya + yb) / 2, zc - 0.05), 0.25, 0.6, 0.08, "M_PaintWhite")
        # cutter: slightly inside the door outline
        me = bpy.data.meshes.new("CUT_" + pos)
        cv = [(x, y, z) for x in (xa + 0.04, xb - 0.04) for y in (ya + 0.04, yb - 0.04) for z in (zlo - 1.5, zc - 0.05)]
        me.from_pydata(cv, [], [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)])
        cut = bpy.data.objects.new("CUT_gear_" + pos, me)
        cc.objects.link(cut)
        cut.hide_render = True
        cut.display_type = 'WIRE'
        m = hull.modifiers.new("BAY_" + pos, 'BOOLEAN')
        m.object, m.operation = cut, 'DIFFERENCE'
        try:
            m.solver = 'EXACT'
        except Exception:
            pass
    return mb.build(fx=False)


def _door(pos, side):
    """One door (half of the bay footprint) conforming to the hull bottom, hinged on its outer edge."""
    xa, xb, ya, yb = bay_box(pos)
    # asymmetric split: narrow outboard door (so the open door does not hide the leg in side views),
    # wide inboard door
    ym = yb - DOOR_OUT_W if P.GEAR[pos][1] > 0 else ya + DOOR_OUT_W
    y0, y1 = (ym + 0.008, yb + 0.02) if side == "a" else (ya - 0.02, ym - 0.008)
    hinge_y = yb + 0.02 if side == "a" else ya - 0.02
    xa, xb = xa - 0.02, xb + 0.02
    mb = MB("GEAR_DOOR_%s_%s" % (pos, side))
    F = lambda u, v: _bot(lerp(xa, xb, u), lerp(y0, y1, v))
    N = lambda u, v: hull_nrm(lerp(xa, xb, u), th_bot(lerp(xa, xb, u), lerp(y0, y1, v)))
    from .p_hull import ring_mat                 # v4.3: door skin matches the hull zone it sits in (belt / belly)
    xm_, ymd = (xa + xb) / 2, (y0 + y1) / 2
    G.slab(mb, F, N, 8, 3, 0.05, ring_mat(th_bot(xm_, ymd)), 0.006)
    # hazard stripes along the outer edge + split-line shadow strip at the inner edge
    yo = hinge_y + (-0.16 if side == "a" else 0.16)
    nseg = 7                                    # short segments so the stripes follow the keel sweep
    Lh = (xb - xa - 0.3) / nseg
    for k in range(nseg):
        xk = xa + 0.15 + Lh * (k + 0.5)
        p = _bot(xk, yo, 0.065)
        G.hazard(mb, frame(p, hull_nrm(xk, th_bot(xk, yo)), (1, 0, 0)), Lh, 0.16, pitch=0.25)
    vi = 0.0 if side == "a" else 1.0             # inner (split-line) edge in slab v
    G.slab(mb, lambda u, v: F(u, lerp(vi, abs(vi - 0.04), v)), lambda u, v: N(u, lerp(vi, abs(vi - 0.04), v)),
           8, 1, 0.012, "M_PaintDark", 0.056)
    # inner face: dark structure skin, stiffener grid and an actuator lug (reads when the door hangs open)
    # (all inner pieces are conforming slabs so they follow the curved bilge instead of poking through)
    def inner(u0, u1, v0, v1, lift, thick, mat, nu=6, nv=3):
        Fi = lambda u, v: F(lerp(u0, u1, u), lerp(v0, v1, v))
        Ni = lambda u, v: -N(lerp(u0, u1, u), lerp(v0, v1, v))
        G.slab(mb, Fi, Ni, nu, nv, thick, mat, lift)
    inner(0.01, 0.99, 0.03, 0.97, 0.0, 0.035, "M_StructGray")
    for k in range(6):
        u = lerp(0.06, 0.94, k / 5)
        inner(u - 0.012, u + 0.012, 0.06, 0.94, 0.03, 0.12, "M_DarkMetal", 1, 3)
    for v in (0.3, 0.7):
        inner(0.04, 0.96, v - 0.025, v + 0.025, 0.03, 0.12, "M_DarkMetal", 6, 1)
    for k in range(3):                                                                    # hinge knuckles
        x = lerp(xa + 0.5, xb - 0.5, k / 2)
        G.cyl(mb, Matrix.Translation(_bot(x, hinge_y, -0.05)) @ R(90, 'Y') @ T(0, 0, -0.2), 0.07, 0.4, "M_StructGray", 8)
    origin = _bot((xa + xb) / 2, hinge_y, -0.05)
    return _obj(mb.name, mb, origin)


def _yaxis(p, half, r, mb, mat, segs=14):
    """Pin / joint barrel along world Y centred at p."""
    G.cyl(mb, T(*p) @ R(90, 'X') @ T(0, 0, -half), r, 2 * half, mat, segs)


def _leg(pos):
    g = leg_geo(pos)
    o, kn, an, sy, fd, pr, gk = g["o"], g["knee"], g["ankle"], g["sy"], g["fd"], g["pr"], g["k"]
    Y = Vector((0, 1, 0))
    # ---- GEAR_<pos>: hinge bracket, armoured upper strut, drag + side braces, actuator, hydraulics
    up = MB("GEAR_" + pos)
    fit = _fitted(pos)
    # v4.3: the roof-side pieces rotate with the strut; on the front legs they are kept close to the hinge
    # so that the stowed leg stays under the bay ceiling (Z -1.6), not up in the bridge
    if fit:
        G.box(up, T(*o) @ T(0, -sy * 0.25, 0.3), 0.9, 2.2, 0.35, "M_StructGray")
    else:
        G.box(up, T(*o) @ T(0, -sy * 0.25, 0.42), 1.3, 2.2, 0.5, "M_StructGray")              # roof bracket
    _yaxis(o, 0.95, 0.3 * gk, up, "M_EngineTi", 16)                                            # trunnion
    for s in (-1, 1):
        G.box(up, T(*o) @ T(0, s * 0.82, 0.05), 0.85, 0.16, 0.85, "M_StructGray")       # lugs
    d1 = (kn - o).normalized()
    p0, p1 = o + d1 * 0.35, kn - d1 * 0.55
    G.tube(up, [p0, p0.lerp(p1, 0.12), p1], 0.8 * gk, "M_HullWhite", 24)                      # Ø1.6 housing
    for t, r, mat in ((0.0, 0.86, "M_DarkMetal"), (0.5, 0.84, "M_StructGray"), (1.0, 0.86, "M_DarkMetal")):
        c = p0.lerp(p1, t)
        G.cyl(up, frame(c, d1) @ T(0, 0, -0.14), r * gk, 0.28, mat, 24)                       # collars
    side = d1.cross(Y).normalized() * (-fd)
    fp = p0.lerp(p1, 0.55) + Vector((0, sy * 0.86 * gk, 0))                                    # outboard armour plate
    G.box(up, frame(fp, Vector((0, sy, 0)), d1), (p1 - p0).length * 0.55, 0.7, 0.1, "M_HullWhite")
    G.hazard(up, frame(fp + Vector((0, sy * 0.06, 0)), Vector((0, sy, 0)), d1), (p1 - p0).length * 0.4, 0.22,
             pitch=0.16)
    # drag brace: bay roof (stow side) -> knee, with a mid hinge (two links)
    b0 = o + (Vector((fd * 0.75, sy * 0.15, 0.15)) if fit else Vector((fd * 2.9, sy * 0.15, 0.65)))
    bm = b0.lerp(kn, 0.5) + side * 0.18
    G.tube(up, [b0, bm], 0.2 * gk, "M_DarkMetal", 12)
    G.tube(up, [bm, kn + Vector((0, sy * 0.15, 0.3))], 0.2 * gk, "M_DarkMetal", 12)
    _yaxis(bm, 0.28, 0.17, up, "M_EngineTi", 12)
    G.box(up, T(*b0), 0.3 if fit else 0.6, 0.6, 0.15 if fit else 0.25, "M_StructGray")
    # side brace (front view A-frame): inboard bracket -> knee
    s0 = o + Vector((0.0, -sy * 1.15, 0.15))
    G.tube(up, [s0, kn + Vector((0, -sy * 0.3, 0.35))], 0.16 * gk, "M_DarkMetal", 10)
    G.box(up, T(*s0), 0.45, 0.35, 0.45, "M_StructGray")
    # retraction actuator: dark cylinder + chrome rod from the roof to the strut
    a0 = o + (Vector((fd * 0.6, -sy * 0.55, 0.25)) if fit else Vector((fd * 1.9, -sy * 0.55, 0.6)))
    a1 = p0.lerp(p1, 0.45) + Vector((0, -sy * 0.75, 0))
    G.tube(up, [a0, a0.lerp(a1, 0.55)], 0.15, "M_DarkMetal", 10)
    G.tube(up, [a0.lerp(a1, 0.5), a1], 0.08, "M_Chrome", 8)
    _yaxis(a1, 0.15, 0.1, up, "M_StructGray", 8)
    for q, dy in enumerate((0.55, -0.55)):                                                # hydraulic lines
        pts = [o + Vector((0, sy * dy, 0.2)), p0.lerp(p1, 0.4) + Vector((0, sy * dy * 1.6, 0)),
               p1 + Vector((0, sy * dy * 1.5, 0.1)), kn + Vector((0, sy * dy * 1.25, -0.1))]
        G.tube(up, pts, 0.045, "M_Copper" if q else "M_DarkMetal", 6)
    leg = _obj(up.name, up, tuple(o))
    # ---- GEAR_<pos>_oleo: knee joint, lower strut housing, chrome piston, torque links (origin = knee)
    ol = MB("GEAR_%s_oleo" % pos)
    _yaxis(kn, 0.85 * gk, 0.62 * gk, ol, "M_StructGray", 20)                                        # knee barrel
    _yaxis(kn, 1.0 * gk, 0.3 * gk, ol, "M_EngineTi", 12)
    for s in (-1, 1):
        G.box(ol, frame(kn + Vector((0, s * 0.92 * gk, 0)), Vector((0, 1, 0)), (an - kn)), 1.0 * gk, (1.1 if _fitted(pos) else 1.6) * gk, 0.14, "M_DarkMetal")
    d2 = (an - kn).normalized()
    L2 = (an - kn).length
    q0, q1 = kn + d2 * 0.5, kn + d2 * (L2 * 0.58)
    G.tube(ol, [q0, q1], 0.56 * gk, "M_HullWhite", 22)                                         # oleo housing
    G.cyl(ol, frame(q0, d2) @ T(0, 0, -0.1), 0.62 * gk, 0.22, "M_DarkMetal", 22)
    G.cyl(ol, frame(q1, d2) @ T(0, 0, -0.15), 0.6 * gk, 0.3, "M_DarkMetal", 22)
    G.tube(ol, [q1, an - d2 * 0.3], 0.34 * gk, "M_Chrome", 20)                                 # piston
    nrm = d2.cross(Y).normalized() * fd                                                   # torque links side
    t0, tm, t1 = q1 - d2 * 0.1 + nrm * 0.45, q1.lerp(an, 0.5) + nrm * 0.85, an - d2 * 0.35 + nrm * 0.4
    for a, b in ((t0, tm), (tm, t1)):
        G.box(ol, frame((a + b) / 2, b - a, Y), 0.2, 0.14, (b - a).length + 0.15, "M_StructGray")
    _yaxis(tm, 0.12, 0.1, ol, "M_DarkMetal", 8)
    G.tube(ol, [kn + Vector((0, sy * 0.7, -0.2)), q1 + Vector((0, sy * 0.62, 0)), an + Vector((0, sy * 0.45, 0.4))],
           0.04, "M_Copper", 6)
    oleo = _obj(ol.name, ol, tuple(kn))
    oleo.parent = leg
    oleo.matrix_parent_inverse = Matrix.Identity(4)
    oleo.location = kn - o
    # ---- GEAR_<pos>_foot: ankle yoke + pad (origin = ankle)
    ft = MB("GEAR_%s_foot" % pos)
    _yaxis(an, 0.5 * gk, 0.24 * gk, ft, "M_EngineTi", 14)
    for s in (-1, 1):
        G.box(ft, T(*an) @ T(0, s * 0.4, -0.15), 0.6, 0.12, 0.55, "M_StructGray")
    G.box(ft, T(*an) @ T(0, 0, -0.36), 0.9 * gk, 0.95 * gk, 0.18, "M_StructGray")
    zp = -PAD_DROP
    M = T(*an) @ R(-90, 'Y')
    G.lathe(ft, [(zp, 0.0), (zp, pr + 0.06), (zp + 0.08, pr + 0.06)], "M_Rubber", 40, M=M)
    pk = 1.0 + 0.6 * (gk - 1.0) / 0.3                 # v4.2: rear pads get a thicker rim -> a solid foot, not a disc
    G.lathe(ft, [(zp + 0.08, pr), (zp + 0.22 * pk, pr), (zp + 0.3 * pk, pr * 0.8), (zp + 0.32 * pk, pr * 0.42),
                 (zp + 0.4 * pk, pr * 0.34), (zp + 0.4 * pk, 0.0)], "M_StructGray", 40, M=M)
    if gk > 1.0:                                                                          # dark side skirt
        G.lathe(ft, [(zp + 0.08, pr + 0.05), (zp + 0.24 * pk, pr + 0.05)], "M_DarkMetal", 40, M=M)
    G.cyl(ft, T(*an) @ T(0, 0, zp + 0.3), pr * 0.4, 0.1, "M_HullWhite", 24)
    for k in range(10):                                                                   # pad ribs
        a = 360.0 * k / 10
        G.box(ft, T(*an) @ T(0, 0, zp + 0.2) @ R(a, 'Z') @ T(pr * 0.62, 0, 0.06), pr * 0.62, 0.08, 0.2,
              "M_StructGray")
    G.hazard(ft, T(*an) @ T(0, 0, zp + 0.43), pr * 0.7, 0.16, pitch=0.12)
    foot = _obj(ft.name, ft, tuple(an))
    foot.parent = oleo
    foot.matrix_parent_inverse = Matrix.Identity(4)
    foot.location = an - kn
    return leg, oleo, foot, g


def _key(ob, path, frames_vals, index=-1):
    for fr, val in frames_vals:
        e = ob.rotation_euler.copy()
        e[index] = val
        ob.rotation_euler = e
        ob.keyframe_insert(path, index=index, frame=fr)


def build_gear():
    bays = build_bays_and_cutters()
    act = bpy.data.actions.get(ACTION) or bpy.data.actions.new(ACTION)
    out = {"bays": bays.name, "legs": [], "doors": []}
    for pos in P.GEAR:
        leg, oleo, foot, g = _leg(pos)
        da, db = _door(pos, "a"), _door(pos, "b")
        for ob in (leg, oleo, foot, da, db):
            ob.animation_data_create()
            ob.animation_data.action = act
        _key(da, "rotation_euler", [(0, 0.0), (14, math.radians(DOOR_OPEN))], 0)
        _key(db, "rotation_euler", [(0, 0.0), (14, math.radians(-DOOR_OPEN))], 0)
        # doors -> upper strut swings down -> knee unfolds -> pad levels out
        _key(leg, "rotation_euler", [(0, g["thL"]), (10, g["thL"]), (40, 0.0)], 1)
        _key(oleo, "rotation_euler", [(0, g["thO"]), (16, g["thO"]), (48, 0.0)], 1)
        _key(foot, "rotation_euler", [(0, g["thF"]), (44, g["thF"]), (60, 0.0)], 1)
        print("[XB] gear %s hinge z %.2f (skin %.2f) stow L %.1f O %.1f F %.1f deg" %
              (pos, g["hz"], g["skin"], *(math.degrees(g[k]) for k in ("thL", "thO", "thF"))))
        out["legs"].append([leg.name, oleo.name, foot.name])
        out["doors"] += [da.name, db.name]
    sc = bpy.context.scene
    sc.frame_start, sc.frame_end = P.GEAR_FRAMES
    sc.frame_set(0)
    return out


def set_pose(landed):
    bpy.context.scene.frame_set(P.GEAR_FRAMES[1] if landed else P.GEAR_FRAMES[0])
