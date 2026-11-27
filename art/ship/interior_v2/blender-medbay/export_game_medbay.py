"""Fit the medbay Blender scene to live furniture AABBs and export a Y-up game GLB.

Room-local (origin at floor center, +X bow, +Y up, +Z corridor):
  x in [-2.25, 2.25], z in [-5.70, 5.70]  (port visual wall at z≈-5.62)
  y from 0 (floor) up to 3.20

Registered AABBs are xz collision only; visual height may exceed the listed y size.
Room shell, corridor door, cameras and real lights are omitted: the ship already
owns walls, floor, ceiling, interactive doors and the LIGHTS <= 8 budget.
Emissive materials stay; no new light objects are exported.

Blender source is Z-up, +Y toward the door. We bake (x, y, z) -> (x, z, y)
so the GLB is already in game room-local (Y-up, +Z corridor), same as the cabin exporter.
"""
from __future__ import annotations

import math
import sys
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parent
BLEND = ROOT / "medbay.blend"
OUT_GLB = ROOT / "medbay_game.glb"
OUT_BLEND = ROOT / "medbay_game.blend"

DROP_EXACT = {
    "CamHero", "CamBeds", "CamNurse", "CamCounsel", "CamDoor",
    "FillCeiling", "CoveL_L", "CoveL_R",
}
DROP_PREFIXES = (
    "Floor",
    "Ceiling",
    "CeilingTray",
    "Wall",
    "Rib",
    "Base",
    "Crown",
    "Niche",
    "Equip",
    "BayFrame",
    "BayAlcove",
    "BayLED",
    "WallMon",
    "Aisle",
    "Pipe",
    "Door",
    "Cove",
    "bed_Mk",
    "bed_aux_Mk",
)

# Keep these even if they are not a registered solid (already placed in the live volume).
KEEP_LOOSE = (
    "Privacy",
    "IV",
    "Stool",
    "CounselRug",
)

# After axis conversion, centers/sizes are game Y-up: (x, y_up, z_door).
# Y size is a generous visual cap so canopies / monitors are not crushed;
# xz is the registered collision AABB.
GROUPS = {
    "bed": {
        "match": lambda n: n.startswith("bed_") and not n.startswith("bed_aux_") and not n.startswith("bed_Mk"),
        "center": (-1.55, 0.90, -1.50),
        "size": (1.00, 1.85, 1.80),
    },
    "bed_aux": {
        "match": lambda n: n.startswith("bed_aux_") and not n.startswith("bed_aux_Mk"),
        "center": (-1.65, 0.90, 1.20),
        "size": (1.00, 1.85, 1.50),
    },
    "cabinet": {
        "match": lambda n: n.startswith("Cab"),
        "center": (1.95, 1.10, 3.20),
        "size": (0.40, 2.20, 1.20),
    },
    "desk": {
        "match": lambda n: n.startswith("Desk"),
        "center": (-1.70, 0.60, 3.00),
        "size": (0.75, 1.20, 0.85),
    },
    "tea_table": {
        "match": lambda n: n.startswith("Tea"),
        "center": (0.70, 0.28, -3.45),
        "size": (0.50, 0.56, 0.50),
    },
    "armchair_1": {
        "match": lambda n: n.startswith("armchair_1"),
        "center": (0.25, 0.55, -3.45),
        "size": (0.70, 1.10, 0.70),
    },
    "armchair_2": {
        "match": lambda n: n.startswith("armchair_2"),
        "center": (1.05, 0.55, -3.45),
        "size": (0.70, 1.10, 0.70),
    },
    "bookshelf": {
        "match": lambda n: n.startswith("Shelf") or n.startswith("Book"),
        "center": (0.10, 1.10, -4.90),
        "size": (1.80, 2.20, 0.40),
    },
}


def log(msg: str) -> None:
    print(msg, flush=True)


def should_drop(name: str) -> bool:
    if name in DROP_EXACT:
        return True
    return any(name.startswith(p) for p in DROP_PREFIXES)


def is_loose(name: str) -> bool:
    return any(name.startswith(p) for p in KEEP_LOOSE)


def world_bounds(objs):
    mins = Vector((1e9, 1e9, 1e9))
    maxs = Vector((-1e9, -1e9, -1e9))
    count = 0
    for o in objs:
        if o.type != "MESH":
            continue
        for c in o.bound_box:
            v = o.matrix_world @ Vector(c)
            mins.x, mins.y, mins.z = min(mins.x, v.x), min(mins.y, v.y), min(mins.z, v.z)
            maxs.x, maxs.y, maxs.z = max(maxs.x, v.x), max(maxs.y, v.y), max(maxs.z, v.z)
            count += 1
    if not count:
        return None
    return mins, maxs


def apply_matrix(objs, matrix: Matrix) -> None:
    for o in objs:
        o.matrix_world = matrix @ o.matrix_world


def convert_scene_to_game_axes() -> None:
    """Bake (x, y, z)_blender -> (x, z, y)_game in world space."""
    conv = Matrix((
        (1.0, 0.0, 0.0, 0.0),
        (0.0, 0.0, 1.0, 0.0),
        (0.0, 1.0, 0.0, 0.0),
        (0.0, 0.0, 0.0, 1.0),
    ))
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    apply_matrix(meshes, conv)
    bpy.ops.object.select_all(action="DESELECT")
    for o in meshes:
        o.select_set(True)
    if meshes:
        bpy.context.view_layer.objects.active = meshes[0]
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)


def fit_to_aabb(objs, center, size) -> None:
    """Scale xz to fit the registered AABB; do not squash height; sit on the floor."""
    bb = world_bounds(objs)
    if bb is None:
        return
    mins, maxs = bb
    src = Vector((
        max(maxs.x - mins.x, 1e-4),
        max(maxs.y - mins.y, 1e-4),
        max(maxs.z - mins.z, 1e-4),
    ))
    src_c = (mins + maxs) * 0.5
    # Never upscale; only shrink xz if we spilled out of the box. Height is uncapped
    # except for a soft visual limit used to avoid accidental giant meshes.
    sx = min(size[0] / src.x, 1.0)
    sz = min(size[2] / src.z, 1.0)
    sy = 1.0 if src.y <= size[1] * 1.25 else min(size[1] / src.y, 1.0)
    scale = Matrix.Diagonal((sx, sy, sz, 1.0))
    dst_c = Vector((center[0], src_c.y * sy + (mins.y * (1.0 - sy)), center[2]))
    # Place xz on the AABB center; keep the scaled footprint on the floor (y=0)
    t1 = Matrix.Translation(-src_c)
    t2 = Matrix.Translation(Vector((center[0], 0.0, center[2])))
    # After scale about src_c, bottom is at: center_y_tmp + sy * (mins.y - src_c.y)
    # We instead translate so bottom sits at 0:
    apply_matrix(objs, scale @ t1)
    bb2 = world_bounds(objs)
    if bb2:
        mins2, maxs2 = bb2
        mid2 = (mins2 + maxs2) * 0.5
        apply_matrix(objs, Matrix.Translation((
            center[0] - mid2.x,
            -mins2.y,
            center[2] - mid2.z,
        )))
    bb3 = world_bounds(objs)
    log(f"  fitted {objs[0].name if objs else '?'} x{len(objs)} scale=({sx:.3f},{sy:.3f},{sz:.3f}) -> {bb3}")
    if bb3:
        mins3, maxs3 = bb3
        hx, hz = size[0] / 2, size[2] / 2
        cx, cz = center[0], center[2]
        spill = []
        if mins3.x < cx - hx - 0.002:
            spill.append(f"xmin {mins3.x:.3f} < {cx - hx:.3f}")
        if maxs3.x > cx + hx + 0.002:
            spill.append(f"xmax {maxs3.x:.3f} > {cx + hx:.3f}")
        if mins3.z < cz - hz - 0.002:
            spill.append(f"zmin {mins3.z:.3f} < {cz - hz:.3f}")
        if maxs3.z > cz + hz + 0.002:
            spill.append(f"zmax {maxs3.z:.3f} > {cz + hz:.3f}")
        if spill:
            log(f"  WARNING xz spill {objs[0].name}: {', '.join(spill)}")


def delete_dropped() -> None:
    remove = [
        o for o in list(bpy.data.objects)
        if should_drop(o.name) or o.type in {"LIGHT", "CAMERA", "EMPTY"}
    ]
    for o in remove:
        bpy.data.objects.remove(o, do_unlink=True)
    log(f"removed {len(remove)} objects")


def export_glb(path: Path) -> None:
    # Same bake-back as the cabin exporter so glTF yup yields game (x, up, +door).
    conv_back = Matrix((
        (1.0, 0.0, 0.0, 0.0),
        (0.0, 0.0, 1.0, 0.0),
        (0.0, 1.0, 0.0, 0.0),
        (0.0, 0.0, 0.0, 1.0),
    ))
    flip_y = Matrix.Diagonal((1.0, -1.0, 1.0, 1.0))
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    apply_matrix(meshes, flip_y @ conv_back)
    bpy.ops.object.select_all(action="DESELECT")
    for o in meshes:
        o.select_set(True)
        o.hide_set(False)
        o.hide_viewport = False
        o.hide_render = False
    if meshes:
        bpy.context.view_layer.objects.active = meshes[0]
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(path),
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_cameras=False,
        export_lights=False,
        export_extras=False,
        export_animations=False,
        export_skins=False,
        export_morph=False,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_image_format="AUTO",
    )
    log(f"exported {path} ({path.stat().st_size} bytes)")


def main() -> int:
    log(f"loading {BLEND}")
    bpy.ops.wm.open_mainfile(filepath=str(BLEND))
    delete_dropped()
    convert_scene_to_game_axes()

    remaining = [o for o in bpy.data.objects if o.type == "MESH"]
    log(f"remaining meshes: {len(remaining)}")

    used = set()
    for name, spec in GROUPS.items():
        objs = [o for o in remaining if spec["match"](o.name)]
        for o in objs:
            used.add(o.name)
        log(f"group {name}: {len(objs)} meshes")
        if objs:
            fit_to_aabb(objs, spec["center"], spec["size"])

    leftover = [o.name for o in remaining if o.name not in used]
    kept = []
    dropped_loose = []
    for n in leftover:
        if is_loose(n):
            kept.append(n)
        else:
            dropped_loose.append(n)
            o = bpy.data.objects.get(n)
            if o:
                bpy.data.objects.remove(o, do_unlink=True)
    if kept:
        log(f"kept loose (unfitted): {kept}")
    if dropped_loose:
        log(f"dropped leftover: {dropped_loose}")

    for name, spec in GROUPS.items():
        objs = [o for o in bpy.data.objects if o.type == "MESH" and spec["match"](o.name)]
        bb = world_bounds(objs)
        log(f"FINAL game-space {name}: {bb}")

    bpy.ops.wm.save_as_mainfile(filepath=str(OUT_BLEND))
    log(f"saved {OUT_BLEND}")
    export_glb(OUT_GLB)
    return 0


if __name__ == "__main__":
    sys.exit(main())
