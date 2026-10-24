/* Bridge v2 ? KF05 used-future: dark-red strips, bolted floor, pilot seat, angled console. */
import { PALETTE } from '../../../ship.config';
import { B, Cy, Sp } from '../../decks/primitives';
import { backLocal, furnLocal } from '../../interior/layout';
import { Detail, Struct } from '../../interior/props/common';
import { Crt, Toggles } from '../../interior/props/parts';
import { V2 } from '../materials';

function BoltedFloor() {
  const tiles: Array<[number, number]> = [];
  for (let x = -3.2; x <= 4.5; x += 1.1) for (let z = -2.4; z <= 2.4; z += 1.1) tiles.push([x, z]);
  return (
    <group>
      {tiles.map(([x, z], i) => (
        <group key={i} position={[x, 0.012, z]}>
          <B p={[0, 0, 0]} s={[1.02, 0.02, 1.02]} c={V2.floor} metal={0.75} rough={0.45} />
          {([-0.42, 0.42] as const).flatMap((dx) =>
            ([-0.42, 0.42] as const).map((dz) => (
              <Cy key={`${dx}${dz}`} p={[dx, 0.02, dz]} rad={0.035} h={0.02} c={V2.bolt} metal={0.9} rough={0.25} />
            )),
          )}
        </group>
      ))}
    </group>
  );
}

/** Shallow flush relief only ? no freestanding screens into the shot. */
function WallPanels({ z, w = 7.2 }: { z: number; w?: number }) {
  const n = 6;
  const pw = w / n;
  return (
    <group>
      {Array.from({ length: n }, (_, i) => {
        const x = -w / 2 + pw / 2 + i * pw;
        return (
          <group key={i}>
            <B p={[x, 1.4, z]} s={[pw - 0.06, 1.6, 0.02]} c={V2.metalDark} metal={0.7} rough={0.4} />
            <B p={[x, 2.25, z + 0.005]} s={[pw - 0.1, 0.03, 0.015]} c={V2.emergencyRed} e={V2.emergencyRed} ei={1.8} />
            <B p={[x, 0.55, z + 0.005]} s={[pw - 0.1, 0.025, 0.015]} c={V2.metalLight} metal={0.8} rough={0.3} />
          </group>
        );
      })}
    </group>
  );
}

/** Light grey / white pilot seat with red edge trim (KF05). */
function PilotSeatV2({ p, yaw = -Math.PI / 2 }: { p: [number, number, number]; yaw?: number }) {
  return (
    <group position={p} rotation={[0, yaw, 0]}>
      <Cy p={[0, 0.18, 0]} rad={0.12} h={0.36} c={V2.metalMid} metal={0.85} rough={0.3} />
      <Cy p={[0, 0.02, 0]} rad={0.28} h={0.04} c={V2.metalDark} metal={0.8} rough={0.35} />
      <B p={[0, 0.48, 0]} s={[0.62, 0.1, 0.58]} c={V2.seatBody} metal={0.15} rough={0.7} />
      <B p={[0, 0.5, 0]} s={[0.66, 0.04, 0.62]} c={V2.seatAccent} e={V2.seatAccent} ei={0.25} />
      <B p={[0, 0.95, 0.26]} s={[0.62, 0.9, 0.1]} c={V2.seatBody} metal={0.15} rough={0.7} />
      <B p={[0, 0.95, 0.32]} s={[0.66, 0.94, 0.03]} c={V2.seatAccent} e={V2.seatAccent} ei={0.2} />
      <B p={[-0.34, 0.7, 0.05]} s={[0.06, 0.35, 0.4]} c={V2.seatDark} metal={0.4} rough={0.5} />
      <B p={[0.34, 0.7, 0.05]} s={[0.06, 0.35, 0.4]} c={V2.seatDark} metal={0.4} rough={0.5} />
      <B p={[0, 1.35, 0.26]} s={[0.5, 0.12, 0.14]} c={V2.seatDark} metal={0.5} rough={0.45} />
    </group>
  );
}

function AngledConsole({ p }: { p: [number, number, number] }) {
  return (
    <group position={p}>
      <B p={[0, 0.45, 0]} s={[0.55, 0.9, 0.9]} c={V2.metalMid} metal={0.75} rough={0.35} />
      <group position={[0.05, 1.05, 0]} rotation={[0, 0, -0.35]}>
        <B p={[0, 0, 0]} s={[0.7, 0.08, 0.95]} c={V2.metalDark} metal={0.8} rough={0.3} />
        <Crt p={[0.02, 0.12, 0]} size={[0.48, 0.32]} rot={[0, -Math.PI / 2, 0]} color={PALETTE.amber} intensity={1.4} />
        <Toggles p={[0, 0.06, 0.28]} n={5} step={0.12} lamp={V2.amber} />
        <B p={[0, 0.06, -0.28]} s={[0.5, 0.02, 0.08]} c="#111" e={V2.emergencyRed} ei={1.6} />
      </group>
      <Sp p={[-0.15, 1.0, 0.35]} rad={0.03} c={V2.emergencyRed} e={V2.emergencyRed} ei={2} />
    </group>
  );
}

function Viewport() {
  return (
    <group position={[4.8, 1.7, 0]}>
      <B p={[0, 0, 0]} s={[0.08, 1.6, 3.2]} c={V2.metalLight} metal={0.85} rough={0.25} />
      <B p={[0.04, 0, 0]} s={[0.02, 1.4, 2.9]} c={V2.glass} e={V2.glassEmissive} ei={0.9} metal={0.1} rough={0.15} />
      {[-0.9, -0.3, 0.3, 0.9].map((dz, i) => (
        <Sp key={i} p={[0.06, 0.35 + (i % 2) * 0.4, dz]} rad={0.02} c="#fff" e="#9ec8ff" ei={3} />
      ))}
      <B p={[0, 0.85, 0]} s={[0.1, 0.04, 3.0]} c={V2.emergencyRed} e={V2.emergencyRed} ei={1.4} />
    </group>
  );
}

export function BridgeV2() {
  const cap = furnLocal('bridge', 'captain_seat');
  const altar = furnLocal('bridge', 'altar');
  const helm = furnLocal('bridge', 'helm_console');
  const navc = furnLocal('bridge', 'nav_console');
  const helmSeat = furnLocal('bridge', 'helm_seat');
  const navSeat = furnLocal('bridge', 'nav_seat');
  const backZ = backLocal('bridge', [-3.5, 3.5], [0.5, 2.8]) + 0.02;

  return (
    <group>
      <Struct>
        <BoltedFloor />
        <WallPanels z={backZ} />
        <WallPanels z={-backZ} />
        <Viewport />

        {/* Flush wall relief + thin strips where large Screens used to sit (no freestanding panels) */}
        {[-3.2, -0.5].map((x) => (
          <group key={x}>
            <B p={[x, 2.0, backZ]} s={[2.2, 1.0, 0.02]} c={V2.metalMid} metal={0.75} rough={0.35} />
            <B p={[x, 2.55, backZ + 0.008]} s={[2.0, 0.03, 0.015]} c={V2.emergencyRed} e={V2.emergencyRed} ei={1.4} />
            <B p={[x, 1.45, backZ + 0.008]} s={[2.0, 0.025, 0.015]} c={V2.amber} e={V2.amber} ei={0.9} />
          </group>
        ))}

        {/* Primary KF05 pilot seat at helm */}
        <PilotSeatV2 p={helmSeat.pos} />
        {/* Secondary seat kept for crew anchors ? darker, less dominant */}
        <PilotSeatV2 p={navSeat.pos} />

        {/* Compact command pedestal (keeps altar / captain anchors) */}
        <group position={cap.pos}>
          <Cy p={[0, 0.06, 0]} rad={0.55} h={0.12} c={V2.metalDark} metal={0.8} rough={0.35} seg8 />
          <Cy p={[0, 0.35, 0]} rad={0.12} h={0.45} c={V2.metalMid} metal={0.85} rough={0.3} />
          <B p={[0, 0.65, 0]} s={[0.7, 0.1, 0.65]} c={V2.seatDark} metal={0.4} rough={0.5} />
          <B p={[0, 1.15, -0.28]} s={[0.7, 0.95, 0.1]} c={V2.seatDark} metal={0.4} rough={0.5} />
          <B p={[0, 0.66, 0]} s={[0.74, 0.03, 0.69]} c={V2.seatAccent} e={V2.seatAccent} ei={0.3} />
        </group>

        <group position={altar.pos}>
          <Cy p={[0, 0.28, 0]} rad={altar.size[0] / 2} h={0.55} c={V2.metalDark} metal={0.75} rough={0.4} />
          <Cy p={[0, 0.58, 0]} rad={altar.size[0] / 2 - 0.18} h={0.04} c="#111" e={V2.emergencyRed} ei={2} />
        </group>

        <group position={helm.pos}>
          <B p={[0, helm.size[1] / 2, 0]} s={helm.size} c={V2.metalMid} metal={0.75} rough={0.35} />
          <Crt p={[0.05, 1.15, 0]} size={[0.45, 0.32]} rot={[0, -Math.PI / 2, 0]} color={PALETTE.amber} />
        </group>
        <AngledConsole p={navc.pos} />

        {/* Emergency cove strips */}
        <B p={[0.5, 2.95, 0]} s={[8.5, 0.04, 0.08]} c={V2.emergencyRed} e={V2.emergencyRed} ei={1.6} />
        <B p={[0.5, 0.08, 2.55]} s={[8.0, 0.03, 0.06]} c={V2.emergencyRed} e={V2.emergencyRed} ei={1.2} />
        <B p={[0.5, 0.08, -2.55]} s={[8.0, 0.03, 0.06]} c={V2.emergencyRed} e={V2.emergencyRed} ei={1.2} />
      </Struct>
      <Detail>
        <group position={helm.pos}>
          <Toggles p={[0, helm.size[1] + 0.02, 0.15]} n={4} step={0.14} lamp={V2.amber} />
        </group>
        {[ -2.5, -1, 0.5, 2, 3.5 ].map((x) => (
          <B key={x} p={[x, 2.4, backZ + 0.03]} s={[0.08, 0.5, 0.02]} c={V2.metalLight} metal={0.85} rough={0.3} />
        ))}
        <mesh position={[altar.pos[0], 0.62, altar.pos[2]]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.5, 0.62, 8]} />
          <meshBasicMaterial color={V2.amber} toneMapped={false} />
        </mesh>
      </Detail>
    </group>
  );
}
