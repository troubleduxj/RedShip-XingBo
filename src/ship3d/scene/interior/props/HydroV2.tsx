/* Hydro v2 - ship hydroponics atrium: metal grow racks, tank, bench. Industrial greenhouse, not residential. */
import { PALETTE } from '../../../ship.config';
import { B, Cy, Sp } from '../../decks/primitives';
import { furnLocal, roomFrame } from '../layout';
import { Struct } from './common';
import { V2 } from '../materials';
import { HydroGlb } from './HydroGlb';




function BoltedDeckHydro({ x0, x1, z0, z1 }: { x0: number; x1: number; z0: number; z1: number }) {
  const tiles: Array<[number, number]> = [];
  for (let x = x0 + 0.6; x <= x1 - 0.6; x += 1.15) {
    for (let z = z0 + 0.55; z <= z1 - 0.45; z += 1.15) tiles.push([x, z]);
  }
  return (
    <group>
      {tiles.map(([x, z], i) => (
        <group key={i} position={[x, 0.012, z]}>
          <B p={[0, 0, 0]} s={[1.05, 0.02, 1.05]} c={V2.floor} metal={0.75} rough={0.42} />
          {([-0.42, 0.42] as const).flatMap((dx) =>
            ([-0.42, 0.42] as const).map((dz) => (
              <Cy key={`${dx}${dz}`} p={[dx, 0.02, dz]} rad={0.03} h={0.018} c={V2.bolt} metal={0.9} rough={0.25} />
            )),
          )}
        </group>
      ))}
    </group>
  );
}

export function HydroV2() {
  const rack = furnLocal('hydro', 'rack_back');
  const f = roomFrame('hydro');
  const spanX = f.x[1] - f.x[0] - 0.35;
  const len = rack.size[0] - 0.1;

  return (
    <group>
      <Struct>
        <BoltedDeckHydro x0={f.x[0]} x1={f.x[1]} z0={f.z[0]} z1={Math.min(f.z[1], 3.8)} />

        {<HydroGlb />}

        {/* Skylight strip - atrium light (bright, mess-tier) */}
        <B p={[0, f.h - 0.06, 0.7]} s={[spanX - 0.6, 0.05, 1.5]} c="#cfe8ff" e="#9fd8ff" ei={2.2} />
        <B p={[0, f.h - 0.1, 0.7]} s={[spanX - 0.9, 0.03, 0.08]} c={V2.amber} e={V2.amberWarm} ei={2.6} />

        {/* Mess-tier cove */}
        <B p={[0, Math.min(f.h - 0.18, 2.85), 0]} s={[spanX, 0.05, 0.1]} c={V2.amber} e={V2.amberWarm} ei={3.4} />
        <B p={[0, 0.08, 0]} s={[spanX - 0.4, 0.03, 0.06]} c={PALETTE.medCyan} e={PALETTE.medCyan} ei={2.2} />
        <B p={[0, 0.08, rack.pos[2] + 0.5]} s={[len * 0.85, 0.03, 0.05]} c={PALETTE.hydroGreen} e={PALETTE.hydroGreen} ei={2.0} />
        {[-1.4, 1.4].map((lx) => (
          <group key={lx}>
            <Cy p={[lx, Math.min(f.h - 0.2, 2.78), 0.2]} rad={0.12} h={0.05} c={V2.metalMid} metal={0.75} rough={0.35} />
            <Sp p={[lx, Math.min(f.h - 0.28, 2.7), 0.2]} rad={0.04} c="#fff" e={V2.amberWarm} ei={3.8} />
          </group>
        ))}
      </Struct>
      {null}
    </group>
  );
}
