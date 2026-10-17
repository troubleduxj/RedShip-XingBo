/* ============================================================
   LiveStore（P5 plan §6.1）：liveReducer 纯函数 + 外部 store（subscribe / getSnapshot，给 useSyncExternalStore）。
   维护：连接状态、回合 / 舰时 / 阶段 / 暂停、船员状态、亲和、事件生命周期
   （preview → voting → buffer → result → 下一个无该事件决策的 round 清除）、计票、播报队列、台词队列。
   时间字段 at / startAt / endAt 是本地时钟（store 的 now()，默认 Date.now()），不是服务端 ts。
   ============================================================ */
import { LIVE } from './live.config';
import type {
  Affinity,
  Counts,
  CrewState,
  DialogueBody,
  DirectorMsg,
  ErrorMsg,
  EventInfo,
  HelloAckMsg,
  PhaseName,
  ResultBody,
  RoundMsg,
  ServerMessage,
  ShipTime,
  SnapshotConfig,
  SnapshotMsg,
  VoteAckMsg,
  VoteOption,
  XinBody,
} from './protocol';
import type { StageConnState } from './stageClient';

export type EventStage = 'preview' | 'voting' | 'buffer' | 'resolving' | 'result';

export interface LiveEventState {
  info: EventInfo;
  /** 事件所在回合（snapshot 恢复时为 snapshot.round） */
  round: number;
  stage: EventStage;
  previewMs: number;
  narration: { broadcast: string; narration: string; final: boolean; fallback: boolean; attempt: number };
  options: VoteOption[];
  windowMs: number;
  bufferMs: number;
  tally: { counts: Counts; valid: number; remainingMs: number };
  result: ResultBody | null;
  /** 进入当前阶段的本地时刻 */
  stageAt: number;
}

export interface XinEntry extends XinBody {
  key: number;
  at: number;
}

export interface DialogueEntry extends DialogueBody {
  key: number;
  at: number;
  /** 顺序播放：本条开始 = max(到达时刻, 上一条结束)；snapshot 带来的历史台词 replay = true，start = end = 到达时刻 */
  startAt: number;
  endAt: number;
  replay: boolean;
}

export interface LiveState {
  connection: StageConnState;
  hello: HelloAckMsg | null;
  round: number;
  shipTime: ShipTime | null;
  phase: PhaseName;
  phaseRemainingMs: number;
  /** 收到 phase / remaining 的本地时刻 */
  phaseAt: number;
  paused: boolean;
  crew: CrewState[];
  /** crew 数据所属回合；crewFrom = 来自 snapshot 还是 round */
  crewRound: number;
  crewFrom: 'snapshot' | 'round' | null;
  affinity: Affinity | null;
  decision: RoundMsg['decision'];
  event: LiveEventState | null;
  xin: XinEntry[];
  dialogue: DialogueEntry[];
  director: DirectorMsg | null;
  config: SnapshotConfig | null;
  stateHash: string | null;
  lastError: ErrorMsg | null;
  lastVoteAck: VoteAckMsg | null;
  /** 最近一条服务端消息的 ts（ms） */
  serverTs: number;
  /** 快照次数（每次（重）连接 +1） */
  snapshots: number;
  nextKey: number;
}

export type LiveAction =
  | { kind: 'message'; msg: ServerMessage; at: number }
  | { kind: 'connection'; state: StageConnState };

export const INITIAL_LIVE_STATE: LiveState = {
  connection: 'connecting',
  hello: null,
  round: 0,
  shipTime: null,
  phase: 'idle',
  phaseRemainingMs: 0,
  phaseAt: 0,
  paused: false,
  crew: [],
  crewRound: 0,
  crewFrom: null,
  affinity: null,
  decision: null,
  event: null,
  xin: [],
  dialogue: [],
  director: null,
  config: null,
  stateHash: null,
  lastError: null,
  lastVoteAck: null,
  serverTs: 0,
  snapshots: 0,
  nextKey: 1,
};

const STAGES: readonly PhaseName[] = ['preview', 'voting', 'buffer', 'resolving', 'result'];

function cap<T>(list: T[], max: number): T[] {
  return list.length > max ? list.slice(list.length - max) : list;
}

function eventFromSnapshot(m: SnapshotMsg, at: number): LiveEventState | null {
  const e = m.event;
  if (!e) return null;
  const stage: EventStage = e.result ? 'result' : STAGES.includes(m.phase.name) ? (m.phase.name as EventStage) : 'preview';
  return {
    info: e.event,
    round: m.round,
    stage,
    previewMs: m.config.vote.preview_s * 1000,
    narration: { ...e.narration, fallback: false, attempt: 1 },
    options: e.options,
    windowMs: m.config.vote.window_s * 1000,
    bufferMs: m.config.vote.buffer_s * 1000,
    tally: { counts: e.tally.counts, valid: e.tally.valid, remainingMs: stage === 'voting' || stage === 'buffer' ? m.phase.remaining_ms : 0 },
    result: e.result,
    stageAt: at,
  };
}

function withEvent(s: LiveState, eventId: string, f: (e: LiveEventState) => LiveEventState): LiveState {
  if (!s.event || s.event.info.event_id !== eventId) return s;
  return { ...s, event: f(s.event) };
}

function pushXin(s: LiveState, x: XinBody, at: number): LiveState {
  const entry: XinEntry = { ...stripEnvelope(x), key: s.nextKey, at };
  const i = x.stream_id ? s.xin.findIndex((e) => e.stream_id === x.stream_id) : -1;
  const xin = i >= 0 ? s.xin.map((e, j) => (j === i ? { ...entry, key: e.key } : e)) : cap([...s.xin, entry], LIVE.xinMax);
  return { ...s, xin, nextKey: s.nextKey + 1 };
}

/** 只保留 body 字段（去掉 type / v / seq / ts） */
function stripEnvelope<T extends object>(m: T): T {
  const { type: _t, v: _v, seq: _s, ts: _ts, ...rest } = m as T & { type?: unknown; v?: unknown; seq?: unknown; ts?: unknown };
  return rest as T;
}

function pushDialogue(s: LiveState, d: DialogueBody, at: number): LiveState {
  const prevEnd = s.dialogue.reduce((m, e) => (e.replay ? m : Math.max(m, e.endAt)), 0);
  const startAt = Math.max(at, prevEnd);
  const entry: DialogueEntry = { ...stripEnvelope(d), key: s.nextKey, at, startAt, endAt: startAt + d.duration_ms, replay: false };
  return { ...s, dialogue: cap([...s.dialogue, entry], LIVE.dialogueMax), nextKey: s.nextKey + 1 };
}

function reduceMessage(s: LiveState, m: ServerMessage, at: number): LiveState {
  if (m.ts > 0 && m.type !== 'hello_ack') s = { ...s, serverTs: m.ts };
  switch (m.type) {
    case 'hello_ack':
      return { ...s, hello: m };
    case 'snapshot': {
      let key = s.nextKey;
      const xin = m.recent_xin.map((x) => ({ ...x, key: key++, at }));
      const dialogue = m.recent_dialogue.map((d) => ({ ...d, key: key++, at, startAt: at, endAt: at, replay: true }));
      return {
        ...s,
        round: m.round,
        shipTime: m.ship_time,
        phase: m.phase.name,
        phaseRemainingMs: m.phase.remaining_ms,
        phaseAt: at,
        paused: m.phase.paused,
        crew: m.crew,
        crewRound: m.round,
        crewFrom: 'snapshot',
        affinity: m.affinity,
        decision: null,
        event: eventFromSnapshot(m, at),
        xin: cap(xin, LIVE.xinMax),
        dialogue: cap(dialogue, LIVE.dialogueMax),
        config: m.config,
        stateHash: m.state_hash ?? null,
        snapshots: s.snapshots + 1,
        nextKey: key,
      };
    }
    case 'round': {
      const keep = !!s.event && !!m.decision && m.decision.event_id === s.event.info.event_id;
      return {
        ...s,
        round: m.round,
        shipTime: m.ship_time,
        crew: m.crew,
        crewRound: m.round,
        crewFrom: 'round',
        affinity: m.affinity,
        decision: m.decision,
        phase: m.decision ? 'result' : 'idle',
        phaseRemainingMs: 0,
        phaseAt: at,
        event: keep && s.event ? (s.event.stage === 'result' ? s.event : { ...s.event, stage: 'result', stageAt: at }) : null,
      };
    }
    case 'event_preview':
      return {
        ...s,
        phase: 'preview',
        phaseRemainingMs: m.preview_ms,
        phaseAt: at,
        event: {
          info: m.event,
          round: m.round,
          stage: 'preview',
          previewMs: m.preview_ms,
          narration: { broadcast: '', narration: '', final: false, fallback: false, attempt: 1 },
          options: [],
          windowMs: 0,
          bufferMs: 0,
          tally: { counts: {}, valid: 0, remainingMs: 0 },
          result: null,
          stageAt: at,
        },
      };
    case 'narration_delta':
      return withEvent(s, m.event_id, (e) => {
        if (m.reset) return { ...e, narration: { ...e.narration, broadcast: '', narration: '', final: false, attempt: m.attempt } };
        return { ...e, narration: { ...e.narration, [m.field]: e.narration[m.field] + m.text, attempt: m.attempt } };
      });
    case 'narration_final':
      return withEvent(s, m.event_id, (e) => ({
        ...e,
        narration: { ...e.narration, broadcast: m.broadcast, narration: m.narration, final: true, fallback: m.fallback },
      }));
    case 'vote_open': {
      const n = withEvent(s, m.event_id, (e) => ({
        ...e,
        stage: 'voting',
        stageAt: at,
        options: m.options,
        windowMs: m.window_ms,
        bufferMs: m.buffer_ms,
        tally: { counts: {}, valid: 0, remainingMs: m.window_ms },
      }));
      return { ...n, phase: 'voting', phaseRemainingMs: m.window_ms, phaseAt: at };
    }
    case 'vote_tally': {
      const n = withEvent(s, m.event_id, (e) => ({
        ...e,
        stage: m.phase,
        stageAt: e.stage === m.phase ? e.stageAt : at,
        tally: { counts: m.counts, valid: m.valid, remainingMs: m.remaining_ms },
      }));
      return { ...n, phase: m.phase, phaseRemainingMs: m.remaining_ms, phaseAt: at };
    }
    case 'vote_result': {
      const { event_id, ...body } = stripEnvelope(m);
      const n = withEvent(s, event_id, (e) => ({
        ...e,
        stage: 'result',
        stageAt: at,
        result: body,
        tally: { counts: m.counts, valid: m.valid, remainingMs: 0 },
      }));
      return { ...n, phase: 'result', phaseRemainingMs: 0, phaseAt: at };
    }
    case 'xin':
      return pushXin(s, m, at);
    case 'dialogue':
      return pushDialogue(s, m, at);
    case 'director':
      return { ...s, director: m };
    case 'control_state':
      return { ...s, paused: m.paused, phase: m.phase, phaseAt: at };
    case 'vote_ack':
      return { ...s, lastVoteAck: m };
    case 'error':
      return { ...s, lastError: m };
    case 'pong':
      return s;
  }
}

export function liveReducer(s: LiveState, a: LiveAction): LiveState {
  if (a.kind === 'connection') return a.state === s.connection ? s : { ...s, connection: a.state };
  return reduceMessage(s, a.msg, a.at);
}

export class LiveStore {
  private state: LiveState;
  private fns = new Set<() => void>();
  private readonly now: () => number;

  constructor(now: () => number = () => Date.now(), initial: LiveState = INITIAL_LIVE_STATE) {
    this.now = now;
    this.state = initial;
  }

  getSnapshot = (): LiveState => this.state;

  subscribe = (fn: () => void): (() => void) => {
    this.fns.add(fn);
    return () => {
      this.fns.delete(fn);
    };
  };

  dispatch(a: LiveAction) {
    const next = liveReducer(this.state, a);
    if (next === this.state) return;
    this.state = next;
    for (const fn of this.fns) fn();
  }

  /** 交付一条服务端消息（StageClient.onMessage 接这里） */
  receive(msg: ServerMessage) {
    this.dispatch({ kind: 'message', msg, at: this.now() });
  }

  setConnection(state: StageConnState) {
    this.dispatch({ kind: 'connection', state });
  }
}
