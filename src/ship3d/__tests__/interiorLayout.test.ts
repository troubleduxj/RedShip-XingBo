import { describe, expect, it } from 'vitest';
import { CREW } from '../crew.config';
import { DECKS, FILLERS, INTERIOR, ROOMS, ROOM_FRONT_Z, ROOM_IDS, SEGMENTS, hullInner, type RoomId } from '../ship.config';
import {
  bulkheads, doorFrames, doorWantsOpen, frontCaps, gratingOutline, roomCeilY, sectionAt, sectionYs, shellOfRoom, shellStations, slabDefs,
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
    expect(roomCeilY(ROOMS.mess)).toBeCloseTo(DECKS.B.y[1] - 0.25, 9);
    expect(roomCeilY(ROOMS.cabin_lu)).toBeCloseTo(DECKS.C.y[1] - 0.25, 9);
    expect(roomCeilY(ROOMS.vault)).toBeCloseTo(DECKS.C.y[0] - 0.25, 9);
  });

  it('前脸只有门框与 0.12 端头包边（在 z 4.9 处），每个有门的舱都有门框', () => {
    for (const c of frontCaps()) {
      expect(c.max[2]).toBeCloseTo(ROOM_FRONT_Z, 9);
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
    expect(slabs.map((s) => s.id)).toEqual(['A', 'B', 'B-catwalk', 'C']);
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

  it('门开合规则：武器库只对 lu_ye 开；别人的居住舱不开；乘梯 / 异层 / 远处不开', () => {
    const frames = doorFrames();
    const at = (room: RoomId) => frames.find((f) => f.room === room)!;
    const near = (room: RoomId, id: (typeof CREW)[number]['id'], state = 'walking') => {
      const f = at(room);
      return [{ id, state, pos: { x: f.pos[0], y: f.pos[1], z: f.pos[2] + 0.5 } }];
    };
    for (const c of CREW) expect(doorWantsOpen(at('armory'), near('armory', c.id), 1.6), c.id).toBe(c.id === 'lu_ye');
    expect(doorWantsOpen(at('cabin_lu'), near('cabin_lu', 'lu_ye'), 1.6)).toBe(true);
    expect(doorWantsOpen(at('cabin_lu'), near('cabin_lu', 'chen_mo'), 1.6)).toBe(false);
    expect(doorWantsOpen(at('mess'), near('mess', 'chen_mo', 'riding'), 1.6)).toBe(false);
    const f = at('mess');
    expect(doorWantsOpen(f, [{ id: 'chen_mo', state: 'walking', pos: { x: f.pos[0], y: f.pos[1] + 3.2, z: f.pos[2] } }], 1.6)).toBe(false);
    expect(doorWantsOpen(f, [{ id: 'chen_mo', state: 'walking', pos: { x: f.pos[0] + 2, y: f.pos[1], z: f.pos[2] } }], 1.6)).toBe(false);
    expect(doorWantsOpen(f, near('mess', 'chen_mo'), 1.6)).toBe(true);
  });
});
