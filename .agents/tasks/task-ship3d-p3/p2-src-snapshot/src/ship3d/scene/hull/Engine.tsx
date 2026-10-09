/* ============================================================
   D10 下方推进段（B2）：推进裙 + 4 个喷口 + 流动尾焰。
   - 推进裙、喷口外壳：StaticBatch；喷口内炽热环：共享加法着色器，4 件合成 1 个 draw call
   - 外焰：4 道开口圆锥合成 1 个几何（aFlame = 0..3，aOrigin = 喷口中心），焰芯同样 1 个几何。
     顶点着色器沿长度脉动缩放（freq / lengthJitter，按 aFlame 错相）；
     片元着色器：沿 −y 以 flowSpeed 滚动的 3D 值噪声 + 沿长度渐隐 + 中心蓝白→边缘 thrusterBlue +
     machCount 个间距 machSpacing 的亮节，× uPower × opacity，加法混合。
   - 激波环：1 个 InstancedMesh（4 × machCount 个扁环），亮度由 uTime 脉动。
   参数取 FX.thruster；无逐帧 JS。
   ============================================================ */
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FX } from '../../fx.config';
import { ENGINE, HULL, PALETTE } from '../../ship.config';
import { StaticBatch } from '../batch/StaticBatch';
import { FRAG_HEAD, FRAG_TAIL, GLSL_NOISE, VERT_STD, fxMaterial, uColor } from '../fx/glsl';

/** 喷口出口（尾焰根部）的 y */
const EXIT_Y = -ENGINE.skirtH - ENGINE.nozzleH;

const FLAME_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute float aFlame;
attribute vec3 aOrigin;
uniform float uTime, uFreq, uJitter, uL;
varying float vS;
varying float vFlame;
varying vec3 vLocal;
varying vec3 vViewN;
varying vec3 vViewDir;
void main() {
  vec3 local = position - aOrigin;
  float s = clamp(-local.y / uL, 0.0, 1.0);
  float p = 1.0 + uJitter * sin(uTime * uFreq + aFlame * 1.7) + uJitter * 0.5 * sin(uTime * uFreq * 2.3 + aFlame);
  local.y *= p;
  // 尾部轻微摆动收放
  local.xz *= 1.0 + 0.05 * s * sin(uTime * uFreq * 1.7 + aFlame * 2.3 + s * 6.0);
  vS = s;
  vFlame = aFlame;
  vLocal = local;
  vec4 mv = modelViewMatrix * vec4(aOrigin + local, 1.0);
  vViewN = normalize(normalMatrix * normal);
  vViewDir = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
}
`;

const FLAME_FRAG = /* glsl */ `
${FRAG_HEAD}
${GLSL_NOISE}
uniform vec3 uEdge, uCore;
uniform float uFreq, uFlow, uNoise, uMachCount, uMachSpacing, uOpacity, uL, uGain;
varying float vS;
varying float vFlame;
varying vec3 vLocal;
varying vec3 vViewN;
varying vec3 vViewDir;
void main() {
  #include <logdepthbuf_fragment>
  float center = abs(dot(normalize(vViewN), normalize(vViewDir)));
  // 沿 −y 流动的噪声：采样点随时间上移 = 图案向下流
  vec3 q = vec3(vLocal.x * uNoise, (vLocal.y + uTime * uFlow) * uNoise * 0.45, vLocal.z * uNoise + vFlame * 7.3);
  float flow = smoothstep(0.2, 0.85, 0.6 * vnoise(q) + 0.4 * vnoise(q * 2.1 + 11.0));
  float fade = (1.0 - smoothstep(0.08, 1.0, vS));
  float d = vS * uL;
  float mach = 0.0;
  for (int k = 0; k < 8; k++) {
    if (float(k) >= uMachCount) break;
    float c = uMachSpacing * (float(k) + 0.6);
    float w = (d - c) / 0.22;
    mach += exp(-w * w) * (1.0 - float(k) / uMachCount * 0.7);
  }
  float flick = 0.85 + 0.15 * sin(uTime * uFreq * 1.3 + vFlame * 2.1);
  vec3 col = mix(uEdge, uCore, pow(center, 3.0) * (1.0 - vS));
  // 半透明：正反两面叠加，边缘（掠射）更淡，避免实心锥观感
  float I = (0.12 + 0.88 * flow) * fade * pow(center, 1.5) + mach * center * 0.8 * fade;
  I *= uOpacity * uPower * uGain * flick;
  gl_FragColor = vec4(col * I, 1.0);
  ${FRAG_TAIL}
}
`;

const SHOCK_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute float aK;
attribute float aFlame;
varying float vK;
varying float vFlame;
varying vec3 vViewN;
varying vec3 vViewDir;
void main() {
  vK = aK;
  vFlame = aFlame;
  vec4 lp = instanceMatrix * vec4(position, 1.0);
  vec4 mv = modelViewMatrix * lp;
  vViewN = normalize(normalMatrix * mat3(instanceMatrix) * normal);
  vViewDir = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
}
`;

const SHOCK_FRAG = /* glsl */ `
${FRAG_HEAD}
uniform vec3 uColor;
uniform float uFreq, uMachCount, uOpacity;
varying float vK;
varying float vFlame;
varying vec3 vViewN;
varying vec3 vViewDir;
void main() {
  #include <logdepthbuf_fragment>
  float pulse = 0.55 + 0.45 * sin(uTime * uFreq * 1.3 + vFlame * 2.1 + vK * 1.1);
  float decay = 1.0 - vK / uMachCount * 0.65;
  float soft = 0.5 + 0.5 * abs(dot(normalize(vViewN), normalize(vViewDir)));
  gl_FragColor = vec4(uColor * pulse * decay * soft * uOpacity * uPower * 1.6, 1.0);
  ${FRAG_TAIL}
}
`;

const HOT_FRAG = /* glsl */ `
${FRAG_HEAD}
uniform vec3 uColor;
uniform float uFreq, uInner;
varying vec2 vUv;
varying vec3 vWorld;
void main() {
  #include <logdepthbuf_fragment>
  // RingGeometry 的 uv 为平面投影：半径归一化到 [inner/outer, 1]
  float r = length(vUv - 0.5) * 2.0;
  float heat = 1.0 - smoothstep(uInner, 1.0, r);
  float flick = 0.88 + 0.12 * sin(uTime * uFreq * 1.3 + vWorld.x * 0.7 + vWorld.z * 1.3);
  vec3 col = mix(uColor, vec3(1.0), heat * 0.8);
  gl_FragColor = vec4(col * (0.6 + 1.6 * heat) * flick * uPower, 1.0);
  ${FRAG_TAIL}
}
`;

/** 4 道开口圆锥合成 1 个几何：apex 朝下，aFlame / aOrigin 每顶点属性 */
function flameGeometry(radius: number, length: number): THREE.BufferGeometry {
  const parts = ENGINE.nozzles.map(([x, z], i) => {
    const g = new THREE.ConeGeometry(radius, length, 24, 12, true);
    g.rotateX(Math.PI);
    g.translate(x, EXIT_Y - length / 2, z);
    const n = g.getAttribute('position').count;
    g.setAttribute('aFlame', new THREE.Float32BufferAttribute(new Array(n).fill(i), 1));
    const o = new Float32Array(n * 3);
    for (let k = 0; k < n; k++) o.set([x, EXIT_Y, z], k * 3);
    g.setAttribute('aOrigin', new THREE.BufferAttribute(o, 3));
    return g;
  });
  const merged = mergeGeometries(parts, false)!;
  for (const p of parts) p.dispose();
  merged.computeBoundingSphere();
  // 长度脉动可伸出 lengthJitter·1.5，包围球放大避免误裁剪
  merged.boundingSphere!.radius *= 1 + FX.thruster.lengthJitter * 1.5;
  return merged;
}

export function Engine() {
  const T = FX.thruster;
  const L = T.baseLength;
  const shock = useRef<THREE.InstancedMesh>(null);
  const shockCount = ENGINE.nozzles.length * T.machCount;

  const res = useMemo(() => {
    const flameUniforms = (edge: string, core: string, len: number, gain: number) => ({
      uEdge: uColor(edge),
      uCore: uColor(core),
      uFreq: { value: T.freq },
      uJitter: { value: T.lengthJitter },
      uFlow: { value: T.flowSpeed },
      uNoise: { value: T.noiseScale },
      uMachCount: { value: T.machCount },
      uMachSpacing: { value: T.machSpacing },
      uOpacity: { value: T.opacity },
      uL: { value: len },
      uGain: { value: gain },
    });
    const flameMat = (name: string, u: Record<string, THREE.IUniform>) =>
      fxMaterial({ name, vertexShader: FLAME_VERT, fragmentShader: FLAME_FRAG, uniforms: u, additive: true, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    // 喷口内炽热环：加法着色器，不透明队列 + 写深度（按 uuid 合批）
    const [r0, r1] = [0.6, ENGINE.nozzleR[1] - 0.05];
    return {
      outerGeo: flameGeometry(ENGINE.flameR, L),
      coreGeo: flameGeometry(ENGINE.coreR, L * 0.6),
      outerMat: flameMat('flame:outer', flameUniforms(PALETTE.thrusterBlue, '#e8f6ff', L, 0.6)),
      coreMat: flameMat('flame:core', flameUniforms('#9fd8ff', '#ffffff', L * 0.6, 0.55)),
      shockMat: fxMaterial({
        name: 'flame:shock',
        vertexShader: SHOCK_VERT,
        fragmentShader: SHOCK_FRAG,
        uniforms: { uColor: uColor('#d8f0ff'), uFreq: { value: T.freq }, uMachCount: { value: T.machCount }, uOpacity: { value: T.opacity } },
        additive: true,
        transparent: true,
        depthWrite: false,
      }),
      hotMat: fxMaterial({
        name: 'flame:hot',
        vertexShader: VERT_STD,
        fragmentShader: HOT_FRAG,
        uniforms: { uColor: uColor(PALETTE.thrusterBlue), uFreq: { value: T.freq }, uInner: { value: r0 / r1 } },
        additive: true,
        side: THREE.DoubleSide,
      }),
      hotR: [r0, r1] as [number, number],
    };
  }, [L, T]);

  // 激波环：每道尾焰 machCount 个，位于亮节处，半径随锥体收窄
  useLayoutEffect(() => {
    const m = shock.current!;
    const o = new THREE.Object3D();
    const aK = new Float32Array(shockCount);
    const aF = new Float32Array(shockCount);
    let i = 0;
    ENGINE.nozzles.forEach(([x, z], f) => {
      for (let k = 0; k < T.machCount; k++) {
        const d = T.machSpacing * (k + 0.6);
        const r = ENGINE.flameR * (1 - d / L) * 0.55;
        o.position.set(x, EXIT_Y - d, z);
        o.rotation.set(Math.PI / 2, 0, 0);
        o.scale.set(r, r, r * 0.5);
        o.updateMatrix();
        m.setMatrixAt(i, o.matrix);
        aK[i] = k;
        aF[i] = f;
        i++;
      }
    });
    m.instanceMatrix.needsUpdate = true;
    m.geometry.setAttribute('aK', new THREE.InstancedBufferAttribute(aK, 1));
    m.geometry.setAttribute('aFlame', new THREE.InstancedBufferAttribute(aF, 1));
    m.computeBoundingSphere();
  }, [L, T, shockCount]);

  return (
    <group>
      <StaticBatch>
        {/* 推进裙（截锥，8 边） */}
        <mesh position={[0, -ENGINE.skirtH / 2, 0]}>
          <cylinderGeometry args={[HULL.radius, HULL.radius * 0.72, ENGINE.skirtH, 8, 1, false, Math.PI / 8]} />
          <meshStandardMaterial color={HULL.darkColor} metalness={0.7} roughness={0.5} flatShading />
        </mesh>
        {ENGINE.nozzles.map(([x, z], i) => (
          <group key={i} position={[x, -ENGINE.skirtH, z]}>
            <mesh position={[0, -ENGINE.nozzleH / 2, 0]}>
              <cylinderGeometry args={[ENGINE.nozzleR[0], ENGINE.nozzleR[1], ENGINE.nozzleH, 12, 1, true]} />
              <meshStandardMaterial color="#2a2f38" metalness={0.85} roughness={0.35} side={THREE.DoubleSide} />
            </mesh>
            {/* 喷口唇环 */}
            <mesh position={[0, -ENGINE.nozzleH, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <torusGeometry args={[ENGINE.nozzleR[1], 0.07, 4, 12]} />
              <meshStandardMaterial color={PALETTE.steelLight} metalness={0.85} roughness={0.3} />
            </mesh>
            {/* 喷口内炽热环 */}
            <mesh position={[0, -ENGINE.nozzleH + 0.05, 0]} rotation={[Math.PI / 2, 0, 0]} material={res.hotMat}>
              <ringGeometry args={[res.hotR[0], res.hotR[1], 16]} />
            </mesh>
          </group>
        ))}
      </StaticBatch>
      {/* 尾焰（透明加法，不进合批） */}
      <mesh geometry={res.outerGeo} material={res.outerMat} renderOrder={3} />
      <mesh geometry={res.coreGeo} material={res.coreMat} renderOrder={4} />
      <instancedMesh ref={shock} args={[undefined, res.shockMat, shockCount]} renderOrder={5}>
        <torusGeometry args={[1, 0.09, 6, 24]} />
      </instancedMesh>
    </group>
  );
}
