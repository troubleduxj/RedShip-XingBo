/* Nav v2 - chart room: metal holo table, 薪 core, chart stool facing CRT. No screen walls. */
import { PALETTE } from '../../../ship.config';
import { B, Cy, Sp } from '../../decks/primitives';
import { backLocal, furnLocal, roomFrame } from '../../interior/layout';
import { Detail, Struct } from '../../interior/props/common';
import { Crt, Toggles } from '../../interior/props/parts';
import { V2 } from '../materials';

function BoltedDeckNav({ x0, x1, z0, z1 }: { x0: number; x1: number; z0: number; z1: number }) {
  const tiles: Array<[number, number]> = [];
  for (let x = x0 + 0.6; x <= x1 - 0.6; x += 1.1) {
    for (let z = z0 + 0.6; z <= z1 - 0.5; z += 1.1) tiles.push([x, z]);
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

/** Compact cyan holo volume - open, not a freestanding Screen wall. */
function HoloVolume({ p }: { p: [number, number, number] }) {
  return (
    <group position={p}>
      <Sp p={[0, 0, 0]} rad={0.5} c={V2.glass} e="#9FD8FF" ei={1.6} />
      <mesh position={[0, 0, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.55, 0.68, 24]} />
        <meshBasicMaterial color="#9FD8FF" toneMapped={false} />
      </mesh>
      {[0, 1, 2, 3, 4, 5].map((i) => {
        const a = (i * Math.PI) / 3;
        return <Sp key={i} p={[Math.sin(a) * 0.35, 0.15, Math.cos(a) * 0.35]} rad={0.03} c="#fff" e="#9FD8FF" ei={3.0} />;
      })}
    </group>
  );
}

export function NavV2() {
  const table = furnLocal('nav', 'holo_table');
  const xinCol = furnLocal('nav', 'xin_core');
  const stool = furnLocal('nav', 'chart_stool');
  const f = roomFrame('nav');
  const wallZ = backLocal('nav', [-2.2, 2.2], [0.2, 3.0]);
  const spanX = f.x[1] - f.x[0] - 0.4;
  const o = f.o;
  const roots = [31.3 - o[0], 33.3 - o[0]];

  // Chart stool faces wall CRT work center (mess atan2 pattern)
  const crt: [number, number, number] = [-1.8, 1.2, 1.35];
  const dx = stool.pos[0] - crt[0];
  const dz = stool.pos[2] - crt[2];
  const stoolYaw = Math.atan2(dx, dz);

  return (
    <group>
      <Struct>
        <BoltedDeckNav x0={f.x[0]} x1={f.x[1]} z0={f.z[0]} z1={Math.min(f.z[1], 3.8)} />

        {/* Back bulkhead liner + ribs */}
        <B p={[0, 1.4, wallZ + 0.03]} s={[spanX, 2.6, 0.04]} c={V2.metalMid} metal={0.65} rough={0.38} />
        {[-spanX / 2 + 0.2, -1.2, 1.2, spanX / 2 - 0.2].map((x) => (
          <B key={x} p={[x, 1.45, wallZ + 0.06]} s={[0.06, 2.7, 0.05]} c={V2.metalLight} metal={0.85} rough={0.28} />
        ))}
        <Cy p={[0, Math.min(f.h - 0.4, 2.6), wallZ + 0.16]} rad={0.04} h={spanX - 0.5} c={V2.metalLight} metal={0.9} rough={0.25} r={[0, 0, Math.PI / 2]} />

        {/* Holo chart table */}
        <group position={table.pos}>
          <B p={[0, table.size[1] / 2, 0]} s={table.size} c={V2.metalDark} metal={0.75} rough={0.35} />
          <B p={[0, table.size[1] + 0.02, 0]} s={[table.size[0] + 0.08, 0.04, table.size[2] + 0.08]} c={V2.metalLight} metal={0.85} rough={0.28} />
          <B p={[0, table.size[1] + 0.045, 0]} s={[table.size[0] - 0.1, 0.02, table.size[2] - 0.1]} c="#111" e={V2.amberWarm} ei={2.4} />
          <HoloVolume p={[0, table.size[1] + 0.85, 0]} />
        </group>

        {/* 薪 core column - used-future, amber/cyan rings (no glossy white) */}
        <group position={xinCol.pos}>
          <B p={[0, xinCol.size[1] / 2, 0]} s={xinCol.size} c={V2.metalDark} metal={0.8} rough={0.3} />
          <B p={[0, xinCol.size[1] / 2, xinCol.size[2] / 2 + 0.01]} s={[xinCol.size[0] - 0.15, xinCol.size[1] - 0.3, 0.03]} c={V2.panel} metal={0.55} rough={0.4} />
          <mesh position={[0, 1.95, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.72, 0.06, 8, 24]} />
            <meshStandardMaterial color={V2.metalLight} metalness={0.85} roughness={0.28} emissive={V2.amber} emissiveIntensity={1.8} toneMapped={false} />
          </mesh>
          <mesh position={[0, 0.95, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.65, 0.045, 8, 24]} />
            <meshStandardMaterial color={V2.metalMid} metalness={0.8} roughness={0.3} emissive={PALETTE.medCyan} emissiveIntensity={1.4} toneMapped={false} />
          </mesh>
          <mesh position={[0, 1.45, xinCol.size[2] / 2 + 0.02]}>
            <circleGeometry args={[0.22, 24]} />
            <meshBasicMaterial color={V2.amber} toneMapped={false} />
          </mesh>
          <B p={[0, xinCol.size[1] - 0.1, xinCol.size[2] / 2 + 0.02]} s={[xinCol.size[0] - 0.2, 0.04, 0.03]} c={V2.amber} e={V2.amberWarm} ei={2.8} />
        </group>

        {/* Structural columns / conduit trunks */}
        {roots.map((x) => (
          <group key={x}>
            <Cy p={[x, 1.6, wallZ + 0.22]} rad={0.14} h={3.2} c={V2.metalMid} metal={0.85} rough={0.3} />
            <Cy p={[x, 0.4, wallZ + 0.22]} rad={0.2} h={0.08} c={V2.metalDark} metal={0.8} rough={0.35} />
            <Cy p={[x, 2.7, wallZ + 0.22]} rad={0.2} h={0.08} c={V2.metalDark} metal={0.8} rough={0.35} />
          </group>
        ))}

        {/* Flush chart CRT on bulkhead (compact, camera-safe) */}
        <group position={[crt[0], 0, wallZ + 0.05]}>
          <B p={[0, 1.2, 0]} s={[0.08, 0.55, 0.7]} c={V2.metalDark} metal={0.75} rough={0.35} />
          <Crt p={[0.06, 1.2, 0]} size={[0.48, 0.36]} rot={[0, Math.PI / 2, 0]} color={PALETTE.medCyan} intensity={1.4} />
          <B p={[0.05, 0.85, 0]} s={[0.04, 0.04, 0.55]} c="#111" e={V2.amber} ei={2.2} />
        </group>

        {/* Chart stool facing CRT */}
        <group position={stool.pos} rotation={[0, stoolYaw, 0]}>
          <Cy p={[0, (stool.seatH! - 0.05) / 2, 0]} rad={0.045} h={stool.seatH! - 0.05} c={V2.metalMid} metal={0.85} rough={0.3} />
          <Cy p={[0, 0.015, 0]} rad={stool.size[0] * 0.4} h={0.03} c={V2.metalDark} metal={0.85} rough={0.3} />
          <B p={[0, stool.seatH! - 0.02, 0]} s={[stool.size[0], 0.05, stool.size[0]]} c={V2.chairGrey} metal={0.25} rough={0.6} />
          <B p={[0, stool.seatH!, 0]} s={[stool.size[0] + 0.02, 0.02, stool.size[0] + 0.02]} c={V2.chairOrange} metal={0.2} rough={0.55} />
        </group>

        {/* Mess-tier cove / pendants */}
        <B p={[0, Math.min(f.h - 0.08, 2.9), 0]} s={[spanX, 0.05, 0.1]} c={V2.amber} e={V2.amberWarm} ei={3.4} />
        <B p={[0, 0.08, 0]} s={[spanX - 0.4, 0.03, 0.06]} c={V2.amber} e={V2.amberWarm} ei={2.4} />
        <B p={[0, Math.min(f.h - 0.22, 2.72), wallZ + 0.03]} s={[spanX - 0.5, 0.03, 0.04]} c={PALETTE.medCyan} e={PALETTE.medCyan} ei={2.4} />
        {[-1.2, 1.2].map((lx) => (
          <group key={lx} position={[table.pos[0] + lx * 0.15, 0, table.pos[2]]}>
            <Cy p={[lx, Math.min(f.h - 0.15, 2.82), 0]} rad={0.12} h={0.05} c={V2.metalMid} metal={0.75} rough={0.35} />
            <Sp p={[lx, Math.min(f.h - 0.22, 2.75), 0]} rad={0.04} c="#fff" e={V2.amberWarm} ei={3.8} />
          </group>
        ))}
      </Struct>
      <Detail>
        <Toggles p={[table.pos[0], table.size[1] + 0.06, table.pos[2] + table.size[2] / 2 + 0.06]} n={6} step={0.16} lamp={V2.amber} />
        <group position={xinCol.pos}>
          <mesh position={[0, 1.45, xinCol.size[2] / 2 + 0.01]}>
            <torusGeometry args={[0.26, 0.028, 6, 20]} />
            <meshStandardMaterial color={V2.metalLight} metalness={0.85} roughness={0.28} />
          </mesh>
        </group>
        {roots.flatMap((x) =>
          [0.45, 2.65].map((y) => <Cy key={`${x}${y}`} p={[x, y, wallZ + 0.22]} rad={0.18} h={0.05} c={V2.bolt} metal={0.9} rough={0.25} />),
        )}
      </Detail>
    </group>
  );
}
