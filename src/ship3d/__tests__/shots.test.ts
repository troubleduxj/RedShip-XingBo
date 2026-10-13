import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { feedLayout } from '../scene/monitor/feedLayout';
import {
  CAMERAS, EXTERIOR_IDS, FEED_ASPECT, LAYERS, NEAR_MIN, NO_SAFE, ROOMS, ROOM_IDS, SHIP_BOUNDS, VIEW_DECKS, cutawayShot, deckShot, exteriorShot,
  roomCenter, roomShot, roomsOnDeck, shotNdc, type SafeArea, type Shot, type Vec3,
} from '../ship.config';

const LANDSCAPE = 16 / 9;
const PORTRAIT = 9 / 16;

function cameraFor(shot: Shot, aspect: number): THREE.PerspectiveCamera {
  const cam = new THREE.PerspectiveCamera(shot.fov, aspect, shot.near ?? CAMERAS.near, CAMERAS.far);
  cam.position.set(...shot.pos);
  cam.lookAt(new THREE.Vector3(...shot.target));
  cam.updateMatrixWorld(true);
  cam.updateProjectionMatrix();
  return cam;
}

function ndc(cam: THREE.PerspectiveCamera, p: Vec3): THREE.Vector3 {
  return new THREE.Vector3(...p).project(cam);
}

function corners(x: number[], y: number[], z: number[]): Vec3[] {
  const out: Vec3[] = [];
  for (const a of x) for (const b of y) for (const c of z) out.push([a, b, c]);
  return out;
}

describe('CAM-SEC-01 全舰剖面', () => {
  const cases: [string, number, SafeArea][] = [
    ['横屏（避开播报条 + ShipMap）', LANDSCAPE, CAMERAS.safe.landscape],
    ['竖屏监控画面', FEED_ASPECT, CAMERAS.safe.feed],
    // 监控墙实际版面（letterbox 取整后的画幅）里每一路的宽高比
    ...[0, 1, 2].map((i): [string, number, SafeArea] => {
      const f = feedLayout(421, 749).feeds[i];
      return [`竖屏监控墙第 ${i + 1} 路（421×749 画幅）`, f.w / f.h, CAMERAS.safe.feed];
    }),
    ['竖屏单视图', PORTRAIT, CAMERAS.safe.feed],
  ];
  it.each(cases)('%s：取景框 x −4 → 46、y −7 → 9.8 在安全区内；near 截到 z = 9 之前', (_, aspect, safe) => {
    const s = cutawayShot(aspect, safe);
    const cam = cameraFor(s, aspect);
    const c = CAMERAS.cutaway;
    for (const p of corners(c.x, c.y, [-7, c.faceZ])) {
      const n = ndc(cam, p);
      expect(Math.abs(n.x), `${p}`).toBeLessThanOrEqual(1);
      expect(n.y, `${p} top`).toBeLessThanOrEqual(1 - 2 * safe.top);
      expect(n.y, `${p} bottom`).toBeGreaterThanOrEqual(-1 + 2 * safe.bottom);
    }
    // 机位略高于看点，从 +z 正面看
    expect(s.pos[1]).toBeGreaterThan(s.target[1]);
    expect(s.pos[2]).toBeGreaterThan(9);
    expect(s.layers).toEqual([LAYERS.BASE, LAYERS.GLB, LAYERS.FRONT, LAYERS.NAME]);
    // 近裁面：z = 9 平面上视轴处的点恰在近裁面上，船中线 z = 0 在近裁面之后
    const f = new THREE.Vector3(...s.target).sub(new THREE.Vector3(...s.pos)).normalize();
    const t = (9 - s.pos[2]) / f.z;
    expect(shotNdc(s, aspect, [s.pos[0] + f.x * t, s.pos[1] + f.y * t, 9]).depth).toBeCloseTo(s.near!, 6);
    expect(shotNdc(s, aspect, [21, 0, 0]).depth).toBeGreaterThan(s.near!);
  });
});

describe('外观 4 机位：包住船体包围盒（x −11 → 45、y −7 → 9.8、z −14 → 14）', () => {
  const { min, max } = SHIP_BOUNDS;
  for (const id of EXTERIOR_IDS)
    for (const aspect of [LANDSCAPE, PORTRAIT, FEED_ASPECT])
      it(`${id} aspect ${aspect.toFixed(2)}`, () => {
        for (const t of [0, 3, 6, 9, 12, 18, 23.5, 31]) {
          const s = exteriorShot(id, aspect, t);
          expect(s.layers).toEqual([LAYERS.BASE, LAYERS.GLB, LAYERS.FRONT, LAYERS.NAME]);
          const cam = cameraFor(s, aspect);
          for (const p of corners([min[0], max[0]], [min[1], max[1]], [min[2], max[2]])) {
            const n = ndc(cam, p);
            expect(Math.abs(n.x), `t ${t} ${p}`).toBeLessThanOrEqual(1);
            expect(Math.abs(n.y), `t ${t} ${p}`).toBeLessThanOrEqual(1);
            expect(n.z, `t ${t} ${p} 在近 / 远裁面之间`).toBeLessThan(1);
            expect(n.z).toBeGreaterThan(-1);
          }
        }
      });

  it('掠飞沿 x 往返、环绕绕 (22, 0, 0) 水平转一周', () => {
    const a = exteriorShot('flyby', LANDSCAPE, 0);
    const b = exteriorShot('flyby', LANDSCAPE, 6);
    expect(b.pos[0] - a.pos[0]).toBeCloseTo(CAMERAS.exterior.flyby.amp, 6);
    expect(b.pos[2]).toBeCloseTo(a.pos[2], 9);
    const o0 = exteriorShot('orbit', LANDSCAPE, 0);
    const o1 = exteriorShot('orbit', LANDSCAPE, 10);
    expect(o0.target).toEqual([22, 0, 0]);
    expect(Math.hypot(o0.pos[0] - 22, o0.pos[2])).toBeCloseTo(Math.hypot(o1.pos[0] - 22, o1.pos[2]), 6);
    expect(o1.pos[0]).toBeGreaterThan(22 + 10);
  });
});

describe('楼层特写 CAM-A/B/C-00', () => {
  for (const d of VIEW_DECKS)
    for (const aspect of [LANDSCAPE, PORTRAIT, FEED_ASPECT])
      it(`${d} aspect ${aspect.toFixed(2)}：本层全部舱室中心入画，从船尾—右舷侧斜看`, () => {
        const s = deckShot(d, aspect);
        const cam = cameraFor(s, aspect);
        for (const r of roomsOnDeck(d)) {
          const n = ndc(cam, roomCenter(ROOMS[r]));
          expect(Math.abs(n.x), r).toBeLessThanOrEqual(1);
          expect(Math.abs(n.y), r).toBeLessThanOrEqual(1);
        }
        expect(s.pos[0]).toBeLessThan(s.target[0]);
        expect(s.pos[2]).toBeGreaterThan(7);
        expect(s.fov).toBe(aspect < 1 ? CAMERAS.deck.fovTall : CAMERAS.deck.fovWide);
        expect(s.layers).toContain(LAYERS.FRONT);
        expect(s.layers).toContain(LAYERS.NAME);
        expect(s.layers).not.toContain(LAYERS.MASK);
      });
});

/** 舱室机位 near 的期望值：沿视线到 z = nearZ 的距离 − 0.1，下限 NEAR_MIN（火种库机位 z 4.55 在 5.05 之后） */
function expectedNear(pos: Vec3, f: THREE.Vector3, nearZ: number): number {
  return Math.max(NEAR_MIN, (pos[2] - nearZ) / -f.z - 0.1);
}

describe('舱室机位', () => {
  it('near = 沿视线到 z = 5.05（逃生舱坞覆写 nearZ）的距离 − 0.1（下限 0.05）；layers 0 + 2 + 遮罩（不画前脸 / glb / 舱名牌）；舱室中心在画内', () => {
    expect(NEAR_MIN).toBe(0.05);
    for (const id of ROOM_IDS)
      ROOMS[id].cams.forEach((c, i) => {
        const s = roomShot(id, i, FEED_ASPECT);
        const f = new THREE.Vector3(...s.target).sub(new THREE.Vector3(...s.pos)).normalize();
        expect(s.near!).toBeCloseTo(expectedNear(s.pos, f, c.nearZ ?? 5.05), 9);
        if (c.nearZ !== undefined) expect(id).toBe('escape_bay');
        expect(s.layers).toEqual([LAYERS.BASE, LAYERS.DETAIL, LAYERS.MASK]);
        const n = shotNdc(s, FEED_ASPECT, s.target);
        expect(Math.abs(n.x)).toBeLessThan(1e-9);
        expect(n.depth).toBeGreaterThan(s.near!);
      });
  });
});

/** 原构图（无安全区）画面四角 + 上下沿中点：沿原视线深度 depth 处的世界坐标 */
function frameEdgePoints(s: Shot, aspect: number, depth = 6): Vec3[] {
  const cam = cameraFor(s, aspect);
  return [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1], [0, 1]].map(([x, y]) => {
    const p = new THREE.Vector3(x, y, 0.5).unproject(cam).sub(cam.position).normalize();
    const f = new THREE.Vector3(...s.target).sub(cam.position).normalize();
    const q = cam.position.clone().addScaledVector(p, depth / p.dot(f));
    return [q.x, q.y, q.z] as Vec3;
  });
}

describe('横屏安全区取景：楼层 / 舱室镜头整幅让出播报条（顶 9%）与 ShipMap（底 19%）', () => {
  const safe = CAMERAS.safe.landscape;
  function check(raw: Shot, fit: Shot) {
    expect(fit.pos).toEqual(raw.pos);
    expect(fit.fov).toBeGreaterThan(raw.fov);
    // 视线下俯，看点与机位等距
    const d0 = new THREE.Vector3(...raw.target).sub(new THREE.Vector3(...raw.pos));
    const d1 = new THREE.Vector3(...fit.target).sub(new THREE.Vector3(...fit.pos));
    expect(d1.length()).toBeCloseTo(d0.length(), 6);
    expect(d1.y / d1.length()).toBeLessThan(d0.y / d0.length());
    const cam = cameraFor(fit, LANDSCAPE);
    for (const p of frameEdgePoints(raw, LANDSCAPE)) {
      const n = ndc(cam, p);
      expect(Math.abs(n.x), `${p}`).toBeLessThanOrEqual(1 + 1e-6);
      expect(n.y, `${p} 上沿在播报条之下`).toBeLessThanOrEqual(1 - 2 * safe.top + 1e-3);
      expect(n.y, `${p} 下沿在 ShipMap 之上`).toBeGreaterThanOrEqual(-1 + 2 * safe.bottom - 1e-3);
    }
  }

  it('全部舱室机位：原画面四角与上下沿都落在安全区内；near 按新视线重算（仍截在 z 5.05 之前）', () => {
    for (const id of ROOM_IDS)
      ROOMS[id].cams.forEach((c, i) => {
        const raw = roomShot(id, i, LANDSCAPE);
        const fit = roomShot(id, i, LANDSCAPE, safe);
        check(raw, fit);
        const f = new THREE.Vector3(...fit.target).sub(new THREE.Vector3(...fit.pos)).normalize();
        expect(fit.near!).toBeCloseTo(expectedNear(fit.pos, f, c.nearZ ?? 5.05), 9);
      });
  });

  for (const d of VIEW_DECKS)
    it(`${d} 层楼层镜头：原画面整幅在安全区内，本层舱室中心不进 ShipMap`, () => {
      const fit = deckShot(d, LANDSCAPE, safe);
      check(deckShot(d, LANDSCAPE), fit);
      const cam = cameraFor(fit, LANDSCAPE);
      for (const r of roomsOnDeck(d)) expect(ndc(cam, roomCenter(ROOMS[r])).y, r).toBeGreaterThanOrEqual(-1 + 2 * safe.bottom);
    });

  it('安全区为 0 时原样返回（监控画面不变）', () => {
    expect(roomShot('mess', 0, FEED_ASPECT, NO_SAFE)).toEqual(roomShot('mess', 0, FEED_ASPECT));
    expect(deckShot('B', FEED_ASPECT, NO_SAFE)).toEqual(deckShot('B', FEED_ASPECT));
  });
});
