/* 应急爬梯井（x 9 → 11，A / B / C 贯通，不进寻路）：贴船壳内衬 + 两根立杆 + 横档（InstancedMesh） */
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { FILLERS, INTERIOR, PALETTE } from '../../ship.config';
import { panelMaterial } from '../decks/decor';
import { B, UNIT_BOX } from '../decks/primitives';
import { shellGeometry } from './geometry';
import { Struct } from './props/common';

const WELL = FILLERS.find((f) => f.id === 'ladder')!;

export function Ladder() {
  const L = INTERIOR.ladder;
  const rungs = useRef<THREE.InstancedMesh>(null);
  const n = Math.floor((WELL.y[1] - WELL.y[0] - 0.3) / L.rungStep);
  const lining = shellGeometry({ x: WELL.x, z: WELL.z, y: WELL.y, hull: true }, true);
  const rungMat = useMemo(() => new THREE.MeshStandardMaterial({ color: PALETTE.amber, metalness: 0.6, roughness: 0.4 }), []);
  useLayoutEffect(() => {
    // detail 遍历时 <Struct> 不渲染，ref 为空
    if (!rungs.current) return;
    const o = new THREE.Object3D();
    for (let i = 0; i < n; i++) {
      o.position.set(L.x, WELL.y[0] + 0.3 + i * L.rungStep, (L.z[0] + L.z[1]) / 2);
      o.scale.set(0.035, 0.035, L.z[1] - L.z[0]);
      o.updateMatrix();
      rungs.current!.setMatrixAt(i, o.matrix);
    }
    rungs.current!.instanceMatrix.needsUpdate = true;
    rungs.current!.computeBoundingSphere();
  }, [n, L]);
  const h = WELL.y[1] - WELL.y[0];
  return (
    <Struct>
      <mesh geometry={lining} material={panelMaterial('guard')} />
      {L.z.map((z) => (
        <B key={z} p={[L.x, WELL.y[0] + h / 2, z]} s={[0.06, h, 0.06]} c="#5a6578" metal={0.8} rough={0.3} />
      ))}
      <instancedMesh ref={rungs} args={[UNIT_BOX, rungMat, n]} />
    </Struct>
  );
}
