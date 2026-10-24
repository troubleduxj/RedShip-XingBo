/* Galley v2 ? KF12: L-counter, induction, warm fridge, mag rail, octagon porthole. */
import { PALETTE } from '../../../ship.config';
import { B, Cy, Sp } from '../../decks/primitives';
import { backLocal, furnLocal } from '../../interior/layout';
import { Detail, Struct } from '../../interior/props/common';
import { V2 } from '../materials';

function OctagonPorthole({ p }: { p: [number, number, number] }) {
  const r = 0.42;
  return (
    <group position={p}>
      <Cy p={[0, 0, 0]} rad={r + 0.08} h={0.08} c={V2.metalLight} metal={0.85} rough={0.25} r={[Math.PI / 2, 0, 0]} seg8 />
      <Cy p={[0, 0, 0.02]} rad={r} h={0.04} c={V2.glass} e={V2.glassEmissive} ei={0.9} r={[Math.PI / 2, 0, 0]} metal={0.1} rough={0.12} seg8 />
      {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
        const a = (i * Math.PI) / 4;
        return <Cy key={i} p={[Math.cos(a) * (r + 0.02), Math.sin(a) * (r + 0.02), 0.05]} rad={0.03} h={0.04} c={V2.bolt} metal={0.9} rough={0.25} r={[Math.PI / 2, 0, 0]} />;
      })}
    </group>
  );
}

function InductionCooktop({ p, size }: { p: [number, number, number]; size: [number, number, number] }) {
  return (
    <group position={p}>
      <B p={[0, size[1] / 2, 0]} s={size} c={V2.metalDark} metal={0.7} rough={0.4} />
      <B p={[0, size[1] + 0.02, 0]} s={[size[0] + 0.08, 0.04, size[2] + 0.06]} c={V2.metalMid} metal={0.85} rough={0.28} />
      {([-0.7, 0.15] as const).map((x) => (
        <mesh key={x} position={[x, size[1] + 0.045, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.14, 0.22, 24]} />
          <meshBasicMaterial color="#ff7a2a" toneMapped={false} />
        </mesh>
      ))}
      {([-0.7, 0.15] as const).map((x) => (
        <Cy key={`c${x}`} p={[x, size[1] + 0.05, 0]} rad={0.08} h={0.01} c="#111" e="#ff6a1f" ei={1.5} />
      ))}
      <B p={[0.85, size[1] + 0.05, 0.2]} s={[0.35, 0.02, 0.2]} c="#111" e={V2.amber} ei={0.8} />
    </group>
  );
}

export function GalleyV2() {
  const stove = furnLocal('galley', 'stove');
  const prep = furnLocal('galley', 'prep_counter');
  const fridge = furnLocal('galley', 'fridge');
  const wallZ = backLocal('galley', [-1.5, 1.5], [1.4, 2.6]);

  // L: stove along back, prep forming the return
  const lArm: [number, number, number] = [prep.pos[0], 0, stove.pos[2] + 0.1];

  return (
    <group>
      <Struct>
        <InductionCooktop p={stove.pos} size={stove.size} />

        {/* L return counter */}
        <group position={lArm}>
          <B p={[0, 0.45, 0.55]} s={[0.7, 0.9, 1.6]} c={V2.metalDark} metal={0.7} rough={0.4} />
          <B p={[0, 0.92, 0.55]} s={[0.76, 0.04, 1.66]} c={V2.metalLight} metal={0.85} rough={0.28} />
        </group>

        {/* Prep island (existing anchor) */}
        <B p={[prep.pos[0], prep.size[1] / 2, prep.pos[2]]} s={prep.size} c={V2.metalDark} metal={0.7} rough={0.4} />
        <B p={[prep.pos[0], prep.size[1] + 0.02, prep.pos[2]]} s={[prep.size[0] + 0.06, 0.04, prep.size[2] + 0.06]} c={V2.metalLight} metal={0.85} rough={0.28} />

        {/* Warm-lit cold storage */}
        <group position={fridge.pos}>
          <B p={[0, fridge.size[1] / 2, 0]} s={fridge.size} c={V2.metalMid} metal={0.55} rough={0.35} />
          <B p={[0, fridge.size[1] / 2, fridge.size[2] / 2 + 0.01]} s={[fridge.size[0] - 0.1, fridge.size[1] - 0.2, 0.02]} c="#0a1210" e={V2.amberWarm} ei={0.7} />
          <B p={[0.28, 1.1, fridge.size[2] / 2 + 0.03]} s={[0.04, 0.55, 0.04]} c="#111" e={PALETTE.medCyan} ei={1.3} />
          <B p={[0, fridge.size[1] - 0.08, fridge.size[2] / 2 + 0.02]} s={[fridge.size[0] - 0.15, 0.04, 0.03]} c={V2.amber} e={V2.amberWarm} ei={2} />
        </group>

        {/* Hood + warm strip ? flush to wall, short depth */}
        <B p={[stove.pos[0], 1.95, wallZ + 0.12]} s={[1.2, 0.18, 0.28]} c={V2.metalLight} metal={0.85} rough={0.3} />
        <B p={[stove.pos[0], 1.82, wallZ + 0.14]} s={[1.0, 0.03, 0.2]} c="#111" e={V2.amberWarm} ei={2.4} />

        {/* Magnetic utensil rail */}
        <B p={[0.9, 1.45, wallZ + 0.05]} s={[1.4, 0.04, 0.04]} c={V2.metalLight} metal={0.9} rough={0.2} />
        {[0.4, 0.7, 1.0, 1.3].map((x, i) => (
          <group key={x}>
            <B p={[x, 1.25 - i * 0.02, wallZ + 0.08]} s={[0.03, 0.28 + (i % 2) * 0.08, 0.02]} c={V2.metalLight} metal={0.9} rough={0.25} />
            <Cy p={[x, 1.42, wallZ + 0.08]} rad={0.025} h={0.05} c={V2.bolt} metal={0.9} rough={0.25} r={[Math.PI / 2, 0, 0]} />
          </group>
        ))}

        <OctagonPorthole p={[-1.3, 1.7, wallZ + 0.06]} />

        {/* Flush status strip (no freestanding Screen panel) */}
        <B p={[0.85, 1.55, wallZ + 0.01]} s={[0.4, 0.08, 0.02]} c="#111" e={PALETTE.amber} ei={1.2} />

        {/* Amber cove */}
        <B p={[0, 2.85, 0]} s={[4.5, 0.04, 0.08]} c={V2.amber} e={V2.amberWarm} ei={1.8} />
        <B p={[0, 2.6, wallZ + 0.02]} s={[3.8, 0.03, 0.04]} c={V2.amber} e={V2.amber} ei={1.5} />

        {/* Flush shallow wall relief */}
        {[-1.2, 0, 1.2].map((x) => (
          <B key={x} p={[x, 1.25, wallZ]} s={[1.05, 1.4, 0.02]} c={V2.metalDark} metal={0.7} rough={0.4} />
        ))}
      </Struct>
      <Detail>
        <group position={stove.pos}>
          {[0, 1, 2, 3].map((i) => (
            <Cy key={i} p={[0.55 + i * 0.16, 0.78, stove.size[2] / 2 + 0.02]} rad={0.035} h={0.04} c="#111" e={i % 2 ? V2.amber : V2.emergencyRed} ei={1.5} r={[Math.PI / 2, 0, 0]} />
          ))}
          <Cy p={[0.2, 1.0, 0]} rad={0.16} h={0.18} c={V2.metalLight} metal={0.85} rough={0.3} />
        </group>
        {/* Spice / bottle row */}
        <B p={[-1.1, 1.35, wallZ + 0.1]} s={[0.55, 0.03, 0.12]} c={V2.woodAccent} />
        {['#9a2a1a', '#c89a2a', '#5a3a1a', '#2a5a3a'].map((c, i) => (
          <Cy key={c} p={[-1.3 + i * 0.14, 1.42, wallZ + 0.1]} rad={0.03} h={0.1} c={c} metal={0.15} rough={0.6} />
        ))}
        <Sp p={[fridge.pos[0], 0.35, fridge.pos[2] + fridge.size[2] / 2 + 0.05]} rad={0.025} c={V2.amber} e={V2.amberWarm} ei={2} />
      </Detail>
    </group>
  );
}
