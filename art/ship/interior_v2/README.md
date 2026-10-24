# interior_v2 ? Blender sources (bridge / mess / galley)

## Scope (this sprint)
Hard gate: **bridge**, **mess**, **galley** only.
Out of scope: hydro, cabins, dome (optional stretch, not required).

## Visual refs (used-future / sci-fi realistic)
Stills under `ref/`:
- `KF05-bridge.jpg` ? bridge
- `KF06-dining.jpg` ? mess
- `KF12-galley.jpg` ? galley

Palette: deep-grey metal panels + dark-red / amber accents. Not glossy white sci-fi.

## Source ? export
1. Author in Blender under this folder (one `.blend` per room or a shared collection file).
2. Export glTF Binary (`.glb`) with:
   - Apply modifiers, +Y up / -Z forward (glTF default)
   - Embed textures; keep PBR metal/rough
   - Deduplicate materials; avoid unnecessary lights/cameras in export
3. Copy runtime assets to `public/models/interior_v2/`:
   - `bridge.glb`
   - `mess.glb`
   - `galley.glb`

## Runtime
- Procedural R3F v2 props: `src/ship3d/scene/interior_v2/`
- Optional GLBs from `/models/interior_v2/...` when present; hull `xingbo.glb` never replaced.
- Enable: `/?page=ship&interior=v2`
