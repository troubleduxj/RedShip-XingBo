/* ============================================================
   舰桥投票祭台全息（P5 plan §6.7）：祭台（FURNITURE bridge/altar）上方
   - 开口锥形光柱（下窄上宽，加色混合、上行扫描纹、fresnel 边缘亮），
   - 两道反向旋转的细环，
   - 4 根按 A–D 份额升降的细柱（InstancedMesh，1 个 DC）。
   投票中 / 缓冲亮（level 1），其余时间暗到 15%；level 与柱高都平滑过渡。
   数据从 stage/altarState（可变对象，联调层写）在 useFrame 里读，不触发 React 渲染。
   全部在 BASE 层：全景、楼层、舰桥舱室镜头都能看到；共 4 个 DC。
   ============================================================ */
import { useFrame } from '@react-three/fiber';
import { memo, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { FURNITURE, LAYERS, PALETTE } from '../../ship.config';
import { altarState } from '../../stage/altarState';
import { FRAG_HEAD, FRAG_TAIL, fxMaterial, uColor } from './glsl';

const ALTAR = FURNITURE.bridge!.find((f) => f.id === 'altar')!;
/** 祭台顶面（BridgeProps：台身 0.6 + 发光面 0.04）之上一点 */
const BASE_Y = ALTAR.pos[1] + 0.68;
const COLUMN = { h: 1.9, rBottom: 0.42, rTop: 0.66 };
const DIM = 0.15;
const BAR = { w: 0.07, min: 0.05, max: 1.15, r: 0.2 };

const COLUMN_FRAG = /* glsl */ `
${FRAG_HEAD}
uniform vec3 uColor;
uniform float uLevel;
varying vec2 vUv;
varying vec3 vViewN;
varying vec3 vViewDir;
void main() {
  #include <logdepthbuf_fragment>
  // CylinderGeometry uv.y：0 = 底 → 1 = 顶
  float along = pow(1.0 - vUv.y, 1.3) * smoothstep(0.0, 0.04, vUv.y);
  float scan = 0.55 + 0.45 * step(0.5, fract(vUv.y * 26.0 - uTime * 0.9));
  float edge = 0.25 + 0.75 * pow(1.0 - abs(dot(normalize(vViewN), normalize(vViewDir))), 1.2);
  float a = along * scan * edge * uLevel;
  gl_FragColor = vec4(uColor * a * 1.6, 1.0);
  ${FRAG_TAIL}
}
`;

function ringMaterial(color: string) {
  const m = new THREE.MeshBasicMaterial({ color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: DIM });
  m.toneMapped = false;
  return m;
}

export const AltarHologram = memo(function AltarHologram() {
  const res = useMemo(() => {
    const barGeo = new THREE.BoxGeometry(BAR.w, 1, BAR.w);
    barGeo.translate(0, 0.5, 0);
    const barMat = new THREE.MeshBasicMaterial({ color: PALETTE.amber, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: DIM });
    barMat.toneMapped = false;
    return {
      column: fxMaterial({
        name: 'altar:column',
        fragmentShader: COLUMN_FRAG,
        uniforms: { uColor: uColor(PALETTE.oathRed), uLevel: { value: DIM } },
        additive: true,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
      ringA: ringMaterial(PALETTE.oathRed),
      ringB: ringMaterial(PALETTE.amber),
      barGeo,
      barMat,
    };
  }, []);
  const ringA = useRef<THREE.Mesh>(null);
  const ringB = useRef<THREE.Mesh>(null);
  const bars = useRef<THREE.InstancedMesh>(null);
  const level = useRef(DIM);
  const heights = useRef([BAR.min, BAR.min, BAR.min, BAR.min]);
  const tmp = useMemo(() => new THREE.Matrix4(), []);

  useFrame((_, dt) => {
    const k = Math.min(1, dt * 4);
    level.current += ((altarState.active ? 1 : DIM) - level.current) * k;
    const L = level.current;
    (res.column.uniforms.uLevel as THREE.IUniform<number>).value = L;
    res.ringA.opacity = 0.85 * L;
    res.ringB.opacity = 0.7 * L;
    res.barMat.opacity = 0.9 * L;
    if (ringA.current) ringA.current.rotation.z += dt * 0.6;
    if (ringB.current) ringB.current.rotation.z -= dt * 0.9;
    const m = bars.current;
    if (!m) return;
    let dirty = false;
    for (let i = 0; i < 4; i++) {
      const want = BAR.min + (BAR.max - BAR.min) * (altarState.active ? altarState.shares[i] : 0);
      const h = heights.current[i] + (want - heights.current[i]) * k;
      if (Math.abs(h - heights.current[i]) > 1e-4 || !m.userData.init) {
        heights.current[i] = h;
        const a = (i * Math.PI) / 2 + Math.PI / 4;
        tmp.makeScale(1, h, 1).setPosition(Math.cos(a) * BAR.r, 0, Math.sin(a) * BAR.r);
        m.setMatrixAt(i, tmp);
        dirty = true;
      }
    }
    if (dirty) {
      m.userData.init = true;
      m.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group position={[ALTAR.pos[0], BASE_Y, ALTAR.pos[2]]} name="altar-hologram">
      <mesh position={[0, COLUMN.h / 2, 0]} material={res.column} layers={LAYERS.BASE} renderOrder={3}>
        <cylinderGeometry args={[COLUMN.rTop, COLUMN.rBottom, COLUMN.h, 32, 1, true]} />
      </mesh>
      <mesh ref={ringA} position={[0, 0.35, 0]} rotation={[Math.PI / 2, 0, 0]} material={res.ringA} layers={LAYERS.BASE} renderOrder={3}>
        <torusGeometry args={[0.5, 0.012, 6, 48]} />
      </mesh>
      <mesh ref={ringB} position={[0, 1.3, 0]} rotation={[Math.PI / 2, 0, 0]} material={res.ringB} layers={LAYERS.BASE} renderOrder={3}>
        <torusGeometry args={[0.6, 0.01, 6, 48]} />
      </mesh>
      <instancedMesh ref={bars} args={[res.barGeo, res.barMat, 4]} layers={LAYERS.BASE} frustumCulled={false} renderOrder={3} />
    </group>
  );
});
