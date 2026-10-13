/* ============================================================
   指挥区道具（舱内局部坐标），迁移自 P2 CommandProps：
   - dome：全息星图（着色器自转）+ 黄铜望远镜三脚架 + 通往观星泡（外观 x 27.4）的爬梯与顶部舱盖
   - nav：苏砚的全息星图台、「薪」环与「眼」（呼吸着色器）、拨杆排、誓约灯桅杆 / 传感器转塔根部管线（x 31.3 / 33.3）
   - bridge：空船长席（x ≈ 37.5）、投票祭台（x ≈ 40）、两个驾驶席面向座舱、后墙主视屏
   ============================================================ */
import * as THREE from 'three';
import { PALETTE, type Vec3 } from '../../../ship.config';
import { B, Cy, Sp } from '../../decks/primitives';
import { Screen } from '../../decks/Screen';
import { backLocal, furnLocal, roomFrame } from '../layout';
import { BRASS, DARK, Detail, STEEL, Struct } from './common';
import { Crt, Stool, Toggles } from './parts';
import { holoMaterials, xinMaterials } from './shaders';

function HoloProjection({ p, R, RR, color }: { p: Vec3; R: number; RR: number; color?: string }) {
  const h = holoMaterials(R, RR, color);
  return (
    <group position={p}>
      <mesh geometry={h.sphereGeo} material={h.sphereMat} renderOrder={2} />
      <points geometry={h.pointsGeo} material={h.pointsMat} renderOrder={3} />
      <mesh geometry={h.ringGeo} material={h.ringMat} renderOrder={2} />
    </group>
  );
}

/* ---------------- 观星舱 ---------------- */

export function DomeProps() {
  const star = furnLocal('dome', 'star_map');
  const scope = furnLocal('dome', 'telescope');
  // 爬梯：外观观星泡在 x 27.4（局部 −0.35），贴后墙上到船壳顶部舱盖
  const ladderX = 27.4 - roomFrame('dome').o[0];
  const ladderZ = -3.4;
  const ladderTop = 2.7;
  const tubeDir = new THREE.Vector3(0, Math.cos(-0.7), Math.sin(-0.7));
  const mount: Vec3 = [0, 1.5, 0.2];
  return (
    <group>
      <Struct>
        <group position={star.pos}>
          <Cy p={[0, star.size[1] / 2, 0]} rad={star.size[0] / 2} h={star.size[1]} c={STEEL} seg8 metal={0.7} rough={0.4} />
          <Cy p={[0, 0.92, 0]} rad={0.5} h={0.05} c="#111" e={PALETTE.medCyan} ei={2.5} />
          <HoloProjection p={[0, 1.75, 0]} R={0.68} RR={1.05} />
        </group>
        <group position={scope.pos}>
          <Cy p={[0, scope.size[1] / 2, 0]} rad={scope.size[0] / 2} h={scope.size[1]} c={STEEL} seg8 />
          <Cy p={mount} rad={0.24} h={1.9} c={BRASS} metal={0.85} rough={0.3} r={[-0.7, 0, 0]} />
          <Cy p={[0, 2.12, 0.78]} rad={0.27} h={0.1} c="#111" e={PALETTE.medCyan} ei={1.5} r={[-0.7, 0, 0]} />
        </group>
        {/* 爬梯两侧立杆 + 顶部舱盖 */}
        {[-0.25, 0.25].map((dx) => (
          <B key={dx} p={[ladderX + dx, ladderTop / 2, ladderZ]} s={[0.05, ladderTop, 0.05]} c={STEEL} metal={0.8} rough={0.3} />
        ))}
        <Cy p={[ladderX, ladderTop + 0.05, ladderZ + 0.25]} rad={0.45} h={0.08} c="#2a313c" r={[0.5, 0, 0]} metal={0.7} rough={0.4} />
        <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[1.4, 1.5, 8, 1, Math.PI / 8]} />
          <meshBasicMaterial color={PALETTE.medCyan} toneMapped={false} />
        </mesh>
      </Struct>
      <Detail>
        <group position={star.pos}>
          {[0, 1, 2, 3, 4, 5].map((i) => {
            const a = (i * Math.PI) / 3;
            return <B key={i} p={[Math.sin(a) * 0.55, 1.03, Math.cos(a) * 0.55]} s={[0.05, 0.2, 0.05]} c={STEEL} metal={0.8} rough={0.3} />;
          })}
        </group>
        <group position={scope.pos}>
          {[-0.5, 0.45].map((t) => (
            <Cy key={t} p={[mount[0], mount[1] + tubeDir.y * t, mount[2] + tubeDir.z * t]} rad={0.27} h={0.07} c={STEEL} metal={0.8} rough={0.3} r={[-0.7, 0, 0]} />
          ))}
          <Cy p={[-0.4, mount[1], mount[2]]} rad={0.035} h={0.7} c="#5a6578" metal={0.8} rough={0.3} r={[0, 0, Math.PI / 2]} />
          <Cy p={[-0.74, mount[1], mount[2]]} rad={0.15} h={0.22} c={DARK} metal={0.8} rough={0.3} r={[0, 0, Math.PI / 2]} />
        </group>
        {Array.from({ length: 8 }, (_, i) => (
          <B key={i} p={[ladderX, 0.3 + i * 0.32, ladderZ]} s={[0.5, 0.035, 0.035]} c="#8a8f98" metal={0.8} rough={0.3} />
        ))}
      </Detail>
    </group>
  );
}

/* ---------------- 导航室 ·「薪」核心 ---------------- */

export function NavProps() {
  const table = furnLocal('nav', 'holo_table');
  const xinCol = furnLocal('nav', 'xin_core');
  const stool = furnLocal('nav', 'chart_stool');
  const xin = xinMaterials();
  const o = roomFrame('nav').o;
  const roots = [31.3 - o[0], 33.3 - o[0]];
  return (
    <group>
      <Struct>
        <group position={table.pos}>
          <B p={[0, table.size[1] / 2, 0]} s={table.size} c={STEEL} />
          <B p={[0, table.size[1] + 0.02, 0]} s={[table.size[0] + 0.06, 0.04, table.size[2] + 0.06]} c="#111" e={PALETTE.amber} ei={0.6} />
          <HoloProjection p={[0, table.size[1] + 0.85, 0]} R={0.55} RR={0.85} color="#9FD8FF" />
        </group>
        {/* 「薪」核心：立柱 + 呼吸光环 + 琥珀「眼」 */}
        <group position={xinCol.pos}>
          <B p={[0, xinCol.size[1] / 2, 0]} s={xinCol.size} c="#14171c" metal={0.8} rough={0.3} />
          <mesh position={[0, 1.95, 0]} rotation={[Math.PI / 2, 0, 0]} material={xin.ring}>
            <torusGeometry args={[0.78, 0.08, 8, 8]} />
          </mesh>
          <mesh position={[0, 0.9, 0]} rotation={[Math.PI / 2, 0, 0]} material={xin.ring}>
            <torusGeometry args={[0.7, 0.05, 8, 8]} />
          </mesh>
          <mesh position={[0, 1.45, xinCol.size[2] / 2 + 0.01]} material={xin.eye}>
            <circleGeometry args={[0.24, 32]} />
          </mesh>
        </group>
        {roots.map((x) => (
          <Cy key={x} p={[x, 1.6, backLocal('nav', [x, x], [0.2, 3.0]) + 0.2]} rad={0.16} h={3.2} c="#5a4a3a" metal={0.8} rough={0.35} />
        ))}
        <Crt p={[-1.8, 1.2, 1.4]} size={[0.6, 0.45]} rot={[0, Math.PI / 2, 0]} color={PALETTE.medCyan} />
        {/* 星图台凳（P4：nav_chart 座位的座具，面向上面这台 CRT） */}
        <Stool p={stool.pos} h={stool.seatH!} w={stool.size[0]} />
      </Struct>
      <Detail>
        <Toggles p={[table.pos[0], table.size[1] - 0.05, table.pos[2] + table.size[2] / 2 + 0.08]} n={8} step={0.18} lamp={PALETTE.amber} />
        <group position={xinCol.pos}>
          <mesh position={[0, 1.45, xinCol.size[2] / 2]}>
            <torusGeometry args={[0.27, 0.03, 6, 24]} />
            <meshStandardMaterial color="#5a6578" metalness={0.8} roughness={0.3} />
          </mesh>
        </group>
        {roots.flatMap((x) =>
          [0.4, 2.6].map((y) => <Cy key={`${x}${y}`} p={[x, y, backLocal('nav', [x, x], [0.2, 3.0]) + 0.2]} rad={0.21} h={0.06} c="#3a2f26" metal={0.8} rough={0.35} />),
        )}
      </Detail>
    </group>
  );
}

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
