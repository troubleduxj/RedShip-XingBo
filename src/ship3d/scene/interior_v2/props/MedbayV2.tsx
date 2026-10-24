/* Medbay v2 - KF08 layout in used-future palette: central pod, clinical bays, no glossy white / screen walls. */
import { PALETTE } from '../../../ship.config';
import { B, Cy, Sp } from '../../decks/primitives';
import { backLocal, furnLocal, roomFrame } from '../../interior/layout';
import { Detail, Struct } from '../../interior/props/common';
import { Crt, Toggles } from '../../interior/props/parts';
import { V2 } from '../materials';

function MedPod({ p, size }: { p: [number, number, number]; size: [number, number, number] }) {
  return (
    <group position={p}>
      {/* Circular floor base (KF08 turntable → metal ring) */}
      <Cy p={[0, 0.03, 0]} rad={1.15} h={0.06} c={V2.metalDark} metal={0.8} rough={0.35} />
      <mesh position={[0, 0.06, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.95, 1.12, 32]} />
        <meshBasicMaterial color={PALETTE.medCyan} toneMapped={false} />
      </mesh>

      {/* Pod body — deep grey + amber trim, not glossy white */}
      <B p={[0, size[1] / 2 + 0.08, 0]} s={[size[0], size[1] - 0.15, size[2]]} c={V2.metalMid} metal={0.55} rough={0.4} />
      <B p={[0, 0.72, 0]} s={[size[0] - 0.12, 0.05, size[2] - 0.12]} c={V2.woodAccent} metal={0.35} rough={0.5} />
      <B p={[0, 0.76, 0]} s={[size[0] - 0.2, 0.04, size[2] - 0.2]} c="#0a1418" e={PALETTE.medCyan} ei={1.2} />

      {/* Canopy arch — cyan glass, open sides so cameras stay clear */}
      <mesh position={[0.05, 0.95, 0]} rotation={[0, Math.PI / 2, 0]}>
        <torusGeometry args={[0.72, 0.05, 8, 24, Math.PI]} />
        <meshStandardMaterial color={V2.metalLight} metalness={0.85} roughness={0.28} emissive={PALETTE.medCyan} emissiveIntensity={0.6} toneMapped={false} />
      </mesh>
      <B p={[0.05, 1.15, 0]} s={[0.04, 0.55, size[2] - 0.25]} c={V2.glass} e={PALETTE.medCyan} ei={0.9} metal={0.1} rough={0.15} />

      {/* Amber side rails (KF08 copper accents → V2 amber) */}
      <B p={[0, 0.55, size[2] / 2 + 0.02]} s={[size[0] - 0.2, 0.06, 0.04]} c={V2.amber} e={V2.amberWarm} ei={1.4} />
      <B p={[0, 0.55, -size[2] / 2 - 0.02]} s={[size[0] - 0.2, 0.06, 0.04]} c={V2.amber} e={V2.amberWarm} ei={1.4} />

      {([-0.75, 0.75] as const).map((z) => (
        <B key={z} p={[0.15, 0.35, z]} s={[0.1, 0.7, 0.1]} c={V2.metalDark} metal={0.85} rough={0.3} />
      ))}
    </group>
  );
}

export function MedbayV2() {
  const bed = furnLocal('medbay', 'bed');
  const desk = furnLocal('medbay', 'desk');
  const cab = furnLocal('medbay', 'cabinet');
  const f = roomFrame('medbay');
  const wallZ = backLocal('medbay', [-1.3, 0], [1.3, 2.1]);
  const cabFace = cab.pos[0] - cab.size[0] / 2;

  // Optional stool facing desk work center (atan2 pattern from mess)
  const stool: [number, number, number] = [desk.pos[0] - 0.85, 0, desk.pos[2]];
  const dx = stool[0] - desk.pos[0];
  const dz = stool[2] - desk.pos[2];
  const stoolYaw = Math.atan2(dx, dz);

  return (
    <group>
      <Struct>
        <MedPod p={bed.pos} size={bed.size} />

        {/* Clinical desk — compact console, flush CRT (no freestanding Screen wall) */}
        <group position={desk.pos}>
          <B p={[0, desk.size[1] / 2, 0]} s={desk.size} c={V2.metalDark} metal={0.7} rough={0.4} />
          <B p={[0, desk.size[1] + 0.02, 0]} s={[desk.size[0] + 0.06, 0.04, desk.size[2] + 0.06]} c={V2.metalLight} metal={0.85} rough={0.28} />
          <Crt p={[-0.05, desk.size[1] + 0.28, 0]} size={[0.42, 0.28]} rot={[0, -Math.PI / 2, 0]} color={PALETTE.medCyan} intensity={1.3} />
          <Toggles p={[0.05, desk.size[1] + 0.04, 0.15]} n={4} step={0.1} lamp={PALETTE.medCyan} />
          <B p={[0, desk.size[1] + 0.04, -0.22]} s={[desk.size[0] - 0.15, 0.02, 0.06]} c="#111" e={V2.amber} ei={2.2} />
        </group>

        {/* Stool faces desk */}
        <group position={stool} rotation={[0, stoolYaw, 0]}>
          <Cy p={[0, 0.22, 0]} rad={0.04} h={0.4} c={V2.metalMid} metal={0.85} rough={0.3} />
          <Cy p={[0, 0.02, 0]} rad={0.16} h={0.03} c={V2.metalDark} metal={0.8} rough={0.35} />
          <Cy p={[0, 0.45, 0]} rad={0.2} h={0.06} c={V2.chairGrey} metal={0.2} rough={0.65} />
        </group>

        {/* Pharmacy cabinet — metal, amber status, not white */}
        <group position={cab.pos}>
          <B p={[0, cab.size[1] / 2, 0]} s={cab.size} c={V2.metalMid} metal={0.55} rough={0.4} />
          <B p={[-cab.size[0] / 2 - 0.01, 1.9, 0]} s={[0.02, 0.28, 0.08]} c="#111" e={V2.emergencyRed} ei={1.8} />
          <B p={[-cab.size[0] / 2 - 0.01, 1.9, 0]} s={[0.02, 0.08, 0.28]} c="#111" e={V2.emergencyRed} ei={1.8} />
          <B p={[-cab.size[0] / 2 - 0.01, cab.size[1] - 0.1, 0]} s={[0.02, 0.04, cab.size[2] - 0.2]} c={V2.amber} e={V2.amberWarm} ei={2.6} />
        </group>

        {/* Flush back-wall vitals strip (replaces blocking wave monitor) */}
        <B p={[-0.55, 1.75, wallZ + 0.02]} s={[1.4, 0.1, 0.03]} c="#111" e={PALETTE.medCyan} ei={2.2} />
        <B p={[-0.55, 1.55, wallZ + 0.015]} s={[1.1, 0.04, 0.02]} c="#111" e={V2.amber} ei={1.6} />

        {/* Ceiling / floor cove — match bridge brightness */}
        <B p={[0, Math.min(f.h - 0.12, 2.9), 0]} s={[4.6, 0.04, 0.08]} c={V2.amber} e={V2.amberWarm} ei={3.2} />
        <B p={[0, 0.08, 0]} s={[4.2, 0.03, 0.06]} c={PALETTE.medCyan} e={PALETTE.medCyan} ei={2.0} />
        <B p={[0, Math.min(f.h - 0.25, 2.7), wallZ + 0.02]} s={[3.4, 0.03, 0.04]} c={PALETTE.medCyan} e={PALETTE.medCyan} ei={2.4} />
      </Struct>
      <Detail>
        <group position={bed.pos}>
          <B p={[-0.75, 0.82, 0]} s={[0.28, 0.06, 0.5]} c={V2.whiteSoft} rough={0.85} metal={0.05} />
          <Sp p={[0.55, 0.9, 0]} rad={0.03} c={PALETTE.medCyan} e={PALETTE.medCyan} ei={3.0} />
        </group>
        {/* IV stand */}
        <group position={[bed.pos[0] - 0.95, 0, bed.pos[2] + 0.7]}>
          <Cy p={[0, 0.03, 0]} rad={0.18} h={0.05} c={V2.metalDark} metal={0.85} rough={0.3} />
          <Cy p={[0, 0.9, 0]} rad={0.018} h={1.75} c={V2.metalLight} metal={0.9} rough={0.25} />
          <B p={[0, 1.75, 0]} s={[0.26, 0.02, 0.02]} c={V2.metalLight} metal={0.9} rough={0.25} />
          <B p={[0.1, 1.55, 0]} s={[0.08, 0.14, 0.04]} c="#dff6f2" e={PALETTE.medCyan} ei={0.6} />
        </group>
        {[0.55, 0.95, 1.35].flatMap((y, k) =>
          [0, 1, 2, 3, 4].map((i) => (
            <Cy
              key={`${y}${i}`}
              p={[cabFace - 0.04, y + 0.07, cab.pos[2] - 0.5 + i * 0.25]}
              rad={0.032}
              h={0.1 + ((i + k) % 3) * 0.03}
              c={[V2.whiteSoft, V2.amber, V2.emergencyRed][(i + k) % 3]}
              metal={0.2}
              rough={0.5}
            />
          )),
        )}
        {[0.55, 0.95, 1.35].map((y) => (
          <B key={y} p={[cabFace - 0.04, y, cab.pos[2]]} s={[0.08, 0.025, cab.size[2] - 0.1]} c={V2.metalMid} metal={0.85} rough={0.3} />
        ))}
      </Detail>
    </group>
  );
}
