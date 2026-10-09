/* ============================================================
   《红船·星泊》船员静态配置（6 人；船长席空置，不建角色）
   ============================================================ */
import { CABINS, CAPSULE, type CrewId, type RoomId } from './ship.config';

export type { CrewId } from './ship.config';

export interface CrewDef {
  id: CrewId;
  name: string;
  short?: string;
  role: string;
  color: string;
  /** 主场舱室 */
  homeRooms: RoomId[];
}

export const CREW: CrewDef[] = [
  { id: 'zhou_shenxing', name: '周慎行', short: '老周', role: '总运维工程师', color: '#F0B429', homeRooms: ['engine_control', 'workshop', 'core'] },
  { id: 'lin_zhiwan', name: '林知晚', role: '首席医疗官', color: '#5EEAD4', homeRooms: ['medbay', 'counsel'] },
  { id: 'su_yan', name: '苏砚', role: '导航官', color: '#A78BFA', homeRooms: ['nav', 'bridge', 'dome'] },
  { id: 'a_li', name: '阿荔', role: '生态官', color: '#A3E635', homeRooms: ['hydro'] },
  { id: 'chen_mo', name: '陈默', role: '后勤官', color: '#94A3B8', homeRooms: ['logistics'] },
  { id: 'lu_ye', name: '陆野', role: '安保官', color: '#7DD3FC', homeRooms: ['security', 'armory'] },
];

export const CREW_BY_ID: Record<CrewId, CrewDef> = Object.fromEntries(CREW.map((c) => [c.id, c])) as Record<CrewId, CrewDef>;

/** 公共舱室 */
export const PUBLIC_ROOMS: RoomId[] = ['mess', 'hydro', 'dome', 'galley', 'washroom'];

/** 船员 → 自己的居住舱 */
export const CABIN_OF: Record<CrewId, RoomId> = Object.fromEntries(CABINS.map((c) => [c.who, c.id])) as Record<CrewId, RoomId>;

/** 出生点：各自居住舱的床位锚点 cabin_<x>_bed */
export const CREW_SPAWN: Record<CrewId, { room: RoomId; anchor: string }> = Object.fromEntries(
  CABINS.map((c) => [c.who, { room: c.id, anchor: `cabin_${c.short}_bed` }]),
) as Record<CrewId, { room: RoomId; anchor: string }>;

export const CREW_BODY = {
  /** 胶囊半径 / 柱段长度（总高 = length + 2·radius），与 ship.config 的 CAPSULE 一致 */
  radius: CAPSULE.radius,
  length: CAPSULE.length,
  /** 行走速度 m/s */
  walkSpeed: 1.6,
  /**
   * 到达锚点后的驻留时间区间 s。单轿厢每停一站约 9 s（行程 4 s + 开关门 / 上下客 / 停留），
   * [20, 45] 时 seed 1 / 3 候梯 p90 为 22.6 / 20.5 s，调到 [40, 75] 后 5 个种子 p90 ≤ 16.5 s（FEAT-001 findings）
   */
  dwell: [40, 75] as [number, number],
  /** 开场首次出发前的驻留区间 s（让直播一开始就有人走动） */
  firstDwell: [1, 6] as [number, number],
  /** 选目标时三个池的抽取权重：主场 / 公共舱 / 自己的居住舱 */
  pools: { home: 0.5, public: 0.3, cabin: 0.2 },
  /** 近层偏好：候选舱室权重 = 1 / (1 + nearBias · 相隔甲板数)，0 为均匀；减轻电梯负载 */
  nearBias: 0.6,
};
