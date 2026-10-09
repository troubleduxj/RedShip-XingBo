/* 多层视差星空：3 层 drei <Stars>（半径 / 数量 / 角速度各不相同）+ 背景星云球（B6） */
import { Stars } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { FX } from '../fx.config';
import { FRAG_HEAD, FRAG_TAIL, GLSL_NOISE, fxMaterial, uColor } from './fx/glsl';

/**
 * 星云：BackSide 球面上按方向向量采样 fbm，深蓝与暗红紫两团交织，整体按 uTime × drift 缓慢偏移。
 * 亮度很低（intensity），toneMapped=true，不触发 Bloom；depthWrite=false + renderOrder=-1 先画、垫在星点之下。
 */
const NEBULA_FRAG = /* glsl */ `
${FRAG_HEAD}
${GLSL_NOISE}
uniform vec3 uBlue, uPurple;
uniform float uIntensity, uDrift;
varying vec3 vWorld;
void main() {
  #include <logdepthbuf_fragment>
  vec3 d = normalize(vWorld);
  vec3 off = vec3(uTime * uDrift, 0.0, uTime * uDrift * 0.6);
  float a = fbm3(d * 2.2 + off);
  float b = fbm3(d * 3.1 - off * 1.3 + 5.0);
  float mBlue = smoothstep(0.42, 0.85, a);
  float mPurple = smoothstep(0.5, 0.9, b) * (0.6 + 0.4 * a);
  // 细尘丝：高频 fbm 调制
  float dust = 0.65 + 0.35 * fbm3(d * 9.0 + off * 2.0);
  vec3 col = (uBlue * mBlue + uPurple * mPurple) * dust * uIntensity;
  gl_FragColor = vec4(col, 1.0);
  ${FRAG_TAIL}
}
`;

function Nebula() {
  const mat = useMemo(() => {
    const m = fxMaterial({
      name: 'nebula',
      fragmentShader: NEBULA_FRAG,
      uniforms: {
        uBlue: uColor('#1d3a8a'),
        uPurple: uColor('#6a1e4e'),
        uIntensity: { value: FX.nebula.intensity },
        uDrift: { value: FX.nebula.drift },
      },
      side: THREE.BackSide,
      depthWrite: false,
      toneMapped: true,
    });
    return m;
  }, []);
  return (
    <mesh material={mat} renderOrder={-1} frustumCulled={false}>
      <sphereGeometry args={[FX.nebula.radius, 48, 24]} />
    </mesh>
  );
}

export function Starfield() {
  const layers = useRef<(THREE.Group | null)[]>([]);
  useFrame((_, dt) => {
    layers.current.forEach((g, i) => {
      if (g) g.rotation.y += FX.stars[i].speed * dt;
    });
  });
  return (
    <group>
      <Nebula />
      {FX.stars.map((s, i) => (
        <group key={i} ref={(g) => (layers.current[i] = g)}>
          <Stars radius={s.radius} depth={s.depth} count={s.count} factor={s.factor} saturation={0.15} fade speed={0.6} />
        </group>
      ))}
    </group>
  );
}
