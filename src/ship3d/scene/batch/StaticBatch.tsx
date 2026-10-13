/* ============================================================
   <StaticBatch>：挂载后把子树里的静态 Mesh 合批（规则见 buildBatches.ts），
   合并结果挂在本组下，原 Mesh 设 visible=false（仍保留在场景图中，射线拾取照常命中）。
   layer：合并 mesh 的渲染层（缺省 0）。layer ≠ 0 时，未能合并的可见件（单成员组、InstancedMesh、
   Points、透明件）也移到该层——detail 根整体只在舱室 / 跟随镜头（layers 0 + 2）里出现；
   被隐藏的原 mesh 留在 layer 0 供拾取。
   卸载 / StrictMode 二次执行时移除合并 Mesh、dispose 合并几何并恢复原 Mesh 可见性与层。
   限制：只在挂载（或 deps 变化）时合并一次——子树里逐帧改位置 / 旋转 / 材质的件
   必须设 userData.noBatch，或放进自己的嵌套 <StaticBatch>（会旋转的组内）。
   ============================================================ */
import { useLayoutEffect, useRef, type DependencyList, type ReactNode } from 'react';
import type * as THREE from 'three';
import { buildBatches } from './buildBatches';

const ROOT_DATA = { staticBatchRoot: true };

/**
 * 调试探针（scene/debug/Probe）用：被合批隐藏的原 mesh → 画出它的合并 mesh 所在层。
 * 隐藏的原 mesh 留在 layer 0，探针据此判断它在当前镜头里是否真的被画出来。
 */
export const BATCH_HIDDEN_LAYER = new WeakMap<THREE.Object3D, number>();

/** 子树里会被渲染的对象（Mesh / Points / Line / Sprite） */
function isRenderable(o: THREE.Object3D): boolean {
  const r = o as THREE.Object3D & { isMesh?: boolean; isPoints?: boolean; isLine?: boolean; isSprite?: boolean };
  return !!(r.isMesh || r.isPoints || r.isLine || r.isSprite);
}

export function StaticBatch({ children, deps = [], layer = 0 }: { children?: ReactNode; deps?: DependencyList; layer?: number }) {
  const ref = useRef<THREE.Group>(null);
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const { meshes, hidden } = buildBatches(root, { layer });
    for (const m of hidden) {
      m.visible = false;
      BATCH_HIDDEN_LAYER.set(m, layer);
    }
    const moved: [THREE.Object3D, number][] = [];
    if (layer !== 0) {
      const skip = new Set<THREE.Object3D>(hidden);
      root.traverse((o) => {
        if (o === root || skip.has(o) || !isRenderable(o)) return;
        moved.push([o, o.layers.mask]);
        o.layers.set(layer);
      });
    }
    for (const m of meshes) root.add(m);
    return () => {
      for (const m of meshes) {
        root.remove(m);
        m.geometry.dispose();
      }
      for (const m of hidden) {
        m.visible = true;
        BATCH_HIDDEN_LAYER.delete(m);
      }
      for (const [o, mask] of moved) o.layers.mask = mask;
    };
    // deps 由调用方提供，用于重建
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, layer]);
  return (
    <group ref={ref} userData={ROOT_DATA}>
      {children}
    </group>
  );
}
