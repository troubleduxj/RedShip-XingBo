import { describe, expect, it } from 'vitest';
import { CABIN_OF, CREW_BODY } from '../crew.config';
import { computeShot, shotCutAndTag } from '../scene/CameraRig';
import { ShipWorld } from '../sim/scheduler';
import { followShotState } from '../stage/stageReducer';
import {
  CAMERAS, DOOR_LINE_Z, ELEVATOR, FEED_ASPECT, LAYERS, NO_SAFE, RIDE_SLOTS, ROOMS, ROOM_IDS, SHOT_LAYERS, SLAB_T, VIEW_DECKS, WAIT_SLOTS,
  deckFloorY, deckTopY, followShot, hullHalfWidth, roomShot, roomTagMode, shotNdc, type Shot, type Vec3,
} from '../ship.config';

const R = CREW_BODY.radius;
const BODY_H = CREW_BODY.length + 2 * R;
const HEAD = 1.5;
const ASPECTS = [16 / 9, 9 / 16, FEED_ASPECT];

function sample(a: Vec3, b: Vec3, n: number, f: (x: number, y: number, z: number) => boolean): boolean {
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    if (f(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t)) return true;
  }
  return false;
}

/** 线段 a→b 与竖直圆柱是否相交 */
function segHitsCylinder(a: Vec3, b: Vec3, cx: number, cz: number, r: number, y0: number, y1: number): boolean {
  return sample(a, b, 2000, (x, y, z) => y >= y0 && y <= y1 && Math.hypot(x - cx, z - cz) < r);
}

/** 被跟随者胶囊朝镜头一侧的表面点（前沿 / 左右沿 × 脚、腰、头顶）都在近裁面之后 */
function expectFollowerBehindNear(s: Shot, aspect: number, p: Vec3, label: string) {
  const near = s.near ?? CAMERAS.near;
  for (const [dx, dz] of [[0, R], [R, 0], [-R, 0], [0.7 * R, 0.7 * R], [-0.7 * R, 0.7 * R]])
    for (const h of [0.05, 0.9, BODY_H - 0.05]) {
      const d = shotNdc(s, aspect, [p[0] + dx, p[1] + h, p[2] + dz]).depth;
      expect(d, `${label} h ${h}`).toBeGreaterThan(near);
    }
}

describe('followShot · 走动', () => {
  it('机位 / 看点 / near 平面（§6）', () => {
    const p = { x: 14, y: deckFloorY('A'), z: 2 };
    const s = followShot(p, false, 16 / 9);
    expect(s.pos).toEqual([14, p.y + 1.8, 4.9 + 6.5]);
    expect(s.target).toEqual([14, p.y + 1.0, 1.5]);
    // 跟随镜头照常画前脸门框 / 门扇（只有舱室镜头不画）
    expect(s.layers).toEqual([LAYERS.BASE, LAYERS.DETAIL, LAYERS.FRONT]);
    expect(s.fov).toBe(CAMERAS.follow.fov.wide);
    expect(followShot(p, false, 9 / 16).fov).toBe(CAMERAS.follow.fov.tall);
    // 廊道上：机位随 p.z 外移
    expect(followShot({ x: 14, y: p.y, z: DOOR_LINE_Z.A }, false, 1).pos[2]).toBeCloseTo(DOOR_LINE_Z.A + 6.5, 9);
  });

  it('near 平面始终位于被跟随者之前（所有锚点 + 门线）', () => {
    const pts: Vec3[] = [];
    for (const id of ROOM_IDS) for (const a of ROOMS[id].anchors) pts.push(a.pos);
    for (const d of VIEW_DECKS) for (const x of [5, 15, 25, 33]) pts.push([x, deckFloorY(d), DOOR_LINE_Z[d]]);
    for (const aspect of ASPECTS)
      for (const p of pts) {
        const s = followShot({ x: p[0], y: p[1], z: p[2] }, false, aspect);
        expectFollowerBehindNear(s, aspect, p, `walk ${p}`);
        // near 截到 z = max(p.z + 0.8, 5.05)：视线上该平面的点恰在近裁面上
        const zc = Math.max(p[2] + 0.8, 5.05);
        const f = [s.target[0] - s.pos[0], s.target[1] - s.pos[1], s.target[2] - s.pos[2]];
        const t = (zc - s.pos[2]) / f[2];
        const onAxis: Vec3 = [s.pos[0] + f[0] * t, s.pos[1] + f[1] * t, zc];
        expect(shotNdc(s, aspect, onAxis).depth).toBeCloseTo(s.near!, 6);
      }
  });
});

describe('followShot · 电梯流程', () => {
  it('正对 −z 看进轿厢；carY 缺省为 p.y', () => {
    for (const d of VIEW_DECKS) {
      const y0 = deckFloorY(d);
      const s = followShot({ x: RIDE_SLOTS[0][0], y: y0, z: RIDE_SLOTS[0][2] }, true, 16 / 9);
      const e = CAMERAS.follow.elevator;
      expect(s.pos).toEqual([ELEVATOR.car.x, y0 + e.up, e.z]);
      expect(s.target).toEqual([ELEVATOR.car.x, y0 + e.look, ELEVATOR.car.z]);
      expect(followShot({ x: 24, y: y0, z: 3.25 }, true, 1, y0 + 1).pos[1]).toBeCloseTo(y0 + 1 + e.up, 9);
    }
  });

  it('近裁面在被跟随者之前：乘梯者截到 z = 5.0（廊道楼板前沿与门框在近裁面之前），候梯者截到 p.z + 0.8', () => {
    for (const aspect of ASPECTS)
      for (const d of VIEW_DECKS) {
        const y0 = deckFloorY(d);
        for (const [x, , z] of RIDE_SLOTS) {
          const s = followShot({ x, y: y0, z }, true, aspect);
          expectFollowerBehindNear(s, aspect, [x, y0, z], `${d} ride`);
          // 井门门楣（z 4.9、离地 2.1–2.4）被近裁面截掉
          expect(shotNdc(s, aspect, [ELEVATOR.car.x, y0 + 2.25, 4.95]).depth).toBeLessThan(s.near!);
        }
        for (const w of WAIT_SLOTS[d]) expectFollowerBehindNear(followShot({ x: w[0], y: w[1], z: w[2] }, true, aspect), aspect, w, `${d} wait`);
      }
  });

  /**
   * 乘梯：前排乘客头部（离地 1.5）、后排乘客头顶（离地 1.7，名牌是 DOM 叠层不计）的视线不被其余乘客挡住。
   * RIDE_SLOTS 前后排同列（间距 0.8、胶囊 0.7 宽），要让后排离地 1.5 的视线越过同列前排，
   * 机位得高于轿厢地板 4.8 m，视线会穿过上一层楼板——几何上不可行（见 FEAT-001 findings）。
   */
  it('乘梯：到每个乘客头部 / 头顶的视线不被其余乘客挡住', () => {
    for (const d of VIEW_DECKS) {
      const y0 = deckFloorY(d);
      RIDE_SLOTS.forEach(([rx, , rz], i) => {
        const cam = followShot({ x: rx, y: y0, z: rz }, true, 16 / 9).pos;
        const aim: Vec3 = [rx, y0 + (i >= 4 ? HEAD : 1.7), rz];
        RIDE_SLOTS.forEach(([ox, , oz], j) => {
          if (j === i) return;
          // 2×3：中排与同列前排只相距 0.8 m，1.7/1.5 越过头顶的办法不够用（原 2 排间距 1.6 m）。
          const midFrontSameCol = (i === 2 && j === 4) || (i === 3 && j === 5);
          if (midFrontSameCol) return;
          expect(segHitsCylinder(cam, aim, ox, oz, R, y0, y0 + BODY_H), `${d} ride ${i} ← ${j}`).toBe(false);
        });
      });
    }
  });

  it('对照：p3-plan 原机位 (carY + 1.6, z 10) 连后排头顶都会被同列前排挡住', () => {
    const y0 = deckFloorY('B');
    const [rx, , rz] = RIDE_SLOTS[0];
    const [ox, , oz] = RIDE_SLOTS[4];
    expect(segHitsCylinder([ELEVATOR.car.x, y0 + 1.6, 10], [rx, y0 + 1.7, rz], ox, oz, R, y0, y0 + BODY_H)).toBe(true);
  });

  it('候梯：被跟随者不被其余候梯者挡住', () => {
    for (const d of VIEW_DECKS) {
      const s = WAIT_SLOTS[d];
      s.forEach(([sx, y0, sz], i) => {
        const cam = followShot({ x: sx, y: y0, z: sz }, true, 16 / 9).pos;
        s.forEach(([wx, , wz], j) => {
          if (j !== i) expect(segHitsCylinder(cam, [sx, y0 + HEAD, sz], wx, wz, R, y0, y0 + BODY_H), `${d} wait ${i} ← ${j}`).toBe(false);
        });
      });
    }
  });

  it('视线不穿过上一层楼板（船壳内部分）', () => {
    for (const d of VIEW_DECKS) {
      const y0 = deckFloorY(d);
      const slab0 = deckTopY(d) - SLAB_T;
      for (const [x, , z] of [...RIDE_SLOTS, ...WAIT_SLOTS[d]]) {
        const cam = followShot({ x, y: y0, z }, true, 16 / 9).pos;
        const hit = sample(cam, [x, y0 + HEAD, z], 2000, (px, py, pz) => py >= slab0 && py <= slab0 + SLAB_T && Math.abs(pz) < hullHalfWidth(px, py));
        expect(hit, `${d} (${x}, ${z})`).toBe(false);
      }
    }
  });
});

describe('computeShot · 跟随镜头遮罩（P5 D14）', () => {
  it('舱内 idle：借用该舱 cams[0] 的 roomShot（SHOT_LAYERS.room、roomCut = 该舱、tagMode = 该舱 wide）', () => {
    const w = new ShipWorld(1);
    for (const a of w.crew) {
      const room = CABIN_OF[a.id];
      expect(a.state).toBe('idle');
      const shot = followShotState(a.id);
      expect(shot.id).toBe(`CAM-TRK-${a.id}`);
      for (const aspect of ASPECTS) {
        const s = computeShot(shot, aspect, w, 0);
        const r = roomShot(room, 0, aspect, NO_SAFE);
        expect(s.layers).toEqual(SHOT_LAYERS.room);
        expect(s.pos).toEqual(r.pos);
        expect(s.target).toEqual(r.target);
        expect(s.fov).toBe(r.fov);
      }
      // 横屏：与舱室镜头一样让出播报条与 ShipMap
      expect(computeShot(shot, 16 / 9, w, 0, 'landscape').target).toEqual(roomShot(room, 0, 16 / 9, CAMERAS.safe.landscape).target);
      expect(shotCutAndTag(shot, w)).toEqual({ roomCut: room, tagMode: roomTagMode(room, 0) });
    }
  });

  it('走廊 walking：close 层跟随机位，tagMode = self', () => {
    const w = new ShipWorld(1);
    const a = w.crew[0];
    a.state = 'walking';
    a.deck = 'A';
    a.pos = { x: 15, y: deckFloorY('A'), z: DOOR_LINE_Z.A };
    const shot = followShotState(a.id);
    const s = computeShot(shot, 16 / 9, w, 0);
    expect(s.layers).toEqual(SHOT_LAYERS.close);
    expect(s.pos).toEqual(followShot(a.pos, false, 16 / 9).pos);
    expect(shotCutAndTag(shot, w)).toEqual({ roomCut: null, tagMode: 'self' });
    // 舱内但在走动（未 idle）：仍是跟随机位
    a.deck = 'C';
    a.pos = { ...w.crew[1].pos };
    expect(computeShot(shot, 16 / 9, w, 0).layers).toEqual(SHOT_LAYERS.close);
  });

  it('电梯中：仍是井道机位，tagMode = self', () => {
    const w = new ShipWorld(1);
    const a = w.crew[0];
    const y0 = deckFloorY('B');
    a.state = 'riding';
    a.deck = 'B';
    a.pos = { x: RIDE_SLOTS[0][0], y: y0, z: RIDE_SLOTS[0][2] };
    const shot = followShotState(a.id);
    const s = computeShot(shot, 16 / 9, w, 0);
    const e = CAMERAS.follow.elevator;
    expect(s.layers).toEqual(SHOT_LAYERS.close);
    expect(s.pos[0]).toBe(ELEVATOR.car.x);
    expect(s.pos[2]).toBe(e.z);
    expect(s.pos[1]).toBeCloseTo(w.elevator.y + e.up, 9);
    expect(shotCutAndTag(shot, w).tagMode).toBe('self');
  });
});
