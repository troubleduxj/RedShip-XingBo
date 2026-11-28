/* ship.base —— 基础层：类型、配色、甲板、船壳剖面、版面、灯光、图层。不依赖同目录其它模块。 */
/* ============================================================
   《红船·星泊》3D 舞台 · 静态配置（P3 水平舰体）
   全部尺寸 / 位置 / 颜色 / 机位 / 光源的唯一来源；动效参数见 fx.config.ts。
   坐标：three(x, y, z) = spec(X, Z, −Y)。船尾端面 x = 0，船首 x = 45，+y 向上，
   +z 为右舷（剖面镜头一侧）。舱室、锚点、机位、家具一律为世界坐标。
   布局来源：art/ship/xingbo_v4_decks.md（v4.3），施工依据 .agents/tasks/p3-plan.md。
   ============================================================ */

export type Vec3 = [number, number, number];
export type Vec2 = [number, number];
export type Range = [number, number];

export type DeckId = 'A' | 'B' | 'C' | 'V';
/** 可停靠 / 可导播的三层 */
export type ViewDeck = 'A' | 'B' | 'C';
export const VIEW_DECKS: ViewDeck[] = ['A', 'B', 'C'];

export type RoomId =
  | 'engine_control' | 'workshop' | 'hydro' | 'cold_store' | 'mess'
  | 'core' | 'logistics' | 'medbay' | 'gym' | 'briefing' | 'bridge'
  | 'cabin_zhou' | 'cabin_lu' | 'cabin_lin' | 'cabin_ali' | 'cabin_su' | 'cabin_chen' | 'escape_bay' | 'landing_bay'
  | 'vault';

/** 船员 ID 在此声明（crew.config 复用），避免循环依赖 */
export type CrewId = 'zhou_shenxing' | 'lin_zhiwan' | 'su_yan' | 'a_li' | 'chen_mo' | 'lu_ye';

export type AnchorKind = 'seat' | 'console' | 'bed' | 'stand';
export type Zone = 'command' | 'living' | 'guard' | 'dead' | 'power';
/** open 工作舱（谁都能进，调度只派主人）· public 公共 · private 仅主人 · restricted 白名单 · sealed 任何人不可进 */
export type Access = 'open' | 'public' | 'private' | 'restricted' | 'sealed';

export interface AnchorDef {
  id: string;
  kind: AnchorKind;
  /** 世界坐标；y = 锚点所在甲板地板 */
  pos: Vec3;
}

/** 舱室机位类型（P4）：wide 全景（每舱 cams[0]）/ detail 特写（道具、角色专属物） */
export type CamKind = 'wide' | 'detail';
/** 船员名牌显示方式：full 1× / small 缩小（CAMERAS.room.tagScale.small）/ hide 不显示 / self 只显示被跟随者（走廊 / 电梯跟随，P5 D14） */
export type TagMode = 'full' | 'small' | 'hide' | 'self';

export interface CamDef {
  label: string;
  pos: Vec3;
  target: Vec3;
  fov: number;
  /** 每舱 cams[0] 必须是 wide */
  kind: CamKind;
  /** 本机位主体（辨识道具 / 人物活动区中心，世界坐标）：测试按它检查构图（p4-plan §2.2 规则 4） */
  subject: Vec3[];
  /** 名牌：缺省 wide → 'small'，detail → 'hide' */
  tag?: TagMode;
  /**
   * 近裁面截到的 z 平面（缺省 CAMERAS.room.nearZ = 5.05）。
   * 只有被前排舱室挡住的内侧舱（逃生舱坞在居住舱与左舷通道之后）才覆写，截到本舱前沿之内。
   */
  nearZ?: number;
}

/** 舱门：axis = 门洞法线方向（'z' 开在 z = 4.9 前脸；'x' 开在横隔壁上，如舰桥）；inside / outside 为 (x, z) */
export interface DoorDef {
  x: number;
  z: number;
  axis: 'x' | 'z';
  inside: Vec2;
  outside: Vec2;
}

export interface RoomDef {
  id: RoomId;
  zh: string;
  /** 门 / 锚点所在甲板（挑高舱：core、bridge 为 B） */
  deck: DeckId;
  x: Range;
  z: Range;
  /** 竖向范围（挑高舱跨两层） */
  y: Range;
  /** null：不做寻路（sealed） */
  door: DoorDef | null;
  access: Access;
  owner?: CrewId;
  /** restricted 白名单 */
  allow?: CrewId[];
  anchors: AnchorDef[];
  cams: CamDef[];
  zone: Zone;
}

export interface DeckDef {
  id: DeckId;
  zh: string;
  zone: Zone;
  /** 地板 y → 天花 y */
  y: Range;
}

/* ---------------- 配色 ---------------- */

export const PALETTE = {
  oathRed: '#C8102E',
  amber: '#F0B429',
  medCyan: '#5EEAD4',
  hydroGreen: '#A3E635',
  crtGreen: '#33FF66',
  tungsten: '#FFB86B',
  thrusterBlue: '#9FD8FF',
  steel: '#3a4250',
  steelLight: '#5a6578',
  deepBlack: '#10141c',
  frost: '#CFEFFF',
  hazardYellow: '#E8B10E',
  background: '#020306',
};

/**
 * 各功能区墙面 / 灯带配色。
 * wall 提亮到柜体（≈ #b8b8b6）与地板之间：原先 #64–#70 比白色柜体、浅色天花暗一大截，
 * 舱室里墙面成了一圈深灰色块（dead 区保持暗色）。
 */
export const ZONE_STYLE: Record<Zone, { wall: string; floor: string; strip: string; stripIntensity: number }> = {
  command: { wall: '#8f969b', floor: '#4a5258', strip: '#efe8dc', stripIntensity: 0.7 },
  living: { wall: '#939897', floor: '#4c5154', strip: '#efe8dc', stripIntensity: 0.65 },
  guard: { wall: '#889096', floor: '#434a4f', strip: '#e4ecef', stripIntensity: 0.6 },
  dead: { wall: '#262d33', floor: '#171d22', strip: '#c8102e', stripIntensity: 0.9 },
  power: { wall: '#878e93', floor: '#42484d', strip: '#efe4d2', stripIntensity: 0.65 },
};

/* ---------------- 甲板（§3） ---------------- */

/** 自上而下 */
export const DECK_ORDER: DeckId[] = ['A', 'B', 'C', 'V'];

export const DECKS: Record<DeckId, DeckDef> = {
  A: { id: 'A', zh: '指挥层', zone: 'command', y: [1.8, 5.0] },
  B: { id: 'B', zh: '生活层', zone: 'living', y: [-1.4, 1.8] },
  C: { id: 'C', zh: '居住层', zone: 'living', y: [-4.6, -1.4] },
  // 甲板规格写 −6.8 → −4.4，会与 C 层楼板（顶面 −4.6、厚 0.25）重叠；按 p3-plan 取 −4.75
  V: { id: 'V', zh: '火种库', zone: 'dead', y: [-6.8, -4.75] },
};

/** 楼板厚度：顶面即本层地板 y */
export const SLAB_T = 0.25;
/** 墙体厚度 */
export const WALL_T = 0.15;
/** 舱门洞口 */
export const DOORWAY = { width: 1.0, height: 2.1 };
/** 舱室前脸（朝廊道）z */
export const ROOM_FRONT_Z = 4.9;
/** 舱门内侧门口点离前脸的距离 */
export const DOOR_INSET = 0.6;

/** 门线 z：层内横向移动都沿此线（A / C 为单行道；FEAT-001 净空测试把 A 从 5.35 调到 5.25） */
export const DOOR_LINE_Z: Record<ViewDeck, number> = { A: 5.25, B: 6.05, C: 5.25 };
/** 候梯排 z（A / C 与门线重合） */
export const WAIT_Z: Record<ViewDeck, number> = { A: 5.25, B: 5.3, C: 5.25 };
/** 廊道 x 范围（A 尽头是俯瞰舰桥的栏杆，B 尽头是舰桥门） */
export const CORRIDOR: Record<ViewDeck, { x: Range }> = { A: { x: [1, 35] }, B: { x: [1, 35] }, C: { x: [11, 35.6] } };

export function deckFloorY(deck: DeckId): number {
  return DECKS[deck].y[0];
}
export function deckTopY(deck: DeckId): number {
  return DECKS[deck].y[1];
}
/** 世界 y 所在甲板（乘梯途中的楼层显示） */
export function deckAtY(y: number): DeckId {
  for (const d of DECK_ORDER) if (y >= deckFloorY(d) - 1e-6) return d;
  return 'V';
}

/* ---------------- 船壳（§1） ---------------- */

/**
 * 右舷半宽表：HULL_PROFILE.half[i][j] = 站位 x[i]、高度 y = y0 + j·dy 处 HULL_fuselage 的最大 z（船壳外表面）。
 * 来源：art/ship/xingbo_v4.glb（临时 glb）HULL_fuselage POSITION，用平面 x = 常数切三角形求交；
 * 一次性 node 脚本采样，2026-10-04（FEAT-001）。0 表示该高度无船壳（尾端 / 船首收窄）。
 */
export const HULL_PROFILE = {
  x: [1, 4, 8, 12, 16, 20, 24.75, 28, 32, 35, 38, 41, 44],
  y0: -5.0,
  dy: 0.2,
  half: [
    /* x 1 */ [0, 0, 0, 0, 0, 0, 0, 0, 3.68, 5.06, 5.65, 5.99, 6.22, 6.37, 6.47, 6.54, 6.58, 6.61, 6.62, 6.63, 6.63, 6.63, 6.63, 6.63, 6.63, 6.62, 6.61, 6.6, 6.58, 6.55, 6.52, 6.47, 6.42, 6.36, 6.29, 6.2, 6.11, 6, 5.87, 5.73, 5.57, 5.38, 5.16, 4.92, 4.63, 4.29, 3.95, 3.66, 3.43, 3.21, 3.01, 2.82, 2.62],
    /* x 4 */ [0, 2.54, 2.54, 2.54, 6.43, 6.74, 6.97, 7.14, 7.27, 7.37, 7.45, 7.5, 7.55, 7.58, 7.6, 7.61, 7.62, 7.63, 7.63, 7.63, 7.64, 7.64, 7.64, 7.63, 7.63, 7.63, 7.62, 7.61, 7.59, 7.57, 7.54, 7.5, 7.46, 7.41, 7.35, 7.28, 7.2, 7.11, 7.01, 6.9, 6.77, 6.63, 6.47, 6.29, 6.09, 5.85, 5.59, 5.29, 4.97, 4.66, 4.4, 4.16, 3.95],
    /* x 8 */ [0, 2.54, 2.54, 2.54, 6.44, 6.69, 6.87, 7.01, 7.12, 7.21, 7.27, 7.32, 7.35, 7.38, 7.4, 7.41, 7.42, 7.42, 7.43, 7.43, 7.43, 7.43, 7.43, 7.43, 7.43, 7.42, 7.41, 7.4, 7.38, 7.36, 7.33, 7.29, 7.24, 7.19, 7.13, 7.06, 6.98, 6.88, 6.78, 6.66, 6.52, 6.37, 6.2, 6, 5.78, 5.53, 5.25, 4.92, 4.59, 4.31, 4.06, 3.84, 3.63],
    /* x 12 */ [0, 4.15, 5.2, 5.75, 6.11, 6.37, 6.56, 6.7, 6.81, 6.9, 6.96, 7.01, 7.05, 7.08, 7.1, 7.11, 7.12, 7.12, 7.12, 7.13, 7.13, 7.13, 7.13, 7.13, 7.12, 7.12, 7.11, 7.1, 7.08, 7.06, 7.03, 7, 6.95, 6.9, 6.85, 6.78, 6.7, 6.62, 6.52, 6.4, 6.28, 6.14, 5.97, 5.8, 5.59, 5.36, 5.1, 4.79, 4.45, 4.13, 3.87, 3.63, 3.42],
    /* x 16 */ [0, 3.85, 4.94, 5.49, 5.84, 6.1, 6.29, 6.43, 6.54, 6.62, 6.68, 6.73, 6.77, 6.79, 6.81, 6.82, 6.83, 6.84, 6.84, 6.84, 6.84, 6.84, 6.84, 6.84, 6.84, 6.83, 6.83, 6.82, 6.8, 6.78, 6.75, 6.72, 6.68, 6.63, 6.58, 6.52, 6.44, 6.36, 6.27, 6.16, 6.05, 5.91, 5.76, 5.6, 5.41, 5.19, 4.95, 4.66, 4.34, 4.01, 3.73, 3.49, 3.27],
    /* x 20 */ [0, 4.03, 5.04, 5.57, 5.92, 6.17, 6.36, 6.5, 6.61, 6.69, 6.76, 6.8, 6.84, 6.86, 6.88, 6.9, 6.9, 6.91, 6.91, 6.91, 6.91, 6.91, 6.91, 6.91, 6.91, 6.91, 6.9, 6.89, 6.87, 6.85, 6.82, 6.79, 6.75, 6.7, 6.65, 6.58, 6.51, 6.43, 6.34, 6.23, 6.11, 5.98, 5.83, 5.66, 5.47, 5.25, 5.01, 4.72, 4.39, 4.04, 3.72, 3.45, 3.2],
    /* x 24.75 */ [0, 4.35, 5.23, 5.72, 6.05, 6.29, 6.47, 6.61, 6.71, 6.8, 6.86, 6.9, 6.94, 6.96, 6.98, 6.99, 7, 7, 7.01, 7.01, 7.01, 7.01, 7.01, 7.01, 7.01, 7, 6.99, 6.98, 6.97, 6.94, 6.92, 6.88, 6.84, 6.79, 6.74, 6.67, 6.6, 6.51, 6.42, 6.31, 6.19, 6.05, 5.9, 5.73, 5.53, 5.31, 5.05, 4.76, 4.42, 4.03, 3.67, 3.36, 3.08],
    /* x 28 */ [0, 1.64, 5.3, 5.77, 6.08, 6.32, 6.49, 6.62, 6.73, 6.8, 6.86, 6.91, 6.94, 6.97, 6.98, 7, 7, 7.01, 7.01, 7.01, 7.01, 7.01, 7.01, 7.01, 7.01, 7.01, 7, 6.99, 6.97, 6.95, 6.92, 6.89, 6.84, 6.8, 6.74, 6.67, 6.6, 6.51, 6.42, 6.31, 6.18, 6.05, 5.89, 5.72, 5.52, 5.29, 5.03, 4.74, 4.39, 3.97, 3.56, 3.19, 2.85],
    /* x 32 */ [0, 1.64, 5.34, 5.78, 6.09, 6.32, 6.49, 6.62, 6.72, 6.79, 6.85, 6.89, 6.93, 6.95, 6.97, 6.98, 6.99, 6.99, 6.99, 7, 7, 7, 7, 7, 6.99, 6.99, 6.98, 6.97, 6.95, 6.93, 6.9, 6.87, 6.83, 6.78, 6.72, 6.66, 6.58, 6.5, 6.4, 6.29, 6.16, 6.02, 5.87, 5.69, 5.49, 5.26, 5, 4.7, 4.35, 3.91, 3.36, 2.72, 2.04],
    /* x 35 */ [0, 4.15, 4.99, 5.48, 5.83, 6.08, 6.27, 6.42, 6.54, 6.63, 6.7, 6.75, 6.79, 6.82, 6.85, 6.86, 6.87, 6.88, 6.88, 6.88, 6.88, 6.88, 6.88, 6.88, 6.88, 6.87, 6.86, 6.84, 6.82, 6.79, 6.76, 6.71, 6.66, 6.6, 6.53, 6.45, 6.36, 6.26, 6.14, 6.01, 5.86, 5.69, 5.5, 5.29, 5.05, 4.77, 4.44, 4.05, 3.56, 2.91, 1.84, 0, 0],
    /* x 38 */ [0, 2.32, 3.89, 4.56, 4.99, 5.29, 5.53, 5.71, 5.85, 5.96, 6.05, 6.11, 6.16, 6.2, 6.23, 6.25, 6.26, 6.27, 6.27, 6.27, 6.27, 6.27, 6.27, 6.26, 6.25, 6.23, 6.21, 6.17, 6.13, 6.08, 6.01, 5.94, 5.85, 5.74, 5.62, 5.49, 5.33, 5.15, 4.95, 4.71, 4.44, 4.12, 3.73, 3.24, 2.59, 1.42, 0, 0, 0, 0, 0, 0, 0],
    /* x 41 */ [0, 0, 0, 0, 0, 0, 0, 0, 2.69, 3.58, 4.07, 4.38, 4.59, 4.74, 4.84, 4.91, 4.95, 4.98, 4.98, 4.99, 4.99, 4.98, 4.97, 4.94, 4.9, 4.84, 4.77, 4.68, 4.57, 4.43, 4.27, 4.08, 3.85, 3.57, 3.23, 2.79, 2.18, 1.02, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    /* x 44 */ [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1.4, 1.88, 2.08, 2.15, 2.17, 2.16, 2.11, 2.01, 1.84, 1.57, 1.09, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  ],
};

/**
 * 侧视剪影 [x, yMin, yMax]：同一采样（HULL_fuselage 每站位 y 极值；x 16 / 20 / 24.75 的 yMin 取
 * BELLY_seed_vault_armor 下沿）。2026-10-04 采样，供 ShipMap 缩略图使用。
 */
export const HULL_SILHOUETTE: Vec3[] = [
  [1, -3.46, 6.54],
  [4, -4.83, 7.6],
  [8, -4.97, 7.29],
  [12, -4.91, 7.21],
  [16, -6.8, 7.04],
  [20, -6.81, 6.83],
  [24.75, -5.88, 6.53],
  [28, -4.98, 6.22],
  [32, -5, 5.64],
  [35, -4.97, 5.09],
  [38, -4.84, 4.06],
  [41, -3.52, 2.44],
  [44, -2.31, -0.06],
];

/** 船壳蒙皮厚度：内轮廓 = 外表面 − HULL_SKIN */
export const HULL_SKIN = 0.15;

/** 船壳右舷外表面半宽（双线性插值；x 夹到表内，y 超出表范围返回 0） */
export function hullHalfWidth(x: number, y: number): number {
  const xs = HULL_PROFILE.x;
  const n = HULL_PROFILE.half[0].length;
  const fy = (y - HULL_PROFILE.y0) / HULL_PROFILE.dy;
  if (fy < 0 || fy > n - 1) return 0;
  const cx = Math.min(Math.max(x, xs[0]), xs[xs.length - 1]);
  let i = 0;
  while (i < xs.length - 2 && cx > xs[i + 1]) i++;
  const tx = (cx - xs[i]) / (xs[i + 1] - xs[i]);
  const j = Math.min(Math.floor(fy), n - 2);
  const ty = fy - j;
  const h = HULL_PROFILE.half;
  const a = h[i][j] + (h[i][j + 1] - h[i][j]) * ty;
  const b = h[i + 1][j] + (h[i + 1][j + 1] - h[i + 1][j]) * ty;
  return a + (b - a) * tx;
}

/** 船壳内轮廓半宽（可能为负：该处无船壳内空间） */
export function hullInner(x: number, y: number): number {
  return hullHalfWidth(x, y) - HULL_SKIN;
}

/** x 区间内的最小内轮廓半宽（插值在表站位之间线性，极小值落在端点或站位上） */
export function hullInnerMin(x: Range, y: number): number {
  const xs = [x[0], x[1], ...HULL_PROFILE.x.filter((s) => s > x[0] && s < x[1])];
  return Math.min(...xs.map((s) => hullInner(s, y)));
}

/** 船员胶囊（crew.config 的 CREW_BODY 引用此值）：半径 / 柱段长，总高 = length + 2·radius */
export const CAPSULE = { radius: 0.35, length: 1.1 };
export const CAPSULE_H = CAPSULE.length + 2 * CAPSULE.radius;

/** 胶囊离地 h 处的半宽（球冠 + 柱段） */
export function capsuleHalfWidth(h: number): number {
  const r = CAPSULE.radius;
  if (h < 0 || h > CAPSULE_H) return 0;
  if (h < r) return Math.sqrt(Math.max(0, r * r - (r - h) ** 2));
  if (h > CAPSULE_H - r) return Math.sqrt(Math.max(0, r * r - (h - CAPSULE_H + r) ** 2));
  return r;
}

/**
 * 船壳净空检查高度：从柱段底部（离地 0.35）到头顶。脚下的球冠不计——
 * A / C 层地板外沿贴着船壳曲面（x 16 处 C 层地板高度的内轮廓只有 4.79），格栅地台一直铺到船壳。
 */
export const CLEARANCE_H0 = CAPSULE.radius;

/** 站在 (x, floorY, z) 的胶囊是否整体在船壳内轮廓之内（|z| 对称，左右舷通用） */
export function capsuleInHull(x: number, floorY: number, z: number, step = 0.05): boolean {
  for (let h = CLEARANCE_H0; h <= CAPSULE_H + 1e-9; h += step) {
    if (Math.abs(z) + capsuleHalfWidth(h) > hullInner(x, floorY + h) + 1e-9) return false;
  }
  return true;
}

/**
 * 舱室截面：(z, y) 平面内「矩形 ∩ 船壳内轮廓」的多边形（逆时针：右沿自下而上，再左沿自上而下）。
 * x 取 xr 区间内的最小半宽（默认整个舱段）。火种库在腹部装甲内，不受 HULL_fuselage 约束，返回矩形。
 */
export function roomSection(room: RoomDef, xr: Range = room.x): Vec2[] {
  const [z0, z1] = room.z;
  const [y0, y1] = room.y;
  if (room.deck === 'V') return [[z1, y0], [z1, y1], [z0, y1], [z0, y0]];
  const { y0: t0, dy } = HULL_PROFILE;
  const ys = [y0];
  for (let k = Math.ceil((y0 - t0) / dy + 1e-9); t0 + k * dy < y1 - 1e-9; k++) ys.push(Math.round((t0 + k * dy) * 1e4) / 1e4);
  ys.push(y1);
  const right: Vec2[] = [];
  const left: Vec2[] = [];
  for (const y of ys) {
    const w = hullInnerMin(xr, y);
    const r = Math.min(z1, w);
    const l = Math.max(z0, -w);
    if (r - l < 1e-6) continue;
    right.push([r, y]);
    left.push([l, y]);
  }
  return [...right, ...left.reverse()];
}

export const LAYERS = { BASE: 0, GLB: 1, DETAIL: 2, FRONT: 3, MASK: 4, NAME: 5 } as const;
/**
 * 全景 / 外观 / 楼层：0 + 1 + 前脸 + 舱名牌；跟随：0 + 2 + 前脸；
 * 舱室：0 + 2 + 遮罩——不画前脸门框门扇（机位离前脸只有 3–4 m，门扇会横在画面中央，p3-review 第 1–3 条，用户选 1A），
 * 只画剖切面遮罩把本舱天花以上 / 地板以下盖住（用户选 2A）。
 */
export const SHOT_LAYERS = {
  wide: [LAYERS.BASE, LAYERS.GLB, LAYERS.FRONT, LAYERS.NAME],
  close: [LAYERS.BASE, LAYERS.DETAIL, LAYERS.FRONT],
  room: [LAYERS.BASE, LAYERS.DETAIL, LAYERS.MASK],
};

/* ---------------- 版面（§7） ---------------- */

export type StageLayout = 'portrait' | 'landscape';

export const LAYOUT_SIZE: Record<StageLayout, { w: number; h: number }> = {
  portrait: { w: 1080, h: 1920 },
  landscape: { w: 1920, h: 1080 },
};

export function layoutAspect(layout: StageLayout): number {
  const s = LAYOUT_SIZE[layout];
  return s.w / s.h;
}

export interface Rect2 {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 横屏底部 ShipMap 条（设计坐标 1920×1080） */
export const LANDSCAPE_MAP: Rect2 = { x: 0, y: 880, w: 1920, h: 200 };

/** 竖屏「薪」监控墙（设计坐标 1080×1920） */
export const MONITOR_WALL = {
  ticker: { x: 0, y: 0, w: 1080, h: 134 } as Rect2,
  map: { x: 0, y: 134, w: 1080, h: 250 } as Rect2,
  feeds: [
    { x: 24, y: 400, w: 1032, h: 488 },
    { x: 24, y: 904, w: 1032, h: 488 },
    { x: 24, y: 1408, w: 1032, h: 488 },
  ] as Rect2[],
  /** 每路画面的边框（设计像素）与颜色（合成着色器画） */
  frame: { width: 2, color: PALETTE.steelLight },
  /** 合成场景背景（画面之间的缝隙） */
  background: PALETTE.background,
};
export const FEED_ASPECT = MONITOR_WALL.feeds[0].w / MONITOR_WALL.feeds[0].h;

/**
 * ShipMap 缩略剖面（SVG，世界坐标 x / y，y 向上）：viewBox 与 CAM-SEC-01 取景框一致（x −4 → 46、y −7 → 9.8）。
 * 侧视图里逃生舱坞（左舷）与居住舱重叠，画成 C 层底部一条 escapeBand 高的窄带。
 */
export const SHIP_MAP = {
  x: [-4, 46] as Range,
  y: [-7, 9.8] as Range,
  /** 层标按钮的 x 范围（船尾端面之外） */
  deckLabelX: [-3.6, -0.4] as Range,
  escapeBand: 0.9,
  /** 舱室填充不透明度：常态 / 当前机位 */
  fill: 0.2,
  fillActive: 0.55,
  stroke: 0.06,
  strokeActive: 0.18,
  /** 舱名最大字号（世界单位，窄舱按宽度自动缩小） */
  label: 0.62,
  /** 船员点：半径、离地高度（画在身体中部） */
  crewR: 0.5,
  crewLift: 0.9,
  hull: '#141b27',
  hullStroke: PALETTE.steelLight,
  hatch: PALETTE.oathRed,
  highlight: PALETTE.amber,
};

/* ---------------- 光源（≤ 8，其余一律自发光 + Bloom） ---------------- */

export const MAX_LIGHTS = 8;

export interface LightDef {
  id: string;
  type: 'ambient' | 'hemisphere' | 'directional' | 'point';
  color: string;
  groundColor?: string;
  intensity: number;
  /** 世界坐标 */
  pos?: Vec3;
  distance?: number;
  decay?: number;
}

export const LIGHTS: LightDef[] = [
  { id: 'ambient', type: 'ambient', color: '#9aa0a6', intensity: 0.7 },
  { id: 'hemi', type: 'hemisphere', color: '#e2ddd6', groundColor: '#2a2e32', intensity: 0.75 },
  { id: 'star', type: 'directional', color: '#fff6ee', intensity: 1.15, pos: [60, 80, 50] },
  { id: 'hydro', type: 'point', color: '#d8ead0', intensity: 16, pos: [14.25, 4.4, -1.0], distance: 12, decay: 1.5 },
  { id: 'mess', type: 'point', color: '#f0e8dc', intensity: 18, pos: [32.0, 4.6, -1.0], distance: 14, decay: 1.45 },
  { id: 'core', type: 'point', color: '#efe4d4', intensity: 16, pos: [5.0, -1.0, -1.0], distance: 14, decay: 1.5 },
  { id: 'bridge', type: 'point', color: '#e8eef2', intensity: 20, pos: [39.5, 3.2, 0], distance: 16, decay: 1.4 },
  { id: 'cabins', type: 'point', color: '#f0e8dc', intensity: 16, pos: [23.0, -1.6, 2.5], distance: 18, decay: 1.45 },
];
