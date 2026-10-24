/* Cabin Zhou v2 - used-future berth (not apartment): bolted floor, metal bunk, bulkhead liners, conduit, mess-tier amber cove. */
import { CREW_BY_ID } from '../../../crew.config';
import { PALETTE } from '../../../ship.config';
import { Label, labelWidth } from '../../decks/decor';
import { B, Cy, Sp, mat } from '../../decks/primitives';
import { backLocal, furnLocal, roomFrame } from '../../interior/layout';
import { Detail, Struct } from '../../interior/props/common';
import { Crt, Toggles } from '../../interior/props/parts';
import { WRENCH_GEO } from '../../interior/props/shaders';
import { V2 } from '../materials';

const ZHOU = 'cabin_zhou' as const;
const ZHOU_COLOR = '#F0B429';

/** Bolted deck plates - same language as BridgeV2, lifts dark living-zone floor. */
function BoltedDeck({ x0, x1, z0, z1 }: { x0: number; x1: number; z0: number; z1: number }) {
  const tiles: Array<[number, number]> = [];
  for (let x = x0 + 0.55; x <= x1 - 0.55; x += 1.05) {
    for (let z = z0 + 0.55; z <= z1 - 0.4; z += 1.05) tiles.push([x, z]);
  }
  return (
    <group>
      {tiles.map(([x, z], i) => (
        <group key={i} position={[x, 0.012, z]}>
          <B p={[0, 0, 0]} s={[0.98, 0.02, 0.98]} c={V2.floor} metal={0.75} rough={0.42} />
          {([-0.4, 0.4] as const).flatMap((dx) =>
            ([-0.4, 0.4] as const).map((dz) => (
              <Cy key={`${dx}${dz}`} p={[dx, 0.02, dz]} rad={0.03} h={0.018} c={V2.bolt} metal={0.9} rough={0.25} />
            )),
          )}
        </group>
      ))}
    </group>
  );
}

/** Flush metal bunk - hard berth, not soft residential bed frame. */
function MetalBunk({ p, size }: { p: [number, number, number]; size: [number, number, number] }) {
  const [bx, , bz] = p;
  return (
    <group>
      <B p={[bx, 0.18, bz]} s={[size[0], 0.36, size[2]]} c={V2.metalDark} metal={0.8} rough={0.32} />
      <B p={[bx, 0.38, bz]} s={[size[0] + 0.04, 0.04, size[2] + 0.04]} c={V2.metalMid} metal={0.85} rough={0.28} />
      {/* Thin pad - muted, not hotel bedding */}
      <B p={[bx, 0.48, bz]} s={[size[0] - 0.1, 0.1, size[2] - 0.1]} c={V2.chairGrey} metal={0.15} rough={0.7} />
      <B p={[bx + 0.15, 0.54, bz]} s={[1.35, 0.03, size[2] - 0.12]} c={ZHOU_COLOR} e={ZHOU_COLOR} ei={0.45} rough={0.7} metal={0.1} />
      {/* Side rails / headboard bulkhead */}
      <B p={[bx - size[0] / 2 + 0.04, 0.7, bz]} s={[0.06, 0.7, size[2] - 0.08]} c={V2.metalMid} metal={0.8} rough={0.3} />
      <B p={[bx - size[0] / 2 + 0.06, 0.95, bz]} s={[0.03, 0.08, size[2] - 0.2]} c="#111" e={V2.amberWarm} ei={2.6} />
      <B p={[bx + size[0] / 2 - 0.04, 0.55, bz]} s={[0.05, 0.35, size[2] - 0.1]} c={V2.metalLight} metal={0.85} rough={0.28} />
      {/* Under-bunk cargo drawers */}
      {([-0.55, 0.55] as const).map((ox) => (
        <B key={ox} p={[bx + ox, 0.12, bz + size[2] / 2 + 0.01]} s={[0.7, 0.18, 0.04]} c={V2.metalDark} metal={0.75} rough={0.35} />
      ))}
      <B p={[bx - 0.7, 0.55, bz]} s={[0.28, 0.06, 0.42]} c={V2.panel} metal={0.4} rough={0.55} />
    </group>
  );
}

export function CabinZhouV2() {
  const crew = CREW_BY_ID.zhou_shenxing;
  const bed = furnLocal(ZHOU, 'bed');
  const desk = furnLocal(ZHOU, 'desk');
  const locker = furnLocal(ZHOU, 'locker');
  const stool = furnLocal(ZHOU, 'stool');
  const f = roomFrame(ZHOU);
  const wall = backLocal(ZHOU, [f.x[0] + 0.2, f.x[1] - 0.2], [0.2, 2.6]);
  const [bx, , bz] = bed.pos;
  const spanX = f.x[1] - f.x[0] - 0.35;

  const dx = stool.pos[0] - desk.pos[0];
  const dz = stool.pos[2] - desk.pos[2];
  const stoolYaw = Math.atan2(dx, dz);

  return (
    <group>
      <Struct>
        <BoltedDeck x0={f.x[0]} x1={f.x[1]} z0={f.z[0]} z1={Math.min(f.z[1], 3.6)} />

        {/* Back-wall metal liners + kick (bright midtones over dark living shell) - low profile, camera-safe */}
        <B p={[0, 1.35, wall + 0.04]} s={[spanX, 2.4, 0.04]} c={V2.metalMid} metal={0.65} rough={0.38} />
        <B p={[0, 0.08, wall + 0.05]} s={[spanX - 0.2, 0.14, 0.05]} c={V2.metalLight} metal={0.8} rough={0.3} />
        {/* Vertical bulkhead ribs */}
        {[-spanX / 2 + 0.15, -0.55, 0.55, spanX / 2 - 0.15].map((x) => (
          <B key={x} p={[x, 1.4, wall + 0.07]} s={[0.06, 2.5, 0.05]} c={V2.metalLight} metal={0.85} rough={0.28} />
        ))}
        {/* Ceiling conduit run + clamps */}
        <Cy p={[0, Math.min(f.h - 0.35, 2.55), wall + 0.18]} rad={0.045} h={spanX - 0.4} c={V2.metalLight} metal={0.9} rough={0.25} r={[0, 0, Math.PI / 2]} />
        <Cy p={[0, Math.min(f.h - 0.42, 2.48), wall + 0.28]} rad={0.03} h={spanX - 0.6} c={V2.bolt} metal={0.9} rough={0.25} r={[0, 0, Math.PI / 2]} />
        {[-1.0, 0, 1.0].map((x) => (
          <B key={`c${x}`} p={[x, Math.min(f.h - 0.38, 2.52), wall + 0.22]} s={[0.08, 0.1, 0.14]} c={V2.metalDark} metal={0.8} rough={0.3} />
        ))}

        <MetalBunk p={bed.pos} size={bed.size} />

        {/* Console desk - metal workstation, not wood furniture */}
        <group position={desk.pos}>
          <B p={[0, desk.size[1] / 2, 0]} s={desk.size} c={V2.metalDark} metal={0.75} rough={0.35} />
          <B p={[0, desk.size[1] + 0.02, 0]} s={[desk.size[0] + 0.06, 0.04, desk.size[2] + 0.06]} c={V2.metalLight} metal={0.85} rough={0.28} />
          <B p={[0, desk.size[1] / 2, desk.size[2] / 2 + 0.01]} s={[desk.size[0] - 0.1, desk.size[1] - 0.15, 0.02]} c={V2.panel} metal={0.5} rough={0.4} />
          <Crt
            p={[0, desk.size[1] + 0.24, 0]}
            size={[0.3, 0.2]}
            rot={[0, desk.pos[0] > 0 ? -Math.PI / 2 : Math.PI / 2, 0]}
            color={PALETTE.amber}
            intensity={1.5}
          />
          <Toggles p={[0.02, desk.size[1] + 0.05, 0.28]} n={3} step={0.1} lamp={V2.amber} />
          <B p={[0, desk.size[1] + 0.05, -0.28]} s={[desk.size[0] - 0.12, 0.02, 0.05]} c="#111" e={V2.amberWarm} ei={2.8} />
        </group>

        {/* Stool faces desk (mess atan2) */}
        <group position={stool.pos} rotation={[0, stoolYaw, 0]}>
          <Cy p={[0, (stool.seatH! - 0.05) / 2, 0]} rad={0.045} h={stool.seatH! - 0.05} c={V2.metalMid} metal={0.85} rough={0.3} />
          <Cy p={[0, 0.015, 0]} rad={stool.size[0] * 0.42} h={0.03} c={V2.metalDark} metal={0.85} rough={0.3} />
          <B p={[0, stool.seatH! - 0.02, 0]} s={[stool.size[0], 0.05, stool.size[0]]} c={V2.chairGrey} metal={0.25} rough={0.6} />
          <B p={[0, stool.seatH!, 0]} s={[stool.size[0] + 0.02, 0.02, stool.size[0] + 0.02]} c={V2.chairOrange} metal={0.2} rough={0.55} />
        </group>

        {/* Hard locker + status strip */}
        <group position={locker.pos}>
          <B p={[0, locker.size[1] / 2, 0]} s={locker.size} c={V2.metalMid} metal={0.7} rough={0.35} />
          <B p={[0, locker.size[1] / 2, locker.size[2] / 2 + 0.01]} s={[locker.size[0] - 0.08, locker.size[1] - 0.2, 0.02]} c={V2.metalDark} metal={0.75} rough={0.35} />
          <B p={[0, locker.size[1] - 0.12, locker.size[2] / 2 + 0.02]} s={[locker.size[0] - 0.15, 0.04, 0.03]} c={V2.amber} e={V2.amberWarm} ei={2.8} />
          <B p={[0, 1.55, locker.size[2] / 2 + 0.02]} s={[0.05, 0.22, 0.03]} c={V2.bolt} metal={0.9} rough={0.25} />
        </group>

        {/* Octagon porthole - brighter cyan glass (galley language) */}
        <group position={[bx + 0.85, 1.75, wall + 0.08]}>
          <Cy p={[0, 0, 0]} rad={0.36} h={0.07} c={V2.metalLight} metal={0.9} rough={0.22} r={[Math.PI / 2, 0, 0]} seg8 />
          <Cy p={[0, 0, 0.02]} rad={0.28} h={0.035} c={V2.glass} e={V2.glassEmissive} ei={1.5} r={[Math.PI / 2, 0, 0]} metal={0.1} rough={0.12} seg8 />
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
            const a = (i * Math.PI) / 4;
            return <Cy key={i} p={[Math.cos(a) * 0.3, Math.sin(a) * 0.3, 0.04]} rad={0.025} h={0.035} c={V2.bolt} metal={0.9} rough={0.25} r={[Math.PI / 2, 0, 0]} />;
          })}
        </group>

        {/* Mess-tier cove + pendants (ei matched to MessV2 3.4 / 2.4 / 3.8) */}
        <B p={[0, Math.min(f.h - 0.08, 2.9), 0]} s={[spanX, 0.05, 0.1]} c={V2.amber} e={V2.amberWarm} ei={3.4} />
        <B p={[0, 0.08, 0]} s={[spanX - 0.3, 0.03, 0.06]} c={V2.amber} e={V2.amberWarm} ei={2.4} />
        <B p={[0, Math.min(f.h - 0.2, 2.7), wall + 0.03]} s={[spanX - 0.4, 0.03, 0.04]} c={V2.amber} e={V2.amber} ei={2.8} />
        <B p={[0, 0.08, wall + 0.1]} s={[spanX - 0.5, 0.03, 0.05]} c={PALETTE.medCyan} e={PALETTE.medCyan} ei={1.8} />
        {[-0.7, 0.7].map((dxLamp) => (
          <group key={dxLamp} position={[bx + dxLamp, 0, bz]}>
            <Cy p={[0, Math.min(f.h - 0.15, 2.82), 0]} rad={0.12} h={0.05} c={V2.metalMid} metal={0.75} rough={0.35} />
            <Sp p={[0, Math.min(f.h - 0.22, 2.75), 0]} rad={0.04} c="#fff" e={V2.amberWarm} ei={3.8} />
          </group>
        ))}
      </Struct>
      <Detail>
        {/* Zhou wrench keepsake on bulkhead */}
        <group position={[bx - 0.85, 1.35, wall + 0.1]} rotation={[0, 0, 0.35]}>
          <mesh geometry={WRENCH_GEO} material={mat('#9aa3ad', undefined, 1, 0.9, 0.45)} scale={[0.75, 0.75, 1]} />
          <B p={[0, 0.42, 0.01]} s={[0.04, 0.04, 0.04]} c={V2.metalDark} metal={0.85} rough={0.28} />
        </group>

        <group position={[locker.pos[0], 1.85, locker.pos[2] + locker.size[2] / 2 + 0.01]}>
          <B p={[0, 0, 0]} s={[labelWidth(crew.name, 0.09) + 0.06, 0.13, 0.016]} c="#14171c" metal={0.85} rough={0.28} />
          <Label label={crew.name} h={0.09} p={[0, 0, 0.009]} />
        </group>

        {/* Tool rack / lived-in hardware (not knick-knacks) */}
        <B p={[desk.pos[0], desk.size[1] + 0.55, desk.pos[2]]} s={[0.04, 0.04, 0.7]} c={V2.metalLight} metal={0.9} rough={0.2} />
        {[0.15, 0.35, 0.55].map((t, i) => (
          <B key={t} p={[desk.pos[0] + 0.04, desk.size[1] + 0.35 - i * 0.02, desk.pos[2] - 0.25 + t]} s={[0.02, 0.22 + (i % 2) * 0.06, 0.02]} c={V2.bolt} metal={0.9} rough={0.25} />
        ))}
        <Cy p={[desk.pos[0], desk.size[1] + 0.05, desk.pos[2] + 0.22]} rad={0.03} h={0.07} c={V2.metalLight} metal={0.85} rough={0.28} />
        <Sp p={[bx - 0.9, 1.0, wall + 0.12]} rad={0.028} c="#fff" e={V2.amberWarm} ei={3.2} />
      </Detail>
    </group>
  );
}
