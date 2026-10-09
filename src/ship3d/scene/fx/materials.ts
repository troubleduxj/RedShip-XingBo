/* ============================================================
   共享着色器材质工厂（按参数缓存，uniform 时间引用 FX_UNIFORMS）
   crtMaterial：CRT 终端屏——扫描线 + 按世界坐标哈希相位的微闪 + 沿 uv.y 滚动的程序化文字行。
   相位由片元的世界坐标（modelMatrix × position）做平滑值噪声得到：合批后 modelMatrix 是
   batch 根、position 已含各屏偏移，结果与未合批一致；同一块屏内相位缓变、不同屏之间错开。
   不需要逐屏 JS 材质，所以同色同强度的屏可以被 StaticBatch 合成一个 draw call。
   ============================================================ */
import * as THREE from 'three';
import { FX } from '../../fx.config';
import { FX_UNIFORMS } from './fxClock';

const CRT_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec2 vUv;
varying vec3 vWorld;
void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
  #include <logdepthbuf_vertex>
}
`;

const CRT_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform float uTime;
uniform vec3 uColor;
uniform float uIntensity;
uniform float uAmp;
uniform float uFreq;
uniform float uScan;
uniform float uScroll;
varying vec2 vUv;
varying vec3 vWorld;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float hash13(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
/** 三线性值噪声：格点哈希 + 平滑插值（连续，屏内无接缝） */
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

const float ROWS = 9.0;
const float COLS = 26.0;

void main() {
  #include <logdepthbuf_fragment>
  // 闪烁：两路正弦叠加近似随机微闪，相位来自世界坐标（4 m 格点值噪声）
  float phase = 6.2831853 * vnoise(vWorld * 0.25 + 17.0);
  float t = uTime * uFreq + phase;
  float flick = 1.0 + uAmp * (sin(t) * 0.6 + sin(t * 2.71 + 1.3) * 0.4);

  // 扫描线：远处 / 小屏时按屏幕导数淡出，避免摩尔纹
  float sl = vUv.y * uScan;
  float slFade = clamp(1.0 - fwidth(sl) * 1.5, 0.0, 1.0);
  float scan = 1.0 - 0.12 * slFade * (0.5 + 0.5 * sin(sl * 6.2831853));

  // 滚动文字行：行内随机长度、随机断词的字符块。
  // 文本种子取 4 m 世界格点哈希，让不同位置的屏内容与滚动进度错开（跨格的大屏会分成两段文字，可接受）
  float seed = floor(hash13(floor(vWorld * 0.25) + 5.0) * 997.0);
  float y = vUv.y + uTime * uScroll + seed * 0.37;
  float row = floor(y * ROWS);
  float fy = fract(y * ROWS);
  float len = 0.2 + 0.72 * hash12(vec2(row, seed + 3.7));
  float blank = step(0.8, hash12(vec2(row, seed + 9.1)));
  float col = floor(vUv.x * COLS);
  float fx = fract(vUv.x * COLS);
  float on = step(0.06, vUv.x) * step(vUv.x, len) * (1.0 - blank);
  on *= step(0.28, hash12(vec2(col + seed, row)));
  on *= step(0.22, fy) * step(fy, 0.78) * step(0.1, fx) * step(fx, 0.9);
  // 字块太小（远景）时退化为均值，避免闪烁噪点
  // （字块宽 ≲ 2 px 时完全退化为均匀发光，远景与 P1 的均匀屏一致）
  float txFade = clamp(1.0 - max(fwidth(vUv.x * COLS), fwidth(y * ROWS)) * 1.6, 0.0, 1.0);
  float text = mix(0.3, on, txFade);

  float lum = mix(0.8, 1.6, text) * scan * flick;
  gl_FragColor = vec4(uColor * uIntensity * lum, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const crtCache = new Map<string, THREE.ShaderMaterial>();

/** CRT 屏材质：同色同强度共用一个实例（不要 dispose，全局缓存） */
export function crtMaterial(color: string, intensity: number): THREE.ShaderMaterial {
  const key = `${color}|${intensity}`;
  let m = crtCache.get(key);
  if (!m) {
    const { amp, freq, scanlines, scrollSpeed } = FX.screen;
    m = new THREE.ShaderMaterial({
      name: `crt:${key}`,
      uniforms: {
        uTime: FX_UNIFORMS.uTime,
        uColor: { value: new THREE.Color(color) },
        uIntensity: { value: intensity },
        uAmp: { value: amp },
        uFreq: { value: freq },
        uScan: { value: scanlines },
        uScroll: { value: scrollSpeed },
      },
      vertexShader: CRT_VERT,
      fragmentShader: CRT_FRAG,
      toneMapped: false,
      // 屏面与背后边框 / 墙板只隔 5 mm，远景深度精度不足会 z-fighting（P1 已有斜三角缺块）：把屏面深度往前拉
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
    });
    crtCache.set(key, m);
  }
  return m;
}
