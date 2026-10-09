# -*- coding: utf-8 -*-
"""星泊号 XINGBO v4 — parametric Blender build (spec: xingbo_v4_spec.md).

Usage (Blender 5.2, background):
  blender -b -P build_xingbo.py                        # build + save .blend + export .glb + all renders + sheet
  blender -b -P build_xingbo.py -- --views front,stbd  # build, then render only listed views
  blender -b -P build_xingbo.py -- --no-render         # build/save/export only
  blender -b -P build_xingbo.py -- --quick             # 50% res, low samples (iteration)
  blender -b -P build_xingbo.py -- --sheet-only        # rebuild contact sheet from existing PNGs
  blender -b -P build_xingbo.py -- --verify            # re-import the .glb and print stats (JSON)
Views: front rear stbd port top bottom hero_front hero_rear landed (landed = gear deployed on ice/rock ground)
Dimension parameters live in xb_lib/params.py (all metres).
"""
import os, sys, json, time, importlib

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import bpy
from mathutils import Vector

OUT_BLEND = os.path.join(HERE, "xingbo_v4.blend")
OUT_GLB = os.path.join(HERE, "xingbo_v4.glb")
REN_DIR = os.path.join(HERE, "renders", "v4")
ALL_VIEWS = ["front", "rear", "stbd", "port", "top", "bottom", "hero_front", "hero_rear", "landed"]


def args():
    a = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    o = {"views": ALL_VIEWS, "render": True, "quick": False, "sheet_only": False, "verify": False, "export": True}
    for i, k in enumerate(a):
        if k == "--views":
            o["views"] = a[i + 1].split(",")
        o["render"] &= k != "--no-render"
        o["export"] &= k != "--no-export"
        o["quick"] |= k == "--quick"
        o["sheet_only"] |= k == "--sheet-only"
        o["verify"] |= k == "--verify"
    return o


def load_lib():
    import xb_lib
    mods = ["params", "core", "shapes", "prims", "fillet", "mats", "mats_def", "mats_all", "p_hull", "p_top", "p_top2",
            "p_engine", "p_belly", "p_sides", "p_text", "p_detail", "p_gear", "stage", "stage2", "sheet", "export"]
    out = {}
    for m in mods:
        mod = importlib.import_module("xb_lib." + m)
        out[m] = importlib.reload(mod)
    return out


def build(L):
    from mathutils import Vector
    core, P, E = L["core"], L["params"], L["p_engine"]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    core.MATS.clear()
    W = E.pod_W("upper_stbd")                                   # wrecked pod frame (bent pylon)
    piv = E.pylon_pivot()
    BO = L["p_belly"].breach_frame()[0]
    core.FX_SPOTS[:] = [
        (W @ Vector((0.5, 0, 0)), 4.2, (0.95, 0.0, 0.9)),       # wrecked pod: burnt aft half
        (W @ Vector((5.5, -1.6, 0)), 3.4, (1.0, 0.0, 0.7)),     # around the shell tear
        (W @ Vector((10.6, -1.2, 1.2)), 2.4, (0.9, 0.0, 0.6)),  # torn intake lip
        (piv, 2.6, (0.9, 0.0, 0.5)),                            # torn pylon root
        (piv + Vector((-0.6, 0.4, 0.9)), 3.8, (0.4, 0.0, 0.85)),  # v4.3: soot / heat fan around the tear
        (Vector((P.DOCK_X, P.DOCK_Y, L["shapes"].crest(P.DOCK_X))), 3.0, (0.8, 0.0, 0.3)),  # torn docking ring
        (Vector((P.ESCAPE_X[1], 6.8, P.ESCAPE_Z)), 1.5, (1.0, 0.0, 0.2)),
        (BO, 2.1, (0.85, 0.0, 0.25)),                           # breach edge scorch
        (BO, 1.8, (0.0, 0.45, 0.0)),                            # frost rim (v4.2: tighter, R10.3)
    ]
    core.coll(core.SHIP_COLL); core.coll(core.STAGE_COLL)
    L["mats_all"].make_all()
    t0 = time.time()
    H = L["p_hull"]; H.build_fuselage(); H.build_canopy(); H.build_stripe(); H.build_chine()
    T = L["p_top"]; T.build_dorsal_kit(); T.build_dish(); T.build_bubble(); T.build_turret(); T.build_mast()
    L["p_top2"].build_dock_ring(); L["p_top2"].build_fin()
    E.build_main_nozzle()
    for name in P.PODS:
        E.build_pod(name)
    E.build_pylons()
    L["p_belly"].build_vault()
    S = L["p_sides"]; S.build_windows(); S.build_big_windows(); S.build_port_hatches(); S.build_rcs()
    L["p_text"].build_names()
    D = L["p_detail"]; D.build_greebles(); D.build_lamps(); D.build_patches()
    L["p_gear"].build_gear()
    print("[XB] geometry built in %.1fs" % (time.time() - t0))

def render_views(L, views, quick):
    st, st2 = L["stage"], L["stage2"]
    os.makedirs(REN_DIR, exist_ok=True)
    logp = os.path.join(REN_DIR, "render_log.json")
    log = json.load(open(logp, encoding="utf-8-sig")) if os.path.exists(logp) else {}
    for v in views:
        hero = v in st.HEROES
        landed = v.startswith("landed")
        L["p_gear"].set_pose(landed)
        if hero:
            cam, res, basis = st.setup_hero(v)
            st2.world_space(); st.hero_lights(basis)
            if landed:                                       # ice-bounce fill under the hull so the gear reads
                st.point("L_gear_fill", (30.0, -16.0, -9.0), 6000, (0.8, 0.88, 1.0), 5.0)
                st.point("L_gear_fill2", (8.0, -14.0, -9.0), 4000, (0.8, 0.88, 1.0), 5.0)
                st.point("L_gear_fill3", (37.0, -11.0, -9.6), 2500, (0.85, 0.9, 1.0), 2.0)
        else:
            cam, res, basis = st.setup_ortho(v)
            st2.world_studio(); st.studio_lights(basis)
        st.planet(cam, hero and not landed)
        st.ground(landed, L["params"].GROUND_Z)
        samples = (24 if quick else (96 if hero else 64))
        st2.engine(samples, res, 50 if quick else 100)
        b = st2.bloom(hero)
        name = ("xingbo_v4_%s.png" % v) if not quick else ("_quick_%s.png" % v)
        path = os.path.join(REN_DIR, name)
        dt = st2.render(path, cam)
        pv, pvs = st2.preview(path)
        print("[XB] rendered %s in %.1fs (%d bytes), preview %s (%d bytes)" % (name, dt, os.path.getsize(path), pv, pvs))
        log[name] = {"engine": bpy.context.scene.render.engine, "samples": samples, "res": list(res),
                     "pct": 50 if quick else 100, "seconds": round(dt, 1), "bloom": b,
                     "gear": "deployed (frame 60)" if landed else "stowed (frame 0)",
                     "bytes": os.path.getsize(path), "preview": os.path.relpath(pv, REN_DIR), "preview_bytes": pvs,
                     "date": time.strftime("%Y-%m-%d %H:%M:%S")}
        json.dump(log, open(logp, "w", encoding="utf-8"), indent=1, ensure_ascii=False)
    L["p_gear"].set_pose(False)


def make_sheet(L):
    L["sheet"].make_sheet(REN_DIR, L)
    path = os.path.join(REN_DIR, "xingbo_v4_sheet.png")
    pv, pvs = L["stage2"].preview(path)
    print("[XB] sheet %d bytes, preview %s (%d bytes)" % (os.path.getsize(path), pv, pvs))


def main():
    o = args()
    L = load_lib()
    if o["verify"]:
        L["export"].verify(OUT_GLB, os.path.join(HERE, "_glb_stats.json"))
        return
    if o["sheet_only"]:
        make_sheet(L)
        return
    build(L)
    st, st2 = L["stage"], L["stage2"]
    lo, hi = st.ship_bbox()
    dims = {"min": list(lo), "max": list(hi), "length": hi.x - lo.x, "width": hi.y - lo.y, "height": hi.z - lo.z}
    json.dump(dims, open(os.path.join(HERE, "_dims.json"), "w"), indent=1)
    print("[XB] bbox", json.dumps(dims))
    cam, res, basis = st.setup_ortho("stbd"); st2.world_studio(); st.studio_lights(basis); st2.engine(64, res)
    for v in ALL_VIEWS:
        (st.setup_hero if (v.startswith("hero") or v == "landed") else st.setup_ortho)(v)
    bpy.context.scene.camera = cam
    bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)
    print("[XB] saved", OUT_BLEND)
    if o["export"]:
        L["export"].export_glb(OUT_GLB)
    if o["render"]:
        render_views(L, o["views"], o["quick"])
        if set(ALL_VIEWS) <= set(o["views"]) and not o["quick"]:
            make_sheet(L)


if __name__ == "__main__":      # (importable from helper scripts such as bake_xingbo.py)
    main()
