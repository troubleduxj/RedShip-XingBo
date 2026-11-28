/* ship.cameras —— 镜头：外观 / 剖面 / 楼层 / 舱室 / 跟随机位与求解。依赖 base + rooms + glb。 */
import { DECKS, DeckId, ROOM_FRONT_Z, Range, RoomDef, RoomId, SHOT_LAYERS, TagMode, Vec3, ViewDeck } from './ship.base';
import { ELEVATOR, INTERIOR, ROOMS, roomsOnDeck } from './ship.rooms';
import { CUTAWAY } from './ship.glb';
import { FX } from './fx.config';

/* ---------------- 镜头（§6） ---------------- */

export type ExteriorId = 'front34' | 'rear34' | 'flyby' | 'orbit';
export const EXTERIOR_IDS: ExteriorId[] = ['front34', 'rear34', 'flyby', 'orbit'];
export const EXTERIOR_CAMS: Record<ExteriorId, { id: string; zh: string }> = {
  front34: { id: 'CAM-EXT-01', zh: '3/4 前视' },
  rear34: { id: 'CAM-EXT-02', zh: '3/4 后视' },
  flyby: { id: 'CAM-EXT-03', zh: '右舷掠飞' },
  orbit: { id: 'CAM-EXT-04', zh: '开场环绕' },
};

export interface Shot {
  pos: Vec3;
  target: Vec3;
  fov: number;
  /** 近裁面距离（缺省 CAMERAS.near） */
  near?: number;
  /**
   * near 的来源平面：near = 沿视线到 z = nearPlane.z 的距离 − gap（见 nearTo）。
   * 镜头过渡时相机还没到 pos，CameraRig 用这个平面按相机**当前**位置与朝向每帧重算 near；
   * 只按目标机位算的 near 在过渡中会切掉舱内的东西，或者让前脸墙板挡进画面。
   */
  nearPlane?: { z: number; gap: number };
  /**
   * 外观镜头：near = (相机到包围球心的距离 − 半径) × NEAR_SPHERE_K（相机在球内时退回 CAMERAS.near）。
   * near 固定 0.1 时远景（100–230 m）深度精度只剩 1–3 cm，门扇 / 包边这类 1–4 mm 的贴面会来回抢深度而闪烁。
   */
  nearSphere?: { c: Vec3; r: number };
  /** 启用的渲染层 */
  layers: number[];
}

/** 安全区：画面顶部 / 底部被叠层占用的高度比例 */
export interface SafeArea {
  top: number;
  bottom: number;
}

/** 船体包围盒（含尾焰、引擎舱、信标） */
export const SHIP_BOUNDS = { min: [-11, -7, -14] as Vec3, max: [45, 9.8, 14] as Vec3 };

export const CAMERAS = {
  near: 0.1,
  far: 1200,
  /** 位置 / 目标 / 视角阻尼系数（越大越快） */
  damping: 2.6,
  exterior: {
    fov: 34,
    /** 包围球余量 */
    margin: 1.04,
    /** 3/4 前视 / 后视的方向（从包围盒中心指向机位） */
    dirs: { front34: [0.55, 0.3, 0.78] as Vec3, rear34: [-0.62, 0.32, 0.72] as Vec3 },
    /** 掠飞：沿 x 往返的幅度、机位抬高 */
    flyby: { amp: 14, lift: 2.5 },
    /** 环绕：中心与仰角（rad） */
    orbit: { center: [22, 0, 0] as Vec3, elevation: 0.24 },
  },
  cutaway: {
    fov: 34,
    x: [-4, 46] as Range,
    y: [-7, 9.8] as Range,
    /** 取景按切面 z = 4.6 计算距离 */
    faceZ: CUTAWAY.shell.minZ,
    /** 近裁面截到 z = 9 平面之前（右舷引擎舱不挡剖面） */
    nearZ: 9,
    /** 机位比看点高（略高于中线） */
    lift: 1.2,
    margin: 1.04,
  },
  /** 横屏：顶部播报条 + 底部 ShipMap；监控画面只留角标 */
  safe: { landscape: { top: 0.09, bottom: 0.19 } as SafeArea, feed: { top: 0.05, bottom: 0.03 } as SafeArea },
  /** 楼层特写：从本层船尾—右舷侧 3/4 斜看；距离按本层全部舱室中心入画自动拉远 */
  deck: { fovTall: 56, fovWide: 46, back: 14, lift: 0.6, side: 16, ahead: 4, drop: 0.2, lookZ: -1, ndcLimit: 0.92 },
  /**
   * crewFade：舱室镜头里船员按身体中心离前脸（z 4.9）的距离抖动淡出——前脸门框不画后，
   * 进出门的人会被近裁面（z ≈ 5.05，画面上沿可低到 4.77）切开；离前脸 ≥ full m 完全可见，≤ gone m 完全隐藏
   * （隐藏时胶囊前沿 4.65 + 0.35 = 5.0 仍在近裁面之前）。锚点都在 full 之内（config.test）。
   */
  room: {
    /** 近裁面截到廊道之前：沿视线到 z = nearZ 的距离 − nearGap */
    nearZ: 5.05,
    nearGap: 0.1,
    /** P4 §2.2 规则 1：机位 z − 本舱前脸 z 的范围（右舷廊道里贴近前脸） */
    gap: [0.35, 1.1] as Range,
    /** 规则 2：视线水平投影与 −z 的夹角（度） */
    yaw: { wide: [8, 60] as Range, detail: [0, 65] as Range },
    pitch: [-32, 12] as Range,
    /** wide：机位 x、看点 x 分处舱室中线两侧，各离中线 ≥ offCenter·宽（对角构图） */
    offCenter: 0.2,
    /** 规则 3：side 遮罩的 x 范围 = 本舱 x 内缩 sideInset（横隔墙厚） */
    sideInset: INTERIOR.bulkheadHalf,
    /** 船员名牌缩放：full / small（camera.userData.tagMode） */
    tagScale: { full: 1, small: 0.72 },
    crewFade: { full: 0.75, gone: 0.25 },
  },
  follow: {
    fov: { wide: 46, tall: 60 },
    walk: { up: 1.8, back: 6.5, look: 1.0, lookIn: 0.5, nearGap: 0.8, nearMinZ: 5.05 },
    /**
     * 电梯流程（候梯 / 上梯 / 乘梯 / 出梯）：正对 −z 看进轿厢。
     * p3-plan 原值 (carY + 1.6, z 10) 时后排乘客头部会被同列前排挡住，抬高 / 拉近为 (carY + 3.0, z 8.2)，
     * 俯角约 24°；视线仍在上一层楼板之下（见 followShot.test）。
     */
    elevator: { up: 3.0, z: 8.2, look: 1.0, lookZ: ELEVATOR.car.z, nearGap: 0.8, nearMinZ: 5.0, fov: { wide: 52, tall: 70 } },
  },
};

export const RAD = Math.PI / 180;

function sub(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
function norm(a: Vec3): Vec3 {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}
function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

/** 点在机位下的 NDC（lookAt，up = +y）与沿视线深度；与 THREE.PerspectiveCamera.project 一致 */
export function shotNdc(shot: Shot, aspect: number, p: Vec3): { x: number; y: number; depth: number } {
  const f = norm(sub(shot.target, shot.pos));
  const r = norm(cross(f, [0, 1, 0]));
  const u = cross(r, f);
  const v = sub(p, shot.pos);
  const depth = dot(v, f);
  const t = Math.tan((shot.fov / 2) * RAD);
  return { x: dot(v, r) / (depth * t * aspect), y: dot(v, u) / (depth * t), depth };
}

/** 近裁面下限（P4：舱室机位贴近前脸，沿视线到 z 5.05 只剩几十厘米） */
export const NEAR_MIN = 0.05;

/** 外观镜头 near 取「到包围球面距离」的这个比例（留余量给尾焰、粒子） */
export const NEAR_SPHERE_K = 0.8;

/** 相机在包围球外：near = (|pos − c| − r) × NEAR_SPHERE_K；在球内或贴近球面时退回 CAMERAS.near */
export function nearToSphere(pos: Vec3, c: Vec3, r: number): number {
  const d = Math.hypot(pos[0] - c[0], pos[1] - c[1], pos[2] - c[2]);
  return Math.max(CAMERAS.near, (d - r) * NEAR_SPHERE_K);
}

/** 沿视线到平面 z = planeZ 的距离 − gap（机位在平面 +z 一侧），不小于 NEAR_MIN */
export function nearTo(pos: Vec3, target: Vec3, planeZ: number, gap = 0): number {
  const f = norm(sub(target, pos));
  if (f[2] >= -1e-6) return CAMERAS.near;
  return Math.max(NEAR_MIN, (pos[2] - planeZ) / -f[2] - gap);
}

/** 包围球半径 R 整体入画所需距离（取竖直 / 水平半视角中较小者） */
function fitSphere(R: number, fov: number, aspect: number): number {
  const v = (fov / 2) * RAD;
  const half = Math.min(v, Math.atan(Math.tan(v) * aspect));
  return R / Math.sin(half);
}

function boundsCorners(): Vec3[] {
  const { min, max } = SHIP_BOUNDS;
  const out: Vec3[] = [];
  for (const x of [min[0], max[0]]) for (const y of [min[1], max[1]]) for (const z of [min[2], max[2]]) out.push([x, y, z]);
  return out;
}

/** 外观机位：掠飞 / 环绕随时间 t（s）运动；全部机位都把船体包围盒整体框进画面 */
export function exteriorShot(extId: ExteriorId, aspect: number, t = 0): Shot {
  const e = CAMERAS.exterior;
  const { min, max } = SHIP_BOUNDS;
  const c: Vec3 = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
  const R = Math.hypot(max[0] - c[0], max[1] - c[1], max[2] - c[2]) * e.margin;
  const layers = SHOT_LAYERS.wide;
  if (extId === 'orbit') {
    const o = e.orbit.center;
    const Ro = Math.max(...boundsCorners().map((p) => Math.hypot(p[0] - o[0], p[1] - o[1], p[2] - o[2]))) * e.margin;
    const d = fitSphere(Ro, e.fov, aspect);
    const phi = (2 * Math.PI * t) / FX.exteriorCam.orbitPeriod;
    const el = e.orbit.elevation;
    const pos: Vec3 = [o[0] + d * Math.cos(el) * Math.sin(phi), o[1] + d * Math.sin(el), o[2] + d * Math.cos(el) * Math.cos(phi)];
    return { pos, target: [...o], fov: e.fov, near: nearToSphere(pos, o, Ro), nearSphere: { c: [...o], r: Ro }, layers };
  }
  const d = fitSphere(R, e.fov, aspect);
  if (extId === 'flyby') {
    // 机位到包围球心的距离 ≥ d（侧向偏移只会更远），看点固定在球心 → 始终整体入画
    const s = Math.sin((2 * Math.PI * t) / FX.exteriorCam.flybyPeriod);
    const pos: Vec3 = [c[0] + e.flyby.amp * s, c[1] + e.flyby.lift, c[2] + d];
    return { pos, target: c, fov: e.fov, near: nearToSphere(pos, c, R), nearSphere: { c, r: R }, layers };
  }
  const dir = norm(e.dirs[extId]);
  const pos: Vec3 = [c[0] + dir[0] * d, c[1] + dir[1] * d, c[2] + dir[2] * d];
  return { pos, target: c, fov: e.fov, near: nearToSphere(pos, c, R), nearSphere: { c, r: R }, layers };
}

/**
 * CAM-SEC-01 全舰剖面：从 +z 正面看。取景框 x −4 → 46、y −7 → 9.8 映射到安全区之内
 * （NDC y ∈ [−1 + 2·bottom, 1 − 2·top]），距离按切面 z = 4.6 计算；近裁面截到 z = 9 之前。
 */
export function cutawayShot(aspect: number, safe: SafeArea = CAMERAS.safe.feed): Shot {
  const c = CAMERAS.cutaway;
  const t = Math.tan((c.fov / 2) * RAD);
  const hw = ((c.x[1] - c.x[0]) / 2) * c.margin;
  const hh = ((c.y[1] - c.y[0]) / 2) * c.margin;
  const band = 1 - safe.top - safe.bottom;
  const D = Math.max(hh / (band * t), hw / (t * aspect));
  const cx = (c.x[0] + c.x[1]) / 2;
  const cy = (c.y[0] + c.y[1]) / 2;
  // 内容中心落在安全区中线：NDC y = bottom − top
  const ty = cy - (safe.bottom - safe.top) * D * t;
  const pos: Vec3 = [cx, ty + c.lift, c.faceZ + D];
  const target: Vec3 = [cx, ty, c.faceZ];
  return { pos, target, fov: c.fov, near: nearTo(pos, target, c.nearZ), nearPlane: { z: c.nearZ, gap: 0 }, layers: SHOT_LAYERS.wide };
}

/** 舱室盒中心 */
export function roomCenter(r: RoomDef): Vec3 {
  return [(r.x[0] + r.x[1]) / 2, (r.y[0] + r.y[1]) / 2, (r.z[0] + r.z[1]) / 2];
}

/** CAM-<层>-00 楼层特写：3/4 斜看；沿机位方向拉远，直到本层全部舱室中心落在 ndcLimit 内 */
export function deckShot(deck: ViewDeck, aspect: number, safe: SafeArea = NO_SAFE): Shot {
  const shot = deckShotRaw(deck, aspect);
  const fit = fitSafeFrame(shot.pos, shot.target, shot.fov, safe);
  // near 截到船体包围盒 +z 面之前：楼层镜头从 +z 一侧看，船上没有东西在这个面之外
  const zMax = SHIP_BOUNDS.max[2];
  return { ...shot, target: fit.target, fov: fit.fov, near: nearTo(shot.pos, fit.target, zMax), nearPlane: { z: zMax, gap: 0 } };
}

function deckShotRaw(deck: ViewDeck, aspect: number): Shot {
  const c = CAMERAS.deck;
  const rooms = roomsOnDeck(deck).map((r) => ROOMS[r]);
  const x0 = Math.min(...rooms.map((r) => r.x[0]));
  const x1 = Math.max(...rooms.map((r) => r.x[1]));
  const cx = (x0 + x1) / 2;
  const mid = (DECKS[deck].y[0] + DECKS[deck].y[1]) / 2;
  const fov = aspect < 1 ? c.fovTall : c.fovWide;
  const target: Vec3 = [cx + c.ahead, mid - c.drop, c.lookZ];
  const base = sub([cx - c.back, mid + c.lift, c.side], target);
  const centers = rooms.map(roomCenter);
  let shot: Shot = { pos: [0, 0, 0], target, fov, layers: SHOT_LAYERS.wide };
  for (let k = 1; k <= 6; k += 0.05) {
    shot = { ...shot, pos: [target[0] + base[0] * k, target[1] + base[1] * k, target[2] + base[2] * k] };
    const ok = centers.every((p) => {
      const n = shotNdc(shot, aspect, p);
      return n.depth > 0 && Math.abs(n.x) <= c.ndcLimit && Math.abs(n.y) <= c.ndcLimit;
    });
    if (ok) break;
  }
  return shot;
}

/**
 * 安全区取景：把原构图（机位 pos、看点 target、竖直视角 fov）整幅放进 NDC y ∈ [−1 + 2·bottom, 1 − 2·top]。
 * 机位不动，视线绕右轴下俯 δ、视角放大到 fov'，满足
 *   tan(h + δ) = (1 − 2·top)·K，tan(h − δ) = (1 − 2·bottom)·K（h = fov / 2，K = tan(fov' / 2)），
 * 即原画面上沿 / 下沿两条视线分别落在播报条之下、ShipMap 之上。水平方向随 K 等比放宽，原构图左右仍在画内。
 * 返回新的看点（与原看点等距）和视角；安全区为 0 时原样返回。
 */
export function fitSafeFrame(pos: Vec3, target: Vec3, fov: number, safe: SafeArea): { target: Vec3; fov: number } {
  if (safe.top <= 0 && safe.bottom <= 0) return { target: [...target], fov };
  const h = (fov / 2) * RAD;
  const ratio = (1 - 2 * safe.top) / (1 - 2 * safe.bottom);
  // tan(h + δ) / tan(h − δ) 对 δ ∈ (−h, h) 单调递增：二分求 δ
  let lo = -h + 1e-6;
  let hi = h - 1e-6;
  for (let k = 0; k < 60; k++) {
    const m = (lo + hi) / 2;
    if (Math.tan(h + m) / Math.tan(h - m) < ratio) lo = m;
    else hi = m;
  }
  const d = (lo + hi) / 2;
  const K = Math.tan(h + d) / (1 - 2 * safe.top);
  const v = sub(target, pos);
  const dist = Math.hypot(v[0], v[1], v[2]);
  const f = norm(v);
  const u = cross(norm(cross(f, [0, 1, 0])), f);
  const f2: Vec3 = [f[0] * Math.cos(d) - u[0] * Math.sin(d), f[1] * Math.cos(d) - u[1] * Math.sin(d), f[2] * Math.cos(d) - u[2] * Math.sin(d)];
  return { target: [pos[0] + f2[0] * dist, pos[1] + f2[1] * dist, pos[2] + f2[2] * dist], fov: (2 * Math.atan(K)) / RAD };
}

/** 无叠层遮挡（监控画面、单测缺省） */
export const NO_SAFE: SafeArea = { top: 0, bottom: 0 };

/**
 * 舱室机位：near = 沿视线到 z = 5.05 的距离 − 0.1（廊道上的东西不挡镜头，§6 规则 2）。
 * safe：横屏传 CAMERAS.safe.landscape，原构图整幅让出播报条与 ShipMap（fitSafeFrame），near 按新视线重算。
 */
export function roomShot(roomId: RoomId, camIndex: number, aspect: number, safe: SafeArea = NO_SAFE): Shot {
  const r = ROOMS[roomId];
  const cam = r.cams[camIndex] ?? r.cams[0];
  void aspect;
  const c = CAMERAS.room;
  const fit = fitSafeFrame(cam.pos, cam.target, cam.fov, safe);
  return { pos: [...cam.pos], target: fit.target, fov: fit.fov, near: nearTo(cam.pos, fit.target, cam.nearZ ?? c.nearZ, c.nearGap), nearPlane: { z: cam.nearZ ?? c.nearZ, gap: c.nearGap }, layers: SHOT_LAYERS.room };
}

/**
 * CAM-TRK 跟随机位（p 为角色脚底世界坐标）：
 * - 走动：(p.x, p.y + 1.8, max(p.z, 4.9) + 6.5) 看向 (p.x, p.y + 1.0, p.z − 0.5)；near 截到 z = max(p.z + 0.8, 5.05)。
 * - 电梯流程：正对井道看进轿厢；carY 为轿厢地板 y（缺省 = p.y）；near 截到 z = max(p.z + 0.8, 5.0)。
 */
export function followShot(p: { x: number; y: number; z: number }, inElevator: boolean, aspect: number, carY?: number): Shot {
  const f = CAMERAS.follow;
  if (!inElevator) {
    const w = f.walk;
    const pos: Vec3 = [p.x, p.y + w.up, Math.max(p.z, ROOM_FRONT_Z) + w.back];
    const target: Vec3 = [p.x, p.y + w.look, p.z - w.lookIn];
    const planeZ = Math.max(p.z + w.nearGap, w.nearMinZ);
    return { pos, target, fov: aspect < 1 ? f.fov.tall : f.fov.wide, near: nearTo(pos, target, planeZ), nearPlane: { z: planeZ, gap: 0 }, layers: SHOT_LAYERS.close };
  }
  const e = f.elevator;
  const y = carY ?? p.y;
  const pos: Vec3 = [ELEVATOR.car.x, y + e.up, e.z];
  const target: Vec3 = [ELEVATOR.car.x, y + e.look, e.lookZ];
  const planeZ = p.z < e.nearMinZ ? e.nearMinZ : Math.max(p.z + e.nearGap, e.nearMinZ);
  return { pos, target, fov: aspect < 1 ? e.fov.tall : e.fov.wide, near: nearTo(pos, target, planeZ), nearPlane: { z: planeZ, gap: 0 }, layers: SHOT_LAYERS.close };
}

/** 舱室镜头的名牌模式：CamDef.tag，缺省 wide → small、detail → hide（其余镜头一律 full，见 CameraRig） */
export function roomTagMode(roomId: RoomId, camIndex: number): TagMode {
  const r = ROOMS[roomId];
  const c = r.cams[camIndex] ?? r.cams[0];
  return c.tag ?? (c.kind === 'wide' ? 'small' : 'hide');
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

/** 舱室机位编号：同层按舱室声明顺序连续编号，从 01 开始（00 为楼层特写）；火种库为 CAM-V-01 / 02 */
export function roomCamId(roomId: RoomId, camIndex: number): string {
  const r = ROOMS[roomId];
  let offset = 0;
  for (const rid of roomsOnDeck(r.deck)) {
    if (rid === roomId) break;
    offset += ROOMS[rid].cams.length;
  }
  return `CAM-${r.deck}-${pad2(offset + camIndex + 1)}`;
}

export function deckCamId(deck: DeckId): string {
  return `CAM-${deck}-00`;
}
