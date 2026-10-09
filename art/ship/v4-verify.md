# 星泊号 v4.2 自查证据（第 2 轮：修复 v4.2-review 的 4 条 findings）

> v4.3 一节放在最前面，v4.2 的证据在它后面，没有改动。

## v4.3 定稿小修与烘焙

- 轮次判断：`.agents/tasks/p2b-review.json` 不存在，所以这是第一次迭代，下面的工作全部从头做。
- 依据：`xingbo_v4_decks.md` 文末“外观模型需要的配合调整”表。做到一半时有两条和外观规格冲突，已经发 warning 请用户决定，用户的答复已同步写回甲板表（v4.3 修订）：(1) 右舷舰名整体上移到 A 层高度，Z ≈ 3；(2) 前起落架改为向前折叠，铰点约 X 35.5，舱体必须在 X ≥ 35.35，C 层船首侧 3 间居住舱压缩到 3.1 m，C 层窗位改为 27.55 / 30.65 / 33.75。下面的实现都按答复后的甲板表来做。
- 工作区不是 git 仓库（`git status` 报 not a git repository），所以没有 commit。改动以本节和 `xb_lib/params.py` 为准。
- 新增脚本：`bake_xingbo.py`（烘焙 / 导出 / 检查三段）。另外 `build_xingbo.py` 末尾的 `main()` 现在只在直接运行时执行，方便被其他脚本 import。

### 第一部分：定稿小修

| # | 小修 | 改动 | 自查结论 | 预览图 |
|---|---|---|---|---|
| 1a | 对接环 / 舱盖 | `DOCK_X` 15.3→19.3，`HATCH_X` 20.5→24.7。舱盖如果保持 R 0.85，警示环会压到观星泡底座（底座从 X 25.58 开始），所以 `HATCH_R` 改为 0.7，外环收窄，外缘到 X 25.52。原来在 X 17.6 的检修舱 BAY 07 挪到对接环原来的位置 X 14.4–16.1。前段走道改到 X 14.2–16.9，避开对接环。`HATCH A-2`、`BAY 07`、`WALKWAY` 字样跟着移动。 | 对接环在安保室上方，舱盖在升降井上方，两者之间以及舱盖和观星泡之间互不重叠。 | preview/xingbo_v4_top.png、preview/xingbo_v4_hero_front.png |
| 1b | 前起落架 | 按用户答复：fl / fr 改为**向前折叠**（`fd` +1），铰点 X 36.2、Z −2.60。新增 `GEAR_BAY_FIT`，舱体尺寸按收起后的腿实测来定，不再用固定的 BAY_AFT / BAY_FWD。新增 `GEAR_CEIL_MAX` −1.6，舱顶压在舰桥地板 −1.4 以下。船首下颌往上收，为了让腿收得进去，前腿做了三处缩短：膝部前伸 1.8→1.3 m（`GEAR_KNEE_X_FRONT`），膝部向内收 0.6 m（`GEAR_KNEE_Y_FRONT`），脚垫 Ø2.8→2.5 m。转向铰附近的拉杆、作动筒和顶座都贴近铰点，收起时不会转到舱顶上面去。舱壁下沿改为跟随船体蒙皮，不再是平底盒子；舱内肋条和警示带只放在蒙皮以内。舱门材质跟随所在区域（腰带 / 腹部）。腹部两个通风格栅从 X 35.6 挪到 X 31.6。`bay_box` 里加了断言：舱体后端 < 35.35 时直接报错。 | 实测包络（帧 0 收起）：舱体 X 35.43 → 41.11，Y ±1.6 → ±4.8，舱顶 Z −1.60，舱底沿蒙皮约 Z −4.93 → −2.1。收起的腿占 X 35.57 → 41.01，Y ±1.60 → ±4.61，Z −3.56 → −1.65，各处都在蒙皮以内，最小余量 0.105 m，出现在 X 40.89、Y ±3.59。着陆时（帧 60）前脚垫落在 X 34.89 → 37.51，鞋底 Z −10.40。舱体整体在 X 35.3 之前，不侵入居住舱。舱顶低于舰桥地板。和座舱玻璃（在船体上方）、火种库（X ≤ 30.4）、腹部灯和圆顶都没有冲突。后起落架没有改动。 | preview/xingbo_v4_bottom.png、preview/xingbo_v4_landed.png、preview/xingbo_v4_stbd.png |
| 1c | 餐厅窗带 | `DINING_BANDS` 只保留 B 层那条。原来誓约红腰线在这里断开，是为了给 C 层窗带让位，现在这一段补上了，腰线连续。 | 右舷只有一条 B 层全景窗带。 | preview/xingbo_v4_stbd.png |
| 1d | 舷窗 | C 层 6 扇窗 X 12.75 / 16.25 / 19.75 / 27.55 / 30.65 / 33.75（按答复后的居住舱中心）。B 层 18.6 / 19.9（医疗舱）、27.0 / 28.0（厨房）。`A_BAND_X` 29.8 → 34.6。 | 窗都在右舷。A 层窗带和上方的 RCS（X 34.4，环角 130°，Z 4.1）、背部舱口都不重叠。 | preview/xingbo_v4_stbd.png、preview/xingbo_v4_hero_front.png |
| 1e | 右舷舰名 | 按用户答复，右舷舰名 X 18 → 28，基线 Z 0.5→3.0（`NAME_Z_STBD`），字号不变。小字"源自 红船 · RED ARK"移到舰名下方，否则会压到背部的 XB-01。背部右侧的 XB-01 从 Y −5.25 往内挪到 Y −4.05。左舷不变。 | B 层 4 扇窗在舰名下方露出来。舰名、小字、背部 XB-01 三者分开。 | preview/xingbo_v4_stbd.png、preview/xingbo_v4_hero_front.png |
| 2 | 喷口发光 | 内壁 GLOW 曲线 `0.06+0.94·t^2.8` → `0.2+0.8·t^1.8`。发光强度 = 2.2 次幂 × 1.8（`emit_mat` 新增 `gpow`）。深处颜色 #A8D2FF，出口颜色 #1A46B0，介于 v4.1 的 #1F4FB0 和 v4.2 的 #12307A 之间。尾锥强度 1.5→0.9，颜色 #8EC0FF → #14204A，底色 #0E1014。03 号仍然没有发光材质。调试时把内壁临时染成红色，确认 3/4 视角里亮的那一圈确实是内壁。上一轮读成“银锥”，是因为内壁整片过曝发白。 | 01、02、04 号和主喷口在 3/4 后视里，都是深处偏白、往出口逐渐变成饱和蓝的喷管光，尾锥是深色剪影。亮度比 v4.1 的白盘低，比 v4.2 的全黑高。03 号熄火。 | preview/xingbo_v4_hero_rear.png、preview/xingbo_v4_rear.png |
| 3 | 腰带 / 腹部隔热瓦 | 新材质 `tile_mat` 替换原来的 `panel_mat`。瓦片尺寸有三档：每个大格（腰带 2.0 m，腹部 1.6 m）有 55% 的概率拆成 2×2，拆出来的格里再有 30% 拆成 4×4。格线是 6–18 mm 的浅灰缝（#8A8E92，混合 0.22–0.28），不再是黑线。每块瓦的明度在 ±8–10% 内浮动，并带一点冷暖偏色。约 3% 是偏浅的更换瓦，约 3.5% 偏深。侧面有向下的流痕，腹部有沿 X 方向的尾流 / 油污条纹，另外叠了大块烟熏斑。凹凸加了瓦缝下沉和瓦片高低不平。腰带 #5E636B、腹部 #3B3F45，两者明度拉开一档。 | 侧视里腰带读成一条中灰色的带。仰视里腹部更深，瓦片大小错落，有污渍和流痕，不再像等距瓷砖。 | preview/xingbo_v4_stbd.png、preview/xingbo_v4_bottom.png、preview/xingbo_v4_landed.png |
| 4 | 尾肩“爪痕” | 先拍近景查明来源：“爪痕”就是 03 号挂架根部的撕裂。它由一条笔直的黑缝、紧挨着的一道深色箍、三根横跨裂口的直管束和 7 根跨缝的直导管组成，所以看上去像几道平行划痕。改法：损坏挂架不再加根部箍和根部管束；裂口两侧的边缘改成交错的锯齿（`rag_y`）；两侧加了向上、向后翻卷的蒙皮碎片（`_curled_lips`），表面是白漆，背面是灼黑；跨缝导管改成 3 根垂在裂口里面的线缆；新增一个熏黑 / 热变色的 FX 区域（半径 3.8 m）。R4 要求“根部撕裂、管线外露”，所以伤痕保留，没有直接去掉。 | 读成被乱流撕开、边缘翻卷、带灼痕的根部裂口，不再像整齐的划痕。 | preview/xingbo_v4_hero_front.png、preview/xingbo_v4_top.png、preview/xingbo_v4_hero_rear.png |

#### 渲染与重新导入（第一部分）

命令：`blender -b --factory-startup -P build_xingbo.py`（2026-10-05 07:14 开始，07:31 结束，几何 16.4 s，导出 333,412 三角面）。

| 图 | 原图（字节） | 预览（字节） | 秒 |
|---|---|---|---|
| 正视 | xingbo_v4_front.png 1,319,553 | preview/xingbo_v4_front.png 874,018 | 28.8 |
| 后视 | xingbo_v4_rear.png 1,369,639 | preview/xingbo_v4_rear.png 911,450 | 23.0 |
| 右舷 | xingbo_v4_stbd.png 790,978 | preview/xingbo_v4_stbd.png 523,345 | 18.1 |
| 左舷 | xingbo_v4_port.png 746,329 | preview/xingbo_v4_port.png 494,689 | 17.4 |
| 俯视 | xingbo_v4_top.png 1,116,140 | preview/xingbo_v4_top.png 731,756 | 21.1 |
| 仰视 | xingbo_v4_bottom.png 1,111,908 | preview/xingbo_v4_bottom.png 729,851 | 20.4 |
| 3/4 前视 | xingbo_v4_hero_front.png 1,613,192 | preview/xingbo_v4_hero_front.png 768,669 | 36.4 |
| 3/4 后视 | xingbo_v4_hero_rear.png 1,542,579 | preview/xingbo_v4_hero_rear.png 728,521 | 34.0 |
| 着陆 | xingbo_v4_landed.png 2,068,397 | preview/xingbo_v4_landed.png 972,851 | 61.0 |
| 拼版 | xingbo_v4_sheet.png 3,695,799 | preview/xingbo_v4_sheet.jpg 192,741 | — |

所有 png 都 ≤ 4 MB（最大是拼版，3.70 MB），预览都 ≤ 1 MB（最大 972,851 字节）。

命令：`blender -b --factory-startup -P build_xingbo.py -- --verify`。重新导入 `xingbo_v4.glb`，结果写在 `_glb_stats.json`：89 个对象（80 个 mesh、9 个 empty），333,412 三角面。13 个 ANCHOR_* 都在：beacon、5 个 exhaust、4 个 intake、2 个 navlight、spark_damaged。20 个 GEAR_* 都在，层级是 GEAR_x → _oleo → _foot，舱门没有父级。动作 `gear_deploy` 有 20 个通道、作用于 20 个节点。

### 第二部分：烘焙与直播 glb

命令：`blender -b --factory-startup -P bake_xingbo.py -- --bake --export --check --no-ready`（07:32 开始，07:43 结束）。之后又跑了一次 `blender -b --factory-startup -P bake_xingbo.py -- --export`，这次写出最终文件和 READY.json（07:46:17）。正式运行之前用 `-- --quick`（1/4 尺寸）把整条流水线试跑过一遍，试跑的产物都写在 `_tmp/` 下，已经删除。

**处理流程**（`bake_xingbo.py` 阶段 A）：打开 `xingbo_v4.blend`，停在第 0 帧，应用全部修改器（细分、倒角、加权法线、起落架舱布尔）。删除舞台和布尔切割体。从静态部件里分离出窗玻璃，合成 `GLASS_windows`。分离出全部 E_* 面：尾锥并入对应引擎的 `EMI_exhaust_<名>`，垂尾顶灯并入 `EMI_hull_lamps`。船名和字样只保留朝外的那一面字顶（字的侧壁和贴着船体的背面看不到），面数约 4.5 万 → 1.6 万（日志：DECAL_stencils 28,446 → 9,858，DECAL_name_port 8,467 → 2,823，右舷相同）。静态部件合并成 3 个对象：`XB_hull`（船体、棱线、填角、垂尾、红腰线、座舱红边）、`XB_engines`（4 个引擎舱、主喷口、挂架）、`XB_details`（其余全部）。起落架 20 个对象保持独立，共用一张图集。所有对象都用 Smart UV Project（60°），起落架和自发光的多个对象一起展开、打包进同一张图。

**烘焙设置**：Cycles，CPU，Ryzen 7 PRO 5850U（8 核 16 线程），没有降噪。底色、粗糙度、金属度这三个通道的做法是：把 Principled 对应的输入接到 Emission 上，按 EMIT 类型烘焙（8 采样），这样程序化磨损、热变色、FX 灼痕 / 霜 / 烟熏、着色器内的 AO 污垢都会进到贴图里。法线用切线空间 NORMAL 烘焙（4 采样），程序化凹凸转成法线贴图。AO 单独烘焙（32 采样，距离 1.2 m），起落架烘 AO 时把其他对象隐藏，否则收在舱里会烘成全黑。合成方式：ORM 贴图 R = AO、G = 粗糙度、B = 金属度；AO 再按 50% 乘进底色。自发光图集按 EMIT 烘焙"发光颜色 × 强度 / 默认强度"，喷口的深处→出口渐变、尾锥渐变、生态中庭的树叶纹理、餐厅的室内明暗都保留了下来。材质里的强度是常数，网页可以直接调。

| 图集 | 底色 | 法线 | ORM | 耗时（底 / 粗 / 金 / 法 / AO，秒） |
|---|---|---|---|---|
| BAKE_hull | 4096 | 4096 | 2048 | 62.7 / 10.3 / 1.7 / 95.0 / 181.4 |
| BAKE_engines | 4096 | 2048 | 2048 | 14.6 / 2.6 / 1.2 / 3.1 / 35.8 |
| BAKE_details | 4096 | 2048 | 2048 | 11.7 / 2.1 / 1.3 / 1.8 / 27.1 |
| BAKE_gear | 2048 | 1024 | 1024 | 26.9 / 10.5 / 7.3 / 5.6 / 18.0 |
| XB_emit_color（喷口内壁 / 喷口芯 / 尾锥 / 中庭 / 餐厅） | 1024 | — | — | 1.9 |

烘焙阶段共 541 s（准备 3.6 s，UV 合计 < 1 s），导出 17.7 s，检查阶段 77 s（含两张图的渲染）。烘焙好的 PNG 和 `xingbo_baked.blend` 留在 `art/ship/_bake/`，以后只重新导出时不用再烘焙。耗时明细见 `_bake/bake_log.json`。

**导出结果**：`art/ship/export/xingbo_web.glb`。先写成 `xingbo_web._tmp.glb`，写完再改名，然后写 `READY.json`。

- 文件 19,295,260 字节（18.4 MB，上限 25 MB）。几何约 13.3 MB，贴图 5.9 MB：WebP，质量 86，扩展 `EXT_texture_webp`。没有用 Draco。顶点色（FX / GLOW）没有导出，它们的效果已经烘进贴图。
- 三角面 288,848（上限 40 万）。节点 55 个：46 个 mesh，9 个 empty。
- 材质：`BAKE_hull`、`BAKE_engines`、`BAKE_details`、`BAKE_gear`，每个都有 baseColor、metallicRoughness、normal、occlusion 四张贴图；玻璃 `M_Glass`、`M_GlassBubble`、`M_GlassWin`（alpha 混合）；18 个自发光材质 `EMIT_windows`、`EMIT_intake`、`EMIT_exhaust`、`EMIT_exhaust_core`、`EMIT_exhaust_cone`、`EMIT_beacon`、`EMIT_navlight_port`、`EMIT_navlight_stbd`、`EMIT_fin_grille`、`EMIT_bow_lamps`、`EMIT_vault_tanks`、`EMIT_atrium`、`EMIT_dining`、`EMIT_dome_interior`、`EMIT_hull_lamps`、`EMIT_status_red`、`EMIT_airlock_lamp`、`EMIT_ember_damaged`。每个自发光材质的 extras 里都写了 `xb_purpose`、`xb_emissive_color`、`xb_default_strength`。
- 保持独立的对象：GEAR_* ×12 加 GEAR_DOOR_* ×8；舷窗 `EMI_windows`；进气环 `ANCHOR_intake_*` ×3；喷口 `EMI_exhaust_main/upper_port/lower_port/lower_stbd`（含尾锥）；信标 `ANCHOR_beacon`；航行灯 `EMI_navlights`；垂尾格栅 `EMI_fin_grille`；船首蓝灯 `EMI_bow_lamps`；储存罐发光 `EMI_cryo_tanks`；以及中庭、餐厅、观星泡、船体灯、气闸灯、余烬。
- 锚点：13 个 ANCHOR_*，和 v4 完全相同。GEAR 层级不变。`gear_deploy` 有 20 个通道。默认姿态是第 0 帧，起落架收起。
- 坐标说明写在 READY.json 里：glTF 是 Y 轴朝上，Blender 的 (x, y, z) 对应 glTF 的 (x, z, −y)，即船首 +X、上方 +Y、右舷 +Z、左舷 −Z，单位米。

**重新导入**：检查阶段新建空场景（factory settings），只导入 `xingbo_web.glb`。结果写在 `_bake/reimport_stats.json`：55 个对象（46 个 mesh、9 个 empty），288,848 三角面，ANCHOR / GEAR 列表和父子关系与 READY.json 一致，动作 `gear_deploy`（rotation_quaternion）在，13 张贴图的尺寸也和上表一致。

**对比图**：用导入后的材质（没有任何程序化节点），按 hero_front / hero_rear 的机位和灯光渲染（EEVEE，96 采样，带 bloom）。
- `renders/v4/baked_check_front.png`（1,626,644 字节，34.7 s），预览 `preview/baked_check_front.png`（775,449 字节）
- `renders/v4/baked_check_rear.png`（1,516,353 字节，30.6 s），预览 `preview/baked_check_rear.png`（715,923 字节）
- 和 `preview/xingbo_v4_hero_front.png`、`preview/xingbo_v4_hero_rear.png` 对比：面板明暗和分割线、白漆污垢、03 号掉漆露出的底漆和金属、挂架根部的撕裂和灼痕、腰带瓦片的大小变化和流痕、尾段热变色、喷口由深到浅的蓝光、生态中庭的树叶纹理都还在，整体观感接近。差别有三处：喷口鱼鳞片的紫 / 金热变色比程序化版暗，因为这些小岛贴图分辨率低，AO 又乘进了底色；板缝在近景里略软；程序化版船体上的 0.15 清漆层没有导出。

### 已知限制

- 前起落架收起时，最小余量出现在前外角，离蒙皮只有 0.105 m，而舱门内侧加强筋厚 0.2 m，所以门关上后，加强筋会和膝部挡板在舱内互相穿插。外面看不到，开门的动画也看不到。舱体外缘在 X 40–41 处顺着下颌往上走，侧视里能看到那段警示条向上弯。
- 后起落架没有修改：收起时拉杆仍会转到船体内部 Z 0.3 的高度（位于聚变核心区，v4.2 起就是这样），外部看不到。
- 舱盖半径从 0.85 改为 0.7，原因见 1a。
- 烘焙版：喷口鱼鳞片偏暗；`XB_details` 和 `XB_engines` 的图集里有大量很小的岛，所以小部件的贴图精度低（远景可以，近景偏糊）；从缩略图目测，图集空白率约 30–40%，还有压缩空间。程序化版的清漆层（船体 0.15）和 FX 顶点色都没有导出。玻璃的 coat 用的是 `KHR_materials_clearcoat`。
- glTF 导出器会把发光强度折算一部分到 emissiveFactor 里，所以 READY.json 里 `EMIT_fin_grille` 的 strength 是 2.24，不是 3.0，颜色和强度的乘积不变。
- AO 已经按 50% 乘进底色，同时也放在了 occlusion 通道。网页如果再开 aoMap，暗部会叠加，需要把 aoMapIntensity 调低，或者不开。
- 改了外观但不属于甲板表的地方：右舷背部 XB-01 内移，右舷小字移到舰名下方，誓约红腰线补齐，腹部通风格栅前移，BAY 07 和前段走道挪位。这些都是为了配合甲板表的调整，避免部件互相重叠。

- 轮次判断：`v4.2-review.json` 存在，这是 v4.2 第 2 轮。读了 `v4.2-review.json` 和 `v4.2-review.md`，在第 1 轮脚本上逐条修复，没有重写。
- 依据：`xingbo_v4_spec.md`「v4.2 修订」R9、R10（规格未修改）。参考图 `reference/demo.png` 本轮开始前实际查看过，重点对照了正视、后视里短翼抱住引擎舱的效果。
- 最终构建：`blender -b -P build_xingbo.py` 一次跑完，2026-10-04 21:22:00 开始、21:27:55 结束（几何 16.3 s）→ .blend → .glb → 9 张图 → 拼版。之后跑 `-- --verify` 写出 `_glb_stats.json`。下面的数字都来自这一次运行。
- 迭代用的 `_quick_*` 图、render_log 中的 `_quick_*` 条目和调试脚本 `_tmp/dbg_cone.py` 已删除。

## 4 条 findings 的修复

| # | Finding | 修改 | 复核用的图 |
|---|---|---|---|
| 1（阻断） | 上挂架正视读成细管 | `p_engine.wing_seg`：去掉全展长 `c<0.05` 的深灰前缘，整个翼型都是白色蒙皮。`pylon_details`：深色只留两道窄箍，一道在根部填角外侧，一道在舱体填角内侧（位置按填角长度算）；三根管束从贯穿全展缩短到根部约 16% 展长，末端扎回蒙皮；夹箍从 3 个减到 1 个；检修口移到两道箍之间。`params.PYLON["upper"]`：根部厚 1.55→2.35 m，梢部 1.2→1.95 m（引擎舱直径 5.27 m，梢部厚度为 0.37 倍，超过 1/3）；弦长根部 10.0→10.7 m、梢部 6.2→7.6 m。新增 `FILLET_HULL_UP`（2.0 m 足距 / 0.95 m）和 `FILLET_POD_UP`（1.7 m / 0.85 m），只用于上挂架；下挂架保持原值。03 号挂架的撕裂根部不变。 | preview/xingbo_v4_front.png、preview/xingbo_v4_rear.png、preview/xingbo_v4_hero_front.png、preview/xingbo_v4_top.png |
| 2 | 火种库整流锥偏短 | `VAULT_FAIR_AFT` 3.4→6.2 m，`VAULT_FAIR_FWD` 2.6→4.4 m，`VAULT_RAMP` 2.4→3.8 m。锥的宽度按 `q^VAULT_CONE_PW` 收窄（后 4.8、前 3.0），深度按 `q^0.6` 慢慢消退，所以锥体在前后起落架舱之间收成一条窄龙骨脊（后锥在起落架舱前缘 X 10.75 处半宽 ≤ 2.1 m，舱内边是 Y 2.5；前锥在 X 27.8 处半宽约 1.3 m，舱内边是 Y 1.6）。装甲箱的平底段缩到 X 15.8–22.2，侧视里两端是长斜面，不再是倒角托盘。破口（X 16.8–19.6）仍在平底段内。 | preview/xingbo_v4_stbd.png、preview/xingbo_v4_port.png、preview/xingbo_v4_bottom.png、preview/xingbo_v4_landed.png |
| 3 | 3/4 后视尾锥过亮 | 调试时把尾锥临时染成红色，确认 3/4 视角里那块“亮银色锥面”大部分其实是喷管内壁 `E_Exhaust` 靠出口的一半，尾锥只占中间一小块。所以两边都改了：内壁 GLOW 由 `0.1+0.9·t^2.2` 改为 `0.06+0.94·t^2.8`，出口色 #1F4FB0→#12307A；尾锥 GLOW 由 `0.22+0.78·t^1.5` 改为 `0.14+0.86·t^1.8`，锥体环数 6→10，渐变更平滑；`E_ExhaustCone` 金属度 0.8→0、粗糙度 0.3→0.85、镜面 0.5→0.15，基色 #2A2C33→#1C1E24（`emit_mat` 新增 `rough` 参数）。 | preview/xingbo_v4_hero_rear.png、preview/xingbo_v4_rear.png |
| 4 | 腰带面积偏大、偏黑 | `BELT_TH` 0.95→0.78，`BELT_COLOR` #30343B→#565B63（中灰）。腹部 `BELLY_COLOR` 不变（R9.9 要求腹部是深灰隔热瓦）。 | preview/xingbo_v4_stbd.png、preview/xingbo_v4_landed.png |

## 图片清单（最终运行，旧图已覆盖）

| 图 | 原图（字节） | 预览（字节） | 渲染秒数 |
|---|---|---|---|
| 正视 | xingbo_v4_front.png 1,312,323 | preview/xingbo_v4_front.png 869,340 | 22.6 |
| 后视 | xingbo_v4_rear.png 1,364,112 | preview/xingbo_v4_rear.png 907,372 | 19.2 |
| 右舷 | xingbo_v4_stbd.png 792,890 | preview/xingbo_v4_stbd.png 525,623 | 15.6 |
| 左舷 | xingbo_v4_port.png 741,664 | preview/xingbo_v4_port.png 492,410 | 15.9 |
| 俯视 | xingbo_v4_top.png 1,112,184 | preview/xingbo_v4_top.png 730,119 | 20.1 |
| 仰视 | xingbo_v4_bottom.png 1,114,802 | preview/xingbo_v4_bottom.png 732,833 | 20.2 |
| 3/4 前视 | xingbo_v4_hero_front.png 1,669,809 | preview/xingbo_v4_hero_front.png 793,117 | 36.3 |
| 3/4 后视 | xingbo_v4_hero_rear.png 1,528,683 | preview/xingbo_v4_hero_rear.png 722,149 | 32.8 |
| 着陆 | xingbo_v4_landed.png 2,110,460 | preview/xingbo_v4_landed.png 992,958 | 64.9 |
| 拼版 | xingbo_v4_sheet.png 3,713,196 | preview/xingbo_v4_sheet.jpg 194,565 | — |

交付 png 都 ≤ 4 MB（最大是拼版，3.71 MB），预览都 ≤ 1 MB（最大 992,958 字节）。飞行视图在第 0 帧（起落架收起），着陆图在第 60 帧。

## R9 逐条自查（第 2 轮）

1. **挂架—机身过渡**：3 个完好挂架根部都有 Bezier 填角，上挂架加大到 2.0 m 足距 / 0.95 m 展长，下挂架 1.5 m / 0.75 m。截面 NACA，前缘圆、后缘薄。前缘不再是深灰色，正视里能看到白色厚翼型从驼峰肩部长出来。见 preview/xingbo_v4_front.png、preview/xingbo_v4_top.png。
2. **挂架—引擎舱过渡**：上挂架梢部厚 1.95 m、弦长 7.6 m，舱体填角 1.7 m 足距，正视、后视里能看到短翼在舱体侧面张开、包住舱体（03 号随弯折一起变换）。见 preview/xingbo_v4_front.png、preview/xingbo_v4_rear.png、preview/xingbo_v4_hero_front.png。
3. **尾段肩部**：沿用第 1 轮（尾肩 15.1 m，中段 14.0 m，上引擎舱高过基础顶面）。上挂架加粗后，尾肩、挂架、引擎舱在俯视里读成一整块。见 preview/xingbo_v4_top.png、preview/xingbo_v4_rear.png。
4. **纵向轮廓**：沿用第 1 轮的 C2 样条，没有台阶。见 preview/xingbo_v4_stbd.png、preview/xingbo_v4_port.png。
5. **背部整流罩**：沿用第 1 轮，驼峰放样进船体。上挂架加厚后，挂架顶面在中心线处为 Z 7.38，仍在驼峰顶（约 Z 7.3–7.5）以下或齐平，没有冒出背线。见 preview/xingbo_v4_hero_front.png。
6. **垂尾背鳍**：沿用第 1 轮。见 preview/xingbo_v4_stbd.png。
7. **火种库舱**：前后整流锥加长到 4.4 / 6.2 m，箱体内收口段 3.8 m，侧视里是长斜面的龙骨形，两侧凹形填角也随之加长。破口保留。见 preview/xingbo_v4_stbd.png、preview/xingbo_v4_bottom.png。
8. **座舱与船首**：沿用第 1 轮（齐平玻璃、下颌棱线、船首蓝灯）。见 preview/xingbo_v4_front.png、preview/xingbo_v4_hero_front.png。
9. **分色**：腰带改为中灰 #565B63，范围收窄到环角 0.78，腹部仍是深灰瓦 #474B52，上半部白色。参数仍是 `BELT_ON` / `BELT_TH` / `BELT_COLOR` / `BELLY_COLOR`。见 preview/xingbo_v4_stbd.png。
10. **逐项对照参考图**：检修面板、圆形舱盖、转塔、引擎舱分段、深色环、进气风扇、多关节起落架都在。见 preview/xingbo_v4_top.png、preview/xingbo_v4_front.png、preview/xingbo_v4_landed.png。

## R10 逐条自查（第 2 轮）

1. **喷口发光**：正后视是亮环、由浅到深的尾锥和支撑剪影，尾锥不是黑色缺口。3/4 后视里，出口一侧的内壁和尾锥已经压暗，读成深色金属喷管，只在深处有蓝光，不再是亮银色锥面。见 preview/xingbo_v4_rear.png、preview/xingbo_v4_hero_rear.png。
2. **后起落架**：沿用第 1 轮（粗细 ×1.3，脚垫 Ø3.5 m）。加长后的后整流锥在后起落架舱之间收窄，没有和舱门、支柱冲突。见 preview/xingbo_v4_landed.png。
3. **腹部破口**：沿用第 1 轮（暗冷光 + 外翻装甲）。见 preview/xingbo_v4_landed.png、preview/xingbo_v4_bottom.png。
4. **大窗纵深**：沿用第 1 轮（窗内有几何室内结构）。见 preview/xingbo_v4_stbd.png、preview/xingbo_v4_landed.png。

## 与参考图逐项对比结论（第 2 轮）

- 挂架：参考图里是粗壮的短翼抱住引擎舱。第 1 轮的上挂架在正视里像“深灰管子 + 扶手”；现在是白色厚翼型，两端都有大填角，正视、后视、3/4 前视都能读出短翼抱住舱体。**一致**。我们的上挂架比参考图长，因为它要从背部横穿整个驼峰。
- 火种库：参考图腹部没有这个舱；按 R9.7 做成长整流锥的龙骨形，侧视里不再像托盘。
- 腰带：参考图下半部是偏浅的中灰。现在腰带改为中灰并收窄，但腹部仍按 R9.9 用深灰，所以侧视下半部的灰色区域整体仍比参考图大一些。**基本一致**。
- 喷口：参考图后视是一簇蓝光喷口。正后视一致；3/4 后视里我们的喷口更克制，暗金属多、蓝光少。
- 其他（体块、肩部、垂尾、船首蓝灯、检修面板、起落架）沿用第 1 轮的结论，**一致**。舰名、标志、橙色涂装都没有照搬。

## 模型统计（最终导出，重新导入后核对）

- 三角面 336,626（≤ 400,000，比第 1 轮多 1,636 个，主要来自更多的尾锥环和更长的火种库填角）；89 个对象（80 个网格、9 个 Empty），和第 1 轮一样。`HULL_pylon_fillets` 4,032，`ENG_pylons` 8,404，`BELLY_seed_vault_core` 8,018，`BELLY_vault_fillets` 1,704。
- `xingbo_v4.glb` 14,581,716 字节，`xingbo_v4.blend` 4,211,677 字节。包围盒不变：50.3 × 28.5 × 18.2 m。
- 重新导入（`-- --verify` → `_glb_stats.json`）：13 个 ANCHOR_* 都在；20 个 GEAR_* 都在；动作 `gear_deploy` 在，glTF 动画 20 个通道、作用于 20 个节点。自发光材质 16 个，和第 1 轮相同（含 `E_Lamp.001`）。

## 相对规格的偏差（新增）

- 上挂架比第 1 轮更粗更宽（根部 2.35 m 厚、10.7 m 弦长）。规格没有给挂架尺寸，这条是为了满足审查要求的“正视厚度 ≥ 引擎舱直径 1/3”。
- 火种库的前整流锥现在延伸到 X 30.4，进入了前起落架舱的 X 范围（27.8–34.75），但它在 Y 方向收窄到半宽 ≤ 1.3 m，落在两舱之间（舱内边 Y ±1.6），没有压到舱位。
- 第 1 轮列出的其他偏差不变。

## 已知限制（第 2 轮）

- 3/4 后视里的喷口现在偏暗。这是为了消除“亮银色锥面”而有意做的；喷口的蓝光主要在正后视和深处读出来。
- 腰带和腹部都是灰色，二者的分界在侧视里对比较弱；如果要更接近参考图，可以把 `BELLY_COLOR` 调浅，但这会偏离 R9.9 的“腹部深灰隔热瓦”，本轮没有改。
- 着陆图渲染时 EEVEE 仍然报 “Shadow buffer full”，画面里看不出缺阴影。
- 第 1 轮列出的其他限制不变（着色器细节没有烘焙进 glb；填角是 G1 连接；舷窗是贴框，没有挖洞）。

---

# 星泊号 v4.2 自查证据（第 1 轮：平滑过渡与流线感）

- 轮次判断：`v4.2-review.json` 不存在，这是 v4.2 第 1 轮。在 v4.1 脚本上迭代，没有重写。
- 依据：`xingbo_v4_spec.md` 文末「v4.2 修订」R9、R10（规格文件未修改），R1–R8 仍按原样核对。
- 参考图：本轮开始前和收尾对比时都实际查看了 `art/ship/reference/demo.png`（2,062,391 字节）。
- 最终构建：`blender -b -P build_xingbo.py` 一次跑完，2026-10-04 20:18:23 开始、20:25:09 结束：场景（几何 18.0 s）→ .blend → .glb → 9 张图 → 拼版。之后跑 `-- --verify` 写出 `_glb_stats.json`。下面的数字都来自这一次运行。
- 迭代用的 `_quick_*` 图、`detail_*` 近景和临时补丁脚本已删除。`detail_pylon` / `detail_belly` 两个机位留在 `stage.HEROES` 里，只用于迭代，不交付。
- 工作区不是 git 仓库，没有提交。图片路径都相对于 `art/ship/renders/v4/`。

## 本轮改动（脚本）

| 文件 | 改动 |
|---|---|
| `xb_lib/shapes.py` | 新增 C2 夹持三次样条 `spline()`；宽度、顶线、底线改用样条（v4.1 是 smoothstep，关键点处会形成平台和台阶）。背部驼峰 `hump()` 直接放样进 `hull_pt`，横向衰减为 (1−u³)³，边缘 C2。旧的 `fair_*` 接口改为基于船体实现。新增 `hull_closest`、`inside_hull`。 |
| `xb_lib/fillet.py`（新） | 通用填角生成器 `span_fillet`：按翼型环逐点求出与宿主曲面的交点，用三次 Bezier 连到宿主曲面上的足点。两端切线分别沿宿主切面和翼展方向，所以两侧都是 G1 相切。两条边缘行写入自定义法线（宿主法线、部件法线），着色上没有接缝线。 |
| `xb_lib/params.py` | `HUMP_KEYS` / `HUMP_HW_KEYS`、尾肩 `WIDTH_KEYS`、`POD_Y` 11.0→11.6、上引擎舱 Z 3.2→4.2、加粗加长的挂架、`FILLET_*`、垂尾背鳍参数、腰带 `BELT_*`、船首蓝灯、腹舱整流锥 `VAULT_FAIR_*`、后起落架粗细系数和舱宽、`HULL_RING` 64→96。对接环前移到 X 15.3，生态中庭窗前移到 X 12.2–17.4，让出挂架根部。 |
| `xb_lib/p_hull.py` | 船体环按环角分配材质（白 / 腰带 / 腹部），座舱玻璃贴齐蒙皮，窗框改为半埋的细杆。 |
| `xb_lib/p_top.py` | 删除独立的 `HULL_upper_fairing` 和它的接缝带、护条。背部侧板改为按“驼峰顶以下深度”定位，贴在平滑的侧坡上。 |
| `xb_lib/p_top2.py` | 垂尾重新放样：根部前缘向前延伸 6 m 成背鳍，根部加厚，红色前缘一路延伸进背线。另加垂尾根部填角 `HULL_fin_fillet`。 |
| `xb_lib/p_engine.py` | 挂架更粗、K=18；删除 v4.1 的椭球“根部疙瘩”；新增 `HULL_pylon_fillets`（3 个挂架—船体填角 + 4 个挂架—引擎舱填角，03 号的根部保留撕裂，不做填角）。喷口改为 GLOW 渐变，加注入器碗、喉部支撑。 |
| `xb_lib/p_belly.py` | 火种库前后加整流锥，两侧加凹形填角 `BELLY_vault_fillets`（破口处断开），霜粒减半。 |
| `xb_lib/p_sides.py` | 大窗加室内结构：顶灯带、内肋、家具和人物剪影、外层有色玻璃 `M_GlassWin`。 |
| `xb_lib/p_gear.py` | 每条腿加粗细系数；后腿 ×1.3，膝部外偏更多，脚垫 Ø3.5 m，加厚并带深色侧裙，舱宽 3.8 m。舱门改用腹部隔热瓦材质。 |
| `xb_lib/mats_*.py`、`core.py` | `M_HullBelt` / `M_HullBelly` / `M_GlassWin`；`E_ExhaustCone`、`E_BowLamp`；`emit_mat` 支持按 GLOW 顶点属性控制亮度和颜色；`MB` 支持 GLOW 属性和自定义法线。`E_Cryo` 5.0→1.2，霜不再自发光。 |
| `stage.py`、`sheet.py`、`build_xingbo.py` | 破口补光 160→22 W；拼版文字改为 v4.2；render_log 读取兼容 BOM。 |

## 图片清单（最终运行）

| 图 | 原图（字节） | 预览（字节） | 渲染秒数 |
|---|---|---|---|
| 正视 | xingbo_v4_front.png 1,310,569 | preview/xingbo_v4_front.png 869,455 | 25.5 |
| 后视 | xingbo_v4_rear.png 1,360,353 | preview/xingbo_v4_rear.png 905,769 | 21.1 |
| 右舷 | xingbo_v4_stbd.png 789,120 | preview/xingbo_v4_stbd.png 523,001 | 17.7 |
| 左舷 | xingbo_v4_port.png 740,480 | preview/xingbo_v4_port.png 491,515 | 17.9 |
| 俯视 | xingbo_v4_top.png 1,123,698 | preview/xingbo_v4_top.png 736,893 | 23.4 |
| 仰视 | xingbo_v4_bottom.png 1,107,535 | preview/xingbo_v4_bottom.png 728,423 | 23.8 |
| 3/4 前视 | xingbo_v4_hero_front.png 1,664,478 | preview/xingbo_v4_hero_front.png 792,697 | 42.8 |
| 3/4 后视 | xingbo_v4_hero_rear.png 1,533,481 | preview/xingbo_v4_hero_rear.png 724,446 | 39.2 |
| 着陆 | xingbo_v4_landed.png 2,082,301 | preview/xingbo_v4_landed.png 979,108 | 74.8 |
| 拼版 | xingbo_v4_sheet.png 3,704,566 | preview/xingbo_v4_sheet.jpg 193,755 | — |

所有交付 png 都 ≤ 4 MB（最大的是拼版，3.70 MB），预览都 ≤ 1 MB（最大 979,108 字节）。飞行视图都在第 0 帧（起落架收起），着陆图在第 60 帧。

## R9 逐条自查

1. **挂架—机身过渡**：3 个完好挂架的根部都有 1.5 m 足距、沿翼展 0.75 m 的 Bezier 填角，从船体曲面相切长出。挂架截面是 NACA 翼型，前缘圆、后缘薄。v4.1 的椭球疙瘩已删除。见 `preview/xingbo_v4_front.png`（下挂架根部白色填角）、`preview/xingbo_v4_top.png`（上挂架从尾肩平滑长出）。
2. **挂架—引擎舱过渡**：4 个挂架末端都有 0.95 m 足距的填角包住引擎舱中段（03 号随弯折一起变换）。挂架末端弦长 6.2 m，落在舱体 X 4.4–10.6 段，看起来是短翼“抱住”引擎舱。见 `preview/xingbo_v4_front.png`、`preview/xingbo_v4_rear.png`。
3. **尾段肩部**：尾段宽 15.1 m（X≈5），比中段的 14.0 m 宽；驼峰在这里最高（顶线约 Z 7.5）。上引擎舱抬到 Z 4.2，舱顶 Z 6.75，高过 5.4 m 的基础顶面。挂架从肩部伸出。见 `preview/xingbo_v4_top.png`（俯视轮廓在尾肩再次变宽）、`preview/xingbo_v4_rear.png`。
4. **纵向轮廓**：顶线、底线、宽度都用 C2 样条，驼峰沿 X 也用夹持样条，在座舱后缘（X 34.9）斜率归零。侧视上缘从船首经座舱顶、驼峰到尾肩连续上扬，没有 v4.1 在 X 13–15 的那级台阶。见 `preview/xingbo_v4_stbd.png`、`preview/xingbo_v4_port.png`。
5. **背部整流罩**：已不是独立对象，而是船体放样的一部分。前缘在座舱玻璃后缘归零，后端顺接垂尾背鳍和上挂架根部，是一整块连续弧面。见 `preview/xingbo_v4_hero_front.png`、`preview/xingbo_v4_port.png`。
6. **垂尾背鳍**：根部前缘向前延伸 6 m，按二次曲线贴向背线，根部加厚 70%，另有根部填角。红色前缘沿背鳍一直延伸进背线。见 `preview/xingbo_v4_stbd.png`、`preview/xingbo_v4_port.png`。
7. **火种库舱**：后整流锥 3.4 m，前整流锥 2.6 m；箱体内的收口段从 1.8 m 加长到 2.4 m。两侧有凹形填角接入腹部，破口处断开。见 `preview/xingbo_v4_bottom.png`。前锥受前起落架舱（X 27.8 起）限制，没能更长，见下面的偏差。
8. **座舱与船首**：玻璃离蒙皮只有 0.015 m，窗框是半埋的细杆，红色描边贴面。下颌棱线就是船体环角 0 的那条线，它也是腰带的上边界，从船首一直连到侧面棱线。船首下沿每侧 7 盏蓝灯（`EMI_bow_lamps`，材质 `E_BowLamp`）。见 `preview/xingbo_v4_front.png`、`preview/xingbo_v4_landed.png`。
9. **分色**：棱线以下是深灰隔热瓦腰带 `M_HullBelt`（#30343B），过舭部后是腹部深灰瓦 `M_HullBelly`（#474B52），上半部保持白色。C 层舷窗和红色涂装带都落在腰带上。由参数 `BELT_ON` / `BELT_TH` / `BELT_COLOR` / `BELLY_COLOR` 控制。见 `preview/xingbo_v4_stbd.png`、`preview/xingbo_v4_bottom.png`。
10. **逐项对照参考图**：背部的深色检修面板组、带警示环的圆形舱盖、传感器转塔都还在（`preview/xingbo_v4_top.png`）；引擎舱的分段、深色后段、进气风扇（`preview/xingbo_v4_front.png`）；多关节起落架（`preview/xingbo_v4_landed.png`）。

## R10 逐条自查

1. **喷口发光**：内壁、注入器碗、尾锥都带 GLOW 顶点属性。内壁从深处 1.0 渐暗到出口 0.1；尾锥从根部 1.0 降到尖端 0.22。亮度压到饱和以下，让渐变保留下来。碗面加了两道深色注入环，喉部加了 8 根径向支撑。后视图里，喷口是“亮环 + 较暗的锥尖 + 支撑剪影”，有纵深，不再是平面白盘；尾锥是发光的金属锥，不再是黑色缺口。见 `preview/xingbo_v4_rear.png`、`preview/xingbo_v4_hero_rear.png`。
2. **后起落架**：支柱、油缸、活塞、膝关节、踝关节都是前腿的 1.3 倍粗，膝部多外偏 0.42 m。脚垫 Ø3.5 m（前腿 2.8 m），垫体加厚 1.6 倍，带深色侧裙。舱宽 3.8 m。见 `preview/xingbo_v4_landed.png`（后腿明显比前腿粗壮）。
3. **腹部破口**：`E_Cryo` 5.0→1.2，霜不再自发光，颜色压暗，霜粒 120→60，破口补光 160→22 W，FX 霜环半径 2.3→1.8 m。外翻的装甲瓣不变。着陆图里破口读作暗处的冷青微光加翻卷的装甲，不再是一团发光冰花。见 `preview/xingbo_v4_landed.png`、`preview/xingbo_v4_bottom.png`。
4. **大窗纵深**：在 0.36 m 深的窗框里放了真实几何：最里面是发光背墙，往外依次是顶灯带和灯槽、内肋、不同深度的家具和人物剪影，最外层是距背墙约 0.3 m 的有色玻璃。这些都是几何体，glb 里也有。见 `preview/xingbo_v4_landed.png`、`preview/xingbo_v4_stbd.png`（餐厅窗里的剪影）。
5. 着色器专属细节烘焙进 glb：按 R10.5 本轮不处理。

## 与参考图逐项对比结论

- 体块：参考图是“尾段更宽更厚的肩部 + 上下两对引擎舱 + 背部隆起”。v4.2 的俯视和后视都有了这个肩部，上引擎舱高过基础顶面。机身不再读成“一根管子挂四个吊舱”，而是“机身—肩部—挂架—引擎舱”连续的结构。**一致。**
- 挂架：参考图的短翼粗壮，根部融合。v4.2 两端都有填角，挂架厚 1.2–1.55 m。**一致**；参考图的挂架比例更短，我们的上挂架比它长，因为它要从背部穿过整个驼峰。
- 垂尾：参考图是一片高大的后掠垂尾，前缘有彩色涂装。v4.2 加了背鳍，红色前缘延伸进背线。**一致，并且更流线。**
- 腰带与舷窗：参考图机身下半部有深灰腰带，舷窗开在上面。v4.2 的腰带从棱线以下开始，C 层舷窗在腰带上。参考图的腰带更窄，底部偏浅灰；我们的深色区更大，船看起来仍以白色为主（白色约占侧视高度的 64%）。**基本一致**，覆盖范围可以用 `BELT_TH` 调。
- 船首蓝灯：**一致。**
- 检修面板、圆形舱盖、转塔：**一致**（沿用 v4.1）。
- 起落架：4 条多关节粗腿。**一致**，后腿已加粗。
- 后视喷口簇：主喷口 + 4 个辅助喷口 + 4 个引擎舱喷口，发光有了纵深。**一致。**
- 没有照搬：舰名、标志、橙色涂装都没有用（点缀色仍是誓约红）。

## 模型统计（最终导出，重新导入后核对）

- 三角面 334,990（≤ 400,000）；89 个对象（80 个网格、9 个 Empty）。相比 v4.1 多 3 个：新增 `HULL_pylon_fillets`（4,032 三角面）、`HULL_fin_fillet`（704）、`BELLY_vault_fillets`（1,440）、`EMI_bow_lamps`（252），删除 `HULL_upper_fairing`。`HULL_fuselage` 77,568（环 96 段）。
- `xingbo_v4.glb` 14,545,504 字节，`xingbo_v4.blend` 4,179,753 字节。
- 包围盒：X −4.30 → 46.00（全长 50.3 m，含主喷口和空速管），总宽 28.5 m，Z −7.14 → 11.05（总高 18.2 m）。
- 重新导入（`-- --verify` → `_glb_stats.json`）：13 个 ANCHOR_*（beacon、5 个 exhaust、4 个 intake、2 个 navlight、spark_damaged）都在；20 个 GEAR_* 都在；动作 `gear_deploy` 在，glTF 动画 20 个通道、作用于 20 个节点。自发光材质 16 个：E_Atrium、E_Beacon、E_BowLamp、E_Cryo、E_Dining、E_Ember、E_Exhaust、E_ExhaustCone、E_ExhaustCore、E_FinGrille、E_Intake、E_Lamp（另有一份 `E_Lamp.001`，v4.1 就有）、E_NavGreen、E_NavRed、E_Window。

## 相对规格的偏差

- 尾肩宽 15.1 m，超过 3.1 节的“最大宽 14 m”。这是 R9.3 的要求（尾段比中段更宽）。中段仍是 14.0 m。
- 上引擎舱 Z 3.2→4.2，`POD_Y` 11.0→11.6（R3 写的是 ±10.5 / Z 3.2）。前者是为了 R9.3 的“上部引擎舱高过机身顶面”，后者是为了在更宽的肩部和舱体之间留出填角的空间。
- 前整流锥只有 2.6 m，再长会压到前起落架舱（Y ±1.6 起）。后锥收窄，避开了后起落架舱。
- 对接环 X 12.6→15.3、生态中庭窗 X 7.4–12.6→12.2–17.4、右舷 C 层第 1、2 扇窗 X 13.0/14.6→13.6/15.0，都是给挂架根部和背鳍让位。后腿 Y ±4.2→±4.4（规格 ±5.0），舱位仍在平底范围内。
- 03 号挂架根部故意不做填角（R4 要求根部撕裂），只在弯折后的外段和舱体之间做了填角。

## 已知限制

- 喷口 GLOW 渐变、腰带和腹部的瓦片分割线、掉漆等仍是 Blender 着色器效果。glb 里的自发光是常量。GLOW 是 Blender 的顶点颜色属性，它有没有随 glb 导出（COLOR_n），我没有核实；即使导出了，three.js 也要自己读取才能还原渐变。烘焙按 R10.5 留到以后单独做。
- 填角是相切（G1）连接，不是严格的 G2。自定义法线让着色连续，近景下以平滑高光过渡为主，没有看到破面或拉伸。船体有细分（渲染 2 级），填角没有，极近距离下足点处可能有几毫米的贴合误差（足点抬高了 0.012 m 防止穿插）。
- 上挂架以很浅的角度从驼峰顶部钻出，所以俯视时它的根部读成一片“肩翼”，而不是一根插在侧面的杆。这是刻意的，和参考图一致，但比参考图的挂架长。
- 3/4 后视的斜角下，喷口还是偏亮的圆面；渐变主要在正后视里读得清楚。
- 着陆图渲染时 EEVEE 仍报 “Shadow buffer full”（v4.1 就有），画面里看不出缺阴影。
- 舷窗仍是贴在机身上的厚框，机身没有挖洞；大窗的室内只有约 0.3 m 深，透视纵深有限。

---

# 星泊号 v4.1 自查证据（第 3 轮，修复 v4.1-review 的 7 条 findings）

- 轮次判断：`v4.1-review.json` 存在，所以这是第 3 轮。已读 `v4.1-review.json` 和 `v4.1-review.md`，在第 2 轮脚本上逐条修复，没有重写。
- 参考图：`art/ship/reference/demo.png`（2,062,391 字节，小于 4 MB，直接查看）。本轮重点对照参考图里的多关节着陆腿和侧视轮廓。
- 规格文件 `xingbo_v4_spec.md` 没有修改。
- 最终构建：`blender -b -P build_xingbo.py`，2026-10-03 21:24:50 开始、21:33:58 结束，一次跑完：场景 → .blend → .glb（21:25:23）→ 9 张图（21:26–21:32）→ 拼版。之后跑 `-- --verify`，写出 `_glb_stats.json`。下面的数字都来自这一次运行。
- 工作区不是 git 仓库，所以没有提交。
- 图片路径都相对于 `art/ship/renders/v4/`。迭代用的 `_quick_*` 图和日志条目已清理。

## 图片清单（最终运行）

| 图 | 原图（字节） | 预览（字节） | 渲染秒数 | 起落架 |
|---|---|---|---|---|
| 正视 | xingbo_v4_front.png 1,353,395 | preview/xingbo_v4_front.png 901,856 | 37.2 | 收起 |
| 后视 | xingbo_v4_rear.png 1,399,403 | preview/xingbo_v4_rear.png 931,808 | 30.3 | 收起 |
| 右舷 | xingbo_v4_stbd.png 788,676 | preview/xingbo_v4_stbd.png 520,538 | 22.4 | 收起 |
| 左舷 | xingbo_v4_port.png 739,659 | preview/xingbo_v4_port.png 487,985 | 22.7 | 收起 |
| 俯视 | xingbo_v4_top.png 1,093,012 | preview/xingbo_v4_top.png 718,009 | 28.6 | 收起 |
| 仰视 | xingbo_v4_bottom.png 1,049,381 | preview/xingbo_v4_bottom.png 687,790 | 29.6 | 收起 |
| 3/4 前视 | xingbo_v4_hero_front.png 1,675,055 | preview/xingbo_v4_hero_front.png 794,782 | 48.6 | 收起 |
| 3/4 后视 | xingbo_v4_hero_rear.png 1,617,329 | preview/xingbo_v4_hero_rear.png 759,556 | 47.0 | 收起 |
| 着陆 | xingbo_v4_landed.png 2,078,177 | preview/xingbo_v4_landed.png 973,103 | 70.4 | 放下（第 60 帧） |
| 拼版 | xingbo_v4_sheet.png 3,715,020 | preview/xingbo_v4_sheet.jpg 195,990 | — | — |

- 原图最大 3.72 MB（拼版），都 ≤ 4 MB。预览长边都是 1280 px，都 ≤ 1 MB。拼版预览按 R8 存成 jpg。
- 正交图 64 采样，主视觉图 96 采样并开 bloom（见 `render_log.json`）。

## 7 条 findings 的修复对照

| # | Finding | 修改 | 核对用的图 |
|---|---|---|---|
| 1（阻断） | 着陆腿像细桌腿 | 重写 `p_gear.py`，改成 Z 形折叠腿（细节见 R6）：上支柱从铰链向船尾外侧斜下到外凸的膝关节，下支柱（缓冲筒加镀铬活塞）再反向斜下到脚踝；另有一根两节的拖曳斜撑从舱顶连到膝关节，一根侧撑从内侧支架连到膝关节。支柱套 Ø1.6 m，缓冲筒套 Ø1.12 m，脚垫 Ø2.8–2.9 m。舱位加宽到 3.2 m、长 6.95 m。舱门开 90°，左右不等宽（外侧 1.05 m，内侧 2.15 m），外侧窄门不挡腿，内侧门板和舱内结构在着陆图里能看到 | preview/xingbo_v4_landed.png |
| 2（阻断） | 面数没有余量 | 按规格允许的放宽办法，把上限放宽到 40 万：最终 304,902 三角面，比上轮多 5,760。增量来自新起落架（更粗的支柱、斜撑、Ø2.8 m 脚垫、舱内肋板，以及沿船底曲面贴合的舱门内板）。03 号舱的掉漆改用着色器以后，环向细分从 0.35 m 放到 0.5 m，抵掉了一部分增量 | `_glb_stats.json` |
| 3 | 3/4 前视上引擎贴着机身 | `hero_front` 相机从 (68, −52, 17) 抬到 (60, −50, 31)，目标点改为 (19, −0.5, −0.8)，焦距 42。现在能看到 01 号舱高出驼峰、和机身之间有空隙，03 号舱和机身之间有深色挂架和空隙 | preview/xingbo_v4_hero_front.png |
| 4 | 侧视上缘偏平 | `FAIR_PROFILE` 改成 (13.0, 7.4) → (15.2, 6.68)，在 X 13–15 形成一级明显台阶。X 26.4 → 34.6 改成凸弧斜坡（`FAIR_ARC_POW` 1.7，越靠近驾驶舱越陡）。龙骨尾段上扬加大：`BOT_KEYS` 改成 (0, −3.2) (2.4, −4.3) (6.5, −5.0) | preview/xingbo_v4_stbd.png、preview/xingbo_v4_port.png |
| 5 | 大窗发光面平 | 餐厅和中庭窗带的窗框深度从 0.2 m 加到 0.36 m（玻璃相对窗框外沿内退约 0.36 m），窗框加宽到 0.26 m，加了深色内唇和下沿窗台阴影。`E_Dining` 加了内景着色：顶部亮、地板暗，下半部有家具和人影剪影。亮度：餐厅 2.6 → 2.0，中庭 2.2 → 1.9 | preview/xingbo_v4_landed.png、preview/xingbo_v4_hero_front.png |
| 6 | 03 号舱掉漆有阶梯感 | 原来按面分配 `M_Primer` / `M_BareMetal`，现在统一用新材质 `M_HullPeel`：用连续噪声遮罩混合白漆、底漆边缘和裸金属，并按 FX 灼痕顶点色加强，带凹凸，边缘自然 | preview/xingbo_v4_top.png、preview/xingbo_v4_stbd.png、preview/xingbo_v4_hero_front.png |
| 7 | 侧壁面板密度低 | `M_HullWhite` 的面板着色器加了 `inset` 选项：约 45% 的侧壁面板加浅凹子面板（凹凸加轻微压暗），其中一部分再加一道分割线。只改着色器，不加面 | preview/xingbo_v4_stbd.png、preview/xingbo_v4_hero_front.png |

## R0 对照参考图
- 多关节着陆腿：参考图是膝关节外凸、斜撑落地的机械腿加大脚垫。现在的着陆图里，4 条腿都能读出上支柱 → 膝关节块 → 斜置缓冲筒 → 大脚垫，并且有斜撑。符合。
- 其他各项（驼峰整流罩、转塔、成组面板、粗壮引擎、深色风扇进气口、分级尾部、垂尾前缘涂装）沿用第 2 轮，审查已认可。
- 整体比例：参考图长 28 m，本船按规格保持 45 m，这是有意保留的差异。

## R1 机身造型
- 驼峰：(0.4, 5.7) (1.6, 7.15) (2.6, 7.4) (13.0, 7.4) (15.2, 6.68) (26.4, 6.62)，再沿凸弧降到 (34.6, 5.0)。侧视上缘现在是三段：尾部高驼峰 → 台阶 → 中段 → 驾驶舱前的弧形斜坡。
- Z −0.5 处的 chine 棱条、尾段收腰、修长下颌船首都沿用上轮。龙骨尾段上扬加大。
- 结论：满足。图：preview/xingbo_v4_stbd.png、preview/xingbo_v4_port.png。

## R2 舷窗与大窗
- 小窗分组沿用上轮。大窗见 finding #5。
- 结论：满足。图：preview/xingbo_v4_stbd.png、preview/xingbo_v4_landed.png。

## R3 引擎
- 结构没有变（Y ±11，Z +3.2 / −3.0，直径 5.1 m，5 段结构，深色风扇进气口，鱼鳞喷口）。3/4 前视的空隙见 finding #3。
- 结论：满足。图：preview/xingbo_v4_front.png、preview/xingbo_v4_rear.png、preview/xingbo_v4_hero_front.png。

## R4 03 号引擎
- 几何沿用上轮（挂架下弯 8°、唇口缺口、中段撕裂、喷口损坏、不发光），掉漆改法见 finding #6。保留 `ANCHOR_exhaust_upper_stbd`、`ANCHOR_spark_damaged`。
- 结论：满足。图：preview/xingbo_v4_stbd.png、preview/xingbo_v4_top.png、preview/xingbo_v4_hero_rear.png。

## R5 船顶
- 没有改动（只是驼峰剖面变了，转塔、观星泡、桅杆跟着整流罩的高度走）。
- 结论：满足。图：preview/xingbo_v4_top.png、preview/xingbo_v4_hero_front.png。

## R6 起落架（本轮重点）
- 位置：fl / fr 在 X 33、Y ±3.2；rl / rr 在 X 9、Y ±4.2。规格写 ±5.0，这里内移 0.8 m，是为了让 3.2 m 宽的舱位留在平底范围内。舱位从舱心向船尾延伸 5.2 m、向船首 1.75 m。
- 几何（铰链 → 膝 → 踝，不在一条直线上）：膝关节向船尾偏 1.8 m、向外偏 0.7 m；脚踝向船首回摆 1.3 m；上支柱承担 55% 的落差。地面 `GROUND_Z` −9.6 → −10.4，火种库底离地约 3.6 m。
- 各对象：
  - `GEAR_<pos>`：舱顶支架、耳轴、Ø1.6 m 白色装甲支柱套（三道箍）、外侧装甲板加警示条、两节拖曳斜撑加中铰、侧撑、收放作动筒、2 根液压管。
  - `GEAR_<pos>_oleo`（枢轴在膝关节）：膝关节筒和侧板、Ø1.12 m 缓冲筒套、Ø0.68 m 镀铬活塞、扭力臂、液压管。
  - `GEAR_<pos>_foot`（枢轴在脚踝）：叉形耳板，Ø2.8 m 分级脚垫（橡胶底，10 条肋，警示条）。
- 收起（第 0 帧）：上支柱向船尾翻平进舱（约 62–65°），下支柱反向折回贴住上支柱（约 −127 到 −133°），脚垫保持水平。按舱门外形逐点检查，所有腿部网格都在船壳以内（最小间隙 0.26 m）；舱门和船壳平齐（偏差 ≤ 0.11 m，即门板厚度加曲面误差）。
- 舱门：2 片，开 90°，外侧窄、内侧宽。门的内面有贴合曲面的结构板、6 根横肋和 2 根纵肋；舱内有框架、纵梁、肋板、双排管线、警示条和泛光灯座。
- 动画 `gear_deploy`：0–14 帧开舱门 → 10–40 帧上支柱放下 → 16–48 帧膝关节展开 → 44–60 帧脚垫放平。飞行视图都在第 0 帧渲染。
- 着陆相机改到 (44, −36.5, −9.0)，目标点 (20.5, 0, −4.9)，压低一些，让腿的折线显出来。加了第 3 盏冰面补光 `L_gear_fill3`，只用于舞台，不导出。
- 结论：满足。图：preview/xingbo_v4_landed.png（放下）、preview/xingbo_v4_bottom.png（收起，只露分割线和警示条）。

## R7 其他
- 腹部破口、左舷气闸、ESCAPE 01 和 02 都没有改动。
- 结论：满足。图：preview/xingbo_v4_bottom.png、preview/xingbo_v4_port.png。

## R8 文件大小
- 见图片清单。结论：满足。

## 模型统计（最终导出，重新导入后核对）
- 三角面：304,902（导出时求值的数，重新导入后一致）。超过 30 万目标 4,902 个，在规格允许的 40 万放宽上限以内，原因见 finding #2。
- 对象：86 个，其中 77 个 Mesh、9 个 Empty。布尔切割体和舞台对象不导出。
- `xingbo_v4.glb`：13,194,784 字节。`xingbo_v4.blend`：3,657,313 字节。

## ANCHOR 列表（重新导入后，共 13 个）
`ANCHOR_beacon`、`ANCHOR_exhaust_main`、`ANCHOR_exhaust_upper_port`、`ANCHOR_exhaust_lower_port`、`ANCHOR_exhaust_upper_stbd`、`ANCHOR_exhaust_lower_stbd`、`ANCHOR_intake_upper_port`、`ANCHOR_intake_lower_port`、`ANCHOR_intake_upper_stbd`、`ANCHOR_intake_lower_stbd`、`ANCHOR_navlight_port`、`ANCHOR_navlight_stbd`、`ANCHOR_spark_damaged`。

## GEAR 列表（重新导入后，共 20 个）
- `GEAR_fl` → `GEAR_fl_oleo` → `GEAR_fl_foot`；fr / rl / rr 同理。
- `GEAR_DOOR_{fl,fr,rl,rr}_{a,b}`，共 8 个。

## 重新导入 glb 的结果（`-- --verify` → `_glb_stats.json`）
- 能加载：86 个对象，304,902 个三角面。
- glTF 动画 `gear_deploy`：20 个通道，作用于 20 个节点。导入后 Blender 里的 `gear_deploy` 动作还在。
- 独立的自发光材质：E_Atrium、E_Beacon、E_Cryo、E_Dining、E_Ember、E_Exhaust、E_ExhaustCore、E_FinGrille、E_Intake、E_Lamp、E_NavGreen、E_NavRed、E_Window。

## 和规格数字的偏差
- 后起落架 Y ±4.2（规格 ±5.0），原因见 R6。
- 其余偏差沿用上轮：驼峰尾部 +2.0 m，引擎放大 16%、外移到 Y ±11，逃生舱口在 X 14.8 / 16.8，中庭改成肩部弧形窗带。

## 已知限制
- 三角面 304,902，超过 30 万目标，用的是 40 万放宽额度。
- 拖曳斜撑和侧撑在着陆图的距离下比较细。能读出来的折线主要靠上下支柱和外凸的膝关节块。
- 03 号舱新的掉漆遮罩、窗带内景剪影、侧壁浅凹子面板都是 Blender 着色器效果。导出 glTF 后只保留基础色和自发光色，three.js 里看不到这些细节。
- 着陆图渲染时 EEVEE 报 “Shadow buffer full”（舞台上有 3 盏补光），画面里看不出缺阴影。
- 重新导入后可能会多出一份 `E_Lamp.001`。three.js 里按前缀 `E_Lamp` 控制即可。
- 舷窗是贴在机身上的厚框，机身本身没有挖洞。
