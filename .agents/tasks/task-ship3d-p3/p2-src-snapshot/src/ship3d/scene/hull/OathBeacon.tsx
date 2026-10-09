/* ============================================================
   穹顶顶端「誓约信标」（B1）：
   - 结构：八边基座 + 立柱 + 灯头护笼（4 根护条 + 底圈 + 顶盖），StaticBatch 合批
   - 灯核：ShaderMaterial 球体，按 FX.oathLight.period / min / max 呼吸（toneMapped=false 供 Bloom）
   - 光晕：顶点着色器内 billboard 的平面，径向渐变、加法混合，按 haloScale 随呼吸缩放
   - 光锥：开口圆锥（顶点朝上，长 coneLength），沿长度衰减 × fresnel × 呼吸 × coneOpacity，加法混合
   全部由 FX_UNIFORMS.uTime 驱动，无逐帧 JS。原点 = 穹顶顶点（世界 y = SHIP_HEIGHT）。
   ============================================================ */
import { useMemo } from 'react';
import * as THREE from 'three';
import { FX } from '../../fx.config';
import { HULL, OATH_BEACON, OATH_LAMP_Y, PALETTE } from '../../ship.config';
import { StaticBatch } from '../batch/StaticBatch';
import { FRAG_HEAD, FRAG_TAIL, GLSL_BREATH, fxMaterial, uColor } from '../fx/glsl';

const LAMP_FRAG = /* glsl */ `
${FRAG_HEAD}
${GLSL_BREATH}
uniform vec3 uColor;
uniform float uPeriod, uMin, uMax;
varying vec3 vViewN;
varying vec3 vViewDir;
void main() {
  #include <logdepthbuf_fragment>
  float k = breath(uTime, uPeriod);
  float I = mix(uMin, uMax, k);
  // 正对视线处偏白热，边缘保持誓约红
  float c = pow(abs(dot(normalize(vViewN), normalize(vViewDir))), 2.0);
  vec3 col = mix(uColor, vec3(1.0, 0.75, 0.7), c * 0.35);
  gl_FragColor = vec4(col * I * (0.7 + 0.3 * c), 1.0);
  ${FRAG_TAIL}
}
`;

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

export function OathBeacon() {
  const B = OATH_BEACON;
  const { period, min, max, haloScale, coneLength, coneOpacity } = FX.oathLight;

  const mats = useMemo(() => {
    const common = { uColor: uColor(PALETTE.oathRed), uPeriod: { value: period } };
    return {
      lamp: fxMaterial({ name: 'oath:lamp', fragmentShader: LAMP_FRAG, uniforms: { ...common, uMin: { value: min }, uMax: { value: max } } }),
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
  }, [period, min, max, haloScale, coneOpacity]);

  const steel = PALETTE.steelLight;
  const dark = HULL.bandColor;
  const y1 = B.base.h;
  const y2 = y1 + B.post.h;
  const y3 = y2 + B.cage.h;
  const coneR = B.cage.r * 2.6;

  return (
    <group>
      <StaticBatch>
        {/* 八边基座（带上沿倒角环） */}
        <mesh position={[0, B.base.h / 2, 0]}>
          <cylinderGeometry args={[B.base.r * 0.82, B.base.r, B.base.h, 8]} />
          <meshStandardMaterial color={dark} metalness={0.7} roughness={0.4} flatShading />
        </mesh>
        <mesh position={[0, y1, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[B.base.r * 0.82, 0.04, 4, 8]} />
          <meshStandardMaterial color={steel} metalness={0.8} roughness={0.35} />
        </mesh>
        {/* 立柱 + 中段卡箍 */}
        <mesh position={[0, y1 + B.post.h / 2, 0]}>
          <cylinderGeometry args={[B.post.r, B.post.r * 1.2, B.post.h, 8]} />
          <meshStandardMaterial color={steel} metalness={0.8} roughness={0.35} />
        </mesh>
        <mesh position={[0, y1 + B.post.h * 0.55, 0]}>
          <cylinderGeometry args={[B.post.r * 1.6, B.post.r * 1.6, 0.08, 8]} />
          <meshStandardMaterial color={dark} metalness={0.7} roughness={0.4} />
        </mesh>
        {/* 灯头托盘 */}
        <mesh position={[0, y2 + 0.04, 0]}>
          <cylinderGeometry args={[B.cage.r, B.cage.r * 0.7, 0.1, 8]} />
          <meshStandardMaterial color={dark} metalness={0.7} roughness={0.4} flatShading />
        </mesh>
        {/* 护笼：4 根护条（略外鼓） + 中圈 */}
        {[0, 1, 2, 3].map((i) => {
          const a = (i * Math.PI) / 2 + Math.PI / 4;
          return (
            <mesh key={i} position={[Math.sin(a) * B.cage.r, y2 + B.cage.h / 2, Math.cos(a) * B.cage.r]}>
              <boxGeometry args={[B.cage.bar, B.cage.h, B.cage.bar]} />
              <meshStandardMaterial color={steel} metalness={0.8} roughness={0.35} />
            </mesh>
          );
        })}
        <mesh position={[0, y2 + B.cage.h / 2, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[B.cage.r, 0.03, 4, 16]} />
          <meshStandardMaterial color={steel} metalness={0.8} roughness={0.35} />
        </mesh>
        {/* 顶盖 + 避雷针 */}
        <mesh position={[0, y3 + B.cap.h / 2, 0]}>
          <cylinderGeometry args={[B.cap.r * 0.6, B.cap.r, B.cap.h, 8]} />
          <meshStandardMaterial color={dark} metalness={0.7} roughness={0.4} flatShading />
        </mesh>
      </StaticBatch>
      {/* 灯核 */}
      <mesh position={[0, OATH_LAMP_Y, 0]} material={mats.lamp}>
        <sphereGeometry args={[B.lampR, 20, 14]} />
      </mesh>
      {/* 光晕（billboard） */}
      <mesh position={[0, OATH_LAMP_Y, 0]} material={mats.halo} renderOrder={2}>
        <planeGeometry args={[1, 1]} />
      </mesh>
      {/* 光锥：底圈在灯头，顶点朝上 */}
      <mesh position={[0, OATH_LAMP_Y + coneLength / 2, 0]} material={mats.cone} renderOrder={1}>
        <coneGeometry args={[coneR, coneLength, 24, 1, true]} />
      </mesh>
    </group>
  );
}
