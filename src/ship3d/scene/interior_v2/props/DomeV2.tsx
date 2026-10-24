/* Dome v2 - observation / panoramic volume: ribbed structure, star pedestal, scope. No screen walls. */
import { PALETTE } from '../../../ship.config';
import { B, Cy, Sp } from '../../decks/primitives';
import { furnLocal, roomFrame } from '../../interior/layout';
import { Detail, Struct } from '../../interior/props/common';
import { V2 } from '../materials';

/** Thin structural ribs that read as a dome without blocking camera. */
function DomeRibs({ h }: { h: number }) {
  const ribs = 6;
  return (
    <group>
      {Array.from({ length: ribs }, (_, i) => {
        const a = (i * Math.PI) / ribs + Math.PI / (2 * ribs);
        const x = Math.sin(a) * 1.55;
        const z = Math.cos(a) * 1.1;
        return (
          <group key={i}>
            <B p={[x * 0.55, h * 0.55, z * 0.55]} s={[0.06, h * 0.95, 0.06]} c={V2.metalMid} metal={0.8} rough={0.3} r={[0, a, 0.35]} />
          </group>
        );
      })}
      {/* Apex ring + cyan cove — open volume, not a solid canopy */}
      <Cy p={[0, Math.min(h - 0.15, 2.95), 0]} rad={0.55} h={0.05} c={V2.metalLight} metal={0.85} rough={0.25} />
      <Cy p={[0, Math.min(h - 0.22, 2.88), 0]} rad={0.42} h={0.03} c={V2.glass} e={V2.glassEmissive} ei={1.6} />
      <B p={[0, Math.min(h - 0.08, 3.0), 0]} s={[2.8, 0.04, 0.08]} c={V2.amber} e={V2.amberWarm} ei={3.0} />
    </group>
  );
}

export function DomeV2() {
  const star = furnLocal('dome', 'star_map');
  const scope = furnLocal('dome', 'telescope');
  const f = roomFrame('dome');
  const ladderX = 27.4 - f.o[0];
  const ladderZ = -3.4;
  const ladderTop = Math.min(f.h - 0.2, 2.7);
  const mount: [number, number, number] = [0, 1.5, 0.2];

  return (
    <group>
      <Struct>
        <DomeRibs h={f.h} />

        {/* Star / observation pedestal */}
        <group position={star.pos}>
          <Cy p={[0, 0.06, 0]} rad={star.size[0] / 2 + 0.08} h={0.12} c={V2.metalDark} metal={0.8} rough={0.35} seg8 />
          <Cy p={[0, star.size[1] / 2, 0]} rad={star.size[0] / 2} h={star.size[1]} c={V2.metalMid} metal={0.75} rough={0.35} seg8 />
          <Cy p={[0, 0.92, 0]} rad={0.52} h={0.05} c="#111" e={PALETTE.medCyan} ei={2.8} />
          <Sp p={[0, 1.65, 0]} rad={0.55} c={V2.glass} e={PALETTE.medCyan} ei={1.4} />
          <mesh position={[0, 1.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.62, 0.72, 8]} />
            <meshBasicMaterial color={PALETTE.medCyan} toneMapped={false} />
          </mesh>
        </group>

        {/* Brass-toned scope — used-future metal, not glossy white */}
        <group position={scope.pos}>
          <Cy p={[0, scope.size[1] / 2, 0]} rad={scope.size[0] / 2} h={scope.size[1]} c={V2.metalDark} metal={0.8} rough={0.35} seg8 />
          <Cy p={mount} rad={0.22} h={1.85} c={V2.woodAccent} metal={0.65} rough={0.35} r={[-0.7, 0, 0]} />
          <Cy p={[0, 2.12, 0.78]} rad={0.26} h={0.1} c="#111" e={PALETTE.medCyan} ei={1.8} r={[-0.7, 0, 0]} />
        </group>

        {/* Access ladder + overhead hatch (open feel) */}
        {([-0.25, 0.25] as const).map((dx) => (
          <B key={dx} p={[ladderX + dx, ladderTop / 2, ladderZ]} s={[0.05, ladderTop, 0.05]} c={V2.metalMid} metal={0.85} rough={0.3} />
        ))}
        <Cy p={[ladderX, ladderTop + 0.05, ladderZ + 0.25]} rad={0.42} h={0.08} c={V2.metalDark} r={[0.5, 0, 0]} metal={0.75} rough={0.35} />
        <B p={[ladderX, ladderTop + 0.02, ladderZ + 0.25]} s={[0.55, 0.03, 0.55]} c="#111" e={V2.amberWarm} ei={2.2} r={[0.5, 0, 0]} />

        {/* Floor / cove strips — match bridge/mess brightness */}
        <B p={[0, 0.08, 0]} s={[4.8, 0.03, 0.06]} c={V2.amber} e={V2.amberWarm} ei={2.4} />
        <B p={[0, 0.08, -2.4]} s={[3.6, 0.03, 0.05]} c={PALETTE.medCyan} e={PALETTE.medCyan} ei={1.8} />
        <mesh position={[star.pos[0], 0.02, star.pos[2]]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[1.25, 1.38, 8]} />
          <meshBasicMaterial color={PALETTE.medCyan} toneMapped={false} />
        </mesh>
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
          <Cy p={[-0.74, mount[1], mount[2]]} rad={0.14} h={0.2} c={V2.metalDark} metal={0.8} rough={0.3} r={[0, 0, Math.PI / 2]} />
        </group>
        {Array.from({ length: 8 }, (_, i) => (
          <B key={i} p={[ladderX, 0.3 + i * 0.32, ladderZ]} s={[0.48, 0.035, 0.035]} c={V2.metalLight} metal={0.85} rough={0.28} />
        ))}
      </Detail>
    </group>
  );
}
