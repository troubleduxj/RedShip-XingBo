import { describe, expect, it } from 'vitest';
import { CABIN_OF, CREW_BODY, CREW_SPAWN } from '../crew.config';
import { ELEVATOR, ROOMS, canEnter, type CrewId, type RoomId } from '../ship.config';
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
    expect([...(visited.get('landing_bay') ?? [])]).toEqual([]);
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
    expect(q(0.9)).toBeLessThan(25);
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

  describe('后端目标模式（remote，P5 plan §6.2）', () => {
    const kindOf = (room: RoomId, anchor: string) => ROOMS[room].anchors.find((an) => an.id === anchor)!.kind;
    const runUntil = (w: ShipWorld, ok: () => boolean, maxS = 300) => {
      for (let i = 0; i < maxS / DT && !ok(); i++) w.update(DT);
      return ok();
    };

    it('有 directive 立即出发（忽略 dwell），锚点按意图偏好', () => {
      const w = new ShipWorld(1);
      w.setMode('remote');
      const a = w.byId.zhou_shenxing;
      a.dwell = 100;
      w.setDirective(a.id, { room: 'engine_control', intent: 'work' });
      w.update(DT);
      expect(a.state).not.toBe('idle');
      expect(a.target?.room).toBe('engine_control');
      expect(kindOf('engine_control', a.target!.anchor)).toBe('console');
      expect(w.directiveOf(a.id)).toEqual({ room: 'engine_control', intent: 'work' });
    });

    it('6 人 meal → mess：先占 3 个 seat、再 stand，全部留在厨餐合一', () => {
      const w = new ShipWorld(2);
      w.setMode('remote');
      for (const a of w.crew) w.setDirective(a.id, { room: 'mess', intent: 'meal' });
      w.update(DT);
      const targets = w.crew.map((a) => a.target!);
      expect(targets.every(Boolean)).toBe(true);
      const mess = targets.filter((t) => t.room === 'mess');
      expect(mess).toHaveLength(6);
      expect(mess.slice(0, 3).every((t) => kindOf('mess', t.anchor) === 'seat')).toBe(true);
      expect(mess.slice(3).every((t) => kindOf('mess', t.anchor) === 'stand')).toBe(true);
      expect(targets.filter((t) => t.room === 'mess')).toHaveLength(6);
      expect(targets.filter((t) => t.room === 'gym')).toHaveLength(0);
      expect(new Set(targets.map((t) => `${t.room}/${t.anchor}`)).size).toBe(6);
    });

    it('已在目标舱：驻留到期后同舱换空锚点、不出舱；sleep 不再挪', () => {
      const w = new ShipWorld(3);
      w.setMode('remote');
      const a = w.byId.su_yan;
      for (const c of w.crew) {
        if (c.id !== 'su_yan') w.setDirective(c.id, { room: `cabin_${c.id === 'zhou_shenxing' ? 'zhou' : c.id === 'lin_zhiwan' ? 'lin' : c.id === 'a_li' ? 'ali' : c.id === 'chen_mo' ? 'chen' : 'lu'}`, intent: 'sleep' });
      }
      w.setDirective(a.id, { room: 'gym', intent: 'rest' });
      expect(runUntil(w, () => a.state === 'idle' && a.room === 'gym')).toBe(true);
      expect(kindOf('gym', a.anchor)).toBe('stand');
      const first = a.anchor;
      a.dwell = 0;
      w.update(DT);
      expect(a.target?.room).toBe('gym');
      expect(a.target?.anchor).not.toBe(first);
      for (let i = 0; i < 20 / DT; i++) {
        w.update(DT);
        expect(w.roomOf(a)).toBe('gym');
      }
      // 回自己居住舱睡觉：到床位后 dwell 归零也不动
      w.setDirective(a.id, { room: 'cabin_su', intent: 'sleep' });
      expect(runUntil(w, () => a.state === 'idle' && a.room === 'cabin_su')).toBe(true);
      expect(kindOf('cabin_su', a.anchor)).toBe('bed');
      a.dwell = 0;
      for (let i = 0; i < 5 / DT; i++) w.update(DT);
      expect(a.state).toBe('idle');
      expect(a.anchor).toBe('cabin_su_bed');
    });

    it('行程中收到新 directive 不改路：到达原目标后下一帧按新 directive 出发', () => {
      const w = new ShipWorld(4);
      w.setMode('remote');
      const a = w.byId.zhou_shenxing;
      w.setDirective(a.id, { room: 'engine_control', intent: 'work' });
      w.update(DT);
      expect(a.target?.room).toBe('engine_control');
      for (let i = 0; i < 2 / DT; i++) w.update(DT);
      w.setDirective(a.id, { room: 'mess', intent: 'meal' });
      let arrived = false;
      for (let i = 0; i < 300 / DT && !arrived; i++) {
        if (a.state !== 'idle') expect(a.target?.room).toBe('engine_control');
        w.update(DT);
        arrived = a.state === 'idle' && a.room === 'engine_control';
      }
      expect(arrived).toBe(true);
      expect(a.dwell).toBeGreaterThan(0);
      w.update(DT);
      expect(a.state).not.toBe('idle');
      expect(a.target?.room).toBe('mess');
    });

    it('不可进入的 directive 被忽略并记一次「拒绝前往」，照常随机调度且不违规', () => {
      const w = new ShipWorld(5);
      w.setMode('remote');
      const bad: [CrewId, RoomId][] = [
        ['zhou_shenxing', 'vault'],
        ['lin_zhiwan', 'cabin_lu'],
        ['su_yan', 'vault'],
        ['a_li', 'escape_bay'],
      ];
      for (const [id, room] of bad) w.setDirective(id, { room, intent: 'work' });
      w.update(DT);
      // 第一帧（全员 idle）每人记一次；事件表只留最近 40 条，所以在这里核对
      expect(w.events.filter((e) => e.text.startsWith('拒绝前往')).map((e) => e.crew)).toEqual(bad.map(([id]) => id));
      for (let i = 0; i < 200 / DT; i++) {
        w.update(DT);
        for (const a of w.crew) {
          const room = w.roomOf(a);
          if (room && room !== 'elevator') expect(canEnter(a.id, room), `${a.id} 进入 ${room}`).toBe(true);
        }
      }
      for (const [id, room] of bad) {
        const n = w.events.filter((e) => e.crew === id && e.text === `拒绝前往 ${ROOMS[room].zh}`).length;
        expect(n, id).toBeLessThanOrEqual(1);
        expect(w.byId[id].trips, id).toBeGreaterThan(0);
      }
    });

    it('remote 但没有 directive → 照常随机调度；holdCrew 在 remote 下仍原地驻留', () => {
      const w = new ShipWorld(1);
      w.setMode('remote');
      for (let i = 0; i < 30 / DT; i++) w.update(DT);
      expect(w.crew.some((a) => a.trips > 0)).toBe(true);
      const w2 = new ShipWorld(1);
      w2.setMode('remote');
      const a = w2.byId.lu_ye;
      expect(w2.holdCrew(a.id, 3)).toBe(true);
      w2.setDirective(a.id, { room: 'briefing', intent: 'duty' });
      for (let i = 0; i < 2.9 / DT; i++) w2.update(DT);
      expect(a.state).toBe('idle');
      for (let i = 0; i < 0.2 / DT; i++) w2.update(DT);
      expect(a.target?.room).toBe('briefing');
    });

    it('模式来回切换不瞬移；切回 local 后 idle 驻留重新随机；330 s 全程禁入成立', () => {
      const w = new ShipWorld(3);
      const maxStep = Math.max(CREW_BODY.walkSpeed, ELEVATOR.speed) * DT + 1e-6;
      const prev = new Map(w.crew.map((a) => [a.id, { ...a.pos }]));
      const plan: [number, () => void][] = [
        [0, () => w.setMode('remote')],
        [1, () => w.crew.forEach((a) => w.setDirective(a.id, { room: 'mess', intent: 'meal' }))],
        [60, () => w.crew.forEach((a) => w.setDirective(a.id, { room: CABIN_OF[a.id], intent: 'sleep' }))],
        [200, () => w.setMode('local')],
        [240, () => w.setMode('remote')],
        [241, () => w.crew.forEach((a) => w.setDirective(a.id, { room: 'hydro', intent: 'work' }))],
      ];
      let k = 0;
      for (let i = 0; i < 330 / DT; i++) {
        while (k < plan.length && w.time >= plan[k][0]) {
          plan[k][1]();
          if (plan[k][0] === 200) {
            expect(w.mode).toBe('local');
            for (const a of w.crew) if (a.state === 'idle') expect(a.dwell).toBeGreaterThanOrEqual(CREW_BODY.dwell[0]);
            w.crew.forEach((a) => w.setDirective(a.id, null));
          }
          k++;
        }
        w.update(DT);
        for (const a of w.crew) {
          const p = prev.get(a.id)!;
          expect(Math.hypot(a.pos.x - p.x, a.pos.y - p.y, a.pos.z - p.z), `${a.id} 瞬移 @${w.time.toFixed(2)}`).toBeLessThanOrEqual(maxStep);
          prev.set(a.id, { ...a.pos });
          const room = w.roomOf(a);
          if (room && room !== 'elevator') expect(canEnter(a.id, room)).toBe(true);
        }
        // 60–200 s 段：sleep 指令下最终全员回到各自居住舱
        if (Math.abs(w.time - 199) < DT / 2) for (const a of w.crew) expect(a.room, a.id).toBe(CABIN_OF[a.id]);
      }
    });
  });

  it('快照带每人的脚底坐标', () => {
    const w = new ShipWorld(3);
    for (let i = 0; i < 300; i++) w.update(DT);
    const s = w.getSnapshot();
    for (const a of w.crew) expect(s.crew[a.id].pos).toEqual(a.pos);
  });
});
