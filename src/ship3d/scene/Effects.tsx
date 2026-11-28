/* ============================================================
   后期：Bloom 泛光（拾取 toneMapped=false 的自发光）→「薪」监控滤镜（B7：扫描线 / 噪点 / 偶发故障）
   → 暗角 → 色调映射。postprocessing 会把 Bloom 之后的效果合并进同一个 EffectPass，不额外加 draw call。
   FX.monitor.enabled=false 时只保留 Bloom + Vignette + ToneMapping。
   GlitchMode / BlendFunction 直接 import 自 'postprocessing'，它是传递依赖，未写入 package.json：
   锁定前提 = @react-three/postprocessing@2.19.1 的 dependencies 声明 postprocessing ^6.32.1，
   package-lock.json 锁到 6.39.5 并 hoist 到顶层 node_modules/postprocessing，所以这里能解析。
   若重建 lockfile、升级 @react-three/postprocessing 或改用不 hoist 的包管理器（pnpm 严格模式等），
   须先在 package.json 按 lockfile 版本精确声明 "postprocessing": "6.39.5"（需用户确认后再加）。
   ============================================================ */
import { Bloom, EffectComposer, Glitch, Noise, Scanline, ToneMapping, Vignette } from '@react-three/postprocessing';
import { BlendFunction, GlitchMode } from 'postprocessing';
import { useMemo } from 'react';
import * as THREE from 'three';
import { FX } from '../fx.config';

export interface EffectsProps {
  /** 缺省 = R3F 默认场景；竖屏监控墙传合成场景（3 路 FBO 四边形），滤镜链在整面墙上只跑一次 */
  scene?: THREE.Scene;
  /** 缺省 = R3F 默认相机；监控墙传合成场景的正交相机 */
  camera?: THREE.Camera;
  /** 缺省 1；监控墙为 2（各路 FBO 在 priority 1 先渲染） */
  renderPriority?: number;
  monitorFilter?: boolean;
  /** MSAA 采样数；缺省 FX.msaa（主视图）。监控墙合成场景只有几张贴图四边形，传 0 */
  multisampling?: number;
}

export function Effects({
  scene,
  camera,
  renderPriority = 1,
  monitorFilter = true,
  multisampling = FX.msaa,
}: EffectsProps = {}) {
  const b = FX.bloom;
  const m = FX.monitor;
  const glitch = useMemo(
    () => ({
      delay: new THREE.Vector2(...m.glitch.delay),
      duration: new THREE.Vector2(...m.glitch.duration),
      strength: new THREE.Vector2(...m.glitch.strength),
    }),
    [m],
  );

  const chain = [<Bloom key="bloom" mipmapBlur intensity={b.intensity} luminanceThreshold={b.threshold} luminanceSmoothing={b.smoothing} radius={b.radius} />];
  if (m.enabled && monitorFilter) {
    chain.push(
      <Scanline key="scan" density={m.scanlineDensity} opacity={m.scanlineOpacity} blendFunction={BlendFunction.OVERLAY} />,
      <Noise key="noise" premultiply opacity={m.noiseOpacity} />,
      <Glitch key="glitch" delay={glitch.delay} duration={glitch.duration} strength={glitch.strength} mode={GlitchMode.SPORADIC} ratio={0.85} columns={0} />,
    );
  }
  chain.push(<Vignette key="vignette" offset={FX.vignette.offset} darkness={FX.vignette.darkness} />, <ToneMapping key="tm" />);

  return (
    <EffectComposer multisampling={multisampling} scene={scene} camera={camera} renderPriority={renderPriority}>
      {chain}
    </EffectComposer>
  );
}
