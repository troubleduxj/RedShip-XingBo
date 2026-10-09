/* ============================================================
   指挥区道具：D1 观星穹顶、D2 舰桥（空船长椅 / 投票祭台底座 / 导航席 / 「薪」主控核心）
   FEAT-004 C4：
   - D1 全息星图：线框球 + 扫描带（uTime 着色器，FX.holo），数据点 Points，倾斜轨道环自转（均在顶点着色器里转，无 JS）；
     望远镜加三脚支架与配重。
   - D2 空船长椅加金属骨架 / 扶手终端；导航席 CRT 双屏 + 拨杆排；「薪」环改为 uTime 呼吸着色器 + 琥珀「眼」。
   家具位置全部取 FURNITURE（furn()）。
   ============================================================ */
import { useMemo } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FX } from '../../../fx.config';
import { BRIDGE_FEATURES, PALETTE, SHAFT, furn, furnCenter } from '../../../ship.config';
import { FRAG_HEAD, FRAG_TAIL, fxMaterial, uColor } from '../../fx/glsl';
import { B, Cy, Sp } from '../primitives';
import { Screen } from '../Screen';

const STEEL = '#3d4656';
const DARK = '#1a1f28';

/* ---------------- D1 全息星图着色器 ---------------- */

/** 绕 y 自转（uTime·uSpin）后乘倾斜矩阵；POINTS 时按距离设点大小并闪烁 */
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

/** 线框球：沿本地 y 往复的扫描带提亮 */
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

/** 数据点：圆点，aHot 决定琥珀 / 青 */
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

/** 轨道环 + 环上卫星（aHot = 1） */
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

const HOLO_R = 0.85;
const RING_R = 1.35;

function useHolo() {
  return useMemo(() => {
    const { spin, scanSpeed, twinkle } = FX.holo;
    const common = { uSpin: { value: spin }, uTilt: { value: new THREE.Matrix3() }, uSize: { value: 0 }, uTwinkle: { value: twinkle }, uColor: uColor(PALETTE.medCyan), uHot: uColor(PALETTE.amber) };
    const additive = { additive: true, transparent: true, depthWrite: false };

    // 线框球
    const sphereGeo = new THREE.IcosahedronGeometry(HOLO_R, 2);
    sphereGeo.setAttribute('aHot', new THREE.Float32BufferAttribute(new Float32Array(sphereGeo.getAttribute('position').count), 1));
    const sphereMat = fxMaterial({ name: 'holo:sphere', vertexShader: HOLO_VERT, fragmentShader: HOLO_SPHERE_FRAG, uniforms: { ...common, uScanSpeed: { value: scanSpeed }, uR: { value: HOLO_R } }, ...additive });
    sphereMat.wireframe = true;

    // 数据点：球面 + 少量球内，确定性伪随机
    const N = 90;
    const pos = new Float32Array(N * 3);
    const hot = new Float32Array(N);
    let s = 11;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < N; i++) {
      const u = rnd() * 2 - 1;
      const th = rnd() * Math.PI * 2;
      const r = HOLO_R * (i % 4 === 0 ? 0.35 + 0.5 * rnd() : 1.0);
      const q = Math.sqrt(1 - u * u);
      pos.set([r * q * Math.cos(th), r * u, r * q * Math.sin(th)], i * 3);
      hot[i] = rnd();
    }
    const pointsGeo = new THREE.BufferGeometry();
    pointsGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    pointsGeo.setAttribute('aHot', new THREE.BufferAttribute(hot, 1));
    pointsGeo.computeBoundingSphere();
    const pointsMat = fxMaterial({ name: 'holo:points', vertexShader: HOLO_VERT, fragmentShader: HOLO_POINTS_FRAG, uniforms: { ...common, uSize: { value: 70 } }, ...additive });
    pointsMat.defines = { POINTS: '' };

    // 轨道环（xz 平面）+ 卫星，合成 1 个几何；倾斜 P1 的 [1.2, 0.3, 0]
    const torus = new THREE.TorusGeometry(RING_R, 0.025, 6, 64).rotateX(Math.PI / 2);
    const sat = new THREE.SphereGeometry(0.09, 10, 8).translate(RING_R, 0, 0);
    torus.setAttribute('aHot', new THREE.Float32BufferAttribute(new Float32Array(torus.getAttribute('position').count), 1));
    sat.setAttribute('aHot', new THREE.Float32BufferAttribute(new Float32Array(sat.getAttribute('position').count).fill(1), 1));
    const ringGeo = mergeGeometries([torus.toNonIndexed(), sat.toNonIndexed()], false)!;
    ringGeo.computeBoundingSphere();
    const tilt = new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0.42, 0, 0.3)));
    const ringMat = fxMaterial({ name: 'holo:ring', vertexShader: HOLO_VERT, fragmentShader: HOLO_RING_FRAG, uniforms: { ...common, uSpin: { value: spin * 1.6 }, uTilt: { value: tilt } }, ...additive });
    return { sphereGeo, sphereMat, pointsGeo, pointsMat, ringGeo, ringMat };
  }, []);
}

export function DomeProps() {
  const star = furn('dome', 'star_map');
  const scope = furn('dome', 'telescope');
  const holo = useHolo();
  // 望远镜镜筒：P1 的 [0,1.5,0.2] 处绕 x 旋转 −0.7
  const tubeDir = new THREE.Vector3(0, Math.cos(-0.7), Math.sin(-0.7));
  const mount: [number, number, number] = [0, 1.5, 0.2];
  return (
    <group>
      {/* 全息星图：底座 + 投影盘 + 线框球 / 数据点 / 轨道环（着色器内自转，可整舱合批的部分照常合批） */}
      <group position={star.pos}>
        <Cy p={[0, star.size[1] / 2, 0]} rad={star.size[0] / 2} h={star.size[1]} c={STEEL} seg8 metal={0.7} rough={0.4} />
        <Cy p={[0, 0.92, 0]} rad={0.55} h={0.05} c="#111" e={PALETTE.medCyan} ei={2.5} />
        {/* 投影盘的 6 根发射柱 */}
        {[0, 1, 2, 3, 4, 5].map((i) => {
          const a = (i * Math.PI) / 3;
          return <B key={i} p={[Math.sin(a) * 0.6, 1.05, Math.cos(a) * 0.6]} s={[0.05, 0.22, 0.05]} c={STEEL} metal={0.8} rough={0.3} />;
        })}
        <group position={[0, 2.0, 0]}>
          <mesh geometry={holo.sphereGeo} material={holo.sphereMat} renderOrder={2} />
          <points geometry={holo.pointsGeo} material={holo.pointsMat} renderOrder={3} />
          <mesh geometry={holo.ringGeo} material={holo.ringMat} renderOrder={2} />
        </group>
      </group>
      {/* 观测望远镜：黄铜镜筒指向穹顶 + 三脚支架 + 赤纬轴配重 */}
      <group position={scope.pos}>
        <Cy p={[0, scope.size[1] / 2, 0]} rad={scope.size[0] / 2} h={scope.size[1]} c={STEEL} seg8 />
        <Cy p={mount} rad={0.28} h={2.2} c="#b08a3e" metal={0.85} rough={0.3} r={[-0.7, 0, 0]} />
        <Cy p={[0, 2.25, 0.85]} rad={0.32} h={0.12} c="#111" e={PALETTE.medCyan} ei={1.5} r={[-0.7, 0, 0]} />
        {/* 镜筒箍 */}
        {[-0.6, 0.5].map((t) => (
          <Cy key={t} p={[mount[0], mount[1] + tubeDir.y * t, mount[2] + tubeDir.z * t]} rad={0.31} h={0.08} c={STEEL} metal={0.8} rough={0.3} r={[-0.7, 0, 0]} />
        ))}
        {/* 三脚架：从基座顶部向外撑到地面 */}
        {[0, 1, 2].map((i) => {
          const a = (i * Math.PI * 2) / 3 + Math.PI / 6;
          const top = new THREE.Vector3(Math.sin(a) * 0.2, 1.05, Math.cos(a) * 0.2);
          const foot = new THREE.Vector3(Math.sin(a) * 0.7, 0, Math.cos(a) * 0.7);
          const mid = top.clone().add(foot).multiplyScalar(0.5);
          const dir = foot.clone().sub(top);
          const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
          const e = new THREE.Euler().setFromQuaternion(q);
          return (
            <group key={i}>
              <Cy p={[mid.x, mid.y, mid.z]} rad={0.035} h={dir.length()} c="#5a6578" metal={0.8} rough={0.3} r={[e.x, e.y, e.z]} />
              <Cy p={[foot.x, 0.03, foot.z]} rad={0.08} h={0.06} c={DARK} metal={0.8} rough={0.3} />
            </group>
          );
        })}
        {/* 赤纬轴 + 配重 */}
        <Cy p={[-0.4, mount[1], mount[2]]} rad={0.04} h={0.8} c="#5a6578" metal={0.8} rough={0.3} r={[0, 0, Math.PI / 2]} />
        <Cy p={[-0.78, mount[1], mount[2]]} rad={0.17} h={0.24} c={DARK} metal={0.8} rough={0.3} r={[0, 0, Math.PI / 2]} />
      </group>
      {/* 长凳 */}
      {(['bench_r', 'bench_l'] as const).map((id) => {
        const f = furn('dome', id);
        return <B key={id} p={furnCenter(f)} s={f.size} c="#4a3a2a" />;
      })}
      {/* 地面导光环 */}
      <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[7.0, 7.15, 8, 1, Math.PI / 8]} />
        <meshBasicMaterial color={PALETTE.medCyan} toneMapped={false} />
      </mesh>
    </group>
  );
}

/* ---------------- D2 「薪」主控核心着色器 ---------------- */

/** 「薪」环呼吸：I = base + amp·sin(uTime·freq)（FX.xin，与 P1 的 ref 动画公式一致），掠射角偏亮 */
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

/** 「眼」：琥珀虹膜（径向纹 + 外圈）+ 竖瞳 + 白热瞳心，随「薪」环同频呼吸 */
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

let xinCache: { ring: THREE.ShaderMaterial; eye: THREE.ShaderMaterial } | null = null;
function xinMaterials() {
  if (!xinCache) {
    const { base, amp, freq, eyeSpin } = FX.xin;
    const u = () => ({ uColor: uColor(PALETTE.amber), uBase: { value: base }, uAmp: { value: amp }, uFreq: { value: freq }, uEyeSpin: { value: eyeSpin } });
    xinCache = {
      ring: fxMaterial({ name: 'xin:ring', fragmentShader: XIN_RING_FRAG, uniforms: u() }),
      eye: fxMaterial({ name: 'xin:eye', fragmentShader: XIN_EYE_FRAG, uniforms: u() }),
    };
  }
  return xinCache;
}

export function BridgeProps() {
  const [cx, , cz] = BRIDGE_FEATURES.captainSeat;
  const [ax, , az] = BRIDGE_FEATURES.altarSpot;
  const xin = useMemo(() => xinMaterials(), []);
  const sx = SHAFT.halfX + 0.06;
  const nav = furn('bridge', 'nav_console');
  const seat = furn('bridge', 'nav_seat');
  const helm = furn('bridge', 'helm');
  const obs = furn('bridge', 'obs_deck');
  const cap = furn('bridge', 'captain_seat');
  const eyeZ = SHAFT.halfZ + 0.12;
  return (
    <group>
      {/* 后墙主视屏（被电梯井一分为二） */}
      <Screen p={[-4.5, 2.4, -4.3]} size={[4.8, 2.1]} color="#4fa8d8" intensity={1.3} />
      <Screen p={[4.5, 2.4, -4.3]} size={[4.8, 2.1]} color="#4fa8d8" intensity={1.3} />
      {/* 导航席：控制台 + CRT 双屏 + 拨杆排 + 座椅 */}
      <group position={nav.pos}>
        <B p={[0, nav.size[1] / 2, 0]} s={nav.size} c={STEEL} />
        <B p={[0, nav.size[1] + 0.02, 0.05]} s={[nav.size[0] + 0.06, 0.04, nav.size[2] + 0.04]} c="#5a6578" metal={0.8} rough={0.3} />
        {[-0.48, 0.48].map((x, k) => (
          <group key={x} position={[x, nav.size[1] + 0.3, -0.16]}>
            {/* CRT 机壳：前框 + 后鼓 */}
            <B p={[0, 0, 0]} s={[0.72, 0.56, 0.3]} c="#2a2f38" metal={0.6} rough={0.5} />
            <B p={[0, -0.02, -0.24]} s={[0.5, 0.4, 0.2]} c="#2a2f38" metal={0.6} rough={0.5} />
            <Screen p={[0, 0.02, 0.152]} size={[0.56, 0.4]} color={k === 0 ? PALETTE.amber : PALETTE.crtGreen} frame={false} />
          </group>
        ))}
        {/* 拨杆排：前沿底条 + 8 根拨杆（交替上下拨）+ 指示灯 */}
        <B p={[0, nav.size[1] + 0.04, 0.3]} s={[1.6, 0.03, 0.14]} c="#1b2029" metal={0.8} rough={0.3} />
        {Array.from({ length: 8 }, (_, i) => {
          const x = -0.7 + i * 0.2;
          const tilt = i % 2 ? 0.45 : -0.45;
          return (
            <group key={i}>
              <B p={[x, nav.size[1] + 0.11, 0.3]} s={[0.025, 0.13, 0.025]} c="#c9cdd3" metal={0.8} rough={0.3} r={[tilt, 0, 0]} />
              <Sp p={[x, nav.size[1] + 0.17, 0.3 + Math.sin(tilt) * 0.07]} rad={0.022} c={i % 3 === 0 ? PALETTE.oathRed : '#111'} />
              <B p={[x, nav.size[1] + 0.07, 0.2]} s={[0.04, 0.02, 0.03]} c="#111" e={PALETTE.amber} ei={2} />
            </group>
          );
        })}
      </group>
      <group position={seat.pos}>
        <B p={[0, seat.size[1] / 2, 0]} s={seat.size} c="#2c3444" />
        <B p={[0, 0.85, 0.25]} s={[0.7, 0.9, 0.12]} c="#2c3444" />
      </group>
      {/* 舵控台 */}
      <group position={helm.pos}>
        <B p={[0, helm.size[1] / 2, 0]} s={helm.size} c={STEEL} />
        <Screen p={[0, 1.25, 0.1]} size={[1.0, 0.45]} r={[-0.4, 0, 0]} frame={false} />
      </group>
      {/* 侧舷观测台 */}
      <B p={furnCenter(obs)} s={obs.size} c={STEEL} />
      <Screen p={[obs.pos[0] - 0.32, 1.3, obs.pos[2]]} size={[1.3, 0.5]} r={[0, -Math.PI / 2, 0]} color={PALETTE.medCyan} frame={false} />

      {/* 空船长椅：门线前方高台上，面向观众；金属骨架 + 誓约红坐垫 + 扶手终端 */}
      <group position={[cx, 0, cz]}>
        <Cy p={[0, 0.08, 0]} rad={cap.size[0] / 2} h={0.16} c={DARK} seg8 metal={0.7} rough={0.4} />
        <Cy p={[0, 0.17, 0]} rad={cap.size[0] / 2 - 0.08} h={0.03} c="#5a6578" seg8 metal={0.8} rough={0.3} />
        <Cy p={[0, 0.4, 0]} rad={0.14} h={0.5} c={STEEL} metal={0.8} rough={0.3} />
        {/* 坐垫 / 靠背（誓约红） */}
        <B p={[0, 0.7, 0]} s={[0.9, 0.16, 0.8]} c={PALETTE.oathRed} e={PALETTE.oathRed} ei={0.15} />
        <B p={[0, 1.35, -0.38]} s={[0.9, 1.3, 0.14]} c={PALETTE.oathRed} e={PALETTE.oathRed} ei={0.15} />
        {/* 骨架：座框 + 靠背两侧立管 + 头枕横梁 + 靠背斜撑 */}
        <B p={[0, 0.6, 0]} s={[1.0, 0.05, 0.86]} c="#5a6578" metal={0.8} rough={0.3} />
        {[-0.5, 0.5].map((x) => (
          <group key={x}>
            <Cy p={[x, 1.32, -0.42]} rad={0.035} h={1.5} c="#5a6578" metal={0.8} rough={0.3} />
            <B p={[x, 0.85, 0.36]} s={[0.05, 0.25, 0.05]} c="#5a6578" metal={0.8} rough={0.3} />
          </group>
        ))}
        <B p={[0, 2.05, -0.38]} s={[0.6, 0.16, 0.16]} c={STEEL} metal={0.8} rough={0.3} />
        <B p={[0, 2.08, -0.42]} s={[1.06, 0.05, 0.06]} c="#5a6578" metal={0.8} rough={0.3} />
        <B p={[-0.52, 0.95, 0]} s={[0.14, 0.12, 0.8]} c={STEEL} />
        <B p={[0.52, 0.95, 0]} s={[0.14, 0.12, 0.8]} c={STEEL} />
        {/* 右扶手终端：小机壳 + CRT + 两颗按钮 */}
        <B p={[0.52, 1.05, 0.22]} s={[0.18, 0.08, 0.3]} c="#2a2f38" metal={0.6} rough={0.5} />
        <Screen p={[0.52, 1.095, 0.22]} size={[0.13, 0.22]} r={[-Math.PI / 2, 0, 0]} color={PALETTE.amber} frame={false} />
        <B p={[-0.52, 1.03, 0.3]} s={[0.1, 0.03, 0.1]} c="#111" e={PALETTE.amber} ei={2} />
        <B p={[-0.52, 1.03, 0.12]} s={[0.1, 0.03, 0.1]} c="#111" e={PALETTE.oathRed} ei={2} />
      </group>

      {/* 投票祭台底座（静态道具） */}
      <group position={[ax, 0, az]}>
        <Cy p={[0, 0.3, 0]} rad={1.0} h={0.6} c={DARK} metal={0.7} rough={0.4} />
        <Cy p={[0, 0.62, 0]} rad={0.75} h={0.04} c="#111" e={PALETTE.oathRed} ei={2.2} />
        <mesh position={[0, 0.66, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.82, 0.95, 6]} />
          <meshBasicMaterial color={PALETTE.amber} toneMapped={false} />
        </mesh>
        {[0, 1, 2, 3, 4, 5].map((i) => {
          const a = (i * Math.PI) / 3;
          return <B key={i} p={[Math.sin(a) * 0.9, 1.0, Math.cos(a) * 0.9]} s={[0.08, 0.7, 0.08]} c={STEEL} metal={0.8} rough={0.3} />;
        })}
      </group>

      {/* 「薪」主控核心：环绕电梯井的琥珀光环（uTime 呼吸）+ 四角光柱 + 井前琥珀「眼」 */}
      <mesh position={[0, BRIDGE_FEATURES.xinCoreY, 0]} rotation={[Math.PI / 2, 0, 0]} material={xin.ring}>
        <torusGeometry args={[2.25, 0.12, 8, 8]} />
      </mesh>
      {[-1, 1].flatMap((ix) => [-1, 1].map((iz) => <B key={`${ix}${iz}`} p={[ix * sx, 1.8, iz * sx]} s={[0.07, 3.0, 0.07]} c="#111" e={PALETTE.amber} ei={1.8} />))}
      <group position={[0, 3.62, eyeZ]}>
        <B p={[0, 0, -0.04]} s={[0.62, 0.5, 0.05]} c="#14171c" metal={0.8} rough={0.3} />
        <mesh rotation={[0, 0, 0]}>
          <torusGeometry args={[0.215, 0.035, 6, 24]} />
          <meshStandardMaterial color="#5a6578" metalness={0.8} roughness={0.3} />
        </mesh>
        <mesh position={[0, 0, 0.005]} material={xin.eye}>
          <circleGeometry args={[0.2, 32]} />
        </mesh>
      </group>
    </group>
  );
}
