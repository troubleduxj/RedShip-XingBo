/* ============================================================
   锚点姿态（P4 FEAT-003，纯 TS，不依赖 three）：到达锚点后角色的根位置 / 朝向 / 贴合高度。
   - stand / console：根 = 锚点，yaw 朝最近家具中心（console 朝台面）；少数站位朝墙上的物件（STAND_YAW）。
   - seat：显式表 SEAT_POSES（座具 + 朝向）：根放在座面中心，surfaceH = 座面离地高度（FURNITURE.seatH）。
   - bed：根 = 床中心，床面 CREW_ANIM.bedSurfaceH，yaw 让角色 +Z（头）指向枕头所在的 −x 端（CabinProps 枕头在 bx − 0.75）。
   yaw 约定与 CrewAgent.heading 相同：atan2(dx, dz)，0 = +z；three 里 group.rotation.y = yaw 时角色 +Z 指向该方向。
   ============================================================ */
import { CREW_ANIM } from '../../crew.config';
import { CABINS, FURNITURE, ROOMS, furn, type AnchorKind, type FurnDef, type RoomId, type Vec3 } from '../../ship.config';

export interface AnchorPose {
  kind: AnchorKind;
  /** 锚点本身（世界，y = 地板）：判断「已到达」 */
  at: Vec3;
  /** 根位置（世界，y = 地板；坐 / 卧时再加 rootOffsetY） */
  pos: Vec3;
  yaw: number;
  /** 坐 / 卧：贴合面离地高度 */
  surfaceH?: number;
  lie?: boolean;
  /** 坐 / 卧所用家具 id */
  furn?: string;
}

const HALF_PI = Math.PI / 2;

/** seat 锚点 → 座具与朝向；keepX：长凳上按锚点 x 落座（z 取长凳中心） */
export const SEAT_POSES: Record<string, { furn: string; yaw: number; keepX?: boolean }> = {
  // 餐厅长凳在长桌 +z 侧，面朝长桌（−z）
  'mess/mess_seat_1': { furn: 'bench', yaw: Math.PI, keepX: true },
  'mess/mess_seat_2': { furn: 'bench', yaw: Math.PI, keepX: true },
  'mess/mess_seat_3': { furn: 'bench', yaw: Math.PI, keepX: true },
  // 生态中庭长凳：背靠种植架一侧，面朝廊道（+z）
  'hydro/hydro_bench': { furn: 'bench', yaw: 0, keepX: true },
  // 心理疏导室两把扶手椅隔着茶几相对（LivingProps.CounselProps：1 号面向 +x，2 号面向 −x）
  'counsel/counsel_chair_1': { furn: 'armchair_1', yaw: HALF_PI },
  'counsel/counsel_chair_2': { furn: 'armchair_2', yaw: -HALF_PI },
  // 舰桥两个驾驶席面向 +x 座舱（CommandProps.PilotSeat）
  'bridge/bridge_helm': { furn: 'helm_seat', yaw: HALF_PI },
  'bridge/bridge_nav': { furn: 'nav_seat', yaw: HALF_PI },
  // 导航室星图台凳：面向左舷侧（−x）墙上的 CRT
  'nav/nav_chart': { furn: 'chart_stool', yaw: -HALF_PI },
  // 居住舱书桌凳：面向书桌
  ...Object.fromEntries(
    CABINS.map((c) => {
      const desk = furn(c.id, 'desk');
      const stool = furn(c.id, 'stool');
      return [`${c.id}/cabin_${c.short}_desk`, { furn: 'stool', yaw: Math.sign(desk.pos[0] - stool.pos[0]) * HALF_PI }];
    }),
  ),
};

/** 站位朝向例外：看的是墙上的物件而不是落地家具 */
export const STAND_YAW: Record<string, number> = {
  // 誓约墙在餐厅后墙
  'mess/mess_oath': Math.PI,
  // 气闸门在后勤库后墙
  'logistics/logistics_airlock': Math.PI,
};

/** 从 a 看向 b 的 yaw（xz 平面） */
export function yawToward(a: Vec3, b: Vec3): number {
  return Math.atan2(b[0] - a[0], b[2] - a[2]);
}

/** 坐 / 卧时根骨离地偏移：surfaceH − authoredH · scale（动画按 1.75 m 基准在 authoredH 处贴合） */
export function rootOffsetY(surfaceH: number, authoredH: number, scale: number): number {
  return surfaceH - authoredH * scale;
}

function nearestFurniture(room: RoomId, p: Vec3): FurnDef | null {
  let best: FurnDef | null = null;
  let bd = Infinity;
  for (const f of FURNITURE[room] ?? []) {
    const d = Math.hypot(f.pos[0] - p[0], f.pos[2] - p[2]);
    if (d < bd) {
      bd = d;
      best = f;
    }
  }
  return best;
}

const cache = new Map<string, AnchorPose>();

/** 锚点姿态（按 room/anchor 缓存）；未知锚点抛错 */
export function anchorPose(room: RoomId, anchorId: string): AnchorPose {
  const key = `${room}/${anchorId}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const a = ROOMS[room].anchors.find((x) => x.id === anchorId);
  if (!a) throw new Error(`未知锚点 ${key}`);
  const at: Vec3 = [...a.pos];
  let pose: AnchorPose;
  switch (a.kind) {
    case 'seat': {
      const sp = SEAT_POSES[key];
      if (!sp) throw new Error(`seat 锚点 ${key} 没有 SEAT_POSES`);
      const f = furn(room, sp.furn);
      pose = { kind: 'seat', at, pos: [sp.keepX ? at[0] : f.pos[0], at[1], f.pos[2]], yaw: sp.yaw, surfaceH: f.seatH ?? f.size[1], furn: f.id };
      break;
    }
    case 'bed': {
      const f = furn(room, 'bed');
      pose = { kind: 'bed', at, pos: [f.pos[0], at[1], f.pos[2]], yaw: -HALF_PI, surfaceH: CREW_ANIM.bedSurfaceH, lie: true, furn: f.id };
      break;
    }
    default: {
      const f = nearestFurniture(room, at);
      const yaw = STAND_YAW[key] ?? (f ? yawToward(at, f.pos) : 0);
      pose = { kind: a.kind, at, pos: at, yaw };
    }
  }
  cache.set(key, pose);
  return pose;
}
