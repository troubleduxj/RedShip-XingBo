/* ============================================================
   redship.stage 协议 v1（P5 plan §4 / D8）：手写 TS 类型 + 手写守卫（不加 ajv）。
   权威 schema：backend/redship_engine/schemas/ws_protocol_schema.json；
   本目录的 ws_protocol.schema.json 是它的逐字节副本（protocolParity.test 对照）。
   ENUMS / PATTERNS / MESSAGE_FIELDS 与 schema 的 $defs 同名，测试逐项比对；
   守卫规则：type、v、字段类型、枚举、长度上限（按码点计）、数组上限，多余字段一律拒绝。
   ============================================================ */
import type { LiveStore } from './liveStore';
import type { StageClient } from './stageClient';

export const PROTOCOL = 'redship.stage';
export const PROTOCOL_VERSION = 1;

/** schema $defs 里的枚举（键名 = $defs 名） */
export const ENUMS = {
  crew_id: ['zhou_shenxing', 'lin_zhiwan', 'su_yan', 'a_li', 'chen_mo', 'lu_ye'],
  room_id: [
    'engine_control', 'workshop', 'hydro', 'security', 'armory', 'dome', 'nav', 'bridge',
    'core', 'logistics', 'medbay', 'counsel', 'galley', 'mess',
    'cabin_zhou', 'cabin_lu', 'cabin_lin', 'washroom', 'cabin_ali', 'cabin_su', 'cabin_chen',
    'escape_bay', 'vault',
  ],
  intent: ['work', 'rest', 'meal', 'sleep', 'duty', 'event'],
  stress_tier: ['calm', 'elevated', 'high', 'critical'],
  option_id: ['A', 'B', 'C', 'D'],
  phase_name: ['idle', 'preview', 'voting', 'buffer', 'resolving', 'result'],
  decision_source: ['vote', 'auto_agent_fallback', 'auto_agent'],
  role: ['stage', 'debug'],
  director_cmd: ['auto', 'focus_room', 'follow', 'cutaway', 'deck'],
  deck: ['A', 'B', 'C', 'V'],
} as const;

/** schema $defs 里的字符串模式（键名 = $defs 名） */
export const PATTERNS = {
  event_id: '^[A-Z][A-Z0-9_]{0,47}$',
  user_id: '^[A-Za-z0-9_.:-]{1,64}$',
} as const;

const RE_EVENT_ID = new RegExp(PATTERNS.event_id);
const RE_ID = new RegExp(PATTERNS.user_id);
const RE_TIME = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
const RE_REASON = /^(schedule|duty|stress|event|fallback:[a-z_]{1,32})$/;
const RE_HASH = /^[0-9a-f]{64}$/;

/* ---------------- 类型 ---------------- */

export type CrewIdP = (typeof ENUMS.crew_id)[number];
export type RoomIdP = (typeof ENUMS.room_id)[number];
export type Intent = (typeof ENUMS.intent)[number];
export type StressTier = (typeof ENUMS.stress_tier)[number];
export type OptionId = (typeof ENUMS.option_id)[number];
export type PhaseName = (typeof ENUMS.phase_name)[number];
export type VoteSource = (typeof ENUMS.decision_source)[number];
export type StageRole = (typeof ENUMS.role)[number];
export type DirectorCmd = (typeof ENUMS.director_cmd)[number];
export type DeckP = (typeof ENUMS.deck)[number];

export interface ShipTime {
  day: number;
  time: string;
}

export interface CrewState {
  id: CrewIdP;
  name: string;
  short: string;
  stress: number;
  tier: StressTier;
  room: RoomIdP;
  intent: Intent;
  /** schedule | duty | stress | event | fallback:<原舱> */
  reason: string;
  token: { triggered: boolean; edge: boolean };
}

export interface Affinity {
  pairs: { source: CrewIdP; target: CrewIdP; value: number }[];
  changes: { source: CrewIdP; target: CrewIdP; delta: number }[];
}

export interface EventInfo {
  event_id: string;
  kind: 'major' | 'micro';
  title: string;
  location: RoomIdP;
  location_label: string;
  actors: CrewIdP[];
}

export interface VoteOption {
  option_id: OptionId;
  text: string;
  enabled: boolean;
  reason?: string;
}

export type Counts = Partial<Record<OptionId, number>>;

export interface BreakdownEntry {
  votes: number;
  share: number;
  pref: number;
  fused: number;
}

export interface Breakdown {
  rule: 'weighted' | 'majority' | 'none';
  weights: { poll: number; preset: number };
  valid: number;
  min_valid: number;
  per_option: Partial<Record<OptionId, BreakdownEntry>>;
}

export interface ResultBody {
  source: VoteSource;
  chosen_option: OptionId;
  chosen_text: string;
  counts: Counts;
  valid: number;
  min_valid: number;
  breakdown: Breakdown;
}

export interface XinBody {
  kind: 'system' | 'preview' | 'result' | 'alert';
  text: string;
  stream_id?: string;
  final: boolean;
}

export interface DialogueBody {
  line_id: string;
  speaker: CrewIdP;
  line: string;
  room: RoomIdP;
  stress_tier: StressTier;
  token_edge: boolean;
  event_id: string | null;
  intent: Intent;
  source: 'llm' | 'template';
  duration_ms: number;
}

export interface DirectorBody {
  cmd: DirectorCmd;
  room?: RoomIdP;
  cam_index?: number;
  crew?: CrewIdP;
  deck?: DeckP;
}

export interface SnapshotEvent {
  event: EventInfo;
  narration: { broadcast: string; narration: string; final: boolean };
  options: VoteOption[];
  tally: { counts: Counts; valid: number };
  result: ResultBody | null;
}

export interface SnapshotConfig {
  tick_seconds: number;
  time_scale: number;
  vote: { preview_s: number; window_s: number; buffer_s: number; min_valid: number; fusion: 'weighted' | 'majority' };
}

interface Envelope<T extends string> {
  type: T;
  v: 1;
  seq: number;
  ts: number;
}

export interface HelloAckMsg extends Envelope<'hello_ack'> {
  protocol: typeof PROTOCOL;
  server_version: string;
  client_id: string;
  role: StageRole;
  auth: 'token' | 'none';
  controls: boolean;
}
export interface SnapshotMsg extends Envelope<'snapshot'> {
  round: number;
  ship_time: ShipTime;
  phase: { name: PhaseName; remaining_ms: number; paused: boolean };
  crew: CrewState[];
  affinity: Affinity;
  event: SnapshotEvent | null;
  recent_xin: XinBody[];
  recent_dialogue: DialogueBody[];
  config: SnapshotConfig;
  state_hash?: string;
}
export interface RoundMsg extends Envelope<'round'> {
  round: number;
  ship_time: ShipTime;
  crew: CrewState[];
  affinity: Affinity;
  decision: { event_id: string; chosen_option: OptionId; source: VoteSource } | null;
}
export interface EventPreviewMsg extends Envelope<'event_preview'> {
  round: number;
  event: EventInfo;
  preview_ms: number;
}
export interface NarrationDeltaMsg extends Envelope<'narration_delta'> {
  event_id: string;
  attempt: number;
  field: 'broadcast' | 'narration';
  text: string;
  reset?: boolean;
}
export interface NarrationFinalMsg extends Envelope<'narration_final'> {
  event_id: string;
  broadcast: string;
  narration: string;
  fallback: boolean;
  replace: boolean;
}
export interface VoteOpenMsg extends Envelope<'vote_open'> {
  event_id: string;
  options: VoteOption[];
  window_ms: number;
  buffer_ms: number;
}
export interface VoteTallyMsg extends Envelope<'vote_tally'> {
  event_id: string;
  phase: 'voting' | 'buffer';
  counts: Counts;
  valid: number;
  remaining_ms: number;
}
export interface VoteResultMsg extends Envelope<'vote_result'>, ResultBody {
  event_id: string;
}
export interface XinMsg extends Envelope<'xin'>, XinBody {}
export interface DialogueMsg extends Envelope<'dialogue'>, DialogueBody {}
export interface DirectorMsg extends Envelope<'director'>, DirectorBody {
  hold_ms: number;
}
export interface ControlStateMsg extends Envelope<'control_state'> {
  paused: boolean;
  phase: PhaseName;
}
export interface VoteAckMsg extends Envelope<'vote_ack'> {
  event_id: string;
  user_id: string;
  accepted: boolean;
  reason?: 'duplicate' | 'closed' | 'unknown_event' | 'invalid_option' | 'invalid_user';
}
export interface ErrorMsg extends Envelope<'error'> {
  code: 'bad_message' | 'too_large' | 'rate_limited' | 'unauthorized' | 'unsupported_version' | 'forbidden' | 'server_busy';
  detail: string;
}
export type PongMsg = Envelope<'pong'>;

export type ServerMessage =
  | HelloAckMsg | SnapshotMsg | RoundMsg | EventPreviewMsg | NarrationDeltaMsg | NarrationFinalMsg
  | VoteOpenMsg | VoteTallyMsg | VoteResultMsg | XinMsg | DialogueMsg | DirectorMsg | ControlStateMsg
  | VoteAckMsg | ErrorMsg | PongMsg;
export type ServerType = ServerMessage['type'];

/** 立绘表情（前端映射，不在线上协议里；定义见 expression.config.ts） */
export type { Expression } from './expression.config';

export interface ClientHello {
  type: 'hello';
  v: 1;
  role: StageRole;
  token?: string;
  client_name?: string;
  last_seq?: number;
}
export interface ClientVote {
  type: 'vote';
  v: 1;
  event_id: string;
  option_id: OptionId;
  user_id: string;
}
export interface ClientDirector extends DirectorBody {
  type: 'director';
  v: 1;
  hold_ms?: number;
}
export interface ClientControl {
  type: 'control';
  v: 1;
  action: 'pause' | 'resume' | 'step';
}
export interface ClientPing {
  type: 'ping';
  v: 1;
}
export type ClientMessage = ClientHello | ClientVote | ClientDirector | ClientControl | ClientPing;
export type ClientType = ClientMessage['type'];

/** 不占 seq 的应答类消息（seq 恒为 0，不能被 seq 去重过滤） */
export const UNSEQUENCED: ReadonlySet<ServerType> = new Set<ServerType>(['hello_ack', 'error', 'pong', 'vote_ack']);

/* ---------------- 守卫组合子 ---------------- */

type V = (x: unknown) => boolean;

function isObj(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}

/** JSON Schema 的 maxLength 按码点计 */
function codePoints(s: string): number {
  let n = 0;
  for (const _ of s) n++;
  return n;
}

function str(o: { min?: number; max?: number; re?: RegExp } = {}): V {
  return (x) => {
    if (typeof x !== 'string') return false;
    const n = codePoints(x);
    if (n < (o.min ?? 0) || (o.max !== undefined && n > o.max)) return false;
    return !o.re || o.re.test(x);
  };
}
const int = (min: number, max = Number.MAX_SAFE_INTEGER): V => (x) => typeof x === 'number' && Number.isInteger(x) && x >= min && x <= max;
const num = (min: number, max: number): V => (x) => typeof x === 'number' && Number.isFinite(x) && x >= min && x <= max;
const bool: V = (x) => typeof x === 'boolean';
const en = (values: readonly unknown[]): V => (x) => values.includes(x);
const konst = (v: unknown): V => (x) => x === v;
const nullable = (f: V): V => (x) => x === null || f(x);
function arr(item: V, o: { min?: number; max: number; unique?: boolean }): V {
  return (x) => {
    if (!Array.isArray(x) || x.length < (o.min ?? 0) || x.length > o.max) return false;
    if (o.unique && new Set(x).size !== x.length) return false;
    return x.every(item);
  };
}

interface Spec {
  required: Record<string, V>;
  optional?: Record<string, V>;
  /** 额外的跨字段规则（director_rules） */
  rule?: (o: Record<string, unknown>) => boolean;
}

function check(spec: Spec, x: unknown): boolean {
  if (!isObj(x)) return false;
  const opt = spec.optional ?? {};
  for (const k of Object.keys(x)) if (!(k in spec.required) && !(k in opt)) return false;
  for (const [k, f] of Object.entries(spec.required)) if (!(k in x) || !f(x[k])) return false;
  for (const [k, f] of Object.entries(opt)) if (k in x && !f(x[k])) return false;
  return spec.rule ? spec.rule(x) : true;
}
const obj = (spec: Spec): V => (x) => check(spec, x);

/* ---------------- $defs ---------------- */

const crewId = en(ENUMS.crew_id);
const roomId = en(ENUMS.room_id);
const intent = en(ENUMS.intent);
const stressTier = en(ENUMS.stress_tier);
const optionId = en(ENUMS.option_id);
const eventId = str({ re: RE_EVENT_ID });
const idStr = str({ re: RE_ID });
const phaseName = en(ENUMS.phase_name);
const decisionSource = en(ENUMS.decision_source);
const role = en(ENUMS.role);
const ms = int(0, 86400000);
const directorCmd = en(ENUMS.director_cmd);
const deck = en(ENUMS.deck);
const camIndex = int(0, 7);
const holdMs = int(0, 600000);
const nonNegInt = int(0);

const shipTime = obj({ required: { day: int(1), time: str({ re: RE_TIME }) } });
const crewState = obj({
  required: {
    id: crewId,
    name: str({ min: 1, max: 16 }),
    short: str({ min: 1, max: 16 }),
    stress: num(0, 100),
    tier: stressTier,
    room: roomId,
    intent,
    reason: str({ re: RE_REASON }),
    token: obj({ required: { triggered: bool, edge: bool } }),
  },
});
const crewList = arr(crewState, { max: 6 });
const affinity = obj({
  required: {
    pairs: arr(obj({ required: { source: crewId, target: crewId, value: num(0, 100) } }), { max: 30 }),
    changes: arr(obj({ required: { source: crewId, target: crewId, delta: num(-100, 100) } }), { max: 60 }),
  },
});
const eventInfo = obj({
  required: {
    event_id: eventId,
    kind: en(['major', 'micro']),
    title: str({ min: 1, max: 32 }),
    location: roomId,
    location_label: str({ min: 1, max: 32 }),
    actors: arr(crewId, { min: 1, max: 6, unique: true }),
  },
});
const voteOption = obj({
  required: { option_id: optionId, text: str({ min: 1, max: 60 }), enabled: bool },
  optional: { reason: str({ max: 200 }) },
});
const optionKeys = (f: V): Record<string, V> => Object.fromEntries(ENUMS.option_id.map((k) => [k, f]));
const counts = obj({ required: {}, optional: optionKeys(nonNegInt) });
const breakdownEntry = obj({ required: { votes: nonNegInt, share: num(0, 1), pref: num(0, 1), fused: num(0, 1) } });
const breakdown = obj({
  required: {
    rule: en(['weighted', 'majority', 'none']),
    weights: obj({ required: { poll: num(0, 1), preset: num(0, 1) } }),
    valid: nonNegInt,
    min_valid: nonNegInt,
    per_option: obj({ required: {}, optional: optionKeys(breakdownEntry) }),
  },
});
const resultFields: Record<string, V> = {
  source: decisionSource,
  chosen_option: optionId,
  chosen_text: str({ min: 1, max: 60 }),
  counts,
  valid: nonNegInt,
  min_valid: nonNegInt,
  breakdown,
};
const resultBody = obj({ required: resultFields });
const xinRequired: Record<string, V> = { kind: en(['system', 'preview', 'result', 'alert']), text: str({ max: 200 }), final: bool };
const xinOptional: Record<string, V> = { stream_id: idStr };
const xinBody = obj({ required: xinRequired, optional: xinOptional });
const dialogueFields: Record<string, V> = {
  line_id: idStr,
  speaker: crewId,
  line: str({ min: 1, max: 120 }),
  room: roomId,
  stress_tier: stressTier,
  token_edge: bool,
  event_id: nullable(eventId),
  intent,
  source: en(['llm', 'template']),
  duration_ms: ms,
};
const dialogueBody = obj({ required: dialogueFields });
const directorOptional: Record<string, V> = { room: roomId, cam_index: camIndex, crew: crewId, deck };
/** director_rules：focus_room 需 room、follow 需 crew、deck 需 deck */
function directorRule(o: Record<string, unknown>): boolean {
  if (o.cmd === 'focus_room' && !('room' in o)) return false;
  if (o.cmd === 'follow' && !('crew' in o)) return false;
  if (o.cmd === 'deck' && !('deck' in o)) return false;
  return true;
}

const envelope = (type: string): Record<string, V> => ({ type: konst(type), v: konst(PROTOCOL_VERSION), seq: nonNegInt, ts: nonNegInt });

const SERVER_SPECS: Record<ServerType, Spec> = {
  hello_ack: {
    required: {
      ...envelope('hello_ack'),
      protocol: konst(PROTOCOL),
      server_version: str({ min: 1, max: 32 }),
      client_id: idStr,
      role,
      auth: en(['token', 'none']),
      controls: bool,
    },
  },
  snapshot: {
    required: {
      ...envelope('snapshot'),
      round: int(0),
      ship_time: shipTime,
      phase: obj({ required: { name: phaseName, remaining_ms: ms, paused: bool } }),
      crew: crewList,
      affinity,
      event: nullable(
        obj({
          required: {
            event: eventInfo,
            narration: obj({ required: { broadcast: str({ max: 200 }), narration: str({ max: 1000 }), final: bool } }),
            options: arr(voteOption, { max: 4 }),
            tally: obj({ required: { counts, valid: nonNegInt } }),
            result: nullable(resultBody),
          },
        }),
      ),
      recent_xin: arr(xinBody, { max: 20 }),
      recent_dialogue: arr(dialogueBody, { max: 10 }),
      config: obj({
        required: {
          tick_seconds: num(1, Number.MAX_VALUE),
          time_scale: num(0.1, 20),
          vote: obj({
            required: {
              preview_s: num(0, Number.MAX_VALUE),
              window_s: num(0, Number.MAX_VALUE),
              buffer_s: num(0, Number.MAX_VALUE),
              min_valid: nonNegInt,
              fusion: en(['weighted', 'majority']),
            },
          }),
        },
      }),
    },
    optional: { state_hash: str({ re: RE_HASH }) },
  },
  round: {
    required: {
      ...envelope('round'),
      round: int(1),
      ship_time: shipTime,
      crew: crewList,
      affinity,
      decision: nullable(obj({ required: { event_id: eventId, chosen_option: optionId, source: decisionSource } })),
    },
  },
  event_preview: { required: { ...envelope('event_preview'), round: int(1), event: eventInfo, preview_ms: ms } },
  narration_delta: {
    required: {
      ...envelope('narration_delta'),
      event_id: eventId,
      attempt: int(1, 10),
      field: en(['broadcast', 'narration']),
      text: str({ max: 1000 }),
    },
    optional: { reset: bool },
  },
  narration_final: {
    required: {
      ...envelope('narration_final'),
      event_id: eventId,
      broadcast: str({ max: 200 }),
      narration: str({ max: 1000 }),
      fallback: bool,
      replace: bool,
    },
  },
  vote_open: {
    required: { ...envelope('vote_open'), event_id: eventId, options: arr(voteOption, { min: 1, max: 4 }), window_ms: ms, buffer_ms: ms },
  },
  vote_tally: {
    required: { ...envelope('vote_tally'), event_id: eventId, phase: en(['voting', 'buffer']), counts, valid: nonNegInt, remaining_ms: ms },
  },
  vote_result: { required: { ...envelope('vote_result'), event_id: eventId, ...resultFields } },
  xin: { required: { ...envelope('xin'), ...xinRequired }, optional: xinOptional },
  dialogue: { required: { ...envelope('dialogue'), ...dialogueFields } },
  director: { required: { ...envelope('director'), cmd: directorCmd, hold_ms: holdMs }, optional: directorOptional, rule: directorRule },
  control_state: { required: { ...envelope('control_state'), paused: bool, phase: phaseName } },
  vote_ack: {
    required: { ...envelope('vote_ack'), event_id: eventId, user_id: idStr, accepted: bool },
    optional: { reason: en(['duplicate', 'closed', 'unknown_event', 'invalid_option', 'invalid_user']) },
  },
  error: {
    required: {
      ...envelope('error'),
      code: en(['bad_message', 'too_large', 'rate_limited', 'unauthorized', 'unsupported_version', 'forbidden', 'server_busy']),
      detail: str({ max: 200 }),
    },
  },
  pong: { required: envelope('pong') },
};

const clientEnvelope = (type: string): Record<string, V> => ({ type: konst(type), v: konst(PROTOCOL_VERSION) });

const CLIENT_SPECS: Record<ClientType, Spec> = {
  hello: {
    required: { ...clientEnvelope('hello'), role },
    optional: { token: str({ min: 1, max: 256 }), client_name: str({ max: 64 }), last_seq: nonNegInt },
  },
  vote: { required: { ...clientEnvelope('vote'), event_id: eventId, option_id: optionId, user_id: idStr } },
  director: { required: { ...clientEnvelope('director'), cmd: directorCmd }, optional: { ...directorOptional, hold_ms: holdMs }, rule: directorRule },
  control: { required: { ...clientEnvelope('control'), action: en(['pause', 'resume', 'step']) } },
  ping: { required: clientEnvelope('ping') },
};

export interface FieldList {
  required: readonly string[];
  optional: readonly string[];
}

function fieldsOf<K extends string>(specs: Record<K, Spec>): Record<K, FieldList> {
  return Object.fromEntries(
    Object.entries<Spec>(specs).map(([k, s]) => [k, { required: Object.keys(s.required), optional: Object.keys(s.optional ?? {}) }]),
  ) as unknown as Record<K, FieldList>;
}

/** 每种服务端消息的 required / optional 字段名（= schema $defs/<type> 的 required / properties） */
export const MESSAGE_FIELDS: Record<ServerType, FieldList> = fieldsOf(SERVER_SPECS);
/** 每种客户端消息的字段名（= schema $defs/client_<type>） */
export const CLIENT_MESSAGE_FIELDS: Record<ClientType, FieldList> = fieldsOf(CLIENT_SPECS);

function specFor<K extends string>(specs: Record<K, Spec>, x: unknown): Spec | null {
  if (!isObj(x) || typeof x.type !== 'string' || !Object.prototype.hasOwnProperty.call(specs, x.type)) return null;
  return specs[x.type as K];
}

/** 已解析的对象是否为合法服务端消息 */
export function isServerMessage(x: unknown): x is ServerMessage {
  const s = specFor(SERVER_SPECS, x);
  return !!s && check(s, x);
}

/** 已解析的对象是否为合法客户端消息 */
export function isClientMessage(x: unknown): x is ClientMessage {
  const s = specFor(CLIENT_SPECS, x);
  return !!s && check(s, x);
}

/** 收包：JSON.parse + 守卫；任何不合规（含多余字段、v ≠ 1、未知 type）返回 null */
export function parseServerMessage(raw: string): ServerMessage | null {
  let x: unknown;
  try {
    x = JSON.parse(raw);
  } catch {
    return null;
  }
  return isServerMessage(x) ? x : null;
}

/** 发包：先过守卫，不合规抛错（调用方据此返回 false，不把坏消息发给服务端） */
export function encodeClient(msg: ClientMessage): string {
  if (!isClientMessage(msg)) throw new Error(`invalid client message: ${(msg as { type?: unknown })?.type ?? '?'}`);
  return JSON.stringify(msg);
}

declare global {
  interface Window {
    /** 仅 ?debug=1：联调层（LiveBridge 卸载时删除） */
    __redshipLive?: { store: LiveStore; client: StageClient };
  }
}
