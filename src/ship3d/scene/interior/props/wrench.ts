/* 扳手轮廓：工坊工具墙 / 老周床头的共用几何（一次性生成，合批时复用） */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const WRENCH_GEO = (() => {
  const handle = new THREE.BoxGeometry(0.11, 0.72, 0.04).toNonIndexed();
  const open = new THREE.TorusGeometry(0.1, 0.035, 6, 14, Math.PI * 1.45).rotateZ(Math.PI * 0.775).translate(0, 0.44, 0).toNonIndexed();
  const ring = new THREE.TorusGeometry(0.075, 0.03, 6, 14).translate(0, -0.42, 0).toNonIndexed();
  const g = mergeGeometries([handle, open, ring], false)!;
  g.computeBoundingSphere();
  return g;
})();
