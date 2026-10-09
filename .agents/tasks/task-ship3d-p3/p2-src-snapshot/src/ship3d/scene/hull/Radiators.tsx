/* ============================================================
   D9–D10 两侧散热翼（B3）：
   - 结构（StaticBatch）：外框 4 边、3 根纵肋、2 根带关节球的连接臂 + 斜撑、根部冷却管
   - 热光面板：6 段分段面板（段间留 0.06 缝），两翼共 12 段合成 1 个几何 + 热光 ShaderMaterial：
     uv.x 从根部（0）到翼尖（1）的流动条带（FX.radiator.bands / flowSpeed），叠加 period 呼吸，
     越近翼尖越冷、段边缘降温；强度 = mix(min, max) × uPower
   ============================================================ */
import { useMemo } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FX } from '../../fx.config';
import { DECKS, HULL, PALETTE, deckFloorY } from '../../ship.config';
import { StaticBatch } from '../batch/StaticBatch';
import { FRAG_HEAD, FRAG_TAIL, GLSL_BREATH, fxMaterial, uColor } from '../fx/glsl';

const INNER_X = HULL.radius + 0.4;
const SPAN = 6.8;
const SEGMENTS = 6;
const GAP = 0.06;
const RIBS = 3;
/** 侧面（±X）船壳面距中心距离 */
const HULL_SIDE_X = HULL.radius * Math.cos(Math.PI / 8);

const HEAT_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute float aSegV;
varying vec2 vUv;
varying float vSegV;
void main() {
  vUv = uv;
  vSegV = aSegV;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}
`;

const HEAT_FRAG = /* glsl */ `
${FRAG_HEAD}
${GLSL_BREATH}
uniform vec3 uHot, uCold;
uniform float uMin, uMax, uPeriod, uFlow, uBands;
varying vec2 vUv;
varying float vSegV;
void main() {
  #include <logdepthbuf_fragment>
  float k = breath(uTime, uPeriod);
  // 根部 → 翼尖流动条带
  float band = 0.5 + 0.5 * sin(6.2831853 * (vUv.x - uTime * uFlow) * uBands);
  // 越近翼尖越冷；段边缘（上下沿）与翼尖外沿降温
  float profile = mix(1.0, 0.35, vUv.x);
  float edge = smoothstep(0.0, 0.12, vSegV) * smoothstep(1.0, 0.88, vSegV) * smoothstep(1.0, 0.94, vUv.x);
  float heat = profile * mix(0.55, 1.0, edge) * (0.7 + 0.3 * band);
  float I = mix(uMin, uMax, k * 0.6 + band * 0.4) * uPower;
  vec3 col = mix(uCold, uHot, heat);
  gl_FragColor = vec4(col * I * heat, 1.0);
  ${FRAG_TAIL}
}
`;

/** 两翼 12 段面板合成 1 个几何：uv.x = 根部→翼尖，uv.y = 整翼高度，aSegV = 段内高度 */
function panelGeometry(y0: number, h: number): THREE.BufferGeometry {
  const segH = (h - GAP * (SEGMENTS - 1)) / SEGMENTS;
  const parts: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    for (let i = 0; i < SEGMENTS; i++) {
      const cy = y0 + i * (segH + GAP) + segH / 2;
      const g = new THREE.BoxGeometry(SPAN, segH, 0.08).toNonIndexed();
      g.translate(s * (INNER_X + SPAN / 2), cy, 0);
      const pos = g.getAttribute('position');
      const uv = g.getAttribute('uv') as THREE.BufferAttribute;
      const segV = new Float32Array(pos.count);
      for (let k = 0; k < pos.count; k++) {
        const x = pos.getX(k);
        const y = pos.getY(k);
        uv.setXY(k, (Math.abs(x) - INNER_X) / SPAN, (y - y0) / h);
        segV[k] = (y - (cy - segH / 2)) / segH;
      }
      g.setAttribute('aSegV', new THREE.BufferAttribute(segV, 1));
      parts.push(g);
    }
  }
  const merged = mergeGeometries(parts, false)!;
  for (const p of parts) p.dispose();
  merged.computeBoundingSphere();
  return merged;
}

export function Radiators() {
  const y0 = deckFloorY('D10') + 0.8;
  const h = deckFloorY('D9') + DECKS.D9.height - 0.8 - y0;
  const R = FX.radiator;

  const { geo, mat } = useMemo(
    () => ({
      geo: panelGeometry(y0, h),
      mat: fxMaterial({
        name: 'radiator:heat',
        vertexShader: HEAT_VERT,
        fragmentShader: HEAT_FRAG,
        uniforms: {
          uHot: uColor(PALETTE.radiatorHot),
          uCold: uColor('#4a0c04'),
          uMin: { value: R.min },
          uMax: { value: R.max },
          uPeriod: { value: R.period },
          uFlow: { value: R.flowSpeed },
          uBands: { value: R.bands },
        },
        side: THREE.DoubleSide,
      }),
    }),
    [y0, h, R],
  );

  const frameC = HULL.color;
  const armYs = [y0 + h * 0.25, y0 + h * 0.75];

  return (
    <group>
      <mesh geometry={geo} material={mat} userData={{ noBatch: true }} />
      <StaticBatch>
        {[-1, 1].map((s) => (
          <group key={s}>
            <group position={[s * (INNER_X + SPAN / 2), y0 + h / 2, 0]}>
              {/* 外框：上下横梁 + 根部 / 翼尖立梁 */}
              {[-1, 1].map((v) => (
                <mesh key={`h${v}`} position={[0, v * (h / 2 + 0.1), 0]}>
                  <boxGeometry args={[SPAN + 0.4, 0.2, 0.3]} />
                  <meshStandardMaterial color={frameC} metalness={0.7} roughness={0.4} />
                </mesh>
              ))}
              {[-1, 1].map((u) => (
                <mesh key={`v${u}`} position={[u * (SPAN / 2 + 0.1), 0, 0]}>
                  <boxGeometry args={[0.2, h + 0.4, 0.3]} />
                  <meshStandardMaterial color={frameC} metalness={0.7} roughness={0.4} />
                </mesh>
              ))}
              {/* 3 根纵肋（前后两面凸出） */}
              {Array.from({ length: RIBS }, (_, i) => (
                <mesh key={`r${i}`} position={[-SPAN / 2 + (SPAN / (RIBS + 1)) * (i + 1), 0, 0]}>
                  <boxGeometry args={[0.1, h, 0.22]} />
                  <meshStandardMaterial color={PALETTE.steelLight} metalness={0.75} roughness={0.4} />
                </mesh>
              ))}
              {/* 段缝处的横向压条 */}
              {Array.from({ length: SEGMENTS - 1 }, (_, i) => {
                const segH = (h - GAP * (SEGMENTS - 1)) / SEGMENTS;
                const y = -h / 2 + (i + 1) * segH + i * GAP + GAP / 2;
                return (
                  <mesh key={`s${i}`} position={[0, y, 0]}>
                    <boxGeometry args={[SPAN, 0.03, 0.16]} />
                    <meshStandardMaterial color={HULL.bandColor} metalness={0.7} roughness={0.45} />
                  </mesh>
                );
              })}
            </group>
            {/* 2 根连接臂：船壳侧关节球 → 臂 → 翼根关节球，下方加斜撑 */}
            {armYs.map((y) => {
              const x0 = s * HULL_SIDE_X;
              const x1 = s * (INNER_X - 0.05);
              const len = Math.abs(x1 - x0);
              return (
                <group key={y}>
                  <mesh position={[(x0 + x1) / 2, y, 0]} rotation={[0, 0, Math.PI / 2]}>
                    <cylinderGeometry args={[0.16, 0.16, len, 10]} />
                    <meshStandardMaterial color={PALETTE.steelLight} metalness={0.8} roughness={0.35} />
                  </mesh>
                  <mesh position={[x0, y, 0]}>
                    <sphereGeometry args={[0.3, 12, 8]} />
                    <meshStandardMaterial color={HULL.bandColor} metalness={0.7} roughness={0.4} />
                  </mesh>
                  <mesh position={[x1, y, 0]}>
                    <sphereGeometry args={[0.24, 12, 8]} />
                    <meshStandardMaterial color={HULL.bandColor} metalness={0.7} roughness={0.4} />
                  </mesh>
                  {/* 斜撑：船壳 (y − 1.2) → 翼根 (y) */}
                  <mesh position={[(x0 + x1) / 2, y - 0.6, 0]} rotation={[0, 0, -s * Math.atan2(len, 1.2)]}>
                    <cylinderGeometry args={[0.07, 0.07, Math.hypot(len, 1.2), 6]} />
                    <meshStandardMaterial color={PALETTE.steelLight} metalness={0.8} roughness={0.35} />
                  </mesh>
                  <mesh position={[x0, y - 1.2, 0]}>
                    <boxGeometry args={[0.18, 0.3, 0.3]} />
                    <meshStandardMaterial color={HULL.bandColor} metalness={0.7} roughness={0.4} />
                  </mesh>
                </group>
              );
            })}
            {/* 根部冷却管：沿翼根前后两根立管，上下端弯入船壳 */}
            {[-0.32, 0.32].map((z) => (
              <group key={z}>
                <mesh position={[s * (INNER_X - 0.3), y0 + h / 2, z]}>
                  <cylinderGeometry args={[0.09, 0.09, h, 8]} />
                  <meshStandardMaterial color="#7a5a3a" metalness={0.8} roughness={0.35} />
                </mesh>
                {[y0 + 0.1, y0 + h - 0.1].map((y) => (
                  <mesh key={y} position={[s * (HULL_SIDE_X + INNER_X - 0.3) / 2, y, z]} rotation={[0, 0, Math.PI / 2]}>
                    <cylinderGeometry args={[0.09, 0.09, INNER_X - 0.3 - HULL_SIDE_X, 8]} />
                    <meshStandardMaterial color="#7a5a3a" metalness={0.8} roughness={0.35} />
                  </mesh>
                ))}
              </group>
            ))}
          </group>
        ))}
      </StaticBatch>
    </group>
  );
}
