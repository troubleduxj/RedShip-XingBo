/* ============================================================
   共享 FX 时钟：所有常驻动效着色器引用同一组 uniform 对象（不是拷贝），
   由 <FxClock/> 每帧写一次 uTime，避免逐件 useFrame / 逐件材质。
   着色器材质直接把 FX_UNIFORMS.uTime 放进自己的 uniforms 即可。
   ============================================================ */
import { useFrame } from '@react-three/fiber';
import { FX } from '../../fx.config';

export const FX_UNIFORMS = {
  /** 场景时钟（秒），= R3F clock.elapsedTime */
  uTime: { value: 0 },
  /** 引擎功率系数（尾焰 / 散热翼亮度，预留） */
  uPower: { value: FX.engine.power },
};

/** 挂在 ShipScene 里一次即可 */
export function FxClock(): null {
  useFrame(({ clock }) => {
    FX_UNIFORMS.uTime.value = clock.elapsedTime;
    // 引擎功率：目前取配置值，后续接入船况状态时改写 FX.engine.power 即可
    FX_UNIFORMS.uPower.value = FX.engine.power;
  });
  return null;
}
