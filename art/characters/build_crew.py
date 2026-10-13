# -*- coding: utf-8 -*-
"""《红船·星泊》6 名船员 —— Blender 5.2 程序化建模 / 绑定 / 动画 / 导出（p4-plan §3）。

用法（后台）：
  blender -b --factory-startup -P build_crew.py                    # build → crew.blend → crew.glb → verify → 渲染
  blender -b --factory-startup -P build_crew.py -- --install       # 另外复制到 public/models 并生成 crewRig.gen.ts
  blender -b --factory-startup -P build_crew.py -- --no-render     # 不渲染
  blender -b --factory-startup -P build_crew.py -- --quick         # 渲染降分辨率 / 采样（迭代用）
  blender -b --factory-startup -P build_crew.py -- --only su_yan   # 只渲染该船员的缩略图与联系表（并排图照常）
  blender -b --factory-startup -P build_crew.py -- --verify        # 只回读已有 export/crew.glb，写 crew.verify.json
每次从空场景开始（read_factory_settings），可重复运行；verify 越界时退出码非 0。
"""
import importlib
import json
import os
import statistics
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)
import bpy  # noqa: E402

OUT_BLEND = os.path.join(HERE, "crew.blend")
OUT_GLB = os.path.join(HERE, "export", "crew.glb")
OUT_VERIFY = os.path.join(HERE, "export", "crew.verify.json")
REN_DIR = os.path.join(HERE, "renders")
digests = {}            # 网格内容摘要（可重复性核对，写入 verify JSON）


def args():
    a = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    o = {"render": "--no-render" not in a, "quick": "--quick" in a, "verify": "--verify" in a,
         "install": "--install" in a, "only": None}
    if "--only" in a:
        o["only"] = a[a.index("--only") + 1]
    return o


def load_lib():
    import crew_lib  # noqa: F401
    out = {}
    for m in ["params", "core", "body", "hair", "props", "rig", "anim", "export", "render"]:
        mod = importlib.import_module("crew_lib." + m)
        out[m] = importlib.reload(mod)
    return out


def smooth(ob, angle_deg):
    import math
    with bpy.context.temp_override(object=ob, active_object=ob, selected_objects=[ob], selected_editable_objects=[ob]):
        bpy.ops.object.shade_smooth_by_angle(angle=math.radians(angle_deg))


def build_meshes(L, rig_ob, col, mat):
    P, core, body, hair, props, rig = L["params"], L["core"], L["body"], L["hair"], L["props"], L["rig"]
    meshes, anchors, tris = {}, {}, {}
    digests.clear()
    for c in P.CREW:
        B = core.Builder(c, P.palette(c))
        sk = body.skin_mesh(c)
        B.start_from_mesh(sk, body.R_BODY, "work")
        bpy.data.meshes.remove(sk)
        body.color_body(B, c)
        S = body.Surf(B.bm)
        body.piping(B, c, S)
        hc, r = body.head(B, c)
        body.hands(B, c)
        body.boots(B, c)
        hair.build(B, c, hc, r)
        anc = props.build(B, c, S, hc, r)
        body.hunch(B, c)
        for k, (side, p) in list(anc.items()):          # 锚点随驼背一起前移
            if p[2] > 1.15 and c["hunch"] > 0:
                t = min(1.0, (p[2] - 1.15) / 0.40)
                anc[k] = (side, (p[0], p[1] - c["hunch"] * t ** 1.6, p[2]))
        name = "crew_" + c["id"]
        me = B.finish(name, mat)
        ob = bpy.data.objects.new(name, me)
        col.objects.link(ob)
        rig.weights(ob, B.rules)
        rig.bind(ob, rig_ob)
        smooth(ob, P.SMOOTH_ANGLE)
        meshes[c["id"]] = ob
        anchors[c["id"]] = anc
        tris[name] = core.tri_count(me)
        digests[name] = core.mesh_digest(ob)
        print("[CREW] %-14s %5d tris  %5d verts  rules %d  digest %s" % (c["id"], tris[name], len(me.vertices),
                                                                         len(B.rules), digests[name]))
    return meshes, anchors, tris


def calibrate(L, R, acts, meshes, calib):
    """坐 / 卧贴合：求值后身体最低点对齐 SEAT_H / BED_H（取 6 人中位数，迭代两次）。"""
    P, A = L["params"], L["anim"]
    hist = []
    for it in range(3):
        sit = A.contact_min(R, acts["sit_idle"], meshes, 0, 0.72, 1.0, 0.25)
        med = statistics.median(sit.values())
        calib["sit_hz"] += P.SEAT_H - med
        A.rebuild(R, acts, "sit_idle", A.clip_sit(calib["sit_hz"]))
        slp = A.contact_min(R, acts["sleep"], meshes, 0, 0.5, 1.5, 0.25)
        med2 = statistics.median(slp.values())
        calib["sleep_z"] += P.BED_H - med2
        A.rebuild(R, acts, "sleep", A.clip_sleep(calib["sleep_z"]))
        hist.append({"sit_median": round(med, 4), "sleep_median": round(med2, 4)})
    sit = A.contact_min(R, acts["sit_idle"], meshes, 0, 0.72, 1.0, 0.25)
    slp = A.contact_min(R, acts["sleep"], meshes, 0, 0.5, 1.5, 0.25)
    return {"iterations": hist, "sit": {k: round(v, 4) for k, v in sit.items()},
            "sleep": {k: round(v, 4) for k, v in slp.items()},
            "sit_hz": round(calib["sit_hz"], 4), "sleep_z": round(calib["sleep_z"], 4)}


def gl(v):
    """Blender (x, y, z) → glTF (x, z, -y)。"""
    return [round(v[0], 4), round(v[2], 4), round(-v[1], 4)]


def measure(L, R, acts, meshes):
    P, A = L["params"], L["anim"]
    walk = A.measure_walk(R, acts["walk"])
    ext = A.extent(R, acts["sleep"], meshes, 0)
    ylo = statistics.median(e[0].y for e in ext.values())
    yhi = statistics.median(e[1].y for e in ext.values())
    A.pose_at(R, acts["sit_idle"], 0)
    hips_sit = A.bone_world(R, "hips")
    A.pose_at(R, acts["console_operate"], 0)
    palm_l, palm_r = A.bone_world(R, "prop.L"), A.bone_world(R, "prop.R")
    A.pose_at(R, acts["sleep"], 0)
    head_sleep = A.bone_world(R, "head", tail=True)
    A.pose_at(R, None, 0)
    return {"walk": walk, "sleepHeadZ": round(-ylo, 3), "sleepFootZ": round(-yhi, 3),
            "sleepHeadTop": gl(head_sleep), "sitHips": gl(hips_sit),
            "consolePalmL": gl(palm_l), "consolePalmR": gl(palm_r)}


def meta_of(L, glb_tris, m):
    P = L["params"]
    ids = P.CREW_IDS
    return {
        "url": "/models/crew.glb",
        "baseHeight": P.BASE_H,
        "meshName": {i: "crew_" + i for i in ids},
        "height": {c["id"]: c["height"] for c in P.CREW},
        "armband": {c["id"]: c["armband"] for c in P.CREW},
        "tris": {i: glb_tris["crew_" + i] for i in ids},
        "clips": {n: {"duration": d, "loop": lp} for n, d, lp in P.CLIPS},
        "walk": {"speed": round(m["walk"]["speed"], 3), "cycleDist": round(m["walk"]["cycleDist"], 3)},
        "seatH": P.SEAT_H, "bedH": P.BED_H, "consoleH": P.CONSOLE_H,
        "upperBodyBones": P.UPPER_BODY_BONES,
        "propBones": P.PROP_BONES,
        "tokenSwap": {"start": P.TOKEN_SWAP[0], "end": P.TOKEN_SWAP[1]},
        "tokenHeld": {c["id"]: c["swap"] for c in P.CREW},
        # 1.75 m 基准、root 原点处的姿态参考（glTF 坐标，m）
        "pose": {
            "sitHips": m["sitHips"],
            "sleep": {"headZ": m["sleepHeadZ"], "footZ": m["sleepFootZ"], "headTop": m["sleepHeadTop"]},
            "consolePalm": {"L": m["consolePalmL"], "R": m["consolePalmR"]},
        },
        "boneNode": {b: b.replace(".", "") for b in P.BONE_NAMES},
    }


def main():
    o = args()
    L = load_lib()
    P, core, rig, A, E = L["params"], L["core"], L["rig"], L["anim"], L["export"]
    if o["verify"]:
        res = E.verify(OUT_GLB, OUT_VERIFY)
        E.write_json(OUT_VERIFY, res)
        print("[CREW] VERIFY ok=%s errors=%s" % (res["ok"], res["errors"]))
        sys.exit(0 if res["ok"] else 1)
    t0 = time.time()
    core.reset()
    col = core.coll(core.CREW_COLL)
    mat = core.material()
    rig_ob = rig.build_rig(col)
    meshes, anchors, btris = build_meshes(L, rig_ob, col, mat)
    R = A.Rig(rig_ob)
    calib = {"sit_hz": -0.375, "sleep_z": P.BED_H + 0.11}
    acts = A.build_all(R, anchors, calib)
    cal = calibrate(L, R, acts, meshes, calib)
    m = measure(L, R, acts, meshes)
    print("[CREW] built in %.1fs; walk %s; calib %s" % (time.time() - t0, json.dumps(m["walk"]), json.dumps(cal)))
    A.stash(R, [acts[n] for n in P.CLIP_NAMES])
    bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)
    E.export_glb(OUT_GLB, rig_ob, list(meshes.values()))
    res = E.verify(OUT_GLB, OUT_VERIFY, btris)
    res["measure"] = m
    res["calibration"] = cal
    res["meshDigest"] = dict(digests)
    res["anchors"] = {k: {n: [s, [round(x, 4) for x in p]] for n, (s, p) in v.items()} for k, v in anchors.items()}
    if not (1.35 <= m["walk"]["speed"] <= 1.45):
        res["errors"].append("walk.speed %.3f not in [1.35, 1.45]" % m["walk"]["speed"])
        res["ok"] = False
    E.write_json(OUT_VERIFY, res)
    print("[CREW] VERIFY ok=%s errors=%s bytes=%d tris=%s" % (res["ok"], res["errors"], res["bytes"], res["triangles"]))
    if not res["ok"]:
        sys.exit(1)
    if o["install"]:
        sha = E.install(OUT_GLB, ROOT, meta_of(L, res["triangles"], m))
        res["installed"] = {"sha256": sha}
        E.write_json(OUT_VERIFY, res)
    if o["render"]:
        rr = L["render"].render_all(rig_ob, meshes, acts, REN_DIR, o["only"], o["quick"])
        res["render"] = {"engine": rr["engine"], "fallback": rr["fallback"], "count": rr["count"],
                         "seconds": rr["seconds"],
                         "lineup": {k: (os.path.relpath(v, HERE).replace("\\", "/") if isinstance(v, str) else v)
                                    for k, v in rr["lineup"].items()},
                         "sheets": {k: {"file": os.path.relpath(v["file"], HERE).replace("\\", "/"),
                                        "bytes": v["bytes"], "order": v["order"]} for k, v in rr["sheets"].items()}}
        E.write_json(OUT_VERIFY, res)
        print("[CREW] rendered %d images in %.1fs (%s)" % (rr["count"], rr["seconds"], rr["engine"]))
    print("[CREW] done in %.1fs" % (time.time() - t0))


if __name__ == "__main__":
    try:
        main()
    except SystemExit:
        raise
    except Exception:
        import traceback
        traceback.print_exc()
        sys.exit(2)
