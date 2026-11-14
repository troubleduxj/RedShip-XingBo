/* Bridge v2 — panoramic forward display, central tactical island and paired operator banks.
   Upper gallery (A) holds the star map and telescope; a steep inboard stair links the decks.
   「薪」stands beside the altar. Seat convention: face local -Z (backrest +Z); yaw=-PI/2 => world +X. */
import { INTERIOR, PALETTE, SLAB_T, deckFloorY } from '../../../ship.config';
import { B, Cy, Sp } from '../../decks/primitives';
import { furnLocal, roomFrame } from '../../interior/layout';
import { Detail, STEEL, Struct } from '../../interior/props/common';
import { Crt, Toggles } from '../../interior/props/parts';
import { V2 } from '../materials';
import { BridgeGlb } from './BridgeGlb';
import { FinishedCeiling } from './SealedBank';

const USE_GLB = true;

function CommandFloor({ rearX, forwardX }: { rearX: number; forwardX: number }) {
  const length = forwardX - rearX;
  const centerX = (rearX + forwardX) / 2;
  return (
    <group>
      <B p={[centerX, 0.012, 0]} s={[length, 0.01, 0.04]} c={V2.whiteSoft} metal={0.02} rough={0.7} />
      {([-1.15, 1.15] as const).map((z) => (
        <B key={z} p={[centerX + length * 0.12, 0.012, z]} s={[length * 0.55, 0.01, 0.03]} c={V2.whiteSoft} metal={0.02} rough={0.7} />
      ))}
      {([-2.15, 2.15] as const).map((xOff) => (
        <B key={xOff} p={[centerX + xOff, 0.012, 0]} s={[0.03, 0.01, 2.3]} c={V2.whiteSoft} metal={0.02} rough={0.7} />
      ))}
    </group>
  );
}

/** Face local -Z (backrest +Z). Same as PilotSeat / Mess FlightChair. */
function BridgeSeat({ p, yaw = 0 }: { p: [number, number, number]; yaw?: number; accent?: boolean }) {
  return (
    <group position={p} rotation={[0, yaw, 0]}>
      <Cy p={[0, 0.2, 0]} rad={0.1} h={0.38} c={V2.metalMid} metal={0.45} rough={0.45} />
      <Cy p={[0, 0.02, 0]} rad={0.24} h={0.04} c={V2.metalDark} metal={0.4} rough={0.5} />
      <B p={[0, 0.46, 0.02]} s={[0.54, 0.09, 0.52]} c={V2.seatDark} metal={0.06} rough={0.86} />
      <B p={[0, 0.88, 0.2]} s={[0.54, 0.72, 0.09]} c={V2.seatDark} metal={0.06} rough={0.86} />
      <B p={[-0.3, 0.62, 0.02]} s={[0.05, 0.22, 0.34]} c={V2.metalMid} metal={0.3} rough={0.55} />
      <B p={[0.3, 0.62, 0.02]} s={[0.05, 0.22, 0.34]} c={V2.metalMid} metal={0.3} rough={0.55} />
      <B p={[0, 1.22, 0.2]} s={[0.42, 0.08, 0.1]} c={V2.seatDark} metal={0.06} rough={0.86} />
    </group>
  );
}

/** Wide forward window with a dark starfield, framed inside the bridge canopy. */
function ForwardViewscreen({ x }: { x: number }) {
  const stars: Array<[number, number, number]> = [
    [0.82, -2.35, 0.018], [1.15, -1.72, 0.026], [1.92, -1.08, 0.016],
    [0.95, -0.28, 0.014], [1.62, 0.36, 0.02], [2.12, 1.1, 0.015],
    [1.08, 1.82, 0.022], [1.78, 2.42, 0.015], [2.26, 2.02, 0.012],
  ];
  return (
    <group position={[x, 0, 0]}>
      <B p={[0.1, 1.55, 0]} s={[0.22, 2.85, 6.45]} c={V2.metalLight} metal={0.14} rough={0.74} />
      <B p={[-0.02, 1.55, 0]} s={[0.04, 2.05, 5.55]} c="#061018" e="#081420" ei={0.22} metal={0.06} rough={0.38} />
      {([-2.85, 2.85] as const).map((z) => (
        <B key={z} p={[0.02, 1.55, z]} s={[0.08, 2.5, 0.12]} c={V2.metalLight} metal={0.14} rough={0.72} />
      ))}
      <B p={[0.02, 0.42, 0]} s={[0.2, 0.16, 6.5]} c={V2.metalLight} metal={0.14} rough={0.74} />
      <B p={[0.02, 2.68, 0]} s={[0.2, 0.14, 6.5]} c={V2.metalLight} metal={0.14} rough={0.74} />
      {/* Chamfered corners on the panoramic frame. */}
      {([-1, 1] as const).flatMap((s) => (
        [
          <B key={`tl${s}`} p={[0.03, 2.52, s * 2.55]} s={[0.1, 0.22, 0.55]} c={V2.metalLight} metal={0.14} rough={0.74} r={[0, 0, s * 0.4]} />,
          <B key={`bl${s}`} p={[0.03, 0.6, s * 2.55]} s={[0.1, 0.22, 0.55]} c={V2.metalLight} metal={0.14} rough={0.74} r={[0, 0, -s * 0.4]} />,
        ]
      ))}
      {stars.map(([y, z, radius], i) => (
        <Sp key={i} p={[-0.05, y, z]} rad={radius} c="#d6ecff" e={i % 3 === 0 ? "#91d8ff" : "#d6ecff"} ei={1.35} />
      ))}
    </group>
  );
}

/** Central tactical table with an inset glass surface and a low cyan projection ring. */
function CommandIsland({ altar }: { altar: { pos: [number, number, number]; size: [number, number, number] } }) {
  const [cx, , cz] = altar.pos;
  const bodyW = altar.size[0] * 0.72;
  const bodyL = altar.size[2] - bodyW;
  return (
    <group position={[cx, 0, cz]}>
      <B p={[0, 0.2, 0]} s={[bodyW, 0.4, Math.max(0.4, bodyL)]} c={V2.panel} metal={0.16} rough={0.7} />
      {([-1, 1] as const).map((s) => (
        <Cy key={s} p={[0, 0.2, s * (bodyL / 2)]} rad={bodyW / 2} h={0.4} c={V2.panel} metal={0.16} rough={0.7} />
      ))}
      <B p={[0, 0.42, 0]} s={[bodyW + 0.08, 0.05, Math.max(0.5, bodyL)]} c={V2.whiteSoft} metal={0.04} rough={0.88} />
      {([-1, 1] as const).map((s) => (
        <Cy key={`top${s}`} p={[0, 0.42, s * (bodyL / 2)]} rad={bodyW / 2 + 0.04} h={0.05} c={V2.whiteSoft} metal={0.04} rough={0.88} />
      ))}
      <B p={[0, 0.45, 0]} s={[bodyW - 0.22, 0.02, Math.max(0.2, bodyL - 0.15)]} c={V2.glass} e={V2.glassEmissive} ei={0.14} metal={0.08} rough={0.28} />
    </group>
  );
}

/** Two forward-facing stations on each side, arranged in fore/aft banks around the center aisle. */
function OpsArc({
  helm,
  navc,
  helmAft,
  navAft,
  helmSeat,
  navSeat,
}: {
  helm: { pos: [number, number, number]; size: [number, number, number] };
  navc: { pos: [number, number, number]; size: [number, number, number] };
  helmAft: { pos: [number, number, number]; size: [number, number, number] };
  navAft: { pos: [number, number, number]; size: [number, number, number] };
  helmSeat: { pos: [number, number, number] };
  navSeat: { pos: [number, number, number] };
}) {
  const stations = [
    { key: 'helm-aft', furniture: helmAft, seat: [helmAft.pos[0] - 0.86, 0, helmAft.pos[2]] as [number, number, number], index: 0 },
    { key: 'helm', furniture: helm, seat: helmSeat.pos, index: 1 },
    { key: 'nav-aft', furniture: navAft, seat: [navAft.pos[0] - 0.86, 0, navAft.pos[2]] as [number, number, number], index: 2 },
    { key: 'nav', furniture: navc, seat: navSeat.pos, index: 3 },
  ];
  return (
    <group>
      {stations.map(({ key, furniture, index }) => {
        const w = furniture.size[0];
        const d = furniture.size[2];
        return (
          <group key={key} position={[furniture.pos[0], 0, furniture.pos[2]]}>
            <B p={[0, 0.36, 0]} s={[w, 0.72, d]} c={V2.panel} metal={0.12} rough={0.8} />
            <B p={[0.02, 0.74, 0]} s={[w + 0.06, 0.04, d + 0.08]} c={V2.whiteSoft} metal={0.04} rough={0.9} />
            <B p={[w * 0.28, 1.12, 0]} s={[0.08, 0.64, d * 0.86]} c={V2.panel} metal={0.12} rough={0.7} />
            <Crt p={[w * 0.34, 1.14, 0]} size={[d * 0.72, 0.42]} rot={[0, -Math.PI / 2, 0]} color={PALETTE.medCyan} intensity={0.5} />
            <B p={[w * 0.2, 0.7, 0]} s={[0.04, 0.014, d * 0.7]} c={V2.light} e={V2.light} ei={0.18} />
            <Toggles p={[0.08, 0.8, furniture.pos[2] < 0 ? 0.28 : -0.28]} n={4} step={0.12} lamp={V2.light} />
          </group>
        );
      })}
      {stations.map(({ key, seat }) => {
        return <BridgeSeat key={`seat-${key}`} p={seat} yaw={-Math.PI / 2} />;
      })}
    </group>
  );
}

function XinCore({ xin }: { xin: { pos: [number, number, number]; size: [number, number, number] } }) {
  return (
    <group position={xin.pos}>
      <B p={[0, xin.size[1] / 2, 0]} s={xin.size} c={V2.metalDark} metal={0.8} rough={0.3} />
      <B p={[0, xin.size[1] / 2, xin.size[2] / 2 + 0.01]} s={[xin.size[0] - 0.12, xin.size[1] - 0.3, 0.03]} c={V2.panel} metal={0.55} rough={0.4} />
      <mesh position={[0, Math.min(1.7, xin.size[1] - 0.35), 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.48, 0.045, 8, 24]} />
        <meshStandardMaterial color={V2.metalLight} metalness={0.85} roughness={0.28} emissive={V2.metalLight} emissiveIntensity={0.12} toneMapped={false} />
      </mesh>
      <mesh position={[0, 0.85, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.42, 0.035, 8, 24]} />
        <meshStandardMaterial color={V2.metalMid} metalness={0.8} roughness={0.3} emissive={V2.glassEmissive} emissiveIntensity={0.16} toneMapped={false} />
      </mesh>
      <mesh position={[0, 1.2, xin.size[2] / 2 + 0.02]}>
        <circleGeometry args={[0.16, 24]} />
        <meshBasicMaterial color={V2.light} toneMapped={false} />
      </mesh>
    </group>
  );
}

function GalleryDeck({
  y,
  x0,
  x1,
  z0,
  z1,
  star,
  scope,
}: {
  y: number;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  star: { pos: [number, number, number]; size: [number, number, number] };
  scope: { pos: [number, number, number]; size: [number, number, number] };
}) {
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;
  const mount: [number, number, number] = [0, 1.5, 0.2];
  return (
    <group>
      <B p={[cx, y - SLAB_T / 2, cz]} s={[x1 - x0, SLAB_T, z1 - z0]} c="#b4b8b6" metal={0.08} rough={0.88} />
      {/* Inboard rail, leaving the stair opening at the aft end. */}
      <B p={[((36.7 - 40) + x1) / 2, y + 0.55, z0]} s={[x1 - (36.7 - 40), 1.1, 0.05]} c={STEEL} metal={0.8} rough={0.3} />
      <group position={star.pos}>
        <Cy p={[0, 0.06, 0]} rad={star.size[0] / 2 + 0.08} h={0.12} c={V2.metalDark} metal={0.85} rough={0.3} seg8 />
        <Cy p={[0, star.size[1] / 2, 0]} rad={star.size[0] / 2} h={star.size[1]} c={V2.metalMid} metal={0.8} rough={0.32} seg8 />
        <Cy p={[0, 0.92, 0]} rad={0.52} h={0.05} c="#111" e={PALETTE.medCyan} ei={0.8} />
        <Sp p={[0, 1.65, 0]} rad={0.52} c={V2.glass} e={PALETTE.medCyan} ei={0.5} />
        <mesh position={[0, 1.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.62, 0.74, 8]} />
          <meshBasicMaterial color={PALETTE.medCyan} toneMapped={false} />
        </mesh>
      </group>
      <group position={scope.pos}>
        <Cy p={[0, scope.size[1] / 2, 0]} rad={scope.size[0] / 2} h={scope.size[1]} c={V2.metalDark} metal={0.85} rough={0.3} seg8 />
        <Cy p={mount} rad={0.22} h={1.85} c={V2.metalMid} metal={0.8} rough={0.3} r={[-0.7, 0, 0]} />
        <Cy p={[0, 2.12, 0.78]} rad={0.26} h={0.1} c="#111" e={PALETTE.medCyan} ei={0.6} r={[-0.7, 0, 0]} />
        <B p={[0, 0.08, 0]} s={[0.7, 0.04, 0.7]} c={V2.metalLight} metal={0.85} rough={0.28} />
      </group>
    </group>
  );
}

function BridgeStair({
  x0,
  x1,
  z0,
  z1,
  y0,
  y1,
}: {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  y0: number;
  y1: number;
}) {
  const n = 12;
  const rise = (y1 - y0) / n;
  const run = (z1 - z0) / n;
  const w = x1 - x0;
  const cx = (x0 + x1) / 2;
  return (
    <group>
      {Array.from({ length: n }, (_, i) => {
        const y = y0 + rise * (i + 0.5);
        const z = z0 + run * (i + 0.5);
        return <B key={i} p={[cx, y, z]} s={[w, rise, run]} c="#1c222c" metal={0.6} rough={0.55} />;
      })}
      {([x0 + 0.04, x1 - 0.04] as const).map((x) => (
        <B key={x} p={[x, (y0 + y1) / 2, (z0 + z1) / 2]} s={[0.04, y1 - y0, 0.04]} c={STEEL} metal={0.85} rough={0.3} />
      ))}
    </group>
  );
}

export function BridgeV2() {
  const cap = furnLocal('bridge', 'captain_seat');
  const altar = furnLocal('bridge', 'altar');
  const helm = furnLocal('bridge', 'helm_console');
  const navc = furnLocal('bridge', 'nav_console');
  const helmAft = furnLocal('bridge', 'helm_console_aft');
  const navAft = furnLocal('bridge', 'nav_console_aft');
  const helmSeat = furnLocal('bridge', 'helm_seat');
  const navSeat = furnLocal('bridge', 'nav_seat');
  const xin = furnLocal('bridge', 'xin_core');
  const star = furnLocal('bridge', 'star_map');
  const scope = furnLocal('bridge', 'telescope');
  const forwardX = roomFrame('bridge').shell.x[1] - roomFrame('bridge').o[0];
  const f = roomFrame('bridge');
  const screenX = Math.min(forwardX - 0.18, Math.max(helm.pos[0], navc.pos[0]) + 1.25);
  const gal = INTERIOR.balcony;
  const stair = INTERIOR.bridgeStair;
  const o = f.o;
  const gy = deckFloorY('A') - o[1];

  return (
    <group>
      <Struct>
        {USE_GLB ? (
          <BridgeGlb />
        ) : (
          <>
            <CommandFloor rearX={f.shell.x[0] - f.o[0] + 0.2} forwardX={forwardX - 0.12} />
            <CommandIsland altar={altar} />
            <XinCore xin={xin} />
            <BridgeSeat p={cap.pos} yaw={-Math.PI / 2} accent={false} />
            <group position={[cap.pos[0] + 0.5, 0, cap.pos[2]]}>
              <B p={[0, 0.36, 0]} s={[0.5, 0.72, 0.9]} c={V2.panel} metal={0.12} rough={0.8} />
              <B p={[0, 0.73, 0]} s={[0.56, 0.04, 0.96]} c={V2.whiteSoft} metal={0.04} rough={0.9} />
              <B p={[0.18, 1.05, -0.18]} s={[0.05, 0.46, 0.4]} c={V2.panel} metal={0.12} rough={0.7} />
              <Crt p={[0.22, 1.06, -0.18]} size={[0.34, 0.26]} rot={[0, -Math.PI / 2, 0]} color={PALETTE.medCyan} intensity={0.45} />
              <Toggles p={[0.02, 0.78, 0.26]} n={3} step={0.12} lamp={V2.light} />
            </group>
            <OpsArc helm={helm} navc={navc} helmAft={helmAft} navAft={navAft} helmSeat={helmSeat} navSeat={navSeat} />
            <ForwardViewscreen x={screenX} />
            <GalleryDeck
              y={gy}
              x0={gal.x[0] - o[0]}
              x1={gal.x[1] - o[0]}
              z0={gal.z[0] - o[2]}
              z1={gal.z[1] - o[2]}
              star={star}
              scope={scope}
            />
            <BridgeStair
              x0={stair.x[0] - o[0]}
              x1={stair.x[1] - o[0]}
              z0={stair.z[0] - o[2]}
              z1={stair.z[1] - o[2]}
              y0={0}
              y1={gy}
            />
          </>
        )}

        {/* Finished ceiling over the command floor, stopping short of the A-deck gallery and stair. */}
        <FinishedCeiling
          x0={f.x[0] - 0.1}
          x1={f.x[1] + 0.1}
          z0={f.z[0] - 0.2}
          z1={(gal.z[0] - o[2]) - 0.06}
          y={Math.min(gy - 0.24, 2.96)}
          extendFront={0}
          extendBack={0}
          extendSide={0}
          strips={3}
          ei={0.34}
        />
        {/* Upper plate over the gallery and toward the doorway camera, occluding the cutaway void. */}
        <FinishedCeiling
          x0={f.x[0] - 0.1}
          x1={f.x[1] + 0.1}
          z0={(gal.z[0] - o[2]) - 0.2}
          z1={(gal.z[1] - o[2]) + 1.6}
          y={gy + 2.55}
          extendFront={0}
          extendBack={0}
          extendSide={0}
          strips={2}
          ei={0.3}
        />
      </Struct>
      <Detail>
        {[-3.35, 3.35].flatMap((z) => [helmAft.pos[0], helm.pos[0]].map((x) => (
          <Sp key={`${x}-${z}`} p={[x + 0.22, 1.38, z]} rad={0.014} c={V2.light} e={V2.light} ei={0.2} />
        )))}
      </Detail>
    </group>
  );
}
