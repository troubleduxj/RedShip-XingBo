/* ============================================================
   生活区道具（舱内局部坐标），迁移自 P2 LivingProps + 新做卫浴：
   - hydro：后墙多层种植架（托盘 / 叶块 / 补光灯带 InstancedMesh，补光按 FX.hydro 呼吸）、滴灌管、水培罐、长凳、
     水雾 Points、顶部天窗光带（对应外观中庭窗带）
   - galley：复古灶台 + 排风罩 + 吊柜 + 调料架 + 炊具、冷藏柜、备餐台
   - mess：长桌 + 长凳 ×2 + 吊灯 + 餐盘；誓约墙在左舷后墙（正对剖面镜头）：誓词 + 6 盏呼吸誓约灯 + 船员色签名条
   - medbay：诊疗床 + 扫描拱 + 输液架、心电监护屏（波形着色器）、药品柜、医护台
   - counsel：两把对坐扶手椅 + 茶几台灯、书架、落地灯、地毯
   - washroom：2 个淋浴隔间（磨砂板）、洗手台 + 镜子、毛巾架、排风格栅
   ============================================================ */
import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { CREW } from '../../../crew.config';
import { FX } from '../../../fx.config';
import { PALETTE } from '../../../ship.config';
import { textTexture } from '../../textures/procedural';
import { Label } from '../../decks/decor';
import { B, Cy, Sp, UNIT_BOX, mat } from '../../decks/primitives';
import { Screen } from '../../decks/Screen';
import { backLocal, furnLocal, roomFrame } from '../layout';
import { CHROME, Detail, STEEL, Struct, WARM } from './common';
import { mistMaterial, oathLampMaterial, waveMaterial } from './shaders';

/* ---------------- 生态中庭 ---------------- */

const SHELVES = [0.35, 0.95, 1.55, 2.15];

export function HydroProps() {
  const rack = furnLocal('hydro', 'rack_back');
  const bench = furnLocal('hydro', 'bench');
  const tank = furnLocal('hydro', 'tank');
  const f = roomFrame('hydro');
  const trays = useRef<THREE.InstancedMesh>(null);
  const leaves = useRef<THREE.InstancedMesh>(null);
  const grow = useRef<THREE.InstancedMesh>(null);
  const growMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#222', emissive: '#ff5fd2', emissiveIntensity: 2.2, toneMapped: false }), []);
  const len = rack.size[0] - 0.1;
  // 种植架分 3 段（立柱分隔），每段每层 1 盘
  const bays = [-len / 3, 0, len / 3];
  const count = bays.length * SHELVES.length;
  const mist = useMemo(() => {
    const n = FX.hydro.mistCount;
    const pos = new Float32Array(n * 3);
    const seed = new Float32Array(n);
    let s = 7;
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < n; i++) {
      pos.set([rack.pos[0] + (rnd() - 0.5) * len * 0.9, SHELVES[Math.floor(rnd() * SHELVES.length)] + 0.3, rack.pos[2] + 0.35 + rnd() * 0.3], i * 3);
      seed[i] = rnd();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    geo.computeBoundingSphere();
    return geo;
  }, [rack, len]);
  const mistMat = mistMaterial();

  useLayoutEffect(() => {
    // detail 遍历时 <Struct> 不渲染实例件，ref 为空
    if (!trays.current || !leaves.current || !grow.current) return;
    const o = new THREE.Object3D();
    let i = 0;
    for (const bx of bays) {
      for (const y of SHELVES) {
        const w = len / 3 - 0.12;
        o.position.set(rack.pos[0] + bx, y, rack.pos[2]);
        o.scale.set(w, 0.06, rack.size[2]);
        o.updateMatrix();
        trays.current!.setMatrixAt(i, o.matrix);
        o.position.set(rack.pos[0] + bx, y + 0.18, rack.pos[2] + 0.02);
        o.scale.set(w * 0.92, 0.28, rack.size[2] * 0.8);
        o.updateMatrix();
        leaves.current!.setMatrixAt(i, o.matrix);
        o.position.set(rack.pos[0] + bx, y + 0.56, rack.pos[2] + 0.1);
        o.scale.set(w * 0.85, 0.035, 0.1);
        o.updateMatrix();
        grow.current!.setMatrixAt(i, o.matrix);
        i++;
      }
    }
    for (const m of [trays, leaves, grow]) {
      m.current!.instanceMatrix.needsUpdate = true;
      m.current!.computeBoundingSphere();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rack, len]);

  useFrame(({ clock, gl }) => {
    if (!grow.current) return;
    const { growPeriod, growMin, growMax } = FX.hydro;
    const k = 0.5 - 0.5 * Math.cos((clock.elapsedTime * 2 * Math.PI) / growPeriod);
    growMat.emissiveIntensity = growMin + (growMax - growMin) * k;
    mistMat.uniforms.uViewHalf.value = gl.domElement.height / 2;
  });

  return (
    <group>
      <Struct>
        <instancedMesh ref={trays} args={[UNIT_BOX, undefined, count]}>
          <meshStandardMaterial color={STEEL} metalness={0.6} roughness={0.5} />
        </instancedMesh>
        <instancedMesh ref={leaves} args={[UNIT_BOX, undefined, count]}>
          <meshStandardMaterial color="#3d7a1f" emissive={PALETTE.hydroGreen} emissiveIntensity={0.55} toneMapped={false} roughness={0.9} />
        </instancedMesh>
        <instancedMesh ref={grow} args={[UNIT_BOX, growMat, count]} />
        {[-len / 2, -len / 6, len / 6, len / 2].map((x) => (
          <B key={x} p={[rack.pos[0] + x, rack.size[1] / 2, rack.pos[2]]} s={[0.08, rack.size[1], 0.08]} c={STEEL} metal={0.8} rough={0.3} />
        ))}
        <B p={[bench.pos[0], bench.size[1] / 2, bench.pos[2]]} s={bench.size} c={WARM} />
        <Cy p={[tank.pos[0], tank.size[1] / 2, tank.pos[2]]} rad={tank.size[0] / 2} h={tank.size[1]} c="#3f6f7a" e={PALETTE.medCyan} ei={0.25} />
        <Cy p={[tank.pos[0], tank.size[1] + 0.05, tank.pos[2]]} rad={tank.size[0] / 2 + 0.02} h={0.1} c={STEEL} />
        {/* 顶部天窗光带（对应外观中庭窗带） */}
        <B p={[0, f.h - 0.04, 0.8]} s={[f.x[1] - f.x[0] - 1.0, 0.04, 1.4]} c="#cfe8ff" e="#9fd8ff" ei={1.6} />
        <points geometry={mist} material={mistMat} frustumCulled={false} renderOrder={3} />
      </Struct>
      <Detail>
        {SHELVES.map((y) => (
          <Cy key={y} p={[rack.pos[0], y + 0.42, rack.pos[2] + 0.36]} rad={0.015} h={len * 0.94} c="#2f3a34" r={[0, 0, Math.PI / 2]} metal={0.8} rough={0.3} />
        ))}
        <Cy p={[rack.pos[0] + len / 2 - 0.15, 1.3, rack.pos[2] + 0.36]} rad={0.03} h={2.4} c="#2f3a34" metal={0.8} rough={0.3} />
        {[0.5, 1.5].map((y) => (
          <Cy key={y} p={[tank.pos[0], y, tank.pos[2]]} rad={tank.size[0] / 2 + 0.03} h={0.05} c={STEEL} metal={0.8} rough={0.3} />
        ))}
        {/* 长凳边的盆栽 */}
        {[-0.5, 0.5].map((x) => (
          <group key={x} position={[bench.pos[0] + x, bench.size[1], bench.pos[2]]}>
            <Cy p={[0, 0.08, 0]} rad={0.08} h={0.16} c="#a0522d" metal={0.1} rough={0.9} />
            <Sp p={[0, 0.24, 0]} rad={0.13} c="#3d7a1f" e={PALETTE.hydroGreen} ei={0.4} />
          </group>
        ))}
      </Detail>
    </group>
  );
}

/* ---------------- 厨房 ---------------- */

export function GalleyProps() {
  const stove = furnLocal('galley', 'stove');
  const prep = furnLocal('galley', 'prep_counter');
  const fridge = furnLocal('galley', 'fridge');
  const front = stove.size[2] / 2;
  const wallZ = backLocal('galley', [-1.5, 1.5], [1.4, 2.6]);
  return (
    <group>
      <Struct>
        <group position={stove.pos}>
          <B p={[0, stove.size[1] / 2, 0]} s={stove.size} c="#4a4038" />
          <B p={[0, 0.92, 0]} s={[stove.size[0] + 0.1, 0.05, stove.size[2] + 0.05]} c="#6b7280" metal={0.8} rough={0.3} />
          {[-0.8, 0.1].map((x) => (
            <mesh key={x} position={[x, 0.96, 0.05]} rotation={[-Math.PI / 2, 0, 0]}>
              <ringGeometry args={[0.15, 0.22, 16]} />
              <meshBasicMaterial color="#ff6a1f" toneMapped={false} />
            </mesh>
          ))}
          <B p={[-0.4, 0.42, front + 0.015]} s={[1.0, 0.5, 0.03]} c="#2e2a26" metal={0.6} rough={0.4} />
          <B p={[-0.4, 0.44, front + 0.032]} s={[0.6, 0.22, 0.01]} c="#111" e="#ff6a1f" ei={0.5} />
        </group>
        {/* 排风罩 + 吊柜（贴后墙） */}
        <B p={[-0.4, 1.95, wallZ + 0.3]} s={[1.0, 0.24, 0.6]} c="#6b7280" metal={0.8} rough={0.3} />
        <B p={[-0.4, 1.8, wallZ + 0.36]} s={[1.3, 0.1, 0.72]} c="#6b7280" metal={0.8} rough={0.3} />
        <B p={[-0.4, 1.745, wallZ + 0.36]} s={[0.8, 0.02, 0.3]} c="#111" e={PALETTE.tungsten} ei={2.4} />
        <B p={[0.85, 2.3, wallZ + 0.22]} s={[1.1, 0.6, 0.44]} c="#3a3229" />
        <B p={[fridge.pos[0], fridge.size[1] / 2, fridge.pos[2]]} s={fridge.size} c={CHROME} metal={0.4} rough={0.4} />
        <B p={[prep.pos[0], prep.size[1] / 2, prep.pos[2]]} s={prep.size} c="#4a4038" />
        <B p={[prep.pos[0], prep.size[1] + 0.02, prep.pos[2]]} s={[prep.size[0] + 0.05, 0.04, prep.size[2] + 0.05]} c="#6b7280" metal={0.8} rough={0.3} />
        <Screen p={[0.85, 1.55, wallZ + 0.02]} size={[0.5, 0.32]} color={PALETTE.amber} />
      </Struct>
      <Detail>
        <group position={stove.pos}>
          <B p={[-0.4, 0.74, front + 0.05]} s={[0.7, 0.035, 0.035]} c={CHROME} metal={0.8} rough={0.3} />
          {[0, 1, 2, 3, 4].map((i) => (
            <Cy key={i} p={[0.45 + i * 0.18, 0.78, front + 0.03]} rad={0.04} h={0.05} c="#111" r={[Math.PI / 2, 0, 0]} metal={0.8} rough={0.3} />
          ))}
          <Cy p={[0.1, 1.07, 0.05]} rad={0.18} h={0.2} c="#8a8f98" metal={0.8} rough={0.3} />
          <B p={[0.34, 1.12, 0.05]} s={[0.14, 0.03, 0.04]} c="#111" metal={0.8} rough={0.3} />
        </group>
        {/* 调料架 + 挂杆炊具 */}
        <B p={[-1.25, 1.3, wallZ + 0.08]} s={[0.5, 0.03, 0.14]} c={WARM} />
        {['#9a2a1a', '#c89a2a', '#5a3a1a'].map((c, i) => (
          <Cy key={c} p={[-1.4 + i * 0.15, 1.37, wallZ + 0.08]} rad={0.035} h={0.11} c={c} metal={0.2} rough={0.6} />
        ))}
        <B p={[0.85, 1.25, wallZ + 0.04]} s={[0.8, 0.025, 0.025]} c={CHROME} metal={0.8} rough={0.3} />
        {[0.6, 0.85, 1.1].map((x, i) => (
          <B key={x} p={[x, 1.08 - i * 0.03, wallZ + 0.05]} s={[0.04, 0.3 + i * 0.05, 0.02]} c={CHROME} metal={0.8} rough={0.3} />
        ))}
        <B p={[fridge.pos[0] + 0.3, 1.2, fridge.pos[2] + fridge.size[2] / 2 + 0.03]} s={[0.04, 0.6, 0.04]} c="#111" e={PALETTE.medCyan} ei={1.5} />
      </Detail>
    </group>
  );
}

/* ---------------- 餐厅 · 誓约墙 ---------------- */

export const OATH_TEXT = '船不灭 · 人不绝 · 薪火不熄';
const OATH_SPHERE = new THREE.SphereGeometry(1, 12, 10);

let oathTextCache: { mat: THREE.MeshStandardMaterial; aspect: number } | null = null;
function oathText() {
  if (!oathTextCache) {
    const { texture, aspect } = textTexture(OATH_TEXT, { size: 96, color: '#ffffff', weight: 'bold', padding: 24 });
    const m = new THREE.MeshStandardMaterial({ color: '#ffd27a', map: texture, emissive: '#ffb347', emissiveMap: texture, emissiveIntensity: 1.5, alphaTest: 0.5, metalness: 0.3, roughness: 0.5 });
    m.toneMapped = false;
    oathTextCache = { mat: m, aspect };
  }
  return oathTextCache;
}

export function MessProps() {
  const table = furnLocal('mess', 'table');
  const benches = [furnLocal('mess', 'bench'), furnLocal('mess', 'bench_back')];
  const f = roomFrame('mess');
  const lamp = oathLampMaterial();
  const text = oathText();
  // 誓约墙：正对「誓约墙」机位（世界 x 31.5），贴左舷后墙
  const wallX = 31.5 - f.o[0];
  const wallW = 4.4;
  const wallY = 1.5;
  const wallZ = backLocal('mess', [wallX - wallW / 2, wallX + wallW / 2], [wallY - 1, wallY + 1]) + 0.04;
  const textH = 0.36;
  return (
    <group>
      <Struct>
        <group position={table.pos}>
          <B p={[0, table.size[1] - 0.04, 0]} s={[table.size[0], 0.08, table.size[2]]} c="#6b5640" />
          <B p={[-1.2, 0.37, 0]} s={[0.1, 0.7, 0.8]} c={STEEL} />
          <B p={[1.2, 0.37, 0]} s={[0.1, 0.7, 0.8]} c={STEEL} />
        </group>
        {benches.map((b) => (
          <group key={b.id} position={b.pos}>
            <B p={[0, b.size[1] - 0.03, 0]} s={[b.size[0], 0.06, b.size[2]]} c="#6b5640" />
            {[-b.size[0] / 2 + 0.15, b.size[0] / 2 - 0.15].map((x) => (
              <B key={x} p={[x, (b.size[1] - 0.06) / 2, 0]} s={[0.06, b.size[1] - 0.06, b.size[2] - 0.08]} c={STEEL} metal={0.8} rough={0.3} />
            ))}
          </group>
        ))}
        {/* 吊灯 ×2 */}
        {[-0.6, 0.6].map((x) => (
          <group key={x} position={[table.pos[0] + x, 0, table.pos[2]]}>
            <B p={[0, (f.h + 2.5) / 2, 0]} s={[0.015, f.h - 2.5, 0.015]} c="#111" metal={0.8} rough={0.3} />
            <mesh position={[0, 2.45, 0]} material={mat('#6a5a3a', undefined, 1, 0.8, 0.3)}>
              <cylinderGeometry args={[0.07, 0.24, 0.18, 12, 1, true]} />
            </mesh>
            <Sp p={[0, 2.39, 0]} rad={0.065} c="#fff" e={PALETTE.tungsten} ei={3} />
          </group>
        ))}
        {/* 誓约墙：红墙板 + 上下压条 + 誓词 + 6 盏誓约灯 + 船员色签名条 */}
        <B p={[wallX, wallY, wallZ]} s={[wallW, 1.9, 0.06]} c="#3a0a10" e={PALETTE.oathRed} ei={0.35} />
        <B p={[wallX, wallY + 1.0, wallZ + 0.02]} s={[wallW + 0.2, 0.08, 0.1]} c={STEEL} metal={0.8} rough={0.3} />
        <B p={[wallX, wallY - 1.0, wallZ + 0.02]} s={[wallW + 0.2, 0.08, 0.1]} c={STEEL} metal={0.8} rough={0.3} />
        <mesh position={[wallX, wallY + 0.12, wallZ + 0.035]} material={text.mat}>
          <planeGeometry args={[textH * text.aspect, textH]} />
        </mesh>
        {CREW.map((c, i) => {
          const x = wallX - 1.85 + i * 0.74;
          return (
            <group key={c.id}>
              <mesh geometry={OATH_SPHERE} material={lamp} position={[x, wallY + 0.62, wallZ + 0.09]} scale={0.12} />
              <B p={[x, wallY - 0.5, wallZ + 0.04]} s={[0.5, 0.07, 0.03]} c="#111" e={c.color} ei={1.6} />
            </group>
          );
        })}
      </Struct>
      <Detail>
        <group position={table.pos}>
          {[-0.9, 0.3, 1.2].map((x) =>
            [-0.25, 0.25].map((z) => <Cy key={`${x}${z}`} p={[x, table.size[1] + 0.01, z]} rad={0.12} h={0.015} c="#d8d0c0" metal={0.2} rough={0.5} />),
          )}
          {[-0.5, 0.8].map((x) => (
            <Cy key={x} p={[x, table.size[1] + 0.05, 0.3]} rad={0.04} h={0.09} c="#8a8f98" metal={0.8} rough={0.3} />
          ))}
        </group>
        {CREW.map((c, i) => (
          <Cy key={c.id} p={[wallX - 1.85 + i * 0.74, wallY + 0.62, wallZ + 0.04]} rad={0.17} h={0.04} c={STEEL} r={[Math.PI / 2, 0, 0]} metal={0.8} rough={0.3} />
        ))}
        {CREW.map((c, i) => (
          <Label key={c.id} label={c.name} h={0.09} p={[wallX - 1.85 + i * 0.74, wallY - 0.36, wallZ + 0.035]} />
        ))}
      </Detail>
    </group>
  );
}

/* ---------------- 医疗舱 ---------------- */

export function MedbayProps() {
  const bed = furnLocal('medbay', 'bed');
  const desk = furnLocal('medbay', 'desk');
  const cab = furnLocal('medbay', 'cabinet');
  const wave = waveMaterial();
  const monZ = backLocal('medbay', [-1.3, 0], [1.3, 2.1]) + 0.04;
  const cabFace = cab.pos[0] - cab.size[0] / 2;
  return (
    <group>
      <Struct>
        <group position={bed.pos}>
          <B p={[0, bed.size[1] / 2 + 0.1, 0]} s={[bed.size[0], bed.size[1] - 0.2, bed.size[2]]} c="#cfd6de" metal={0.3} rough={0.4} />
          <B p={[0, 0.74, 0]} s={[1.9, 0.06, 0.85]} c="#e8f4f2" e={PALETTE.medCyan} ei={0.15} />
          <mesh position={[0.1, 0.75, 0]} rotation={[0, Math.PI / 2, 0]}>
            <torusGeometry args={[0.8, 0.06, 8, 24, Math.PI]} />
            <meshStandardMaterial color="#222" emissive={PALETTE.medCyan} emissiveIntensity={2.2} toneMapped={false} />
          </mesh>
          {[-0.8, 0.8].map((z) => (
            <B key={z} p={[0.1, 0.375, z]} s={[0.12, 0.75, 0.12]} c={STEEL} metal={0.8} rough={0.3} />
          ))}
        </group>
        {/* 心电监护屏 */}
        <group position={[-0.65, 1.7, monZ + 0.03]}>
          <B p={[0, 0, -0.03]} s={[1.2, 0.84, 0.05]} c="#1b2029" metal={0.7} rough={0.4} />
          <mesh material={wave}>
            <planeGeometry args={[1.08, 0.72]} />
          </mesh>
        </group>
        <B p={[desk.pos[0], desk.size[1] / 2, desk.pos[2]]} s={desk.size} c="#a9b3bf" metal={0.3} rough={0.5} />
        <Screen p={[desk.pos[0] - 0.1, 1.05, desk.pos[2]]} size={[0.6, 0.36]} r={[0, -Math.PI / 2, 0]} color={PALETTE.medCyan} frame={false} />
        <B p={[cab.pos[0], cab.size[1] / 2, cab.pos[2]]} s={cab.size} c="#d6dde5" metal={0.3} rough={0.4} />
        <B p={[cabFace - 0.01, 2.0, cab.pos[2]]} s={[0.02, 0.3, 0.09]} c="#111" e={PALETTE.oathRed} ei={1.5} />
        <B p={[cabFace - 0.01, 2.0, cab.pos[2]]} s={[0.02, 0.09, 0.3]} c="#111" e={PALETTE.oathRed} ei={1.5} />
      </Struct>
      <Detail>
        <group position={bed.pos}>
          <B p={[-0.8, 0.8, 0]} s={[0.3, 0.07, 0.55]} c="#f2f4f6" metal={0.1} rough={0.8} />
        </group>
        {/* 输液架 */}
        <group position={[bed.pos[0] - 0.9, 0, bed.pos[2] + 0.75]}>
          <Cy p={[0, 0.03, 0]} rad={0.2} h={0.05} c={STEEL} metal={0.8} rough={0.3} />
          <Cy p={[0, 0.9, 0]} rad={0.018} h={1.8} c={CHROME} metal={0.8} rough={0.3} />
          <B p={[0, 1.78, 0]} s={[0.28, 0.02, 0.02]} c={CHROME} metal={0.8} rough={0.3} />
          <B p={[0.1, 1.6, 0]} s={[0.09, 0.16, 0.04]} c="#dff6f2" e={PALETTE.medCyan} ei={0.4} />
        </group>
        {[0.55, 0.95, 1.35].flatMap((y, k) =>
          [0, 1, 2, 3, 4].map((i) => (
            <Cy key={`${y}${i}`} p={[cabFace - 0.04, y + 0.07, cab.pos[2] - 0.5 + i * 0.25]} rad={0.035} h={0.11 + ((i + k) % 3) * 0.03} c={['#f2f4f6', '#c89a2a', '#9a2a1a'][(i + k) % 3]} metal={0.2} rough={0.5} />
          )),
        )}
        {[0.55, 0.95, 1.35].map((y) => (
          <B key={y} p={[cabFace - 0.04, y, cab.pos[2]]} s={[0.08, 0.025, cab.size[2] - 0.1]} c={STEEL} metal={0.8} rough={0.3} />
        ))}
      </Detail>
    </group>
  );
}

/* ---------------- 心理疏导室 ---------------- */

const BOOK_COLORS = ['#7a2a22', '#2a4a6a', '#6a5a2a', '#3a5a3a', '#5a3a5a', '#8a6a3a', '#2a2f38'];

export function CounselProps() {
  const tea = furnLocal('counsel', 'tea_table');
  const shelf = furnLocal('counsel', 'bookshelf');
  const chairs = [furnLocal('counsel', 'armchair_1'), furnLocal('counsel', 'armchair_2')];
  const books = useMemo(() => {
    const out: { x: number; y: number; w: number; h: number; c: string }[] = [];
    const len = shelf.size[0] - 0.2;
    [0.42, 1.12, 1.82].forEach((y, row) => {
      let x = -len / 2;
      let i = row * 7;
      while (x < len / 2 - 0.12) {
        const w = 0.05 + ((i * 37) % 7) * 0.012;
        const h = 0.2 + ((i * 53) % 5) * 0.03;
        if ((i * 13) % 11 !== 0) out.push({ x: x + w / 2, y: y + h / 2, w, h, c: BOOK_COLORS[(i * 5) % BOOK_COLORS.length] });
        x += w + 0.008;
        i++;
      }
    });
    return out;
  }, [shelf.size]);
  const lampPos: [number, number] = [-0.95, -1.9];
  return (
    <group>
      <Struct>
        <Cy p={[tea.pos[0], 0.01, tea.pos[2]]} rad={1.15} h={0.02} c="#5a2e22" rough={1} metal={0} />
        {chairs.map((c, k) => (
          <group key={c.id} position={c.pos} rotation={[0, k ? -Math.PI / 2 : Math.PI / 2, 0]}>
            <B p={[0, 0.3, 0]} s={[0.8, 0.45, 0.7]} c="#7a4a2a" rough={0.9} metal={0.1} />
            <B p={[0, 0.78, -0.3]} s={[0.8, 0.65, 0.16]} c="#7a4a2a" rough={0.9} metal={0.1} />
            <B p={[-0.4, 0.58, 0]} s={[0.12, 0.28, 0.7]} c="#6a3e22" rough={0.9} metal={0.1} />
            <B p={[0.4, 0.58, 0]} s={[0.12, 0.28, 0.7]} c="#6a3e22" rough={0.9} metal={0.1} />
          </group>
        ))}
        <Cy p={[tea.pos[0], tea.size[1] / 2, tea.pos[2]]} rad={tea.size[0] / 2} h={tea.size[1]} c={WARM} />
        <B p={[shelf.pos[0], shelf.size[1] / 2, shelf.pos[2]]} s={shelf.size} c="#4a3828" />
        <group position={[lampPos[0], 0, lampPos[1]]}>
          <Cy p={[0, 0.03, 0]} rad={0.18} h={0.06} c="#2b2f36" metal={0.8} rough={0.3} />
          <Cy p={[0, 0.8, 0]} rad={0.025} h={1.5} c="#b08a3e" metal={0.85} rough={0.3} />
          <mesh position={[0, 1.55, 0]} material={mat('#3a2a18', PALETTE.tungsten, 1.2)}>
            <cylinderGeometry args={[0.13, 0.2, 0.28, 12, 1, true]} />
          </mesh>
          <Sp p={[0, 1.5, 0]} rad={0.07} c="#fff" e={PALETTE.tungsten} ei={3} />
        </group>
      </Struct>
      <Detail>
        {books.map((b, i) => (
          <B key={i} p={[shelf.pos[0] + b.x, b.y, shelf.pos[2] + 0.1]} s={[b.w, b.h, 0.16]} c={b.c} rough={0.9} metal={0.05} />
        ))}
        {[0.4, 1.1, 1.8].map((y) => (
          <B key={y} p={[shelf.pos[0], y, shelf.pos[2] + 0.15]} s={[shelf.size[0], 0.03, 0.08]} c="#3a2818" />
        ))}
        <Cy p={[tea.pos[0], tea.size[1] + 0.12, tea.pos[2]]} rad={0.03} h={0.24} c={STEEL} />
        <Sp p={[tea.pos[0], tea.size[1] + 0.3, tea.pos[2]]} rad={0.1} c="#fff" e={PALETTE.tungsten} ei={4} />
        <Cy p={[tea.pos[0] + 0.12, tea.size[1] + 0.04, tea.pos[2]]} rad={0.04} h={0.08} c="#e8e4d8" metal={0.2} rough={0.5} />
      </Detail>
    </group>
  );
}

/* ---------------- 公共卫浴 ---------------- */

export function WashroomProps() {
  const stalls = [furnLocal('washroom', 'stall_1'), furnLocal('washroom', 'stall_2')];
  const sink = furnLocal('washroom', 'sink');
  const f = roomFrame('washroom');
  return (
    <group>
      <Struct>
        {stalls.map((s) => (
          <group key={s.id} position={s.pos}>
            {/* 隔板（两侧 + 后）+ 磨砂前板（半高，露出淋浴喷头） */}
            <B p={[-s.size[0] / 2 + 0.03, s.size[1] / 2, 0]} s={[0.05, s.size[1], s.size[2]]} c="#8a96a3" metal={0.3} rough={0.4} />
            <B p={[s.size[0] / 2 - 0.03, s.size[1] / 2, 0]} s={[0.05, s.size[1], s.size[2]]} c="#8a96a3" metal={0.3} rough={0.4} />
            <B p={[0, 1.15, s.size[2] / 2 - 0.02]} s={[s.size[0] - 0.08, 1.5, 0.03]} c="#c8d6e0" e="#b8d8ee" ei={0.25} metal={0.1} rough={0.2} />
            <B p={[0, 0.03, 0]} s={[s.size[0] - 0.06, 0.06, s.size[2] - 0.06]} c="#5a6578" metal={0.6} rough={0.4} />
          </group>
        ))}
        <group position={sink.pos}>
          <B p={[0, sink.size[1] / 2, 0]} s={sink.size} c="#d6dde5" metal={0.3} rough={0.4} />
          {/* 镜子挂在船首侧隔墙（朝 −x） */}
          <B p={[0.15, 1.55, 0]} s={[0.03, 0.6, 0.5]} c="#9fb8cf" e="#cfe3f2" ei={0.3} metal={0.9} rough={0.05} />
        </group>
        {/* 毛巾架（船尾侧隔墙）+ 排风格栅（天花） */}
        <B p={[f.x[0] + 0.12, 1.2, 0.5]} s={[0.04, 0.04, 0.7]} c={CHROME} metal={0.8} rough={0.3} />
        <B p={[0, f.h - 0.03, 0.6]} s={[0.6, 0.04, 0.6]} c="#2a2f38" metal={0.7} rough={0.4} />
      </Struct>
      <Detail>
        {stalls.map((s) => (
          <group key={s.id} position={s.pos}>
            <Cy p={[0, 2.0, -s.size[2] / 2 + 0.12]} rad={0.07} h={0.04} c={CHROME} metal={0.8} rough={0.3} />
            <B p={[0, 2.05, -s.size[2] / 2 + 0.07]} s={[0.03, 0.03, 0.12]} c={CHROME} metal={0.8} rough={0.3} />
          </group>
        ))}
        <Label label="SHOWER" h={0.08} p={[0, 2.2, stalls[0].pos[2] + stalls[0].size[2] / 2]} />
        <Cy p={[sink.pos[0], sink.size[1] + 0.02, sink.pos[2]]} rad={0.14} h={0.03} c="#f2f4f6" metal={0.2} rough={0.3} />
        <B p={[sink.pos[0] + 0.12, sink.size[1] + 0.12, sink.pos[2]]} s={[0.03, 0.2, 0.03]} c={CHROME} metal={0.8} rough={0.3} />
        {[0.25, 0.75].map((z, i) => (
          <B key={z} p={[f.x[0] + 0.16, 1.0, z]} s={[0.04, 0.4, 0.3]} c={['#c8a23a', '#5a7ab8'][i]} rough={0.9} metal={0} />
        ))}
        {[-0.2, -0.07, 0.07, 0.2].map((x) => (
          <B key={x} p={[x, f.h - 0.06, 0.6]} s={[0.04, 0.02, 0.5]} c="#111" metal={0.7} rough={0.4} />
        ))}
      </Detail>
    </group>
  );
}
