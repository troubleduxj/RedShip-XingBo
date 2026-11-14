/* Logistics v2 - cargo staging + airlock: wall-spanning sealed cabinets, EVA suits, metal terminal, warm-white coves. */
import { PALETTE } from '../../../ship.config';
import { CARGO_TAGS, Hazard, Label } from '../../decks/decor';
import { B, Cy, Sp } from '../../decks/primitives';
import { backLocal, furnLocal, roomFrame } from '../../interior/layout';
import { Detail, Struct } from '../../interior/props/common';
import { Crt, Toggles } from '../../interior/props/parts';
import { V2 } from '../materials';
import { FinishedCeiling, MatteDeck, SealedBank } from './SealedBank';
import { LogisticsGlb } from './LogisticsGlb';

const USE_GLB = true;

function EvaSuit({ z }: { z: number }) {
  return (
    <group position={[0, 0, z]}>
      <Cy p={[0, 0.85, 0]} rad={0.22} h={0.6} c={V2.metalLight} metal={0.35} rough={0.55} />
      <B p={[0, 1.05, 0]} s={[0.56, 0.14, 0.24]} c={V2.metalMid} metal={0.45} rough={0.5} />
      <Cy p={[0, 0.3, 0]} rad={0.12} h={0.6} c={V2.metalMid} metal={0.4} rough={0.55} />
      <B p={[-0.22, 0.9, 0]} s={[0.18, 0.5, 0.36]} c={V2.metalDark} metal={0.7} rough={0.4} />
      <Sp p={[0, 1.34, 0]} rad={0.19} c={V2.metalLight} />
      <B p={[0.14, 1.34, 0]} s={[0.1, 0.16, 0.24]} c="#111" e={V2.glassEmissive} ei={0.35} />
    </group>
  );
}

export function LogisticsV2() {
  const shelf = furnLocal('logistics', 'shelf');
  const eva = furnLocal('logistics', 'eva_rack');
  const term = furnLocal('logistics', 'terminal');
  const f = roomFrame('logistics');
  const wallZ = backLocal('logistics', [-1.3, 1.3], [0.2, 2.6]);
  const x0 = f.x[0] + 0.08;
  const x1 = f.x[1] - 0.08;
  const spanX = x1 - x0;
  const AL = { y: 1.35, r: 1.0 };
  const shelfFront = shelf.pos[2] + shelf.size[2] / 2;
  const aftFront = Math.max(shelfFront, wallZ + 0.85);
  const aftBack = wallZ + 0.04;
  // Leave a gap in the aft bank for the airlock torus (centered at x=0).
  const gap = AL.r + 0.28;
  const leftW = Math.max(1.2, 0 - gap - x0);
  const rightW = Math.max(1.2, x1 - gap);
  const leftC = x0 + leftW / 2;
  const rightC = x1 - rightW / 2;
  const bankZ = (aftFront + aftBack) / 2;
  const bankD = Math.max(0.75, aftFront - aftBack);
  const sideZ0 = aftFront + 0.1;
  const sideZ1 = f.z[1] - 0.2;
  const sideZc = (sideZ0 + sideZ1) / 2;
  const sideZd = Math.max(0.6, sideZ1 - sideZ0);
  const sideD = 0.5;

  return (
    <group>
      {USE_GLB ? (
        <Struct>
          <LogisticsGlb />
          {/* Architectural cove lights only — furniture comes from the glb. */}
          <FinishedCeiling f={f} extendFront={1.8} extendBack={0.1} strips={2} ei={0.34} />
        </Struct>
      ) : (
        <>
      <Struct>
        <MatteDeck x0={x0} x1={x1} z0={wallZ + 0.1} z1={f.z[1] - 0.15} />
        <FinishedCeiling f={f} extendFront={1.8} extendBack={0.1} strips={2} ei={0.34} />
        <B p={[0, 1.45, wallZ + 0.04]} s={[spanX * 0.55, 2.7, 0.08]} c={V2.metalMid} metal={0.14} rough={0.74} />
        <group position={[0, AL.y, wallZ + 0.06]}>
          <mesh>
            <torusGeometry args={[AL.r, 0.15, 8, 24]} />
            <meshStandardMaterial color={V2.metalLight} metalness={0.55} roughness={0.38} />
          </mesh>
          <mesh position={[0, 0, -0.03]}>
            <circleGeometry args={[AL.r - 0.04, 24]} />
            <meshStandardMaterial color={V2.metalDark} metalness={0.4} roughness={0.55} />
          </mesh>
          <mesh position={[0, 0.45, 0.02]}>
            <circleGeometry args={[0.18, 16]} />
            <meshStandardMaterial color="#111" emissive={PALETTE.thrusterBlue} emissiveIntensity={0.7} toneMapped={false} />
          </mesh>
        </group>
        <B p={[0, AL.y + AL.r + 0.3, wallZ + 0.05]} s={[0.5, 0.18, 0.1]} c={V2.metalMid} metal={0.16} rough={0.7} />
        <B p={[0, AL.y + AL.r + 0.38, wallZ + 0.06]} s={[0.36, 0.02, 0.04]} c={V2.light} e={V2.light} ei={0.2} />
        <group position={[eva.pos[0], 0, eva.pos[2]]}>
          <B p={[0, 0.06, 0]} s={[eva.size[0], 0.12, eva.size[2]]} c={V2.metalDark} metal={0.35} rough={0.55} />
          {([-1, 1] as const).map((s) => (
            <B key={s} p={[-0.22, 0.9, s * (eva.size[2] / 2 - 0.04)]} s={[0.06, 1.7, 0.06]} c={V2.metalLight} metal={0.3} rough={0.55} />
          ))}
          <B p={[-0.22, 1.72, 0]} s={[0.06, 0.06, eva.size[2]]} c={V2.metalLight} metal={0.3} rough={0.55} />
          {([-0.32, 0.32] as const).map((z) => (
            <EvaSuit key={z} z={z} />
          ))}
        </group>
        <group position={term.pos}>
          <B p={[0, term.size[1] / 2, 0]} s={[term.size[0] + 0.08, term.size[1], term.size[2] + 0.08]} c={V2.metalDark} metal={0.28} rough={0.62} />
          <B p={[0, term.size[1] + 0.02, 0]} s={[term.size[0] + 0.12, 0.04, term.size[2] + 0.12]} c={V2.metalLight} metal={0.16} rough={0.7} />
          <Crt p={[0, 1.05, term.size[2] / 2 + 0.02]} size={[0.38, 0.28]} color={V2.glassEmissive} intensity={0.55} />
          <B p={[0, term.size[1] - 0.1, term.size[2] / 2 + 0.02]} s={[term.size[0] - 0.1, 0.016, 0.02]} c={V2.light} e={V2.light} ei={0.2} />
        </group>
      </Struct>
      <SealedBank pos={[leftC, 0, bankZ]} size={[leftW, 2.25, bankD]} cols={3} labels={['R-01', 'R-02', 'SEALED']} face="z+" />
      <SealedBank pos={[rightC, 0, bankZ]} size={[rightW, 2.25, bankD]} cols={3} labels={CARGO_TAGS.slice(0, 3)} face="z+" />
      {sideZd > 0.6 && (
        <>
          <SealedBank
            pos={[x1 - sideD / 2, 0, sideZc]}
            size={[sideD, 2.15, sideZd]}
            cols={3}
            rows={2}
            labels={CARGO_TAGS}
            face="x-"
          />
          <SealedBank
            pos={[x0 + sideD / 2, 0, Math.max(sideZc, term.pos[2] + 1.2)]}
            size={[sideD, 2.15, Math.max(1.6, sideZ1 - Math.max(sideZ0, term.pos[2] + 0.8))]}
            cols={2}
            labels={['SEALED', 'LOCKED']}
            face="x+"
          />
        </>
      )}
      <Detail>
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
          <Toggles p={[0, 0.72, term.size[2] / 2 + 0.05]} n={3} step={0.1} lamp={V2.light} />
        </group>
      </Detail>
        </>
      )}
    </group>
  );
}
