/* Dome v2 - observation bay at cabin_zhou/nav bar: bolted deck, bulkheads, conduit, mess-tier cove. */
import { PALETTE } from '../../../ship.config';
import { B, Cy, Sp } from '../../decks/primitives';
import { backLocal, furnLocal, roomFrame } from '../../interior/layout';
import { Detail, Struct } from '../../interior/props/common';
import { V2 } from '../materials';

function BoltedDeck({ x0, x1, z0, z1 }: { x0: number; x1: number; z0: number; z1: number }) {
  const tiles: Array<[number, number]> = [];
  for (let x = x0 + 0.55; x <= x1 - 0.55; x += 1.1) {
    for (let z = z0 + 0.55; z <= z1 - 0.45; z += 1.1) tiles.push([x, z]);
  }
  return (
    <group>
      {tiles.map(([x, z], i) => (
        <group key={i} position={[x, 0.012, z]}>
          <B p={[0, 0, 0]} s={[1.02, 0.02, 1.02]} c={V2.floor} metal={0.75} rough={0.42} />
          {([-0.42, 0.42] as const).flatMap((dx) =>
            ([-0.42, 0.42] as const).map((dz) => (
              <Cy key={`${dx}${dz}`} p={[dx, 0.02, dz]} rad={0.032} h={0.018} c={V2.bolt} metal={0.9} rough={0.25} />
            )),
          )}
        </group>
      ))}
    </group>
  );
}

/** Open rib cage - structural, not a residential skylight. */
function DomeRibs({ h, spanX }: { h: number; spanX: number }) {
  const ribs = 6;
  return (
    <group>
      {Array.from({ length: ribs }, (_, i) => {
        const a = (i * Math.PI) / ribs + Math.PI / (2 * ribs);
        const x = Math.sin(a) * Math.min(1.6, spanX / 2 - 0.2);
        const z = Math.cos(a) * 1.05;
        return <B key={i} p={[x * 0.55, h * 0.52, z * 0.55]} s={[0.07, h * 0.9, 0.07]} c={V2.metalLight} metal={0.85} rough={0.28} r={[0, a, 0.32]} />;
      })}
      <Cy p={[0, Math.min(h - 0.12, 2.95), 0]} rad={0.58} h={0.06} c={V2.metalLight} metal={0.9} rough={0.22} />
      <Cy p={[0, Math.min(h - 0.2, 2.88), 0]} rad={0.44} h={0.035} c={V2.glass} e={V2.glassEmissive} ei={1.8} />
      <mesh position={[0, Math.min(h - 0.28, 2.8), 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.7, 0.85, 16]} />
        <meshBasicMaterial color={PALETTE.medCyan} toneMapped={false} />
      </mesh>
    </group>
  );
}

export function DomeV2() {
  const star = furnLocal('dome', 'star_map');
  const scope = furnLocal('dome', 'telescope');
  const f = roomFrame('dome');
  const wallZ = backLocal('dome', [f.x[0] + 0.3, f.x[1] - 0.3], [0.2, 2.8]);
  const spanX = f.x[1] - f.x[0] - 0.35;
  const ladderX = 27.4 - f.o[0];
  const ladderZ = -3.4;
  const ladderTop = Math.min(f.h - 0.2, 2.7);
  const mount: [number, number, number] = [0, 1.5, 0.2];

  return (
    <group>
      <Struct>
        <BoltedDeck x0={f.x[0]} x1={f.x[1]} z0={f.z[0]} z1={Math.min(f.z[1], 3.6)} />
        <DomeRibs h={f.h} spanX={spanX} />

        {/* Back bulkhead liner + ribs + conduit */}
        <B p={[0, 1.35, wallZ + 0.03]} s={[spanX, 2.5, 0.04]} c={V2.metalMid} metal={0.65} rough={0.38} />
        <B p={[0, 0.08, wallZ + 0.05]} s={[spanX - 0.2, 0.14, 0.05]} c={V2.metalLight} metal={0.8} rough={0.3} />
        {[-spanX / 2 + 0.2, -0.7, 0.7, spanX / 2 - 0.2].map((x) => (
          <B key={x} p={[x, 1.4, wallZ + 0.06]} s={[0.06, 2.55, 0.05]} c={V2.metalLight} metal={0.85} rough={0.28} />
        ))}
        <Cy p={[0, Math.min(f.h - 0.4, 2.55), wallZ + 0.16]} rad={0.04} h={spanX - 0.5} c={V2.metalLight} metal={0.9} rough={0.25} r={[0, 0, Math.PI / 2]} />
        <Cy p={[0, Math.min(f.h - 0.48, 2.47), wallZ + 0.26]} rad={0.028} h={spanX - 0.7} c={V2.bolt} metal={0.9} rough={0.25} r={[0, 0, Math.PI / 2]} />

        {/* Star pedestal - hard metal observatory console */}
        <group position={star.pos}>
          <Cy p={[0, 0.06, 0]} rad={star.size[0] / 2 + 0.1} h={0.12} c={V2.metalDark} metal={0.85} rough={0.3} seg8 />
          <Cy p={[0, star.size[1] / 2, 0]} rad={star.size[0] / 2} h={star.size[1]} c={V2.metalMid} metal={0.8} rough={0.32} seg8 />
          <Cy p={[0, 0.92, 0]} rad={0.52} h={0.05} c="#111" e={PALETTE.medCyan} ei={3.0} />
          <Sp p={[0, 1.65, 0]} rad={0.52} c={V2.glass} e={PALETTE.medCyan} ei={1.6} />
          <mesh position={[0, 1.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.62, 0.74, 8]} />
            <meshBasicMaterial color={PALETTE.medCyan} toneMapped={false} />
          </mesh>
          <B p={[0, 0.95, star.size[0] / 2 + 0.02]} s={[0.35, 0.03, 0.04]} c={V2.amber} e={V2.amberWarm} ei={2.6} />
        </group>

        {/* Scope - full metal tube (no wood residential vibe) */}
        <group position={scope.pos}>
          <Cy p={[0, scope.size[1] / 2, 0]} rad={scope.size[0] / 2} h={scope.size[1]} c={V2.metalDark} metal={0.85} rough={0.3} seg8 />
          <Cy p={mount} rad={0.22} h={1.85} c={V2.metalMid} metal={0.8} rough={0.3} r={[-0.7, 0, 0]} />
          <Cy p={[0, 2.12, 0.78]} rad={0.26} h={0.1} c="#111" e={PALETTE.medCyan} ei={2.2} r={[-0.7, 0, 0]} />
          <B p={[0, 0.08, 0]} s={[0.7, 0.04, 0.7]} c={V2.metalLight} metal={0.85} rough={0.28} />
        </group>

        {/* Ladder + overhead hatch */}
        {([-0.25, 0.25] as const).map((dx) => (
          <B key={dx} p={[ladderX + dx, ladderTop / 2, ladderZ]} s={[0.05, ladderTop, 0.05]} c={V2.metalLight} metal={0.9} rough={0.25} />
        ))}
        <Cy p={[ladderX, ladderTop + 0.05, ladderZ + 0.25]} rad={0.42} h={0.08} c={V2.metalDark} r={[0.5, 0, 0]} metal={0.8} rough={0.3} />
        <B p={[ladderX, ladderTop + 0.02, ladderZ + 0.25]} s={[0.55, 0.03, 0.55]} c="#111" e={V2.amberWarm} ei={2.8} r={[0.5, 0, 0]} />

        {/* Octagon porthole on bulkhead */}
        <group position={[spanX / 2 - 0.55, 1.7, wallZ + 0.08]}>
          <Cy p={[0, 0, 0]} rad={0.34} h={0.07} c={V2.metalLight} metal={0.9} rough={0.22} r={[Math.PI / 2, 0, 0]} seg8 />
          <Cy p={[0, 0, 0.02]} rad={0.26} h={0.03} c={V2.glass} e={V2.glassEmissive} ei={1.4} r={[Math.PI / 2, 0, 0]} metal={0.1} rough={0.12} seg8 />
        </group>

        {/* Mess-tier cove + pendants */}
        <B p={[0, Math.min(f.h - 0.08, 2.9), 0]} s={[spanX, 0.05, 0.1]} c={V2.amber} e={V2.amberWarm} ei={3.4} />
        <B p={[0, 0.08, 0]} s={[spanX - 0.3, 0.03, 0.06]} c={V2.amber} e={V2.amberWarm} ei={2.4} />
        <B p={[0, Math.min(f.h - 0.22, 2.72), wallZ + 0.03]} s={[spanX - 0.5, 0.03, 0.04]} c={PALETTE.medCyan} e={PALETTE.medCyan} ei={2.4} />
        <mesh position={[star.pos[0], 0.02, star.pos[2]]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[1.2, 1.35, 8]} />
          <meshBasicMaterial color={PALETTE.medCyan} toneMapped={false} />
        </mesh>
        {[-0.9, 0.9].map((lx) => (
          <group key={lx} position={[star.pos[0] + lx, 0, star.pos[2]]}>
            <Cy p={[0, Math.min(f.h - 0.15, 2.82), 0]} rad={0.12} h={0.05} c={V2.metalMid} metal={0.75} rough={0.35} />
            <Sp p={[0, Math.min(f.h - 0.22, 2.75), 0]} rad={0.04} c="#fff" e={V2.amberWarm} ei={3.8} />
          </group>
        ))}
      </Struct>
      <Detail>
        <group position={star.pos}>
          {[0, 1, 2, 3, 4, 5].map((i) => {
            const a = (i * Math.PI) / 3;
            return <B key={i} p={[Math.sin(a) * 0.55, 1.03, Math.cos(a) * 0.55]} s={[0.05, 0.18, 0.05]} c={V2.bolt} metal={0.9} rough={0.25} />;
          })}
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
            const a = (i * Math.PI) / 4;
            return <Sp key={`s${i}`} p={[Math.sin(a) * 0.35, 1.75, Math.cos(a) * 0.35]} rad={0.025} c="#fff" e={PALETTE.medCyan} ei={3.2} />;
          })}
        </group>
        <group position={scope.pos}>
          {([-0.5, 0.45] as const).map((t) => (
            <Cy key={t} p={[mount[0], mount[1] + Math.cos(-0.7) * t, mount[2] + Math.sin(-0.7) * t]} rad={0.26} h={0.07} c={V2.metalLight} metal={0.85} rough={0.28} r={[-0.7, 0, 0]} />
          ))}
          <Cy p={[-0.4, mount[1], mount[2]]} rad={0.035} h={0.7} c={V2.metalMid} metal={0.85} rough={0.3} r={[0, 0, Math.PI / 2]} />
          <Cy p={[-0.74, mount[1], mount[2]]} rad={0.14} h={0.2} c={V2.metalDark} metal={0.85} rough={0.28} r={[0, 0, Math.PI / 2]} />
        </group>
        {Array.from({ length: 8 }, (_, i) => (
          <B key={i} p={[ladderX, 0.3 + i * 0.32, ladderZ]} s={[0.48, 0.035, 0.035]} c={V2.metalLight} metal={0.9} rough={0.25} />
        ))}
      </Detail>
    </group>
  );
}
