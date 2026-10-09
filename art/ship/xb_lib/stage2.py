# -*- coding: utf-8 -*-
"""World shaders, engine settings, compositor bloom, render call."""
import time
import bpy
from .mats import lin, NT


def _world():
    w = bpy.data.worlds.get("XB_World") or bpy.data.worlds.new("XB_World")
    try:
        w.use_nodes = True
    except Exception:
        pass
    bpy.context.scene.world = w
    t = NT(w)
    out = t.n("ShaderNodeOutputWorld")
    return w, t, out


def world_studio(gray=0.32):
    w, t, out = _world()
    bg = t.n("ShaderNodeBackground", i_Strength=1.0)
    bg.inputs["Color"].default_value = (gray, gray, gray * 1.02, 1)
    t.L(bg.outputs[0], out.inputs[0])


def world_space():
    w, t, out = _world()
    tc = t.n("ShaderNodeTexCoord")
    vec = tc.outputs["Generated"]
    stars = None
    for scale, size, keep, gain in ((180.0, 0.05, 0.86, 3.5), (520.0, 0.06, 0.6, 1.2)):
        v = t.n("ShaderNodeTexVoronoi", i_Scale=scale)
        t.L(vec, v.inputs["Vector"])
        dot = t.mrange(v.outputs["Distance"], 0.0, size, 1.0, 0.0)
        dot = t.math('POWER', dot, 3.0)
        cs = t.n("ShaderNodeSeparateColor")
        t.L(v.outputs["Color"], cs.inputs[0])
        m = t.math('GREATER_THAN', cs.outputs[0], keep)
        s = t.math('MULTIPLY', t.math('MULTIPLY', dot, m), t.math('MULTIPLY', cs.outputs[1], gain))
        stars = s if stars is None else t.math('ADD', stars, s)
    nz = t.n("ShaderNodeTexNoise", i_Scale=1.3, i_Detail=10.0, i_Roughness=0.62)
    t.L(vec, nz.inputs["Vector"])
    ramp = t.n("ShaderNodeValToRGB")
    el = ramp.color_ramp.elements
    el[0].position, el[0].color = 0.42, (0, 0, 0, 1)
    el[1].position, el[1].color = 0.78, (0.035, 0.012, 0.016, 1)
    e = el.new(0.6); e.color = (0.006, 0.014, 0.04, 1)
    sky = t.n("ShaderNodeMix", data_type='RGBA', blend_type='ADD')
    sky.inputs[0].default_value = 1.0
    t.L(ramp.outputs[0], sky.inputs[6])
    sc = t.n("ShaderNodeCombineColor")
    for i in range(3):
        t.L(stars, sc.inputs[i])
    t.L(sc.outputs[0], sky.inputs[7])
    bg_cam = t.n("ShaderNodeBackground", i_Strength=1.0)
    t.L(sky.outputs[2], bg_cam.inputs["Color"])
    bg_amb = t.n("ShaderNodeBackground", i_Strength=1.0)
    bg_amb.inputs["Color"].default_value = (0.012, 0.016, 0.03, 1)
    lp = t.n("ShaderNodeLightPath")
    mx = t.n("ShaderNodeMixShader")
    t.L(lp.outputs["Is Camera Ray"], mx.inputs[0])
    t.L(bg_amb.outputs[0], mx.inputs[1])
    t.L(bg_cam.outputs[0], mx.inputs[2])
    t.L(mx.outputs[0], out.inputs[0])


def engine(samples=64, res=(1600, 900), pct=100):
    sc = bpy.context.scene
    sc.render.engine = 'BLENDER_EEVEE'
    e = sc.eevee
    e.taa_render_samples = samples
    for k, v in (("use_raytracing", True), ("use_shadows", True), ("use_fast_gi", True),
                 ("shadow_ray_count", 2), ("shadow_step_count", 8)):
        try:
            setattr(e, k, v)
        except Exception:
            pass
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.resolution_percentage = pct
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGB'
    sc.render.image_settings.color_depth = '8'
    sc.render.image_settings.compression = 100
    sc.render.film_transparent = False
    try:
        sc.view_settings.view_transform = 'AgX'
        sc.view_settings.look = 'AgX - Medium High Contrast'
    except Exception:
        pass


def bloom(on):
    sc = bpy.context.scene
    if not on:
        sc.render.use_compositing = False
        return False
    try:
        ng = bpy.data.node_groups.get("XB_Comp")
        if ng is None:
            ng = bpy.data.node_groups.new("XB_Comp", "CompositorNodeTree")
            ng.interface.new_socket("Image", in_out='OUTPUT', socket_type='NodeSocketColor')
            rl = ng.nodes.new("CompositorNodeRLayers")
            gl = ng.nodes.new("CompositorNodeGlare")
            for val in ("Bloom", "BLOOM", "Fog Glow"):
                try:
                    gl.inputs["Type"].default_value = val
                    break
                except Exception:
                    continue
            gl.inputs["Threshold"].default_value = 1.2
            gl.inputs["Strength"].default_value = 0.55
            gl.inputs["Size"].default_value = 0.6
            go = ng.nodes.new("NodeGroupOutput")
            ng.links.new(rl.outputs["Image"], gl.inputs["Image"])
            ng.links.new(gl.outputs["Image"], go.inputs[0])
        sc.compositing_node_group = ng
        sc.render.use_compositing = True
        return True
    except Exception as ex:
        print("[XB] bloom unavailable:", ex)
        sc.render.use_compositing = False
        return False


def _save_img(img, path, fmt, quality=88):
    """Save a byte image through a throw-away scene so format / compression are controlled."""
    import os
    sc = bpy.data.scenes.get("_XB_SAVE") or bpy.data.scenes.new("_XB_SAVE")
    s = sc.render.image_settings
    s.file_format = fmt
    s.color_mode = 'RGB'
    if fmt == 'PNG':
        s.color_depth = '8'
        s.compression = 100
    else:
        s.quality = quality
    sc.view_settings.view_transform = 'Standard'
    sc.view_settings.look = 'None'
    sc.display_settings.display_device = 'sRGB'
    ext = os.path.splitext(path)[1]
    tmp = path[:-len(ext)] + "._tmp" + ext
    img.save_render(tmp, scene=sc)          # write beside, then swap (target may be held open by a viewer)
    for _ in range(20):
        try:
            os.replace(tmp, path)
            break
        except OSError:
            time.sleep(0.5)
    return os.path.getsize(path)


def preview(src, long_side=1280, max_bytes=1_000_000):
    """renders/v4/preview/<name>.png (long side 1280, <= 1 MB; falls back to .jpg if PNG is too big)."""
    import os
    d = os.path.join(os.path.dirname(src), "preview")
    os.makedirs(d, exist_ok=True)
    img = bpy.data.images.load(src, check_existing=False)
    w, h = img.size
    k = long_side / max(w, h)
    img.scale(max(1, round(w * k)), max(1, round(h * k)))
    base = os.path.splitext(os.path.basename(src))[0]
    out = os.path.join(d, base + ".png")
    size = _save_img(img, out, 'PNG')
    if size > max_bytes:
        os.remove(out)
        out = os.path.join(d, base + ".jpg")
        q = 90
        size = _save_img(img, out, 'JPEG', q)
        while size > max_bytes and q > 50:
            q -= 8
            size = _save_img(img, out, 'JPEG', q)
    else:
        jp = os.path.join(d, base + ".jpg")
        if os.path.exists(jp):
            os.remove(jp)
    bpy.data.images.remove(img)
    return out, size


def render(path, cam):
    sc = bpy.context.scene
    sc.camera = cam
    sc.render.filepath = path
    t0 = time.time()
    bpy.ops.render.render(write_still=True)
    return time.time() - t0
