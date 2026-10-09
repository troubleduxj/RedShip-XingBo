# -*- coding: utf-8 -*-
"""Hull lettering: XINGBO / 星泊号 / XB-01 / 源自 红船 · RED ARK + stencils (converted to mesh)."""
import os
import bpy
from mathutils import Vector, Matrix
from .core import MB, T, R, S
from .shapes import side_frame, top_frame
from . import params as P

BFONT_DIR = os.path.join(os.path.dirname(bpy.app.binary_path), "%d.%d" % bpy.app.version[:2], "datafiles", "fonts")
FONT_INFO = {}


def fonts():
    if "latin" in FONT_INFO:
        return FONT_INFO
    lat = r"C:\Windows\Fonts\bahnschrift.ttf"
    cjk = os.path.join(BFONT_DIR, "Noto Sans CJK Regular.woff2")
    try:
        FONT_INFO["latin"] = bpy.data.fonts.load(lat, check_existing=True)
        FONT_INFO["latin_src"] = lat
    except Exception:
        FONT_INFO["latin"] = bpy.data.fonts.load("<builtin>")
        FONT_INFO["latin_src"] = "Blender builtin"
    try:
        FONT_INFO["cjk"] = bpy.data.fonts.load(cjk, check_existing=True)
        FONT_INFO["cjk_src"] = cjk
    except Exception:
        FONT_INFO["cjk"] = None
        FONT_INFO["cjk_src"] = "unavailable"
    return FONT_INFO


def text_geo(body, font, size, extrude=0.006):
    """-> (verts, faces, width) of text in local XY (baseline at y=0, starts at x=0)."""
    cu = bpy.data.curves.new("_tmp_txt", 'FONT')
    cu.body, cu.font, cu.size, cu.extrude = body, font, size, extrude
    ob = bpy.data.objects.new("_tmp_txt", cu)
    bpy.context.scene.collection.objects.link(ob)
    dg = bpy.context.evaluated_depsgraph_get()
    dg.update()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    verts = [Vector(v.co) + Vector((0, 0, extrude)) for v in me.vertices]
    faces = [tuple(p.vertices) for p in me.polygons]
    w = max(v.x for v in verts) - min(v.x for v in verts) if verts else 0.0
    bpy.data.objects.remove(ob)
    bpy.data.curves.remove(cu)
    bpy.data.meshes.remove(me)
    return verts, faces, w


def put(mb, body, font, size, M, mat="M_PaintDark"):
    v, f, w = text_geo(body, font, size)
    mb.add(v, f, mat, False, M)
    return w


def geo_h(body, font, height):
    """Text geometry scaled so its glyph bbox height == height; baseline-aligned at y=0, x from 0."""
    v, f, w = text_geo(body, font, 1.0)
    y0, y1 = min(p.y for p in v), max(p.y for p in v)
    x0 = min(p.x for p in v)
    k = height / (y1 - y0)
    return [Vector(((p.x - x0) * k, (p.y - y0) * k, p.z)) for p in v], f, w * k


def build_names():
    F = fonts()
    lat, cjk = F["latin"], F["cjk"] or F["latin"]
    out = []
    for side, tag in ((-1, "stbd"), (1, "port")):
        mb = MB("DECAL_name_" + tag)
        x0 = P.NAME_X[0] if side < 0 else P.NAME_X[1]
        base = side_frame(x0, P.NAME_Z_STBD if side < 0 else P.NAME_Z, side, 0.025)
        base = base @ T(0, -0.45, 0)                 # glyph band Z ~0.05..1.0, centred near Z 0.5
        parts = [geo_h("XINGBO", lat, 0.95), geo_h("星泊号" if F["cjk"] else "XINGBO-HAO", cjk, 1.02),
                 geo_h("XB-01", lat, 0.55)]
        gap = 0.45
        total = sum(p[2] for p in parts) + gap * 2
        k = min(1.0, (P.NAME_X[1] - P.NAME_X[0]) / total)
        cx = 0.0
        for (v, f, w), dy in zip(parts, (0.0, -0.03, 0.0)):
            mb.add(v, f, "M_PaintDark", False, base @ T(cx, dy, 0) @ S(k, k, 1))
            cx += (w + gap) * k
        v, f, w = geo_h("源自 红船 · RED ARK", cjk, 0.3)
        # v4.3: on starboard the name sits at A-deck height -> the small line goes under it (roof XB-01 above)
        mb.add(v, f, "M_OathRed", False, base @ T(0.02, 1.25 if side > 0 else -0.5, 0))
        out.append(mb.build(fx=False))
    st = MB("DECAL_stencils")
    put(st, "AIRLOCK 01", lat, 0.3, side_frame(sum(P.AIRLOCK_X) / 2 + 0.95, P.AIRLOCK_Z[1] + 0.45, 1, 0.02))
    for i, x in enumerate(P.ESCAPE_X):
        put(st, "ESCAPE 0%d" % (i + 1), lat, 0.2, side_frame(x + 0.62, P.ESCAPE_Z - 1.12, 1, 0.02), "M_OathRed")
    from .shapes import fair_z
    for x, y, txt, mat in ((13.0, 3.1, "NO STEP", "M_PaintDark"), (27.2, -3.1, "NO STEP", "M_PaintDark"),
                           (14.5, 0.78, "BAY 07", "M_PaintDark"), (22.1, -0.8, "BAY 12", "M_PaintDark"),
                           (22.9, 0.62, "BAY 13", "M_PaintDark"), (P.HATCH_X - 2.3, -0.12, "HATCH A-2", "M_OathRed"),
                           (14.3, -0.45, "WALKWAY", "M_HazardY")):
        put(st, txt, lat, 0.24, top_frame(x, y, 0.03), mat)        # v4.2: follows the sloped hump roof
    v, f, w = text_geo("XB-01", lat, 1.0)                 # port shoulder: reads correctly from the port side
    st.add(v, f, "M_PaintDark", False, top_frame(20.0 + w, 5.25, 0.06) @ R(180, 'Z') @ T(0, -0.4, 0))
    put(st, "XB-01", lat, 1.0, top_frame(20.0, -4.05, 0.06) @ T(0, -0.4, 0))   # v4.3: inboard, clear of the lifted stbd name
    put(st, "火种库  SEED VAULT", cjk, 0.3, Matrix.Translation((21.6, P.VAULT_W / 2 + 0.16, -5.7)) @ R(90, 'X') @ R(180, 'Y'))
    out.append(st.build(fx=False))
    return out
