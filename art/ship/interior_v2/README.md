# interior · Blender 源工程

舱内家具的 Blender 源文件与导出脚本。运行时加载的是 `public/models/*.glb`（Git LFS），
这里保存的是可重新导出的源工程。

## 目录

| 目录 | 舱 |
|---|---|
| `blender-bridge/` | 舰桥 |
| `blender-cabin/` | 船员居住舱 |
| `blender-doors/` | 压力门 |
| `blender-elevator/` | 电梯轿厢 / 层门 |
| `blender-medbay/` | 医疗舱 |
| `blender-rooms/` | 其余舱（hydro / mess / workshop / cold_store / core …） |
| `ref/` | 视觉参考图 |
| `qa/` | 渲染检查图（gitignore，体积大） |

## 源 → 导出

1. 在本目录下的 `.blend` 里改模型（一舱一个工程，或共用 collection）。
2. 导出 glTF Binary（`.glb`）：
   - 应用修改器；按舱的局部坐标导出（原点 = 舱中心 / 地板，与 `roomFrame()` 对齐）
   - 贴图内嵌，保留 PBR metal/rough
   - 去重材质；不要导出灯光 / 相机
3. 把导出的文件放到 `public/models/<room>.glb`，并在 `src/ship3d/scene/interior/props/`
   里加/改对应的 `*Glb.tsx`（`useGLTF` 的路径写死在这里）。

> 坐标必须与 `furnLocal(room, id)` 的世界坐标一致：GUI 里看着对、导进场景错位，
> 九成是导出时没把原点对到舱中心。`mess.glb` 里 `TableTop` / `bench_Seat` 的顶点中心
> 和 `ship.config` 的 `FURNITURE.mess` 是同一套值，可以拿来对表。

## 运行时

- 结构层（墙 / 门 / 廊道 / 电梯）：`src/ship3d/scene/interior/` 的程序化几何
- 家具：`props/*Glb.tsx`（Blender）+ `props/*V2.tsx`（程序化兜底 / 细节）
- 舱室 → 组件映射：`src/ship3d/scene/interior/roomProps.ts`
