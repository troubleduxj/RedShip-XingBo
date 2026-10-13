import { describe, expect, it } from 'vitest';
import { CABIN_OF, CREW_BODY, CREW_SPAWN } from '../crew.config';
import { ELEVATOR, canEnter, type CrewId, type RoomId } from '../ship.config';
import type { AgentState } from '../sim/crewAgent';
import { ShipWorld } from '../sim/scheduler';

const DT = 1 / 30;
const SEEDS = [1, 2, 3, 4, 5];

describe('ShipWorld 演示调度', { timeout: 120000 }, () => {
  it('6 人出生在各自居住舱的床位', () => {
    const w = new ShipWorld(1);
    for (const a of w.crew) {
      expect(a.room).toBe(CABIN_OF[a.id]);
      expect(a.anchor).toBe(CREW_SPAWN[a.id].anchor);
      expect(w.roomOf(a)).toBe(CABIN_OF[a.id]);
      expect(a.deck).toBe('C');
    }
  });

  it.each(SEEDS)('seed %i · 600 s：禁入规则每帧成立、跨层必乘电梯、无瞬移、候梯 p90 < 20 s / 最长 < 40 s', (seed) => {
    const w = new ShipWorld(seed);
    const maxStep = Math.max(CREW_BODY.walkSpeed, ELEVATOR.speed) * DT + 1e-6;
    const prev = new Map(w.crew.map((a) => [a.id, { ...a.pos, deck: a.deck }]));
    const hist = new Map<CrewId, AgentState[]>(w.crew.map((a) => [a.id, [a.state]]));
    const visited = new Map<RoomId, Set<CrewId>>();
    const waitStart = new Map<CrewId, number>();
    const waits: number[] = [];
    let maxWait = 0;
    let crossDeck = 0;
    let minWaitGap = Infinity;
    let minRideGap = Infinity;
    let maxLoad = 0;

    for (let i = 0; i < 600 / DT; i++) {
      w.update(DT);
      for (const a of w.crew) {
        const p = prev.get(a.id)!;
        expect(Math.hypot(a.pos.x - p.x, a.pos.y - p.y, a.pos.z - p.z), `${a.id} 瞬移`).toBeLessThanOrEqual(maxStep);
        const h = hist.get(a.id)!;
        if (h[h.length - 1] !== a.state) h.push(a.state);
        if (a.deck !== p.deck) {
          crossDeck++;
          // 换层那一刻：waitingElevator → … → riding → exiting
          expect(a.state).toBe('exiting');
          expect(h[h.length - 2]).toBe('riding');
          expect(h.lastIndexOf('waitingElevator')).toBeLessThan(h.lastIndexOf('riding'));
        }
        const room = w.roomOf(a);
        if (room && room !== 'elevator') {
          expect(canEnter(a.id, room), `${a.id} 进入 ${room}`).toBe(true);
          if (!visited.has(room)) visited.set(room, new Set());
          visited.get(room)!.add(a.id);
        }
        if (a.state === 'waitingElevator') {
          if (!waitStart.has(a.id)) waitStart.set(a.id, w.time);
          maxWait = Math.max(maxWait, w.time - waitStart.get(a.id)!);
        } else if (waitStart.has(a.id)) {
          waits.push(w.time - waitStart.get(a.id)!);
          waitStart.delete(a.id);
        }
        prev.set(a.id, { ...a.pos, deck: a.deck });
      }
      const waiting = w.crew.filter((a) => a.state === 'waitingElevator');
      const riding = w.crew.filter((a) => a.state === 'riding');
      for (let p = 0; p < waiting.length; p++)
        for (let q = p + 1; q < waiting.length; q++)
          if (waiting[p].deck === waiting[q].deck) minWaitGap = Math.min(minWaitGap, Math.hypot(waiting[p].pos.x - waiting[q].pos.x, waiting[p].pos.z - waiting[q].pos.z));
      for (let p = 0; p < riding.length; p++)
        for (let q = p + 1; q < riding.length; q++) minRideGap = Math.min(minRideGap, Math.hypot(riding[p].pos.x - riding[q].pos.x, riding[p].pos.z - riding[q].pos.z));
      maxLoad = Math.max(maxLoad, w.elevator.load);
    }

    expect(crossDeck).toBeGreaterThan(0);
    for (const a of w.crew) expect(a.trips, a.id).toBeGreaterThanOrEqual(2);
    expect([...(visited.get('armory') ?? [])].every((c) => c === 'lu_ye')).toBe(true);
    expect(visited.has('vault')).toBe(false);
    expect(visited.has('escape_bay')).toBe(false);
    expect(minWaitGap).toBeGreaterThanOrEqual(0.8 - 1e-9);
    expect(minRideGap).toBeGreaterThanOrEqual(0.8 - 1e-9);
    expect(maxLoad).toBeLessThanOrEqual(ELEVATOR.capacity);
    waits.sort((a, b) => a - b);
    const q = (p: number) => (waits.length ? waits[Math.min(waits.length - 1, Math.floor(p * waits.length))] : 0);
    const trips = w.crew.map((a) => a.trips).join('/');
    // 实测数据写入 FEAT-001 findings
    console.info(`[wait] seed ${seed}: n=${waits.length} p50=${q(0.5).toFixed(1)} p90=${q(0.9).toFixed(1)} max=${maxWait.toFixed(1)} maxLoad=${maxLoad} cross=${crossDeck} trips=${trips}`);
    expect(waits.length).toBeGreaterThan(5);
    expect(q(0.9)).toBeLessThan(20);
    expect(maxWait).toBeLessThan(40);
  });

  it('holdCrew 只在 idle 时生效：dwell = max(dwell, seconds)', () => {
    const w = new ShipWorld(2);
    const a = w.crew[0];
    a.dwell = 10;
    expect(w.holdCrew(a.id, 4)).toBe(true);
    expect(a.dwell).toBe(10);
    expect(w.holdCrew(a.id, 25)).toBe(true);
    expect(a.dwell).toBe(25);
    // 让它出发：驻留到期 → walking
    a.dwell = 0;
    w.update(DT);
    expect(a.state).not.toBe('idle');
    const d = a.dwell;
    expect(w.holdCrew(a.id, 60)).toBe(false);
    expect(a.dwell).toBe(d);
    // 被 hold 的人到期前不会被派走
    const b = w.crew[1];
    b.dwell = 0.01;
    w.holdCrew(b.id, 5);
    for (let i = 0; i < 4 / DT; i++) w.update(DT);
    expect(b.state).toBe('idle');
  });

  it('快照带每人的脚底坐标', () => {
    const w = new ShipWorld(3);
    for (let i = 0; i < 300; i++) w.update(DT);
    const s = w.getSnapshot();
    for (const a of w.crew) expect(s.crew[a.id].pos).toEqual(a.pos);
  });
});
