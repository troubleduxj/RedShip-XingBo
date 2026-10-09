/* sectionSlice：平面切线与描边条几何 */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { edgeRibbon, sliceTriangles, type Segments } from '../scene/hull/sectionSlice';

function segs(s: Segments): [THREE.Vector3, THREE.Vector3][] {
  const out: [THREE.Vector3, THREE.Vector3][] = [];
  for (let i = 0; i < s.length; i += 6) out.push([new THREE.Vector3().fromArray(s, i), new THREE.Vector3().fromArray(s, i + 3)]);
  return out;
}

function totalLength(s: Segments): number {
  return segs(s).reduce((a, [p, q]) => a + p.distanceTo(q), 0);
}

/** 每个端点恰好被 2 条线段共用 → 闭合 */
function isClosed(s: Segments): boolean {
  // 整数键：避免 −0.0000 与 0.0000（圆柱接缝处）被当成不同端点
  const key = (v: THREE.Vector3) => `${Math.round(v.x * 1e4)},${Math.round(v.y * 1e4)},${Math.round(v.z * 1e4)}`;
  const deg = new Map<string, number>();
  for (const [p, q] of segs(s)) for (const v of [p, q]) deg.set(key(v), (deg.get(key(v)) ?? 0) + 1);
  return [...deg.values()].every((d) => d === 2);
}

function slice(g: THREE.BufferGeometry, plane: THREE.Plane, keep?: (p: THREE.Vector3) => boolean) {
  return sliceTriangles(g.getAttribute('position').array, plane, keep, g.index?.array);
}

describe('sliceTriangles', () => {
  const cube = new THREE.BoxGeometry(1, 1, 1);
  const zPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);

  it('单位立方体被 z = 0 切出闭合正方形：8 段、周长 4、全部在切面与侧面上', () => {
    const s = slice(cube, zPlane);
    expect(s.length / 6).toBe(8);
    expect(totalLength(s)).toBeCloseTo(4, 6);
    expect(isClosed(s)).toBe(true);
    for (const [p, q] of segs(s)) {
      for (const v of [p, q]) {
        expect(v.z).toBeCloseTo(0, 6);
        expect(Math.max(Math.abs(v.x), Math.abs(v.y))).toBeCloseTo(0.5, 6);
      }
    }
  });

  it('平面偏移：z = 0.3 处的交线也在 z = 0.3', () => {
    const s = slice(cube, new THREE.Plane(new THREE.Vector3(0, 0, 1), -0.3));
    expect(s.length / 6).toBe(8);
    for (const [p] of segs(s)) expect(p.z).toBeCloseTo(0.3, 6);
  });

  it('keep 过滤：只保留 x > 0 的一半（长度 2）', () => {
    const s = slice(cube, zPlane, (p) => p.x > 0);
    expect(totalLength(s)).toBeCloseTo(2, 6);
    for (const [p, q] of segs(s)) expect((p.x + q.x) / 2).toBeGreaterThan(0);
  });

  it('不相交的平面没有线段；非索引几何与索引几何结果一致', () => {
    expect(slice(cube, new THREE.Plane(new THREE.Vector3(0, 0, 1), -2))).toEqual([]);
    const flat = cube.toNonIndexed();
    expect(totalLength(sliceTriangles(flat.getAttribute('position').array, zPlane))).toBeCloseTo(4, 6);
  });

  it('开口圆柱被 y = 0 切出闭合圆：64 段，半径在 [cos(π/32), 1]', () => {
    const cyl = new THREE.CylinderGeometry(1, 1, 2, 32, 1, true);
    const s = slice(cyl, new THREE.Plane(new THREE.Vector3(0, 1, 0), 0));
    expect(s.length / 6).toBe(64);
    expect(isClosed(s)).toBe(true);
    for (const [p] of segs(s)) {
      expect(p.y).toBeCloseTo(0, 6);
      const r = Math.hypot(p.x, p.z);
      expect(r).toBeGreaterThanOrEqual(Math.cos(Math.PI / 32) - 1e-6);
      expect(r).toBeLessThanOrEqual(1 + 1e-6);
    }
    expect(totalLength(s)).toBeGreaterThan(2 * Math.PI * Math.cos(Math.PI / 32));
  });
});

describe('edgeRibbon', () => {
  it('每段 18 个顶点；顶面在切面内、宽度 = width，向 −normal 厚 depth', () => {
    const s: Segments = [0, 0, 4.6, 2, 0, 4.6, 2, 0, 4.6, 2, 1, 4.6];
    const g = edgeRibbon(s, 0.12, 0.2, new THREE.Vector3(0, 0, 1));
    const pos = g.getAttribute('position');
    expect(pos.count).toBe(36);
    expect(g.getAttribute('aEdge').count).toBe(36);
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      minZ = Math.min(minZ, pos.getZ(i));
      maxZ = Math.max(maxZ, pos.getZ(i));
    }
    expect(maxZ).toBeCloseTo(4.6, 6);
    expect(minZ).toBeCloseTo(4.4, 6);
    // 第一段沿 x：顶面 y 跨度 = width
    const ys: number[] = [];
    for (let i = 0; i < 6; i++) ys.push(pos.getY(i));
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(0.12, 6);
  });

  it('空线段 → 空几何', () => {
    expect(edgeRibbon([], 0.12, 0.2, new THREE.Vector3(0, 0, 1)).getAttribute('position').count).toBe(0);
  });
});
