/* ============================================================
   D8 休眠墓园：熄灭的休眠舱用 InstancedMesh 排布（两侧 × 后排/侧排 × 3 层）。
   右舷侧排中、上层靠近船体破口的舱位结霜，单独一个 InstancedMesh，
   并放在始终可见的组里——外观模式下从破口也能看到。
   ============================================================ */
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { PALETTE, deckFloorY } from '../../../ship.config';
import { B } from '../primitives';

const TIERS = [1.65, 5.45, 9.25];
const BACK_X = [2.6, 3.9, 5.2, 6.5];
const SIDE_Z = [-2.2, -0.9, 0.4, 1.7];

interface Pod {
  pos: [number, number, number];
  rotY: number;
  frost: boolean;
}

function buildPods(): Pod[] {
  const pods: Pod[] = [];
  for (const s of [-1, 1]) {
    TIERS.forEach((y, ti) => {
      for (const x of BACK_X) pods.push({ pos: [s * x, y, -3.75], rotY: 0, frost: false });
      for (const z of SIDE_Z) pods.push({ pos: [s * 6.85, y, z], rotY: (-s * Math.PI) / 2, frost: s === 1 && ti >= 1 });
    });
  }
  return pods;
}

const POD_GEO = new THREE.CapsuleGeometry(0.5, 2.1, 4, 10);

function usePods(ref: React.RefObject<THREE.InstancedMesh>, pods: Pod[], yOffset: number) {
  useLayoutEffect(() => {
    const o = new THREE.Object3D();
    pods.forEach((p, i) => {
      o.position.set(p.pos[0], p.pos[1] + yOffset, p.pos[2]);
      o.rotation.set(0, p.rotY, 0);
      o.updateMatrix();
      ref.current!.setMatrixAt(i, o.matrix);
    });
    ref.current!.instanceMatrix.needsUpdate = true;
  }, [pods, ref, yOffset]);
}

/** 熄灭休眠舱 + 环境（放在舱室组内，剖面模式可见） */
export function CryoProps() {
  const dead = useRef<THREE.InstancedMesh>(null);
  const pods = useMemo(() => buildPods().filter((p) => !p.frost), []);
  usePods(dead, pods, 0);
  return (
    <group>
      <instancedMesh ref={dead} args={[POD_GEO, undefined, pods.length]}>
        <meshStandardMaterial color="#39414d" emissive="#5a7a90" emissiveIntensity={0.08} metalness={0.6} roughness={0.45} />
      </instancedMesh>
      {/* 检修走道（两层） + 栏杆 */}
      {[3.5, 7.3].flatMap((y) =>
        [-1, 1].map((s) => (
          <group key={`${y}${s}`}>
            <B p={[s * 4.0, y, -2.75]} s={[4.4, 0.08, 0.9]} c="#2a2f38" metal={0.7} rough={0.5} />
            <B p={[s * 4.0, y + 0.55, -2.32]} s={[4.4, 0.05, 0.05]} c={PALETTE.hazardYellow} />
          </group>
        )),
      )}
      {/* 地面应急红灯带 */}
      <B p={[0, 0.03, -2.6]} s={[13.5, 0.04, 0.08]} c="#111" e={PALETTE.oathRed} ei={1.6} />
      <B p={[-6.2, 0.03, 0]} s={[0.08, 0.04, 6]} c="#111" e={PALETTE.oathRed} ei={1.6} />
      {/* 破口下方结霜地面 */}
      <mesh position={[5.8, 0.02, -0.3]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[1.8, 16]} />
        <meshStandardMaterial color={PALETTE.frost} emissive={PALETTE.frost} emissiveIntensity={0.25} roughness={0.2} toneMapped={false} />
      </mesh>
      {/* 封锁闸下方警示灯（D8 顶） */}
      <B p={[6.0, 11.4, 1.4]} s={[0.3, 0.3, 0.3]} c="#111" e={PALETTE.oathRed} ei={3} />
    </group>
  );
}

/** 结霜休眠舱（世界坐标，始终可见） */
export function FrostPods() {
  const ref = useRef<THREE.InstancedMesh>(null);
  const pods = useMemo(() => buildPods().filter((p) => p.frost), []);
  usePods(ref, pods, deckFloorY('D8'));
  return (
    <instancedMesh ref={ref} args={[POD_GEO, undefined, pods.length]}>
      <meshStandardMaterial color={PALETTE.frost} emissive="#9fdcff" emissiveIntensity={0.7} metalness={0.1} roughness={0.25} toneMapped={false} />
    </instancedMesh>
  );
}
