/* ============================================================
   指挥区道具（舱内局部坐标），迁移自 P2 CommandProps：
   - bridge：空船长席（x ≈ 37.5）、投票祭台（x ≈ 40）、两个驾驶席面向座舱、后墙主视屏
   （dome / nav 已不在地面舱位（观星泡是外观件、星图台并入舰桥），旧道具随 RoomId 一并移除）
   ============================================================ */
import { PALETTE, type Vec3 } from '../../../ship.config';
import { B, Cy, Sp } from '../../decks/primitives';
import { Screen } from '../../decks/Screen';
import { backLocal, furnLocal } from '../layout';
import { DARK, Detail, STEEL, Struct } from './common';
import { Crt, Toggles } from './parts';

/* ---------------- 舰桥 ---------------- */

/** 驾驶席（面向 +x 座舱） */
function PilotSeat({ p }: { p: Vec3 }) {
  return (
    <group position={p} rotation={[0, -Math.PI / 2, 0]}>
      <Cy p={[0, 0.2, 0]} rad={0.08} h={0.4} c={STEEL} metal={0.8} rough={0.3} />
      <B p={[0, 0.45, 0]} s={[0.6, 0.12, 0.6]} c="#2c3444" />
      <B p={[0, 0.9, 0.28]} s={[0.6, 0.85, 0.1]} c="#2c3444" />
    </group>
  );
}

export function BridgeProps() {
  const cap = furnLocal('bridge', 'captain_seat');
  const altar = furnLocal('bridge', 'altar');
  const helm = furnLocal('bridge', 'helm_console');
  const navc = furnLocal('bridge', 'nav_console');
  const seats = [furnLocal('bridge', 'helm_seat'), furnLocal('bridge', 'nav_seat')];
  const screenZ = (x: number) => backLocal('bridge', [x - 1.4, x + 1.4], [1.6, 3.2]) + 0.12;
  return (
    <group>
      <Struct>
        {/* 后墙主视屏（左舷） */}
        <Screen p={[-3.4, 2.4, screenZ(-3.4)]} size={[2.6, 1.5]} color="#4fa8d8" intensity={1.3} />
        <Screen p={[-0.4, 2.4, screenZ(-0.4)]} size={[2.6, 1.5]} color="#4fa8d8" intensity={1.3} />
        {/* 空船长席：高台 + 誓约红坐垫，面向剖面镜头（+z） */}
        <group position={cap.pos}>
          <Cy p={[0, 0.08, 0]} rad={cap.size[0] / 2} h={0.16} c={DARK} seg8 metal={0.7} rough={0.4} />
          <Cy p={[0, 0.4, 0]} rad={0.14} h={0.5} c={STEEL} metal={0.8} rough={0.3} />
          <B p={[0, 0.7, 0]} s={[0.9, 0.16, 0.8]} c={PALETTE.oathRed} e={PALETTE.oathRed} ei={0.15} />
          <B p={[0, 1.3, -0.38]} s={[0.9, 1.2, 0.14]} c={PALETTE.oathRed} e={PALETTE.oathRed} ei={0.15} />
          <B p={[-0.52, 0.95, 0]} s={[0.14, 0.12, 0.8]} c={STEEL} />
          <B p={[0.52, 0.95, 0]} s={[0.14, 0.12, 0.8]} c={STEEL} />
        </group>
        {/* 投票祭台 */}
        <group position={altar.pos}>
          <Cy p={[0, 0.3, 0]} rad={altar.size[0] / 2} h={0.6} c={DARK} metal={0.7} rough={0.4} />
          <Cy p={[0, 0.62, 0]} rad={altar.size[0] / 2 - 0.2} h={0.04} c="#111" e={PALETTE.oathRed} ei={2.2} />
          {[0, 1, 2, 3, 4, 5].map((i) => {
            const a = (i * Math.PI) / 3;
            return <B key={i} p={[Math.sin(a) * 0.62, 1.0, Math.cos(a) * 0.62]} s={[0.07, 0.7, 0.07]} c={STEEL} metal={0.8} rough={0.3} />;
          })}
        </group>
        {/* 两驾驶席 + 控制台（面向座舱玻璃） */}
        {[helm, navc].map((c, k) => (
          <group key={c.id}>
            <group position={c.pos}>
              <B p={[0, c.size[1] / 2, 0]} s={c.size} c={STEEL} />
              <Crt p={[0.05, 1.2, 0]} size={[0.5, 0.36]} rot={[0, -Math.PI / 2, 0]} color={k ? PALETTE.crtGreen : PALETTE.amber} />
            </group>
            <PilotSeat p={seats[k].pos} />
          </group>
        ))}
      </Struct>
      <Detail>
        <group position={cap.pos}>
          <B p={[0, 0.6, 0]} s={[1.0, 0.05, 0.86]} c="#5a6578" metal={0.8} rough={0.3} />
          {[-0.5, 0.5].map((x) => (
            <Cy key={x} p={[x, 1.3, -0.42]} rad={0.03} h={1.4} c="#5a6578" metal={0.8} rough={0.3} />
          ))}
          <B p={[0, 1.98, -0.4]} s={[1.06, 0.05, 0.06]} c="#5a6578" metal={0.8} rough={0.3} />
          <B p={[0.52, 1.05, 0.22]} s={[0.18, 0.08, 0.3]} c="#2a2f38" metal={0.6} rough={0.5} />
          <B p={[-0.52, 1.03, 0.3]} s={[0.1, 0.03, 0.1]} c="#111" e={PALETTE.amber} ei={2} />
          <B p={[-0.52, 1.03, 0.12]} s={[0.1, 0.03, 0.1]} c="#111" e={PALETTE.oathRed} ei={2} />
        </group>
        <mesh position={[altar.pos[0], 0.66, altar.pos[2]]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.55, 0.66, 6]} />
          <meshBasicMaterial color={PALETTE.amber} toneMapped={false} />
        </mesh>
        {[helm, navc].map((c) => (
          <group key={c.id} position={c.pos}>
            <group rotation={[0, -Math.PI / 2, 0]}>
              <Toggles p={[0, c.size[1] + 0.02, 0.1]} n={4} step={0.15} lamp={PALETTE.amber} />
            </group>
            <Sp p={[-0.1, c.size[1] + 0.05, 0.3]} rad={0.035} c={PALETTE.oathRed} e={PALETTE.oathRed} ei={1.5} />
          </group>
        ))}
      </Detail>
    </group>
  );
}
