import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CREW_BODY } from '../crew.config';
import { CAMERAS, ELEVATOR, FEED_ASPECT, RIDE_SLOTS, cutawayShot, followShot, shotNdc, type CrewId, type DeckId, type Vec3 } from '../ship.config';
import { dampFactor, stepCamera } from '../scene/cameraStep';
import { Elevator } from '../sim/elevator';

const ASPECTS = [16 / 9, FEED_ASPECT];
/** 真 GPU 60 fps 与 swiftshader 截断帧长 0.1 s */
const DTS = [1 / 60, 0.1];
const RIDER: CrewId = 'a_li';
const R = CREW_BODY.radius;
const BODY_H = CREW_BODY.length + 2 * R;

interface Frame {
  y: number;
  v: number;
}

/** 用真实电梯模拟一趟乘梯，返回逐帧轿厢 y / v（从关门出发到到站开门） */
function ride(from: DeckId, to: DeckId, dt: number): Frame[] {
  const e = new Elevator(from);
  expect(e.request(RIDER, from, to)).toBe(true);
  for (let i = 0; i < 20000 && !e.isBoardable(RIDER); i++) e.update(dt);
  e.board(RIDER);
  const out: Frame[] = [{ y: e.y, v: e.v }];
  for (let i = 0; i < 20000 && !e.isArrived(RIDER); i++) {
    e.update(dt);
    out.push({ y: e.y, v: e.v });
  }
  expect(e.isArrived(RIDER)).toBe(true);
  return out;
}

/** 按 CameraRig 的规则推进镜头（乘梯：carY = 轿厢 y），回调每帧镜头 / 目标机位 / 被跟随者脚底 */
function track(frames: Frame[], slot: Vec3, aspect: number, dt: number, carry: boolean, start: { pos: Vec3; target: Vec3 } | null, onFrame: (pos: THREE.Vector3, goal: Vec3, feet: Vec3, near: number) => void) {
  const k = dampFactor(CAMERAS.damping, dt);
  const g0 = followShot({ x: slot[0], y: frames[0].y, z: slot[2] }, true, aspect, frames[0].y);
  const pos = new THREE.Vector3(...(start?.pos ?? g0.pos));
  const target = new THREE.Vector3(...(start?.target ?? g0.target));
  for (let i = 1; i < frames.length; i++) {
    const p: Vec3 = [slot[0], frames[i].y, slot[2]];
    const goal = followShot({ x: p[0], y: p[1], z: p[2] }, true, aspect, frames[i].y);
    stepCamera(pos, target, goal, carry ? frames[i].y - frames[i - 1].y : 0, k);
    onFrame(pos, goal.pos, p, goal.near!);
  }
}

describe('跟随乘梯镜头（运行中）', () => {
  it('匀速段：镜头与被跟随者相对位置保持在设计偏移 2 cm 内；near 平面始终在被跟随者之前', () => {
    for (const dt of DTS) {
      for (const [from, to] of [['C', 'A'], ['A', 'C']] as [DeckId, DeckId][]) {
        const frames = ride(from, to, dt);
        const vmax = Math.max(...frames.map((f) => Math.abs(f.v)));
        expect(vmax, `dt ${dt} 达到运行速度`).toBeGreaterThan(0.95 * ELEVATOR.speed);
        for (const aspect of ASPECTS)
          RIDE_SLOTS.forEach((slot, i) => {
            let maxErr = 0;
            track(frames, slot, aspect, dt, true, null, (pos, goal, feet, near) => {
              maxErr = Math.max(maxErr, pos.distanceTo(new THREE.Vector3(...goal)));
              const shot = { pos: [pos.x, pos.y, pos.z] as Vec3, target: [ELEVATOR.car.x, feet[1] + 1.0, ELEVATOR.car.z] as Vec3, fov: 50, layers: [] };
              for (const h of [0.05, BODY_H / 2, BODY_H - 0.05]) expect(shotNdc(shot, aspect, [feet[0], feet[1] + h, feet[2] + R]).depth).toBeGreaterThan(near);
            });
            expect(maxErr, `${from}→${to} dt ${dt} slot ${i}`).toBeLessThan(0.02);
          });
      }
    }
  });

  it('对照：只对绝对位置阻尼时，匀速段镜头落后 > 0.3 m（本测试能抓住滞后问题）', () => {
    const dt = 1 / 60;
    const frames = ride('C', 'A', dt);
    let maxErr = 0;
    track(frames, RIDE_SLOTS[0], 16 / 9, dt, false, null, (pos, goal) => {
      maxErr = Math.max(maxErr, Math.abs(pos.y - goal[1]));
    });
    expect(maxErr).toBeGreaterThan(0.3);
  });

  it('乘梯途中从剖面全景切入跟随：误差单调减小，无跳切，3 s 内收敛到 5%', () => {
    for (const dt of DTS) {
      const k = dampFactor(CAMERAS.damping, dt);
      const frames = ride('C', 'A', dt);
      for (const aspect of ASPECTS) {
        const c = cutawayShot(aspect);
        const prev = new THREE.Vector3(...c.pos);
        const d0 = prev.distanceTo(new THREE.Vector3(...followShot({ x: RIDE_SLOTS[0][0], y: frames[0].y, z: RIDE_SLOTS[0][2] }, true, aspect).pos));
        let prevErr = Infinity;
        let t = 0;
        let errAt3s = Infinity;
        // 行程只有 ~7 s：到站后再停 3 s
        const last = frames[frames.length - 1];
        const all = [...frames, ...Array.from({ length: Math.ceil(3 / dt) }, () => ({ y: last.y, v: 0 }))];
        track(all, RIDE_SLOTS[0], aspect, dt, true, { pos: c.pos, target: c.target }, (pos, goal) => {
          t += dt;
          const err = pos.distanceTo(new THREE.Vector3(...goal));
          expect(err, `aspect ${aspect} dt ${dt}`).toBeLessThanOrEqual(prevErr + 1e-9);
          expect(pos.distanceTo(prev)).toBeLessThanOrEqual(k * prevErr + ELEVATOR.speed * dt + 1e-6);
          prev.copy(pos);
          prevErr = err;
          if (t <= 3 + 1e-9) errAt3s = err;
        });
        expect(errAt3s, `aspect ${aspect} dt ${dt}`).toBeLessThan(0.05 * d0);
      }
    }
  });
});
