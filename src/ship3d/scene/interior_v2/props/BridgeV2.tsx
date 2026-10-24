/* Bridge v2 — command island + forward viewscreen + curved ops arc.
   Mess-tier amber cove (no floor emergency-red debug strips). Used-future metal.
   Seat convention: face local -Z (backrest +Z); yaw=-PI/2 => world +X (bow / viewscreen). */
import { PALETTE } from '../../../ship.config';
import { B, Cy, Sp } from '../../decks/primitives';
import { furnLocal, roomFrame } from '../../interior/layout';
import { Detail, Struct } from '../../interior/props/common';
import { Crt, Toggles } from '../../interior/props/parts';
import { V2 } from '../materials';

function BoltedFloor() {
  const tiles: Array<[number, number]> = [];
  for (let x = -4.2; x <= 4.2; x += 1.05) for (let z = -3.2; z <= 3.2; z += 1.05) tiles.push([x, z]);
  return (
    <group>
      {tiles.map(([x, z], i) => (
        <group key={i} position={[x, 0.012, z]}>
          <B p={[0, 0, 0]} s={[0.98, 0.02, 0.98]} c={V2.floor} metal={0.75} rough={0.45} />
          {([-0.38, 0.38] as const).flatMap((dx) =>
            ([-0.38, 0.38] as const).map((dz) => (
              <Cy key={`${dx}${dz}`} p={[dx, 0.02, dz]} rad={0.03} h={0.018} c={V2.bolt} metal={0.9} rough={0.25} />
            )),
          )}
        </group>
      ))}
    </group>
  );
}

/** Face local -Z (backrest +Z). Same as PilotSeat / Mess FlightChair. */
function BridgeSeat({ p, yaw = 0, accent = true }: { p: [number, number, number]; yaw?: number; accent?: boolean }) {
  return (
    <group position={p} rotation={[0, yaw, 0]}>
      <Cy p={[0, 0.18, 0]} rad={0.11} h={0.34} c={V2.metalMid} metal={0.85} rough={0.3} />
      <Cy p={[0, 0.02, 0]} rad={0.26} h={0.04} c={V2.metalDark} metal={0.8} rough={0.35} />
      <B p={[0, 0.48, 0]} s={[0.58, 0.1, 0.54]} c={V2.seatBody} metal={0.15} rough={0.7} />
      {accent && <B p={[0, 0.5, 0]} s={[0.62, 0.035, 0.58]} c={V2.seatAccent} e={V2.seatAccent} ei={0.22} />}
      <B p={[0, 0.95, 0.22]} s={[0.58, 0.88, 0.1]} c={V2.seatBody} metal={0.15} rough={0.7} />
      {accent && <B p={[0, 0.95, 0.28]} s={[0.62, 0.92, 0.03]} c={V2.seatAccent} e={V2.seatAccent} ei={0.18} />}
      <B p={[-0.32, 0.7, 0]} s={[0.06, 0.32, 0.38]} c={V2.seatDark} metal={0.4} rough={0.5} />
      <B p={[0.32, 0.7, 0]} s={[0.06, 0.32, 0.38]} c={V2.seatDark} metal={0.4} rough={0.5} />
      <B p={[0, 1.32, 0.22]} s={[0.48, 0.1, 0.12]} c={V2.seatDark} metal={0.5} rough={0.45} />
    </group>
  );
}

/** Raised command island: captain center facing bow (+x), flanking officer seats. */
function CommandIsland({ cap }: { cap: { pos: [number, number, number]; size: [number, number, number] } }) {
  const [cx, , cz] = cap.pos;
  return (
    <group>
      <Cy p={[cx, 0.06, cz]} rad={1.55} h={0.12} c={V2.metalDark} metal={0.8} rough={0.35} seg8 />
      <Cy p={[cx, 0.13, cz]} rad={1.42} h={0.04} c={V2.metalMid} metal={0.75} rough={0.4} seg8 />
      <mesh position={[cx, 0.155, cz]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.28, 1.4, 24]} />
        <meshBasicMaterial color={V2.amber} toneMapped={false} />
      </mesh>
      <Cy p={[cx, 0.22, cz]} rad={1.48} h={0.03} c={V2.metalLight} metal={0.85} rough={0.28} seg8 />

      {/* Captain + flanks face ForwardViewscreen (+X). No side-wall / inward toe. */}
      <BridgeSeat p={[cx, 0.12, cz]} yaw={-Math.PI / 2} />
      <BridgeSeat p={[cx - 0.15, 0.12, cz - 1.05]} yaw={-Math.PI / 2} />
      <BridgeSeat p={[cx - 0.15, 0.12, cz + 1.05]} yaw={-Math.PI / 2} />

      <group position={[cx + 0.95, 0.12, cz]}>
        <B p={[0, 0.42, 0]} s={[0.55, 0.72, 1.35]} c={V2.metalMid} metal={0.75} rough={0.35} />
        <B p={[0.12, 0.95, 0]} s={[0.08, 0.55, 1.2]} c={V2.panel} metal={0.5} rough={0.4} />
        <Crt p={[0.18, 1.05, -0.35]} size={[0.36, 0.24]} rot={[0, -Math.PI / 2, 0]} color={PALETTE.amber} intensity={1.3} />
        <Crt p={[0.18, 1.05, 0.35]} size={[0.36, 0.24]} rot={[0, -Math.PI / 2, 0]} color={PALETTE.medCyan} intensity={1.1} />
        <B p={[0.1, 0.78, 0]} s={[0.04, 0.03, 1.1]} c="#111" e={V2.amberWarm} ei={2.4} />
      </group>
    </group>
  );
}

/** Forward main viewscreen / wrap info wall — solid emissive panels, not a star cutout. */
function ForwardViewscreen({ x }: { x: number }) {
  const panels = [-2.4, -1.2, 0, 1.2, 2.4];
  return (
    <group position={[x, 0, 0]}>
      <B p={[0.08, 1.55, 0]} s={[0.12, 2.9, 6.4]} c={V2.metalDark} metal={0.7} rough={0.4} />
      <B p={[0.02, 1.55, 0]} s={[0.06, 2.7, 6.1]} c={V2.panel} metal={0.45} rough={0.45} />
      <B p={[-0.02, 1.65, 0]} s={[0.05, 1.55, 5.6]} c="#0a1218" e={PALETTE.medCyan} ei={0.55} />
      {panels.map((z, i) => (
        <group key={z} position={[0, 0, z]}>
          <B p={[-0.04, 1.65, 0]} s={[0.04, 1.35, 1.05]} c="#061018" e={i === 2 ? V2.amberWarm : PALETTE.medCyan} ei={i === 2 ? 1.6 : 1.15} />
          <B p={[-0.06, 2.45, 0]} s={[0.03, 0.06, 0.95]} c="#111" e={V2.amber} ei={2.2} />
          <B p={[-0.06, 0.95, 0]} s={[0.03, 0.04, 0.7]} c="#111" e={PALETTE.medCyan} ei={1.8} />
        </group>
      ))}
      <B p={[0.05, 2.85, 0]} s={[0.35, 0.12, 6.3]} c={V2.metalMid} metal={0.8} rough={0.3} />
      <B p={[0.05, 0.55, 0]} s={[0.45, 0.14, 6.3]} c={V2.metalMid} metal={0.8} rough={0.3} />
      <B p={[0.05, 0.62, 0]} s={[0.2, 0.03, 5.8]} c="#111" e={V2.amberWarm} ei={2.6} />
      {([-3.35, 3.35] as const).map((z) => (
        <group key={z} position={[0, 1.55, z]} rotation={[0, z > 0 ? -0.45 : 0.45, 0]}>
          <B p={[-0.35, 0, 0]} s={[0.08, 2.4, 1.1]} c={V2.metalDark} metal={0.7} rough={0.38} />
          <B p={[-0.42, 0.1, 0]} s={[0.04, 1.6, 0.9]} c="#061018" e={PALETTE.medCyan} ei={0.9} />
        </group>
      ))}
    </group>
  );
}

/** Half-ring ops arc: curved console bank + seats facing their consoles. */
function OpsArc({
  helm,
  navc,
  helmSeat,
  navSeat,
}: {
  helm: { pos: [number, number, number]; size: [number, number, number] };
  navc: { pos: [number, number, number]; size: [number, number, number] };
  helmSeat: { pos: [number, number, number] };
  navSeat: { pos: [number, number, number] };
}) {
  const arcX = (helm.pos[0] + navc.pos[0]) / 2;
  const segs = [-2.4, -1.6, -0.8, 0, 0.8, 1.6, 2.4];
  return (
    <group>
      {segs.map((z, i) => {
        const yaw = z * 0.12;
        const x = arcX + Math.abs(z) * 0.04;
        return (
          <group key={i} position={[x, 0, z]} rotation={[0, yaw, 0]}>
            <B p={[0, 0.55, 0]} s={[0.7, 1.05, 0.78]} c={V2.metalMid} metal={0.75} rough={0.35} />
            <B p={[0.28, 1.15, 0]} s={[0.12, 0.08, 0.7]} c={V2.metalDark} metal={0.8} rough={0.3} />
            <group position={[0.22, 1.12, 0]} rotation={[0, 0, -0.42]}>
              <B p={[0, 0, 0]} s={[0.55, 0.06, 0.65]} c={V2.panel} metal={0.5} rough={0.4} />
              <B p={[0.02, 0.05, 0]} s={[0.42, 0.02, 0.5]} c="#111" e={i % 2 ? PALETTE.medCyan : V2.amberWarm} ei={1.4} />
            </group>
          </group>
        );
      })}
      <group position={helm.pos}>
        <B p={[0, helm.size[1] / 2, 0]} s={[helm.size[0] + 0.15, helm.size[1], helm.size[2] + 0.1]} c={V2.metalDark} metal={0.8} rough={0.32} />
        <Crt p={[0.08, 1.18, 0]} size={[0.42, 0.28]} rot={[0, -Math.PI / 2, 0]} color={PALETTE.amber} intensity={1.5} />
        <Toggles p={[0, helm.size[1] + 0.02, 0.18]} n={4} step={0.12} lamp={V2.amber} />
      </group>
      <group position={navc.pos}>
        <B p={[0, navc.size[1] / 2, 0]} s={[navc.size[0] + 0.15, navc.size[1], navc.size[2] + 0.1]} c={V2.metalDark} metal={0.8} rough={0.32} />
        <Crt p={[0.08, 1.18, 0]} size={[0.42, 0.28]} rot={[0, -Math.PI / 2, 0]} color={PALETTE.medCyan} intensity={1.4} />
        <Toggles p={[0, navc.size[1] + 0.02, -0.18]} n={4} step={0.12} lamp={PALETTE.medCyan} />
      </group>
      {/* Seat yaw = -PI/2 + deskα (α=z*0.12) so look hits console face (+desk local X). */}
      <BridgeSeat p={helmSeat.pos} yaw={-Math.PI / 2 + helmSeat.pos[2] * 0.12} />
      <BridgeSeat p={navSeat.pos} yaw={-Math.PI / 2 + navSeat.pos[2] * 0.12} />
      <BridgeSeat p={[helmSeat.pos[0] - 0.15, 0, -2.15]} yaw={-Math.PI / 2 + -2.15 * 0.12} accent={false} />
      <BridgeSeat p={[navSeat.pos[0] - 0.15, 0, 2.15]} yaw={-Math.PI / 2 + 2.15 * 0.12} accent={false} />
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
  const f = roomFrame('bridge');
  const screenX = Math.max(helm.pos[0], navc.pos[0]) + 0.95;

  return (
    <group>
      <Struct>
        <BoltedFloor />
        <CommandIsland cap={cap} />
        <OpsArc helm={helm} navc={navc} helmSeat={helmSeat} navSeat={navSeat} />
        <ForwardViewscreen x={screenX} />

        <group position={altar.pos}>
          <Cy p={[0, 0.08, 0]} rad={0.75} h={0.14} c={V2.metalDark} metal={0.8} rough={0.35} seg8 />
          <Cy p={[0, 0.45, 0]} rad={altar.size[0] / 2 - 0.05} h={0.7} c={V2.metalMid} metal={0.75} rough={0.38} />
          <Cy p={[0, 0.85, 0]} rad={altar.size[0] / 2 - 0.22} h={0.05} c="#111" e={V2.amberWarm} ei={2.4} />
          <B p={[0, 1.05, 0]} s={[0.55, 0.04, 0.55]} c={V2.metalLight} metal={0.85} rough={0.28} />
        </group>

        <B p={[0.2, Math.min(f.h - 0.12, 3.15), 0]} s={[7.5, 0.05, 0.1]} c={V2.amber} e={V2.amberWarm} ei={3.2} />
        <B p={[0.2, 0.08, 0]} s={[6.8, 0.03, 0.06]} c={V2.amber} e={V2.amberWarm} ei={2.2} />
        {([-1.1, 1.1] as const).map((lz) => (
          <group key={lz}>
            <Cy p={[cap.pos[0] + 0.2, Math.min(f.h - 0.2, 3.0), lz]} rad={0.12} h={0.05} c={V2.metalMid} metal={0.75} rough={0.35} />
            <Sp p={[cap.pos[0] + 0.2, Math.min(f.h - 0.28, 2.92), lz]} rad={0.04} c="#fff" e={V2.amberWarm} ei={3.6} />
          </group>
        ))}
      </Struct>
      <Detail>
        <mesh position={[altar.pos[0], 0.88, altar.pos[2]]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.42, 0.55, 16]} />
          <meshBasicMaterial color={V2.amber} toneMapped={false} />
        </mesh>
        {[-2.4, -0.8, 0.8, 2.4].map((z) => (
          <Sp key={z} p={[helm.pos[0] - 0.15, 1.22, z]} rad={0.025} c={V2.amber} e={V2.amberWarm} ei={2.5} />
        ))}
      </Detail>
    </group>
  );
}
