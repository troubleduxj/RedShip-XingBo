/* ============================================================
   剖面切口描边：加载时把 shell / belly 组的不透明几何与裁切盒边界面求交（sectionSlice），
   生成 CUTAWAY.edge 宽 / 厚的实心描边条，合成 1 个 mesh（1 个 draw call）。
   - shell：z = 4.6 切面（只保留 1.0 < x < 45.5）+ x = 1.0 / 45.5 端面（只保留 z > 4.6）
   - belly：z = 2.0 切面（只保留 11.5 < x < 26.5）+ 两端面（只保留 z > 2.0）
   材质：暗钢底 + 中线誓约红自发光（FX.cutaway.edgeColor / edgeIntensity），按 CUTAWAY_REVEAL 淡入；外观模式不可见。
   ============================================================ */
import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FX } from '../../fx.config';
import { CUTAWAY, LAYERS, PALETTE } from '../../ship.config';
import { FRAG_HEAD, FRAG_TAIL, fxMaterial, uColor } from '../fx/glsl';
import { CUTAWAY_REVEAL, type CutGroup } from './cutaway';
import { edgeRibbon, sliceTriangles, type Segments } from './sectionSlice';
import { useGlb } from './ShipModel';

const EDGE_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute float aEdge;
varying float vEdge;
varying vec3 vN;
void main() {
  vEdge = aEdge;
  vN = normal;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}
`;

const EDGE_FRAG = /* glsl */ `
${FRAG_HEAD}
uniform vec3 uSteel, uLine;
uniform float uLineGain, uReveal;
varying float vEdge;
varying vec3 vN;
void main() {
  #include <logdepthbuf_fragment>
  float lit = 0.45 + 0.55 * max(dot(normalize(vN), normalize(vec3(0.3, 0.6, 1.0))), 0.0);
  float line = 1.0 - smoothstep(0.18, 0.4, abs(vEdge));
  vec3 col = uSteel * lit + uLine * line * uLineGain;
  gl_FragColor = vec4(col, uReveal);
  ${FRAG_TAIL}
}
`;

interface Cut {
  plane: THREE.Plane;
  keep: (p: THREE.Vector3) => boolean;
  /** 指向被裁掉一侧（描边条向反方向长厚度） */
  normal: THREE.Vector3;
}

function cutsFor(minZ: number, x: [number, number]): Cut[] {
  return [
    { plane: new THREE.Plane(new THREE.Vector3(0, 0, 1), -minZ), keep: (p) => p.x > x[0] && p.x < x[1], normal: new THREE.Vector3(0, 0, 1) },
    { plane: new THREE.Plane(new THREE.Vector3(1, 0, 0), -x[0]), keep: (p) => p.z > minZ, normal: new THREE.Vector3(1, 0, 0) },
    { plane: new THREE.Plane(new THREE.Vector3(1, 0, 0), -x[1]), keep: (p) => p.z > minZ, normal: new THREE.Vector3(-1, 0, 0) },
  ];
}

const CUTS: Record<CutGroup, Cut[]> = {
  shell: cutsFor(CUTAWAY.shell.minZ, CUTAWAY.shell.x),
  belly: cutsFor(CUTAWAY.belly.minZ, CUTAWAY.belly.x),
};

export function SectionEdge() {
  const glb = useGlb();
  const mesh = useRef<THREE.Mesh>(null);

  const res = useMemo(() => {
    const parts: THREE.BufferGeometry[] = [];
    let segs = 0;
    for (const group of ['shell', 'belly'] as CutGroup[]) {
      for (const cut of CUTS[group]) {
        const s: Segments = [];
        for (const g of glb.sliceSource[group]) {
          const out = sliceTriangles(g.getAttribute('position').array, cut.plane, cut.keep, g.index?.array);
          for (let i = 0; i < out.length; i++) s.push(out[i]);
        }
        if (!s.length) continue;
        segs += s.length / 6;
        parts.push(edgeRibbon(s, CUTAWAY.edge.width, CUTAWAY.edge.depth, cut.normal));
      }
    }
    const geo = parts.length ? mergeGeometries(parts, false) : null;
    if (geo && parts.length > 1) for (const p of parts) p.dispose();
    geo?.computeBoundingSphere();
    const mat = fxMaterial({
      name: 'cutaway:edge',
      vertexShader: EDGE_VERT,
      fragmentShader: EDGE_FRAG,
      uniforms: {
        uSteel: uColor(PALETTE.steel),
        uLine: uColor(FX.cutaway.edgeColor),
        uLineGain: { value: FX.cutaway.edgeIntensity },
        uReveal: CUTAWAY_REVEAL,
      },
      transparent: true,
      side: THREE.DoubleSide,
    });
    return { geo, mat, segs };
  }, [glb]);

  useFrame(() => {
    if (mesh.current) mesh.current.visible = CUTAWAY_REVEAL.value > 0.01;
  });

  if (!res.geo) return null;
  return <mesh ref={mesh} geometry={res.geo} material={res.mat} layers={LAYERS.GLB} renderOrder={2} userData={{ edgeSegments: res.segs }} visible={false} />;
}
