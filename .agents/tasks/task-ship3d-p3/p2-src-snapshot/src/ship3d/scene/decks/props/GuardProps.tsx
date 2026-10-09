/* ============================================================
   守备区道具：D7 后勤·气闸（货架 / 圆形气闸门 / EVA 服架）｜安保室（CRT 监控墙 / 封锁闸台）
   FEAT-004 C4：货物标签（文字图集）、气闸转轮 + 警示条、2 套 EVA 服（躯干 / 头盔 / 背包）；
   监控墙 4×2 CRT（crtMaterial 滚动画面）加机壳，封锁闸控制台红色拉杆 + 黄黑立柱。
   BLAST_HATCH 本体在 ElevatorShaft 中，不在此处改动。家具位置全部取 FURNITURE（furn()）。
   ============================================================ */
import { PALETTE, furn, furnCenter } from '../../../ship.config';
import { CARGO_TAGS, Hazard, Label } from '../decor';
import { B, Cy, Sp } from '../primitives';
import { Screen } from '../Screen';

const STEEL = '#3d4656';
/** 箱子配色（位置与尺寸见 FURNITURE.logistics 的 crate_1..6） */
const CRATE_COLORS = ['#7a6a3a', '#5a6a7a', '#6a4a3a', '#7a6a3a', '#5a6a7a', '#3a5a4a'];

/** 气闸门中心（外侧墙，相对 D7 地板）与半径 */
const AIRLOCK = { x: -7.32, y: 1.45, z: -0.6, r: 1.05 };

/** EVA 服：躯干 / 头盔（琥珀面罩）/ 背包 / 双腿，背包朝外侧墙（−x） */
function EvaSuit({ y, z }: { y: number; z: number }) {
  return (
    <group position={[0, y, z]}>
      <Cy p={[0, 0.85, 0]} rad={0.24} h={0.6} c="#d8d8d0" rough={0.8} metal={0.1} />
      <B p={[0, 1.05, 0]} s={[0.62, 0.14, 0.26]} c="#d8d8d0" rough={0.8} metal={0.1} />
      {[-0.1, 0.1].map((dz) => (
        <Cy key={dz} p={[0.0, 0.3, dz * 1.4]} rad={0.09} h={0.6} c="#c8c8c0" rough={0.8} metal={0.1} />
      ))}
      {[-1, 1].map((s) => (
        <Cy key={s} p={[0, 0.78, s * 0.33]} rad={0.07} h={0.5} c="#c8c8c0" rough={0.8} metal={0.1} r={[s * 0.15, 0, 0]} />
      ))}
      <B p={[-0.24, 0.9, 0]} s={[0.2, 0.55, 0.4]} c="#8a8f98" metal={0.6} rough={0.5} />
      <B p={[0.25, 0.9, 0]} s={[0.04, 0.16, 0.2]} c="#111" e={PALETTE.oathRed} ei={1.2} />
      <Sp p={[0, 1.36, 0]} rad={0.21} c="#e8e8e0" />
      <B p={[0.15, 1.36, 0]} s={[0.1, 0.18, 0.26]} c="#111" e={PALETTE.amber} ei={0.6} />
    </group>
  );
}

export function LogisticsProps() {
  const shelf = furn('logistics', 'shelf');
  const eva = furn('logistics', 'eva_rack');
  const term = furn('logistics', 'terminal');
  const [sx, , sz] = shelf.pos;
  const half = shelf.size[0] / 2;
  return (
    <group>
      {/* 货架 */}
      <B p={[sx, 0.85, sz]} s={[shelf.size[0], 0.06, shelf.size[2]]} c={STEEL} metal={0.7} rough={0.4} />
      <B p={[sx, 1.7, sz]} s={[shelf.size[0], 0.06, shelf.size[2]]} c={STEEL} metal={0.7} rough={0.4} />
      {[sx - half + 0.05, sx + half - 0.05].map((x) => (
        <B key={x} p={[x, shelf.size[1] / 2, sz]} s={[0.08, shelf.size[1], shelf.size[2]]} c={STEEL} metal={0.7} rough={0.4} />
      ))}
      {/* 货箱 + 正面货签（图集文字）+ 加强角条 */}
      {CRATE_COLORS.map((c, i) => {
        const f = furn('logistics', `crate_${i + 1}`);
        const [cx, cy, cz] = furnCenter(f);
        const fz = cz + f.size[2] / 2;
        return (
          <group key={f.id}>
            <B p={[cx, cy, cz]} s={f.size} c={c} rough={0.8} metal={0.2} />
            {[-1, 1].map((s) => (
              <B key={s} p={[cx + s * (f.size[0] / 2 - 0.03), cy, fz + 0.005]} s={[0.05, f.size[1], 0.02]} c="#2a2f38" metal={0.8} rough={0.3} />
            ))}
            <B p={[cx, cy, fz + 0.006]} s={[0.34, 0.16, 0.01]} c="#e8e4d8" rough={0.8} metal={0} />
            <Label label={CARGO_TAGS[i]} h={0.11} p={[cx, cy, fz + 0.013]} />
          </group>
        );
      })}
      {/* 圆形气闸门（外侧墙）：外圈 + 门板 + 转轮（轮缘 + 4 辐 + 轮毂）+ 舷窗 + 黄黑警示框 */}
      <group position={[AIRLOCK.x, AIRLOCK.y, AIRLOCK.z]} rotation={[0, Math.PI / 2, 0]}>
        <mesh>
          <torusGeometry args={[AIRLOCK.r, 0.16, 8, 24]} />
          <meshStandardMaterial color="#6b7280" metalness={0.8} roughness={0.3} />
        </mesh>
        <mesh position={[0, 0, -0.04]}>
          <circleGeometry args={[1.0, 24]} />
          <meshStandardMaterial color="#2a313c" metalness={0.6} roughness={0.5} />
        </mesh>
        <mesh position={[0, -0.15, 0.08]}>
          <torusGeometry args={[0.38, 0.04, 6, 20]} />
          <meshStandardMaterial color={PALETTE.oathRed} metalness={0.6} roughness={0.4} />
        </mesh>
        {[0, 1, 2, 3].map((i) => (
          <B key={i} p={[0, -0.15, 0.08]} s={[0.76, 0.04, 0.03]} c={PALETTE.oathRed} r={[0, 0, (i * Math.PI) / 4 + Math.PI / 8]} />
        ))}
        <Cy p={[0, -0.15, 0.06]} rad={0.08} h={0.1} c={STEEL} r={[Math.PI / 2, 0, 0]} metal={0.8} rough={0.3} />
        <mesh position={[0, 0.5, 0.03]}>
          <circleGeometry args={[0.2, 16]} />
          <meshStandardMaterial color="#111" emissive={PALETTE.thrusterBlue} emissiveIntensity={0.8} toneMapped={false} />
        </mesh>
        {/* 警示框（方框四边，贴在门外圈外侧墙面） */}
        <Hazard w={2.7} h={0.16} p={[0, 1.3, -0.015]} />
        <Hazard w={2.7} h={0.16} p={[0, -1.3, -0.015]} />
        <Hazard w={0.16} h={2.44} p={[1.27, 0, -0.015]} />
        <Hazard w={0.16} h={2.44} p={[-1.27, 0, -0.015]} />
      </group>
      <B p={[-7.3, 2.95, -0.6]} s={[0.1, 0.18, 0.5]} c="#111" e={PALETTE.amber} ei={3} />
      <Label label="AIRLOCK" h={0.16} p={[-7.33, 3.18, -0.6]} r={[0, Math.PI / 2, 0]} />
      {/* EVA 服架：底座 + 立柱横梁 + 2 套服装（沿 z 并排） */}
      <group position={[eva.pos[0], 0, eva.pos[2]]}>
        <B p={[0, eva.pos[1] / 2, 0]} s={[eva.size[0], eva.pos[1], eva.size[2]]} c="#2a2f38" metal={0.8} rough={0.3} />
        {[-1, 1].map((s) => (
          <B key={s} p={[-0.25, eva.pos[1] + 0.85, s * (eva.size[2] / 2 - 0.04)]} s={[0.06, 1.7, 0.06]} c={STEEL} metal={0.8} rough={0.3} />
        ))}
        <B p={[-0.25, eva.pos[1] + 1.68, 0]} s={[0.06, 0.06, eva.size[2]]} c={STEEL} metal={0.8} rough={0.3} />
        {[-0.32, 0.32].map((z) => (
          <EvaSuit key={z} y={eva.pos[1]} z={z} />
        ))}
        <Label label="EVA" h={0.14} p={[-0.25, eva.pos[1] + 1.82, 0]} r={[0, Math.PI / 2, 0]} />
      </group>
      {/* 后勤终端 */}
      <B p={furnCenter(term)} s={term.size} c={STEEL} />
      <Screen p={[term.pos[0], 1.0, term.pos[2] + 0.26]} size={[0.45, 0.35]} color={PALETTE.amber} frame={false} />
      <B p={[term.pos[0], 0.72, term.pos[2] + 0.32]} s={[0.5, 0.04, 0.16]} c="#1b2029" metal={0.8} rough={0.3} />
    </group>
  );
}

export function SecurityProps() {
  const grid: [number, number][] = [];
  for (let c = 0; c < 4; c++) for (let r = 0; r < 2; r++) grid.push([c, r]);
  const con = furn('security', 'console');
  const post = furn('security', 'gate_post');
  return (
    <group>
      {/* CRT 监控墙 4×2：背板 + 每台机壳 + 滚动画面（crtMaterial） */}
      <B p={[4.6, 2.3, -4.38]} s={[4.8, 2.2, 0.1]} c="#14181f" />
      {grid.map(([c, r]) => {
        const x = 2.95 + c * 1.1;
        const y = 1.75 + r * 1.05;
        return (
          <group key={`${c}${r}`}>
            <B p={[x, y, -4.25]} s={[1.06, 0.94, 0.12]} c="#2a2f38" metal={0.6} rough={0.5} />
            <Screen p={[x, y, -4.18]} size={[0.95, 0.8]} color={(c + r) % 3 === 0 ? PALETTE.amber : PALETTE.crtGreen} intensity={1.3} />
            <B p={[x + 0.4, y - 0.44, -4.19]} s={[0.05, 0.03, 0.02]} c="#111" e={PALETTE.oathRed} ei={2} />
          </group>
        );
      })}
      {/* 封锁闸台：控制台 + 倾斜面板 + 红色拉杆（底座 + 杆 + 球柄）+ 黄黑护框 */}
      <group position={con.pos}>
        <B p={[0, con.size[1] / 2, 0]} s={con.size} c={STEEL} />
        <Screen p={[0, 1.15, -0.1]} size={[1.5, 0.45]} r={[-0.5, 0, 0]} frame={false} />
        <B p={[0.7, 0.93, 0.2]} s={[0.24, 0.06, 0.24]} c="#1b2029" metal={0.8} rough={0.3} />
        <B p={[0.7, 1.12, 0.2]} s={[0.06, 0.36, 0.06]} c={PALETTE.oathRed} e={PALETTE.oathRed} ei={1.2} r={[-0.25, 0, 0]} />
        <Sp p={[0.7, 1.3, 0.24]} rad={0.06} c={PALETTE.oathRed} e={PALETTE.oathRed} ei={1.2} />
        <Hazard w={0.32} h={0.32} p={[0.7, 0.905, 0.2]} r={[-Math.PI / 2, 0, 0]} />
        {[0.3, 0.42, 0.54].map((x) => (
          <Cy key={x} p={[x - 0.9, 0.95, 0.25]} rad={0.035} h={0.04} c="#111" e={x > 0.5 ? PALETTE.oathRed : PALETTE.amber} ei={2} />
        ))}
      </group>
      {/* 闸门控制柱（黄黑条纹，6 段 × 0.2） */}
      <group position={post.pos}>
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <B key={i} p={[0, 0.1 + i * 0.2, 0]} s={[post.size[0], 0.2, post.size[2]]} c={i % 2 ? '#111' : PALETTE.hazardYellow} />
        ))}
        <B p={[0, post.size[1] + 0.1, 0]} s={[0.4, 0.12, 0.4]} c="#111" e={PALETTE.oathRed} ei={3} />
      </group>
    </group>
  );
}
