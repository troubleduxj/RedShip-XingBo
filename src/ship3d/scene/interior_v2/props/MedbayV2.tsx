/* Medbay v2 - two full treatment bays, an open center route, nurse station and a separated counseling nook. */
import { PALETTE } from '../../../ship.config';
import { B, Cy, Sp } from '../../decks/primitives';
import { backLocal, furnLocal, roomFrame } from '../../interior/layout';
import { Detail, Struct } from '../../interior/props/common';
import { Crt, Toggles } from '../../interior/props/parts';
import { V2 } from '../materials';
import { CounselNook } from './CounselNook';
import { MedbayGlb } from './MedbayGlb';
import { FinishedCeiling, MatteDeck } from './SealedBank';

const USE_GLB = true;

/** Integrated diagnostics bed: dark chassis, ceramic mattress and a slim cyan scan frame. */
function MedPod({ p, size }: { p: [number, number, number]; size: [number, number, number] }) {
  const canopyLen = size[2] * 0.68;
  const canopyZ = -size[2] / 2 + canopyLen / 2 + 0.04;
  return (
    <group position={p}>
      <B p={[0, 0.16, 0]} s={[size[0] + 0.18, 0.32, size[2] + 0.16]} c={V2.metalMid} metal={0.22} rough={0.62} />
      <B p={[0, 0.38, 0]} s={[size[0] + 0.06, 0.16, size[2] + 0.04]} c={V2.metalLight} metal={0.12} rough={0.72} />
      <B p={[0, 0.52, 0]} s={[size[0] - 0.08, 0.1, size[2] - 0.1]} c={V2.whiteSoft} metal={0.03} rough={0.9} />
      <B p={[0, 0.58, -size[2] * 0.34]} s={[0.5, 0.08, 0.3]} c="#e8e6e2" metal={0.02} rough={0.92} />
      {/* Headwall + enclosed treatment canopy with a cyan lip, matching the reference bays. */}
      <B p={[0, 1.2, -size[2] / 2 - 0.02]} s={[size[0] + 0.28, 1.85, 0.1]} c={V2.metalLight} metal={0.1} rough={0.8} />
      <B p={[0, 1.3, -size[2] / 2 + 0.05]} s={[size[0] - 0.08, 0.95, 0.04]} c={V2.panel} metal={0.1} rough={0.74} />
      <B p={[0, 1.42, -size[2] / 2 + 0.07]} s={[0.7, 0.42, 0.02]} c="#101820" e={PALETTE.medCyan} ei={0.24} />
      {([-0.28, 0, 0.28] as const).map((x) => (
        <B key={x} p={[x, 0.95, -size[2] / 2 + 0.07]} s={[0.2, 0.16, 0.02]} c="#101820" e={PALETTE.medCyan} ei={0.16} />
      ))}
      <B p={[0, 1.78, canopyZ]} s={[size[0] + 0.22, 0.1, canopyLen + 0.08]} c={V2.metalLight} metal={0.1} rough={0.78} />
      <B p={[0, 1.7, canopyZ]} s={[size[0] - 0.04, 0.02, canopyLen - 0.06]} c={V2.light} e={V2.light} ei={0.28} />
      <B p={[0, 1.64, canopyZ]} s={[size[0] + 0.18, 0.016, canopyLen]} c={PALETTE.medCyan} e={PALETTE.medCyan} ei={0.36} />
      {([-1, 1] as const).map((side) => (
        <B key={side} p={[side * (size[0] / 2 + 0.04), 1.28, canopyZ]} s={[0.08, 0.95, canopyLen + 0.02]} c={V2.metalLight} metal={0.12} rough={0.76} />
      ))}
      {/* Soft inner hood lining. */}
      <B p={[0, 1.55, canopyZ]} s={[size[0] - 0.02, 0.04, canopyLen - 0.08]} c={V2.panel} metal={0.08} rough={0.84} />
      <B p={[size[0] / 2 + 0.04, 1.2, -size[2] / 2 + 0.22]} s={[0.04, 0.28, 0.36]} c="#101820" e={PALETTE.medCyan} ei={0.22} />
    </group>
  );
}

function BayMark({ p, size }: { p: [number, number, number]; size: [number, number, number] }) {
  const w = size[0] + 0.7;
  const d = size[2] + 0.55;
  const y = 0.016;
  return (
    <group position={[p[0], 0, p[2]]}>
      <B p={[0, y, d / 2]} s={[w, 0.01, 0.03]} c={V2.whiteSoft} metal={0.02} rough={0.7} />
      <B p={[0, y, -d / 2]} s={[w, 0.01, 0.03]} c={V2.whiteSoft} metal={0.02} rough={0.7} />
      <B p={[-w / 2, y, 0]} s={[0.03, 0.01, d]} c={V2.whiteSoft} metal={0.02} rough={0.7} />
      <B p={[w / 2, y, 0]} s={[0.03, 0.01, d]} c={V2.whiteSoft} metal={0.02} rough={0.7} />
    </group>
  );
}

export function MedbayV2() {
  const bed = furnLocal('medbay', 'bed');
  const bedAux = furnLocal('medbay', 'bed_aux');
  const desk = furnLocal('medbay', 'desk');
  const cab = furnLocal('medbay', 'cabinet');
  const f = roomFrame('medbay');
  const wallZ = backLocal('medbay', [-2.55, 2.55], [0.2, 2.6]);
  const cabFace = cab.pos[0] - cab.size[0] / 2;
  const spanX = f.x[1] - f.x[0] - 0.35;

  const stool: [number, number, number] = [desk.pos[0] - 0.72, 0, desk.pos[2]];
  const dx = desk.pos[0] - stool[0];
  const dz = desk.pos[2] - stool[2];
  const stoolYaw = Math.atan2(dx, dz);
  const workFacingX = desk.pos[0] < 0 ? 1 : -1;
  const workFaceX = workFacingX * (desk.size[0] / 2 + 0.015);
  const tea = furnLocal('medbay', 'tea_table');
  const dividerX = 19.25 - f.o[0];

  return (
    <group>
      <Struct>
        <MatteDeck x0={f.x[0] + 0.1} x1={f.x[1] - 0.1} z0={f.z[0] + 0.15} z1={f.z[1] - 0.1} />
        <FinishedCeiling f={f} extendFront={1.8} extendBack={0.1} strips={2} ei={0.32} />
        {/* Two long linear coves, matching the medbay still. */}
        {([-spanX * 0.18, spanX * 0.18] as const).map((x) => (
          <B key={x} p={[x, Math.min(f.h - 0.2, 2.76), (f.z[0] + f.z[1]) / 2]} s={[0.12, 0.02, Math.max(6.5, f.z[1] - f.z[0] - 0.6)]} c={V2.light} e={V2.light} ei={0.36} />
        ))}
        <B p={[0, 1.35, wallZ + 0.03]} s={[spanX, 2.5, 0.08]} c={V2.metalLight} metal={0.08} rough={0.84} />
        <B p={[f.x[0] + 0.06, 1.4, (f.z[0] + f.z[1]) / 2]} s={[0.14, 2.75, f.z[1] - f.z[0] - 0.15]} c="#b8bbb8" metal={0.06} rough={0.88} />
        <B p={[f.x[1] - 0.06, 1.4, (f.z[0] + f.z[1]) / 2]} s={[0.14, 2.75, f.z[1] - f.z[0] - 0.15]} c="#b8bbb8" metal={0.06} rough={0.88} />
        {[-1.4, 0.4, 2.2].map((z) => (
          <group key={z}>
            <B p={[f.x[0] + 0.12, 1.5, z]} s={[0.06, 1.15, 1.05]} c={V2.panel} metal={0.08} rough={0.82} />
            <B p={[f.x[0] + 0.15, 1.5, z]} s={[0.02, 0.9, 0.82]} c="#c5cac8" e={V2.light} ei={0.07} metal={0.05} rough={0.4} />
          </group>
        ))}
        {/* Recessed equipment niches along the back wall. */}
        {[-1.6, 0, 1.6].map((x) => (
          <group key={x} position={[x, 1.35, wallZ + 0.06]}>
            <B p={[0, 0, 0]} s={[1.15, 1.15, 0.08]} c={V2.panel} metal={0.1} rough={0.76} />
            <B p={[0, 0, 0.03]} s={[0.92, 0.9, 0.02]} c="#b8bec2" e={V2.light} ei={0.08} metal={0.05} rough={0.35} />
          </group>
        ))}
        <B p={[0, 0.08, wallZ + 0.05]} s={[spanX - 0.2, 0.08, 0.05]} c={V2.panel} metal={0.12} rough={0.76} />

        {/* A clear two-person aisle from the entry, with painted deck marks. */}
        <B p={[-0.72, 0.014, 0]} s={[0.03, 0.01, 9.5]} c={V2.whiteSoft} metal={0.02} rough={0.7} />
        <B p={[0.72, 0.014, 0]} s={[0.03, 0.01, 9.5]} c={V2.whiteSoft} metal={0.02} rough={0.7} />

        {USE_GLB ? (
          <>
            <MedbayGlb />
            <BayMark p={bed.pos} size={bed.size} />
            <BayMark p={bedAux.pos} size={bedAux.size} />
            {/* Divider only — chairs / tea table / bookshelf are already in the glb. */}
            <B p={[dividerX, 0.58, tea.pos[2]]} s={[0.08, 1.12, 1.05]} c={V2.metalMid} metal={0.2} rough={0.72} />
            <B p={[dividerX, 1.02, tea.pos[2]]} s={[0.035, 0.025, 0.88]} c={V2.light} e={V2.light} ei={0.22} />
          </>
        ) : (
          <>
            <MedPod p={bed.pos} size={bed.size} />
            <MedPod p={bedAux.pos} size={bedAux.size} />
            <BayMark p={bed.pos} size={bed.size} />
            <BayMark p={bedAux.pos} size={bedAux.size} />
            {/* Privacy screen between the two treatment bays. */}
            <B p={[((bed.pos[0] + bedAux.pos[0]) / 2), 1.05, (bed.pos[2] + bedAux.pos[2]) / 2]} s={[0.04, 1.7, 0.7]} c={V2.metalLight} metal={0.1} rough={0.78} />

            {/* Nurse station sits at the entrance, outside the treatment traffic lane. */}
            <group position={desk.pos}>
              <B p={[0, desk.size[1] / 2, 0]} s={desk.size} c={V2.panel} metal={0.14} rough={0.76} />
              <B p={[0, desk.size[1] + 0.02, 0]} s={[desk.size[0] + 0.06, 0.035, desk.size[2] + 0.06]} c={V2.whiteSoft} metal={0.04} rough={0.86} />
              <B p={[workFaceX, desk.size[1] / 2, 0]} s={[0.02, desk.size[1] - 0.15, desk.size[2] - 0.1]} c={V2.panel} metal={0.5} rough={0.4} />
              <Crt p={[workFaceX, desk.size[1] + 0.28, 0]} size={[0.42, 0.28]} rot={[0, workFacingX * Math.PI / 2, 0]} color={PALETTE.medCyan} intensity={0.5} />
              <Toggles p={[0.05, desk.size[1] + 0.04, 0.15]} n={4} step={0.1} lamp={PALETTE.medCyan} />
              <B p={[0, desk.size[1] + 0.04, -0.22]} s={[desk.size[0] - 0.15, 0.012, 0.035]} c="#111" e={V2.light} ei={0.28} />
            </group>

            <group position={stool} rotation={[0, stoolYaw, 0]}>
              <Cy p={[0, 0.22, 0]} rad={0.045} h={0.4} c={V2.metalMid} metal={0.85} rough={0.3} />
              <Cy p={[0, 0.02, 0]} rad={0.16} h={0.03} c={V2.metalDark} metal={0.85} rough={0.3} />
              <Cy p={[0, 0.45, 0]} rad={0.18} h={0.06} c={V2.chairGrey} metal={0.08} rough={0.82} />
            </group>

            {/* Inset pharmacy storage is close to the entry and clear of both beds. */}
            <group position={cab.pos}>
              <B p={[0, cab.size[1] / 2, 0]} s={cab.size} c={V2.metalMid} metal={0.7} rough={0.35} />
              <B p={[-cab.size[0] / 2 - 0.01, 1.9, 0]} s={[0.02, 0.28, 0.08]} c="#111" e={V2.emergencyRed} ei={0.3} />
              <B p={[-cab.size[0] / 2 - 0.01, 1.9, 0]} s={[0.02, 0.08, 0.28]} c="#111" e={V2.emergencyRed} ei={0.3} />
              <B p={[-cab.size[0] / 2 - 0.01, cab.size[1] - 0.1, 0]} s={[0.02, 0.04, cab.size[2] - 0.2]} c={V2.light} e={V2.light} ei={0.22} />
            </group>
          </>
        )}
      </Struct>
      {USE_GLB ? null : (
        <Detail>
          {[bed, bedAux].map((bay, i) => (
            <group key={i} position={bay.pos}>
              <B p={[0, 0.82, -0.45]} s={[0.36, 0.055, 0.38]} c={V2.chairGrey} metal={0.1} rough={0.78} />
              <Sp p={[0.48, 0.9, 0.45]} rad={0.025} c={PALETTE.medCyan} e={PALETTE.medCyan} ei={0.45} />
            </group>
          ))}
          <group position={[bed.pos[0] - 0.95, 0, bed.pos[2] + 1.5]}>
            <Cy p={[0, 0.03, 0]} rad={0.18} h={0.05} c={V2.metalDark} metal={0.85} rough={0.3} />
            <Cy p={[0, 0.9, 0]} rad={0.018} h={1.75} c={V2.metalLight} metal={0.9} rough={0.25} />
            <B p={[0, 1.75, 0]} s={[0.26, 0.02, 0.02]} c={V2.metalLight} metal={0.9} rough={0.25} />
            <B p={[0.1, 1.55, 0]} s={[0.08, 0.14, 0.04]} c="#0a2828" e={PALETTE.medCyan} ei={0.4} />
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
      )}
      {USE_GLB ? null : <CounselNook />}
    </group>
  );
}
