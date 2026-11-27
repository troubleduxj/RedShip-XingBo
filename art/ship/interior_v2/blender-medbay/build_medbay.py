#!/usr/bin/env python3
"""
Cinematic Cycles medbay for 《红船·星泊》, locked to the live v4.5 / D:\\Projects\\redship volume.

World (game): +X bow, +Y up, +Z starboard / corridor
Blender:      Z-up, +Y toward the corridor door, origin at floor center.

Room (world): x[17.0, 21.5]  z[-6.5, 4.9]  y[-1.4, 1.8]
  floor-center origin (19.25, -1.4, -0.8)
  local x[-2.25, 2.25]  blender y[-5.70, 5.70] but port wall pulled in to -5.62
  so the ceiling stays inside hullInner (min 6.447 at x=17, y=1.8)
Door: world x=20.5, z=4.9  -> blender (1.25, 5.70), 1.0 x 2.1 m

Registered furniture (local xz / blender xy, size world [x,y,z] = [sx, height, sy]):
  bed        (-1.55, -1.50)  [1.00, 0.70, 1.80]
  bed_aux    (-1.65,  1.20)  [1.00, 0.70, 1.50]
  cabinet    ( 1.95,  3.20)  [0.40, 2.20, 1.20]
  desk       (-1.70,  3.00)  [0.75, 0.80, 0.85]
  tea_table  ( 0.70, -3.45)  [0.50, 0.50, 0.50]  non-solid
  armchair_1 ( 0.25, -3.45)  [0.70, 1.10, 0.70]  non-solid, faces +X
  armchair_2 ( 1.05, -3.45)  [0.70, 1.10, 0.70]  non-solid, faces -X
  bookshelf  ( 0.10, -4.90)  [1.80, 2.20, 0.40]

Furniture xz must stay inside those AABBs. Height may exceed (collision is xz).
No change to door, path, chair facing, or light count. GLB uses emissives only.
"""
from __future__ import annotations

import argparse
import math
import os
import sys
from pathlib import Path

import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

ROOT = Path(__file__).resolve().parent
REF_PATH = ROOT / "ref-medbay.jpg"
BLEND_PATH = ROOT / "medbay.blend"
GLB_PATH = ROOT / "medbay.glb"

# ----- Room (meters), Blender Z-up, +Y toward door -----
X_L, X_R = -2.25, 2.25
Y_PORT = -5.62          # inside hull at the ceiling; room bound would be -5.70
Y_DOOR = 5.70
H = 3.20
WALL_T = 0.08

DOOR_CX = 1.25
DOOR_W, DOOR_H = 1.00, 2.10
DOOR_Z0 = 0.02
DOOR_CHAMFER = 0.16

# Thin recessed architectural coves, like the still — not surface tubes
COVE_X = 0.70
COVE_W = 0.07
COVE_Y0, COVE_Y1 = -5.15, 5.15
COVE_Z = H - 0.10

# Warm white ~3500 K; keep emission modest so AgX does not bleach it to cold white
WARM = (1.0, 0.72, 0.42, 1)
WARM_RGB = (1.0, 0.72, 0.42)
CYAN = (0.28, 0.82, 0.90, 1)
CYAN_RGB = (0.28, 0.82, 0.90)

COL_WALL = (0.30, 0.302, 0.308, 1)
COL_WALL_DK = (0.16, 0.162, 0.166, 1)
COL_WALL_LT = (0.46, 0.458, 0.450, 1)
COL_FRAME = (0.52, 0.515, 0.505, 1)
COL_FRAME_LT = (0.72, 0.715, 0.70, 1)
COL_GASKET = (0.07, 0.072, 0.076, 1)
COL_DOOR = (0.14, 0.142, 0.148, 1)
COL_FLOOR = (0.22, 0.222, 0.226, 1)
COL_CEIL = (0.52, 0.515, 0.505, 1)
COL_METAL = (0.62, 0.63, 0.64, 1)
COL_METAL_MID = (0.42, 0.425, 0.43, 1)
COL_METAL_DK = (0.18, 0.185, 0.19, 1)
COL_GAP = (0.02, 0.02, 0.022, 1)
COL_WHITE = (0.88, 0.875, 0.86, 1)
COL_MATTRESS = (0.91, 0.91, 0.90, 1)
COL_CHAIR = (0.40, 0.392, 0.380, 1)
COL_SEAT = (0.34, 0.332, 0.322, 1)
COL_LINE = (0.78, 0.78, 0.76, 1)

BOOK_COLORS = [
    (0.30, 0.10, 0.10, 1),
    (0.14, 0.18, 0.30, 1),
    (0.44, 0.33, 0.20, 1),
    (0.22, 0.28, 0.17, 1),
    (0.58, 0.54, 0.44, 1),
    (0.10, 0.10, 0.11, 1),
    (0.36, 0.18, 0.12, 1),
    (0.18, 0.28, 0.30, 1),
    (0.25, 0.16, 0.28, 1),
    (0.48, 0.42, 0.28, 1),
]

# Registered furniture in blender XY (center) + size (sx, sy_depth, sz_height)
FURN = {
    "bed":       dict(c=(-1.55, -1.50), s=(1.00, 1.80, 0.70)),
    "bed_aux":   dict(c=(-1.65,  1.20), s=(1.00, 1.50, 0.70)),
    "cabinet":   dict(c=( 1.95,  3.20), s=(0.40, 1.20, 2.20)),
    "desk":      dict(c=(-1.70,  3.00), s=(0.75, 0.85, 0.80)),
    "tea_table": dict(c=( 0.70, -3.45), s=(0.50, 0.50, 0.50), solid=False),
    "armchair_1":dict(c=( 0.25, -3.45), s=(0.70, 0.70, 1.10), solid=False, face=1.0),
    "armchair_2":dict(c=( 1.05, -3.45), s=(0.70, 0.70, 1.10), solid=False, face=-1.0),
    "bookshelf": dict(c=( 0.10, -4.90), s=(1.80, 0.40, 2.20)),
}

MATS = {}


def parse_args():
    raw = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--preview", action="store_true")
    p.add_argument("--final", action="store_true")
    p.add_argument("--build-only", action="store_true")
    p.add_argument("--render-only", action="store_true")
    p.add_argument("--hero-only", action="store_true")
    p.add_argument("--shots", type=str, default="", help="comma list: hero,beds,nurse,counsel,door")
    p.add_argument("--samples", type=int, default=0)
    p.add_argument("--res-x", type=int, default=0)
    p.add_argument("--res-y", type=int, default=0)
    p.add_argument("--export-glb", action="store_true")
    return p.parse_args(raw)


def reset_scene():
    bpy.ops.wm.read_homefile(use_empty=True)
    sc = bpy.context.scene
    sc.unit_settings.system = "METRIC"
    sc.unit_settings.scale_length = 1.0
    sc.render.engine = "CYCLES"
    sc.render.resolution_x = 1920
    sc.render.resolution_y = 1280
    sc.render.resolution_percentage = 100
    sc.render.film_transparent = False
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGB"
    sc.render.image_settings.color_depth = "8"
    sc.render.image_settings.compression = 15
    sc.view_settings.view_transform = "AgX"
    sc.view_settings.look = "None"
    sc.view_settings.exposure = 0.42
    sc.view_settings.gamma = 1.0
    sc.cycles.device = "CPU"
    sc.cycles.samples = 128
    sc.cycles.adaptive_min_samples = 32
    sc.cycles.use_adaptive_sampling = True
    sc.cycles.adaptive_threshold = 0.01
    sc.cycles.use_denoising = True
    sc.cycles.denoiser = "OPENIMAGEDENOISE"
    sc.cycles.denoising_use_gpu = False
    sc.cycles.max_bounces = 8
    sc.cycles.diffuse_bounces = 4
    sc.cycles.glossy_bounces = 4
    sc.cycles.transmission_bounces = 4
    sc.cycles.transparent_max_bounces = 4
    sc.cycles.volume_bounces = 0
    sc.cycles.caustics_reflective = False
    sc.cycles.caustics_refractive = False
    sc.cycles.use_fast_gi = False
    sc.cycles.preview_samples = 16
    sc.render.threads_mode = "AUTO"
    # World
    world = bpy.data.worlds.new("World")
    sc.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Color"].default_value = (0.012, 0.013, 0.016, 1)
    bg.inputs["Strength"].default_value = 0.22
    out = nt.nodes.new("ShaderNodeOutputWorld")
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])


def collection(name, parent=None):
    c = bpy.data.collections.get(name)
    if c is None:
        c = bpy.data.collections.new(name)
    parent = parent or bpy.context.scene.collection
    if c.name not in parent.children:
        try:
            parent.children.link(c)
        except RuntimeError:
            pass
    return c


def link(obj, col):
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    col.objects.link(obj)
    return obj


def shade_smooth(obj, angle=40.0):
    mesh = obj.data
    if not getattr(mesh, "polygons", None):
        return
    n = len(mesh.polygons)
    if n:
        mesh.polygons.foreach_set("use_smooth", [True] * n)
    try:
        bpy.context.view_layer.objects.active = obj
        obj.select_set(True)
        bpy.ops.object.shade_smooth_by_angle(angle=math.radians(angle), ignore_sharpness=False)
        obj.select_set(False)
    except Exception:
        pass


def apply_mods(obj):
    bpy.context.view_layer.objects.active = obj
    for m in list(obj.modifiers):
        try:
            bpy.ops.object.modifier_apply(modifier=m.name)
        except Exception:
            pass


def add_bevel_mod(obj, width=0.003, segments=3, angle=40, apply=True):
    m = obj.modifiers.new("Bevel", "BEVEL")
    m.width = width
    m.segments = segments
    m.limit_method = "ANGLE"
    m.angle_limit = math.radians(angle)
    m.miter_outer = "MITER_ARC"
    m.harden_normals = True
    if apply:
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=m.name)
    return m


def origin_geometry(obj):
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    try:
        bpy.ops.object.origin_set(type="ORIGIN_GEOMETRY", center="MEDIAN")
    except Exception:
        pass
    obj.select_set(False)


# ---------------------------------------------------------------------------
# Mesh builders
# ---------------------------------------------------------------------------
def _bm_bevel(bm, offset, segments=3):
    if offset <= 0:
        return
    edges = [e for e in bm.edges if e.is_valid]
    if not edges:
        return
    try:
        bmesh.ops.bevel(
            bm,
            geom=edges,
            offset=offset,
            offset_type="OFFSET",
            segments=max(1, segments),
            profile=0.5,
            affect="EDGES",
            clamp_overlap=True,
        )
    except Exception:
        try:
            bmesh.ops.bevel(bm, geom=edges, offset=offset, segments=segments, profile=0.5)
        except Exception:
            pass


def add_box(name, bnds, mat=None, bevel=0.0, bev_seg=3, smooth=True, col=None):
    xmin, xmax, ymin, ymax, zmin, zmax = bnds
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    (col or bpy.context.scene.collection).objects.link(obj)
    bm = bmesh.new()
    sx, sy, sz = xmax - xmin, ymax - ymin, zmax - zmin
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co.x = xmin + (v.co.x + 0.5) * sx
        v.co.y = ymin + (v.co.y + 0.5) * sy
        v.co.z = zmin + (v.co.z + 0.5) * sz
    if bevel > 0:
        _bm_bevel(bm, bevel, bev_seg)
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    if mat is not None:
        obj.data.materials.append(mat)
    if smooth:
        shade_smooth(obj)
    return obj


def rounded_rect_pts(w, h, r, seg=12, cx=0.0, cy=0.0):
    r = max(0.0, min(r, w * 0.5 - 1e-5, h * 0.5 - 1e-5))
    pts = []
    corners = (
        (cx + w / 2 - r, cy + h / 2 - r, 0.0, 90.0),
        (cx - w / 2 + r, cy + h / 2 - r, 90.0, 180.0),
        (cx - w / 2 + r, cy - h / 2 + r, 180.0, 270.0),
        (cx + w / 2 - r, cy - h / 2 + r, 270.0, 360.0),
    )
    for ox, oy, a0, a1 in corners:
        for i in range(seg):
            a = math.radians(a0 + (a1 - a0) * (i / seg))
            pts.append((ox + r * math.cos(a), oy + r * math.sin(a)))
    return pts


def chamfered_rect_pts(w, h, c, cx=0.0, cy=0.0):
    c = max(0.0, min(c, w * 0.5 - 1e-4, h * 0.5 - 1e-4))
    hw, hh = w / 2, h / 2
    return [
        (cx + hw, cy + hh - c),
        (cx + hw - c, cy + hh),
        (cx - hw + c, cy + hh),
        (cx - hw, cy + hh - c),
        (cx - hw, cy - hh + c),
        (cx - hw + c, cy - hh),
        (cx + hw - c, cy - hh),
        (cx + hw, cy - hh + c),
    ]


def _xform_pts(pts2d, plane, center, depth_sign=1.0):
    """Map 2D (u,v) points onto a plane; return 3D front verts.
    plane='X' means the face is YZ (normal +X or -X). center is the FRONT face center.
    """
    cx, cy, cz = center
    out = []
    if plane == "X":
        for u, v in pts2d:
            out.append((cx, cy + u, cz + v))
    elif plane == "-X":
        for u, v in pts2d:
            out.append((cx, cy - u, cz + v))
    elif plane == "Y":
        for u, v in pts2d:
            out.append((cx + u, cy, cz + v))
    elif plane == "-Y":
        for u, v in pts2d:
            out.append((cx - u, cy, cz + v))
    elif plane == "Z":
        for u, v in pts2d:
            out.append((cx + u, cy + v, cz))
    else:
        for u, v in pts2d:
            out.append((cx + u, cy + v, cz))
    return out


def _normal(plane):
    return {
        "X": Vector((1, 0, 0)),
        "-X": Vector((-1, 0, 0)),
        "Y": Vector((0, 1, 0)),
        "-Y": Vector((0, -1, 0)),
        "Z": Vector((0, 0, 1)),
        "-Z": Vector((0, 0, -1)),
    }[plane]


def add_prism(name, pts2d, depth, plane, front_center, mat=None, bevel=0.0, bev_seg=3, smooth=True, col=None):
    """Solid prism: 2D loop extruded along -normal (into the object) by `depth`."""
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    (col or bpy.context.scene.collection).objects.link(obj)
    n = _normal(plane)
    front = _xform_pts(pts2d, plane, front_center)
    bm = bmesh.new()
    vf = [bm.verts.new(Vector(p)) for p in front]
    bm.faces.new(vf)
    # Extrude backward (into wall / along -normal)
    ret = bmesh.ops.extrude_face_region(bm, geom=list(bm.faces))
    ev = [g for g in ret["geom"] if isinstance(g, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, verts=ev, vec=-n * depth)
    # Also keep a back face (extrude_face_region already creates the sides; the original face stays)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    if bevel > 0:
        _bm_bevel(bm, bevel, bev_seg)
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    if mat is not None:
        obj.data.materials.append(mat)
    if smooth:
        shade_smooth(obj)
    return obj


def add_tri_slab(name, pts_xz, y0, y1, mat=None, col=None):
    """Solid triangular (or n-gon) prism in world space. pts_xz are (x, z) on the front, extruded in Y."""
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    (col or bpy.context.scene.collection).objects.link(obj)
    bm = bmesh.new()
    va = [bm.verts.new((x, y0, z)) for (x, z) in pts_xz]
    vb = [bm.verts.new((x, y1, z)) for (x, z) in pts_xz]
    bm.faces.new(va if y1 > y0 else list(reversed(va)))
    bm.faces.new(list(reversed(vb)) if y1 > y0 else vb)
    n = len(pts_xz)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new([va[i], va[j], vb[j], vb[i]])
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    if mat is not None:
        obj.data.materials.append(mat)
    shade_smooth(obj, 50)
    return obj


def add_frame(name, outer_pts, inner_pts, depth, plane, front_center, mat=None, bevel=0.002, bev_seg=3, smooth=True, col=None):
    """Ribbon frame (outer-inner) extruded along -normal by depth."""
    assert len(outer_pts) == len(inner_pts)
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    (col or bpy.context.scene.collection).objects.link(obj)
    n = _normal(plane)
    o3 = _xform_pts(outer_pts, plane, front_center)
    i3 = _xform_pts(inner_pts, plane, front_center)
    bm = bmesh.new()
    vo = [bm.verts.new(Vector(p)) for p in o3]
    vi = [bm.verts.new(Vector(p)) for p in i3]
    npts = len(vo)
    for i in range(npts):
        j = (i + 1) % npts
        bm.faces.new([vo[i], vo[j], vi[j], vi[i]])
    ret = bmesh.ops.extrude_face_region(bm, geom=list(bm.faces))
    ev = [g for g in ret["geom"] if isinstance(g, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, verts=ev, vec=-n * depth)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    if bevel > 0:
        _bm_bevel(bm, bevel, bev_seg)
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    if mat is not None:
        obj.data.materials.append(mat)
    if smooth:
        shade_smooth(obj)
    return obj


def add_panel_with_holes(name, outline, holes, depth, plane, front_center, mat=None, bevel=0.002, bev_seg=3, col=None):
    """Planar panel (outline with holes) extruded along -normal. Uses a curve fill."""
    curve_data = bpy.data.curves.new(name + "_crv", "CURVE")
    curve_data.dimensions = "2D"
    curve_data.fill_mode = "BOTH"
    curve_data.extrude = depth * 0.5
    curve_data.resolution_u = 8

    def add_spline(pts):
        sp = curve_data.splines.new("POLY")
        sp.use_cyclic_u = True
        sp.points.add(len(pts) - 1)
        for i, (u, v) in enumerate(pts):
            sp.points[i].co = (u, v, 0.0, 1.0)

    add_spline(outline)
    for h in holes:
        add_spline(h)

    tmp = bpy.data.objects.new(name + "_crv", curve_data)
    bpy.context.scene.collection.objects.link(tmp)
    # Convert
    deps = bpy.context.evaluated_depsgraph_get()
    ev = tmp.evaluated_get(deps)
    mesh = bpy.data.meshes.new_from_object(ev, depsgraph=deps)
    obj = bpy.data.objects.new(name, mesh)
    (col or bpy.context.scene.collection).objects.link(obj)
    bpy.data.objects.remove(tmp, do_unlink=True)
    if curve_data.users == 0:
        bpy.data.curves.remove(curve_data)

    # Curve was built in XY, extruded along Z (both ways). Map to the target plane.
    # Current: X=u, Y=v, Z=+/-depth/2. Front should be at front_center, extruded along -normal.
    # We'll rotate/translate so that +Z (curve normal) maps to the plane normal,
    # then shift so the "front" (+normal side) sits at front_center.
    if plane in ("X", "-X"):
        # Map (u,v,z) -> (z, u, v) then flip if needed
        rot = Euler((math.pi / 2, 0, math.pi / 2)).to_matrix().to_4x4()
        # (x,y,z)=(u,v,w) --R--> let's do it manually for clarity
        for vert in obj.data.vertices:
            u, v, w = vert.co.x, vert.co.y, vert.co.z
            # want: along plane X, u -> +Y, v -> +Z, w (curve +Z, the "front") -> +X
            vert.co = Vector((w, u, v))
    elif plane in ("Y", "-Y"):
        for vert in obj.data.vertices:
            u, v, w = vert.co.x, vert.co.y, vert.co.z
            # u -> +X, v -> +Z, w -> +Y
            vert.co = Vector((u, w, v))
    obj.data.update()

    # Center the slab: currently front is at +depth/2 along normal (if plane is +X/+Y)
    n = _normal(plane if plane in ("X", "Y", "Z") else plane)
    # After mapping, +w went to +X for plane X, +Y for plane Y. For "-X"/"-Y" we need to flip.
    if plane.startswith("-"):
        # Mirror along the axis and we'll place front at center
        axis = plane[1]
        for vert in obj.data.vertices:
            if axis == "X":
                vert.co.x *= -1
            elif axis == "Y":
                vert.co.y *= -1
            else:
                vert.co.z *= -1
        obj.data.update()
        n = _normal(plane)

    # Shift so the front face lands at front_center.
    # After mapping, front verts have the largest dot with n, around +depth/2 from object origin 0.
    front = Vector(front_center)
    # Move object origin's mapped 0 to front_center - n*(depth/2)
    obj.location = front - n * (depth * 0.5)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    obj.select_set(False)

    if mat is not None:
        obj.data.materials.append(mat)
    if bevel > 0:
        add_bevel_mod(obj, width=bevel, segments=bev_seg, apply=True)
    shade_smooth(obj)
    return obj


def add_cylinder(name, radius, depth, loc, axis="Z", mat=None, seg=24, bevel=0.0, col=None):
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    (col or bpy.context.scene.collection).objects.link(obj)
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=seg,
        radius1=radius,
        radius2=radius,
        depth=depth,
    )
    if axis == "X":
        bmesh.ops.rotate(bm, verts=list(bm.verts), cent=(0, 0, 0), matrix=Matrix.Rotation(math.pi / 2, 3, "Y"))
    elif axis == "Y":
        bmesh.ops.rotate(bm, verts=list(bm.verts), cent=(0, 0, 0), matrix=Matrix.Rotation(math.pi / 2, 3, "X"))
    if bevel > 0:
        _bm_bevel(bm, bevel, 3)
    bm.to_mesh(mesh)
    bm.free()
    obj.location = loc
    if mat is not None:
        obj.data.materials.append(mat)
    shade_smooth(obj, 50)
    return obj


def add_sphere(name, radius, loc, mat=None, seg=16, col=None):
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    (col or bpy.context.scene.collection).objects.link(obj)
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=seg // 2 + 2, radius=radius)
    bm.to_mesh(mesh)
    bm.free()
    obj.location = loc
    if mat is not None:
        obj.data.materials.append(mat)
    shade_smooth(obj, 60)
    return obj


def look_at(obj, target, up=(0, 0, 1)):
    loc = Vector(obj.location)
    tgt = Vector(target)
    direction = tgt - loc
    if direction.length < 1e-6:
        return
    obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()


# ---------------------------------------------------------------------------
# Materials
# ---------------------------------------------------------------------------
MATS = {}


def _bsdf(name):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (500, 0)
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (0, 0)
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat, nt, bsdf


def _set(bsdf, color, rough=0.5, metal=0.0, coat=0.0, coat_rough=0.2, sheen=0.0, ior=1.45, emission=None, em_str=0.0):
    if len(color) == 3:
        color = (*color, 1.0)
    bsdf.inputs["Base Color"].default_value = color
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    bsdf.inputs["IOR"].default_value = ior
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
        bsdf.inputs["Coat Roughness"].default_value = coat_rough
    if "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = sheen
        if sheen and "Sheen Roughness" in bsdf.inputs:
            bsdf.inputs["Sheen Roughness"].default_value = 0.4
            if "Sheen Tint" in bsdf.inputs:
                bsdf.inputs["Sheen Tint"].default_value = (0.9, 0.88, 0.85, 1)
    if emission is not None and "Emission Color" in bsdf.inputs:
        em = emission if len(emission) == 4 else (*emission, 1)
        bsdf.inputs["Emission Color"].default_value = em
        bsdf.inputs["Emission Strength"].default_value = em_str


def _color_noise(nt, bsdf, c1, c2, scale=40.0, detail=5.0, amount=0.5):
    tex = nt.nodes.new("ShaderNodeTexCoord")
    tex.location = (-800, 0)
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.location = (-600, 0)
    noise.inputs["Scale"].default_value = scale
    noise.inputs["Detail"].default_value = detail
    noise.inputs["Roughness"].default_value = 0.55
    noise.inputs["Distortion"].default_value = 0.2
    nt.links.new(tex.outputs["Object"], noise.inputs["Vector"])
    mix = nt.nodes.new("ShaderNodeMix")
    mix.location = (-300, 0)
    mix.data_type = "RGBA"
    mix.clamp_factor = True
    mix.inputs["Factor"].default_value = amount
    mix.inputs["A"].default_value = c1 if len(c1) == 4 else (*c1, 1)
    mix.inputs["B"].default_value = c2 if len(c2) == 4 else (*c2, 1)
    nt.links.new(noise.outputs["Fac"], mix.inputs["Factor"])
    # Blender 4.x Mix RGB output
    out_name = "Result" if "Result" in mix.outputs else "Color"
    nt.links.new(mix.outputs[out_name], bsdf.inputs["Base Color"])
    return noise


def _fine_bump(nt, bsdf, scale=80.0, strength=0.03):
    tex = nt.nodes.new("ShaderNodeTexCoord")
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = scale
    noise.inputs["Detail"].default_value = 8
    noise.inputs["Roughness"].default_value = 0.65
    nt.links.new(tex.outputs["Object"], noise.inputs["Vector"])
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = strength
    bump.inputs["Distance"].default_value = 0.01
    nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])



def build_materials():
    MATS.clear()

    m, nt, b = _bsdf("Wall")
    _set(b, COL_WALL, rough=0.48, coat=0.04, coat_rough=0.35)
    _color_noise(nt, b, COL_WALL, (0.29, 0.292, 0.298, 1), scale=28, amount=0.45)
    _fine_bump(nt, b, scale=90, strength=0.025)
    MATS["wall"] = m

    m, nt, b = _bsdf("WallDark")
    _set(b, COL_WALL_DK, rough=0.46)
    _color_noise(nt, b, COL_WALL_DK, (0.18, 0.182, 0.186, 1), scale=24, amount=0.4)
    MATS["wall_dk"] = m

    m, nt, b = _bsdf("WallLight")
    _set(b, COL_WALL_LT, rough=0.50, coat=0.03, coat_rough=0.4)
    MATS["wall_lt"] = m

    m, nt, b = _bsdf("Floor")
    _set(b, COL_FLOOR, rough=0.42, coat=0.06, coat_rough=0.28)
    _color_noise(nt, b, COL_FLOOR, (0.19, 0.191, 0.194, 1), scale=14, amount=0.3)
    _fine_bump(nt, b, scale=40, strength=0.015)
    MATS["floor"] = m

    m, nt, b = _bsdf("Ceiling")
    _set(b, COL_CEIL, rough=0.55)
    MATS["ceil"] = m

    m, nt, b = _bsdf("Frame")
    _set(b, COL_FRAME_LT, rough=0.38, coat=0.06, coat_rough=0.3)
    _color_noise(nt, b, COL_FRAME_LT, (0.66, 0.655, 0.64, 1), scale=35, amount=0.35)
    MATS["frame"] = m

    m, nt, b = _bsdf("Gasket")
    _set(b, COL_GASKET, rough=0.55)
    MATS["gasket"] = m

    m, nt, b = _bsdf("Door")
    _set(b, COL_DOOR, rough=0.40, coat=0.05, coat_rough=0.28)
    _color_noise(nt, b, COL_DOOR, (0.175, 0.178, 0.184, 1), scale=22, amount=0.35)
    MATS["door"] = m

    m, nt, b = _bsdf("Metal")
    _set(b, COL_METAL, rough=0.18, metal=1.0)
    MATS["metal"] = m

    m, nt, b = _bsdf("MetalMid")
    _set(b, COL_METAL_MID, rough=0.32, metal=0.85)
    MATS["metal_mid"] = m

    m, nt, b = _bsdf("MetalBrushed")
    _set(b, (0.55, 0.56, 0.57, 1), rough=0.32, metal=1.0)
    MATS["metal_brushed"] = m

    m, nt, b = _bsdf("MetalDark")
    _set(b, COL_METAL_DK, rough=0.40, metal=0.7)
    MATS["metal_dk"] = m

    m, nt, b = _bsdf("Gap")
    _set(b, COL_GAP, rough=0.8)
    MATS["gap"] = m

    m, nt, b = _bsdf("WhiteSoft")
    _set(b, COL_WHITE, rough=0.70, coat=0.04, coat_rough=0.4)
    MATS["white"] = m

    m, nt, b = _bsdf("Line")
    _set(b, COL_LINE, rough=0.55, coat=0.08, coat_rough=0.3)
    MATS["line"] = m

    m, nt, b = _bsdf("Mattress")
    _set(b, COL_MATTRESS, rough=0.86, sheen=0.7)
    _fine_bump(nt, b, scale=50, strength=0.04)
    MATS["mattress"] = m

    m, nt, b = _bsdf("Pillow")
    _set(b, (0.92, 0.915, 0.90, 1), rough=0.84, sheen=0.85)
    MATS["pillow"] = m

    m, nt, b = _bsdf("Chair")
    _set(b, COL_CHAIR, rough=0.82, sheen=0.3)
    MATS["chair"] = m

    m, nt, b = _bsdf("Seat")
    _set(b, COL_SEAT, rough=0.84)
    MATS["seat"] = m

    m, nt, b = _bsdf("Panel")
    _set(b, (0.16, 0.165, 0.17, 1), rough=0.55, coat=0.04, coat_rough=0.3)
    MATS["panel"] = m

    m, nt, b = _bsdf("GlassDark")
    _set(b, (0.02, 0.022, 0.025, 1), rough=0.08, metal=0.0, coat=0.4, coat_rough=0.05)
    if "Transmission Weight" in b.inputs:
        b.inputs["Transmission Weight"].default_value = 0.12
    b.inputs["Alpha"].default_value = 0.95
    m.blend_method = "OPAQUE"
    MATS["glass"] = m

    m, nt, b = _bsdf("Screen")
    _set(b, (0.03, 0.045, 0.055, 1), rough=0.22, emission=(0.10, 0.22, 0.28, 1), em_str=0.55)
    MATS["screen"] = m

    m, nt, b = _bsdf("ScreenDim")
    _set(b, (0.04, 0.045, 0.05, 1), rough=0.30, emission=(0.10, 0.14, 0.16, 1), em_str=0.22)
    MATS["screen_dim"] = m

    m, nt, b = _bsdf("ScreenUI")
    _set(b, (0.05, 0.12, 0.14, 1), rough=0.18, emission=(0.20, 0.55, 0.65, 1), em_str=1.4)
    MATS["screen_ui"] = m

    m, nt, b = _bsdf("Drawer")
    _set(b, (0.48, 0.478, 0.470, 1), rough=0.52, metal=0.0, coat=0.06, coat_rough=0.35)
    MATS["drawer"] = m

    m, nt, b = _bsdf("Paint")
    _set(b, (0.58, 0.575, 0.565, 1), rough=0.48, metal=0.0, coat=0.05, coat_rough=0.3)
    MATS["paint"] = m

    m, nt, b = _bsdf("EmitCove")
    _set(b, (1, 1, 1, 1), rough=1.0, emission=WARM, em_str=0.85)
    MATS["emit_cove"] = m

    m, nt, b = _bsdf("EmitSoft")
    _set(b, (1, 1, 1, 1), rough=1.0, emission=WARM, em_str=0.55)
    MATS["emit_soft"] = m

    m, nt, b = _bsdf("EmitCyan")
    _set(b, CYAN, rough=0.3, emission=CYAN, em_str=2.4)
    MATS["emit_cyan"] = m

    m, nt, b = _bsdf("EmitCyanSoft")
    _set(b, CYAN, rough=0.4, emission=CYAN, em_str=1.15)
    MATS["emit_cyan_soft"] = m

    m, nt, b = _bsdf("EmitAmber")
    _set(b, (1, 0.35, 0.08, 1), rough=0.3, emission=(1.0, 0.35, 0.08, 1), em_str=16.0)
    MATS["emit_amber"] = m

    m, nt, b = _bsdf("EmitRed")
    _set(b, (0.8, 0.05, 0.05, 1), rough=0.3, emission=(0.9, 0.08, 0.06, 1), em_str=12.0)
    MATS["emit_red"] = m

    m, nt, b = _bsdf("Ceramic")
    _set(b, (0.82, 0.82, 0.80, 1), rough=0.28, coat=0.16, coat_rough=0.1)
    MATS["ceramic"] = m

    m, nt, b = _bsdf("Fabric")
    _set(b, COL_CHAIR, rough=0.88, sheen=0.55)
    _fine_bump(nt, b, scale=70, strength=0.04)
    MATS["fabric"] = m

    m, nt, b = _bsdf("Frost")
    _set(b, (0.55, 0.58, 0.60, 1), rough=0.35, coat=0.12, coat_rough=0.2)
    if "Transmission Weight" in b.inputs:
        b.inputs["Transmission Weight"].default_value = 0.55
    b.inputs["Alpha"].default_value = 0.55
    try:
        m.blend_method = "HASHED"
    except Exception:
        m.blend_method = "BLEND"
    MATS["frost"] = m

    for i, col in enumerate(BOOK_COLORS):
        m, nt, b = _bsdf(f"Book{i}")
        _set(b, col, rough=0.62, coat=0.04, coat_rough=0.4)
        MATS[f"book_{i}"] = m

    return MATS


def _aabb(name):
    f = FURN[name]
    cx, cy = f["c"]
    sx, sy, sz = f["s"]
    return cx, cy, sx, sy, sz


def _in_aabb_box(name, pad=0.0):
    """Return (x0,x1,y0,y1) of the registered xz AABB, optional inward pad."""
    cx, cy, sx, sy, sz = _aabb(name)
    return (cx - sx / 2 + pad, cx + sx / 2 - pad, cy - sy / 2 + pad, cy + sy / 2 - pad)


# ---------------------------------------------------------------------------
# Room shell
# ---------------------------------------------------------------------------
def build_room(cols):
    c = cols["room"]
    # Floor
    add_box("Floor", (X_L - 0.02, X_R + 0.02, Y_PORT - 0.02, Y_DOOR + 0.02, -0.06, 0.0),
            mat=MATS["floor"], col=c)
    # Ceiling
    add_box("Ceiling", (X_L - 0.02, X_R + 0.02, Y_PORT - 0.02, Y_DOOR + 0.02, H, H + 0.08),
            mat=MATS["ceil"], col=c)
    # Recessed ceiling tray, split into three slabs so the two cove slots stay open
    slot = COVE_W / 2 + 0.025
    tray_z0, tray_z1 = H - 0.10, H + 0.01
    add_box("CeilingTray_C",
            (-COVE_X + slot, COVE_X - slot, Y_PORT + 0.35, Y_DOOR - 0.35, tray_z0, tray_z1),
            mat=MATS["ceil"], bevel=0.01, col=c)
    add_box("CeilingTray_L",
            (X_L + 0.28, -COVE_X - slot, Y_PORT + 0.35, Y_DOOR - 0.35, tray_z0, tray_z1),
            mat=MATS["ceil"], bevel=0.01, col=c)
    add_box("CeilingTray_R",
            (COVE_X + slot, X_R - 0.28, Y_PORT + 0.35, Y_DOOR - 0.35, tray_z0, tray_z1),
            mat=MATS["ceil"], bevel=0.01, col=c)
    add_box("CeilingTray_N",
            (X_L + 0.28, X_R - 0.28, COVE_Y1, Y_DOOR - 0.35, tray_z0, tray_z1),
            mat=MATS["ceil"], bevel=0.008, col=c)
    add_box("CeilingTray_S",
            (X_L + 0.28, X_R - 0.28, Y_PORT + 0.35, COVE_Y0, tray_z0, tray_z1),
            mat=MATS["ceil"], bevel=0.008, col=c)

    # Stern wall (low X) and bow wall (high X)
    add_box("WallStern", (X_L - WALL_T, X_L, Y_PORT - 0.02, Y_DOOR + 0.02, 0.0, H),
            mat=MATS["wall"], col=c)
    add_box("WallBow", (X_R, X_R + WALL_T, Y_PORT - 0.02, Y_DOOR + 0.02, 0.0, H),
            mat=MATS["wall"], col=c)
    # Port wall (far, -Y) — kept inside hull
    add_box("WallPort", (X_L - 0.02, X_R + 0.02, Y_PORT - WALL_T, Y_PORT, 0.0, H),
            mat=MATS["wall"], col=c)
    # Corridor wall (+Y), with a door opening cut later via two sides + lintel
    x0, x1 = DOOR_CX - DOOR_W / 2, DOOR_CX + DOOR_W / 2
    add_box("WallDoorL", (X_L - 0.02, x0, Y_DOOR, Y_DOOR + WALL_T, 0.0, H),
            mat=MATS["wall"], col=c)
    add_box("WallDoorR", (x1, X_R + 0.02, Y_DOOR, Y_DOOR + WALL_T, 0.0, H),
            mat=MATS["wall"], col=c)
    add_box("WallDoorLint", (x0, x1, Y_DOOR, Y_DOOR + WALL_T, DOOR_H, H),
            mat=MATS["wall"], col=c)
    add_box("WallDoorSill", (x0, x1, Y_DOOR, Y_DOOR + WALL_T, 0.0, DOOR_Z0),
            mat=MATS["wall_dk"], col=c)

    # Vertical panel ribs along stern and bow walls
    for y in (-4.4, -2.6, -0.8, 1.0, 2.8, 4.4):
        add_box(f"RibStern_{y}", (X_L, X_L + 0.03, y - 0.04, y + 0.04, 0.08, H - 0.18),
                mat=MATS["frame"], bevel=0.004, col=c)
        add_box(f"RibBow_{y}", (X_R - 0.03, X_R, y - 0.04, y + 0.04, 0.08, H - 0.18),
                mat=MATS["frame"], bevel=0.004, col=c)

    # Soft baseboard / crown
    add_box("BaseStern", (X_L, X_L + 0.04, Y_PORT + 0.02, Y_DOOR - 0.02, 0.0, 0.08), mat=MATS["wall_dk"], col=c)
    add_box("BaseBow", (X_R - 0.04, X_R, Y_PORT + 0.02, Y_DOOR - 0.02, 0.0, 0.08), mat=MATS["wall_dk"], col=c)
    add_box("CrownStern", (X_L, X_L + 0.05, Y_PORT + 0.02, Y_DOOR - 0.02, H - 0.22, H), mat=MATS["wall_dk"], col=c)
    add_box("CrownBow", (X_R - 0.05, X_R, Y_PORT + 0.02, Y_DOOR - 0.02, H - 0.22, H), mat=MATS["wall_dk"], col=c)

    # Medical wall dressing (shallow, does not invade PATH or furniture AABBs)
    build_wall_dressing(c)

    # Floor aisle marks (two long lines) and bay rectangles — visual only, 1.4 cm tall
    add_box("AisleLineL", (-0.74, -0.71, Y_PORT + 0.3, Y_DOOR - 0.35, 0.0, 0.012), mat=MATS["line"], col=c)
    add_box("AisleLineR", (0.71, 0.74, Y_PORT + 0.3, Y_DOOR - 0.35, 0.0, 0.012), mat=MATS["line"], col=c)
    # Cross tick near the door
    add_box("AisleTick", (-0.74, 0.74, 4.35, 4.38, 0.0, 0.012), mat=MATS["line"], col=c)

    # Overhead pipes along the ceiling, offset from coves
    for i, x in enumerate((-1.15, 1.15)):
        add_cylinder(f"Pipe_{i}", 0.045, (COVE_Y1 - COVE_Y0), (x, (COVE_Y0 + COVE_Y1) / 2, H - 0.14),
                     axis="Y", mat=MATS["metal_brushed"], seg=16, col=c)
        for k, y in enumerate((-3.6, -0.4, 2.8)):
            add_box(f"PipeBrk_{i}_{k}", (x - 0.06, x + 0.06, y - 0.03, y + 0.03, H - 0.22, H - 0.05),
                    mat=MATS["metal_dk"], bevel=0.003, col=c)



def _equip_cluster(prefix, face_x, toward, y0, y1, z0, z1, col, seed=0):
    """Shallow mid-gray locker bank + a compact instrument tile. No dark cave."""
    d = 0.032
    x_lo, x_hi = (min(face_x, face_x + toward * d), max(face_x, face_x + toward * d))
    mid = (y0 + y1) / 2
    zh = (z0 + z1) / 2
    # Face-side handle x: just proud of the locker
    if toward > 0:
        hx0, hx1 = x_hi, x_hi + 0.006
        sx0, sx1 = face_x + 0.016, face_x + 0.028
    else:
        hx0, hx1 = x_lo - 0.006, x_lo
        sx0, sx1 = face_x - 0.028, face_x - 0.016
    add_box(f"{prefix}_DoorA", (x_lo, x_hi, y0 + 0.02, mid - 0.012, z0, z1),
            mat=MATS["paint"], bevel=0.004, col=col)
    add_box(f"{prefix}_DoorB", (x_lo, x_hi, mid + 0.012, y1 - 0.02, z0, z1),
            mat=MATS["paint"], bevel=0.004, col=col)
    add_box(f"{prefix}_Seam", (x_lo, x_hi, mid - 0.008, mid + 0.008, z0 + 0.04, z1 - 0.04),
            mat=MATS["gap"], col=col)
    add_box(f"{prefix}_HndA", (hx0, hx1, mid - 0.22, mid - 0.10, zh - 0.01, zh + 0.01),
            mat=MATS["metal"], col=col)
    add_box(f"{prefix}_HndB", (hx0, hx1, mid + 0.10, mid + 0.22, zh - 0.01, zh + 0.01),
            mat=MATS["metal"], col=col)
    # Compact instrument tile on the upper inner door, not a full-height black panel
    ty0 = mid + 0.04
    ty1 = mid + 0.28
    tz0 = z1 - 0.55
    tz1 = z1 - 0.16
    add_box(f"{prefix}_Tile", (min(sx0, sx1) - 0.002, max(sx0, sx1), ty0, ty1, tz0, tz1),
            mat=MATS["panel"], bevel=0.002, col=col)
    add_box(f"{prefix}_Scr", (min(sx0, sx1), max(sx0, sx1), ty0 + 0.03, ty1 - 0.03, tz0 + 0.08, tz1 - 0.06),
            mat=MATS["screen"], col=col)
    add_box(f"{prefix}_UI", (min(sx0, sx1), max(sx0, sx1) + 0.002,
                             ty0 + 0.06, ty0 + 0.16, tz1 - 0.22, tz1 - 0.12),
            mat=MATS["screen_ui"], col=col)
    # Ports along the lower door
    n = 4
    for i in range(n):
        yy = y0 + 0.10 + (i + 0.5) * ((mid - y0 - 0.18) / n)
        mat = MATS["emit_cyan_soft"] if (i + seed) % 3 == 0 else MATS["metal"]
        add_cylinder(f"{prefix}_Btn_{i}", 0.010, 0.008,
                     ((hx0 + hx1) / 2, yy, z0 + 0.16), axis="X", mat=mat, seg=8, col=col)
    # Thin warm lip under the top edge
    add_box(f"{prefix}_LED", (x_lo, x_hi, y0 + 0.06, y1 - 0.06, z1 - 0.035, z1 - 0.018),
            mat=MATS["emit_cove"], col=col)


def build_wall_dressing(col):
    """Medical inset panels and bed-bay frames. Shallow wall dressing only."""
    # Bed alcove frames on the stern wall, one around each treatment bay
    for key, tag in (("bed", "A"), ("bed_aux", "B")):
        cx, cy, sx, sy, sz = _aabb(key)
        y0, y1 = cy - sy / 2 - 0.06, cy + sy / 2 + 0.06
        # Vertical posts and a header, 5 cm proud of the wall
        add_box(f"BayFrame_{tag}_L", (X_L, X_L + 0.05, y0, y0 + 0.06, 0.08, 2.35),
                mat=MATS["wall_lt"], bevel=0.006, col=col)
        add_box(f"BayFrame_{tag}_R", (X_L, X_L + 0.05, y1 - 0.06, y1, 0.08, 2.35),
                mat=MATS["wall_lt"], bevel=0.006, col=col)
        add_box(f"BayFrame_{tag}_T", (X_L, X_L + 0.05, y0, y1, 2.28, 2.42),
                mat=MATS["wall_lt"], bevel=0.006, col=col)
        # Recessed warm cove at the back of the bay header, like the still
        add_box(f"BayAlcove_{tag}", (X_L - 0.03, X_L + 0.02, y0 + 0.08, y1 - 0.08, 1.95, 2.28),
                mat=MATS["wall"], col=col)
        add_box(f"BayLED_{tag}", (X_L + 0.008, X_L + 0.022, y0 + 0.14, y1 - 0.14, 2.23, 2.255),
                mat=MATS["emit_cove"], col=col)

    # Instrument clusters in leftover stern-wall stretches (avoid beds + desk)
    # port of primary bed, between bays, door-side of desk
    _equip_cluster("EquipStern_0", X_L, +1, -3.95, -3.15, 0.85, 2.05, col, seed=1)
    _equip_cluster("EquipStern_1", X_L, +1, 3.55, 4.35, 0.85, 2.10, col, seed=2)
    # Small monitor in the gap between the two bays
    add_box("WallMon_Bk", (X_L, X_L + 0.04, -0.38, 0.08, 1.28, 1.72),
            mat=MATS["panel"], bevel=0.004, col=col)
    add_box("WallMon_Scr", (X_L + 0.04, X_L + 0.048, -0.34, 0.04, 1.32, 1.66),
            mat=MATS["screen"], col=col)
    add_box("WallMon_UI", (X_L + 0.048, X_L + 0.052, -0.30, -0.08, 1.48, 1.60),
            mat=MATS["screen_ui"], col=col)

    # Bow-wall equipment (avoid cabinet AABB y 2.60–3.80)
    for i, (y0, y1, seed) in enumerate(((-4.05, -3.15, 3), (-1.85, -0.95, 4), (0.15, 1.05, 5), (4.15, 5.05, 6))):
        _equip_cluster(f"EquipBow_{i}", X_R, -1, y0, y1, 0.85, 2.15, col, seed=seed)
    # Shallow closed wall lockers under two of the bow bays
    for i, y in enumerate((-3.60, 0.60)):
        add_box(f"EquipBowLocker_{i}", (X_R - 0.05, X_R, y - 0.38, y + 0.38, 0.10, 0.78),
                mat=MATS["paint"], bevel=0.005, col=col)
        add_box(f"EquipBowLockerH_{i}", (X_R - 0.058, X_R - 0.05, y - 0.08, y + 0.08, 0.42, 0.44),
                mat=MATS["metal"], col=col)

def build_cove(cols):
    c = cols["lights"]
    # Narrow architectural slots. The LED is mounted on the slot wall, recessed,
    # so the visible cue is a warm line in a dark groove — not a bright surface tube.
    slot = COVE_W / 2 + 0.018
    for side, x in (("L", -COVE_X), ("R", COVE_X)):
        add_box(f"CoveWallL_{side}",
                (x - slot, x - COVE_W / 2, COVE_Y0, COVE_Y1, H - 0.10, H - 0.005),
                mat=MATS["wall_dk"], col=c)
        add_box(f"CoveWallR_{side}",
                (x + COVE_W / 2, x + slot, COVE_Y0, COVE_Y1, H - 0.10, H - 0.005),
                mat=MATS["wall_dk"], col=c)
        add_box(f"CoveBack_{side}",
                (x - COVE_W / 2, x + COVE_W / 2, COVE_Y0, COVE_Y1, H - 0.01, H + 0.02),
                mat=MATS["wall_dk"], col=c)
        # Inward lips hide the cavity; only a thin warm slit is visible from below
        add_box(f"CoveLipL_{side}",
                (x - slot, x - COVE_W / 2 + 0.020, COVE_Y0, COVE_Y1, H - 0.10, H - 0.086),
                mat=MATS["ceil"], col=c)
        add_box(f"CoveLipR_{side}",
                (x + COVE_W / 2 - 0.020, x + slot, COVE_Y0, COVE_Y1, H - 0.10, H - 0.086),
                mat=MATS["ceil"], col=c)
        if side == "L":
            lx0, lx1 = x - COVE_W / 2, x - COVE_W / 2 + 0.006
        else:
            lx0, lx1 = x + COVE_W / 2 - 0.006, x + COVE_W / 2
        add_box(f"CoveLED_{side}",
                (lx0, lx1, COVE_Y0 + 0.08, COVE_Y1 - 0.08, H - 0.08, H - 0.03),
                mat=MATS["emit_cove"], col=c)
        lamp_data = bpy.data.lights.new(f"CoveL_{side}", "AREA")
        lamp_data.shape = "RECTANGLE"
        lamp_data.size = 0.04
        lamp_data.size_y = (COVE_Y1 - COVE_Y0) - 0.3
        lamp_data.energy = 22.0
        lamp_data.color = WARM_RGB
        lamp_data.spread = math.radians(100)
        lamp = bpy.data.objects.new(f"CoveL_{side}", lamp_data)
        lamp.location = (x, (COVE_Y0 + COVE_Y1) / 2, H - 0.04)
        lamp.rotation_euler = (0, 0, 0)
        link(lamp, c)

    fill = bpy.data.lights.new("FillCeiling", "AREA")
    fill.shape = "RECTANGLE"
    fill.size = 3.2
    fill.size_y = 9.2
    fill.energy = 100.0
    fill.color = (0.95, 0.93, 0.90)
    fill_obj = bpy.data.objects.new("FillCeiling", fill)
    fill_obj.location = (0.10, 0.4, H - 0.24)
    link(fill_obj, c)


def _bay_mark(name, cx, cy, sx, sy, col):
    w, d = sx + 0.55, sy + 0.45
    y = 0.012
    add_box(f"{name}_MkN", (cx - w / 2, cx + w / 2, cy + d / 2 - 0.015, cy + d / 2 + 0.015, 0.0, y), mat=MATS["line"], col=col)
    add_box(f"{name}_MkS", (cx - w / 2, cx + w / 2, cy - d / 2 - 0.015, cy - d / 2 + 0.015, 0.0, y), mat=MATS["line"], col=col)
    add_box(f"{name}_MkW", (cx - w / 2 - 0.015, cx - w / 2 + 0.015, cy - d / 2, cy + d / 2, 0.0, y), mat=MATS["line"], col=col)
    add_box(f"{name}_MkE", (cx + w / 2 - 0.015, cx + w / 2 + 0.015, cy - d / 2, cy + d / 2, 0.0, y), mat=MATS["line"], col=col)


def build_bed(name, col):
    """Hooded treatment pod, xz inside the registered AABB; canopy may be taller."""
    cx, cy, sx, sy, sz = _aabb(name)
    x0, x1, y0, y1 = _in_aabb_box(name, pad=0.01)
    # Layered chassis like the still: dark plinth, grooved mid body, light deck
    add_box(f"{name}_Plinth",
            (x0 + 0.05, x1 - 0.05, y0 + 0.08, y1 - 0.06, 0.0, 0.10),
            mat=MATS["metal_dk"], bevel=0.008, col=col)
    add_box(f"{name}_Chassis",
            (x0 + 0.03, x1 - 0.03, y0 + 0.05, y1 - 0.04, 0.10, 0.36),
            mat=MATS["metal_mid"], bevel=0.010, col=col)
    # Horizontal drawer reveals on the aisle face
    for i, z in enumerate((0.16, 0.24, 0.32)):
        add_box(f"{name}_Groove_{i}",
                (x1 - 0.035, x1 - 0.018, y0 + 0.12, y1 - 0.12, z, z + 0.012),
                mat=MATS["gap"], col=col)
    add_box(f"{name}_Deck",
            (x0 + 0.05, x1 - 0.05, y0 + 0.08, y1 - 0.08, 0.35, 0.46),
            mat=MATS["wall_lt"], bevel=0.008, col=col)
    add_box(f"{name}_Mattress",
            (x0 + 0.10, x1 - 0.10, y0 + 0.16, y1 - 0.12, 0.46, 0.58),
            mat=MATS["mattress"], bevel=0.016, col=col)
    # Slim pillow at the head (port / -Y)
    add_box(f"{name}_Pillow",
            (cx - 0.20, cx + 0.20, y0 + 0.18, y0 + 0.40, 0.58, 0.68),
            mat=MATS["pillow"], bevel=0.02, col=col)

    # Open C-hood: posts at head and foot, no long aisle side-wall
    canopy_len = sy * 0.58
    cy0 = y0 + 0.01
    cy1 = cy0 + canopy_len
    post = 0.10
    add_box(f"{name}_CanopyTop",
            (x0 + 0.015, x1 - 0.015, cy0, cy1, 1.54, 1.78),
            mat=MATS["paint"], bevel=0.028, bev_seg=4, col=col)
    add_box(f"{name}_CanopySoft",
            (x0 + 0.20, x1 - 0.20, cy0 + 0.22, cy1 - 0.18, 1.525, 1.532),
            mat=MATS["emit_soft"], col=col)
    # Wall-side and aisle-side: head shoulder + foot post only
    add_box(f"{name}_CanopyL",
            (x0 + 0.01, x0 + 0.08, cy0, cy0 + 0.22, 0.70, 1.58),
            mat=MATS["paint"], bevel=0.018, bev_seg=4, col=col)
    add_box(f"{name}_CanopyR",
            (x1 - 0.08, x1 - 0.01, cy0, cy0 + 0.22, 0.70, 1.58),
            mat=MATS["paint"], bevel=0.018, bev_seg=4, col=col)
    add_box(f"{name}_CanopyPostL",
            (x0 + 0.01, x0 + 0.09, cy1 - post, cy1, 0.70, 1.58),
            mat=MATS["paint"], bevel=0.020, bev_seg=4, col=col)
    add_box(f"{name}_CanopyPostR",
            (x1 - 0.09, x1 - 0.01, cy1 - post, cy1, 0.70, 1.58),
            mat=MATS["paint"], bevel=0.020, bev_seg=4, col=col)
    add_box(f"{name}_CanopyFascia",
            (x0 + 0.015, x1 - 0.015, cy1 - 0.08, cy1, 1.44, 1.60),
            mat=MATS["paint"], bevel=0.016, bev_seg=4, col=col)
    # Thin cyan lip on the inner opening only
    add_box(f"{name}_CanopyLip",
            (x0 + 0.11, x1 - 0.11, cy1 - 0.082, cy1 - 0.018, 1.428, 1.438),
            mat=MATS["emit_cyan"], col=col)
    add_box(f"{name}_CanopyLipL",
            (x0 + 0.088, x0 + 0.096, cy1 - post, cy1 - 0.01, 0.78, 1.43),
            mat=MATS["emit_cyan_soft"], col=col)
    add_box(f"{name}_CanopyLipR",
            (x1 - 0.096, x1 - 0.088, cy1 - post, cy1 - 0.01, 0.78, 1.43),
            mat=MATS["emit_cyan_soft"], col=col)

    # Headwall medical cluster, fully inside the hood and visible through the C
    add_box(f"{name}_Headwall",
            (x0 + 0.08, x1 - 0.08, y0, y0 + 0.08, 0.68, 1.50),
            mat=MATS["paint"], bevel=0.006, col=col)
    add_box(f"{name}_HeadPanel",
            (x0 + 0.11, x1 - 0.11, y0 + 0.08, y0 + 0.11, 0.78, 1.38),
            mat=MATS["panel"], col=col)
    add_box(f"{name}_HeadScreen",
            (cx - 0.32, cx - 0.02, y0 + 0.11, y0 + 0.13, 1.00, 1.32),
            mat=MATS["screen"], col=col)
    add_box(f"{name}_HeadScreen2",
            (cx + 0.04, cx + 0.30, y0 + 0.11, y0 + 0.13, 1.04, 1.28),
            mat=MATS["screen"], col=col)
    add_box(f"{name}_HeadUI",
            (cx - 0.28, cx - 0.10, y0 + 0.13, y0 + 0.14, 1.14, 1.28),
            mat=MATS["screen_ui"], col=col)
    add_box(f"{name}_HeadUI2",
            (cx + 0.08, cx + 0.24, y0 + 0.13, y0 + 0.14, 1.10, 1.20),
            mat=MATS["screen_ui"], col=col)
    for i, xx in enumerate((-0.30, -0.18, -0.06, 0.06, 0.18, 0.30)):
        mat = MATS["emit_cyan_soft"] if i % 2 == 0 else MATS["metal"]
        add_cylinder(f"{name}_HeadPort_{i}", 0.011, 0.018,
                     (cx + xx, y0 + 0.12, 0.88), axis="Y", mat=mat, seg=8, col=col)
    add_box(f"{name}_HeadBar",
            (cx - 0.32, cx + 0.32, y0 + 0.09, y0 + 0.12, 0.72, 0.80),
            mat=MATS["metal_dk"], col=col)
    # Small sensor arm on the aisle side, inside the AABB
    add_cylinder(f"{name}_Arm", 0.010, 0.22, (x1 - 0.16, y0 + 0.22, 1.22),
                 axis="Y", mat=MATS["metal"], seg=8, col=col)
    add_sphere(f"{name}_ArmTip", 0.018, (x1 - 0.16, y0 + 0.34, 1.22),
               mat=MATS["emit_cyan_soft"], seg=10, col=col)

    # Foot pedestal
    add_box(f"{name}_Foot",
            (cx - 0.26, cx + 0.26, y1 - 0.16, y1 - 0.03, 0.0, 0.10),
            mat=MATS["metal_dk"], bevel=0.006, col=col)

    _bay_mark(name, cx, cy, sx, sy, col)


def build_beds(cols):
    c = cols["furniture"]
    build_bed("bed", c)
    build_bed("bed_aux", c)
    # Privacy screen in the gap between bays (not a registered solid)
    y_mid = (FURN["bed"]["c"][1] + FURN["bed_aux"]["c"][1]) / 2  # -0.15
    x = (FURN["bed"]["c"][0] + FURN["bed_aux"]["c"][0]) / 2
    # Frosted panel in the bay gap, extended toward the aisle but left of the -0.74 aisle line
    add_box("PrivacyScreen",
            (-1.85, -0.95, y_mid - 0.018, y_mid + 0.018, 0.08, 1.62),
            mat=MATS["frost"], bevel=0.006, col=c)
    add_box("PrivacyPost",
            (-0.98, -0.93, y_mid - 0.03, y_mid + 0.03, 0.0, 1.65),
            mat=MATS["metal_mid"], bevel=0.004, col=c)
    add_box("PrivacyPostW",
            (-1.85, -1.81, y_mid - 0.03, y_mid + 0.03, 0.0, 1.65),
            mat=MATS["metal_mid"], bevel=0.004, col=c)
    # IV stand near the primary bed, in the aisle-side gap (outside bed AABB, not blocking center aisle)
    cx, cy, sx, sy, sz = _aabb("bed")
    ivx, ivy = cx + sx / 2 + 0.18, cy + 0.35
    # Keep it out of the 0.71 aisle line and PATH; bed x1 is -1.05, +0.18 = -0.87, aisle starts -0.74. OK.
    add_cylinder("IVPole", 0.016, 1.72, (ivx, ivy, 0.88), axis="Z", mat=MATS["metal"], seg=12, col=c)
    add_cylinder("IVBase", 0.16, 0.04, (ivx, ivy, 0.03), axis="Z", mat=MATS["metal_dk"], seg=16, col=c)
    add_box("IVArm", (ivx - 0.12, ivx + 0.12, ivy - 0.012, ivy + 0.012, 1.70, 1.73),
            mat=MATS["metal"], col=c)
    add_box("IVBag", (ivx + 0.05, ivx + 0.11, ivy - 0.03, ivy + 0.03, 1.48, 1.68),
            mat=MATS["emit_cyan_soft"], bevel=0.006, col=c)


def build_desk(cols):
    c = cols["furniture"]
    cx, cy, sx, sy, sz = _aabb("desk")
    x0, x1, y0, y1 = _in_aabb_box("desk", pad=0.0)
    # Body stops short of the aisle face so drawers sit in front (no z-fight / black metal)
    add_box("DeskBody", (x0, x1 - 0.028, y0, y1, 0.0, 0.72), mat=MATS["paint"], bevel=0.008, col=c)
    add_box("DeskTop", (x0 + 0.005, x1 - 0.004, y0 + 0.005, y1 - 0.005, 0.72, 0.80),
            mat=MATS["white"], bevel=0.005, col=c)
    # Mid-gray non-metal drawer fronts, proud of the body, fully inside xz
    add_box("DeskFaceLo", (x1 - 0.028, x1 - 0.002, y0 + 0.04, y1 - 0.04, 0.08, 0.36),
            mat=MATS["drawer"], bevel=0.006, bev_seg=3, col=c)
    add_box("DeskFaceHi", (x1 - 0.028, x1 - 0.002, y0 + 0.04, y1 - 0.04, 0.40, 0.68),
            mat=MATS["drawer"], bevel=0.006, bev_seg=3, col=c)
    add_box("DeskGap1", (x1 - 0.026, x1 - 0.004, y0 + 0.05, y1 - 0.05, 0.372, 0.388),
            mat=MATS["wall_dk"], col=c)
    add_box("DeskHandle1", (x1 - 0.004, x1, cy - 0.08, cy + 0.08, 0.20, 0.225),
            mat=MATS["metal"], col=c)
    add_box("DeskHandle2", (x1 - 0.004, x1, cy - 0.08, cy + 0.08, 0.52, 0.545),
            mat=MATS["metal"], col=c)
    # Denser medical console: bezeled monitor + secondary strip + keys + modules
    add_box("DeskScreenBack", (x0 + 0.10, x0 + 0.20, cy - 0.28, cy + 0.28, 0.82, 1.28),
            mat=MATS["panel"], bevel=0.006, col=c)
    add_box("DeskBezel", (x0 + 0.19, x0 + 0.205, cy - 0.26, cy + 0.26, 0.86, 1.24),
            mat=MATS["metal_dk"], col=c)
    add_box("DeskScreen", (x0 + 0.205, x0 + 0.218, cy - 0.24, cy + 0.24, 0.88, 1.22),
            mat=MATS["screen"], col=c)
    add_box("DeskUI1", (x0 + 0.218, x0 + 0.224, cy - 0.20, cy + 0.00, 1.04, 1.18),
            mat=MATS["screen_ui"], col=c)
    add_box("DeskUI2", (x0 + 0.218, x0 + 0.224, cy - 0.20, cy - 0.04, 0.92, 1.00),
            mat=MATS["screen_ui"], col=c)
    add_box("DeskUI3", (x0 + 0.218, x0 + 0.224, cy + 0.04, cy + 0.20, 0.94, 1.10),
            mat=MATS["screen_ui"], col=c)
    add_box("DeskUI4", (x0 + 0.218, x0 + 0.224, cy + 0.06, cy + 0.20, 1.12, 1.18),
            mat=MATS["emit_cyan_soft"], col=c)
    # Secondary status strip
    add_box("DeskStrip", (x0 + 0.12, x0 + 0.20, cy - 0.28, cy + 0.28, 1.30, 1.38),
            mat=MATS["panel"], bevel=0.003, col=c)
    add_box("DeskStripLED", (x0 + 0.20, x0 + 0.21, cy - 0.24, cy + 0.24, 1.32, 1.36),
            mat=MATS["emit_cyan_soft"], col=c)
    # Console / keyboard slab
    add_box("DeskConsole", (x0 + 0.26, x1 - 0.10, cy - 0.24, cy + 0.24, 0.80, 0.835),
            mat=MATS["panel"], bevel=0.004, col=c)
    for i in range(10):
        yy = cy - 0.22 + i * 0.044
        add_box(f"DeskKey_{i}", (x0 + 0.30, x0 + 0.46, yy, yy + 0.028, 0.835, 0.848),
                mat=MATS["metal_dk"], col=c)
    for i in range(4):
        xx = x0 + 0.50 + i * 0.05
        add_cylinder(f"DeskKnob_{i}", 0.012, 0.014, (xx, cy + 0.16, 0.848),
                     axis="Z", mat=MATS["metal"] if i % 2 else MATS["emit_cyan_soft"], seg=8, col=c)
    # Instrument modules
    add_box("DeskModule", (x1 - 0.30, x1 - 0.06, y1 - 0.24, y1 - 0.05, 0.80, 0.96),
            mat=MATS["metal_dk"], bevel=0.005, col=c)
    add_box("DeskModuleLED", (x1 - 0.28, x1 - 0.18, y1 - 0.16, y1 - 0.10, 0.96, 0.975),
            mat=MATS["emit_cyan_soft"], col=c)
    add_box("DeskModuleBtn", (x1 - 0.16, x1 - 0.08, y1 - 0.16, y1 - 0.10, 0.96, 0.972),
            mat=MATS["emit_amber"], col=c)
    add_box("DeskModule2", (x1 - 0.30, x1 - 0.10, y1 - 0.42, y1 - 0.28, 0.80, 0.90),
            mat=MATS["panel"], bevel=0.004, col=c)
    for k in range(3):
        add_cylinder(f"DeskModBtn_{k}", 0.010, 0.012,
                     (x1 - 0.26 + k * 0.06, y1 - 0.35, 0.90),
                     axis="Z", mat=MATS["emit_cyan_soft"] if k != 1 else MATS["metal"], seg=8, col=c)
    add_box("DeskDish", (x0 + 0.14, x0 + 0.34, y0 + 0.08, y0 + 0.22, 0.80, 0.83),
            mat=MATS["metal_brushed"], bevel=0.006, col=c)
    add_cylinder("DeskVial1", 0.016, 0.07, (x0 + 0.20, y0 + 0.15, 0.87),
                 axis="Z", mat=MATS["white"], seg=10, col=c)
    add_cylinder("DeskVial2", 0.016, 0.09, (x0 + 0.26, y0 + 0.15, 0.88),
                 axis="Z", mat=MATS["metal"], seg=10, col=c)
    add_box("DeskTablet", (x1 - 0.32, x1 - 0.08, y0 + 0.08, y0 + 0.26, 0.80, 0.815),
            mat=MATS["screen_dim"], bevel=0.003, col=c)
    add_box("DeskLED", (cx - 0.16, cx + 0.16, y0 + 0.04, y0 + 0.07, 0.80, 0.815),
            mat=MATS["emit_soft"], col=c)

    # Stool in the aisle, facing the desk, left of the -0.71 aisle line
    stx = x1 + 0.38
    sty = cy
    add_cylinder("StoolPost", 0.04, 0.40, (stx, sty, 0.22), axis="Z", mat=MATS["metal_mid"], seg=12, col=c)
    add_cylinder("StoolBase", 0.15, 0.03, (stx, sty, 0.02), axis="Z", mat=MATS["metal_dk"], seg=16, col=c)
    add_cylinder("StoolSeat", 0.17, 0.05, (stx, sty, 0.45), axis="Z", mat=MATS["fabric"], seg=16, bevel=0.008, col=c)


def build_cabinet(cols):
    c = cols["furniture"]
    cx, cy, sx, sy, sz = _aabb("cabinet")
    x0, x1, y0, y1 = _in_aabb_box("cabinet", pad=0.0)
    # Cold-gray medical equipment wall, everything inside the AABB (no vial protrusion)
    add_box("CabBody", (x0, x1, y0, y1, 0.0, sz), mat=MATS["paint"], bevel=0.006, col=c)
    add_box("CabFace", (x0, x0 + 0.012, y0 + 0.03, y1 - 0.03, 0.06, sz - 0.06),
            mat=MATS["wall"], col=c)
    # Three vertical bays: mid-gray lockers + compact instruments, not dark caves
    edges = [y0 + 0.05, cy - 0.18, cy + 0.18, y1 - 0.05]
    for i in range(3):
        ya, yb = edges[i] + 0.015, edges[i + 1] - 0.015
        add_box(f"CabBay_{i}", (x0 + 0.012, x0 + 0.028, ya, yb, 0.12, sz - 0.14),
                mat=MATS["wall"], col=c)
        add_box(f"CabScr_{i}", (x0 + 0.028, x0 + 0.040, ya + 0.05, yb - 0.05, 1.58, 1.92),
                mat=MATS["screen"], col=c)
        add_box(f"CabUI_{i}", (x0 + 0.040, x0 + 0.046, ya + 0.07, ya + 0.16, 1.70, 1.86),
                mat=MATS["screen_ui"], col=c)
        add_box(f"CabPanel_{i}", (x0 + 0.028, x0 + 0.038, ya + 0.04, yb - 0.04, 0.88, 1.42),
                mat=MATS["panel"], col=c)
        for k in range(4):
            zz = 0.96 + k * 0.10
            add_cylinder(f"CabBtn_{i}_{k}", 0.01, 0.01,
                         (x0 + 0.044, (ya + yb) / 2, zz),
                         axis="X", mat=MATS["emit_cyan_soft"] if k == 0 else MATS["metal"], seg=8, col=c)
        add_box(f"CabLocker_{i}", (x0 + 0.012, x0 + 0.040, ya + 0.03, yb - 0.03, 0.16, 0.74),
                mat=MATS["drawer"], bevel=0.004, col=c)
        add_box(f"CabLockerH_{i}", (x0 + 0.040, x0 + 0.048, (ya + yb) / 2 - 0.04, (ya + yb) / 2 + 0.04, 0.42, 0.435),
                mat=MATS["metal"], col=c)
    # Dividers
    for i, y in enumerate((edges[1], edges[2])):
        add_box(f"CabDiv_{i}", (x0, x1, y - 0.015, y + 0.015, 0.08, sz - 0.08),
                mat=MATS["wall_lt"], col=c)
    add_box("CabLED", (x0 + 0.01, x0 + 0.03, y0 + 0.08, y1 - 0.08, sz - 0.12, sz - 0.08),
            mat=MATS["emit_soft"], col=c)
    # One small status lamp, not a pharmacy cross
    add_cylinder("CabStatus", 0.012, 0.01, (x0 + 0.04, cy, sz - 0.18),
                 axis="X", mat=MATS["emit_amber"], seg=8, col=c)


def build_counsel(cols):
    c = cols["furniture"]
    # Tea table — round, inside 0.5 AABB
    cx, cy, sx, sy, sz = _aabb("tea_table")
    add_cylinder("TeaBase", 0.16, 0.04, (cx, cy, 0.03), axis="Z", mat=MATS["metal_dk"], seg=24, col=c)
    add_cylinder("TeaStem", 0.04, 0.42, (cx, cy, 0.25), axis="Z", mat=MATS["metal_mid"], seg=16, col=c)
    add_cylinder("TeaTop", 0.24, 0.04, (cx, cy, 0.48), axis="Z", mat=MATS["metal_brushed"], seg=32, bevel=0.006, col=c)
    add_box("TeaLED", (cx - 0.10, cx + 0.10, cy - 0.02, cy + 0.02, 0.50, 0.515),
            mat=MATS["emit_soft"], col=c)
    # Small cup
    add_cylinder("TeaCup", 0.025, 0.06, (cx + 0.08, cy + 0.04, 0.54), axis="Z", mat=MATS["white"], seg=12, col=c)

    # Armchairs face the table along X — rounded lounge chairs, not box slabs
    for key in ("armchair_1", "armchair_2"):
        fx = FURN[key].get("face", 1.0)
        ax, ay, sx, sy, sz = _aabb(key)
        # Seat cushion, heavily rounded, seat height ~0.525
        add_box(f"{key}_Seat", (ax - 0.22, ax + 0.22, ay - 0.20, ay + 0.20, 0.42, 0.54),
                mat=MATS["fabric"], bevel=0.04, bev_seg=5, col=c)
        add_cylinder(f"{key}_Post", 0.04, 0.40, (ax, ay, 0.22), axis="Z", mat=MATS["metal_mid"], seg=12, col=c)
        add_cylinder(f"{key}_Base", 0.15, 0.03, (ax, ay, 0.02), axis="Z", mat=MATS["metal_dk"], seg=16, col=c)
        # Backrest on the side away from the table; two stacked rounded pads so it doesn't read as a slab
        if fx > 0:
            bx0, bx1 = ax - 0.30, ax - 0.18
            bx0b, bx1b = ax - 0.30, ax - 0.20
        else:
            bx0, bx1 = ax + 0.18, ax + 0.30
            bx0b, bx1b = ax + 0.20, ax + 0.30
        add_box(f"{key}_Lumbar", (bx0, bx1, ay - 0.20, ay + 0.20, 0.50, 0.78),
                mat=MATS["fabric"], bevel=0.03, bev_seg=4, col=c)
        add_box(f"{key}_Back", (bx0b, bx1b, ay - 0.18, ay + 0.18, 0.72, 0.98),
                mat=MATS["fabric"], bevel=0.035, bev_seg=4, col=c)
        # Soft rounded arms
        add_box(f"{key}_ArmL", (ax - 0.16, ax + 0.16, ay - 0.26, ay - 0.18, 0.50, 0.64),
                mat=MATS["fabric"], bevel=0.025, bev_seg=4, col=c)
        add_box(f"{key}_ArmR", (ax - 0.16, ax + 0.16, ay + 0.18, ay + 0.26, 0.50, 0.64),
                mat=MATS["fabric"], bevel=0.025, bev_seg=4, col=c)

    # Bookshelf against the port wall, inside AABB
    cx, cy, sx, sy, sz = _aabb("bookshelf")
    x0, x1, y0, y1 = _in_aabb_box("bookshelf", pad=0.0)
    # Open case (back, sides, top, bottom) so the books are actually visible
    add_box("ShelfBack", (x0, x1, y0, y0 + 0.04, 0.0, sz), mat=MATS["metal_dk"], bevel=0.004, col=c)
    add_box("ShelfL", (x0, x0 + 0.04, y0, y1, 0.0, sz), mat=MATS["metal_dk"], bevel=0.004, col=c)
    add_box("ShelfR", (x1 - 0.04, x1, y0, y1, 0.0, sz), mat=MATS["metal_dk"], bevel=0.004, col=c)
    add_box("ShelfBot", (x0, x1, y0, y1, 0.0, 0.05), mat=MATS["metal_dk"], col=c)
    add_box("ShelfTop", (x0, x1, y0, y1, sz - 0.05, sz), mat=MATS["metal_dk"], col=c)
    for i, z in enumerate((0.40, 1.10, 1.80)):
        add_box(f"ShelfPlank_{i}", (x0 + 0.04, x1 - 0.04, y0, y1, z, z + 0.03),
                mat=MATS["metal_brushed"], col=c)
        cursor = x0 + 0.08
        k = 0
        # One short horizontal stack on the middle shelf
        if i == 1:
            add_box(f"BookStack_{i}", (x0 + 0.10, x0 + 0.36, y0 + 0.08, y1 - 0.02, z + 0.03, z + 0.14),
                    mat=MATS["book_2"], bevel=0.004, col=c)
            add_box(f"BookStack_{i}b", (x0 + 0.12, x0 + 0.34, y0 + 0.08, y1 - 0.02, z + 0.14, z + 0.20),
                    mat=MATS["book_0"], bevel=0.004, col=c)
            cursor = x0 + 0.40
        while cursor < x1 - 0.10:
            w = 0.032 + ((i * 7 + k * 5) % 7) * 0.008
            h = 0.20 + ((i * 5 + k * 3) % 6) * 0.04
            if cursor + w > x1 - 0.08:
                break
            add_box(f"Book_{i}_{k}",
                    (cursor, cursor + w, y0 + 0.08, y1 - 0.015, z + 0.03, z + 0.03 + h),
                    mat=MATS[f"book_{(i * 3 + k) % len(BOOK_COLORS)}"], bevel=0.002, col=c)
            # Spine label
            if k % 2 == 0:
                add_box(f"BookLbl_{i}_{k}",
                        (cursor + 0.006, cursor + w - 0.006, y1 - 0.018, y1 - 0.012,
                         z + 0.08, z + 0.14),
                        mat=MATS["book_4"], col=c)
            cursor += w + 0.006
            k += 1
    add_box("ShelfLED", (x0 + 0.10, x1 - 0.10, y1 - 0.015, y1, sz - 0.12, sz - 0.06),
            mat=MATS["emit_soft"], col=c)

    # Soft nook framing on the sides, NOT in the center aisle (keep |x| away from 0 walk path)
    # Low side screens near the chairs, staying clear of PATH down x≈0.0–0.5? door path is around x=1.25 down to chairs at 0.25/1.05
    # A low rug/ring under the tea set instead of a mid-aisle divider
    add_cylinder("CounselRug", 0.72, 0.01, (0.70, -3.45, 0.006), axis="Z", mat=MATS["metal_dk"], seg=48, col=c)


def build_door(cols):
    c = cols["room"]
    x0, x1 = DOOR_CX - DOOR_W / 2, DOOR_CX + DOOR_W / 2
    # Chamfered frame on the interior face
    add_box("DoorFrameL", (x0 - 0.08, x0, Y_DOOR - 0.05, Y_DOOR + 0.01, 0.0, DOOR_H + 0.08),
            mat=MATS["frame"], bevel=0.008, col=c)
    add_box("DoorFrameR", (x1, x1 + 0.08, Y_DOOR - 0.05, Y_DOOR + 0.01, 0.0, DOOR_H + 0.08),
            mat=MATS["frame"], bevel=0.008, col=c)
    add_box("DoorFrameT", (x0 - 0.08, x1 + 0.08, Y_DOOR - 0.05, Y_DOOR + 0.01, DOOR_H, DOOR_H + 0.10),
            mat=MATS["frame"], bevel=0.008, col=c)
    # Leaf, slightly recessed
    add_box("DoorLeaf", (x0 + 0.03, x1 - 0.03, Y_DOOR - 0.03, Y_DOOR - 0.01, DOOR_Z0, DOOR_H - 0.02),
            mat=MATS["door"], bevel=0.01, col=c)
    add_box("DoorWindow", (DOOR_CX - 0.16, DOOR_CX + 0.16, Y_DOOR - 0.035, Y_DOOR - 0.02, 1.35, 1.85),
            mat=MATS["glass"], col=c)
    add_box("DoorHandle", (DOOR_CX - 0.42, DOOR_CX - 0.28, Y_DOOR - 0.06, Y_DOOR - 0.03, 1.00, 1.04),
            mat=MATS["metal"], bevel=0.004, col=c)
    # Jamb LEDs
    add_box("DoorLED_L", (x0 - 0.02, x0 - 0.005, Y_DOOR - 0.04, Y_DOOR - 0.02, 0.15, DOOR_H - 0.05),
            mat=MATS["emit_soft"], col=c)
    add_box("DoorLED_R", (x1 + 0.005, x1 + 0.02, Y_DOOR - 0.04, Y_DOOR - 0.02, 0.15, DOOR_H - 0.05),
            mat=MATS["emit_soft"], col=c)


def add_camera(name, loc, target, lens=24.0, clip_end=24.0, dof=False, focus=3.2, fstop=5.6):
    cam = bpy.data.cameras.new(name)
    cam.lens = lens
    cam.sensor_width = 36.0
    cam.sensor_height = 24.0
    cam.clip_start = 0.05
    cam.clip_end = clip_end
    cam.dof.use_dof = dof
    cam.dof.aperture_fstop = fstop
    cam.dof.focus_distance = focus
    obj = bpy.data.objects.new(name, cam)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = loc
    look_at(obj, target)
    return obj


def build_cameras(cols):
    c = cols["cameras"]
    # Hero: just inside the door, looking down the length toward the counsel nook,
    # beds on the left (stern), bow cabinets on the right — true layout, not flipped.
    hero = add_camera(
        "CamHero",
        loc=(0.95, 4.55, 1.55),
        target=(-0.35, -1.80, 1.05),
        lens=22.0,
        dof=True,
        focus=5.5,
        fstop=5.6,
    )
    hero.data.shift_x = -0.04
    hero.data.shift_y = -0.02
    link(hero, c)
    if REF_PATH.exists():
        try:
            img = bpy.data.images.load(str(REF_PATH), check_existing=True)
            hero.data.show_background_images = True
            bg = hero.data.background_images.new()
            bg.image = img
            bg.alpha = 0.35
            bg.display_depth = "BACK"
        except Exception as e:
            print("WARN bg image:", e)

    beds = add_camera(
        "CamBeds",
        loc=(0.55, 2.35, 1.35),
        target=(-1.55, -0.20, 0.85),
        lens=28.0,
        dof=True,
        focus=2.6,
        fstop=4.5,
    )
    link(beds, c)

    nurse = add_camera(
        "CamNurse",
        loc=(0.15, 4.15, 1.28),
        target=(-1.55, 3.00, 0.85),
        lens=32.0,
        dof=True,
        focus=1.8,
        fstop=4.5,
    )
    link(nurse, c)

    counsel = add_camera(
        "CamCounsel",
        loc=(0.70, -1.55, 1.25),
        target=(0.70, -3.85, 0.85),
        lens=32.0,
        dof=True,
        focus=2.3,
        fstop=4.5,
    )
    link(counsel, c)

    door = add_camera(
        "CamDoor",
        loc=(0.35, 3.15, 1.45),
        target=(1.25, 5.55, 1.15),
        lens=28.0,
        dof=True,
        focus=2.5,
        fstop=5.0,
    )
    link(door, c)

    bpy.context.scene.camera = hero
    return {"hero": hero, "beds": beds, "nurse": nurse, "counsel": counsel, "door": door}


def setup_compositor():
    sc = bpy.context.scene
    sc.use_nodes = True
    nt = sc.node_tree
    nt.nodes.clear()
    rl = nt.nodes.new("CompositorNodeRLayers")
    rl.location = (0, 0)
    glare = nt.nodes.new("CompositorNodeGlare")
    glare.location = (280, 0)
    glare.glare_type = "FOG_GLOW"
    glare.quality = "MEDIUM"
    try:
        glare.inputs["Highlights Threshold"].default_value = 1.4
        glare.inputs["Strength"].default_value = 0.20
        glare.inputs["Size"].default_value = 0.45
        glare.inputs["Saturation"].default_value = 1.0
    except Exception:
        pass
    comp = nt.nodes.new("CompositorNodeComposite")
    comp.location = (560, 0)
    viewer = nt.nodes.new("CompositorNodeViewer")
    viewer.location = (560, -160)
    nt.links.new(rl.outputs["Image"], glare.inputs["Image"])
    nt.links.new(glare.outputs["Image"], comp.inputs["Image"])
    nt.links.new(glare.outputs["Image"], viewer.inputs["Image"])


def build_all():
    reset_scene()
    cols = {
        "room": collection("Room"),
        "furniture": collection("Furniture"),
        "lights": collection("Lights"),
        "cameras": collection("Cameras"),
    }
    build_materials()
    print("Materials ready")
    build_room(cols)
    print("Room ready")
    build_cove(cols)
    print("Cove ready")
    build_beds(cols)
    print("Beds ready")
    build_desk(cols)
    print("Desk ready")
    build_cabinet(cols)
    print("Cabinet ready")
    build_counsel(cols)
    print("Counsel ready")
    build_door(cols)
    print("Door ready")
    cams = build_cameras(cols)
    print("Cameras ready")
    setup_compositor()
    bpy.ops.object.select_all(action="DESELECT")
    for obj in bpy.data.objects:
        if obj.type == "MESH":
            obj.select_set(True)
            bpy.context.view_layer.objects.active = obj
            try:
                bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
            except Exception:
                pass
            obj.select_set(False)
    return cams


def save_blend():
    bpy.ops.wm.save_as_mainfile(filepath=str(BLEND_PATH))
    print("Saved", BLEND_PATH)


def export_glb():
    bpy.ops.object.select_all(action="SELECT")
    try:
        bpy.ops.export_scene.gltf(
            filepath=str(GLB_PATH),
            export_format="GLB",
            export_apply=True,
            export_cameras=False,
            export_lights=False,
            export_yup=True,
        )
        print("Exported GLB (Y-up) to", GLB_PATH)
    except Exception as e:
        print("GLB export failed:", e)


def configure_render(args, preview=False):
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    if preview:
        sc.render.resolution_x = args.res_x or 960
        sc.render.resolution_y = args.res_y or 640
        sc.cycles.samples = args.samples or 32
        sc.cycles.adaptive_min_samples = 8
        sc.cycles.adaptive_threshold = 0.03
        sc.cycles.use_denoising = True
        for obj in bpy.data.objects:
            if obj.type == "CAMERA":
                obj.data.dof.use_dof = False
    else:
        sc.render.resolution_x = args.res_x or 1920
        sc.render.resolution_y = args.res_y or 1280
        sc.cycles.samples = args.samples or 160
        sc.cycles.adaptive_min_samples = 48
        sc.cycles.adaptive_threshold = 0.008
        sc.cycles.use_denoising = True
        for obj in bpy.data.objects:
            if obj.type == "CAMERA":
                obj.data.dof.use_dof = True


def render_cam(cam, path):
    sc = bpy.context.scene
    sc.camera = cam
    sc.render.filepath = str(path)
    print(f"Rendering {cam.name} -> {path}  ({sc.render.resolution_x}x{sc.render.resolution_y}, {sc.cycles.samples} spp)")
    bpy.ops.render.render(write_still=True)
    print("Wrote", path)


SHOTS = {
    "hero": ("CamHero", "render-hero.png", "render-hero-preview.png"),
    "beds": ("CamBeds", "render-beds.png", "render-beds-preview.png"),
    "nurse": ("CamNurse", "render-nurse.png", "render-nurse-preview.png"),
    "counsel": ("CamCounsel", "render-counsel.png", "render-counsel-preview.png"),
    "door": ("CamDoor", "render-door.png", "render-door-preview.png"),
}


def run_renders(args, preview=False):
    configure_render(args, preview=preview)
    if args.shots:
        names = [s.strip() for s in args.shots.split(",") if s.strip()]
    elif args.hero_only:
        names = ["hero"]
    elif preview:
        names = ["hero"]
    else:
        names = ["hero", "beds", "nurse", "counsel", "door"]
    for key in names:
        if key not in SHOTS:
            print("WARN unknown shot", key)
            continue
        cam_name, final_name, prev_name = SHOTS[key]
        cam = bpy.data.objects[cam_name]
        out = ROOT / (prev_name if preview else final_name)
        render_cam(cam, out)


def main():
    args = parse_args()
    preview = bool(args.preview) and not args.final
    if args.render_only:
        if not BLEND_PATH.exists():
            raise SystemExit("No blend file to render-only from")
        bpy.ops.wm.open_mainfile(filepath=str(BLEND_PATH))
        run_renders(args, preview=preview)
        return
    cams = build_all()
    save_blend()
    if args.export_glb:
        export_glb()
    if args.build_only:
        print("Build-only done")
        return
    run_renders(args, preview=preview)
    try:
        bpy.ops.file.pack_all()
        save_blend()
    except Exception as e:
        print("Pack skipped:", e)
    print("DONE")


if __name__ == "__main__":
    main()
