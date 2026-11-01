/* ============================================================
   控制台 · 开发者视图的纯逻辑（无 React / DOM，便于单测）：
   原始消息环形日志、按类型计数、连接读数、状态 JSON 的裁剪与高亮。
   ============================================================ */
import type { LiveState } from '@/live/liveStore';
import type { ServerMessage, ServerType } from '@/live/protocol';
import type { StageClient, StageConnState } from '@/live/stageClient';

/* ---------------- 原始消息日志 ---------------- */

export interface MsgLogEntry {
  /** 单调递增，用作 key */
  n: number;
  /** 本地收到时刻 */
  at: number;
  type: ServerType;
  seq: number;
  msg: ServerMessage;
}

export interface MsgLog {
  next: number;
  entries: MsgLogEntry[];
  counts: Partial<Record<ServerType, number>>;
}

export const EMPTY_LOG: MsgLog = { next: 1, entries: [], counts: {} };

/** 追加一条；超过 max 丢最旧的。pong 只计数不入列（心跳会刷屏） */
export function appendMsg(log: MsgLog, msg: ServerMessage, at: number, max: number): MsgLog {
  const counts = { ...log.counts, [msg.type]: (log.counts[msg.type] ?? 0) + 1 };
  if (msg.type === 'pong') return { ...log, counts };
  const entry: MsgLogEntry = { n: log.next, at, type: msg.type, seq: msg.seq, msg };
  const entries = log.entries.length >= max ? [...log.entries.slice(log.entries.length - max + 1), entry] : [...log.entries, entry];
  return { next: log.next + 1, entries, counts };
}

/** 一行摘要（日志列表用） */
export function msgSummary(m: ServerMessage): string {
  switch (m.type) {
    case 'hello_ack':
      return `${m.client_id} role=${m.role} auth=${m.auth} controls=${m.controls}`;
    case 'snapshot':
      return `R${m.round} ${m.phase.name}${m.phase.paused ? ' paused' : ''} crew=${m.crew.length}${m.event ? ` event=${m.event.event.event_id}` : ''}`;
    case 'round':
      return `R${m.round} ${m.ship_time.time}${m.decision ? ` → ${m.decision.event_id}:${m.decision.chosen_option}` : ''}`;
    case 'event_preview':
      return `${m.event.event_id} ${m.event.title}`;
    case 'narration_delta':
      return `${m.event_id} ${m.field}${m.reset ? ' reset' : ` +${m.text.length}`}`;
    case 'narration_final':
      return `${m.event_id}${m.fallback ? ' fallback' : ''}`;
    case 'vote_open':
      return `${m.event_id} ${m.options.map((o) => o.option_id).join('')} ${m.window_ms}ms`;
    case 'vote_tally':
      return `${m.event_id} ${m.phase} valid=${m.valid}`;
    case 'vote_result':
      return `${m.event_id} → ${m.chosen_option} (${m.source})`;
    case 'xin':
      return `${m.kind}${m.stream_id ? ` ${m.stream_id}` : ''}${m.final ? '' : ' …'}`;
    case 'dialogue':
      return `${m.speaker} @${m.room} ${m.source}`;
    case 'director':
      return `${m.cmd}${m.room ? ` ${m.room}` : ''}${m.crew ? ` ${m.crew}` : ''}${m.deck ? ` ${m.deck}` : ''} hold=${m.hold_ms}`;
    case 'control_state':
      return `${m.paused ? 'paused' : 'running'} ${m.phase}`;
    case 'vote_ack':
      return `${m.user_id} ${m.accepted ? 'ok' : m.reason}`;
    case 'error':
      return `${m.code}: ${m.detail}`;
    case 'pong':
      return '';
  }
}

/* ---------------- 连接读数 ---------------- */

export interface ConnInfo {
  state: StageConnState;
  url: string | null;
  attempts: number;
  lastSeq: number;
  lastClose: { code: number | null; reason: string } | null;
  /** 距最近一条消息 ms（从未收到为 null） */
  silenceMs: number | null;
}

export function connInfo(c: Pick<StageClient, 'state' | 'attempts' | 'lastSeq' | 'lastClose' | 'lastMessageAt'> | null, url: string | null, now: number): ConnInfo {
  return {
    state: c?.state ?? 'connecting',
    url,
    attempts: c?.attempts ?? 0,
    lastSeq: c?.lastSeq ?? 0,
    lastClose: c?.lastClose ?? null,
    silenceMs: c && c.lastMessageAt > 0 ? Math.max(0, now - c.lastMessageAt) : null,
  };
}

/** 关闭码说明（服务端自定义码见 backend/redship_engine/live/server.py） */
export function closeZh(close: ConnInfo['lastClose']): string {
  if (!close) return '—';
  if (close.code === null) return `客户端主动断开${close.reason ? `：${close.reason}` : ''}`;
  const known: Record<number, string> = {
    1000: '正常关闭',
    1006: '异常断开（无关闭帧）',
    1009: '消息过大',
    1013: '服务繁忙（连接数满 / 发送队列溢出）',
    4400: '消息不合规',
    4401: '鉴权失败（token 缺失或错误）',
    4408: 'hello 超时',
    4429: '限流',
  };
  return `${close.code} ${known[close.code] ?? ''}${close.reason ? ` · ${close.reason}` : ''}`.trim();
}

/* ---------------- 状态 JSON ---------------- */

/** LiveState 的可读投影：去掉内部 key / 本地时间戳，长列表截到 listMax 条 */
export function stateForJson(s: LiveState, listMax = 8): Record<string, unknown> {
  const cut = <T,>(xs: T[]) => (xs.length > listMax ? [...xs.slice(xs.length - listMax), `…共 ${xs.length} 条`] : xs);
  return {
    connection: s.connection,
    round: s.round,
    shipTime: s.shipTime,
    phase: s.phase,
    paused: s.paused,
    phaseRemainingMs: s.phaseRemainingMs,
    crewRound: s.crewRound,
    crewFrom: s.crewFrom,
    crew: s.crew,
    affinity: s.affinity && { pairs: cut(s.affinity.pairs), changes: s.affinity.changes },
    decision: s.decision,
    event: s.event,
    director: s.director,
    config: s.config,
    stateHash: s.stateHash,
    lastError: s.lastError,
    lastVoteAck: s.lastVoteAck,
    snapshots: s.snapshots,
  };
}

/** JSON 语法高亮：先转义再包 span（class 见 index.css .jx-*） */
export function highlightJson(value: unknown): string {
  const esc = JSON.stringify(value, null, 2).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return esc.replace(/("(\\u[a-fA-F0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g, (m) => {
    let cls = 'jx-num';
    if (m.startsWith('"')) cls = m.endsWith(':') ? 'jx-key' : 'jx-str';
    else if (m === 'true' || m === 'false') cls = 'jx-bool';
    else if (m === 'null') cls = 'jx-null';
    return `<span class="${cls}">${m}</span>`;
  });
}
