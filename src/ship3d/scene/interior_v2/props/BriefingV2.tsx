/* Briefing v2 — watch rest / briefing anteroom on B 30.5–35, seats facing the bridge bulkhead. */
import { PALETTE } from '../../../ship.config';
import { B, Cy } from '../../decks/primitives';
import { backLocal, furnLocal, roomFrame } from '../../interior/layout';
import { Detail, Struct } from '../../interior/props/common';
import { Crt, Toggles } from '../../interior/props/parts';
import { V2 } from '../materials';
import { ArmoryV2 } from './ArmoryV2';
import { BriefingGlb } from './BriefingGlb';
import { SecurityV2 } from './SecurityV2';

const USE_GLB = true;

function BriefSeat({ p, yaw }: { p: [number, number, number]; yaw: number }) {
  return (
    <group position={p} rotation={[0, yaw, 0]}>
      <Cy p={[0, 0.16, 0]} rad={0.1} h={0.3} c={V2.metalMid} metal={0.8} rough={0.35} />
      <B p={[0, 0.44, 0]} s={[0.52, 0.08, 0.5]} c={V2.seatBody} metal={0.15} rough={0.7} />
      <B p={[0, 0.82, 0.18]} s={[0.52, 0.7, 0.08]} c={V2.seatBody} metal={0.15} rough={0.7} />
    </group>
  );
}

export function BriefingV2() {
  const table = furnLocal('briefing', 'table');
  const seat1 = furnLocal('briefing', 'seat_1');
  const seat2 = furnLocal('briefing', 'seat_2');
  const f = roomFrame('briefing');
  const wallZ = backLocal('briefing', [-2.0, 2.0], [0.2, 2.8]);
  const spanX = f.x[1] - f.x[0] - 0.35;
  // Seats face local -Z after yaw=-PI/2 => world +X (bow / briefing screen).
  const yaw = -Math.PI / 2;

  return (
    <group>
      {USE_GLB ? (
        <Struct>
          <BriefingGlb />
          {/* Architectural amber coves only — furniture comes from the glb. */}
          <B p={[0, Math.min(f.h - 0.1, 2.9), 0]} s={[spanX, 0.04, 0.08]} c={V2.amber} e={V2.amberWarm} ei={2.8} />
          <B p={[0, 0.08, 0]} s={[spanX - 0.3, 0.03, 0.06]} c={V2.amber} e={V2.amberWarm} ei={2.4} />
        </Struct>
      ) : (
        <>
          <SecurityV2 />
          <ArmoryV2 />
          <Struct>
            <B p={[0, 0.01, 0]} s={[spanX, 0.02, 8.8]} c={V2.floor} metal={0.65} rough={0.5} />
            <group position={table.pos}>
              <B p={[0, table.size[1] / 2, 0]} s={table.size} c={V2.metalDark} metal={0.7} rough={0.4} />
              <B p={[0, table.size[1] + 0.02, 0]} s={[table.size[0] + 0.06, 0.03, table.size[2] + 0.06]} c={V2.metalLight} metal={0.8} rough={0.3} />
            </group>
            <BriefSeat p={seat1.pos} yaw={yaw} />
            <BriefSeat p={seat2.pos} yaw={yaw} />
            {/* Forward bulkhead screen, toward the bridge door wall. */}
            <group position={[f.x[1] - 0.12, 0, 0]}>
              <B p={[0, 1.35, 0]} s={[0.08, 1.2, 2.2]} c={V2.metalDark} metal={0.7} rough={0.35} />
              <Crt p={[-0.06, 1.4, 0]} size={[1.6, 0.9]} rot={[0, Math.PI / 2, 0]} color={PALETTE.medCyan} intensity={1.15} />
            </group>
            <B p={[0, 1.4, wallZ + 0.03]} s={[spanX, 2.4, 0.04]} c={V2.metalMid} metal={0.6} rough={0.4} />
            <B p={[0, Math.min(f.h - 0.1, 2.9), 0]} s={[spanX, 0.04, 0.08]} c={V2.amber} e={V2.amberWarm} ei={2.8} />
          </Struct>
          <Detail>
            <Toggles p={[table.pos[0] + table.size[0] / 2 - 0.08, table.size[1] + 0.05, table.pos[2]]} n={4} step={0.12} lamp={PALETTE.medCyan} />
            <B p={[0, 0.9, wallZ + 0.06]} s={[1.1, 0.7, 0.03]} c="#111" e={V2.amber} ei={0.35} />
          </Detail>
        </>
      )}
    </group>
  );
}
