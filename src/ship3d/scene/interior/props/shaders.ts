/* ============================================================
   舱内道具着色器（从 P2 props 迁移 + FEAT-003 新增），全部参数来自 FX（uniform），按模块缓存：
   - gaugeMaterial / gaugeGeometry：指针仪表（每块表序号编码在 uv.x 整数部分，合批后保留相位）
   - plasmaMaterial：聚变核心等离子体环能量流
   - holoMaterials：全息星图（线框球 / 数据点 / 轨道环，顶点着色器内自转；透明加法，不进合批）
   - xinMaterials：「薪」环与「眼」呼吸
   - oathLampMaterial：誓约灯呼吸
   - waveMaterial：心电监护屏
   - mistMaterial：垂直农场水雾 Points
   - eternalLampMaterial（新）：火种库长明灯暖色呼吸（FX.eternalLamp）
   - faultLampMaterial（新）：逃生舱 02 故障红灯闪烁（FX.faultLamp）
   ============================================================ */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FX } from '../../../fx.config';
import { PALETTE } from '../../../ship.config';
import { remapUv } from '../../decks/decor';
import { FRAG_HEAD, FRAG_TAIL, GLSL_BREATH, GLSL_NOISE, fxMaterial, uColor } from '../../fx/glsl';

const cache = new Map<string, unknown>();
function once<T>(key: string, make: () => T): T {
  let v = cache.get(key) as T | undefined;
  if (v === undefined) {
    v = make();
    cache.set(key, v);
  }
  return v;
}

function depthPull(m: THREE.ShaderMaterial): THREE.ShaderMaterial {
  m.polygonOffset = true;
  m.polygonOffsetFactor = -2;
  m.polygonOffsetUnits = -4;
  return m;
}

/* ---------------- 指针仪表 ---------------- */

const GAUGE_FRAG = /* glsl */ `
${FRAG_HEAD}
uniform vec3 uFace, uInk, uRed, uNeedle;
uniform float uIntensity, uSwingAmp, uSwingFreq, uSwingFreqVar, uJitterAmp, uJitterFreq;
varying vec2 vUv;
float h11(float k) { return fract(sin(k * 127.1 + 31.7) * 43758.5453); }
void main() {
  #include <logdepthbuf_fragment>
  float k = floor(vUv.x / 2.0);
  vec2 p = (vec2(vUv.x - 2.0 * k, vUv.y) - 0.5) * 2.0;
  float r = length(p);
  float a = atan(p.x, p.y);
  float fa = (a + 2.356) / 4.712;
  float inArc = step(0.0, fa) * step(fa, 1.0);
  float m = abs(fract(fa * 10.0 + 0.5) - 0.5);
  float major = (1.0 - smoothstep(0.03, 0.06, m)) * step(0.68, r) * step(r, 0.86) * inArc;
  float m2 = abs(fract(fa * 50.0 + 0.5) - 0.5);
  float minor = (1.0 - smoothstep(0.08, 0.16, m2)) * step(0.78, r) * step(r, 0.86) * inArc;
  float red = step(0.8, fa) * inArc * step(0.86, r) * step(r, 0.93);
  float ang = -1.6 + 2.2 * h11(k) + uSwingAmp * sin(uTime * (uSwingFreq + uSwingFreqVar * h11(k + 3.0)) + k * 1.7) + uJitterAmp * sin(uTime * uJitterFreq + k);
  vec2 d = vec2(sin(ang), cos(ang));
  float t = dot(p, d);
  float perp = abs(p.x * d.y - p.y * d.x);
  float needle = step(-0.12, t) * step(t, 0.8) * (1.0 - smoothstep(0.025, 0.05, perp));
  float rim = smoothstep(0.93, 0.97, r);
  vec3 col = uFace * (1.0 - 0.3 * r);
  col = mix(col, uInk, max(major, minor * 0.8));
  col = mix(col, uRed, red);
  col = mix(col, uNeedle, needle);
  col = mix(col, uInk * 0.5, rim);
  col = mix(col, vec3(0.08), step(r, 0.09));
  gl_FragColor = vec4(col * uIntensity, 1.0);
  ${FRAG_TAIL}
}
`;

export function gaugeMaterial(): THREE.ShaderMaterial {
  return once('gauge', () => {
    const g = FX.gauge;
    return depthPull(
      fxMaterial({
        name: 'gauge',
        fragmentShader: GAUGE_FRAG,
        uniforms: {
          uFace: uColor('#efe6cc'), uInk: uColor('#15171a'), uRed: uColor('#c8102e'), uNeedle: uColor('#ff5a1f'),
          uIntensity: { value: 0.75 }, uSwingAmp: { value: g.swingAmp }, uSwingFreq: { value: g.swingFreq },
          uSwingFreqVar: { value: g.swingFreqVar }, uJitterAmp: { value: g.jitterAmp }, uJitterFreq: { value: g.jitterFreq },
        },
      }),
    );
  });
}

/** 第 k 块表的圆盘（半径 r，朝 +z） */
export function gaugeGeometry(k: number, r: number): THREE.BufferGeometry {
  return once(`gaugeGeo|${k}|${r}`, () => remapUv(new THREE.CircleGeometry(r, 32), (u, v) => [u + 2 * k, v]));
}

/* ---------------- 聚变核心等离子体 ---------------- */

const PLASMA_FRAG = /* glsl */ `
${FRAG_HEAD}
${GLSL_NOISE}
uniform vec3 uHot, uCool;
uniform float uMin, uMax, uFreq, uFlow;
uniform vec2 uChurn;
varying vec2 vUv;
varying vec3 vViewN;
varying vec3 vViewDir;
void main() {
  #include <logdepthbuf_fragment>
  float glow = mix(uMin, uMax, 0.5 + 0.5 * sin(uTime * uFreq * 3.14159265));
  float x = vUv.x - uTime * uFlow / 6.2831853;
  float n = vnoise(vec3(x * 48.0, vUv.y * 3.0, uTime * uChurn.x));
  float n2 = vnoise(vec3(x * 120.0 + 7.0, vUv.y * 6.0, uTime * uChurn.y));
  float bands = smoothstep(0.3, 0.85, 0.55 * n + 0.45 * n2);
  float c = abs(dot(normalize(vViewN), normalize(vViewDir)));
  float core = pow(c, 1.6);
  vec3 col = mix(uCool, uHot, clamp(core * 0.45 + bands * 0.7, 0.0, 1.0));
  col += vec3(1.0, 0.9, 0.75) * pow(bands, 3.0) * core * 0.5;
  gl_FragColor = vec4(col * glow * (0.2 + 0.8 * core) * (0.35 + 0.9 * bands), 1.0);
  ${FRAG_TAIL}
}
`;

export function plasmaMaterial(): THREE.ShaderMaterial {
  return once('plasma', () => {
    const C = FX.core;
    return fxMaterial({
      name: 'core:plasma',
      fragmentShader: PLASMA_FRAG,
      uniforms: {
        uHot: uColor('#ffb85c'), uCool: uColor('#e8400a'), uMin: { value: C.glowMin }, uMax: { value: C.glowMax },
        uFreq: { value: C.glowFreq }, uFlow: { value: C.flowSpeed }, uChurn: { value: new THREE.Vector2(...C.churn) },
      },
    });
  });
}

/* ---------------- 全息星图 ---------------- */

const HOLO_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
uniform float uTime;
uniform float uSpin;
uniform mat3 uTilt;
uniform float uSize;
uniform float uTwinkle;
attribute float aHot;
varying vec3 vLocal;
varying float vHot;
void main() {
  float a = uTime * uSpin;
  mat3 ry = mat3(cos(a), 0.0, -sin(a), 0.0, 1.0, 0.0, sin(a), 0.0, cos(a));
  vec3 p = uTilt * (ry * position);
  vLocal = position;
  vHot = aHot;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  #ifdef POINTS
    float tw = 0.65 + 0.35 * sin(uTime * uTwinkle + aHot * 37.0);
    gl_PointSize = uSize * tw / max(-mv.z, 0.5);
  #endif
  #include <logdepthbuf_vertex>
}
`;

const HOLO_SPHERE_FRAG = /* glsl */ `
${FRAG_HEAD}
uniform vec3 uColor;
uniform float uScanSpeed;
uniform float uR;
varying vec3 vLocal;
void main() {
  #include <logdepthbuf_fragment>
  float y = vLocal.y / uR;
  float scan = sin(uTime * uScanSpeed);
  float band = exp(-pow((y - scan) * 5.0, 2.0));
  gl_FragColor = vec4(uColor * (0.45 + 2.2 * band), 1.0);
  ${FRAG_TAIL}
}
`;

const HOLO_POINTS_FRAG = /* glsl */ `
${FRAG_HEAD}
uniform vec3 uColor;
uniform vec3 uHot;
varying float vHot;
void main() {
  #include <logdepthbuf_fragment>
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.15, d);
  vec3 c = fract(vHot * 7.0) > 0.8 ? uHot : uColor;
  gl_FragColor = vec4(c * a * 1.8, 1.0);
  ${FRAG_TAIL}
}
`;

const HOLO_RING_FRAG = /* glsl */ `
${FRAG_HEAD}
uniform vec3 uColor;
uniform vec3 uHot;
varying float vHot;
void main() {
  #include <logdepthbuf_fragment>
  gl_FragColor = vec4(mix(uColor * 1.4, uHot * 3.5, vHot), 1.0);
  ${FRAG_TAIL}
}
`;

export interface Holo {
  sphereGeo: THREE.BufferGeometry;
  sphereMat: THREE.ShaderMaterial;
  pointsGeo: THREE.BufferGeometry;
  pointsMat: THREE.ShaderMaterial;
  ringGeo: THREE.BufferGeometry;
  ringMat: THREE.ShaderMaterial;
}

/** 全息星图（半径 R、轨道环半径 RR；颜色 c） */
export function holoMaterials(R: number, RR: number, color: string = PALETTE.medCyan): Holo {
  return once(`holo|${R}|${RR}|${color}`, () => {
    const { spin, scanSpeed, twinkle } = FX.holo;
    const common = () => ({ uSpin: { value: spin }, uTilt: { value: new THREE.Matrix3() }, uSize: { value: 0 }, uTwinkle: { value: twinkle }, uColor: uColor(color), uHot: uColor(PALETTE.amber) });
    const additive = { additive: true, transparent: true, depthWrite: false };
    const sphereGeo = new THREE.IcosahedronGeometry(R, 2);
    sphereGeo.setAttribute('aHot', new THREE.Float32BufferAttribute(new Float32Array(sphereGeo.getAttribute('position').count), 1));
    const sphereMat = fxMaterial({ name: 'holo:sphere', vertexShader: HOLO_VERT, fragmentShader: HOLO_SPHERE_FRAG, uniforms: { ...common(), uScanSpeed: { value: scanSpeed }, uR: { value: R } }, ...additive });
    sphereMat.wireframe = true;
    const N = 90;
    const pos = new Float32Array(N * 3);
    const hot = new Float32Array(N);
    let s = 11;
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < N; i++) {
      const u = rnd() * 2 - 1;
      const th = rnd() * Math.PI * 2;
      const r = R * (i % 4 === 0 ? 0.35 + 0.5 * rnd() : 1.0);
      const q = Math.sqrt(1 - u * u);
      pos.set([r * q * Math.cos(th), r * u, r * q * Math.sin(th)], i * 3);
      hot[i] = rnd();
    }
    const pointsGeo = new THREE.BufferGeometry();
    pointsGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    pointsGeo.setAttribute('aHot', new THREE.BufferAttribute(hot, 1));
    pointsGeo.computeBoundingSphere();
    const pointsMat = fxMaterial({ name: 'holo:points', vertexShader: HOLO_VERT, fragmentShader: HOLO_POINTS_FRAG, uniforms: { ...common(), uSize: { value: 70 } }, ...additive });
    pointsMat.defines = { POINTS: '' };
    const torus = new THREE.TorusGeometry(RR, 0.025, 6, 64).rotateX(Math.PI / 2);
    const sat = new THREE.SphereGeometry(0.08, 10, 8).translate(RR, 0, 0);
    torus.setAttribute('aHot', new THREE.Float32BufferAttribute(new Float32Array(torus.getAttribute('position').count), 1));
    sat.setAttribute('aHot', new THREE.Float32BufferAttribute(new Float32Array(sat.getAttribute('position').count).fill(1), 1));
    const ringGeo = mergeGeometries([torus.toNonIndexed(), sat.toNonIndexed()], false)!;
    ringGeo.computeBoundingSphere();
    const tilt = new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0.42, 0, 0.3)));
    const ringMat = fxMaterial({ name: 'holo:ring', vertexShader: HOLO_VERT, fragmentShader: HOLO_RING_FRAG, uniforms: { ...common(), uSpin: { value: spin * 1.6 }, uTilt: { value: tilt } }, ...additive });
    return { sphereGeo, sphereMat, pointsGeo, pointsMat, ringGeo, ringMat };
  });
}

/* ---------------- 「薪」环与「眼」 ---------------- */

const XIN_RING_FRAG = /* glsl */ `
${FRAG_HEAD}
uniform vec3 uColor;
uniform float uBase, uAmp, uFreq;
varying vec3 vViewN;
varying vec3 vViewDir;
void main() {
  #include <logdepthbuf_fragment>
  float I = uBase + uAmp * sin(uTime * uFreq);
  float c = abs(dot(normalize(vViewN), normalize(vViewDir)));
  gl_FragColor = vec4(uColor * I * (0.75 + 0.25 * c), 1.0);
  ${FRAG_TAIL}
}
`;

const XIN_EYE_FRAG = /* glsl */ `
${FRAG_HEAD}
uniform vec3 uColor;
uniform float uBase, uAmp, uFreq, uEyeSpin;
varying vec2 vUv;
void main() {
  #include <logdepthbuf_fragment>
  vec2 p = vUv - 0.5;
  float r = length(p) * 2.0;
  float a = atan(p.y, p.x);
  float I = uBase + uAmp * sin(uTime * uFreq);
  float streak = 0.75 + 0.25 * sin(a * 18.0 + uTime * uEyeSpin);
  float iris = smoothstep(0.98, 0.9, r) * smoothstep(0.2, 0.32, r) * streak;
  float rim = smoothstep(0.86, 0.92, r) * smoothstep(1.0, 0.94, r);
  float pupil = smoothstep(0.06, 0.02, abs(p.x)) * smoothstep(0.4, 0.3, abs(p.y));
  float core = smoothstep(0.16, 0.0, r);
  vec3 col = uColor * (iris * 0.9 + rim * 1.4) * I;
  col *= 1.0 - pupil * 0.85;
  col += vec3(1.0, 0.85, 0.55) * core * I * 0.9;
  gl_FragColor = vec4(col, 1.0);
  ${FRAG_TAIL}
}
`;

export function xinMaterials(): { ring: THREE.ShaderMaterial; eye: THREE.ShaderMaterial } {
  return once('xin', () => {
    const { base, amp, freq, eyeSpin } = FX.xin;
    const u = () => ({ uColor: uColor(PALETTE.amber), uBase: { value: base }, uAmp: { value: amp }, uFreq: { value: freq }, uEyeSpin: { value: eyeSpin } });
    return {
      ring: fxMaterial({ name: 'xin:ring', fragmentShader: XIN_RING_FRAG, uniforms: u() }),
      eye: fxMaterial({ name: 'xin:eye', fragmentShader: XIN_EYE_FRAG, uniforms: u() }),
    };
  });
}

/* ---------------- 呼吸灯（誓约灯 / 长明灯） ---------------- */

const BREATH_LAMP_FRAG = /* glsl */ `
${FRAG_HEAD}
${GLSL_BREATH}
uniform vec3 uColor;
uniform vec3 uCore;
uniform float uPeriod, uMin, uMax;
varying vec3 vViewN;
varying vec3 vViewDir;
void main() {
  #include <logdepthbuf_fragment>
  float I = mix(uMin, uMax, breath(uTime, uPeriod));
  float c = pow(abs(dot(normalize(vViewN), normalize(vViewDir))), 2.0);
  vec3 col = mix(uColor, uCore, c * 0.3);
  gl_FragColor = vec4(col * I * (0.7 + 0.3 * c), 1.0);
  ${FRAG_TAIL}
}
`;

export function oathLampMaterial(): THREE.ShaderMaterial {
  return once('oathLamp', () => {
    const { period, min, max } = FX.oathLight;
    return fxMaterial({ name: 'oath:wallLamp', fragmentShader: BREATH_LAMP_FRAG, uniforms: { uColor: uColor(PALETTE.oathRed), uCore: uColor('#ffbfb3'), uPeriod: { value: period }, uMin: { value: min }, uMax: { value: max } } });
  });
}

/** 火种库长明灯：暖色呼吸（FX.eternalLamp） */
export function eternalLampMaterial(): THREE.ShaderMaterial {
  return once('eternalLamp', () => {
    const { period, min, max } = FX.eternalLamp;
    return fxMaterial({ name: 'vault:eternal', fragmentShader: BREATH_LAMP_FRAG, uniforms: { uColor: uColor('#ff9a3d'), uCore: uColor('#fff0c8'), uPeriod: { value: period }, uMin: { value: min }, uMax: { value: max } } });
  });
}

/* ---------------- 故障红灯（逃生舱 02） ---------------- */

const FAULT_FRAG = /* glsl */ `
${FRAG_HEAD}
uniform vec3 uColor;
uniform float uPeriod, uDuty, uOn, uOff;
void main() {
  #include <logdepthbuf_fragment>
  float ph = fract(uTime / uPeriod);
  float I = mix(uOff, uOn, step(ph, uDuty));
  gl_FragColor = vec4(uColor * I, 1.0);
  ${FRAG_TAIL}
}
`;

export function faultLampMaterial(): THREE.ShaderMaterial {
  return once('faultLamp', () => {
    const { period, duty, on, off } = FX.faultLamp;
    return fxMaterial({ name: 'escape:fault', fragmentShader: FAULT_FRAG, uniforms: { uColor: uColor(PALETTE.oathRed), uPeriod: { value: period }, uDuty: { value: duty }, uOn: { value: on }, uOff: { value: off } } });
  });
}

/* ---------------- 心电监护屏 ---------------- */

const WAVE_FRAG = /* glsl */ `
${FRAG_HEAD}
uniform vec3 uColor;
uniform float uIntensity, uSweep;
varying vec2 vUv;
float g(float x, float c, float w) { return exp(-pow((x - c) / w, 2.0)); }
float ecg(float x) {
  return 0.12 * g(x, 0.18, 0.03) - 0.1 * g(x, 0.3, 0.01) + 0.95 * g(x, 0.32, 0.012) - 0.25 * g(x, 0.345, 0.012) + 0.22 * g(x, 0.55, 0.05);
}
float trace(float y, float v) {
  float w = 0.01 + abs(dFdx(v)) * 0.6 + fwidth(y) * 0.8;
  return smoothstep(w, 0.0, abs(y - v));
}
void main() {
  #include <logdepthbuf_fragment>
  vec2 uv = vUv;
  float head = fract(uTime * uSweep);
  float age = fract(head - uv.x);
  float fade = exp(-age * 2.5) * step(age, 0.94);
  float y1 = 0.62 + 0.3 * ecg(fract(uv.x * 3.0));
  float y2 = 0.22 + 0.08 * sin(uv.x * 6.2831853 * 4.0) + 0.03 * sin(uv.x * 6.2831853 * 8.0 + 1.3);
  float line = trace(uv.y, y1) + 0.7 * trace(uv.y, y2);
  vec2 gq = abs(fract(uv * vec2(12.0, 8.0)) - 0.5);
  float gw = fwidth(uv.x * 12.0) * 1.2;
  float grid = smoothstep(gw + 0.02, 0.0, 0.5 - max(gq.x, gq.y));
  float scan = 0.92 + 0.08 * sin(uv.y * 600.0);
  float headGlow = g(age, 0.0, 0.01) * step(abs(uv.y - y1), 0.05);
  float lum = 0.12 + grid * 0.18 + line * fade * 2.4 + headGlow * 2.0;
  gl_FragColor = vec4(uColor * uIntensity * lum * scan, 1.0);
  ${FRAG_TAIL}
}
`;

export function waveMaterial(): THREE.ShaderMaterial {
  return once('wave', () => depthPull(fxMaterial({ name: 'med:wave', fragmentShader: WAVE_FRAG, uniforms: { uColor: uColor(PALETTE.medCyan), uIntensity: { value: 1.25 }, uSweep: { value: FX.medMonitor.sweep } } })));
}

/* ---------------- 水雾 ---------------- */

const MIST_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
uniform float uTime, uRise, uHeight, uSize, uViewHalf, uSwayX, uSwayZ, uSwayAmp;
attribute float aSeed;
varying float vA;
void main() {
  float life = fract(uTime * uRise / uHeight + aSeed);
  vec3 p = position;
  p.y += life * uHeight;
  p.x += sin(uTime * uSwayX + aSeed * 40.0) * uSwayAmp * life;
  p.z += cos(uTime * uSwayZ + aSeed * 23.0) * uSwayAmp * life;
  vA = sin(life * 3.14159265);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = uSize * (0.6 + 0.8 * life) * projectionMatrix[1][1] * uViewHalf / max(-mv.z, 0.5);
  #include <logdepthbuf_vertex>
}
`;

const MIST_FRAG = /* glsl */ `
${FRAG_HEAD}
uniform vec3 uColor;
uniform float uIntensity;
varying float vA;
void main() {
  #include <logdepthbuf_fragment>
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.0, d);
  gl_FragColor = vec4(uColor * a * a * vA * uIntensity, 1.0);
  ${FRAG_TAIL}
}
`;

export function mistMaterial(): THREE.ShaderMaterial {
  return once('mist', () => {
    const { mistRise, mistSway } = FX.hydro;
    return fxMaterial({
      name: 'hydro:mist',
      vertexShader: MIST_VERT,
      fragmentShader: MIST_FRAG,
      uniforms: {
        uRise: { value: mistRise }, uSwayX: { value: mistSway.freqX }, uSwayZ: { value: mistSway.freqZ }, uSwayAmp: { value: mistSway.amp },
        uHeight: { value: 0.9 }, uSize: { value: 0.22 }, uViewHalf: { value: 540 }, uColor: uColor('#d8ffe8'), uIntensity: { value: 0.32 },
      },
      additive: true,
      transparent: true,
      depthWrite: false,
    });
  });
}

/* ---------------- 扳手几何（工坊工具墙 / 老周床头） ---------------- */

export const WRENCH_GEO = (() => {
  const handle = new THREE.BoxGeometry(0.11, 0.72, 0.04).toNonIndexed();
  const open = new THREE.TorusGeometry(0.1, 0.035, 6, 14, Math.PI * 1.45).rotateZ(Math.PI * 0.775).translate(0, 0.44, 0).toNonIndexed();
  const ring = new THREE.TorusGeometry(0.075, 0.03, 6, 14).translate(0, -0.42, 0).toNonIndexed();
  const g = mergeGeometries([handle, open, ring], false)!;
  g.computeBoundingSphere();
  return g;
})();
