/* Escape bay v2 - sealed life-pod dock: bolted deck, twin pods, launch rails, mess-tier cove. No residential. */
import * as THREE from 'three';
import { PALETTE } from '../../../ship.config';
import { Label } from '../../decks/decor';
import { B, Cy, Sp } from '../../decks/primitives';
import { roomFrame } from '../../interior/layout';
import { Detail, Struct } from '../../interior/props/common';
import { V2 } from '../materials';
import { EscapeBayGlb } from './EscapeBayGlb';

const USE_GLB = true;

const POD = { r: 0.85, len: 1.8, y: 1.05, z: 0.4 };

function BoltedDeck({ x0, x1, z0, z1 }: { x0: number; x1: number; z0: number; z1: number }) {
  const tiles: Array<[number, number]> = [];
  for (let x = x0 + 0.55; x <= x1 - 0.55; x += 1.1) {
    for (let z = z0 + 0.5; z <= z1 - 0.4; z += 1.05) tiles.push([x, z]);
  }
  return (
    <group>
      {tiles.map(([x, z], i) => (
        <group key={i} position={[x, 0.012, z]}>
          <B p={[0, 0, 0]} s={[1.02, 0.02, 0.98]} c={V2.floor} metal={0.75} rough={0.42} />
          {([-0.4, 0.4] as const).flatMap((dx) =>
            ([-0.38, 0.38] as const).map((dz) => (
              <Cy key={`${dx}${dz}`} p={[dx, 0.02, dz]} rad={0.03} h={0.016} c={V2.bolt} metal={0.9} rough={0.25} />
            )),
          )}
        </group>
      ))}
    </group>
  );
}

function PodV2({ x, damaged }: { x: number; damaged: boolean }) {
  const shell = damaged ? '#6a6058' : V2.metalLight;
  const ring = damaged ? '#5a524a' : V2.metalMid;
  const rot: [number, number, number] = damaged ? [0.05, 0.08, -0.06] : [0, 0, 0];
  return (
    <group position={[x, POD.y, POD.z]} rotation={rot}>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[POD.r, POD.r, POD.len, 20, 1, true]} />
        <meshStandardMaterial color={shell} metalness={damaged ? 0.45 : 0.7} roughness={damaged ? 0.72 : 0.35} side={THREE.DoubleSide} />
      </mesh>
      <Cy p={[0, 0, -POD.len / 2]} rad={POD.r} h={0.08} c={ring} metal={0.75} rough={0.4} r={[Math.PI / 2, 0, 0]} />
      {([-POD.len / 2 + 0.2, POD.len / 2 - 0.05] as const).map((z) => (
        <mesh key={z} position={[0, 0, z]} scale={damaged && z > 0 ? [1.06, 0.9, 1] : [1, 1, 1]}>
          <torusGeometry args={[POD.r + 0.02, 0.05, 6, 24]} />
          <meshStandardMaterial color={V2.metalMid} metalness={0.85} roughness={0.28} />
        </mesh>
      ))}
      <B p={[0, -0.47, 0]} s={[1.5, 0.05, POD.len - 0.1]} c={V2.metalDark} metal={0.75} rough={0.4} />
      {([-0.45, 0, 0.45] as const).map((sx) => (
        <group key={sx} position={[sx, -0.35, 0.1]}>
          <B p={[0, 0, 0]} s={[0.36, 0.1, 0.4]} c={V2.panel} metal={0.35} rough={0.55} />
          <B p={[0, 0.35, 0.2]} s={[0.36, 0.6, 0.08]} c={V2.panel} metal={0.35} rough={0.55} />
          <B p={[0, -0.05, 0.12]} s={[0.3, 0.06, 0.04]} c={damaged ? '#3a1a1a' : V2.amber} e={damaged ? undefined : V2.amberWarm} ei={damaged ? 0 : 1.4} />
        </group>
      ))}
      {damaged ? (
        <B p={[0, POD.r + 0.06, POD.len / 2 - 0.3]} s={[0.18, 0.08, 0.18]} c="#111" e={V2.emergencyRed} ei={3.2} />
      ) : (
        <B p={[0, POD.r + 0.06, POD.len / 2 - 0.3]} s={[0.18, 0.08, 0.18]} c="#111" e={PALETTE.crtGreen} ei={3.0} />
      )}
      {damaged &&
        (
          [
            [0.6, 0.45, -0.3, 0.5],
            [-0.7, 0.2, 0.2, 0.7],
            [0.3, -0.6, 0.6, 0.4],
          ] as const
        ).map(([px, py, pz, s], i) => (
          <B key={i} p={[px * 1.02, py * 1.02, pz]} s={[0.04 + Math.abs(py) * s * 0.5, 0.04 + Math.abs(px) * s * 0.5, s]} c="#140e0a" rough={1} metal={0} />
        ))}
    </group>
  );
}

export function EscapeBayV2() {
  const f = roomFrame('escape_bay');
  const spanX = f.x[1] - f.x[0] - 0.3;
  const aftZ = f.z[1] - 0.08;
  const fwdZ = f.z[0] + 0.08;

  return (
    <group>
      {USE_GLB ? (
        <Struct>
          <EscapeBayGlb />
        </Struct>
      ) : (
        <>
      <Struct>
        <BoltedDeck x0={f.x[0]} x1={f.x[1]} z0={f.z[0]} z1={f.z[1]} />

        {/* Aft bulkhead liner + ribs + conduit */}
        <B p={[0, 1.2, aftZ]} s={[spanX, 2.3, 0.04]} c={V2.metalMid} metal={0.65} rough={0.38} />
        <B p={[0, 0.08, aftZ + 0.02]} s={[spanX - 0.2, 0.14, 0.05]} c={V2.metalLight} metal={0.8} rough={0.3} />
        {[-spanX / 2 + 0.25, -0.9, 0.9, spanX / 2 - 0.25].map((x) => (
          <B key={x} p={[x, 1.25, aftZ + 0.03]} s={[0.06, 2.35, 0.05]} c={V2.metalLight} metal={0.85} rough={0.28} />
        ))}
        <Cy p={[0, Math.min(f.h - 0.35, 2.45), aftZ + 0.14]} rad={0.05} h={spanX - 0.5} c={V2.metalLight} metal={0.9} rough={0.25} r={[0, 0, Math.PI / 2]} />
        {[-1.2, 0, 1.2].map((x) => (
          <Cy key={x} p={[x, Math.min(f.h - 0.35, 2.45), aftZ + 0.14]} rad={0.11} h={0.05} c={V2.bolt} metal={0.9} rough={0.25} r={[0, 0, Math.PI / 2]} />
        ))}

        {/* Launch rails toward port (-z) */}
        {([-1.3, 1.3] as const).map((x) => (
          <group key={x}>
            <B p={[x, 0.08, -0.35]} s={[1.55, 0.06, 0.32]} c={V2.metalLight} metal={0.85} rough={0.28} />
            <B p={[x, 0.12, fwdZ + 0.35]} s={[0.12, 0.18, 0.9]} c={V2.metalDark} metal={0.75} rough={0.35} />
            <B p={[x, 0.22, fwdZ + 0.1]} s={[1.2, 0.03, 0.05]} c="#111" e={V2.amberWarm} ei={2.4} />
          </group>
        ))}

        <PodV2 x={-1.3} damaged={false} />
        <PodV2 x={1.3} damaged />

        {/* Sealed hatch ring on aft wall */}
        <group position={[0, 1.55, aftZ + 0.06]}>
          <Cy p={[0, 0, 0]} rad={0.42} h={0.08} c={V2.metalLight} metal={0.9} rough={0.22} r={[Math.PI / 2, 0, 0]} />
          <Cy p={[0, 0, 0.02]} rad={0.3} h={0.03} c={V2.glass} e={V2.glassEmissive} ei={1.1} r={[Math.PI / 2, 0, 0]} metal={0.1} rough={0.15} />
          <B p={[0, 0.55, 0.02]} s={[0.7, 0.04, 0.03]} c="#111" e={V2.emergencyRed} ei={2.2} />
        </group>

        {/* Mess-tier cove + pendants */}
        <B p={[0, Math.min(f.h - 0.08, 2.7), 0.2]} s={[spanX, 0.05, 0.1]} c={V2.amber} e={V2.amberWarm} ei={3.4} />
        <B p={[0, 0.08, 0.15]} s={[spanX - 0.4, 0.03, 0.06]} c={V2.amber} e={V2.amberWarm} ei={2.4} />
        <B p={[0, Math.min(f.h - 0.2, 2.55), aftZ + 0.02]} s={[spanX - 0.5, 0.03, 0.04]} c={V2.emergencyRed} e={V2.emergencyRed} ei={2.0} />
        {([-1.0, 1.0] as const).map((lx) => (
          <group key={lx}>
            <Cy p={[lx, Math.min(f.h - 0.18, 2.6), POD.z]} rad={0.12} h={0.05} c={V2.metalMid} metal={0.75} rough={0.35} />
            <Sp p={[lx, Math.min(f.h - 0.25, 2.52), POD.z]} rad={0.04} c="#fff" e={V2.amberWarm} ei={3.8} />
          </group>
        ))}
      </Struct>
      <Detail>
        <Label label="LOCKED" h={0.12} p={[0, Math.min(f.h - 0.45, 2.35), aftZ + 0.05]} />
        <Label label="ESCAPE 01" h={0.12} p={[-1.3, POD.y + POD.r * 0.55, POD.z + POD.len / 2 + 0.01]} />
        <Label label="ESCAPE 02" h={0.12} p={[1.3, POD.y + POD.r * 0.55, POD.z + POD.len / 2 + 0.01]} />
        <Label label="POD" h={0.12} p={[-1.3, 2.05, POD.z + POD.len / 2 + 0.02]} />
      </Detail>
        </>
      )}
    </group>
  );
}
