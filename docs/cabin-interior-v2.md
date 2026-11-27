# Cabin interior v2

## State

`interior_v2` 已经覆盖**全部 20 个舱室**（见 `src/ship3d/scene/interior_v2/overrides.ts` 的 `V2_ROOM_IDS`）。
仍然默认走 v1 只是为了让不带参数的 OBS 源保持原样，不代表 v2 还没做完。

`gym` / `briefing` / `landing_bay` 三间没有 v1 版本（v4.5 舱位重排新增），
`ROOM_PROPS` 里无条件指向 v2，所以 v1 路径本身已经是「v1 为主 + 这三间 v2」的混合。

> v4.5 起 galley 已并入 mess（厨房 + 餐厅同一舱），旧文档里的独立 galley 舱不存在了。

## Old vs new path

| Path | When | Code |
|------|------|------|
| **v1（当前默认）** | OBS `/?page=ship` | `src/ship3d/scene/interior/` |
| **v2** | `/?page=ship&interior=v2` | `src/ship3d/scene/interior_v2/`，20 间全量覆盖 |

其它入口：`localStorage.setItem('redship.interior','v2')`；URL query 优先。

## 切默认（待办，需要一次目视验收）

v2 全量覆盖之后，收敛只剩三步，建议在同一个提交里做完：

1. 把 `src/ship3d/scene/interior_v2/variant.ts` 的默认值从 `'v1'` 改成 `'v2'`（保留 `interior=v1` 作为回滚入口一个版本）。
2. 用 OBS 竖屏 / 横屏各录一段：剖面、单舱、跟随、监控墙四种镜头无穿模 / z-fighting / 机位被家具挡住。
3. 验收通过后删掉 `src/ship3d/scene/interior/`（约 4.3k 行）与 `V2_ROOM_PROPS` 的合并逻辑，只留一套 `ROOM_PROPS`。

## Art pipeline

- Blender 源工程：`art/ship/interior_v2/blender-*/`
- 参考图：`art/ship/interior_v2/ref/`
- 运行时 GLB：`public/models/*.glb`（Git LFS）。舱内家具按舱命名：`bridge.glb`、`mess.glb`、`cold_store.glb`、`water_storage.glb`…

## Performance targets

- OBS 源 60 fps（go-live profile）
- 三个重点舱（bridge / mess / medbay）在剖面镜头下无 z-fighting / 明显穿模
- detail 层只放小件；结构件合批（`StaticBatch`）保持稳定
