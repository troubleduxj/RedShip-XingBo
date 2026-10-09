import { describe, expect, it } from 'vitest';
import { DOOR_LINE_Z, WAIT_Z, canEnter, deckFloorY } from '../ship.config';
import { CrewAgent, type AgentState, type AgentTarget, type AgentUpdateResult } from '../sim/crewAgent';
import { Elevator } from '../sim/elevator';
import { anchorWorldPos, p3 } from '../sim/navigation';
import { ShipWorld } from '../sim/scheduler';

const DT = 1 / 30;

/** 自造的封锁层目标（调度器从不选择，模拟导播指令「去火种库」） */
const V_TARGET: AgentTarget = { room: 'vault', anchor: 'test_spot', deck: 'V', pos: p3(19, deckFloorY('V'), 0) };

describe('CrewAgent 呼梯失败回退', () => {
  it('走到候梯位后呼梯被拒（目标 V）→ aborted、回到 idle、驻留 1–2 s', () => {
    const e = new Elevator('C');
    const a = new CrewAgent('lu_ye', 5, 'security', 'security_console', 0);
    expect(a.deck).toBe('A');
    a.startTrip(V_TARGET);
    expect(a.state).toBe('walking');
    let res: AgentUpdateResult = null;
    for (let i = 0; i < 3000 && !res; i++) {
      e.update(DT);
      res = a.update(DT, e);
    }
    expect(res).toBe('aborted');
    expect(a.state).toBe('idle');
    expect(a.target).toBeNull();
    expect(a.dwell).toBeGreaterThanOrEqual(1);
    expect(a.dwell).toBeLessThanOrEqual(2);
    const slot = a.waitSlot('A');
    expect(Math.hypot(a.pos.x - slot.x, a.pos.z - slot.z)).toBeLessThan(1e-6);
    expect(e.requests.size).toBe(0);
    const before = { ...a.pos };
    for (let i = 0; i < 10; i++) expect(a.update(DT, e)).toBeNull();
    expect(a.pos).toEqual(before);
  });

  it('ShipWorld：放弃后释放目标占用，下一轮重新选到合法目标', () => {
    const w = new ShipWorld(7);
    const a = w.byId.lu_ye;
    w.sendTo(a, V_TARGET);
    expect(w.occupantOf('vault', 'test_spot')).toBe('lu_ye');
    let aborted = false;
    for (let i = 0; i < 6000 && !aborted; i++) {
      w.update(DT);
      aborted = a.state === 'idle' && a.target === null;
    }
    expect(aborted).toBe(true);
    expect(w.occupantOf('vault', 'test_spot')).toBeUndefined();
    expect(w.events.some((ev) => ev.crew === 'lu_ye' && ev.text.includes('呼梯被拒'))).toBe(true);
    for (let i = 0; i < 120 && a.state === 'idle'; i++) w.update(DT);
    expect(a.state).not.toBe('idle');
    expect(canEnter('lu_ye', a.target!.room)).toBe(true);
    expect(w.occupantOf(a.target!.room, a.target!.anchor)).toBe('lu_ye');
  });
});

describe('CrewAgent 跨层', () => {
  it('C 居住舱 → A 生态中庭：上梯从候梯排进轿厢、出梯先走到门线，状态序列完整', () => {
    const e = new Elevator('A');
    const a = new CrewAgent('a_li', 3, 'cabin_ali', 'cabin_ali_bed', 0);
    a.startTrip({ room: 'hydro', anchor: 'hydro_tend', deck: 'A', pos: anchorWorldPos('hydro', 'hydro_tend') });
    const states: AgentState[] = [a.state];
    const trace: { s: AgentState; x: number; y: number; z: number }[] = [];
    let res: AgentUpdateResult = null;
    for (let i = 0; i < 30 * 120 && res !== 'arrived'; i++) {
      e.update(DT);
      res = a.update(DT, e);
      if (states[states.length - 1] !== a.state) states.push(a.state);
      trace.push({ s: a.state, ...a.pos });
    }
    expect(res).toBe('arrived');
    expect(states).toEqual(['walking', 'waitingElevator', 'boarding', 'riding', 'exiting', 'walking', 'idle']);
    // 候梯在 C 层候梯排上
    const wait = trace.find((t) => t.s === 'waitingElevator')!;
    expect(wait.z).toBeCloseTo(WAIT_Z.C, 9);
    // 出梯段终点在 A 层门线上
    const lastExit = trace.filter((t) => t.s === 'exiting').pop()!;
    expect(lastExit.y).toBe(deckFloorY('A'));
    const afterExit = trace[trace.indexOf(lastExit) + 1];
    expect(afterExit.z).toBeCloseTo(DOOR_LINE_Z.A, 6);
    // 乘梯期间在轿厢站位（前排 z 4.05）
    for (const t of trace.filter((k) => k.s === 'riding')) expect(t.z).toBeCloseTo(4.05, 9);
  });
});
