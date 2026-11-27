/* ============================================================
   层内寻路：「门—廊道」路径
   舱内段绕开 solid 家具；跨舱再经门线连接。
   起点 / 终点在廊道（候梯位、出梯点）时直接上 / 下门线。
   舱室是凸盒、门洞开在前脸（舰桥开在 x = 35 横隔壁），所以路径不会穿墙。
   ============================================================ */
import { DOOR_LINE_Z, ROOMS, deckFloorY, roomsOnDeck, type DeckId, type RoomId, type ViewDeck } from '../ship.config';

export interface P3 {
  x: number;
  y: number;
  z: number;
}

export function p3(x: number, y: number, z: number): P3 {
  return { x, y, z };
}

export function dist(a: P3, b: P3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

/** 锚点世界坐标 */
export function anchorWorldPos(roomId: RoomId, anchorId: string): P3 {
  const a = ROOMS[roomId].anchors.find((x) => x.id === anchorId);
  if (!a) throw new Error(`未知锚点 ${roomId}/${anchorId}`);
  return p3(a.pos[0], a.pos[1], a.pos[2]);
}

/** 层内 x / z 所在舱室（按锚点所属层：core、bridge 归 B）；廊道 / 井道返回 null */
export function findRoomAt(deck: DeckId, x: number, z: number): RoomId | null {
  for (const rid of roomsOnDeck(deck)) {
    const r = ROOMS[rid];
    if (x >= r.x[0] && x <= r.x[1] && z >= r.z[0] && z <= r.z[1]) return rid;
  }
  return null;
}

/** 同层步行路径（不含起点），世界坐标；y 取 deck 地板 */
export function planWalk(from: P3, to: P3, deck: DeckId): P3[] {
  const y = deckFloorY(deck);
  const dl = DOOR_LINE_Z[deck as ViewDeck];
  const rf = findRoomAt(deck, from.x, from.z);
  const rt = findRoomAt(deck, to.x, to.z);
  const raw: P3[] = [];
  // 舱内段目前不插中间点：直接把门内侧当成入舱点（家具绕行由 crewAgent 的局部避让处理）。
  // 保留 room / start 形参是为了将来接 routeWithinRoom 时不用改调用点。
  const appendRoomRoute = (_room: RoomId, _start: P3, end: P3) => {
    raw.push(end);
  };

  if (rf && rf === rt) appendRoomRoute(rf, from, to);
  else {
    const df = rf ? ROOMS[rf].door : null;
    const dt = rt ? ROOMS[rt].door : null;
    if (rf && !df) throw new Error(`舱室 ${rf} 无门，不做寻路`);
    if (rt && !dt) throw new Error(`舱室 ${rt} 无门，不做寻路`);
    if (df) {
      appendRoomRoute(rf!, from, p3(df.inside[0], y, df.inside[1]));
      raw.push(p3(df.outside[0], y, df.outside[1]));
    }
    else raw.push(p3(from.x, y, dl));
    if (dt) {
      raw.push(p3(dt.outside[0], y, dt.outside[1]));
      const inside = p3(dt.inside[0], y, dt.inside[1]);
      raw.push(inside);
      appendRoomRoute(rt!, inside, to);
    }
    else raw.push(p3(to.x, y, dl), to);
  }
  const out: P3[] = [];
  let prev = from;
  for (const p of raw) {
    const q = p3(p.x, y, p.z);
    if (dist(prev, q) > 1e-6) {
      out.push(q);
      prev = q;
    }
  }
  return out;
}
