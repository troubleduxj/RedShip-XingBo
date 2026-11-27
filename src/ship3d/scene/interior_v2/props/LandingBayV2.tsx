/* Landing bay v2 — C port 22.0–35.6, a single landing craft and deck markings. Access via sealed hatches. */
import { PALETTE } from '../../../ship.config';
import { B, Cy } from '../../decks/primitives';
import { roomFrame } from '../../interior/layout';
import { Detail, Struct } from '../../interior/props/common';
import { V2 } from '../materials';
import { LandingBayGlb } from './LandingBayGlb';

const USE_GLB = true;

export function LandingBayV2() {
  const f = roomFrame('landing_bay');
  const spanX = f.x[1] - f.x[0] - 0.3;
  const spanZ = f.z[1] - f.z[0] - 0.3;
  // Visual-only craft (sealed rooms cannot register furniture). ~8.6 x 3.0 exploration boat, local xz.
  const craft = { pos: [0, 0, -0.35] as [number, number, number], size: [8.6, 1.2, 3.0] as [number, number, number] };

  return (
    <group>
      {USE_GLB ? (
        <Struct>
          <LandingBayGlb />
        </Struct>
      ) : (
        <>
      <Struct>
        <B p={[0, 0.015, 0]} s={[spanX, 0.03, spanZ]} c="#1a1e24" metal={0.7} rough={0.55} />
        {[-1.6, 0, 1.6].map((z) => (
          <B key={z} p={[0, 0.025, z]} s={[spanX - 0.4, 0.01, 0.08]} c={PALETTE.amber} e={PALETTE.amber} ei={0.35} />
        ))}
        <group position={craft.pos}>
          <B p={[0, 0.45, 0]} s={[craft.size[0], 0.18, craft.size[2]]} c={V2.metalDark} metal={0.75} rough={0.38} />
          <B p={[0.15, 0.85, 0]} s={[craft.size[0] * 0.7, 0.45, craft.size[2] * 0.62]} c={V2.metalMid} metal={0.7} rough={0.4} />
          <B p={[craft.size[0] / 2 - 0.15, 0.7, 0]} s={[0.35, 0.22, 0.7]} c={V2.metalLight} metal={0.8} rough={0.32} />
          <Cy p={[-craft.size[0] / 2 + 0.2, 0.28, 0]} rad={0.22} h={craft.size[2] * 0.7} c={V2.metalDark} metal={0.8} rough={0.35} r={[Math.PI / 2, 0, 0]} />
          {[-0.55, 0.55].map((z) => (
            <Cy key={z} p={[0.2, 0.16, z]} rad={0.16} h={0.12} c="#222" metal={0.5} rough={0.6} />
          ))}
        </group>
        <B p={[0, 0.04, f.z[0] + 0.2]} s={[spanX - 0.5, 0.04, 0.18]} c={V2.metalLight} metal={0.6} rough={0.45} />
      </Struct>
      <Detail>
        <B p={[craft.pos[0], 0.95, craft.pos[2]]} s={[0.18, 0.06, 0.18]} c={PALETTE.medCyan} e={PALETTE.medCyan} ei={1.6} />
        <B p={[0, 1.8, f.z[0] + 0.08]} s={[1.2, 0.08, 0.04]} c={V2.amber} e={V2.amber} ei={1.2} />
      </Detail>
        </>
      )}
    </group>
  );
}
