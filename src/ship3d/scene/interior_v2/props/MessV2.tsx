/* Mess v2 ? KF06: amber strips, round table, six flight chairs, panoramic viewport, shield. */
import { CREW } from '../../../crew.config';
import { B, Cy, Sp } from '../../decks/primitives';
import { backLocal, furnLocal, roomFrame } from '../../interior/layout';
import { Detail, Struct } from '../../interior/props/common';
import { V2 } from '../materials';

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

function ShieldEmblem({ p }: { p: [number, number, number] }) {
  return (
    <group position={p}>
      <B p={[0, 0, 0]} s={[0.7, 0.85, 0.025]} c={V2.metalDark} metal={0.7} rough={0.35} />
      <B p={[0, 0.08, 0.015]} s={[0.42, 0.55, 0.02]} c={V2.emergencyRed} e={V2.emergencyRed} ei={0.5} />
      <Cy p={[0, 0.12, 0.03]} rad={0.14} h={0.025} c={V2.amber} e={V2.amber} ei={1.2} r={[Math.PI / 2, 0, 0]} />
      <B p={[0, -0.28, 0.015]} s={[0.55, 0.04, 0.02]} c={V2.metalLight} metal={0.85} rough={0.3} />
    </group>
  );
}

export function MessV2() {
  const table = furnLocal('mess', 'table');
  const f = roomFrame('mess');
  const wallZ = backLocal('mess', [-2.2, 2.2], [0.8, 2.6]) + 0.04;
  const tx = table.pos[0];
  const tz = table.pos[2];

  const chairs: Array<{ p: [number, number, number]; yaw: number }> = [];
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3 + Math.PI / 6;
    chairs.push({
      p: [tx + Math.sin(a) * 1.55, 0, tz + Math.cos(a) * 1.15],
      yaw: a + Math.PI,
    });
  }

  return (
    <group>
      <Struct>
        {/* Round table */}
        <group position={[tx, 0, tz]}>
          <Cy p={[0, 0.72, 0]} rad={1.15} h={0.07} c={V2.woodAccent} metal={0.25} rough={0.55} />
          <Cy p={[0, 0.68, 0]} rad={1.2} h={0.03} c={V2.metalLight} metal={0.8} rough={0.3} />
          <Cy p={[0, 0.36, 0]} rad={0.12} h={0.7} c={V2.metalMid} metal={0.85} rough={0.3} />
          <Cy p={[0, 0.04, 0]} rad={0.55} h={0.06} c={V2.metalDark} metal={0.8} rough={0.35} />
        </group>

        {chairs.map((c, i) => (
          <FlightChair key={i} p={c.p} yaw={c.yaw} />
        ))}

        {/* Flush shallow wall relief (not freestanding partitions) */}
        {[-1.8, -0.6, 0.6, 1.8].map((x) => (
          <B key={x} p={[x, 1.35, wallZ]} s={[1.05, 1.5, 0.02]} c={V2.metalDark} metal={0.7} rough={0.4} />
        ))}

        <ShieldEmblem p={[0.2, 1.7, wallZ + 0.06]} />

        {/* Panoramic viewport ? flush glass band + thin mullions (no standing screen frames) */}
        <group position={[0, 1.85, -wallZ]}>
          <B p={[0, 0, 0]} s={[4.2, 1.05, 0.02]} c={V2.glass} e={V2.glassEmissive} ei={0.85} metal={0.1} rough={0.12} />
          <B p={[0, 0.55, 0.01]} s={[4.3, 0.04, 0.03]} c={V2.metalLight} metal={0.85} rough={0.25} />
          <B p={[0, -0.55, 0.01]} s={[4.3, 0.04, 0.03]} c={V2.metalLight} metal={0.85} rough={0.25} />
          {[-2.0, -1.0, 0, 1.0, 2.0].map((x) => (
            <B key={x} p={[x, 0, 0.01]} s={[0.03, 1.05, 0.03]} c={V2.metalLight} metal={0.85} rough={0.25} />
          ))}
        </group>

        {/* Amber cove strips */}
        <B p={[0, 2.9, 0]} s={[5.5, 0.05, 0.1]} c={V2.amber} e={V2.amberWarm} ei={2.2} />
        <B p={[0, 2.7, wallZ + 0.02]} s={[4.8, 0.04, 0.06]} c={V2.amber} e={V2.amber} ei={1.8} />
        <B p={[0, 0.1, wallZ + 0.02]} s={[4.8, 0.03, 0.05]} c={V2.amber} e={V2.amberWarm} ei={1.2} />

        {/* Compact ceiling coves over table (raised ? clear sightline) */}
        {[-0.55, 0.55].map((dx) => (
          <group key={dx} position={[tx + dx, 0, tz]}>
            <Cy p={[0, Math.min(f.h - 0.12, 2.85), 0]} rad={0.14} h={0.06} c={V2.metalMid} metal={0.7} rough={0.4} />
            <Sp p={[0, Math.min(f.h - 0.18, 2.78), 0]} rad={0.045} c="#fff" e={V2.amberWarm} ei={2.8} />
          </group>
        ))}

        {/* Crew color ticks under shield (keeps narrative without old oath wall) */}
        {CREW.slice(0, 6).map((c, i) => (
          <B key={c.id} p={[-1.5 + i * 0.55, 0.55, wallZ + 0.05]} s={[0.4, 0.06, 0.03]} c="#111" e={c.color} ei={1.4} />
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
        {[-2.0, -0.7, 0.7, 2.0].map((x) => (
          <B key={x} p={[x, 2.55, wallZ + 0.03]} s={[0.9, 0.03, 0.02]} c={V2.amber} e={V2.amber} ei={1.5} />
        ))}
      </Detail>
    </group>
  );
}
