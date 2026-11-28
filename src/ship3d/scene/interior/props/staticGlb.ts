/* ============================================================
   内装 GLB 道具的静态合批：按材质把 mesh 合并成一个，draw call 从「每个
   primitive 一次」降到「每个材质一次」。

   船壳（hull/glbProcess.ts）一直这么干，所以 xingbo.glb 有 289k 三角形只要
   46 次 draw；舱内道具是原样挂 <primitive>，19 个模型合计 4118 次 draw。

   做法：
   - 遍历（跳过蒙皮 / InstancedMesh / 多材质 / 带 morph 的少数件）
   - 世界矩阵烘进几何（相对本 GLB 的 root，保持 <group position=…> 的语义不变）
   - 按 material 分组，mergeGeometries 后挂回 root，原 mesh 从父节点摘下
   - 合并失败（属性对不齐）时保留原 mesh，不丢件

   注意：只对「静态家具」用。会动的件（电梯轿厢、压力门扇）不要接这个函数。
   ============================================================ */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { worldGeometry } from '../../glbGeometry';
import { finishWalls, tameInteriorMetal } from '../surfaceFinish';

export interface MergeStats {
  /** 合并后新增的 mesh 数（≈ 材质数） */
  merged: number;
  /** 跳过的 mesh 数（蒙皮 / 多材质 / morph / 不可见 / 合并失败） */
  kept: number;
}

/** 全场景累计（debug 面板 / 冒烟脚本可读，验证合批是否真的生效） */
const totals = { calls: 0, merged: 0, kept: 0 };

export function mergeTotals(): { calls: number; merged: number; kept: number } {
  return { ...totals };
}

/**
 * 在「一个 GLB 实例」内部把源材质去重后复制：
 * 原来每个 mesh 都 clone 一份材质，同材质的件就永远合不到一起；
 * 这里按 key 缓存，既保持"不污染 useGLTF 共享缓存"，又让同材质件共享同一实例。
 * key 默认用源材质 uuid；按 mesh 名字改色的文件（Mess / Cabin）自己拼 category。
 */
export function shareMaterials(
  root: THREE.Object3D,
  make: (src: THREE.Material, mesh: THREE.Mesh) => { key: string; material: THREE.Material },
): void {
  const cache = new Map<string, THREE.Material>();
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!(mesh as unknown as { isMesh?: boolean }).isMesh) return;
    const wrap = (src: THREE.Material): THREE.Material => {
      const { key, material } = make(src, mesh);
      const hit = cache.get(key);
      if (hit) return hit;
      cache.set(key, material);
      return material;
    };
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(wrap) : wrap(mesh.material);
  });
}

/** 不做按件改色、只要求"每个实例独立材质"的 GLB 用这个 */
export function sharePlainMaterials(root: THREE.Object3D): void {
  shareMaterials(root, (src) => ({ key: src.uuid, material: src.clone() }));
}

export function mergeStaticMeshes(root: THREE.Object3D): MergeStats {
  // 墙面 / 天花材质统一挂世界坐标分缝（surfaceFinish.ts）；调用方此时已经按实例克隆过材质
  finishWalls(root);
  tameInteriorMetal(root);
  root.updateMatrixWorld(true);
  const invRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();

  const groups = new Map<THREE.Material, { geos: THREE.BufferGeometry[]; src: THREE.Mesh[] }>();
  let kept = 0;

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!(mesh as unknown as { isMesh?: boolean }).isMesh) return;
    const anyMesh = mesh as unknown as { isSkinnedMesh?: boolean; isInstancedMesh?: boolean; isBatchedMesh?: boolean };
    if (anyMesh.isSkinnedMesh || anyMesh.isInstancedMesh || anyMesh.isBatchedMesh) {
      kept++;
      return;
    }
    // 多材质（geometry.groups 驱动）与带 morph 的件不合并
    if (Array.isArray(mesh.material) || mesh.morphTargetInfluences?.length) {
      kept++;
      return;
    }
    if (!mesh.visible || !mesh.geometry?.getAttribute('position')) {
      kept++;
      return;
    }
    const rel = new THREE.Matrix4().multiplyMatrices(invRoot, mesh.matrixWorld);
    const geo = worldGeometry(mesh.geometry, rel);
    const mat = mesh.material as THREE.Material;
    let entry = groups.get(mat);
    if (!entry) {
      entry = { geos: [], src: [] };
      groups.set(mat, entry);
    }
    entry.geos.push(geo);
    entry.src.push(mesh);
  });

  let merged = 0;
  for (const [mat, { geos, src }] of groups) {
    const geo = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
    if (!geo) {
      for (const g of geos) g.dispose();
      kept += src.length;
      continue;
    }
    geo.computeBoundingSphere();
    geo.computeBoundingBox();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    for (const m of src) m.removeFromParent();
    root.add(mesh);
    merged++;
  }

  totals.calls++;
  totals.merged += merged;
  totals.kept += kept;
  if (typeof window !== 'undefined') {
    (window as unknown as { __glbMerge?: typeof totals }).__glbMerge = totals;
  }
  return { merged, kept };
}
