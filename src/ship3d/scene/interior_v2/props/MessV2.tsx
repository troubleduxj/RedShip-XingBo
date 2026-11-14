/* Mess v2 ? KF06: amber strips, round table, six flight chairs. No wall panels / viewport screens. */
import { B, Cy, Sp } from '../../decks/primitives';
import { furnLocal, roomFrame } from '../../interior/layout';
import { Detail, Struct } from '../../interior/props/common';
import { V2 } from '../materials';
import { GalleyV2 } from './GalleyV2';
import { MessGlb } from './MessGlb';

const USE_GLB = true;

function FlightChair({ p, yaw }: { p: [number, number, number]; yaw: number }) {
  return (
    <group position={p} rotation={[0, yaw, 0]}>
      <Cy p={[0, 0.22, 0]} rad={0.05} h={0.4} c={V2.metalMid} metal={0.8} rough={0.3} />
      <Cy p={[0, 0.02, 0]} rad={0.18} h={0.03} c={V2.metalDark} metal={0.85} rough={0.3} />
      <B p={[0, 0.48, 0]} s={[0.48, 0.08, 0.48]} c={V2.chairGrey} metal={0.2} rough={0.65} />
      <B p={[0, 0.5, 0]} s={[0.5, 0.03, 0.5]} c={V2.chairOrange} metal={0.15} rough={0.6} />
      <B p={[0, 0.85, 0.2]} s={[0.48, 0.7, 0.08]} c={V2.chairGrey} metal={0.2} rough={0.65} />
      <B p={[0, 0.85, 0.25]} s={[0.5, 0.72, 0.03]} c={V2.chairOrange} metal={0.15} rough={0.55} />
      <B p={[-0.26, 0.65, 0.05]} s={[0.05, 0.28, 0.3]} c={V2.metalDark} metal={0.6} rough={0.4} />
      <B p={[0.26, 0.65, 0.05]} s={[0.05, 0.28, 0.3]} c={V2.metalDark} metal={0.6} rough={0.4} />
    </group>
  );
}

export function MessV2() {
  const table = furnLocal('mess', 'table');
  const f = roomFrame('mess');
  const tx = table.pos[0];
  const tz = table.pos[2];

  const chairs: Array<{ p: [number, number, number]; yaw: number }> = [];
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3 + Math.PI / 6;
    const dx = Math.sin(a) * 1.55;
    const dz = Math.cos(a) * 1.15;
    // Ellipse radii differ — face true table center (local -Z), not parametric angle.
    chairs.push({
      p: [tx + dx, 0, tz + dz],
      yaw: Math.atan2(dx, dz), // local -Z toward table center
    });
  }

  return (
    <group>
      {USE_GLB ? (
        <Struct>
          <MessGlb />
          {/* Architectural amber coves only — furniture / galley come from the glb. */}
          <B p={[0, 2.9, 0]} s={[5.5, 0.05, 0.1]} c={V2.amber} e={V2.amberWarm} ei={3.4} />
          <B p={[0, 0.08, 0]} s={[5.0, 0.03, 0.06]} c={V2.amber} e={V2.amberWarm} ei={2.4} />
        </Struct>
      ) : (
        <>
          <GalleyV2 />
          <Struct>
            <group position={[tx, 0, tz]}>
              <Cy p={[0, 0.72, 0]} rad={1.15} h={0.07} c={V2.woodAccent} metal={0.25} rough={0.55} />
              <Cy p={[0, 0.68, 0]} rad={1.2} h={0.03} c={V2.metalLight} metal={0.8} rough={0.3} />
              <Cy p={[0, 0.36, 0]} rad={0.12} h={0.7} c={V2.metalMid} metal={0.85} rough={0.3} />
              <Cy p={[0, 0.04, 0]} rad={0.55} h={0.06} c={V2.metalDark} metal={0.8} rough={0.35} />
            </group>

            {chairs.map((c, i) => (
              <FlightChair key={i} p={c.p} yaw={c.yaw} />
            ))}

            {/* Amber cove / floor strips only ? no wall boards */}
            <B p={[0, 2.9, 0]} s={[5.5, 0.05, 0.1]} c={V2.amber} e={V2.amberWarm} ei={3.4} />
            <B p={[0, 0.08, 0]} s={[5.0, 0.03, 0.06]} c={V2.amber} e={V2.amberWarm} ei={2.4} />

            {[-0.55, 0.55].map((dx) => (
              <group key={dx} position={[tx + dx, 0, tz]}>
                <Cy p={[0, Math.min(f.h - 0.12, 2.85), 0]} rad={0.14} h={0.06} c={V2.metalMid} metal={0.7} rough={0.4} />
                <Sp p={[0, Math.min(f.h - 0.18, 2.78), 0]} rad={0.045} c="#fff" e={V2.amberWarm} ei={3.8} />
              </group>
            ))}
          </Struct>
          <Detail>
            <group position={[tx, 0, tz]}>
              {[0, 1, 2, 3, 4, 5].map((i) => {
                const a = (i * Math.PI) / 3;
                return <Cy key={i} p={[Math.sin(a) * 0.7, 0.78, Math.cos(a) * 0.7]} rad={0.1} h={0.015} c="#d8d0c0" metal={0.15} rough={0.55} />;
              })}
              {[0, 2, 4].map((i) => {
                const a = (i * Math.PI) / 3;
                return <Cy key={`c${i}`} p={[Math.sin(a) * 0.45, 0.82, Math.cos(a) * 0.45]} rad={0.035} h={0.08} c={V2.metalLight} metal={0.8} rough={0.3} />;
              })}
            </group>
          </Detail>
        </>
      )}
    </group>
  );
}
