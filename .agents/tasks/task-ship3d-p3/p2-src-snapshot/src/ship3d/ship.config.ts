/* ============================================================
   《红船·星泊》3D 舞台 · 静态配置
   全部尺寸 / 位置 / 颜色 / 机位 / 光源 / 动效参数的唯一来源。
   坐标系：Y 向上（船首 +Y），观众与剖面镜头位于 +Z 一侧。
   D10 地板 y = 0，逐层向上累加。舱室坐标均为「相对本层地板」。
   ============================================================ */

import { FX } from './fx.config';

export type Vec3 = [number, number, number];

export type DeckId = 'D1' | 'D2' | 'D3' | 'D4' | 'D5' | 'D6' | 'D7' | 'D8' | 'D9' | 'D10';

export type RoomId =
  | 'dome'
  | 'bridge'
  | 'hydro'
  | 'galley'
  | 'mess'
  | 'medbay'
  | 'counsel'
  | 'quarters'
  | 'logistics'
  | 'security'
  | 'cryo'
  | 'workshop'
  | 'engine_control'
  | 'core';

/** 船员 ID 在此声明（crew.config 复用），避免循环依赖 */
export type CrewId = 'zhou_shenxing' | 'lin_zhiwan' | 'su_yan' | 'a_li' | 'chen_mo' | 'lu_ye';

export type AnchorKind = 'seat' | 'console' | 'bed' | 'stand';
export type Zone = 'command' | 'living' | 'guard' | 'dead' | 'power';

export interface AnchorDef {
  id: string;
  kind: AnchorKind;
  /** 相对本层地板：x, 0, z */
  pos: Vec3;
  /** 专属锚点（如船员床位），其他人不会被调度过来 */
  owner?: CrewId;
}

export interface CamDef {
  /** 相对本层地板 */
  pos: Vec3;
  target: Vec3;
  fov: number;
  label: string;
}

export interface RoomDef {
  id: RoomId;
  zh: string;
  deck: DeckId;
  side: 'left' | 'right' | 'full';
  /** 相对本层地板的包围盒 */
  bounds: { min: Vec3; max: Vec3 };
  anchors: AnchorDef[];
  cams: CamDef[];
  sealed: boolean;
  zone: Zone;
  /** 开放空间（无墙，如玻璃穹顶），外观模式下仍可见 */
  open?: boolean;
}

export interface DeckDef {
  id: DeckId;
  zh: string;
  zone: Zone;
  height: number;
  rooms: RoomId[];
}

/* ---------------- 船体与舱室尺寸 ---------------- */

export const HULL = {
  /** 8 边形外接半径 */
  radius: 10,
  segments: 8,
  /** 墓园段装甲加厚 */
  armorExtra: 0.4,
  /** 甲板地板厚度 */
  slabThickness: 0.3,
  color: '#3a4250',
  darkColor: '#10141c',
  bandColor: '#232a36',
  /** 剖面模式下前半壳的残留不透明度 */
  cutawayOpacity: 0.06,
};

/** D10 下方推进段：推进裙高、4 个喷口（x, z）、喷口外壳高 / 上下半径、外焰 / 焰芯根部半径 */
export const ENGINE = {
  skirtH: 3.2,
  nozzles: [
    [-3.2, -3.2],
    [3.2, -3.2],
    [-3.2, 3.2],
    [3.2, 3.2],
  ] as [number, number][],
  nozzleH: 1.6,
  nozzleR: [0.9, 1.5] as [number, number],
  flameR: 1.25,
  coreR: 0.6,
};

/**
 * 穹顶顶端誓约信标（相对穹顶顶点 y = SHIP_HEIGHT，自下而上）：
 * 八边基座 → 立柱 → 灯头护笼（4 根护条 + 顶盖）；灯核位于护笼中心。
 */
export const OATH_BEACON = {
  base: { r: 0.62, h: 0.36 },
  post: { r: 0.13, h: 0.8 },
  cage: { r: 0.5, h: 0.95, bar: 0.05 },
  cap: { r: 0.58, h: 0.14 },
  lampR: 0.3,
};
/** 信标结构总高（不含光锥） */
export const OATH_BEACON_HEIGHT = OATH_BEACON.base.h + OATH_BEACON.post.h + OATH_BEACON.cage.h + OATH_BEACON.cap.h;
/** 灯核中心离穹顶顶点的高度 */
export const OATH_LAMP_Y = OATH_BEACON.base.h + OATH_BEACON.post.h + OATH_BEACON.cage.h / 2;

/** 舱室区域半宽（x）与半深（z） */
export const ROOM_EXTENT = { x: 7.5, z: 4.5 };
/** 中央电梯井半宽 */
export const SHAFT = { halfX: 1.5, halfZ: 1.5 };
/** 门线：所有层内横向移动都沿此 z 线进行（穿过隔墙门洞） */
export const DOOR_Z = 2.7;
/** 隔墙门洞 */
export const DOORWAY = { width: 1.4, height: 2.4 };
/** 墙体厚度 */
export const WALL_T = 0.15;

export const PALETTE = {
  oathRed: '#C8102E',
  amber: '#F0B429',
  medCyan: '#5EEAD4',
  hydroGreen: '#A3E635',
  crtGreen: '#33FF66',
  tungsten: '#FFB86B',
  thrusterBlue: '#9FD8FF',
  radiatorHot: '#FF5A1F',
  steel: '#3a4250',
  steelLight: '#5a6578',
  deepBlack: '#10141c',
  frost: '#CFEFFF',
  hazardYellow: '#E8B10E',
  background: '#020306',
};

/** 各功能区墙面 / 灯带配色 */
export const ZONE_STYLE: Record<Zone, { wall: string; floor: string; strip: string; stripIntensity: number }> = {
  command: { wall: '#2a3344', floor: '#1a2030', strip: '#9FD8FF', stripIntensity: 2.2 },
  living: { wall: '#3a3128', floor: '#241d17', strip: '#FFB86B', stripIntensity: 2.4 },
  guard: { wall: '#2c3038', floor: '#1b1e24', strip: '#d8e2f0', stripIntensity: 1.6 },
  dead: { wall: '#1a1d22', floor: '#121418', strip: '#C8102E', stripIntensity: 1.2 },
  power: { wall: '#2b2a2c', floor: '#18171a', strip: '#FF8A3D', stripIntensity: 2.0 },
};

/* ---------------- 甲板 ---------------- */

/** 自上而下 */
export const DECK_ORDER: DeckId[] = ['D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8', 'D9', 'D10'];

export const DECKS: Record<DeckId, DeckDef> = {
  D1: { id: 'D1', zh: '穹顶观测甲板', zone: 'command', height: 5, rooms: ['dome'] },
  D2: { id: 'D2', zh: '舰桥甲板', zone: 'command', height: 4.5, rooms: ['bridge'] },
  D3: { id: 'D3', zh: '生态甲板', zone: 'living', height: 6, rooms: ['hydro'] },
  D4: { id: 'D4', zh: '生活甲板', zone: 'living', height: 4, rooms: ['galley', 'mess'] },
  D5: { id: 'D5', zh: '医护甲板', zone: 'living', height: 4, rooms: ['medbay', 'counsel'] },
  D6: { id: 'D6', zh: '居住甲板', zone: 'living', height: 4, rooms: ['quarters'] },
  D7: { id: 'D7', zh: '守备甲板', zone: 'guard', height: 4, rooms: ['logistics', 'security'] },
  D8: { id: 'D8', zh: '封锁甲板', zone: 'dead', height: 12, rooms: ['cryo'] },
  D9: { id: 'D9', zh: '工程甲板', zone: 'power', height: 4, rooms: ['workshop', 'engine_control'] },
  D10: { id: 'D10', zh: '动力甲板', zone: 'power', height: 6, rooms: ['core'] },
};

const FLOOR_Y: Record<DeckId, number> = (() => {
  const out = {} as Record<DeckId, number>;
  let y = 0;
  for (let i = DECK_ORDER.length - 1; i >= 0; i--) {
    const d = DECK_ORDER[i];
    out[d] = y;
    y += DECKS[d].height;
  }
  return out;
})();

/** 本层地板世界 y */
export function deckFloorY(deck: DeckId): number {
  return FLOOR_Y[deck];
}
/** 本层天花（= 上一层地板）世界 y */
export function deckTopY(deck: DeckId): number {
  return FLOOR_Y[deck] + DECKS[deck].height;
}
/** 世界 y 所在甲板（用于乘梯途中的楼层显示） */
export function deckAtY(y: number): DeckId {
  for (const d of DECK_ORDER) if (y >= FLOOR_Y[d] - 1e-6) return d;
  return 'D10';
}
/** 船体（不含穹顶）总高 = D1 地板 */
export const HULL_TOP_Y = deckFloorY('D1');
/** 含穹顶总高 */
export const SHIP_HEIGHT = deckTopY('D1');

/* ---------------- 舱室 ---------------- */

const X = ROOM_EXTENT.x;
const Z = ROOM_EXTENT.z;
const IX = SHAFT.halfX;

function bounds(side: RoomDef['side'], h: number): RoomDef['bounds'] {
  if (side === 'left') return { min: [-X, 0, -Z], max: [-IX, h, Z] };
  if (side === 'right') return { min: [IX, 0, -Z], max: [X, h, Z] };
  return { min: [-X, 0, -Z], max: [X, h, Z] };
}

function room(def: Omit<RoomDef, 'bounds' | 'zone'> & { zone?: Zone }): RoomDef {
  const deck = DECKS[def.deck];
  return { ...def, zone: def.zone ?? deck.zone, bounds: bounds(def.side, deck.height) };
}

export const ROOMS: Record<RoomId, RoomDef> = {
  dome: room({
    id: 'dome', zh: '观星穹顶', deck: 'D1', side: 'full', sealed: false, open: true,
    anchors: [
      { id: 'dome_star', kind: 'stand', pos: [-4.5, 0, 0.8] },
      { id: 'dome_scope', kind: 'console', pos: [4.5, 0, 0.6], owner: 'su_yan' },
      { id: 'dome_view', kind: 'stand', pos: [-2.6, 0, 3.2] },
      { id: 'dome_bench', kind: 'seat', pos: [3.0, 0, 3.4] },
    ],
    cams: [
      { label: '全息星图', pos: [-2, 2.8, 11], target: [-3, 1.8, -1], fov: 46 },
      { label: '观测望远镜', pos: [2.5, 2.6, 10], target: [4.5, 2.2, -1.5], fov: 44 },
    ],
  }),
  bridge: room({
    id: 'bridge', zh: '舰桥', deck: 'D2', side: 'full', sealed: false,
    anchors: [
      { id: 'bridge_nav', kind: 'seat', pos: [-4.5, 0, -0.2], owner: 'su_yan' },
      { id: 'bridge_helm', kind: 'console', pos: [-2.6, 0, -2.4] },
      { id: 'bridge_altar', kind: 'stand', pos: [4.0, 0, 1.3] },
      { id: 'bridge_obs', kind: 'stand', pos: [6.2, 0, 1.6] },
    ],
    cams: [
      { label: '空船长椅', pos: [0, 2.6, 10.5], target: [0, 1.5, 3.0], fov: 44 },
      { label: '导航席', pos: [-3.2, 2.4, 8], target: [-4.5, 1.2, -1], fov: 46 },
      { label: '投票祭台', pos: [3.4, 2.6, 8], target: [4.5, 0.9, -1], fov: 46 },
    ],
  }),
  hydro: room({
    id: 'hydro', zh: '垂直农场', deck: 'D3', side: 'full', sealed: false,
    anchors: [
      { id: 'hydro_tend_l', kind: 'stand', pos: [-4.2, 0, -0.6], owner: 'a_li' },
      { id: 'hydro_tend_r', kind: 'stand', pos: [4.2, 0, -1.0] },
      { id: 'hydro_bench', kind: 'seat', pos: [-3.0, 0, 2.3] },
      { id: 'hydro_walk', kind: 'stand', pos: [3.0, 0, 2.0] },
    ],
    cams: [
      { label: '垂直农场', pos: [0, 3.6, 12.5], target: [0, 2.8, -2], fov: 50 },
      { label: '育苗架', pos: [-2.6, 2.2, 7], target: [-5.2, 1.8, -2], fov: 48 },
    ],
  }),
  galley: room({
    id: 'galley', zh: '厨房', deck: 'D4', side: 'left', sealed: false,
    anchors: [
      { id: 'galley_stove', kind: 'console', pos: [-4.5, 0, -2.6] },
      { id: 'galley_prep', kind: 'stand', pos: [-6.0, 0, -0.4] },
      { id: 'galley_door', kind: 'stand', pos: [-2.6, 0, 1.2] },
    ],
    cams: [{ label: '灶台', pos: [-4.5, 2.3, 9], target: [-4.5, 1.2, -1.5], fov: 48 }],
  }),
  mess: room({
    id: 'mess', zh: '餐厅', deck: 'D4', side: 'right', sealed: false,
    anchors: [
      { id: 'mess_seat_1', kind: 'seat', pos: [3.5, 0, -1.0] },
      { id: 'mess_seat_2', kind: 'seat', pos: [3.5, 0, 0.4] },
      { id: 'mess_seat_3', kind: 'seat', pos: [5.5, 0, -1.0] },
      { id: 'mess_seat_4', kind: 'seat', pos: [5.5, 0, 0.4] },
      { id: 'mess_oath', kind: 'stand', pos: [2.4, 0, -3.1] },
    ],
    cams: [
      { label: '誓约墙', pos: [4.5, 2.2, 6.5], target: [4.5, 2.0, -4], fov: 50 },
      { label: '长桌', pos: [7.0, 3.0, 8], target: [4.5, 0.8, -0.5], fov: 46 },
    ],
  }),
  medbay: room({
    id: 'medbay', zh: '医疗舱', deck: 'D5', side: 'left', sealed: false,
    anchors: [
      { id: 'medbay_bedside', kind: 'stand', pos: [-4.0, 0, -1.6], owner: 'lin_zhiwan' },
      { id: 'medbay_desk', kind: 'console', pos: [-2.4, 0, 0.7] },
      { id: 'medbay_cabinet', kind: 'stand', pos: [-6.6, 0, 0.8] },
    ],
    cams: [{ label: '诊疗床', pos: [-4.5, 2.3, 9], target: [-4.5, 1.2, -1.5], fov: 48 }],
  }),
  counsel: room({
    id: 'counsel', zh: '心理咨询室', deck: 'D5', side: 'right', sealed: false,
    anchors: [
      { id: 'counsel_chair_1', kind: 'seat', pos: [3.4, 0, 0.0] },
      { id: 'counsel_chair_2', kind: 'seat', pos: [6.0, 0, 0.0] },
      { id: 'counsel_window', kind: 'stand', pos: [4.7, 0, 2.0] },
    ],
    cams: [{ label: '对谈扶手椅', pos: [4.6, 2.3, 9], target: [4.6, 1.2, -1.5], fov: 48 }],
  }),
  quarters: room({
    id: 'quarters', zh: '船员舱', deck: 'D6', side: 'full', sealed: false,
    anchors: [
      { id: 'bed_zhou_shenxing', kind: 'bed', pos: [-6.4, 0, -2.2], owner: 'zhou_shenxing' },
      { id: 'bed_lin_zhiwan', kind: 'bed', pos: [-4.6, 0, -2.2], owner: 'lin_zhiwan' },
      { id: 'bed_su_yan', kind: 'bed', pos: [-2.8, 0, -2.2], owner: 'su_yan' },
      { id: 'bed_a_li', kind: 'bed', pos: [2.8, 0, -2.2], owner: 'a_li' },
      { id: 'bed_chen_mo', kind: 'bed', pos: [4.6, 0, -2.2], owner: 'chen_mo' },
      { id: 'bed_lu_ye', kind: 'bed', pos: [6.4, 0, -2.2], owner: 'lu_ye' },
    ],
    cams: [
      { label: '左舷床位', pos: [-4.6, 2.3, 8], target: [-4.6, 1.2, -3], fov: 48 },
      { label: '右舷床位', pos: [4.6, 2.3, 8], target: [4.6, 1.2, -3], fov: 48 },
    ],
  }),
  logistics: room({
    id: 'logistics', zh: '后勤·气闸', deck: 'D7', side: 'left', sealed: false,
    anchors: [
      { id: 'logistics_shelf', kind: 'stand', pos: [-4.0, 0, -2.3], owner: 'chen_mo' },
      { id: 'logistics_airlock', kind: 'console', pos: [-6.3, 0, 0.6] },
      { id: 'logistics_terminal', kind: 'console', pos: [-2.4, 0, 1.0] },
    ],
    cams: [{ label: '气闸门', pos: [-4.0, 2.3, 9], target: [-5.6, 1.3, -1], fov: 48 }],
  }),
  security: room({
    id: 'security', zh: '安保室', deck: 'D7', side: 'right', sealed: false,
    anchors: [
      { id: 'security_console', kind: 'console', pos: [4.0, 0, -0.6], owner: 'lu_ye' },
      { id: 'security_wall', kind: 'stand', pos: [2.4, 0, -2.8] },
      { id: 'security_hatch', kind: 'stand', pos: [4.6, 0, 1.9] },
    ],
    cams: [
      { label: '监控墙', pos: [4.5, 2.3, 8.5], target: [4.5, 1.6, -3], fov: 48 },
      { label: '封锁闸台', pos: [5.2, 3.6, 6.5], target: [5.8, 0, 0.8], fov: 50 },
    ],
  }),
  cryo: room({
    id: 'cryo', zh: '休眠墓园', deck: 'D8', side: 'full', sealed: true,
    anchors: [],
    cams: [
      { label: '休眠墓园', pos: [0, 6.5, 17], target: [0, 5.8, -2], fov: 52 },
      { label: '船体破口', pos: [3.2, 6.8, 6.5], target: [7.6, 6.2, 0.4], fov: 52 },
    ],
  }),
  workshop: room({
    id: 'workshop', zh: '工坊', deck: 'D9', side: 'left', sealed: false,
    anchors: [
      { id: 'workshop_bench', kind: 'console', pos: [-4.5, 0, -1.4], owner: 'zhou_shenxing' },
      { id: 'workshop_lathe', kind: 'stand', pos: [-6.5, 0, 1.2] },
      { id: 'workshop_rack', kind: 'stand', pos: [-2.4, 0, -2.6] },
    ],
    cams: [{ label: '工具墙', pos: [-4.5, 2.3, 9], target: [-4.5, 1.3, -2], fov: 48 }],
  }),
  engine_control: room({
    id: 'engine_control', zh: '轮机控制室', deck: 'D9', side: 'right', sealed: false,
    anchors: [
      { id: 'engine_desk', kind: 'console', pos: [4.5, 0, -1.8], owner: 'zhou_shenxing' },
      { id: 'engine_valve', kind: 'stand', pos: [6.6, 0, 0.6] },
      { id: 'engine_gauge', kind: 'stand', pos: [2.4, 0, -1.0] },
    ],
    cams: [{ label: '轮机仪表台', pos: [4.5, 2.3, 9], target: [4.5, 1.3, -2], fov: 48 }],
  }),
  core: room({
    id: 'core', zh: '聚变核心', deck: 'D10', side: 'full', sealed: false,
    anchors: [
      { id: 'core_panel', kind: 'console', pos: [-5.8, 0, -2.6], owner: 'zhou_shenxing' },
      { id: 'core_monitor', kind: 'console', pos: [5.8, 0, -2.6] },
      { id: 'core_inspect', kind: 'stand', pos: [-3.0, 0, 3.4] },
    ],
    cams: [
      { label: '聚变核心', pos: [0, 4.2, 13.5], target: [0, 2.8, 0], fov: 50 },
      { label: '核心控制台', pos: [-3.8, 2.2, 8], target: [-5.8, 1.2, -2.5], fov: 48 },
    ],
  }),
};

export const ROOM_IDS = Object.keys(ROOMS) as RoomId[];

/* ---------------- 落地家具（与锚点解耦，供碰撞校验与道具渲染共用） ---------------- */

export interface FurnDef {
  id: string;
  /** 底面中心，相对本层地板 */
  pos: Vec3;
  /** 主体包围盒 [宽 x, 高 y, 深 z] */
  size: Vec3;
  /** 是否阻挡行走（默认 true） */
  solid?: boolean;
}

/** 各舱室落地家具；cryo（D8 冻结）不登记 */
export const FURNITURE: Partial<Record<RoomId, FurnDef[]>> = {
  dome: [
    { id: 'star_map', pos: [-4.5, 0, -1.5], size: [1.4, 0.9, 1.4] },
    { id: 'telescope', pos: [4.5, 0, -1.6], size: [0.9, 1.0, 0.9] },
    { id: 'bench_r', pos: [3.0, 0, 4.0], size: [1.6, 0.5, 0.5] },
    { id: 'bench_l', pos: [-2.6, 0, 4.0], size: [1.4, 0.5, 0.5] },
  ],
  bridge: [
    { id: 'nav_console', pos: [-4.5, 0, -1.4], size: [1.9, 0.9, 0.8] },
    { id: 'nav_seat', pos: [-4.5, 0, -0.5], size: [0.7, 0.6, 0.6] },
    { id: 'helm', pos: [-2.6, 0, -3.5], size: [1.2, 1.0, 0.8] },
    { id: 'obs_deck', pos: [7.0, 0, 0.4], size: [0.6, 1.1, 1.6] },
    { id: 'captain_seat', pos: [0, 0, 4.8], size: [1.7, 2.13, 1.7] },
    { id: 'altar', pos: [4.5, 0, -1.0], size: [2.0, 1.35, 2.0] },
  ],
  hydro: [
    { id: 'rack_l', pos: [-6.7, 0, -1.0], size: [0.8, 5.6, 5.1] },
    { id: 'rack_r', pos: [6.7, 0, -1.0], size: [0.8, 5.6, 5.1] },
    { id: 'rack_bl', pos: [-4.0, 0, -3.9], size: [3.5, 5.6, 0.8] },
    { id: 'rack_br', pos: [4.0, 0, -3.9], size: [3.5, 5.6, 0.8] },
    { id: 'bench', pos: [-3.0, 0, 1.6], size: [1.4, 0.5, 0.5] },
    // P1 为 z = 3.6，前沿侵入门线通道 0.05，后移 0.1
    { id: 'tank', pos: [6.3, 0, 3.7], size: [1.2, 2.0, 1.2] },
  ],
  galley: [
    { id: 'stove', pos: [-5.1, 0, -3.9], size: [3.8, 0.9, 0.9] },
    { id: 'prep', pos: [-7.0, 0, -0.5], size: [0.8, 0.9, 3.0] },
    { id: 'fridge', pos: [-2.4, 0, -3.8], size: [1.0, 2.0, 0.9] },
  ],
  mess: [
    { id: 'table', pos: [4.5, 0, -0.4], size: [1.0, 0.79, 2.8] },
    // P2 长凳：位于座位锚点下（与扶手椅同理，可坐入，不阻挡）
    { id: 'bench_l', pos: [3.5, 0, -0.3], size: [0.4, 0.45, 2.4], solid: false },
    { id: 'bench_r', pos: [5.5, 0, -0.3], size: [0.4, 0.45, 2.4], solid: false },
  ],
  medbay: [
    { id: 'bed', pos: [-5.5, 0, -3.0], size: [2.2, 0.7, 1.0] },
    { id: 'iv_stand', pos: [-4.2, 0, -3.8], size: [0.3, 1.8, 0.3] },
    { id: 'desk', pos: [-2.4, 0, -0.4], size: [1.0, 0.8, 0.8] },
    { id: 'cabinet', pos: [-7.15, 0, 0.6], size: [0.5, 2.2, 1.6] },
  ],
  counsel: [
    { id: 'armchair_1', pos: [3.4, 0, -0.75], size: [0.9, 1.15, 0.8], solid: false },
    { id: 'armchair_2', pos: [6.0, 0, -0.75], size: [0.9, 1.15, 0.8], solid: false },
    { id: 'tea_table', pos: [4.7, 0, -0.9], size: [0.7, 0.6, 0.7] },
    { id: 'bookshelf', pos: [4.6, 0, -4.2], size: [2.8, 2.4, 0.4] },
    { id: 'sofa', pos: [4.6, 0, -3.3], size: [2.0, 0.85, 0.8] },
    { id: 'floor_lamp', pos: [6.9, 0, -3.2], size: [0.4, 1.7, 0.4] },
  ],
  quarters: [
    ...(['zhou_shenxing', 'lin_zhiwan', 'su_yan', 'a_li', 'chen_mo', 'lu_ye'] as CrewId[]).map(
      (c, i): FurnDef => ({ id: `bed_${c}`, pos: [[-6.4, -4.6, -2.8, 2.8, 4.6, 6.4][i], 0, -3.65], size: [1.5, 0.6, 1.5] }),
    ),
    ...[-5.5, -3.7, -1.9, 1.9, 3.7, 5.5].map((x, i): FurnDef => ({ id: `partition_${i + 1}`, pos: [x, 0, -3.55], size: [0.08, 2.2, 1.9] })),
    { id: 'sofa', pos: [-4.6, 0.05, 3.95], size: [2.6, 0.5, 0.7] },
  ],
  logistics: [
    { id: 'shelf', pos: [-4.5, 0, -4.0], size: [4.8, 2.2, 0.8] },
    { id: 'crate_1', pos: [-6.2, 0, -4.0], size: [0.9, 0.7, 0.7] },
    { id: 'crate_2', pos: [-5.2, 0, -4.0], size: [0.9, 0.7, 0.7] },
    { id: 'crate_3', pos: [-6.2, 0.95, -4.0], size: [0.8, 0.6, 0.7] },
    { id: 'crate_4', pos: [-4.0, 0, -4.0], size: [1.2, 0.7, 0.7] },
    { id: 'crate_5', pos: [-3.0, 0.95, -4.0], size: [0.9, 0.6, 0.7] },
    { id: 'crate_6', pos: [-2.8, 0, -4.0], size: [0.9, 0.7, 0.7] },
    // P2：服架放 2 套 EVA 服（沿 z 并排），前沿 z = 3.05 恰在门线通道之外
    { id: 'eva_rack', pos: [-6.9, 0.4, 3.7], size: [0.64, 1.4, 1.3] },
    { id: 'terminal', pos: [-2.4, 0, 0.2], size: [0.6, 1.2, 0.5] },
  ],
  security: [
    { id: 'console', pos: [4.0, 0, -1.6], size: [1.8, 0.9, 0.8] },
    { id: 'gate_post', pos: [6.9, 0, -1.8], size: [0.5, 1.2, 0.5] },
  ],
  workshop: [
    { id: 'workbench', pos: [-4.5, 0, -2.4], size: [2.4, 0.9, 1.0] },
    { id: 'lathe', pos: [-6.5, 0, 0.0], size: [1.4, 1.2, 0.8] },
    { id: 'parts_rack', pos: [-2.4, 0, -4.0], size: [1.0, 2.4, 0.6] },
  ],
  engine_control: [
    { id: 'gauge_desk', pos: [4.5, 0, -2.8], size: [3.2, 1.0, 1.0] },
    { id: 'readout', pos: [2.4, 0, -2.0], size: [0.6, 2.0, 0.4] },
  ],
  core: [
    { id: 'console_l', pos: [-5.8, 0, -3.7], size: [1.8, 1.0, 0.9] },
    { id: 'console_r', pos: [5.8, 0, -3.7], size: [1.8, 1.0, 0.9] },
  ],
};

/** 取家具定义；不存在时抛错（配置错误应尽早暴露） */
export function furn(room: RoomId, id: string): FurnDef {
  const f = FURNITURE[room]?.find((x) => x.id === id);
  if (!f) throw new Error(`未登记家具 ${room}/${id}`);
  return f;
}

/** 家具主体包围盒中心（相对本层地板） */
export function furnCenter(f: FurnDef): Vec3 {
  return [f.pos[0], f.pos[1] + f.size[1] / 2, f.pos[2]];
}

/** 舰桥专属道具位置（P1 只放静态道具，不交互） */
export const BRIDGE_FEATURES = {
  /** 空船长椅：B 排候梯位之后、面向观众（底座前沿 z = 3.95） */
  captainSeat: furn('bridge', 'captain_seat').pos,
  /** 投票祭台 */
  altarSpot: furn('bridge', 'altar').pos,
  /** 「薪」主控核心环绕电梯井 */
  xinCoreY: 3.4,
};

/* ---------------- D10 聚变核心 ---------------- */

/** 核心几何（相对 D10 地板）：环心高度 y、主环半径 R、上下约束环偏移、下环抬升、环管半径、刻度块高 */
export const CORE = { y: 3.0, R: 3.6, ringOffset: 1.1, lowerRingLift: 0.25, tube: 0.07, tickH: 0.18 };

/** 下约束环（含刻度块）最低点高度，相对 D10 地板 */
export function coreLowerRingBottom(): number {
  const ringY = CORE.y - CORE.ringOffset + CORE.lowerRingLift;
  return ringY - Math.max(CORE.tube, CORE.tickH / 2);
}

/** 安保室地板上的 D7/D8 红色防爆封锁闸（相对 D7 地板） */
export const BLAST_HATCH = { pos: [6.0, 0, 1.4] as Vec3, size: 2.0 };

/* ---------------- 电梯 ---------------- */

/** 电梯行程总长：最低层地板 → 最高层地板（甲板数 / 层高变化时自动更新） */
export const SHAFT_TRAVEL = deckFloorY(DECK_ORDER[0]) - deckFloorY(DECK_ORDER[DECK_ORDER.length - 1]);

/**
 * 电梯吞吐调参：速度 / 加速度按行程总长推导，换甲板配置后全程运行时间保持不变。
 * 50 m 级井道下约为 6 m/s、4 m/s²（单轿厢 6 人的实测见 p2-verify.md）。
 */
export const ELEVATOR_TUNING = {
  /** 匀速跑完全程所需 s */
  fullRunTime: 8,
  /** 从静止加速到最大速度所需 s */
  accelTime: 1.5,
};

export const ELEVATOR = {
  car: { w: 2.6, h: 3.0, d: 2.6 },
  /** 轿厢最大载客数（集选控制，同向拼梯） */
  capacity: 6,
  /** 最大速度 m/s（= 行程总长 / fullRunTime） */
  speed: SHAFT_TRAVEL / ELEVATOR_TUNING.fullRunTime,
  /** 加减速 m/s²（= speed / accelTime） */
  accel: SHAFT_TRAVEL / ELEVATOR_TUNING.fullRunTime / ELEVATOR_TUNING.accelTime,
  /** 上下客完成后的开门停留 s */
  dwell: 1.2,
  /** 门开合速率（每秒 0→1 的比例） */
  doorRate: 2.5,
  /** 上客窗口：门开后超过该时长仍未开始上梯的候梯者被剔除（仍保留请求，下趟服务） */
  boardTimeout: 6,
  /** B 排 / 后排相对 A 排 / 前排的上下梯错峰延迟 s */
  boardStagger: 0.5,
};

/** 轿厢门与停靠口门框（由轿厢尺寸派生） */
export const ELEVATOR_DOOR = {
  /** 门全开时的净开口半宽 */
  halfOpen: ELEVATOR.car.w / 2 - 0.1,
  /** 停靠口门框立柱 x */
  frameX: ELEVATOR.car.w / 2 + 0.05,
  /** 停靠口门框立柱高度 */
  frameH: ELEVATOR.car.h + 0.1,
};

/** 候梯 / 乘梯站位的列 x：(i % 3 − 1) · 0.8 */
const SLOT_COL = 0.8;

/**
 * 候梯位（相对本层地板），下标 = 船员序号。
 * 0–2：A 排，电梯前厅 z = DOOR_Z − 0.8；3–5：B 排，门线前方 z = DOOR_Z + 0.8。门线本身保持畅通。
 */
export const WAIT_SLOTS: Vec3[] = Array.from({ length: 6 }, (_, i) => [((i % 3) - 1) * SLOT_COL, 0, i < 3 ? DOOR_Z - 0.8 : DOOR_Z + 0.8] as Vec3);

/** 轿厢内站位（相对轿厢地板中心），下标 = 船员序号。0–2：后排 z = −0.45；3–5：前排 z = +0.45 */
export const RIDE_SLOTS: Vec3[] = Array.from({ length: 6 }, (_, i) => [((i % 3) - 1) * SLOT_COL, 0, i < 3 ? -0.45 : 0.45] as Vec3);

export interface ElevatorStop {
  deck: DeckId;
  locked: boolean;
}

/** 全部 10 层均有停靠点；D8 封锁，轿厢可穿过但不停靠 */
export const ELEVATOR_DECKS: ElevatorStop[] = DECK_ORDER.map((deck) => ({ deck, locked: ROOM_IDS.some((r) => ROOMS[r].deck === deck && ROOMS[r].sealed) }));

export function isDeckLocked(deck: DeckId): boolean {
  return ELEVATOR_DECKS.find((s) => s.deck === deck)?.locked ?? true;
}

/** 本层电梯停靠点（世界坐标） */
export function elevatorStop(deck: DeckId): Vec3 {
  return [0, deckFloorY(deck), DOOR_Z];
}

/** 电梯井顶（穹顶层轿厢上方留 0.6） */
export const SHAFT_TOP_Y = deckFloorY('D1') + ELEVATOR.car.h + 0.6;

/* ---------------- 镜头 ---------------- */

export type StageLayout = 'portrait' | 'landscape';

export const LAYOUT_SIZE: Record<StageLayout, { w: number; h: number }> = {
  portrait: { w: 1080, h: 1920 },
  landscape: { w: 1920, h: 1080 },
};

export function layoutAspect(layout: StageLayout): number {
  const s = LAYOUT_SIZE[layout];
  return s.w / s.h;
}

export interface Shot {
  pos: Vec3;
  target: Vec3;
  fov: number;
}

export const CAMERA = {
  // deckMarginX：楼层特写横向留白；deckShiftX：横屏为左侧缩略导航让出空间（场景右移）
  portrait: { exteriorFov: 38, cutawayFov: 38, deckFov: 42, followFov: 46, roomPullback: 1.45, deckMarginX: 0.8, deckShiftX: 0 },
  landscape: { exteriorFov: 36, cutawayFov: 36, deckFov: 40, followFov: 42, roomPullback: 1.0, deckMarginX: 2.4, deckShiftX: -1.6 },
  /** 位置/目标/视角阻尼系数（越大越快） */
  damping: 2.6,
  /** 全塔可视范围（含尾焰、散热翼、誓约信标与半条光锥） */
  towerBounds: { minY: -12, maxY: SHIP_HEIGHT + OATH_BEACON_HEIGHT + FX.oathLight.coneLength * 0.5, halfW: 17.5 },
  /** 顶部播报条（XinTicker）占画面高度的比例：外观 / 剖面全景把取景下移，信标落在播报条下方 */
  safeTop: { portrait: 0.07, landscape: 0.09 } as Record<StageLayout, number>,
  near: 0.1,
  far: 1200,
};

/** 跟随机位：角色位置 + 偏移 */
export const FOLLOW_OFFSET: Record<StageLayout, { pos: Vec3; lookUp: number }> = {
  portrait: { pos: [0, 2.6, 13], lookUp: 1.1 },
  landscape: { pos: [0, 2.2, 9.5], lookUp: 1.1 },
};

/**
 * 电梯流程（候梯 / 上梯 / 乘梯 / 出梯）跟随：贴近本层天花的近距俯拍，越过前厅候梯者看进轿厢。
 * 机位高度由层高与楼板厚度推导（层高变化自动适配），前后距离由俯视斜率推导。
 */
export const FOLLOW_ELEVATOR = {
  /** 机位到上一层楼板底面的余量 */
  ceilingGap: 0.15,
  /** 视线终点：乘客头部高度 */
  head: 1.5,
  /** 俯视斜率 tan(俯角) ≈ 33°：需 ≥ 0.636 才能越过同列 A 排候梯者的名牌，且避开 D2「薪」环所在的 0.66–0.79 区间 */
  slope: 0.65,
  /** 横向跟随系数 */
  xFollow: 0.6,
  /** 电梯跟随视角（近距机位：竖屏放宽到约 3 m 横向取景，容纳整个轿厢与前厅） */
  fov: { portrait: 70, landscape: 52 } as Record<StageLayout, number>,
};

/** 电梯跟随机位离本层地板的高度：封锁层（只穿过不停靠）沿用其下一层的值 */
export function followCeilingHeight(deck: DeckId): number {
  let i = DECK_ORDER.indexOf(deck);
  while (isDeckLocked(DECK_ORDER[i]) && i < DECK_ORDER.length - 1) i++;
  return DECKS[DECK_ORDER[i]].height - HULL.slabThickness - FOLLOW_ELEVATOR.ceilingGap;
}

/** 跟随机位（世界坐标）：p 为角色脚底世界坐标；inElevator 时切到近距俯拍 */
export function followShot(p: { x: number; y: number; z: number }, inElevator: boolean, layout: StageLayout): Shot {
  const o = FOLLOW_OFFSET[layout];
  const target: Vec3 = [p.x, p.y + o.lookUp, p.z];
  if (!inElevator) {
    return { pos: [p.x * 0.6 + o.pos[0], p.y + o.pos[1], o.pos[2] + Math.max(p.z, 0)], target, fov: CAMERA[layout].followFov };
  }
  const e = FOLLOW_ELEVATOR;
  const h = followCeilingHeight(deckAtY(p.y + 0.01));
  return { pos: [p.x * e.xFollow, p.y + h, p.z + (h - e.head) / e.slope], target, fov: e.fov[layout] };
}

function fitDistance(halfW: number, halfH: number, fov: number, aspect: number): number {
  const t = Math.tan(((fov / 2) * Math.PI) / 180);
  return Math.max(halfH / t, halfW / (t * aspect));
}

/**
 * 全景取景：塔身（含 pad 余量）映射到 NDC y ∈ [−1, 1 − 2·safeTop]，即顶部播报条之下的区域。
 * 可视半高 Hh 放大 1/(1 − safeTop)，目标点上移 safeTop·Hh（塔身中心落在 NDC y = −safeTop）。
 */
function towerFraming(layout: StageLayout, fov: number, pad: number, k: number): { d: number; ty: number } {
  const b = CAMERA.towerBounds;
  const s = CAMERA.safeTop[layout];
  const cy = (b.minY + b.maxY) / 2;
  const d = fitDistance(b.halfW, ((b.maxY - b.minY) / 2 + pad) / (1 - s), fov, layoutAspect(layout)) * k;
  const hh = d * Math.tan(((fov / 2) * Math.PI) / 180);
  return { d, ty: cy + s * hh };
}

export function exteriorShot(layout: StageLayout): Shot {
  const fov = CAMERA[layout].exteriorFov;
  const { d, ty } = towerFraming(layout, fov, 2, 1.05);
  // 斜侧 3/4 视角，可见 +X 侧墓园破口
  const dir: Vec3 = [0.5, 0.16, 0.85];
  const n = Math.hypot(...dir);
  return { pos: [(dir[0] / n) * d, ty + (dir[1] / n) * d, (dir[2] / n) * d], target: [0, ty, 0], fov };
}

export function cutawayShot(layout: StageLayout): Shot {
  const fov = CAMERA[layout].cutawayFov;
  const { d, ty } = towerFraming(layout, fov, 1, 1);
  return { pos: [0, ty + 2, d], target: [0, ty, 0], fov };
}

export function deckShot(deck: DeckId, layout: StageLayout): Shot {
  const c = CAMERA[layout];
  const fov = c.deckFov;
  const h = DECKS[deck].height;
  const y0 = deckFloorY(deck);
  const d = fitDistance(ROOM_EXTENT.x + c.deckMarginX, h / 2 + 0.6, fov, layoutAspect(layout)) + ROOM_EXTENT.z;
  // 机位略高于层中线，近乎平视，避免大片楼板占画面
  return { pos: [c.deckShiftX, y0 + h * 0.5 + 0.3, d], target: [c.deckShiftX, y0 + h * 0.45, 0], fov };
}

/** 舱室机位（世界坐标）；竖屏按 roomPullback 沿视线拉远 */
export function roomShot(roomId: RoomId, camIndex: number, layout: StageLayout): Shot {
  const r = ROOMS[roomId];
  const cam = r.cams[camIndex] ?? r.cams[0];
  const y0 = deckFloorY(r.deck);
  const k = CAMERA[layout].roomPullback;
  const t = cam.target;
  const p: Vec3 = [t[0] + (cam.pos[0] - t[0]) * k, t[1] + (cam.pos[1] - t[1]) * k, t[2] + (cam.pos[2] - t[2]) * k];
  return { pos: [p[0], p[1] + y0, p[2]], target: [t[0], t[1] + y0, t[2]], fov: cam.fov };
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

/** 舱室机位编号：同层按舱室顺序连续编号，从 01 开始（00 为楼层特写） */
export function roomCamId(roomId: RoomId, camIndex: number): string {
  const r = ROOMS[roomId];
  let offset = 0;
  for (const rid of DECKS[r.deck].rooms) {
    if (rid === roomId) break;
    offset += ROOMS[rid].cams.length;
  }
  return `CAM-${r.deck}-${pad2(offset + camIndex + 1)}`;
}

export function deckCamId(deck: DeckId): string {
  return `CAM-${deck}-00`;
}

/* ---------------- 光源（总数 ≤ 8，其余一律自发光 + Bloom） ---------------- */

export const MAX_LIGHTS = 8;

export interface LightDef {
  id: string;
  type: 'ambient' | 'hemisphere' | 'directional' | 'point';
  color: string;
  groundColor?: string;
  intensity: number;
  /** point 光相对 deck 地板；directional 为世界坐标 */
  pos?: Vec3;
  deck?: DeckId;
  distance?: number;
  decay?: number;
}

export const LIGHTS: LightDef[] = [
  { id: 'ambient', type: 'ambient', color: '#8a9ab8', intensity: 0.55 },
  { id: 'hemi', type: 'hemisphere', color: '#b8c8ff', groundColor: '#1a1410', intensity: 0.7 },
  { id: 'star', type: 'directional', color: '#fff1dc', intensity: 2.2, pos: [60, 80, 50] },
  { id: 'bridge', type: 'point', color: '#9FD8FF', intensity: 40, deck: 'D2', pos: [0, 3.6, 1.5], distance: 16, decay: 1.6 },
  { id: 'hydro', type: 'point', color: '#c8ff9a', intensity: 45, deck: 'D3', pos: [0, 5.0, 1.0], distance: 16, decay: 1.6 },
  { id: 'living', type: 'point', color: '#FFB86B', intensity: 60, deck: 'D5', pos: [0, 2.6, 2.5], distance: 20, decay: 1.5 },
  { id: 'core', type: 'point', color: '#FF9A4D', intensity: 45, deck: 'D10', pos: [0, 3.0, 0], distance: 18, decay: 1.5 },
  { id: 'engine', type: 'point', color: '#FF8A3D', intensity: 30, deck: 'D9', pos: [4.5, 3.4, 0.5], distance: 12, decay: 1.6 },
];

/* 动效参数（FX）见 fx.config.ts */

/* ---------------- 家具布局校验 ---------------- */

/** 家具包围盒向内收缩量（容差） */
const FURN_SHRINK = 0.05;
/** 锚点 → 门线竖直通道半宽 */
const PATH_HALF = 0.3;
/** 门线通道半宽（= 胶囊半径） */
const CORRIDOR_HALF = 0.35;
/** 候梯位占位半径（= 胶囊半径） */
const SLOT_R = 0.35;
/** 允许伸出舱室前沿、落在前厅的家具及其 z 上限 */
const FOREDECK_Z_MAX: Record<string, number> = { captain_seat: 5.7 };

interface Rect {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

function furnRect(f: FurnDef, shrink: number): Rect {
  const hx = f.size[0] / 2 - shrink;
  const hz = f.size[2] / 2 - shrink;
  return { x0: f.pos[0] - hx, x1: f.pos[0] + hx, z0: f.pos[2] - hz, z1: f.pos[2] + hz };
}

function rectsOverlap(a: Rect, b: Rect): boolean {
  return a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0;
}

function circleHitsRect(cx: number, cz: number, r: number, b: Rect): boolean {
  const nx = Math.min(Math.max(cx, b.x0), b.x1);
  const nz = Math.min(Math.max(cz, b.z0), b.z1);
  return Math.hypot(cx - nx, cz - nz) < r;
}

/**
 * 家具 / 锚点 / 候梯位碰撞校验（俯视 xz 平面，坐标相对本层地板）：
 * 1. 锚点中心不在 solid 家具内；2. 锚点到门线的竖直通道（半宽 0.3）不穿 solid 家具；
 * 3. 门线通道（DOOR_Z ± 0.35，横贯整层）不碰 solid 家具；4. 非封锁层候梯位（半径 0.35）不碰任何家具；
 * 5. 家具在所属舱室 bounds 内（FOREDECK_Z_MAX 中的家具允许伸到前厅）。
 */
export function checkLayout(rooms: Record<RoomId, RoomDef>, furniture: Partial<Record<RoomId, FurnDef[]>>, waitSlots: Vec3[]): string[] {
  const errs: string[] = [];
  const decks = new Map<DeckId, { rooms: RoomDef[]; furn: { room: RoomId; f: FurnDef }[]; sealed: boolean }>();
  for (const r of Object.values(rooms)) {
    const e = decks.get(r.deck) ?? { rooms: [], furn: [], sealed: false };
    e.rooms.push(r);
    e.sealed = e.sealed || r.sealed;
    const ids = new Set<string>();
    for (const f of furniture[r.id] ?? []) {
      if (ids.has(f.id)) errs.push(`${r.id}/${f.id}: 家具 id 重复`);
      ids.add(f.id);
      e.furn.push({ room: r.id, f });
    }
    decks.set(r.deck, e);
  }
  for (const [deck, d] of decks) {
    const solid = d.furn.filter((x) => x.f.solid !== false).map((x) => ({ name: `${x.room}/${x.f.id}`, rect: furnRect(x.f, FURN_SHRINK) }));
    for (const r of d.rooms) {
      for (const a of r.anchors) {
        const [ax, , az] = a.pos;
        const path: Rect = { x0: ax - PATH_HALF, x1: ax + PATH_HALF, z0: Math.min(az, DOOR_Z), z1: Math.max(az, DOOR_Z) };
        for (const s of solid) {
          if (ax > s.rect.x0 && ax < s.rect.x1 && az > s.rect.z0 && az < s.rect.z1) errs.push(`${a.id}: 锚点位于家具 ${s.name} 内`);
          else if (rectsOverlap(path, s.rect)) errs.push(`${a.id}: 到门线的通道被家具 ${s.name} 阻挡`);
        }
      }
    }
    if (!d.sealed) {
      const corridor: Rect = { x0: -ROOM_EXTENT.x, x1: ROOM_EXTENT.x, z0: DOOR_Z - CORRIDOR_HALF, z1: DOOR_Z + CORRIDOR_HALF };
      for (const s of solid) if (rectsOverlap(corridor, s.rect)) errs.push(`${deck}: 家具 ${s.name} 挡住门线通道`);
      waitSlots.forEach((w, i) => {
        for (const x of d.furn) {
          if (circleHitsRect(w[0], w[2], SLOT_R, furnRect(x.f, FURN_SHRINK))) errs.push(`${deck}: 候梯位 ${i} 碰到家具 ${x.room}/${x.f.id}`);
        }
      });
    }
    for (const x of d.furn) {
      const b = rooms[x.room].bounds;
      const rc = furnRect(x.f, 0);
      const zMax = Math.max(b.max[2], FOREDECK_Z_MAX[x.f.id] ?? -Infinity);
      if (rc.x0 < b.min[0] - EPS || rc.x1 > b.max[0] + EPS || rc.z0 < b.min[2] - EPS || rc.z1 > zMax + EPS) {
        errs.push(`${x.room}/${x.f.id}: 家具超出舱室范围`);
      }
    }
  }
  return errs;
}

/* ---------------- 配置校验 ---------------- */

const EPS = 1e-6;

/** 返回错误列表；空数组表示配置合法 */
export function validateShipConfig(): string[] {
  const errs: string[] = [];
  const seen = new Set<string>();
  const margin = 0.35;
  for (const id of ROOM_IDS) {
    const r = ROOMS[id];
    if (r.id !== id) errs.push(`${id}: id 不一致`);
    if (!DECKS[r.deck].rooms.includes(id)) errs.push(`${id}: 未登记在 ${r.deck}.rooms`);
    if (r.cams.length < 1) errs.push(`${id}: 缺少机位`);
    if (!r.sealed && r.anchors.length < 2) errs.push(`${id}: 锚点少于 2 个`);
    for (const a of r.anchors) {
      if (seen.has(a.id)) errs.push(`锚点 id 重复: ${a.id}`);
      seen.add(a.id);
      const [x, , z] = a.pos;
      const { min, max } = r.bounds;
      if (x < min[0] + margin - EPS || x > max[0] - margin + EPS || z < min[2] + margin - EPS || z > max[2] - margin + EPS) {
        errs.push(`${a.id}: 超出舱室 ${id} 范围`);
      }
      // 门线曼哈顿寻路前提：锚点要么在电梯井两侧（|x| ≥ 井半宽 + 0.5），要么在井前方
      if (Math.abs(x) < SHAFT.halfX + 0.5 - EPS && z < SHAFT.halfZ + 0.5 - EPS) {
        errs.push(`${a.id}: 位于电梯井区域，无法走到门线`);
      }
      if (r.side !== 'full' && Math.abs(x) < SHAFT.halfX + 0.5 - EPS) {
        errs.push(`${a.id}: 分舱层锚点离隔墙过近`);
      }
    }
  }
  for (const d of DECK_ORDER) {
    for (const rid of DECKS[d].rooms) if (!ROOMS[rid] || ROOMS[rid].deck !== d) errs.push(`${d}: 舱室 ${rid} 不属于本层`);
  }
  if (LIGHTS.length > MAX_LIGHTS) errs.push(`光源数量 ${LIGHTS.length} 超过 ${MAX_LIGHTS}`);
  if (DOOR_Z <= SHAFT.halfZ || DOOR_Z >= ROOM_EXTENT.z) errs.push('DOOR_Z 必须位于电梯井前沿与舱室前沿之间');
  for (const id of Object.keys(FURNITURE) as RoomId[]) if (ROOMS[id].sealed) errs.push(`${id}: 封锁舱室不登记家具`);
  errs.push(...checkLayout(ROOMS, FURNITURE, WAIT_SLOTS));
  return errs;
}
