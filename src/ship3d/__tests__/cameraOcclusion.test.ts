import { describe, expect, it } from 'vitest';
import {
  CABIN_WIDE_CAM, CAMERAS, ESCAPE_CAM, FEED_ASPECT, INTERIOR, LAYERS, NEAR_MIN, ROOMS, ROOM_FRONT_Z, ROOM_IDS, camAngles, camRoomX, camRuleErrors, deckFloorY, isCrewCabin, roomShot, roomsOnDeck,
  shotNdc, type RoomId, type SafeArea, type Shot, type Vec3,
} from '../ship.config';
import {
  camSamples, corridorOuterZ, doorFrames, doorLeafBars, frontCaps, isFrontDoor, isMasked, occluders, roomFrontZ, roomMaskEdges,
  sectionAt, segmentBox, shellOfRoom, signDefs, type OccKind, type Occluder,
} from '../scene/interior/layout';

/**
 * P4 机位规则（p4-plan §2.2）：
 * 1–2. 位置 / 角度：机位在右舷廊道里贴近本舱前脸（gap 0.35–1.1），3/4 对角斜拍（偏航、俯仰、offCenter）；逃生舱坞例外；住宿舱官方 wide 在门口内侧（CABIN_WIDE_CAM）。
 * 5（P3 保留）. 每个舱室机位到舱内采样点（锚点头部、舱中心、后墙 3 × 3）的视线，在近裁面之后、采样点之前 0.3 m 内：
 *   - 细立柱类（门框立柱 / 门楣 / 门扇栅条 / 端头包边 / 井道框 / 栏杆）合计遮挡 ≤ 10%
 *   - 墙 / Filler / 检修走道、标牌（含 P4 贴横隔墙的舱号牌）：0
 *   - 不穿出本舱截面（A 层天花、C 层地角随船壳收进）
 *   画面中心 60% 区域内，实际渲染（且未被剖切面遮罩盖住）的细件占比 ≤ 5%。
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

/** 机位实际渲染的遮挡物：舱室镜头不含 LAYERS.FRONT（前脸门框 / 门扇 / 包边 / 锁灯）与 LAYERS.NAME（舱名牌） */
function rendered(shot: Shot): Occluder[] {
  return OCC.filter((o) => (shot.layers.includes(LAYERS.FRONT) || !o.front) && (shot.layers.includes(LAYERS.NAME) || !o.name));
}

function traceCam(id: RoomId, i: number): RayResult[] {
  const shot = roomShot(id, i, ASPECT);
  const occ = rendered(shot);
  const f = sub(shot.target, shot.pos);
  const fl = len(f);
  const fn: Vec3 = [f[0] / fl, f[1] / fl, f[2] / fl];
  const near = shot.near ?? CAMERAS.near;
  const s = shellOfRoom(ROOMS[id]);
  const yA = deckFloorY('A');
  const camY = ROOMS[id].cams[i].pos[1];
  const bal = INTERIOR.balcony;
  const samples = id !== 'bridge' ? camSamples(id) : camSamples(id).filter((q) => {
    if (camY >= yA - 0.2) {
      // Keep only the upper gallery: above the slab and not out in the double-height well / port shell.
      return q[1] >= yA + 0.25 && q[2] >= bal.z[0] - 0.35 && q[0] >= bal.x[0] - 0.2 && q[0] <= INTERIOR.bridgeCanopyX;
    }
    return q[1] < yA + 0.05;
  });
  return samples.map((q) => {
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
const FRONT_CAMS = CAMS.filter(([id]) => id !== 'escape_bay');

/** 有角色专属道具的舱（必须有 detail 机位）；餐厅、舰桥沿用多机位 */
const DETAIL_ROOMS: RoomId[] = [
  'cabin_zhou', 'cabin_lu', 'cabin_lin', 'cabin_ali', 'cabin_su', 'cabin_chen', 'workshop', 'hydro', 'cold_store', 'briefing', 'logistics', 'medbay', 'core', 'mess', 'bridge',
];

describe('cameraOcclusion · P4 机位规则 1–2（位置 / 角度）', () => {
  it('机位计数：A 9 / B 15 / C 14 / V 2（共 40）；每舱 cams[0] 为 wide；有专属道具的舱有 detail', () => {
    const count = (d: 'A' | 'B' | 'C' | 'V') => roomsOnDeck(d).reduce((n, r) => n + ROOMS[r].cams.length, 0);
    expect([count('A'), count('B'), count('C'), count('V')]).toEqual([9, 15, 14, 2]);
    expect(CAMS).toHaveLength(40);
    for (const id of ROOM_IDS) {
      expect(ROOMS[id].cams.length, id).toBeGreaterThanOrEqual(1);
      expect(ROOMS[id].cams.length, id).toBeLessThanOrEqual(id === 'bridge' ? 5 : 3);
      expect(ROOMS[id].cams[0].kind, id).toBe('wide');
    }
    for (const id of DETAIL_ROOMS) expect(ROOMS[id].cams.some((c) => c.kind === 'detail'), id).toBe(true);
    for (const [id, i] of CAMS) expect(ROOMS[id].cams[i].subject.length, `${id} ${i}`).toBeGreaterThan(0);
  });

  it('camRuleErrors 对全部舱室为空', () => {
    expect(ROOM_IDS.flatMap((id) => camRuleErrors(ROOMS[id]))).toEqual([]);
  });

  it.each(FRONT_CAMS)('%s 机位 %i（%s）：贴近前脸、在本舱 x / y 内、对角斜拍', (id, i) => {
    const r = ROOMS[id];
    const c = r.cams[i];
    const R = CAMERAS.room;
    if (isCrewCabin(id) && i === 0) {
      expect(c.pos[2]).toBeGreaterThanOrEqual(CABIN_WIDE_CAM.minZ);
      expect(c.pos[2]).toBeLessThanOrEqual(CABIN_WIDE_CAM.maxZ);
    } else {
      const gap = c.pos[2] - roomFrontZ(r);
      expect(gap).toBeGreaterThanOrEqual(R.gap[0]);
      expect(gap).toBeLessThanOrEqual(R.gap[1]);
    }
    if (r.deck !== 'V') expect(c.pos[2]).toBeLessThanOrEqual(corridorOuterZ(r.deck as 'A' | 'B' | 'C', c.pos[0]) + 0.6);
    const [x0, x1] = camRoomX(r);
    expect(c.pos[0]).toBeGreaterThanOrEqual(x0 + 0.3);
    expect(c.pos[0]).toBeLessThanOrEqual(x1 - 0.3);
    const s = shellOfRoom(r);
    expect(c.pos[1]).toBeGreaterThan(s.y[0]);
    expect(c.pos[1]).toBeLessThan(s.y[1]);
    const { yaw, pitch } = camAngles(c);
    expect(yaw).toBeGreaterThanOrEqual(R.yaw[c.kind][0]);
    expect(yaw).toBeLessThanOrEqual(R.yaw[c.kind][1]);
    expect(pitch).toBeGreaterThanOrEqual(R.pitch[0]);
    expect(pitch).toBeLessThanOrEqual(R.pitch[1]);
    if (c.kind === 'wide') {
      const mid = (x0 + x1) / 2;
      const w = x1 - x0;
      expect(Math.sign(c.pos[0] - mid)).toBe(-Math.sign(c.target[0] - mid));
      expect(Math.abs(c.pos[0] - mid)).toBeGreaterThanOrEqual(R.offCenter * w);
      expect(Math.abs(c.target[0] - mid)).toBeGreaterThanOrEqual(R.offCenter * w);
    }
    expect(c.nearZ).toBeUndefined();
  });

  it('逃生舱坞例外：保留 P3 机位（z 8.5、近裁面截到 z −2.45、偏航 ≤ 10°）', () => {
    const [c] = ROOMS.escape_bay.cams;
    expect(ROOMS.escape_bay.cams).toHaveLength(1);
    expect(c.pos[2]).toBeGreaterThanOrEqual(ESCAPE_CAM.minZ);
    expect(c.nearZ).toBe(-2.45);
    expect(camAngles(c).yaw).toBeLessThanOrEqual(ESCAPE_CAM.maxYaw);
  });
});

describe('cameraOcclusion · 舱室机位视线', () => {
  it('配置中没有 z > signMaxZ 的竖直标牌 / 警示条；警示条与门号都是地面贴片；舱号牌是贴横隔墙的竖直贴片', () => {
    const signs = signDefs();
    expect(signs.length).toBeGreaterThan(ROOM_IDS.length * 2);
    for (const s of signs) {
      if (s.vertical) expect(s.pos[2] + (s.kind === 'plate' ? s.w / 2 : 0), s.id).toBeLessThanOrEqual(INTERIOR.signMaxZ);
      expect(s.vertical, s.id).toBe(s.kind === 'code' || s.kind === 'plate');
      if (s.kind === 'code') expect(s.pos[2], s.id).toBeLessThan(ROOMS[s.room].z[0] + 3.5);
    }
    // 舱号牌参与视线检查（sign 类遮挡物）；舱名牌在 LAYERS.NAME 上，舱室镜头不画
    expect(OCC.filter((o) => o.id.startsWith('plate:') && o.kind === 'sign')).toHaveLength(ROOM_IDS.length);
    expect(OCC.filter((o) => o.id.startsWith('code:')).every((o) => o.name)).toBe(true);
  });

  it.each(CAMS)('%s 机位 %i（%s）：细立柱 ≤ 10%、墙 / 标牌 / 截面 0', (id, i) => {
    const { rays, thinRatio, thin, bad } = summary(id, i);
    expect(rays.length).toBeGreaterThanOrEqual(5);
    expect(bad.map((r) => `${r.sample.map((v) => v.toFixed(2))} ← ${[...r.hits.solid, ...r.hits.sign, ...r.hits.lining].join(' / ')}`)).toEqual([]);
    expect(thinRatio, thin.map((r) => r.hits.thin.join('/')).join('; ')).toBeLessThanOrEqual(0.1);
  });

  it('近裁面（规则 5）：前脸舱机位的近裁面与视线中心交点 z ≥ 5.05 − 0.1（机位本身在 5.05 之后时 near 取下限）；逃生舱坞截到本舱前沿之内', () => {
    for (const [id, i] of CAMS) {
      const shot = roomShot(id, i, ASPECT);
      const c = ROOMS[id].cams[i];
      const f = sub(shot.target, shot.pos);
      const n = len(f);
      const zAtNear = shot.pos[2] + (f[2] / n) * (shot.near ?? 0);
      if (c.nearZ !== undefined) {
        expect(zAtNear).toBeLessThan(ROOMS[id].z[1]);
        continue;
      }
      if (shot.pos[2] <= CAMERAS.room.nearZ + CAMERAS.room.nearGap) {
        expect(shot.near, `${id} ${i}`).toBe(NEAR_MIN);
        continue;
      }
      expect(zAtNear, `${id} ${i}`).toBeGreaterThanOrEqual(CAMERAS.room.nearZ - CAMERAS.room.nearGap);
      expect(zAtNear, `${id} ${i}`).toBeLessThan(CAMERAS.room.nearZ + 0.2);
    }
  });
});

/**
 * 画面占比（p3-review 第 2 条）：在画面中心 60% 区域打 60 × 60 条射线，统计近裁面之后被细件（实际渲染的）挡住、
 * 且没有被剖切面遮罩盖住的比例（遮罩画在最上层，被盖住的细件看不见）。
 */
const RAD = Math.PI / 180;
function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function centerCoverage(id: RoomId, shot: Shot, aspect: number, occ: Occluder[], region = 0.6, grid = 60): number {
  const f0 = sub(shot.target, shot.pos);
  const f: Vec3 = [f0[0] / len(f0), f0[1] / len(f0), f0[2] / len(f0)];
  const r0 = cross(f, [0, 1, 0]);
  const r: Vec3 = [r0[0] / len(r0), r0[1] / len(r0), r0[2] / len(r0)];
  const u = cross(r, f);
  const t = Math.tan((shot.fov / 2) * RAD);
  const right = r.map((v) => v * t * aspect) as Vec3;
  const up = u.map((v) => v * t) as Vec3;
  const edges = roomMaskEdges(id, shot.pos, (p) => shotNdc(shot, aspect, p), 64, 12, 0.2, { f, near: shot.near!, right, up });
  const L = 40;
  const t0 = (shot.near ?? CAMERAS.near) / L;
  const thin = occ.filter((o) => o.kind === 'thin');
  const solid = occ.filter((o) => o.kind === 'solid');
  const first = (list: Occluder[], q: Vec3) => Math.min(...list.map((o) => segmentBox(shot.pos, q, o.min, o.max, t0, 1)?.[0] ?? Infinity));
  let hit = 0;
  for (let a = 0; a < grid; a++)
    for (let b = 0; b < grid; b++) {
      const x = (-1 + (2 * (a + 0.5)) / grid) * region;
      const y = (-1 + (2 * (b + 0.5)) / grid) * region;
      if (isMasked(edges, { x, y })) continue;
      const d: Vec3 = [0, 1, 2].map((k) => f[k] + right[k] * x + up[k] * y) as Vec3;
      const q: Vec3 = [shot.pos[0] + d[0] * L, shot.pos[1] + d[1] * L, shot.pos[2] + d[2] * L];
      // 细件在墙 / 横隔墙之后（如邻区的爬梯扶手）看不见：只算比第一面墙更近的细件
      const tThin = first(thin, q);
      if (tThin < Infinity && tThin < first(solid, q)) hit++;
    }
  return hit / (grid * grid);
}

describe('cameraOcclusion · 画面中心 60% 区域的细件投影占比 ≤ 5%（p3-review 第 1–3 条）', () => {
  const MAX = 0.05;
  for (const [aspect, safe, name] of [
    [ASPECT, CAMERAS.safe.landscape, '横屏（安全区取景）'],
    [FEED_ASPECT, undefined, '监控画面'],
  ] as [number, SafeArea | undefined, string][])
    it.each(CAMS)(`${name} %s 机位 %i（%s）`, (id, i) => {
      const shot = roomShot(id, i, aspect, safe);
      expect(shot.layers).not.toContain(LAYERS.FRONT);
      expect(shot.layers).not.toContain(LAYERS.NAME);
      expect(centerCoverage(id, shot, aspect, rendered(shot))).toBeLessThanOrEqual(MAX);
    });

  it('对照：若舱室镜头照常画前脸门框 / 门扇，机位贴近前脸时门框会横在画面里（本检测能抓到第 1 条）', () => {
    // P4 机位贴近前脸、视线越过门框，门框多半在画外；用 P3 中庭 CAM-A-03（14.4, 3.8, 9）→（14.25, 3.0, −3.5）fov 50 复现
    const pos: Vec3 = [14.4, 3.8, 9.0];
    const target: Vec3 = [14.25, 3.0, -3.5];
    const f = sub(target, pos);
    const near = (pos[2] - CAMERAS.room.nearZ) / (-f[2] / len(f)) - CAMERAS.room.nearGap;
    const legacy: Shot = { pos, target, fov: 50, near, layers: [LAYERS.BASE, LAYERS.DETAIL, LAYERS.MASK] };
    expect(centerCoverage('hydro', legacy, FEED_ASPECT, OCC, 0.6, 30)).toBeGreaterThan(MAX);
    expect(centerCoverage('hydro', legacy, FEED_ASPECT, rendered(legacy), 0.6, 30)).toBeLessThanOrEqual(MAX);
  });

  it('LAYERS.FRONT 上的件 = 前脸端头包边 + 前脸门门框 / 门扇；舰桥门（不朝镜头）不在其中', () => {
    const front = new Set(OCC.filter((o) => o.front).map((o) => o.id));
    const frames = doorFrames();
    const expected = [
      ...frontCaps().map((c) => c.id),
      ...frames.filter(isFrontDoor).flatMap((f) => [...f.parts.map((p) => p.id), ...doorLeafBars(f, 0).map((_, k) => `leaf:${f.room}:${k}`)]),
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
    // P2 的根因：门牌 / 警示门楣挂在朝机位的近墙上、高度接近机位。P3 规则把它们移出 z > 4.6 的竖直面。
    const shot = roomShot('mess', 0, ASPECT);
    const y = shot.pos[1] - 0.15;
    const fake = { min: [shot.pos[0] - 0.5, y - 0.15, ROOM_FRONT_Z - 0.03] as Vec3, max: [shot.pos[0] + 0.5, y + 0.15, ROOM_FRONT_Z + 0.03] as Vec3 };
    const hits = camSamples('mess').filter((q) => segmentBox(shot.pos, q, fake.min, fake.max, 0.05, 0.98));
    expect(hits.length).toBeGreaterThan(0);
    // 而按规则生成的标牌全部不在前脸上
    expect(signDefs().filter((s) => s.vertical && s.pos[2] > INTERIOR.signMaxZ)).toEqual([]);
  });
});
