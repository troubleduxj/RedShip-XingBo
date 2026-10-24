/* ============================================================
   《红船·星泊》船员静态配置（6 人；船长席空置，不建角色）

   双轨命名（阶段 C）：
   - 本文件 / ship.config CrewId 为 Canonical 轨（拼音）：zhou_shenxing …
   - 英文 Mock 轨（kai / zhao / …）仅用于旧四页原型壳 src/data/mock.ts
   - 勿把 Mock id 写入本配置或 WS 协议；详见根 README「双轨命名」
   ============================================================ */
import { CABINS, CAPSULE, type AnchorKind, type CrewId, type RoomId } from './ship.config';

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

/** 位置意图（与后端 params.yaml world.activity_intents / ws 协议 intent 枚举一致） */
export type CrewIntent = 'work' | 'rest' | 'meal' | 'sleep' | 'duty' | 'event';

/**
 * 调度器「后端目标」模式（P5 plan §6.2）：意图 → 锚点偏好（先到先选，最后才用其它类型的空锚点）、
 * 舱室溢出表（目标舱没有空锚点时改去的舱）。放在 ship3d 内，src/live/live.config.ts 只做 re-export。
 */
export const CREW_DIRECTIVE = {
  anchorPrefs: {
    sleep: ['bed'],
    meal: ['seat', 'stand'],
    work: ['console', 'stand', 'seat'],
    duty: ['console', 'stand', 'seat'],
    rest: ['seat', 'stand'],
    event: ['stand', 'console', 'seat'],
  } as Record<CrewIntent, AnchorKind[]>,
  overflow: { mess: 'galley', medbay: 'counsel' } as Partial<Record<RoomId, RoomId>>,
  /** 目标舱及溢出舱都没有空锚点时，原地再等多少 s 重试 */
  retry: 2,
};

/** 名牌压力档位（与后端一致） */
export type StressTier = 'calm' | 'elevated' | 'high' | 'critical';

/**
 * 角色动作 / 名牌压力环参数（P4 FEAT-003，p4-plan §4.2–4.3；状态机见 scene/crew/actionMachine.ts）
 */
export const CREW_ANIM = {
  /** 交叉淡化时长 s：基础动作切换按「来源 / 目标」取（fromSleep > toSleep > toSit > toWalk > default）；token 淡入淡出；交谈叠加 */
  fade: { default: 0.3, toWalk: 0.2, toSit: 0.5, toSleep: 0.8, fromSleep: 0.6, tokenIn: 0.25, tokenOut: 0.25, talk: 0.3 },
  /** 行走中转身：指数趋近速率 1/s（按最短角差） */
  turnRate: 8,
  /** 到达 console / stand 锚点后转向 anchorPose.yaw 的时长 s（≈ 98% 收敛） */
  faceAnchorTime: 0.5,
  /** 离锚点 < anchorEps m 才算「在锚点上」 */
  anchorEps: 0.05,
  /** 信物请求在 walk / sit / sleep 时挂起的上限 s，超时丢弃 */
  tokenMaxWait: 30,
  /** 信物请求排队上限（连点按钮） */
  tokenQueueMax: 3,
  /** 蒙皮更新频率 Hz：本舱舱室镜头 / 跟随 = close，全景 / 本层楼层 = wide，其余 = far；外观模式 0 */
  lod: { close: 60, wide: 20, far: 5 },
  /** 实测移动速度的平滑速率 1/s（walk timeScale 用） */
  speedSmooth: 12,
  /** 居住舱床面高度（CabinProps：床垫顶 0.54、毯子顶 0.575）；与 crewRig.gen 的 bedH 对齐 */
  bedSurfaceH: 0.56,
  /** 名牌：挂在 head 骨之上 headGap m（随坐 / 卧自动下降）；压力环直径 / 线宽 px；DOM 刷新频率 Hz */
  tag: { headGap: 0.5, ringPx: 18, ringStroke: 2.5, hz: 4 },
  /** mock 压力基线（P5 接后端快照前的演示值） */
  stressMock: { zhou_shenxing: 55, lin_zhiwan: 35, su_yan: 48, a_li: 30, chen_mo: 25, lu_ye: 62 } as Record<CrewId, number>,
  /** mock 漂移：±amp 的慢正弦，周期在 period 区间内按船员序号错开 s */
  stressDrift: { amp: 12, period: [40, 70] as [number, number] },
  /** 档位下界（左闭右开），与 backend/redship_engine/data/params.yaml 的 stress.bands 一致 */
  stressBands: { calm: 0, elevated: 30, high: 60, critical: 80 } as Record<StressTier, number>,
  stressColors: { calm: '#4ADE80', elevated: '#FACC15', high: '#FB923C', critical: '#EF4444' } as Record<StressTier, string>,
  stressZh: { calm: '平稳', elevated: '偏高', high: '高压', critical: '临界' } as Record<StressTier, string>,
};
