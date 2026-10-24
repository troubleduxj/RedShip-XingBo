/* Logistics v2 - cargo staging + airlock: bolted deck, crate racks, EVA suits, metal terminal, mess-tier cove. */
import { PALETTE } from '../../../ship.config';
import { CARGO_TAGS, Hazard, Label } from '../../decks/decor';
import { B, Cy, Sp } from '../../decks/primitives';
import { backLocal, furnLocal, roomFrame } from '../../interior/layout';
import { Detail, Struct } from '../../interior/props/common';
import { Crt, Toggles } from '../../interior/props/parts';
import { V2 } from '../materials';

const CRATE_COLORS = ['#6a5a3a', '#4a5a6a', '#5a3a3a', '#5a6a4a', '#4a5560', '#3a4a5a'];

function BoltedDeck({ x0, x1, z0, z1 }: { x0: number; x1: number; z0: number; z1: number }) {
  const tiles: Array<[number, number]> = [];
  for (let x = x0 + 0.55; x <= x1 - 0.55; x += 1.15) {
    for (let z = z0 + 0.55; z <= z1 - 0.45; z += 1.15) tiles.push([x, z]);
  }
  return (
    <group>
      {tiles.map(([x, z], i) => (
        <group key={i} position={[x, 0.012, z]}>
          <B p={[0, 0, 0]} s={[1.05, 0.02, 1.05]} c={V2.floor} metal={0.75} rough={0.42} />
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

function EvaSuit({ z }: { z: number }) {
  return (
    <group position={[0, 0, z]}>
      <Cy p={[0, 0.85, 0]} rad={0.22} h={0.6} c={V2.metalLight} metal={0.35} rough={0.55} />
      <B p={[0, 1.05, 0]} s={[0.56, 0.14, 0.24]} c={V2.metalMid} metal={0.45} rough={0.5} />
      <Cy p={[0, 0.3, 0]} rad={0.12} h={0.6} c={V2.metalMid} metal={0.4} rough={0.55} />
      <B p={[-0.22, 0.9, 0]} s={[0.18, 0.5, 0.36]} c={V2.metalDark} metal={0.7} rough={0.4} />
      <Sp p={[0, 1.34, 0]} rad={0.19} c={V2.metalLight} />
      <B p={[0.14, 1.34, 0]} s={[0.1, 0.16, 0.24]} c="#111" e={V2.amberWarm} ei={0.8} />
    </group>
  );
}

export function LogisticsV2() {
  const shelf = furnLocal('logistics', 'shelf');
  const eva = furnLocal('logistics', 'eva_rack');
  const term = furnLocal('logistics', 'terminal');
  const f = roomFrame('logistics');
  const wallZ = backLocal('logistics', [-1.3, 1.3], [0.2, 2.6]);
  const spanX = f.x[1] - f.x[0] - 0.4;
  const AL = { y: 1.35, r: 1.0 };

  return (
    <group>
      <Struct>
        <BoltedDeck x0={f.x[0]} x1={f.x[1]} z0={f.z[0]} z1={Math.min(f.z[1], 3.8)} />
        <B p={[0, 1.35, wallZ + 0.03]} s={[spanX * 0.55, 2.5, 0.04]} c={V2.metalMid} metal={0.65} rough={0.38} />
        <B p={[0, 0.08, wallZ + 0.05]} s={[spanX * 0.5, 0.14, 0.05]} c={V2.metalLight} metal={0.8} rough={0.3} />
        <Cy p={[0, Math.min(f.h - 0.4, 2.6), wallZ + 0.16]} rad={0.045} h={spanX * 0.45} c={V2.metalLight} metal={0.9} rough={0.25} r={[0, 0, Math.PI / 2]} />
        <group position={shelf.pos}>
          {[0.85, 1.7].map((y) => (
            <B key={y} p={[0, y, 0]} s={[shelf.size[0], 0.06, shelf.size[2]]} c={V2.metalLight} metal={0.85} rough={0.28} />
          ))}
          {([-1, 1] as const).map((s) => (
            <B key={s} p={[s * (shelf.size[0] / 2 - 0.05), shelf.size[1] / 2, 0]} s={[0.08, shelf.size[1], shelf.size[2]]} c={V2.metalMid} metal={0.75} rough={0.35} />
          ))}
          {CRATE_COLORS.map((c, i) => (
            <B key={i} p={[-0.55 + (i % 3) * 0.55, (i < 3 ? 0.88 : 1.73) + 0.2, 0]} s={[0.48, 0.38, 0.6]} c={c} rough={0.75} metal={0.25} />
          ))}
          <B p={[0, shelf.size[1] - 0.08, shelf.size[2] / 2 + 0.01]} s={[shelf.size[0] - 0.2, 0.03, 0.04]} c="#111" e={V2.amberWarm} ei={2.4} />
        </group>
        <group position={[0, AL.y, wallZ + 0.06]}>
          <mesh>
            <torusGeometry args={[AL.r, 0.15, 8, 24]} />
            <meshStandardMaterial color={V2.metalLight} metalness={0.85} roughness={0.28} />
          </mesh>
          <mesh position={[0, 0, -0.03]}>
            <circleGeometry args={[AL.r - 0.04, 24]} />
            <meshStandardMaterial color={V2.metalDark} metalness={0.7} roughness={0.4} />
          </mesh>
          <mesh position={[0, 0.45, 0.02]}>
            <circleGeometry args={[0.18, 16]} />
            <meshStandardMaterial color="#111" emissive={PALETTE.thrusterBlue} emissiveIntensity={1.2} toneMapped={false} />
          </mesh>
        </group>
        <B p={[0, AL.y + AL.r + 0.3, wallZ + 0.05]} s={[0.5, 0.18, 0.1]} c="#111" e={V2.amberWarm} ei={3.0} />
        <group position={[eva.pos[0], 0, eva.pos[2]]}>
          <B p={[0, 0.06, 0]} s={[eva.size[0], 0.12, eva.size[2]]} c={V2.metalDark} metal={0.8} rough={0.3} />
          {([-1, 1] as const).map((s) => (
            <B key={s} p={[-0.22, 0.9, s * (eva.size[2] / 2 - 0.04)]} s={[0.06, 1.7, 0.06]} c={V2.metalLight} metal={0.85} rough={0.28} />
          ))}
          <B p={[-0.22, 1.72, 0]} s={[0.06, 0.06, eva.size[2]]} c={V2.metalLight} metal={0.85} rough={0.28} />
          {([-0.32, 0.32] as const).map((z) => (
            <EvaSuit key={z} z={z} />
          ))}
        </group>
        <group position={term.pos}>
          <B p={[0, term.size[1] / 2, 0]} s={term.size} c={V2.metalDark} metal={0.75} rough={0.35} />
          <B p={[0, term.size[1] + 0.02, 0]} s={[term.size[0] + 0.06, 0.04, term.size[2] + 0.06]} c={V2.metalLight} metal={0.85} rough={0.28} />
          <Crt p={[0, 1.05, term.size[2] / 2 + 0.02]} size={[0.38, 0.28]} color={PALETTE.amber} intensity={1.35} />
          <B p={[0, term.size[1] - 0.1, term.size[2] / 2 + 0.02]} s={[term.size[0] - 0.1, 0.03, 0.03]} c="#111" e={V2.amberWarm} ei={2.4} />
        </group>
        <B p={[0, Math.min(f.h - 0.1, 2.85), 0]} s={[spanX * 0.7, 0.05, 0.1]} c={V2.amber} e={V2.amberWarm} ei={3.4} />
        <B p={[0, 0.08, 0]} s={[spanX * 0.6, 0.03, 0.06]} c={V2.amber} e={V2.amberWarm} ei={2.4} />
        {([-1.8, 1.8] as const).map((lx) => (
          <group key={lx}>
            <Cy p={[lx, Math.min(f.h - 0.2, 2.75), shelf.pos[2] + 0.5]} rad={0.12} h={0.05} c={V2.metalMid} metal={0.75} rough={0.35} />
            <Sp p={[lx, Math.min(f.h - 0.28, 2.67), shelf.pos[2] + 0.5]} rad={0.04} c="#fff" e={V2.amberWarm} ei={3.8} />
          </group>
        ))}
      </Struct>
      <Detail>
        <group position={shelf.pos}>
          {CARGO_TAGS.map((t, i) => (
            <group key={t}>
              <B p={[-0.55 + (i % 3) * 0.55, (i < 3 ? 0.88 : 1.73) + 0.2, 0.305]} s={[0.3, 0.14, 0.01]} c="#e8e4d8" rough={0.8} metal={0} />
              <Label label={t} h={0.1} p={[-0.55 + (i % 3) * 0.55, (i < 3 ? 0.88 : 1.73) + 0.2, 0.313]} />
            </group>
          ))}
        </group>
        <group position={[0, AL.y, wallZ + 0.06]}>
          <mesh position={[0, -0.15, 0.08]}>
            <torusGeometry args={[0.36, 0.04, 6, 20]} />
            <meshStandardMaterial color={V2.emergencyRed} metalness={0.6} roughness={0.4} />
          </mesh>
          {[0, 1, 2, 3].map((i) => (
            <B key={i} p={[0, -0.15, 0.08]} s={[0.72, 0.04, 0.03]} c={V2.emergencyRed} r={[0, 0, (i * Math.PI) / 4 + Math.PI / 8]} />
          ))}
          <Hazard w={2.6} h={0.14} p={[0, AL.r + 0.12, -0.02]} />
          <Hazard w={2.6} h={0.14} p={[0, -AL.r - 0.12, -0.02]} />
        </group>
        <Label label="AIRLOCK" h={0.14} p={[0, AL.y + AL.r + 0.48, wallZ + 0.04]} />
        <Label label="EVA" h={0.12} p={[eva.pos[0] - 0.18, 1.85, eva.pos[2]]} r={[0, Math.PI / 2, 0]} />
        <group position={term.pos}>
          <Toggles p={[0, 0.72, term.size[2] / 2 + 0.05]} n={3} step={0.1} lamp={PALETTE.crtGreen} />
        </group>
      </Detail>
    </group>
  );
}
