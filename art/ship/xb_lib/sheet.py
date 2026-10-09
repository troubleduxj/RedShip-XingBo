# -*- coding: utf-8 -*-
"""Contact sheet xingbo_v4_sheet.png: heroes on top, six orthographic views below, spec column.
Built as a flat EEVEE scene (emission image planes + text) so no PIL is needed."""
import os, json
import bpy

W, H = 36.0, 26.0          # canvas units; 1 unit = 100 px
SC = None
BG, FG, DIM, RED = (0.012, 0.014, 0.018), (0.92, 0.92, 0.9), (0.45, 0.47, 0.5), (0.58, 0.006, 0.027)


def _emit(name, color=None, image=None):
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:
        pass
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    em = nt.nodes.new("ShaderNodeEmission")
    nt.links.new(em.outputs[0], out.inputs[0])
    if image:
        tx = nt.nodes.new("ShaderNodeTexImage")
        tx.image = image
        nt.links.new(tx.outputs[0], em.inputs[0])
    else:
        em.inputs[0].default_value = (*color, 1)
    return m


def _plane(name, x, y, w, h, mat, z=0.0):
    me = bpy.data.meshes.new(name)
    me.from_pydata([(x, y - h, z), (x + w, y - h, z), (x + w, y, z), (x, y, z)], [], [(0, 1, 2, 3)])
    uv = me.uv_layers.new()
    for i, c in enumerate(((0, 0), (1, 0), (1, 1), (0, 1))):
        uv.data[i].uv = c
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    SC.collection.objects.link(ob)
    return ob


def _text(body, x, y, size, color, font):
    cu = bpy.data.curves.new("t", 'FONT')
    cu.body, cu.size, cu.font = body, size, font
    ob = bpy.data.objects.new("t", cu)
    ob.location = (x, y, 0.01)
    cu.materials.append(_emit("tm", color))
    SC.collection.objects.link(ob)
    return ob


def _img(path, x, y, bw, bh):
    """Fit image into box (top-left x,y; size bw x bh), centred. -> fitted (w, h)."""
    im = bpy.data.images.load(path, check_existing=True)
    iw, ih = im.size
    s = min(bw / iw, bh / ih)
    w, h = iw * s, ih * s
    _plane("img", x + (bw - w) / 2, y - (bh - h) / 2, w, h, _emit("im", image=im))
    return w, h


def _aspect(path):
    im = bpy.data.images.load(path, check_existing=True)
    return im.size[0] / im.size[1]


def make_sheet(ren_dir, L):
    here = os.path.dirname(os.path.dirname(ren_dir))
    dims = json.load(open(os.path.join(here, "_dims.json"), encoding="utf-8"))
    from .p_text import BFONT_DIR
    global SC
    sc = SC = bpy.data.scenes.new("SHEET")
    font = bpy.data.fonts.load(os.path.join(BFONT_DIR, "Noto Sans CJK Regular.woff2"), check_existing=True)
    _plane("bg", 0, 0, W, H, _emit("bg", BG), -0.01)
    _text("星泊号  XINGBO · XB-01", 0.5, -1.0, 0.72, FG, font)
    _text("《红船·星泊》 母船「红船」分离逃生舰 · v4.2 外观设计 · 主视觉 + 着陆状态 + 正交六视图", 0.52, -1.55, 0.3, DIM, font)
    _plane("rule", 0.5, -1.78, 35.0, 0.05, _emit("r", RED))
    f = lambda n: os.path.join(ren_dir, "xingbo_v4_%s.png" % n)
    # row 1: three hero frames (16:9) across the full width
    M0, GAP, UW = 0.4, 0.2, W - 0.8
    hw = (UW - 2 * GAP) / 3
    hh = hw * 9 / 16
    y = -2.0
    for i, (v, label) in enumerate((("hero_front", "3/4 前视 · 右舷 · 飞行（起落架收起）"),
                                    ("hero_rear", "3/4 后视 · 右舷（03 号右上引擎舱损毁）"),
                                    ("landed", "着陆状态 · 起落架放下 · 冰岩地表"))):
        cx = M0 + i * (hw + GAP)
        _img(f(v), cx, y, hw, hh)
        _text(label, cx + 0.05, y - hh - 0.46, 0.36, FG, font)
    y -= hh + 0.8
    # row 2: starboard / port side views, row 3: top / bottom / front / rear at one common height
    rows = [[("stbd", "右舷侧视 STARBOARD"), ("port", "左舷侧视 PORT")],
            [("top", "俯视 TOP"), ("bottom", "仰视 BOTTOM"), ("front", "正视 FRONT"), ("rear", "后视 REAR")]]
    for row in rows:
        asp = [_aspect(f(v)) for v, _ in row]
        h = (UW - GAP * (len(row) - 1)) / sum(asp)
        h = min(h, 5.6)
        tot = sum(a * h for a in asp) + GAP * (len(row) - 1)
        cx = M0 + (UW - tot) / 2
        for (v, label), a in zip(row, asp):
            _img(f(v), cx, y, a * h, h)
            _text(label, cx + 0.05, y - h - 0.46, 0.36, FG, font)
            cx += a * h + GAP
        y -= h + 0.8
    # bottom band: specification columns (readable at preview size)
    _plane("rule2", M0, y + 0.2, UW, 0.04, _emit("r2", RED))
    cols = [
        [("主要参数  SPECIFICATIONS", FG), ("全长  %.1f m（含主喷口）" % dims["length"], FG),
         ("船体长 45.0 m · 中段宽 14.0 m · 尾肩宽 15.1 m", FG), ("含引擎舱总宽  %.1f m" % dims["width"], FG),
         ("总高  %.1f m（垂尾—火种库底）" % dims["height"], FG)],
        [("布局", FG), ("乘员 6 人 · A/B/C 三层 · 层高 3.2 m", FG), ("背部驼峰与船体一体放样 · 垂尾背鳍 · 挂架整流填角", FG),
         ("推进 主喷口+辅助喷口×4 · 引擎舱×4", FG), ("起落架 4 腿多关节 · 可收放", FG)],
        [("剧情识别点", RED), ("· 03 号引擎舱：唇口缺损、壳体撕裂", DIM), ("  挂架下弯 8° · 鱼鳞片缺失约一半", DIM),
         ("· 火种库下角撕裂破口 · 结霜储存罐", DIM), ("· 母船对接环断口 · 02 号逃生舱变形", DIM)],
        [("涂装 / 坐标", FG), ("船壳白 #E8E4DA · 誓约红 #C8102E", DIM), ("+X 船首 · +Y 左舷 · +Z 上 · 米", DIM),
         ("Blender 5.2 EEVEE", DIM), ("v4.2 · 参考：StarLiner-6 造型语言", DIM)],
    ]
    cw = UW / len(cols)
    for i, col in enumerate(cols):
        yy = y - 0.3
        for k, (txt, c) in enumerate(col):
            _text(txt, M0 + i * cw, yy, 0.46 if k == 0 else 0.4, c, font)
            yy -= 0.66
    cam = bpy.data.objects.new("CAM_sheet", bpy.data.cameras.new("CAM_sheet"))
    sc.collection.objects.link(cam)
    cam.data.type, cam.data.ortho_scale = 'ORTHO', W
    cam.location = (W / 2, -H / 2, 10)
    sc.camera = cam
    sc.render.engine = 'BLENDER_EEVEE'
    sc.eevee.taa_render_samples = 16
    sc.render.resolution_x, sc.render.resolution_y = int(W * 100), int(H * 100)
    sc.render.resolution_percentage = 70
    sc.render.filter_size = 0.7
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGB'
    sc.render.image_settings.color_depth = '8'
    sc.render.image_settings.compression = 100
    sc.view_settings.view_transform = 'Standard'
    sc.render.use_compositing = False
    sc.render.filepath = os.path.join(ren_dir, "xingbo_v4_sheet.png")
    bpy.ops.render.render(write_still=True, scene=sc.name)
    print("[XB] sheet written", sc.render.filepath)
