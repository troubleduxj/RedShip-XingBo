# -*- coding: utf-8 -*-
"""EEVEE 渲染（失败降级 Workbench）：并排图 crew_lineup.png + ≤1 MB 预览 jpg、每人 8 张动作缩略图、联系表。
渲染场景里每人复制一份 armature + 网格，按 x 错开并按身高缩放（共用骨架不影响并排摆放）。"""
import math
import os
import time
import bpy
from mathutils import Vector
from bpy_extras.object_utils import world_to_camera_view
from . import params as P
from .core import coll, hex_lin, evaluated_verts

RCOLL = "CREW_RENDER"
VIEW_DIR = Vector((0.30, -0.94, 0.13)).normalized()     # 3/4 前视（从角色左前方看，角色面向 -Y）
SIDE_DIR = Vector((0.86, -0.42, 0.30)).normalized()
FURN = {"sit_idle": "seat", "sleep": "bed", "console_operate": "console"}   # 缩略图里的示意家具（仅渲染用）
LOG = {"engine": None, "fallback": None, "renders": []}


def _assign(ob, act):
    adt = ob.animation_data or ob.animation_data_create()
    adt.action = act
    if act is not None and adt.action_slot is None and len(act.slots):
        adt.action_slot = act.slots[0]


def _world():
    sc = bpy.context.scene
    w = bpy.data.worlds.new("W_crew")
    sc.world = w
    w.use_nodes = True
    nt = w.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    out = nt.nodes.new("ShaderNodeOutputWorld")
    lp = nt.nodes.new("ShaderNodeLightPath")
    bg_cam = nt.nodes.new("ShaderNodeBackground")
    bg_amb = nt.nodes.new("ShaderNodeBackground")
    col = hex_lin(P.RENDER["bg"]) + (1.0,)
    bg_cam.inputs["Color"].default_value = col
    bg_cam.inputs["Strength"].default_value = 1.0
    bg_amb.inputs["Color"].default_value = col
    bg_amb.inputs["Strength"].default_value = 0.32
    mx = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(lp.outputs["Is Camera Ray"], mx.inputs[0])
    nt.links.new(bg_amb.outputs[0], mx.inputs[1])
    nt.links.new(bg_cam.outputs[0], mx.inputs[2])
    nt.links.new(mx.outputs[0], out.inputs[0])


def _light(name, kind, loc, target, energy, size=1.0, col=(1, 1, 1)):
    ld = bpy.data.lights.new(name, kind)
    ld.energy = energy
    ld.color = col
    if kind == 'SUN':
        ld.angle = math.radians(6)
    else:
        ld.size = size
    ob = bpy.data.objects.new(name, ld)
    coll(RCOLL).objects.link(ob)
    ob.location = loc
    ob.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    return ob


def _floor():
    me = bpy.data.meshes.new("R_floor")
    s = 30
    me.from_pydata([(-s, -s, 0), (s, -s, 0), (s, s, 0), (-s, s, 0)], [], [(0, 1, 2, 3)])
    m = bpy.data.materials.new("R_floor")
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs["Base Color"].default_value = hex_lin(P.RENDER["floor"]) + (1.0,)
    b.inputs["Roughness"].default_value = 0.9
    me.materials.append(m)
    ob = bpy.data.objects.new("R_floor", me)
    coll(RCOLL).objects.link(ob)


def setup(quick):
    sc = bpy.context.scene
    try:
        sc.render.engine = 'BLENDER_EEVEE'
        LOG["engine"] = 'BLENDER_EEVEE'
        e = sc.eevee
        for k, v in (("use_shadows", True), ("use_raytracing", False), ("shadow_ray_count", 2),
                     ("shadow_step_count", 6)):
            try:
                setattr(e, k, v)
            except Exception:
                pass
    except Exception as ex:                         # 降级 Workbench
        sc.render.engine = 'BLENDER_WORKBENCH'
        LOG["engine"] = 'BLENDER_WORKBENCH'
        LOG["fallback"] = str(ex)
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGB'
    sc.render.image_settings.color_depth = '8'
    sc.render.film_transparent = False
    sc.view_settings.view_transform = 'Standard'
    sc.view_settings.look = 'None'
    _world()
    _floor()
    _light("R_key", 'SUN', (-4, -6, 7), (0, 0, 0.9), 2.1, col=(1.0, 0.97, 0.92))
    _light("R_fill", 'AREA', (6, -5, 2.5), (0, 0, 1.0), 180, size=4, col=(0.9, 0.95, 1.0))
    _light("R_rim", 'AREA', (4, 6, 3.5), (0, 0, 1.2), 320, size=3, col=(0.85, 0.92, 1.0))
    cam_d = bpy.data.cameras.new("R_cam")
    cam_d.lens = 70
    cam = bpy.data.objects.new("R_cam", cam_d)
    coll(RCOLL).objects.link(cam)
    sc.camera = cam
    return cam


def _furniture(kind, a, k):
    """按该角色副本的骨骼位置摆一个示意家具盒（坐面 SEAT_H、床面 BED_H、台面 CONSOLE_H，均 × 身高系数）。"""
    pb = a.pose.bones
    mw = a.matrix_world
    o = a.location
    if kind == "seat":
        h = mw @ pb["hips"].head
        top, c, size = P.SEAT_H * k, Vector((h.x, h.y + 0.02 * k, 0)), (0.46 * k, 0.42 * k)
    elif kind == "bed":
        top, c, size = P.BED_H * k, Vector((o.x, o.y - 0.03 * k, 0)), (0.9 * k, 2.0 * k)
    else:
        pl, pr = mw @ pb["prop.L"].head, mw @ pb["prop.R"].head
        y = (pl.y + pr.y) / 2
        top, c, size = P.CONSOLE_H * k, Vector(((pl.x + pr.x) / 2, y - 0.16 * k, 0)), (0.8 * k, 0.42 * k)
    me = bpy.data.meshes.new("R_furn")
    x0, x1, y0, y1 = c.x - size[0] / 2, c.x + size[0] / 2, c.y - size[1] / 2, c.y + size[1] / 2
    vs = [(x, y, z) for z in (0, top) for y in (y0, y1) for x in (x0, x1)]
    fs = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    me.from_pydata(vs, [], fs)
    m = bpy.data.materials.get("R_furn") or bpy.data.materials.new("R_furn")
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs["Base Color"].default_value = hex_lin("#6F757D") + (1.0,)
    me.materials.append(m)
    ob = bpy.data.objects.new("R_furn", me)
    coll(RCOLL).objects.link(ob)
    return ob, [Vector(v) for v in vs]


def copies(rig_ob, meshes):
    """每人一份 armature + 网格副本，按身高缩放、按 x 错开。返回 {cid: (arm, mesh)}。"""
    rc = coll(RCOLL)
    out = {}
    n = len(P.CREW)
    for i, c in enumerate(P.CREW):
        a = rig_ob.copy()
        a.name = "R_rig_" + c["id"]
        a.animation_data_clear()
        rc.objects.link(a)
        k = c["height"] / P.BASE_H
        a.scale = (k, k, k)
        a.location = ((i - (n - 1) / 2) * P.RENDER["spacing"], 0, 0)
        m = meshes[c["id"]].copy()
        m.name = "R_" + c["id"]
        rc.objects.link(m)
        m.parent = a
        m.modifiers["Armature"].object = a
        out[c["id"]] = (a, m)
    rig_ob.hide_render = True
    for ob in meshes.values():
        ob.hide_render = True
    return out


def _fit(cam, pts, target, direction, margin=0.06):
    sc = bpy.context.scene
    lo, hi = 0.5, 40.0
    for _ in range(40):                     # 二分求最近且全部点都在画内的距离
        mid = (lo + hi) / 2
        cam.location = target + direction * mid
        cam.rotation_euler = (-direction).to_track_quat('-Z', 'Y').to_euler()
        bpy.context.view_layer.update()
        ok = True
        for p in pts:
            v = world_to_camera_view(sc, cam, p)
            if not (margin <= v.x <= 1 - margin and margin <= v.y <= 1 - margin and v.z > 0):
                ok = False
                break
        if ok:
            hi = mid
        else:
            lo = mid
    cam.location = target + direction * hi
    bpy.context.view_layer.update()


def _bbox(pts):
    lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    return lo, hi


def _corners(lo, hi):
    return [Vector((x, y, z)) for x in (lo.x, hi.x) for y in (lo.y, hi.y) for z in (lo.z, hi.z)]


def _render(path):
    sc = bpy.context.scene
    tmp = path[:-4] + "._tmp.png"             # 先写旁边再替换（目标可能被看图软件占用）
    sc.render.filepath = tmp
    t0 = time.time()
    bpy.ops.render.render(write_still=True)
    _replace(tmp, path)
    dt = time.time() - t0
    LOG["renders"].append({"file": os.path.basename(path), "seconds": round(dt, 2), "bytes": os.path.getsize(path)})
    return dt


def _replace(tmp, path):
    for _ in range(40):
        try:
            os.replace(tmp, path)
            return
        except OSError:
            time.sleep(0.5)
    raise OSError("cannot replace " + path)


def _save_img(img, path, fmt, quality=85):
    """经一次性场景保存（控制格式 / 压缩，颜色管理 Standard）。"""
    sc = bpy.data.scenes.get("_CREW_SAVE") or bpy.data.scenes.new("_CREW_SAVE")
    s = sc.render.image_settings
    s.file_format = fmt
    s.color_mode = 'RGB'
    if fmt == 'PNG':
        s.color_depth = '8'
        s.compression = 90
    else:
        s.quality = quality
    sc.view_settings.view_transform = 'Standard'
    sc.view_settings.look = 'None'
    sc.display_settings.display_device = 'sRGB'
    ext = os.path.splitext(path)[1]
    tmp = path[:-len(ext)] + "._tmp" + ext
    img.save_render(tmp, scene=sc)
    _replace(tmp, path)
    return os.path.getsize(path)


def to_jpeg(src, dst, quality, max_bytes):
    img = bpy.data.images.load(src, check_existing=False)
    q = quality
    size = _save_img(img, dst, 'JPEG', q)
    while size > max_bytes and q > 50:
        q -= 8
        size = _save_img(img, dst, 'JPEG', q)
    bpy.data.images.remove(img)
    return size, q


def lineup(cam, cps, acts, ren_dir, quick):
    sc = bpy.context.scene
    W, H = P.RENDER["lineup"]
    sc.render.resolution_x, sc.render.resolution_y = W, H
    sc.render.resolution_percentage = 50 if quick else 100
    sc.eevee.taa_render_samples = 8 if quick else P.RENDER["samples_lineup"]
    for a, m in cps.values():
        _assign(a, acts["idle"])
        m.hide_render = False
    sc.frame_set(0)
    pts = []
    for a, m in cps.values():
        pts += evaluated_verts(m)
    lo, hi = _bbox(pts)
    tgt = (lo + hi) / 2
    _fit(cam, _corners(lo, hi), tgt, VIEW_DIR, 0.05)
    path = os.path.join(ren_dir, "crew_lineup.png")
    _render(path)
    pv = os.path.join(ren_dir, "crew_lineup_preview.jpg")
    size, q = to_jpeg(path, pv, P.RENDER["jpeg_quality"], P.RENDER["max_preview"])
    return {"png": path, "png_bytes": os.path.getsize(path), "preview": pv, "preview_bytes": size, "preview_quality": q}


def thumb_clips(cid):
    return [n for n, _, _ in P.SHARED_CLIPS] + ["token_" + cid]


def thumbs(cam, cps, acts, ren_dir, only, quick):
    import numpy as np
    sc = bpy.context.scene
    T = P.RENDER["thumb"]
    sc.render.resolution_x = sc.render.resolution_y = T
    sc.render.resolution_percentage = 100
    sc.eevee.taa_render_samples = 6 if quick else P.RENDER["samples_thumb"]
    tdir = os.path.join(ren_dir, "thumbs")
    os.makedirs(tdir, exist_ok=True)
    dur = dict((n, d) for n, d, _ in P.CLIPS)
    sheets = {}
    for cid, (a, m) in cps.items():
        if only and cid != only:
            continue
        for o, (a2, m2) in cps.items():
            m2.hide_render = (o != cid)
        files = []
        for clip in thumb_clips(cid):
            _assign(a, acts[clip])
            frame = int(round(dur[clip] * P.FPS / 2))
            sc.frame_set(frame)
            pts = evaluated_verts(m)
            furn = None
            if clip in FURN:
                furn, fp = _furniture(FURN[clip], a, a.scale.x)
                pts = pts + fp
            lo, hi = _bbox(pts)
            vd = SIDE_DIR if clip == "console_operate" else VIEW_DIR   # 台面在身前，改从侧前方看
            _fit(cam, _corners(lo, hi), (lo + hi) / 2, vd, 0.06)
            path = os.path.join(tdir, "%s_%s.png" % (cid, clip))
            _render(path)
            files.append(path)
            if furn:
                me = furn.data
                bpy.data.objects.remove(furn)
                bpy.data.meshes.remove(me)
        _assign(a, acts["idle"])
        # 联系表 4×2（按 thumb_clips 顺序，左上起逐行）
        cols, rows = 4, 2
        sheet = np.zeros((rows * T, cols * T, 4), dtype=np.float32)
        for i, f in enumerate(files):
            img = bpy.data.images.load(f, check_existing=False)
            px = np.empty(T * T * 4, dtype=np.float32)
            img.pixels.foreach_get(px)
            r, c = divmod(i, cols)
            y0 = (rows - 1 - r) * T
            sheet[y0:y0 + T, c * T:(c + 1) * T, :] = px.reshape(T, T, 4)
            bpy.data.images.remove(img)
        out = bpy.data.images.new("sheet_" + cid, cols * T, rows * T)
        out.pixels.foreach_set(sheet.ravel())
        sp = os.path.join(ren_dir, "sheet_%s.jpg" % cid)
        size = _save_img(out, sp, 'JPEG', 88)
        bpy.data.images.remove(out)
        sheets[cid] = {"file": sp, "bytes": size, "order": thumb_clips(cid)}
    for a, m in cps.values():
        m.hide_render = False
    return sheets


def render_all(rig_ob, meshes, acts, ren_dir, only=None, quick=False):
    os.makedirs(ren_dir, exist_ok=True)
    cam = setup(quick)
    cps = copies(rig_ob, meshes)
    res = {"lineup": lineup(cam, cps, acts, ren_dir, quick)}
    res["sheets"] = thumbs(cam, cps, acts, ren_dir, only, quick)
    res["engine"] = LOG["engine"]
    res["fallback"] = LOG["fallback"]
    res["seconds"] = round(sum(r["seconds"] for r in LOG["renders"]), 1)
    res["count"] = len(LOG["renders"])
    return res
