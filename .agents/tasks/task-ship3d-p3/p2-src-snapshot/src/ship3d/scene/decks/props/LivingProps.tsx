/* ============================================================
   生活区道具：D3 垂直农场、D4 厨房｜餐厅（誓约墙）、D5 医疗舱｜心理咨询室、D6 船员舱
   FEAT-004 C4：
   - D3 种植架滴灌管；补光灯 InstancedMesh 共享材质按 FX.hydro 呼吸（每帧改 1 次）；
     水雾 Points（FX.hydro.mistCount，uTime 着色器上升 / 漂移 / 淡出，加法混合）。
   - D4 复古灶台 / 排风罩 / 调料架；长桌长凳 + 吊灯；誓约墙文字「船不灭 · 人不绝 · 薪火不熄」；
     6 盏誓约灯共享 uTime 呼吸着色器（可合批）。
   - D5 诊疗床 / 扫描拱 / 输液架、青色心电波形监护屏（uTime 着色器）、药品柜；疏导室沙发 / 落地灯 / 书架。
   - D6 每人的个人物件、图集铭牌、床头钨丝灯。
   家具位置全部取 FURNITURE（furn()）。
   ============================================================ */
import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { CREW } from '../../../crew.config';
import { FX } from '../../../fx.config';
import { FURNITURE, PALETTE, ROOMS, furn, furnCenter, type CrewId } from '../../../ship.config';
import { FRAG_HEAD, FRAG_TAIL, GLSL_BREATH, fxMaterial, uColor } from '../../fx/glsl';
import { textTexture } from '../../textures/procedural';
import { Label, WallLamp } from '../decor';
import { B, Cy, Sp, UNIT_BOX, mat } from '../primitives';
import { Screen } from '../Screen';

const STEEL = '#3d4656';
const WARM = '#5a4532';
const CHROME = '#c9cdd3';

/* ---------------- D3 垂直农场 ---------------- */

/** 水雾：每粒子按 aSeed 错相，沿 y 上升 uHeight 后循环；横向缓慢漂移；寿命两端淡出 */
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

/** 垂直农场：多层种植架（叶块 / 栽培槽 / 补光灯带各 1 个 InstancedMesh）+ 滴灌管 + 水雾 */
export function HydroProps() {
  const leaves = useRef<THREE.InstancedMesh>(null);
  const trays = useRef<THREE.InstancedMesh>(null);
  const grow = useRef<THREE.InstancedMesh>(null);
  const growMat = useRef<THREE.MeshStandardMaterial>(null);
  const racks = useMemo(
    () =>
      (['rack_l', 'rack_r', 'rack_bl', 'rack_br'] as const).map((id) => {
        // 家具包围盒长边 = 托盘长度 + 两端立柱（0.1）
        const f = furn('hydro', id);
        const alongX = f.size[0] > f.size[2];
        // 朝舱内（种植架正面）的单位方向
        const front: [number, number] = alongX ? [0, 1] : [f.pos[0] < 0 ? 1 : -1, 0];
        return { x: f.pos[0], z: f.pos[2], len: (alongX ? f.size[0] : f.size[2]) - 0.1, alongX, front };
      }),
    [],
  );
  const bench = furn('hydro', 'bench');
  const tank = furn('hydro', 'tank');
  const shelves = [0.6, 1.65, 2.7, 3.75, 4.7];
  const count = racks.length * shelves.length;

  const mist = useMemo(() => {
    const { mistCount, mistRise, mistSway } = FX.hydro;
    const pos = new Float32Array(mistCount * 3);
    const seed = new Float32Array(mistCount);
    let s = 7;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < mistCount; i++) {
      const r = racks[i % racks.length];
      const t = (rnd() - 0.5) * r.len * 0.9;
      const y = shelves[Math.floor(rnd() * shelves.length)] + 0.35;
      const off = 0.3 + rnd() * 0.25;
      const x = r.alongX ? r.x + t : r.x + r.front[0] * off;
      const z = r.alongX ? r.z + r.front[1] * off : r.z + t;
      pos.set([x, y, z], i * 3);
      seed[i] = rnd();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    const material = fxMaterial({
      name: 'hydro:mist',
      vertexShader: MIST_VERT,
      fragmentShader: MIST_FRAG,
      uniforms: {
        uRise: { value: mistRise },
        uSwayX: { value: mistSway.freqX },
        uSwayZ: { value: mistSway.freqZ },
        uSwayAmp: { value: mistSway.amp },
        uHeight: { value: 0.9 },
        uSize: { value: 0.22 },
        uViewHalf: { value: 540 },
        uColor: uColor('#d8ffe8'),
        uIntensity: { value: 0.32 },
      },
      additive: true,
      transparent: true,
      depthWrite: false,
    });
    return { geo, material };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [racks]);

  useLayoutEffect(() => {
    const o = new THREE.Object3D();
    let i = 0;
    for (const r of racks) {
      for (const y of shelves) {
        const sx = r.alongX ? r.len : 0.8;
        const sz = r.alongX ? 0.8 : r.len;
        o.position.set(r.x, y, r.z);
        o.scale.set(sx, 0.08, sz);
        o.updateMatrix();
        trays.current!.setMatrixAt(i, o.matrix);
        o.position.set(r.x, y + 0.22, r.z);
        o.scale.set(sx * 0.92, 0.36, sz * 0.8);
        o.updateMatrix();
        leaves.current!.setMatrixAt(i, o.matrix);
        // 补光灯带挂在上一层托盘底部
        o.position.set(r.x, y + 0.92, r.z);
        if (r.alongX) o.scale.set(sx * 0.85, 0.04, 0.12);
        else o.scale.set(0.12, 0.04, sz * 0.85);
        o.updateMatrix();
        grow.current!.setMatrixAt(i, o.matrix);
        i++;
      }
    }
    for (const m of [trays, leaves, grow]) m.current!.instanceMatrix.needsUpdate = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [racks]);

  useFrame(({ clock, gl }) => {
    // 补光呼吸：共享材质每帧改一次
    const { growPeriod, growMin, growMax } = FX.hydro;
    const k = 0.5 - 0.5 * Math.cos((clock.elapsedTime * 2 * Math.PI) / growPeriod);
    if (growMat.current) growMat.current.emissiveIntensity = growMin + (growMax - growMin) * k;
    mist.material.uniforms.uViewHalf.value = gl.domElement.height / 2;
  });

  return (
    <group>
      <instancedMesh ref={trays} args={[UNIT_BOX, undefined, count]}>
        <meshStandardMaterial color={STEEL} metalness={0.6} roughness={0.5} />
      </instancedMesh>
      <instancedMesh ref={leaves} args={[UNIT_BOX, undefined, count]}>
        <meshStandardMaterial color="#3d7a1f" emissive={PALETTE.hydroGreen} emissiveIntensity={0.55} toneMapped={false} roughness={0.9} />
      </instancedMesh>
      <instancedMesh ref={grow} args={[UNIT_BOX, undefined, count]}>
        <meshStandardMaterial ref={growMat} color="#222" emissive="#ff5fd2" emissiveIntensity={2.2} toneMapped={false} />
      </instancedMesh>
      {/* 立柱 */}
      {racks.flatMap((r, k) => {
        const half = r.len / 2;
        const ends = r.alongX ? [[r.x - half, r.z], [r.x + half, r.z]] : [[r.x, r.z - half], [r.x, r.z + half]];
        return ends.map(([x, z], j) => <B key={`${k}${j}`} p={[x, 2.8, z]} s={[0.1, 5.6, 0.1]} c={STEEL} metal={0.8} rough={0.3} />);
      })}
      {/* 滴灌：每层托盘正面一根横管 + 每架一端竖向供水管 */}
      {racks.flatMap((r, k) => {
        const fx = r.front[0] * 0.38;
        const fz = r.front[1] * 0.38;
        const half = r.len / 2;
        const rot: [number, number, number] = r.alongX ? [0, 0, Math.PI / 2] : [Math.PI / 2, 0, 0];
        const feed: [number, number] = r.alongX ? [r.x + half - 0.12, r.z + fz] : [r.x + fx, r.z + half - 0.12];
        return [
          ...shelves.map((y) => <Cy key={`drip${k}${y}`} p={[r.x + fx, y + 0.5, r.z + fz]} rad={0.016} h={r.len * 0.94} c="#2f3a34" r={rot} metal={0.8} rough={0.3} />),
          <Cy key={`feed${k}`} p={[feed[0], 2.7, feed[1]]} rad={0.035} h={4.3} c="#2f3a34" metal={0.8} rough={0.3} />,
        ];
      })}
      {/* 长凳与水培罐 */}
      <B p={furnCenter(bench)} s={bench.size} c={WARM} />
      <Cy p={furnCenter(tank)} rad={tank.size[0] / 2} h={tank.size[1]} c="#3f6f7a" e={PALETTE.medCyan} ei={0.25} />
      <Cy p={[tank.pos[0], tank.size[1] + 0.05, tank.pos[2]]} rad={tank.size[0] / 2 + 0.02} h={0.1} c={STEEL} />
      {[0.5, 1.5].map((y) => (
        <Cy key={y} p={[tank.pos[0], y, tank.pos[2]]} rad={tank.size[0] / 2 + 0.03} h={0.06} c={STEEL} metal={0.8} rough={0.3} />
      ))}
      {/* 水雾（不进合批：Points + 加法混合） */}
      <points geometry={mist.geo} material={mist.material} frustumCulled={false} renderOrder={3} />
    </group>
  );
}

/* ---------------- D4 厨房 / 餐厅 ---------------- */

export function GalleyProps() {
  const stove = furn('galley', 'stove');
  const prep = furn('galley', 'prep');
  const fridge = furn('galley', 'fridge');
  const [, , sz] = stove.size;
  const front = sz / 2;
  return (
    <group>
      {/* 复古灶台：柜体 + 台面 + 灶圈 + 烤箱门（橙色视窗）+ 旋钮排 + 抽屉拉手 + 汤锅 */}
      <group position={stove.pos}>
        <B p={[0, stove.size[1] / 2, 0]} s={stove.size} c="#4a4038" />
        <B p={[0, 0.92, 0]} s={[stove.size[0] + 0.1, 0.05, stove.size[2] + 0.05]} c="#6b7280" metal={0.8} rough={0.3} />
        {[-0.9, 0.1].map((x) => (
          <mesh key={x} position={[x, 0.96, 0.1]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.16, 0.24, 16]} />
            <meshBasicMaterial color="#ff6a1f" toneMapped={false} />
          </mesh>
        ))}
        <B p={[-0.4, 0.42, front + 0.015]} s={[1.1, 0.55, 0.03]} c="#2e2a26" metal={0.6} rough={0.4} />
        <B p={[-0.4, 0.44, front + 0.032]} s={[0.66, 0.24, 0.01]} c="#111" e="#ff6a1f" ei={0.5} />
        <B p={[-0.4, 0.76, front + 0.05]} s={[0.8, 0.035, 0.035]} c={CHROME} metal={0.8} rough={0.3} />
        {[0, 1, 2, 3, 4].map((i) => (
          <Cy key={i} p={[0.55 + i * 0.22, 0.78, front + 0.03]} rad={0.045} h={0.05} c="#111" r={[Math.PI / 2, 0, 0]} metal={0.8} rough={0.3} />
        ))}
        {[0.35, 0.55].map((y) => (
          <B key={y} p={[1.0, y, front + 0.02]} s={[0.7, 0.025, 0.025]} c={CHROME} metal={0.8} rough={0.3} />
        ))}
        <Cy p={[0.1, 1.07, 0.1]} rad={0.2} h={0.22} c="#8a8f98" metal={0.8} rough={0.3} />
        <B p={[0.36, 1.12, 0.1]} s={[0.14, 0.03, 0.04]} c="#111" metal={0.8} rough={0.3} />
      </group>
      {/* 吊柜 + 排风罩（双层收口 + 罩下灯） */}
      <B p={[-5.1, 2.6, -4.15]} s={[3.8, 0.8, 0.5]} c="#3a3229" />
      <B p={[-5.5, 2.1, -4.0]} s={[1.0, 0.24, 0.6]} c="#6b7280" metal={0.8} rough={0.3} />
      <B p={[-5.5, 1.95, -3.98]} s={[1.3, 0.1, 0.76]} c="#6b7280" metal={0.8} rough={0.3} />
      <B p={[-5.5, 1.895, -3.98]} s={[0.8, 0.02, 0.3]} c="#111" e={PALETTE.tungsten} ei={2.4} />
      {/* 调料架（两层 × 4 罐） */}
      {[1.3, 1.65].flatMap((y, k) => [
        <B key={`sh${y}`} p={[-6.6, y, -4.26]} s={[0.66, 0.03, 0.16]} c={WARM} />,
        ...['#9a2a1a', '#c89a2a', '#5a3a1a', '#4a6a2a'].map((c, i) => (
          <Cy key={`jar${k}${i}`} p={[-6.84 + i * 0.16, y + 0.07, -4.25]} rad={0.035} h={0.11} c={c} metal={0.2} rough={0.6} />
        )),
      ])}
      {/* 挂杆 + 炊具 */}
      <B p={[-4.3, 1.62, -4.3]} s={[0.8, 0.025, 0.025]} c={CHROME} metal={0.8} rough={0.3} />
      {[-4.55, -4.3, -4.05].map((x, i) => (
        <B key={x} p={[x, 1.45 - i * 0.03, -4.29]} s={[0.04, 0.3 + i * 0.05, 0.02]} c={CHROME} metal={0.8} rough={0.3} />
      ))}
      {/* 侧备餐台 */}
      <B p={furnCenter(prep)} s={prep.size} c="#4a4038" />
      <B p={[prep.pos[0], prep.size[1] + 0.02, prep.pos[2]]} s={[prep.size[0] + 0.05, 0.04, prep.size[2] + 0.05]} c="#6b7280" metal={0.8} rough={0.3} />
      {/* 冷藏柜 */}
      <B p={furnCenter(fridge)} s={fridge.size} c={CHROME} metal={0.4} rough={0.4} />
      <B p={[fridge.pos[0] + 0.4, 1.2, fridge.pos[2] + 0.47]} s={[0.05, 0.6, 0.05]} c="#111" e={PALETTE.medCyan} ei={1.5} />
      <B p={[fridge.pos[0], 1.9, fridge.pos[2] + 0.46]} s={[0.7, 0.1, 0.02]} c="#2a2f38" metal={0.6} rough={0.5} />
      <Screen p={[-3.4, 1.9, -4.32]} size={[0.6, 0.4]} color={PALETTE.amber} />
    </group>
  );
}

/** 誓约灯：6 盏共享一个 uTime 呼吸着色器（FX.oathLight，与 P1 JS 公式一致），不透明可合批 */
const OATH_LAMP_FRAG = /* glsl */ `
${FRAG_HEAD}
${GLSL_BREATH}
uniform vec3 uColor;
uniform float uPeriod, uMin, uMax;
varying vec3 vViewN;
varying vec3 vViewDir;
void main() {
  #include <logdepthbuf_fragment>
  float I = mix(uMin, uMax, breath(uTime, uPeriod));
  float c = pow(abs(dot(normalize(vViewN), normalize(vViewDir))), 2.0);
  vec3 col = mix(uColor, vec3(1.0, 0.75, 0.7), c * 0.3);
  gl_FragColor = vec4(col * I * (0.7 + 0.3 * c), 1.0);
  ${FRAG_TAIL}
}
`;

let oathLampCache: THREE.ShaderMaterial | null = null;
function oathLampMaterial(): THREE.ShaderMaterial {
  if (!oathLampCache) {
    const { period, min, max } = FX.oathLight;
    oathLampCache = fxMaterial({
      name: 'oath:wallLamp',
      fragmentShader: OATH_LAMP_FRAG,
      uniforms: { uColor: uColor(PALETTE.oathRed), uPeriod: { value: period }, uMin: { value: min }, uMax: { value: max } },
    });
  }
  return oathLampCache;
}

export const OATH_TEXT = '船不灭 · 人不绝 · 薪火不熄';

let oathTextCache: { mat: THREE.MeshStandardMaterial; aspect: number } | null = null;
/** 誓约墙文字：canvas 文字贴图，红金自发光（alphaTest 不透明队列） */
function oathText() {
  if (!oathTextCache) {
    const { texture, aspect } = textTexture(OATH_TEXT, { size: 96, color: '#ffffff', weight: 'bold', padding: 24 });
    const mat = new THREE.MeshStandardMaterial({ color: '#ffd27a', map: texture, emissive: '#ffb347', emissiveMap: texture, emissiveIntensity: 1.5, alphaTest: 0.5, metalness: 0.3, roughness: 0.5 });
    mat.toneMapped = false;
    oathTextCache = { mat, aspect };
  }
  return oathTextCache;
}

const OATH_SPHERE = new THREE.SphereGeometry(1, 12, 10);

/** 餐厅：长桌 + 长凳 + 吊灯；誓约墙（红墙板 + 誓词 + 6 盏呼吸誓约灯 + 6 条船员色签名条） */
export function MessProps() {
  const wallX = 4.6;
  const table = furn('mess', 'table');
  const lamp = useMemo(() => oathLampMaterial(), []);
  const text = useMemo(() => oathText(), []);
  const h = 4 - 0.3;
  const textH = 0.4;
  return (
    <group>
      {/* 长桌（桌面顶 = 家具高度） */}
      <group position={table.pos}>
        <B p={[0, table.size[1] - 0.04, 0]} s={[table.size[0], 0.08, table.size[2]]} c="#6b5640" />
        <B p={[0, table.size[1] - 0.1, 0]} s={[table.size[0] - 0.1, 0.04, table.size[2] - 0.1]} c={STEEL} metal={0.8} rough={0.3} />
        <B p={[0, 0.37, -1.2]} s={[0.8, 0.7, 0.1]} c={STEEL} />
        <B p={[0, 0.37, 1.2]} s={[0.8, 0.7, 0.1]} c={STEEL} />
        <Sp p={[0, 0.95, 0]} rad={0.12} c="#fff" e={PALETTE.tungsten} ei={3} />
        {/* 餐盘与杯 */}
        {[-0.9, 0.5].flatMap((z) =>
          [-0.3, 0.3].map((x) => <Cy key={`pl${x}${z}`} p={[x, table.size[1] + 0.01, z]} rad={0.13} h={0.015} c="#d8d0c0" metal={0.2} rough={0.5} />),
        )}
        {[-0.5, 0.9].map((z) => (
          <Cy key={`cup${z}`} p={[0.3, table.size[1] + 0.05, z]} rad={0.04} h={0.09} c="#8a8f98" metal={0.8} rough={0.3} />
        ))}
      </group>
      {/* 长凳（座面 + 两端腿） */}
      {(['bench_l', 'bench_r'] as const).map((id) => {
        const f = furn('mess', id);
        const half = f.size[2] / 2 - 0.15;
        return (
          <group key={id} position={f.pos}>
            <B p={[0, f.size[1] - 0.03, 0]} s={[f.size[0], 0.06, f.size[2]]} c="#6b5640" />
            {[-half, half].map((z) => (
              <B key={z} p={[0, (f.size[1] - 0.06) / 2, z]} s={[f.size[0] - 0.08, f.size[1] - 0.06, 0.06]} c={STEEL} metal={0.8} rough={0.3} />
            ))}
          </group>
        );
      })}
      {/* 吊灯 ×2（吊线 + 金属灯罩 + 钨丝灯泡）：灯罩底 ≥ 2.9，高于誓约墙机位看誓词 / 誓约灯的视线 */}
      {[-1.1, 0.3].map((z) => (
        <group key={z} position={[table.pos[0], 0, z]}>
          <B p={[0, (h + 3.1) / 2, 0]} s={[0.015, h - 3.1, 0.015]} c="#111" metal={0.8} rough={0.3} />
          <mesh position={[0, 3.0, 0]} material={mat('#6a5a3a', undefined, 1, 0.8, 0.3)}>
            <cylinderGeometry args={[0.07, 0.26, 0.2, 12, 1, true]} />
          </mesh>
          <Cy p={[0, 3.11, 0]} rad={0.07} h={0.03} c="#6a5a3a" metal={0.8} rough={0.3} />
          <Sp p={[0, 2.93, 0]} rad={0.07} c="#fff" e={PALETTE.tungsten} ei={3} />
        </group>
      ))}
      {/* 誓约墙 */}
      <B p={[wallX, 2.0, -4.32]} s={[4.4, 2.4, 0.08]} c="#3a0a10" e={PALETTE.oathRed} ei={0.35} />
      <B p={[wallX, 3.25, -4.3]} s={[4.6, 0.1, 0.12]} c={STEEL} metal={0.8} rough={0.3} />
      <B p={[wallX, 0.75, -4.3]} s={[4.6, 0.1, 0.12]} c={STEEL} metal={0.8} rough={0.3} />
      <mesh position={[wallX, 2.17, -4.27]} material={text.mat}>
        <planeGeometry args={[textH * text.aspect, textH]} />
      </mesh>
      {CREW.map((c, i) => {
        const x = wallX - 1.85 + i * 0.74;
        return (
          <group key={c.id}>
            {/* 誓约灯：共享 uTime 呼吸着色器 */}
            <mesh geometry={OATH_SPHERE} material={lamp} position={[x, 2.75, -4.24]} scale={0.14} />
            <Cy p={[x, 2.75, -4.27]} rad={0.19} h={0.04} c={STEEL} r={[Math.PI / 2, 0, 0]} metal={0.8} rough={0.3} />
            <B p={[x, 1.6, -4.25]} s={[0.5, 0.08, 0.03]} c="#111" e={c.color} ei={1.6} />
          </group>
        );
      })}
    </group>
  );
}

/* ---------------- D5 医疗舱 / 心理咨询室 ---------------- */

/**
 * 心电监护屏：上半心电（P-QRS-T），下半血氧脉搏波；扫描头沿 x 循环写入，身后余辉衰减、前方留空白；
 * 背景网格 + 扫描线。uTime 驱动，不透明可合批。
 */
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

let waveCache: THREE.ShaderMaterial | null = null;
function waveMaterial(): THREE.ShaderMaterial {
  if (!waveCache) {
    waveCache = fxMaterial({ name: 'med:wave', fragmentShader: WAVE_FRAG, uniforms: { uColor: uColor(PALETTE.medCyan), uIntensity: { value: 1.25 }, uSweep: { value: FX.medMonitor.sweep } } });
    // 屏面与边框间距小：深度前拉，防 z-fighting（同 crtMaterial）
    waveCache.polygonOffset = true;
    waveCache.polygonOffsetFactor = -2;
    waveCache.polygonOffsetUnits = -4;
  }
  return waveCache;
}

export function MedbayProps() {
  const bed = furn('medbay', 'bed');
  const desk = furn('medbay', 'desk');
  const cab = furn('medbay', 'cabinet');
  const iv = furn('medbay', 'iv_stand');
  const wave = useMemo(() => waveMaterial(), []);
  const cabFace = cab.pos[0] + cab.size[0] / 2;
  return (
    <group>
      {/* 诊疗床 + 枕头 + 床腿 + 扫描拱（两侧立柱） */}
      <group position={bed.pos}>
        <B p={[0, bed.size[1] / 2 + 0.1, 0]} s={[bed.size[0], bed.size[1] - 0.2, bed.size[2]]} c="#cfd6de" metal={0.3} rough={0.4} />
        {[-1, 1].flatMap((sx) => [-1, 1].map((sz) => <B key={`lg${sx}${sz}`} p={[sx * (bed.size[0] / 2 - 0.1), 0.1, sz * (bed.size[2] / 2 - 0.1)]} s={[0.08, 0.2, 0.08]} c={STEEL} metal={0.8} rough={0.3} />))}
        <B p={[0, 0.74, 0]} s={[2.0, 0.08, 0.85]} c="#e8f4f2" e={PALETTE.medCyan} ei={0.15} />
        <B p={[-0.82, 0.82, 0]} s={[0.32, 0.08, 0.6]} c="#f2f4f6" metal={0.1} rough={0.8} />
        <mesh position={[0, 0.75, 0]} rotation={[0, Math.PI / 2, 0]}>
          <torusGeometry args={[0.85, 0.07, 8, 24, Math.PI]} />
          <meshStandardMaterial color="#222" emissive={PALETTE.medCyan} emissiveIntensity={2.2} toneMapped={false} />
        </mesh>
        {[-0.85, 0.85].map((z) => (
          <B key={z} p={[0, 0.375, z]} s={[0.14, 0.75, 0.14]} c={STEEL} metal={0.8} rough={0.3} />
        ))}
      </group>
      {/* 输液架 */}
      <group position={iv.pos}>
        <Cy p={[0, 0.03, 0]} rad={iv.size[0] / 2} h={0.06} c={STEEL} metal={0.8} rough={0.3} />
        <Cy p={[0, iv.size[1] / 2, 0]} rad={0.02} h={iv.size[1]} c={CHROME} metal={0.8} rough={0.3} />
        <B p={[0, iv.size[1] - 0.05, 0]} s={[0.3, 0.02, 0.02]} c={CHROME} metal={0.8} rough={0.3} />
        <B p={[0.12, iv.size[1] - 0.22, 0]} s={[0.1, 0.18, 0.04]} c="#dff6f2" e={PALETTE.medCyan} ei={0.4} />
      </group>
      {/* 心电监护屏（青色波形着色器）+ 十字标 */}
      <group position={[-3.6, 2.0, -4.32]}>
        <B p={[0, 0, -0.03]} s={[1.34, 0.94, 0.05]} c="#1b2029" metal={0.7} rough={0.4} />
        <mesh material={wave}>
          <planeGeometry args={[1.2, 0.8]} />
        </mesh>
      </group>
      <B p={[-6.6, 2.6, -4.33]} s={[0.5, 0.14, 0.04]} c="#111" e={PALETTE.medCyan} ei={2} />
      <B p={[-6.6, 2.6, -4.33]} s={[0.14, 0.5, 0.04]} c="#111" e={PALETTE.medCyan} ei={2} />
      {/* 医护台 */}
      <B p={furnCenter(desk)} s={desk.size} c="#a9b3bf" metal={0.3} rough={0.5} />
      <Screen p={[desk.pos[0], 1.05, desk.pos[2] - 0.15]} size={[0.7, 0.4]} r={[-0.3, 0, 0]} color={PALETTE.medCyan} frame={false} />
      {/* 药品柜：柜体 + 发光柜门条 + 两层药架与药瓶 + 顶部红十字 */}
      <B p={furnCenter(cab)} s={cab.size} c="#d6dde5" metal={0.3} rough={0.4} />
      <B p={[cab.pos[0] + 0.27, 1.6, cab.pos[2]]} s={[0.04, 0.6, 1.2]} c="#111" e={PALETTE.medCyan} ei={0.8} />
      {[0.55, 0.95].flatMap((y, k) => [
        <B key={`ms${y}`} p={[cabFace + 0.04, y, cab.pos[2]]} s={[0.08, 0.025, cab.size[2] - 0.1]} c={STEEL} metal={0.8} rough={0.3} />,
        ...[0, 1, 2, 3, 4, 5].map((i) => (
          <Cy key={`bt${k}${i}`} p={[cabFace + 0.045, y + 0.07, cab.pos[2] - 0.6 + i * 0.24]} rad={0.035} h={0.11 + (i % 3) * 0.03} c={['#f2f4f6', '#c89a2a', '#9a2a1a'][(i + k) % 3]} metal={0.2} rough={0.5} />
        )),
      ])}
      <B p={[cabFace + 0.01, 2.0, cab.pos[2]]} s={[0.02, 0.3, 0.09]} c="#111" e={PALETTE.oathRed} ei={1.5} />
      <B p={[cabFace + 0.01, 2.0, cab.pos[2]]} s={[0.02, 0.09, 0.3]} c="#111" e={PALETTE.oathRed} ei={1.5} />
    </group>
  );
}

const BOOK_COLORS = ['#7a2a22', '#2a4a6a', '#6a5a2a', '#3a5a3a', '#5a3a5a', '#8a6a3a', '#2a2f38'];

export function CounselProps() {
  const tea = furn('counsel', 'tea_table');
  const shelf = furn('counsel', 'bookshelf');
  const sofa = furn('counsel', 'sofa');
  const lamp = furn('counsel', 'floor_lamp');
  const chair = (id: string, rotY: number) => (
    <group key={id} position={furn('counsel', id).pos} rotation={[0, rotY, 0]}>
      <B p={[0, 0.3, 0]} s={[0.9, 0.5, 0.8]} c="#7a4a2a" rough={0.9} metal={0.1} />
      <B p={[0, 0.8, -0.35]} s={[0.9, 0.7, 0.18]} c="#7a4a2a" rough={0.9} metal={0.1} />
      <B p={[-0.45, 0.6, 0]} s={[0.14, 0.3, 0.8]} c="#6a3e22" rough={0.9} metal={0.1} />
      <B p={[0.45, 0.6, 0]} s={[0.14, 0.3, 0.8]} c="#6a3e22" rough={0.9} metal={0.1} />
    </group>
  );
  // 书脊：确定性宽度 / 高度 / 颜色，铺满每层
  const books = useMemo(() => {
    const out: { x: number; y: number; w: number; h: number; c: string }[] = [];
    const len = shelf.size[0] - 0.2;
    [0.42, 1.12, 1.82].forEach((y, row) => {
      let x = -len / 2;
      let i = row * 7;
      while (x < len / 2 - 0.12) {
        const w = 0.05 + ((i * 37) % 7) * 0.012;
        const h = 0.2 + ((i * 53) % 5) * 0.03;
        if ((i * 13) % 11 !== 0) out.push({ x: x + w / 2, y: y + h / 2, w, h, c: BOOK_COLORS[(i * 5) % BOOK_COLORS.length] });
        x += w + 0.008;
        i++;
      }
    });
    return out;
  }, [shelf.size]);
  return (
    <group>
      <Cy p={[4.7, 0.01, -0.5]} rad={1.7} h={0.02} c="#5a2e22" rough={1} metal={0} />
      {chair('armchair_1', 0.5)}
      {chair('armchair_2', -0.5)}
      {/* 小茶几 + 台灯 */}
      <group position={tea.pos}>
        <Cy p={[0, tea.size[1] / 2, 0]} rad={tea.size[0] / 2} h={tea.size[1]} c={WARM} />
        <Cy p={[0, 0.85, 0]} rad={0.04} h={0.5} c={STEEL} />
        <Sp p={[0, 1.15, 0]} rad={0.16} c="#fff" e={PALETTE.tungsten} ei={4} />
      </group>
      {/* 书架：柜体 + 隔板 + 书脊 */}
      <B p={furnCenter(shelf)} s={shelf.size} c="#4a3828" />
      {[0.4, 1.1, 1.8].map((y) => (
        <B key={y} p={[shelf.pos[0], y, shelf.pos[2] + 0.21]} s={[shelf.size[0], 0.03, 0.06]} c="#3a2818" />
      ))}
      {books.map((b, i) => (
        <B key={i} p={[shelf.pos[0] + b.x, b.y, shelf.pos[2] + 0.24]} s={[b.w, b.h, 0.1]} c={b.c} rough={0.9} metal={0.05} />
      ))}
      {/* 沙发：底座 + 两块坐垫 + 靠背 + 扶手 */}
      <group position={sofa.pos}>
        <B p={[0, 0.2, 0]} s={[sofa.size[0], 0.3, sofa.size[2]]} c="#4a2a1c" rough={0.9} metal={0.1} />
        {[-0.45, 0.45].map((x) => (
          <B key={x} p={[x, 0.42, 0.05]} s={[0.86, 0.14, sofa.size[2] - 0.2]} c="#7a4a2a" rough={0.9} metal={0.1} />
        ))}
        <B p={[0, 0.62, -sofa.size[2] / 2 + 0.1]} s={[sofa.size[0], 0.5, 0.2]} c="#7a4a2a" rough={0.9} metal={0.1} />
        {[-1, 1].map((sx) => (
          <B key={sx} p={[sx * (sofa.size[0] / 2 - 0.08), 0.48, 0]} s={[0.16, 0.26, sofa.size[2]]} c="#6a3e22" rough={0.9} metal={0.1} />
        ))}
      </group>
      {/* 落地灯：底盘 + 灯杆 + 发光灯罩 */}
      <group position={lamp.pos}>
        <Cy p={[0, 0.03, 0]} rad={lamp.size[0] / 2} h={0.06} c="#2b2f36" metal={0.8} rough={0.3} />
        <Cy p={[0, 0.8, 0]} rad={0.025} h={1.5} c="#b08a3e" metal={0.85} rough={0.3} />
        <mesh position={[0, 1.55, 0]} material={mat('#3a2a18', PALETTE.tungsten, 1.2)}>
          <cylinderGeometry args={[0.13, 0.2, 0.28, 12, 1, true]} />
        </mesh>
        <Sp p={[0, 1.5, 0]} rad={0.07} c="#fff" e={PALETTE.tungsten} ei={3} />
      </group>
      {/* 舷窗（外侧墙星空屏） */}
      <Screen p={[7.32, 1.9, -1.0]} size={[1.6, 1.0]} r={[0, -Math.PI / 2, 0]} color="#203a6a" intensity={0.9} />
    </group>
  );
}

/* ---------------- D6 船员舱 ---------------- */

const STETHO_TUBE = (() => {
  const c = new THREE.CatmullRomCurve3([new THREE.Vector3(-0.1, 0, 0.0), new THREE.Vector3(0.0, 0, 0.12), new THREE.Vector3(0.14, 0, 0.2), new THREE.Vector3(0.3, 0, 0.12)]);
  return new THREE.TubeGeometry(c, 16, 0.012, 6, false);
})();

/** 每名船员的个人物件（相对各自床位家具 pos = 床底面中心；床面高 ≈ 0.72，后墙内表面 z ≈ −4.35） */
function PersonalItems({ crew, x, z }: { crew: CrewId; x: number; z: number }) {
  const wallZ = -4.31;
  const top = 0.72;
  switch (crew) {
    case 'zhou_shenxing':
      // 女儿的合金扳手挂在床头
      return (
        <group position={[x - 0.35, 1.35, wallZ]} rotation={[0, 0, 0.35]}>
          <B p={[0, 0, 0]} s={[0.05, 0.42, 0.02]} c={CHROME} metal={0.8} rough={0.3} />
          <mesh position={[0, 0.25, 0]} material={mat(CHROME, undefined, 1, 0.8, 0.3)}>
            <torusGeometry args={[0.055, 0.02, 6, 12, Math.PI * 1.5]} />
          </mesh>
          <B p={[0.02, -0.15, 0.012]} s={[0.035, 0.05, 0.005]} c="#c89a2a" metal={0.8} rough={0.3} />
        </group>
      );
    case 'lin_zhiwan':
      // 师父的旧听诊器：耳管环 + 软管 + 听头
      return (
        <group position={[x + 0.1, top + 0.02, z + 0.35]}>
          <mesh rotation={[Math.PI / 2, 0, 0]} material={mat('#8a8f98', undefined, 1, 0.8, 0.3)}>
            <torusGeometry args={[0.1, 0.012, 6, 16, Math.PI * 1.4]} />
          </mesh>
          <mesh geometry={STETHO_TUBE} material={mat('#1b2029', undefined, 1, 0.8, 0.3)} />
          <Cy p={[0.3, 0.01, 0.12]} rad={0.04} h={0.025} c={CHROME} metal={0.8} rough={0.3} />
        </group>
      );
    case 'su_yan':
      // 星图卷轴（床上）+ 墙上手绘星图 + 六分仪
      return (
        <group>
          <Cy p={[x - 0.15, top + 0.05, z + 0.45]} rad={0.045} h={0.6} c="#e8dcc0" r={[0, 0, Math.PI / 2]} metal={0.1} rough={0.8} />
          <B p={[x - 0.1, 1.35, wallZ]} s={[0.6, 0.4, 0.01]} c="#1b2a4a" e="#5a7ab8" ei={0.25} />
          {[
            [-0.2, 0.1],
            [-0.05, -0.08],
            [0.12, 0.12],
            [0.2, -0.1],
            [0.02, 0.05],
          ].map(([dx, dy], i) => (
            <B key={i} p={[x - 0.1 + dx, 1.35 + dy, wallZ + 0.008]} s={[0.025, 0.025, 0.005]} c="#fff" e="#e8f6ff" ei={2} />
          ))}
          <group position={[x + 0.35, top + 0.02, z]} rotation={[-Math.PI / 2, 0, 0.4]}>
            <mesh material={mat('#b08a3e', undefined, 1, 0.85, 0.3)}>
              <torusGeometry args={[0.15, 0.012, 4, 12, Math.PI / 3]} />
            </mesh>
            <B p={[0.07, 0.04, 0]} s={[0.16, 0.012, 0.012]} c="#b08a3e" r={[0, 0, 0.5]} metal={0.85} rough={0.3} />
            <B p={[0.11, 0.07, 0]} s={[0.012, 0.15, 0.012]} c="#b08a3e" metal={0.85} rough={0.3} />
          </group>
        </group>
      );
    case 'a_li':
      // 墙上小搁板 + 盆栽幼苗
      return (
        <group position={[x - 0.3, 1.2, wallZ + 0.05]}>
          <B p={[0, 0, 0]} s={[0.4, 0.03, 0.18]} c={WARM} />
          <Cy p={[0, 0.08, 0]} rad={0.07} h={0.13} c="#a0522d" metal={0.1} rough={0.9} />
          <Cy p={[0, 0.145, 0]} rad={0.062} h={0.01} c="#3a2a1a" metal={0} rough={1} />
          {[-0.4, 0.5, 1.6].map((a, i) => (
            <B key={i} p={[Math.sin(a) * 0.04, 0.2 + i * 0.02, Math.cos(a) * 0.03]} s={[0.07, 0.015, 0.035]} c="#4a8a2a" e={PALETTE.hydroGreen} ei={0.4} r={[0, a, 0.4]} />
          ))}
        </group>
      );
    case 'chen_mo':
      // 墙上清单夹板 + 床尾编号收纳箱
      return (
        <group>
          <group position={[x - 0.35, 1.35, wallZ]}>
            <B p={[0, 0, 0]} s={[0.26, 0.36, 0.015]} c="#6a4a2a" />
            <B p={[0, -0.02, 0.01]} s={[0.22, 0.28, 0.005]} c="#e8e4d8" e="#e8e4d8" ei={0.08} />
            <B p={[0, 0.17, 0.015]} s={[0.1, 0.04, 0.02]} c={CHROME} metal={0.8} rough={0.3} />
            {[0.08, 0.03, -0.02, -0.07, -0.12].map((y) => (
              <B key={y} p={[0, y, 0.014]} s={[0.16, 0.008, 0.002]} c="#2a2f38" />
            ))}
          </group>
          <group position={[x + 0.4, top + 0.12, z + 0.45]}>
            <B p={[0, 0, 0]} s={[0.36, 0.22, 0.28]} c="#5a6578" metal={0.6} rough={0.5} />
            <B p={[0, 0.115, 0]} s={[0.38, 0.03, 0.3]} c="#3d4656" metal={0.8} rough={0.3} />
            <Label label="C-03" h={0.08} p={[0, 0, 0.141]} />
          </group>
        </group>
      );
    case 'lu_ye':
      // 头盔（床上）+ 靠墙警棍
      return (
        <group>
          <group position={[x + 0.3, top + 0.15, z + 0.2]}>
            <Sp p={[0, 0, 0]} rad={0.16} c="#d8e2f0" />
            <B p={[0, 0.0, 0.13]} s={[0.22, 0.08, 0.06]} c="#111" e="#7DD3FC" ei={1.2} />
            <B p={[0, -0.12, 0]} s={[0.3, 0.04, 0.3]} c="#2a2f38" metal={0.6} rough={0.5} />
          </group>
          <Cy p={[x - 0.6, 0.32, -4.22]} rad={0.025} h={0.6} c="#111" r={[0.15, 0, 0.12]} metal={0.6} rough={0.5} />
          <Cy p={[x - 0.635, 0.6, -4.26]} rad={0.035} h={0.08} c="#7DD3FC" e="#7DD3FC" ei={0.6} />
        </group>
      );
  }
}

/** 船员舱：6 个隔间（床 + 枕头 + 船员色毯子 + 隔板 + 图集铭牌 + 床头钨丝灯 + 个人物件） */
export function QuartersProps() {
  const beds = ROOMS.quarters.anchors;
  const sofa = furn('quarters', 'sofa');
  return (
    <group>
      {beds.map((a) => {
        const c = CREW.find((k) => k.id === a.owner)!;
        // 床位家具与锚点同名（bed_<船员 id>）
        const f = furn('quarters', a.id);
        const [x, , z] = f.pos;
        return (
          <group key={a.id}>
            <B p={furnCenter(f)} s={f.size} c="#3a3a40" />
            <B p={[x, 0.65, z]} s={[f.size[0] - 0.1, 0.12, f.size[2] - 0.1]} c="#d8d0c0" rough={0.9} metal={0} />
            <B p={[x, 0.73, z - 0.5]} s={[0.7, 0.08, 0.3]} c="#efeae0" rough={0.9} metal={0} />
            <B p={[x, 0.725, z + 0.45]} s={[f.size[0] - 0.08, 0.05, 0.5]} c={c.color} rough={0.9} metal={0} />
            <B p={[x, 2.25, -4.36]} s={[1.2, 0.12, 0.04]} c="#111" e={c.color} ei={2} />
            {/* 铭牌：底板 + 名字（文字图集） */}
            <B p={[x, 1.95, -4.335]} s={[0.9, 0.25, 0.03]} c="#14171c" metal={0.8} rough={0.3} />
            <Label label={c.name} h={0.17} p={[x, 1.95, -4.316]} />
            {/* 床头钨丝灯 */}
            <WallLamp p={[x + 0.55, 1.5, -4.35]} facing="z+" e={PALETTE.tungsten} ei={3} />
            <PersonalItems crew={c.id} x={x} z={z} />
          </group>
        );
      })}
      {(FURNITURE.quarters ?? [])
        .filter((f) => f.id.startsWith('partition_'))
        .map((f) => (
          <B key={f.id} p={furnCenter(f)} s={f.size} c="#4a4038" />
        ))}
      {/* 前侧沙发（避开电梯井正前方，不挡镜头） */}
      <B p={furnCenter(sofa)} s={sofa.size} c="#6a4a32" rough={0.9} metal={0.1} />
      <B p={[sofa.pos[0], 0.7, sofa.pos[2] + 0.3]} s={[sofa.size[0], 0.6, 0.15]} c="#6a4a32" rough={0.9} metal={0.1} />
    </group>
  );
}
