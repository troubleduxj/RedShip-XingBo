/* Vault v2 - sealed seed hold: cryo tanks, archive racks, memorial plate, breach frost, mess-tier cove. Heavy metal, no residential. */
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { INTERIOR, PALETTE } from '../../../ship.config';
import { Label } from '../../decks/decor';
import { B, Cy, Sp, UNIT_CYL } from '../../decks/primitives';
import { roomFrame } from '../../interior/layout';
import { Detail, Struct } from '../../interior/props/common';
import { V2 } from '../materials';

const TANK = { r: 0.28, h: 1.3, band: 0.12 };
const ZONE_GLOW = ['#7fd8ff', '#9fb8ff', '#8fffe0'] as const;
const ZONE_LABEL = ['GENE', 'EMBRYO', 'SEED'] as const;

interface Tank {
  x: number;
  z: number;
  zone: 0 | 1 | 2;
  dead: boolean;
}

function BoltedDeck({ x0, x1, z0, z1 }: { x0: number; x1: number; z0: number; z1: number }) {
  const tiles: Array<[number, number]> = [];
  for (let x = x0 + 0.6; x <= x1 - 0.6; x += 1.15) {
    for (let z = z0 + 0.55; z <= z1 - 0.45; z += 1.1) tiles.push([x, z]);
  }
  return (
    <group>
      {tiles.map(([x, z], i) => (
        <group key={i} position={[x, 0.012, z]}>
          <B p={[0, 0, 0]} s={[1.05, 0.02, 1.0]} c={V2.floor} metal={0.75} rough={0.42} />
          {([-0.42, 0.42] as const).flatMap((dx) =>
            ([-0.4, 0.4] as const).map((dz) => (
              <Cy key={`${dx}${dz}`} p={[dx, 0.02, dz]} rad={0.03} h={0.016} c={V2.bolt} metal={0.9} rough={0.25} />
            )),
          )}
        </group>
      ))}
    </group>
  );
}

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

function TanksV2() {
  const tanks = useMemo(tankLayout, []);
  const lit = tanks.filter((t) => !t.dead);
  const dead = tanks.filter((t) => t.dead);
  const body = useRef<THREE.InstancedMesh>(null);
  const band = useRef<THREE.InstancedMesh>(null);
  const frost = useRef<THREE.InstancedMesh>(null);
  const mats = useMemo(
    () => ({
      body: new THREE.MeshStandardMaterial({ color: '#4a6070', metalness: 0.72, roughness: 0.38 }),
      band: new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }),
      frost: new THREE.MeshStandardMaterial({
        color: PALETTE.frost,
        metalness: 0.1,
        roughness: 0.95,
        emissive: '#5a7a90',
        emissiveIntensity: 0.15,
      }),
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
      band.current!.setColorAt(i, c.set(ZONE_GLOW[t.zone]).multiplyScalar(2.0));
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

export function VaultV2() {
  const f = roomFrame('vault');
  const V = INTERIOR.vault;
  const bx = V.breach[0] - f.o[0];
  const bz = V.breach[2] - f.o[2];
  const memX = 25.0 - f.o[0];
  const backZ = f.z[0] + 0.05;
  const barY = V.barY - f.o[1];
  const spanX = f.x[1] - f.x[0] - 1.2;
  const tanks = useMemo(tankLayout, []);

  return (
    <group>
      <Struct>
        <BoltedDeck x0={f.x[0]} x1={f.x[1]} z0={f.z[0]} z1={f.z[1]} />
        <TanksV2 />
        {([-3.2, -2.35, 2.7] as const).map((z) => (
          <B key={z} p={[-0.6, 0.04, z]} s={[z > 0 ? 9.6 : 11.0, 0.08, 0.7]} c={V2.metalDark} metal={0.75} rough={0.4} />
        ))}
        {/* port archive racks */}
        {([-3.0, -1.85, 1.15, 2.3] as const).map((z) => (
          <group key={z} position={[f.x[0] + 0.45, 0, z]}>
            <B p={[0, 0.85, 0]} s={[0.6, 1.7, 1.0]} c={V2.metalDark} metal={0.7} rough={0.4} />
            {[0.4, 0.8, 1.2].map((y) => (
              <B key={y} p={[0.31, y, 0]} s={[0.02, 0.3, 0.86]} c={V2.metalMid} metal={0.8} rough={0.32} />
            ))}
            <B p={[0.32, 1.55, 0]} s={[0.03, 0.04, 0.7]} c="#111" e={PALETTE.medCyan} ei={2.0} />
          </group>
        ))}
        {/* aft bulkhead + conduit */}
        <B p={[0, 1.35, backZ]} s={[spanX, 2.5, 0.05]} c={V2.metalMid} metal={0.65} rough={0.38} />
        <B p={[0, 0.08, backZ + 0.03]} s={[spanX - 0.4, 0.14, 0.05]} c={V2.metalLight} metal={0.8} rough={0.3} />
        {([-spanX / 2 + 0.4, -spanX / 4, 0, spanX / 4, spanX / 2 - 0.4] as const).map((x) => (
          <B key={x} p={[x, 1.4, backZ + 0.05]} s={[0.07, 2.5, 0.05]} c={V2.metalLight} metal={0.85} rough={0.28} />
        ))}
        <Cy p={[0, Math.min(f.h - 0.35, 2.55), backZ + 0.14]} rad={0.045} h={spanX - 0.5} c={V2.metalLight} metal={0.9} rough={0.25} r={[0, 0, Math.PI / 2]} />
        {/* memorial plate + eternal lamp */}
        <B p={[memX, 0.95, backZ + 0.02]} s={[2.0, 1.55, 0.05]} c={V2.panel} metal={0.55} rough={0.45} />
        <B p={[memX, 0.95, backZ + 0.05]} s={[1.7, 1.2, 0.02]} c="#1a2028" metal={0.4} rough={0.55} />
        <B p={[memX, 1.55, backZ + 0.06]} s={[1.5, 0.03, 0.02]} c="#111" e={V2.amberWarm} ei={1.6} />
        <group position={[memX, 0, backZ + 0.9]}>
          <Cy p={[0, 0.35, 0]} rad={0.08} h={0.7} c={V2.metalLight} metal={0.85} rough={0.28} />
          <Cy p={[0, 0.72, 0]} rad={0.16} h={0.05} c={V2.metalMid} metal={0.8} rough={0.35} />
          <Sp p={[0, 0.88, 0]} rad={0.09} c="#fff" e={V2.amberWarm} ei={2.6} />
        </group>
        {/* breach frost + warped plates */}
        <mesh position={[bx, 0.012, bz - 0.3]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[V.frostRadius * 0.85, 28]} />
          <meshStandardMaterial color={PALETTE.frost} emissive="#8fb8d8" emissiveIntensity={0.2} metalness={0.1} roughness={0.95} />
        </mesh>
        {([[-0.4, 0.25, 0.6, 0.5], [0.3, 0.15, -0.5, 0.35], [0.05, 0.4, 0.2, 0.25]] as const).map(([dx, y, rz, s], i) => (
          <B key={i} p={[bx + dx, y, bz + 0.15]} s={[s, 0.04, s * 0.7]} c={V2.metalDark} metal={0.65} rough={0.55} r={[0.9, 0.2 * i, rz]} />
        ))}
        {/* sealed lift bars */}
        {V.barZ.map((z) => (
          <B key={z} p={[24.75 - f.o[0], barY, z - f.o[2]]} s={[2.3, 0.1, 0.1]} c={PALETTE.oathRed} e={V2.emergencyRed} ei={1.2} />
        ))}
        {/* mess-tier cove + Sp (≤8) */}
        <B p={[-0.6, Math.min(f.h - 0.08, 2.85), 0]} s={[spanX, 0.05, 0.12]} c={V2.amber} e={V2.amberWarm} ei={3.4} />
        <B p={[-0.6, 0.08, 0]} s={[spanX - 0.6, 0.03, 0.07]} c={V2.amber} e={V2.amberWarm} ei={2.4} />
        <B p={[-0.6, Math.min(f.h - 0.2, 2.7), backZ + 0.03]} s={[spanX - 0.8, 0.03, 0.04]} c={PALETTE.medCyan} e={PALETTE.medCyan} ei={2.0} />
        {([-3.5, 2.2] as const).map((lx) => (
          <group key={lx}>
            <Cy p={[lx, Math.min(f.h - 0.18, 2.72), -0.4]} rad={0.11} h={0.05} c={V2.metalMid} metal={0.75} rough={0.35} />
            <Sp p={[lx, Math.min(f.h - 0.26, 2.62), -0.4]} rad={0.04} c="#fff" e={V2.amberWarm} ei={3.8} />
          </group>
        ))}
      </Struct>
      <Detail>
        {[0, 1, 2].map((zn) => {
          const xs = tanks.filter((t) => t.zone === zn && t.z < 0).map((t) => t.x);
          if (!xs.length) return null;
          const x = (Math.min(...xs) + Math.max(...xs)) / 2;
          return <Label key={zn} label={ZONE_LABEL[zn]} h={0.1} p={[x, 1.65, backZ + 0.02]} />;
        })}
        <Label label="ARCHIVE" h={0.1} p={[f.x[0] + 0.76, 1.7, -0.35]} r={[0, Math.PI / 2, 0]} />
        <Label label="VAULT" h={0.12} p={[0, Math.min(f.h - 0.35, 2.55), backZ + 0.06]} />
        {([-3.0, -1.85, 1.15, 2.3] as const).map((z) =>
          [0.3, 0.7, 1.1].map((y, k) => (
            <B key={`${z}${y}`} p={[f.x[0] + 0.77, y + 0.3, z + 0.35]} s={[0.01, 0.03, 0.05]} c="#111" e={k === 1 ? PALETTE.amber : PALETTE.crtGreen} ei={2} />
          )),
        )}
        {tanks
          .filter((t) => t.dead)
          .map((t, i) => (
            <Sp key={i} p={[t.x, TANK.h + 0.03, t.z]} rad={0.18} c={PALETTE.frost} />
          ))}
      </Detail>
    </group>
  );
}
