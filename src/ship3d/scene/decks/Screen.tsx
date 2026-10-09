/* 终端屏：CRT 绿 / 琥珀 / 全息青。共享 crtMaterial（扫描线 + 世界坐标相位微闪 + 滚动文字行），
   由 FX_UNIFORMS.uTime 驱动，无逐屏 useFrame，可被 StaticBatch 合批 */
import { FX } from '../../fx.config';
import { PALETTE, type Vec3 } from '../../ship.config';
import { crtMaterial } from '../fx/materials';
import { UNIT_BOX, mat } from './primitives';

export function Screen({
  p,
  size,
  color = PALETTE.crtGreen,
  r,
  intensity = FX.screen.base,
  frame = true,
}: {
  p: Vec3;
  size: [number, number];
  color?: string;
  r?: Vec3;
  intensity?: number;
  frame?: boolean;
}) {
  return (
    <group position={p} rotation={r}>
      {frame && <mesh geometry={UNIT_BOX} position={[0, 0, -0.03]} scale={[size[0] + 0.14, size[1] + 0.14, 0.05]} material={mat('#1b2029', undefined, 1, 0.7, 0.4)} />}
      <mesh material={crtMaterial(color, intensity)}>
        <planeGeometry args={size} />
      </mesh>
    </group>
  );
}
