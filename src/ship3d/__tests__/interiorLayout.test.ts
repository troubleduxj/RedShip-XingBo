import { describe, expect, it } from 'vitest';
import { CREW } from '../crew.config';
import {
  CAMERAS, DECKS, FEED_ASPECT, FILLERS, INTERIOR, LAYERS, NO_SAFE, ROOMS, ROOM_FRONT_Z, ROOM_IDS, SEGMENTS, SHOT_LAYERS, hullInner, roomShot, shotNdc,
  type RoomId,
} from '../ship.config';
import {
  bulkheads, doorFrames, doorWantsOpen, frontCaps, gratingOutline, roomCeilY, roomCode, roomPlateText, sectionAt, sectionYs, shellOfRoom, shellStations, signDefs,
  slabDefs,
} from '../scene/interior/layout';
import { bulkheadGeometry, shellGeometry, slabGeometry } from '../scene/interior/geometry';

describe('舱内布局（FEAT-003）', () => {
  it('合批舱段覆盖全部舱室 / 非舱室区各一次', () => {
    const rooms = SEGMENTS.flatMap((s) => s.rooms);
    expect([...rooms].sort()).toEqual([...ROOM_IDS].sort());
    expect(new Set(rooms).size).toBe(rooms.length);
    const fillers = SEGMENTS.flatMap((s) => s.fillers);
    expect([...fillers].sort()).toEqual(FILLERS.map((f) => f.id).sort());
    // 楼板 / 廊道 / 爬梯 / 井道等共用件恰好挂在一段上（FEAT-004 起整船一段）
    expect(SEGMENTS.filter((s) => s.shared)).toHaveLength(1);
  });

  it('内衬截面在船壳内轮廓之内：A 层天花、C 层地角随船壳收进（不伸出 glb 船壳）', () => {
    for (const id of ROOM_IDS) {
      const s = shellOfRoom(ROOMS[id]);
      if (!s.hull) continue;
      for (const x of shellStations(s.x)) {
        for (const row of sectionAt(s, x, sectionYs(s.y))) {
          const w = Math.max(0, hullInner(x, row.y));
          expect(row.r, `${id} @x ${x} y ${row.y}`).toBeLessThanOrEqual(Math.max(w, s.z[0]) + 1e-9);
          expect(row.l, `${id} @x ${x} y ${row.y}`).toBeGreaterThanOrEqual(Math.min(-w, s.z[1]) - 1e-9);
        }
      }
    }
    // A 层天花处后墙明显收进（x 12 处 y 5.0 半宽 < 4.8），C 层地角同理
    const hydro = shellOfRoom(ROOMS.hydro);
    expect(sectionAt(hydro, 12, [5.0])[0].l).toBeGreaterThan(-4.8);
    const zhou = shellOfRoom(ROOMS.engine_control);
    expect(sectionAt(zhou, 1, [1.8])[0].l).toBeGreaterThan(-6.5);
  });

  it('天花：A 层到船壳 5.0，B / C 层到上层楼板底面', () => {
    expect(roomCeilY(ROOMS.hydro)).toBe(DECKS.A.y[1]);
    expect(roomCeilY(ROOMS.gym)).toBeCloseTo(DECKS.B.y[1] - 0.25, 9);
    expect(roomCeilY(ROOMS.mess)).toBe(DECKS.A.y[1]);
    expect(roomCeilY(ROOMS.cabin_lu)).toBeCloseTo(DECKS.C.y[1] - 0.25, 9);
    expect(roomCeilY(ROOMS.vault)).toBeCloseTo(DECKS.C.y[0] - 0.25, 9);
  });

  it('前脸只有门框与 0.12 端头包边（在 z 4.9 处，往廊道挪出 proud 防贴面闪烁），每个有门的舱都有门框', () => {
    expect(INTERIOR.cap.proud).toBeGreaterThan(0.001);
    expect(INTERIOR.cap.proud).toBeLessThan(0.01);
    for (const c of frontCaps()) {
      expect(c.max[2]).toBeCloseTo(ROOM_FRONT_Z + INTERIOR.cap.proud, 9);
      expect(c.max[2] - c.min[2]).toBeCloseTo(INTERIOR.cap.d, 9);
    }
    const framed = new Set(doorFrames().map((f) => f.room));
    for (const id of ROOM_IDS) expect(framed.has(id), id).toBe(!!ROOMS[id].door);
    expect(framed.has('escape_bay')).toBe(false);
    for (const f of doorFrames()) for (const p of f.parts) expect(p.max[0] - p.min[0] <= 1.21 || p.max[2] - p.min[2] <= 1.21).toBe(true);
  });

  it('横隔墙每舱两片（舰桥除外），楼板含升降井 / 爬梯开洞，地板格栅贴船壳', () => {
    expect(bulkheads()).toHaveLength((ROOM_IDS.length - 1) * 2);
    const slabs = slabDefs();
    expect(slabs.map((s) => s.id)).toEqual(['A', 'A-gallery', 'B', 'B-catwalk', 'C']);
    expect(slabs.find((s) => s.id === 'A')!.holes).toHaveLength(2);
    for (const s of slabs) expect(s.outline.length, s.id).toBeGreaterThanOrEqual(4);
    for (const id of ROOM_IDS) {
      const g = gratingOutline(ROOMS[id]);
      expect(g.length, id).toBeGreaterThanOrEqual(4);
      if (ROOMS[id].deck === 'V') continue;
      for (const [x, z] of g) expect(Math.abs(z), `${id} (${x}, ${z})`).toBeLessThanOrEqual(hullInner(x, ROOMS[id].y[0] + 0.02) + 1e-9);
    }
  });

  it('程序化几何没有零法线顶点（否则 normalize(0) = NaN，Bloom 把 NaN 扩散到整屏 → 逃生舱坞机位全黑）', () => {
    const geos = [
      ...slabDefs().map((d) => slabGeometry(d)),
      ...bulkheads().map((b) => bulkheadGeometry(b)),
      ...ROOM_IDS.map((id) => shellGeometry(shellOfRoom(ROOMS[id]), true)),
      ...FILLERS.map((f) => shellGeometry({ x: f.x, z: f.z, y: f.y, hull: true }, f.id === 'nose_sensors')),
    ].filter((g): g is NonNullable<typeof g> => !!g);
    expect(geos.length).toBeGreaterThan(40);
    for (const g of geos) {
      const n = g.getAttribute('normal');
      for (let i = 0; i < n.count; i++) {
        const l = Math.hypot(n.getX(i), n.getY(i), n.getZ(i));
        expect(Number.isFinite(l) && l > 0.5, `normal ${i} = ${l}`).toBe(true);
      }
    }
  });

  it('P4 舱号牌：每舱一块，贴横隔墙舱内侧面（距离 < 0.01）、朝舱内，在 cams[0] 画面内（舰桥 / 逃生舱坞例外）', () => {
    const plates = signDefs().filter((s) => s.kind === 'plate');
    expect(plates).toHaveLength(ROOM_IDS.length);
    const walls = bulkheads();
    const t = INTERIOR.bulkheadHalf;
    for (const p of plates) {
      const r = ROOMS[p.room];
      // P5 R2：牌子写 X·NN（中点），roomCode 仍是 X-NN
      expect(p.label).toBe(roomPlateText(p.room));
      expect(p.label).toMatch(/^[ABCV]·\d{2}$/);
      expect(roomCode(p.room)).toMatch(/^[ABCV]-\d{2}$/);
      expect(p.label).toBe(roomCode(p.room).replace('-', '·'));
      expect(p.h).toBeCloseTo(INTERIOR.plate.h + 2 * INTERIOR.plate.border, 9);
      expect(p.vertical).toBe(true);
      // 隔墙朝舱内的表面：本舱两端的隔墙；舰桥贴 x 35（导航室 / 餐厅隔墙的船首面）
      const faces = p.room === 'bridge' ? [35] : walls.filter((b) => b.room === p.room).map((b) => b.x + b.dir * t);
      const d = Math.min(...faces.map((x) => Math.abs(p.pos[0] - x)));
      expect(d, p.id).toBeLessThan(0.01);
      // 朝舱内：贴片法线（绕 y 转 rot[1] 后的 +z）指向舱中心
      const nx = Math.sin(p.rot[1]);
      expect(Math.sign(nx), p.id).toBe(Math.sign((r.x[0] + r.x[1]) / 2 - p.pos[0]));
      // 在本舱竖向范围与截面内
      const s = shellOfRoom(r);
      expect(p.pos[1] + p.h / 2, p.id).toBeLessThan(s.y[1]);
      const row = sectionAt(s, p.pos[0], [p.pos[1]])[0];
      expect(p.pos[2] + p.w / 2, p.id).toBeLessThan(row.r);
      expect(p.pos[2] - p.w / 2, p.id).toBeGreaterThan(row.l);
      // 舰桥 cams[0] 在船尾端；逃生舱坞是 P3 远机位（窄视角）例外
      if (p.room === 'bridge' || p.room === 'escape_bay') continue;
      for (const [aspect, safe] of [[16 / 9, CAMERAS.safe.landscape], [FEED_ASPECT, NO_SAFE]] as const) {
        const n = shotNdc(roomShot(p.room, 0, aspect, safe), aspect, p.pos);
        expect(n.depth, p.id).toBeGreaterThan(0);
        expect(Math.abs(n.x), `${p.id} x`).toBeLessThanOrEqual(0.97);
        expect(Math.abs(n.y), `${p.id} y`).toBeLessThanOrEqual(0.97);
      }
    }
  });

  it('P4 舱名牌：字高 0.18，只在 LAYERS.NAME（SHOT_LAYERS.wide 有、room / close 没有）', () => {
    expect(INTERIOR.code.h).toBe(0.18);
    for (const s of signDefs().filter((x) => x.kind === 'code')) expect(s.h).toBe(0.18);
    expect(SHOT_LAYERS.wide).toContain(LAYERS.NAME);
    expect(SHOT_LAYERS.room).not.toContain(LAYERS.NAME);
    expect(SHOT_LAYERS.close).not.toContain(LAYERS.NAME);
    expect(new Set(Object.values(LAYERS)).size).toBe(Object.values(LAYERS).length);
  });

  it('门开合规则：武器库只对 lu_ye 开；别人的居住舱不开；乘梯 / 异层 / 远处不开', () => {
    const frames = doorFrames();
    const at = (room: RoomId) => frames.find((f) => f.room === room)!;
    const near = (room: RoomId, id: (typeof CREW)[number]['id'], state = 'walking') => {
      const f = at(room);
      return [{ id, state, pos: { x: f.pos[0], y: f.pos[1], z: f.pos[2] + 0.5 } }];
    };
    for (const c of CREW) expect(doorWantsOpen(at('briefing'), near('briefing', c.id), 1.6), c.id).toBe(true);
    expect(doorWantsOpen(at('cabin_lu'), near('cabin_lu', 'lu_ye'), 1.6)).toBe(true);
    expect(doorWantsOpen(at('cabin_lu'), near('cabin_lu', 'chen_mo'), 1.6)).toBe(false);
    expect(doorWantsOpen(at('mess'), near('mess', 'chen_mo', 'riding'), 1.6)).toBe(false);
    const f = at('mess');
    expect(doorWantsOpen(f, [{ id: 'chen_mo', state: 'walking', pos: { x: f.pos[0], y: f.pos[1] + 3.2, z: f.pos[2] } }], 1.6)).toBe(false);
    expect(doorWantsOpen(f, [{ id: 'chen_mo', state: 'walking', pos: { x: f.pos[0] + 2, y: f.pos[1], z: f.pos[2] } }], 1.6)).toBe(false);
    expect(doorWantsOpen(f, near('mess', 'chen_mo'), 1.6)).toBe(true);
  });
});
