/* ============================================================
   守备区道具（舱内局部坐标），迁移自 P2 GuardProps + 新做武器库：
   - security：4×2 CRT 监控墙、封锁闸台（红拉杆）+ 黄黑闸门控制柱、脱离闸红色拉杆、
     天花 x ≈ 19.3 已封死的对接口（圆舱盖 + 4 根封焊横杆）、火种库封锁控制台（SEALED）
   - armory：2 排武器架（程序化步枪轮廓）、编号抽屉弹药柜、黄黑地贴（门两侧双锁灯在 Doors）
   - logistics：货架 + 货签箱、左舷气闸圆门（x 13 → 15.5，贴后墙）、EVA 服架、后勤终端
   ============================================================ */
import { PALETTE, type Vec3 } from '../../../ship.config';
import { CARGO_TAGS, Hazard, Label } from '../../decks/decor';
import { B, Cy, Sp } from '../../decks/primitives';
import { Screen } from '../../decks/Screen';
import { backLocal, furnLocal, roomFrame } from '../layout';
import { Detail, STEEL, Struct } from './common';
import { Crt } from './parts';

/* ---------------- 安保室 ---------------- */

export function SecurityProps() {
  const con = furnLocal('briefing', 'console');
  const post = furnLocal('briefing', 'gate_post');
  const f = roomFrame('briefing');
  const hatchX = 19.3 - f.o[0];
  const hatchY = f.h - 0.06;
  const hatchZ = 0.8;
  const grid: [number, number][] = [];
  for (let c = 0; c < 4; c++) for (let r = 0; r < 2; r++) grid.push([c, r]);
  return (
    <group>
      <Struct>
        {/* 监控墙：每台 CRT 贴后墙（A 层后墙向上收进，按行取墙面） */}
        {grid.map(([c, r]) => {
          const x = -1.2 + c * 0.8;
          const y = 1.0 + r * 0.72;
          const z = backLocal('briefing', [x - 0.38, x + 0.38], [y - 0.32, y + 0.32]) + 0.13;
          return <Crt key={`${c}${r}`} p={[x, y, z]} size={[0.62, 0.5]} color={(c + r) % 3 === 0 ? PALETTE.amber : PALETTE.crtGreen} intensity={1.3} />;
        })}
        <group position={con.pos}>
          <B p={[0, con.size[1] / 2, 0]} s={con.size} c={STEEL} />
          <Screen p={[0, 1.1, -0.1]} size={[1.4, 0.4]} r={[-0.5, 0, 0]} frame={false} />
        </group>
        <group position={post.pos}>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <B key={i} p={[0, 0.1 + i * 0.2, 0]} s={[post.size[0], 0.2, post.size[2]]} c={i % 2 ? '#111' : PALETTE.hazardYellow} />
          ))}
          <B p={[0, post.size[1] + 0.06, 0]} s={[0.36, 0.12, 0.36]} c="#111" e={PALETTE.oathRed} ei={3} />
        </group>
        {/* 天花封死的对接口：圆舱盖 + 4 根封焊横杆 */}
        <group position={[hatchX, hatchY, hatchZ]}>
          <Cy p={[0, 0, 0]} rad={0.75} h={0.1} c="#2a313c" metal={0.7} rough={0.4} />
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.78, 0.07, 6, 24]} />
            <meshStandardMaterial color="#6b7280" metalness={0.8} roughness={0.3} />
          </mesh>
          {[-0.45, -0.15, 0.15, 0.45].map((x) => (
            <B key={x} p={[x, -0.09, 0]} s={[0.1, 0.08, 1.7]} c={PALETTE.oathRed} e={PALETTE.oathRed} ei={0.3} metal={0.5} rough={0.5} />
          ))}
        </group>
        {/* 脱离闸红色拉杆（船首侧隔墙）+ 火种库封锁控制台（船尾侧隔墙） */}
        <group position={[f.x[1] - 0.12, 1.3, 1.0]} rotation={[0, -Math.PI / 2, 0]}>
          <B p={[0, 0, 0]} s={[0.4, 0.6, 0.08]} c="#1b2029" metal={0.8} rough={0.3} />
          <B p={[0, -0.05, 0.16]} s={[0.06, 0.4, 0.06]} c={PALETTE.oathRed} e={PALETTE.oathRed} ei={1.2} r={[0.5, 0, 0]} />
          <Sp p={[0, 0.14, 0.27]} rad={0.07} c={PALETTE.oathRed} e={PALETTE.oathRed} ei={1.2} />
        </group>
        <group position={[f.x[0] + 0.3, 0, 0.5]} rotation={[0, Math.PI / 2, 0]}>
          <B p={[0, 0.5, 0]} s={[0.9, 1.0, 0.36]} c={STEEL} />
          <Crt p={[0, 1.35, 0]} size={[0.6, 0.4]} color={PALETTE.oathRed} />
        </group>
      </Struct>
      <Detail>
        <group position={con.pos}>
          <B p={[0.7, 0.93, 0.2]} s={[0.24, 0.06, 0.24]} c="#1b2029" metal={0.8} rough={0.3} />
          <B p={[0.7, 1.12, 0.2]} s={[0.06, 0.36, 0.06]} c={PALETTE.oathRed} e={PALETTE.oathRed} ei={1.2} r={[-0.25, 0, 0]} />
          <Sp p={[0.7, 1.3, 0.24]} rad={0.06} c={PALETTE.oathRed} e={PALETTE.oathRed} ei={1.2} />
          <Hazard w={0.32} h={0.32} p={[0.7, 0.905, 0.2]} r={[-Math.PI / 2, 0, 0]} />
          {[-0.6, -0.48, -0.36].map((x, i) => (
            <Cy key={x} p={[x, 0.93, 0.25]} rad={0.035} h={0.04} c="#111" e={i === 2 ? PALETTE.oathRed : PALETTE.amber} ei={2} />
          ))}
        </group>
        <Label label="DOCK" h={0.09} p={[hatchX, hatchY - 0.06, hatchZ + 0.95]} r={[Math.PI / 2, 0, 0]} />
        <group position={[f.x[0] + 0.3, 0, 0.5]} rotation={[0, Math.PI / 2, 0]}>
          <Label label="SEALED" h={0.1} p={[0, 1.02, 0.19]} />
          <Label label="火种库" h={0.1} p={[0, 0.86, 0.19]} />
        </group>
      </Detail>
    </group>
  );
}

/* ---------------- 武器库 ---------------- */

/** 程序化步枪轮廓：枪托 + 机匣 + 枪管 + 弹匣（竖挂，朝 +z） */
function Rifle({ p, rotY = 0 }: { p: Vec3; rotY?: number }) {
  return (
    <group position={p} rotation={[0, rotY, 0]}>
      <B p={[0, -0.42, 0]} s={[0.09, 0.26, 0.05]} c="#2a2a2a" metal={0.4} rough={0.6} />
      <B p={[0, -0.05, 0]} s={[0.07, 0.5, 0.06]} c="#3a3f45" metal={0.7} rough={0.4} />
      <B p={[0, 0.45, 0]} s={[0.025, 0.5, 0.025]} c="#1b1d20" metal={0.8} rough={0.3} />
      <B p={[0.05, -0.02, 0]} s={[0.05, 0.16, 0.04]} c="#2a2a2a" metal={0.4} rough={0.6} />
    </group>
  );
}

export function ArmoryProps() {
  const rack = furnLocal('briefing', 'rack_a');
  const ammo = furnLocal('briefing', 'ammo_locker');
  const f = roomFrame('briefing');
  const sideX = f.x[0] + 0.2;
  return (
    <group>
      <Struct>
        {/* 第 1 排：后墙武器架 */}
        <group position={rack.pos}>
          <B p={[0, rack.size[1] / 2, -0.2]} s={[rack.size[0], rack.size[1], 0.12]} c="#22262c" metal={0.6} rough={0.5} />
          {[0.35, 1.0, 1.75].map((y) => (
            <B key={y} p={[0, y, 0]} s={[rack.size[0], 0.05, 0.3]} c={STEEL} metal={0.8} rough={0.3} />
          ))}
        </group>
        {/* 第 2 排：船尾侧隔墙上的立式枪架（朝 +x） */}
        <group position={[sideX, 0, -0.3]}>
          <B p={[0, 0.95, 0]} s={[0.12, 1.9, 1.7]} c="#22262c" metal={0.6} rough={0.5} />
          <B p={[0.12, 0.3, 0]} s={[0.15, 0.05, 1.7]} c={STEEL} metal={0.8} rough={0.3} />
        </group>
        {/* 弹药柜 */}
        <group position={ammo.pos}>
          <B p={[0, ammo.size[1] / 2, 0]} s={ammo.size} c="#3a4234" metal={0.6} rough={0.5} />
        </group>
      </Struct>
      <Detail>
        <group position={rack.pos}>
          {Array.from({ length: 6 }, (_, i) => (
            <Rifle key={i} p={[-0.8 + i * 0.32, 1.1, -0.1]} />
          ))}
          <Label label="R-01" h={0.08} p={[0, 1.83, 0.16]} />
        </group>
        <group position={[sideX + 0.1, 0, -0.3]}>
          {Array.from({ length: 4 }, (_, i) => (
            <Rifle key={i} p={[0, 0.95, -0.6 + i * 0.4]} rotY={Math.PI / 2} />
          ))}
          <Label label="R-02" h={0.08} p={[0.03, 1.75, 0]} r={[0, Math.PI / 2, 0]} />
        </group>
        <group position={ammo.pos} rotation={[0, -Math.PI / 2, 0]}>
          {[0.2, 0.5, 0.8, 1.05].map((y) => (
            <group key={y}>
              <B p={[0, y, ammo.size[0] / 2 + 0.01]} s={[ammo.size[2] - 0.08, 0.22, 0.02]} c="#4a5240" metal={0.6} rough={0.5} />
              <B p={[0, y, ammo.size[0] / 2 + 0.03]} s={[0.2, 0.03, 0.03]} c="#c9cdd3" metal={0.8} rough={0.3} />
            </group>
          ))}
          <Label label="AMMO" h={0.08} p={[0, ammo.size[1] + 0.06, ammo.size[0] / 2 + 0.03]} />
        </group>
        {/* 黄黑地贴：武器架前 */}
        <Hazard w={rack.size[0]} h={0.16} p={[rack.pos[0], 0.012, rack.pos[2] + 0.55]} r={[-Math.PI / 2, 0, 0]} />
        <Hazard w={1.7} h={0.16} p={[sideX + 0.5, 0.012, -0.3]} r={[-Math.PI / 2, 0, Math.PI / 2]} />
      </Detail>
    </group>
  );
}

/* ---------------- 后勤库 · 气闸 ---------------- */

const CRATE_COLORS = ['#7a6a3a', '#5a6a7a', '#6a4a3a', '#7a6a3a', '#5a6a7a', '#3a5a4a'];

function EvaSuit({ z }: { z: number }) {
  return (
    <group position={[0, 0, z]}>
      <Cy p={[0, 0.85, 0]} rad={0.22} h={0.6} c="#d8d8d0" rough={0.8} metal={0.1} />
      <B p={[0, 1.05, 0]} s={[0.56, 0.14, 0.24]} c="#d8d8d0" rough={0.8} metal={0.1} />
      <Cy p={[0, 0.3, 0]} rad={0.12} h={0.6} c="#c8c8c0" rough={0.8} metal={0.1} />
      <B p={[-0.22, 0.9, 0]} s={[0.18, 0.5, 0.36]} c="#8a8f98" metal={0.6} rough={0.5} />
      <Sp p={[0, 1.34, 0]} rad={0.19} c="#e8e8e0" />
      <B p={[0.14, 1.34, 0]} s={[0.1, 0.16, 0.24]} c="#111" e={PALETTE.amber} ei={0.6} />
    </group>
  );
}

export function LogisticsProps() {
  const shelf = furnLocal('logistics', 'shelf');
  const eva = furnLocal('logistics', 'eva_rack');
  const term = furnLocal('logistics', 'terminal');
  const wallZ = backLocal('logistics', [-1.3, 1.3], [0.2, 2.6]);
  const AL = { y: 1.35, r: 1.0 };
  return (
    <group>
      <Struct>
        <group position={shelf.pos}>
          {[0.85, 1.7].map((y) => (
            <B key={y} p={[0, y, 0]} s={[shelf.size[0], 0.06, shelf.size[2]]} c={STEEL} metal={0.7} rough={0.4} />
          ))}
          {[-1, 1].map((s) => (
            <B key={s} p={[s * (shelf.size[0] / 2 - 0.05), shelf.size[1] / 2, 0]} s={[0.08, shelf.size[1], shelf.size[2]]} c={STEEL} metal={0.7} rough={0.4} />
          ))}
          {CRATE_COLORS.map((c, i) => (
            <B key={i} p={[-0.55 + (i % 3) * 0.55, (i < 3 ? 0.88 : 1.73) + 0.2, 0]} s={[0.48, 0.38, 0.6]} c={c} rough={0.8} metal={0.2} />
          ))}
        </group>
        {/* 左舷气闸圆门（贴后墙） */}
        <group position={[0, AL.y, wallZ + 0.06]}>
          <mesh>
            <torusGeometry args={[AL.r, 0.15, 8, 24]} />
            <meshStandardMaterial color="#6b7280" metalness={0.8} roughness={0.3} />
          </mesh>
          <mesh position={[0, 0, -0.03]}>
            <circleGeometry args={[AL.r - 0.04, 24]} />
            <meshStandardMaterial color="#2a313c" metalness={0.6} roughness={0.5} />
          </mesh>
          <mesh position={[0, 0.45, 0.02]}>
            <circleGeometry args={[0.18, 16]} />
            <meshStandardMaterial color="#111" emissive={PALETTE.thrusterBlue} emissiveIntensity={0.8} toneMapped={false} />
          </mesh>
        </group>
        <B p={[0, AL.y + AL.r + 0.3, wallZ + 0.05]} s={[0.5, 0.18, 0.1]} c="#111" e={PALETTE.amber} ei={3} />
        <group position={[eva.pos[0], 0, eva.pos[2]]}>
          <B p={[0, 0.06, 0]} s={[eva.size[0], 0.12, eva.size[2]]} c="#2a2f38" metal={0.8} rough={0.3} />
          {[-1, 1].map((s) => (
            <B key={s} p={[-0.22, 0.9, s * (eva.size[2] / 2 - 0.04)]} s={[0.06, 1.7, 0.06]} c={STEEL} metal={0.8} rough={0.3} />
          ))}
          <B p={[-0.22, 1.72, 0]} s={[0.06, 0.06, eva.size[2]]} c={STEEL} metal={0.8} rough={0.3} />
          {[-0.32, 0.32].map((z) => (
            <EvaSuit key={z} z={z} />
          ))}
        </group>
        <B p={[term.pos[0], term.size[1] / 2, term.pos[2]]} s={term.size} c={STEEL} />
        <Screen p={[term.pos[0], 1.0, term.pos[2] + 0.26]} size={[0.42, 0.32]} color={PALETTE.amber} frame={false} />
      </Struct>
      <Detail>
        <group position={shelf.pos}>
          {CARGO_TAGS.map((t, i) => (
            <group key={t}>
              <B p={[-0.55 + (i % 3) * 0.55, (i < 3 ? 0.88 : 1.73) + 0.2, 0.305]} s={[0.3, 0.14, 0.01]} c="#e8e4d8" rough={0.8} metal={0} />
              <Label label={t} h={0.1} p={[-0.55 + (i % 3) * 0.55, (i < 3 ? 0.88 : 1.73) + 0.2, 0.313]} />
            </group>
          ))}
        </group>
        <group position={[0, AL.y, wallZ + 0.06]}>
          <mesh position={[0, -0.15, 0.08]}>
            <torusGeometry args={[0.36, 0.04, 6, 20]} />
            <meshStandardMaterial color={PALETTE.oathRed} metalness={0.6} roughness={0.4} />
          </mesh>
          {[0, 1, 2, 3].map((i) => (
            <B key={i} p={[0, -0.15, 0.08]} s={[0.72, 0.04, 0.03]} c={PALETTE.oathRed} r={[0, 0, (i * Math.PI) / 4 + Math.PI / 8]} />
          ))}
          <Hazard w={2.6} h={0.14} p={[0, AL.r + 0.12, -0.02]} />
          <Hazard w={2.6} h={0.14} p={[0, -AL.r - 0.12, -0.02]} />
        </group>
        <Label label="AIRLOCK" h={0.14} p={[0, AL.y + AL.r + 0.48, wallZ + 0.04]} />
        <Label label="EVA" h={0.12} p={[eva.pos[0] - 0.18, 1.85, eva.pos[2]]} r={[0, Math.PI / 2, 0]} />
        <B p={[term.pos[0], 0.72, term.pos[2] + 0.32]} s={[0.46, 0.04, 0.16]} c="#1b2029" metal={0.8} rough={0.3} />
      </Detail>
    </group>
  );
}
