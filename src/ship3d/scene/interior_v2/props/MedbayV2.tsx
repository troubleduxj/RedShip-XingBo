/* Medbay v2 - integrated diagnostic bed, ceramic surfaces and restrained clinical status lighting. */
import { PALETTE } from '../../../ship.config';
import { B, Cy, Sp } from '../../decks/primitives';
import { backLocal, furnLocal, roomFrame } from '../../interior/layout';
import { Detail, Struct } from '../../interior/props/common';
import { Crt, Toggles } from '../../interior/props/parts';
import { V2 } from '../materials';
import { CounselNook } from './CounselNook';

/** Integrated diagnostics bed: dark chassis, ceramic mattress and a slim cyan scan frame. */
function MedPod({ p, size }: { p: [number, number, number]; size: [number, number, number] }) {
  return (
    <group position={p}>
      <B p={[0, 0.08, 0]} s={[size[0] + 0.22, 0.16, size[2] + 0.22]} c={V2.metalDark} metal={0.55} rough={0.46} />
      <B p={[0, 0.42, 0]} s={[size[0], 0.58, size[2]]} c={V2.metalMid} metal={0.38} rough={0.48} />
      <B p={[0, 0.7, 0]} s={[size[0] + 0.08, 0.055, size[2] + 0.08]} c={V2.metalLight} metal={0.24} rough={0.48} />
      <B p={[0, 0.77, 0]} s={[size[0] - 0.12, 0.12, size[2] - 0.12]} c={V2.whiteSoft} metal={0.03} rough={0.82} />
      <B p={[0, 0.835, -size[2] * 0.29]} s={[0.5, 0.06, 0.32]} c="#d4dada" metal={0.02} rough={0.88} />
      <B p={[0, 0.71, size[2] / 2 + 0.045]} s={[size[0] - 0.24, 0.018, 0.016]} c={PALETTE.medCyan} e={PALETTE.medCyan} ei={0.9} />
      <B p={[0, 0.71, -size[2] / 2 - 0.045]} s={[size[0] - 0.24, 0.018, 0.016]} c={PALETTE.medCyan} e={PALETTE.medCyan} ei={0.9} />
      <mesh position={[0.05, 0.95, 0]} rotation={[0, Math.PI / 2, 0]}>
        <torusGeometry args={[0.72, 0.05, 8, 24, Math.PI]} />
        <meshStandardMaterial color={V2.metalLight} metalness={0.62} roughness={0.34} />
      </mesh>
      <B p={[0.05, 1.15, 0]} s={[0.035, 0.45, size[2] - 0.32]} c={V2.glass} e={PALETTE.medCyan} ei={0.65} metal={0.12} rough={0.2} />
      {([-0.75, 0.75] as const).map((z) => (
        <B key={z} p={[0.15, 0.55, z]} s={[0.06, 0.48, 0.06]} c={V2.metalMid} metal={0.62} rough={0.38} />
      ))}
      {/* Under-bay equipment drawers */}
      {([-0.55, 0.55] as const).map((ox) => (
        <B key={ox} p={[ox, 0.14, size[2] / 2 + 0.02]} s={[0.65, 0.16, 0.04]} c={V2.metalDark} metal={0.8} rough={0.32} />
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
  const spanX = f.x[1] - f.x[0] - 0.35;

  const stool: [number, number, number] = [desk.pos[0] - 0.85, 0, desk.pos[2]];
  const dx = stool[0] - desk.pos[0];
  const dz = stool[2] - desk.pos[2];
  const stoolYaw = Math.atan2(dx, dz);

  return (
    <group>
      <Struct>
        {/* Flush service fascia and inset monitor rail replace exposed conduit. */}
        <B p={[0, 1.35, wallZ + 0.03]} s={[spanX, 2.5, 0.04]} c={V2.metalMid} metal={0.65} rough={0.38} />
        <B p={[0, 0.08, wallZ + 0.05]} s={[spanX - 0.2, 0.08, 0.05]} c={V2.metalDark} metal={0.34} rough={0.58} />
        <B p={[0, Math.min(f.h - 0.34, 2.55), wallZ + 0.08]} s={[spanX - 0.5, 0.04, 0.025]} c={V2.metalLight} metal={0.18} rough={0.6} />
        <B p={[0, Math.min(f.h - 0.39, 2.55), wallZ + 0.085]} s={[spanX - 0.8, 0.014, 0.012]} c={PALETTE.medCyan} e={PALETTE.medCyan} ei={0.55} />

        <MedPod p={bed.pos} size={bed.size} />

        {/* Clinical console desk */}
        <group position={desk.pos}>
          <B p={[0, desk.size[1] / 2, 0]} s={desk.size} c={V2.metalDark} metal={0.75} rough={0.35} />
          <B p={[0, desk.size[1] + 0.02, 0]} s={[desk.size[0] + 0.06, 0.04, desk.size[2] + 0.06]} c={V2.metalLight} metal={0.28} rough={0.5} />
          <B p={[0, desk.size[1] / 2, desk.size[2] / 2 + 0.01]} s={[desk.size[0] - 0.1, desk.size[1] - 0.15, 0.02]} c={V2.panel} metal={0.5} rough={0.4} />
          <Crt p={[-0.05, desk.size[1] + 0.28, 0]} size={[0.42, 0.28]} rot={[0, -Math.PI / 2, 0]} color={PALETTE.medCyan} intensity={1.5} />
          <Toggles p={[0.05, desk.size[1] + 0.04, 0.15]} n={4} step={0.1} lamp={PALETTE.medCyan} />
          <B p={[0, desk.size[1] + 0.04, -0.22]} s={[desk.size[0] - 0.15, 0.012, 0.035]} c="#111" e={V2.light} ei={0.65} />
        </group>

        <group position={stool} rotation={[0, stoolYaw, 0]}>
          <Cy p={[0, 0.22, 0]} rad={0.045} h={0.4} c={V2.metalMid} metal={0.85} rough={0.3} />
          <Cy p={[0, 0.02, 0]} rad={0.16} h={0.03} c={V2.metalDark} metal={0.85} rough={0.3} />
          <B p={[0, 0.44, 0]} s={[0.38, 0.05, 0.38]} c={V2.chairGrey} metal={0.25} rough={0.6} />
          <B p={[0, 0.47, 0]} s={[0.4, 0.02, 0.4]} c={V2.chairOrange} metal={0.2} rough={0.55} />
        </group>

        {/* Hard pharmacy locker */}
        <group position={cab.pos}>
          <B p={[0, cab.size[1] / 2, 0]} s={cab.size} c={V2.metalMid} metal={0.7} rough={0.35} />
          <B p={[-cab.size[0] / 2 - 0.01, 1.9, 0]} s={[0.02, 0.28, 0.08]} c="#111" e={V2.emergencyRed} ei={2.0} />
          <B p={[-cab.size[0] / 2 - 0.01, 1.9, 0]} s={[0.02, 0.08, 0.28]} c="#111" e={V2.emergencyRed} ei={2.0} />
          <B p={[-cab.size[0] / 2 - 0.01, cab.size[1] - 0.1, 0]} s={[0.02, 0.04, cab.size[2] - 0.2]} c={V2.amber} e={V2.amberWarm} ei={2.8} />
        </group>

        {/* Flush vitals strip + octagon porthole (no Screen wall) */}
        <B p={[-0.55, 1.75, wallZ + 0.08]} s={[1.4, 0.1, 0.03]} c="#111" e={PALETTE.medCyan} ei={2.6} />
        <B p={[-0.55, 1.55, wallZ + 0.075]} s={[1.1, 0.04, 0.02]} c="#111" e={V2.amber} ei={2.0} />
        <group position={[spanX / 2 - 0.5, 1.7, wallZ + 0.08]}>
          <Cy p={[0, 0, 0]} rad={0.32} h={0.07} c={V2.metalLight} metal={0.9} rough={0.22} r={[Math.PI / 2, 0, 0]} seg8 />
          <Cy p={[0, 0, 0.02]} rad={0.24} h={0.03} c={V2.glass} e={V2.glassEmissive} ei={1.3} r={[Math.PI / 2, 0, 0]} metal={0.1} rough={0.12} seg8 />
        </group>

        {/* Mess-tier cove + pendants */}
        <B p={[0, Math.min(f.h - 0.08, 2.9), 0]} s={[spanX, 0.045, 0.08]} c={V2.metalMid} metal={0.18} rough={0.72} />
        <B p={[0, Math.min(f.h - 0.07, 2.9), 0]} s={[spanX - 0.3, 0.018, 0.035]} c={V2.light} e={V2.light} ei={0.78} />
        <B p={[0, 0.08, 0]} s={[spanX - 0.3, 0.02, 0.035]} c="#718085" metal={0.08} rough={0.76} />
        <B p={[0, Math.min(f.h - 0.22, 2.72), wallZ + 0.03]} s={[spanX - 0.5, 0.018, 0.02]} c={PALETTE.medCyan} e={PALETTE.medCyan} ei={0.75} />
        {[-0.85, 0.85].map((lx) => (
          <group key={lx} position={[bed.pos[0] + lx * 0.3, 0, bed.pos[2]]}>
            <Cy p={[lx, Math.min(f.h - 0.15, 2.82), 0]} rad={0.08} h={0.035} c={V2.metalMid} metal={0.42} rough={0.45} />
            <Sp p={[lx, Math.min(f.h - 0.22, 2.75), 0]} rad={0.027} c="#fff" e={V2.light} ei={1.1} />
          </group>
        ))}
      </Struct>
      <Detail>
        <group position={bed.pos}>
          <B p={[-0.75, 0.82, 0]} s={[0.28, 0.06, 0.5]} c={V2.chairGrey} metal={0.2} rough={0.7} />
          <Sp p={[0.55, 0.9, 0]} rad={0.03} c={PALETTE.medCyan} e={PALETTE.medCyan} ei={3.2} />
        </group>
        <group position={[bed.pos[0] - 0.95, 0, bed.pos[2] + 0.7]}>
          <Cy p={[0, 0.03, 0]} rad={0.18} h={0.05} c={V2.metalDark} metal={0.85} rough={0.3} />
          <Cy p={[0, 0.9, 0]} rad={0.018} h={1.75} c={V2.metalLight} metal={0.9} rough={0.25} />
          <B p={[0, 1.75, 0]} s={[0.26, 0.02, 0.02]} c={V2.metalLight} metal={0.9} rough={0.25} />
          <B p={[0.1, 1.55, 0]} s={[0.08, 0.14, 0.04]} c="#0a2828" e={PALETTE.medCyan} ei={1.0} />
        </group>
        {[0.55, 0.95, 1.35].flatMap((y, k) =>
          [0, 1, 2, 3, 4].map((i) => (
            <Cy
              key={`${y}${i}`}
              p={[cabFace - 0.04, y + 0.07, cab.pos[2] - 0.5 + i * 0.25]}
              rad={0.032}
              h={0.1 + ((i + k) % 3) * 0.03}
              c={[V2.metalLight, V2.amber, V2.emergencyRed][(i + k) % 3]}
              metal={0.35}
              rough={0.45}
            />
          )),
        )}
        {[0.55, 0.95, 1.35].map((y) => (
          <B key={y} p={[cabFace - 0.04, y, cab.pos[2]]} s={[0.08, 0.025, cab.size[2] - 0.1]} c={V2.metalMid} metal={0.85} rough={0.3} />
        ))}
      </Detail>
      <CounselNook />
    </group>
  );
}
