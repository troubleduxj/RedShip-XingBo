import { describe, expect, it } from 'vitest';
import { serverFixture } from '@/live/__tests__/fixtures';
import { ENUMS, type CrewState } from '@/live/protocol';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  EMPTY_HISTORY,
  MOODS,
  affinityMatrix,
  appendStressHistory,
  moodOf,
  reasonZh,
  remainingS,
} from '../model';

const ORDER = ENUMS.crew_id;
const crew = (stress: number[]): CrewState[] =>
  ORDER.map((id, i) => ({ id, name: id, short: id, stress: stress[i] ?? 0, tier: 'calm', room: 'mess', intent: 'meal', reason: 'schedule', token: { triggered: false, edge: false } }));

describe('亲和心境档位', () => {
  it('与 backend params.yaml affinity.moods 一致', () => {
    const yaml = readFileSync(path.resolve(process.cwd(), 'backend/redship_engine/data/params.yaml'), 'utf8');
    const line = yaml.split('\n').find((l) => /^\s*moods:/.test(l))!;
    const backend = Object.fromEntries([...line.split('#')[0].matchAll(/(\w+):\s*(\d+)/g)].map((m) => [m[1], Number(m[2])]));
    expect(Object.fromEntries(MOODS.map((m) => [m.id, m.min]))).toEqual(backend);
  });

  it.each([
    [0, 'hostile'],
    [24.9, 'hostile'],
    [25, 'estranged'],
    [40, 'calm'],
    [59.9, 'calm'],
    [60, 'trust'],
    [80, 'deep_trust'],
    [100, 'deep_trust'],
  ] as const)('%s → %s（下界左闭右开）', (v, mood) => {
    expect(moodOf(v)).toBe(mood);
  });
});

describe('affinityMatrix', () => {
  it('后端快照样例：6×6，对角线为 null，其余 30 格按行 = source、列 = target 填入', () => {
    const snap = serverFixture('snapshot');
    const m = affinityMatrix(snap.affinity, ORDER);
    expect(m).toHaveLength(6);
    expect(m.every((row) => row.length === 6)).toBe(true);
    expect(m.flat().filter(Boolean)).toHaveLength(30);
    ORDER.forEach((_, i) => expect(m[i][i]).toBeNull());
    const zl = snap.affinity.pairs.find((p) => p.source === 'zhou_shenxing' && p.target === 'su_yan')!;
    expect(m[0][2]).toMatchObject({ source: 'zhou_shenxing', target: 'su_yan', value: zl.value, delta: 0 });
  });

  it('本回合变化挂到对应格，同一对多条累加', () => {
    const m = affinityMatrix(
      {
        pairs: [{ source: 'a_li', target: 'lu_ye', value: 50 }],
        changes: [
          { source: 'a_li', target: 'lu_ye', delta: -5 },
          { source: 'a_li', target: 'lu_ye', delta: 2 },
        ],
      },
      ORDER,
    );
    const cell = m[ORDER.indexOf('a_li')][ORDER.indexOf('lu_ye')]!;
    expect(cell.delta).toBe(-3);
    expect(cell.mood).toBe('calm');
    expect(m[ORDER.indexOf('lu_ye')][ORDER.indexOf('a_li')]).toBeNull();
  });

  it('无数据 → 全 null', () => {
    expect(affinityMatrix(null, ORDER).flat().every((c) => c === null)).toBe(true);
  });
});

describe('appendStressHistory', () => {
  it('每个新回合追加一次；同一回合与 round 0 不追加', () => {
    let h = appendStressHistory(EMPTY_HISTORY, 0, crew([10]), 5);
    expect(h).toBe(EMPTY_HISTORY);
    h = appendStressHistory(h, 1, crew([10]), 5);
    h = appendStressHistory(h, 1, crew([99]), 5);
    h = appendStressHistory(h, 2, crew([20]), 5);
    expect(h.round).toBe(2);
    expect(h.series.zhou_shenxing).toEqual([10, 20]);
  });

  it('超过上限时丢弃最旧的点', () => {
    let h = EMPTY_HISTORY;
    for (let r = 1; r <= 7; r++) h = appendStressHistory(h, r, crew([r]), 5);
    expect(h.series.zhou_shenxing).toEqual([3, 4, 5, 6, 7]);
  });

  it('回合倒退（后端重启）时清空重来', () => {
    let h = appendStressHistory(EMPTY_HISTORY, 8, crew([80]), 5);
    h = appendStressHistory(h, 9, crew([90]), 5);
    h = appendStressHistory(h, 1, crew([5]), 5);
    expect(h).toMatchObject({ round: 1, series: { zhou_shenxing: [5] } });
  });
});

describe('remainingS', () => {
  it('按收到时刻倒数、向上取整、不小于 0', () => {
    expect(remainingS(1000, 5000, false, 1000)).toBe(5);
    expect(remainingS(1000, 5000, false, 2500)).toBe(4);
    expect(remainingS(1000, 5000, false, 9000)).toBe(0);
  });

  it('暂停时不倒数', () => {
    expect(remainingS(1000, 5000, true, 9000)).toBe(5);
  });
});

describe('reasonZh', () => {
  const room = (r: string) => (r === 'hydro' ? '水培舱' : r);
  it.each([
    ['schedule', '作息'],
    ['duty', '值班'],
    ['stress', '压力'],
    ['event', '事件'],
    ['fallback:hydro', '禁入改道（原 水培舱）'],
  ])('%s → %s', (reason, zh) => {
    expect(reasonZh(reason, room)).toBe(zh);
  });
});
