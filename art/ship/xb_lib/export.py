# -*- coding: utf-8 -*-
"""glTF export + re-import verification."""
import json
import bpy
from .core import coll, SHIP_COLL


def tri_stats(objs, evaluated=True):
    dg = bpy.context.evaluated_depsgraph_get()
    tris, per = 0, {}
    for ob in objs:
        if ob.type != 'MESH':
            continue
        ev = ob.evaluated_get(dg) if evaluated else ob
        me = ev.to_mesh()
        me.calc_loop_triangles()
        n = len(me.loop_triangles)
        ev.to_mesh_clear()
        per[ob.name] = n
        tris += n
    return tris, per


def export_glb(path):
    objs = list(coll(SHIP_COLL).all_objects)
    for ob in bpy.context.view_layer.objects:
        ob.select_set(ob in objs)
    tris, per = tri_stats(objs)
    print("[XB] export: %d objects, %d triangles (evaluated)" % (len(objs), tris))
    bpy.context.scene.frame_set(0)                     # default pose = gear stowed
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_apply=True,
                              export_yup=True, export_lights=False, export_cameras=False,
                              export_animations=True, export_animation_mode='ACTIONS',
                              export_force_sampling=True, export_frame_range=False)
    print("[XB] wrote", path)
    return tris


def verify(path, out_json):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=path)
    objs = list(bpy.context.scene.objects)
    tris, per = tri_stats(objs, evaluated=False)
    mats = sorted({s.material.name for o in objs if o.type == 'MESH' for s in o.material_slots if s.material})
    res = {
        "file": path,
        "objects_total": len(objs),
        "mesh_objects": sum(o.type == 'MESH' for o in objs),
        "empties": sum(o.type == 'EMPTY' for o in objs),
        "triangles": tris,
        "anchors": sorted(o.name for o in objs if o.name.startswith("ANCHOR_")),
        "anchor_types": {o.name: o.type for o in objs if o.name.startswith("ANCHOR_")},
        "gear": sorted(o.name for o in objs if o.name.startswith("GEAR_")),
        "gear_parents": {o.name: (o.parent.name if o.parent else None) for o in objs if o.name.startswith("GEAR_")},
        "actions": {a.name: sorted({fc.data_path for fc in _fcurves(a)}) for a in bpy.data.actions},
        "gltf_animations": _gltf_anims(path),
        "emissive_materials": [m for m in mats if m.startswith("E_")],
        "materials": mats,
        "objects": {o.name: per.get(o.name, 0) for o in sorted(objs, key=lambda o: o.name)},
    }
    json.dump(res, open(out_json, "w", encoding="utf-8"), indent=1, ensure_ascii=False)
    print("[XB] VERIFY", json.dumps({k: res[k] for k in ("objects_total", "mesh_objects", "empties", "triangles",
                                                          "anchors", "gear", "gltf_animations")}))
    return res


def _fcurves(act):
    """All F-curves of an action (slotted actions keep them in layer/strip channelbags)."""
    out = list(getattr(act, "fcurves", []) or [])
    for layer in getattr(act, "layers", []):
        for strip in layer.strips:
            for cb in getattr(strip, "channelbags", []):
                out += list(cb.fcurves)
    return out


def _gltf_anims(path):
    import struct
    d = open(path, "rb").read()
    n = struct.unpack("<I", d[12:16])[0]
    j = json.loads(d[20:20 + n])
    nodes = j.get("nodes", [])
    res = []
    for a in j.get("animations", []):
        tgt = sorted({nodes[c["target"]["node"]].get("name", "?") for c in a["channels"]})
        res.append({"name": a["name"], "channels": len(a["channels"]), "nodes": len(tgt)})
    return res
