import { describe, expect, it } from 'vitest';
import { planAudience, seedOf } from '../audienceSim';
import { AUDIENCE } from '../live.config';
import type { OptionId } from '../protocol';

const ALL: OptionId[] = ['A', 'B', 'C', 'D'];
const W = { A: 0.4, B: 0.3, C: 0.2, D: 0.1 };

describe('planAudience（plan §6.8）', () => {
  it('人数、id 唯一（sim-<i>）、按时间升序', () => {
    const p = planAudience({ count: 30, weights: W, enabled: ALL, windowMs: 25000, seed: 1 });
    expect(p).toHaveLength(30);
    expect(new Set(p.map((v) => v.userId)).size).toBe(30);
    for (const v of p) expect(v.userId).toMatch(/^sim-\d+$/);
    for (let i = 1; i < p.length; i++) expect(p[i].atMs).toBeGreaterThanOrEqual(p[i - 1].atMs);
  });

  it('人数夹在 [0, maxCount]', () => {
    expect(planAudience({ count: 9999, weights: W, enabled: ALL, windowMs: 1000, seed: 1 })).toHaveLength(AUDIENCE.maxCount);
    expect(planAudience({ count: 0, weights: W, enabled: ALL, windowMs: 1000, seed: 1 })).toHaveLength(0);
  });

  it('发票时间都在投票窗口前 80% 内', () => {
    const p = planAudience({ count: 500, weights: W, enabled: ALL, windowMs: 25000, seed: 7 });
    for (const v of p) {
      expect(v.atMs).toBeGreaterThanOrEqual(0);
      expect(v.atMs).toBeLessThan(25000 * 0.8);
    }
    // 均匀：前后两半各约一半
    const firstHalf = p.filter((v) => v.atMs < 10000).length;
    expect(Math.abs(firstHalf / 500 - 0.5)).toBeLessThan(0.08);
  });

  it('大样本分布误差 < 5%', () => {
    const n: Record<string, number> = { A: 0, B: 0, C: 0, D: 0 };
    let total = 0;
    for (let seed = 1; seed <= 40; seed++) {
      for (const v of planAudience({ count: 500, weights: W, enabled: ALL, windowMs: 25000, seed })) {
        n[v.optionId]++;
        total++;
      }
    }
    for (const o of ALL) expect(Math.abs(n[o] / total - W[o])).toBeLessThan(0.05);
  });

  it('只投 enabled 选项（权重在 enabled 里归一化）；权重全 0 时 enabled 均匀', () => {
    const p = planAudience({ count: 500, weights: W, enabled: ['B', 'D'], windowMs: 1000, seed: 3 });
    expect(new Set(p.map((v) => v.optionId))).toEqual(new Set(['B', 'D']));
    const b = p.filter((v) => v.optionId === 'B').length / 500;
    expect(Math.abs(b - 0.75)).toBeLessThan(0.07);
    const z = planAudience({ count: 400, weights: { A: 0, B: 0 }, enabled: ['A', 'B'], windowMs: 1000, seed: 3 });
    expect(Math.abs(z.filter((v) => v.optionId === 'A').length / 400 - 0.5)).toBeLessThan(0.08);
    expect(planAudience({ count: 10, weights: W, enabled: [], windowMs: 1000, seed: 3 })).toEqual([]);
  });

  it('同种子可复现，不同种子不同', () => {
    const a = planAudience({ count: 50, weights: W, enabled: ALL, windowMs: 25000, seed: seedOf('4:EVT_X') });
    const b = planAudience({ count: 50, weights: W, enabled: ALL, windowMs: 25000, seed: seedOf('4:EVT_X') });
    const c = planAudience({ count: 50, weights: W, enabled: ALL, windowMs: 25000, seed: seedOf('5:EVT_X') });
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
    expect(seedOf('abc')).toBe(seedOf('abc'));
  });
});
