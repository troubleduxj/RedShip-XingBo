import { describe, expect, it } from 'vitest';
import {
  CAMERAS, DECKS, FEED_ASPECT, NO_SAFE, ROOMS, SLAB_T, ROOM_FRONT_Z, ROOM_IDS, deckFloorY, fitSafeFrame, hullInner, isCrewCabin, roomShot, roomsOnDeck, shotNdc,
  type RoomId, type SafeArea, type Shot, type Vec2, type Vec3,
} from '../ship.config';
import {
  camSamples, corridorOuterZ, crewDoorFade, crewTagVisibleInRoom, isMasked, occluders, roomFrontZ, roomMaskEdges, segmentBox, shellOfRoom, sideMasked,
  slabDefs, STERN_PLATE,
} from '../scene/interior/layout';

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

/** P3 旧机位（对照用例）：横屏安全区取景，near = 沿视线到 z 5.05 的距离 − 0.1 */
function legacyShot(pos: Vec3, target: Vec3, fov: number): Shot {
  const fit = fitSafeFrame(pos, target, fov, CAMERAS.safe.landscape);
  const d: Vec3 = [fit.target[0] - pos[0], fit.target[1] - pos[1], fit.target[2] - pos[2]];
  const fz = d[2] / Math.hypot(...d);
  return { pos, target: fit.target, fov: fit.fov, near: (pos[2] - CAMERAS.room.nearZ) / -fz - CAMERAS.room.nearGap, layers: [] };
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
    // 住舱官方 wide 站在前脸内侧：眼在舱截面内，切线折线本来就是空的，其它舱仍要求上/下沿
    if (!(isCrewCabin(id) && i === 0)) {
      expect(e.top.length).toBeGreaterThan(8);
      expect(e.bottom.length).toBeGreaterThan(8);
    }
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
    // P4 机位贴近前脸：机位正前方的前脸角在画外，沿前脸取若干站位，在画内（且不在 side 遮罩里）的才测
    let n = 0;
    for (const [id, i, kind, aspect] of CASES) {
      if (ROOMS[id].deck === 'V' || id === 'escape_bay') continue;
      {
        const shot = shotOf(id, i, kind);
        const e = edgesOf(id, shot, aspect);
        const s = shellOfRoom(ROOMS[id]);
        for (let k = 1; k < 16; k++) {
          const x = s.x[0] + ((s.x[1] - s.x[0]) * k) / 16;
          for (const [y, dir] of [[s.y[1], 1], [s.y[0], -1]] as const) {
            // 船壳在这一高度收进前脸之内时，角点不是切线点（切线落在弧形内衬上），跳过
            if (hullInner(x, y) < ROOM_FRONT_Z) continue;
            const c = shotNdc(shot, aspect, [x, y - dir * 1e-3, ROOM_FRONT_Z - 1e-3]);
            if (c.depth <= shot.near! || Math.abs(c.y) > 0.97 || Math.abs(c.x) > 1 || sideMasked(e.side!, c)) continue;
            // 只测切线点就是前脸角的站位：同一站位截面上其余点都在角点视线之内
            n++;
            expect(isMasked(e, c), `${id} ${i} x ${x} ${dir}`).toBe(false);
            expect(isMasked(e, { x: c.x, y: c.y + dir * 0.03 }), `${id} ${i} x ${x} ${dir} 外侧`).toBe(true);
          }
        }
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

  it('对照：聚变核心俯拍机位若不计近裁面，楼板夹层会从上沿露出来（i3 首轮截图里的那条缝；P3 机位）', () => {
    // P4 机位贴近前脸、近裁面截不到天花楼板；用 P3 CAM-B-01（5.0, 0.8, 8.5）→（5.0, −1.7, −1.0）fov 54 复现
    const shot = legacyShot([5.0, 0.8, 8.5], [5.0, -1.7, -1.0], 54);
    const f = dirOf(shot);
    const x = 5;
    // 楼板夹层内（天花 1.55 → 楼板顶 1.8）
    const y = ROOMS.core.y[1] - SLAB_T + 0.05;
    const z = shot.pos[2] + (shot.near! + 0.01 - f[0] * (x - shot.pos[0]) - f[1] * (y - shot.pos[1])) / f[2];
    const n = shotNdc(shot, LANDSCAPE, [x, y, z]);
    expect(isMasked(roomMaskEdges('core', shot.pos, (p) => shotNdc(shot, LANDSCAPE, p)), n)).toBe(false);
    expect(isMasked(edgesOf('core', shot, LANDSCAPE), n)).toBe(true);
  });

  it('折线点数不超过着色器数组（RoomCutMask N = 64，站位 60 + 端面封口 ≤ 4）', () => {
    for (const [id, i, kind, aspect] of CASES) {
      const shot = shotOf(id, i, kind);
      const e = roomMaskEdges(id, shot.pos, (p) => shotNdc(shot, aspect, p), 60, 12, 0.2, clipOf(shot, aspect));
      expect(e.top.length, id).toBeLessThanOrEqual(64);
      expect(e.bottom.length, id).toBeLessThanOrEqual(64);
    }
  });

  it('船尾挡板：在所有舱室船尾隔墙之后，盖住整个船体截面；船尾端舱室镜头里从 x = 1 外穿过的视线都打在挡板上', () => {
    const P = STERN_PLATE;
    for (const id of ROOM_IDS) expect(P.x, id).toBeLessThan(shellOfRoom(ROOMS[id]).x[0]);
    expect(P.y[0]).toBeLessThan(-7);
    expect(P.y[1]).toBeGreaterThan(9.8);
    for (const [id, kind, aspect] of [['engine_control', 'landscape', LANDSCAPE], ['core', 'landscape', LANDSCAPE], ['engine_control', 'feed', FEED_ASPECT]] as const) {
      const shot = shotOf(id, 0, kind);
      const c = clipOf(shot, aspect);
      // 画面四边各 9 个点的视线：若越过 x = 1，则与挡板平面的交点落在挡板之内
      for (let k = 0; k <= 8; k++)
        for (const [x, y] of [[-1, -1 + k / 4], [1, -1 + k / 4], [-1 + k / 4, -1], [-1 + k / 4, 1]]) {
          const d: Vec3 = [0, 1, 2].map((j) => c.f[j] + c.right[j] * x + c.up[j] * y) as Vec3;
          if (d[0] >= 0) continue;
          const t = (P.x - shot.pos[0]) / d[0];
          // 越过 x = 1 之前已打到本舱地板 / 天花（P4 机位俯拍时画面左下角先落到核心坑底）
          const s = shellOfRoom(ROOMS[id]);
          const tFloor = d[1] < 0 ? (s.y[0] - shot.pos[1]) / d[1] : Infinity;
          const tCeil = d[1] > 0 ? (s.y[1] - shot.pos[1]) / d[1] : Infinity;
          if (Math.min(tFloor, tCeil) < t) continue;
          const yy = shot.pos[1] + d[1] * t;
          const zz = shot.pos[2] + d[2] * t;
          // 越过 x = 1 之前已离开画面纵深；或几乎平行于挡板、早已打到地板 / 天花（> 25 m）
          if (zz > 9 || t > 25) continue;
          expect(yy, `${id} ${x},${y}`).toBeGreaterThan(P.y[0]);
          expect(yy).toBeLessThan(P.y[1]);
          expect(zz).toBeGreaterThan(P.z[0]);
        }
    }
  });

  it('船尾端面：横屏聚变核心画面左缘越过 x = 1（船壳外、看到星空）的部分被盖住，舱内不受影响', () => {
    const shot = shotOf('core', 0, 'landscape');
    const e = edgesOf('core', shot, LANDSCAPE);
    expect(e.side).toBeDefined();
    // 左缘：视线在前脸 z 4.9 上已越过 x = 1 → 盖住；画面中央露出
    expect(sideMasked(e.side!, { x: -0.95, y: -0.5 })).toBe(true);
    expect(isMasked(e, { x: -0.95, y: -0.5 })).toBe(true);
    expect(isMasked(e, { x: 0, y: 0 })).toBe(false);
    // 船尾端面外的点（x 0.5，前脸外侧 z 5.2）投影进画面后必被盖住
    const n = shotNdc(shot, LANDSCAPE, [0.5, -2, 4.95]);
    if (Math.abs(n.x) <= 1 && Math.abs(n.y) <= 1) expect(isMasked(e, n)).toBe(true);
  });

  it('火种库：C 层居住舱（上方）全部盖住；储存罐长廊露出', () => {
    for (const i of [0, 1]) {
      const shot = roomShot('vault', i, FEED_ASPECT);
      for (const c of roomsOnDeck('C').filter((r) => r.startsWith('cabin_'))) {
        const r = ROOMS[c];
        const p: Vec3 = [(r.x[0] + r.x[1]) / 2, deckFloorY('C') + 1.2, (r.z[0] + r.z[1]) / 2];
        const n = shotNdc(shot, FEED_ASPECT, p);
        if (n.depth <= 0 || Math.abs(n.x) > 1 || Math.abs(n.y) > 1) continue;
        // P4 机位 z 4.4 在火种库前沿之外、低于天花：仰视穿过前沿开口的视线会先打到 C 层楼板底面（被墙挡住也算不可见）
        expect(!visible('vault', shot, FEED_ASPECT, p) || occludedBySolid(shot, p), c).toBe(true);
      }
      expect(visible('vault', shot, FEED_ASPECT, [19, -5.8, 0])).toBe(true);
    }
  });

  it('挑高舱不被切：舰桥 A 层高度（y 4.0）与聚变核心 C 层高度（y −3.8）露出', () => {
    for (let i = 0; i < ROOMS.bridge.cams.length; i++) {
      const shot = roomShot('bridge', i, FEED_ASPECT);
      // 取舰桥内衬段（x ≤ bridgeCanopyX）内离看点最近的 x
      const x = Math.min(shot.target[0], 40);
      const p: Vec3 = [x, 4.0, Math.min(0, hullInner(x, 4.0) - 0.3)];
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

/**
 * P4 §2.2 规则 3–4：只拍一间舱 + 主体入画（两种 aspect：横屏安全区取景、监控画面）。
 * 横屏的 NDC y 先换回「安全区内的原构图坐标」（顶 9% 播报条、底 19% ShipMap 之间映射到 [−1, 1]）再比较。
 */
const SOLID = occluders().filter((o) => o.kind === 'solid');
const GX = 40;
const GY = 24;

function safeOf(kind: 'feed' | 'landscape'): SafeArea {
  return kind === 'feed' ? NO_SAFE : CAMERAS.safe.landscape;
}
/** NDC → 安全区内原构图坐标 */
function frameY(y: number, safe: SafeArea): number {
  return (y - (safe.bottom - safe.top)) / (1 - safe.top - safe.bottom);
}
const SLABS = slabDefs();
function inPoly(poly: Vec2[], x: number, z: number): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i];
    const [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}
/** 线段 a → b（参数 t0 → t1）穿过某层楼板（顶面 / 底面平面上的交点在楼板轮廓内、不在开洞内） */
function crossesSlab(a: Vec3, b: Vec3, t0: number, t1: number): boolean {
  for (const s of SLABS)
    for (const y of [s.y, s.y - SLAB_T]) {
      const dy = b[1] - a[1];
      if (Math.abs(dy) < 1e-12) continue;
      const t = (y - a[1]) / dy;
      if (t < t0 || t > t1) continue;
      const x = a[0] + (b[0] - a[0]) * t;
      const z = a[2] + (b[2] - a[2]) * t;
      if (inPoly(s.outline, x, z) && !s.holes.some((h) => inPoly(h, x, z))) return true;
    }
  return false;
}
/** 视线 cam → p 在近裁面之后被墙 / Filler / 横隔墙 / 楼板挡住（p 前 0.05 m 截止） */
function occludedBySolid(shot: Shot, p: Vec3): boolean {
  const d = Math.hypot(p[0] - shot.pos[0], p[1] - shot.pos[1], p[2] - shot.pos[2]);
  const t0 = Math.min(1, shot.near! / d);
  const t1 = 1 - 0.05 / d;
  return SOLID.some((o) => segmentBox(shot.pos, p, o.min, o.max, t0, t1)) || crossesSlab(shot.pos, p, t0, t1);
}
/** 舱室的中心 + 后墙 3 × 3 采样点（与 camSamples 同法，不含锚点） */
function roomPoints(id: RoomId): Vec3[] {
  return camSamples(id).slice(ROOMS[id].anchors.length);
}
/** 与本舱竖向范围重叠、x 范围不重叠的舱（同层邻舱 + 挑高舱的上下邻舱） */
function otherRooms(id: RoomId): RoomId[] {
  const s = shellOfRoom(ROOMS[id]);
  return ROOM_IDS.filter((o) => {
    if (o === id) return false;
    const t = shellOfRoom(ROOMS[o]);
    return t.y[0] < s.y[1] - 1e-6 && t.y[1] > s.y[0] + 1e-6 && (t.x[1] <= s.x[0] + 1e-6 || t.x[0] >= s.x[1] - 1e-6);
  });
}
const COVER_MAX = { wide: 0.3, detail: 0.4, vault: 0.25 };

describe('RoomCutMask · P4 只拍一间舱 + 主体入画', () => {
  it.each(CASES)('%s 机位 %i（%s）：side 范围 = 本舱 x 内缩 sideInset；前脸平面 = roomFrontZ', (id, i, kind, aspect) => {
    const shot = shotOf(id, i, kind);
    const e = edgesOf(id, shot, aspect);
    const s = shellOfRoom(ROOMS[id]);
    expect(e.side).toBeDefined();
    expect(e.side!.x0).toBeCloseTo(Math.max(s.x[0] + CAMERAS.room.sideInset, 1), 9);
    expect(e.side!.x1).toBeCloseTo(Math.min(s.x[1] - CAMERAS.room.sideInset, 44), 9);
    expect(e.side!.planeZ).toBe(roomFrontZ(ROOMS[id]));
    if (id === 'vault') expect(e.side!.planeZ).toBe(4);
  });

  it.each(CASES)('%s 机位 %i（%s）：40 × 24 网格——未遮罩视线的前脸交点在本舱 x 内；遮罩覆盖率达标', (id, i, kind, aspect) => {
    const shot = shotOf(id, i, kind);
    const e = edgesOf(id, shot, aspect);
    const c = clipOf(shot, aspect);
    const sd = e.side!;
    let masked = 0;
    for (let a = 0; a < GX; a++)
      for (let b = 0; b < GY; b++) {
        const n = { x: -1 + (2 * (a + 0.5)) / GX, y: -1 + (2 * (b + 0.5)) / GY };
        if (isMasked(e, n)) {
          masked++;
          continue;
        }
        const d: Vec3 = [0, 1, 2].map((k) => c.f[k] + c.right[k] * n.x + c.up[k] * n.y) as Vec3;
        expect(d[2]).toBeLessThan(0);
        // 住舱官方 wide 的前脸在机位后面，不按廊道前脸交点检查
        if (isCrewCabin(id) && i === 0) continue;
        const tp = (sd.planeZ - shot.pos[2]) / d[2];
        // 前脸交点与第一个画得出来的点（近裁面之后）都在本舱 x 内
        for (const t of [tp, Math.max(tp, shot.near!)]) {
          const x = shot.pos[0] + t * d[0];
          expect(x).toBeGreaterThanOrEqual(sd.x0 - 1e-9);
          expect(x).toBeLessThanOrEqual(sd.x1 + 1e-9);
        }
      }
    const cover = masked / (GX * GY);
    const max = id === 'vault' ? COVER_MAX.vault : COVER_MAX[ROOMS[id].cams[i].kind];
    expect(cover, `覆盖率 ${cover.toFixed(3)}`).toBeLessThanOrEqual(max);
  });

  it.each(CASES)('%s 机位 %i（%s）：邻舱中心与后墙 3 × 3 采样点在画外、被遮罩或被墙挡住', (id, i, kind, aspect) => {
    const shot = shotOf(id, i, kind);
    const e = edgesOf(id, shot, aspect);
    for (const o of otherRooms(id))
      for (const p of roomPoints(o)) {
        const n = shotNdc(shot, aspect, p);
        if (n.depth <= shot.near! || Math.abs(n.x) > 1 || Math.abs(n.y) > 1) continue;
        expect(isMasked(e, n) || occludedBySolid(shot, p), `${o} ${p.map((v) => v.toFixed(2))}`).toBe(true);
      }
  });

  it.each(CASES)('%s 机位 %i（%s）：主体入画且未被遮罩（wide：subject 全部 + 锚点头部 ≥ 60% 在 |x| ≤ 0.9、|y| ≤ 0.85；detail：subject 在中心 60%）', (id, i, kind, aspect) => {
    const shot = shotOf(id, i, kind);
    const safe = safeOf(kind);
    const e = edgesOf(id, shot, aspect);
    const c = ROOMS[id].cams[i];
    const inFrame = (p: Vec3, lx: number, ly: number) => {
      const n = shotNdc(shot, aspect, p);
      return n.depth > shot.near! && Math.abs(n.x) <= lx && Math.abs(frameY(n.y, safe)) <= ly && !isMasked(e, n);
    };
    if (c.kind === 'wide') {
      for (const p of c.subject) expect(inFrame(p, 0.9, 0.85), `subject ${p}`).toBe(true);
      const heads = ROOMS[id].anchors.map((a) => [a.pos[0], a.pos[1] + 1.5, a.pos[2]] as Vec3);
      if (heads.length) expect(heads.filter((p) => inFrame(p, 0.9, 0.85)).length / heads.length).toBeGreaterThanOrEqual(0.6);
    } else for (const p of c.subject) expect(inFrame(p, 0.6, 0.6), `subject ${p}`).toBe(true);
  });

  it('回归（运行期取证）：餐厅 CAM-B-09 横屏右缘——近裁面切掉 x 35 隔墙前端后，视线越过隔墙看到舰桥船长席；side 按近裁面交点也判定后被盖住', () => {
    const shot = shotOf('mess', 0, 'landscape');
    const e = edgesOf('mess', shot, LANDSCAPE);
    // 探针命中点：舰桥船长席靠背 (37.16, 0.03, −0.31)，NDC ≈ (0.99, −0.05)
    // 餐厅上移到 A 层后，探针改到舰桥上层体量；若仍在画内，本舱遮罩必须盖住，且不能只靠前脸平面。
    const seat: Vec3 = [37.16, 2.8, -0.31];
    const n = shotNdc(shot, LANDSCAPE, seat);
    if (Math.abs(n.x) <= 1 && Math.abs(n.y) <= 1 && n.depth > (shot.near ?? 0)) {
      expect(isMasked(e, n)).toBe(true);
      expect(isMasked({ ...e, side: { ...e.side!, near: 0 } }, n)).toBe(false);
    }
  });

  it('对照：P3 的 side 判定（船体纵向范围）下，旧餐厅机位 CAM-B-07 画面左侧的厨房冷藏柜（餐厅亮白竖条）不被遮罩；P4 本舱内缩后被盖住', () => {
    // P3 CAM-B-07：(31.5, 0.6, 8) → (31.5, 0.4, −6.4)，fov 50，横屏安全区取景；
    // 运行期探针在 NDC (−0.75, −0.3 … 0.1) 命中厨房冷藏柜 (26.0–26.8, −1.4–0.6, 1.2–2.0)
    const shot = legacyShot([31.5, 3.7, 8], [31.5, 3.2, -6.4], 50);
    const fridge: Vec3 = [37.0, 2.8, 3.0];
    const e = edgesOf('mess', shot, LANDSCAPE);
    const n = shotNdc(shot, LANDSCAPE, fridge);
    expect(Math.abs(n.x)).toBeLessThan(1);
    expect(isMasked(e, n)).toBe(true);
    expect(isMasked({ ...e, side: { ...e.side!, x0: 1, x1: 44 } }, n)).toBe(false);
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

  it('名牌：本舱内可见；上下层 / 廊道上 / 隔壁舱的人隐藏', () => {
    const a = ROOMS.mess.anchors[0].pos;
    expect(crewTagVisibleInRoom('mess', { x: a[0], y: a[1], z: a[2] })).toBe(true);
    expect(crewTagVisibleInRoom('mess', { x: 32, y: deckFloorY('B'), z: 0 })).toBe(false);
    expect(crewTagVisibleInRoom('mess', { x: 32, y: deckFloorY('C'), z: 0 })).toBe(false);
    expect(crewTagVisibleInRoom('mess', { x: a[0], y: a[1], z: 6.05 })).toBe(false);
    expect(crewTagVisibleInRoom('hydro', { x: 3, y: deckFloorY('A'), z: 0 })).toBe(false);
    // 挑高舰桥：A 层挑台高度的人仍算本舱
    expect(crewTagVisibleInRoom('bridge', { x: 37.5, y: deckFloorY('A'), z: 0 })).toBe(true);
  });
});
