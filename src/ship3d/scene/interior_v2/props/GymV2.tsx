/* Gym v2 — compact training bay on B 26–30.5: mats, bench, wall rack. */
import { PALETTE } from '../../../ship.config';
import { B, Cy } from '../../decks/primitives';
import { backLocal, furnLocal, roomFrame } from '../../interior/layout';
import { Detail, Struct } from '../../interior/props/common';
import { V2 } from '../materials';
import { GymGlb } from './GymGlb';

const USE_GLB = true;

export function GymV2() {
  const bench = furnLocal('gym', 'bench');
  const mat = furnLocal('gym', 'mat');
  const rack = furnLocal('gym', 'rack');
  const f = roomFrame('gym');
  const wallZ = backLocal('gym', [-2.0, 2.0], [0.2, 2.8]);
  const spanX = f.x[1] - f.x[0] - 0.4;

  return (
    <group>
      {USE_GLB ? (
        <Struct>
          <GymGlb />
          {/* Architectural amber coves only — furniture comes from the glb. */}
          <B p={[0, Math.min(f.h - 0.1, 2.9), 0]} s={[spanX, 0.04, 0.08]} c={V2.amber} e={V2.amberWarm} ei={2.6} />
        </Struct>
      ) : (
        <>
          <Struct>
            <B p={[0, 0.01, 0]} s={[spanX, 0.02, 8.8]} c={V2.floor} metal={0.7} rough={0.5} />
            <group position={mat.pos}>
              <B p={[0, 0.04, 0]} s={mat.size} c="#1c2a28" metal={0.1} rough={0.85} />
              <B p={[0, 0.07, 0]} s={[mat.size[0] - 0.08, 0.02, mat.size[2] - 0.08]} c="#23443c" metal={0.05} rough={0.8} />
            </group>
            <group position={bench.pos}>
              <B p={[0, 0.22, 0]} s={[bench.size[0], 0.08, bench.size[2]]} c={V2.metalMid} metal={0.7} rough={0.4} />
              <B p={[0, bench.seatH! - 0.02, 0]} s={[bench.size[0], 0.06, bench.size[2]]} c={V2.seatDark} metal={0.15} rough={0.7} />
              {[-bench.size[0] / 2 + 0.1, bench.size[0] / 2 - 0.1].map((x) => (
                <B key={x} p={[x, 0.1, 0]} s={[0.06, 0.2, bench.size[2] - 0.08]} c={V2.metalDark} metal={0.8} rough={0.35} />
              ))}
            </group>
            <group position={rack.pos}>
              <B p={[0, rack.size[1] / 2, 0]} s={rack.size} c={V2.metalDark} metal={0.75} rough={0.35} />
              {[0.5, 1.1, 1.7].map((y) => (
                <B key={y} p={[0, y, rack.size[2] / 2 + 0.02]} s={[rack.size[0] - 0.1, 0.04, 0.04]} c={V2.metalLight} metal={0.85} rough={0.28} />
              ))}
            </group>
            <B p={[0, 2.2, wallZ + 0.08]} s={[1.6, 0.06, 0.06]} c={V2.metalLight} metal={0.85} rough={0.3} />
            {[-0.55, 0.55].map((x) => (
              <Cy key={x} p={[x, 1.55, wallZ + 0.08]} rad={0.03} h={1.3} c={V2.metalMid} metal={0.85} rough={0.3} />
            ))}
            <B p={[0, Math.min(f.h - 0.1, 2.9), 0]} s={[spanX, 0.04, 0.08]} c={V2.amber} e={V2.amberWarm} ei={2.6} />
          </Struct>
          <Detail>
            {[-0.35, 0, 0.35].map((x) => (
              <Cy key={x} p={[rack.pos[0] + x, 1.15, rack.pos[2] + rack.size[2] / 2 + 0.06]} rad={0.035} h={0.28} c={V2.metalLight} metal={0.9} rough={0.25} r={[Math.PI / 2, 0, 0]} />
            ))}
            <B p={[0, 0.04, wallZ + 0.2]} s={[spanX - 0.6, 0.02, 0.08]} c={PALETTE.amber} e={PALETTE.amber} ei={0.4} />
          </Detail>
        </>
      )}
    </group>
  );
}
