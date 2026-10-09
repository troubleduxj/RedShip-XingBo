/* ============================================================
   誓约信标（ANCHOR_beacon，glb 自带灯核 E_Beacon / 烘焙版 EMIT_beacon）：
   - 灯核：E_Beacon emissiveIntensity 按 FX.oathLight period / min / max 呼吸（× 自发光增益）
   - 光晕（P2 OathBeacon 迁移）：billboard 平面，径向渐变、加法混合，按 haloScale 随呼吸缩放
   - 光锥（P2 OathBeacon 迁移）：开口圆锥（顶点朝上，长 coneLength），沿长度衰减 × fresnel × 呼吸 × coneOpacity
   JS 的呼吸公式与 GLSL_BREATH 一致（0.5 − 0.5·cos(2πt/period)），两者共用场景时钟。
   ============================================================ */
import { useFrame } from '@react-three/fiber';
import { useMemo } from 'react';
import * as THREE from 'three';
import { FX } from '../../fx.config';
import { LAYERS, PALETTE } from '../../ship.config';
import { FRAG_HEAD, FRAG_TAIL, GLSL_BREATH, fxMaterial, uColor } from '../fx/glsl';
import { fxOverrides } from './fxOverrides';
import { glbMaterialName } from './glbProcess';
import { useGlb } from './ShipModel';

/** 光晕：模型原点处的 billboard，position.xy 为视空间偏移 */
const HALO_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
${GLSL_BREATH}
uniform float uTime;
uniform float uPeriod;
uniform vec2 uScale;
varying vec2 vUv;
void main() {
  vUv = uv;
  float s = mix(uScale.x, uScale.y, breath(uTime, uPeriod));
  vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  mv.xy += position.xy * s;
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
}
`;

const HALO_FRAG = /* glsl */ `
${FRAG_HEAD}
${GLSL_BREATH}
uniform vec3 uColor;
uniform float uPeriod;
varying vec2 vUv;
void main() {
  #include <logdepthbuf_fragment>
  float r = length(vUv - 0.5) * 2.0;
  float g = pow(clamp(1.0 - r, 0.0, 1.0), 2.2);
  float k = breath(uTime, uPeriod);
  gl_FragColor = vec4(uColor * g * (0.35 + 0.65 * k) * 3.0, 1.0);
  ${FRAG_TAIL}
}
`;

const CONE_FRAG = /* glsl */ `
${FRAG_HEAD}
${GLSL_BREATH}
uniform vec3 uColor;
uniform float uPeriod, uOpacity;
varying vec2 vUv;
varying vec3 vViewN;
varying vec3 vViewDir;
void main() {
  #include <logdepthbuf_fragment>
  // ConeGeometry 的 uv.y：0 = 底（灯头处）→ 1 = 顶点
  float along = pow(1.0 - vUv.y, 2.4) * smoothstep(0.0, 0.08, vUv.y);
  float fres = pow(abs(dot(normalize(vViewN), normalize(vViewDir))), 1.5);
  float k = breath(uTime, uPeriod);
  float a = along * fres * (0.35 + 0.65 * k) * uOpacity;
  gl_FragColor = vec4(uColor * a * 2.0, 1.0);
  ${FRAG_TAIL}
}
`;

/** 与 GLSL_BREATH 相同 */
export function breath(t: number, period: number): number {
  return 0.5 - 0.5 * Math.cos((2 * Math.PI * t) / period);
}

export function Beacon() {
  const glb = useGlb();
  const { period, min, max, haloScale, coneLength, coneOpacity, coneRadius } = FX.oathLight;

  const res = useMemo(() => {
    const common = { uColor: uColor(PALETTE.oathRed), uPeriod: { value: period } };
    return {
      lamps: glb.emissive.filter((e) => e.name === glbMaterialName('E_Beacon')),
      halo: fxMaterial({
        name: 'oath:halo',
        vertexShader: HALO_VERT,
        fragmentShader: HALO_FRAG,
        uniforms: { ...common, uScale: { value: new THREE.Vector2(haloScale[0], haloScale[1]) } },
        additive: true,
        transparent: true,
        depthWrite: false,
      }),
      cone: fxMaterial({
        name: 'oath:cone',
        fragmentShader: CONE_FRAG,
        uniforms: { ...common, uOpacity: { value: coneOpacity } },
        additive: true,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    };
  }, [glb, period, haloScale, coneOpacity]);

  useFrame(({ clock }) => {
    const I = (min + (max - min) * breath(clock.elapsedTime, period)) * FX.glb.emissiveGain * fxOverrides.emissiveGain;
    for (const e of res.lamps) e.material.emissiveIntensity = I;
  });

  const p = glb.anchors.beacon;
  return (
    <group position={[p.x, p.y, p.z]}>
      <mesh material={res.halo} layers={LAYERS.GLB} renderOrder={2}>
        <planeGeometry args={[1, 1]} />
      </mesh>
      {/* 光锥：底圈在灯头，顶点朝上 */}
      <mesh position={[0, coneLength / 2, 0]} material={res.cone} layers={LAYERS.GLB} renderOrder={1}>
        <coneGeometry args={[coneRadius, coneLength, 24, 1, true]} />
      </mesh>
    </group>
  );
}
