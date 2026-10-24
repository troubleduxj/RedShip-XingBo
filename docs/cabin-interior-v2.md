# Cabin interior v2

## Scope
Rooms upgraded: **bridge**, **mess**, **galley**.
Not in scope: hydro, private cabins, Unity rewrite. Dome optional stretch only.

## Old vs new path
| Path | When | Code |
|------|------|------|
| **Old (default)** | MVP / OBS `/?page=ship` | `src/ship3d/scene/interior/` |
| **New (v2)** | `/?page=ship&interior=v2` | `src/ship3d/scene/interior_v2/` overrides bridge/mess/galley; other rooms stay old |

Hull GLB (`public/models/xingbo.glb`) and crew assets unchanged on both paths.

## How to switch
- **Old (OBS main):** `/?page=ship` (+ optional `layout=portrait|landscape`)
- **New:** `/?page=ship&interior=v2` (combine with `layout` / `debug=1`)
- Optional: `localStorage.setItem('redship.interior','v2')` ? URL query wins when present.

Default remains **old** so OBS Browser Source without the query is unchanged.

## Art pipeline
- Blender: `art/ship/interior_v2/`
- Refs: `art/ship/interior_v2/ref/` (KF05 / KF06 / KF12)
- Runtime GLBs (optional later): `public/models/interior_v2/{bridge,mess,galley}.glb`

## Performance targets
- OBS ? **60 fps** on go-live profile
- No obvious z-fighting / clipping in cutaway focus for the three rooms
- Denser detail stays in `detail` layer; structure batches stay stable
