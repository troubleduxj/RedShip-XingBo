/* ============================================================
   尾焰（P2 Engine.tsx 着色器迁移）：主喷口 + 01 / 02 / 04，03 号损毁不生成。
   - 外焰 / 焰芯：每台一个开口圆锥，合成 1 个几何（各 1 个 draw call）。
     每顶点属性 aFlame（错相）、aOrigin（根部）、aAxis（喷流方向，= −x）、aLen（长度）。
     顶点着色器沿轴脉动缩放 + 尾部径向摆动；片元：沿轴以 flowSpeed 流动的值噪声 + 沿长度渐隐 +
     中心焰芯色→边缘色 + machCount 个亮节，× uPower × opacity，加法混合。
   - 激波环：1 个 InstancedMesh（台数 × machCount），亮度由 uTime 脉动。
   - 喉部炽热盘：每台一个圆环面，合成 1 个几何，把亮度集中在喉部、盖住烘焙尾锥的镜面高光。
   根部 = ANCHOR_exhaust_*（唇口）沿 −axis 缩进 FX.thruster.inset；尺寸来自 THRUSTERS，参数全来自 FX.thruster，速率全为 uniform。
   右舷 04 号（CUTAWAY.stbdEngines）带 aStbd = 1，亮度 × STBD_FADE：剖面模式随右舷引擎舱一起淡出（不增加 draw call）。
   ============================================================ */
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FX } from '../../fx.config';
import { CUTAWAY, LAYERS, PALETTE, THRUSTERS, type ThrusterDef } from '../../ship.config';
import { FRAG_HEAD, FRAG_TAIL, GLSL_NOISE, VERT_STD, fxMaterial, uColor } from '../fx/glsl';
import { STBD_FADE } from './cutaway';
import { useGlb } from './ShipModel';

const FLAME_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute float aFlame;
attribute vec3 aOrigin;
attribute vec3 aAxis;
attribute float aLen;
attribute float aStbd;
uniform float uTime, uFreq, uJitter;
varying float vStbd;
varying float vS;
varying float vFlame;
varying float vAlong;
varying float vLen;
varying vec3 vRadial;
varying vec3 vViewN;
varying vec3 vViewDir;
void main() {
  vec3 local = position - aOrigin;
  float along = dot(local, aAxis);
  vec3 radial = local - aAxis * along;
  float s = clamp(along / aLen, 0.0, 1.0);
  float p = 1.0 + uJitter * sin(uTime * uFreq + aFlame * 1.7) + uJitter * 0.5 * sin(uTime * uFreq * 2.3 + aFlame);
  along *= p;
  // 尾部轻微摆动收放
  radial *= 1.0 + 0.05 * s * sin(uTime * uFreq * 1.7 + aFlame * 2.3 + s * 6.0);
  vS = s;
  vStbd = aStbd;
  vFlame = aFlame;
  vAlong = along;
  vLen = aLen;
  vRadial = radial;
  vec4 mv = modelViewMatrix * vec4(aOrigin + aAxis * along + radial, 1.0);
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
uniform float uFreq, uFlow, uNoise, uMachCount, uMachSpacing, uBaseLen, uOpacity, uGain, uStbdFade;
varying float vStbd;
varying float vS;
varying float vFlame;
varying float vAlong;
varying float vLen;
varying vec3 vRadial;
varying vec3 vViewN;
varying vec3 vViewDir;
void main() {
  #include <logdepthbuf_fragment>
  float center = abs(dot(normalize(vViewN), normalize(vViewDir)));
  // 沿喷流方向流动的噪声：采样点随时间逆流 = 图案顺流
  vec3 q = vRadial * uNoise + vec3((vAlong - uTime * uFlow) * uNoise * 0.45, 0.0, vFlame * 7.3);
  float flow = smoothstep(0.2, 0.85, 0.6 * vnoise(q) + 0.4 * vnoise(q * 2.1 + 11.0));
  float fade = (1.0 - smoothstep(0.08, 1.0, vS));
  float d = vS * vLen;
  float spacing = uMachSpacing * vLen / uBaseLen;
  float mach = 0.0;
  for (int k = 0; k < 8; k++) {
    if (float(k) >= uMachCount) break;
    float c = spacing * (float(k) + 0.6);
    float w = (d - c) / 0.22;
    mach += exp(-w * w) * (1.0 - float(k) / uMachCount * 0.7);
  }
  float flick = 0.85 + 0.15 * sin(uTime * uFreq * 1.3 + vFlame * 2.1);
  vec3 col = mix(uEdge, uCore, pow(center, 3.0) * (1.0 - vS));
  // 半透明：正反两面叠加，边缘（掠射）更淡，避免实心锥观感
  float I = (0.12 + 0.88 * flow) * fade * pow(center, 1.5) + mach * center * 0.8 * fade;
  I *= uOpacity * uPower * uGain * flick * mix(1.0, uStbdFade, vStbd);
  gl_FragColor = vec4(col * I, 1.0);
  ${FRAG_TAIL}
}
`;

const SHOCK_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute float aK;
attribute float aFlame;
attribute float aStbd;
varying float vK;
varying float vFlame;
varying float vStbd;
varying vec3 vViewN;
varying vec3 vViewDir;
void main() {
  vK = aK;
  vFlame = aFlame;
  vStbd = aStbd;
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
uniform float uFreq, uMachCount, uOpacity, uStbdFade;
varying float vK;
varying float vFlame;
varying float vStbd;
varying vec3 vViewN;
varying vec3 vViewDir;
void main() {
  #include <logdepthbuf_fragment>
  float pulse = 0.55 + 0.45 * sin(uTime * uFreq * 1.3 + vFlame * 2.1 + vK * 1.1);
  float decay = 1.0 - vK / uMachCount * 0.65;
  float soft = 0.5 + 0.5 * abs(dot(normalize(vViewN), normalize(vViewDir)));
  gl_FragColor = vec4(uColor * pulse * decay * soft * uOpacity * uPower * 1.6 * mix(1.0, uStbdFade, vStbd), 1.0);
  ${FRAG_TAIL}
}
`;

const HOT_FRAG = /* glsl */ `
${FRAG_HEAD}
uniform vec3 uColor;
uniform float uFreq, uInner, uGain, uStbdFade;
varying vec2 vUv;
varying vec3 vWorld;
varying float vStbd;
void main() {
  #include <logdepthbuf_fragment>
  // RingGeometry 的 uv 为平面投影：半径归一化到 [inner/outer, 1]
  float r = length(vUv - 0.5) * 2.0;
  float heat = 1.0 - smoothstep(uInner, 1.0, r);
  float flick = 0.88 + 0.12 * sin(uTime * uFreq * 1.3 + vWorld.y * 0.7 + vWorld.z * 1.3);
  vec3 col = mix(uColor, vec3(1.0), heat * 0.8);
  gl_FragColor = vec4(col * (0.6 + 1.6 * heat) * heat * flick * uPower * uGain * mix(1.0, uStbdFade, vStbd), 1.0);
  ${FRAG_TAIL}
}
`;

/** 喉部盘顶点：VERT_STD + 每台的右舷标记 aStbd */
const HOT_VERT = VERT_STD.replace('varying vec2 vUv;', 'attribute float aStbd;\nvarying float vStbd;\nvarying vec2 vUv;').replace('vUv = uv;', 'vUv = uv;\n  vStbd = aStbd;');

/** 剖面模式随右舷引擎舱一起淡出的尾焰（CUTAWAY.stbdEngines） */
const isStbd = (def: ThrusterDef) => (CUTAWAY.stbdEngines as string[]).includes(def.id);

function fillAttr(n: number, size: number, v: number[]): THREE.BufferAttribute {
  const a = new Float32Array(n * size);
  for (let k = 0; k < n; k++) a.set(v, k * size);
  return new THREE.BufferAttribute(a, size);
}

interface Placed {
  def: ThrusterDef;
  origin: THREE.Vector3;
  axis: THREE.Vector3;
}

const DOWN = new THREE.Vector3(0, -1, 0);
const Z = new THREE.Vector3(0, 0, 1);

/** 每台一个开口圆锥（apex 顺喷流方向），合成 1 个几何 */
function flameGeometry(list: Placed[], radiusK: number, lengthK: number): THREE.BufferGeometry {
  const parts = list.map(({ def, origin, axis }, i) => {
    const r = def.radius * radiusK;
    const L = def.length * lengthK;
    const g = new THREE.ConeGeometry(r, L, 24, 12, true);
    g.rotateX(Math.PI);
    g.translate(0, -L / 2, 0);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(DOWN, axis));
    g.translate(origin.x, origin.y, origin.z);
    const n = g.getAttribute('position').count;
    const fill = (size: number, v: number[]) => {
      const a = new Float32Array(n * size);
      for (let k = 0; k < n; k++) a.set(v, k * size);
      return new THREE.BufferAttribute(a, size);
    };
    g.setAttribute('aFlame', fill(1, [i]));
    g.setAttribute('aOrigin', fill(3, origin.toArray()));
    g.setAttribute('aAxis', fill(3, axis.toArray()));
    g.setAttribute('aLen', fill(1, [L]));
    g.setAttribute('aStbd', fill(1, [isStbd(def) ? 1 : 0]));
    return g;
  });
  const merged = mergeGeometries(parts, false)!;
  for (const p of parts) p.dispose();
  merged.computeBoundingSphere();
  // 长度脉动可伸出 lengthJitter·1.5，包围球放大避免误裁剪
  merged.boundingSphere!.radius *= 1 + FX.thruster.lengthJitter * 1.5;
  return merged;
}

function throatGeometry(list: Placed[]): THREE.BufferGeometry {
  const t = FX.thruster.throat;
  const parts = list.map(({ def, origin, axis }) => {
    const g = new THREE.RingGeometry(def.radius * t.inner, def.radius * t.outer, 24);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Z, axis));
    g.translate(origin.x, origin.y, origin.z);
    g.setAttribute('aStbd', fillAttr(g.getAttribute('position').count, 1, [isStbd(def) ? 1 : 0]));
    return g;
  });
  const merged = mergeGeometries(parts, false)!;
  for (const p of parts) p.dispose();
  merged.computeBoundingSphere();
  return merged;
}

export function Thrusters() {
  const glb = useGlb();
  const T = FX.thruster;
  const shock = useRef<THREE.InstancedMesh>(null);

  const placed = useMemo<Placed[]>(
    () =>
      THRUSTERS.map((def) => {
        const axis = new THREE.Vector3(...def.axis).normalize();
        return { def, axis, origin: glb.anchors[def.anchor].clone().addScaledVector(axis, -T.inset) };
      }),
    [glb, T],
  );
  const shockCount = placed.length * T.machCount;

  const res = useMemo(() => {
    const flameUniforms = (edge: string, core: string, gain: number) => ({
      uEdge: uColor(edge),
      uCore: uColor(core),
      uFreq: { value: T.freq },
      uJitter: { value: T.lengthJitter },
      uFlow: { value: T.flowSpeed },
      uNoise: { value: T.noiseScale },
      uMachCount: { value: T.machCount },
      uMachSpacing: { value: T.machSpacing },
      uBaseLen: { value: T.baseLength },
      uOpacity: { value: T.opacity },
      uGain: { value: gain },
      uStbdFade: STBD_FADE,
    });
    const flameMat = (name: string, u: Record<string, THREE.IUniform>) =>
      fxMaterial({ name, vertexShader: FLAME_VERT, fragmentShader: FLAME_FRAG, uniforms: u, additive: true, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    return {
      outerGeo: flameGeometry(placed, 1, 1),
      coreGeo: flameGeometry(placed, T.coreRadius, T.coreLength),
      throatGeo: throatGeometry(placed),
      outerMat: flameMat('flame:outer', flameUniforms(PALETTE.thrusterBlue, '#e8f6ff', T.outerGain)),
      coreMat: flameMat('flame:core', flameUniforms('#9fd8ff', '#ffffff', T.coreGain)),
      shockMat: fxMaterial({
        name: 'flame:shock',
        vertexShader: SHOCK_VERT,
        fragmentShader: SHOCK_FRAG,
        uniforms: { uColor: uColor('#d8f0ff'), uFreq: { value: T.freq }, uMachCount: { value: T.machCount }, uOpacity: { value: T.opacity }, uStbdFade: STBD_FADE },
        additive: true,
        transparent: true,
        depthWrite: false,
      }),
      hotMat: fxMaterial({
        name: 'flame:throat',
        vertexShader: HOT_VERT,
        fragmentShader: HOT_FRAG,
        uniforms: { uColor: uColor(PALETTE.thrusterBlue), uFreq: { value: T.freq }, uInner: { value: T.throat.inner / T.throat.outer }, uGain: { value: T.throat.gain }, uStbdFade: STBD_FADE },
        additive: true,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    };
  }, [placed, T]);

  // 激波环：每道尾焰 machCount 个，位于亮节处，半径随锥体收窄
  useLayoutEffect(() => {
    const m = shock.current!;
    const o = new THREE.Object3D();
    const aK = new Float32Array(shockCount);
    const aF = new Float32Array(shockCount);
    const aS = new Float32Array(shockCount);
    let i = 0;
    placed.forEach(({ def, origin, axis }, f) => {
      const q = new THREE.Quaternion().setFromUnitVectors(Z, axis);
      const spacing = (T.machSpacing * def.length) / T.baseLength;
      for (let k = 0; k < T.machCount; k++) {
        const d = spacing * (k + 0.6);
        const r = def.radius * (1 - d / def.length) * 0.55;
        o.position.copy(origin).addScaledVector(axis, d);
        o.quaternion.copy(q);
        o.scale.set(r, r, r * 0.5);
        o.updateMatrix();
        m.setMatrixAt(i, o.matrix);
        aK[i] = k;
        aF[i] = f;
        aS[i] = isStbd(def) ? 1 : 0;
        i++;
      }
    });
    m.instanceMatrix.needsUpdate = true;
    m.geometry.setAttribute('aK', new THREE.InstancedBufferAttribute(aK, 1));
    m.geometry.setAttribute('aFlame', new THREE.InstancedBufferAttribute(aF, 1));
    m.geometry.setAttribute('aStbd', new THREE.InstancedBufferAttribute(aS, 1));
    m.computeBoundingSphere();
  }, [placed, T, shockCount]);

  return (
    <group>
      <mesh geometry={res.throatGeo} material={res.hotMat} layers={LAYERS.GLB} renderOrder={3} />
      <mesh geometry={res.outerGeo} material={res.outerMat} layers={LAYERS.GLB} renderOrder={3} />
      <mesh geometry={res.coreGeo} material={res.coreMat} layers={LAYERS.GLB} renderOrder={4} />
      <instancedMesh ref={shock} args={[undefined, res.shockMat, shockCount]} layers={LAYERS.GLB} renderOrder={5}>
        <torusGeometry args={[1, 0.09, 6, 24]} />
      </instancedMesh>
    </group>
  );
}
