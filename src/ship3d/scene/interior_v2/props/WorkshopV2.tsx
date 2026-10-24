/* Workshop v2 - industrial fab/repair bay: bolted deck, metal bench, lathe, parts rack, wrench wall, mess-tier cove. */
import { PALETTE } from '../../../ship.config';
import { B, Cy, Sp, mat } from '../../decks/primitives';
import { backLocal, furnLocal, roomFrame } from '../../interior/layout';
import { Detail, Struct } from '../../interior/props/common';
import { Crt, Toggles } from '../../interior/props/parts';
import { WRENCH_GEO } from '../../interior/props/shaders';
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

const WRENCHES: Array<{ x: number; y: number; rot: number; s: number }> = [
  { x: -1.2, y: 2.2, rot: 0.4, s: 0.55 },
  { x: -0.7, y: 2.35, rot: -0.3, s: 0.5 },
  { x: -0.2, y: 2.15, rot: 0.15, s: 0.6 },
  { x: 0.35, y: 2.4, rot: -0.5, s: 0.48 },
  { x: 0.85, y: 2.2, rot: 0.25, s: 0.55 },
  { x: 1.25, y: 2.35, rot: -0.2, s: 0.45 },
  { x: -1.0, y: 1.55, rot: -0.6, s: 0.5 },
  { x: -0.4, y: 1.65, rot: 0.35, s: 0.55 },
  { x: 0.2, y: 1.5, rot: -0.15, s: 0.48 },
  { x: 0.75, y: 1.6, rot: 0.45, s: 0.52 },
];

function WrenchWallSimple({ z }: { z: number }) {
  return (
    <group>
      {WRENCHES.map((w, i) => (
        <group key={i} position={[w.x, w.y, z]} rotation={[0, 0, w.rot]} scale={[w.s, w.s, 1]}>
          <mesh geometry={WRENCH_GEO} material={mat('#1a1810', undefined, 1, 0.1, 0.85)} scale={[1.12, 1.12, 0.05]} position={[0, 0, -0.02]} />
          <mesh geometry={WRENCH_GEO} material={mat('#a7b0ba', undefined, 1, 0.9, 0.3)} />
        </group>
      ))}
    </group>
  );
}

export function WorkshopV2() {
  const bench = furnLocal('workshop', 'workbench');
  const lathe = furnLocal('workshop', 'lathe');
  const rack = furnLocal('workshop', 'parts_rack');
  const f = roomFrame('workshop');
  const wallZ = backLocal('workshop', [-1.6, 1.6], [1.0, 2.8]);
  const spanX = f.x[1] - f.x[0] - 0.35;
  const lh = lathe.size[1];

  // Stool faces workbench
  const stool: [number, number, number] = [bench.pos[0], 0, bench.pos[2] + bench.size[2] / 2 + 0.5];
  const stoolYaw = Math.atan2(stool[0] - bench.pos[0], stool[2] - bench.pos[2]);

  return (
    <group>
      <Struct>
        <BoltedDeck x0={f.x[0]} x1={f.x[1]} z0={f.z[0]} z1={Math.min(f.z[1], 3.6)} />

        <B p={[0, 1.35, wallZ + 0.03]} s={[spanX, 2.5, 0.04]} c={V2.metalMid} metal={0.65} rough={0.38} />
        <B p={[0, 0.08, wallZ + 0.05]} s={[spanX - 0.2, 0.14, 0.05]} c={V2.metalLight} metal={0.8} rough={0.3} />
        {[-spanX / 2 + 0.2, -0.7, 0.7, spanX / 2 - 0.2].map((x) => (
          <B key={x} p={[x, 1.4, wallZ + 0.06]} s={[0.06, 2.55, 0.05]} c={V2.metalLight} metal={0.85} rough={0.28} />
        ))}
        <Cy p={[0, Math.min(f.h - 0.4, 2.65), wallZ + 0.16]} rad={0.05} h={spanX - 0.4} c={V2.metalLight} metal={0.9} rough={0.25} r={[0, 0, Math.PI / 2]} />
        <Cy p={[0, Math.min(f.h - 0.48, 2.55), wallZ + 0.26]} rad={0.035} h={spanX - 0.6} c={V2.bolt} metal={0.9} rough={0.25} r={[0, 0, Math.PI / 2]} />

        {/* Pegboard panel + wrenches */}
        <B p={[0, 1.9, wallZ + 0.05]} s={[3.2, 1.6, 0.04]} c={V2.panel} metal={0.55} rough={0.45} />
        <WrenchWallSimple z={wallZ + 0.09} />

        {/* Workbench */}
        <group position={bench.pos}>
          <B p={[0, bench.size[1] / 2, 0]} s={bench.size} c={V2.metalDark} metal={0.75} rough={0.35} />
          <B p={[0, bench.size[1] + 0.03, 0]} s={[bench.size[0] + 0.1, 0.06, bench.size[2] + 0.06]} c={V2.metalLight} metal={0.85} rough={0.28} />
          <B p={[0, bench.size[1] + 0.07, -bench.size[2] / 2 + 0.08]} s={[bench.size[0] - 0.3, 0.02, 0.05]} c="#111" e={V2.amberWarm} ei={2.6} />
        </group>

        <group position={stool} rotation={[0, stoolYaw, 0]}>
          <Cy p={[0, 0.22, 0]} rad={0.045} h={0.4} c={V2.metalMid} metal={0.85} rough={0.3} />
          <Cy p={[0, 0.02, 0]} rad={0.16} h={0.03} c={V2.metalDark} metal={0.85} rough={0.3} />
          <B p={[0, 0.44, 0]} s={[0.38, 0.05, 0.38]} c={V2.chairGrey} metal={0.25} rough={0.6} />
          <B p={[0, 0.47, 0]} s={[0.4, 0.02, 0.4]} c={V2.chairOrange} metal={0.2} rough={0.55} />
        </group>

        {/* Lathe */}
        <group position={lathe.pos}>
          <B p={[0, 0.425, 0]} s={[lathe.size[0], 0.85, lathe.size[2]]} c={V2.metalMid} metal={0.7} rough={0.35} />
          <B p={[0, 0.89, 0]} s={[lathe.size[0] - 0.1, 0.08, 0.3]} c={V2.metalLight} metal={0.85} rough={0.28} />
          <B p={[-0.3, lh - 0.13, 0]} s={[0.3, 0.3, 0.45]} c={V2.metalDark} metal={0.75} rough={0.35} />
          <B p={[0.35, lh - 0.17, 0]} s={[0.2, 0.22, 0.3]} c={V2.metalDark} metal={0.75} rough={0.35} />
          <B p={[0, lh + 0.02, lathe.size[2] / 2 - 0.05]} s={[lathe.size[0] - 0.2, 0.02, 0.04]} c="#111" e={PALETTE.crtGreen} ei={2.2} />
        </group>

        {/* Parts rack */}
        <group position={rack.pos}>
          <B p={[0, rack.size[1] / 2, 0]} s={rack.size} c={V2.metalMid} metal={0.7} rough={0.35} />
          {[0.55, 1.1, 1.65].map((y) => (
            <B key={y} p={[0, y, rack.size[2] / 2 + 0.01]} s={[rack.size[0] - 0.08, 0.03, 0.04]} c={V2.metalLight} metal={0.85} rough={0.28} />
          ))}
          <B p={[0, rack.size[1] - 0.1, rack.size[2] / 2 + 0.02]} s={[rack.size[0] - 0.15, 0.04, 0.03]} c={V2.amber} e={V2.amberWarm} ei={2.6} />
        </group>

        {/* Compact status CRT on bulkhead (not screen wall) */}
        <group position={[spanX / 2 - 0.55, 1.7, wallZ + 0.08]}>
          <B p={[0, 0, 0]} s={[0.7, 0.5, 0.06]} c={V2.metalDark} metal={0.75} rough={0.35} />
          <Crt p={[0, 0, 0.05]} size={[0.52, 0.32]} color={PALETTE.amber} intensity={1.3} />
        </group>

        <group position={[-spanX / 2 + 0.45, 1.55, wallZ + 0.08]}>
          <Cy p={[0, 0, 0]} rad={0.28} h={0.07} c={V2.metalLight} metal={0.9} rough={0.22} r={[Math.PI / 2, 0, 0]} seg8 />
          <Cy p={[0, 0, 0.02]} rad={0.2} h={0.03} c={V2.glass} e={V2.glassEmissive} ei={1.2} r={[Math.PI / 2, 0, 0]} metal={0.1} rough={0.12} seg8 />
        </group>

        <B p={[0, Math.min(f.h - 0.08, 2.9), 0]} s={[spanX, 0.05, 0.1]} c={V2.amber} e={V2.amberWarm} ei={3.4} />
        <B p={[0, 0.08, 0]} s={[spanX - 0.3, 0.03, 0.06]} c={V2.amber} e={V2.amberWarm} ei={2.4} />
        <B p={[0, Math.min(f.h - 0.22, 2.72), wallZ + 0.03]} s={[spanX - 0.4, 0.03, 0.04]} c={V2.amber} e={V2.amber} ei={2.2} />
        {([-1.0, 1.0] as const).map((lx) => (
          <group key={lx}>
            <Cy p={[lx, Math.min(f.h - 0.15, 2.82), bench.pos[2]]} rad={0.12} h={0.05} c={V2.metalMid} metal={0.75} rough={0.35} />
            <Sp p={[lx, Math.min(f.h - 0.22, 2.75), bench.pos[2]]} rad={0.04} c="#fff" e={V2.amberWarm} ei={3.8} />
          </group>
        ))}
      </Struct>
      <Detail>
        <group position={bench.pos}>
          <B p={[-0.8, 1.05, -0.2]} s={[0.5, 0.2, 0.3]} c={V2.amber} e={V2.amberWarm} ei={0.6} />
          <Toggles p={[0.15, bench.size[1] + 0.05, 0.28]} n={4} step={0.12} lamp={PALETTE.crtGreen} />
          {([-0.2, 0.0, 0.15] as const).map((x, i) => (
            <B key={x} p={[x, 0.97, 0.2]} s={[0.04, 0.02, 0.22 + i * 0.04]} c={V2.bolt} metal={0.9} rough={0.25} r={[0, i * 0.4, 0]} />
          ))}
          <group position={[0.7, 0.96, 0.25]}>
            <B p={[0, 0.04, 0]} s={[0.26, 0.08, 0.24]} c={V2.panel} metal={0.7} rough={0.35} />
            <B p={[0, 0.15, -0.07]} s={[0.26, 0.16, 0.07]} c={V2.panel} metal={0.7} rough={0.35} />
            <Cy p={[0, 0.12, 0.22]} rad={0.015} h={0.3} c={V2.metalLight} r={[Math.PI / 2, 0, 0]} metal={0.85} rough={0.28} />
          </group>
        </group>
        <group position={lathe.pos}>
          <Cy p={[-0.12, lh - 0.13, 0]} rad={0.12} h={0.08} c={V2.metalLight} r={[0, 0, Math.PI / 2]} metal={0.85} rough={0.28} />
          <Cy p={[0.1, lh - 0.13, 0]} rad={0.035} h={0.4} c={V2.bolt} r={[0, 0, Math.PI / 2]} metal={0.9} rough={0.25} />
          <B p={[-0.3, 0.55, lathe.size[2] / 2 + 0.005]} s={[0.12, 0.08, 0.01]} c="#111" e={PALETTE.crtGreen} ei={1.8} />
        </group>
        {[0.6, 1.2, 1.8].map((y) =>
          ([-0.3, 0, 0.3] as const).map((z, k) => (
            <B key={`${y}${z}`} p={[rack.pos[0] + 0.05, y + 0.08, rack.pos[2] + z]} s={[0.3, 0.14, 0.2]} c={['#7a6a3a', '#5a6a7a', '#6a4a3a'][k]} rough={0.75} metal={0.25} />
          )),
        )}
      </Detail>
    </group>
  );
}
