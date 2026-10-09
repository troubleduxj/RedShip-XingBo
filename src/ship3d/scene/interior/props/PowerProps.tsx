/* ============================================================
   动力区道具（舱内局部坐标：原点舱地板中心，+x 船首，+z 廊道侧），迁移自 P2 PowerProps：
   - engine_control：仪表台（5 块指针表 + 拨杆排）+ 推力 / 重力总控台（两根大拉杆）、后墙 CRT、外露管线 + 阀门手轮、读数柱
   - workshop：扳手剪影墙（InstancedMesh）、工作台 + 虎钳、车床、零件架
   - core：B + C 挑高坑内环形反应堆（等离子体着色器 + 旋转约束环）、B 层检修走道栏杆、两台控制台
   ============================================================ */
import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { FX } from '../../../fx.config';
import { INTERIOR, PALETTE, deckFloorY, type Vec3 } from '../../../ship.config';
import { StaticBatch } from '../../batch/StaticBatch';
import { Hazard, Label } from '../../decks/decor';
import { B, Cy, Sp } from '../../decks/primitives';
import { Screen } from '../../decks/Screen';
import { backLocal, furnLocal, roomFrame } from '../layout';
import { CHROME, DARK, Detail, PIPE_A, STEEL, Struct } from './common';
import { Crt, Gauge, HandWheel, Toggles } from './parts';
import { WRENCH_GEO, plasmaMaterial as plasmaMat } from './shaders';

/* ---------------- 轮机控制室 ---------------- */

export function EngineControlProps() {
  const desk = furnLocal('engine_control', 'gauge_desk');
  const post = furnLocal('engine_control', 'readout');
  const [dx, , dz] = desk.pos;
  const wallZ = backLocal('engine_control', [-1.6, 1.6], [1.6, 2.8]);
  const n: Vec3 = [0, Math.sin(0.4), Math.cos(0.4)];
  const face = (x: number): Vec3 => [x, 1.2 + n[1] * 0.155, -0.35 + n[2] * 0.155];
  return (
    <group>
      <Struct>
        <group position={[dx, 0, dz]}>
          <B p={[0, desk.size[1] / 2, 0]} s={desk.size} c={STEEL} />
          <B p={[0, 1.2, -0.35]} s={[desk.size[0], 0.5, 0.3]} c="#2a313c" r={[-0.4, 0, 0]} />
          {[0, 1, 2, 3, 4].map((i) => (
            <Gauge key={i} k={i} r={0.15} p={face(-1.2 + i * 0.6)} rot={[-0.4, 0, 0]} />
          ))}
          {/* 推力 / 重力总控台：两根红色大拉杆 + 刻度槽 */}
          {[-0.9, 0.9].map((x, k) => (
            <group key={x} position={[x, desk.size[1], 0.25]}>
              <B p={[0, 0.02, 0]} s={[0.12, 0.04, 0.42]} c="#111" />
              <B p={[0, 0.2, k ? 0.05 : -0.08]} s={[0.05, 0.36, 0.05]} c={PALETTE.oathRed} e={PALETTE.oathRed} ei={0.8} r={[k ? 0.3 : -0.3, 0, 0]} />
              <Sp p={[0, 0.38, k ? 0.1 : -0.14]} rad={0.06} c={PALETTE.oathRed} e={PALETTE.oathRed} ei={0.8} />
            </group>
          ))}
        </group>
        <Crt p={[-0.9, 2.3, wallZ + 0.14]} size={[1.1, 0.75]} color={PALETTE.amber} />
        <Crt p={[0.9, 2.3, wallZ + 0.14]} size={[1.1, 0.75]} />
        {[2.75, 3.0].map((y) => (
          <Cy key={y} p={[0, y, backLocal('engine_control', [-1.9, 1.9], [y, y]) + 0.15]} rad={0.1} h={3.8} c={PIPE_A} r={[0, 0, Math.PI / 2]} metal={0.8} rough={0.35} />
        ))}
        <B p={[post.pos[0], post.size[1] / 2, post.pos[2]]} s={post.size} c={STEEL} />
        <Screen p={[post.pos[0], 1.4, post.pos[2] + post.size[2] / 2 + 0.01]} size={[0.4, 0.7]} frame={false} />
      </Struct>
      <Detail>
        <group position={[dx, 0, dz]}>
          <Toggles p={[0, desk.size[1] + 0.02, 0.3]} n={8} step={0.2} lamp={PALETTE.crtGreen} />
          <Hazard w={desk.size[0]} h={0.06} p={[0, desk.size[1] - 0.05, desk.size[2] / 2 + 0.003]} />
          <Label label="THRUST" h={0.07} p={[-0.9, desk.size[1] + 0.005, 0.5]} r={[-Math.PI / 2, 0, 0]} />
          <Label label="GRAV" h={0.07} p={[0.9, desk.size[1] + 0.005, 0.5]} r={[-Math.PI / 2, 0, 0]} />
        </group>
        {[-1.5, 0, 1.5].map((x) => (
          <Cy key={x} p={[x, 2.88, backLocal('engine_control', [x, x], [2.9, 2.9]) + 0.15]} rad={0.14} h={0.06} c="#5a4a3a" r={[0, 0, Math.PI / 2]} metal={0.8} rough={0.35} />
        ))}
        <Gauge k={8} r={0.13} p={[post.pos[0], 0.65, post.pos[2] + post.size[2] / 2 + 0.006]} />
        <HandWheel r={0.3} c={PALETTE.oathRed} p={[1.75, 1.4, 1.0]} rot={[0, -Math.PI / 2, 0]} />
      </Detail>
    </group>
  );
}

/* ---------------- 维修工坊 ---------------- */

const WRENCHES = [
  ...Array.from({ length: 8 }, (_, i) => ({ x: -1.3 + i * 0.36, y: 2.3, s: 0.62 - i * 0.035, rot: 0 })),
  ...Array.from({ length: 6 }, (_, i) => ({ x: -1.1 + i * 0.42, y: 1.55, s: 0.5 - i * 0.03, rot: ((i % 2) - 0.5) * 0.12 })),
];

function WrenchWall({ z }: { z: number }) {
  const tool = useRef<THREE.InstancedMesh>(null);
  const shadow = useRef<THREE.InstancedMesh>(null);
  const mats = useMemo(
    () => ({
      tool: new THREE.MeshStandardMaterial({ color: '#a7b0ba', metalness: 0.9, roughness: 0.3 }),
      shadow: new THREE.MeshStandardMaterial({ color: '#c8a23a', metalness: 0.1, roughness: 0.8 }),
    }),
    [],
  );
  useLayoutEffect(() => {
    const o = new THREE.Object3D();
    WRENCHES.forEach((w, i) => {
      for (const [m, k, dz, sz] of [[tool.current!, 1, 0.04, 1], [shadow.current!, 1.12, 0, 0.05]] as const) {
        o.position.set(w.x, w.y, z + dz);
        o.rotation.set(0, 0, w.rot);
        o.scale.set(w.s * k, w.s * k, sz);
        o.updateMatrix();
        m.setMatrixAt(i, o.matrix);
      }
    });
    for (const m of [tool.current!, shadow.current!]) {
      m.instanceMatrix.needsUpdate = true;
      m.computeBoundingSphere();
    }
  }, [z]);
  return (
    <>
      <instancedMesh ref={shadow} args={[WRENCH_GEO, mats.shadow, WRENCHES.length]} />
      <instancedMesh ref={tool} args={[WRENCH_GEO, mats.tool, WRENCHES.length]} />
    </>
  );
}

export function WorkshopProps() {
  const bench = furnLocal('workshop', 'workbench');
  const lathe = furnLocal('workshop', 'lathe');
  const rack = furnLocal('workshop', 'parts_rack');
  const wallZ = backLocal('workshop', [-1.6, 1.6], [1.0, 2.8]);
  const lh = lathe.size[1];
  return (
    <group>
      <Struct>
        <B p={[0, 1.9, wallZ + 0.025]} s={[3.4, 1.8, 0.05]} c="#2a2620" />
        <WrenchWall z={wallZ + 0.06} />
        <group position={bench.pos}>
          <B p={[0, bench.size[1] / 2, 0]} s={bench.size} c="#4a4038" />
          <B p={[0, 0.93, 0]} s={[bench.size[0] + 0.1, 0.06, bench.size[2] + 0.05]} c="#6b7280" metal={0.8} rough={0.3} />
        </group>
        <group position={lathe.pos}>
          <B p={[0, 0.425, 0]} s={[lathe.size[0], 0.85, lathe.size[2]]} c="#4a5a4a" />
          <B p={[0, 0.89, 0]} s={[lathe.size[0] - 0.1, 0.08, 0.3]} c="#6b7280" metal={0.8} rough={0.3} />
          <B p={[-0.3, lh - 0.13, 0]} s={[0.3, 0.3, 0.45]} c="#4a5a4a" />
          <B p={[0.35, lh - 0.17, 0]} s={[0.2, 0.22, 0.3]} c="#4a5a4a" />
        </group>
        <B p={[rack.pos[0], rack.size[1] / 2, rack.pos[2]]} s={rack.size} c={STEEL} />
      </Struct>
      <Detail>
        <group position={bench.pos}>
          <B p={[-0.8, 1.05, -0.2]} s={[0.5, 0.2, 0.3]} c={PALETTE.amber} e={PALETTE.amber} ei={0.4} />
          <group position={[0.7, 0.96, 0.25]}>
            <B p={[0, 0.04, 0]} s={[0.26, 0.08, 0.24]} c="#3a4a5a" metal={0.8} rough={0.3} />
            <B p={[0, 0.15, -0.07]} s={[0.26, 0.16, 0.07]} c="#3a4a5a" metal={0.8} rough={0.3} />
            <B p={[0, 0.15, 0.08]} s={[0.26, 0.16, 0.07]} c="#3a4a5a" metal={0.8} rough={0.3} />
            <Cy p={[0, 0.12, 0.22]} rad={0.015} h={0.3} c={CHROME} r={[Math.PI / 2, 0, 0]} metal={0.8} rough={0.3} />
          </group>
          {[-0.2, 0.0, 0.15].map((x, i) => (
            <B key={x} p={[x, 0.97, 0.2]} s={[0.04, 0.02, 0.22 + i * 0.04]} c={CHROME} metal={0.8} rough={0.3} r={[0, i * 0.4, 0]} />
          ))}
        </group>
        <group position={lathe.pos}>
          <Cy p={[-0.12, lh - 0.13, 0]} rad={0.12} h={0.08} c="#8a8f98" r={[0, 0, Math.PI / 2]} metal={0.8} rough={0.3} />
          <Cy p={[0.1, lh - 0.13, 0]} rad={0.035} h={0.4} c={CHROME} r={[0, 0, Math.PI / 2]} metal={0.8} rough={0.3} />
          <B p={[-0.3, 0.55, lathe.size[2] / 2 + 0.005]} s={[0.12, 0.08, 0.01]} c="#111" e={PALETTE.crtGreen} ei={1.5} />
        </group>
        {[0.6, 1.2, 1.8].map((y) =>
          [-0.3, 0, 0.3].map((z, k) => (
            <B key={`${y}${z}`} p={[rack.pos[0] + 0.05, y + 0.08, rack.pos[2] + z]} s={[0.3, 0.14, 0.2]} c={['#7a6a3a', '#5a6a7a', '#6a4a3a'][k]} rough={0.8} metal={0.2} />
          )),
        )}
      </Detail>
    </group>
  );
}

/* ---------------- 聚变核心 ---------------- */

const CORE = { R: 1.45, tube: 0.07, y: 2.7, ringOffset: 0.7, coil: 0.42 };

function Reactor() {
  const coils = useRef<THREE.InstancedMesh>(null);
  const coilGroup = useRef<THREE.Group>(null);
  const inner = useRef<THREE.Group>(null);
  const outer = useRef<THREE.Group>(null);
  const N = 12;
  useLayoutEffect(() => {
    const o = new THREE.Object3D();
    for (let k = 0; k < N; k++) {
      const a = (k / N) * Math.PI * 2;
      o.position.set(CORE.R * Math.sin(a), 0, CORE.R * Math.cos(a));
      o.rotation.set(0, a + Math.PI / 2, 0);
      o.updateMatrix();
      coils.current!.setMatrixAt(k, o.matrix);
    }
    coils.current!.instanceMatrix.needsUpdate = true;
    coils.current!.computeBoundingSphere();
  }, []);
  useFrame((_, dt) => {
    const [s0, s1, s2] = FX.core.ringSpeed;
    if (coilGroup.current) coilGroup.current.rotation.y += s0 * dt;
    if (inner.current) inner.current.rotation.y += s1 * dt;
    if (outer.current) outer.current.rotation.y += s2 * dt * 0.3;
  });
  return (
    <group position={[0, CORE.y, 0]}>
      <mesh rotation={[Math.PI / 2, 0, 0]} material={plasmaMat()}>
        <torusGeometry args={[CORE.R, 0.36, 16, 64]} />
      </mesh>
      <group ref={coilGroup}>
        <instancedMesh ref={coils} args={[undefined, undefined, N]}>
          <torusGeometry args={[CORE.coil, 0.09, 6, 16]} />
          <meshStandardMaterial color="#5a6578" metalness={0.85} roughness={0.3} />
        </instancedMesh>
      </group>
      {/* 内环节点（反向旋转）：合批根放在旋转组内，外层合批跳过此子树 */}
      <group ref={inner}>
        <StaticBatch>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[CORE.R * 0.62, 0.04, 6, 48]} />
            <meshStandardMaterial color="#222" emissive={PALETTE.thrusterBlue} emissiveIntensity={2.5} toneMapped={false} />
          </mesh>
          {[0, 1, 2, 3, 4, 5].map((i) => {
            const a = (i * Math.PI) / 3;
            return <B key={i} p={[Math.sin(a) * CORE.R * 0.62, 0, Math.cos(a) * CORE.R * 0.62]} s={[0.18, 0.18, 0.18]} c="#111" e={PALETTE.thrusterBlue} ei={4} />;
          })}
        </StaticBatch>
      </group>
      <group ref={outer}>
        <StaticBatch>
          {[-CORE.ringOffset, CORE.ringOffset].map((dy) => (
            <group key={dy} position={[0, dy, 0]}>
              <mesh rotation={[Math.PI / 2, 0, 0]}>
                <torusGeometry args={[CORE.R, CORE.tube, 6, 64]} />
                <meshStandardMaterial color="#5a6578" metalness={0.85} roughness={0.3} />
              </mesh>
              {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
                const a = (i * Math.PI) / 4;
                return <B key={i} p={[Math.sin(a) * CORE.R, 0, Math.cos(a) * CORE.R]} s={[0.24, 0.12, 0.24]} c="#111" e={PALETTE.amber} ei={2} />;
              })}
            </group>
          ))}
        </StaticBatch>
      </group>
    </group>
  );
}

export function CoreProps() {
  const f = roomFrame('core');
  const reactor = furnLocal('core', 'reactor');
  const bLocal = deckFloorY('B') - f.o[1];
  const cwZ = INTERIOR.coreCatwalkZ - f.o[2];
  const rail = INTERIOR.railing;
  return (
    <group>
      <Struct>
        <group position={[reactor.pos[0], 0, reactor.pos[2]]}>
          <Reactor />
          {/* 坑底基座 + 吊杆 */}
          <Cy p={[0, 0.2, 0]} rad={1.9} h={0.4} c={DARK} seg8 metal={0.7} rough={0.4} />
          <Cy p={[0, 0.9, 0]} rad={0.5} h={1.0} c={STEEL} metal={0.8} rough={0.3} />
          {[1, 3, 5, 7].map((i) => {
            const a = (i * Math.PI) / 4;
            return <B key={i} p={[Math.sin(a) * CORE.R, CORE.y + 1.6, Math.cos(a) * CORE.R]} s={[0.12, 2.2, 0.12]} c={STEEL} metal={0.8} rough={0.3} />;
          })}
        </group>
        <mesh position={[reactor.pos[0], 0.02, reactor.pos[2]]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[2.3, 2.42, 48]} />
          <meshBasicMaterial color={PALETTE.amber} toneMapped={false} />
        </mesh>
        {/* B 层检修走道沿坑边的栏杆 */}
        <B p={[0, bLocal + rail.h, cwZ + 0.05]} s={[7.8, rail.post, rail.post]} c={PALETTE.amber} e={PALETTE.amber} ei={0.25} metal={0.6} rough={0.4} />
        {Array.from({ length: 12 }, (_, i) => (
          <B key={i} p={[-3.85 + i * 0.7, bLocal + rail.h / 2, cwZ + 0.05]} s={[rail.post, rail.h, rail.post]} c={STEEL} metal={0.8} rough={0.3} />
        ))}
        {(['console_l', 'console_r'] as const).map((id, k) => {
          const c = furnLocal('core', id);
          return (
            <group key={id} position={c.pos}>
              <B p={[0, c.size[1] / 2, 0]} s={c.size} c={STEEL} />
              <Crt p={[0, 1.3, -0.05]} size={[c.size[0] - 0.3, 0.45]} rot={[-0.4, 0, 0]} color={k === 0 ? PALETTE.amber : PALETTE.crtGreen} />
            </group>
          );
        })}
      </Struct>
      <Detail>
        <B p={[0, bLocal + rail.h * 0.5, cwZ + 0.05]} s={[7.8, 0.03, 0.03]} c={STEEL} metal={0.8} rough={0.3} />
        {(['console_l', 'console_r'] as const).map((id, k) => {
          const c = furnLocal('core', id);
          const front = c.size[2] / 2;
          return (
            <group key={id} position={c.pos}>
              <Toggles p={[0, c.size[1] + 0.02, front - 0.12]} n={6} step={0.18} lamp={PALETTE.amber} />
              {[-0.4, 0.4].map((x, j) => (
                <Gauge key={x} k={20 + k * 2 + j} r={0.14} p={[x, 0.6, front + 0.006]} />
              ))}
              <Hazard w={c.size[0]} h={0.06} p={[0, c.size[1] - 0.05, front + 0.003]} />
            </group>
          );
        })}
      </Detail>
    </group>
  );
}
