/* ============================================================
   03 号损毁引擎电火花：ANCHOR_spark_damaged 处 1 个 Points（FX.sparks.count 粒子，1 个 draw call）。
   着色器按 uBurstT（本次爆发已过时间）/ uSeed 生成放射状火花：方向 = normal + 随机 × spread，
   速度 speed × 随机，随时间衰减；加法混合、toneMapped=false。
   JS 只在 useFrame 里按 FX.sparks.burstInterval 随机触发爆发（写 uniform，不逐粒子），
   并让 E_Ember（烘焙版 EMIT_ember_damaged）余烬亮度随爆发闪一下。
   剖面模式随右舷引擎舱一起淡出：亮度 × STBD_FADE；完全隐藏时不提交 draw call。
   ============================================================ */
import { useFrame, useThree } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { FX } from '../../fx.config';
import { LAYERS } from '../../ship.config';
import { FRAG_HEAD, FRAG_TAIL, GLSL_NOISE, fxMaterial, uColor } from '../fx/glsl';
import { STBD_FADE } from './cutaway';
import { fxOverrides } from './fxOverrides';
import { emissiveIntensity, glbMaterialName } from './glbProcess';
import { useGlb } from './ShipModel';

const SPARK_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
${GLSL_NOISE}
attribute vec3 aRand;
uniform float uBurstT, uSeed, uDuration, uSpeed, uSpread, uSize, uViewH;
uniform vec3 uNormal;
varying float vLife;
void main() {
  float t = uBurstT;
  vec3 h = vec3(
    hash13(aRand * 13.1 + uSeed),
    hash13(aRand * 7.7 + uSeed + 3.1),
    hash13(aRand * 5.3 + uSeed + 9.7)
  ) * 2.0 - 1.0;
  float sp = uSpeed * (0.35 + 0.65 * hash13(aRand * 3.9 + uSeed + 1.3));
  vec3 dir = normalize(normalize(uNormal) + h * uSpread);
  // 每粒子寿命错开，前段飞散后段衰减
  float life = uDuration * (0.5 + 0.5 * hash13(aRand * 2.3 + uSeed + 5.1));
  vLife = t < life ? 1.0 - t / life : 0.0;
  vec3 p = position + dir * sp * t;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  float px = uSize * projectionMatrix[1][1] * uViewH * 0.5 / max(-mv.z, 0.1);
  // 远景下 0.06 m 不足 1 px：至少 3 px，保证外观机位看得见
  gl_PointSize = vLife > 0.0 ? max(px, 3.0) : 0.0;
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
}
`;

const SPARK_FRAG = /* glsl */ `
${FRAG_HEAD}
uniform vec3 uColor;
uniform float uStbdFade;
varying float vLife;
void main() {
  #include <logdepthbuf_fragment>
  if (vLife <= 0.0) discard;
  float r = length(gl_PointCoord - 0.5) * 2.0;
  float g = pow(clamp(1.0 - r, 0.0, 1.0), 1.6);
  gl_FragColor = vec4(uColor * g * vLife * 4.0 * uStbdFade, 1.0);
  ${FRAG_TAIL}
}
`;

export function DamageSparks() {
  const glb = useGlb();
  const S = FX.sparks;
  const size = useThree((s) => s.size);
  const dpr = useThree((s) => s.viewport.dpr);
  const points = useRef<THREE.Points>(null);

  const res = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(S.count * 3);
    const rnd = new Float32Array(S.count * 3);
    const a = glb.anchors.spark_damaged;
    for (let i = 0; i < S.count; i++) {
      pos.set([a.x, a.y, a.z], i * 3);
      rnd.set([Math.random(), Math.random(), Math.random()], i * 3);
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aRand', new THREE.BufferAttribute(rnd, 3));
    geo.boundingSphere = new THREE.Sphere(a.clone(), S.speed * S.burstDuration * 2 + 0.5);
    const mat = fxMaterial({
      name: 'sparks',
      vertexShader: SPARK_VERT,
      fragmentShader: SPARK_FRAG,
      uniforms: {
        uBurstT: { value: 1e3 },
        uSeed: { value: 0 },
        uDuration: { value: S.burstDuration },
        uSpeed: { value: S.speed },
        uSpread: { value: S.spread },
        uSize: { value: S.size },
        uViewH: { value: 1080 },
        uNormal: { value: new THREE.Vector3(...S.normal) },
        uColor: uColor(S.color),
        uStbdFade: STBD_FADE,
      },
      additive: true,
      transparent: true,
      depthWrite: false,
    });
    const embers = glb.emissive.filter((e) => e.name === glbMaterialName('E_Ember'));
    return { geo, mat, embers, timer: { start: -1e3, next: 0.5, now: 0 } };
  }, [glb, S]);

  useFrame((_, dt) => {
    // 爆发节奏用本地时钟：调试面板「电火花慢放」按 fxOverrides.sparkTimeScale 缩放（默认 1 = 实时）
    const tm = res.timer;
    tm.now += dt * fxOverrides.sparkTimeScale;
    const now = tm.now;
    if (now >= tm.next) {
      tm.start = now;
      tm.next = now + S.burstInterval[0] + Math.random() * (S.burstInterval[1] - S.burstInterval[0]);
      res.mat.uniforms.uSeed.value = Math.random() * 100;
    }
    const t = now - tm.start;
    res.mat.uniforms.uBurstT.value = t;
    res.mat.uniforms.uViewH.value = size.height * dpr;
    const flash = t < S.burstDuration ? 1 + S.emberFlash * (1 - t / S.burstDuration) : 1;
    for (const e of res.embers) e.material.emissiveIntensity = emissiveIntensity(e) * flash;
    if (points.current) points.current.visible = STBD_FADE.value > 0;
  });

  return <points ref={points} geometry={res.geo} material={res.mat} layers={LAYERS.GLB} renderOrder={6} />;
}
