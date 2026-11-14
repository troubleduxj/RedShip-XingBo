/* Engine control v2 - engineering console bay: bolted deck, gauge desk, pipes, mess-tier cove. No screen walls. */
import { PALETTE } from '../../../ship.config';
import { Hazard, Label } from '../../decks/decor';
import { B, Cy, Sp } from '../../decks/primitives';
import { backLocal, furnLocal, roomFrame } from '../../interior/layout';
import { Detail, Struct } from '../../interior/props/common';
import { Crt, Gauge, HandWheel, Toggles } from '../../interior/props/parts';
import { V2 } from '../materials';
import { EngineControlGlb } from './EngineControlGlb';

const USE_GLB = true;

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

export function EngineControlV2() {
  const desk = furnLocal('engine_control', 'gauge_desk');
  const post = furnLocal('engine_control', 'readout');
  const f = roomFrame('engine_control');
  const wallZ = backLocal('engine_control', [-1.6, 1.6], [1.6, 2.8]);
  const spanX = f.x[1] - f.x[0] - 0.35;
  const [dx, , dz] = desk.pos;
  const n: [number, number, number] = [0, Math.sin(0.4), Math.cos(0.4)];
  const face = (x: number): [number, number, number] => [x, 1.2 + n[1] * 0.155, -0.35 + n[2] * 0.155];

  // Stool faces gauge desk work center
  const stool: [number, number, number] = [dx, 0, dz + desk.size[2] / 2 + 0.55];
  const sdx = stool[0] - dx;
  const sdz = stool[2] - dz;
  const stoolYaw = Math.atan2(sdx, sdz);

  return (
    <group>
      {USE_GLB ? (
        <Struct>
          <EngineControlGlb />
          {/* Architectural amber coves only — furniture comes from the glb. */}
          <B p={[0, Math.min(f.h - 0.08, 2.9), 0]} s={[spanX, 0.05, 0.1]} c={V2.amber} e={V2.amberWarm} ei={3.4} />
          <B p={[0, 0.08, 0]} s={[spanX - 0.3, 0.03, 0.06]} c={V2.amber} e={V2.amberWarm} ei={2.4} />
        </Struct>
      ) : (
        <>
      <Struct>
        <BoltedDeck x0={f.x[0]} x1={f.x[1]} z0={f.z[0]} z1={Math.min(f.z[1], 3.6)} />

        {/* Bulkhead + ribs + steam pipes */}
        <B p={[0, 1.35, wallZ + 0.03]} s={[spanX, 2.5, 0.04]} c={V2.metalMid} metal={0.65} rough={0.38} />
        <B p={[0, 0.08, wallZ + 0.05]} s={[spanX - 0.2, 0.14, 0.05]} c={V2.metalLight} metal={0.8} rough={0.3} />
        {[-spanX / 2 + 0.2, -0.7, 0.7, spanX / 2 - 0.2].map((x) => (
          <B key={x} p={[x, 1.4, wallZ + 0.06]} s={[0.06, 2.55, 0.05]} c={V2.metalLight} metal={0.85} rough={0.28} />
        ))}
        {[2.55, 2.8].map((y) => (
          <Cy key={y} p={[0, y, wallZ + 0.18]} rad={0.09} h={spanX - 0.3} c={V2.metalLight} metal={0.9} rough={0.25} r={[0, 0, Math.PI / 2]} />
        ))}
        {[-1.4, 0, 1.4].map((x) => (
          <Cy key={`cl${x}`} p={[x, 2.68, wallZ + 0.18]} rad={0.13} h={0.06} c={V2.bolt} metal={0.9} rough={0.25} r={[0, 0, Math.PI / 2]} />
        ))}

        {/* Gauge desk console */}
        <group position={[dx, 0, dz]}>
          <B p={[0, desk.size[1] / 2, 0]} s={desk.size} c={V2.metalDark} metal={0.75} rough={0.35} />
          <B p={[0, desk.size[1] + 0.02, 0]} s={[desk.size[0] + 0.06, 0.04, desk.size[2] + 0.06]} c={V2.metalLight} metal={0.85} rough={0.28} />
          <B p={[0, 1.2, -0.35]} s={[desk.size[0], 0.5, 0.3]} c={V2.panel} metal={0.55} rough={0.4} r={[-0.4, 0, 0]} />
          {[0, 1, 2, 3, 4].map((i) => (
            <Gauge key={i} k={i} r={0.15} p={face(-1.2 + i * 0.6)} rot={[-0.4, 0, 0]} />
          ))}
          {([-0.9, 0.9] as const).map((x, k) => (
            <group key={x} position={[x, desk.size[1], 0.25]}>
              <B p={[0, 0.02, 0]} s={[0.12, 0.04, 0.42]} c="#111" />
              <B p={[0, 0.2, k ? 0.05 : -0.08]} s={[0.05, 0.36, 0.05]} c={V2.emergencyRed} e={V2.emergencyRed} ei={1.6} r={[k ? 0.3 : -0.3, 0, 0]} />
              <Sp p={[0, 0.38, k ? 0.1 : -0.14]} rad={0.055} c={V2.emergencyRed} e={V2.emergencyRed} ei={2.2} />
            </group>
          ))}
          <B p={[0, desk.size[1] + 0.05, -desk.size[2] / 2 + 0.08]} s={[desk.size[0] - 0.3, 0.03, 0.05]} c="#111" e={V2.amberWarm} ei={2.6} />
        </group>

        {/* Stool facing desk */}
        <group position={stool} rotation={[0, stoolYaw, 0]}>
          <Cy p={[0, 0.22, 0]} rad={0.045} h={0.4} c={V2.metalMid} metal={0.85} rough={0.3} />
          <Cy p={[0, 0.02, 0]} rad={0.16} h={0.03} c={V2.metalDark} metal={0.85} rough={0.3} />
          <B p={[0, 0.44, 0]} s={[0.38, 0.05, 0.38]} c={V2.chairGrey} metal={0.25} rough={0.6} />
          <B p={[0, 0.47, 0]} s={[0.4, 0.02, 0.4]} c={V2.chairOrange} metal={0.2} rough={0.55} />
        </group>

        {/* Flush twin status CRTs (compact, not blocking wall screens) */}
        <group position={[0, 0, wallZ + 0.06]}>
          <B p={[-0.85, 2.15, 0]} s={[0.95, 0.55, 0.06]} c={V2.metalDark} metal={0.75} rough={0.35} />
          <B p={[0.85, 2.15, 0]} s={[0.95, 0.55, 0.06]} c={V2.metalDark} metal={0.75} rough={0.35} />
          <Crt p={[-0.85, 2.15, 0.05]} size={[0.78, 0.42]} color={PALETTE.amber} intensity={1.4} />
          <Crt p={[0.85, 2.15, 0.05]} size={[0.78, 0.42]} color={PALETTE.crtGreen} intensity={1.3} />
          <B p={[0, 1.75, 0.02]} s={[2.6, 0.04, 0.03]} c="#111" e={V2.amber} ei={2.4} />
        </group>

        {/* Readout pedestal - metal, flush strip not freestanding Screen */}
        <group position={post.pos}>
          <B p={[0, post.size[1] / 2, 0]} s={post.size} c={V2.metalMid} metal={0.7} rough={0.35} />
          <B p={[0, 1.4, post.size[2] / 2 + 0.02]} s={[0.32, 0.55, 0.03]} c="#111" e={PALETTE.crtGreen} ei={2.2} />
          <B p={[0, post.size[1] - 0.1, post.size[2] / 2 + 0.02]} s={[post.size[0] - 0.15, 0.04, 0.03]} c={V2.amber} e={V2.amberWarm} ei={2.6} />
        </group>

        {/* Octagon porthole */}
        <group position={[spanX / 2 - 0.5, 1.55, wallZ + 0.08]}>
          <Cy p={[0, 0, 0]} rad={0.3} h={0.07} c={V2.metalLight} metal={0.9} rough={0.22} r={[Math.PI / 2, 0, 0]} seg8 />
          <Cy p={[0, 0, 0.02]} rad={0.22} h={0.03} c={V2.glass} e={V2.glassEmissive} ei={1.2} r={[Math.PI / 2, 0, 0]} metal={0.1} rough={0.12} seg8 />
        </group>

        {/* Mess-tier cove + pendants */}
        <B p={[0, Math.min(f.h - 0.08, 2.9), 0]} s={[spanX, 0.05, 0.1]} c={V2.amber} e={V2.amberWarm} ei={3.4} />
        <B p={[0, 0.08, 0]} s={[spanX - 0.3, 0.03, 0.06]} c={V2.amber} e={V2.amberWarm} ei={2.4} />
        <B p={[0, Math.min(f.h - 0.22, 2.72), wallZ + 0.03]} s={[spanX - 0.4, 0.03, 0.04]} c={V2.emergencyRed} e={V2.emergencyRed} ei={2.0} />
        {[-1.0, 1.0].map((lx) => (
          <group key={lx}>
            <Cy p={[lx, Math.min(f.h - 0.15, 2.82), dz]} rad={0.12} h={0.05} c={V2.metalMid} metal={0.75} rough={0.35} />
            <Sp p={[lx, Math.min(f.h - 0.22, 2.75), dz]} rad={0.04} c="#fff" e={V2.amberWarm} ei={3.8} />
          </group>
        ))}
      </Struct>
      <Detail>
        <group position={[dx, 0, dz]}>
          <Toggles p={[0, desk.size[1] + 0.02, 0.3]} n={8} step={0.2} lamp={PALETTE.crtGreen} />
          <Hazard w={desk.size[0]} h={0.06} p={[0, desk.size[1] - 0.05, desk.size[2] / 2 + 0.003]} />
          <Label label="THRUST" h={0.07} p={[-0.9, desk.size[1] + 0.005, 0.5]} r={[-Math.PI / 2, 0, 0]} />
          <Label label="GRAV" h={0.07} p={[0.9, desk.size[1] + 0.005, 0.5]} r={[-Math.PI / 2, 0, 0]} />
        </group>
        <Gauge k={8} r={0.13} p={[post.pos[0], 0.65, post.pos[2] + post.size[2] / 2 + 0.006]} />
        <HandWheel r={0.28} c={V2.emergencyRed} p={[1.75, 1.4, 1.0]} rot={[0, -Math.PI / 2, 0]} />
      </Detail>
        </>
      )}
    </group>
  );
}
