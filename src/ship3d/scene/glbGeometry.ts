/* ============================================================
   glb 几何烘焙工具（纯函数，不依赖 WebGL）
   从 hull/glbProcess.ts 里抽出来共用：内装的 GLB 道具也要按材质合并降 draw call。
   - copyAttr：把任意 attribute 拷成紧凑 Float32Array（兼容 InterleavedBufferAttribute）
   - worldGeometry：世界空间、带索引、只保留 position / normal / uv 的副本；
     缺 normal 时重算，负行列式翻绕组
   ============================================================ */
import * as THREE from 'three';

type AnyAttr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;

export function copyAttr(a: AnyAttr | undefined, count: number, size: number): Float32Array {
  const out = new Float32Array(count * size);
  if (!a) return out;
  if (a instanceof THREE.BufferAttribute && a.array instanceof Float32Array && !a.normalized && a.itemSize === size) {
    out.set(a.array.subarray(0, count * size));
    return out;
  }
  const n = Math.min(size, a.itemSize);
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < n; k++) out[i * size + k] = a.getComponent(i, k);
  }
  return out;
}

/** 世界空间、带索引、只含 position / normal / uv 的副本 */
export function worldGeometry(src: THREE.BufferGeometry, matrix: THREE.Matrix4): THREE.BufferGeometry {
  const pos = src.getAttribute('position');
  const count = pos.count;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(copyAttr(pos, count, 3), 3));
  const normal = src.getAttribute('normal');
  if (normal) g.setAttribute('normal', new THREE.BufferAttribute(copyAttr(normal, count, 3), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(copyAttr(src.getAttribute('uv'), count, 2), 2));
  const idx = new Uint32Array(src.index ? src.index.count : count);
  if (src.index) for (let i = 0; i < idx.length; i++) idx[i] = src.index.getX(i);
  else for (let i = 0; i < idx.length; i++) idx[i] = i;
  if (matrix.determinant() < 0) {
    for (let t = 0; t + 2 < idx.length; t += 3) {
      const tmp = idx[t + 1];
      idx[t + 1] = idx[t + 2];
      idx[t + 2] = tmp;
    }
  }
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.applyMatrix4(matrix);
  if (!normal) g.computeVertexNormals();
  return g;
}
