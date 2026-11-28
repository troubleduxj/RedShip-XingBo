/* ship.rooms —— 世界内容：舱室定义、居住舱、非舱室区、升降井、舱内结构、家具。依赖 base。 */
import { Access, AnchorKind, CamDef, CamKind, CrewId, DECKS, DECK_ORDER, DOORWAY, DOOR_INSET, DOOR_LINE_Z, DeckId, DoorDef, ROOM_FRONT_Z, Range, RoomDef, RoomId, SLAB_T, TagMode, VIEW_DECKS, Vec3, ViewDeck, WAIT_Z, Zone, deckFloorY, deckTopY, hullInner } from './ship.base';

/* ---------------- 舱室（§3，22 + 火种库） ---------------- */

const FULL_Z: Range = [-6.5, ROOM_FRONT_Z];
const CABIN_Z: Range = [0.9, ROOM_FRONT_Z];

/** 前脸门：门洞中心 x，开向本层廊道门线 */
function frontDoor(deck: ViewDeck, x: number): DoorDef {
  return { x, z: ROOM_FRONT_Z, axis: 'z', inside: [x, ROOM_FRONT_Z - DOOR_INSET], outside: [x, DOOR_LINE_Z[deck]] };
}

type AnchorSpec = [id: string, kind: AnchorKind, x: number, z: number];

/** 舱室机位（P4 §2.2）：机位在右舷廊道里贴近本舱前脸，从舱室一端斜对角看向另一端的后墙角 */
function cam(label: string, kind: CamKind, pos: Vec3, target: Vec3, fov: number, subject: Vec3[], opts: { tag?: TagMode; nearZ?: number } = {}): CamDef {
  return { label, kind, pos, target, fov, subject, ...opts };
}

interface RoomSpec {
  id: RoomId;
  zh: string;
  deck: DeckId;
  x: Range;
  z?: Range;
  y?: Range;
  /** 数字 = 前脸门中心 x */
  door: number | DoorDef | null;
  access: Access;
  owner?: CrewId;
  allow?: CrewId[];
  anchors: AnchorSpec[];
  cams: CamDef[];
  zone: Zone;
}

function room(s: RoomSpec): RoomDef {
  const y0 = deckFloorY(s.deck);
  const door = typeof s.door === 'number' ? frontDoor(s.deck as ViewDeck, s.door) : s.door;
  return {
    id: s.id, zh: s.zh, deck: s.deck, x: s.x, z: s.z ?? FULL_Z, y: s.y ?? DECKS[s.deck].y,
    door, access: s.access, owner: s.owner, allow: s.allow, zone: s.zone, cams: s.cams,
    anchors: s.anchors.map(([id, kind, x, z]) => ({ id, kind, pos: [x, y0, z] as Vec3 })),
  };
}

/* A 指挥层：地板 1.8；机位 z 5.45、眼高 3.7–3.9 */
const A_ROOMS: RoomDef[] = [
  room({ id: 'engine_control', zh: '轮机控制室', deck: 'A', x: [1, 5], door: 3.0, access: 'open', owner: 'zhou_shenxing', zone: 'power',
    anchors: [['engine_desk', 'console', 3.0, -2.0], ['engine_valve', 'stand', 4.2, 1.5]],
    cams: [cam('轮机仪表台', 'wide', [4.6, 3.7, 5.45], [1.6, 2.7, -1.5], 58, [[3.0, 2.3, -3.2]])] }),
  room({ id: 'workshop', zh: '维修工坊', deck: 'A', x: [5, 9], door: 7.6, access: 'open', owner: 'zhou_shenxing', zone: 'power',
    anchors: [['workshop_bench', 'console', 6.5, -2.2], ['workshop_rack', 'stand', 8.0, 1.0]],
    cams: [
      cam('维修工坊', 'wide', [8.6, 3.7, 5.45], [5.4, 2.6, -2.0], 58, [[6.5, 2.75, -3.3], [8.2, 2.9, -1.2]]),
      cam('老周的扳手墙', 'detail', [7.8, 3.3, 5.45], [6.3, 2.9, -3.6], 34, [[7.0, 3.7, -6.2]]),
    ] }),
  room({ id: 'hydro', zh: '生态中庭', deck: 'A', x: [11, 17.5], door: 14.2, access: 'public', owner: 'a_li', zone: 'living',
    anchors: [['hydro_tend', 'stand', 13.0, -2.0], ['hydro_bench', 'seat', 15.5, 1.5], ['hydro_walk', 'stand', 16.6, 2.6]],
    cams: [
      cam('垂直农场', 'wide', [16.9, 3.9, 5.45], [12.8, 2.8, -1.8], 60, [[14.25, 3.1, -3.6], [15.5, 2.05, 1.0], [12.0, 2.8, 1.5]]),
      cam('阿荔的苗床', 'detail', [15.8, 3.4, 5.45], [13.0, 2.9, -2.6], 36, [[13.0, 3.0, -3.2]]),
    ] }),
  room({ id: 'cold_store', zh: '食品冷藏', deck: 'A', x: [17.5, 21.5], door: 19.5, access: 'public', owner: 'chen_mo', zone: 'living',
    anchors: [['cold_rack', 'stand', 18.4, -2.5], ['cold_crate', 'stand', 19.0, 0.7]],
    cams: [
      cam('冷藏货架', 'wide', [20.9, 3.7, 5.45], [18.6, 2.6, 0.2], 62, [[18.4, 2.8, -3.4], [18.0, 1.0, -0.65]]),
      cam('货箱区', 'detail', [18.2, 3.4, 5.45], [18.0, 2.0, -0.65], 40, [[18.0, 1.0, -0.65]]),
    ] }),
  room({ id: 'mess', zh: '厨餐合一', deck: 'A', x: [25.1, 35], door: 31.0, access: 'public', zone: 'living',
    anchors: [
      ['galley_stove', 'console', 27.2, -2.4], ['galley_prep', 'stand', 28.0, 1.4],
      ['mess_seat_1', 'seat', 31.6, -1.1], ['mess_seat_2', 'seat', 32.7, -1.1], ['mess_seat_3', 'seat', 33.8, -1.1],
      ['mess_oath', 'stand', 29.7, -0.4], ['mess_window', 'stand', 34.0, 2.6],
    ],
    cams: [
      cam('誓约墙', 'wide', [33.4, 3.45, 5.45], [27.5, 2.7, -2.2], 62, [[27.2, 2.25, -3.4], [33.2, 2.55, -2.45], [29.7, 3.0, -0.4]]),
      cam('长桌', 'detail', [30.4, 3.4, 5.45], [32.9, 2.5, -1.8], 44, [[32.7, 2.6, -2.2]]),
    ] }),
];

/** 舰桥门：x = 35 横隔壁上、B 层门线处，开向 +x */
const BRIDGE_DOOR: DoorDef = { x: 35, z: DOOR_LINE_Z.B, axis: 'x', inside: [35 + DOOR_INSET, DOOR_LINE_Z.B], outside: [35 - DOOR_INSET, DOOR_LINE_Z.B] };

/* B 生活层：地板 −1.4；机位 z 5.8（门线 6.05 之内）、眼高 0.4–0.9 */
const B_ROOMS: RoomDef[] = [
  room({ id: 'core', zh: '聚变核心', deck: 'B', x: [1, 9], y: [-4.6, 1.8], door: 6.8, access: 'open', owner: 'zhou_shenxing', zone: 'power',
    // 锚点在右舷侧 B 层高度的检修走道上（反应堆在 B+C 挑高坑里）
    anchors: [['core_panel', 'console', 2.6, 3.6], ['core_monitor', 'console', 7.8, 3.6]],
    cams: [
      cam('聚变核心', 'wide', [8.4, 0.9, 5.8], [3.2, -1.6, -1.0], 60, [[5.5, -1.7, -1.0], [2.6, -0.9, 2.8]]),
      cam('核心控制台', 'detail', [4.6, 0.4, 5.8], [2.6, -0.5, 2.6], 42, [[2.6, -0.5, 2.8]]),
    ] }),
  room({ id: 'logistics', zh: '后勤库 · 气闸', deck: 'B', x: [11, 17.0], door: 15.8, access: 'open', owner: 'chen_mo', zone: 'guard',
    anchors: [['logistics_airlock', 'stand', 14.25, -4.6], ['logistics_shelf', 'stand', 15.0, -2.6], ['logistics_terminal', 'console', 12.5, 1.6]],
    cams: [
      cam('气闸门', 'wide', [15.9, 0.5, 5.8], [12.2, -0.4, -3.2], 60, [[14.25, -0.2, -5.6], [16.05, -0.3, -3.6]]),
      cam('陈默的货签架', 'detail', [12.2, 0.3, 5.8], [16.0, -0.3, -3.2], 34, [[16.05, -0.3, -3.2]]),
    ] }),
  room({ id: 'medbay', zh: '医疗舱', deck: 'B', x: [17.0, 21.5], door: 20.5, access: 'open', owner: 'lin_zhiwan', zone: 'living',
    anchors: [
      ['medbay_bedside', 'stand', 19.3, -0.9], ['medbay_desk', 'console', 18.55, 2.2],
      ['counsel_chair_1', 'seat', 19.5, -4.25], ['counsel_chair_2', 'seat', 20.3, -4.25],
    ],
    cams: [
      cam('双床诊疗区', 'wide', [20.9, 0.5, 5.8], [17.8, -0.4, -1.7], 58, [[17.7, -1.0, -2.3], [17.6, -1.0, 0.4], [17.55, -0.5, 2.2]]),
      cam('护士工作站', 'detail', [19.6, 0.2, 5.8], [17.7, -0.3, 2.2], 42, [[17.55, -0.5, 2.2]]),
      cam('疏导隔间', 'detail', [19.2, 0.4, 5.8], [19.35, -0.9, -4.2], 48, [[19.5, -0.85, -4.25], [20.3, -0.85, -4.25], [19.95, -0.3, -5.5]]),
    ] }),
  room({ id: 'gym', zh: '锻炼舱', deck: 'B', x: [25.1, 29.6], door: 27.1, access: 'public', zone: 'living',
    anchors: [['gym_mat', 'stand', 27.3, -2.2], ['gym_open', 'stand', 28.3, 0.2]],
    cams: [cam('训练区', 'wide', [26.0, 0.5, 5.8], [28.6, -0.4, -1.6], 56, [[26.5, -0.9, 1.2], [27.3, -1.3, -2.2]])] }),
  room({ id: 'briefing', zh: '安保 · 武器 · 值更', deck: 'B', x: [29.6, 35], door: 32.2, access: 'public', owner: 'lu_ye', zone: 'guard',
    anchors: [
      ['briefing_seat_1', 'seat', 32.2, -0.7], ['briefing_seat_2', 'seat', 33.4, -0.7], ['briefing_table', 'stand', 32.8, 0.5],
      ['security_console', 'console', 30.5, -1.0], ['armory_rack', 'stand', 30.5, -0.6],
    ],
    cams: [
      cam('值更与武器区', 'wide', [34.2, 0.5, 5.8], [30.5, -0.3, -1.2], 56, [[32.2, -0.9, -0.7], [33.4, -0.9, -0.7], [30.5, -0.6, -3.3]]),
      cam('舰桥前厅', 'detail', [31.2, 0.4, 5.8], [34.2, -0.2, 0.0], 44, [[34.6, 0.2, 0.0]]),
    ] }),
  room({ id: 'bridge', zh: '舰桥', deck: 'B', x: [35, 45], z: [-6.5, 6.5], y: [-1.4, 5.0], door: BRIDGE_DOOR, access: 'open', owner: 'su_yan', zone: 'command',
    anchors: [
      ['bridge_obs', 'stand', 37.2, 2.2], ['bridge_altar', 'stand', 38.39, 0.3],
      ['bridge_helm', 'seat', 38.39, -3.35], ['bridge_nav', 'seat', 38.39, 3.35],
      ['bridge_xin', 'stand', 37.8, -1.6],
    ],
    // The usable bridge shell ends at bridgeCanopyX; keep every station and camera target inside it.
    // Gallery star map / telescope are visual + camera only (planWalk pins walk y to the B floor).
    cams: [
      // 指挥中枢：机位压低到 z 5.4、视线转向左舷。原机位 (35.8, 0.2, 5.7) → (39.7, −0.3, 0)、fov 62 时，
      // 画面右缘越过 x 40.4 看到右舷船壳，剖切遮罩盖成一大块黑色（横屏 20%、监控 10%）；新机位两种画幅都是 0。
      cam('指挥中枢', 'wide', [35.8, 0.0, 5.4], [39.1, -0.3, -2.0], 58, [[35.95, -0.6, 4.0], [36.9, -0.7, 1.8], [38.39, -0.6, -3.35], [38.39, -0.6, 3.35]]),
      cam('战术桌', 'detail', [35.9, 0.8, 5.5], [39.4, -0.5, 0.0], 48, [[39.4, -0.5, 0.0]]),
      cam('驾驶席', 'detail', [36.6, 0.35, 5.5], [39.7, -0.4, 0.0], 46, [[38.39, -0.6, -3.35], [38.39, -0.6, 3.35]]),
      cam('上层廊 · 星图台', 'detail', [35.70, 2.90, 6.00], [36.15, 1.930, 4.50], 24, [[36.15, 2.05, 4.50]]),
      cam('上层廊 · 观星', 'detail', [35.40, 2.90, 6.00], [35.45, 1.877, 4.35], 24, [[35.45, 2.05, 4.35]]),
    ] }),
];

/** 6 间居住舱（v4.3：船尾 3 间 3.5 m，船首 3 间 3.1 m，深 4 m） */
export const CABINS: { id: RoomId; who: CrewId; short: string; zh: string; x: Range; door: number }[] = [
  { id: 'cabin_zhou', who: 'zhou_shenxing', short: 'zhou', zh: '老周居住舱', x: [11, 14.5], door: 12.0 },
  { id: 'cabin_lu', who: 'lu_ye', short: 'lu', zh: '陆野居住舱', x: [14.5, 18], door: 15.5 },
  { id: 'cabin_lin', who: 'lin_zhiwan', short: 'lin', zh: '林知晚居住舱', x: [18, 21.5], door: 19.0 },
  { id: 'cabin_ali', who: 'a_li', short: 'ali', zh: '阿荔居住舱', x: [25.1, 28.6], door: 27.0 },
  { id: 'cabin_su', who: 'su_yan', short: 'su', zh: '苏砚居住舱', x: [28.6, 32.1], door: 30.0 },
  { id: 'cabin_chen', who: 'chen_mo', short: 'chen', zh: '陈默居住舱', x: [32.1, 35.6], door: 33.8 },
];

/**
 * v5 crew cabin (room-local at the real 3.5 × 4.0 m size; world z = 2.9 + local z).
 * Ensuite + wardrobe on the inner wall, single berth toward the door with a locker
 * bank above, short vanity + info screen mid-right, side-wall coat rack near the
 * door, cinematic spare door on the inner wall (visual only — not registered).
 *
 * Collision notes:
 * - Overhead berth lockers sit above walk height but share the berth aisle face;
 *   ground boxes use the bunk-frame face (local x = −0.738), not the 2 cm pulls.
 * - zhou / lu / lin doors sit on that berth face (local x ≈ −0.75). `bed` is
 *   narrowed so door.inside stays PATH_HALF (0.40 m) from the shrunk rect;
 *   `bed_face` restores aisle-face collision away from the doorway. zhou's
 *   left-front corner also hits the C-deck floor hull, so `bed` starts at
 *   world x = 11.42 and `bed_wall` covers the wall side at a hull-safe z_max.
 * - Side-coat z is capped per cabin by hullInner at the floor (chen / lu).
 * - Spare door is not a navigation door and is not a walk obstacle.
 */
/** Visual-only spare door on the inner wall, in room-local space (world z = 2.9 + local z). */
export const CABIN_SPARE_DOOR = {
  localX: [-0.41, 0.57] as Range,
  localY: [0, 2.18] as Range,
};

export function isCrewCabin(id: RoomId): boolean {
  return CABINS.some((c) => c.id === id);
}

/** World-space opening cut into the game cabin shell so the cinematic spare door shows. */
export function cabinSpareDoorWorld(r: { x: Range; y: Range }): { x: Range; y: Range } {
  const cx = (r.x[0] + r.x[1]) / 2;
  const y0 = r.y[0];
  return {
    x: [cx + CABIN_SPARE_DOOR.localX[0], cx + CABIN_SPARE_DOOR.localX[1]],
    y: [y0 + CABIN_SPARE_DOOR.localY[0], y0 + CABIN_SPARE_DOOR.localY[1]],
  };
}

function cabinLayout(c: (typeof CABINS)[number]) {
  const [x0, x1] = c.x;
  const cx = (x0 + x1) / 2;
  const doorLocalX = c.door - cx;
  const tightDoor = doorLocalX < -0.5;
  const y0 = deckFloorY('C');
  const yCoat = y0 + 2.42;

  const bedFull = { x: cx - 1.244, z: 3.510, size: [1.012, 2.55, 2.280] as Vec3 };
  // Visual aisle face at cx-0.738; narrowed so shrunk x1 stays 0.40 m from the door.
  const bedNarrow = { x: cx - 1.425, z: 3.510, size: [0.650, 2.55, 2.280] as Vec3 };
  const bedFace = { x: cx - 0.939, z: 3.160, size: [0.322, 2.55, 1.580] as Vec3 };
  // zhou only: left-front corner (x 11.00, z 4.65, floor) is outside the C-deck hull.
  const zhouBed = { x: 11.535, z: 3.510, size: [0.230, 2.55, 2.280] as Vec3 };
  const zhouWall = { x: 11.210, z: 3.370, size: [0.420, 2.55, 2.000] as Vec3 };

  const desk = { x: cx + 1.500, z: 3.590, size: [0.50, 0.95, 0.976] as Vec3 };
  const stoolX = cx + 0.750;
  const locker = { x: cx - 0.980, z: 1.119, size: [1.050, 2.430, 0.438] as Vec3 };
  const wetcell = { x: cx + 1.170, z: 1.795, size: [1.160, 2.55, 1.790] as Vec3 };

  const coatX0 = cx + 1.390;
  const coatX1 = cx + 1.750;
  const coatZ0 = 4.202;
  const coatZ1Vis = 4.858;
  const coatZCap = Math.min(
    hullInner(coatX0, y0), hullInner(coatX1, y0),
    hullInner(coatX0, yCoat), hullInner(coatX1, yCoat),
  ) - 0.001;
  const coatZ1 = Math.min(coatZ1Vis, coatZCap);
  const sidecoat = { x: cx + 1.570, z: (coatZ0 + coatZ1) / 2, size: [0.360, 2.42, coatZ1 - coatZ0] as Vec3 };

  const isZhou = c.id === 'cabin_zhou';
  return {
    tightDoor,
    isZhou,
    bed: isZhou ? zhouBed : tightDoor ? bedNarrow : bedFull,
    bedFace,
    bedWall: zhouWall,
    bedAnchor: { x: cx - 0.738 + 0.42, z: 3.50 },
    desk,
    deskAnchor: { x: stoolX, z: desk.z },
    stool: { x: stoolX, z: desk.z },
    locker,
    wetcell,
    sidecoat,
  };
}

/** 居住舱机位名：detail 机位 = 「<人名>的信物」 */
const CABIN_KEEPSAKE_ZH: Record<CrewId, string> = {
  zhou_shenxing: '老周的扳手',
  lu_ye: '陆野的钥匙挂钩',
  lin_zhiwan: '林知晚的听诊器',
  a_li: '阿荔的花架',
  su_yan: '苏砚的星图墙',
  chen_mo: '陈默的收纳箱',
};

/**
 * 居住舱信物的世界坐标（与 scene/interior/props/CabinProps.tsx 的 Keepsakes 同一摆法：
 * 后墙 = 舱后沿 + 0.05（居住舱后墙离船壳远，内衬就是平面 z 0.9）；床 / 书桌 / 储物柜见 cabinLayout）
 */
function cabinKeepsake(c: (typeof CABINS)[number]): Vec3 {
  const l = cabinLayout(c);
  const cx = (c.x[0] + c.x[1]) / 2;
  const y0 = deckFloorY('C');
  const wall = CABIN_Z[0] + 0.05;
  switch (c.who) {
    case 'zhou_shenxing':
      return [c.x[0] + 0.04, y0 + 1.25, wall + 0.05];
    case 'lu_ye':
      // Hook sits on the wardrobe front (inner-end wardrobe in v5), not on the spare-door bay.
      return [l.locker.x, y0 + 1.45, l.locker.z + l.locker.size[2] / 2 + 0.08];
    case 'lin_zhiwan':
      return [l.desk.x, y0 + 0.85, l.desk.z];
    case 'a_li':
      // Planter is in front of the wardrobe; the inner-wall centre is now the spare door.
      return [l.locker.x, y0 + 1.15, l.locker.z + 0.55];
    case 'su_yan':
      return [cx, y0 + 1.75, wall];
    case 'chen_mo':
      return [cx - 0.25, y0 + 1.2, wall + 0.17];
  }
}

/* C 居住层：地板 −4.6；机位 z 5.45、眼高 −2.6 到 −3.0 */
const C_ROOMS: RoomDef[] = [
  ...CABINS.map((c) => {
    const l = cabinLayout(c);
    const cx = (c.x[0] + c.x[1]) / 2;
    const near0 = c.door - c.x[0] < (c.x[1] - c.x[0]) / 2;
    const y0 = deckFloorY('C');
    const k = cabinKeepsake(c);
    // Official wide: stand just inside the front face (z 4.40, past the berth end wall
    // at z ≈ 4.49–4.64) and 0.75 m right of centre, looking across the aisle at the
    // berth's long side (mattress, edge, overhead locker fronts). Cabin-wide exception
    // to the corridor gap rule; offCenter still holds. Not an inner-wall close-up.
    const wide = cam('床与舱内', 'wide', [cx + 0.75, -2.55, 4.38], [cx - 0.80, -3.50, 3.25], 60, [
      [cx - 0.80, y0 + 0.30, 3.30],
      [cx - 1.05, y0 + 0.22, 3.20],
      [cx - 0.73, y0 + 1.88, 3.40],
      [cx + 0.08, y0 + 1.10, 1.00],
    ]);
    const detail = cam(CABIN_KEEPSAKE_ZH[c.who], 'detail', [near0 ? c.x[1] - 0.6 : c.x[0] + 0.6, -3.0, 5.45], k, 34, [k]);
    return room({ id: c.id, zh: c.zh, deck: 'C', x: c.x, z: CABIN_Z, door: c.door, access: 'private', owner: c.who, zone: 'living',
      anchors: [[`cabin_${c.short}_bed`, 'bed', l.bedAnchor.x, l.bedAnchor.z], [`cabin_${c.short}_desk`, 'stand', l.deskAnchor.x, l.deskAnchor.z]],
      cams: [wide, detail] });
  }),
  // 2 个逃生舱（各 3 座，01 完好、02 受损，弹射口在左舷）；从左舷应急通道进，不做寻路
  // 例外（p4-plan §2.2 规则 1）：在居住舱后面、看不到前脸，保留 P3 机位 z 8.5，近裁面截到本舱前沿之内
  room({ id: 'escape_bay', zh: '逃生舱坞', deck: 'C', x: [13, 18.5], z: [-6.5, -0.7], door: null, access: 'sealed', zone: 'guard',
    anchors: [], cams: [cam('逃生舱坞', 'wide', [15.75, -2.6, 8.5], [15.75, -3.4, -4.3], 12, [[15.75, -3.6, -4.3]], { nearZ: -2.45 })] }),
  // 登陆艇坞：左舷扩大，门=null，不进寻路 / 公共池；人员经左舷通道或升降井门厅进出（通道在 x=22 处视觉连通）
  room({ id: 'landing_bay', zh: '登陆艇坞', deck: 'C', x: [22.0, 35.6], z: [-6.5, 0.9], door: null, access: 'sealed', zone: 'guard',
    anchors: [], cams: [cam('登陆艇坞', 'wide', [25.5, -2.6, 1.85], [31.8, -3.4, -3.5], 54, [[28.8, -3.8, -2.8]])] }),
];

/* 火种库：地板 −6.8；机位 z 4.55（离火种库前沿 z 4 只有 0.55 m，p3-review 第 2 条）、眼高 −5.75（P5 R1：从 −5.5 下调，少拍天花） */
const V_ROOMS: RoomDef[] = [
  room({ id: 'vault', zh: '火种库', deck: 'V', x: [12, 26], z: [-4, 4], door: null, access: 'sealed', zone: 'dead',
    anchors: [],
    cams: [
      cam('储存罐长廊', 'wide', [13.0, -5.75, 4.4], [21.8, -5.95, -3.0], 52, [[16.0, -6.0, -2.5], [20.0, -6.0, -2.5]]),
      cam('破口与纪念墙', 'wide', [16.0, -5.75, 4.4], [23.0, -5.85, -2.0], 50, [[18.2, -6.3, 3.6], [25.0, -5.85, -3.9]]),
    ] }),
];

/** 声明顺序 = 同层机位编号顺序 */
export const ROOM_IDS: RoomId[] = [...A_ROOMS, ...B_ROOMS, ...C_ROOMS, ...V_ROOMS].map((r) => r.id);
export const ROOMS: Record<RoomId, RoomDef> = Object.fromEntries([...A_ROOMS, ...B_ROOMS, ...C_ROOMS, ...V_ROOMS].map((r) => [r.id, r])) as Record<RoomId, RoomDef>;
export function roomsOnDeck(deck: DeckId): RoomId[] {
  return ROOM_IDS.filter((r) => ROOMS[r].deck === deck);
}

/**
 * 禁入规则的唯一实现（调度器、门开合、测试共用）：
 * sealed 谁都不能进；private 只有主人；restricted 只有白名单；open / public 都可进。
 */
export function canEnter(crew: CrewId, roomId: RoomId): boolean {
  const r = ROOMS[roomId];
  switch (r.access) {
    case 'sealed':
      return false;
    case 'private':
      return r.owner === crew;
    case 'restricted':
      return !!r.allow?.includes(crew);
    default:
      return true;
  }
}

/* ---------------- 非舱室区（只有几何和道具，无锚点） ---------------- */

export interface FillerDef {
  id: string;
  zh: string;
  x: Range;
  z: Range;
  y: Range;
  /** 左右舷对称各一个（z 取正值区间，另一个镜像到 −z） */
  mirror?: boolean;
}

export const FILLERS: FillerDef[] = [
  { id: 'ladder', zh: '应急爬梯井', x: [9, 11], z: FULL_Z, y: [-4.6, 5.0] },
  { id: 'safety_ladder', zh: '安全爬梯', x: [21.5, 22.6], z: [2.4, 4.9], y: [-4.6, 5.0] },
  { id: 'shaft_equip_A', zh: '升降井设备间', x: [21.5, 25.1], z: [-6.5, 2.4], y: DECKS.A.y },
  { id: 'shaft_equip_B', zh: '升降井设备间', x: [21.5, 25.1], z: [-6.5, 2.4], y: DECKS.B.y },
  { id: 'shaft_lobby_C', zh: '升降井门厅', x: [21.5, 25.1], z: [0.9, 2.4], y: DECKS.C.y },
  { id: 'life_support', zh: '生命维持', x: [11, 13], z: [-6.5, 0.9], y: DECKS.C.y },
  { id: 'water_storage', zh: '水循环 · 储物', x: [18.5, 22.0], z: [-6.5, -0.7], y: DECKS.C.y },
  { id: 'port_passage', zh: '左舷应急通道', x: [13, 22], z: [-0.7, 0.9], y: DECKS.C.y },
  { id: 'nose_sensors', zh: '前起落架舱 / 前部传感器', x: [35.6, 45], z: [-6.5, 6.5], y: [-4.6, -1.4] },
  // v4.5：居住舱止于 35.6，前起落架舱口前移 0.2 m，避免与陈默住舱重叠
  { id: 'nose_gear_bay', zh: '前起落架舱', x: [35.63, 41.31], z: [1.6, 4.8], y: [-4.6, -1.6], mirror: true },
  { id: 'rear_gear_bay', zh: '后起落架舱', x: [7, 11], z: [2.5, 6.3], y: [-4.9, -3.6], mirror: true },
];

/* ---------------- 升降井与电梯（§3 §5） ---------------- */

/** 井道：门开向 +z 廊道；贯通 A/B/C，下到火种库的停靠口被封锁闸封死 */
export const SHAFT_BOX = { x: [22.6, 25.1] as Range, z: [2.4, 4.9] as Range, y: [deckFloorY('C') - SLAB_T, deckTopY('A')] as Range };

export const ELEVATOR = {
  /** 轿厢外尺寸与中心（x, z） */
  car: { w: 2.4, h: 3.0, d: 2.4, x: 23.85, z: 3.65 },
  capacity: 6,
  /** 行程只有 3.2 / 6.4 m，直接写绝对值：相邻层约 4.2 s，C ↔ A 约 6.8 s */
  speed: 1.2,
  accel: 0.8,
  /** 上下客完成后的开门停留 s */
  dwell: 1.5,
  /** 门开合速率（每秒 0→1 的比例；开或关一次约 0.8 s） */
  doorRate: 1.25,
  /** 上客窗口：门开后超过该时长仍未开始上梯的候梯者被剔除（请求保留，下趟服务） */
  boardTimeout: 6,
  /** 后排 / 前排上下梯错峰延迟 s */
  boardStagger: 0.5,
};

/** 轿厢门与停靠口门框 */
export const ELEVATOR_DOOR = {
  halfOpen: ELEVATOR.car.w / 2 - 0.05,
  frameX: ELEVATOR.car.w / 2 + 0.05,
  frameH: ELEVATOR.car.h + 0.1,
};

export interface ElevatorStop {
  deck: DeckId;
  locked: boolean;
}

/** A / B / C 停靠；V 登记为 locked：轿厢不下去，请求被拒绝 */
export const ELEVATOR_DECKS: ElevatorStop[] = DECK_ORDER.map((deck) => ({ deck, locked: deck === 'V' }));

export function isDeckLocked(deck: DeckId): boolean {
  return ELEVATOR_DECKS.find((s) => s.deck === deck)?.locked ?? true;
}

/** 本层电梯停靠口（井门中心，世界坐标） */
export function elevatorStop(deck: DeckId): Vec3 {
  return [ELEVATOR.car.x, deckFloorY(deck), SHAFT_BOX.z[1]];
}

/** 候梯位 x（下标 = 船员序号）：0–2 正对轿厢三列，3–5 排在两侧 */
export const WAIT_SLOT_X: number[] = [-0.8, 0, 0.8, -1.6, 1.6, 2.4].map((d) => ELEVATOR.car.x + d);
/** 候梯区 x 范围（其中不得有舱门） */
export const WAIT_ZONE_X: Range = [21.6, 26.5];

/** 各层候梯位（世界坐标，下标 = 船员序号） */
export const WAIT_SLOTS: Record<ViewDeck, Vec3[]> = Object.fromEntries(
  VIEW_DECKS.map((d) => [d, WAIT_SLOT_X.map((x) => [x, deckFloorY(d), WAIT_Z[d]] as Vec3)]),
) as Record<ViewDeck, Vec3[]>;

/** 轿厢站位（世界 x / z，y = 0 相对轿厢地板）：2 列 × 3 排，0–1 后、2–3 中、4–5 前 */
export const RIDE_SLOTS: Vec3[] = Array.from({ length: 6 }, (_, i) => [ELEVATOR.car.x + (i % 2 === 0 ? -0.4 : 0.4), 0, ELEVATOR.car.z + [-0.8, 0, 0.8][Math.floor(i / 2)]] as Vec3);

/* ---------------- 程序化舱内结构（FEAT-003；几何由 scene/interior/layout.ts 从这些尺寸生成） ---------------- */

export const INTERIOR = {
  /** 横隔墙：每舱在自己的 x 端各占 half（相邻两舱合计 0.2） */
  bulkheadHalf: 0.1,
  /**
   * 前脸横隔墙端头包边：x 宽 / z 深（只做包边，不挂任何东西）。
   * proud：包边整体往廊道一侧挪出的距离。包边前面原本与横隔墙端面、楼板前沿同在 z 4.9，
   * 两层贴面在剖面 / 楼层 / 跟随镜头里抢深度，走动时闪烁；挪出 3 mm 后包边始终在前，画面上看不出位移。
   */
  cap: { w: 0.24, d: 0.12, proud: 0.003 },
  /** 门框：立柱宽 / 深，门楣高（前脸只留门框） */
  doorFrame: { post: 0.1, depth: 0.1, lintel: 0.1 },
  /** 栅格门扇：竖梃 / 横档截面、厚度、横档离地高度；门扇在门框廊道一侧 */
  doorLeaf: { stile: 0.05, rail: 0.05, depth: 0.04, rails: [0.1, 1.05, 2.0], z: 0.07 },
  /** 竖直面上的标牌 / 警示条只允许 z ≤ signMaxZ（P2 餐厅遮挡修法 §8） */
  signMaxZ: 4.6,
  /** 舱名牌（「B·餐厅」，LAYERS.NAME，只在全景 / 楼层显示）：左舷后墙上，字高 / 离地高度 / 离舱室船尾端的距离 */
  code: { h: 0.18, lift: 2.6, fromAft: 0.55 },
  /**
   * 舱号牌（「B-06」，detail 层，舱室 / 跟随镜头）：贴在离 cams[0] 较远那片横隔墙的舱内侧面；
   * 字高 / 底板边框 / 离前脸 / 离地板 / 离隔墙面
   */
  plate: { h: 0.12, border: 0.04, fromFront: 0.7, lift: 1.9, gap: 0.005 },
  /** 门号：廊道地面贴片（门外 offset m）；门槛警示条：只铺地面 */
  doorNo: { h: 0.3, offset: 0.62 },
  threshold: { w: DOORWAY.width + 0.2, d: 0.34 },
  /** 地板格栅内缩 */
  gratingInset: 0.2,
  /** 内衬墙面板 uv：一张贴图 = 4.8 × 2.4 m */
  panelTile: { u: 4.8, v: 2.4 },
  /** 顶部外露管道：离天花 / 离后墙；钨丝壁灯离天花 */
  pipes: { drop: 0.16, off: [0.6, 0.82] as [number, number], r: [0.07, 0.05] as [number, number], bracketEvery: 1.5 },
  lampDrop: 0.55,
  /** 廊道：防滑带宽、顶灯间距 / 尺寸、廊道外沿（min(maxZ, hullInner(x, 地板 + footY))） */
  corridor: { stripW: 0.32, lampEvery: 3, lamp: [0.5, 0.05, 0.16] as Vec3, maxZ: 6.5, footY: 0.3 },
  /** A 层舰桥上层廊（观星 / 星图台，只做视觉 + 机位）与栏杆 */
  balcony: { x: [35, 39.2] as Range, z: [2.85, ROOM_FRONT_Z] as Range },
  /** 舰桥内部陡梯：从 B 地板上到上层廊 */
  bridgeStair: { x: [35.2, 36.7] as Range, z: [1.15, 2.85] as Range },
  /** 升降井船首侧封闭安全爬梯，门开向廊道，贯通 A–B–C（火种库仍封锁） */
  safetyLadder: { x: [21.5, 22.6] as Range, z: [2.4, 4.9] as Range },
  railing: { h: 1.1, post: 0.06, every: 0.6 },
  /** 核心（B + C 挑高）：B 层检修走道 z ≥ catwalkZ（楼板在此之前开坑） */
  coreCatwalkZ: 2.6,
  /** 舰桥：x > canopyX 只留座舱肋条（内衬不封顶，看座舱玻璃） */
  bridgeCanopyX: 40.5,
  /** 应急爬梯：梯子位置、横档间距、楼板开洞 */
  ladder: { x: 10.75, z: [-0.3, 0.3] as Range, rungStep: 0.3, hole: { x: [9.15, 10.85] as Range, z: [-0.9, 0.9] as Range } },
  /** 升降井：后墙厚、导轨、各层停靠口门框立柱截面 */
  shaft: { backT: 0.15, rail: [0.04, 0.12] as [number, number], post: 0.12 },
  /** 火种库：封锁闸横杆高度 / z、破口位置与熄灭结霜半径 */
  vault: { barY: -5.05, barZ: [2.6, 3.0, 3.4, 3.8], breach: [18.2, -6.3, 3.6] as Vec3, frostRadius: 2.4 },
};

/**
 * 合批舱段：每段两个 StaticBatch 根（structure layer 0 / detail layer 2）。
 * FEAT-003 按「层 × 舱段」分 10 段；FEAT-004 竖屏监控墙最坏情况（feed0 = 全景）实测 611 > 600，
 * 按 §8 降级顺序第 2 步把舱段并成更大的合批根：同一材质键在各段里重复出现，任何镜头都同时看到多段
 * （舱室镜头也会透过上下层看到邻段），并段后每个镜头的 DC 都下降。实测（竖屏各路）：
 * 10 段 → 按层并段 → 整船一段：全景 269 → 242 → 178，餐厅 191 → 162 → 107，楼层 A 270 → 243 → 179（FEAT-004 findings / verify-p3.md）。
 * shared：楼板 / 廊道 / 爬梯 / 井道等跨层共用件挂在这一段。
 */
export interface SegmentDef {
  id: string;
  rooms: RoomId[];
  fillers: string[];
  shared?: boolean;
}

export const SEGMENTS: SegmentDef[] = [{ id: 'ship', rooms: [...ROOM_IDS], fillers: FILLERS.map((f) => f.id), shared: true }];

/* ---------------- 落地大件家具（供 checkLayout 与道具渲染共用；FEAT-003 可续登记） ---------------- */

export interface FurnDef {
  id: string;
  /** 底面中心（世界坐标） */
  pos: Vec3;
  /** 包围盒 [x, y, z] */
  size: Vec3;
  /** 是否阻挡行走（默认 true；可坐入的长凳 / 扶手椅为 false） */
  solid?: boolean;
  /** 座具：座面离地高度（P4 角色坐姿贴合，scene/crew/anchorPoses 与道具几何共用） */
  seatH?: number;
}

function fA(id: string, x: number, z: number, size: Vec3, solid?: boolean, seatH?: number): FurnDef {
  return { id, pos: [x, deckFloorY('A'), z], size, solid, seatH };
}
function fB(id: string, x: number, z: number, size: Vec3, solid?: boolean, seatH?: number): FurnDef {
  return { id, pos: [x, deckFloorY('B'), z], size, solid, seatH };
}
function fC(id: string, x: number, z: number, size: Vec3, solid?: boolean, seatH?: number): FurnDef {
  return { id, pos: [x, deckFloorY('C'), z], size, solid, seatH };
}

/** 座具座面高度（P4）：长凳 / 凳子 0.45、生态中庭长凳 0.5、扶手椅坐垫 0.525、驾驶席 0.51 */
export const SEAT_H = { stool: 0.45, bench: 0.45, hydroBench: 0.5, armchair: 0.525, pilot: 0.51 };
/** 补的凳子（居住舱书桌凳、导航室星图台凳）：座面边长 */
export const STOOL_W = 0.4;

/** sealed 舱（escape_bay / vault）不登记 */
export const FURNITURE: Partial<Record<RoomId, FurnDef[]>> = {
  engine_control: [fA('gauge_desk', 3.0, -3.2, [2.8, 1.0, 1.0]), fA('readout', 1.5, 0.5, [0.5, 2.0, 0.6])],
  workshop: [fA('workbench', 6.5, -3.3, [2.4, 0.9, 1.0]), fA('lathe', 8.2, -1.2, [1.0, 1.1, 0.8]), fA('parts_rack', 5.4, 1.6, [0.6, 2.2, 1.0])],
  hydro: [fA('rack_back', 14.25, -3.6, [5.5, 2.6, 0.8]), fA('bench', 15.5, 1.0, [1.4, SEAT_H.hydroBench, 0.5], false, SEAT_H.hydroBench), fA('tank', 12.0, 1.5, [1.0, 2.0, 1.0])],
  cold_store: [fA('rack_port', 18.4, -3.4, [1.8, 2.0, 0.7]), fA('rack_fwd', 20.7, -3.4, [1.4, 2.0, 0.7]), fA('crate', 17.9, -0.65, [0.7, 1.0, 0.7])],
  core: [
    // 环形反应堆坐在 B+C 挑高坑里（底面在 C 层高度之上 0.4）
    { id: 'reactor', pos: [5.5, -4.2, -1.0], size: [4.0, 5.0, 4.0] },
    fB('console_l', 2.6, 2.8, [1.6, 1.0, 0.6]),
    fB('console_r', 8.0, 2.8, [1.2, 1.0, 0.6]),
  ],
  logistics: [fB('shelf', 16.05, -3.6, [1.7, 2.2, 0.8]), fB('terminal', 11.75, 1.6, [0.5, 1.2, 0.5]), fB('eva_rack', 11.6, -2.0, [0.6, 1.4, 1.3])],
  medbay: [
    fB('bed', 17.7, -2.3, [1.0, 0.7, 1.8]), fB('bed_aux', 17.6, 0.4, [1.0, 0.7, 1.5]),
    fB('cabinet', 21.2, 2.4, [0.4, 2.2, 1.2]), fB('desk', 17.55, 2.2, [0.75, 0.8, 0.85]),
    fB('tea_table', 19.95, -4.25, [0.5, 0.5, 0.5], false),
    fB('armchair_1', 19.5, -4.25, [0.7, 1.1, 0.7], false, SEAT_H.armchair),
    fB('armchair_2', 20.3, -4.25, [0.7, 1.1, 0.7], false, SEAT_H.armchair),
    fB('bookshelf', 19.35, -5.7, [1.8, 2.2, 0.4]),
  ],
  mess: [
    fA('stove', 27.2, -3.4, [2.6, 0.9, 0.8]), fA('fridge', 26.2, 1.6, [0.8, 2.0, 0.8]), fA('prep_counter', 27.2, 1.85, [0.7, 0.9, 0.8]),
    fA('table', 33.2, -2.45, [2.0, 0.79, 0.8]),
    fA('bench', 32.7, -1.1, [2.8, SEAT_H.bench, 0.4], false, SEAT_H.bench),
    fA('bench_back', 32.7, -3.2, [2.8, SEAT_H.bench, 0.4], false, SEAT_H.bench),
  ],
  gym: [
    fB('mat', 27.3, -2.2, [3.2, 0.08, 2.4], false),
    fB('bench', 26.5, 1.2, [1.6, SEAT_H.bench, 0.45], false, SEAT_H.bench),
    fB('rack', 28.8, 1.8, [1.2, 2.0, 0.4]),
  ],
  briefing: [
    fB('table', 32.8, -1.8, [2.2, 0.75, 1.0]),
    fB('seat_1', 32.2, -0.7, [0.55, 0.9, 0.55], false, 0.48),
    fB('seat_2', 33.4, -0.7, [0.55, 0.9, 0.55], false, 0.48),
    fB('console', 30.7, -3.0, [1.6, 0.9, 0.8]),
    fB('gate_post', 30.0, -4.6, [0.5, 1.2, 0.5]),
    fB('rack_a', 30.4, -5.8, [1.4, 2.0, 0.6]),
    fB('ammo_locker', 31.6, -5.8, [0.6, 1.2, 0.8]),
  ],
  bridge: [
    fB('captain_seat', 36.2, 0, [0.85, 1.6, 0.85]),
    fB('altar', 39.4, 0, [1.2, 0.9, 2.0]),
    fB('helm_console_aft', 38.3, -5.25, [0.70, 1.0, 0.80]),
    fB('nav_console_aft', 38.3, 5.25, [0.70, 1.0, 0.80]),
    fB('helm_console', 39.25, -3.35, [0.88, 1.0, 1.42]),
    fB('nav_console', 39.25, 3.35, [0.88, 1.0, 1.42]),
    // Pilot seats sit behind the forward station on each side bank.
    fB('helm_seat', 38.39, -3.35, [0.62, 1.33, 0.62], false, SEAT_H.pilot),
    fB('nav_seat', 38.39, 3.35, [0.62, 1.33, 0.62], false, SEAT_H.pilot),
    fB('xin_core', 36.35, -1.85, [0.7, 2.2, 0.7]),
    fA('star_map', 36.15, 4.50, [0.7, 0.9, 0.5], false),
    fA('telescope', 35.45, 4.35, [0.5, 1.0, 0.4], false),
  ],
  ...Object.fromEntries(
    CABINS.map((c) => {
      const l = cabinLayout(c);
      return [c.id, [
        fC('bed', l.bed.x, l.bed.z, l.bed.size),
        // bed_face omitted: planWalk uses straight door-to-anchor lines;
        // a full aisle-face box would sit within 0.29 m of those segments.
        ...(l.isZhou ? [fC('bed_wall', l.bedWall.x, l.bedWall.z, l.bedWall.size)] : []),
        fC('desk', l.desk.x, l.desk.z, l.desk.size),
        fC('locker', l.locker.x, l.locker.z, l.locker.size),
        // Seat data kept for the desk anchor / SEAT_POSES; the GLB vanity has no stool mesh.
        fC('stool', l.stool.x, l.stool.z, [STOOL_W, SEAT_H.stool, STOOL_W], false, SEAT_H.stool),
        fC('wetcell', l.wetcell.x, l.wetcell.z, l.wetcell.size),
        fC('sidecoat', l.sidecoat.x, l.sidecoat.z, l.sidecoat.size),
      ]];
    }),
  ),
};

/** 取家具定义；不存在时抛错 */
export function furn(room: RoomId, id: string): FurnDef {
  const f = FURNITURE[room]?.find((x) => x.id === id);
  if (!f) throw new Error(`未登记家具 ${room}/${id}`);
  return f;
}
