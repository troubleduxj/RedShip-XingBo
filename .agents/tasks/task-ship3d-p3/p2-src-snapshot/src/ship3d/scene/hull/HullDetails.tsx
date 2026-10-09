/* ============================================================
   船壳复古未来细节（B4）。所有细节跳过 D8 段 y ∈ [deckFloorY('D8'), deckTopY('D8')]，也不碰破口。
   - 铆钉：沿每个非 D8 环带 8 个面排两行（InstancedMesh：前 3 面 1 个 + 后 5 面 1 个）
   - 竖向加强筋：每层 8 条棱线（InstancedMesh：前 / 后各 1 个）
   - 航行灯：1 个 InstancedMesh + uTime 着色器，instance 属性 aColor / aPhase / aMode；
     −X 舷红、+X 舷绿（闪烁），D1 顶（信标基座）与推进裙底沿白色频闪，参数 FX.navLights
   - 外露管线 / 线缆束（TubeGeometry）、天线 / 碟形天线 / 传感器罩、编号贴片（文字图集）、
     警示条贴片（推进裙上沿、D2 舱口两侧）：StaticBatch
   前 3 个面（k = 7, 0, 1）上的细节放进 frontRef 组，由 Hull 随剖面隐藏。
   面局部坐标：x = 面切向 u，y = 世界高度，z = 面外法向（0 = 船壳面）。
   ============================================================ */
import { memo, useLayoutEffect, useMemo, useRef, type ReactNode, type Ref } from 'react';
import * as THREE from 'three';
import { FX } from '../../fx.config';
import { DECK_ORDER, ENGINE, HULL, HULL_TOP_Y, OATH_BEACON, PALETTE, SHIP_HEIGHT, deckFloorY, deckTopY, type DeckId } from '../../ship.config';
import { StaticBatch } from '../batch/StaticBatch';
import { FRAG_HEAD, FRAG_TAIL, fxMaterial } from '../fx/glsl';
import { hazardTexture, textAtlas } from '../textures/procedural';

const PI = Math.PI;
const COS8 = Math.cos(PI / 8);
const SIN8 = Math.sin(PI / 8);
const FRONT_FACES = new Set([7, 0, 1]);
/** 有细节的甲板：D1（穹顶）与 D8（冻结）除外 */
const DETAIL_DECKS = DECK_ORDER.filter((d) => d !== 'D1' && d !== 'D8');
const D8_Y0 = deckFloorY('D8');
const D8_Y1 = deckTopY('D8');

/** 区间 [y0, y1] 是否与 D8 段相交 */
export function touchesD8(y0: number, y1: number = y0): boolean {
  return y1 >= D8_Y0 - 1e-6 && y0 <= D8_Y1 + 1e-6;
}

/** 非 D8 环带高度（环带高 0.4，D8 上下沿两道属于 D8 加厚装甲，跳过） */
const RIVET_BANDS = [...DETAIL_DECKS.map((d) => deckFloorY(d)), HULL_TOP_Y].filter((y) => !touchesD8(y - 0.2, y + 0.2));
/** 普通环带外接半径（Hull Bands：r + 0.28） */
const BAND_R = HULL.radius + 0.28;
const HULL_APO = HULL.radius * COS8;
const BAND_APO = BAND_R * COS8;

const LABELS = ['D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D9', 'D10', 'RS-07', 'HATCH'];

function facePos(k: number, apo: number, u: number, y: number, off = 0): THREE.Vector3 {
  const phi = (k * PI) / 4;
  const a = apo + off;
  return new THREE.Vector3(a * Math.sin(phi) + u * Math.cos(phi), y, a * Math.cos(phi) - u * Math.sin(phi));
}

/** 面局部坐标系：原点在船壳面（u = 0, y = 0），子节点 x = u、y = 世界 y、z = 外法向 */
function Face({ k, apo = HULL_APO, children }: { k: number; apo?: number; children: ReactNode }) {
  const phi = (k * PI) / 4;
  return (
    <group position={[apo * Math.sin(phi), 0, apo * Math.cos(phi)]} rotation={[0, phi, 0]}>
      {children}
    </group>
  );
}

/* ---------------- 航行灯着色器 ---------------- */

const NAV_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec3 aColor;
attribute float aPhase;
attribute float aMode;
uniform float uTime, uPeriod, uDuty, uStrobe, uIntensity;
varying vec3 vCol;
varying vec3 vViewN;
varying vec3 vViewDir;
void main() {
  float I;
  if (aMode < 0.5) {
    // 舷灯：周期闪烁（占空比 duty），熄灭时保留暗底
    float c = fract(uTime / uPeriod + aPhase);
    I = 0.18 + (1.0 - smoothstep(uDuty * 0.6, uDuty, c));
  } else {
    // 频闪：双闪
    float c = fract(uTime / uStrobe + aPhase);
    float a = (c - 0.0) / 0.02;
    float b = (c - 0.1) / 0.02;
    I = 0.08 + 1.4 * (exp(-a * a) + exp(-b * b));
  }
  vCol = aColor * I * uIntensity;
  vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  vViewN = normalize(normalMatrix * mat3(instanceMatrix) * normal);
  vViewDir = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
}
`;

const NAV_FRAG = /* glsl */ `
${FRAG_HEAD}
varying vec3 vCol;
varying vec3 vViewN;
varying vec3 vViewDir;
void main() {
  #include <logdepthbuf_fragment>
  float c = abs(dot(normalize(vViewN), normalize(vViewDir)));
  gl_FragColor = vec4(vCol * (0.55 + 0.45 * c), 1.0);
  ${FRAG_TAIL}
}
`;

interface NavDef {
  pos: THREE.Vector3;
  color: string;
  phase: number;
  mode: 0 | 1;
}

function navLightDefs(): NavDef[] {
  const out: NavDef[] = [];
  // 舷灯：−X（k = 6）红、+X（k = 2）绿，位于上部环带两端；D8 / 破口段不放
  const sideYs = [HULL_TOP_Y, deckFloorY('D3'), deckFloorY('D6')].filter((y) => !touchesD8(y));
  for (const [k, color] of [
    [6, PALETTE.oathRed],
    [2, '#36ff7a'],
  ] as const) {
    sideYs.forEach((y, i) => {
      for (const u of [-3.4, 3.4]) out.push({ pos: facePos(k, BAND_APO, u, y, 0.1), color, phase: i * 0.12, mode: 0 });
    });
  }
  // D1 顶：信标基座四周白色频闪
  for (let i = 0; i < 4; i++) {
    const a = (i * PI) / 2 + PI / 4;
    const r = OATH_BEACON.base.r + 0.06;
    out.push({ pos: new THREE.Vector3(Math.sin(a) * r, SHIP_HEIGHT + OATH_BEACON.base.h * 0.5, Math.cos(a) * r), color: '#ffffff', phase: 0, mode: 1 });
  }
  // 推进裙底沿：4 个面中心白色频闪（与顶部错相半拍）
  const skirtApo = HULL.radius * 0.72 * COS8;
  for (let i = 0; i < 4; i++) {
    const k = i * 2 + 1;
    const p = facePos(k, skirtApo, 0, -ENGINE.skirtH + 0.15, 0.12);
    out.push({ pos: p, color: '#ffffff', phase: 0.5, mode: 1 });
  }
  return out;
}

/* ---------------- 几何工具 ---------------- */

/** 折线 + 圆角弯头路径（弯头半径 bend） */
function polyCurve(pts: THREE.Vector3[], bend = 0.35): THREE.CurvePath<THREE.Vector3> {
  const path = new THREE.CurvePath<THREE.Vector3>();
  let prev = pts[0].clone();
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const c = pts[i + 1];
    const d1 = b.clone().sub(a);
    const l1 = d1.length();
    d1.normalize();
    const d2 = c.clone().sub(b);
    const l2 = d2.length();
    d2.normalize();
    const r = Math.min(bend, l1 / 2, l2 / 2);
    const p1 = b.clone().addScaledVector(d1, -r);
    const p2 = b.clone().addScaledVector(d2, r);
    path.add(new THREE.LineCurve3(prev, p1));
    path.add(new THREE.QuadraticBezierCurve3(p1, b.clone(), p2));
    prev = p2;
  }
  path.add(new THREE.LineCurve3(prev, pts[pts.length - 1].clone()));
  return path;
}

function tube(pts: [number, number, number][], r: number): THREE.TubeGeometry {
  const curve = polyCurve(pts.map((p) => new THREE.Vector3(...p)));
  return new THREE.TubeGeometry(curve, Math.max(8, Math.ceil(curve.getLength() / 0.4)), r, 8, false);
}

/** uv 重映射到矩形 / 缩放（贴图平铺） */
function remapUv(g: THREE.BufferGeometry, f: (u: number, v: number) => [number, number]): THREE.BufferGeometry {
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) {
    const [u, v] = f(uv.getX(i), uv.getY(i));
    uv.setXY(i, u, v);
  }
  uv.needsUpdate = true;
  return g;
}

/* ---------------- 组件 ---------------- */

export const HullDetails = memo(function HullDetails({ frontRef }: { frontRef: Ref<THREE.Group> }) {
  const res = useMemo(() => {
    const atlas = textAtlas(LABELS);
    const hazard = hazardTexture();
    const textMat = new THREE.MeshStandardMaterial({
      color: '#efe9da',
      map: atlas.texture,
      emissive: '#ffffff',
      emissiveMap: atlas.texture,
      emissiveIntensity: 0.3,
      alphaTest: 0.5,
      metalness: 0.2,
      roughness: 0.7,
    });
    const hazardMat = new THREE.MeshStandardMaterial({ color: '#ffffff', map: hazard, metalness: 0.3, roughness: 0.6 });
    /** 文字贴片几何：按高度 h 与 label 宽高比确定宽度 */
    const text = (label: string, h: number) => {
      const r = atlas.rects[label];
      const g = new THREE.PlaneGeometry(h * r.aspect, h);
      return remapUv(g, (u, v) => [r.u0 + (r.u1 - r.u0) * u, r.v0 + (r.v1 - r.v0) * v]);
    };
    /** 竖向警示条贴片：w × h，45° 条纹（贴图 1 张 = 0.6 m） */
    const hazardStrip = (w: number, h: number) => remapUv(new THREE.PlaneGeometry(w, h), (u, v) => [(u * w) / 0.6, (v * h) / 0.6]);
    // 推进裙上沿警示环带：截锥 y ∈ [−0.45, −0.1]，半径随裙边斜率
    const rAt = (y: number) => HULL.radius + (HULL.radius * 0.72 - HULL.radius) * (-y / ENGINE.skirtH) + 0.03;
    const skirtBand = new THREE.CylinderGeometry(rAt(-0.1), rAt(-0.45), 0.35, 8, 1, true, PI / 8).translate(0, -0.275, 0);
    const perim = 8 * 2 * rAt(-0.275) * SIN8;
    remapUv(skirtBand, (u, v) => [(u * perim) / 1.4, v * 0.25]);
    return {
      textMat,
      hazardMat,
      skirtBand,
      plates: Object.fromEntries(DETAIL_DECKS.map((d) => [d, text(d, 0.6)])) as Record<DeckId, THREE.BufferGeometry>,
      rsFront: text('RS-07', 0.85),
      rsBack: text('RS-07', 0.5),
      hatchText: text('HATCH', 0.2),
      hatchStrip: hazardStrip(0.22, 2.3),
    };
  }, []);

  return (
    <group>
      <Instances make={rivetMatrices} part="back" geo={RIVET_GEO} mat={RIVET_MAT} />
      <Instances make={ribMatrices} part="back" geo={RIB_GEO} mat={RIB_MAT} />
      <NavLights />
      {/* 后 5 面 + 推进裙 + 天线：常显合批 */}
      <StaticBatch>
        <Pipes />
        <Antennas />
        <mesh geometry={res.skirtBand} material={res.hazardMat} />
        {/* D2 后侧 RS-07（落在 P1 后侧立管之间） */}
        <Face k={4}>
          <mesh position={[0, deckFloorY('D2') + 1.0, 0.03]} geometry={res.rsBack} material={res.textMat} />
        </Face>
      </StaticBatch>
      {/* 前 3 面：编号贴片、RS-07、舱口 —— 随剖面隐藏 */}
      <group ref={frontRef}>
        <Instances make={rivetMatrices} part="front" geo={RIVET_GEO} mat={RIVET_MAT} />
        <Instances make={ribMatrices} part="front" geo={RIB_GEO} mat={RIB_MAT} />
        <StaticBatch>
          {DETAIL_DECKS.map((d) => (
            <DeckPlate key={d} deck={d} geo={res.plates[d]} mat={res.textMat} />
          ))}
          <Face k={0}>
            <group position={[0, deckFloorY('D2') + 1.6, 0]}>
              <mesh position={[0, 0, 0.02]}>
                <boxGeometry args={[3.4, 1.05, 0.04]} />
                <meshStandardMaterial color={HULL.darkColor} metalness={0.6} roughness={0.5} />
              </mesh>
              <mesh position={[0, 0, 0.05]} geometry={res.rsFront} material={res.textMat} />
            </group>
          </Face>
          <Hatch textGeo={res.hatchText} textMat={res.textMat} stripGeo={res.hatchStrip} stripMat={res.hazardMat} />
        </StaticBatch>
      </group>
    </group>
  );
});

/** 编号贴片（k = 1 面，右侧上沿；底板 + 文字） */
function DeckPlate({ deck, geo, mat }: { deck: DeckId; geo: THREE.BufferGeometry; mat: THREE.Material }) {
  const y = deckFloorY(deck) + 1.0;
  return (
    <Face k={1}>
      <group position={[2.9, y, 0]}>
        <mesh position={[0, 0, 0.015]}>
          <boxGeometry args={[1.5, 0.8, 0.03]} />
          <meshStandardMaterial color={HULL.darkColor} metalness={0.6} roughness={0.5} />
        </mesh>
        <mesh position={[-0.75, 0, 0.03]}>
          <boxGeometry args={[0.07, 0.8, 0.03]} />
          <meshStandardMaterial color={PALETTE.amber} metalness={0.3} roughness={0.5} />
        </mesh>
        <mesh position={[0.03, 0, 0.034]} geometry={geo} material={mat} />
      </group>
    </Face>
  );
}

/** D2 前右面（k = 1）检修舱口：框 + 门板 + 手轮 + 两侧警示条 + HATCH 字样 */
function Hatch({ textGeo, textMat, stripGeo, stripMat }: { textGeo: THREE.BufferGeometry; textMat: THREE.Material; stripGeo: THREE.BufferGeometry; stripMat: THREE.Material }) {
  const y0 = deckFloorY('D2') + 0.3;
  const W = 1.4;
  const H = 2.3;
  const frame = PALETTE.steelLight;
  return (
    <Face k={1}>
      <group position={[-1.4, y0, 0]}>
        <mesh position={[0, H / 2, 0.025]}>
          <boxGeometry args={[W - 0.04, H - 0.04, 0.05]} />
          <meshStandardMaterial color="#454e5e" metalness={0.65} roughness={0.45} />
        </mesh>
        {[-1, 1].map((s) => (
          <mesh key={`v${s}`} position={[s * (W / 2), H / 2, 0.06]}>
            <boxGeometry args={[0.12, H + 0.12, 0.1]} />
            <meshStandardMaterial color={frame} metalness={0.8} roughness={0.35} />
          </mesh>
        ))}
        {[0, H].map((y) => (
          <mesh key={`h${y}`} position={[0, y, 0.06]}>
            <boxGeometry args={[W + 0.12, 0.12, 0.1]} />
            <meshStandardMaterial color={frame} metalness={0.8} roughness={0.35} />
          </mesh>
        ))}
        <mesh position={[0, H * 0.5, 0.1]}>
          <torusGeometry args={[0.26, 0.04, 6, 16]} />
          <meshStandardMaterial color={PALETTE.oathRed} metalness={0.6} roughness={0.4} />
        </mesh>
        {[-1, 1].map((s) => (
          <mesh key={`z${s}`} position={[s * (W / 2 + 0.22), H / 2, 0.03]} geometry={stripGeo} material={stripMat} />
        ))}
        <mesh position={[0, H + 0.3, 0.03]} geometry={textGeo} material={textMat} />
      </group>
    </Face>
  );
}

type Part = 'front' | 'back';

const RIVET_GEO = new THREE.SphereGeometry(0.065, 6, 3, 0, PI * 2, 0, PI / 2);
const RIVET_MAT = new THREE.MeshStandardMaterial({ color: PALETTE.steelLight, metalness: 0.85, roughness: 0.3 });
const RIB_GEO = new THREE.BoxGeometry(0.26, 1, 0.26);
const RIB_MAT = new THREE.MeshStandardMaterial({ color: HULL.bandColor, metalness: 0.7, roughness: 0.45, flatShading: true });

/** 铆钉：每条非 D8 环带、每个面上下两行（半球头朝面外） */
function rivetMatrices(part: Part): THREE.Matrix4[] {
  const out: THREE.Matrix4[] = [];
  const o = new THREE.Object3D();
  const w = 2 * BAND_R * SIN8 - 0.6;
  const n = Math.floor(w / 0.55);
  for (const y of RIVET_BANDS) {
    for (let k = 0; k < 8; k++) {
      if (FRONT_FACES.has(k) !== (part === 'front')) continue;
      for (const dy of [-0.12, 0.12]) {
        for (let i = 0; i <= n; i++) {
          o.position.copy(facePos(k, BAND_APO, -w / 2 + (w / n) * i, y + dy, 0.005));
          // 先绕 y 转到面朝向，再绕局部 x 把半球极轴（+y）转到面外法向（+z）
          o.rotation.set(PI / 2, (k * PI) / 4, 0, 'YXZ');
          o.updateMatrix();
          out.push(o.matrix.clone());
        }
      }
    }
  }
  return out;
}

/** 竖向加强筋：每层 8 条棱线（棱线角 ψ = π/8 + jπ/4），跳过 D8；ψ = ±π/8（前 3 面之间）属于前侧 */
function ribMatrices(part: Part): THREE.Matrix4[] {
  const out: THREE.Matrix4[] = [];
  const o = new THREE.Object3D();
  for (const d of DETAIL_DECKS) {
    const y0 = deckFloorY(d) + 0.22;
    const y1 = deckTopY(d) - 0.22;
    if (touchesD8(y0, y1)) continue;
    for (let j = 0; j < 8; j++) {
      if ((j === 0 || j === 7) !== (part === 'front')) continue;
      const psi = PI / 8 + (j * PI) / 4;
      const r = HULL.radius + 0.04;
      o.position.set(r * Math.sin(psi), (y0 + y1) / 2, r * Math.cos(psi));
      o.rotation.set(0, psi, 0);
      o.scale.set(1, y1 - y0, 1);
      o.updateMatrix();
      out.push(o.matrix.clone());
    }
  }
  return out;
}

function Instances({ make, part, geo, mat }: { make: (p: Part) => THREE.Matrix4[]; part: Part; geo: THREE.BufferGeometry; mat: THREE.Material }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const ms = useMemo(() => make(part), [make, part]);
  useLayoutEffect(() => {
    const m = ref.current!;
    ms.forEach((x, i) => m.setMatrixAt(i, x));
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
  }, [ms]);
  return <instancedMesh ref={ref} args={[geo, mat, ms.length]} />;
}

/** 航行灯：1 个 InstancedMesh，instance 属性驱动颜色 / 相位 / 模式 */
function NavLights() {
  const ref = useRef<THREE.InstancedMesh>(null);
  const defs = useMemo(navLightDefs, []);
  const mat = useMemo(() => {
    const N = FX.navLights;
    return fxMaterial({
      name: 'navLights',
      vertexShader: NAV_VERT,
      fragmentShader: NAV_FRAG,
      uniforms: {
        uPeriod: { value: N.period },
        uDuty: { value: N.duty },
        uStrobe: { value: N.strobePeriod },
        uIntensity: { value: N.intensity },
      },
    });
  }, []);
  useLayoutEffect(() => {
    const m = ref.current!;
    const o = new THREE.Object3D();
    const col = new Float32Array(defs.length * 3);
    const ph = new Float32Array(defs.length);
    const md = new Float32Array(defs.length);
    const c = new THREE.Color();
    defs.forEach((d, i) => {
      o.position.copy(d.pos);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      c.set(d.color);
      col.set([c.r, c.g, c.b], i * 3);
      ph[i] = d.phase;
      md[i] = d.mode;
    });
    m.instanceMatrix.needsUpdate = true;
    m.geometry.setAttribute('aColor', new THREE.InstancedBufferAttribute(col, 3));
    m.geometry.setAttribute('aPhase', new THREE.InstancedBufferAttribute(ph, 1));
    m.geometry.setAttribute('aMode', new THREE.InstancedBufferAttribute(md, 1));
    m.computeBoundingSphere();
  }, [defs]);
  return (
    <instancedMesh ref={ref} args={[undefined, mat, defs.length]}>
      <sphereGeometry args={[0.17, 10, 8]} />
    </instancedMesh>
  );
}

/** 外露管线 / 线缆束：后侧斜面（k = 3, 5）三管束分上下两段，±X 侧（k = 2, 6）上段单管 + 双线缆；D8 段终止于接线盒 */
function Pipes() {
  const geos = useMemo(() => {
    const OFF = 0.42;
    const lower: [number, number] = [deckFloorY('D10') + 0.6, D8_Y0 - 0.6];
    const upper: [number, number] = [D8_Y1 + 0.6, HULL_TOP_Y - 0.6];
    const run = (u: number, [y0, y1]: [number, number], r: number, off = OFF): THREE.TubeGeometry =>
      // 两端弯入船壳
      tube(
        [
          [u, y0 - 0.25, 0],
          [u, y0, off],
          [u, y1, off],
          [u, y1 + 0.25, 0],
        ],
        r,
      );
    const bundle = [-0.26, 0, 0.26].flatMap((u) => [run(u, lower, 0.08), run(u, upper, 0.08)]);
    const sideMain = (s: number) => run(s * 2.6, upper, 0.13);
    const sideCables = (s: number) => [run(s * 2.84, [upper[0] + 0.4, deckFloorY('D2') - 0.6], 0.045, 0.33), run(s * 2.98, [upper[0] + 0.8, deckFloorY('D3') - 0.6], 0.045, 0.33)];
    return { bundle, side: { 2: [sideMain(1), ...sideCables(1)], 6: [sideMain(-1), ...sideCables(-1)] } as Record<number, THREE.TubeGeometry[]>, lower, upper };
  }, []);

  const clampYs = (y0: number, y1: number) => {
    const out: number[] = [];
    for (let y = y0 + 0.8; y < y1 - 0.3; y += 2.4) if (!RIVET_BANDS.some((b) => Math.abs(b - y) < 0.5)) out.push(y);
    return out;
  };

  return (
    <group>
      {[3, 5].map((k) => (
        <Face key={k} k={k}>
          {geos.bundle.map((g, i) => (
            <mesh key={i} geometry={g}>
              <meshStandardMaterial color={i % 3 === 1 ? '#7a5a3a' : PALETTE.steelLight} metalness={0.8} roughness={0.35} />
            </mesh>
          ))}
          {[geos.lower, geos.upper].flatMap(([y0, y1]) => [
            ...clampYs(y0, y1).map((y) => (
              <mesh key={`c${y}`} position={[0, y, 0.42]}>
                <boxGeometry args={[0.85, 0.12, 0.22]} />
                <meshStandardMaterial color={HULL.bandColor} metalness={0.7} roughness={0.4} />
              </mesh>
            )),
            // 端部接线盒（D8 侧终止）
            ...[y0 - 0.45, y1 + 0.45].map((y) => (
              <mesh key={`j${y}`} position={[0, y, 0.2]}>
                <boxGeometry args={[1.0, 0.5, 0.4]} />
                <meshStandardMaterial color={HULL.darkColor} metalness={0.6} roughness={0.5} />
              </mesh>
            )),
          ])}
        </Face>
      ))}
      {[2, 6].map((k) => (
        <Face key={k} k={k}>
          {geos.side[k].map((g, i) => (
            <mesh key={i} geometry={g}>
              <meshStandardMaterial color={i === 0 ? '#7a5a3a' : '#2b2f36'} metalness={i === 0 ? 0.8 : 0.3} roughness={i === 0 ? 0.35 : 0.7} />
            </mesh>
          ))}
          {clampYs(...geos.upper).map((y) => (
            <mesh key={y} position={[(k === 2 ? 1 : -1) * 2.75, y, 0.36]}>
              <boxGeometry args={[0.6, 0.1, 0.2]} />
              <meshStandardMaterial color={HULL.bandColor} metalness={0.7} roughness={0.4} />
            </mesh>
          ))}
        </Face>
      ))}
    </group>
  );
}

/** D2 外侧天线与传感器：+X 桅杆、后侧碟形天线、−X 传感器罩 */
function Antennas() {
  const y2 = deckFloorY('D2');
  const steel = PALETTE.steelLight;
  return (
    <group>
      {/* +X：外伸吊臂 + 竖桅 + 横担 */}
      <Face k={2}>
        <group position={[-1.0, y2 + 2.3, 0]}>
          <mesh position={[0, 0, 0.05]}>
            <boxGeometry args={[0.6, 0.6, 0.1]} />
            <meshStandardMaterial color={HULL.darkColor} metalness={0.6} roughness={0.5} />
          </mesh>
          <mesh position={[0, 0, 0.85]}>
            <boxGeometry args={[0.16, 0.16, 1.6]} />
            <meshStandardMaterial color={steel} metalness={0.8} roughness={0.35} />
          </mesh>
          <mesh position={[0, 1.5, 1.6]}>
            <cylinderGeometry args={[0.06, 0.09, 3.2, 6]} />
            <meshStandardMaterial color={steel} metalness={0.8} roughness={0.35} />
          </mesh>
          {[1.9, 2.5].map((y, i) => (
            <mesh key={y} position={[0, y, 1.6]}>
              <boxGeometry args={[0.9 - i * 0.3, 0.04, 0.04]} />
              <meshStandardMaterial color={steel} metalness={0.8} roughness={0.35} />
            </mesh>
          ))}
          <mesh position={[0, 3.15, 1.6]}>
            <sphereGeometry args={[0.09, 8, 6]} />
            <meshStandardMaterial color={PALETTE.oathRed} metalness={0.4} roughness={0.5} />
          </mesh>
        </group>
      </Face>
      {/* 后侧：碟形天线（支杆穿过 P1 立管之间，碟面朝外上方） */}
      <Face k={4}>
        <group position={[0, y2 + 2.6, 0]}>
          <mesh position={[0, 0, 0.7]} rotation={[PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.08, 0.1, 1.4, 8]} />
            <meshStandardMaterial color={steel} metalness={0.8} roughness={0.35} />
          </mesh>
          <group position={[0, 0, 1.4]} rotation={[-0.5, 0, 0]}>
            <mesh position={[0, 0, 1.0]} rotation={[-PI / 2, 0, 0]}>
              <sphereGeometry args={[1.0, 20, 6, 0, PI * 2, 0, 0.7]} />
              <meshStandardMaterial color="#c9ced6" metalness={0.5} roughness={0.45} side={THREE.DoubleSide} />
            </mesh>
            <mesh position={[0, 0, 0.55]} rotation={[PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.03, 0.03, 0.9, 6]} />
              <meshStandardMaterial color={steel} metalness={0.8} roughness={0.35} />
            </mesh>
            <mesh position={[0, 0, 1.0]}>
              <sphereGeometry args={[0.08, 8, 6]} />
              <meshStandardMaterial color={HULL.darkColor} metalness={0.6} roughness={0.5} />
            </mesh>
          </group>
        </group>
      </Face>
      {/* −X：半球传感器罩 + 方形光学传感器 */}
      <Face k={6}>
        <group position={[1.6, y2 + 2.2, 0]}>
          <mesh position={[0, 0, 0.1]} rotation={[PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.62, 0.62, 0.2, 12]} />
            <meshStandardMaterial color={HULL.darkColor} metalness={0.6} roughness={0.5} />
          </mesh>
          <mesh position={[0, 0, 0.2]} rotation={[PI / 2, 0, 0]}>
            <sphereGeometry args={[0.52, 16, 8, 0, PI * 2, 0, PI / 2]} />
            <meshStandardMaterial color="#d6dbe2" metalness={0.2} roughness={0.35} />
          </mesh>
        </group>
        <group position={[-1.6, y2 + 1.2, 0]}>
          <mesh position={[0, 0, 0.18]}>
            <boxGeometry args={[0.55, 0.38, 0.36]} />
            <meshStandardMaterial color={steel} metalness={0.8} roughness={0.35} />
          </mesh>
          <mesh position={[0, 0, 0.38]} rotation={[PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.12, 0.12, 0.06, 12]} />
            <meshStandardMaterial color="#0b0d12" metalness={0.9} roughness={0.15} />
          </mesh>
        </group>
      </Face>
    </group>
  );
}

