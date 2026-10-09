import { describe, expect, it } from 'vitest';
import { ELEVATOR, deckFloorY, type CrewId, type DeckId } from '../ship.config';
import { Elevator } from '../sim/elevator';

const DT = 1 / 60;

function runUntil(e: Elevator, cond: () => boolean, maxSteps = 20000, onStep?: () => void) {
  for (let i = 0; i < maxSteps; i++) {
    if (cond()) return true;
    e.update(DT);
    onStep?.();
  }
  return cond();
}

function openAt(e: Elevator, deck: DeckId) {
  return e.phase === 'doorsOpen' && Math.abs(e.y - deckFloorY(deck)) < 1e-6;
}

/** 真实 Elevator 跑一趟：返回 moving 阶段时长（关门出发 → 到站） */
function travelTime(from: DeckId, to: DeckId): number {
  const e = new Elevator(from);
  e.request('a_li', from, to);
  expect(runUntil(e, () => e.isBoardable('a_li'))).toBe(true);
  e.board('a_li');
  expect(runUntil(e, () => e.phase === 'moving')).toBe(true);
  let t = 0;
  expect(runUntil(e, () => e.phase !== 'moving', 20000, () => (t += DT))).toBe(true);
  expect(e.isArrived('a_li') || e.phase === 'doorsOpen').toBe(true);
  return t;
}

describe('Elevator 集选控制（A / B / C，V 锁定）', () => {
  it('默认停在 C；C → A：到达、单调运行、不超速', () => {
    const e = new Elevator();
    expect(e.y).toBe(deckFloorY('C'));
    expect(e.request('zhou_shenxing', 'C', 'A')).toBe(true);
    expect(runUntil(e, () => e.isBoardable('zhou_shenxing'))).toBe(true);
    e.board('zhou_shenxing');
    let prevY = e.y;
    let monotonic = true;
    let maxStep = 0;
    expect(
      runUntil(e, () => e.isArrived('zhou_shenxing'), 20000, () => {
        if (e.y < prevY - 1e-9) monotonic = false;
        maxStep = Math.max(maxStep, Math.abs(e.y - prevY));
        prevY = e.y;
      }),
    ).toBe(true);
    expect(monotonic).toBe(true);
    expect(maxStep).toBeLessThanOrEqual(ELEVATOR.speed * DT + 1e-9);
    expect(e.y).toBeCloseTo(deckFloorY('A'), 6);
    e.release('zhou_shenxing');
    expect(e.passengers()).toEqual([]);
  });

  it('行程时长：相邻层 3–6 s，全程 C ↔ A ≤ 8 s', () => {
    const adj = [travelTime('C', 'B'), travelTime('B', 'A'), travelTime('A', 'B'), travelTime('B', 'C')];
    for (const t of adj) {
      expect(t).toBeGreaterThanOrEqual(3);
      expect(t).toBeLessThanOrEqual(6);
    }
    for (const t of [travelTime('C', 'A'), travelTime('A', 'C')]) expect(t).toBeLessThanOrEqual(8);
    console.info(`[elevator] 相邻 ${adj.map((t) => t.toFixed(2)).join(' / ')} s，全程 ${travelTime('C', 'A').toFixed(2)} s`);
  });

  it('顺路接同向：上行 C → A 途中 B → A 的请求在 B 被接上，全程 y 不回头', () => {
    const e = new Elevator('C');
    e.request('zhou_shenxing', 'C', 'A');
    expect(runUntil(e, () => e.isBoardable('zhou_shenxing'))).toBe(true);
    e.board('zhou_shenxing');
    expect(runUntil(e, () => e.phase === 'moving')).toBe(true);
    expect(e.request('a_li', 'B', 'A')).toBe(true);
    let prevY = e.y;
    let back = false;
    const track = () => {
      if (e.y < prevY - 1e-9) back = true;
      prevY = e.y;
    };
    expect(runUntil(e, () => e.isBoardable('a_li'), 20000, track)).toBe(true);
    expect(e.y).toBeCloseTo(deckFloorY('B'), 6);
    e.board('a_li');
    expect(e.load).toBe(2);
    expect(runUntil(e, () => e.isArrived('a_li') && e.isArrived('zhou_shenxing'), 20000, track)).toBe(true);
    expect(back).toBe(false);
  });

  it('反向请求不在途中停靠，之后仍被服务', () => {
    const e = new Elevator('C');
    e.request('zhou_shenxing', 'C', 'A');
    expect(runUntil(e, () => e.isBoardable('zhou_shenxing'))).toBe(true);
    e.board('zhou_shenxing');
    expect(runUntil(e, () => e.phase === 'moving')).toBe(true);
    // B → C 为下行，与当前上行相反
    e.request('lu_ye', 'B', 'C');
    let stoppedAtB = false;
    expect(runUntil(e, () => e.isArrived('zhou_shenxing'), 20000, () => (stoppedAtB ||= openAt(e, 'B')))).toBe(true);
    expect(stoppedAtB).toBe(false);
    e.release('zhou_shenxing');
    expect(runUntil(e, () => e.isBoardable('lu_ye'))).toBe(true);
    expect(e.y).toBeCloseTo(deckFloorY('B'), 6);
    expect(e.dir).toBe('down');
  });

  it('容量：capacity = 2 时第 3 人不可上，下一趟再服务', () => {
    const e = new Elevator('C', 2);
    const ids: CrewId[] = ['a_li', 'lin_zhiwan', 'su_yan'];
    for (const id of ids) expect(e.request(id, 'C', 'A')).toBe(true);
    expect(runUntil(e, () => e.isBoardable('a_li'))).toBe(true);
    expect(e.isBoardable('lin_zhiwan')).toBe(true);
    expect(e.isBoardable('su_yan')).toBe(false);
    e.board('a_li');
    e.board('lin_zhiwan');
    e.board('su_yan');
    expect(e.load).toBe(2);
    expect(runUntil(e, () => e.isArrived('a_li') && e.isArrived('lin_zhiwan'))).toBe(true);
    e.release('a_li');
    e.release('lin_zhiwan');
    expect(runUntil(e, () => e.isBoardable('su_yan'))).toBe(true);
    expect(e.y).toBeCloseTo(deckFloorY('C'), 6);
  });

  it('拒绝封锁层 V、重复与同层请求；V 从不停靠', () => {
    const e = new Elevator('B');
    expect(e.request('lu_ye', 'C', 'V')).toBe(false);
    expect(e.request('lu_ye', 'V', 'C')).toBe(false);
    expect(e.request('lu_ye', 'A', 'A')).toBe(false);
    expect(e.request('lu_ye', 'A', 'C')).toBe(true);
    expect(e.request('lu_ye', 'A', 'B')).toBe(false);
    for (let i = 0; i < 60 * 60; i++) {
      if (e.isBoardable('lu_ye')) e.board('lu_ye');
      if (e.isArrived('lu_ye')) e.release('lu_ye');
      e.update(DT);
      expect(e.y).toBeGreaterThanOrEqual(deckFloorY('C') - 1e-9);
      expect(e.stopDeck).not.toBe('V');
    }
  });

  it('上梯超时：关门后该请求仍会被服务', () => {
    const e = new Elevator('C');
    e.request('a_li', 'C', 'A');
    expect(runUntil(e, () => e.isBoardable('a_li'))).toBe(true);
    let t = 0;
    expect(runUntil(e, () => e.phase === 'closing', 20000, () => (t += DT))).toBe(true);
    expect(t).toBeGreaterThanOrEqual(ELEVATOR.boardTimeout - 1e-6);
    expect(e.requests.get('a_li')?.state).toBe('waiting');
    expect(e.isBoardable('a_li')).toBe(false);
    expect(runUntil(e, () => e.isBoardable('a_li'))).toBe(true);
    e.board('a_li');
    expect(runUntil(e, () => e.isArrived('a_li'))).toBe(true);
    expect(e.y).toBeCloseTo(deckFloorY('A'), 6);
  });

  it('关门途中本层来了新候梯者 → 重新开门', () => {
    const e = new Elevator('C');
    e.request('a_li', 'C', 'A');
    expect(runUntil(e, () => e.isBoardable('a_li'))).toBe(true);
    e.board('a_li');
    expect(runUntil(e, () => e.phase === 'closing')).toBe(true);
    expect(e.request('su_yan', 'C', 'A')).toBe(true);
    e.update(DT);
    expect(e.phase).toBe('doorsOpen');
    expect(runUntil(e, () => e.isBoardable('su_yan'))).toBe(true);
  });

  it('reserve 后门不会关闭，直到 board', () => {
    const e = new Elevator('C');
    e.request('a_li', 'C', 'B');
    expect(runUntil(e, () => e.isBoardable('a_li'))).toBe(true);
    expect(e.reserve('a_li')).toBe(true);
    for (let i = 0; i < 60 * (ELEVATOR.boardTimeout + 4); i++) e.update(DT);
    expect(e.phase).toBe('doorsOpen');
    e.board('a_li');
    expect(runUntil(e, () => e.isArrived('a_li'))).toBe(true);
  });
});
