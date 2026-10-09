/* ============================================================
   剖面切口描边（纯函数，可在 node 中单测）
   - sliceTriangles：三角形与平面求交 → 线段（顶点在平面正侧 d ≥ 0 视为正），keep 按线段中点过滤
   - edgeRibbon：每条线段生成在切面内宽 width、沿 −normal 厚 depth 的实心描边条
     （切面顶面 + 两条长侧面；属性 aEdge ∈ [−1, 1] 为横向位置，供着色器画中线）
   normal 指向被裁掉的一侧（z 切面为 +z）。
   ============================================================ */
import * as THREE from 'three';

/** 线段数组：[ax, ay, az, bx, by, bz, …] */
export type Segments = number[];

/**
 * positions：三角形顶点（非索引时每 9 个数一个三角形）；给 index 时按索引取顶点。
 * 返回与平面的交线段（只保留 keep(中点) 为 true 的）。
 */
export function sliceTriangles(
  positions: ArrayLike<number>,
  plane: THREE.Plane,
  keep: (p: THREE.Vector3) => boolean = () => true,
  index?: ArrayLike<number> | null,
): Segments {
  const out: Segments = [];
  const n = plane.normal;
  const c = plane.constant;
  const tc = index ? index.length / 3 : positions.length / 9;
  const P = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const d = [0, 0, 0];
  const hits: THREE.Vector3[] = [new THREE.Vector3(), new THREE.Vector3()];
  const mid = new THREE.Vector3();
  for (let t = 0; t < tc; t++) {
    for (let k = 0; k < 3; k++) {
      const vi = index ? index[t * 3 + k] : t * 3 + k;
      P[k].set(positions[vi * 3], positions[vi * 3 + 1], positions[vi * 3 + 2]);
      d[k] = n.x * P[k].x + n.y * P[k].y + n.z * P[k].z + c;
    }
    const pos0 = d[0] >= 0;
    const pos1 = d[1] >= 0;
    const pos2 = d[2] >= 0;
    if (pos0 === pos1 && pos1 === pos2) continue;
    let h = 0;
    for (let k = 0; k < 3 && h < 2; k++) {
      const a = k;
      const b = (k + 1) % 3;
      if (d[a] >= 0 === d[b] >= 0) continue;
      const s = d[a] / (d[a] - d[b]);
      hits[h++].copy(P[a]).lerp(P[b], s);
    }
    if (h < 2) continue;
    mid.copy(hits[0]).add(hits[1]).multiplyScalar(0.5);
    if (!keep(mid)) continue;
    out.push(hits[0].x, hits[0].y, hits[0].z, hits[1].x, hits[1].y, hits[1].z);
  }
  return out;
}

/** 线段 → 描边条几何（position / normal / aEdge） */
export function edgeRibbon(segments: Segments, width: number, depth: number, normal: THREE.Vector3): THREE.BufferGeometry {
  const sc = Math.floor(segments.length / 6);
  const pos = new Float32Array(sc * 18 * 3);
  const nor = new Float32Array(sc * 18 * 3);
  const edge = new Float32Array(sc * 18);
  const nrm = normal.clone().normalize();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const side = new THREE.Vector3();
  const down = nrm.clone().multiplyScalar(-depth);
  let v = 0;
  const push = (p: THREE.Vector3, n: THREE.Vector3, e: number) => {
    pos.set([p.x, p.y, p.z], v * 3);
    nor.set([n.x, n.y, n.z], v * 3);
    edge[v] = e;
    v++;
  };
  const quad = (p0: THREE.Vector3, p1: THREE.Vector3, p2: THREE.Vector3, p3: THREE.Vector3, n: THREE.Vector3, e: [number, number, number, number]) => {
    push(p0, n, e[0]);
    push(p1, n, e[1]);
    push(p2, n, e[2]);
    push(p0, n, e[0]);
    push(p2, n, e[2]);
    push(p3, n, e[3]);
  };
  const c = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const lo = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const negSide = new THREE.Vector3();
  for (let s = 0; s < sc; s++) {
    a.fromArray(segments, s * 6);
    b.fromArray(segments, s * 6 + 3);
    dir.subVectors(b, a);
    if (dir.lengthSq() < 1e-12) {
      // 退化线段：保留占位（零面积三角形），顶点数固定
      for (let k = 0; k < 18; k++) push(a, nrm, 0);
      continue;
    }
    dir.normalize();
    side.crossVectors(nrm, dir).normalize().multiplyScalar(width / 2);
    // 顶面（切面内）：a−side, b−side, b+side, a+side
    c[0].subVectors(a, side);
    c[1].subVectors(b, side);
    c[2].addVectors(b, side);
    c[3].addVectors(a, side);
    for (let k = 0; k < 4; k++) lo[k].addVectors(c[k], down);
    quad(c[0], c[1], c[2], c[3], nrm, [-1, -1, 1, 1]);
    const sideN = side.clone().normalize();
    negSide.copy(sideN).negate();
    // +side 侧面
    quad(c[3], c[2], lo[2], lo[3], sideN, [1, 1, 1, 1]);
    // −side 侧面
    quad(c[1], c[0], lo[0], lo[1], negSide, [-1, -1, -1, -1]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('aEdge', new THREE.BufferAttribute(edge, 1));
  g.computeBoundingSphere();
  return g;
}
