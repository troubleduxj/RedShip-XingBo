/* ============================================================
   封锁舱道具（舱内局部坐标；两舱都不可进入，没有锚点）：
   - escape_bay：2 个逃生舱（圆柱舱体，各 3 座，舱门朝左舷弹射口，船尾端检修口敞开可见座椅）。
     01 完好、绿灯；02 受损：舱体变形歪斜、灼痕、红色故障灯闪烁（faultLampMaterial）
   - vault：三区冷蓝储存罐（基因库 / 冷冻胚胎 / 种子样本，InstancedMesh）、左端文明档案机柜、
     右端纪念墙（210 个名字细行文字贴图）、长明灯（暖色呼吸）、
     x ≈ 18.2 右舷下角破口：附近储存罐熄灭结霜 + 霜地贴 + 翘起的破损板、升降井停靠口 4 根红横杆
   ============================================================ */
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { INTERIOR, PALETTE, type Vec3 } from '../../../ship.config';
import { Label, memorialMaterial } from '../../decks/decor';
import { B, Cy, Sp, UNIT_CYL } from '../../decks/primitives';
import { roomFrame } from '../layout';
import { DARK, Detail, STEEL, Struct } from './common';
import { eternalLampMaterial, faultLampMaterial } from './shaders';

/* ---------------- 逃生舱坞 ---------------- */

const POD = { r: 0.85, len: 1.8, y: 1.05, z: 0.4 };
const podShell = new THREE.MeshStandardMaterial({ color: '#c9ced6', metalness: 0.6, roughness: 0.4, side: THREE.DoubleSide });
const podShellBurnt = new THREE.MeshStandardMaterial({ color: '#7d746c', metalness: 0.5, roughness: 0.75, side: THREE.DoubleSide });
const POD_GEO = new THREE.CylinderGeometry(POD.r, POD.r, POD.len, 20, 1, true).rotateX(Math.PI / 2);

function Pod({ x, damaged }: { x: number; damaged: boolean }) {
  // 受损舱：整体歪斜、船尾检修口框变形
  const rot: Vec3 = damaged ? [0.05, 0.08, -0.06] : [0, 0, 0];
  const lamp = damaged ? faultLampMaterial() : null;
  return (
    <group position={[x, POD.y, POD.z]} rotation={rot}>
      <Struct>
        <mesh geometry={POD_GEO} material={damaged ? podShellBurnt : podShell} />
        {/* 舱门（左舷 −z 端，朝弹射口）+ 加强环 */}
        <Cy p={[0, 0, -POD.len / 2]} rad={POD.r} h={0.08} c={damaged ? '#5a524a' : '#8a929c'} r={[Math.PI / 2, 0, 0]} metal={0.7} rough={0.4} />
        {[-POD.len / 2 + 0.2, POD.len / 2 - 0.05].map((z) => (
          <mesh key={z} position={[0, 0, z]} scale={damaged && z > 0 ? [1.06, 0.9, 1] : [1, 1, 1]}>
            <torusGeometry args={[POD.r + 0.02, 0.05, 6, 24]} />
            <meshStandardMaterial color="#5a6578" metalness={0.8} roughness={0.3} />
          </mesh>
        ))}
        {/* 3 座（背向检修口，面向舱门） */}
        {[-0.45, 0, 0.45].map((sx) => (
          <group key={sx} position={[sx, -0.35, 0.1]}>
            <B p={[0, 0, 0]} s={[0.36, 0.1, 0.4]} c="#2c3444" />
            <B p={[0, 0.35, 0.2]} s={[0.36, 0.6, 0.08]} c="#2c3444" />
          </group>
        ))}
        <B p={[0, -0.47, 0]} s={[1.5, 0.05, POD.len - 0.1]} c={DARK} metal={0.7} rough={0.4} />
        {damaged && lamp ? (
          <mesh position={[0, POD.r + 0.06, POD.len / 2 - 0.3]} material={lamp}>
            <boxGeometry args={[0.18, 0.08, 0.18]} />
          </mesh>
        ) : (
          <B p={[0, POD.r + 0.06, POD.len / 2 - 0.3]} s={[0.18, 0.08, 0.18]} c="#111" e="#33FF66" ei={3} />
        )}
      </Struct>
      <Detail>
        <Label label={damaged ? 'ESCAPE 02' : 'ESCAPE 01'} h={0.12} p={[0, POD.r * 0.55, POD.len / 2 + 0.01]} />
        {damaged &&
          // 灼痕：舱体外侧的焦黑斑块
          [[0.6, 0.45, -0.3, 0.5], [-0.7, 0.2, 0.2, 0.7], [0.3, -0.6, 0.6, 0.4]].map(([px, py, pz, s], i) => (
            <B key={i} p={[px * 1.02, py * 1.02, pz]} s={[0.04 + Math.abs(py) * s * 0.5, 0.04 + Math.abs(px) * s * 0.5, s]} c="#140e0a" rough={1} metal={0} />
          ))}
        {[-0.45, 0, 0.45].map((sx) => (
          <B key={sx} p={[sx, -0.05, 0.12]} s={[0.3, 0.06, 0.04]} c={damaged ? '#3a1a1a' : PALETTE.amber} e={damaged ? undefined : PALETTE.amber} ei={0.6} />
        ))}
      </Detail>
    </group>
  );
}

export function EscapeBayProps() {
  return (
    <group>
      <Pod x={-1.3} damaged={false} />
      <Pod x={1.3} damaged />
      <Struct>
        {/* 弹射口导轨（舱门前方，贴左舷） */}
        {[-1.3, 1.3].map((x) => (
          <B key={x} p={[x, 0.08, -0.35]} s={[1.6, 0.06, 0.3]} c={STEEL} metal={0.8} rough={0.3} />
        ))}
      </Struct>
      <Detail>
        <Label label="LOCKED" h={0.12} p={[0, 2.5, 2.1]} />
        <Label label="POD" h={0.12} p={[-1.3, 2.05, POD.z + POD.len / 2 + 0.02]} />
      </Detail>
    </group>
  );
}

/* ---------------- 火种库 ---------------- */

const TANK = { r: 0.28, h: 1.3, band: 0.12 };
interface Tank {
  x: number;
  z: number;
  zone: 0 | 1 | 2;
  dead: boolean;
}

/** 储存罐排布：后两排 + 前排（前排止于升降井停靠口之前）；破口 frostRadius 内的罐熄灭结霜 */
function tankLayout(): Tank[] {
  const f = roomFrame('vault');
  const V = INTERIOR.vault;
  const bx = V.breach[0] - f.o[0];
  const bz = V.breach[2] - f.o[2];
  const out: Tank[] = [];
  const zoneOf = (x: number): 0 | 1 | 2 => (x < -2.2 ? 0 : x < 1.6 ? 1 : 2);
  for (const z of [-3.2, -2.35]) for (let x = -5.6; x <= 4.4 + 1e-6; x += 0.8) out.push({ x, z, zone: zoneOf(x), dead: false });
  for (let x = -5.6; x <= 3.2 + 1e-6; x += 0.8) out.push({ x, z: 2.7, zone: zoneOf(x), dead: Math.hypot(x - bx, 2.7 - bz) < V.frostRadius });
  return out;
}

const ZONE_GLOW = ['#7fd8ff', '#9fb8ff', '#8fffe0'];
const ZONE_LABEL = ['GENE', 'EMBRYO', 'SEED'];

function Tanks() {
  const tanks = useMemo(tankLayout, []);
  const lit = tanks.filter((t) => !t.dead);
  const dead = tanks.filter((t) => t.dead);
  const body = useRef<THREE.InstancedMesh>(null);
  const band = useRef<THREE.InstancedMesh>(null);
  const frost = useRef<THREE.InstancedMesh>(null);
  const mats = useMemo(
    () => ({
      body: new THREE.MeshStandardMaterial({ color: '#3a5a72', metalness: 0.7, roughness: 0.35 }),
      // instanceColor 只乘底色：发光带用 MeshBasic（不受光、不色调映射，Bloom 拾取）
      band: new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }),
      frost: new THREE.MeshStandardMaterial({ color: PALETTE.frost, metalness: 0.1, roughness: 0.95, emissive: '#5a7a90', emissiveIntensity: 0.15 }),
    }),
    [],
  );
  useLayoutEffect(() => {
    const o = new THREE.Object3D();
    const c = new THREE.Color();
    lit.forEach((t, i) => {
      o.position.set(t.x, TANK.h / 2, t.z);
      o.scale.set(TANK.r, TANK.h, TANK.r);
      o.updateMatrix();
      body.current!.setMatrixAt(i, o.matrix);
      o.position.set(t.x, TANK.h * 0.62, t.z);
      o.scale.set(TANK.r + 0.012, TANK.band, TANK.r + 0.012);
      o.updateMatrix();
      band.current!.setMatrixAt(i, o.matrix);
      band.current!.setColorAt(i, c.set(ZONE_GLOW[t.zone]).multiplyScalar(2.2));
    });
    dead.forEach((t, i) => {
      o.position.set(t.x, TANK.h / 2, t.z);
      o.scale.set(TANK.r + 0.02, TANK.h + 0.02, TANK.r + 0.02);
      o.updateMatrix();
      frost.current!.setMatrixAt(i, o.matrix);
    });
    for (const m of [body.current!, band.current!, frost.current!]) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      m.computeBoundingSphere();
    }
  }, [lit, dead]);
  return (
    <>
      <instancedMesh ref={body} args={[UNIT_CYL, mats.body, lit.length]} />
      <instancedMesh ref={band} args={[UNIT_CYL, mats.band, lit.length]} />
      <instancedMesh ref={frost} args={[UNIT_CYL, mats.frost, dead.length]} />
    </>
  );
}

export function VaultProps() {
  const f = roomFrame('vault');
  const V = INTERIOR.vault;
  const bx = V.breach[0] - f.o[0];
  const bz = V.breach[2] - f.o[2];
  const memX = 25.0 - f.o[0];
  const backZ = f.z[0] + 0.05;
  const barY = V.barY - f.o[1];
  const tanks = useMemo(tankLayout, []);
  return (
    <group>
      <Struct>
        <Tanks />
        {/* 罐座导轨 */}
        {[-3.2, -2.35, 2.7].map((z) => (
          <B key={z} p={[-0.6, 0.04, z]} s={[z > 0 ? 9.6 : 11.0, 0.08, 0.7]} c={DARK} metal={0.7} rough={0.4} />
        ))}
        {/* 左端（船尾 x ≈ 12.5）文明档案机柜 */}
        {[-3.0, -1.85, 1.15, 2.3].map((z) => (
          <group key={z} position={[f.x[0] + 0.45, 0, z]}>
            <B p={[0, 0.85, 0]} s={[0.6, 1.7, 1.0]} c="#2c3038" metal={0.6} rough={0.5} />
            {[0.4, 0.8, 1.2].map((y) => (
              <B key={y} p={[0.31, y, 0]} s={[0.02, 0.3, 0.86]} c="#3a404a" metal={0.7} rough={0.4} />
            ))}
          </group>
        ))}
        {/* 右端纪念墙（210 个名字）+ 长明灯 */}
        <B p={[memX, 0.95, backZ + 0.02]} s={[2.0, 1.55, 0.04]} c="#1a1410" metal={0.5} rough={0.5} />
        <mesh position={[memX, 0.95, backZ + 0.045]} material={memorialMaterial()}>
          <planeGeometry args={[1.86, 0.93]} />
        </mesh>
        <group position={[memX, 0, backZ + 0.9]}>
          <Cy p={[0, 0.35, 0]} rad={0.08} h={0.7} c={STEEL} metal={0.8} rough={0.3} />
          <Cy p={[0, 0.72, 0]} rad={0.16} h={0.05} c="#3a2f26" metal={0.8} rough={0.35} />
          <mesh position={[0, 0.85, 0]} scale={[0.09, 0.13, 0.09]} material={eternalLampMaterial()}>
            <sphereGeometry args={[1, 14, 10]} />
          </mesh>
        </group>
        {/* 破口：右舷下角翘起的破损板 + 霜地贴 */}
        <mesh position={[bx, 0.012, bz - 0.3]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[V.frostRadius * 0.85, 28]} />
          <meshStandardMaterial color={PALETTE.frost} emissive="#8fb8d8" emissiveIntensity={0.2} metalness={0.1} roughness={0.95} />
        </mesh>
        {[[-0.4, 0.25, 0.6, 0.5], [0.3, 0.15, -0.5, 0.35], [0.05, 0.4, 0.2, 0.25]].map(([dx, y, rz, s], i) => (
          <B key={i} p={[bx + dx, y, bz + 0.15]} s={[s, 0.04, s * 0.7]} c="#2a2e34" metal={0.6} rough={0.6} r={[0.9, 0.2 * i, rz]} />
        ))}
        {/* 天花暗冷色自发光灯带（P5 FEAT-006：V-01 / V-02 顶部大块死黑，只用 emissive，不加动态光） */}
        {[-2.8, -0.6, 1.6].map((z) => (
          <B key={`ceil${z}`} p={[-0.6, f.h - 0.06, z]} s={[f.x[1] - f.x[0] - 1.6, 0.03, 1.4]} c="#16222e" e="#2a4660" ei={0.8} metal={0.2} rough={0.8} />
        ))}
        {/* 升降井停靠口（天花）：4 根红色封锁横杆 */}
        {V.barZ.map((z) => (
          <B key={z} p={[24.75 - f.o[0], barY, z - f.o[2]]} s={[2.3, 0.1, 0.1]} c={PALETTE.oathRed} e={PALETTE.oathRed} ei={0.8} />
        ))}
      </Struct>
      <Detail>
        {[0, 1, 2].map((zn) => {
          const xs = tanks.filter((t) => t.zone === zn && t.z < 0).map((t) => t.x);
          const x = (Math.min(...xs) + Math.max(...xs)) / 2;
          return <Label key={zn} label={ZONE_LABEL[zn]} h={0.1} p={[x, 1.65, backZ + 0.02]} />;
        })}
        <Label label="ARCHIVE" h={0.1} p={[f.x[0] + 0.76, 1.55, -0.35]} r={[0, Math.PI / 2, 0]} />
        {[-3.0, -1.85, 1.15, 2.3].map((z) =>
          [0.3, 0.7, 1.1].map((y, k) => <B key={`${z}${y}`} p={[f.x[0] + 0.77, y + 0.3, z + 0.35]} s={[0.01, 0.03, 0.05]} c="#111" e={k === 1 ? PALETTE.amber : PALETTE.crtGreen} ei={2} />),
        )}
        <Sp p={[memX, 1.8, backZ + 0.06]} rad={0.04} c="#111" e={PALETTE.amber} ei={2} />
        {/* 熄灭罐顶的霜堆 */}
        {tanks
          .filter((t) => t.dead)
          .map((t, i) => (
            <Sp key={i} p={[t.x, TANK.h + 0.03, t.z]} rad={0.2} c={PALETTE.frost} />
          ))}
      </Detail>
    </group>
  );
}
