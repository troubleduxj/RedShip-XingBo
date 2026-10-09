import { describe, expect, it } from 'vitest';
import { CAMERAS, FEED_ASPECT, INTERIOR, LAYERS, ROOMS, ROOM_FRONT_Z, ROOM_IDS, roomShot, type RoomId, type Shot, type Vec3 } from '../ship.config';
import {
  armoryLockParts, camSamples, doorFrames, doorLeafBars, frontCaps, isFrontDoor, occluders, sectionAt, segmentBox, shellOfRoom, signDefs,
  type OccKind, type Occluder,
} from '../scene/interior/layout';

/**
 * §6 规则 1–3：每个舱室机位到舱内采样点（锚点头部、舱中心、后墙 3 × 3）的视线，
 * 在近裁面之后、采样点之前 0.3 m 内（贴墙的舱号不算挡自己）：
 * - 细立柱类（门框立柱 / 门楣 / 门扇栅条 / 端头包边 / 井道框 / 栏杆）合计遮挡 ≤ 10%
 * - 墙 / Filler / 检修走道、门牌 / 警示条：0
 * - 不穿出本舱截面（A 层天花、C 层地角随船壳收进）
 */
const ASPECT = 16 / 9;
const OCC = occluders();
const TAIL = 0.3;

function sub(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
function len(a: Vec3): number {
  return Math.hypot(a[0], a[1], a[2]);
}

interface RayResult {
  sample: Vec3;
  hits: Record<OccKind | 'lining', string[]>;
}

/** 机位实际渲染的遮挡物：舱室镜头不含 LAYERS.FRONT → 前脸门框 / 门扇 / 包边 / 锁灯不参与（用户选 1A） */
function rendered(shot: Shot): Occluder[] {
  return shot.layers.includes(LAYERS.FRONT) ? OCC : OCC.filter((o) => !o.front);
}

function traceCam(id: RoomId, i: number): RayResult[] {
  const shot = roomShot(id, i, ASPECT);
  const occ = rendered(shot);
  const f = sub(shot.target, shot.pos);
  const fl = len(f);
  const fn: Vec3 = [f[0] / fl, f[1] / fl, f[2] / fl];
  const near = shot.near ?? CAMERAS.near;
  const s = shellOfRoom(ROOMS[id]);
  return camSamples(id).map((q) => {
    const d = sub(q, shot.pos);
    const depth = d[0] * fn[0] + d[1] * fn[1] + d[2] * fn[2];
    const t0 = Math.min(1, near / depth);
    const t1 = 1 - TAIL / len(d);
    const hits: RayResult['hits'] = { thin: [], solid: [], sign: [], lining: [] };
    if (t1 > t0) {
      for (const o of occ) if (segmentBox(shot.pos, q, o.min, o.max, t0, t1)) hits[o.kind].push(o.id);
      // 舱内段：视线点必须在本舱截面之内
      for (let k = 0; k <= 200; k++) {
        const t = t0 + ((t1 - t0) * k) / 200;
        const p: Vec3 = [shot.pos[0] + d[0] * t, shot.pos[1] + d[1] * t, shot.pos[2] + d[2] * t];
        if (p[2] > Math.min(ROOM_FRONT_Z, s.z[1]) - 1e-6 || p[0] < s.x[0] || p[0] > s.x[1]) continue;
        const row = sectionAt(s, p[0], [p[1]])[0];
        if (p[1] < s.y[0] - 1e-6 || p[1] > s.y[1] + 1e-6 || p[2] < row.l - 0.02 || p[2] > row.r + 0.02) {
          hits.lining.push(`(${p.map((v) => v.toFixed(2)).join(', ')})`);
          break;
        }
      }
    }
    return { sample: q, hits };
  });
}

function summary(id: RoomId, i: number) {
  const rays = traceCam(id, i);
  const thin = rays.filter((r) => r.hits.thin.length > 0);
  const bad = rays.filter((r) => r.hits.solid.length || r.hits.sign.length || r.hits.lining.length);
  return { rays, thinRatio: thin.length / rays.length, thin, bad };
}

const CAMS = ROOM_IDS.flatMap((id) => ROOMS[id].cams.map((c, i) => [id, i, c.label] as [RoomId, number, string]));

describe('cameraOcclusion · 舱室机位视线', () => {
  it('每舱 ≥ 1 个机位；mess 2、bridge 3、core 2、security 2、vault 2', () => {
    for (const id of ROOM_IDS) expect(ROOMS[id].cams.length, id).toBeGreaterThanOrEqual(1);
    expect(ROOMS.mess.cams).toHaveLength(2);
    expect(ROOMS.bridge.cams).toHaveLength(3);
    expect(ROOMS.core.cams).toHaveLength(2);
    expect(ROOMS.security.cams).toHaveLength(2);
    expect(ROOMS.vault.cams).toHaveLength(2);
  });

  it('配置中没有 z > signMaxZ 的竖直标牌 / 警示条；警示条与门号都是地面贴片', () => {
    const signs = signDefs();
    expect(signs.length).toBeGreaterThan(ROOM_IDS.length);
    for (const s of signs) {
      if (s.vertical) expect(s.pos[2], s.id).toBeLessThanOrEqual(INTERIOR.signMaxZ);
      if (s.kind !== 'code') expect(s.vertical, s.id).toBe(false);
      if (s.kind === 'code') expect(s.pos[2], s.id).toBeLessThan(ROOMS[s.room].z[0] + 3.5);
    }
  });

  it.each(CAMS)('%s 机位 %i（%s）：细立柱 ≤ 10%、墙 / 标牌 / 截面 0', (id, i) => {
    const { rays, thinRatio, thin, bad } = summary(id, i);
    expect(rays.length).toBeGreaterThanOrEqual(5);
    expect(bad.map((r) => `${r.sample.map((v) => v.toFixed(2))} ← ${[...r.hits.solid, ...r.hits.sign, ...r.hits.lining].join(' / ')}`)).toEqual([]);
    expect(thinRatio, thin.map((r) => r.hits.thin.join('/')).join('; ')).toBeLessThanOrEqual(0.1);
  });

  it('近裁面在门框之前（规则 2）：前脸舱机位的近裁面在 z 5.05 之前；逃生舱坞截到本舱前沿之内', () => {
    for (const [id, i] of CAMS) {
      const shot = roomShot(id, i, ASPECT);
      const c = ROOMS[id].cams[i];
      const f = sub(shot.target, shot.pos);
      const n = len(f);
      const zAtNear = shot.pos[2] + (f[2] / n) * (shot.near ?? 0);
      if (c.nearZ === undefined) {
        expect(zAtNear, `${id} ${i}`).toBeGreaterThan(CAMERAS.room.nearZ);
        expect(zAtNear, `${id} ${i}`).toBeLessThan(CAMERAS.room.nearZ + 0.2);
      } else expect(zAtNear).toBeLessThan(ROOMS[id].z[1]);
    }
  });
});

/**
 * 画面占比（p3-review 第 2 条）：稀疏射线量不出门扇横在画面中央这种情况，
 * 这里在画面中心 60% 区域打 60 × 60 条射线，统计近裁面之后被细件（实际渲染的）挡住的比例。
 */
const RAD = Math.PI / 180;
function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function centerCoverage(shot: Shot, aspect: number, occ: Occluder[], region = 0.6, grid = 60): number {
  const f0 = sub(shot.target, shot.pos);
  const f: Vec3 = [f0[0] / len(f0), f0[1] / len(f0), f0[2] / len(f0)];
  const r0 = cross(f, [0, 1, 0]);
  const r: Vec3 = [r0[0] / len(r0), r0[1] / len(r0), r0[2] / len(r0)];
  const u = cross(r, f);
  const t = Math.tan((shot.fov / 2) * RAD);
  const L = 40;
  const t0 = (shot.near ?? CAMERAS.near) / L;
  const thin = occ.filter((o) => o.kind === 'thin');
  let hit = 0;
  for (let a = 0; a < grid; a++)
    for (let b = 0; b < grid; b++) {
      const x = (-1 + (2 * (a + 0.5)) / grid) * region;
      const y = (-1 + (2 * (b + 0.5)) / grid) * region;
      const d: Vec3 = [0, 1, 2].map((k) => f[k] + r[k] * x * t * aspect + u[k] * y * t) as Vec3;
      const q: Vec3 = [shot.pos[0] + d[0] * L, shot.pos[1] + d[1] * L, shot.pos[2] + d[2] * L];
      if (thin.some((o) => segmentBox(shot.pos, q, o.min, o.max, t0, 1))) hit++;
    }
  return hit / (grid * grid);
}

describe('cameraOcclusion · 画面中心 60% 区域的细件投影占比 ≤ 5%（p3-review 第 1–3 条）', () => {
  const MAX = 0.05;
  for (const [aspect, safe, name] of [
    [ASPECT, CAMERAS.safe.landscape, '横屏（安全区取景）'],
    [FEED_ASPECT, undefined, '监控画面'],
  ] as const)
    it.each(CAMS)(`${name} %s 机位 %i（%s）`, (id, i) => {
      const shot = roomShot(id, i, aspect, safe);
      expect(shot.layers).not.toContain(LAYERS.FRONT);
      expect(centerCoverage(shot, aspect, rendered(shot))).toBeLessThanOrEqual(MAX);
    });

  it('对照：若舱室镜头照常画前脸门框 / 门扇，中庭 CAM-A-03 与苏砚居住舱的占比都远超 5%（本检测能抓到第 1 条）', () => {
    for (const id of ['hydro', 'cabin_su', 'mess'] as RoomId[]) {
      const shot = roomShot(id, 0, FEED_ASPECT);
      expect(centerCoverage(shot, FEED_ASPECT, OCC), id).toBeGreaterThan(MAX);
    }
  });

  it('LAYERS.FRONT 上的件 = 前脸端头包边 + 前脸门门框 / 门扇 + 武器库锁灯；舰桥门（不朝镜头）不在其中', () => {
    const front = new Set(OCC.filter((o) => o.front).map((o) => o.id));
    const frames = doorFrames();
    const expected = [
      ...frontCaps().map((c) => c.id),
      ...frames.filter(isFrontDoor).flatMap((f) => [...f.parts.map((p) => p.id), ...doorLeafBars(f, 0).map((_, k) => `leaf:${f.room}:${k}`)]),
      ...[...armoryLockParts().lamps, ...armoryLockParts().readers].map((_, k) => `armoryLock:${k}`),
    ];
    expect(front).toEqual(new Set(expected));
    const bridge = frames.find((f) => f.room === 'bridge')!;
    expect(isFrontDoor(bridge)).toBe(false);
    for (const p of bridge.parts) expect(front.has(p.id), p.id).toBe(false);
    // 前脸件全部贴着 z = 4.9（门扇在廊道一侧 0.07）
    for (const o of OCC.filter((x) => x.front)) expect(o.max[2], o.id).toBeGreaterThan(ROOM_FRONT_Z - 0.2);
  });
});

describe('cameraOcclusion · P2 餐厅遮挡回归（显式用例）', () => {
  it('「誓约墙」机位：誓约墙区域（后墙）全部可见，无门牌 / 警示条 / 门框遮挡', () => {
    const { rays, bad } = summary('mess', 0);
    expect(ROOMS.mess.cams[0].label).toBe('誓约墙');
    expect(bad).toEqual([]);
    // 后墙网格（z 最小的 9 个采样点）一条细立柱也不碰
    const wall = rays.filter((r) => r.sample[2] < -5);
    expect(wall.length).toBeGreaterThanOrEqual(6);
    for (const r of wall) expect(r.hits.thin, r.sample.join(',')).toEqual([]);
  });

  it('「长桌」机位：座位锚点头部全部可见', () => {
    const { rays, bad, thinRatio } = summary('mess', 1);
    expect(ROOMS.mess.cams[1].label).toBe('长桌');
    expect(bad).toEqual([]);
    expect(thinRatio).toBeLessThanOrEqual(0.1);
    const seats = ROOMS.mess.anchors.filter((a) => a.id.startsWith('mess_seat'));
    for (const a of seats) {
      const r = rays.find((x) => x.sample[0] === a.pos[0] && x.sample[2] === a.pos[2])!;
      expect(r.hits.thin, a.id).toEqual([]);
    }
  });

  it('对照：P2 式「近墙门牌」——把 1 m 宽的牌子挂回朝镜头的前脸、机位高度附近，检测必然报遮挡', () => {
    // P2 的根因：门牌 / 警示门楣挂在离机位 3.8 m 的近墙上、高度接近机位。P3 规则把它们移出 z > 4.6 的竖直面。
    const shot = roomShot('mess', 0, ASPECT);
    const y = shot.pos[1] - 0.15;
    const fake = { min: [shot.pos[0] - 0.5, y - 0.15, ROOM_FRONT_Z - 0.03] as Vec3, max: [shot.pos[0] + 0.5, y + 0.15, ROOM_FRONT_Z + 0.03] as Vec3 };
    const hits = camSamples('mess').filter((q) => segmentBox(shot.pos, q, fake.min, fake.max, 0.05, 0.98));
    expect(hits.length).toBeGreaterThan(0);
    // 而按规则生成的标牌全部不在前脸上
    expect(signDefs().filter((s) => s.vertical && s.pos[2] > INTERIOR.signMaxZ)).toEqual([]);
  });
});
