/* ============================================================
   《红船·星泊》3D 舞台 · 静态配置（P3 水平舰体）
   全部尺寸 / 位置 / 颜色 / 机位 / 光源的唯一来源；动效参数见 fx.config.ts。
   坐标：three(x, y, z) = spec(X, Z, −Y)。船尾端面 x = 0，船首 x = 45，+y 向上，
   +z 为右舷（剖面镜头一侧）。舱室、锚点、机位、家具一律为世界坐标。
   布局来源：art/ship/xingbo_v4_decks.md（v4.3），施工依据 .agents/tasks/p3-plan.md。
   ============================================================ */

import { FX } from './fx.config';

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

/** 各功能区墙面 / 灯带配色 */
export const ZONE_STYLE: Record<Zone, { wall: string; floor: string; strip: string; stripIntensity: number }> = {
  command: { wall: '#6d757c', floor: '#4a5258', strip: '#efe8dc', stripIntensity: 0.7 },
  living: { wall: '#707674', floor: '#4c5154', strip: '#efe8dc', stripIntensity: 0.65 },
  guard: { wall: '#656e74', floor: '#434a4f', strip: '#e4ecef', stripIntensity: 0.6 },
  dead: { wall: '#262d33', floor: '#171d22', strip: '#c8102e', stripIntensity: 0.9 },
  power: { wall: '#646c72', floor: '#42484d', strip: '#efe4d2', stripIntensity: 0.65 },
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

/* ---------------- 舱室（§3，22 + 火种库） ---------------- */

const FULL_Z: Range = [-6.5, ROOM_FRONT_Z];
const CABIN_Z: Range = [0.9, ROOM_FRONT_Z];

/** 前脸门：门洞中心 x，开向本层廊道门线 */
function frontDoor(deck: ViewDeck, x: number): DoorDef {
  return { x, z: ROOM_FRONT_Z, axis: 'z', inside: [x, ROOM_FRONT_Z - DOOR_INSET], outside: [x, DOOR_LINE_Z[deck]] };
}

type AnchorSpec = [id: string, kind: AnchorKind, x: number, z: number];

/** 舱室机位（P4 §2.2）：机位在右舷廊道里贴近本舱前脸，从舱室一端斜对角看向另一端的后墙角 */
function cam(label: string, kind: CamKind, pos: Vec3, target: Vec3, fov: number, subject: Vec3[], opts: { tag?: TagMode; nearZ?: number } = {}): CamDef {
  return { label, kind, pos, target, fov, subject, ...opts };
}

interface RoomSpec {
  id: RoomId;
  zh: string;
  deck: DeckId;
  x: Range;
  z?: Range;
  y?: Range;
  /** 数字 = 前脸门中心 x */
  door: number | DoorDef | null;
  access: Access;
  owner?: CrewId;
  allow?: CrewId[];
  anchors: AnchorSpec[];
  cams: CamDef[];
  zone: Zone;
}

function room(s: RoomSpec): RoomDef {
  const y0 = deckFloorY(s.deck);
  const door = typeof s.door === 'number' ? frontDoor(s.deck as ViewDeck, s.door) : s.door;
  return {
    id: s.id, zh: s.zh, deck: s.deck, x: s.x, z: s.z ?? FULL_Z, y: s.y ?? DECKS[s.deck].y,
    door, access: s.access, owner: s.owner, allow: s.allow, zone: s.zone, cams: s.cams,
    anchors: s.anchors.map(([id, kind, x, z]) => ({ id, kind, pos: [x, y0, z] as Vec3 })),
  };
}

/* A 指挥层：地板 1.8；机位 z 5.45、眼高 3.7–3.9 */
const A_ROOMS: RoomDef[] = [
  room({ id: 'engine_control', zh: '轮机控制室', deck: 'A', x: [1, 5], door: 3.0, access: 'open', owner: 'zhou_shenxing', zone: 'power',
    anchors: [['engine_desk', 'console', 3.0, -2.0], ['engine_valve', 'stand', 4.2, 1.5]],
    cams: [cam('轮机仪表台', 'wide', [4.6, 3.7, 5.45], [1.6, 2.7, -1.5], 58, [[3.0, 2.3, -3.2]])] }),
  room({ id: 'workshop', zh: '维修工坊', deck: 'A', x: [5, 9], door: 7.6, access: 'open', owner: 'zhou_shenxing', zone: 'power',
    anchors: [['workshop_bench', 'console', 6.5, -2.2], ['workshop_rack', 'stand', 8.0, 1.0]],
    cams: [
      cam('维修工坊', 'wide', [8.6, 3.7, 5.45], [5.4, 2.6, -2.0], 58, [[6.5, 2.75, -3.3], [8.2, 2.9, -1.2]]),
      cam('老周的扳手墙', 'detail', [7.8, 3.3, 5.45], [6.3, 2.9, -3.6], 34, [[7.0, 3.7, -6.2]]),
    ] }),
  room({ id: 'hydro', zh: '生态中庭', deck: 'A', x: [11, 17.5], door: 14.2, access: 'public', owner: 'a_li', zone: 'living',
    anchors: [['hydro_tend', 'stand', 13.0, -2.0], ['hydro_bench', 'seat', 15.5, 1.5], ['hydro_walk', 'stand', 16.6, 2.6]],
    cams: [
      cam('垂直农场', 'wide', [16.9, 3.9, 5.45], [12.8, 2.8, -1.8], 60, [[14.25, 3.1, -3.6], [15.5, 2.05, 1.0], [12.0, 2.8, 1.5]]),
      cam('阿荔的苗床', 'detail', [15.8, 3.4, 5.45], [13.0, 2.9, -2.6], 36, [[13.0, 3.0, -3.2]]),
    ] }),
  room({ id: 'cold_store', zh: '食品冷藏', deck: 'A', x: [17.5, 21.5], door: 19.5, access: 'public', owner: 'chen_mo', zone: 'living',
    anchors: [['cold_rack', 'stand', 18.4, -2.5], ['cold_crate', 'stand', 19.0, 0.7]],
    cams: [
      cam('冷藏货架', 'wide', [20.9, 3.7, 5.45], [18.6, 2.6, 0.2], 62, [[18.4, 2.8, -3.4], [18.0, 1.0, -0.65]]),
      cam('货箱区', 'detail', [18.2, 3.4, 5.45], [18.0, 2.0, -0.65], 40, [[18.0, 1.0, -0.65]]),
    ] }),
  room({ id: 'mess', zh: '厨餐合一', deck: 'A', x: [25.1, 35], door: 31.0, access: 'public', zone: 'living',
    anchors: [
      ['galley_stove', 'console', 27.2, -2.4], ['galley_prep', 'stand', 28.0, 1.4],
      ['mess_seat_1', 'seat', 31.6, -1.1], ['mess_seat_2', 'seat', 32.7, -1.1], ['mess_seat_3', 'seat', 33.8, -1.1],
      ['mess_oath', 'stand', 29.7, -0.4], ['mess_window', 'stand', 34.0, 2.6],
    ],
    cams: [
      cam('誓约墙', 'wide', [33.4, 3.45, 5.45], [27.5, 2.7, -2.2], 62, [[27.2, 2.25, -3.4], [33.2, 2.55, -2.45], [29.7, 3.0, -0.4]]),
      cam('长桌', 'detail', [30.4, 3.4, 5.45], [32.9, 2.5, -1.8], 44, [[32.7, 2.6, -2.2]]),
    ] }),
];

/** 舰桥门：x = 35 横隔壁上、B 层门线处，开向 +x */
const BRIDGE_DOOR: DoorDef = { x: 35, z: DOOR_LINE_Z.B, axis: 'x', inside: [35 + DOOR_INSET, DOOR_LINE_Z.B], outside: [35 - DOOR_INSET, DOOR_LINE_Z.B] };

/* B 生活层：地板 −1.4；机位 z 5.8（门线 6.05 之内）、眼高 0.4–0.9 */
const B_ROOMS: RoomDef[] = [
  room({ id: 'core', zh: '聚变核心', deck: 'B', x: [1, 9], y: [-4.6, 1.8], door: 6.8, access: 'open', owner: 'zhou_shenxing', zone: 'power',
    // 锚点在右舷侧 B 层高度的检修走道上（反应堆在 B+C 挑高坑里）
    anchors: [['core_panel', 'console', 2.6, 3.6], ['core_monitor', 'console', 7.8, 3.6]],
    cams: [
      cam('聚变核心', 'wide', [8.4, 0.9, 5.8], [3.2, -1.6, -1.0], 60, [[5.5, -1.7, -1.0], [2.6, -0.9, 2.8]]),
      cam('核心控制台', 'detail', [4.6, 0.4, 5.8], [2.6, -0.5, 2.6], 42, [[2.6, -0.5, 2.8]]),
    ] }),
  room({ id: 'logistics', zh: '后勤库 · 气闸', deck: 'B', x: [11, 17.0], door: 15.8, access: 'open', owner: 'chen_mo', zone: 'guard',
    anchors: [['logistics_airlock', 'stand', 14.25, -4.6], ['logistics_shelf', 'stand', 15.0, -2.6], ['logistics_terminal', 'console', 12.5, 1.6]],
    cams: [
      cam('气闸门', 'wide', [15.9, 0.5, 5.8], [12.2, -0.4, -3.2], 60, [[14.25, -0.2, -5.6], [16.05, -0.3, -3.6]]),
      cam('陈默的货签架', 'detail', [12.2, 0.3, 5.8], [16.0, -0.3, -3.2], 34, [[16.05, -0.3, -3.2]]),
    ] }),
  room({ id: 'medbay', zh: '医疗舱', deck: 'B', x: [17.0, 21.5], door: 20.5, access: 'open', owner: 'lin_zhiwan', zone: 'living',
    anchors: [
      ['medbay_bedside', 'stand', 19.3, -0.9], ['medbay_desk', 'console', 18.55, 2.2],
      ['counsel_chair_1', 'seat', 19.5, -4.25], ['counsel_chair_2', 'seat', 20.3, -4.25],
    ],
    cams: [
      cam('双床诊疗区', 'wide', [20.9, 0.5, 5.8], [17.8, -0.4, -1.7], 58, [[17.7, -1.0, -2.3], [17.6, -1.0, 0.4], [17.55, -0.5, 2.2]]),
      cam('护士工作站', 'detail', [19.6, 0.2, 5.8], [17.7, -0.3, 2.2], 42, [[17.55, -0.5, 2.2]]),
      cam('疏导隔间', 'detail', [19.2, 0.4, 5.8], [19.35, -0.9, -4.2], 48, [[19.5, -0.85, -4.25], [20.3, -0.85, -4.25], [19.95, -0.3, -5.5]]),
    ] }),
  room({ id: 'gym', zh: '锻炼舱', deck: 'B', x: [25.1, 29.6], door: 27.1, access: 'public', zone: 'living',
    anchors: [['gym_mat', 'stand', 27.3, -2.2], ['gym_open', 'stand', 28.3, 0.2]],
    cams: [cam('训练区', 'wide', [26.0, 0.5, 5.8], [28.6, -0.4, -1.6], 56, [[26.5, -0.9, 1.2], [27.3, -1.3, -2.2]])] }),
  room({ id: 'briefing', zh: '安保 · 武器 · 值更', deck: 'B', x: [29.6, 35], door: 32.2, access: 'public', owner: 'lu_ye', zone: 'guard',
    anchors: [
      ['briefing_seat_1', 'seat', 32.2, -0.7], ['briefing_seat_2', 'seat', 33.4, -0.7], ['briefing_table', 'stand', 32.8, 0.5],
      ['security_console', 'console', 30.5, -1.0], ['armory_rack', 'stand', 30.5, -0.6],
    ],
    cams: [
      cam('值更与武器区', 'wide', [34.2, 0.5, 5.8], [30.5, -0.3, -1.2], 56, [[32.2, -0.9, -0.7], [33.4, -0.9, -0.7], [30.5, -0.6, -3.3]]),
      cam('舰桥前厅', 'detail', [31.2, 0.4, 5.8], [34.2, -0.2, 0.0], 44, [[34.6, 0.2, 0.0]]),
    ] }),
  room({ id: 'bridge', zh: '舰桥', deck: 'B', x: [35, 45], z: [-6.5, 6.5], y: [-1.4, 5.0], door: BRIDGE_DOOR, access: 'open', owner: 'su_yan', zone: 'command',
    anchors: [
      ['bridge_obs', 'stand', 37.2, 2.2], ['bridge_altar', 'stand', 38.39, 0.3],
      ['bridge_helm', 'seat', 38.39, -3.35], ['bridge_nav', 'seat', 38.39, 3.35],
      ['bridge_xin', 'stand', 37.8, -1.6],
    ],
    // The usable bridge shell ends at bridgeCanopyX; keep every station and camera target inside it.
    // Gallery star map / telescope are visual + camera only (planWalk pins walk y to the B floor).
    cams: [
      cam('指挥中枢', 'wide', [35.8, 0.2, 5.7], [39.7, -0.3, 0.0], 62, [[35.95, -0.6, 4.0], [36.9, -0.7, 1.8], [38.39, -0.6, -3.35], [38.39, -0.6, 3.35]]),
      cam('战术桌', 'detail', [35.9, 0.8, 5.5], [39.4, -0.5, 0.0], 48, [[39.4, -0.5, 0.0]]),
      cam('驾驶席', 'detail', [36.6, 0.35, 5.5], [39.7, -0.4, 0.0], 46, [[38.39, -0.6, -3.35], [38.39, -0.6, 3.35]]),
      cam('上层廊 · 星图台', 'detail', [35.70, 2.90, 6.00], [36.15, 1.930, 4.50], 24, [[36.15, 2.05, 4.50]]),
      cam('上层廊 · 观星', 'detail', [35.40, 2.90, 6.00], [35.45, 1.877, 4.35], 24, [[35.45, 2.05, 4.35]]),
    ] }),
];

/** 6 间居住舱（v4.3：船尾 3 间 3.5 m，船首 3 间 3.1 m，深 4 m） */
export const CABINS: { id: RoomId; who: CrewId; short: string; zh: string; x: Range; door: number }[] = [
  { id: 'cabin_zhou', who: 'zhou_shenxing', short: 'zhou', zh: '老周居住舱', x: [11, 14.5], door: 12.0 },
  { id: 'cabin_lu', who: 'lu_ye', short: 'lu', zh: '陆野居住舱', x: [14.5, 18], door: 15.5 },
  { id: 'cabin_lin', who: 'lin_zhiwan', short: 'lin', zh: '林知晚居住舱', x: [18, 21.5], door: 19.0 },
  { id: 'cabin_ali', who: 'a_li', short: 'ali', zh: '阿荔居住舱', x: [25.1, 28.6], door: 27.0 },
  { id: 'cabin_su', who: 'su_yan', short: 'su', zh: '苏砚居住舱', x: [28.6, 32.1], door: 30.0 },
  { id: 'cabin_chen', who: 'chen_mo', short: 'chen', zh: '陈默居住舱', x: [32.1, 35.6], door: 33.8 },
];

/**
 * v5 crew cabin (room-local at the real 3.5 × 4.0 m size; world z = 2.9 + local z).
 * Ensuite + wardrobe on the inner wall, single berth toward the door with a locker
 * bank above, short vanity + info screen mid-right, side-wall coat rack near the
 * door, cinematic spare door on the inner wall (visual only — not registered).
 *
 * Collision notes:
 * - Overhead berth lockers sit above walk height but share the berth aisle face;
 *   ground boxes use the bunk-frame face (local x = −0.738), not the 2 cm pulls.
 * - zhou / lu / lin doors sit on that berth face (local x ≈ −0.75). `bed` is
 *   narrowed so door.inside stays PATH_HALF (0.40 m) from the shrunk rect;
 *   `bed_face` restores aisle-face collision away from the doorway. zhou's
 *   left-front corner also hits the C-deck floor hull, so `bed` starts at
 *   world x = 11.42 and `bed_wall` covers the wall side at a hull-safe z_max.
 * - Side-coat z is capped per cabin by hullInner at the floor (chen / lu).
 * - Spare door is not a navigation door and is not a walk obstacle.
 */
/** Visual-only spare door on the inner wall, in room-local space (world z = 2.9 + local z). */
export const CABIN_SPARE_DOOR = {
  localX: [-0.41, 0.57] as Range,
  localY: [0, 2.18] as Range,
};

export function isCrewCabin(id: RoomId): boolean {
  return CABINS.some((c) => c.id === id);
}

/** World-space opening cut into the game cabin shell so the cinematic spare door shows. */
export function cabinSpareDoorWorld(r: { x: Range; y: Range }): { x: Range; y: Range } {
  const cx = (r.x[0] + r.x[1]) / 2;
  const y0 = r.y[0];
  return {
    x: [cx + CABIN_SPARE_DOOR.localX[0], cx + CABIN_SPARE_DOOR.localX[1]],
    y: [y0 + CABIN_SPARE_DOOR.localY[0], y0 + CABIN_SPARE_DOOR.localY[1]],
  };
}

function cabinLayout(c: (typeof CABINS)[number]) {
  const [x0, x1] = c.x;
  const cx = (x0 + x1) / 2;
  const doorLocalX = c.door - cx;
  const tightDoor = doorLocalX < -0.5;
  const y0 = deckFloorY('C');
  const yCoat = y0 + 2.42;

  const bedFull = { x: cx - 1.244, z: 3.510, size: [1.012, 2.55, 2.280] as Vec3 };
  // Visual aisle face at cx-0.738; narrowed so shrunk x1 stays 0.40 m from the door.
  const bedNarrow = { x: cx - 1.425, z: 3.510, size: [0.650, 2.55, 2.280] as Vec3 };
  const bedFace = { x: cx - 0.939, z: 3.160, size: [0.322, 2.55, 1.580] as Vec3 };
  // zhou only: left-front corner (x 11.00, z 4.65, floor) is outside the C-deck hull.
  const zhouBed = { x: 11.535, z: 3.510, size: [0.230, 2.55, 2.280] as Vec3 };
  const zhouWall = { x: 11.210, z: 3.370, size: [0.420, 2.55, 2.000] as Vec3 };

  const desk = { x: cx + 1.500, z: 3.590, size: [0.50, 0.95, 0.976] as Vec3 };
  const stoolX = cx + 0.750;
  const locker = { x: cx - 0.980, z: 1.119, size: [1.050, 2.430, 0.438] as Vec3 };
  const wetcell = { x: cx + 1.170, z: 1.795, size: [1.160, 2.55, 1.790] as Vec3 };

  const coatX0 = cx + 1.390;
  const coatX1 = cx + 1.750;
  const coatZ0 = 4.202;
  const coatZ1Vis = 4.858;
  const coatZCap = Math.min(
    hullInner(coatX0, y0), hullInner(coatX1, y0),
    hullInner(coatX0, yCoat), hullInner(coatX1, yCoat),
  ) - 0.001;
  const coatZ1 = Math.min(coatZ1Vis, coatZCap);
  const sidecoat = { x: cx + 1.570, z: (coatZ0 + coatZ1) / 2, size: [0.360, 2.42, coatZ1 - coatZ0] as Vec3 };

  const isZhou = c.id === 'cabin_zhou';
  return {
    tightDoor,
    isZhou,
    bed: isZhou ? zhouBed : tightDoor ? bedNarrow : bedFull,
    bedFace,
    bedWall: zhouWall,
    bedAnchor: { x: cx - 0.738 + 0.42, z: 3.50 },
    desk,
    deskAnchor: { x: stoolX, z: desk.z },
    stool: { x: stoolX, z: desk.z },
    locker,
    wetcell,
    sidecoat,
  };
}

/** 居住舱机位名：detail 机位 = 「<人名>的信物」 */
const CABIN_KEEPSAKE_ZH: Record<CrewId, string> = {
  zhou_shenxing: '老周的扳手',
  lu_ye: '陆野的钥匙挂钩',
  lin_zhiwan: '林知晚的听诊器',
  a_li: '阿荔的花架',
  su_yan: '苏砚的星图墙',
  chen_mo: '陈默的收纳箱',
};

/**
 * 居住舱信物的世界坐标（与 scene/interior/props/CabinProps.tsx 的 Keepsakes 同一摆法：
 * 后墙 = 舱后沿 + 0.05（居住舱后墙离船壳远，内衬就是平面 z 0.9）；床 / 书桌 / 储物柜见 cabinLayout）
 */
function cabinKeepsake(c: (typeof CABINS)[number]): Vec3 {
  const l = cabinLayout(c);
  const cx = (c.x[0] + c.x[1]) / 2;
  const y0 = deckFloorY('C');
  const wall = CABIN_Z[0] + 0.05;
  switch (c.who) {
    case 'zhou_shenxing':
      return [c.x[0] + 0.04, y0 + 1.25, wall + 0.05];
    case 'lu_ye':
      // Hook sits on the wardrobe front (inner-end wardrobe in v5), not on the spare-door bay.
      return [l.locker.x, y0 + 1.45, l.locker.z + l.locker.size[2] / 2 + 0.08];
    case 'lin_zhiwan':
      return [l.desk.x, y0 + 0.85, l.desk.z];
    case 'a_li':
      // Planter is in front of the wardrobe; the inner-wall centre is now the spare door.
      return [l.locker.x, y0 + 1.15, l.locker.z + 0.55];
    case 'su_yan':
      return [cx, y0 + 1.75, wall];
    case 'chen_mo':
      return [cx - 0.25, y0 + 1.2, wall + 0.17];
  }
}

/* C 居住层：地板 −4.6；机位 z 5.45、眼高 −2.6 到 −3.0 */
const C_ROOMS: RoomDef[] = [
  ...CABINS.map((c) => {
    const l = cabinLayout(c);
    const cx = (c.x[0] + c.x[1]) / 2;
    const near0 = c.door - c.x[0] < (c.x[1] - c.x[0]) / 2;
    const y0 = deckFloorY('C');
    const k = cabinKeepsake(c);
    // Official wide: stand just inside the front face (z 4.40, past the berth end wall
    // at z ≈ 4.49–4.64) and 0.75 m right of centre, looking across the aisle at the
    // berth's long side (mattress, edge, overhead locker fronts). Cabin-wide exception
    // to the corridor gap rule; offCenter still holds. Not an inner-wall close-up.
    const wide = cam('床与舱内', 'wide', [cx + 0.75, -2.55, 4.38], [cx - 0.80, -3.50, 3.25], 60, [
      [cx - 0.80, y0 + 0.30, 3.30],
      [cx - 1.05, y0 + 0.22, 3.20],
      [cx - 0.73, y0 + 1.88, 3.40],
      [cx + 0.08, y0 + 1.10, 1.00],
    ]);
    const detail = cam(CABIN_KEEPSAKE_ZH[c.who], 'detail', [near0 ? c.x[1] - 0.6 : c.x[0] + 0.6, -3.0, 5.45], k, 34, [k]);
    return room({ id: c.id, zh: c.zh, deck: 'C', x: c.x, z: CABIN_Z, door: c.door, access: 'private', owner: c.who, zone: 'living',
      anchors: [[`cabin_${c.short}_bed`, 'bed', l.bedAnchor.x, l.bedAnchor.z], [`cabin_${c.short}_desk`, 'stand', l.deskAnchor.x, l.deskAnchor.z]],
      cams: [wide, detail] });
  }),
  // 2 个逃生舱（各 3 座，01 完好、02 受损，弹射口在左舷）；从左舷应急通道进，不做寻路
  // 例外（p4-plan §2.2 规则 1）：在居住舱后面、看不到前脸，保留 P3 机位 z 8.5，近裁面截到本舱前沿之内
  room({ id: 'escape_bay', zh: '逃生舱坞', deck: 'C', x: [13, 18.5], z: [-6.5, -0.7], door: null, access: 'sealed', zone: 'guard',
    anchors: [], cams: [cam('逃生舱坞', 'wide', [15.75, -2.6, 8.5], [15.75, -3.4, -4.3], 12, [[15.75, -3.6, -4.3]], { nearZ: -2.45 })] }),
  // 登陆艇坞：左舷扩大，门=null，不进寻路 / 公共池；人员经左舷通道或升降井门厅进出（通道在 x=22 处视觉连通）
  room({ id: 'landing_bay', zh: '登陆艇坞', deck: 'C', x: [22.0, 35.6], z: [-6.5, 0.9], door: null, access: 'sealed', zone: 'guard',
    anchors: [], cams: [cam('登陆艇坞', 'wide', [25.5, -2.6, 1.85], [31.8, -3.4, -3.5], 54, [[28.8, -3.8, -2.8]])] }),
];

/* 火种库：地板 −6.8；机位 z 4.55（离火种库前沿 z 4 只有 0.55 m，p3-review 第 2 条）、眼高 −5.75（P5 R1：从 −5.5 下调，少拍天花） */
const V_ROOMS: RoomDef[] = [
  room({ id: 'vault', zh: '火种库', deck: 'V', x: [12, 26], z: [-4, 4], door: null, access: 'sealed', zone: 'dead',
    anchors: [],
    cams: [
      cam('储存罐长廊', 'wide', [13.0, -5.75, 4.4], [21.8, -5.95, -3.0], 52, [[16.0, -6.0, -2.5], [20.0, -6.0, -2.5]]),
      cam('破口与纪念墙', 'wide', [16.0, -5.75, 4.4], [23.0, -5.85, -2.0], 50, [[18.2, -6.3, 3.6], [25.0, -5.85, -3.9]]),
    ] }),
];

/** 声明顺序 = 同层机位编号顺序 */
export const ROOM_IDS: RoomId[] = [...A_ROOMS, ...B_ROOMS, ...C_ROOMS, ...V_ROOMS].map((r) => r.id);
export const ROOMS: Record<RoomId, RoomDef> = Object.fromEntries([...A_ROOMS, ...B_ROOMS, ...C_ROOMS, ...V_ROOMS].map((r) => [r.id, r])) as Record<RoomId, RoomDef>;
export function roomsOnDeck(deck: DeckId): RoomId[] {
  return ROOM_IDS.filter((r) => ROOMS[r].deck === deck);
}

/**
 * 禁入规则的唯一实现（调度器、门开合、测试共用）：
 * sealed 谁都不能进；private 只有主人；restricted 只有白名单；open / public 都可进。
 */
export function canEnter(crew: CrewId, roomId: RoomId): boolean {
  const r = ROOMS[roomId];
  switch (r.access) {
    case 'sealed':
      return false;
    case 'private':
      return r.owner === crew;
    case 'restricted':
      return !!r.allow?.includes(crew);
    default:
      return true;
  }
}

/* ---------------- 非舱室区（只有几何和道具，无锚点） ---------------- */

export interface FillerDef {
  id: string;
  zh: string;
  x: Range;
  z: Range;
  y: Range;
  /** 左右舷对称各一个（z 取正值区间，另一个镜像到 −z） */
  mirror?: boolean;
}

export const FILLERS: FillerDef[] = [
  { id: 'ladder', zh: '应急爬梯井', x: [9, 11], z: FULL_Z, y: [-4.6, 5.0] },
  { id: 'safety_ladder', zh: '安全爬梯', x: [21.5, 22.6], z: [2.4, 4.9], y: [-4.6, 5.0] },
  { id: 'shaft_equip_A', zh: '升降井设备间', x: [21.5, 25.1], z: [-6.5, 2.4], y: DECKS.A.y },
  { id: 'shaft_equip_B', zh: '升降井设备间', x: [21.5, 25.1], z: [-6.5, 2.4], y: DECKS.B.y },
  { id: 'shaft_lobby_C', zh: '升降井门厅', x: [21.5, 25.1], z: [0.9, 2.4], y: DECKS.C.y },
  { id: 'life_support', zh: '生命维持', x: [11, 13], z: [-6.5, 0.9], y: DECKS.C.y },
  { id: 'water_storage', zh: '水循环 · 储物', x: [18.5, 22.0], z: [-6.5, -0.7], y: DECKS.C.y },
  { id: 'port_passage', zh: '左舷应急通道', x: [13, 22], z: [-0.7, 0.9], y: DECKS.C.y },
  { id: 'nose_sensors', zh: '前起落架舱 / 前部传感器', x: [35.6, 45], z: [-6.5, 6.5], y: [-4.6, -1.4] },
  // v4.5：居住舱止于 35.6，前起落架舱口前移 0.2 m，避免与陈默住舱重叠
  { id: 'nose_gear_bay', zh: '前起落架舱', x: [35.63, 41.31], z: [1.6, 4.8], y: [-4.6, -1.6], mirror: true },
  { id: 'rear_gear_bay', zh: '后起落架舱', x: [7, 11], z: [2.5, 6.3], y: [-4.9, -3.6], mirror: true },
];

/* ---------------- 升降井与电梯（§3 §5） ---------------- */

/** 井道：门开向 +z 廊道；贯通 A/B/C，下到火种库的停靠口被封锁闸封死 */
export const SHAFT_BOX = { x: [22.6, 25.1] as Range, z: [2.4, 4.9] as Range, y: [deckFloorY('C') - SLAB_T, deckTopY('A')] as Range };

export const ELEVATOR = {
  /** 轿厢外尺寸与中心（x, z） */
  car: { w: 2.4, h: 3.0, d: 2.4, x: 23.85, z: 3.65 },
  capacity: 6,
  /** 行程只有 3.2 / 6.4 m，直接写绝对值：相邻层约 4.2 s，C ↔ A 约 6.8 s */
  speed: 1.2,
  accel: 0.8,
  /** 上下客完成后的开门停留 s */
  dwell: 1.5,
  /** 门开合速率（每秒 0→1 的比例；开或关一次约 0.8 s） */
  doorRate: 1.25,
  /** 上客窗口：门开后超过该时长仍未开始上梯的候梯者被剔除（请求保留，下趟服务） */
  boardTimeout: 6,
  /** 后排 / 前排上下梯错峰延迟 s */
  boardStagger: 0.5,
};

/** 轿厢门与停靠口门框 */
export const ELEVATOR_DOOR = {
  halfOpen: ELEVATOR.car.w / 2 - 0.05,
  frameX: ELEVATOR.car.w / 2 + 0.05,
  frameH: ELEVATOR.car.h + 0.1,
};

export interface ElevatorStop {
  deck: DeckId;
  locked: boolean;
}

/** A / B / C 停靠；V 登记为 locked：轿厢不下去，请求被拒绝 */
export const ELEVATOR_DECKS: ElevatorStop[] = DECK_ORDER.map((deck) => ({ deck, locked: deck === 'V' }));

export function isDeckLocked(deck: DeckId): boolean {
  return ELEVATOR_DECKS.find((s) => s.deck === deck)?.locked ?? true;
}

/** 本层电梯停靠口（井门中心，世界坐标） */
export function elevatorStop(deck: DeckId): Vec3 {
  return [ELEVATOR.car.x, deckFloorY(deck), SHAFT_BOX.z[1]];
}

/** 候梯位 x（下标 = 船员序号）：0–2 正对轿厢三列，3–5 排在两侧 */
export const WAIT_SLOT_X: number[] = [-0.8, 0, 0.8, -1.6, 1.6, 2.4].map((d) => ELEVATOR.car.x + d);
/** 候梯区 x 范围（其中不得有舱门） */
export const WAIT_ZONE_X: Range = [21.6, 26.5];

/** 各层候梯位（世界坐标，下标 = 船员序号） */
export const WAIT_SLOTS: Record<ViewDeck, Vec3[]> = Object.fromEntries(
  VIEW_DECKS.map((d) => [d, WAIT_SLOT_X.map((x) => [x, deckFloorY(d), WAIT_Z[d]] as Vec3)]),
) as Record<ViewDeck, Vec3[]>;

/** 轿厢站位（世界 x / z，y = 0 相对轿厢地板）：2 列 × 3 排，0–1 后、2–3 中、4–5 前 */
export const RIDE_SLOTS: Vec3[] = Array.from({ length: 6 }, (_, i) => [ELEVATOR.car.x + (i % 2 === 0 ? -0.4 : 0.4), 0, ELEVATOR.car.z + [-0.8, 0, 0.8][Math.floor(i / 2)]] as Vec3);

/* ---------------- 程序化舱内结构（FEAT-003；几何由 scene/interior/layout.ts 从这些尺寸生成） ---------------- */

export const INTERIOR = {
  /** 横隔墙：每舱在自己的 x 端各占 half（相邻两舱合计 0.2） */
  bulkheadHalf: 0.1,
  /** 前脸横隔墙端头包边：x 宽 / z 深（只做包边，不挂任何东西） */
  cap: { w: 0.24, d: 0.12 },
  /** 门框：立柱宽 / 深，门楣高（前脸只留门框） */
  doorFrame: { post: 0.1, depth: 0.1, lintel: 0.1 },
  /** 栅格门扇：竖梃 / 横档截面、厚度、横档离地高度；门扇在门框廊道一侧 */
  doorLeaf: { stile: 0.05, rail: 0.05, depth: 0.04, rails: [0.1, 1.05, 2.0], z: 0.07 },
  /** 竖直面上的标牌 / 警示条只允许 z ≤ signMaxZ（P2 餐厅遮挡修法 §8） */
  signMaxZ: 4.6,
  /** 舱名牌（「B·餐厅」，LAYERS.NAME，只在全景 / 楼层显示）：左舷后墙上，字高 / 离地高度 / 离舱室船尾端的距离 */
  code: { h: 0.18, lift: 2.6, fromAft: 0.55 },
  /**
   * 舱号牌（「B-06」，detail 层，舱室 / 跟随镜头）：贴在离 cams[0] 较远那片横隔墙的舱内侧面；
   * 字高 / 底板边框 / 离前脸 / 离地板 / 离隔墙面
   */
  plate: { h: 0.12, border: 0.04, fromFront: 0.7, lift: 1.9, gap: 0.005 },
  /** 门号：廊道地面贴片（门外 offset m）；门槛警示条：只铺地面 */
  doorNo: { h: 0.3, offset: 0.62 },
  threshold: { w: DOORWAY.width + 0.2, d: 0.34 },
  /** 地板格栅内缩 */
  gratingInset: 0.2,
  /** 内衬墙面板 uv：一张贴图 = 4.8 × 2.4 m */
  panelTile: { u: 4.8, v: 2.4 },
  /** 顶部外露管道：离天花 / 离后墙；钨丝壁灯离天花 */
  pipes: { drop: 0.16, off: [0.6, 0.82] as [number, number], r: [0.07, 0.05] as [number, number], bracketEvery: 1.5 },
  lampDrop: 0.55,
  /** 廊道：防滑带宽、顶灯间距 / 尺寸、廊道外沿（min(maxZ, hullInner(x, 地板 + footY))） */
  corridor: { stripW: 0.32, lampEvery: 3, lamp: [0.5, 0.05, 0.16] as Vec3, maxZ: 6.5, footY: 0.3 },
  /** A 层舰桥上层廊（观星 / 星图台，只做视觉 + 机位）与栏杆 */
  balcony: { x: [35, 39.2] as Range, z: [2.85, ROOM_FRONT_Z] as Range },
  /** 舰桥内部陡梯：从 B 地板上到上层廊 */
  bridgeStair: { x: [35.2, 36.7] as Range, z: [1.15, 2.85] as Range },
  /** 升降井船首侧封闭安全爬梯，门开向廊道，贯通 A–B–C（火种库仍封锁） */
  safetyLadder: { x: [21.5, 22.6] as Range, z: [2.4, 4.9] as Range },
  railing: { h: 1.1, post: 0.06, every: 0.6 },
  /** 核心（B + C 挑高）：B 层检修走道 z ≥ catwalkZ（楼板在此之前开坑） */
  coreCatwalkZ: 2.6,
  /** 舰桥：x > canopyX 只留座舱肋条（内衬不封顶，看座舱玻璃） */
  bridgeCanopyX: 40.5,
  /** 应急爬梯：梯子位置、横档间距、楼板开洞 */
  ladder: { x: 10.75, z: [-0.3, 0.3] as Range, rungStep: 0.3, hole: { x: [9.15, 10.85] as Range, z: [-0.9, 0.9] as Range } },
  /** 升降井：后墙厚、导轨、各层停靠口门框立柱截面 */
  shaft: { backT: 0.15, rail: [0.04, 0.12] as [number, number], post: 0.12 },
  /** 火种库：封锁闸横杆高度 / z、破口位置与熄灭结霜半径 */
  vault: { barY: -5.05, barZ: [2.6, 3.0, 3.4, 3.8], breach: [18.2, -6.3, 3.6] as Vec3, frostRadius: 2.4 },
};

/**
 * 合批舱段：每段两个 StaticBatch 根（structure layer 0 / detail layer 2）。
 * FEAT-003 按「层 × 舱段」分 10 段；FEAT-004 竖屏监控墙最坏情况（feed0 = 全景）实测 611 > 600，
 * 按 §8 降级顺序第 2 步把舱段并成更大的合批根：同一材质键在各段里重复出现，任何镜头都同时看到多段
 * （舱室镜头也会透过上下层看到邻段），并段后每个镜头的 DC 都下降。实测（竖屏各路）：
 * 10 段 → 按层并段 → 整船一段：全景 269 → 242 → 178，餐厅 191 → 162 → 107，楼层 A 270 → 243 → 179（FEAT-004 findings / verify-p3.md）。
 * shared：楼板 / 廊道 / 爬梯 / 井道等跨层共用件挂在这一段。
 */
export interface SegmentDef {
  id: string;
  rooms: RoomId[];
  fillers: string[];
  shared?: boolean;
}

export const SEGMENTS: SegmentDef[] = [{ id: 'ship', rooms: [...ROOM_IDS], fillers: FILLERS.map((f) => f.id), shared: true }];

/* ---------------- glb 与剖面（§2 §10，FEAT-002 使用） ---------------- */

export const CUTAWAY = {
  /** 裁切盒：被裁掉的区域 = 各平面负侧的交集 */
  shell: { minZ: 4.6, x: [1.0, 45.5] as Range },
  belly: { minZ: 2.0, x: [11.5, 26.5] as Range },
  /** 切口描边带：宽 / 向 −z 的厚度 */
  edge: { width: 0.12, depth: 0.2 },
  /** 外观模式：z 平面推到 30（相当于不裁切）；切到剖面时从 revealFromZ 推进到 shell.minZ */
  exteriorZ: 30,
  revealFromZ: 8,
  /**
   * 剖面模式隐藏的右舷引擎（引擎舱 z ≈ 9.4 → 13.8，在全景近裁面 z = 9 之外，会被横切成空心半壳并挡住船尾舱室）：
   * glb 的 stbd 组（引擎舱 / 挂架 / 进气环 / 余烬 / 喷口自发光 / 右舷航行灯）+ 这些编号的尾焰 + 03 号电火花，
   * 按 FX.cutaway.stbdFade 抖动淡出 / 淡入。左舷 01 / 02 与主喷口不受影响。
   */
  stbdEngines: ['03', '04'] as EngineId[],
};

export type EngineId = '01' | '02' | '03' | '04';

/** glb 件分组：shell / belly = 剖面裁切；none = 不裁切；stbd = 不裁切、剖面模式淡出隐藏（右舷 03 / 04 引擎舱件） */
export type ClipGroup = 'shell' | 'belly' | 'none' | 'stbd';

/**
 * 连通块分组规则：烘焙版 xingbo_web.glb 把静态件合成了 XB_hull / XB_details / XB_engines 三个 mesh，
 * 节点前缀分不开，所以按「位置焊接后的连通块」包围盒再分组。按顺序匹配，全部给出的条件都成立才命中；
 * 都不命中则用该节点的前缀分组。absZGt：块的 max|z| 大于此值；minZGt：块的 min z 大于此值（整块在右舷一侧）；
 * maxYLt：块顶 y 小于此值；x：块的 x 范围落在区间内。
 */
export interface IslandRule {
  group: ClipGroup;
  absZGt?: number;
  minZGt?: number;
  maxYLt?: number;
  x?: Range;
}

export const GLB = {
  url: '/models/xingbo.glb',
  /** 调试面板读取的来源记录（public/models/xingbo.source.json） */
  sourceUrl: '/models/xingbo.source.json',
  /** 起落架动画名（第 0 帧收起，末帧放下） */
  gearClip: 'gear_deploy',
  /** 按顶层节点名前缀分组；未命中的节点归 none（不裁切）。GEAR_* / ANCHOR_* 另行处理（见 glbProcess.classify） */
  groups: {
    shell: [
      'HULL_fuselage', 'HULL_chine', 'HULL_repair_patches', 'CANOPY_', 'GLASS_canopy', 'GLASS_windows', 'WIN_', 'EMI_windows', 'EMI_atrium',
      'EMI_dining', 'EMI_hull_lamps', 'EMI_airlock_lamp', 'EMI_bow_lamps', 'DECAL_name_stbd', 'DECAL_stencils', 'GRB_hull',
      'PAINT_oath_stripe', 'HATCH_port_side', 'RCS_thrusters', 'GEAR_', 'XB_hull', 'XB_details',
    ],
    belly: ['BELLY_', 'EMI_cryo_tanks'],
    /** 右舷 03 / 04 引擎舱件（先于 ANCHOR_ / shell / belly 匹配）：04 号喷口自发光、04 号进气环、03 号余烬；v4 的独立引擎舱节点 */
    stbd: ['EMI_exhaust_lower_stbd', 'ANCHOR_intake_lower_stbd', 'ANCHOR_intake_upper_stbd', 'EMI_ember_damaged', 'ENG_pod_upper_stbd', 'ENG_pod_lower_stbd'],
  },
  /**
   * 烘焙版合并 mesh 的连通块规则（实测 xingbo_web.glb 2026-10-05 / 2026-10-08）：
   * - XB_hull：挂架整流罩（|z| 到 8.3–10.6，对应 v4 的 HULL_pylon_fillets）不裁切；其中右舷的（整块 z > 0）→ stbd，其余是机身 / 边条 → shell；
   * - XB_engines：整块 z > 3 的连通块 = 右舷 03 / 04 引擎舱与挂架（最内侧挂架根部 z 3.45）→ stbd，其余（左舷、主喷口）→ none；
   * - XB_details：腹部火种库装甲与储存罐（块顶 y < −4.0、x 落在 5 → 31）→ belly，其余细节件 → shell。
   * v4 的 ENG_pylons / HULL_pylon_fillets 两舷在同一节点，按同样的 z 规则拆。
   */
  islandRules: {
    XB_hull: [{ group: 'stbd', absZGt: 7.8, minZGt: 0 }, { group: 'none', absZGt: 7.8 }],
    XB_engines: [{ group: 'stbd', minZGt: 3 }],
    XB_details: [{ group: 'belly', maxYLt: -4.0, x: [5, 31] }],
    ENG_pylons: [{ group: 'stbd', minZGt: 3 }],
    HULL_pylon_fillets: [{ group: 'stbd', minZGt: 0 }],
  } as Record<string, IslandRule[]>,
  /** 锚点回退坐标（getObjectByName 读不到时使用；实测自临时 glb） */
  anchors: {
    beacon: [31.3, 9.5, 0] as Vec3,
    exhaust_main: [-3.6, 0.2, 0] as Vec3,
    exhaust_upper_port: [-2.78, 4.2, -11.6] as Vec3,
    exhaust_lower_port: [-2.78, -3, -11.6] as Vec3,
    exhaust_upper_stbd: [-2.78, 3.15, 11.34] as Vec3,
    exhaust_lower_stbd: [-2.78, -3, 11.6] as Vec3,
    navlight_port: [2.55, -3, -14] as Vec3,
    navlight_stbd: [2.55, -3, 14] as Vec3,
    spark_damaged: [6.41, 3.06, 13.66] as Vec3,
  },
  /** 引擎编号 → 锚点后缀；03 号（右舷上）损毁，无尾焰，只有电火花 */
  engineIds: { '01': 'upper_port', '02': 'lower_port', '03': 'upper_stbd', '04': 'lower_stbd' } as Record<EngineId, string>,
  damagedEngine: '03' as EngineId,
  /** 自发光材质名前缀（v4 为 E_*，烘焙版为 EMIT_*） */
  emissivePrefixes: ['E_', 'EMIT_'],
  /**
   * READY.json（2026-10-05）给出的材质名与 v4 不同：规范名（v4）→ glb 内名。
   * 烘焙版的航行灯是两种独立材质（不再与气闸灯 / 船体灯共用 E_NavRed），EMIT_status_red 是新增的小红灯。
   */
  materialAlias: {
    E_Beacon: 'EMIT_beacon',
    E_Intake: 'EMIT_intake',
    E_Window: 'EMIT_windows',
    E_NavRed: 'EMIT_navlight_port',
    E_NavGreen: 'EMIT_navlight_stbd',
    E_Atrium: 'EMIT_atrium',
    E_BowLamp: 'EMIT_bow_lamps',
    E_Dining: 'EMIT_dining',
    E_Cryo: 'EMIT_vault_tanks',
    E_Ember: 'EMIT_ember_damaged',
    E_Exhaust: 'EMIT_exhaust',
    E_ExhaustCore: 'EMIT_exhaust_core',
    E_ExhaustCone: 'EMIT_exhaust_cone',
    E_FinGrille: 'EMIT_fin_grille',
    E_Lamp: 'EMIT_hull_lamps',
  } as Record<string, string>,
};

export interface ThrusterDef {
  id: 'main' | EngineId;
  anchor: keyof typeof GLB.anchors;
  /** 喷流方向（单位向量） */
  axis: Vec3;
  radius: number;
  length: number;
}

/**
 * 尾焰：主喷口 + 01 / 02 / 04（03 损毁）。根部在 ANCHOR_exhaust_* （喷口唇口）。
 * 半径按烘焙版实测喷口：主喷口钟罩半径约 2.1（x −3.5 → −0.9），引擎舱钟罩半径约 1.9，
 * 中心塞锥伸出唇口 0.5–0.7 m，尾焰须盖住塞锥（READY 交接：尾锥在 3/4 角度下像「银锥」）。
 */
export const THRUSTERS: ThrusterDef[] = [
  { id: 'main', anchor: 'exhaust_main', axis: [-1, 0, 0], radius: 1.8, length: 7.4 },
  { id: '01', anchor: 'exhaust_upper_port', axis: [-1, 0, 0], radius: 1.45, length: 6 },
  { id: '02', anchor: 'exhaust_lower_port', axis: [-1, 0, 0], radius: 1.45, length: 6 },
  { id: '04', anchor: 'exhaust_lower_stbd', axis: [-1, 0, 0], radius: 1.45, length: 6 },
];

/**
 * 渲染层：0 = 舱内结构 / 船员；1 = glb 船体；2 = 小道具；
 * 3 = 前脸（z = 4.9，朝剖面镜头一侧）的门框 / 门扇 / 横隔墙端头包边 / 武器库双锁灯；
 * 4 = 舱室镜头的剖切面遮罩（RoomCutMask）；5 = 舱名牌（「B·餐厅」，只在全景 / 楼层显示，P4 §2.4）
 */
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

/* ---------------- 镜头（§6） ---------------- */

export type ExteriorId = 'front34' | 'rear34' | 'flyby' | 'orbit';
export const EXTERIOR_IDS: ExteriorId[] = ['front34', 'rear34', 'flyby', 'orbit'];
export const EXTERIOR_CAMS: Record<ExteriorId, { id: string; zh: string }> = {
  front34: { id: 'CAM-EXT-01', zh: '3/4 前视' },
  rear34: { id: 'CAM-EXT-02', zh: '3/4 后视' },
  flyby: { id: 'CAM-EXT-03', zh: '右舷掠飞' },
  orbit: { id: 'CAM-EXT-04', zh: '开场环绕' },
};

export interface Shot {
  pos: Vec3;
  target: Vec3;
  fov: number;
  /** 近裁面距离（缺省 CAMERAS.near） */
  near?: number;
  /** 启用的渲染层 */
  layers: number[];
}

/** 安全区：画面顶部 / 底部被叠层占用的高度比例 */
export interface SafeArea {
  top: number;
  bottom: number;
}

/** 船体包围盒（含尾焰、引擎舱、信标） */
export const SHIP_BOUNDS = { min: [-11, -7, -14] as Vec3, max: [45, 9.8, 14] as Vec3 };

export const CAMERAS = {
  near: 0.1,
  far: 1200,
  /** 位置 / 目标 / 视角阻尼系数（越大越快） */
  damping: 2.6,
  exterior: {
    fov: 34,
    /** 包围球余量 */
    margin: 1.04,
    /** 3/4 前视 / 后视的方向（从包围盒中心指向机位） */
    dirs: { front34: [0.55, 0.3, 0.78] as Vec3, rear34: [-0.62, 0.32, 0.72] as Vec3 },
    /** 掠飞：沿 x 往返的幅度、机位抬高 */
    flyby: { amp: 14, lift: 2.5 },
    /** 环绕：中心与仰角（rad） */
    orbit: { center: [22, 0, 0] as Vec3, elevation: 0.24 },
  },
  cutaway: {
    fov: 34,
    x: [-4, 46] as Range,
    y: [-7, 9.8] as Range,
    /** 取景按切面 z = 4.6 计算距离 */
    faceZ: CUTAWAY.shell.minZ,
    /** 近裁面截到 z = 9 平面之前（右舷引擎舱不挡剖面） */
    nearZ: 9,
    /** 机位比看点高（略高于中线） */
    lift: 1.2,
    margin: 1.04,
  },
  /** 横屏：顶部播报条 + 底部 ShipMap；监控画面只留角标 */
  safe: { landscape: { top: 0.09, bottom: 0.19 } as SafeArea, feed: { top: 0.05, bottom: 0.03 } as SafeArea },
  /** 楼层特写：从本层船尾—右舷侧 3/4 斜看；距离按本层全部舱室中心入画自动拉远 */
  deck: { fovTall: 56, fovWide: 46, back: 14, lift: 0.6, side: 16, ahead: 4, drop: 0.2, lookZ: -1, ndcLimit: 0.92 },
  /**
   * crewFade：舱室镜头里船员按身体中心离前脸（z 4.9）的距离抖动淡出——前脸门框不画后，
   * 进出门的人会被近裁面（z ≈ 5.05，画面上沿可低到 4.77）切开；离前脸 ≥ full m 完全可见，≤ gone m 完全隐藏
   * （隐藏时胶囊前沿 4.65 + 0.35 = 5.0 仍在近裁面之前）。锚点都在 full 之内（config.test）。
   */
  room: {
    /** 近裁面截到廊道之前：沿视线到 z = nearZ 的距离 − nearGap */
    nearZ: 5.05,
    nearGap: 0.1,
    /** P4 §2.2 规则 1：机位 z − 本舱前脸 z 的范围（右舷廊道里贴近前脸） */
    gap: [0.35, 1.1] as Range,
    /** 规则 2：视线水平投影与 −z 的夹角（度） */
    yaw: { wide: [8, 60] as Range, detail: [0, 65] as Range },
    pitch: [-32, 12] as Range,
    /** wide：机位 x、看点 x 分处舱室中线两侧，各离中线 ≥ offCenter·宽（对角构图） */
    offCenter: 0.2,
    /** 规则 3：side 遮罩的 x 范围 = 本舱 x 内缩 sideInset（横隔墙厚） */
    sideInset: INTERIOR.bulkheadHalf,
    /** 船员名牌缩放：full / small（camera.userData.tagMode） */
    tagScale: { full: 1, small: 0.72 },
    crewFade: { full: 0.75, gone: 0.25 },
  },
  follow: {
    fov: { wide: 46, tall: 60 },
    walk: { up: 1.8, back: 6.5, look: 1.0, lookIn: 0.5, nearGap: 0.8, nearMinZ: 5.05 },
    /**
     * 电梯流程（候梯 / 上梯 / 乘梯 / 出梯）：正对 −z 看进轿厢。
     * p3-plan 原值 (carY + 1.6, z 10) 时后排乘客头部会被同列前排挡住，抬高 / 拉近为 (carY + 3.0, z 8.2)，
     * 俯角约 24°；视线仍在上一层楼板之下（见 followShot.test）。
     */
    elevator: { up: 3.0, z: 8.2, look: 1.0, lookZ: ELEVATOR.car.z, nearGap: 0.8, nearMinZ: 5.0, fov: { wide: 52, tall: 70 } },
  },
};

const RAD = Math.PI / 180;

function sub(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
function norm(a: Vec3): Vec3 {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}
function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

/** 点在机位下的 NDC（lookAt，up = +y）与沿视线深度；与 THREE.PerspectiveCamera.project 一致 */
export function shotNdc(shot: Shot, aspect: number, p: Vec3): { x: number; y: number; depth: number } {
  const f = norm(sub(shot.target, shot.pos));
  const r = norm(cross(f, [0, 1, 0]));
  const u = cross(r, f);
  const v = sub(p, shot.pos);
  const depth = dot(v, f);
  const t = Math.tan((shot.fov / 2) * RAD);
  return { x: dot(v, r) / (depth * t * aspect), y: dot(v, u) / (depth * t), depth };
}

/** 近裁面下限（P4：舱室机位贴近前脸，沿视线到 z 5.05 只剩几十厘米） */
export const NEAR_MIN = 0.05;

/** 沿视线到平面 z = planeZ 的距离 − gap（机位在平面 +z 一侧），不小于 NEAR_MIN */
function nearTo(pos: Vec3, target: Vec3, planeZ: number, gap = 0): number {
  const f = norm(sub(target, pos));
  if (f[2] >= -1e-6) return CAMERAS.near;
  return Math.max(NEAR_MIN, (pos[2] - planeZ) / -f[2] - gap);
}

/** 包围球半径 R 整体入画所需距离（取竖直 / 水平半视角中较小者） */
function fitSphere(R: number, fov: number, aspect: number): number {
  const v = (fov / 2) * RAD;
  const half = Math.min(v, Math.atan(Math.tan(v) * aspect));
  return R / Math.sin(half);
}

function boundsCorners(): Vec3[] {
  const { min, max } = SHIP_BOUNDS;
  const out: Vec3[] = [];
  for (const x of [min[0], max[0]]) for (const y of [min[1], max[1]]) for (const z of [min[2], max[2]]) out.push([x, y, z]);
  return out;
}

/** 外观机位：掠飞 / 环绕随时间 t（s）运动；全部机位都把船体包围盒整体框进画面 */
export function exteriorShot(extId: ExteriorId, aspect: number, t = 0): Shot {
  const e = CAMERAS.exterior;
  const { min, max } = SHIP_BOUNDS;
  const c: Vec3 = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
  const R = Math.hypot(max[0] - c[0], max[1] - c[1], max[2] - c[2]) * e.margin;
  const layers = SHOT_LAYERS.wide;
  if (extId === 'orbit') {
    const o = e.orbit.center;
    const Ro = Math.max(...boundsCorners().map((p) => Math.hypot(p[0] - o[0], p[1] - o[1], p[2] - o[2]))) * e.margin;
    const d = fitSphere(Ro, e.fov, aspect);
    const phi = (2 * Math.PI * t) / FX.exteriorCam.orbitPeriod;
    const el = e.orbit.elevation;
    return { pos: [o[0] + d * Math.cos(el) * Math.sin(phi), o[1] + d * Math.sin(el), o[2] + d * Math.cos(el) * Math.cos(phi)], target: [...o], fov: e.fov, layers };
  }
  const d = fitSphere(R, e.fov, aspect);
  if (extId === 'flyby') {
    // 机位到包围球心的距离 ≥ d（侧向偏移只会更远），看点固定在球心 → 始终整体入画
    const s = Math.sin((2 * Math.PI * t) / FX.exteriorCam.flybyPeriod);
    return { pos: [c[0] + e.flyby.amp * s, c[1] + e.flyby.lift, c[2] + d], target: c, fov: e.fov, layers };
  }
  const dir = norm(e.dirs[extId]);
  return { pos: [c[0] + dir[0] * d, c[1] + dir[1] * d, c[2] + dir[2] * d], target: c, fov: e.fov, layers };
}

/**
 * CAM-SEC-01 全舰剖面：从 +z 正面看。取景框 x −4 → 46、y −7 → 9.8 映射到安全区之内
 * （NDC y ∈ [−1 + 2·bottom, 1 − 2·top]），距离按切面 z = 4.6 计算；近裁面截到 z = 9 之前。
 */
export function cutawayShot(aspect: number, safe: SafeArea = CAMERAS.safe.feed): Shot {
  const c = CAMERAS.cutaway;
  const t = Math.tan((c.fov / 2) * RAD);
  const hw = ((c.x[1] - c.x[0]) / 2) * c.margin;
  const hh = ((c.y[1] - c.y[0]) / 2) * c.margin;
  const band = 1 - safe.top - safe.bottom;
  const D = Math.max(hh / (band * t), hw / (t * aspect));
  const cx = (c.x[0] + c.x[1]) / 2;
  const cy = (c.y[0] + c.y[1]) / 2;
  // 内容中心落在安全区中线：NDC y = bottom − top
  const ty = cy - (safe.bottom - safe.top) * D * t;
  const pos: Vec3 = [cx, ty + c.lift, c.faceZ + D];
  const target: Vec3 = [cx, ty, c.faceZ];
  return { pos, target, fov: c.fov, near: nearTo(pos, target, c.nearZ), layers: SHOT_LAYERS.wide };
}

/** 舱室盒中心 */
export function roomCenter(r: RoomDef): Vec3 {
  return [(r.x[0] + r.x[1]) / 2, (r.y[0] + r.y[1]) / 2, (r.z[0] + r.z[1]) / 2];
}

/** CAM-<层>-00 楼层特写：3/4 斜看；沿机位方向拉远，直到本层全部舱室中心落在 ndcLimit 内 */
export function deckShot(deck: ViewDeck, aspect: number, safe: SafeArea = NO_SAFE): Shot {
  const shot = deckShotRaw(deck, aspect);
  const fit = fitSafeFrame(shot.pos, shot.target, shot.fov, safe);
  return { ...shot, target: fit.target, fov: fit.fov };
}

function deckShotRaw(deck: ViewDeck, aspect: number): Shot {
  const c = CAMERAS.deck;
  const rooms = roomsOnDeck(deck).map((r) => ROOMS[r]);
  const x0 = Math.min(...rooms.map((r) => r.x[0]));
  const x1 = Math.max(...rooms.map((r) => r.x[1]));
  const cx = (x0 + x1) / 2;
  const mid = (DECKS[deck].y[0] + DECKS[deck].y[1]) / 2;
  const fov = aspect < 1 ? c.fovTall : c.fovWide;
  const target: Vec3 = [cx + c.ahead, mid - c.drop, c.lookZ];
  const base = sub([cx - c.back, mid + c.lift, c.side], target);
  const centers = rooms.map(roomCenter);
  let shot: Shot = { pos: [0, 0, 0], target, fov, layers: SHOT_LAYERS.wide };
  for (let k = 1; k <= 6; k += 0.05) {
    shot = { ...shot, pos: [target[0] + base[0] * k, target[1] + base[1] * k, target[2] + base[2] * k] };
    const ok = centers.every((p) => {
      const n = shotNdc(shot, aspect, p);
      return n.depth > 0 && Math.abs(n.x) <= c.ndcLimit && Math.abs(n.y) <= c.ndcLimit;
    });
    if (ok) break;
  }
  return shot;
}

/**
 * 安全区取景：把原构图（机位 pos、看点 target、竖直视角 fov）整幅放进 NDC y ∈ [−1 + 2·bottom, 1 − 2·top]。
 * 机位不动，视线绕右轴下俯 δ、视角放大到 fov'，满足
 *   tan(h + δ) = (1 − 2·top)·K，tan(h − δ) = (1 − 2·bottom)·K（h = fov / 2，K = tan(fov' / 2)），
 * 即原画面上沿 / 下沿两条视线分别落在播报条之下、ShipMap 之上。水平方向随 K 等比放宽，原构图左右仍在画内。
 * 返回新的看点（与原看点等距）和视角；安全区为 0 时原样返回。
 */
export function fitSafeFrame(pos: Vec3, target: Vec3, fov: number, safe: SafeArea): { target: Vec3; fov: number } {
  if (safe.top <= 0 && safe.bottom <= 0) return { target: [...target], fov };
  const h = (fov / 2) * RAD;
  const ratio = (1 - 2 * safe.top) / (1 - 2 * safe.bottom);
  // tan(h + δ) / tan(h − δ) 对 δ ∈ (−h, h) 单调递增：二分求 δ
  let lo = -h + 1e-6;
  let hi = h - 1e-6;
  for (let k = 0; k < 60; k++) {
    const m = (lo + hi) / 2;
    if (Math.tan(h + m) / Math.tan(h - m) < ratio) lo = m;
    else hi = m;
  }
  const d = (lo + hi) / 2;
  const K = Math.tan(h + d) / (1 - 2 * safe.top);
  const v = sub(target, pos);
  const dist = Math.hypot(v[0], v[1], v[2]);
  const f = norm(v);
  const u = cross(norm(cross(f, [0, 1, 0])), f);
  const f2: Vec3 = [f[0] * Math.cos(d) - u[0] * Math.sin(d), f[1] * Math.cos(d) - u[1] * Math.sin(d), f[2] * Math.cos(d) - u[2] * Math.sin(d)];
  return { target: [pos[0] + f2[0] * dist, pos[1] + f2[1] * dist, pos[2] + f2[2] * dist], fov: (2 * Math.atan(K)) / RAD };
}

/** 无叠层遮挡（监控画面、单测缺省） */
export const NO_SAFE: SafeArea = { top: 0, bottom: 0 };

/**
 * 舱室机位：near = 沿视线到 z = 5.05 的距离 − 0.1（廊道上的东西不挡镜头，§6 规则 2）。
 * safe：横屏传 CAMERAS.safe.landscape，原构图整幅让出播报条与 ShipMap（fitSafeFrame），near 按新视线重算。
 */
export function roomShot(roomId: RoomId, camIndex: number, aspect: number, safe: SafeArea = NO_SAFE): Shot {
  const r = ROOMS[roomId];
  const cam = r.cams[camIndex] ?? r.cams[0];
  void aspect;
  const c = CAMERAS.room;
  const fit = fitSafeFrame(cam.pos, cam.target, cam.fov, safe);
  return { pos: [...cam.pos], target: fit.target, fov: fit.fov, near: nearTo(cam.pos, fit.target, cam.nearZ ?? c.nearZ, c.nearGap), layers: SHOT_LAYERS.room };
}

/**
 * CAM-TRK 跟随机位（p 为角色脚底世界坐标）：
 * - 走动：(p.x, p.y + 1.8, max(p.z, 4.9) + 6.5) 看向 (p.x, p.y + 1.0, p.z − 0.5)；near 截到 z = max(p.z + 0.8, 5.05)。
 * - 电梯流程：正对井道看进轿厢；carY 为轿厢地板 y（缺省 = p.y）；near 截到 z = max(p.z + 0.8, 5.0)。
 */
export function followShot(p: { x: number; y: number; z: number }, inElevator: boolean, aspect: number, carY?: number): Shot {
  const f = CAMERAS.follow;
  if (!inElevator) {
    const w = f.walk;
    const pos: Vec3 = [p.x, p.y + w.up, Math.max(p.z, ROOM_FRONT_Z) + w.back];
    const target: Vec3 = [p.x, p.y + w.look, p.z - w.lookIn];
    return { pos, target, fov: aspect < 1 ? f.fov.tall : f.fov.wide, near: nearTo(pos, target, Math.max(p.z + w.nearGap, w.nearMinZ)), layers: SHOT_LAYERS.close };
  }
  const e = f.elevator;
  const y = carY ?? p.y;
  const pos: Vec3 = [ELEVATOR.car.x, y + e.up, e.z];
  const target: Vec3 = [ELEVATOR.car.x, y + e.look, e.lookZ];
  const planeZ = p.z < e.nearMinZ ? e.nearMinZ : Math.max(p.z + e.nearGap, e.nearMinZ);
  return { pos, target, fov: aspect < 1 ? e.fov.tall : e.fov.wide, near: nearTo(pos, target, planeZ), layers: SHOT_LAYERS.close };
}

/** 舱室镜头的名牌模式：CamDef.tag，缺省 wide → small、detail → hide（其余镜头一律 full，见 CameraRig） */
export function roomTagMode(roomId: RoomId, camIndex: number): TagMode {
  const r = ROOMS[roomId];
  const c = r.cams[camIndex] ?? r.cams[0];
  return c.tag ?? (c.kind === 'wide' ? 'small' : 'hide');
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

/** 舱室机位编号：同层按舱室声明顺序连续编号，从 01 开始（00 为楼层特写）；火种库为 CAM-V-01 / 02 */
export function roomCamId(roomId: RoomId, camIndex: number): string {
  const r = ROOMS[roomId];
  let offset = 0;
  for (const rid of roomsOnDeck(r.deck)) {
    if (rid === roomId) break;
    offset += ROOMS[rid].cams.length;
  }
  return `CAM-${r.deck}-${pad2(offset + camIndex + 1)}`;
}

export function deckCamId(deck: DeckId): string {
  return `CAM-${deck}-00`;
}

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

/* ---------------- 落地大件家具（供 checkLayout 与道具渲染共用；FEAT-003 可续登记） ---------------- */

export interface FurnDef {
  id: string;
  /** 底面中心（世界坐标） */
  pos: Vec3;
  /** 包围盒 [x, y, z] */
  size: Vec3;
  /** 是否阻挡行走（默认 true；可坐入的长凳 / 扶手椅为 false） */
  solid?: boolean;
  /** 座具：座面离地高度（P4 角色坐姿贴合，scene/crew/anchorPoses 与道具几何共用） */
  seatH?: number;
}

function fA(id: string, x: number, z: number, size: Vec3, solid?: boolean, seatH?: number): FurnDef {
  return { id, pos: [x, deckFloorY('A'), z], size, solid, seatH };
}
function fB(id: string, x: number, z: number, size: Vec3, solid?: boolean, seatH?: number): FurnDef {
  return { id, pos: [x, deckFloorY('B'), z], size, solid, seatH };
}
function fC(id: string, x: number, z: number, size: Vec3, solid?: boolean, seatH?: number): FurnDef {
  return { id, pos: [x, deckFloorY('C'), z], size, solid, seatH };
}

/** 座具座面高度（P4）：长凳 / 凳子 0.45、生态中庭长凳 0.5、扶手椅坐垫 0.525、驾驶席 0.51 */
export const SEAT_H = { stool: 0.45, bench: 0.45, hydroBench: 0.5, armchair: 0.525, pilot: 0.51 };
/** 补的凳子（居住舱书桌凳、导航室星图台凳）：座面边长 */
export const STOOL_W = 0.4;

/** sealed 舱（escape_bay / vault）不登记 */
export const FURNITURE: Partial<Record<RoomId, FurnDef[]>> = {
  engine_control: [fA('gauge_desk', 3.0, -3.2, [2.8, 1.0, 1.0]), fA('readout', 1.5, 0.5, [0.5, 2.0, 0.6])],
  workshop: [fA('workbench', 6.5, -3.3, [2.4, 0.9, 1.0]), fA('lathe', 8.2, -1.2, [1.0, 1.1, 0.8]), fA('parts_rack', 5.4, 1.6, [0.6, 2.2, 1.0])],
  hydro: [fA('rack_back', 14.25, -3.6, [5.5, 2.6, 0.8]), fA('bench', 15.5, 1.0, [1.4, SEAT_H.hydroBench, 0.5], false, SEAT_H.hydroBench), fA('tank', 12.0, 1.5, [1.0, 2.0, 1.0])],
  cold_store: [fA('rack_port', 18.4, -3.4, [1.8, 2.0, 0.7]), fA('rack_fwd', 20.7, -3.4, [1.4, 2.0, 0.7]), fA('crate', 17.9, -0.65, [0.7, 1.0, 0.7])],
  core: [
    // 环形反应堆坐在 B+C 挑高坑里（底面在 C 层高度之上 0.4）
    { id: 'reactor', pos: [5.5, -4.2, -1.0], size: [4.0, 5.0, 4.0] },
    fB('console_l', 2.6, 2.8, [1.6, 1.0, 0.6]),
    fB('console_r', 8.0, 2.8, [1.2, 1.0, 0.6]),
  ],
  logistics: [fB('shelf', 16.05, -3.6, [1.7, 2.2, 0.8]), fB('terminal', 11.75, 1.6, [0.5, 1.2, 0.5]), fB('eva_rack', 11.6, -2.0, [0.6, 1.4, 1.3])],
  medbay: [
    fB('bed', 17.7, -2.3, [1.0, 0.7, 1.8]), fB('bed_aux', 17.6, 0.4, [1.0, 0.7, 1.5]),
    fB('cabinet', 21.2, 2.4, [0.4, 2.2, 1.2]), fB('desk', 17.55, 2.2, [0.75, 0.8, 0.85]),
    fB('tea_table', 19.95, -4.25, [0.5, 0.5, 0.5], false),
    fB('armchair_1', 19.5, -4.25, [0.7, 1.1, 0.7], false, SEAT_H.armchair),
    fB('armchair_2', 20.3, -4.25, [0.7, 1.1, 0.7], false, SEAT_H.armchair),
    fB('bookshelf', 19.35, -5.7, [1.8, 2.2, 0.4]),
  ],
  mess: [
    fA('stove', 27.2, -3.4, [2.6, 0.9, 0.8]), fA('fridge', 26.2, 1.6, [0.8, 2.0, 0.8]), fA('prep_counter', 27.2, 1.85, [0.7, 0.9, 0.8]),
    fA('table', 33.2, -2.45, [2.0, 0.79, 0.8]),
    fA('bench', 32.7, -1.1, [2.8, SEAT_H.bench, 0.4], false, SEAT_H.bench),
    fA('bench_back', 32.7, -3.2, [2.8, SEAT_H.bench, 0.4], false, SEAT_H.bench),
  ],
  gym: [
    fB('mat', 27.3, -2.2, [3.2, 0.08, 2.4], false),
    fB('bench', 26.5, 1.2, [1.6, SEAT_H.bench, 0.45], false, SEAT_H.bench),
    fB('rack', 28.8, 1.8, [1.2, 2.0, 0.4]),
  ],
  briefing: [
    fB('table', 32.8, -1.8, [2.2, 0.75, 1.0]),
    fB('seat_1', 32.2, -0.7, [0.55, 0.9, 0.55], false, 0.48),
    fB('seat_2', 33.4, -0.7, [0.55, 0.9, 0.55], false, 0.48),
    fB('console', 30.7, -3.0, [1.6, 0.9, 0.8]),
    fB('gate_post', 30.0, -4.6, [0.5, 1.2, 0.5]),
    fB('rack_a', 30.4, -5.8, [1.4, 2.0, 0.6]),
    fB('ammo_locker', 31.6, -5.8, [0.6, 1.2, 0.8]),
  ],
  bridge: [
    fB('captain_seat', 36.2, 0, [0.85, 1.6, 0.85]),
    fB('altar', 39.4, 0, [1.2, 0.9, 2.0]),
    fB('helm_console_aft', 38.3, -5.25, [0.70, 1.0, 0.80]),
    fB('nav_console_aft', 38.3, 5.25, [0.70, 1.0, 0.80]),
    fB('helm_console', 39.25, -3.35, [0.88, 1.0, 1.42]),
    fB('nav_console', 39.25, 3.35, [0.88, 1.0, 1.42]),
    // Pilot seats sit behind the forward station on each side bank.
    fB('helm_seat', 38.39, -3.35, [0.62, 1.33, 0.62], false, SEAT_H.pilot),
    fB('nav_seat', 38.39, 3.35, [0.62, 1.33, 0.62], false, SEAT_H.pilot),
    fB('xin_core', 36.35, -1.85, [0.7, 2.2, 0.7]),
    fA('star_map', 36.15, 4.50, [0.7, 0.9, 0.5], false),
    fA('telescope', 35.45, 4.35, [0.5, 1.0, 0.4], false),
  ],
  ...Object.fromEntries(
    CABINS.map((c) => {
      const l = cabinLayout(c);
      return [c.id, [
        fC('bed', l.bed.x, l.bed.z, l.bed.size),
        // bed_face omitted: planWalk uses straight door-to-anchor lines;
        // a full aisle-face box would sit within 0.29 m of those segments.
        ...(l.isZhou ? [fC('bed_wall', l.bedWall.x, l.bedWall.z, l.bedWall.size)] : []),
        fC('desk', l.desk.x, l.desk.z, l.desk.size),
        fC('locker', l.locker.x, l.locker.z, l.locker.size),
        // Seat data kept for the desk anchor / SEAT_POSES; the GLB vanity has no stool mesh.
        fC('stool', l.stool.x, l.stool.z, [STOOL_W, SEAT_H.stool, STOOL_W], false, SEAT_H.stool),
        fC('wetcell', l.wetcell.x, l.wetcell.z, l.wetcell.size),
        fC('sidecoat', l.sidecoat.x, l.sidecoat.z, l.sidecoat.size),
      ]];
    }),
  ),
};

/** 取家具定义；不存在时抛错 */
export function furn(room: RoomId, id: string): FurnDef {
  const f = FURNITURE[room]?.find((x) => x.id === id);
  if (!f) throw new Error(`未登记家具 ${room}/${id}`);
  return f;
}

/* ---------------- 家具布局校验（门线版） ---------------- */

const EPS = 1e-6;
/** 家具包围盒向内收缩量（容差） */
const FURN_SHRINK = 0.05;
/** 船员中心绕家具的净空半径（家具容差另由 FURN_SHRINK 抵消） */
const PATH_HALF = CAPSULE.radius + FURN_SHRINK;
/** 门线 / 门槛通道半宽（= 胶囊半径） */
const CORRIDOR_HALF = CAPSULE.radius;

interface Rect {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

function roomWalkBounds(room: RoomId, definition: RoomDef): Rect {
  return {
    x0: definition.x[0],
    x1: room === 'bridge' ? Math.min(definition.x[1], INTERIOR.bridgeCanopyX) : definition.x[1],
    z0: definition.z[0],
    z1: room === 'bridge' ? definition.z[1] : Math.min(definition.z[1], ROOM_FRONT_Z),
  };
}

function furnRect(f: FurnDef, shrink: number): Rect {
  const hx = f.size[0] / 2 - shrink;
  const hz = f.size[2] / 2 - shrink;
  return { x0: f.pos[0] - hx, x1: f.pos[0] + hx, z0: f.pos[2] - hz, z1: f.pos[2] + hz };
}

function rectsOverlap(a: Rect, b: Rect): boolean {
  return a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0;
}

function pointRectDist(x: number, z: number, b: Rect): number {
  const nx = Math.min(Math.max(x, b.x0), b.x1);
  const nz = Math.min(Math.max(z, b.z0), b.z1);
  return Math.hypot(x - nx, z - nz);
}

/** 线段 (ax, az) → (bx, bz) 到矩形的最近距离（采样） */
function segRectDist(ax: number, az: number, bx: number, bz: number, r: Rect): number {
  const n = Math.max(2, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.05));
  let best = Infinity;
  for (let i = 0; i <= n; i++) best = Math.min(best, pointRectDist(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n, r));
  return best;
}

function clearRoute(
  start: [number, number],
  end: [number, number],
  obstacles: Rect[],
  bounds: Rect,
): [number, number][] | null {
  const clearSegment = (a: [number, number], b: [number, number]) =>
    obstacles.every((r) => segRectDist(a[0], a[1], b[0], b[1], r) >= PATH_HALF);
  const inBounds = ([x, z]: [number, number]) =>
    x >= bounds.x0 + PATH_HALF && x <= bounds.x1 - PATH_HALF && z >= bounds.z0 + PATH_HALF && z <= bounds.z1 - PATH_HALF;
  if (!inBounds(start) || !inBounds(end)) return null;
  if (clearSegment(start, end)) return [start, end];

  const nodes: Array<[number, number]> = [start, end];
  for (const r of obstacles) {
    const margin = PATH_HALF + 0.06;
    for (const x of [r.x0 - margin, r.x1 + margin]) {
      for (const z of [r.z0 - margin, r.z1 + margin]) {
        if (x > bounds.x0 + PATH_HALF && x < bounds.x1 - PATH_HALF && z > bounds.z0 + PATH_HALF && z < bounds.z1 - PATH_HALF) {
          nodes.push([x, z]);
        }
      }
    }
  }

  const costs = nodes.map(() => Infinity);
  const previous = nodes.map(() => -1);
  const visited = new Set<number>();
  costs[0] = 0;
  while (visited.size < nodes.length) {
    let from = -1;
    for (let i = 0; i < nodes.length; i++) {
      if (!visited.has(i) && (from < 0 || costs[i] < costs[from])) from = i;
    }
    if (from < 0 || !Number.isFinite(costs[from])) break;
    if (from === 1) break;
    visited.add(from);
    for (let to = 0; to < nodes.length; to++) {
      if (visited.has(to) || !clearSegment(nodes[from], nodes[to])) continue;
      const next = costs[from] + Math.hypot(nodes[from][0] - nodes[to][0], nodes[from][1] - nodes[to][1]);
      if (next < costs[to]) {
        costs[to] = next;
        previous[to] = from;
      }
    }
  }
  if (!Number.isFinite(costs[1])) return null;
  const route: Array<[number, number]> = [];
  for (let at = 1; at >= 0; at = previous[at]) {
    route.push(nodes[at]);
    if (at === 0) break;
  }
  return route.reverse();
}

/** Shortest centerline route around solid furniture, shared by validation and crew movement. */
export function routeWithinRoom(
  room: RoomId,
  start: [number, number],
  end: [number, number],
): [number, number][] | null {
  const bounds = roomWalkBounds(room, ROOMS[room]);
  const obstacles = (FURNITURE[room] ?? [])
    .filter((f) => f.solid !== false)
    .map((f) => furnRect(f, FURN_SHRINK));
  return clearRoute(start, end, obstacles, bounds);
}

/**
 * 布局碰撞校验（俯视 xz）：
 * 1. 锚点中心不在 solid 家具内；2. 锚点 → 舱内门口点的通道（半宽 0.3）不穿 solid 家具；
 * 3. 门槛通道（门内点 → 门外点，半宽 0.35）与门线通道（门线 ± 0.35，横贯廊道）不碰 solid 家具；
 * 4. 候梯位（半径 0.35）不碰任何家具；5. 家具在所属舱室 x / z 内，且四角上下沿都在船壳内轮廓内。
 */
export function checkLayout(rooms: Record<RoomId, RoomDef>, furniture: Partial<Record<RoomId, FurnDef[]>>, waitSlots: Record<ViewDeck, Vec3[]>): string[] {
  const errs: string[] = [];
  for (const deck of VIEW_DECKS) {
    const deckRooms = Object.values(rooms).filter((r) => r.deck === deck);
    const all = deckRooms.flatMap((r) => (furniture[r.id] ?? []).map((f) => ({ room: r.id, f, name: `${r.id}/${f.id}` })));
    const solid = all.filter((x) => x.f.solid !== false).map((x) => ({ ...x, rect: furnRect(x.f, FURN_SHRINK) }));
    for (const r of deckRooms) {
      const ids = new Set<string>();
      for (const f of furniture[r.id] ?? []) {
        if (ids.has(f.id)) errs.push(`${r.id}/${f.id}: 家具 id 重复`);
        ids.add(f.id);
      }
      if (!r.door) continue;
      const [ix, iz] = r.door.inside;
      const [ox, oz] = r.door.outside;
      const roomSolids = solid.filter((x) => x.room === r.id);
      for (const a of r.anchors) {
        const [ax, , az] = a.pos;
        for (const s of roomSolids) {
          if (ax > s.rect.x0 && ax < s.rect.x1 && az > s.rect.z0 && az < s.rect.z1) errs.push(`${a.id}: 锚点位于家具 ${s.name} 内`);
        }
        const blockers = roomSolids.filter((s) => segRectDist(ax, az, ix, iz, s.rect) < PATH_HALF);
        if (blockers.length && !clearRoute([ax, az], [ix, iz], roomSolids.map((s) => s.rect), roomWalkBounds(r.id, r))) {
          errs.push(`${a.id}: 到门口的通道被家具 ${blockers[0].name} 阻挡`);
        }
      }
      for (const s of solid) if (segRectDist(ix, iz, ox, oz, s.rect) < CORRIDOR_HALF) errs.push(`${r.id}: 门槛通道被家具 ${s.name} 阻挡`);
    }
    const dl = DOOR_LINE_Z[deck];
    const lane: Rect = { x0: CORRIDOR[deck].x[0], x1: CORRIDOR[deck].x[1], z0: dl - CORRIDOR_HALF, z1: dl + CORRIDOR_HALF };
    for (const s of solid) if (rectsOverlap(lane, s.rect)) errs.push(`${deck}: 家具 ${s.name} 挡住门线通道`);
    waitSlots[deck].forEach((w, i) => {
      for (const x of all) if (pointRectDist(w[0], w[2], furnRect(x.f, FURN_SHRINK)) < CAPSULE.radius) errs.push(`${deck}: 候梯位 ${i} 碰到家具 ${x.name}`);
    });
    for (const x of all) {
      const r = rooms[x.room];
      const rc = furnRect(x.f, 0);
      if (rc.x0 < r.x[0] - EPS || rc.x1 > r.x[1] + EPS || rc.z0 < r.z[0] - EPS || rc.z1 > r.z[1] + EPS) {
        errs.push(`${x.name}: 家具超出舱室范围`);
        continue;
      }
      const ys = [x.f.pos[1], x.f.pos[1] + x.f.size[1]];
      const inHull = [rc.x0, rc.x1].every((cx) => ys.every((y) => Math.max(Math.abs(rc.z0), Math.abs(rc.z1)) <= hullInner(cx, y) + EPS));
      if (!inHull) errs.push(`${x.name}: 家具伸出船壳内轮廓`);
    }
  }
  return errs;
}

/* ---------------- 配置校验 ---------------- */

function boxesOverlap(a: RoomDef, b: RoomDef): boolean {
  const o = (p: Range, q: Range) => p[0] < q[1] - EPS && p[1] > q[0] + EPS;
  return o(a.x, b.x) && o(a.y, b.y) && o(a.z, b.z);
}

/** 门线胶囊净空：x 从本层最靠船尾的门 / 候梯位到最靠船首的门 / 候梯位，步长 0.25 */
export function doorLineClearance(deck: ViewDeck): { ok: boolean; worst: { x: number; margin: number } } {
  const xs = [...roomsOnDeck(deck).flatMap((r) => (ROOMS[r].door ? [ROOMS[r].door!.outside[0]] : [])), ...WAIT_SLOT_X];
  const y0 = deckFloorY(deck);
  let worst = { x: NaN, margin: Infinity };
  for (const dl of [DOOR_LINE_Z[deck], WAIT_Z[deck]]) {
    for (let x = Math.min(...xs); x <= Math.max(...xs) + EPS; x += 0.25) {
      for (let h = CLEARANCE_H0; h <= CAPSULE_H + EPS; h += 0.05) {
        const m = hullInner(x, y0 + h) - (dl + capsuleHalfWidth(h));
        if (m < worst.margin) worst = { x, margin: m };
      }
    }
  }
  return { ok: worst.margin >= -EPS, worst };
}

/** 舱室机位的偏航（视线水平投影与 −z 的夹角）/ 俯仰（度） */
export function camAngles(k: CamDef): { yaw: number; pitch: number } {
  const dx = k.target[0] - k.pos[0];
  const dy = k.target[1] - k.pos[1];
  const dz = k.target[2] - k.pos[2];
  return { yaw: Math.atan2(Math.abs(dx), -dz) / RAD, pitch: Math.atan2(dy, Math.hypot(dx, dz)) / RAD };
}

/** 机位规则的 x 范围（舰桥截到 bridgeCanopyX，与 layout.shellOfRoom 一致） */
export function camRoomX(r: RoomDef): Range {
  return r.id === 'bridge' ? [r.x[0], INTERIOR.bridgeCanopyX] : r.x;
}

/** 逃生舱坞例外（p4-plan §2.2 规则 1）：在居住舱后面看不到前脸，保留 P3 机位 */
export const ESCAPE_CAM = { minZ: 8, maxYaw: 10 };

/** 住舱官方 wide 例外：站在前脸内侧、越过床体端墙，正对床的长边（不改其他舱的廊道 gap 规则） */
export const CABIN_WIDE_CAM = { minZ: 4.25, maxZ: 4.55 };

/**
 * P4 机位规则 1–2（p4-plan §2.2）：
 * 1. z − 本舱前脸 ∈ gap，且 ≤ 廊道外沿 + 0.6（火种库没有廊道，不查）；x 离本舱两端 ≥ 0.3；y 在本舱竖向范围内；
 * 2. 偏航 ∈ yaw[kind]、俯仰 ∈ pitch；wide 机位与看点分处舱室中线两侧、各离中线 ≥ offCenter·宽；cams[0] 是 wide。
 * 逃生舱坞例外：z ≥ 8、偏航 ≤ 10°、必须带 nearZ。
 * 六个住宿舱官方 wide（cams[0]）例外：z 在 CABIN_WIDE_CAM 内（门口内侧，越过床体端墙），其余规则仍适用。
 */
export function camRuleErrors(r: RoomDef): string[] {
  const c = CAMERAS.room;
  const errs: string[] = [];
  if (r.cams[0] && r.cams[0].kind !== 'wide') errs.push(`${r.id}: cams[0] 不是 wide`);
  const front = Math.min(r.z[1], ROOM_FRONT_Z);
  const [x0, x1] = camRoomX(r);
  const mid = (x0 + x1) / 2;
  const w = x1 - x0;
  r.cams.forEach((k, i) => {
    const tag = `${r.id} 机位 ${i}`;
    const [x, y, z] = k.pos;
    const { yaw, pitch } = camAngles(k);
    if (k.target[2] >= z) errs.push(`${tag}: 视线不朝 −z`);
    if (y < r.y[0] || y > r.y[1]) errs.push(`${tag}: y 不在舱内`);
    if (r.id === 'escape_bay') {
      if (z < ESCAPE_CAM.minZ - EPS || yaw > ESCAPE_CAM.maxYaw + EPS || k.nearZ === undefined) errs.push(`${tag}: 逃生舱坞例外机位不合规`);
      return;
    }
    if (isCrewCabin(r.id) && i === 0) {
      if (z < CABIN_WIDE_CAM.minZ - EPS || z > CABIN_WIDE_CAM.maxZ + EPS) {
        errs.push(`${tag}: 住舱官方 wide 应在门口内侧 z ${CABIN_WIDE_CAM.minZ}–${CABIN_WIDE_CAM.maxZ}`);
      }
    } else {
      const gap = z - front;
      if (gap < c.gap[0] - EPS || gap > c.gap[1] + EPS) errs.push(`${tag}: 离前脸 ${gap.toFixed(2)} 不在 ${c.gap.join('–')}`);
    }
    if (r.deck !== 'V') {
      const outer = Math.min(INTERIOR.corridor.maxZ, hullInner(x, deckFloorY(r.deck) + INTERIOR.corridor.footY));
      if (z > outer + 0.6 + EPS) errs.push(`${tag}: z ${z} 超出廊道外沿 ${outer.toFixed(2)} + 0.6`);
    }
    if (x < x0 + 0.3 - EPS || x > x1 - 0.3 + EPS) errs.push(`${tag}: x 离舱室端 < 0.3`);
    const yr = c.yaw[k.kind];
    if (yaw < yr[0] - EPS || yaw > yr[1] + EPS) errs.push(`${tag}: 偏航 ${yaw.toFixed(1)}° 不在 ${yr.join('–')}`);
    if (pitch < c.pitch[0] - EPS || pitch > c.pitch[1] + EPS) errs.push(`${tag}: 俯仰 ${pitch.toFixed(1)}° 不在 ${c.pitch.join('–')}`);
    if (k.kind === 'wide') {
      const a = x - mid;
      const b = k.target[0] - mid;
      if (a * b >= 0 || Math.abs(a) < c.offCenter * w - EPS || Math.abs(b) < c.offCenter * w - EPS) errs.push(`${tag}: wide 不是对角构图（offCenter）`);
    }
  });
  return errs;
}

/** 返回错误列表；空数组表示配置合法 */
export function validateShipConfig(): string[] {
  const errs: string[] = [];
  const seen = new Set<string>();
  const margin = CAPSULE.radius;
  for (const id of ROOM_IDS) {
    const r = ROOMS[id];
    if (r.id !== id) errs.push(`${id}: id 不一致`);
    if (r.cams.length < 1) errs.push(`${id}: 缺少机位`);
    errs.push(...camRuleErrors(r));
    const sealed = r.access === 'sealed';
    if (sealed !== (r.door === null)) errs.push(`${id}: sealed 舱不做寻路（door = null），其余舱必须有门`);
    if (!sealed && r.anchors.length < 2) errs.push(`${id}: 锚点少于 2 个`);
    if (sealed && (r.anchors.length || FURNITURE[id])) errs.push(`${id}: 封锁舱不登记锚点 / 家具`);
    if (r.access === 'private' && !r.owner) errs.push(`${id}: private 舱缺少主人`);
    if (r.access === 'restricted' && !r.allow?.length) errs.push(`${id}: restricted 舱缺少白名单`);
    for (const a of r.anchors) {
      if (seen.has(a.id)) errs.push(`锚点 id 重复: ${a.id}`);
      seen.add(a.id);
      const [x, y, z] = a.pos;
      if (x < r.x[0] + margin - EPS || x > r.x[1] - margin + EPS || z < r.z[0] + margin - EPS || z > r.z[1] - margin + EPS) errs.push(`${a.id}: 超出舱室 ${id} 范围`);
      if (!capsuleInHull(x, y, z)) errs.push(`${a.id}: 胶囊伸出船壳内轮廓`);
    }
    const d = r.door;
    if (d && r.deck !== 'V') {
      const deck = r.deck as ViewDeck;
      if (d.axis === 'z') {
        if (Math.abs(d.z - r.z[1]) > EPS) errs.push(`${id}: 门不在前脸上`);
        if (d.x - r.x[0] < 0.6 - EPS || r.x[1] - d.x < 0.6 - EPS) errs.push(`${id}: 门离舱室 x 边界 < 0.6`);
      } else if (Math.abs(d.x - r.x[0]) > EPS) errs.push(`${id}: 横隔壁门不在舱室船尾端面上`);
      if (Math.abs(d.outside[1] - DOOR_LINE_Z[deck]) > EPS) errs.push(`${id}: 门外点不在门线上`);
      const span: Range = d.axis === 'z' ? [d.x - DOORWAY.width / 2, d.x + DOORWAY.width / 2] : [d.x, d.x];
      if (span[1] > WAIT_ZONE_X[0] + EPS && span[0] < WAIT_ZONE_X[1] - EPS) errs.push(`${id}: 门落在候梯区 x ${WAIT_ZONE_X.join('→')}`);
      const cx = CORRIDOR[deck].x;
      if (d.outside[0] < cx[0] - EPS || d.outside[0] > cx[1] + EPS) errs.push(`${id}: 门外点不在廊道 x 范围内`);
      for (const [px, pz] of [d.inside, d.outside]) if (!capsuleInHull(px, deckFloorY(deck), pz)) errs.push(`${id}: 门口点胶囊伸出船壳`);
    }
  }
  for (let i = 0; i < ROOM_IDS.length; i++)
    for (let j = i + 1; j < ROOM_IDS.length; j++) if (boxesOverlap(ROOMS[ROOM_IDS[i]], ROOMS[ROOM_IDS[j]])) errs.push(`${ROOM_IDS[i]} 与 ${ROOM_IDS[j]} 重叠`);
  for (const c of CABINS) if (!ROOMS[c.id].anchors.some((a) => a.id === `cabin_${c.short}_bed`)) errs.push(`${c.id}: 缺少床位锚点`);
  for (const deck of VIEW_DECKS) {
    const c = doorLineClearance(deck);
    if (!c.ok) errs.push(`${deck}: 门线胶囊在 x ${c.worst.x.toFixed(2)} 处伸出船壳 ${(-c.worst.margin).toFixed(3)} m`);
  }
  if (LIGHTS.length > MAX_LIGHTS) errs.push(`光源数量 ${LIGHTS.length} 超过 ${MAX_LIGHTS}`);
  errs.push(...checkLayout(ROOMS, FURNITURE, WAIT_SLOTS));
  return errs;
}

