/* 舱内道具小部件：指针仪表、阀门手轮、CRT 机壳屏、拨杆排、挂墙背板（全部局部坐标，朝 +z） */
import type { Vec3 } from '../../../ship.config';
import { B, Cy, mat } from '../../decks/primitives';
import { Screen } from '../../decks/Screen';
import { CHROME, STEEL } from './common';
import { gaugeGeometry, gaugeMaterial } from './shaders';

/** 指针仪表：圆盘 + 金属表圈；k 为全船唯一序号（决定相位） */
export function Gauge({ k, r, p, rot }: { k: number; r: number; p: Vec3; rot?: Vec3 }) {
  return (
    <group position={p} rotation={rot}>
      <mesh geometry={gaugeGeometry(k, r)} material={gaugeMaterial()} />
      <mesh position={[0, 0, -0.005]} material={mat('#5a6578', undefined, 1, 0.8, 0.3)}>
        <torusGeometry args={[r, 0.018, 6, 24]} />
      </mesh>
    </group>
  );
}

/** 阀门手轮（朝 +z） */
export function HandWheel({ r, c, p, rot }: { r: number; c: string; p: Vec3; rot?: Vec3 }) {
  return (
    <group position={p} rotation={rot}>
      <mesh material={mat(c, undefined, 1, 0.6, 0.4)}>
        <torusGeometry args={[r, 0.04, 6, 16]} />
      </mesh>
      {[0, 1].map((i) => (
        <B key={i} p={[0, 0, 0]} s={[r * 2, 0.035, 0.03]} c={c} metal={0.6} rough={0.4} r={[0, 0, (i * Math.PI) / 2 + Math.PI / 4]} />
      ))}
      <Cy p={[0, 0, -0.05]} rad={0.08} h={0.16} c={STEEL} r={[Math.PI / 2, 0, 0]} />
    </group>
  );
}

/** 圆凳（P4 补给 seat 锚点）：p = 底面中心；座面高 h、直径 w（FURNITURE 的 seatH / size） */
export function Stool({ p, h, w }: { p: Vec3; h: number; w: number }) {
  return (
    <group position={p}>
      <Cy p={[0, (h - 0.05) / 2, 0]} rad={0.04} h={h - 0.05} c={STEEL} metal={0.8} rough={0.3} />
      <Cy p={[0, 0.015, 0]} rad={w * 0.4} h={0.03} c={STEEL} metal={0.8} rough={0.3} />
      <Cy p={[0, h - 0.03, 0]} rad={w / 2} h={0.06} c="#4a4038" metal={0.2} rough={0.8} />
    </group>
  );
}

/** CRT 机壳 + 屏（朝 +z） */
export function Crt({ p, size, color, rot, intensity }: { p: Vec3; size: [number, number]; color?: string; rot?: Vec3; intensity?: number }) {
  return (
    <group position={p} rotation={rot}>
      <B p={[0, 0, -0.06]} s={[size[0] + 0.16, size[1] + 0.16, 0.12]} c="#2a2f38" metal={0.6} rough={0.5} />
      <B p={[0, -0.02, -0.2]} s={[size[0] * 0.7, size[1] * 0.7, 0.16]} c="#2a2f38" metal={0.6} rough={0.5} />
      <Screen p={[0, 0, 0.004]} size={size} color={color} intensity={intensity} frame={false} />
    </group>
  );
}

/** 拨杆排：n 根拨杆交替上下（台面局部，沿 x 居中） */
export function Toggles({ p, n, step = 0.2, lamp }: { p: Vec3; n: number; step?: number; lamp?: string }) {
  return (
    <group position={p}>
      <B p={[0, 0, 0]} s={[n * step + 0.1, 0.03, 0.14]} c="#1b2029" metal={0.8} rough={0.3} />
      {Array.from({ length: n }, (_, i) => {
        const x = (i - (n - 1) / 2) * step;
        return (
          <group key={i}>
            <B p={[x, 0.07, 0]} s={[0.025, 0.12, 0.025]} c={CHROME} metal={0.8} rough={0.3} r={[i % 2 ? 0.45 : -0.45, 0, 0]} />
            {lamp && <B p={[x, 0.025, -0.06]} s={[0.04, 0.02, 0.025]} c="#111" e={i % 3 ? lamp : '#C8102E'} ei={2} />}
          </group>
        );
      })}
    </group>
  );
}
