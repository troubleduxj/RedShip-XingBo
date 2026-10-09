/* ============================================================
   共享 GLSL 片段 + 着色器材质小工厂（FEAT-003 起，FEAT-004 复用）
   - GLSL_NOISE：hash13 / vnoise（三线性值噪声）/ fbm3（4 八度）
   - GLSL_BREATH：breath(t, period) = 0.5 − 0.5·cos(2πt/period)，与 P1 JS 呼吸公式一致
   - VERT_STD：标准顶点着色器（vUv / vWorld / vViewN / vViewDir，支持 InstancedMesh）
   - fxMaterial()：ShaderMaterial 外壳，自动挂上 FX_UNIFORMS（uTime / uPower，引用不拷贝）、
     加法混合 / depthWrite 等默认值，toneMapped 默认 false（供 Bloom 拾取）
   片元着色器须自带 `#include <common>` 与 logdepth / tonemapping / colorspace chunk（见 FRAG_HEAD / FRAG_TAIL）。
   ============================================================ */
import * as THREE from 'three';
import { FX_UNIFORMS } from './fxClock';

export const GLSL_NOISE = /* glsl */ `
float hash13(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
float vnoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = mix(hash13(i), hash13(i + vec3(1.0, 0.0, 0.0)), f.x);
  float b = mix(hash13(i + vec3(0.0, 1.0, 0.0)), hash13(i + vec3(1.0, 1.0, 0.0)), f.x);
  float c = mix(hash13(i + vec3(0.0, 0.0, 1.0)), hash13(i + vec3(1.0, 0.0, 1.0)), f.x);
  float d = mix(hash13(i + vec3(0.0, 1.0, 1.0)), hash13(i + vec3(1.0, 1.0, 1.0)), f.x);
  return mix(mix(a, b, f.y), mix(c, d, f.y), f.z);
}
float fbm3(vec3 p) {
  float s = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    s += a * vnoise(p);
    p = p * 2.03 + vec3(17.1, 9.2, 3.7);
    a *= 0.5;
  }
  return s / 0.9375;
}
`;

export const GLSL_BREATH = /* glsl */ `
float breath(float t, float period) {
  return 0.5 - 0.5 * cos(6.2831853 * t / period);
}
`;

/** 片元头：common + logdepth 声明 + 共享 FX uniform（uTime / uPower） */
export const FRAG_HEAD = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform float uTime;
uniform float uPower;
`;

/** 片元尾：gl_FragColor 写完后调用 */
export const FRAG_TAIL = /* glsl */ `
#include <tonemapping_fragment>
#include <colorspace_fragment>
`;

/**
 * 标准顶点着色器：输出 vUv、vWorld（世界坐标）、vViewN（视空间法线）、vViewDir（片元 → 相机，视空间）。
 * InstancedMesh 下自动乘 instanceMatrix。
 */
export const VERT_STD = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec2 vUv;
varying vec3 vWorld;
varying vec3 vViewN;
varying vec3 vViewDir;
void main() {
  vUv = uv;
  vec4 lp = vec4(position, 1.0);
  vec3 ln = normal;
  #ifdef USE_INSTANCING
    lp = instanceMatrix * lp;
    ln = mat3(instanceMatrix) * ln;
  #endif
  vec4 wp = modelMatrix * lp;
  vWorld = wp.xyz;
  vec4 mv = viewMatrix * wp;
  vViewN = normalize(normalMatrix * ln);
  vViewDir = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
}
`;

export interface FxMaterialOpts {
  name: string;
  vertexShader?: string;
  fragmentShader: string;
  /** 额外 uniform（uTime / uPower 自动加入） */
  uniforms?: Record<string, THREE.IUniform>;
  /** 加法混合（默认 false） */
  additive?: boolean;
  transparent?: boolean;
  depthWrite?: boolean;
  side?: THREE.Side;
  toneMapped?: boolean;
}

/** 构造共享 FX 时钟的 ShaderMaterial（调用方自行缓存 / useMemo） */
export function fxMaterial(o: FxMaterialOpts): THREE.ShaderMaterial {
  const m = new THREE.ShaderMaterial({
    name: o.name,
    uniforms: { uTime: FX_UNIFORMS.uTime, uPower: FX_UNIFORMS.uPower, ...o.uniforms },
    vertexShader: o.vertexShader ?? VERT_STD,
    fragmentShader: o.fragmentShader,
    transparent: o.transparent ?? false,
    depthWrite: o.depthWrite ?? true,
    side: o.side ?? THREE.FrontSide,
    blending: o.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  m.toneMapped = o.toneMapped ?? false;
  return m;
}

/** 颜色 uniform 简写 */
export function uColor(hex: string): THREE.IUniform<THREE.Color> {
  return { value: new THREE.Color(hex) };
}
