# -*- coding: utf-8 -*-
"""Worlds, lights, cameras, EEVEE settings and render helpers."""
import math, time
import bpy
from mathutils import Vector, Matrix
from .core import coll, SHIP_COLL, STAGE_COLL
from .mats import lin, NT

VIEWS = {  # name: (direction from ship to camera, camera up)
    "front": ((1, 0, 0), (0, 0, 1)),
    "rear": ((-1, 0, 0), (0, 0, 1)),
    "stbd": ((0, -1, 0), (0, 0, 1)),
    "port": ((0, 1, 0), (0, 0, 1)),
    "top": ((0, 0, 1), (0, 1, 0)),
    "bottom": ((0, 0, -1), (0, -1, 0)),
}
HEROES = {  # name: (camera location, target, lens)
    "hero_front": ((60.0, -50.0, 31.0), (19.0, -0.5, -0.8), 42.0),
    "hero_rear": ((-40.0, -44.0, 19.0), (15.5, -1.0, 0.3), 42.0),
    "landed": ((44.0, -36.5, -9.0), (20.5, 0.0, -4.9), 25.5),
    "detail_pylon": ((-9.0, 30.0, 15.0), (6.0, 7.0, 2.5), 38.0),      # iteration close-up of the port fillets (not delivered)
    "detail_belly": ((30.0, -26.0, -16.0), (17.0, 0.0, -5.5), 34.0),  # iteration close-up of vault / breach (not delivered)
    "landed_side": ((26.0, -30.0, -8.0), (24.0, 0.0, -7.0), 30.0),       # iteration close-up of the gear (not delivered)
}


def ship_bbox():
    dg = bpy.context.evaluated_depsgraph_get()
    lo, hi = Vector((1e9,) * 3), Vector((-1e9,) * 3)
    for ob in coll(SHIP_COLL).all_objects:
        if ob.type != 'MESH':
            continue
        ev = ob.evaluated_get(dg)
        for c in ev.bound_box:
            p = ob.matrix_world @ Vector(c)
            lo = Vector(map(min, lo, p)); hi = Vector(map(max, hi, p))
    return lo, hi


def cam_matrix(loc, fwd, up):
    f = Vector(fwd).normalized()
    r = f.cross(Vector(up)).normalized()
    u = r.cross(f)
    m = Matrix((r, u, -f)).transposed().to_4x4()
    m.translation = Vector(loc)
    return m


def get_cam(name):
    ob = bpy.data.objects.get(name)
    if ob is None:
        ob = bpy.data.objects.new(name, bpy.data.cameras.new(name))
        coll(STAGE_COLL).objects.link(ob)
    ob.data.clip_start, ob.data.clip_end = 0.1, 5000.0
    return ob


def setup_ortho(view, width=1600, margin=1.6):
    d, up = map(Vector, VIEWS[view])
    lo, hi = ship_bbox()
    ctr = (lo + hi) / 2
    f = -d
    r = f.cross(up).normalized()
    corners = [Vector((x, y, z)) for x in (lo.x, hi.x) for y in (lo.y, hi.y) for z in (lo.z, hi.z)]
    w = max(abs((c - ctr).dot(r)) for c in corners) * 2 + 2 * margin
    h = max(abs((c - ctr).dot(up)) for c in corners) * 2 + 2 * margin
    cam = get_cam("CAM_" + view)
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = max(w, h)
    cam.matrix_world = cam_matrix(ctr + d * 120, f, up)
    res = (width, int(round(width * h / w / 2)) * 2) if w >= h else (int(round(width * w / h / 2)) * 2, width)
    return cam, res, (r, up, d)


def setup_hero(name):
    loc, tgt, lens = HEROES[name]
    cam = get_cam("CAM_" + name)
    cam.data.type = 'PERSP'
    cam.data.lens = lens
    f = (Vector(tgt) - Vector(loc))
    cam.matrix_world = cam_matrix(loc, f, (0, 0, 1))
    r = f.normalized().cross(Vector((0, 0, 1))).normalized()
    return cam, (1920, 1080), (r, Vector((0, 0, 1)), -f.normalized())


def planet(cam, show):
    """Large out-of-ship planet limb along the bottom of hero frames (stage only, never exported)."""
    ob = bpy.data.objects.get("STAGE_planet")
    if ob is None:
        me = bpy.data.meshes.new("STAGE_planet")
        import bmesh
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=128, v_segments=64, radius=1.0)
        bm.to_mesh(me); bm.free()
        for p in me.polygons:
            p.use_smooth = True
        m = bpy.data.materials.new("STAGE_planet_mat")
        try:
            m.use_nodes = True
        except Exception:
            pass
        t = NT(m)
        out = t.n("ShaderNodeOutputMaterial")
        b = t.n("ShaderNodeBsdfPrincipled")
        t.L(b.outputs[0], out.inputs[0])
        tc = t.n("ShaderNodeTexCoord")
        nz = t.n("ShaderNodeTexNoise", i_Scale=6.0, i_Detail=12.0, i_Roughness=0.65)
        t.L(tc.outputs["Object"], nz.inputs["Vector"])
        col = t.mix(nz.outputs["Fac"], lin("#0E0A0C"), lin("#3A2622"))
        t.L(col, b.inputs["Base Color"])
        b.inputs["Roughness"].default_value = 0.95
        lw = t.n("ShaderNodeLayerWeight", i_Blend=0.12)
        rim = t.math('POWER', lw.outputs["Facing"], 4.0)
        b.inputs["Emission Color"].default_value = lin("#3F7FD0")
        t.L(t.math('MULTIPLY', rim, 1.6), b.inputs["Emission Strength"])
        me.materials.append(m)
        ob = bpy.data.objects.new("STAGE_planet", me)
        coll(STAGE_COLL).objects.link(ob)
    ob.hide_render = not show
    if show:
        mw = cam.matrix_world
        fwd, up, right = -mw.col[2].xyz, mw.col[1].xyz, mw.col[0].xyz
        ob.location = mw.translation + fwd * 2600 - up * 1650 - right * 1500
        ob.scale = (1300,) * 3
    return ob


def ground(show, z0=-8.6, cx=20.0, cy=0.0):
    """Procedural rock / ice plain for the landed hero shot (stage only, never exported)."""
    ob = bpy.data.objects.get("STAGE_ground")
    if ob is None:
        import random
        from mathutils import noise
        rnd = random.Random(8)
        n, size = 150, 360.0
        verts, faces = [], []
        for i in range(n + 1):
            for j in range(n + 1):
                u, v = i / n - 0.5, j / n - 0.5
                x, y = cx + u * size * (abs(u) * 2 + 0.25) * 1.6, cy + v * size * (abs(v) * 2 + 0.25) * 1.6
                d = math.hypot(x - cx, (y - cy) * 1.3)
                amp = 0.06 + 0.012 * max(d - 22.0, 0) ** 1.35
                h = noise.fractal(Vector((x * 0.02, y * 0.02, 0.3)), 0.6, 2.0, 6) * amp
                h += noise.ridged_multi_fractal(Vector((x * 0.008, y * 0.008, 1.7)), 0.8, 2.1, 5, 1.0, 2.0) * amp * 0.6
                h -= 0.04 * noise.noise(Vector((x * 0.9, y * 0.9, 0.0)))
                verts.append((x, y, z0 + h))
        for i in range(n):
            for j in range(n):
                a = i * (n + 1) + j
                faces.append((a, a + n + 1, a + n + 2, a + 1))
        # scattered rocks / ice blocks
        for k in range(90):
            ang, rr = rnd.uniform(0, 2 * math.pi), rnd.uniform(14, 110) ** 1.0
            px, py = cx + rr * math.cos(ang) * 1.3, cy + rr * math.sin(ang)
            if abs(py) < 26 and -14 < px < 60:
                continue
            s = rnd.uniform(0.3, 1.6) * (1 + rr / 60)
            o = len(verts)
            for q in range(14):
                th, ph = rnd.uniform(0, 2 * math.pi), rnd.uniform(-1.2, 1.4)
                r = s * rnd.uniform(0.7, 1.1)
                verts.append((px + r * math.cos(ph) * math.cos(th) * 1.3, py + r * math.cos(ph) * math.sin(th),
                              z0 - 0.2 + r * 0.7 * (math.sin(ph) + 0.4)))
            import bmesh
            bm = bmesh.new()
            pts = [bm.verts.new(verts[o + q]) for q in range(14)]
            res = bmesh.ops.convex_hull(bm, input=pts)
            bm.verts.ensure_lookup_table()
            idx = {vv: o + q for q, vv in enumerate(pts)}
            for fc in bm.faces:
                if all(vv in idx for vv in fc.verts):
                    faces.append(tuple(idx[vv] for vv in fc.verts))
            bm.free()
        me = bpy.data.meshes.new("STAGE_ground")
        me.from_pydata(verts, [], faces)
        for p in me.polygons:
            p.use_smooth = True
        m = bpy.data.materials.new("STAGE_ground_mat")
        try:
            m.use_nodes = True
        except Exception:
            pass
        t = NT(m)
        out = t.n("ShaderNodeOutputMaterial")
        b = t.n("ShaderNodeBsdfPrincipled")
        t.L(b.outputs[0], out.inputs[0])
        tc = t.n("ShaderNodeTexCoord")
        nz = t.n("ShaderNodeTexNoise", i_Scale=0.06, i_Detail=10.0, i_Roughness=0.65)
        t.L(tc.outputs["Object"], nz.inputs["Vector"])
        fine = t.n("ShaderNodeTexNoise", i_Scale=2.5, i_Detail=8.0, i_Roughness=0.7)
        t.L(tc.outputs["Object"], fine.inputs["Vector"])
        geo = t.n("ShaderNodeNewGeometry")
        sep = t.n("ShaderNodeSeparateXYZ")
        t.L(geo.outputs["Normal"], sep.inputs[0])
        flat = t.mrange(sep.outputs[2], 0.75, 0.95)                    # ice settles on flat ground
        ice = t.math('MULTIPLY', t.mrange(nz.outputs["Fac"], 0.42, 0.6), flat)
        rock = t.mix(fine.outputs["Fac"], lin("#1B1A1C"), lin("#4A4440"))
        icec = t.mix(fine.outputs["Fac"], lin("#8FA7BC"), lin("#D9E5EE"))
        t.L(t.mix(ice, rock, icec), b.inputs["Base Color"])
        t.L(t.mixf(ice, 0.85, 0.25), b.inputs["Roughness"])
        bump = t.n("ShaderNodeBump", i_Strength=0.6, i_Distance=0.05)
        t.L(fine.outputs["Fac"], bump.inputs["Height"])
        t.L(bump.outputs[0], b.inputs["Normal"])
        me.materials.append(m)
        ob = bpy.data.objects.new("STAGE_ground", me)
        coll(STAGE_COLL).objects.link(ob)
    ob.hide_render = not show
    return ob


def clear_lights():
    for ob in list(coll(STAGE_COLL).objects):
        if ob.type == 'LIGHT':
            bpy.data.objects.remove(ob)


def sun(name, to_light, strength, color=(1, 1, 1), angle=3.0):
    ld = bpy.data.lights.new(name, 'SUN')
    ld.energy, ld.color, ld.angle = strength, color, math.radians(angle)
    ob = bpy.data.objects.new(name, ld)
    ob.rotation_euler = Vector(to_light).normalized().to_track_quat('Z', 'Y').to_euler()
    coll(STAGE_COLL).objects.link(ob)
    return ob


def point(name, loc, power, color, radius=0.3):
    ld = bpy.data.lights.new(name, 'POINT')
    ld.energy, ld.color, ld.shadow_soft_size = power, color, radius
    ob = bpy.data.objects.new(name, ld)
    ob.location = loc
    coll(STAGE_COLL).objects.link(ob)
    return ob


def studio_lights(basis):
    r, u, d = basis
    clear_lights()
    sun("L_key", -r * 0.55 + u * 0.8 + d * 0.9, 3.4, (1.0, 0.97, 0.92), 6)
    sun("L_fill", r * 0.8 - u * 0.15 + d * 0.6, 1.0, (0.85, 0.9, 1.0), 20)
    sun("L_rim", -d * 0.9 + u * 0.7 + r * 0.3, 1.6, (0.9, 0.95, 1.0), 10)


def hero_lights(basis):
    r, u, d = basis
    clear_lights()
    sun("L_key", -r * 0.75 + u * 0.55 + d * 0.55, 4.2, (1.0, 0.93, 0.84), 1.5)
    sun("L_rim", -d * 1.0 + u * 0.35 + r * 0.55, 7.0, (0.55, 0.72, 1.0), 2.0)
    sun("L_fill", r * 0.6 - u * 0.5 + d * 0.4, 0.35, (0.6, 0.7, 1.0), 30)
    from .p_belly import breach_frame
    O, U, V, N = breach_frame()
    point("L_breach", tuple(O - N * 0.5), 22, (0.5, 0.8, 1.0), 0.3)     # v4.2: dim cold spill (R10.3)
    point("L_nozzle", (-4.6, 0, 0.2), 2500, (0.5, 0.75, 1.0), 1.5)
    point("L_beacon", (31.3, 0, 9.5), 120, (1.0, 0.15, 0.15), 0.25)
