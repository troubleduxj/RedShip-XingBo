/* Hydro v2 - ship hydroponics atrium: metal grow racks, tank, bench. Industrial greenhouse, not residential. */
import { PALETTE } from '../../../ship.config';
import { B, Cy, Sp } from '../../decks/primitives';
import { furnLocal, roomFrame } from '../../interior/layout';
import { Detail, Struct } from '../../interior/props/common';
import { V2 } from '../materials';
import { HydroGlb } from './HydroGlb';

const USE_GLB = true;

const SHELVES = [0.4, 0.95, 1.5, 2.05];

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
  const bench = furnLocal('hydro', 'bench');
  const tank = furnLocal('hydro', 'tank');
  const f = roomFrame('hydro');
  const spanX = f.x[1] - f.x[0] - 0.35;
  const len = rack.size[0] - 0.1;
  const bays = [-len / 3, 0, len / 3];

  return (
    <group>
      <Struct>
        <BoltedDeckHydro x0={f.x[0]} x1={f.x[1]} z0={f.z[0]} z1={Math.min(f.z[1], 3.8)} />

        {USE_GLB ? (
          <HydroGlb />
        ) : (
          <>
            {/* Grow rack - metal posts + trays + cyan/magenta grow strips (ship farm, not planter boxes) */}
            {[-len / 2, -len / 6, len / 6, len / 2].map((x) => (
              <B key={x} p={[rack.pos[0] + x, rack.size[1] / 2, rack.pos[2]]} s={[0.08, rack.size[1], 0.08]} c={V2.metalLight} metal={0.85} rough={0.28} />
            ))}
            {bays.flatMap((bx, bi) =>
              SHELVES.map((y, si) => {
                const w = len / 3 - 0.14;
                return (
                  <group key={`${bi}-${si}`} position={[rack.pos[0] + bx, 0, rack.pos[2]]}>
                    <B p={[0, y, 0]} s={[w, 0.05, rack.size[2]]} c={V2.metalMid} metal={0.7} rough={0.4} />
                    <B p={[0, y + 0.08, 0.02]} s={[w * 0.9, 0.12, rack.size[2] * 0.7]} c="#2a4a28" metal={0.15} rough={0.85} />
                    <B p={[0, y + 0.42, 0.12]} s={[w * 0.85, 0.03, 0.08]} c="#111" e={si % 2 ? PALETTE.hydroGreen : '#ff5fd2'} ei={2.8} />
                  </group>
                );
              }),
            )}
            {/* Top canopy rail */}
            <B p={[rack.pos[0], rack.size[1] + 0.02, rack.pos[2]]} s={[len + 0.2, 0.05, 0.12]} c={V2.metalLight} metal={0.85} rough={0.28} />
            <B p={[rack.pos[0], rack.size[1] - 0.08, rack.pos[2] + 0.15]} s={[len * 0.9, 0.03, 0.06]} c="#111" e={PALETTE.hydroGreen} ei={3.0} />

            {/* Irrigation conduit along rack */}
            <Cy p={[rack.pos[0], 1.3, rack.pos[2] + 0.38]} rad={0.025} h={len * 0.92} c={V2.metalLight} metal={0.9} rough={0.25} r={[0, 0, Math.PI / 2]} />
            <Cy p={[rack.pos[0] + len / 2 - 0.12, 1.3, rack.pos[2] + 0.38]} rad={0.04} h={2.2} c={V2.bolt} metal={0.9} rough={0.25} />

            {/* Nutrient tank - metal cylinder + cyan fill glow */}
            <group position={tank.pos}>
              <Cy p={[0, tank.size[1] / 2, 0]} rad={tank.size[0] / 2} h={tank.size[1]} c={V2.metalMid} metal={0.65} rough={0.35} />
              <Cy p={[0, tank.size[1] / 2, 0]} rad={tank.size[0] / 2 - 0.06} h={tank.size[1] - 0.2} c="#0a2828" e={PALETTE.medCyan} ei={1.2} />
              <Cy p={[0, tank.size[1] + 0.04, 0]} rad={tank.size[0] / 2 + 0.03} h={0.08} c={V2.metalLight} metal={0.85} rough={0.28} />
              <B p={[0, tank.size[1] - 0.08, tank.size[0] / 2 + 0.02]} s={[0.35, 0.04, 0.03]} c={PALETTE.medCyan} e={PALETTE.medCyan} ei={2.6} />
              {[0.55, 1.35].map((y) => (
                <Cy key={y} p={[0, y, 0]} rad={tank.size[0] / 2 + 0.04} h={0.05} c={V2.bolt} metal={0.9} rough={0.25} />
              ))}
            </group>

            {/* Metal bench (crew perch), not wood furniture */}
            <group position={bench.pos}>
              <B p={[0, bench.size[1] / 2, 0]} s={bench.size} c={V2.metalDark} metal={0.7} rough={0.4} />
              <B p={[0, bench.size[1] + 0.02, 0]} s={[bench.size[0] + 0.04, 0.03, bench.size[2] + 0.04]} c={V2.metalLight} metal={0.85} rough={0.28} />
              <B p={[0, bench.size[1] + 0.04, 0]} s={[bench.size[0] - 0.1, 0.02, bench.size[2] - 0.08]} c={V2.chairGrey} metal={0.2} rough={0.65} />
            </group>
          </>
        )}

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
      {USE_GLB ? null : (
        <Detail>
          {/* Small metal pots at bench ends - hardware, not ceramic home decor */}
          {[-0.5, 0.5].map((x) => (
            <group key={x} position={[bench.pos[0] + x, bench.size[1], bench.pos[2]]}>
              <Cy p={[0, 0.07, 0]} rad={0.07} h={0.14} c={V2.metalDark} metal={0.7} rough={0.4} />
              <Sp p={[0, 0.2, 0]} rad={0.1} c="#3d7a1f" e={PALETTE.hydroGreen} ei={0.7} />
            </group>
          ))}
          <Sp p={[tank.pos[0], 0.4, tank.pos[2] + tank.size[0] / 2 + 0.08]} rad={0.03} c={PALETTE.medCyan} e={PALETTE.medCyan} ei={3.2} />
          {/* Status strip on rack end */}
          <B p={[rack.pos[0] + len / 2 - 0.05, 1.8, rack.pos[2] + rack.size[2] / 2 + 0.02]} s={[0.04, 0.5, 0.03]} c="#111" e={PALETTE.hydroGreen} ei={2.4} />
        </Detail>
      )}
    </group>
  );
}
