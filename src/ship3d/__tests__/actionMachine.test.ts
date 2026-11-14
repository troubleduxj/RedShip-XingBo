import { describe, expect, it } from 'vitest';
import { CREW_ANIM } from '../crew.config';
import {
  BASE_CLIPS, baseFor, baseWeights, crewAnimRate, initAnim, stepAnim, tokenClip, turnToward, walkTimeScale, weightsOf, wrapAngle,
  type ActorAnim, type ActorInput,
} from '../scene/crew/actionMachine';
import { CREW_RIG } from '../scene/crew/crewRig.gen';
import { CUTAWAY_SHOT, EXTERIOR_SHOT, deckShotState, followShotState, roomShotState } from '../stage/stageReducer';

const ID = 'zhou_shenxing' as const;
const IDLE: ActorInput = { agentState: 'idle', moving: false, speed: 0, atAnchor: 'stand', talking: false, tokenRequested: false, scale: 1 };
const WALK: ActorInput = { ...IDLE, agentState: 'walking', moving: true, speed: 1.6, atAnchor: null };
const SIT: ActorInput = { ...IDLE, atAnchor: 'seat' };
const SLEEP: ActorInput = { ...IDLE, atAnchor: 'bed' };

function run(s: ActorAnim, i: ActorInput, secs: number, dt = 1 / 60) {
  const events: string[] = [];
  for (let t = 0; t < secs - 1e-9; t += dt) {
    const r = stepAnim(s, i, dt, ID);
    s = r.s;
    events.push(...r.events);
  }
  return { s, events };
}

function baseSum(s: ActorAnim): number {
  const w = baseWeights(s);
  return BASE_CLIPS.reduce((a, b) => a + w[b], 0);
}

describe('actionMachine 状态映射', () => {
  it.each([
    [{ agentState: 'walking', moving: true, atAnchor: null }, 'walk'],
    [{ agentState: 'boarding', moving: true, atAnchor: null }, 'walk'],
    [{ agentState: 'exiting', moving: true, atAnchor: null }, 'walk'],
    [{ agentState: 'boarding', moving: false, atAnchor: null }, 'elevator_idle'],
    [{ agentState: 'exiting', moving: false, atAnchor: null }, 'elevator_idle'],
    [{ agentState: 'waitingElevator', moving: false, atAnchor: null }, 'elevator_idle'],
    [{ agentState: 'riding', moving: false, atAnchor: null }, 'elevator_idle'],
    [{ agentState: 'idle', moving: false, atAnchor: 'seat' }, 'sit_idle'],
    [{ agentState: 'idle', moving: false, atAnchor: 'console' }, 'console_operate'],
    [{ agentState: 'idle', moving: false, atAnchor: 'bed' }, 'sleep'],
    [{ agentState: 'idle', moving: false, atAnchor: 'stand' }, 'idle'],
    [{ agentState: 'idle', moving: false, atAnchor: null }, 'idle'],
  ] as const)('%o → %s', (i, clip) => {
    expect(baseFor(i)).toBe(clip);
  });
});

describe('actionMachine 交叉淡化', () => {
  it('idle → walk：权重和恒为 1，walk 单调增、idle 单调减，toWalk 内完成', () => {
    let s = initAnim(IDLE);
    let prevWalk = 0;
    let prevIdle = 1;
    for (let k = 0; k < 30; k++) {
      s = stepAnim(s, WALK, 1 / 60, ID).s;
      const w = baseWeights(s);
      expect(baseSum(s)).toBeCloseTo(1, 9);
      expect(w.walk).toBeGreaterThanOrEqual(prevWalk - 1e-12);
      expect(w.idle).toBeLessThanOrEqual(prevIdle + 1e-12);
      prevWalk = w.walk;
      prevIdle = w.idle;
    }
    expect(s.fadeDur).toBe(CREW_ANIM.fade.toWalk);
    expect(baseWeights(s).walk).toBe(1);
  });

  it('淡化时长按来源 / 目标：toSit、toSleep、fromSleep', () => {
    expect(stepAnim(initAnim(IDLE), SIT, 0.01, ID).s.fadeDur).toBe(CREW_ANIM.fade.toSit);
    expect(stepAnim(initAnim(IDLE), SLEEP, 0.01, ID).s.fadeDur).toBe(CREW_ANIM.fade.toSleep);
    expect(stepAnim(initAnim(SLEEP), WALK, 0.01, ID).s.fadeDur).toBe(CREW_ANIM.fade.fromSleep);
  });

  it('中途切换不跳变：从当前混合继续，和仍为 1', () => {
    let s = run(initAnim(IDLE), WALK, 0.1).s;
    const before = baseWeights(s);
    s = stepAnim(s, SIT, 1e-4, ID).s;
    const after = baseWeights(s);
    for (const b of BASE_CLIPS) expect(Math.abs(after[b] - before[b]), b).toBeLessThan(1e-3);
    expect(baseSum(s)).toBeCloseTo(1, 9);
    s = run(s, SIT, CREW_ANIM.fade.toSit + 0.02).s;
    expect(baseWeights(s).sit_idle).toBe(1);
  });

  it('rootBlend：sit / sleep 趋 1，walk 趋 0', () => {
    let s = run(initAnim(IDLE), SIT, 1).s;
    expect(s.rootBlend).toBe(1);
    s = run(s, WALK, 0.5).s;
    expect(s.rootBlend).toBe(0);
    expect(initAnim(SLEEP).rootBlend).toBe(1);
  });
});

describe('actionMachine 信物', () => {
  const dur = CREW_RIG.clips[tokenClip(ID)].duration;

  it('idle 时开始 → 播放 → 结束，淡回当时的基础动作', () => {
    let r = stepAnim(initAnim(IDLE), { ...IDLE, tokenRequested: true }, 1 / 60, ID);
    expect(r.events).toEqual(['tokenStart']);
    let s = r.s;
    s = run(s, IDLE, CREW_ANIM.fade.tokenIn + 0.05).s;
    const w = weightsOf(s, ID);
    expect(w[tokenClip(ID)]).toBe(1);
    expect(w.idle ?? 0).toBe(0);
    const tail = run(s, { ...IDLE, atAnchor: 'console' }, dur);
    expect(tail.events).toContain('tokenEnd');
    s = run(tail.s, { ...IDLE, atAnchor: 'console' }, CREW_ANIM.fade.tokenOut + 0.05).s;
    expect(s.token).toBeNull();
    expect(weightsOf(s, ID)[tokenClip(ID)] ?? 0).toBe(0);
    expect(weightsOf(s, ID).console_operate).toBe(1);
    r = stepAnim(s, IDLE, 0.01, ID);
    expect(r.events).toEqual([]);
  });

  it('console / elevator_idle 可开始；walk / sit / sleep 挂起，30 s 后丢弃', () => {
    expect(stepAnim(initAnim({ ...IDLE, atAnchor: 'console' }), { ...IDLE, atAnchor: 'console', tokenRequested: true }, 0.01, ID).events).toEqual(['tokenStart']);
    const lift: ActorInput = { ...IDLE, agentState: 'waitingElevator', atAnchor: null, tokenRequested: true };
    expect(stepAnim(initAnim(lift), lift, 0.01, ID).events).toEqual(['tokenStart']);
    for (const i of [WALK, SIT, SLEEP]) {
      const q = { ...i, tokenRequested: true };
      const r = run(initAnim(i), q, CREW_ANIM.tokenMaxWait - 0.5, 0.1);
      expect(r.events).toEqual([]);
      expect(r.s.tokenWait!).toBeGreaterThan(CREW_ANIM.tokenMaxWait - 1);
      expect(run(r.s, q, 1, 0.1).events).toEqual(['tokenDropped']);
    }
  });

  it('挂起中变成可播状态即开始', () => {
    let s = run(initAnim(WALK), { ...WALK, tokenRequested: true }, 5).s;
    const r = stepAnim(s, { ...IDLE, tokenRequested: true }, 0.01, ID);
    expect(r.events).toEqual(['tokenStart']);
    s = r.s;
    expect(s.tokenWait).toBeNull();
  });

  it('walk 打断：立即结束并在 toWalk 内淡出', () => {
    let s = run(stepAnim(initAnim(IDLE), { ...IDLE, tokenRequested: true }, 0.01, ID).s, IDLE, 1).s;
    const r = stepAnim(s, WALK, 1 / 60, ID);
    expect(r.events).toEqual(['tokenEnd']);
    s = run(r.s, WALK, CREW_ANIM.fade.toWalk + 0.02).s;
    expect(s.tokenW).toBe(0);
    expect(weightsOf(s, ID).walk).toBe(1);
  });

  it('信物期间基础层 + token 权重和 = 1', () => {
    let s = stepAnim(initAnim(IDLE), { ...IDLE, tokenRequested: true }, 0.01, ID).s;
    for (let k = 0; k < 40; k++) {
      s = stepAnim(s, IDLE, 1 / 60, ID).s;
      const w = weightsOf(s, ID);
      const sum = Object.entries(w).filter(([n]) => n !== 'talk_gesture').reduce((a, [, v]) => a + (v ?? 0), 0);
      expect(sum).toBeCloseTo(1, 9);
    }
  });

  /** 从 tokenStart 那一帧起按 (dt, wallDt) 连续步进，返回到 tokenEnd 为止累计的墙钟 */
  function tokenWallTime(dt: number, wallDt: number): number {
    const r0 = stepAnim(initAnim(IDLE), { ...IDLE, tokenRequested: true }, dt, ID, wallDt);
    expect(r0.events).toEqual(['tokenStart']);
    let s = r0.s;
    let wall = 0;
    for (let k = 0; k < 1000; k++) {
      const r = stepAnim(s, IDLE, dt, ID, wallDt);
      s = r.s;
      wall += wallDt;
      if (r.events.includes('tokenEnd')) return wall;
    }
    throw new Error('信物未结束');
  }

  it('P5 R4：8 fps（dt = wallDt = 0.125）下 4.5 s 信物按墙钟在一帧误差内结束', () => {
    expect(dur).toBe(4.5);
    const wall = tokenWallTime(0.125, 0.125);
    expect(wall).toBeGreaterThanOrEqual(dur - 1e-9);
    expect(wall).toBeLessThanOrEqual(dur + 0.125 + 1e-9);
  });

  it('P5 R4：dt 夹到 0.1、wallDt 0.25 时仍按墙钟结束（不被拉长到 dur / 0.1 帧）', () => {
    const wall = tokenWallTime(0.1, 0.25);
    expect(wall).toBeGreaterThanOrEqual(dur - 1e-9);
    expect(wall).toBeLessThanOrEqual(dur + 0.25 + 1e-9);
  });
});

describe('actionMachine 交谈', () => {
  it('talkW 在 0.3 s 内趋近 1，关掉后回 0', () => {
    let s = run(initAnim(IDLE), { ...IDLE, talking: true }, CREW_ANIM.fade.talk + 0.02).s;
    expect(s.talkW).toBe(1);
    expect(weightsOf(s, ID).talk_gesture).toBe(1);
    s = run(s, IDLE, CREW_ANIM.fade.talk + 0.02).s;
    expect(s.talkW).toBe(0);
  });
  it('sleep 时无效；信物期间目标 0', () => {
    expect(run(initAnim(SLEEP), { ...SLEEP, talking: true }, 2).s.talkW).toBe(0);
    let s = run(initAnim(IDLE), { ...IDLE, talking: true }, 1).s;
    s = run(s, { ...IDLE, talking: true, tokenRequested: true }, 0.5).s;
    expect(s.token).not.toBeNull();
    expect(s.talkW).toBe(0);
  });
});

describe('walkTimeScale / turnToward / crewAnimRate', () => {
  it('v = 1.6、scale 0.91–1.06：步长 × timeScale 与移动速度误差 < 1%', () => {
    for (let scale = 0.91; scale <= 1.06 + 1e-9; scale += 0.01) {
      const ts = walkTimeScale(1.6, scale);
      expect(Math.abs(CREW_RIG.walk.speed * scale * ts - 1.6) / 1.6).toBeLessThan(0.01);
    }
    for (const h of Object.values(CREW_RIG.height)) {
      const scale = h / CREW_RIG.baseHeight;
      expect(Math.abs(CREW_RIG.walk.speed * scale * walkTimeScale(1.6, scale) - 1.6) / 1.6).toBeLessThan(0.01);
    }
  });

  it('turnToward 跨 ±π 走最短路径、不超调、收敛', () => {
    let cur = 3.0;
    const target = -3.0;
    let gap = Math.abs(wrapAngle(target - cur));
    expect(gap).toBeCloseTo(2 * Math.PI - 6, 9);
    for (let k = 0; k < 120; k++) {
      const next = turnToward(cur, target, 1 / 60, CREW_ANIM.turnRate);
      const d0 = wrapAngle(target - cur);
      const d1 = wrapAngle(target - next);
      expect(Math.abs(d1)).toBeLessThanOrEqual(Math.abs(d0) + 1e-12);
      if (Math.abs(d1) > 1e-9) expect(Math.sign(d1)).toBe(Math.sign(d0));
      // 走 +π 方向（越过 π 折回负值），不会穿过 0
      expect(Math.abs(next)).toBeGreaterThan(2.9);
      cur = next;
    }
    gap = Math.abs(wrapAngle(target - cur));
    expect(gap).toBeLessThan(1e-3);
  });

  it('crewAnimRate 四档：外观 0 / 本舱舱室镜头或跟随 60 / 全景或本层 20 / 其余 5；监控墙取最大', () => {
    const snap = { room: 'mess' as const, deck: 'B' as const };
    const { close, wide, far } = CREW_ANIM.lod;
    expect(crewAnimRate(ID, [EXTERIOR_SHOT], snap, 'exterior')).toBe(0);
    expect(crewAnimRate(ID, [roomShotState('mess', 1)], snap, 'cutaway')).toBe(close);
    expect(crewAnimRate(ID, [followShotState(ID)], { room: null, deck: 'C' }, 'cutaway')).toBe(close);
    expect(crewAnimRate(ID, [CUTAWAY_SHOT], snap, 'cutaway')).toBe(wide);
    expect(crewAnimRate(ID, [deckShotState('B')], snap, 'cutaway')).toBe(wide);
    expect(crewAnimRate(ID, [deckShotState('A')], snap, 'cutaway')).toBe(far);
    expect(crewAnimRate(ID, [roomShotState('cold_store', 0)], snap, 'cutaway')).toBe(far);
    expect(crewAnimRate(ID, [followShotState('lu_ye')], snap, 'cutaway')).toBe(far);
    expect(crewAnimRate(ID, [roomShotState('cold_store', 0), deckShotState('B'), roomShotState('bridge', 0)], snap, 'cutaway')).toBe(wide);
    expect(crewAnimRate(ID, [roomShotState('cold_store', 0), roomShotState('mess', 0), CUTAWAY_SHOT], snap, 'cutaway')).toBe(close);
    expect(6 * wide).toBeLessThanOrEqual(150);
  });
});
