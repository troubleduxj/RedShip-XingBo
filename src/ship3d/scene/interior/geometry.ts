/* ============================================================
   舱内程序化几何（THREE，按 key 全局缓存，不要 dispose）：
   - shellGeometry：截面沿 x 放样的贴船壳内衬（左舷后墙 + 天花 / 地角收进；前脸敞开或封闭），
     面板 uv 按 x / 截面弧长铺（INTERIOR.panelTile），平面法线（面板拼接感）
   - bulkheadGeometry：舱室端面截面形状的 ExtrudeGeometry（厚 bulkheadHalf）
   - slabGeometry：楼板（俯视轮廓 + 开洞，挤出 SLAB_T，顶面 = 本层地板）
   内衬与横隔墙的顶面压低 CEIL_INSET：两者顶面原本与上一层楼板底面同在 roomCeilY，
   廊道跟随镜头几乎平视这一平面，两层贴面逐帧抢深度，天花上出现来回闪的黑色楔形。
   楼板不透明、底面完全盖住这 3 mm 缝，画面上看不出差别。
   ============================================================ */
import * as THREE from 'three';
import { INTERIOR, SLAB_T, type Range, type Vec2 } from '../../ship.config';
import { sectionAt, sectionPath, sectionYs, shellStations, type BulkheadDef, type ShellSpec, type SlabDef } from './layout';

/** 内衬 / 横隔墙顶面比 roomCeilY 低这么多（m），避免与上层楼板底面共面（见文件头） */
export const CEIL_INSET = 0.003;

/** 截面的 y 范围收进 CEIL_INSET（只用于生成几何；布局、遮罩、相机仍用原 ShellSpec） */
function insetTop(s: ShellSpec): ShellSpec {
  return { ...s, y: [s.y[0], s.y[1] - CEIL_INSET] };
}

const cache = new Map<string, THREE.BufferGeometry>();
function cached(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = cache.get(key);
  if (!g) {
    g = make();
    cache.set(key, g);
  }
  return g;
}

/**
 * 去掉零面积三角形并重算法线（非索引）。挤出 / 放样在共线点、收尖处会产生退化三角形，
 * computeVertexNormals 给它们零法线 → 光照着色器 normalize(0) 得 NaN，Bloom 的 mipmap 模糊把 NaN 扩散到整屏（全黑）。
 */
export function sanitizeGeometry(src: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = src.index ? src.toNonIndexed() : src;
  const pos = g.getAttribute('position');
  const uv = g.getAttribute('uv');
  const keep: number[] = [];
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let t = 0; t + 2 < pos.count; t += 3) {
    a.fromBufferAttribute(pos, t);
    b.fromBufferAttribute(pos, t + 1);
    c.fromBufferAttribute(pos, t + 2);
    if (c.sub(b).cross(a.sub(b)).lengthSq() > 1e-12) keep.push(t);
  }
  const P = new Float32Array(keep.length * 9);
  const U = new Float32Array(keep.length * 6);
  keep.forEach((t, i) => {
    for (let k = 0; k < 3; k++) {
      P.set([pos.getX(t + k), pos.getY(t + k), pos.getZ(t + k)], i * 9 + k * 3);
      if (uv) U.set([uv.getX(t + k), uv.getY(t + k)], i * 6 + k * 2);
    }
  });
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(P, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(U, 2));
  out.computeVertexNormals();
  out.computeBoundingSphere();
  if (g !== src) g.dispose();
  src.dispose();
  return out;
}

function specKey(s: ShellSpec): string {
  return `${s.x.join(',')}|${s.z.join(',')}|${s.y.join(',')}|${s.hull}`;
}

/** Rectangular opening in the back wall (world x / y), used for the cabin spare-door niche. */
export interface ShellOpening {
  x: Range;
  y: Range;
}

function mergeStations(vals: number[], extra: number[], lo: number, hi: number): number[] {
  const out = [...vals];
  for (const v of extra) {
    if (v > lo + 1e-4 && v < hi - 1e-4 && !out.some((u) => Math.abs(u - v) < 1e-4)) out.push(v);
  }
  out.sort((a, b) => a - b);
  return out;
}

function openingsKey(openings: ShellOpening[]): string {
  return openings.map((o) => `${o.x.join(',')}:${o.y.join(',')}`).join(';');
}

function inOpening(o: ShellOpening, x0: number, x1: number, y0: number, y1: number): boolean {
  return x0 >= o.x[0] - 1e-6 && x1 <= o.x[1] + 1e-6 && y0 >= o.y[0] - 1e-6 && y1 <= o.y[1] + 1e-6;
}

/**
 * 内衬：各站位截面路径（左舷 ↑ → 天花 → 右舷 ↓）之间连四边形。
 * open = true 时跳过前脸（右舷两站位都贴在 z = s.z[1] 上的段），只留后墙、天花与随船壳收进的倒角。
 * openings：后墙（左舷上升段）上的矩形门洞，站位会对齐洞口再跳过洞内四边形。
 */
export function shellGeometry(spec: ShellSpec, open = true, openings: ShellOpening[] = []): THREE.BufferGeometry {
  const s = insetTop(spec);
  return cached(`shell|${specKey(s)}|${open}|${openingsKey(openings)}`, () => {
    const xs = mergeStations(shellStations(s.x), openings.flatMap((o) => o.x), s.x[0], s.x[1]);
    const ys = mergeStations(sectionYs(s.y), openings.flatMap((o) => o.y), s.y[0], s.y[1]);
    const n = ys.length;
    const paths = xs.map((x) => sectionPath(sectionAt(s, x, ys)));
    const arcs = paths.map((p) => {
      const out = [0];
      for (let k = 1; k < p.length; k++) out.push(out[k - 1] + Math.hypot(p[k][0] - p[k - 1][0], p[k][1] - p[k - 1][1]));
      return out;
    });
    const { u: tu, v: tv } = INTERIOR.panelTile;
    const pos: number[] = [];
    const uv: number[] = [];
    const front = s.z[1] - 1e-4;
    for (let i = 0; i < xs.length - 1; i++) {
      const A = paths[i];
      const Bp = paths[i + 1];
      for (let k = 0; k < 2 * n - 1; k++) {
        if (open && k >= n && A[k][0] >= front && A[k + 1][0] >= front && Bp[k][0] >= front && Bp[k + 1][0] >= front) continue;
        // Back wall (left-side rising segments): skip cells that sit fully inside a spare-door opening.
        if (k < n - 1 && openings.some((o) => inOpening(o, xs[i], xs[i + 1], ys[k], ys[k + 1]))) continue;
        const v = (ii: number, kk: number) => {
          const p = paths[ii][kk];
          pos.push(xs[ii], p[1], p[0]);
          uv.push(xs[ii] / tu, arcs[ii][kk] / tv);
        };
        // (i,k) → (i+1,k) → (i+1,k+1)；(i,k) → (i+1,k+1) → (i,k+1)：法线 = x × 路径切向，朝舱内
        v(i, k);
        v(i + 1, k);
        v(i + 1, k + 1);
        v(i, k);
        v(i + 1, k + 1);
        v(i, k + 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    return sanitizeGeometry(g);
  });
}

/** 去掉相邻重复点 */
function dedupe(pts: Vec2[]): Vec2[] {
  const out: Vec2[] = [];
  for (const p of pts) {
    const q = out[out.length - 1];
    if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-4) out.push(p);
  }
  if (out.length > 1 && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) < 1e-4) out.pop();
  return out;
}

function area(pts: Vec2[]): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return Math.abs(a) / 2;
}

/** 面板 uv：米 → 贴图张数 */
function panelUv(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / INTERIOR.panelTile.u, uv.getY(i) / INTERIOR.panelTile.v);
  uv.needsUpdate = true;
  return g;
}

/** Rectangular hole in a bulkhead, in world (z, y). Not a port-liner ShellOpening. */
export interface BulkheadHole {
  z: Range;
  y: Range;
}

function bulkheadHolesKey(holes: BulkheadHole[]): string {
  return holes.map((h) => `${h.z.join(',')}:${h.y.join(',')}`).join(';');
}

/** 横隔墙：端面 x 处的截面形状，向舱内挤出 bulkheadHalf；截面太小（船尾 / 船首收尖）时返回 null。
 *  Optional rectangular holes are in world (z, y) and are part of the cache key. */
export function bulkheadGeometry(b: BulkheadDef, holes: BulkheadHole[] = []): THREE.BufferGeometry | null {
  const shell = insetTop(b.shell);
  const key = `bulk|${specKey(shell)}|${b.x}|${b.dir}|${bulkheadHolesKey(holes)}`;
  if (cache.has(key)) return cache.get(key)!;
  const rows = sectionAt(shell, b.x, sectionYs(shell.y));
  const pts = dedupe(sectionPath(rows));
  if (pts.length < 3 || area(pts) < 0.05) return null;
  // 形状平面 (sx, sy) = (−z, y)；rotateY(π/2) 后局部 z（挤出方向）→ 世界 x，−sx → 世界 z
  const shape = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(-z, y)));
  for (const h of holes) {
    // World z[z0,z1], y[y0,y1] → shape (-z, y). Winding opposite the outer path.
    const path = new THREE.Path();
    const sx0 = -h.z[0];
    const sx1 = -h.z[1];
    path.moveTo(sx0, h.y[0]);
    path.lineTo(sx0, h.y[1]);
    path.lineTo(sx1, h.y[1]);
    path.lineTo(sx1, h.y[0]);
    path.closePath();
    shape.holes.push(path);
  }
  const t = INTERIOR.bulkheadHalf;
  const g = new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false });
  g.rotateY(Math.PI / 2);
  g.translate(b.dir > 0 ? b.x : b.x - t, 0, 0);
  const out = sanitizeGeometry(panelUv(g));
  cache.set(key, out);
  return out;
}

/** 楼板：俯视轮廓 (x, z) + 开洞，挤出 SLAB_T，顶面在 def.y */
export function slabGeometry(def: SlabDef): THREE.BufferGeometry | null {
  const key = `slab|${def.id}`;
  if (cache.has(key)) return cache.get(key)!;
  const outline = dedupe(def.outline);
  if (outline.length < 3) return null;
  // 形状平面 (sx, sy) = (x, −z)；rotateX(−π/2) 后挤出方向 → 世界 +y
  const shape = new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, -z)));
  for (const h of def.holes) shape.holes.push(new THREE.Path(h.map(([x, z]) => new THREE.Vector2(x, -z))));
  const g = new THREE.ExtrudeGeometry(shape, { depth: SLAB_T, bevelEnabled: false });
  g.rotateX(-Math.PI / 2);
  g.translate(0, def.y - SLAB_T, 0);
  const out = sanitizeGeometry(g);
  cache.set(key, out);
  return out;
}
