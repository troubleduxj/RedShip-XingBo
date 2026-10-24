/* Security v2 - guard post: bolted deck, compact CRT bank (not screen wall), console, hatch, mess-tier cove. */
import { PALETTE } from '../../../ship.config';
import { Hazard, Label } from '../../decks/decor';
import { B, Cy, Sp } from '../../decks/primitives';
import { backLocal, furnLocal, roomFrame } from '../../interior/layout';
import { Detail, Struct } from '../../interior/props/common';
import { Crt, Toggles } from '../../interior/props/parts';
import { V2 } from '../materials';

function BoltedDeck({ x0, x1, z0, z1 }: { x0: number; x1: number; z0: number; z1: number }) {
  const tiles: Array<[number, number]> = [];
  for (let x = x0 + 0.55; x <= x1 - 0.55; x += 1.1) {
    for (let z = z0 + 0.55; z <= z1 - 0.45; z += 1.1) tiles.push([x, z]);
  }
  return (
    <group>
      {tiles.map(([x, z], i) => (
        <group key={i} position={[x, 0.012, z]}>
          <B p={[0, 0, 0]} s={[1.02, 0.02, 1.02]} c={V2.floor} metal={0.75} rough={0.42} />
          {([-0.42, 0.42] as const).flatMap((dx) =>
            ([-0.42, 0.42] as const).map((dz) => (
              <Cy key={`${dx}${dz}`} p={[dx, 0.02, dz]} rad={0.032} h={0.018} c={V2.bolt} metal={0.9} rough={0.25} />
            )),
          )}
        </group>
      ))}
    </group>
  );
}

export function SecurityV2() {
  const con = furnLocal('security', 'console');
  const post = furnLocal('security', 'gate_post');
  const f = roomFrame('security');
  const wallZ = backLocal('security', [-1.6, 1.6], [1.0, 2.4]);
  const spanX = f.x[1] - f.x[0] - 0.35;
  const hatchX = 19.3 - f.o[0];
  const hatchY = f.h - 0.06;
  const hatchZ = 0.8;

  // Stool faces console work center
  const stool: [number, number, number] = [con.pos[0], 0, con.pos[2] + con.size[2] / 2 + 0.5];
  const sdx = stool[0] - con.pos[0];
  const sdz = stool[2] - con.pos[2];
  const stoolYaw = Math.atan2(sdx, sdz);

  return (
    <group>
      <Struct>
        <BoltedDeck x0={f.x[0]} x1={f.x[1]} z0={f.z[0]} z1={Math.min(f.z[1], 3.6)} />

        {/* Bulkhead liner + ribs + conduit */}
        <B p={[0, 1.35, wallZ + 0.03]} s={[spanX, 2.5, 0.04]} c={V2.metalMid} metal={0.65} rough={0.38} />
        <B p={[0, 0.08, wallZ + 0.05]} s={[spanX - 0.2, 0.14, 0.05]} c={V2.metalLight} metal={0.8} rough={0.3} />
        {[-spanX / 2 + 0.2, -0.55, 0.55, spanX / 2 - 0.2].map((x) => (
          <B key={x} p={[x, 1.4, wallZ + 0.06]} s={[0.06, 2.55, 0.05]} c={V2.metalLight} metal={0.85} rough={0.28} />
        ))}
        <Cy p={[0, Math.min(f.h - 0.4, 2.65), wallZ + 0.16]} rad={0.045} h={spanX - 0.4} c={V2.metalLight} metal={0.9} rough={0.25} r={[0, 0, Math.PI / 2]} />

        {/* Compact dual status CRTs (flush, not 4x2 screen wall) */}
        <group position={[0, 0, wallZ + 0.06]}>
          <B p={[-0.7, 1.85, 0]} s={[1.05, 0.62, 0.06]} c={V2.metalDark} metal={0.75} rough={0.35} />
          <B p={[0.7, 1.85, 0]} s={[1.05, 0.62, 0.06]} c={V2.metalDark} metal={0.75} rough={0.35} />
          <Crt p={[-0.7, 1.85, 0.05]} size={[0.82, 0.42]} color={PALETTE.amber} intensity={1.35} />
          <Crt p={[0.7, 1.85, 0.05]} size={[0.82, 0.42]} color={PALETTE.crtGreen} intensity={1.3} />
          <B p={[0, 1.45, 0.02]} s={[2.4, 0.04, 0.03]} c="#111" e={V2.amber} ei={2.4} />
          {/* Tiny status row under strip - not full monitors */}
          {([-1.0, -0.5, 0, 0.5, 1.0] as const).map((x, i) => (
            <B key={x} p={[x, 1.55, 0.04]} s={[0.12, 0.08, 0.02]} c="#111" e={i === 2 ? V2.emergencyRed : PALETTE.crtGreen} ei={2.0} />
          ))}
        </group>

        {/* Duty console */}
        <group position={con.pos}>
          <B p={[0, con.size[1] / 2, 0]} s={con.size} c={V2.metalDark} metal={0.75} rough={0.35} />
          <B p={[0, con.size[1] + 0.02, 0]} s={[con.size[0] + 0.06, 0.04, con.size[2] + 0.06]} c={V2.metalLight} metal={0.85} rough={0.28} />
          <Crt p={[0, 1.15, -0.08]} size={[1.35, 0.38]} rot={[-0.45, 0, 0]} color={PALETTE.amber} intensity={1.3} />
          <B p={[0, con.size[1] + 0.05, con.size[2] / 2 - 0.1]} s={[con.size[0] - 0.3, 0.02, 0.05]} c="#111" e={V2.amberWarm} ei={2.6} />
        </group>

        {/* Stool facing console */}
        <group position={stool} rotation={[0, stoolYaw, 0]}>
          <Cy p={[0, 0.22, 0]} rad={0.045} h={0.4} c={V2.metalMid} metal={0.85} rough={0.3} />
          <Cy p={[0, 0.02, 0]} rad={0.16} h={0.03} c={V2.metalDark} metal={0.85} rough={0.3} />
          <B p={[0, 0.44, 0]} s={[0.38, 0.05, 0.38]} c={V2.chairGrey} metal={0.25} rough={0.6} />
          <B p={[0, 0.47, 0]} s={[0.4, 0.02, 0.4]} c={V2.chairOrange} metal={0.2} rough={0.55} />
        </group>

        {/* Hazard gate post */}
        <group position={post.pos}>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <B key={i} p={[0, 0.1 + i * 0.2, 0]} s={[post.size[0], 0.2, post.size[2]]} c={i % 2 ? '#1a1e24' : PALETTE.hazardYellow} metal={0.4} rough={0.55} />
          ))}
          <B p={[0, post.size[1] + 0.06, 0]} s={[0.36, 0.12, 0.36]} c="#111" e={V2.emergencyRed} ei={3.0} />
        </group>

        {/* Sealed ceiling dock hatch */}
        <group position={[hatchX, hatchY, hatchZ]}>
          <Cy p={[0, 0, 0]} rad={0.75} h={0.1} c={V2.metalDark} metal={0.75} rough={0.35} />
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.78, 0.07, 6, 24]} />
            <meshStandardMaterial color={V2.metalLight} metalness={0.85} roughness={0.28} />
          </mesh>
          {([-0.45, -0.15, 0.15, 0.45] as const).map((x) => (
            <B key={x} p={[x, -0.09, 0]} s={[0.1, 0.08, 1.7]} c={V2.emergencyRed} e={V2.emergencyRed} ei={0.5} metal={0.5} rough={0.5} />
          ))}
        </group>

        {/* Red eject lever (bow bulkhead) */}
        <group position={[f.x[1] - 0.12, 1.3, 1.0]} rotation={[0, -Math.PI / 2, 0]}>
          <B p={[0, 0, 0]} s={[0.4, 0.6, 0.08]} c={V2.panel} metal={0.7} rough={0.35} />
          <B p={[0, -0.05, 0.16]} s={[0.06, 0.4, 0.06]} c={V2.emergencyRed} e={V2.emergencyRed} ei={1.6} r={[0.5, 0, 0]} />
          <Sp p={[0, 0.14, 0.27]} rad={0.07} c={V2.emergencyRed} e={V2.emergencyRed} ei={1.8} />
        </group>

        {/* Vault seal side console - flush CRT not wall */}
        <group position={[f.x[0] + 0.3, 0, 0.5]} rotation={[0, Math.PI / 2, 0]}>
          <B p={[0, 0.5, 0]} s={[0.9, 1.0, 0.36]} c={V2.metalDark} metal={0.75} rough={0.35} />
          <B p={[0, 1.05, 0]} s={[0.96, 0.04, 0.4]} c={V2.metalLight} metal={0.85} rough={0.28} />
          <Crt p={[0, 1.35, 0.02]} size={[0.55, 0.32]} color={V2.emergencyRed} intensity={1.2} />
        </group>

        {/* Octagon porthole */}
        <group position={[spanX / 2 - 0.45, 1.55, wallZ + 0.08]}>
          <Cy p={[0, 0, 0]} rad={0.28} h={0.07} c={V2.metalLight} metal={0.9} rough={0.22} r={[Math.PI / 2, 0, 0]} seg8 />
          <Cy p={[0, 0, 0.02]} rad={0.2} h={0.03} c={V2.glass} e={V2.glassEmissive} ei={1.2} r={[Math.PI / 2, 0, 0]} metal={0.1} rough={0.12} seg8 />
        </group>

        {/* Mess-tier cove + pendants */}
        <B p={[0, Math.min(f.h - 0.08, 2.9), 0]} s={[spanX, 0.05, 0.1]} c={V2.amber} e={V2.amberWarm} ei={3.4} />
        <B p={[0, 0.08, 0]} s={[spanX - 0.3, 0.03, 0.06]} c={V2.amber} e={V2.amberWarm} ei={2.4} />
        <B p={[0, Math.min(f.h - 0.22, 2.72), wallZ + 0.03]} s={[spanX - 0.4, 0.03, 0.04]} c={V2.emergencyRed} e={V2.emergencyRed} ei={2.0} />
        {([-0.9, 0.9] as const).map((lx) => (
          <group key={lx}>
            <Cy p={[lx, Math.min(f.h - 0.15, 2.82), con.pos[2]]} rad={0.12} h={0.05} c={V2.metalMid} metal={0.75} rough={0.35} />
            <Sp p={[lx, Math.min(f.h - 0.22, 2.75), con.pos[2]]} rad={0.04} c="#fff" e={V2.amberWarm} ei={3.8} />
          </group>
        ))}
      </Struct>
      <Detail>
        <group position={con.pos}>
          <Toggles p={[-0.35, con.size[1] + 0.02, 0.28]} n={6} step={0.16} lamp={PALETTE.crtGreen} />
          <B p={[0.7, 0.93, 0.2]} s={[0.24, 0.06, 0.24]} c={V2.panel} metal={0.7} rough={0.35} />
          <B p={[0.7, 1.12, 0.2]} s={[0.06, 0.36, 0.06]} c={V2.emergencyRed} e={V2.emergencyRed} ei={1.6} r={[-0.25, 0, 0]} />
          <Sp p={[0.7, 1.3, 0.24]} rad={0.06} c={V2.emergencyRed} e={V2.emergencyRed} ei={1.8} />
          <Hazard w={0.32} h={0.32} p={[0.7, 0.905, 0.2]} r={[-Math.PI / 2, 0, 0]} />
        </group>
        <Label label="DOCK" h={0.09} p={[hatchX, hatchY - 0.06, hatchZ + 0.95]} r={[Math.PI / 2, 0, 0]} />
        <group position={[f.x[0] + 0.3, 0, 0.5]} rotation={[0, Math.PI / 2, 0]}>
          <Label label="SEALED" h={0.1} p={[0, 1.02, 0.19]} />
          <Label label="火种库" h={0.1} p={[0, 0.86, 0.19]} />
        </group>
      </Detail>
    </group>
  );
}
