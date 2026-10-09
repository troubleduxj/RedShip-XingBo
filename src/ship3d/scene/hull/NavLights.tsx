/* ============================================================
   航行灯：EMI_navlights 的单独克隆材质（glbProcess.navLightMaterials，不影响共用材质的其它灯）
   按 FX.navLights period / duty 闪烁（亮 duty 比例，其余 offLevel），
   两个光晕 billboard（左舷红 / 右舷绿）合成 1 个几何，在着色器里用同一时钟同步闪烁。
   右舷绿灯装在 04 号引擎舱外端：灯体在 glb stbd 组、光晕 × STBD_FADE，剖面模式随引擎舱淡出。
   ============================================================ */
import { useFrame } from '@react-three/fiber';
import { useMemo } from 'react';
import * as THREE from 'three';
import { FX } from '../../fx.config';
import { LAYERS } from '../../ship.config';
import { FRAG_HEAD, FRAG_TAIL, fxMaterial } from '../fx/glsl';
import { STBD_FADE } from './cutaway';
import { emissiveIntensity } from './glbProcess';
import { useGlb } from './ShipModel';

const HALO_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec3 aCenter;
attribute vec3 aColor;
attribute float aStbd;
uniform float uSize, uStbdFade;
varying vec2 vUv;
varying vec3 vColor;
void main() {
  vUv = uv;
  vColor = aColor * mix(1.0, uStbdFade, aStbd);
  vec4 mv = modelViewMatrix * vec4(aCenter, 1.0);
  mv.xy += (position.xy - aCenter.xy) * uSize;
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
}
`;

const HALO_FRAG = /* glsl */ `
${FRAG_HEAD}
uniform float uPeriod, uDuty, uOff;
varying vec2 vUv;
varying vec3 vColor;
void main() {
  #include <logdepthbuf_fragment>
  float on = fract(uTime / uPeriod) < uDuty ? 1.0 : uOff;
  float r = length(vUv - 0.5) * 2.0;
  float g = pow(clamp(1.0 - r, 0.0, 1.0), 2.4);
  gl_FragColor = vec4(vColor * g * on * 2.5, 1.0);
  ${FRAG_TAIL}
}
`;

/** 与着色器一致：亮 = fract(t / period) < duty */
export function navLightOn(t: number): boolean {
  const N = FX.navLights;
  return (t / N.period) % 1 < N.duty;
}

export function NavLights() {
  const glb = useGlb();
  const N = FX.navLights;

  const res = useMemo(() => {
    const mats = [glb.navLightMaterials.port, glb.navLightMaterials.stbd].filter((m): m is THREE.MeshStandardMaterial => !!m);
    const entries = glb.emissive.filter((e) => mats.includes(e.material));
    const lights = [
      { c: glb.anchors.navlight_port, color: new THREE.Color('#FF2020'), stbd: 0 },
      { c: glb.anchors.navlight_stbd, color: new THREE.Color('#20FF60'), stbd: 1 },
    ];
    const parts = lights.map(({ c, color, stbd }) => {
      const g = new THREE.PlaneGeometry(1, 1);
      g.translate(c.x, c.y, c.z);
      const n = g.getAttribute('position').count;
      const center = new Float32Array(n * 3);
      const col = new Float32Array(n * 3);
      for (let k = 0; k < n; k++) {
        center.set([c.x, c.y, c.z], k * 3);
        col.set([color.r, color.g, color.b], k * 3);
      }
      g.setAttribute('aCenter', new THREE.BufferAttribute(center, 3));
      g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
      g.setAttribute('aStbd', new THREE.BufferAttribute(new Float32Array(n).fill(stbd), 1));
      return g;
    });
    const geo = new THREE.BufferGeometry();
    // 两个四边形直接拼接（属性一致）
    const merge = (name: string, size: number) => {
      const arrs = parts.map((p) => p.getAttribute(name).array as Float32Array);
      const out = new Float32Array(arrs.reduce((s, a) => s + a.length, 0));
      let o = 0;
      for (const a of arrs) {
        out.set(a, o);
        o += a.length;
      }
      geo.setAttribute(name, new THREE.BufferAttribute(out, size));
    };
    merge('position', 3);
    merge('uv', 2);
    merge('aCenter', 3);
    merge('aColor', 3);
    merge('aStbd', 1);
    const idx: number[] = [];
    let base = 0;
    for (const p of parts) {
      for (let i = 0; i < p.index!.count; i++) idx.push(p.index!.getX(i) + base);
      base += p.getAttribute('position').count;
      p.dispose();
    }
    geo.setIndex(idx);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3().addVectors(lights[0].c, lights[1].c).multiplyScalar(0.5), lights[0].c.distanceTo(lights[1].c) / 2 + N.haloSize);
    const mat = fxMaterial({
      name: 'nav:halo',
      vertexShader: HALO_VERT,
      fragmentShader: HALO_FRAG,
      uniforms: { uSize: { value: N.haloSize }, uPeriod: { value: N.period }, uDuty: { value: N.duty }, uOff: { value: N.offLevel }, uStbdFade: STBD_FADE },
      additive: true,
      transparent: true,
      depthWrite: false,
    });
    return { entries, geo, mat };
  }, [glb, N]);

  useFrame(({ clock }) => {
    const k = navLightOn(clock.elapsedTime) ? 1 : N.offLevel;
    for (const e of res.entries) e.material.emissiveIntensity = emissiveIntensity(e) * k;
  });

  return <mesh geometry={res.geo} material={res.mat} layers={LAYERS.GLB} renderOrder={2} />;
}
