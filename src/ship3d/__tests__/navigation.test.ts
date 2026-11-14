import { describe, expect, it } from 'vitest';
import { CAPSULE, CORRIDOR, DOOR_LINE_Z, FURNITURE, ROOMS, ROOM_FRONT_Z, VIEW_DECKS, WAIT_SLOTS, capsuleInHull, deckFloorY, roomsOnDeck, type RoomId, type ViewDeck } from '../ship.config';
import { anchorWorldPos, findRoomAt, planWalk, type P3 } from '../sim/navigation';

const EPS = 1e-6;

function pointRectDistance(x: number, z: number, f: { pos: [number, number, number]; size: [number, number, number] }) {
  const dx = Math.max(Math.abs(x - f.pos[0]) - f.size[0] / 2, 0);
  const dz = Math.max(Math.abs(z - f.pos[2]) - f.size[2] / 2, 0);
  return Math.hypot(dx, dz);
}

/** 采样点合法：在起 / 终舱内，或在本层廊道（z ≥ 前脸、x 在廊道范围）；离开舱室只能从门洞 */
function checkPath(deck: ViewDeck, from: P3, path: P3[], allowed: Set<RoomId>) {
  let prev = from;
  let prevRoom = findRoomAt(deck, from.x, from.z);
  for (const p of path) {
    expect(p.y).toBe(deckFloorY(deck));
    expect(capsuleInHull(p.x, p.y, p.z), `路径点 (${p.x}, ${p.z}) 在船壳内`).toBe(true);
    const n = Math.max(2, Math.ceil(Math.hypot(p.x - prev.x, p.z - prev.z) / 0.05));
    for (let i = 1; i <= n; i++) {
      const x = prev.x + ((p.x - prev.x) * i) / n;
      const z = prev.z + ((p.z - prev.z) * i) / n;
      const room = findRoomAt(deck, x, z);
      if (room) expect(allowed.has(room), `穿过 ${room}`).toBe(true);
      else {
        expect(z).toBeGreaterThanOrEqual(ROOM_FRONT_Z - EPS);
        expect(x).toBeGreaterThanOrEqual(CORRIDOR[deck].x[0] - EPS);
        expect(x).toBeLessThanOrEqual(Math.max(CORRIDOR[deck].x[1], 35) + EPS);
      }
      if (room) {
        for (const f of FURNITURE[room] ?? []) {
          if (f.solid === false) continue;
          expect(pointRectDistance(x, z, f), `${room} 路径进入家具 ${f.id}`).toBeGreaterThanOrEqual(CAPSULE.radius - 0.06);
        }
      }
      if (room !== prevRoom) {
        // 舱室 ↔ 廊道的边界只能是该舱的门洞（门宽 1.0）
        const r = ROOMS[(room ?? prevRoom)!];
        const d = r.door!;
        if (d.axis === 'z') expect(Math.abs(x - d.x), `${r.id} 穿墙于 x ${x}`).toBeLessThanOrEqual(0.5 + EPS);
        else expect(Math.abs(z - d.z), `${r.id} 穿墙于 z ${z}`).toBeLessThanOrEqual(0.5 + EPS);
      }
      prevRoom = room;
    }
    prev = p;
  }
}

// 全锚点两两寻路
describe('navigation.planWalk（门—廊道）', { timeout: 60000 }, () => {
  it('同层任意两锚点：到达终点、只经门洞出入、路径点在船壳内', () => {
    for (const deck of VIEW_DECKS) {
      const list = roomsOnDeck(deck).flatMap((r) => ROOMS[r].anchors.map((a) => ({ room: r, anchor: a.id })));
      expect(list.length).toBeGreaterThan(0);
      for (const s of list) {
        for (const t of list) {
          if (s === t) continue;
          const from = anchorWorldPos(s.room, s.anchor);
          const to = anchorWorldPos(t.room, t.anchor);
          const path = planWalk(from, to, deck);
          expect(path[path.length - 1]).toEqual(to);
          checkPath(deck, from, path, new Set([s.room, t.room]));
          if (s.room !== t.room) {
            // 跨舱必经两扇门的门外点（门线上）
            const df = ROOMS[s.room].door!;
            const dt = ROOMS[t.room].door!;
            expect(path.some((p) => p.x === df.outside[0] && p.z === df.outside[1])).toBe(true);
            expect(path.some((p) => p.x === dt.outside[0] && p.z === dt.outside[1])).toBe(true);
          }
        }
      }
    }
  });

  it('每个锚点都能从候梯位走到、也能走回候梯位', () => {
    for (const deck of VIEW_DECKS) {
      const w = WAIT_SLOTS[deck][0];
      const slot = { x: w[0], y: w[1], z: w[2] };
      for (const r of roomsOnDeck(deck)) {
        for (const a of ROOMS[r].anchors) {
          const p = anchorWorldPos(r, a.id);
          const there = planWalk(slot, p, deck);
          expect(there[there.length - 1]).toEqual(p);
          checkPath(deck, slot, there, new Set([r]));
          const back = planWalk(p, slot, deck);
          expect(back[back.length - 1]).toEqual(slot);
          checkPath(deck, p, back, new Set([r]));
        }
      }
    }
  });

  it('舰桥门在 x = 35 横隔壁上：从餐厅进舰桥沿 B 层门线', () => {
    const from = anchorWorldPos('mess', 'mess_seat_1');
    const to = anchorWorldPos('bridge', 'bridge_altar');
    const path = planWalk(from, to, 'B');
    const i = path.findIndex((p) => p.x === 34.4 && p.z === DOOR_LINE_Z.B);
    expect(i).toBeGreaterThan(0);
    expect(path[i + 1]).toMatchObject({ x: 35.6, z: DOOR_LINE_Z.B });
  });

  it('findRoomAt：按锚点所属层判断（core、bridge 归 B），廊道 / 井道为 null', () => {
    expect(findRoomAt('B', 5, 0)).toBe('core');
    expect(findRoomAt('C', 5, 0)).toBeNull();
    expect(findRoomAt('B', 40, 0)).toBe('bridge');
    expect(findRoomAt('A', 40, 0)).toBeNull();
    expect(findRoomAt('C', 12.75, 2.35)).toBe('cabin_zhou');
    expect(findRoomAt('A', 19.5, -2)).toBe('cold_store');
    expect(findRoomAt('A', 28, -2)).toBe('mess');
    expect(findRoomAt('A', 20, 5.25)).toBeNull();
    expect(findRoomAt('B', 24.75, 3.65)).toBeNull();
  });
});
