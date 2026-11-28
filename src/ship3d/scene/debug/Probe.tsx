/* ============================================================
   调试探针（P4 FEAT-001，只在 ?debug=1 下由 ShipScene 挂载）：window.__ship3dProbe(ndcX, ndcY)
   用主相机从 NDC 点打射线，返回当前镜头里**实际画出来**的最近物体（名字、父链、材质、颜色、命中点、包围盒）。
   - 射线层先全开，再逐个按「实际渲染层」过滤：StaticBatch 合批后隐藏的原 mesh 留在 layer 0，
     它真正由哪一层的合并 mesh 画出来查 BATCH_HIDDEN_LAYER（detail 根的件在全景里不算命中）；
   - 跳过合并 mesh 本身（它们是整段的大网格，看不出是哪一件）、不可见祖先、近裁面之前、被剖面裁切平面切掉的点；
   - 跳过剖切面遮罩的全屏四边形（它在着色器里贴屏幕，世界坐标没有意义）。
   用于定位画面里来源不明的件（如 P3 遗留的餐厅左侧亮白竖条）。
   FEAT-003 扩展 __ship3dProbe.crewBones(crewId)：foot.L / foot.R / hips 世界坐标与当前动作名（脚步打滑检查）。
   ============================================================ */
import { useThree } from '@react-three/fiber';
import { useEffect } from 'react';
import * as THREE from 'three';
import type { ProbeHit, ShipProbe } from '../../stage/types';
import { BATCH_HIDDEN_LAYER } from '../batch/StaticBatch';
import { CREW_RIGS } from '../crew/crewRegistry';

const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const dir = new THREE.Vector3();
const tmp = new THREE.Vector3();
const bbox = new THREE.Box3();

function hex(c: unknown): string | null {
  return c instanceof THREE.Color ? `#${c.getHexString()}` : null;
}

/** 实际渲染层：被合批隐藏的原 mesh 取合并 mesh 的层，其余取自身最低的启用层 */
function renderLayer(o: THREE.Object3D): number {
  const b = BATCH_HIDDEN_LAYER.get(o);
  if (b !== undefined) return b;
  for (let l = 0; l < 32; l++) if (o.layers.mask & (1 << l)) return l;
  return -1;
}

/** 自身与祖先都可见（被合批隐藏的原 mesh 自身不可见，但由合并 mesh 画出） */
function shown(o: THREE.Object3D): boolean {
  if (!o.visible && !BATCH_HIDDEN_LAYER.has(o)) return false;
  for (let p = o.parent; p; p = p.parent) if (!p.visible) return false;
  return true;
}

/** 命中点是否被材质的裁切平面切掉（three：有符号距离 < 0 的一侧被裁；clipIntersection = 全部平面都 < 0 才裁） */
function clipped(m: THREE.Material, p: THREE.Vector3): boolean {
  const planes = m.clippingPlanes;
  if (!planes?.length) return false;
  const neg = planes.map((pl) => pl.distanceToPoint(p) < 0);
  return m.clipIntersection ? neg.every(Boolean) : neg.some(Boolean);
}

export function Probe() {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const scene = useThree((s) => s.scene);

  useEffect(() => {
    const probe = (x: number, y: number): ProbeHit | null => {
      camera.updateMatrixWorld();
      ndc.set(x, y);
      ray.setFromCamera(ndc, camera);
      ray.layers.enableAll();
      ray.near = 0;
      ray.far = camera.far;
      camera.getWorldDirection(dir);
      for (const h of ray.intersectObject(scene, true)) {
        const o = h.object as THREE.Mesh;
        if (o.userData.batchSize !== undefined) continue;
        const m = (Array.isArray(o.material) ? o.material[0] : o.material) as THREE.Material | undefined;
        if (!m || m.name === 'room-cut-mask') continue;
        const layer = renderLayer(o);
        if (layer < 0 || !(camera.layers.mask & (1 << layer))) continue;
        if (!shown(o)) continue;
        const depth = tmp.copy(h.point).sub(camera.position).dot(dir);
        if (depth < camera.near) continue;
        if (clipped(m, h.point)) continue;
        const chain: ProbeHit['parentChain'] = [];
        for (let p = o.parent; p && chain.length < 6; p = p.parent) chain.push({ name: p.name, type: p.type });
        bbox.setFromObject(o);
        const std = m as THREE.MeshStandardMaterial;
        return {
          name: o.name,
          type: o.type,
          parentChain: chain,
          materialName: m.name,
          materialType: m.type,
          color: hex(std.color),
          emissive: hex(std.emissive),
          emissiveIntensity: typeof std.emissiveIntensity === 'number' ? std.emissiveIntensity : null,
          point: [h.point.x, h.point.y, h.point.z],
          depth,
          box: { min: [bbox.min.x, bbox.min.y, bbox.min.z], max: [bbox.max.x, bbox.max.y, bbox.max.z] },
          layer,
          batched: BATCH_HIDDEN_LAYER.has(o),
        };
      }
      return null;
    };
    // P4 FEAT-003：船员 foot.L / foot.R / hips 世界坐标（脚步打滑检查），glb 角色加载前为 null
    const v3 = (o: THREE.Object3D): [number, number, number] => {
      o.getWorldPosition(tmp);
      return [tmp.x, tmp.y, tmp.z];
    };
    const crewBones: ShipProbe['crewBones'] = (id) => {
      const r = CREW_RIGS.get(id);
      return r ? { footL: v3(r.footL), footR: v3(r.footR), hips: v3(r.hips), clip: r.clip() } : null;
    };
    const fn: ShipProbe = Object.assign(probe, { crewBones });
    window.__ship3dProbe = fn;
    window.__ship3dScene = scene;
    window.__ship3dTHREE = THREE;
    window.__ship3dBatchHidden = BATCH_HIDDEN_LAYER;
    return () => {
      if (window.__ship3dProbe === fn) delete window.__ship3dProbe;
      if (window.__ship3dScene === scene) delete window.__ship3dScene;
      delete window.__ship3dTHREE;
      delete window.__ship3dBatchHidden;
    };
  }, [camera, scene]);

  return null;
}
