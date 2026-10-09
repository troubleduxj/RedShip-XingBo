# -*- coding: utf-8 -*-
"""星泊号 XINGBO v4.3 — bake the procedural materials into textures and export the live-stream glb.

Usage (Blender 5.2, background):
  blender -b -P bake_xingbo.py                    # bake + export + check (all stages)
  blender -b -P bake_xingbo.py -- --bake          # stage A only: xingbo_v4.blend -> _bake/xingbo_baked.blend + PNGs
  blender -b -P bake_xingbo.py -- --export        # stage B only: _bake/xingbo_baked.blend -> export/xingbo_web.glb + READY.json
  blender -b -P bake_xingbo.py -- --check         # stage C only: re-import the glb (empty scene) + baked_check renders
  add --quick for 1/4 texture size and low samples (pipeline test; never exported as the deliverable)

Stage A
  * applies every modifier (subsurf, bevel, weighted normals, gear-bay booleans) at frame 0 (gear stowed)
  * splits emissive faces (E_*) and window glass out of the static parts; emissive materials become EMIT_<purpose>
  * joins the static parts into 3 bake groups: XB_hull, XB_engines, XB_details (one baked material each)
  * GEAR_* stay separate objects (hierarchy + gear_deploy action untouched) and share one baked atlas
  * Smart UV Project, Cycles CPU bakes: base colour / roughness / metallic (emission trick), tangent normal, AO
  * exhaust bells / cones / injector bowls, atrium and dining bands: emission colour x falloff baked to a small
    emissive atlas (strength stays a material constant so web code can scale it)
"""
import os, sys, json, time, math, shutil
import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
SRC_BLEND = os.path.join(HERE, "xingbo_v4.blend")
BAKE_DIR = os.path.join(HERE, "_bake")
BAKED_BLEND = os.path.join(BAKE_DIR, "xingbo_baked.blend")
EXPORT_DIR = os.path.join(HERE, "export")
OUT_GLB = os.path.join(EXPORT_DIR, "xingbo_web.glb")
READY = os.path.join(EXPORT_DIR, "READY.json")
REN_DIR = os.path.join(HERE, "renders", "v4")
LOG = os.path.join(BAKE_DIR, "bake_log.json")

ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
QUICK = "--quick" in ARGS
if QUICK:       # pipeline test: never touches the deliverable glb / READY.json signal
    BAKE_DIR = os.path.join(HERE, "_tmp", "bake_quick")
    BAKED_BLEND = os.path.join(BAKE_DIR, "xingbo_baked.blend")
    LOG = os.path.join(BAKE_DIR, "bake_log.json")
    OUT_GLB = os.path.join(HERE, "_tmp", "xingbo_web_quick.glb")
    READY = os.path.join(HERE, "_tmp", "READY_quick.json")
    EXPORT_DIR = os.path.join(HERE, "_tmp")
STAGES = [s for s in ("bake", "export", "check") if "--" + s in ARGS] or ["bake", "export", "check"]

# ------------------------------------------------------------------ bake plan
# group: (base, normal, rough/metal/ao) texture sizes
SIZES = {
    "hull": (4096, 4096, 2048),
    "engines": (4096, 2048, 2048),
    "details": (4096, 2048, 2048),
    "gear": (2048, 1024, 1024),
    "emit": (1024, 0, 0),
}
SAMPLES = {"EMIT": 8, "NORMAL": 4, "AO": 32}
if QUICK:
    SIZES = {k: tuple(max(64, v // 4) if v else 0 for v in s) for k, s in SIZES.items()}
    SAMPLES = {"EMIT": 2, "NORMAL": 1, "AO": 4}

HULL_OBJS = ("HULL_", "FIN_vertical", "PAINT_", "CANOPY_trim_red")
GLASS_MATS = ("M_Glass", "M_GlassBubble", "M_GlassWin")
AO_MIX = 0.5            # base colour *= lerp(1, AO, AO_MIX); AO also goes to the occlusion channel

# emissive purposes: E_* -> EMIT_* (material names carry the purpose; extras repeat it)
EMIT_MAP = {
    "E_Window": ("EMIT_windows", "cabin / corridor portholes, A-deck band (warm)"),
    "E_Intake": ("EMIT_intake", "engine fan-intake glow rings (pods 01 02 04)"),
    "E_Exhaust": ("EMIT_exhaust", "exhaust bell inner wall, falloff baked deep->lip"),
    "E_ExhaustCore": ("EMIT_exhaust_core", "exhaust injector bowl (hottest)"),
    "E_ExhaustCone": ("EMIT_exhaust_cone", "exhaust tail cone, falloff baked root->tip"),
    "E_BowLamp": ("EMIT_bow_lamps", "blue lamp row along the lower bow edge"),
    "E_Beacon": ("EMIT_beacon", "oath mast beacon (red)"),
    "E_NavGreen": ("EMIT_navlight_stbd", "starboard nav light (green)"),
    "E_NavRed": ("EMIT_status_red", "small red status lamps (stern, airlock)"),
    "E_FinGrille": ("EMIT_fin_grille", "dorsal fin grilles (dark orange)"),
    "E_Cryo": ("EMIT_vault_tanks", "seed-vault storage tanks seen through the breach (cold cyan)"),
    "E_Ember": ("EMIT_ember_damaged", "embers inside the torn shell of pod 03"),
    "E_Atrium": ("EMIT_atrium", "eco-atrium skylight band, foliage baked"),
    "E_Dining": ("EMIT_dining", "mess hall panoramic band, interior baked"),
    "E_Lamp": ("EMIT_hull_lamps", "white hull flood / tip lamps"),
}
EMIT_OVERRIDE = {   # (object prefix, E_ material) -> (EMIT name, purpose)
    ("EMI_navlights", "E_NavRed"): ("EMIT_navlight_port", "port nav light (red)"),
    ("EMI_bubble_interior", "E_Dining"): ("EMIT_dome_interior", "observation dome floor glow"),
    ("EMI_airlock_lamp", "E_Window"): ("EMIT_airlock_lamp", "airlock status panel (warm)"),
}
EMIT_BAKED = ("EMIT_exhaust", "EMIT_exhaust_core", "EMIT_exhaust_cone", "EMIT_atrium", "EMIT_dining")


def log(*a):
    print("[BAKE]", *a, flush=True)


# ------------------------------------------------------------------ small helpers
def sel(objs, active=None):
    bpy.ops.object.mode_set(mode='OBJECT') if bpy.context.object and bpy.context.object.mode != 'OBJECT' else None
    for o in bpy.context.view_layer.objects:
        o.select_set(False)
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = active or (objs[0] if objs else None)


def ship_objs():
    return list(bpy.data.collections["XINGBO_SHIP"].all_objects)


def apply_all_modifiers():
    """Freeze modifier results (subsurf / bevel / weighted normal / booleans) into the mesh data."""
    bpy.context.scene.frame_set(0)
    dg = bpy.context.evaluated_depsgraph_get()
    for ob in ship_objs():
        if ob.type != 'MESH':
            continue
        if ob.modifiers:
            me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
            old = ob.data
            ob.modifiers.clear()
            ob.data = me
            me.name = old.name
            if old.users == 0:
                bpy.data.meshes.remove(old)
        elif ob.data.users > 1:
            ob.data = ob.data.copy()


def separate(ob, pred, name):
    """Move faces whose material satisfies pred(material) into a new object called name. -> object or None."""
    me = ob.data
    idx = {i for i, m in enumerate(me.materials) if m is not None and pred(m)}
    if not idx:
        return None
    flags = [p.material_index in idx for p in me.polygons]
    if not any(flags):
        return None
    if all(flags):                      # whole object
        ob.name = name
        return ob
    sel([ob])
    bpy.context.scene.tool_settings.mesh_select_mode = (False, False, True)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='DESELECT')
    bpy.ops.object.mode_set(mode='OBJECT')
    me.polygons.foreach_set("select", flags)
    vs = [False] * len(me.vertices)
    for p, f in zip(me.polygons, flags):
        if f:
            for v in p.vertices:
                vs[v] = True
    me.vertices.foreach_set("select", vs)
    es = [vs[e.vertices[0]] and vs[e.vertices[1]] for e in me.edges]
    me.edges.foreach_set("select", es)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.separate(type='SELECTED')
    bpy.ops.object.mode_set(mode='OBJECT')
    new = [o for o in bpy.context.selected_objects if o is not ob][0]
    new.name = name
    new.data.name = name
    _strip_unused_slots(new)
    _strip_unused_slots(ob)
    return new


def _strip_unused_slots(ob):
    used = {p.material_index for p in ob.data.polygons}
    if len(used) == len(ob.data.materials):
        return
    sel([ob])
    bpy.ops.object.material_slot_remove_unused()


def join(objs, name):
    objs = [o for o in objs if o is not None]
    if not objs:
        return None
    tgt = objs[0]
    if len(objs) > 1:
        sel(objs, tgt)
        bpy.ops.object.join()
    tgt.name = name
    tgt.data.name = name
    return tgt


def principled(m):
    for n in m.node_tree.nodes:
        if n.type == 'BSDF_PRINCIPLED':
            return n


def out_node(m):
    outs = [n for n in m.node_tree.nodes if n.type == 'OUTPUT_MATERIAL']
    for n in outs:
        if n.is_active_output:
            return n
    return outs[0]


def hex_lin(h):
    from xb_lib.mats import lin
    return lin(h)


# ------------------------------------------------------------------ stage A: prepare
def prepare():
    bpy.ops.wm.open_mainfile(filepath=SRC_BLEND)
    sc = bpy.context.scene
    sc.frame_set(0)
    apply_all_modifiers()
    # drop stage-only content (cameras, lights, planet, ground) and the boolean cutters
    for cname in ("XINGBO_STAGE", "XINGBO_CUTTERS"):
        c = bpy.data.collections.get(cname)
        if c:
            for o in list(c.all_objects):
                bpy.data.objects.remove(o, do_unlink=True)
            bpy.data.collections.remove(c)
    objs = ship_objs()
    meshes = [o for o in objs if o.type == 'MESH']
    gear = [o for o in meshes if o.name.startswith("GEAR_")]
    emi = [o for o in meshes if o.name.startswith(("EMI_", "ANCHOR_"))]
    glass = [o for o in meshes if o.name.startswith("GLASS_")]
    static = [o for o in meshes if o not in gear and o not in emi and o not in glass]
    # 1) window glass panes out of the big-window frames
    panes = [separate(o, lambda m: m.name in GLASS_MATS, "_pane_" + o.name) for o in list(static)]
    panes = [p for p in panes if p is not None]
    static = [o for o in static if o not in panes]
    if panes:
        glass.append(join(panes, "GLASS_windows"))
    # 2) emissive faces out of the static parts (tail cones -> their engine's exhaust object, fin tip lamp -> lamps)
    extra = {}
    for o in list(static):
        piece = separate(o, lambda m: m.name.startswith("E_"), "_emit_" + o.name)
        if piece is None:
            continue
        if piece is o:
            static.remove(o)
        if o.name.startswith("ENG_pod_") or o.name == "ENG_main_nozzle" or piece.name.startswith("_emit_ENG"):
            key = "EMI_exhaust_" + (piece.name.split("ENG_pod_")[-1] if "ENG_pod_" in piece.name else "main")
        else:
            key = "EMI_hull_lamps"
        extra.setdefault(key, []).append(piece)
    for key, pieces in extra.items():
        host = bpy.data.objects.get(key)
        if host is None:
            join(pieces, key)
            emi.append(bpy.data.objects[key])
        else:
            join([host] + pieces, key)
    emi = [o for o in ship_objs() if o.type == 'MESH' and o.name.startswith(("EMI_", "ANCHOR_"))]
    # 3) emissive materials -> EMIT_<purpose>
    make_emit_materials(emi)
    # 3b) painted lettering: keep only the outward cap of the 6 mm text extrusion (side walls and the
    #     back cap facing the hull are never seen) -> roughly a third of the decal triangles
    for o in ship_objs():
        if o.type == 'MESH' and o.name.startswith("DECAL_"):
            trim_decal(o)
    # 4) bake groups
    static = [o for o in ship_objs() if o.type == 'MESH' and not o.name.startswith(("GEAR_", "EMI_", "ANCHOR_", "GLASS_"))]
    hull = [o for o in static if o.name.startswith(HULL_OBJS)]
    eng = [o for o in static if o.name.startswith("ENG_")]
    det = [o for o in static if o not in hull and o not in eng]
    groups = {"hull": [join(hull, "XB_hull")], "engines": [join(eng, "XB_engines")],
              "details": [join(det, "XB_details")], "gear": gear,
              "emit": [o for o in emi if any(s.material and s.material.name in EMIT_BAKED for s in o.material_slots)]}
    for g, obs in groups.items():
        log("group %s: %d objects, %d faces" % (g, len(obs), sum(len(o.data.polygons) for o in obs)))
    return groups


def trim_decal(o):
    import bmesh
    from mathutils import Vector
    from xb_lib import params as P
    bm = bmesh.new()
    bm.from_mesh(o.data)
    n0 = len(bm.faces)
    kill = []
    for f in bm.faces:
        c = f.calc_center_median()
        out = Vector((0.0, c.y, c.z - P.Z_CENTER))
        if out.length < 1e-6 or f.normal.dot(out.normalized()) < 0.3:
            kill.append(f)
    bmesh.ops.delete(bm, geom=kill, context='FACES')
    bm.to_mesh(o.data)
    o.data.update()
    log("decal %s: %d -> %d faces" % (o.name, n0, len(bm.faces)))
    bm.free()


def make_emit_materials(emi):
    from xb_lib.mats_all import EMISSIVE
    made = {}
    for o in emi:
        for slot in o.material_slots:
            m = slot.material
            if m is None or not m.name.startswith("E_"):
                continue
            base_name = m.name.split(".")[0]
            pref = next((p for (p, e) in EMIT_OVERRIDE if o.name.startswith(p) and e == base_name), None)
            name, purpose = EMIT_OVERRIDE[(pref, base_name)] if pref else EMIT_MAP[base_name]
            if name not in made:
                if name in EMIT_BAKED:
                    nm = m.copy()                        # keeps the procedural tree for the emissive bake
                    nm.name = name
                else:
                    nm = bpy.data.materials.new(name)
                    nm.use_nodes = True
                    b = principled(nm)
                    hexc, s = EMISSIVE[base_name]
                    b.inputs["Base Color"].default_value = (0.004, 0.004, 0.004, 1)
                    b.inputs["Emission Color"].default_value = hex_lin(hexc)
                    b.inputs["Emission Strength"].default_value = s
                    b.inputs["Roughness"].default_value = 0.35
                hexc, s = EMISSIVE[base_name]
                nm["xb_purpose"] = purpose
                nm["xb_emissive_color"] = hexc
                nm["xb_default_strength"] = s
                made[name] = nm
            slot.material = made[name]
    return made


# ------------------------------------------------------------------ stage A: UV + bake
def uv_unwrap(objs, margin):
    for o in objs:
        me = o.data
        while me.uv_layers:
            me.uv_layers.remove(me.uv_layers[0])
        me.uv_layers.new(name="UVMap")
    sel(objs)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60.0), island_margin=margin, area_weight=0.0,
                             correct_aspect=True, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode='OBJECT')


def new_img(name, size, color):
    old = bpy.data.images.get(name)
    if old:
        bpy.data.images.remove(old)
    im = bpy.data.images.new(name, size, size, alpha=False, float_buffer=False)
    im.colorspace_settings.name = 'sRGB' if color else 'Non-Color'
    return im


def group_mats(objs):
    out = []
    for o in objs:
        for s in o.material_slots:
            if s.material and s.material not in out:
                out.append(s.material)
    return out


def set_target(mats, img):
    for m in mats:
        nt = m.node_tree
        n = nt.nodes.get("XB_BAKE_TARGET")
        if n is None:
            n = nt.nodes.new("ShaderNodeTexImage")
            n.name = "XB_BAKE_TARGET"
            n.location = (600, -400)
        n.image = img
        for x in nt.nodes:
            x.select = False
        n.select = True
        nt.nodes.active = n


def _src(sock):
    return sock.links[0].from_socket if sock.links else None


def rewire_emit(mats, what, norm=None):
    """Temporarily route a Principled input into an Emission shader on the output. -> undo list."""
    undo = []
    for m in mats:
        nt = m.node_tree
        b, out = principled(m), out_node(m)
        prev = _src(out.inputs["Surface"])
        em = nt.nodes.new("ShaderNodeEmission")
        em.name = "XB_BAKE_EMIT"
        em.inputs["Strength"].default_value = 1.0
        if what == "emission":
            cs, ss = b.inputs["Emission Color"], b.inputs["Emission Strength"]
            if _src(cs):
                nt.links.new(_src(cs), em.inputs["Color"])
            else:
                em.inputs["Color"].default_value = cs.default_value
            k = 1.0 / (norm.get(m.name, 1.0) or 1.0)
            if _src(ss):
                mul = nt.nodes.new("ShaderNodeMath"); mul.operation = 'MULTIPLY'; mul.name = "XB_BAKE_MUL"
                nt.links.new(_src(ss), mul.inputs[0]); mul.inputs[1].default_value = k
                nt.links.new(mul.outputs[0], em.inputs["Strength"])
            else:
                em.inputs["Strength"].default_value = ss.default_value * k
        else:
            s = b.inputs[{"base": "Base Color", "rough": "Roughness", "metal": "Metallic"}[what]]
            if _src(s):
                nt.links.new(_src(s), em.inputs["Color"])
            else:
                v = s.default_value
                em.inputs["Color"].default_value = tuple(v) if what == "base" else (v, v, v, 1.0)
        nt.links.new(em.outputs[0], out.inputs["Surface"])
        undo.append((m, prev))
    return undo


def unwire(undo):
    for m, prev in undo:
        nt = m.node_tree
        for n in [n for n in nt.nodes if n.name.startswith(("XB_BAKE_EMIT", "XB_BAKE_MUL"))]:
            nt.nodes.remove(n)
        if prev is not None:
            nt.links.new(prev, out_node(m).inputs["Surface"])


def bake(objs, kind, img, margin):
    sc = bpy.context.scene
    sc.cycles.samples = SAMPLES[kind]
    sc.render.bake.margin = margin
    sc.render.bake.margin_type = 'EXTEND'
    sc.render.bake.use_clear = True
    sc.render.bake.target = 'IMAGE_TEXTURES'
    sc.render.bake.use_selected_to_active = False
    if kind == "NORMAL":
        sc.render.bake.normal_space = 'TANGENT'
    sel(objs)
    t0 = time.time()
    bpy.ops.object.bake(type=kind)
    dt = time.time() - t0
    log("  %-7s %-26s %4dpx %6.1fs" % (kind, img.name, img.size[0], dt))
    return dt


def save_png(img):
    path = os.path.join(BAKE_DIR, img.name + ".png")
    img.filepath_raw = path
    img.file_format = 'PNG'
    img.save()
    if img.source != 'FILE':            # re-point at the PNG so the saved .blend reloads the baked pixels
        img.source = 'FILE'
        img.filepath = path
        img.reload()
    return path


def px(img):
    import numpy as np
    a = np.empty(img.size[0] * img.size[1] * 4, dtype=np.float32)
    img.pixels.foreach_get(a)
    return a.reshape(img.size[1], img.size[0], 4)


def put_px(img, a):
    img.pixels.foreach_set(a.astype("float32").ravel())
    img.update()


def resample(a, size):
    """Nearest / box resample of an (h, w, 4) array to size x size (sizes are powers of two)."""
    import numpy as np
    h = a.shape[0]
    if h == size:
        return a
    if size > h:
        k = size // h
        return np.repeat(np.repeat(a, k, axis=0), k, axis=1)
    k = h // size
    return a.reshape(size, k, size, k, 4).mean(axis=(1, 3))


def bake_group(g, objs, timings):
    sb, sn, so = SIZES[g]
    margin_uv = {4096: 0.0015, 2048: 0.002, 1024: 0.003}.get(sb, 0.004)
    t0 = time.time()
    uv_unwrap(objs, margin_uv)
    timings[g + "_uv"] = round(time.time() - t0, 1)
    mats = group_mats(objs)
    pm = max(2, sb // 512)                                  # bake margin in px (8 at 4K)
    res = {}
    if g == "emit":
        from xb_lib.mats_all import EMISSIVE
        norm = {m.name: m["xb_default_strength"] for m in mats if "xb_default_strength" in m}
        im = new_img("XB_emit_color", sb, True)
        set_target(mats, im)
        u = rewire_emit(mats, "emission", norm)
        timings[g + "_emit"] = round(bake(objs, "EMIT", im, pm), 1)
        unwire(u)
        res["emit"] = im
        save_png(im)
        return res
    imgs = {"base": new_img("XB_%s_base" % g, sb, True), "rough": new_img("_r_%s" % g, so, False),
            "metal": new_img("_m_%s" % g, so, False), "normal": new_img("XB_%s_normal" % g, sn, False),
            "ao": new_img("_ao_%s" % g, so, False)}
    for what in ("base", "rough", "metal"):
        set_target(mats, imgs[what])
        u = rewire_emit(mats, what)
        timings["%s_%s" % (g, what)] = round(bake(objs, "EMIT", imgs[what], pm if what == "base" else max(2, pm // 2)), 1)
        unwire(u)
    set_target(mats, imgs["normal"])
    timings[g + "_normal"] = round(bake(objs, "NORMAL", imgs["normal"], max(2, sn // 512)), 1)
    # AO: gear is baked alone (stowed in the bays it would come out black)
    hidden = []
    if g == "gear":
        for o in ship_objs():
            if o.type == 'MESH' and o not in objs and not o.hide_render:
                o.hide_render = True
                hidden.append(o)
    set_target(mats, imgs["ao"])
    timings[g + "_ao"] = round(bake(objs, "AO", imgs["ao"], max(2, so // 512)), 1)
    for o in hidden:
        o.hide_render = False
    # compose: ORM (R occlusion, G roughness, B metallic) + AO partly multiplied into the base colour
    import numpy as np
    ao, r, m = px(imgs["ao"]), px(imgs["rough"]), px(imgs["metal"])
    orm = new_img("XB_%s_orm" % g, so, False)
    a = np.ones_like(ao)
    a[..., 0], a[..., 1], a[..., 2] = ao[..., 0], r[..., 0], m[..., 0]
    put_px(orm, a)
    base = px(imgs["base"])
    k = 1.0 - AO_MIX + AO_MIX * resample(ao, sb)[..., 0]
    base[..., :3] *= k[..., None]
    put_px(imgs["base"], base)
    for key in ("rough", "metal", "ao"):
        save_png(imgs[key])
    res.update(base=imgs["base"], normal=imgs["normal"], orm=orm)
    for im in (imgs["base"], imgs["normal"], orm):
        save_png(im)
    return res


def gltf_output_group():
    ng = bpy.data.node_groups.get("glTF Material Output")
    if ng is None:
        ng = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree")
        ng.interface.new_socket("Occlusion", in_out='INPUT', socket_type='NodeSocketFloat')
        ng.nodes.new("NodeGroupInput")
    return ng


def baked_material(g, res):
    m = bpy.data.materials.new("BAKE_" + g)
    m.use_nodes = True
    nt = m.node_tree
    b = principled(m)
    tb = nt.nodes.new("ShaderNodeTexImage"); tb.image = res["base"]; tb.location = (-700, 300)
    nt.links.new(tb.outputs["Color"], b.inputs["Base Color"])
    to = nt.nodes.new("ShaderNodeTexImage"); to.image = res["orm"]; to.location = (-700, 0)
    sp = nt.nodes.new("ShaderNodeSeparateColor"); sp.location = (-400, 0)
    nt.links.new(to.outputs["Color"], sp.inputs[0])
    nt.links.new(sp.outputs[1], b.inputs["Roughness"])
    nt.links.new(sp.outputs[2], b.inputs["Metallic"])
    tn = nt.nodes.new("ShaderNodeTexImage"); tn.image = res["normal"]; tn.location = (-700, -300)
    nm = nt.nodes.new("ShaderNodeNormalMap"); nm.location = (-400, -300)
    nt.links.new(tn.outputs["Color"], nm.inputs["Color"])
    nt.links.new(nm.outputs["Normal"], b.inputs["Normal"])
    go = nt.nodes.new("ShaderNodeGroup"); go.node_tree = gltf_output_group(); go.location = (0, -500)
    nt.links.new(sp.outputs[0], go.inputs["Occlusion"])
    m["xb_baked"] = "base %d, normal %d, orm %d (R occlusion, G roughness, B metallic)" % (
        res["base"].size[0], res["normal"].size[0], res["orm"].size[0])
    return m


def finalize_emit(mats, img):
    """Baked emissive materials: emission colour <- baked atlas, strength = default constant."""
    for m in mats:
        if m.name not in EMIT_BAKED:
            continue
        s = float(m["xb_default_strength"])
        nt = m.node_tree
        keep = {}
        b = principled(m)
        base = tuple(b.inputs["Base Color"].default_value)
        rough = b.inputs["Roughness"].default_value
        purpose, hexc = m["xb_purpose"], m["xb_emissive_color"]
        nt.nodes.clear()
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        b = nt.nodes.new("ShaderNodeBsdfPrincipled")
        nt.links.new(b.outputs[0], out.inputs[0])
        b.inputs["Base Color"].default_value = base
        b.inputs["Roughness"].default_value = rough
        t = nt.nodes.new("ShaderNodeTexImage"); t.image = img; t.location = (-500, 0)
        nt.links.new(t.outputs["Color"], b.inputs["Emission Color"])
        b.inputs["Emission Strength"].default_value = s
        m["xb_purpose"], m["xb_emissive_color"], m["xb_default_strength"] = purpose, hexc, s


def assign(objs, m):
    for o in objs:
        me = o.data
        me.materials.clear()
        me.materials.append(m)
        me.polygons.foreach_set("material_index", [0] * len(me.polygons))


def strip_attrs(objs):
    for o in objs:
        if o.type != 'MESH':
            continue
        for n in [a.name for a in o.data.color_attributes]:
            o.data.color_attributes.remove(o.data.color_attributes[n])


def stage_bake():
    os.makedirs(BAKE_DIR, exist_ok=True)
    T0 = time.time()
    groups = prepare()
    timings = {"prepare": round(time.time() - T0, 1)}
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.use_denoising = False
    if sc.world is None:
        sc.world = bpy.data.worlds.new("XB_BakeWorld")
    sc.world.light_settings.distance = 1.2               # AO ray length (m)
    results = {}
    for g in ("hull", "engines", "details", "gear", "emit"):
        log("bake group", g)
        results[g] = bake_group(g, groups[g], timings)
    # final materials
    for g in ("hull", "engines", "details", "gear"):
        assign(groups[g], baked_material(g, results[g]))
    finalize_emit(group_mats(groups["emit"]), results["emit"]["emit"])
    # glass keeps its factor-only principled; strip helper nodes / unused data
    for o in ship_objs():
        if o.type == 'MESH' and not any(s.material and s.material.node_tree and any(
                n.type == 'TEX_IMAGE' for n in s.material.node_tree.nodes) for s in o.material_slots):
            while o.data.uv_layers:
                o.data.uv_layers.remove(o.data.uv_layers[0])
    strip_attrs(ship_objs())
    for m in list(bpy.data.materials):
        if m.users == 0:
            bpy.data.materials.remove(m)
    for im in list(bpy.data.images):
        if im.users == 0 or im.name.startswith(("_r_", "_m_", "_ao_")):
            bpy.data.images.remove(im)
    for im in bpy.data.images:
        if im.source == 'GENERATED' or im.is_dirty:
            save_png(im)
    timings["total"] = round(time.time() - T0, 1)
    info = {"date": time.strftime("%Y-%m-%d %H:%M:%S"), "quick": QUICK, "sizes": SIZES, "samples": SAMPLES,
            "timings_s": timings, "groups": {g: [o.name for o in obs] for g, obs in groups.items()},
            "images": {im.name: list(im.size) for im in bpy.data.images}}
    json.dump(info, open(LOG, "w", encoding="utf-8"), indent=1, ensure_ascii=False)
    bpy.ops.wm.save_as_mainfile(filepath=BAKED_BLEND)
    log("saved", BAKED_BLEND, json.dumps(timings))


# ------------------------------------------------------------------ stage B: export
def stage_export():
    bpy.ops.wm.open_mainfile(filepath=BAKED_BLEND)
    os.makedirs(EXPORT_DIR, exist_ok=True)
    sc = bpy.context.scene
    sc.frame_set(0)                                            # default pose: gear stowed
    objs = ship_objs()
    sel(objs)
    tmp = os.path.join(EXPORT_DIR, "xingbo_web._tmp.glb")
    if os.path.exists(READY):
        os.remove(READY)                                       # consumers wait for a fresh signal
    kw = dict(filepath=tmp, export_format='GLB', use_selection=True, export_apply=True, export_yup=True,
              export_image_format='WEBP', export_image_quality=86, export_texcoords=True, export_normals=True,
              export_tangents=False, export_vertex_color='NONE', export_attributes=False,
              export_draco_mesh_compression_enable=False, export_extras=True, export_lights=False,
              export_cameras=False, export_animations=True, export_animation_mode='ACTIONS',
              export_force_sampling=True, export_frame_range=False, export_materials='EXPORT')
    ok = set(bpy.ops.export_scene.gltf.get_rna_type().properties.keys())
    t0 = time.time()
    bpy.ops.export_scene.gltf(**{k: v for k, v in kw.items() if k in ok})
    dt = time.time() - t0
    for _ in range(20):
        try:
            os.replace(tmp, OUT_GLB)
            break
        except OSError:
            time.sleep(0.5)
    log("exported %s (%d bytes) in %.1fs" % (OUT_GLB, os.path.getsize(OUT_GLB), dt))
    stats = glb_stats(OUT_GLB)
    json.dump(stats, open(os.path.join(BAKE_DIR, "glb_stats.json"), "w", encoding="utf-8"), indent=1, ensure_ascii=False)
    if "--no-ready" in ARGS:            # iteration: the consumer signal is only written for the final export
        log("READY.json skipped (--no-ready)")
        return
    write_ready(stats)


def glb_stats(path):
    import struct
    d = open(path, "rb").read()
    n = struct.unpack("<I", d[12:16])[0]
    j = json.loads(d[20:20 + n])
    acc = j["accessors"]
    tris = 0
    for me in j["meshes"]:
        for p in me["primitives"]:
            if p.get("mode", 4) == 4:
                tris += (acc[p["indices"]]["count"] if "indices" in p else acc[p["attributes"]["POSITION"]]["count"]) // 3
    nodes = j["nodes"]
    names = [nd.get("name", "") for nd in nodes]
    mats = []
    for m in j.get("materials", []):
        e = m.get("extras", {})
        ent = {"name": m["name"]}
        if m["name"].startswith("EMIT_"):
            ent.update(purpose=e.get("xb_purpose"), color=e.get("xb_emissive_color"),
                       strength=m.get("extensions", {}).get("KHR_materials_emissive_strength", {}).get(
                           "emissiveStrength", 1.0), emissive_texture="emissiveTexture" in m)
        elif m["name"].startswith("BAKE_"):
            pb = m.get("pbrMetallicRoughness", {})
            ent.update(baseColorTexture="baseColorTexture" in pb, metallicRoughnessTexture="metallicRoughnessTexture" in pb,
                       normalTexture="normalTexture" in m, occlusionTexture="occlusionTexture" in m)
        mats.append(ent)
    imgs = [{"name": im.get("name"), "mimeType": im.get("mimeType"),
             "bytes": j["bufferViews"][im["bufferView"]]["byteLength"] if "bufferView" in im else None}
            for im in j.get("images", [])]
    anims = [{"name": a["name"], "channels": len(a["channels"]),
              "nodes": sorted({names[c["target"]["node"]] for c in a["channels"]})} for a in j.get("animations", [])]
    parents = {}
    for i, nd in enumerate(nodes):
        for c in nd.get("children", []):
            parents[names[c]] = names[i]
    return {"bytes": os.path.getsize(path), "triangles": tris, "nodes": len(nodes),
            "mesh_nodes": sum("mesh" in nd for nd in nodes), "materials": mats, "images": imgs,
            "anchors": sorted(n for n in names if n.startswith("ANCHOR_")),
            "gear": sorted(n for n in names if n.startswith("GEAR_")),
            "gear_parents": {n: parents.get(n) for n in sorted(names) if n.startswith("GEAR_")},
            "animations": anims, "extensionsUsed": j.get("extensionsUsed", []),
            "node_names": sorted(names)}


def write_ready(st):
    ready = {
        "file": "art/ship/export/xingbo_web.glb",
        "generated": time.strftime("%Y-%m-%d %H:%M:%S"),
        "bytes": st["bytes"],
        "megabytes": round(st["bytes"] / 1048576, 2),
        "triangles": st["triangles"],
        "objects": st["nodes"],
        "mesh_objects": st["mesh_nodes"],
        "materials": st["materials"],
        "textures": st["images"],
        "anchors": st["anchors"],
        "gear": st["gear"],
        "gear_hierarchy": st["gear_parents"],
        "actions": st["animations"],
        "default_pose": "gear stowed (gear_deploy frame 0 = stowed, frame 60 = landed; 24 fps -> 2.5 s)",
        "extensionsUsed": st["extensionsUsed"],
        "draco": False,
        "coordinates": {
            "up_axis": "glTF Y-up (exporter export_yup)",
            "blender_to_gltf": "Blender (x, y, z) -> glTF (x, z, -y)",
            "axes": "+X bow (stern face at x=0, bow tip x=45), +Y up, +Z starboard, -Z port",
            "units": "metres",
        },
        "notes": [
            "Static hull / engines / details are 3 meshes with one baked PBR material each (BAKE_*); GEAR_* share BAKE_gear.",
            "Ambient occlusion is 50% multiplied into the base colour and also stored in the occlusion texture (ORM red).",
            "EMIT_* materials are emissive-only; scale emissive intensity per material name in code. EMIT_exhaust*, EMIT_atrium, EMIT_dining carry a baked emissive texture (falloff / interior); the rest are flat colours.",
            "GLASS_* use alpha blending (canopy, dome, turret lens, big-window outer panes).",
        ],
    }
    json.dump(ready, open(READY + ".tmp", "w", encoding="utf-8"), indent=1, ensure_ascii=False)
    os.replace(READY + ".tmp", READY)
    log("READY.json written: %d bytes, %d tris" % (st["bytes"], st["triangles"]))


# ------------------------------------------------------------------ stage C: check
def stage_check():
    import importlib
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=OUT_GLB)
    import xb_lib
    L = {m: importlib.import_module("xb_lib." + m) for m in ("params", "core", "stage", "stage2", "export")}
    st, st2 = L["stage"], L["stage2"]
    objs = list(bpy.context.scene.objects)
    tris, per = L["export"].tri_stats(objs, evaluated=False)
    acts = {a.name: sorted({fc.data_path for fc in L["export"]._fcurves(a)}) for a in bpy.data.actions}
    imported = {
        "objects": len(objs), "mesh_objects": sum(o.type == 'MESH' for o in objs),
        "empties": sum(o.type == 'EMPTY' for o in objs), "triangles": tris,
        "anchors": sorted(o.name for o in objs if o.name.startswith("ANCHOR_")),
        "gear": sorted(o.name for o in objs if o.name.startswith("GEAR_")),
        "gear_parents": {o.name: (o.parent.name if o.parent else None) for o in objs if o.name.startswith("GEAR_")},
        "actions": acts,
        "materials": sorted({s.material.name for o in objs if o.type == 'MESH' for s in o.material_slots if s.material}),
        "images": {im.name: list(im.size) for im in bpy.data.images},
    }
    json.dump(imported, open(os.path.join(BAKE_DIR, "reimport_stats.json"), "w", encoding="utf-8"), indent=1)
    log("REIMPORT", json.dumps({k: imported[k] for k in ("objects", "mesh_objects", "empties", "triangles")}))
    # renders with the hero cameras / lights (imported materials only, no procedural nodes)
    bpy.context.scene.frame_set(0)
    os.makedirs(REN_DIR, exist_ok=True)
    out = {}
    for v, fname in (("hero_front", "baked_check_front.png"), ("hero_rear", "baked_check_rear.png")):
        cam, res, basis = st.setup_hero(v)
        st2.world_space(); st.hero_lights(basis)
        st.planet(cam, True)
        st2.engine(24 if QUICK else 96, res, 50 if QUICK else 100)
        st2.bloom(True)
        path = os.path.join(REN_DIR, fname if not QUICK else "_quick_" + fname)
        dt = st2.render(path, cam)
        pv, pvs = st2.preview(path)
        out[fname] = {"seconds": round(dt, 1), "bytes": os.path.getsize(path), "preview": pv, "preview_bytes": pvs}
        log("rendered", path, out[fname])
    json.dump(out, open(os.path.join(BAKE_DIR, "check_renders.json"), "w", encoding="utf-8"), indent=1)


for s in STAGES:
    t = time.time()
    {"bake": stage_bake, "export": stage_export, "check": stage_check}[s]()
    log("stage %s done in %.1fs" % (s, time.time() - t))
