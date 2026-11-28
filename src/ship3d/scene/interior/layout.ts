/* ============================================================
   舱内几何布局（FEAT-003）：纯函数，不依赖 THREE / document。
   RoomShell / Slabs / Corridor / Fillers / Doors / ElevatorShaft 渲染与 cameraOcclusion.test 共用同一份数据：
   - 截面：矩形 ∩ 船壳内轮廓（hullInner），按 x 站位放样（贴船壳内衬墙、横隔墙、地板格栅）
   - 楼板轮廓、廊道外沿
   - 标牌（舱号 / 门号 / 门槛警示条）的位置与朝向——竖直面上的标牌只允许 z ≤ INTERIOR.signMaxZ
   - 遮挡物 AABB（门框立柱 / 门楣 / 门扇栅条、横隔墙与端头包边、井道框、栏杆、Filler、核心检修走道）
   - 舱室机位的遮挡采样点
   坐标：世界坐标（与 ship.config 相同）；props 的舱内局部坐标见 roomFrame。
   ============================================================ */
import {
  CAMERAS, CORRIDOR, DECKS, DOORWAY, ELEVATOR, ELEVATOR_DOOR, FILLERS, FURNITURE, HULL_PROFILE, INTERIOR, ROOMS, ROOM_FRONT_Z, ROOM_IDS,
  SHAFT_BOX, SLAB_T, VIEW_DECKS, canEnter, deckFloorY, hullInner, roomsOnDeck, type CrewId, type FillerDef, type FurnDef, type Range, type RoomDef,
  type RoomId, type Vec2, type Vec3, type ViewDeck,
} from '../../ship.config';

const EPS = 1e-6;

/* ---------------- 舱号 / 门牌文字 ---------------- */

/** 舱号：层 + 同层序号，如 'B-06'（餐厅） */
export function roomCode(id: RoomId): string {
  const r = ROOMS[id];
  const n = roomsOnDeck(r.deck).indexOf(id) + 1;
  return `${r.deck}-${n < 10 ? `0${n}` : n}`;
}

/** 舱号牌文字：'B·06'（中点 U+00B7，和角标机位号 CAM-B-06 区分开；P5 R2） */
export function roomPlateText(id: RoomId): string {
  return roomCode(id).replace('-', '\u00B7');
}

/** 舱名牌：'B·餐厅' */
export function roomSign(id: RoomId): string {
  return `${ROOMS[id].deck}·${ROOMS[id].zh}`;
}

/** 文字贴片宽度估算（与 procedural.textAtlas 的 48 px 粗体 / 64 px 单元一致：中文约 0.75 h、ASCII 约 0.42 h，两侧留白 0.25 h） */
export function estimateLabelWidth(label: string, h: number): number {
  let w = 0.25;
  for (const ch of label) w += ch.charCodeAt(0) > 0x2e80 ? 0.75 : 0.42;
  return w * h;
}

/* ---------------- 竖向范围 ---------------- */

/** A 层顶（5.0）是船壳；其余舱的天花 = 上一层楼板底面；火种库天花 = C 层楼板底面 */
export function roomCeilY(r: RoomDef): number {
  if (r.deck === 'V') return deckFloorY('C') - SLAB_T;
  return r.y[1] >= DECKS.A.y[1] - EPS ? r.y[1] : r.y[1] - SLAB_T;
}

/** 前脸（内衬与格栅不越过 z = 4.9；舰桥 z 到 6.5 的部分是 B 层廊道尽头的延伸） */
export function roomFrontZ(r: RoomDef): number {
  return Math.min(r.z[1], ROOM_FRONT_Z);
}

/** 前脸朝廊道（z1 = 4.9）的舱：有门框、端头包边 */
export function isFrontRoom(r: RoomDef): boolean {
  return r.deck !== 'V' && Math.abs(r.z[1] - ROOM_FRONT_Z) < EPS;
}

/* ---------------- 截面放样 ---------------- */

/** 壳体规格：舱室与非舱室区共用；hull = 受船壳内轮廓约束（火种库在腹部装甲内，不受约束） */
export interface ShellSpec {
  x: Range;
  z: Range;
  y: Range;
  hull: boolean;
}

export function shellOfRoom(r: RoomDef): ShellSpec {
  const x: Range = r.id === 'bridge' ? [r.x[0], INTERIOR.bridgeCanopyX] : r.x;
  return { x, z: [r.z[0], roomFrontZ(r)], y: [r.y[0], roomCeilY(r)], hull: r.deck !== 'V' };
}

/** 截面采样高度：两端 + 船壳表行（严格之间） */
export function sectionYs(y: Range): number[] {
  const { y0, dy } = HULL_PROFILE;
  const out = [y[0]];
  for (let k = Math.ceil((y[0] - y0) / dy + 1e-9); y0 + k * dy < y[1] - 1e-9; k++) out.push(Math.round((y0 + k * dy) * 1e4) / 1e4);
  out.push(y[1]);
  return out;
}

/** x 放样站位：两端 + 船壳表站位（站位之间 hullInner 对 x 线性，放样面不会伸出船壳） */
export function shellStations(x: Range): number[] {
  return [x[0], ...HULL_PROFILE.x.filter((s) => s > x[0] + 1e-3 && s < x[1] - 1e-3), x[1]];
}

export interface SectionRow {
  y: number;
  l: number;
  r: number;
}

/** x 处截面：每个 y 的左 / 右 z（夹到矩形 ∩ 船壳内轮廓；没有空间时收成一点） */
export function sectionAt(s: ShellSpec, x: number, ys: number[]): SectionRow[] {
  return ys.map((y) => {
    let l = s.z[0];
    let r = s.z[1];
    if (s.hull) {
      const w = hullInner(x, y);
      l = Math.max(l, -w);
      r = Math.min(r, w);
    }
    if (r < l) {
      const m = Math.min(Math.max((l + r) / 2, s.z[0]), s.z[1]);
      l = m;
      r = m;
    }
    return { y, l, r };
  });
}

/** 截面闭合路径 (z, y)：左舷自下而上 → 天花 → 右舷自上而下（长度 2·ys.length） */
export function sectionPath(rows: SectionRow[]): Vec2[] {
  return [...rows.map((p) => [p.l, p.y] as Vec2), ...rows.slice().reverse().map((p) => [p.r, p.y] as Vec2)];
}

/** 左舷后墙（内衬）表面在 (x, y) 处的 z */
export function backWallZ(s: ShellSpec, x: number, y: number): number {
  return sectionAt(s, x, [y])[0].l;
}

/** 后墙在 x 区间、y 区间内离舱内最近的 z（挂墙道具贴着它放，不会嵌进内衬） */
export function backWallZMax(s: ShellSpec, x: Range, y: Range): number {
  let best = -Infinity;
  for (let i = 0; i <= 4; i++)
    for (let j = 0; j <= 4; j++) best = Math.max(best, backWallZ(s, x[0] + ((x[1] - x[0]) * i) / 4, y[0] + ((y[1] - y[0]) * j) / 4));
  return best;
}

/** 后墙在 y 处的倾角（绕 x 旋转量，使朝 +z 的贴片贴合内衬） */
export function backWallTilt(s: ShellSpec, x: number, y: number): number {
  const d = 0.1;
  return Math.atan((backWallZ(s, x, y + d) - backWallZ(s, x, y - d)) / (2 * d));
}

/** 前脸横隔墙端头包边 / 门框能立住的高度区间（船壳内轮廓 ≥ 前脸 − 包边一半） */
export function frontSpanY(x: number, y: Range): Range | null {
  const need = ROOM_FRONT_Z - INTERIOR.cap.d / 2;
  let a = NaN;
  let b = NaN;
  for (let y0 = y[0]; y0 <= y[1] + 1e-9; y0 += 0.05) {
    if (hullInner(x, y0) >= need) {
      if (Number.isNaN(a)) a = y0;
      b = y0;
    } else if (!Number.isNaN(a)) break;
  }
  if (Number.isNaN(a) || b - a < 0.3) return null;
  return [a, Math.min(b, y[1])];
}

/* ---------------- 地板 / 楼板轮廓（俯视 (x, z) 多边形） ---------------- */

/** 按 x 采样的上下沿多边形：右沿（+z）x 递增，左沿 x 递减；宽度不足 minW 的端部截掉 */
export function bandPolygon(x: Range, left: (x: number) => number, right: (x: number) => number, minW = 0.2, step = 0.5): Vec2[] {
  const xs: number[] = [];
  for (let v = x[0]; v < x[1] - 1e-6; v += step) xs.push(v);
  xs.push(x[1]);
  for (const s of HULL_PROFILE.x) if (s > x[0] && s < x[1]) xs.push(s);
  xs.sort((a, b) => a - b);
  const ok = xs.filter((v) => right(v) - left(v) >= minW);
  if (ok.length < 2) return [];
  return [...ok.map((v) => [v, right(v)] as Vec2), ...ok.slice().reverse().map((v) => [v, left(v)] as Vec2)];
}

/** 舱室地板格栅轮廓（内缩 gratingInset，贴船壳收窄） */
export function gratingOutline(r: RoomDef): Vec2[] {
  const s = shellOfRoom(r);
  const k = INTERIOR.gratingInset;
  const y = r.y[0] + 0.02;
  const x: Range = [s.x[0] + k, Math.min(s.x[1], 44) - k];
  if (!s.hull) return bandPolygon(x, () => s.z[0] + k, () => s.z[1] - k);
  return bandPolygon(x, (v) => Math.max(s.z[0], -hullInner(v, y)) + k, (v) => Math.min(s.z[1], hullInner(v, y)) - k);
}

/** 廊道外沿 z：min(maxZ, hullInner(x, 地板 + footY)) */
export function corridorOuterZ(deck: ViewDeck, x: number): number {
  return Math.min(INTERIOR.corridor.maxZ, hullInner(x, deckFloorY(deck) + INTERIOR.corridor.footY));
}

export interface SlabDef {
  id: string;
  /** 楼板顶面 y（= 本层地板） */
  y: number;
  outline: Vec2[];
  holes: Vec2[][];
}

function rect(x: Range, z: Range): Vec2[] {
  return [[x[0], z[1]], [x[1], z[1]], [x[1], z[0]], [x[0], z[0]]];
}

/** 三层楼板：按船壳平面轮廓；廊道段外沿取 corridorOuterZ；升降井、爬梯、核心坑（B）、舰桥挑高（A 止于 x 35）开洞 */
export function slabDefs(): SlabDef[] {
  const shaft = rect(SHAFT_BOX.x, SHAFT_BOX.z);
  const ladder = rect(INTERIOR.ladder.hole.x, INTERIOR.ladder.hole.z);
  const side = (deck: ViewDeck) => {
    const y = deckFloorY(deck);
    const cx = CORRIDOR[deck].x;
    return {
      left: (x: number) => -hullInner(x, y),
      right: (x: number) => (x >= cx[0] - EPS && x <= cx[1] + EPS ? Math.max(hullInner(x, y), corridorOuterZ(deck, x)) : hullInner(x, y)),
    };
  };
  const a = side('A');
  const b = side('B');
  const c = side('C');
  const cw = INTERIOR.coreCatwalkZ;
  return [
    { id: 'A', y: deckFloorY('A'), outline: bandPolygon([1, 35], a.left, a.right), holes: [shaft, ladder] },
    { id: 'A-gallery', y: deckFloorY('A'), outline: bandPolygon(INTERIOR.balcony.x, () => INTERIOR.balcony.z[0], () => INTERIOR.balcony.z[1]), holes: [] },
    { id: 'B', y: deckFloorY('B'), outline: bandPolygon([9, 45], b.left, b.right), holes: [shaft, ladder] },
    // 核心坑之上只留右舷检修走道 + 廊道
    { id: 'B-catwalk', y: deckFloorY('B'), outline: bandPolygon([1, 9], () => cw, b.right), holes: [] },
    { id: 'C', y: deckFloorY('C'), outline: bandPolygon([1, 45], c.left, c.right), holes: [] },
  ];
}

/* ---------------- 横隔墙 ---------------- */

export interface BulkheadDef {
  room: RoomId;
  /** 隔墙所在 x（舱室端面） */
  x: number;
  /** 向舱内挤出的方向：+1（船尾端，向 +x）/ −1（船首端） */
  dir: 1 | -1;
  shell: ShellSpec;
}

/** 每舱两端各一片（厚 bulkheadHalf，相邻两舱合计 0.2）；舰桥两端不做（x 35 由餐厅 / 简报室提供，船首是座舱） */
export function bulkheads(): BulkheadDef[] {
  const out: BulkheadDef[] = [];
  for (const id of ROOM_IDS) {
    if (id === 'bridge') continue;
    const r = ROOMS[id];
    const s = shellOfRoom(r);
    out.push({ room: id, x: r.x[0], dir: 1, shell: s }, { room: id, x: r.x[1], dir: -1, shell: s });
  }
  return out;
}

/* ---------------- 前脸：端头包边 / 门框 / 门扇 ---------------- */

export interface FrontBox {
  id: string;
  room: RoomId | null;
  min: Vec3;
  max: Vec3;
}

function box(id: string, room: RoomId | null, x: Range, y: Range, z: Range): FrontBox {
  return { id, room, min: [x[0], y[0], z[0]], max: [x[1], y[1], z[1]] };
}

/** 前脸端头包边：同层同一 x 只做一根 */
export function frontCaps(): FrontBox[] {
  const out: FrontBox[] = [];
  const seen = new Set<string>();
  const { w, d, proud } = INTERIOR.cap;
  for (const id of ROOM_IDS) {
    const r = ROOMS[id];
    if (!isFrontRoom(r)) continue;
    for (const xb of r.x) {
      const span = frontSpanY(xb, [r.y[0], roomCeilY(r)]);
      const key = `${r.deck}|${xb}|${span?.join(',')}`;
      if (!span || seen.has(key)) continue;
      seen.add(key);
      out.push(box(`cap:${id}:${xb}`, id, [xb - w / 2, xb + w / 2], span, [ROOM_FRONT_Z - d + proud, ROOM_FRONT_Z + proud]));
    }
  }
  return out;
}

export interface DoorFrameDef {
  room: RoomId;
  /** 门洞中心（x, 地板 y, z） */
  pos: Vec3;
  /** 门洞法线轴：'z' 前脸门（门扇沿 x 滑开）/ 'x' 舰桥门（门扇沿 z 滑开） */
  axis: 'x' | 'z';
  parts: FrontBox[];
}

/** 门框：两根立柱 + 门楣（门洞 1.0 × 2.1） */
export function doorFrames(): DoorFrameDef[] {
  const { post, depth, lintel } = INTERIOR.doorFrame;
  const hw = DOORWAY.width / 2;
  const H = DOORWAY.height;
  const out: DoorFrameDef[] = [];
  for (const id of ROOM_IDS) {
    const r = ROOMS[id];
    const d = r.door;
    if (!d) continue;
    const y0 = deckFloorY(r.deck);
    const yr: Range = [y0, y0 + H + lintel];
    if (d.axis === 'z') {
      const z: Range = [d.z - depth / 2, d.z + depth / 2];
      out.push({
        room: id, pos: [d.x, y0, d.z], axis: 'z',
        parts: [
          box(`post:${id}:a`, id, [d.x - hw - post, d.x - hw], yr, z),
          box(`post:${id}:b`, id, [d.x + hw, d.x + hw + post], yr, z),
          box(`lintel:${id}`, id, [d.x - hw - post, d.x + hw + post], [y0 + H, y0 + H + lintel], z),
        ],
      });
    } else {
      const x: Range = [d.x - depth / 2, d.x + depth / 2];
      out.push({
        room: id, pos: [d.x, y0, d.z], axis: 'x',
        parts: [
          box(`post:${id}:a`, id, x, yr, [d.z - hw - post, d.z - hw]),
          box(`post:${id}:b`, id, x, yr, [d.z + hw, d.z + hw + post]),
          box(`lintel:${id}`, id, x, [y0 + H, y0 + H + lintel], [d.z - hw - post, d.z + hw + post]),
        ],
      });
    }
  }
  return out;
}

/**
 * 前脸门（z = 4.9，门洞法线朝剖面镜头）：门框 / 门扇放在 LAYERS.FRONT，舱室镜头不画（用户选 1A）。
 * 舰桥门（x = 35 横隔壁上，法线 x）不朝镜头，照常在 layer 0。
 */
export function isFrontDoor(f: DoorFrameDef): boolean {
  return f.axis === 'z';
}

/**
 * 栅格门扇（每扇：2 根竖梃 + 3 根横档），open ∈ [0, 1]：0 关闭（两扇在门洞中线相接），1 全开（滑出门洞）。
 * 返回各杆件的中心与尺寸（世界坐标）；门扇在门框的廊道一侧（偏 doorLeaf.z）。
 */
export function doorLeafBars(f: DoorFrameDef, open: number): { c: Vec3; s: Vec3 }[] {
  const L = INTERIOR.doorLeaf;
  const W = DOORWAY.width / 2;
  const H = DOORWAY.height;
  const out: { c: Vec3; s: Vec3 }[] = [];
  for (const side of [-1, 1]) {
    const mid = side * (W / 2 + W * open);
    const bars: { u: number; y: number; su: number; sy: number }[] = [
      { u: mid - side * (W / 2 - L.stile / 2), y: H / 2, su: L.stile, sy: H },
      { u: mid + side * (W / 2 - L.stile / 2), y: H / 2, su: L.stile, sy: H },
      ...L.rails.map((ry) => ({ u: mid, y: ry, su: W, sy: L.rail })),
    ];
    for (const b of bars) {
      if (f.axis === 'z') out.push({ c: [f.pos[0] + b.u, f.pos[1] + b.y, f.pos[2] + L.z], s: [b.su, b.sy, L.depth] });
      else out.push({ c: [f.pos[0] - L.z, f.pos[1] + b.y, f.pos[2] + b.u], s: [L.depth, b.sy, b.su] });
    }
  }
  return out;
}

/**
 * 开门规则（Doors 每帧调用）：同层（脚底高差 ≤ 0.5）、非乘梯、离门中心 < radius、且 canEnter(船员, 舱) 的船员在场。
 * 武器库只对 lu_ye 开；别人的居住舱对非主人不开。
 */
export function doorWantsOpen(f: DoorFrameDef, crew: { id: CrewId; state: string; pos: { x: number; y: number; z: number } }[], radius: number): boolean {
  for (const a of crew) {
    if (a.state === 'riding') continue;
    if (Math.abs(a.pos.y - f.pos[1]) > 0.5) continue;
    if (Math.hypot(a.pos.x - f.pos[0], a.pos.z - f.pos[2]) >= radius) continue;
    if (canEnter(a.id, f.room)) return true;
  }
  return false;
}

/* ---------------- 升降井停靠口门框 ---------------- */

export function shaftFrames(): FrontBox[] {
  const p = INTERIOR.shaft.post;
  const z: Range = [SHAFT_BOX.z[1] - p / 2, SHAFT_BOX.z[1] + p / 2];
  const cx = ELEVATOR.car.x;
  const fx = ELEVATOR_DOOR.frameX;
  const H = ELEVATOR_DOOR.frameH;
  return VIEW_DECKS.flatMap((deck) => {
    const y0 = deckFloorY(deck);
    return [
      box(`shaftPost:${deck}:a`, null, [cx - fx - p / 2, cx - fx + p / 2], [y0, y0 + H], z),
      box(`shaftPost:${deck}:b`, null, [cx + fx - p / 2, cx + fx + p / 2], [y0, y0 + H], z),
      box(`shaftLintel:${deck}`, null, [cx - fx - p / 2, cx + fx + p / 2], [y0 + H, y0 + H + 0.14], z),
    ];
  });
}

/* ---------------- 廊道尽头 ---------------- */

/** A 层挑台栏杆（俯瞰舰桥）：立柱 + 扶手的包围盒 */
export function balconyRails(): FrontBox[] {
  const B = INTERIOR.balcony;
  const R = INTERIOR.railing;
  const y0 = deckFloorY('A');
  const stairX = INTERIOR.bridgeStair.x[1];
  return [
    box('rail:balcony:x', null, [B.x[1] - R.post / 2, B.x[1] + R.post / 2], [y0, y0 + R.h], [B.z[0], B.z[1]]),
    // Inboard rail stops at the stair opening.
    box('rail:balcony:z', null, [stairX, B.x[1]], [y0, y0 + R.h], [B.z[0] - R.post / 2, B.z[0] + R.post / 2]),
  ];
}

/** 廊道端墙（x = 1 船尾端；C 层两端 x 11 / 35.3）与 B 层舰桥门所在的 x 35 隔墙（门洞左右 + 门楣以上） */
export function corridorEndWalls(): FrontBox[] {
  const out: FrontBox[] = [];
  const t = INTERIOR.bulkheadHalf;
  const ends: [ViewDeck, number, 1 | -1][] = [['A', CORRIDOR.A.x[0], 1], ['B', CORRIDOR.B.x[0], 1], ['C', CORRIDOR.C.x[0], 1], ['C', CORRIDOR.C.x[1], -1]];
  for (const [deck, x, dir] of ends) {
    const y0 = deckFloorY(deck);
    const top = deck === 'A' ? DECKS.A.y[1] : DECKS[deck].y[1] - SLAB_T;
    const xr: Range = dir > 0 ? [x, x + 2 * t] : [x - 2 * t, x];
    out.push(box(`end:${deck}:${x}`, null, xr, [y0, top], [ROOM_FRONT_Z, corridorOuterZ(deck, x)]));
  }
  // 舰桥门隔墙：z 4.9 → 船壳（不夹 6.5：门洞外沿 6.55 + 门框 0.1 仍在船壳内）
  const d = ROOMS.bridge.door!;
  const y0 = deckFloorY('B');
  const top = DECKS.B.y[1] - SLAB_T;
  const xr: Range = [d.x - t, d.x + t];
  const hw = DOORWAY.width / 2 + INTERIOR.doorFrame.post;
  const zOut = hullInner(d.x, y0 + DOORWAY.height);
  out.push(box('bridgeWall:aft', 'bridge', xr, [y0, top], [ROOM_FRONT_Z, d.z - hw]));
  out.push(box('bridgeWall:out', 'bridge', xr, [y0, top], [d.z + hw, Math.max(d.z + hw + 0.02, zOut)]));
  out.push(box('bridgeWall:top', 'bridge', xr, [y0 + DOORWAY.height + INTERIOR.doorFrame.lintel, top], [d.z - hw, d.z + hw]));
  return out;
}

/* ---------------- 标牌 ---------------- */

/** code 舱名牌（LAYERS.NAME）· plate 舱号牌（贴横隔墙，detail 层）· doorNo 门号地贴 · threshold 门槛警示条 */
export type SignKind = 'code' | 'plate' | 'doorNo' | 'threshold';

export interface SignDef {
  id: string;
  room: RoomId;
  kind: SignKind;
  /** 文字（threshold 无） */
  label?: string;
  pos: Vec3;
  rot: Vec3;
  /** 贴片宽 / 高（文字宽为估算值，渲染时按图集实际宽度） */
  w: number;
  h: number;
  /** 贴在竖直面上（舱号）；地面贴片为 false */
  vertical: boolean;
}

const FLOOR_ROT: Vec3 = [-Math.PI / 2, 0, 0];
const FLOOR_ROT_X: Vec3 = [-Math.PI / 2, 0, Math.PI / 2];

/**
 * 舱号牌所贴的横隔墙（P4 §2.4）：离 cams[0].pos.x 较远的那一端（相等取船尾端），
 * face = 隔墙朝舱内的表面 x，dir = 朝舱内的方向。舰桥两端没有自己的隔墙：贴 x 35（导航室 / 餐厅隔墙的船首面）。
 */
export function plateWall(id: RoomId): { face: number; dir: 1 | -1 } {
  const r = ROOMS[id];
  if (id === 'bridge') return { face: r.x[0], dir: 1 };
  const cx = r.cams[0].pos[0];
  const t = INTERIOR.bulkheadHalf;
  return Math.abs(r.x[0] - cx) >= Math.abs(r.x[1] - cx) ? { face: r.x[0] + t, dir: 1 } : { face: r.x[1] - t, dir: -1 };
}

/**
 * 全部标牌：舱名牌挂在左舷后墙（内衬上，按倾角贴合，LAYERS.NAME 只在全景 / 楼层显示）；
 * 舱号牌贴在横隔墙舱内侧面（舱室镜头里唯一的竖直标牌）；门号做廊道地面贴片；警示条只铺门槛地面。
 * 任何 z > signMaxZ 的竖直面上都不放标牌 / 警示条（cameraOcclusion.test 断言）。
 */
export function signDefs(): SignDef[] {
  const out: SignDef[] = [];
  const C = INTERIOR.code;
  const PL = INTERIOR.plate;
  for (const id of ROOM_IDS) {
    const r = ROOMS[id];
    const s = shellOfRoom(r);
    const label = roomSign(id);
    const w = estimateLabelWidth(label, C.h);
    const x = s.x[0] + C.fromAft + w / 2;
    const y = Math.min(r.y[0] + C.lift, s.y[1] - C.h);
    const z = backWallZMax(s, [x - w / 2, x + w / 2], [y - C.h / 2, y + C.h / 2]) + 0.03;
    out.push({ id: `code:${id}`, room: id, kind: 'code', label, pos: [x, y, z], rot: [backWallTilt(s, x, y), 0, 0], w, h: C.h, vertical: true });
    // 舱号牌：贴横隔墙（贴片宽 / 高含底板边框）；低矮舱（火种库）压到天花之下
    const code = roomCode(id);
    const plateText = roomPlateText(id);
    const wall = plateWall(id);
    const py = Math.min(r.y[0] + PL.lift, s.y[1] - PL.h - 2 * PL.border);
    out.push({
      id: `plate:${id}`, room: id, kind: 'plate', label: plateText,
      pos: [wall.face + wall.dir * PL.gap, py, roomFrontZ(r) - PL.fromFront], rot: [0, (wall.dir * Math.PI) / 2, 0],
      w: estimateLabelWidth(plateText, PL.h) + 2 * PL.border, h: PL.h + 2 * PL.border, vertical: true,
    });
    const d = r.door;
    if (!d) continue;
    const y0 = deckFloorY(r.deck);
    const N = INTERIOR.doorNo;
    const T = INTERIOR.threshold;
    if (d.axis === 'z') {
      out.push({ id: `doorNo:${id}`, room: id, kind: 'doorNo', label: code, pos: [d.x, y0 + 0.012, d.z + N.offset], rot: FLOOR_ROT, w: estimateLabelWidth(code, N.h), h: N.h, vertical: false });
      out.push({ id: `threshold:${id}`, room: id, kind: 'threshold', pos: [d.x, y0 + 0.014, d.z], rot: FLOOR_ROT, w: T.w, h: T.d, vertical: false });
    } else {
      out.push({ id: `doorNo:${id}`, room: id, kind: 'doorNo', label: code, pos: [d.x - N.offset, y0 + 0.012, d.z], rot: FLOOR_ROT_X, w: estimateLabelWidth(code, N.h), h: N.h, vertical: false });
      out.push({ id: `threshold:${id}`, room: id, kind: 'threshold', pos: [d.x, y0 + 0.014, d.z], rot: FLOOR_ROT_X, w: T.w, h: T.d, vertical: false });
    }
  }
  return out;
}

/** 标牌包围盒（竖直贴片厚 0.06；地面贴片厚 0.03；贴横隔墙的舱号牌绕 y 转 ±90°，宽度沿 z） */
export function signBox(s: SignDef): { min: Vec3; max: Vec3 } {
  if (s.vertical && Math.abs(s.rot[1]) > 1e-6) {
    const hy = s.h / 2 + 0.03;
    return { min: [s.pos[0] - 0.03, s.pos[1] - hy, s.pos[2] - s.w / 2], max: [s.pos[0] + 0.03, s.pos[1] + hy, s.pos[2] + s.w / 2] };
  }
  if (s.vertical) {
    const hy = (s.h / 2) * Math.cos(s.rot[0]) + 0.03;
    const hz = (s.h / 2) * Math.abs(Math.sin(s.rot[0])) + 0.03;
    return { min: [s.pos[0] - s.w / 2, s.pos[1] - hy, s.pos[2] - hz], max: [s.pos[0] + s.w / 2, s.pos[1] + hy, s.pos[2] + hz] };
  }
  const alongX = Math.abs(s.rot[2]) < 1e-6;
  const hx = alongX ? s.w / 2 : s.h / 2;
  const hz = alongX ? s.h / 2 : s.w / 2;
  return { min: [s.pos[0] - hx, s.pos[1] - 0.015, s.pos[2] - hz], max: [s.pos[0] + hx, s.pos[1] + 0.015, s.pos[2] + hz] };
}

/* ---------------- 遮挡物（cameraOcclusion） ---------------- */

/** thin：细立柱 / 门楣 / 门扇栅条 / 包边 / 栏杆 / 井道框（单机位允许遮挡 ≤ 10% 的视线）；solid：墙 / Filler / 走道（0）；sign：标牌（0） */
export type OccKind = 'thin' | 'solid' | 'sign';

export interface Occluder {
  id: string;
  kind: OccKind;
  min: Vec3;
  max: Vec3;
  /** 在 LAYERS.FRONT 上渲染（前脸门框 / 门扇 / 包边 / 武器库锁灯）：舱室镜头不画 */
  front?: boolean;
  /** 在 LAYERS.NAME 上渲染（舱名牌）：只有全景 / 楼层镜头画 */
  name?: boolean;
}

function fillerBoxes(f: FillerDef): { min: Vec3; max: Vec3 }[] {
  const zs: Range[] = f.mirror ? [f.z, [-f.z[1], -f.z[0]]] : [f.z];
  return zs.map((z) => ({ min: [f.x[0], f.y[0], z[0]], max: [f.x[1], f.y[1], z[1]] }));
}

/** 从配置生成的全部遮挡物 AABB */
export function occluders(): Occluder[] {
  const out: Occluder[] = [];
  const add = (kind: OccKind, b: FrontBox, front = false) => out.push({ id: b.id, kind, min: b.min, max: b.max, front });
  for (const c of frontCaps()) add('thin', c, true);
  for (const f of doorFrames()) {
    const front = isFrontDoor(f);
    for (const p of f.parts) add('thin', p, front);
    doorLeafBars(f, 0).forEach((b, i) =>
      out.push({ id: `leaf:${f.room}:${i}`, kind: 'thin', front, min: [b.c[0] - b.s[0] / 2, b.c[1] - b.s[1] / 2, b.c[2] - b.s[2] / 2], max: [b.c[0] + b.s[0] / 2, b.c[1] + b.s[1] / 2, b.c[2] + b.s[2] / 2] }),
    );
  }
  for (const b of shaftFrames()) add('thin', b);
  for (const b of balconyRails()) add('thin', b);
  for (const b of corridorEndWalls()) add('solid', b);
  const t = INTERIOR.bulkheadHalf;
  for (const b of bulkheads()) {
    const xr: Range = b.dir > 0 ? [b.x, b.x + t] : [b.x - t, b.x];
    const zTop = ROOMS[b.room].deck === 'V' ? b.shell.z[1] : b.shell.z[1] - INTERIOR.cap.d;
    out.push({ id: `bulkhead:${b.room}:${b.x}`, kind: 'solid', min: [xr[0], b.shell.y[0], b.shell.z[0]], max: [xr[1], b.shell.y[1], zTop] });
  }
  for (const f of FILLERS) {
    if (f.id === 'ladder') {
      const L = INTERIOR.ladder;
      out.push({ id: 'ladder:rails', kind: 'thin', min: [L.x - 0.04, f.y[0], L.z[0] - 0.03], max: [L.x + 0.04, f.y[1], L.z[1] + 0.03] });
      continue;
    }
    fillerBoxes(f).forEach((b, i) => out.push({ id: `filler:${f.id}:${i}`, kind: 'solid', ...b }));
  }
  // 核心坑之上的 B 层检修走道（楼板）
  const yb = deckFloorY('B');
  out.push({ id: 'core:catwalk', kind: 'solid', min: [1, yb - SLAB_T, INTERIOR.coreCatwalkZ], max: [9, yb, INTERIOR.corridor.maxZ] });
  // A 层挑台楼板
  const B = INTERIOR.balcony;
  const ya = deckFloorY('A');
  out.push({ id: 'balcony:slab', kind: 'solid', min: [B.x[0], ya - SLAB_T, B.z[0]], max: [B.x[1], ya, B.z[1]] });
  const L = INTERIOR.safetyLadder;
  out.push({ id: 'safetyLadder', kind: 'solid', min: [L.x[0], deckFloorY('C'), L.z[0]], max: [L.x[1], DECKS.A.y[1], L.z[1]] });
  for (const s of signDefs()) out.push({ id: s.id, kind: 'sign', name: s.kind === 'code', ...signBox(s) });
  return out;
}

/* ---------------- 机位采样点 ---------------- */

/** 舱室机位的遮挡采样点：各锚点头部（y + 1.5）、舱中心、后墙 3 × 3 网格（船壳收进处跳过） */
export function camSamples(id: RoomId): Vec3[] {
  const r = ROOMS[id];
  const s = shellOfRoom(r);
  const out: Vec3[] = r.anchors.map((a) => [a.pos[0], a.pos[1] + 1.5, a.pos[2]] as Vec3);
  const cx = (s.x[0] + s.x[1]) / 2;
  const cy = (s.y[0] + s.y[1]) / 2;
  out.push([cx, cy, (s.z[0] + s.z[1]) / 2]);
  for (const fx of [1 / 6, 1 / 2, 5 / 6]) {
    for (const fy of [1 / 6, 1 / 2, 5 / 6]) {
      const x = s.x[0] + (s.x[1] - s.x[0]) * fx;
      const y = s.y[0] + (s.y[1] - s.y[0]) * fy;
      const row = sectionAt(s, x, [y])[0];
      if (row.r - row.l < 0.6) continue;
      out.push([x, y, row.l + 0.05]);
    }
  }
  // A-deck gallery: B-floor cameras ignore these (filtered by height); balcony cameras need in-gallery samples.
  if (id === 'bridge') {
    const bal = INTERIOR.balcony;
    const yA = deckFloorY('A');
    for (const fx of [0.2, 0.5, 0.8]) {
      for (const fy of [0.2, 0.5]) {
        for (const fz of [0.15, 0.4]) {
          const x = bal.x[0] + (bal.x[1] - bal.x[0]) * fx;
          const y = yA + 0.45 + 1.0 * fy;
          const z = bal.z[0] + (bal.z[1] - bal.z[0]) * fz;
          if (z <= hullInner(x, y) - 0.15) out.push([x, y, z]);
        }
      }
    }
  }
  return out;
}

/** 线段 p → q（参数 t ∈ [t0, t1]）与 AABB 的相交区间；不相交返回 null */
export function segmentBox(p: Vec3, q: Vec3, min: Vec3, max: Vec3, t0 = 0, t1 = 1): [number, number] | null {
  let a = t0;
  let b = t1;
  for (let k = 0; k < 3; k++) {
    const d = q[k] - p[k];
    if (Math.abs(d) < 1e-12) {
      if (p[k] < min[k] || p[k] > max[k]) return null;
      continue;
    }
    let u = (min[k] - p[k]) / d;
    let v = (max[k] - p[k]) / d;
    if (u > v) [u, v] = [v, u];
    a = Math.max(a, u);
    b = Math.min(b, v);
    if (a > b) return null;
  }
  return [a, b];
}

/* ---------------- 舱室镜头剖切面遮罩（用户选 2A） ---------------- */

/** 投影：世界点 → NDC (x, y) 与沿视线深度（RoomCutMask 用实际相机，单测用 shotNdc） */
export type Project = (p: Vec3) => { x: number; y: number; depth: number };

/** 相机近裁面：f = 视线单位向量，near = 近裁面距离（深度 < near 的部分不渲染） */
export interface NearClip {
  f: Vec3;
  near: number;
  /** 画面右 / 上方向，已乘 tan(fov/2)·aspect 与 tan(fov/2)：NDC (x, y) 的视线 = f + right·x + up·y */
  right?: Vec3;
  up?: Vec3;
}

export interface MaskEdges {
  /** 上沿折线（NDC，按 x 递增）：画面中高于它的部分被盖住 */
  top: Vec2[];
  /** 下沿折线：低于它的部分被盖住 */
  bottom: Vec2[];
  /**
   * 只拍一间舱（P4 §2.5）：NDC (x, y) 的视线 d = f + right·x + up·y 穿过本舱前脸平面 z = planeZ（roomFrontZ，火种库 4）处的世界 x
   * 落在 [x0, x1] = 本舱 x 内缩 sideInset（横隔墙厚）之外 = 视线从相邻舱敞开的前脸穿进去（P3 i3-room-cabin_zhou-0、
   * 餐厅左侧亮白竖条 = 厨房冷藏柜），一并盖住；同时夹到船体纵向范围（HULL_PROFILE 首尾站位，船尾 / 船首端面外只有星空）。
   * 视线不朝 −z 也盖住。
   */
  side?: { eye: Vec3; f: Vec3; right: Vec3; up: Vec3; planeZ: number; x0: number; x1: number; near: number };
}

/**
 * side 判定：视线在前脸平面上的世界 x，或在「第一个画得出来的点」（前脸交点与近裁面交点中较远者）上的世界 x，
 * 任一越出本舱 x 范围（内缩 sideInset）即盖住。
 * 第二项是 P4 新增：机位贴近前脸且斜拍时，画面侧缘的近裁面会切进舱内 ~0.5 m，把本舱横隔墙前端切掉，
 * 视线在前脸以内、近裁面之前越过隔墙进入邻舱（运行期取证：餐厅 CAM-B-09 右缘露出舰桥红色船长席）。
 * d = f + right·x + up·y 且 right / up ⟂ f，所以视线到近裁面的参数 t = near。
 */
export function sideMasked(s: NonNullable<MaskEdges['side']>, ndc: { x: number; y: number }): boolean {
  const dz = s.f[2] + s.right[2] * ndc.x + s.up[2] * ndc.y;
  if (dz >= -1e-6) return true;
  const dx = s.f[0] + s.right[0] * ndc.x + s.up[0] * ndc.y;
  const tp = (s.planeZ - s.eye[2]) / dz;
  // 机位已越过前脸（住舱官方 wide）：前脸平面在机位后面，交点不能再用来判断邻舱。
  // 只看近裁面上的世界 x 是否仍在本舱范围内。
  if (s.eye[2] < s.planeZ) {
    const xn = s.eye[0] + s.near * dx;
    return xn < s.x0 || xn > s.x1;
  }
  const xp = s.eye[0] + tp * dx;
  const xn = s.eye[0] + Math.max(tp, s.near) * dx;
  return xp < s.x0 || xp > s.x1 || xn < s.x0 || xn > s.x1;
}

/**
 * 遮罩边线：沿 x 每个站位取本舱截面（矩形 ∩ 船壳内轮廓，挑高舱 / 火种库按实际竖向范围），
 * 在 (y, z) 平面里求机位到截面的上 / 下切线点（斜率 (y − Ey)/(Ez − z) 最大 / 最小的右舷轮廓点），投影成折线。
 * 截面是凸的：两条切线之间的每条视线都落进本舱截面——舱内不会被切掉，边线贴着天花 / 地板前沿，不露缝；
 * 切线之外（上一层、下一层、船壳外）全部盖住。站位范围 eye.x ± span，深度 ≤ minDepth 的站位丢弃。
 */
export function roomMaskEdges(id: RoomId, eye: Vec3, project: Project, n = 64, span = 12, minDepth = 0.2, clip?: NearClip): MaskEdges {
  const r0 = ROOMS[id];
  const s = shellOfRoom(r0);
  const ys = sectionYs(s.y);
  const xs = HULL_PROFILE.x;
  // 站位只取本舱 x 范围（P4：机位贴近前脸斜拍时，舱外站位——如导航室船首侧 x 35 → 42 船壳收窄处——的切线点
  // 会在屏幕 x 上与本舱前沿角点交错，把下沿折线拉进舱内；舱外部分由 side 遮罩盖住）。舰桥按 shell x（截到 bridgeCanopyX，与 side 一致）
  const lo = Math.max(xs[0], eye[0] - span, s.x[0]);
  const hi = Math.min(xs[xs.length - 1], eye[0] + span, s.x[1]);
  const top: Vec2[] = [];
  const bottom: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    const x = lo + ((hi - lo) * i) / (n - 1);
    let tMax = -Infinity;
    let tMin = Infinity;
    let pt: Vec3 | null = null;
    let pb: Vec3 | null = null;
    for (const row of sectionAt(s, x, ys)) {
      // 该高度没有舱内空间（船壳在船首 / 船尾收拢，sectionAt 收成一点）：不参与切线
      if (row.r - row.l < 1e-6) continue;
      // 近裁面之后才是画得出来的部分：俯拍时画面上沿的近裁面可低到 z ≈ 4.3，
      // 天花楼板在那里被切成空心，切线点要跟着收进，否则会从楼板夹层里看到上一层
      let r = row.r;
      if (clip && clip.f[2] < -1e-6) r = Math.min(r, eye[2] + (clip.near - clip.f[0] * (x - eye[0]) - clip.f[1] * (row.y - eye[1])) / clip.f[2]);
      if (r < row.l) continue;
      const dz = eye[2] - r;
      if (dz <= 0.05) continue;
      const k = (row.y - eye[1]) / dz;
      if (k > tMax) {
        tMax = k;
        pt = [x, row.y, r];
      }
      if (k < tMin) {
        tMin = k;
        pb = [x, row.y, r];
      }
    }
    if (!pt || !pb) continue;
    const a = project(pt);
    const b = project(pb);
    if (a.depth > minDepth) top.push([a.x, a.y]);
    if (b.depth > minDepth) bottom.push([b.x, b.y]);
  }
  const byX = (p: Vec2, q: Vec2) => p[0] - q[0];
  top.sort(byX);
  bottom.sort(byX);
  // 站位到了船首端（x = 44）：端面之外（屏幕上端点站位投影的外侧）没有舱内空间，整列盖住，
  // 否则折线水平外延会从船首收拢处露出星空。每条折线最多加 3 个点（调用方 n 留出余量）。
  // 封口位置 = 端面站位截面轮廓（近裁面收进后）投影的最外侧点，不是切线点——切线点在天花 / 地板转角，
  // 透视下比前沿更靠画面中央，按它封口会把舱内一条墙也盖掉
  const E = 1e-4;
  const endCap = (xe: number, side: -1 | 1) => {
    let best: { x: number; yMax: number; yMin: number } | null = null;
    for (const row of sectionAt(s, xe, ys)) {
      if (row.r - row.l < 1e-6) continue;
      let r = row.r;
      if (clip && clip.f[2] < -1e-6) r = Math.min(r, eye[2] + (clip.near - clip.f[0] * (xe - eye[0]) - clip.f[1] * (row.y - eye[1])) / clip.f[2]);
      if (r < row.l || eye[2] - r <= 0.05) continue;
      const q = project([xe, row.y, r]);
      if (q.depth <= minDepth) continue;
      if (!best || side * q.x > side * best.x) best = { x: q.x, yMax: q.y, yMin: q.y };
      best.yMax = Math.max(best.yMax, q.y);
      best.yMin = Math.min(best.yMin, q.y);
    }
    return best;
  };
  // 船尾端（x = 1）不在这里封口：视线可能先打到本舱天花 / 隔墙再越过 x = 1，屏幕空间封口会误盖舱内；
  // 改由 STERN_PLATE（x = 1 外侧的深度测试挡板）只挡真正从船尾端面外穿过的视线
  if (hi >= xs[xs.length - 1] - 1e-9 && top.length && bottom.length) {
    const c = endCap(xs[xs.length - 1], 1);
    const lt = top[top.length - 1];
    const lb = bottom[bottom.length - 1];
    const cx = Math.max(c?.x ?? lt[0], lt[0], lb[0]);
    if (c && cx > lt[0] + E) top.push([cx, Math.max(c.yMax, lt[1])]);
    if (c && cx > lb[0] + E) bottom.push([cx, Math.min(c.yMin, lb[1])]);
    top.push([cx + E, -10], [1e4, -10]);
    bottom.push([cx + E, 10], [1e4, 10]);
  }
  const out: MaskEdges = { top, bottom };
  if (clip?.right && clip.up) {
    const k = CAMERAS.room.sideInset;
    const x0 = Math.max(s.x[0] + k, xs[0]);
    const x1 = Math.min(s.x[1] - k, xs[xs.length - 1]);
    out.side = { eye: [...eye], f: clip.f, right: clip.right, up: clip.up, planeZ: roomFrontZ(ROOMS[id]), x0, x1, near: clip.near };
  }
  return out;
}

/**
 * 船尾挡板（舱室镜头专用，LAYERS.MASK，深度测试）：x = 船壳首站位 − 0.05 处一块大平板，颜色同剖切面遮罩。
 * 从船尾端面外穿过的视线（轮机控制室 / 聚变核心画面左缘，船壳在船尾收拢处）打在它上面，而不是看到星空；
 * 先打到舱内隔墙 / 天花的视线被深度测试挡在前面，不受影响。
 */
export const STERN_PLATE = { x: HULL_PROFILE.x[0] - 0.05, y: [-16, 16] as Range, z: [-16, 9] as Range };

/** 折线在 x 处的 y（两端外按端点水平延伸）；空折线返回 fallback */
export function polylineY(pts: Vec2[], x: number, fallback: number): number {
  if (!pts.length) return fallback;
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    if (x <= pts[i][0]) {
      const [x0, y0] = pts[i - 1];
      const [x1, y1] = pts[i];
      return x1 - x0 < 1e-9 ? y1 : y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
    }
  }
  return pts[pts.length - 1][1];
}

/** NDC 点是否被遮罩盖住（与 RoomCutMask 片元着色器同一判定） */
export function isMasked(e: MaskEdges, ndc: { x: number; y: number }): boolean {
  if (ndc.y > polylineY(e.top, ndc.x, Infinity) || ndc.y < polylineY(e.bottom, ndc.x, -Infinity)) return true;
  return !!e.side && sideMasked(e.side, ndc);
}

/**
 * 舱室镜头里船员的可见度（1 可见、0 隐藏）：身体中心离前脸 z 4.9 ≥ crewFade.full 完全可见，≤ gone 完全隐藏，
 * 中间线性（着色器里有序抖动）。走廊上、正在跨门的人不会被近裁面切开。
 */
export function crewDoorFade(z: number): number {
  const { full, gone } = CAMERAS.room.crewFade;
  const d = ROOM_FRONT_Z - z;
  return Math.min(1, Math.max(0, (d - gone) / (full - gone)));
}

/**
 * 舱室镜头里显示名牌：可见度 > 0、脚底在本舱竖向范围内（天花以上 / 地板以下的人被遮罩盖住）、
 * 且在本舱 x 范围内（隔壁舱的人被横隔墙挡住，DOM 名牌不会被几何遮挡，必须显式隐藏）。
 */
export function crewTagVisibleInRoom(id: RoomId, p: { x: number; y: number; z: number }): boolean {
  const s = shellOfRoom(ROOMS[id]);
  return crewDoorFade(p.z) > 0 && p.y >= s.y[0] - 0.1 && p.y <= s.y[1] - 0.5 && p.x >= s.x[0] && p.x <= s.x[1] && p.z >= s.z[0];
}

/* ---------------- 舱内局部坐标（props） ---------------- */

export interface RoomFrame {
  id: RoomId;
  /** 局部原点（世界）：舱地板中心 */
  o: Vec3;
  shell: ShellSpec;
  /** 局部范围 */
  x: Range;
  z: Range;
  /** 天花离地高度 */
  h: number;
}

const frameCache = new Map<RoomId, RoomFrame>();

/** 局部坐标约定：原点在舱室地板中心，+x 船首，+z 廊道一侧 */
export function roomFrame(id: RoomId): RoomFrame {
  let f = frameCache.get(id);
  if (!f) {
    const r = ROOMS[id];
    const s = shellOfRoom(r);
    const o: Vec3 = [(r.x[0] + r.x[1]) / 2, r.y[0], (r.z[0] + r.z[1]) / 2];
    f = { id, o, shell: s, x: [r.x[0] - o[0], r.x[1] - o[0]], z: [r.z[0] - o[2], roomFrontZ(r) - o[2]], h: s.y[1] - r.y[0] };
    frameCache.set(id, f);
  }
  return f;
}

/** 家具（FURNITURE）的局部底面中心与尺寸 */
export function furnLocal(id: RoomId, fid: string): FurnDef {
  const f = FURNITURE[id]?.find((x) => x.id === fid);
  if (!f) throw new Error(`未登记家具 ${id}/${fid}`);
  const o = roomFrame(id).o;
  return { ...f, pos: [f.pos[0] - o[0], f.pos[1] - o[1], f.pos[2] - o[2]] };
}

/** 后墙局部 z（挂墙件的背面贴墙）：局部 x 区间、离地 y 区间内内衬离舱内最近处 + gap */
export function backLocal(id: RoomId, x: Range, y: Range, gap = 0.02): number {
  const f = roomFrame(id);
  return backWallZMax(f.shell, [x[0] + f.o[0], x[1] + f.o[0]], [y[0] + f.o[1], y[1] + f.o[1]]) + gap - f.o[2];
}

/** 局部 (x, y) 处的船壳右舷内轮廓（局部 z）：道具不得越过 */
export function starboardLocal(id: RoomId, x: number, y: number): number {
  const f = roomFrame(id);
  return Math.min(roomFrontZ(ROOMS[id]), hullInner(x + f.o[0], y + f.o[1])) - f.o[2];
}
