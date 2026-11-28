/* ============================================================
   静态几何合批（纯函数，不依赖 React / WebGL，可在 node 中单测）
   遍历 root 子树，把静态 Mesh 按「批次键」分组，每组合成一个 Mesh：
   - MeshStandardMaterial（不透明、无 map、未启用 vertexColors）：
     键 = std|metalness|roughness|emissive|emissiveIntensity|toneMapped|side|flatShading，
     底色烘进 color 顶点属性，材质克隆一份 vertexColors=true、color=白（按键全局缓存）。
     注意：原材质不再参与渲染，逐帧改原材质（ref 动画）的 mesh 不能进合批。
   - 其它材质（ShaderMaterial / MeshBasic / 带贴图）：按 material.uuid 分组，原材质直接复用。
   - 排除：InstancedMesh / SkinnedMesh / Points / Line、透明材质、多材质、带子节点的 mesh、
     不可见节点（含其子树）、userData.noBatch（含其子树）、嵌套的 userData.staticBatchRoot 子树。
   - 只有 1 个成员的组不合并（原样保留，避免无收益地克隆材质）。
   几何：转非索引 → 只保留 position / normal / uv（缺 uv 补 0）+ color →
   applyMatrix4(inverse(root.matrixWorld) × mesh.matrixWorld)（镜像矩阵翻转绕序）→ mergeGeometries。
   本函数不改动原 mesh 的可见性，也不把结果挂到 root 上（由 StaticBatch 负责）。
   opts.layer：合并 mesh 的渲染层（舱内 structure 根 0 / detail 根 2），原 mesh 的层不动。
   ============================================================ */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { wallFinish } from '../interior/surfaceFinish';

export interface BatchResult {
  /** 合并后的新 Mesh（矩阵为单位阵，应作为 root 的直接子节点） */
  meshes: THREE.Mesh[];
  /** 已被合并、应隐藏的原 Mesh */
  hidden: THREE.Mesh[];
}

interface Group {
  material: THREE.Material;
  /** std 路径：要烘进顶点色的底色；uuid 路径为 null */
  std: boolean;
  /** uuid 路径且原材质启用了 vertexColors：保留原 color 属性 */
  keepColor: boolean;
  items: THREE.Mesh[];
}

/** 合批克隆材质缓存（全局共享，不随 batch 卸载而 dispose） */
const stdCache = new Map<string, THREE.MeshStandardMaterial>();

export function stdBatchKey(m: THREE.MeshStandardMaterial): string {
  // wall：带世界坐标面板分缝的硬装材质（interior/surfaceFinish.ts）不能和普通件合到一个材质里
  const wall = (m.userData.wallFinish ? '|wall' : '') + (m.polygonOffset ? `|po${m.polygonOffsetFactor},${m.polygonOffsetUnits}` : '');
  return `std|${m.metalness}|${m.roughness}|${m.emissive.getHex()}|${m.emissiveIntensity}|${m.toneMapped}|${m.side}|${m.flatShading}${wall}`;
}

function batchedStdMaterial(key: string, src: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  let m = stdCache.get(key);
  if (!m) {
    m = src.clone();
    m.vertexColors = true;
    m.color.set(0xffffff);
    m.name = `batch:${key}`;
    // clone() 复制了 userData.wallFinish，但不复制 onBeforeCompile：先清标记再重新挂分缝
    if (src.userData.wallFinish) {
      m.userData = { ...m.userData, wallFinish: false };
      wallFinish(m);
    }
    stdCache.set(key, m);
  }
  return m;
}

function isStdBatchable(m: THREE.Material): m is THREE.MeshStandardMaterial {
  return m.type === 'MeshStandardMaterial' && !(m as THREE.MeshStandardMaterial).map && !m.vertexColors;
}

function isCandidate(o: THREE.Object3D): o is THREE.Mesh {
  const mesh = o as THREE.Mesh;
  if (!mesh.isMesh) return false;
  if ((o as THREE.InstancedMesh).isInstancedMesh || (o as THREE.SkinnedMesh).isSkinnedMesh) return false;
  if (o.children.length > 0) return false;
  if (Array.isArray(mesh.material) || !mesh.material) return false;
  if (mesh.material.transparent) return false;
  return !!mesh.geometry?.getAttribute('position');
}

type AnyAttr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;

/** 复制为 Float32 的普通属性（支持交错属性、normalized），分量不足补 0 */
function copyAttr(a: AnyAttr | undefined, count: number, size: number): THREE.BufferAttribute {
  const arr = new Float32Array(count * size);
  if (a) {
    const n = Math.min(size, a.itemSize);
    for (let i = 0; i < count; i++) {
      for (let k = 0; k < n; k++) {
        arr[i * size + k] = k === 0 ? a.getX(i) : k === 1 ? a.getY(i) : k === 2 ? a.getZ(i) : a.getW(i);
      }
    }
  }
  return new THREE.BufferAttribute(arr, size);
}

/** 交换每个三角形的第 2、3 个顶点（镜像变换后恢复正面朝向） */
function flipWinding(g: THREE.BufferGeometry) {
  for (const name of Object.keys(g.attributes)) {
    const a = g.attributes[name] as THREE.BufferAttribute;
    const s = a.itemSize;
    const arr = a.array as Float32Array;
    for (let t = 0; t + 2 < a.count; t += 3) {
      for (let k = 0; k < s; k++) {
        const i1 = (t + 1) * s + k;
        const i2 = (t + 2) * s + k;
        const tmp = arr[i1];
        arr[i1] = arr[i2];
        arr[i2] = tmp;
      }
    }
  }
}

function prepareGeometry(src: THREE.BufferGeometry, matrix: THREE.Matrix4, color: THREE.Color | null, keepColor: boolean): THREE.BufferGeometry {
  const flat = src.index ? src.toNonIndexed() : src;
  const pos = flat.getAttribute('position');
  const count = pos.count;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', copyAttr(pos, count, 3));
  const normal = flat.getAttribute('normal');
  if (normal) g.setAttribute('normal', copyAttr(normal, count, 3));
  else g.computeVertexNormals();
  g.setAttribute('uv', copyAttr(flat.getAttribute('uv'), count, 2));
  if (color) {
    const c = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      c[i * 3] = color.r;
      c[i * 3 + 1] = color.g;
      c[i * 3 + 2] = color.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  } else if (keepColor) {
    const c = flat.getAttribute('color');
    const out = copyAttr(c, count, 3);
    if (!c) (out.array as Float32Array).fill(1);
    g.setAttribute('color', out);
  }
  if (flat !== src) flat.dispose();
  g.applyMatrix4(matrix);
  if (matrix.determinant() < 0) flipWinding(g);
  return g;
}

export interface BatchOptions {
  /**
   * 合并后 mesh 的渲染层（缺省 0）。原 mesh 不改层（仍在 layer 0，隐藏后照常可被射线拾取）。
   * 舱内 detail 根用 LAYERS.DETAIL：全景 / 楼层镜头（layers 0 + 1）不画小件。
   */
  layer?: number;
}

export function buildBatches(root: THREE.Object3D, opts: BatchOptions = {}): BatchResult {
  const layer = opts.layer ?? 0;
  root.updateWorldMatrix(true, true);
  const inv = root.matrixWorld.clone().invert();
  const groups = new Map<string, Group>();

  const visit = (o: THREE.Object3D) => {
    for (const c of o.children) {
      if (!c.visible || c.userData.noBatch || c.userData.staticBatchRoot) continue;
      if (isCandidate(c)) {
        const m = c.material as THREE.Material;
        const std = isStdBatchable(m);
        const key = std ? stdBatchKey(m) : `mat|${m.uuid}`;
        let g = groups.get(key);
        if (!g) {
          g = { material: m, std, keepColor: !std && m.vertexColors, items: [] };
          groups.set(key, g);
        }
        g.items.push(c);
      }
      visit(c);
    }
  };
  visit(root);

  const meshes: THREE.Mesh[] = [];
  const hidden: THREE.Mesh[] = [];
  const rel = new THREE.Matrix4();
  for (const [key, g] of groups) {
    if (g.items.length < 2) continue;
    const geos = g.items.map((mesh) => {
      rel.multiplyMatrices(inv, mesh.matrixWorld);
      const color = g.std ? (mesh.material as THREE.MeshStandardMaterial).color : null;
      return prepareGeometry(mesh.geometry, rel, color, g.keepColor);
    });
    const merged = mergeGeometries(geos, false);
    for (const geo of geos) geo.dispose();
    // 属性不一致时 mergeGeometries 返回 null：保留原 mesh
    if (!merged) continue;
    merged.computeBoundingBox();
    merged.computeBoundingSphere();
    const material = g.std ? batchedStdMaterial(key, g.material as THREE.MeshStandardMaterial) : g.material;
    const out = new THREE.Mesh(merged, material);
    out.name = `batch:${key}`;
    out.layers.set(layer);
    out.userData.noBatch = true;
    out.userData.batchSize = g.items.length;
    meshes.push(out);
    hidden.push(...g.items);
  }
  return { meshes, hidden };
}
