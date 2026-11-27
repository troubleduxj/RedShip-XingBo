# Cabin interior v2

## State

`interior_v2` 已经覆盖**全部 20 个舱室**（见 `src/ship3d/scene/interior_v2/overrides.ts` 的 `V2_ROOM_IDS`），
并且**已经是默认路径**（`variant.ts` 返回 `'v2'`）。v1 只作为回滚入口保留。

`gym` / `briefing` / `landing_bay` 三间没有 v1 版本（v4.5 舱位重排新增），
`ROOM_PROPS` 里无条件指向 v2，所以 v1 路径本身是「v1 为主 + 这三间 v2」的混合。

> v4.5 起 galley 已并入 mess（厨房 + 餐厅同一舱），旧文档里的独立 galley 舱不存在了。

## Old vs new path

| Path | When | Code |
|------|------|------|
| **v2（默认）** | OBS `/?page=ship` | `src/ship3d/scene/interior_v2/`，20 间全量覆盖 |
| **v1（回滚）** | `/?page=ship&interior=v1` | `src/ship3d/scene/interior/` |

其它入口：`localStorage.setItem('redship.interior','v1')` 可让本机长期回退；URL query 优先。

## 下一步：删 v1（等目视验收）

1. 按 [cabin-interior-v2-acceptance.md](cabin-interior-v2-acceptance.md) 过一遍 20 舱（现在默认就是 v2，直接看即可）。
2. 验收通过后删掉 `src/ship3d/scene/interior/`（约 4.3k 行）、`V2_ROOM_PROPS` 合并逻辑与 `variant.ts`，
   只留一套 `ROOM_PROPS`，并去掉 `interior` 参数。
3. 若验收发现问题，先在 `interior=v1` 上继续播，修完再删。

## Art pipeline

- Blender 源工程：`art/ship/interior_v2/blender-*/`
- 参考图：`art/ship/interior_v2/ref/`
- 运行时 GLB：`public/models/*.glb`（Git LFS）。舱内家具按舱命名：`bridge.glb`、`mess.glb`、`cold_store.glb`、`water_storage.glb`…

## Performance targets

- OBS 源 60 fps（go-live profile）
- 三个重点舱（bridge / mess / medbay）在剖面镜头下无 z-fighting / 明显穿模
- detail 层只放小件；结构件合批（`StaticBatch`）保持稳定
