/* ============================================================
   模拟观众（plan §6.8，纯函数）：mulberry32 种子随机；按 A–D 权重（只在 enabled 选项里归一化）给每人抽一票，
   发票时刻在投票窗口前 windowFrac（默认 80%）内均匀分布；用户 id `sim-<i>`（同一事件内唯一）。
   ============================================================ */
import { mulberry32 } from '@/ship3d/sim/rng';
import { AUDIENCE } from './live.config';
import type { OptionId } from './protocol';

export interface PlannedVote {
  userId: string;
  optionId: OptionId;
  /** 距投票开始的 ms */
  atMs: number;
}

export interface AudiencePlanOpts {
  count: number;
  weights: Partial<Record<OptionId, number>>;
  enabled: OptionId[];
  windowMs: number;
  seed: number;
  windowFrac?: number;
  idPrefix?: string;
}

/** 字符串 → 32 位种子（FNV-1a），按事件 id 派生可复现的种子 */
export function seedOf(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function planAudience(o: AudiencePlanOpts): PlannedVote[] {
  const count = Math.max(0, Math.min(AUDIENCE.maxCount, Math.floor(o.count)));
  const opts = o.enabled.filter((id) => (o.weights[id] ?? 0) > 0);
  const pool = opts.length ? opts : o.enabled;
  if (!pool.length || count === 0) return [];
  const w = pool.map((id) => (opts.length ? (o.weights[id] ?? 0) : 1));
  const total = w.reduce((a, b) => a + b, 0);
  const span = Math.max(0, o.windowMs * (o.windowFrac ?? AUDIENCE.windowFrac));
  const rng = mulberry32(o.seed);
  const prefix = o.idPrefix ?? 'sim';
  const out: PlannedVote[] = [];
  for (let i = 0; i < count; i++) {
    let r = rng() * total;
    let k = 0;
    while (k < pool.length - 1 && r >= w[k]) {
      r -= w[k];
      k++;
    }
    out.push({ userId: `${prefix}-${i + 1}`, optionId: pool[k], atMs: rng() * span });
  }
  return out.sort((a, b) => a.atMs - b.atMs);
}
