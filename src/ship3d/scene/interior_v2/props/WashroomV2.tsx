/* Washroom v2 - ship wet bay: metal stalls, sink module, grated deck language, mess-tier cove. Not home bathroom. */
import { Label } from '../../decks/decor';
import { B, Cy, Sp } from '../../decks/primitives';
import { furnLocal, roomFrame } from '../../interior/layout';
import { Detail, Struct } from '../../interior/props/common';
import { V2 } from '../materials';

function BoltedDeck({ x0, x1, z0, z1 }: { x0: number; x1: number; z0: number; z1: number }) {
  const tiles: Array<[number, number]> = [];
  for (let x = x0 + 0.4; x <= x1 - 0.4; x += 0.85) {
    for (let z = z0 + 0.45; z <= z1 - 0.35; z += 0.9) tiles.push([x, z]);
  }
  return (
    <group>
      {tiles.map(([x, z], i) => (
        <group key={i} position={[x, 0.012, z]}>
          <B p={[0, 0, 0]} s={[0.78, 0.02, 0.82]} c={V2.floor} metal={0.75} rough={0.42} />
          {([-0.3, 0.3] as const).flatMap((dx) =>
            ([-0.32, 0.32] as const).map((dz) => (
              <Cy key={`${dx}${dz}`} p={[dx, 0.02, dz]} rad={0.025} h={0.014} c={V2.bolt} metal={0.9} rough={0.25} />
            )),
          )}
        </group>
      ))}
    </group>
  );
}

export function WashroomV2() {
  const stalls = [furnLocal('washroom', 'stall_1'), furnLocal('washroom', 'stall_2')];
  const sink = furnLocal('washroom', 'sink');
  const f = roomFrame('washroom');
  const spanX = f.x[1] - f.x[0] - 0.25;
  const aftZ = f.z[0] + 0.06;

  return (
    <group>
      <Struct>
        <BoltedDeck x0={f.x[0]} x1={f.x[1]} z0={f.z[0]} z1={f.z[1]} />
        <B p={[0, 1.2, aftZ]} s={[spanX, 2.2, 0.04]} c={V2.metalMid} metal={0.65} rough={0.38} />
        <B p={[0, 0.08, aftZ + 0.02]} s={[spanX - 0.15, 0.14, 0.05]} c={V2.metalLight} metal={0.8} rough={0.3} />
        <Cy p={[0, Math.min(f.h - 0.3, 2.4), aftZ + 0.14]} rad={0.04} h={spanX - 0.25} c={V2.metalLight} metal={0.9} rough={0.25} r={[0, 0, Math.PI / 2]} />
        <Cy p={[0, 0.12, 0.4]} rad={0.035} h={spanX - 0.4} c={V2.bolt} metal={0.9} rough={0.25} r={[0, 0, Math.PI / 2]} />
        {stalls.map((s) => (
          <group key={s.id} position={s.pos}>
            <B p={[-s.size[0] / 2 + 0.03, s.size[1] / 2, 0]} s={[0.05, s.size[1], s.size[2]]} c={V2.metalMid} metal={0.7} rough={0.35} />
            <B p={[s.size[0] / 2 - 0.03, s.size[1] / 2, 0]} s={[0.05, s.size[1], s.size[2]]} c={V2.metalMid} metal={0.7} rough={0.35} />
            <B p={[0, 1.15, s.size[2] / 2 - 0.02]} s={[s.size[0] - 0.08, 1.5, 0.03]} c={V2.glass} e={V2.glassEmissive} ei={0.6} metal={0.15} rough={0.25} />
            <B p={[0, 0.04, 0]} s={[s.size[0] - 0.06, 0.08, s.size[2] - 0.06]} c={V2.metalDark} metal={0.75} rough={0.4} />
            <B p={[0, 0.1, s.size[2] / 2 - 0.05]} s={[s.size[0] - 0.15, 0.02, 0.04]} c="#111" e={V2.amberWarm} ei={1.8} />
          </group>
        ))}
        <group position={sink.pos}>
          <B p={[0, sink.size[1] / 2, 0]} s={sink.size} c={V2.metalDark} metal={0.7} rough={0.35} />
          <B p={[0, sink.size[1] + 0.02, 0]} s={[sink.size[0] + 0.04, 0.04, sink.size[2] + 0.04]} c={V2.metalLight} metal={0.85} rough={0.28} />
          <B p={[0.15, 1.55, 0]} s={[0.03, 0.55, 0.45]} c={V2.metalLight} e={V2.glassEmissive} ei={0.5} metal={0.9} rough={0.08} />
          <B p={[0, sink.size[1] - 0.08, sink.size[2] / 2 + 0.02]} s={[sink.size[0] - 0.1, 0.03, 0.03]} c="#111" e={V2.amberWarm} ei={2.2} />
        </group>
        <B p={[f.x[0] + 0.12, 1.2, 0.5]} s={[0.04, 0.04, 0.7]} c={V2.metalLight} metal={0.9} rough={0.25} />
        <B p={[0, f.h - 0.04, 0.6]} s={[0.55, 0.05, 0.55]} c={V2.metalDark} metal={0.75} rough={0.35} />
        <B p={[0, Math.min(f.h - 0.08, 2.7), 0.2]} s={[spanX, 0.05, 0.1]} c={V2.amber} e={V2.amberWarm} ei={3.4} />
        <B p={[0, 0.08, 0.15]} s={[spanX - 0.2, 0.03, 0.06]} c={V2.amber} e={V2.amberWarm} ei={2.4} />
        <B p={[0, Math.min(f.h - 0.18, 2.55), aftZ + 0.02]} s={[spanX - 0.25, 0.03, 0.04]} c={V2.glassEmissive} e={V2.glassEmissive} ei={1.8} />
        {([-0.45, 0.45] as const).map((lx) => (
          <group key={lx}>
            <Cy p={[lx, Math.min(f.h - 0.15, 2.6), stalls[0].pos[2]]} rad={0.1} h={0.05} c={V2.metalMid} metal={0.75} rough={0.35} />
            <Sp p={[lx, Math.min(f.h - 0.22, 2.52), stalls[0].pos[2]]} rad={0.035} c="#fff" e={V2.amberWarm} ei={3.8} />
          </group>
        ))}
      </Struct>
      <Detail>
        {stalls.map((s) => (
          <group key={s.id} position={s.pos}>
            <Cy p={[0, 2.0, -s.size[2] / 2 + 0.12]} rad={0.07} h={0.04} c={V2.metalLight} metal={0.9} rough={0.25} />
            <B p={[0, 2.05, -s.size[2] / 2 + 0.07]} s={[0.03, 0.03, 0.12]} c={V2.bolt} metal={0.9} rough={0.25} />
          </group>
        ))}
        <Label label="SHOWER" h={0.08} p={[0, 2.2, stalls[0].pos[2] + stalls[0].size[2] / 2]} />
        <Cy p={[sink.pos[0], sink.size[1] + 0.03, sink.pos[2]]} rad={0.14} h={0.04} c={V2.metalLight} metal={0.5} rough={0.35} />
        <B p={[sink.pos[0] + 0.12, sink.size[1] + 0.14, sink.pos[2]]} s={[0.03, 0.22, 0.03]} c={V2.bolt} metal={0.9} rough={0.25} />
        {([-0.2, -0.07, 0.07, 0.2] as const).map((x) => (
          <B key={x} p={[x, f.h - 0.06, 0.6]} s={[0.04, 0.02, 0.5]} c="#111" metal={0.7} rough={0.4} />
        ))}
      </Detail>
    </group>
  );
}
