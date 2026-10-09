/* ============================================================
   非舱室区（FILLERS，无锚点）：设备间 / 门厅 / 生命维持 / 水循环 / 左舷通道 / 冷藏 / 前部传感器 / 前后起落架舱。
   封闭机械墙 = 区域截面（矩形 ∩ 船壳内轮廓）沿 x 放样的闭合壳（双面暗钢），朝内侧舱室一面
   （z ≤ signMaxZ 的竖直面）加外露管线与底部警示条；前部传感器区只做内衬（起落架舱在其中可见）。
   ============================================================ */
import { useMemo } from 'react';
import * as THREE from 'three';
import { FILLERS, INTERIOR, PALETTE, type FillerDef, type Range } from '../../ship.config';
import { Hazard } from '../decks/decor';
import { B, Cy } from '../decks/primitives';
import { shellGeometry } from './geometry';
import type { ShellSpec } from './layout';
import { Detail, PIPE_A, PIPE_B, Struct } from './props/common';

const MECH = new THREE.MeshStandardMaterial({ color: '#23272e', metalness: 0.6, roughness: 0.55, side: THREE.DoubleSide });
const BAY = new THREE.MeshStandardMaterial({ color: '#2e2a24', metalness: 0.6, roughness: 0.5, side: THREE.DoubleSide });

function specs(f: FillerDef): ShellSpec[] {
  const zs: Range[] = f.mirror ? [f.z, [-f.z[1], -f.z[0]]] : [f.z];
  return zs.map((z) => ({ x: f.x, z, y: f.y, hull: true }));
}

function FillerBlock({ f }: { f: FillerDef }) {
  const parts = useMemo(() => specs(f).map((s) => ({ s, g: shellGeometry(s, f.id === 'nose_sensors') })), [f]);
  const faceZ = f.z[1];
  const inner = !f.mirror && faceZ <= INTERIOR.signMaxZ;
  const w = f.x[1] - f.x[0];
  const cx = (f.x[0] + f.x[1]) / 2;
  const h = f.y[1] - f.y[0];
  const nPipes = Math.max(1, Math.floor(w / 1.6));
  return (
    <group>
      <Struct>
        {parts.map(({ s, g }) => (
          <mesh key={s.z.join()} geometry={g} material={f.id.includes('gear') ? BAY : MECH} />
        ))}
        {inner &&
          Array.from({ length: nPipes }, (_, i) => {
            const x = f.x[0] + (w * (i + 0.5)) / nPipes;
            return <Cy key={i} p={[x, f.y[0] + h / 2, faceZ + 0.08]} rad={0.06} h={h - 0.3} c={i % 2 ? PIPE_B : PIPE_A} metal={0.8} rough={0.35} />;
          })}
        {inner && <Hazard w={w - 0.2} h={0.12} p={[cx, f.y[0] + 0.1, faceZ + 0.005]} />}
      </Struct>
      <Detail>
        {inner && (
          <>
            <Cy p={[cx, f.y[1] - 0.35, faceZ + 0.1]} rad={0.05} h={w - 0.3} c={PIPE_A} r={[0, 0, Math.PI / 2]} metal={0.8} rough={0.35} />
            <B p={[cx, f.y[0] + h * 0.55, faceZ + 0.03]} s={[0.4, 0.3, 0.06]} c="#1b2029" metal={0.8} rough={0.3} />
            <B p={[cx + 0.1, f.y[0] + h * 0.55, faceZ + 0.065]} s={[0.06, 0.06, 0.01]} c="#111" e={PALETTE.amber} ei={2} />
          </>
        )}
      </Detail>
    </group>
  );
}

export function Fillers({ ids }: { ids: string[] }) {
  return (
    <group>
      {FILLERS.filter((f) => ids.includes(f.id) && f.id !== 'ladder').map((f) => (
        <FillerBlock key={f.id} f={f} />
      ))}
    </group>
  );
}
