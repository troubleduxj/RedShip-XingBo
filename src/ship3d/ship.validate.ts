/* ship.validate —— 校验：家具布局、机位规则、整船配置。依赖 base + rooms + cameras。 */
import { CAPSULE, CAPSULE_H, CLEARANCE_H0, CORRIDOR, CamDef, DOORWAY, DOOR_LINE_Z, LIGHTS, MAX_LIGHTS, ROOM_FRONT_Z, Range, RoomDef, RoomId, VIEW_DECKS, Vec3, ViewDeck, WAIT_Z, capsuleHalfWidth, capsuleInHull, deckFloorY, hullInner } from './ship.base';
import { CABINS, FURNITURE, FurnDef, INTERIOR, ROOMS, ROOM_IDS, WAIT_SLOTS, WAIT_SLOT_X, WAIT_ZONE_X, isCrewCabin, roomsOnDeck } from './ship.rooms';
import { CAMERAS, RAD } from './ship.cameras';

/* ---------------- 家具布局校验（门线版） ---------------- */

const EPS = 1e-6;
/** 家具包围盒向内收缩量（容差） */
const FURN_SHRINK = 0.05;
/** 船员中心绕家具的净空半径（家具容差另由 FURN_SHRINK 抵消） */
const PATH_HALF = CAPSULE.radius + FURN_SHRINK;
/** 门线 / 门槛通道半宽（= 胶囊半径） */
const CORRIDOR_HALF = CAPSULE.radius;

interface Rect {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

function roomWalkBounds(room: RoomId, definition: RoomDef): Rect {
  return {
    x0: definition.x[0],
    x1: room === 'bridge' ? Math.min(definition.x[1], INTERIOR.bridgeCanopyX) : definition.x[1],
    z0: definition.z[0],
    z1: room === 'bridge' ? definition.z[1] : Math.min(definition.z[1], ROOM_FRONT_Z),
  };
}

function furnRect(f: FurnDef, shrink: number): Rect {
  const hx = f.size[0] / 2 - shrink;
  const hz = f.size[2] / 2 - shrink;
  return { x0: f.pos[0] - hx, x1: f.pos[0] + hx, z0: f.pos[2] - hz, z1: f.pos[2] + hz };
}

function rectsOverlap(a: Rect, b: Rect): boolean {
  return a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0;
}

function pointRectDist(x: number, z: number, b: Rect): number {
  const nx = Math.min(Math.max(x, b.x0), b.x1);
  const nz = Math.min(Math.max(z, b.z0), b.z1);
  return Math.hypot(x - nx, z - nz);
}

/** 线段 (ax, az) → (bx, bz) 到矩形的最近距离（采样） */
function segRectDist(ax: number, az: number, bx: number, bz: number, r: Rect): number {
  const n = Math.max(2, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.05));
  let best = Infinity;
  for (let i = 0; i <= n; i++) best = Math.min(best, pointRectDist(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n, r));
  return best;
}

function clearRoute(
  start: [number, number],
  end: [number, number],
  obstacles: Rect[],
  bounds: Rect,
): [number, number][] | null {
  const clearSegment = (a: [number, number], b: [number, number]) =>
    obstacles.every((r) => segRectDist(a[0], a[1], b[0], b[1], r) >= PATH_HALF);
  const inBounds = ([x, z]: [number, number]) =>
    x >= bounds.x0 + PATH_HALF && x <= bounds.x1 - PATH_HALF && z >= bounds.z0 + PATH_HALF && z <= bounds.z1 - PATH_HALF;
  if (!inBounds(start) || !inBounds(end)) return null;
  if (clearSegment(start, end)) return [start, end];

  const nodes: Array<[number, number]> = [start, end];
  for (const r of obstacles) {
    const margin = PATH_HALF + 0.06;
    for (const x of [r.x0 - margin, r.x1 + margin]) {
      for (const z of [r.z0 - margin, r.z1 + margin]) {
        if (x > bounds.x0 + PATH_HALF && x < bounds.x1 - PATH_HALF && z > bounds.z0 + PATH_HALF && z < bounds.z1 - PATH_HALF) {
          nodes.push([x, z]);
        }
      }
    }
  }

  const costs = nodes.map(() => Infinity);
  const previous = nodes.map(() => -1);
  const visited = new Set<number>();
  costs[0] = 0;
  while (visited.size < nodes.length) {
    let from = -1;
    for (let i = 0; i < nodes.length; i++) {
      if (!visited.has(i) && (from < 0 || costs[i] < costs[from])) from = i;
    }
    if (from < 0 || !Number.isFinite(costs[from])) break;
    if (from === 1) break;
    visited.add(from);
    for (let to = 0; to < nodes.length; to++) {
      if (visited.has(to) || !clearSegment(nodes[from], nodes[to])) continue;
      const next = costs[from] + Math.hypot(nodes[from][0] - nodes[to][0], nodes[from][1] - nodes[to][1]);
      if (next < costs[to]) {
        costs[to] = next;
        previous[to] = from;
      }
    }
  }
  if (!Number.isFinite(costs[1])) return null;
  const route: Array<[number, number]> = [];
  for (let at = 1; at >= 0; at = previous[at]) {
    route.push(nodes[at]);
    if (at === 0) break;
  }
  return route.reverse();
}

/** Shortest centerline route around solid furniture, shared by validation and crew movement. */
export function routeWithinRoom(
  room: RoomId,
  start: [number, number],
  end: [number, number],
): [number, number][] | null {
  const bounds = roomWalkBounds(room, ROOMS[room]);
  const obstacles = (FURNITURE[room] ?? [])
    .filter((f) => f.solid !== false)
    .map((f) => furnRect(f, FURN_SHRINK));
  return clearRoute(start, end, obstacles, bounds);
}

/**
 * 布局碰撞校验（俯视 xz）：
 * 1. 锚点中心不在 solid 家具内；2. 锚点 → 舱内门口点的通道（半宽 0.3）不穿 solid 家具；
 * 3. 门槛通道（门内点 → 门外点，半宽 0.35）与门线通道（门线 ± 0.35，横贯廊道）不碰 solid 家具；
 * 4. 候梯位（半径 0.35）不碰任何家具；5. 家具在所属舱室 x / z 内，且四角上下沿都在船壳内轮廓内。
 */
export function checkLayout(rooms: Record<RoomId, RoomDef>, furniture: Partial<Record<RoomId, FurnDef[]>>, waitSlots: Record<ViewDeck, Vec3[]>): string[] {
  const errs: string[] = [];
  for (const deck of VIEW_DECKS) {
    const deckRooms = Object.values(rooms).filter((r) => r.deck === deck);
    const all = deckRooms.flatMap((r) => (furniture[r.id] ?? []).map((f) => ({ room: r.id, f, name: `${r.id}/${f.id}` })));
    const solid = all.filter((x) => x.f.solid !== false).map((x) => ({ ...x, rect: furnRect(x.f, FURN_SHRINK) }));
    for (const r of deckRooms) {
      const ids = new Set<string>();
      for (const f of furniture[r.id] ?? []) {
        if (ids.has(f.id)) errs.push(`${r.id}/${f.id}: 家具 id 重复`);
        ids.add(f.id);
      }
      if (!r.door) continue;
      const [ix, iz] = r.door.inside;
      const [ox, oz] = r.door.outside;
      const roomSolids = solid.filter((x) => x.room === r.id);
      for (const a of r.anchors) {
        const [ax, , az] = a.pos;
        for (const s of roomSolids) {
          if (ax > s.rect.x0 && ax < s.rect.x1 && az > s.rect.z0 && az < s.rect.z1) errs.push(`${a.id}: 锚点位于家具 ${s.name} 内`);
        }
        const blockers = roomSolids.filter((s) => segRectDist(ax, az, ix, iz, s.rect) < PATH_HALF);
        if (blockers.length && !clearRoute([ax, az], [ix, iz], roomSolids.map((s) => s.rect), roomWalkBounds(r.id, r))) {
          errs.push(`${a.id}: 到门口的通道被家具 ${blockers[0].name} 阻挡`);
        }
      }
      for (const s of solid) if (segRectDist(ix, iz, ox, oz, s.rect) < CORRIDOR_HALF) errs.push(`${r.id}: 门槛通道被家具 ${s.name} 阻挡`);
    }
    const dl = DOOR_LINE_Z[deck];
    const lane: Rect = { x0: CORRIDOR[deck].x[0], x1: CORRIDOR[deck].x[1], z0: dl - CORRIDOR_HALF, z1: dl + CORRIDOR_HALF };
    for (const s of solid) if (rectsOverlap(lane, s.rect)) errs.push(`${deck}: 家具 ${s.name} 挡住门线通道`);
    waitSlots[deck].forEach((w, i) => {
      for (const x of all) if (pointRectDist(w[0], w[2], furnRect(x.f, FURN_SHRINK)) < CAPSULE.radius) errs.push(`${deck}: 候梯位 ${i} 碰到家具 ${x.name}`);
    });
    for (const x of all) {
      const r = rooms[x.room];
      const rc = furnRect(x.f, 0);
      if (rc.x0 < r.x[0] - EPS || rc.x1 > r.x[1] + EPS || rc.z0 < r.z[0] - EPS || rc.z1 > r.z[1] + EPS) {
        errs.push(`${x.name}: 家具超出舱室范围`);
        continue;
      }
      const ys = [x.f.pos[1], x.f.pos[1] + x.f.size[1]];
      const inHull = [rc.x0, rc.x1].every((cx) => ys.every((y) => Math.max(Math.abs(rc.z0), Math.abs(rc.z1)) <= hullInner(cx, y) + EPS));
      if (!inHull) errs.push(`${x.name}: 家具伸出船壳内轮廓`);
    }
  }
  return errs;
}

/* ---------------- 配置校验 ---------------- */

function boxesOverlap(a: RoomDef, b: RoomDef): boolean {
  const o = (p: Range, q: Range) => p[0] < q[1] - EPS && p[1] > q[0] + EPS;
  return o(a.x, b.x) && o(a.y, b.y) && o(a.z, b.z);
}

/** 门线胶囊净空：x 从本层最靠船尾的门 / 候梯位到最靠船首的门 / 候梯位，步长 0.25 */
export function doorLineClearance(deck: ViewDeck): { ok: boolean; worst: { x: number; margin: number } } {
  const xs = [...roomsOnDeck(deck).flatMap((r) => (ROOMS[r].door ? [ROOMS[r].door!.outside[0]] : [])), ...WAIT_SLOT_X];
  const y0 = deckFloorY(deck);
  let worst = { x: NaN, margin: Infinity };
  for (const dl of [DOOR_LINE_Z[deck], WAIT_Z[deck]]) {
    for (let x = Math.min(...xs); x <= Math.max(...xs) + EPS; x += 0.25) {
      for (let h = CLEARANCE_H0; h <= CAPSULE_H + EPS; h += 0.05) {
        const m = hullInner(x, y0 + h) - (dl + capsuleHalfWidth(h));
        if (m < worst.margin) worst = { x, margin: m };
      }
    }
  }
  return { ok: worst.margin >= -EPS, worst };
}

/** 舱室机位的偏航（视线水平投影与 −z 的夹角）/ 俯仰（度） */
export function camAngles(k: CamDef): { yaw: number; pitch: number } {
  const dx = k.target[0] - k.pos[0];
  const dy = k.target[1] - k.pos[1];
  const dz = k.target[2] - k.pos[2];
  return { yaw: Math.atan2(Math.abs(dx), -dz) / RAD, pitch: Math.atan2(dy, Math.hypot(dx, dz)) / RAD };
}

/** 机位规则的 x 范围（舰桥截到 bridgeCanopyX，与 layout.shellOfRoom 一致） */
export function camRoomX(r: RoomDef): Range {
  return r.id === 'bridge' ? [r.x[0], INTERIOR.bridgeCanopyX] : r.x;
}

/** 逃生舱坞例外（p4-plan §2.2 规则 1）：在居住舱后面看不到前脸，保留 P3 机位 */
export const ESCAPE_CAM = { minZ: 8, maxYaw: 10 };

/** 住舱官方 wide 例外：站在前脸内侧、越过床体端墙，正对床的长边（不改其他舱的廊道 gap 规则） */
export const CABIN_WIDE_CAM = { minZ: 4.25, maxZ: 4.55 };

/**
 * P4 机位规则 1–2（p4-plan §2.2）：
 * 1. z − 本舱前脸 ∈ gap，且 ≤ 廊道外沿 + 0.6（火种库没有廊道，不查）；x 离本舱两端 ≥ 0.3；y 在本舱竖向范围内；
 * 2. 偏航 ∈ yaw[kind]、俯仰 ∈ pitch；wide 机位与看点分处舱室中线两侧、各离中线 ≥ offCenter·宽；cams[0] 是 wide。
 * 逃生舱坞例外：z ≥ 8、偏航 ≤ 10°、必须带 nearZ。
 * 六个住宿舱官方 wide（cams[0]）例外：z 在 CABIN_WIDE_CAM 内（门口内侧，越过床体端墙），其余规则仍适用。
 */
export function camRuleErrors(r: RoomDef): string[] {
  const c = CAMERAS.room;
  const errs: string[] = [];
  if (r.cams[0] && r.cams[0].kind !== 'wide') errs.push(`${r.id}: cams[0] 不是 wide`);
  const front = Math.min(r.z[1], ROOM_FRONT_Z);
  const [x0, x1] = camRoomX(r);
  const mid = (x0 + x1) / 2;
  const w = x1 - x0;
  r.cams.forEach((k, i) => {
    const tag = `${r.id} 机位 ${i}`;
    const [x, y, z] = k.pos;
    const { yaw, pitch } = camAngles(k);
    if (k.target[2] >= z) errs.push(`${tag}: 视线不朝 −z`);
    if (y < r.y[0] || y > r.y[1]) errs.push(`${tag}: y 不在舱内`);
    if (r.id === 'escape_bay') {
      if (z < ESCAPE_CAM.minZ - EPS || yaw > ESCAPE_CAM.maxYaw + EPS || k.nearZ === undefined) errs.push(`${tag}: 逃生舱坞例外机位不合规`);
      return;
    }
    if (isCrewCabin(r.id) && i === 0) {
      if (z < CABIN_WIDE_CAM.minZ - EPS || z > CABIN_WIDE_CAM.maxZ + EPS) {
        errs.push(`${tag}: 住舱官方 wide 应在门口内侧 z ${CABIN_WIDE_CAM.minZ}–${CABIN_WIDE_CAM.maxZ}`);
      }
    } else {
      const gap = z - front;
      if (gap < c.gap[0] - EPS || gap > c.gap[1] + EPS) errs.push(`${tag}: 离前脸 ${gap.toFixed(2)} 不在 ${c.gap.join('–')}`);
    }
    if (r.deck !== 'V') {
      const outer = Math.min(INTERIOR.corridor.maxZ, hullInner(x, deckFloorY(r.deck) + INTERIOR.corridor.footY));
      if (z > outer + 0.6 + EPS) errs.push(`${tag}: z ${z} 超出廊道外沿 ${outer.toFixed(2)} + 0.6`);
    }
    if (x < x0 + 0.3 - EPS || x > x1 - 0.3 + EPS) errs.push(`${tag}: x 离舱室端 < 0.3`);
    const yr = c.yaw[k.kind];
    if (yaw < yr[0] - EPS || yaw > yr[1] + EPS) errs.push(`${tag}: 偏航 ${yaw.toFixed(1)}° 不在 ${yr.join('–')}`);
    if (pitch < c.pitch[0] - EPS || pitch > c.pitch[1] + EPS) errs.push(`${tag}: 俯仰 ${pitch.toFixed(1)}° 不在 ${c.pitch.join('–')}`);
    if (k.kind === 'wide') {
      const a = x - mid;
      const b = k.target[0] - mid;
      if (a * b >= 0 || Math.abs(a) < c.offCenter * w - EPS || Math.abs(b) < c.offCenter * w - EPS) errs.push(`${tag}: wide 不是对角构图（offCenter）`);
    }
  });
  return errs;
}

/** 返回错误列表；空数组表示配置合法 */
export function validateShipConfig(): string[] {
  const errs: string[] = [];
  const seen = new Set<string>();
  const margin = CAPSULE.radius;
  for (const id of ROOM_IDS) {
    const r = ROOMS[id];
    if (r.id !== id) errs.push(`${id}: id 不一致`);
    if (r.cams.length < 1) errs.push(`${id}: 缺少机位`);
    errs.push(...camRuleErrors(r));
    const sealed = r.access === 'sealed';
    if (sealed !== (r.door === null)) errs.push(`${id}: sealed 舱不做寻路（door = null），其余舱必须有门`);
    if (!sealed && r.anchors.length < 2) errs.push(`${id}: 锚点少于 2 个`);
    if (sealed && (r.anchors.length || FURNITURE[id])) errs.push(`${id}: 封锁舱不登记锚点 / 家具`);
    if (r.access === 'private' && !r.owner) errs.push(`${id}: private 舱缺少主人`);
    if (r.access === 'restricted' && !r.allow?.length) errs.push(`${id}: restricted 舱缺少白名单`);
    for (const a of r.anchors) {
      if (seen.has(a.id)) errs.push(`锚点 id 重复: ${a.id}`);
      seen.add(a.id);
      const [x, y, z] = a.pos;
      if (x < r.x[0] + margin - EPS || x > r.x[1] - margin + EPS || z < r.z[0] + margin - EPS || z > r.z[1] - margin + EPS) errs.push(`${a.id}: 超出舱室 ${id} 范围`);
      if (!capsuleInHull(x, y, z)) errs.push(`${a.id}: 胶囊伸出船壳内轮廓`);
    }
    const d = r.door;
    if (d && r.deck !== 'V') {
      const deck = r.deck as ViewDeck;
      if (d.axis === 'z') {
        if (Math.abs(d.z - r.z[1]) > EPS) errs.push(`${id}: 门不在前脸上`);
        if (d.x - r.x[0] < 0.6 - EPS || r.x[1] - d.x < 0.6 - EPS) errs.push(`${id}: 门离舱室 x 边界 < 0.6`);
      } else if (Math.abs(d.x - r.x[0]) > EPS) errs.push(`${id}: 横隔壁门不在舱室船尾端面上`);
      if (Math.abs(d.outside[1] - DOOR_LINE_Z[deck]) > EPS) errs.push(`${id}: 门外点不在门线上`);
      const span: Range = d.axis === 'z' ? [d.x - DOORWAY.width / 2, d.x + DOORWAY.width / 2] : [d.x, d.x];
      if (span[1] > WAIT_ZONE_X[0] + EPS && span[0] < WAIT_ZONE_X[1] - EPS) errs.push(`${id}: 门落在候梯区 x ${WAIT_ZONE_X.join('→')}`);
      const cx = CORRIDOR[deck].x;
      if (d.outside[0] < cx[0] - EPS || d.outside[0] > cx[1] + EPS) errs.push(`${id}: 门外点不在廊道 x 范围内`);
      for (const [px, pz] of [d.inside, d.outside]) if (!capsuleInHull(px, deckFloorY(deck), pz)) errs.push(`${id}: 门口点胶囊伸出船壳`);
    }
  }
  for (let i = 0; i < ROOM_IDS.length; i++)
    for (let j = i + 1; j < ROOM_IDS.length; j++) if (boxesOverlap(ROOMS[ROOM_IDS[i]], ROOMS[ROOM_IDS[j]])) errs.push(`${ROOM_IDS[i]} 与 ${ROOM_IDS[j]} 重叠`);
  for (const c of CABINS) if (!ROOMS[c.id].anchors.some((a) => a.id === `cabin_${c.short}_bed`)) errs.push(`${c.id}: 缺少床位锚点`);
  for (const deck of VIEW_DECKS) {
    const c = doorLineClearance(deck);
    if (!c.ok) errs.push(`${deck}: 门线胶囊在 x ${c.worst.x.toFixed(2)} 处伸出船壳 ${(-c.worst.margin).toFixed(3)} m`);
  }
  if (LIGHTS.length > MAX_LIGHTS) errs.push(`光源数量 ${LIGHTS.length} 超过 ${MAX_LIGHTS}`);
  errs.push(...checkLayout(ROOMS, FURNITURE, WAIT_SLOTS));
  return errs;
}
