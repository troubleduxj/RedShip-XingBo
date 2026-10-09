import { describe, expect, it } from 'vitest';
import {
  CAMERAS, DECKS, FEED_ASPECT, ROOMS, SLAB_T, ROOM_FRONT_Z, ROOM_IDS, deckFloorY, hullInner, roomShot, roomsOnDeck, shotNdc, type RoomId, type Shot, type Vec3,
} from '../ship.config';
import { camSamples, corridorOuterZ, crewDoorFade, crewTagVisibleInRoom, isMasked, roomMaskEdges, shellOfRoom } from '../scene/interior/layout';

/**
 * 舱室镜头剖切面遮罩（用户选 2A）：边线按机位到本舱截面的上 / 下切线求出。
 * - 本舱内部（锚点头部、舱中心、后墙 3 × 3、挑高舱上下沿）全部不被盖住
 * - 上一层 / 下一层、船壳外全部盖住；火种库画面里的 C 层居住舱盖住
 * - 边线贴着本舱天花 / 地板前沿（不露缝）
 */
const LANDSCAPE = 16 / 9;
const CASES = ROOM_IDS.flatMap((id) =>
  ROOMS[id].cams.flatMap((_, i) => [
    [id, i, 'feed', FEED_ASPECT] as const,
    [id, i, 'landscape', LANDSCAPE] as const,
  ]),
);

function shotOf(id: RoomId, i: number, kind: 'feed' | 'landscape'): Shot {
  return kind === 'feed' ? roomShot(id, i, FEED_ASPECT) : roomShot(id, i, LANDSCAPE, CAMERAS.safe.landscape);
}

function dirOf(shot: Shot): Vec3 {
  const d: Vec3 = [shot.target[0] - shot.pos[0], shot.target[1] - shot.pos[1], shot.target[2] - shot.pos[2]];
  const l = Math.hypot(...d);
  return [d[0] / l, d[1] / l, d[2] / l];
}

function clipOf(shot: Shot, aspect: number) {
  const f = dirOf(shot);
  const r0: Vec3 = [-f[2], 0, f[0]];
  const rl = Math.hypot(...r0);
  const r: Vec3 = [r0[0] / rl, 0, r0[2] / rl];
  const u: Vec3 = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const t = Math.tan(((shot.fov / 2) * Math.PI) / 180);
  return { f, near: shot.near!, right: r.map((v) => v * t * aspect) as Vec3, up: u.map((v) => v * t) as Vec3 };
}

/** 与 RoomCutMask 相同：带近裁面（视线方向 + near + 画面右 / 上方向） */
function edgesOf(id: RoomId, shot: Shot, aspect: number) {
  return roomMaskEdges(id, shot.pos, (p) => shotNdc(shot, aspect, p), 64, 12, 0.2, clipOf(shot, aspect));
}

function visible(id: RoomId, shot: Shot, aspect: number, p: Vec3): boolean {
  const n = shotNdc(shot, aspect, p);
  return !isMasked(edgesOf(id, shot, aspect), n);
}

describe('RoomCutMask · 遮罩边线', () => {
  it.each(CASES)('%s 机位 %i（%s）：本舱采样点全部露出；画面内的上 / 下层点全部盖住', (id, i, kind, aspect) => {
    const shot = shotOf(id, i, kind);
    const e = edgesOf(id, shot, aspect);
    expect(e.top.length).toBeGreaterThan(8);
    expect(e.bottom.length).toBeGreaterThan(8);
    const s = shellOfRoom(ROOMS[id]);
    const cx = (s.x[0] + s.x[1]) / 2;
    const inside: Vec3[] = [
      ...camSamples(id),
      // 挑高舱 / 火种库：贴天花与贴地板的点（按实际竖向范围），后墙与中线
      ...[s.y[0] + 0.15, s.y[1] - 0.15].flatMap((y) => [[cx, y, (s.z[0] + s.z[1]) / 2] as Vec3, [cx, y, s.z[0] + 0.6] as Vec3]),
    ];
    for (const p of inside) {
      const n = shotNdc(shot, aspect, p);
      if (Math.abs(n.x) > 1 || Math.abs(n.y) > 1) continue;
      expect(isMasked(e, n), `${p.map((v) => v.toFixed(2))}`).toBe(false);
    }
    // 前脸外侧紧贴天花以上 / 地板以下（P3 前的画面里从这里看到上下层与船壳外）：在画面内则必被盖住。
    // 舱深处的天花以上不测：那里本来就被天花楼板挡住。
    const fz = s.z[1] - 0.05;
    for (const p of [[cx, s.y[1] + 0.3, fz] as Vec3, [cx, s.y[0] - 0.3, fz] as Vec3, [cx, s.y[1] + 1.5, fz + 0.1] as Vec3, [cx, s.y[0] - 1.5, fz + 0.1] as Vec3]) {
      const n = shotNdc(shot, aspect, p);
      if (n.depth <= 0 || Math.abs(n.x) > 1 || Math.abs(n.y) > 1) continue;
      expect(isMasked(e, n), `${id} ${p}`).toBe(true);
    }
  });

  it('不露缝：前脸天花 / 地板角（船壳没收进时就是切线点）在边线内侧，往外 1.5% 画高就进入遮罩', () => {
    let n = 0;
    for (const id of ROOM_IDS) {
      if (ROOMS[id].deck === 'V' || id === 'escape_bay') continue;
      const shot = roomShot(id, 0, FEED_ASPECT);
      const e = edgesOf(id, shot, FEED_ASPECT);
      const s = shellOfRoom(ROOMS[id]);
      const x = shot.pos[0];
      for (const [y, dir] of [[s.y[1], 1], [s.y[0], -1]] as const) {
        // 船壳在这一高度收进前脸之内时，角点不是切线点（切线落在弧形内衬上），跳过
        if (hullInner(x, y) < ROOM_FRONT_Z) continue;
        const c = shotNdc(shot, FEED_ASPECT, [x, y - dir * 1e-3, ROOM_FRONT_Z - 1e-3]);
        if (Math.abs(c.y) > 0.97 || Math.abs(c.x) > 1) continue;
        n++;
        expect(isMasked(e, c), `${id} ${dir}`).toBe(false);
        expect(isMasked(e, { x: c.x, y: c.y + dir * 0.03 }), `${id} ${dir} 外侧`).toBe(true);
      }
    }
    expect(n).toBeGreaterThan(10);
  });

  it.each(CASES)('%s 机位 %i（%s）：天花楼板被近裁面切开的夹层（从里面能看到上一层）全部盖住', (id, i, kind, aspect) => {
    const shot = shotOf(id, i, kind);
    const e = edgesOf(id, shot, aspect);
    const s = shellOfRoom(ROOMS[id]);
    const f = dirOf(shot);
    for (let k = 0; k <= 8; k++) {
      const x = s.x[0] + ((s.x[1] - s.x[0]) * k) / 8;
      for (const y of [s.y[1] + 0.02, s.y[1] + SLAB_T / 2, s.y[1] + SLAB_T - 0.02]) {
        if (f[2] > -1e-6) continue;
        // 近裁面上（深度 = near + 1 cm）的点
        const z = shot.pos[2] + (shot.near! + 0.01 - f[0] * (x - shot.pos[0]) - f[1] * (y - shot.pos[1])) / f[2];
        if (z > corridorOuterZ(ROOMS[id].deck === 'V' ? 'C' : (ROOMS[id].deck as 'A' | 'B' | 'C'), x)) continue;
        const n = shotNdc(shot, aspect, [x, y, z]);
        if (Math.abs(n.x) > 1 || Math.abs(n.y) > 1) continue;
        expect(isMasked(e, n), `${id} (${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)})`).toBe(true);
      }
    }
  });

  it('对照：聚变核心俯拍机位若不计近裁面，楼板夹层会从上沿露出来（i3 首轮截图里的那条缝）', () => {
    const shot = shotOf('core', 0, 'landscape');
    const f = dirOf(shot);
    const x = 5;
    // 楼板夹层内（天花 1.55 → 楼板顶 1.8）
    const y = ROOMS.core.y[1] - SLAB_T + 0.05;
    const z = shot.pos[2] + (shot.near! + 0.01 - f[0] * (x - shot.pos[0]) - f[1] * (y - shot.pos[1])) / f[2];
    const n = shotNdc(shot, LANDSCAPE, [x, y, z]);
    expect(isMasked(roomMaskEdges('core', shot.pos, (p) => shotNdc(shot, LANDSCAPE, p)), n)).toBe(false);
    expect(isMasked(edgesOf('core', shot, LANDSCAPE), n)).toBe(true);
  });

  it('船尾端面：横屏聚变核心画面左缘越过 x = 1（船壳外、看到星空）的部分被盖住，舱内不受影响', () => {
    const shot = shotOf('core', 0, 'landscape');
    const e = edgesOf('core', shot, LANDSCAPE);
    expect(e.side).toBeDefined();
    // 左缘中部：近裁面上 x < 1
    const x = e.side!.a + e.side!.b * -0.98 + e.side!.c * 0;
    expect(x).toBeLessThan(1);
    expect(isMasked(e, { x: -0.98, y: 0 })).toBe(true);
    expect(isMasked(e, { x: 0, y: 0 })).toBe(false);
  });

  it('火种库：C 层居住舱（上方）全部盖住；储存罐长廊露出', () => {
    for (const i of [0, 1]) {
      const shot = roomShot('vault', i, FEED_ASPECT);
      for (const c of roomsOnDeck('C').filter((r) => r.startsWith('cabin_'))) {
        const r = ROOMS[c];
        const p: Vec3 = [(r.x[0] + r.x[1]) / 2, deckFloorY('C') + 1.2, (r.z[0] + r.z[1]) / 2];
        const n = shotNdc(shot, FEED_ASPECT, p);
        if (n.depth <= 0 || Math.abs(n.x) > 1 || Math.abs(n.y) > 1) continue;
        expect(visible('vault', shot, FEED_ASPECT, p), c).toBe(false);
      }
      expect(visible('vault', shot, FEED_ASPECT, [19, -5.8, 0])).toBe(true);
    }
  });

  it('挑高舱不被切：舰桥 A 层高度（y 4.0）与聚变核心 C 层高度（y −3.8）露出', () => {
    for (let i = 0; i < ROOMS.bridge.cams.length; i++) {
      const shot = roomShot('bridge', i, FEED_ASPECT);
      const p: Vec3 = [shot.target[0], 4.0, Math.min(0, hullInner(shot.target[0], 4.0) - 0.3)];
      const n = shotNdc(shot, FEED_ASPECT, p);
      if (Math.abs(n.y) <= 1 && Math.abs(n.x) <= 1) expect(visible('bridge', shot, FEED_ASPECT, p), `bridge ${i}`).toBe(true);
    }
    for (let i = 0; i < ROOMS.core.cams.length; i++) {
      const shot = roomShot('core', i, FEED_ASPECT);
      const p: Vec3 = [5, -3.8, -2];
      const n = shotNdc(shot, FEED_ASPECT, p);
      if (Math.abs(n.y) <= 1 && Math.abs(n.x) <= 1) expect(visible('core', shot, FEED_ASPECT, p), `core ${i}`).toBe(true);
    }
    // 挑高舱的天花 / 地板 = 实际挑高范围
    expect(shellOfRoom(ROOMS.bridge).y[1]).toBe(DECKS.A.y[1]);
    expect(shellOfRoom(ROOMS.core).y[0]).toBe(DECKS.C.y[0]);
  });
});

describe('舱室镜头船员跨门淡出', () => {
  const { full, gone } = CAMERAS.room.crewFade;
  it('离前脸 ≥ full 完全可见、≤ gone 完全隐藏、中间单调', () => {
    expect(crewDoorFade(ROOM_FRONT_Z - full)).toBe(1);
    expect(crewDoorFade(ROOM_FRONT_Z - full - 2)).toBe(1);
    expect(crewDoorFade(ROOM_FRONT_Z - gone)).toBe(0);
    expect(crewDoorFade(6.05)).toBe(0);
    let prev = 1;
    for (let z = ROOM_FRONT_Z - full; z <= ROOM_FRONT_Z; z += 0.05) {
      const f = crewDoorFade(z);
      expect(f).toBeLessThanOrEqual(prev + 1e-12);
      prev = f;
    }
  });

  it('隐藏时胶囊前沿仍在舱室镜头近裁面（z 5.05）之前：跨门的人不会被近裁面切开', () => {
    expect(ROOM_FRONT_Z - gone + 0.35).toBeLessThanOrEqual(CAMERAS.room.nearZ);
  });

  it('全部锚点都在完全可见区（站在锚点上的人不会被淡掉）', () => {
    for (const id of ROOM_IDS) for (const a of ROOMS[id].anchors) expect(crewDoorFade(a.pos[2]), `${id}/${a.id}`).toBe(1);
  });

  it('名牌：本舱内可见；上下层 / 廊道上的人隐藏', () => {
    const a = ROOMS.mess.anchors[0].pos;
    expect(crewTagVisibleInRoom('mess', { y: a[1], z: a[2] })).toBe(true);
    expect(crewTagVisibleInRoom('mess', { y: deckFloorY('A'), z: 0 })).toBe(false);
    expect(crewTagVisibleInRoom('mess', { y: deckFloorY('C'), z: 0 })).toBe(false);
    expect(crewTagVisibleInRoom('mess', { y: a[1], z: 6.05 })).toBe(false);
    // 挑高舰桥：A 层挑台高度的人仍算本舱
    expect(crewTagVisibleInRoom('bridge', { y: deckFloorY('A'), z: 0 })).toBe(true);
  });
});
