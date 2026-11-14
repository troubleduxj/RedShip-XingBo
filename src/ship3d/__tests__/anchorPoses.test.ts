import { describe, expect, it } from 'vitest';
import { FURNITURE, ROOMS, ROOM_IDS, type FurnDef, type RoomId } from '../ship.config';
import { SEAT_POSES, anchorPose, rootOffsetY } from '../scene/crew/anchorPoses';
import { CREW_RIG } from '../scene/crew/crewRig.gen';

/**
 * 座具几何顶面（道具组件里实际画出来的高度，与 FURNITURE.seatH 分开写，防止两边一起改错）：
 * 长凳 / 凳子 = size[1]（LivingProps 长凳顶、parts.Stool 座面顶）；扶手椅坐垫 0.3 + 0.45/2（CounselProps）；
 * 驾驶席座面 0.45 + 0.12/2（CommandProps.PilotSeat）
 */
const GEOM_TOP: Record<string, number> = { armchair_1: 0.525, armchair_2: 0.525, helm_seat: 0.51, nav_seat: 0.51, seat_1: 0.48, seat_2: 0.48 };
/** 床垫顶（CabinProps：0.47 + 0.14/2）与毯子顶（0.555 + 0.04/2） */
const BED_TOP: [number, number] = [0.54, 0.575];

function rectDist(f: FurnDef, x: number, z: number): number {
  const dx = Math.max(0, Math.abs(x - f.pos[0]) - f.size[0] / 2);
  const dz = Math.max(0, Math.abs(z - f.pos[2]) - f.size[2] / 2);
  return Math.hypot(dx, dz);
}

const ANCHORS = ROOM_IDS.flatMap((r) => ROOMS[r].anchors.map((a) => ({ room: r as RoomId, a })));
const SCALES = Object.values(CREW_RIG.height).map((h) => h / CREW_RIG.baseHeight);

describe('anchorPoses', () => {
  it('每个锚点都有姿态，类型一致、数值有限', () => {
    expect(ANCHORS.length).toBeGreaterThan(30);
    for (const { room, a } of ANCHORS) {
      const p = anchorPose(room, a.id);
      expect(p.kind, `${room}/${a.id}`).toBe(a.kind);
      expect(Number.isFinite(p.yaw)).toBe(true);
      expect(p.at).toEqual(a.pos);
      expect(p.pos[1]).toBe(a.pos[1]);
    }
  });

  it('seat：0.4 m 内有座具；座面高度与家具几何顶面误差 ≤ 0.03；SEAT_POSES 覆盖全部 seat 锚点', () => {
    const seats = ANCHORS.filter((x) => x.a.kind === 'seat');
    expect(seats.length).toBe(Object.keys(SEAT_POSES).length);
    for (const { room, a } of seats) {
      const p = anchorPose(room, a.id);
      const f = FURNITURE[room]!.find((x) => x.id === p.furn)!;
      expect(f, `${room}/${a.id}`).toBeDefined();
      expect(f.seatH, `${room}/${p.furn} 未登记 seatH`).toBeDefined();
      expect(rectDist(f, a.pos[0], a.pos[2]), `${room}/${a.id} 离座具`).toBeLessThanOrEqual(0.4);
      const top = GEOM_TOP[f.id] ?? f.size[1];
      expect(Math.abs(p.surfaceH! - top), `${room}/${a.id} 座面`).toBeLessThanOrEqual(0.03);
      // 根放在座面范围内
      expect(rectDist(f, p.pos[0], p.pos[2])).toBe(0);
    }
  });

  it('bed：头脚两端（按最高的人缩放）都在床面内，居住舱枕头朝 −z；床面高度对得上床垫 / 毯子', () => {
    const beds = ANCHORS.filter((x) => x.a.kind === 'bed');
    expect(beds.length).toBe(6);
    const s = Math.max(...SCALES);
    for (const { room, a } of beds) {
      const p = anchorPose(room, a.id);
      const f = FURNITURE[room]!.find((x) => x.id === 'bed')!;
      expect(p.lie).toBe(true);
      const dir = [Math.sin(p.yaw), Math.cos(p.yaw)];
      for (const d of [CREW_RIG.pose.sleep.headTop[2], CREW_RIG.pose.sleep.footZ]) {
        const x = p.pos[0] + dir[0] * d * s;
        const z = p.pos[2] + dir[1] * d * s;
        expect(rectDist(f, x, z), `${room} ${d}`).toBe(0);
      }
      expect(p.pos[2] + dir[1] * CREW_RIG.pose.sleep.headZ).toBeLessThan(f.pos[2]);
      expect(p.surfaceH!).toBeGreaterThanOrEqual(BED_TOP[0] - 0.03);
      expect(p.surfaceH!).toBeLessThanOrEqual(BED_TOP[1] + 0.03);
    }
  });

  it('console：朝向 · 指向最近家具的单位向量 > 0.7', () => {
    const consoles = ANCHORS.filter((x) => x.a.kind === 'console');
    expect(consoles.length).toBeGreaterThan(5);
    for (const { room, a } of consoles) {
      const p = anchorPose(room, a.id);
      const f = [...FURNITURE[room]!].sort((u, v) => Math.hypot(u.pos[0] - a.pos[0], u.pos[2] - a.pos[2]) - Math.hypot(v.pos[0] - a.pos[0], v.pos[2] - a.pos[2]))[0];
      const vx = f.pos[0] - a.pos[0];
      const vz = f.pos[2] - a.pos[2];
      const n = Math.hypot(vx, vz);
      expect((Math.sin(p.yaw) * vx + Math.cos(p.yaw) * vz) / n, `${room}/${a.id}`).toBeGreaterThan(0.7);
    }
  });

  it('seat 朝向：餐厅长凳朝 −z（长桌），扶手椅相对，驾驶席朝 +x', () => {
    expect(Math.cos(anchorPose('mess', 'mess_seat_2').yaw)).toBeCloseTo(-1);
    expect(Math.sin(anchorPose('medbay', 'counsel_chair_1').yaw)).toBeCloseTo(1);
    expect(Math.sin(anchorPose('medbay', 'counsel_chair_2').yaw)).toBeCloseTo(-1);
    expect(Math.sin(anchorPose('bridge', 'bridge_helm').yaw)).toBeCloseTo(1);
  });

  it('rootOffsetY 算例', () => {
    expect(rootOffsetY(0.45, 0.45, 1)).toBeCloseTo(0);
    expect(rootOffsetY(0.5, 0.45, 1.6 / 1.75)).toBeCloseTo(0.5 - 0.45 * (1.6 / 1.75), 9);
    expect(rootOffsetY(0.56, 0.56, 1.85 / 1.75)).toBeCloseTo(0.56 - 0.56 * (1.85 / 1.75), 9);
  });

  it('未知锚点抛错', () => {
    expect(() => anchorPose('mess', 'nope')).toThrow();
  });
});
