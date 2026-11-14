/* Armory v2 - ship weapons locker: bolted deck, rifle racks, ammo locker, hazard strips, mess-tier cove. No screen walls. */
import { PALETTE, type Vec3 } from '../../../ship.config';
import { Hazard, Label } from '../../decks/decor';
import { B, Cy, Sp } from '../../decks/primitives';
import { furnLocal, roomFrame } from '../../interior/layout';
import { Detail, Struct } from '../../interior/props/common';
import { V2 } from '../materials';

function BoltedDeck({ x0, x1, z0, z1 }: { x0: number; x1: number; z0: number; z1: number }) {
  const tiles: Array<[number, number]> = [];
  for (let x = x0 + 0.45; x <= x1 - 0.45; x += 0.95) {
    for (let z = z0 + 0.5; z <= z1 - 0.4; z += 1.0) tiles.push([x, z]);
  }
  return (
    <group>
      {tiles.map(([x, z], i) => (
        <group key={i} position={[x, 0.012, z]}>
          <B p={[0, 0, 0]} s={[0.88, 0.02, 0.92]} c={V2.floor} metal={0.75} rough={0.42} />
          {([-0.35, 0.35] as const).flatMap((dx) =>
            ([-0.36, 0.36] as const).map((dz) => (
              <Cy key={`${dx}${dz}`} p={[dx, 0.02, dz]} rad={0.028} h={0.016} c={V2.bolt} metal={0.9} rough={0.25} />
            )),
          )}
        </group>
      ))}
    </group>
  );
}

function Rifle({ p, rotY = 0 }: { p: Vec3; rotY?: number }) {
  return (
    <group position={p} rotation={[0, rotY, 0]}>
      <B p={[0, -0.42, 0]} s={[0.09, 0.26, 0.05]} c={V2.panel} metal={0.45} rough={0.55} />
      <B p={[0, -0.05, 0]} s={[0.07, 0.5, 0.06]} c={V2.metalDark} metal={0.75} rough={0.35} />
      <B p={[0, 0.45, 0]} s={[0.025, 0.5, 0.025]} c={V2.metalLight} metal={0.85} rough={0.28} />
      <B p={[0.05, -0.02, 0]} s={[0.05, 0.16, 0.04]} c={V2.panel} metal={0.45} rough={0.55} />
    </group>
  );
}

export function ArmoryV2() {
  const rack = furnLocal('briefing', 'rack_a');
  const ammo = furnLocal('briefing', 'ammo_locker');
  const f = roomFrame('briefing');
  const sideX = f.x[0] + 0.2;
  const spanX = f.x[1] - f.x[0] - 0.25;
  const aftZ = f.z[0] + 0.06;

  return (
    <group>
      <Struct>
        <BoltedDeck x0={f.x[0]} x1={f.x[1]} z0={f.z[0]} z1={Math.min(f.z[1], 3.5)} />

        {/* Aft bulkhead liner */}
        <B p={[0, 1.3, aftZ]} s={[spanX, 2.4, 0.04]} c={V2.metalMid} metal={0.65} rough={0.38} />
        <B p={[0, 0.08, aftZ + 0.02]} s={[spanX - 0.15, 0.14, 0.05]} c={V2.metalLight} metal={0.8} rough={0.3} />
        {[-spanX / 2 + 0.15, 0, spanX / 2 - 0.15].map((x) => (
          <B key={x} p={[x, 1.35, aftZ + 0.03]} s={[0.06, 2.45, 0.05]} c={V2.metalLight} metal={0.85} rough={0.28} />
        ))}
        <Cy p={[0, Math.min(f.h - 0.35, 2.55), aftZ + 0.14]} rad={0.04} h={spanX - 0.3} c={V2.metalLight} metal={0.9} rough={0.25} r={[0, 0, Math.PI / 2]} />

        {/* Rear rifle rack */}
        <group position={rack.pos}>
          <B p={[0, rack.size[1] / 2, -0.2]} s={[rack.size[0], rack.size[1], 0.12]} c={V2.metalDark} metal={0.7} rough={0.4} />
          {[0.35, 1.0, 1.75].map((y) => (
            <B key={y} p={[0, y, 0]} s={[rack.size[0], 0.05, 0.3]} c={V2.metalLight} metal={0.85} rough={0.28} />
          ))}
          <B p={[0, rack.size[1] - 0.08, 0.02]} s={[rack.size[0] - 0.2, 0.03, 0.04]} c="#111" e={V2.emergencyRed} ei={2.2} />
        </group>

        {/* Side vertical rack */}
        <group position={[sideX, 0, -0.3]}>
          <B p={[0, 0.95, 0]} s={[0.12, 1.9, 1.7]} c={V2.metalDark} metal={0.7} rough={0.4} />
          <B p={[0.12, 0.3, 0]} s={[0.15, 0.05, 1.7]} c={V2.metalLight} metal={0.85} rough={0.28} />
          <B p={[0.08, 1.85, 0]} s={[0.04, 0.03, 1.5]} c="#111" e={V2.amberWarm} ei={2.0} />
        </group>

        {/* Ammo locker */}
        <group position={ammo.pos}>
          <B p={[0, ammo.size[1] / 2, 0]} s={ammo.size} c={V2.metalMid} metal={0.65} rough={0.4} />
          <B p={[0, ammo.size[1] + 0.02, 0]} s={[ammo.size[0] + 0.04, 0.04, ammo.size[2] + 0.04]} c={V2.metalLight} metal={0.85} rough={0.28} />
          <B p={[0, ammo.size[1] - 0.1, ammo.size[2] / 2 + 0.02]} s={[ammo.size[0] - 0.12, 0.04, 0.03]} c={PALETTE.hazardYellow} e={PALETTE.hazardYellow} ei={1.8} />
        </group>

        {/* Octagon porthole */}
        <group position={[spanX / 2 - 0.35, 1.55, aftZ + 0.06]}>
          <Cy p={[0, 0, 0]} rad={0.26} h={0.07} c={V2.metalLight} metal={0.9} rough={0.22} r={[Math.PI / 2, 0, 0]} seg8 />
          <Cy p={[0, 0, 0.02]} rad={0.18} h={0.03} c={V2.glass} e={V2.glassEmissive} ei={1.1} r={[Math.PI / 2, 0, 0]} metal={0.1} rough={0.12} seg8 />
        </group>

        <B p={[0, Math.min(f.h - 0.08, 2.85), 0]} s={[spanX, 0.05, 0.1]} c={V2.amber} e={V2.amberWarm} ei={3.4} />
        <B p={[0, 0.08, 0]} s={[spanX - 0.2, 0.03, 0.06]} c={V2.amber} e={V2.amberWarm} ei={2.4} />
        <B p={[0, Math.min(f.h - 0.2, 2.68), aftZ + 0.02]} s={[spanX - 0.3, 0.03, 0.04]} c={V2.emergencyRed} e={V2.emergencyRed} ei={2.0} />
        {([-0.55, 0.55] as const).map((lx) => (
          <group key={lx}>
            <Cy p={[lx, Math.min(f.h - 0.15, 2.78), rack.pos[2] + 0.4]} rad={0.11} h={0.05} c={V2.metalMid} metal={0.75} rough={0.35} />
            <Sp p={[lx, Math.min(f.h - 0.22, 2.7), rack.pos[2] + 0.4]} rad={0.038} c="#fff" e={V2.amberWarm} ei={3.8} />
          </group>
        ))}
      </Struct>
      <Detail>
        <group position={rack.pos}>
          {Array.from({ length: 6 }, (_, i) => (
            <Rifle key={i} p={[-0.8 + i * 0.32, 1.1, -0.1]} />
          ))}
          <Label label="R-01" h={0.08} p={[0, 1.83, 0.16]} />
        </group>
        <group position={[sideX + 0.1, 0, -0.3]}>
          {Array.from({ length: 4 }, (_, i) => (
            <Rifle key={i} p={[0, 0.95, -0.6 + i * 0.4]} rotY={Math.PI / 2} />
          ))}
          <Label label="R-02" h={0.08} p={[0.03, 1.75, 0]} r={[0, Math.PI / 2, 0]} />
        </group>
        <group position={ammo.pos} rotation={[0, -Math.PI / 2, 0]}>
          {[0.2, 0.5, 0.8, 1.05].map((y) => (
            <group key={y}>
              <B p={[0, y, ammo.size[0] / 2 + 0.01]} s={[ammo.size[2] - 0.08, 0.22, 0.02]} c={V2.metalDark} metal={0.65} rough={0.45} />
              <B p={[0, y, ammo.size[0] / 2 + 0.03]} s={[0.2, 0.03, 0.03]} c={V2.bolt} metal={0.9} rough={0.25} />
            </group>
          ))}
          <Label label="AMMO" h={0.08} p={[0, ammo.size[1] + 0.06, ammo.size[0] / 2 + 0.03]} />
          <Label label="ARMORY" h={0.09} p={[0, ammo.size[1] + 0.2, ammo.size[0] / 2 + 0.03]} />
        </group>
        <Hazard w={rack.size[0]} h={0.16} p={[rack.pos[0], 0.012, rack.pos[2] + 0.55]} r={[-Math.PI / 2, 0, 0]} />
        <Hazard w={1.7} h={0.16} p={[sideX + 0.5, 0.012, -0.3]} r={[-Math.PI / 2, 0, Math.PI / 2]} />
      </Detail>
    </group>
  );
}
