/* ============================================================
   非舱室区（FILLERS，无锚点）：设备湾 / 门厅 / 生命维持 / 水循环 / 左舷通道 / 冷藏 / 前部传感器 / 前后起落架舱。
   封闭机械区 = 区域截面（矩形 ∩ 船壳内轮廓）沿 x 放样的闭合壳（双面暗钢），朝内侧舱室一面
   （z = signMaxZ 的竖直面）的管线收在壳内，不再探进邻舱；前部传感器区只做内衬（起落架舱在其中可见）。
   水循环 · 储物改用 Blender GLB 道具，仍保留 hull-cut 闭合壳（导出未带外墙）。
   ============================================================ */
import { useMemo } from 'react';
import * as THREE from 'three';
import { FILLERS, INTERIOR, PALETTE, type FillerDef, type Range } from '../../ship.config';
import { Hazard } from '../decks/decor';
import { B, Cy } from '../decks/primitives';
import { shellGeometry } from './geometry';
import type { ShellSpec } from './layout';
import { Detail, Struct } from './props/common';
import { WaterStorageGlb } from '../interior_v2/props/WaterStorageGlb';

const MECH = new THREE.MeshStandardMaterial({ color: '#23272e', metalness: 0.6, roughness: 0.55, side: THREE.DoubleSide });
const BAY = new THREE.MeshStandardMaterial({ color: '#2e2a24', metalness: 0.6, roughness: 0.5, side: THREE.DoubleSide });
const PIPE_GREY = '#5c646c';
const PIPE_DARK = '#4a5158';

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
  // Keep service pipes inside the filler shell so they no longer poke into adjacent cabins.
  const pipeZ = faceZ - 0.12;
  return (
    <group>
      <Struct>
        {parts.map(({ s, g }) => (
          <mesh key={s.z.join()} geometry={g} material={f.id.includes('gear') ? BAY : MECH} />
        ))}
        {inner &&
          Array.from({ length: nPipes }, (_, i) => {
            const x = f.x[0] + (w * (i + 0.5)) / nPipes;
            return <Cy key={i} p={[x, f.y[0] + h / 2, pipeZ]} rad={0.06} h={h - 0.3} c={i % 2 ? PIPE_DARK : PIPE_GREY} metal={0.35} rough={0.55} />;
          })}
        {inner && <Hazard w={w - 0.2} h={0.12} p={[cx, f.y[0] + 0.1, faceZ - 0.08]} />}
      </Struct>
      <Detail>
        {inner && (
          <>
            <Cy p={[cx, f.y[1] - 0.35, pipeZ]} rad={0.05} h={w - 0.3} c={PIPE_GREY} r={[0, 0, Math.PI / 2]} metal={0.35} rough={0.55} />
            <B p={[cx, f.y[0] + h * 0.55, faceZ - 0.08]} s={[0.4, 0.3, 0.06]} c="#1b2029" metal={0.8} rough={0.3} />
            <B p={[cx + 0.1, f.y[0] + h * 0.55, faceZ - 0.05]} s={[0.06, 0.06, 0.01]} c="#111" e={PALETTE.amber} ei={1.2} />
          </>
        )}
      </Detail>
    </group>
  );
}

/** Keep the closed hull-cut shell; drop generic inner pipes / Hazard / Detail boxes that would clash with the GLB. */
function WaterStorageFiller({ f }: { f: FillerDef }) {
  const parts = useMemo(() => specs(f).map((s) => ({ s, g: shellGeometry(s, false) })), [f]);
  const origin: [number, number, number] = [(f.x[0] + f.x[1]) / 2, f.y[0], (f.z[0] + f.z[1]) / 2];
  return (
    <group>
      <Struct>
        {parts.map(({ s, g }) => (
          <mesh key={s.z.join()} geometry={g} material={MECH} />
        ))}
      </Struct>
      <group position={origin}>
        <WaterStorageGlb />
      </group>
    </group>
  );
}

export function Fillers({ ids }: { ids: string[] }) {
  return (
    <group>
      {FILLERS.filter((f) => ids.includes(f.id) && f.id !== 'ladder').map((f) =>
        f.id === 'water_storage' ? <WaterStorageFiller key={f.id} f={f} /> : <FillerBlock key={f.id} f={f} />,
      )}
    </group>
  );
}
