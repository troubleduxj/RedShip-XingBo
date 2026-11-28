/* 贴面闪烁回归：横隔墙 / 内衬的顶面不能与上层楼板底面共面；前脸端头包边不能与横隔墙端面共面。
   两者在 24 位深度下会逐帧抢深度（廊道跟随镜头几乎平视天花，表现为黑色楔形来回闪）。 */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { INTERIOR, ROOM_FRONT_Z, ROOMS, ROOM_IDS, SLAB_T, deckFloorY } from '../ship.config';
import { CEIL_INSET, bulkheadGeometry, shellGeometry } from '../scene/interior/geometry';
import { bulkheads, frontCaps, shellOfRoom } from '../scene/interior/layout';

function maxY(g: THREE.BufferGeometry | null): number {
  if (!g) return -Infinity;
  g.computeBoundingBox();
  return g.boundingBox!.max.y;
}

/** 所有楼板底面高度 */
const SLAB_BOTTOMS = (['A', 'B', 'C'] as const).map((d) => deckFloorY(d) - SLAB_T);

describe('贴面闪烁', () => {
  it('CEIL_INSET 在 1–10 mm 之间（够 24 位深度分开，又看不出缝）', () => {
    expect(CEIL_INSET).toBeGreaterThan(0.001);
    expect(CEIL_INSET).toBeLessThan(0.01);
  });

  it('横隔墙顶面低于上层楼板底面至少 1 mm', () => {
    for (const b of bulkheads()) {
      const top = maxY(bulkheadGeometry(b));
      if (top === -Infinity) continue;
      for (const y of SLAB_BOTTOMS) {
        if (Math.abs(top - y) < 0.01) expect(y - top, `${b.room} x ${b.x}`).toBeGreaterThan(0.001);
      }
    }
  });

  it('内衬顶面低于上层楼板底面至少 1 mm', () => {
    for (const id of ROOM_IDS) {
      const top = maxY(shellGeometry(shellOfRoom(ROOMS[id])));
      for (const y of SLAB_BOTTOMS) {
        if (Math.abs(top - y) < 0.01) expect(y - top, id).toBeGreaterThan(0.001);
      }
    }
  });

  it('前脸端头包边前面比横隔墙端面（z 4.9）往廊道多出 proud', () => {
    for (const c of frontCaps()) expect(c.max[2] - ROOM_FRONT_Z, c.id).toBeCloseTo(INTERIOR.cap.proud, 9);
  });
});
