/* ============================================================
   控制台 · 导播台的纯逻辑（无 React / DOM，便于单测）：
   计票行、融合拆解文案、导播指令构造 / 读数、控制按钮可用性、后端回执。
   ============================================================ */
import type { LiveEventState, LiveState } from '@/live/liveStore';
import type { ClientControl, DirectorBody, ErrorMsg, OptionId, VoteSource } from '@/live/protocol';

export const OPTION_IDS: OptionId[] = ['A', 'B', 'C', 'D'];

export const SOURCE_ZH: Record<VoteSource, string> = { vote: '观众投票', auto_agent_fallback: '票数不足 · 自动决策', auto_agent: '自动决策' };

/* ---------------- 计票 ---------------- */

export interface TallyRow {
  id: OptionId;
  text: string;
  enabled: boolean;
  /** 未解锁原因 */
  reason?: string;
  votes: number;
  /** 份额 0–1（有效票为 0 时为 0） */
  share: number;
  /** 结果阶段：融合分（仅 weighted / majority 拆解里有） */
  fused: number | null;
  winner: boolean;
}

/** 事件选项 × 当前计票（结果阶段以 result 的 counts / breakdown 为准） */
export function tallyRows(e: LiveEventState): TallyRow[] {
  const counts = e.result?.counts ?? e.tally.counts;
  const valid = e.result?.valid ?? e.tally.valid;
  return e.options.map((o) => {
    const votes = counts[o.option_id] ?? 0;
    const per = e.result?.breakdown.per_option[o.option_id];
    return {
      id: o.option_id,
      text: o.text,
      enabled: o.enabled,
      reason: o.reason,
      votes,
      share: valid > 0 ? votes / valid : 0,
      fused: per ? per.fused : null,
      winner: e.result?.chosen_option === o.option_id,
    };
  });
}

/** 结果的决策规则说明：权重 / 票数门槛 / 回退原因 */
export function resultRuleZh(e: LiveEventState): string | null {
  const r = e.result;
  if (!r) return null;
  const b = r.breakdown;
  const base = `有效票 ${r.valid} / 最少 ${r.min_valid}`;
  if (r.source !== 'vote') return `${SOURCE_ZH[r.source]} · ${base}`;
  if (b.rule === 'weighted') return `加权融合：观众 ${Math.round(b.weights.poll * 100)}% + 预设 ${Math.round(b.weights.preset * 100)}% · ${base}`;
  if (b.rule === 'majority') return `多数决 · ${base}`;
  return base;
}

/* ---------------- 导播指令 ---------------- */

/** 手动覆盖保持时长选项（ms）；后端上限 600000，缺省 20000 */
export const HOLD_OPTIONS_MS = [10000, 20000, 60000, 180000] as const;

export type DirectorDraft =
  | { cmd: 'auto' }
  | { cmd: 'cutaway' }
  | { cmd: 'focus_room'; room: string; camIndex: number }
  | { cmd: 'follow'; crew: string }
  | { cmd: 'deck'; deck: string };

/** 草稿 → 协议指令（hold_ms 只对手动覆盖有意义，auto 不带） */
export function buildDirector(d: DirectorDraft, holdMs: number): DirectorBody & { hold_ms?: number } {
  const hold = Math.max(0, Math.min(600000, Math.round(holdMs)));
  switch (d.cmd) {
    case 'auto':
      return { cmd: 'auto' };
    case 'cutaway':
      return { cmd: 'cutaway', hold_ms: hold };
    case 'focus_room':
      return { cmd: 'focus_room', room: d.room as DirectorBody['room'], cam_index: Math.max(0, Math.min(7, d.camIndex)), hold_ms: hold };
    case 'follow':
      return { cmd: 'follow', crew: d.crew as DirectorBody['crew'], hold_ms: hold };
    case 'deck':
      return { cmd: 'deck', deck: d.deck as DirectorBody['deck'], hold_ms: hold };
  }
}

/** 最近一条后端导播指令的读数（舞台页按此切镜） */
export function directorZh(
  d: (DirectorBody & { hold_ms?: number }) | null,
  label: { room: (r: string) => string; crew: (c: string) => string; deck: (k: string) => string },
): string {
  if (!d) return '自动（无手动覆盖）';
  const hold = d.hold_ms ? ` · 保持 ${Math.round(d.hold_ms / 1000)}s` : '';
  switch (d.cmd) {
    case 'auto':
      return '自动（已解除覆盖）';
    case 'cutaway':
      return `全舰剖面${hold}`;
    case 'focus_room':
      return `舱室 ${d.room ? label.room(d.room) : '?'} · 机位 ${(d.cam_index ?? 0) + 1}${hold}`;
    case 'follow':
      return `跟随 ${d.crew ? label.crew(d.crew) : '?'}${hold}`;
    case 'deck':
      return `楼层 ${d.deck ? label.deck(d.deck) : '?'}${hold}`;
  }
}

/* ---------------- 控制 ---------------- */

export interface ControlAvail {
  /** 连接 live 且 hello_ack.controls */
  canControl: boolean;
  /** 不可控时的原因 */
  why: string | null;
  pause: boolean;
  resume: boolean;
  /** 单步只在暂停时有效（后端：暂停中把当前等待快进一次） */
  step: boolean;
}

export function controlAvail(s: Pick<LiveState, 'connection' | 'hello' | 'paused'>): ControlAvail {
  const live = s.connection === 'live';
  const canControl = live && !!s.hello?.controls;
  const why = !live ? '需连接后端' : !s.hello?.controls ? '后端未授予控制权（需 role=debug）' : null;
  return { canControl, why, pause: canControl && !s.paused, resume: canControl && s.paused, step: canControl && s.paused };
}

export const ACTION_ZH: Record<ClientControl['action'], string> = { pause: '暂停', resume: '继续', step: '单步' };

/* ---------------- 发送回执 ---------------- */

export interface SendRecord {
  /** 本地发送时刻 */
  at: number;
  label: string;
  /** 发送前的最后一条 error（用来判断之后的 error 是不是新的） */
  errorBefore: ErrorMsg | null;
  /** false = 未发出（非 live / 编码不合规） */
  sent: boolean;
}

export type SendOutcome = { kind: 'unsent' } | { kind: 'pending' } | { kind: 'ok' } | { kind: 'error'; detail: string };

/**
 * 发送结果：后端对 control 回 control_state、对 director 回广播 director；被拒时回 error（forbidden / bad_message / rate_limited）。
 * 发送后出现新的 error → 失败；超过 settleMs 没有新 error → 视为成功。
 */
export function sendOutcome(r: SendRecord, lastError: ErrorMsg | null, now: number, settleMs = 1500): SendOutcome {
  if (!r.sent) return { kind: 'unsent' };
  if (lastError && lastError !== r.errorBefore) return { kind: 'error', detail: `${lastError.code}：${lastError.detail}` };
  return now - r.at >= settleMs ? { kind: 'ok' } : { kind: 'pending' };
}
