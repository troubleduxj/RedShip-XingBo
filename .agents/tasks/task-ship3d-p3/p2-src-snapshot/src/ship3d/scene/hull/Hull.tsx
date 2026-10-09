/* ============================================================
   船体：8 边形柱壳，按甲板分段。
   每段拆成「前半壳」（朝观众的 3 个面，剖面模式淡出）与「后半壳」（5 个面，始终可见）。
   CylinderGeometry 中 θ=0 指向 +Z，顶点 x = r·sinθ，z = r·cosθ；
   thetaStart = π/8 时各面中心朝向 kπ/4，正对观众的是一个平面。
   墓园段（D8）加厚装甲环，+X 面局部面板缺失形成破口（外观可见结霜休眠舱）。
   P2（B4）：非 D8 壳材质加面板贴图；D8 段与破口继续用 P1 无贴图材质（独立实例）；
   誓约红带上下白色描边；铆钉 / 加强筋 / 航行灯 / 管线 / 天线 / 编号等见 HullDetails.tsx。
   ============================================================ */
import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { DECKS, DECK_ORDER, HULL, HULL_TOP_Y, PALETTE, deckFloorY, type DeckId } from '../../ship.config';
import { useShipStage } from '../../stage/ShipStageContext';
import { StaticBatch } from '../batch/StaticBatch';
import { panelTexture } from '../textures/procedural';
import { HullDetails } from './HullDetails';

const PI = Math.PI;
/** 前半壳：3 个面 */
const FRONT = { start: -3 * PI / 8, length: (3 * PI) / 4, segs: 3 };
/** 后半壳：5 个面 */
const BACK = { start: (3 * PI) / 8, length: (5 * PI) / 4, segs: 5 };
/** D8 后半壳去掉 +X 面（破口面单独用面板拼） */
const BACK_D8 = { start: (5 * PI) / 8, length: PI, segs: 4 };

/** 船体覆盖的甲板（D1 为玻璃穹顶，不在此） */
const HULL_DECKS = DECK_ORDER.filter((d) => d !== 'D1');

export function deckRadius(deck: DeckId): number {
  return deck === 'D8' ? HULL.radius + HULL.armorExtra : HULL.radius;
}

/** 面中心距中心的距离（内切半径） */
function apothem(r: number) {
  return r * Math.cos(PI / 8);
}
function faceWidth(r: number) {
  return 2 * r * Math.sin(PI / 8);
}

/** 破口面板网格：4 列 × 6 行，缺失的面板形成破口 */
const BREACH = {
  cols: 4,
  rows: 6,
  missing: new Set(['1,2', '2,2', '1,3', '2,3', '2,4', '3,3', '1,1']),
};

function useDamped(target: number, rate: number) {
  const v = useRef(target);
  return (dt: number) => {
    v.current += (target - v.current) * (1 - Math.exp(-rate * dt));
    return v.current;
  };
}

export function Hull() {
  const { state } = useShipStage();
  const cutaway = state.mode === 'cutaway';

  // 非 D8 段：面板分割线 / 铆钉点贴图（uv 已在 MergedShells 中按面宽 / 层高换算，repeat = 1）
  const frontMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: HULL.color, map: panelTexture(), metalness: 0.55, roughness: 0.55, flatShading: true, transparent: true, side: THREE.DoubleSide }),
    [],
  );
  const backMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: HULL.color, map: panelTexture(), metalness: 0.55, roughness: 0.6, flatShading: true, side: THREE.DoubleSide }),
    [],
  );
  // D8 段与破口：P1 原样的无贴图材质（独立实例）
  const d8FrontMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: HULL.color, metalness: 0.55, roughness: 0.55, flatShading: true, transparent: true, side: THREE.DoubleSide }),
    [],
  );
  const d8BackMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: HULL.color, metalness: 0.55, roughness: 0.6, flatShading: true, side: THREE.DoubleSide }),
    [],
  );
  const bandMat = useMemo(() => new THREE.MeshStandardMaterial({ color: HULL.bandColor, metalness: 0.7, roughness: 0.45, flatShading: true }), []);
  const oathMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: PALETTE.oathRed, emissive: PALETTE.oathRed, emissiveIntensity: 0.6, metalness: 0.3, roughness: 0.5 }),
    [],
  );

  const frontDeco = useRef<THREE.Group>(null);
  const frontDetail = useRef<THREE.Group>(null);
  const step = useDamped(cutaway ? HULL.cutawayOpacity : 1, 3.5);

  useFrame((_, dt) => {
    const op = step(dt);
    for (const m of [frontMat, d8FrontMat]) {
      m.opacity = op;
      m.depthWrite = op > 0.6;
    }
    // 装饰环 / 誓约红带 / 船壳细节的前半部分随前壳隐藏
    if (frontDeco.current) frontDeco.current.visible = op > 0.5;
    if (frontDetail.current) frontDetail.current.visible = op > 0.5;
  });

  return (
    <group>
      <MergedShells frontMat={frontMat} backMat={backMat} />
      {/* D8 段保持 P1 原样（BACK_D8 + 加厚半径 + 无贴图材质），不并入合并壳 */}
      <DeckShell deck="D8" frontMat={d8FrontMat} backMat={d8BackMat} />
      <Bands frontRef={frontDeco} bandMat={bandMat} oathMat={oathMat} />
      <Windows cutaway={cutaway} />
      <Breach backMat={d8BackMat} />
      <BackPipes />
      <HullDetails frontRef={frontDetail} />
    </group>
  );
}

/** 非 D8 甲板的前 / 后半壳各手工合成 1 个几何（前壳透明，StaticBatch 会排除，所以手工合并） */
function MergedShells({ frontMat, backMat }: { frontMat: THREE.Material; backMat: THREE.Material }) {
  const { front, back } = useMemo(() => {
    const part = (p: typeof FRONT) =>
      HULL_DECKS.filter((d) => d !== 'D8').map((d) => {
        const r = deckRadius(d);
        const h = DECKS[d].height;
        const g = new THREE.CylinderGeometry(r, r, h, p.segs, 1, true, p.start, p.length).translate(0, deckFloorY(d) + h / 2, 0);
        // 面板贴图换算：横向每个面 1 张（PANEL_TILE.cols 块 ≈ 1.9 m），纵向约每 2 m 层高 1 张
        const rows = Math.max(1, Math.round(h / 2));
        const uv = g.getAttribute('uv') as THREE.BufferAttribute;
        for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * p.segs, uv.getY(i) * rows);
        return g;
      });
    const merge = (geos: THREE.BufferGeometry[]) => {
      const g = mergeGeometries(geos, false)!;
      for (const s of geos) s.dispose();
      g.computeBoundingSphere();
      return g;
    };
    return { front: merge(part(FRONT)), back: merge(part(BACK)) };
  }, []);
  return (
    <group>
      <mesh geometry={front} material={frontMat} />
      <mesh geometry={back} material={backMat} />
    </group>
  );
}

function DeckShell({ deck, frontMat, backMat }: { deck: DeckId; frontMat: THREE.Material; backMat: THREE.Material }) {
  const r = deckRadius(deck);
  const h = DECKS[deck].height;
  const y = deckFloorY(deck) + h / 2;
  const back = deck === 'D8' ? BACK_D8 : BACK;
  return (
    <group position={[0, y, 0]}>
      <mesh material={frontMat}>
        <cylinderGeometry args={[r, r, h, FRONT.segs, 1, true, FRONT.start, FRONT.length]} />
      </mesh>
      <mesh material={backMat}>
        <cylinderGeometry args={[r, r, h, back.segs, 1, true, back.start, back.length]} />
      </mesh>
    </group>
  );
}

/** 甲板分隔环带 + 誓约红涂装带（D2、D7 各一道） */
function Bands({ frontRef, bandMat, oathMat }: { frontRef: React.Ref<THREE.Group>; bandMat: THREE.Material; oathMat: THREE.Material }) {
  const rings = useMemo(() => {
    const ys: { y: number; r: number }[] = [];
    for (const d of HULL_DECKS) ys.push({ y: deckFloorY(d), r: deckRadius(d) + 0.28 });
    ys.push({ y: HULL_TOP_Y, r: HULL.radius + 0.28 });
    // D8 上下沿已加厚
    return ys.map((v) => (Math.abs(v.y - deckFloorY('D7')) < 1e-6 || Math.abs(v.y - deckFloorY('D8')) < 1e-6 ? { ...v, r: deckRadius('D8') + 0.28 } : v));
  }, []);
  const oath = (['D2', 'D7'] as DeckId[]).map((d) => ({ y: deckFloorY(d) + DECKS[d].height * 0.72, r: HULL.radius + 0.12 }));
  // 誓约红带上下白色细描边
  const trims = oath.flatMap((v) => [-1, 1].map((s) => ({ y: v.y + s * 0.27, r: v.r + 0.015 })));
  const trimMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#e9e6dc', metalness: 0.3, roughness: 0.5, flatShading: true }), []);

  const ring = (y: number, r: number, h: number, part: typeof FRONT, mat: THREE.Material, key: string) => (
    <mesh key={key} position={[0, y, 0]} material={mat}>
      <cylinderGeometry args={[r, r, h, part.segs, 1, true, part.start, part.length]} />
    </mesh>
  );

  return (
    <group>
      {/* 前半部分：独立合批根，整组随剖面隐藏 */}
      <group ref={frontRef}>
        <StaticBatch>
          {rings.map((v, i) => ring(v.y, v.r, 0.4, FRONT, bandMat, `f${i}`))}
          {oath.map((v, i) => ring(v.y, v.r, 0.5, FRONT, oathMat, `of${i}`))}
          {trims.map((v, i) => ring(v.y, v.r, 0.05, FRONT, trimMat, `tf${i}`))}
        </StaticBatch>
      </group>
      <StaticBatch>
        {rings.map((v, i) => ring(v.y, v.r, 0.4, BACK, bandMat, `b${i}`))}
        {oath.map((v, i) => ring(v.y, v.r, 0.5, BACK, oathMat, `ob${i}`))}
        {trims.map((v, i) => ring(v.y, v.r, 0.05, BACK, trimMat, `tb${i}`))}
      </StaticBatch>
    </group>
  );
}

/** 生活区（D3–D6）钨丝暖光窗带：外观模式下全船唯一的暖窗段 */
function Windows({ cutaway }: { cutaway: boolean }) {
  const front = useRef<THREE.InstancedMesh>(null);
  const back = useRef<THREE.InstancedMesh>(null);
  const { fr, bk } = useMemo(() => {
    const fr: THREE.Matrix4[] = [];
    const bk: THREE.Matrix4[] = [];
    const o = new THREE.Object3D();
    for (const d of ['D3', 'D4', 'D5', 'D6'] as DeckId[]) {
      const a = apothem(deckRadius(d)) + 0.04;
      const y = deckFloorY(d) + DECKS[d].height * 0.55;
      for (let k = 0; k < 8; k++) {
        const phi = (k * PI) / 4;
        for (const off of [-1.5, 1.5]) {
          // 面切向：(cosφ, 0, -sinφ)
          o.position.set(a * Math.sin(phi) + off * Math.cos(phi), y, a * Math.cos(phi) - off * Math.sin(phi));
          o.rotation.set(0, phi, 0);
          o.scale.set(1, d === 'D3' ? 1.6 : 1, 1);
          o.updateMatrix();
          (k === 0 || k === 1 || k === 7 ? fr : bk).push(o.matrix.clone());
        }
      }
    }
    return { fr, bk };
  }, []);

  useLayoutEffect(() => {
    fr.forEach((m, i) => front.current!.setMatrixAt(i, m));
    bk.forEach((m, i) => back.current!.setMatrixAt(i, m));
    front.current!.instanceMatrix.needsUpdate = true;
    back.current!.instanceMatrix.needsUpdate = true;
  }, [fr, bk]);

  return (
    <group>
      <instancedMesh ref={front} args={[undefined, undefined, fr.length]} visible={!cutaway}>
        <boxGeometry args={[1.5, 0.75, 0.1]} />
        <meshStandardMaterial color={PALETTE.tungsten} emissive={PALETTE.tungsten} emissiveIntensity={2.2} toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={back} args={[undefined, undefined, bk.length]}>
        <boxGeometry args={[1.5, 0.75, 0.1]} />
        <meshStandardMaterial color={PALETTE.tungsten} emissive={PALETTE.tungsten} emissiveIntensity={2.2} toneMapped={false} />
      </instancedMesh>
    </group>
  );
}

/** 墓园 +X 面：面板网格 + 缺失面板 + 撕裂金属碎片 */
function Breach({ backMat }: { backMat: THREE.Material }) {
  const panels = useRef<THREE.InstancedMesh>(null);
  const shards = useRef<THREE.InstancedMesh>(null);
  const r = deckRadius('D8');
  const a = apothem(r);
  const w = faceWidth(r);
  const h = DECKS.D8.height;
  const y0 = deckFloorY('D8');
  const pw = w / BREACH.cols;
  const ph = h / BREACH.rows;

  const { panelM, shardM } = useMemo(() => {
    const o = new THREE.Object3D();
    const panelM: THREE.Matrix4[] = [];
    const shardM: THREE.Matrix4[] = [];
    // 破口面 φ = π/2（+X），切向 u 沿 -Z
    for (let c = 0; c < BREACH.cols; c++) {
      for (let rr = 0; rr < BREACH.rows; rr++) {
        const u = -w / 2 + pw * (c + 0.5);
        const y = y0 + ph * (rr + 0.5);
        if (BREACH.missing.has(`${c},${rr}`)) {
          // 缺失面板边缘撕裂碎片：朝外翻卷的扁锥
          for (let s = 0; s < 3; s++) {
            const seed = c * 31 + rr * 17 + s * 7;
            const ju = ((seed * 9301 + 49297) % 233280) / 233280 - 0.5;
            const jy = ((seed * 4271 + 12345) % 233280) / 233280 - 0.5;
            o.position.set(a + 0.15, y + jy * ph, -(u + ju * pw));
            o.rotation.set(jy * 1.2, 0, -PI / 2 + ju * 1.4);
            o.scale.set(0.35, 0.9 + Math.abs(ju), 0.08);
            o.updateMatrix();
            shardM.push(o.matrix.clone());
          }
          continue;
        }
        o.position.set(a, y, -u);
        o.rotation.set(0, PI / 2, 0);
        o.scale.set(1, 1, 1);
        o.updateMatrix();
        panelM.push(o.matrix.clone());
      }
    }
    return { panelM, shardM };
  }, [a, w, pw, ph, y0]);

  useLayoutEffect(() => {
    panelM.forEach((m, i) => panels.current!.setMatrixAt(i, m));
    shardM.forEach((m, i) => shards.current!.setMatrixAt(i, m));
    panels.current!.instanceMatrix.needsUpdate = true;
    shards.current!.instanceMatrix.needsUpdate = true;
  }, [panelM, shardM]);

  return (
    <group>
      <instancedMesh ref={panels} args={[undefined, undefined, panelM.length]} material={backMat}>
        <boxGeometry args={[pw - 0.06, ph - 0.06, 0.25]} />
      </instancedMesh>
      <instancedMesh ref={shards} args={[undefined, undefined, shardM.length]}>
        <coneGeometry args={[1, 1, 3]} />
        <meshStandardMaterial color="#4a3f3a" metalness={0.7} roughness={0.5} flatShading />
      </instancedMesh>
      {/* 破口边缘冷霜光 */}
      <mesh position={[a + 0.02, y0 + ph * 3, -(-w / 2 + pw * 2)]} rotation={[0, PI / 2, 0]}>
        <planeGeometry args={[pw * 2.4, ph * 3.4]} />
        <meshBasicMaterial color={PALETTE.frost} transparent opacity={0.05} toneMapped={false} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

/** 后侧外露管线 */
function BackPipes() {
  const a = apothem(HULL.radius) + 0.35;
  const xs = [-2.2, -1.2, 1.2, 2.2];
  return (
    <StaticBatch>
      {xs.map((x) => (
        <mesh key={x} position={[x, HULL_TOP_Y / 2, -a]}>
          <cylinderGeometry args={[0.18, 0.18, HULL_TOP_Y, 8]} />
          <meshStandardMaterial color={PALETTE.steelLight} metalness={0.8} roughness={0.35} />
        </mesh>
      ))}
    </StaticBatch>
  );
}
