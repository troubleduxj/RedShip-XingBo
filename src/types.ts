/* ============================================================
   RED SHIP AI LIVE 2.0 · 领域类型
   这些类型同时约束 Mock 数据与未来的 FastAPI 后端契约
   （GET /api/world · GET /api/story · GET /api/crew · WS /ws/live）
   ============================================================ */

/* ---------- 房间 / 机位 ---------- */

/** 2.0 原型页 2.5D 视口专用（Live / Monitor / Director / Dev 页与 Mock 引擎的 5 个旧房间） */
export type LegacyRoomId =
  | 'bridge'   // 舰桥
  | 'habitat'  // 居住舱
  | 'mess'     // 餐厅
  | 'reactor'  // 反应堆舱
  | 'medbay';  // 医疗舱

/** 《红船·星泊》舱室 id（P5 P20：统一为 3D 舞台 ship.config 的定义，与后端 params.yaml world.room_ids 一致） */
export type { RoomId } from '@/ship3d/ship.config';

export interface Room {
  id: LegacyRoomId;
  zh: string;
  en: string;
  camId: string;
}

/* ---------- 角色 ---------- */

/** 大五人格 OCEAN（0-100 展示制） */
export interface Ocean {
  O: number; // Openness
  C: number; // Conscientiousness
  E: number; // Extraversion
  A: number; // Agreeableness
  N: number; // Neuroticism
}

export interface OceanSnapshot {
  day: number;
  ocean: Ocean;
}

export interface Emotion {
  /** 英文情绪标签（纪录片字幕风格） */
  label: string;
  /** 价 -100..100 */
  valence: number;
  /** 唤醒 0..100 */
  energy: number;
}

export interface Memory {
  /** 船内天数 */
  day: number;
  text: string;
  /** 重要性 1-3 */
  importance: 1 | 2 | 3;
  tags: string[];
}

export type ActivityState = 'walking' | 'working' | 'talking' | 'observing';

export interface Character {
  id: string;
  name: string;
  role: string;
  color: string;
  room: LegacyRoomId;
  /** 视口舞台横向位置（0-100） */
  x: number;
  /** 视口舞台纵深（0=远墙 100=镜头前） */
  z: number;
  activity: string;
  activityState: ActivityState;
  /** 压力 0-100（阈值 60 高压 / 70 危险 / 85 高风险） */
  stress: number;
  emotion: Emotion;
  /** 出厂人格 + 成长轨迹（Personality Growth） */
  ocean: Ocean;
  oceanHistory: OceanSnapshot[];
  /** 近期情绪价历史（Emotional History） */
  emotionHistory: number[];
  /** 内心独白（Inner Thought） */
  thought: string;
  /** 隐藏动机（Hidden Motivation） */
  hiddenMotivation: string;
  memories: Memory[];
  /** 正在说/想的内容（引擎写入，带过期时间） */
  speaking?: {
    text: string;
    /** 内心独白（true=纪录片低语气泡）或台词 */
    inner: boolean;
    duration: number;
    at: number;
  };
}

/* ---------- 多维关系 ---------- */

/**
 * 关系五维（World Monitor 关系图升级）：
 * trust 信任 · respect 尊重 · tension 紧张 · resentment 怨恨 · memoryBond 记忆纽带
 * unresolved —— 未解决事件标记（黄色虚线）
 */
export interface Relation {
  a: string;
  b: string;
  trust: number;
  respect: number;
  tension: number;
  resentment: number;
  memoryBond: number;
  unresolved?: string;
}

/* ---------- 世界 ---------- */

export type WeatherId = 'calm' | 'radiation' | 'dust' | 'turbulence';

export interface Weather {
  id: WeatherId;
  label: string;
  en: string;
  intensity: number;
  note: string;
}

export interface Resource {
  id: string;
  label: string;
  en: string;
  value: number;
  delta: number;
  unit: string;
}

export interface ShipMetrics {
  hull: number;        // Hull Integrity
  oxygen: number;      // Oxygen
  fuel: number;        // Fuel
  reactor: number;     // Reactor
  environment: number; // Environment（居住环境指数）
  power: number;
}

export interface ShipMeta {
  name: string;
  code: string;
  origin: string;
  destination: string;
  crewCount: number;
  lyRemaining: number;
  lyTotal: number;
}

/* ---------- 事件 / 剧情 / 导演 ---------- */

export type EventCategory = 'story' | 'social' | 'system' | 'env';
export type Severity = 1 | 2 | 3 | 4;

export interface SimEvent {
  id: string;
  tick: number;
  day: number;
  clock: string;
  category: EventCategory;
  severity: Severity;
  title: string;
  desc: string;
}

/** 事件队列（Developer Mode · Event Queue） */
export interface QueuedEvent {
  id: string;
  eventId: string;
  trigger: string;
  /** 预计剩余 tick 数 */
  etaTicks: number;
  severity: Severity;
}

export interface StoryBeat {
  text: string;
  done: boolean;
  predicted?: boolean;
}

export interface Storyline {
  id: string;
  title: string;
  drama: number;
  status: string;
  summary: string;
  beats: StoryBeat[];
  characterIds: string[];
}

export interface ShotRecommendation {
  id: string;
  camId: string;
  room: LegacyRoomId;
  targets: string[];
  reason: string;
  score: number;
}

export interface NarrativeRecommendation {
  id: string;
  title: string;
  desc: string;
  risk: 'low' | 'mid' | 'high';
  storylineId: string;
}

/** AI 导演当前聚焦 */
export interface DirectorFocus {
  characterId: string;
  roomId: LegacyRoomId;
  reason: string;
  dramaScore: number;
  recommendedCam: string;
  narrativeSummary: string;
}

export interface DirectorSnapshot {
  focus: DirectorFocus;
  dramaScore: number;
  dramaHistory: number[];
  storylines: Storyline[];
  shots: ShotRecommendation[];
  narratives: NarrativeRecommendation[];
}

/* ---------- Agent 决策日志（Developer Mode） ---------- */

export interface DecisionFactor {
  kind: 'personality' | 'memory' | 'relation' | 'emotion';
  text: string;
}

export interface AgentDecision {
  id: string;
  tick: number;
  day: number;
  clock: string;
  eventId: string;
  agentId: string;
  chosen: string;
  alternatives: string[];
  reasons: DecisionFactor[];
}

/* ---------- 弹幕 / 影响力 ---------- */

export interface DanmakuMessage {
  id: string;
  user: string;
  text: string;
  color?: string;
  self?: boolean;
  at: number;
}

/** 观察者集体影响力（Collective Influence） */
export interface ObserverInfluence {
  /** 每位角色的支持票数 */
  supports: Record<string, number>;
  /** 船员士气 0-100 */
  morale: number;
  /** 社交氛围 0-100（50 = 中性） */
  atmosphere: number;
  /** 参与观察者数 */
  participants: number;
}

/* ---------- 对话字幕 ---------- */

export interface TranscriptEntry {
  id: string;
  tick: number;
  clock: string;
  characterId: string;
  characterName: string;
  text: string;
  inner?: boolean;
}

/* ---------- 世界总状态 ---------- */

export interface WorldState {
  tick: number;
  shipDate: string;
  shipClock: string;
  day: number;
  meta: ShipMeta;
  ship: ShipMetrics;
  weather: Weather;
  resources: Resource[];
  characters: Character[];
  relations: Relation[];
  events: SimEvent[];
  eventQueue: QueuedEvent[];
  decisions: AgentDecision[];
  viewers: number;
  dramaScore: number;
  dramaHistory: number[];
  /** 摄像机模式：AUTO = AI 导演自动运镜 */
  camMode: 'auto' | 'manual';
  activeCam: string;
  activeRoom: LegacyRoomId;
  /** AI 导演聚焦角色 */
  focusCharacterId: string;
  influence: ObserverInfluence;
  transcript: TranscriptEntry[];
}

/** 数据来源：真实后端 or 本地 Mock 引擎 */
export type FeedSource = 'live' | 'mock';

/* ---------- WebSocket /ws/live 消息协议 ---------- */

export type LiveMessage =
  | { type: 'snapshot'; payload: WorldState }
  | { type: 'tick'; payload: WorldState }
  | { type: 'dialogue'; payload: { entry: TranscriptEntry; speaking: { characterId: string; text: string; inner: boolean; duration: number; at: number } } }
  | { type: 'event'; payload: SimEvent }
  | { type: 'danmaku'; payload: DanmakuMessage }
  | { type: 'decision'; payload: AgentDecision }
  | { type: 'story'; payload: DirectorSnapshot };
