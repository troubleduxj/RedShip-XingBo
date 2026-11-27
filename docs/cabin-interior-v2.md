# 舱内（interior）

**只有一套实现。** v1（`scene/interior/` 的旧道具 + `scene/interior_v2/` 的变体开关）已经删除，
现在 `src/ship3d/scene/interior/` 同时是：

- 船体结构层：`layout.ts` / `geometry.ts` / `RoomShell` / `Doors` / `Corridor` / `Fillers` / 电梯 / 遮罩
- 每舱道具：`props/*V2.tsx`、`props/*Glb.tsx`（Blender 导出的家具），由 `roomProps.ts` 按 `RoomId` 映射

`RoomId` 与 `ROOM_PROPS` 必须一一对应：少了键 tsc 会报，多出来的键由 `__tests__/roomProps.test.ts` 兜住。

> v4.5 起 galley 已并入 mess（厨房 + 餐厅同一舱）；`security` / `armory` / `dome` / `nav` / `washroom`
> 要么并入相邻舱，要么降级为外观件，都不再有独立舱位。

## 资产

- Blender 源工程：`art/ship/interior_v2/blender-*/`
- 参考图：`art/ship/interior_v2/ref/`
- 运行时 GLB：`public/models/*.glb`（Git LFS）。家具按舱命名：`bridge.glb`、`mess.glb`、`cold_store.glb`、`water_storage.glb`…
  新增 GLB 必须同时提交 `public/models/<room>.glb` 与对应的 `*Glb.tsx`，否则页面能开、舱内是空的。

## 检查

- `npm run typecheck`：`RoomId` 改名 / 增删会立刻暴露
- `npm run smoke`：会断言 `/models/*.glb` 没有 404（模型没入库时是唯一能发现的自动化手段）
- 逐舱人工检查见 [cabin-interior-v2-acceptance.md](cabin-interior-v2-acceptance.md)

## 性能目标

- OBS 源 60 fps（go-live profile）
- 三个重点舱（bridge / mess / medbay）在剖面镜头下无 z-fighting / 明显穿模
- detail 层只放小件；结构件合批（`StaticBatch`）保持稳定
