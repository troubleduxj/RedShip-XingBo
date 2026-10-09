/* ============================================================
   动力区道具：D9 工坊（工具墙）｜轮机控制室（仪表台 / 管线），D10 聚变核心（托卡马克环旋转发光）
   FEAT-004 C4：
   - D9 工具墙扳手剪影（InstancedMesh：扳手 14 把 + 涂装轮廓 14 块）、工作台虎钳、车床（床身 / 主轴箱 / 卡盘 / 尾座）；
     轮机控制台指针仪表（uTime 着色器，指针小幅摆动；每块表的相位编码在 uv.x 的整数部分，合批后仍保留）、
     CRT、阀门手轮辐条、管线法兰与阀门。
   - D10 控制台复古化（CRT 机壳、拨杆、仪表、警示条）；核心本体保持 FEAT-003 状态。
   家具位置全部取 FURNITURE（furn()）。
   ============================================================ */
import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FX } from '../../../fx.config';
import { CORE, PALETTE, furn, furnCenter, type Vec3 } from '../../../ship.config';
import { StaticBatch } from '../../batch/StaticBatch';
import { FRAG_HEAD, FRAG_TAIL, GLSL_NOISE, fxMaterial, uColor } from '../../fx/glsl';
import { Hazard, remapUv } from '../decor';
import { B, Cy, Sp, mat } from '../primitives';
import { Screen } from '../Screen';

const STEEL = '#3d4656';
const CHROME = '#c9cdd3';

/**
 * 等离子体环能量流动（B5）：沿环向 uv.x 以 FX.core.flowSpeed 流动的噪声条带，
 * 管截面方向正对视线处亮、边缘暗；强度在 glowMin..glowMax 间按 glowFreq 呼吸（与 P1 的正弦公式一致）。
 */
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
  // flowSpeed 为环向角速度 rad/s（uv.x 一圈 = 2π）
  float x = vUv.x - uTime * uFlow / 6.2831853;
  float n = vnoise(vec3(x * 48.0, vUv.y * 3.0, uTime * uChurn.x));
  float n2 = vnoise(vec3(x * 120.0 + 7.0, vUv.y * 6.0, uTime * uChurn.y));
  float bands = smoothstep(0.3, 0.85, 0.55 * n + 0.45 * n2);
  float c = abs(dot(normalize(vViewN), normalize(vViewDir)));
  float core = pow(c, 1.6);
  vec3 col = mix(uCool, uHot, clamp(core * 0.45 + bands * 0.7, 0.0, 1.0));
  // 高亮细丝：条带峰值处叠一点白热
  col += vec3(1.0, 0.9, 0.75) * pow(bands, 3.0) * core * 0.5;
  gl_FragColor = vec4(col * glow * (0.2 + 0.8 * core) * (0.35 + 0.9 * bands), 1.0);
  ${FRAG_TAIL}
}
`;

let plasmaCache: THREE.ShaderMaterial | null = null;
function plasmaMaterial(): THREE.ShaderMaterial {
  if (!plasmaCache) {
    const C = FX.core;
    plasmaCache = fxMaterial({
      name: 'core:plasma',
      fragmentShader: PLASMA_FRAG,
      uniforms: {
        uHot: uColor('#ffb85c'),
        uCool: uColor('#e8400a'),
        uMin: { value: C.glowMin },
        uMax: { value: C.glowMax },
        uFreq: { value: C.glowFreq },
        uFlow: { value: C.flowSpeed },
        uChurn: { value: new THREE.Vector2(...C.churn) },
      },
    });
  }
  return plasmaCache;
}

/* ---------------- D9 工坊 ---------------- */

/** 扳手几何（长 1 单位，朝 +y）：手柄 + 上端开口扳头 + 下端梅花环 */
const WRENCH_GEO = (() => {
  const handle = new THREE.BoxGeometry(0.11, 0.72, 0.04).toNonIndexed();
  // 弧 1.45π，缺口中心原在 1.725π：旋转 0.775π 让开口朝上
  const open = new THREE.TorusGeometry(0.1, 0.035, 6, 14, Math.PI * 1.45).rotateZ(Math.PI * 0.775).translate(0, 0.44, 0).toNonIndexed();
  const ring = new THREE.TorusGeometry(0.075, 0.03, 6, 14).translate(0, -0.42, 0).toNonIndexed();
  const g = mergeGeometries([handle, open, ring], false)!;
  g.computeBoundingSphere();
  return g;
})();

/** 工具墙上的扳手：两排，从大到小（位置 / 尺寸 / 倾角） */
const WRENCHES: { x: number; y: number; s: number; rot: number }[] = [
  ...Array.from({ length: 8 }, (_, i) => ({ x: -6.75 + i * 0.36, y: 2.25, s: 0.62 - i * 0.035, rot: 0 })),
  ...Array.from({ length: 6 }, (_, i) => ({ x: -6.6 + i * 0.42, y: 1.45, s: 0.5 - i * 0.03, rot: ((i % 2) - 0.5) * 0.12 })),
];

/** 扳手 InstancedMesh（kind = 'tool' 实物，'shadow' 洞洞板上的黄色涂装轮廓） */
function WrenchWall({ kind }: { kind: 'tool' | 'shadow' }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const material = useMemo(
    () =>
      kind === 'tool'
        ? new THREE.MeshStandardMaterial({ color: '#a7b0ba', metalness: 0.9, roughness: 0.3 })
        : new THREE.MeshStandardMaterial({ color: '#c8a23a', metalness: 0.1, roughness: 0.8 }),
    [kind],
  );
  useLayoutEffect(() => {
    const o = new THREE.Object3D();
    WRENCHES.forEach((w, i) => {
      const k = kind === 'shadow' ? 1.12 : 1;
      o.position.set(w.x, w.y, kind === 'shadow' ? -4.33 : -4.29);
      o.rotation.set(0, 0, w.rot);
      o.scale.set(w.s * k, w.s * k, kind === 'shadow' ? 0.05 : 1);
      o.updateMatrix();
      ref.current!.setMatrixAt(i, o.matrix);
    });
    ref.current!.instanceMatrix.needsUpdate = true;
    ref.current!.computeBoundingSphere();
  }, [kind]);
  return <instancedMesh ref={ref} args={[WRENCH_GEO, material, WRENCHES.length]} />;
}

export function WorkshopProps() {
  const bench = furn('workshop', 'workbench');
  const lathe = furn('workshop', 'lathe');
  const rack = furn('workshop', 'parts_rack');
  const lh = lathe.size[1];
  return (
    <group>
      {/* 工具洞洞板 + 扳手剪影墙 */}
      <B p={[-4.5, 1.9, -4.36]} s={[5.2, 1.8, 0.05]} c="#2a2620" />
      <WrenchWall kind="shadow" />
      <WrenchWall kind="tool" />
      {/* 工作台 + 工具箱 + 虎钳 */}
      <group position={bench.pos}>
        <B p={[0, bench.size[1] / 2, 0]} s={bench.size} c="#4a4038" />
        <B p={[0, 0.93, 0]} s={[bench.size[0] + 0.1, 0.06, bench.size[2] + 0.05]} c="#6b7280" metal={0.8} rough={0.3} />
        <B p={[-0.8, 1.05, -0.2]} s={[0.5, 0.2, 0.3]} c={PALETTE.amber} e={PALETTE.amber} ei={0.4} />
        <group position={[0.7, 0.96, 0.3]}>
          <B p={[0, 0.04, 0]} s={[0.26, 0.08, 0.24]} c="#3a4a5a" metal={0.8} rough={0.3} />
          <B p={[0, 0.15, -0.07]} s={[0.26, 0.16, 0.07]} c="#3a4a5a" metal={0.8} rough={0.3} />
          <B p={[0, 0.15, 0.08]} s={[0.26, 0.16, 0.07]} c="#3a4a5a" metal={0.8} rough={0.3} />
          <Cy p={[0, 0.12, 0.22]} rad={0.015} h={0.3} c={CHROME} r={[Math.PI / 2, 0, 0]} metal={0.8} rough={0.3} />
          <Cy p={[0, 0.12, 0.37]} rad={0.012} h={0.28} c={CHROME} r={[0, 0, Math.PI / 2]} metal={0.8} rough={0.3} />
        </group>
      </group>
      {/* 车床：底柜 + 导轨 + 主轴箱 + 卡盘 + 工件 + 刀架 + 尾座 + 手轮 */}
      <group position={lathe.pos}>
        <B p={[0, 0.425, 0]} s={[lathe.size[0], 0.85, lathe.size[2]]} c="#4a5a4a" />
        <B p={[0, 0.89, 0]} s={[lathe.size[0] - 0.1, 0.08, 0.3]} c="#6b7280" metal={0.8} rough={0.3} />
        <B p={[-0.5, lh - 0.13, 0]} s={[0.36, 0.34, 0.5]} c="#4a5a4a" />
        <Cy p={[-0.27, lh - 0.13, 0]} rad={0.13} h={0.1} c="#8a8f98" r={[0, 0, Math.PI / 2]} metal={0.8} rough={0.3} />
        <Cy p={[0.03, lh - 0.13, 0]} rad={0.04} h={0.5} c={CHROME} r={[0, 0, Math.PI / 2]} metal={0.8} rough={0.3} />
        <B p={[0.1, 0.98, 0.05]} s={[0.22, 0.1, 0.4]} c="#3a4a3a" metal={0.6} rough={0.5} />
        <B p={[0.5, lh - 0.17, 0]} s={[0.2, 0.22, 0.3]} c="#4a5a4a" />
        <mesh position={[0.1, 0.65, lathe.size[2] / 2 + 0.03]} material={mat(CHROME, undefined, 1, 0.8, 0.3)}>
          <torusGeometry args={[0.1, 0.015, 6, 16]} />
        </mesh>
        <B p={[-0.5, 0.55, lathe.size[2] / 2 + 0.005]} s={[0.12, 0.08, 0.01]} c="#111" e={PALETTE.crtGreen} ei={1.5} />
      </group>
      {/* 零件架 */}
      <B p={furnCenter(rack)} s={rack.size} c={STEEL} />
      {[0.6, 1.2, 1.8].map((y) => (
        <B key={y} p={[rack.pos[0], y, rack.pos[2] + rack.size[2] / 2 + 0.02]} s={[rack.size[0], 0.04, 0.04]} c="#6b7280" metal={0.8} rough={0.3} />
      ))}
    </group>
  );
}

/* ---------------- 指针仪表（D9 轮机 / D10 核心控制台） ---------------- */

/**
 * 指针仪表盘：米白表盘（微自发光）+ 270° 刻度 + 红区 + 指针 + 轴心。
 * 每块表的序号 k 编码在 uv.x 的整数部分（u ∈ [2k, 2k+1]）：StaticBatch 合批只保留 uv，不影响相位。
 * 指针角 = 基准角(hash k) + 小幅摆动 sin(uTime·f + k) + 高频抖动（参数见 FX.gauge）。
 */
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

let gaugeCache: THREE.ShaderMaterial | null = null;
function gaugeMaterial(): THREE.ShaderMaterial {
  if (!gaugeCache) {
    const { swingAmp, swingFreq, swingFreqVar, jitterAmp, jitterFreq } = FX.gauge;
    gaugeCache = fxMaterial({
      name: 'gauge',
      fragmentShader: GAUGE_FRAG,
      uniforms: {
        uFace: uColor('#efe6cc'),
        uInk: uColor('#15171a'),
        uRed: uColor('#c8102e'),
        uNeedle: uColor('#ff5a1f'),
        uIntensity: { value: 0.75 },
        uSwingAmp: { value: swingAmp },
        uSwingFreq: { value: swingFreq },
        uSwingFreqVar: { value: swingFreqVar },
        uJitterAmp: { value: jitterAmp },
        uJitterFreq: { value: jitterFreq },
      },
    });
    gaugeCache.polygonOffset = true;
    gaugeCache.polygonOffsetFactor = -2;
    gaugeCache.polygonOffsetUnits = -4;
  }
  return gaugeCache;
}

const gaugeGeoCache = new Map<string, THREE.BufferGeometry>();
/** 第 k 块表的圆盘几何（半径 r，朝 +z） */
function gaugeGeometry(k: number, r: number): THREE.BufferGeometry {
  const key = `${k}|${r}`;
  let g = gaugeGeoCache.get(key);
  if (!g) {
    g = remapUv(new THREE.CircleGeometry(r, 32), (u, v) => [u + 2 * k, v]);
    gaugeGeoCache.set(key, g);
  }
  return g;
}

/** 指针仪表：圆盘 + 金属表圈；k 为全船唯一序号（决定相位） */
function Gauge({ k, r, p, rot }: { k: number; r: number; p: Vec3; rot?: Vec3 }) {
  return (
    <group position={p} rotation={rot}>
      <mesh geometry={gaugeGeometry(k, r)} material={gaugeMaterial()} />
      <mesh position={[0, 0, -0.005]} material={mat('#5a6578', undefined, 1, 0.8, 0.3)}>
        <torusGeometry args={[r, 0.018, 6, 24]} />
      </mesh>
    </group>
  );
}

/** 阀门手轮：轮缘 + 4 辐 + 轮毂（朝 +z，调用方旋转） */
function HandWheel({ r, c }: { r: number; c: string }) {
  return (
    <group>
      <mesh material={mat(c, undefined, 1, 0.6, 0.4)}>
        <torusGeometry args={[r, 0.05, 6, 16]} />
      </mesh>
      {[0, 1].map((i) => (
        <B key={i} p={[0, 0, 0]} s={[r * 2, 0.04, 0.03]} c={c} metal={0.6} rough={0.4} r={[0, 0, (i * Math.PI) / 2 + Math.PI / 4]} />
      ))}
      <Cy p={[0, 0, -0.05]} rad={0.1} h={0.2} c={STEEL} r={[Math.PI / 2, 0, 0]} />
    </group>
  );
}

export function EngineControlProps() {
  const desk = furn('engine_control', 'gauge_desk');
  const post = furn('engine_control', 'readout');
  // 斜面板绕 x 转 −0.4：表面法线 (0, sin0.4, cos0.4)
  const n: Vec3 = [0, Math.sin(0.4), Math.cos(0.4)];
  const face = (x: number, off: number): Vec3 => [x, 1.2 + n[1] * (0.15 + off), -0.35 + n[2] * (0.15 + off)];
  return (
    <group>
      {/* 仪表台：台体 + 斜面板 + 5 块指针表 + 拨杆排 */}
      <group position={desk.pos}>
        <B p={[0, desk.size[1] / 2, 0]} s={desk.size} c={STEEL} />
        <B p={[0, 1.2, -0.35]} s={[desk.size[0], 0.5, 0.3]} c="#2a313c" r={[-0.4, 0, 0]} />
        {[0, 1, 2, 3, 4].map((i) => (
          <Gauge key={i} k={i} r={0.15} p={face(-1.2 + i * 0.6, 0.005)} rot={[-0.4, 0, 0]} />
        ))}
        <B p={[0, desk.size[1] + 0.02, 0.3]} s={[desk.size[0] - 0.2, 0.04, 0.2]} c="#1b2029" metal={0.8} rough={0.3} />
        {Array.from({ length: 10 }, (_, i) => (
          <group key={i}>
            <B p={[-1.35 + i * 0.3, desk.size[1] + 0.1, 0.3]} s={[0.025, 0.13, 0.025]} c={CHROME} metal={0.8} rough={0.3} r={[i % 3 ? 0.45 : -0.45, 0, 0]} />
            <B p={[-1.35 + i * 0.3, desk.size[1] + 0.05, 0.38]} s={[0.05, 0.02, 0.03]} c="#111" e={i % 4 ? PALETTE.crtGreen : PALETTE.oathRed} ei={2} />
          </group>
        ))}
        <Hazard w={desk.size[0]} h={0.06} p={[0, desk.size[1] - 0.05, desk.size[2] / 2 + 0.003]} />
      </group>
      <Screen p={[3.4, 2.4, -4.32]} size={[1.4, 0.9]} color={PALETTE.amber} />
      <Screen p={[5.6, 2.4, -4.32]} size={[1.4, 0.9]} />
      {/* 外露管线 + 法兰 + 竖管阀门 */}
      {[3.2, 3.5].map((y) => (
        <group key={y}>
          <Cy p={[4.5, y, -4.15]} rad={0.12} h={5.8} c="#7a5a3a" r={[0, 0, Math.PI / 2]} metal={0.8} rough={0.35} />
          {[2.6, 4.5, 6.4].map((x) => (
            <Cy key={x} p={[x, y, -4.15]} rad={0.16} h={0.06} c="#5a4a3a" r={[0, 0, Math.PI / 2]} metal={0.8} rough={0.35} />
          ))}
        </group>
      ))}
      <Cy p={[7.1, 1.85, -4.0]} rad={0.18} h={3.7} c="#7a5a3a" metal={0.8} rough={0.35} />
      {[0.6, 3.0].map((y) => (
        <Cy key={y} p={[7.1, y, -4.0]} rad={0.23} h={0.07} c="#5a4a3a" metal={0.8} rough={0.35} />
      ))}
      <B p={[7.1, 1.6, -4.0]} s={[0.46, 0.36, 0.46]} c="#5a4a3a" metal={0.8} rough={0.35} />
      <group position={[7.1, 1.6, -3.7]}>
        <HandWheel r={0.16} c={PALETTE.oathRed} />
      </group>
      {/* 外侧墙阀门手轮 */}
      <group position={[7.3, 1.4, 0.6]} rotation={[0, -Math.PI / 2, 0]}>
        <HandWheel r={0.35} c={PALETTE.oathRed} />
      </group>
      {/* 读数柱 */}
      <B p={furnCenter(post)} s={post.size} c={STEEL} />
      <Screen p={[post.pos[0], 1.4, post.pos[2] + post.size[2] / 2 + 0.01]} size={[0.45, 0.8]} color={PALETTE.crtGreen} frame={false} />
      <Gauge k={8} r={0.14} p={[post.pos[0], 0.65, post.pos[2] + post.size[2] / 2 + 0.006]} />
    </group>
  );
}

/** 聚变核心：悬吊的环形等离子体 + 12 组磁约束线圈（旋转）+ 内环节点（反向旋转） */
export function CoreProps() {
  const coils = useRef<THREE.InstancedMesh>(null);
  const coilGroup = useRef<THREE.Group>(null);
  const inner = useRef<THREE.Group>(null);
  const outer = useRef<THREE.Group>(null);
  const plasma = useMemo(() => plasmaMaterial(), []);
  const R = CORE.R;
  const Y = CORE.y;
  const N = 12;
  // 上下约束环相对环心的偏移；下环抬升 lowerRingLift，给下方行走的船员留净空（见 coreLowerRingBottom）
  const rings = [-CORE.ringOffset + CORE.lowerRingLift, CORE.ringOffset];

  useLayoutEffect(() => {
    const o = new THREE.Object3D();
    for (let k = 0; k < N; k++) {
      const a = (k / N) * Math.PI * 2;
      o.position.set(R * Math.sin(a), 0, R * Math.cos(a));
      // 线圈轴线沿圆环切向
      o.rotation.set(0, a + Math.PI / 2, 0);
      o.updateMatrix();
      coils.current!.setMatrixAt(k, o.matrix);
    }
    coils.current!.instanceMatrix.needsUpdate = true;
  }, []);

  useFrame((_, dt) => {
    const [s0, s1, s2] = FX.core.ringSpeed;
    if (coilGroup.current) coilGroup.current.rotation.y += s0 * dt;
    if (inner.current) inner.current.rotation.y += s1 * dt;
    if (outer.current) outer.current.rotation.y += s2 * dt * 0.3;
  });

  return (
    <group>
      <group position={[0, Y, 0]}>
        {/* 等离子体环：uTime 能量流动着色器（无逐帧 JS，可随舱室合批） */}
        <mesh rotation={[Math.PI / 2, 0, 0]} material={plasma}>
          <torusGeometry args={[R, 0.42, 16, 64]} />
        </mesh>
        <group ref={coilGroup}>
          <instancedMesh ref={coils} args={[undefined, undefined, N]}>
            <torusGeometry args={[0.72, 0.12, 6, 16]} />
            <meshStandardMaterial color="#5a6578" metalness={0.85} roughness={0.3} />
          </instancedMesh>
        </group>
        {/* 内环节点（反向旋转）：合批根放在旋转组内，外层舱室合批跳过此子树 */}
        <group ref={inner}>
          <StaticBatch>
            <mesh rotation={[Math.PI / 2, 0, 0]}>
              <torusGeometry args={[2.55, 0.05, 6, 48]} />
              <meshStandardMaterial color="#222" emissive={PALETTE.thrusterBlue} emissiveIntensity={2.5} toneMapped={false} />
            </mesh>
            {[0, 1, 2, 3, 4, 5].map((i) => {
              const a = (i * Math.PI) / 3;
              return <B key={i} p={[Math.sin(a) * 2.55, 0, Math.cos(a) * 2.55]} s={[0.22, 0.22, 0.22]} c="#111" e={PALETTE.thrusterBlue} ei={4} />;
            })}
          </StaticBatch>
        </group>
        {/* 上下约束环（带刻度块，旋转可见）：同上，旋转组内嵌合批 */}
        <group ref={outer}>
          <StaticBatch>
            {rings.map((dy) => (
              <group key={dy} position={[0, dy, 0]}>
                <mesh rotation={[Math.PI / 2, 0, 0]}>
                  <torusGeometry args={[R, CORE.tube, 6, 64]} />
                  <meshStandardMaterial color="#5a6578" metalness={0.85} roughness={0.3} />
                </mesh>
                {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
                  const a = (i * Math.PI) / 4;
                  return <B key={i} p={[Math.sin(a) * R, 0, Math.cos(a) * R]} s={[0.3, CORE.tickH, 0.3]} c="#111" e={PALETTE.amber} ei={2} />;
                })}
              </group>
            ))}
          </StaticBatch>
        </group>
      </group>
      {/* 吊杆（4 根，挂到天花，人从下方走过） */}
      {[1, 3, 5, 7].map((i) => {
        const a = (i * Math.PI) / 4;
        return <B key={i} p={[Math.sin(a) * R, Y + 1.5, Math.cos(a) * R]} s={[0.14, 2.6, 0.14]} c={STEEL} metal={0.8} rough={0.3} />;
      })}
      {/* 地面警戒环 */}
      <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[3.9, 4.05, 48]} />
        <meshBasicMaterial color={PALETTE.amber} toneMapped={false} />
      </mesh>
      {/* 控制台（复古化）：台体 + 倾斜 CRT 机壳 + 拨杆排 + 正面两块指针表 + 红色急停 + 警示条 */}
      {(['console_l', 'console_r'] as const).map((id, k) => {
        const f = furn('core', id);
        const front = f.size[2] / 2;
        return (
          <group key={id} position={f.pos}>
            <B p={[0, f.size[1] / 2, 0]} s={f.size} c={STEEL} />
            <B p={[0, f.size[1] + 0.02, 0]} s={[f.size[0] + 0.06, 0.04, f.size[2] + 0.04]} c="#5a6578" metal={0.8} rough={0.3} />
            <group position={[0, 1.3, 0.1]} rotation={[-0.4, 0, 0]}>
              <B p={[0, 0, -0.07]} s={[1.68, 0.72, 0.12]} c="#2a2f38" metal={0.6} rough={0.5} />
              <B p={[0, -0.05, -0.22]} s={[1.3, 0.5, 0.2]} c="#2a2f38" metal={0.6} rough={0.5} />
            </group>
            <Screen p={[0, 1.3, 0.1]} size={[1.5, 0.55]} r={[-0.4, 0, 0]} color={k === 0 ? PALETTE.amber : PALETTE.crtGreen} frame={false} />
            {Array.from({ length: 7 }, (_, i) => (
              <B key={i} p={[-0.6 + i * 0.2, f.size[1] + 0.09, front - 0.12]} s={[0.025, 0.12, 0.025]} c={CHROME} metal={0.8} rough={0.3} r={[i % 2 ? 0.45 : -0.45, 0, 0]} />
            ))}
            <Sp p={[0.75, f.size[1] + 0.06, front - 0.15]} rad={0.07} c={PALETTE.oathRed} e={PALETTE.oathRed} ei={1.2} />
            {[-0.55, 0.55].map((x, j) => (
              <Gauge key={x} k={20 + k * 2 + j} r={0.16} p={[x, 0.6, front + 0.006]} />
            ))}
            <Hazard w={f.size[0]} h={0.06} p={[0, f.size[1] - 0.05, front + 0.003]} />
          </group>
        );
      })}
    </group>
  );
}
