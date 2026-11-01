/* ============================================================
   控制台 · 船员监测的纯逻辑（无 React / DOM，便于单测）：
   亲和矩阵、心境档位、压力历史、阶段剩余时间、中文标签。
   数据全部来自 LiveStore（WS /ws/stage），不依赖原型壳 Mock。
   ============================================================ */
import type { Affinity, CrewIdP, CrewState, Intent, PhaseName } from '@/live/protocol';
import type { StageConnState } from '@/live/stageClient';

/** 亲和心境档位（下界，左闭右开），与 backend/redship_engine/data/params.yaml 的 affinity.moods 一致 */
export const MOODS = [
  { id: 'hostile', zh: '敌对', min: 0 },
  { id: 'estranged', zh: '疏离', min: 25 },
  { id: 'calm', zh: '平静', min: 40 },
  { id: 'trust', zh: '信赖', min: 60 },
  { id: 'deep_trust', zh: '深度信任', min: 80 },
] as const;

export type MoodId = (typeof MOODS)[number]['id'];

/** 发散色阶：红（敌对）← 灰（平静）→ 蓝（信任）；两臂明度自中点单调升高。ink = 格内文字色（对比度 ≥ 4.5） */
export const MOOD_STYLE: Record<MoodId, { fill: string; ink: string }> = {
  hostile: { fill: '#e66767', ink: '#0b0e14' },
  estranged: { fill: '#8c4545', ink: '#e9eef5' },
  calm: { fill: '#383835', ink: '#e9eef5' },
  trust: { fill: '#2f5f9e', ink: '#e9eef5' },
  deep_trust: { fill: '#3987e5', ink: '#0b0e14' },
};

export function moodOf(value: number): MoodId {
  let id: MoodId = MOODS[0].id;
  for (const m of MOODS) if (value >= m.min) id = m.id;
  return id;
}

export interface AffinityCell {
  source: CrewIdP;
  target: CrewIdP;
  value: number;
  mood: MoodId;
  /** 本回合变化（无变化为 0） */
  delta: number;
}

/** 有向亲和 → order × order 矩阵（行 = source 对列 = target 的看法）；对角线与缺失对为 null */
export function affinityMatrix(affinity: Affinity | null, order: readonly CrewIdP[]): (AffinityCell | null)[][] {
  const value = new Map<string, number>();
  const delta = new Map<string, number>();
  for (const p of affinity?.pairs ?? []) value.set(`${p.source}>${p.target}`, p.value);
  for (const c of affinity?.changes ?? []) delta.set(`${c.source}>${c.target}`, (delta.get(`${c.source}>${c.target}`) ?? 0) + c.delta);
  return order.map((source) =>
    order.map((target) => {
      const v = value.get(`${source}>${target}`);
      if (source === target || v === undefined) return null;
      return { source, target, value: v, mood: moodOf(v), delta: delta.get(`${source}>${target}`) ?? 0 };
    }),
  );
}

/* ---------------- 压力历史（控制台本地累积，后端只推当前值） ---------------- */

export interface StressHistory {
  /** 最近一次记录的回合 */
  round: number;
  series: Partial<Record<CrewIdP, number[]>>;
}

export const EMPTY_HISTORY: StressHistory = { round: 0, series: {} };

/**
 * 每个新回合追加一次压力值，最多保留 max 个点。
 * 同一回合（或 round = 0）不重复追加；回合倒退（后端重启 / 重放）时清空重来。
 */
export function appendStressHistory(h: StressHistory, round: number, crew: readonly CrewState[], max: number): StressHistory {
  if (round <= 0 || crew.length === 0 || round === h.round) return h;
  const base = round < h.round ? EMPTY_HISTORY : h;
  const series: StressHistory['series'] = { ...base.series };
  for (const c of crew) {
    const prev = series[c.id] ?? [];
    series[c.id] = prev.length >= max ? [...prev.slice(prev.length - max + 1), c.stress] : [...prev, c.stress];
  }
  return { round, series };
}

/* ---------------- 阶段剩余时间 ---------------- */

/** 剩余秒数（按收到时刻插值；暂停不倒数） */
export function remainingS(phaseAt: number, remainingMs: number, paused: boolean, now: number): number {
  return Math.max(0, Math.ceil((remainingMs - (paused ? 0 : now - phaseAt)) / 1000));
}

/* ---------------- 中文标签 ---------------- */

export const CONN_ZH: Record<StageConnState, string> = {
  connecting: '连接中',
  live: '已连接',
  reconnecting: '重连中',
  local: '后端不可达 · 后台重连',
};

export const PHASE_ZH: Record<PhaseName, string> = {
  idle: '空闲',
  preview: '事件预告',
  voting: '投票中',
  buffer: '缓冲',
  resolving: '结算中',
  result: '决议',
};

export const INTENT_ZH: Record<Intent, string> = {
  work: '工作',
  rest: '休息',
  meal: '用餐',
  sleep: '睡眠',
  duty: '值班',
  event: '事件',
};

/** 位置原因：schedule | duty | stress | event | fallback:<原舱> */
export function reasonZh(reason: string, roomZh: (room: string) => string): string {
  if (reason.startsWith('fallback:')) return `禁入改道（原 ${roomZh(reason.slice('fallback:'.length))}）`;
  const map: Record<string, string> = { schedule: '作息', duty: '值班', stress: '压力', event: '事件' };
  return map[reason] ?? reason;
}
