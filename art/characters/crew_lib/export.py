# -*- coding: utf-8 -*-
"""glTF 导出、回读校验 JSON、安装到 public/models 并生成 src/ship3d/scene/crew/crewRig.gen.ts。"""
import hashlib
import json
import os
import shutil
import struct
import time
import bpy
from . import params as P

DRACO = "KHR_draco_mesh_compression"


def export_glb(path, rig_ob, meshes):
    for ob in bpy.context.view_layer.objects:
        ob.select_set(ob == rig_ob or ob in meshes)
    bpy.context.view_layer.objects.active = rig_ob
    adt = rig_ob.animation_data
    if adt:
        adt.action = None
    bpy.context.scene.frame_set(0)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_apply=False,
        export_skins=True, export_def_bones=True, export_leaf_bone=False, export_influence_nb=4,
        export_animations=True, export_animation_mode='ACTIONS', export_force_sampling=True,
        export_optimize_animation_size=True, export_frame_step=1, export_reset_pose_bones=True,
        export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_attributes=False,
        export_materials='EXPORT', export_texcoords=False, export_normals=True, export_tangents=False,
        export_morph=False, export_lights=False, export_cameras=False, export_extras=False,
        export_draco_mesh_compression_enable=False)
    print("[CREW] wrote", path, os.path.getsize(path), "bytes")


def read_glb(path):
    d = open(path, "rb").read()
    magic, ver, total = struct.unpack("<III", d[:12])
    n, typ = struct.unpack("<II", d[12:20])
    return json.loads(d[20:20 + n]), len(d)


def verify(path, out_json, blender_tris=None, expect_meshes=None):
    """回读 glb 的 JSON 块：每人三角面、网格 / 材质 / 骨骼 / skin 数、动画名与通道数、draco、字节数；越界写 errors。"""
    j, size = read_glb(path)
    acc = j.get("accessors", [])
    nodes = j.get("nodes", [])
    tris, attrs = {}, {}
    for m in j.get("meshes", []):
        t = 0
        for pr in m["primitives"]:
            t += acc[pr["indices"]]["count"] // 3
            attrs[m["name"]] = sorted(pr["attributes"].keys())
        tris[m["name"]] = t
    anims = []
    for a in j.get("animations", []):
        tg = {}
        for ch in a["channels"]:
            nm = nodes[ch["target"]["node"]].get("name", "?")
            tg.setdefault(nm, set()).add(ch["target"]["path"])
        dur = max(acc[s["input"]]["max"][0] for s in a["samplers"])
        anims.append({"name": a["name"], "channels": len(a["channels"]), "nodes": len(tg), "duration": round(dur, 4),
                      "propScale": all("scale" in tg.get(b, ()) for b in P.PROP_BONES)})
    skins = j.get("skins", [])
    used = j.get("extensionsUsed", []) + j.get("extensionsRequired", [])
    res = {
        "file": "art/characters/export/" + os.path.basename(path),
        "bytes": size,
        "draco": DRACO in used,
        "extensionsUsed": used,
        "meshes": len(j.get("meshes", [])),
        "materials": len(j.get("materials", [])),
        "materialNames": [m.get("name") for m in j.get("materials", [])],
        "skins": len(skins),
        "joints": len(skins[0]["joints"]) if skins else 0,
        "jointNames": [nodes[i]["name"] for i in skins[0]["joints"]] if skins else [],
        "triangles": tris,
        "trianglesBlender": blender_tris or {},
        "attributes": attrs,
        "animations": anims,
        "animationCount": len(anims),
    }
    err = []
    lo, hi = P.TRI_RANGE
    want_meshes = expect_meshes or ["crew_" + c for c in P.CREW_IDS]
    if sorted(tris) != sorted(want_meshes):
        err.append("mesh names %s" % sorted(tris))
    for k, t in tris.items():
        if not lo <= t <= hi:
            err.append("%s triangles %d not in [%d, %d]" % (k, t, lo, hi))
    if size > P.MAX_GLB_BYTES:
        err.append("glb %d bytes > %d" % (size, P.MAX_GLB_BYTES))
    if res["draco"]:
        err.append("draco extension present")
    if res["materials"] != 1:
        err.append("materials %d != 1" % res["materials"])
    if res["skins"] < 1:
        err.append("no skin")
    if res["joints"] != 25:
        err.append("joints %d != 25" % res["joints"])
    names = [a["name"] for a in anims]
    if sorted(names) != sorted(P.CLIP_NAMES):
        err.append("animations %s" % names)
    for a in anims:
        if not a["propScale"]:
            err.append("%s lacks prop bone scale channels" % a["name"])
        want = dict((n, d) for n, d, _ in P.CLIPS).get(a["name"])
        if want is not None and abs(a["duration"] - want) > 0.02:
            err.append("%s duration %.3f != %.3f" % (a["name"], a["duration"], want))
    for k, at in attrs.items():
        for need in ("COLOR_0", "JOINTS_0", "WEIGHTS_0", "NORMAL", "POSITION"):
            if need not in at:
                err.append("%s lacks %s" % (k, need))
    res["errors"] = err
    res["ok"] = not err
    return res


def write_json(path, data):
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=1, ensure_ascii=False)


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        h.update(f.read())
    return h.hexdigest()


def _ts_val(v, ind=""):
    if isinstance(v, bool):
        return "true" if v else "false"
    if isinstance(v, (int, float)):
        r = round(float(v), 4)
        return str(int(r)) if r == int(r) else repr(r)
    if isinstance(v, str):
        return "'" + v.replace("'", "\\'") + "'"
    if isinstance(v, (list, tuple)):
        return "[" + ", ".join(_ts_val(x, ind) for x in v) + "]"
    if isinstance(v, dict):
        inner = ind + "  "
        flat = all(not isinstance(x, (dict, list, tuple)) for x in v.values()) and len(v) <= 4
        parts = []
        for k, x in v.items():
            key = k if k.replace("_", "").isalnum() and not k[0].isdigit() else "'" + k + "'"
            parts.append("%s: %s" % (key, _ts_val(x, inner)))
        if flat:
            return "{ " + ", ".join(parts) + " }"
        return "{\n" + "".join(inner + p + ",\n" for p in parts) + ind + "}"
    raise TypeError(type(v))


def gen_ts(path, meta, sha):
    head = (
        "/* ============================================================\n"
        "   《红船·星泊》船员骨架与动画元数据（public/models/crew.glb）\n"
        "   由 art/characters/build_crew.py 生成，勿手改；重新生成：\n"
        "   blender -b --factory-startup -P art/characters/build_crew.py -- --install\n"
        "   glb sha256 %s · Blender %s\n"
        "   坐标：glTF / three，+Y 上，角色面向 +Z，身高基准 baseHeight（前端按 height / baseHeight 等比缩放）。\n"
        "   骨骼名是 Blender 原名（带 .L/.R）；three 的 GLTFLoader 会去掉 '.'，节点 / 轨道名见 boneNode。\n"
        "   ============================================================ */\n\n" % (sha, bpy.app.version_string))
    body = "export const CREW_RIG = " + _ts_val(meta) + " as const;\n\n"
    tail = ("export type ClipName = keyof typeof CREW_RIG.clips;\n"
            "export type CrewRigBone = keyof typeof CREW_RIG.boneNode;\n")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        f.write(head + body + tail)


def install(glb, root, meta):
    pub = os.path.join(root, "public", "models")
    os.makedirs(pub, exist_ok=True)
    dst = os.path.join(pub, "crew.glb")
    shutil.copyfile(glb, dst)
    sha = sha256(dst)
    assert sha == sha256(glb)
    write_json(os.path.join(pub, "crew.source.json"), {
        "source": "art/characters/export/crew.glb", "sha256": sha, "bytes": os.path.getsize(dst),
        "generatedAt": time.strftime("%Y-%m-%dT%H:%M:%S%z"), "blender": bpy.app.version_string.split(" ")[0]})
    gen_ts(os.path.join(root, "src", "ship3d", "scene", "crew", "crewRig.gen.ts"), meta, sha)
    print("[CREW] installed", dst, sha)
    return sha
