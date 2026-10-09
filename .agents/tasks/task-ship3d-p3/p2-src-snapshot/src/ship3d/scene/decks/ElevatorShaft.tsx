/* ============================================================
   中央电梯井（D10 地板 → 穹顶）+ 轿厢 + 甲板楼板 + D7/D8 红色防爆封锁闸
   井壁为淡色玻璃，轿厢在剖面中始终可见；D8 停靠口封死。
   P2（FEAT-004 C3）：井道导轨 / 配重（跳过 D8 区间）、楼层指示灯 InstancedMesh、复古轿厢。
   ============================================================ */
import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FX } from '../../fx.config';
import {
  BLAST_HATCH,
  DECK_ORDER,
  ELEVATOR,
  ELEVATOR_DOOR,
  HULL,
  PALETTE,
  SHAFT,
  SHAFT_TOP_Y,
  deckAtY,
  deckFloorY,
  deckTopY,
  isDeckLocked,
  type DeckId,
  type Vec3,
} from '../../ship.config';
import { useShipWorld } from '../../stage/WorldContext';
import { StaticBatch } from '../batch/StaticBatch';
import { Hazard } from './decor';
import { B, Sp, UNIT_BOX, mat } from './primitives';
import { Screen } from './Screen';

const HX = SHAFT.halfX;
const HZ = SHAFT.halfZ;
const FRAME_X = ELEVATOR_DOOR.frameX;
const FRAME_H = ELEVATOR_DOOR.frameH;
const FRAME_POST = 0.12;

/** 八边形楼板（中央留电梯井洞），挤出厚度 = slabThickness */
function useSlabGeometry(withHole: boolean) {
  return useMemo(() => {
    const r = HULL.radius * 0.995;
    const shape = new THREE.Shape();
    for (let k = 0; k < 8; k++) {
      const th = Math.PI / 8 + (k * Math.PI) / 4;
      // 形状平面 (sx, sy) 旋转 -π/2 后映射到世界 (x, -z)
      const sx = r * Math.sin(th);
      const sy = -r * Math.cos(th);
      if (k === 0) shape.moveTo(sx, sy);
      else shape.lineTo(sx, sy);
    }
    shape.closePath();
    if (withHole) {
      const hole = new THREE.Path();
      hole.moveTo(-HX, -HZ);
      hole.lineTo(HX, -HZ);
      hole.lineTo(HX, HZ);
      hole.lineTo(-HX, HZ);
      hole.closePath();
      shape.holes.push(hole);
    }
    const g = new THREE.ExtrudeGeometry(shape, { depth: HULL.slabThickness, bevelEnabled: false });
    g.rotateX(-Math.PI / 2);
    return g;
  }, [withHole]);
}

/** 全部甲板楼板（始终可见：外观模式下也封住船体顶 / 底） */
export function Slabs() {
  const holed = useSlabGeometry(true);
  const solid = useSlabGeometry(false);
  const m = mat('#1c222c', undefined, 1, 0.6, 0.55);
  const edge = mat('#2c3546', undefined, 1, 0.7, 0.4);
  // 楼板（holed × 9 + D10 solid）与前沿亮边共享材质 → 合批后 2 个 draw call
  return (
    <StaticBatch>
      {DECK_ORDER.map((d) => (
        <group key={d} position={[0, deckFloorY(d) - HULL.slabThickness, 0]}>
          <mesh geometry={d === 'D10' ? solid : holed} material={m} />
          {/* 楼板前沿亮边，剖面时勾勒层线 */}
          <mesh geometry={UNIT_BOX} position={[0, HULL.slabThickness / 2, HULL.radius * Math.cos(Math.PI / 8) - 0.15]} material={edge} scale={[2 * HULL.radius * Math.sin(Math.PI / 8), HULL.slabThickness + 0.02, 0.3]} />
        </group>
      ))}
    </StaticBatch>
  );
}

/** 玻璃井壁（后、左、右）：透明不进 StaticBatch，手工合成 1 个几何 */
function useGlassGeometry(H: number) {
  return useMemo(() => {
    const back = new THREE.PlaneGeometry(HX * 2, H).translate(0, H / 2, -HZ);
    const left = new THREE.PlaneGeometry(HZ * 2, H).rotateY(Math.PI / 2).translate(-HX, H / 2, 0);
    const right = new THREE.PlaneGeometry(HZ * 2, H).rotateY(Math.PI / 2).translate(HX, H / 2, 0);
    const g = mergeGeometries([back, left, right], false)!;
    for (const p of [back, left, right]) p.dispose();
    g.computeBoundingSphere();
    return g;
  }, [H]);
}

/** 井道框架：4 根立柱 + 每层横梁 + 前侧门框 + 玻璃井壁 */
export function ElevatorShaft() {
  const glass = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#7fa7c9', metalness: 0.2, roughness: 0.1, transparent: true, opacity: 0.1, depthWrite: false, side: THREE.DoubleSide }),
    [],
  );
  const frame = '#4a5568';
  const H = SHAFT_TOP_Y;
  const glassGeo = useGlassGeometry(H);
  return (
    <group>
      {/* 玻璃井壁（后、左、右，合成 1 个几何） */}
      <mesh geometry={glassGeo} material={glass} />
      {/* 框架、门框、指示灯、D8 封锁横杆：全部静态，合批 */}
      <StaticBatch>
        {/* 立柱 */}
        {[-1, 1].flatMap((sx) => [-1, 1].map((sz) => <B key={`${sx}${sz}`} p={[sx * HX, H / 2, sz * HZ]} s={[0.16, H, 0.16]} c={frame} metal={0.8} rough={0.35} />))}
        {/* 井顶盖 */}
        <B p={[0, H + 0.15, 0]} s={[HX * 2 + 0.3, 0.3, HZ * 2 + 0.3]} c={HULL.bandColor} metal={0.7} rough={0.4} />
        {DECK_ORDER.map((d) => {
          const y = deckFloorY(d);
          const locked = isDeckLocked(d);
          return (
            <group key={d} position={[0, y, 0]}>
              {/* 每层门框（尺寸由 ELEVATOR_DOOR 派生） */}
              <B p={[-FRAME_X, FRAME_H / 2, HZ + 0.02]} s={[FRAME_POST, FRAME_H, FRAME_POST]} c={frame} metal={0.8} rough={0.35} />
              <B p={[FRAME_X, FRAME_H / 2, HZ + 0.02]} s={[FRAME_POST, FRAME_H, FRAME_POST]} c={frame} metal={0.8} rough={0.35} />
              <B p={[0, FRAME_H + 0.02, HZ + 0.02]} s={[2 * FRAME_X + FRAME_POST, 0.14, 0.14]} c={frame} metal={0.8} rough={0.35} />
              {/* 停靠指示灯见 FloorIndicators（InstancedMesh，逐帧着色） */}
              {locked &&
                // D8 停靠口：红色封锁横杆
                [0.5, 1.2, 1.9, 2.6].map((by) => <B key={by} p={[0, by, HZ + 0.1]} s={[2.4, 0.16, 0.08]} c={PALETTE.oathRed} e={PALETTE.oathRed} ei={0.8} />)}
            </group>
          );
        })}
        {/* 轿厢导轨 2 根 + 配重导轨 2 根 + 配重块（跳过 D8 区间：D8 外观冻结） */}
        {RAIL_SEGMENTS.flatMap(([y0, y1]) => [
          ...[-1, 1].map((sx) => <B key={`rail${sx}${y0}`} p={[sx * RAIL_X, (y0 + y1) / 2, 0]} s={[0.06, y1 - y0, 0.12]} c={frame} metal={0.8} rough={0.3} />),
          ...[-1, 1].map((sx) => <B key={`cwr${sx}${y0}`} p={[sx * 0.55, (y0 + y1) / 2, CW_Z]} s={[0.04, y1 - y0, 0.04]} c={frame} metal={0.8} rough={0.3} />),
        ])}
        <group position={[0, CW_Y, CW_Z]}>
          <B p={[0, 0, 0]} s={[0.9, 1.6, 0.1]} c="#2a2f38" metal={0.8} rough={0.3} />
          {[-0.6, -0.2, 0.2, 0.6].map((y) => (
            <B key={y} p={[0, y, 0.055]} s={[0.92, 0.03, 0.02]} c={frame} metal={0.8} rough={0.3} />
          ))}
          <Hazard w={0.9} h={0.14} p={[0, 0.72, 0.054]} />
          {/* 吊绳（向上至井顶） */}
          <B p={[0, (SHAFT_TOP_Y - CW_Y + 0.8) / 2, 0]} s={[0.025, SHAFT_TOP_Y - CW_Y - 0.8, 0.025]} c="#8a8f98" metal={0.8} rough={0.3} />
        </group>
      </StaticBatch>
      <FloorIndicators />
    </group>
  );
}

/** 轿厢导轨 x、配重导轨 / 配重块 z 与高度 */
const RAIL_X = ELEVATOR.car.w / 2 + 0.1;
const CW_Z = -(HZ - 0.08);
const CW_Y = deckFloorY('D5') + 1.2;
/** 导轨分段：跳过 D8（[地板, 天花]） */
const RAIL_SEGMENTS: [number, number][] = [
  [0, deckFloorY('D8')],
  [deckTopY('D8'), SHAFT_TOP_Y],
];

/* ---------------- 楼层指示灯（C3） ---------------- */

interface Indicator {
  deck: DeckId;
  kind: 'lamp' | 'up' | 'down';
  locked: boolean;
}

/** 每层门顶 1 盏灯；非封锁层左右各一个上 / 下箭头（V 形两根短条）。D8 只有常红灯（与 P1 外观一致） */
const INDICATORS: { def: Indicator; pos: Vec3; rotZ: number; scale: Vec3 }[] = DECK_ORDER.flatMap((deck) => {
  const y = deckFloorY(deck) + FRAME_H + 0.22;
  const z = HZ + 0.05;
  const locked = isDeckLocked(deck);
  const out: { def: Indicator; pos: Vec3; rotZ: number; scale: Vec3 }[] = [{ def: { deck, kind: 'lamp', locked }, pos: [0, y, z], rotZ: 0, scale: [0.5, 0.12, 0.05] }];
  if (!locked) {
    const bar: Vec3 = [0.11, 0.028, 0.03];
    // 上箭头 ^（x = −0.45）：左条 +45°、右条 −45°；下箭头 v（x = +0.45）相反
    for (const [kind, cx, sgn] of [
      ['up', -0.45, 1],
      ['down', 0.45, -1],
    ] as const) {
      out.push({ def: { deck, kind, locked }, pos: [cx - 0.036, y, z], rotZ: (sgn * Math.PI) / 4, scale: bar });
      out.push({ def: { deck, kind, locked }, pos: [cx + 0.036, y, z], rotZ: (-sgn * Math.PI) / 4, scale: bar });
    }
  }
  return out;
});

const C_AMBER = new THREE.Color(PALETTE.amber);
const C_RED = new THREE.Color(PALETTE.oathRed);
const C_TMP = new THREE.Color();

/** 1 个 InstancedMesh：轿厢所在层亮琥珀、运行方向箭头闪烁、封锁层常红、其余暗 */
function FloorIndicators() {
  const { world } = useShipWorld();
  const ref = useRef<THREE.InstancedMesh>(null);
  const material = useMemo(() => new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }), []);

  const paint = (time: number) => {
    const m = ref.current!;
    const e = world.elevator;
    const cur = deckAtY(e.y + 0.01);
    const period = FX.elevatorIndicator.blinkPeriod;
    const blinkOn = time % period < period / 2;
    INDICATORS.forEach(({ def }, i) => {
      if (def.kind === 'lamp') {
        if (def.locked) C_TMP.copy(C_RED).multiplyScalar(3);
        else C_TMP.copy(C_AMBER).multiplyScalar(def.deck === cur ? 2.4 : 0.22);
      } else {
        const active = e.dir === def.kind;
        C_TMP.copy(C_AMBER).multiplyScalar(active ? (blinkOn ? 2.6 : 0.3) : 0.08);
      }
      m.setColorAt(i, C_TMP);
    });
    m.instanceColor!.needsUpdate = true;
  };

  useLayoutEffect(() => {
    const m = ref.current!;
    const o = new THREE.Object3D();
    INDICATORS.forEach(({ pos, rotZ, scale }, i) => {
      o.position.set(...pos);
      o.rotation.set(0, 0, rotZ);
      o.scale.set(...scale);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
    paint(0);
    m.computeBoundingSphere();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useFrame(({ clock }) => paint(clock.elapsedTime));

  return <instancedMesh ref={ref} args={[UNIT_BOX, material, INDICATORS.length]} />;
}

/** 每扇轿厢门的栅条数 */
const GATE_BARS = 7;
const BAR_TMP = new THREE.Object3D();

/**
 * 电梯轿厢（C3 复古样式）：铆钉框、钨丝顶灯、铜扶手、后壁 CRT 楼层读数屏、
 * 双扇半透明门 + 折叠铜栅条。位置与门开合从 ShipWorld 读取（不触发 React 渲染）。
 */
export function ElevatorCar() {
  const { world } = useShipWorld();
  const g = useRef<THREE.Group>(null);
  const dl = useRef<THREE.Mesh>(null);
  const dr = useRef<THREE.Mesh>(null);
  const bars = useRef<THREE.InstancedMesh>(null);
  const lastDoor = useRef(-1);
  const { w, h, d } = ELEVATOR.car;
  const barMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#b08a3e', metalness: 0.85, roughness: 0.3 }), []);
  useFrame(() => {
    const e = world.elevator;
    if (g.current) g.current.position.y = e.y;
    if (e.door === lastDoor.current) return;
    lastDoor.current = e.door;
    // 两扇门向两侧收拢：内沿从 0 移到 ±halfOpen，外沿贴住轿厢侧框
    const inner = ELEVATOR_DOOR.halfOpen * e.door;
    const width = w / 2 - inner;
    for (const [m, s] of [[dl.current, -1], [dr.current, 1]] as const) {
      if (!m) continue;
      m.scale.x = width;
      m.position.x = s * (inner + width / 2);
    }
    // 折叠栅栏门：每扇 GATE_BARS 根铜栅条均布在门扇当前跨度内，开门时向两侧挤拢
    const b = bars.current;
    if (b) {
      for (let k = 0; k < GATE_BARS * 2; k++) {
        const s = k < GATE_BARS ? -1 : 1;
        const j = k % GATE_BARS;
        BAR_TMP.position.set(s * (inner + (width * (j + 0.5)) / GATE_BARS), h / 2, d / 2 + 0.05);
        BAR_TMP.scale.set(0.025, h - 0.28, 0.025);
        BAR_TMP.updateMatrix();
        b.setMatrixAt(k, BAR_TMP.matrix);
      }
      b.instanceMatrix.needsUpdate = true;
    }
  });
  const shell = '#566173';
  const brass = '#b08a3e';
  const rivetYs = useMemo(() => Array.from({ length: 9 }, (_, i) => 0.25 + (i * (h - 0.5)) / 8), [h]);
  return (
    <group ref={g}>
      {/* 轿厢静态件：合批根位于移动组内，随轿厢整体移动 */}
      <StaticBatch>
        <B p={[0, 0.05, 0]} s={[w, 0.1, d]} c="#20262f" metal={0.7} rough={0.5} />
        <B p={[0, h - 0.05, 0]} s={[w, 0.1, d]} c="#20262f" metal={0.7} rough={0.5} />
        {/* 钨丝顶灯：灯罩 + 灯泡 + 4 根护条 */}
        <mesh position={[0, h - 0.14, 0]} material={mat('#3a3f48', undefined, 1, 0.8, 0.3)}>
          <cylinderGeometry args={[0.14, 0.26, 0.1, 12]} />
        </mesh>
        <Sp p={[0, h - 0.25, 0]} rad={0.09} c="#fff2d8" e={PALETTE.tungsten} ei={2.4} />
        {[0, 1, 2, 3].map((i) => {
          const a = (i * Math.PI) / 2 + Math.PI / 4;
          return <B key={`cage${i}`} p={[Math.sin(a) * 0.13, h - 0.27, Math.cos(a) * 0.13]} s={[0.015, 0.16, 0.015]} c="#3a3f48" metal={0.8} rough={0.3} />;
        })}
        {/* 四角立框 + 铆钉 */}
        {[-1, 1].flatMap((sx) => [-1, 1].map((sz) => <B key={`${sx}${sz}`} p={[(sx * w) / 2, h / 2, (sz * d) / 2]} s={[0.1, h, 0.1]} c={shell} metal={0.8} rough={0.35} />))}
        {[-1, 1].flatMap((sx) =>
          [-1, 1].flatMap((sz) => rivetYs.map((y) => <B key={`rv${sx}${sz}${y}`} p={[(sx * w) / 2, y, (sz * d) / 2 + sz * 0.055]} s={[0.035, 0.035, 0.02]} c="#8a8f98" metal={0.8} rough={0.3} />)),
        )}
        {/* 前侧上下门轨 */}
        <B p={[0, 0.14, d / 2 + 0.05]} s={[w, 0.06, 0.08]} c={shell} metal={0.8} rough={0.3} />
        <B p={[0, h - 0.14, d / 2 + 0.05]} s={[w, 0.08, 0.08]} c={shell} metal={0.8} rough={0.3} />
        {/* 铜扶手（左右 + 后） */}
        {[-1, 1].map((sx) => (
          <B key={`hr${sx}`} p={[sx * (w / 2 - 0.08), 1.0, 0]} s={[0.04, 0.04, d - 0.3]} c={brass} metal={0.85} rough={0.3} />
        ))}
        <B p={[0, 1.0, -d / 2 + 0.14]} s={[w - 0.3, 0.04, 0.04]} c={brass} metal={0.85} rough={0.3} />
        {/* 后壁面板 + 压条 */}
        <B p={[0, h / 2, -d / 2 + 0.03]} s={[w, h, 0.05]} c="#2a313c" metal={0.6} rough={0.5} />
        {[-0.65, 0, 0.65].map((x) => (
          <B key={`bp${x}`} p={[x, h / 2, -d / 2 + 0.065]} s={[0.05, h - 0.2, 0.02]} c={shell} metal={0.8} rough={0.3} />
        ))}
        {/* 楼层读数屏（CRT 琥珀） */}
        <Screen p={[0, h - 0.5, -d / 2 + 0.1]} size={[0.8, 0.3]} color={PALETTE.amber} />
      </StaticBatch>
      {/* 折叠栅栏门铜栅条（逐帧随门开合重排） */}
      <instancedMesh ref={bars} args={[UNIT_BOX, barMat, GATE_BARS * 2]} frustumCulled={false} />
      {/* 前门（两扇，半透明，逐帧缩放，不合批） */}
      <mesh ref={dl} position={[-w / 4, h / 2, d / 2]} scale={[w / 2, 1, 1]}>
        <boxGeometry args={[1, h - 0.2, 0.05]} />
        <meshStandardMaterial color="#8fb3d6" metalness={0.4} roughness={0.2} transparent opacity={0.28} depthWrite={false} />
      </mesh>
      <mesh ref={dr} position={[w / 4, h / 2, d / 2]} scale={[w / 2, 1, 1]}>
        <boxGeometry args={[1, h - 0.2, 0.05]} />
        <meshStandardMaterial color="#8fb3d6" metalness={0.4} roughness={0.2} transparent opacity={0.28} depthWrite={false} />
      </mesh>
    </group>
  );
}

/** D7 地板上的红色防爆封锁闸（贯穿楼板，D7 与 D8 两侧均可见） */
export function BlastHatch() {
  const [x, , z] = BLAST_HATCH.pos;
  const s = BLAST_HATCH.size;
  const y = deckFloorY('D7') - HULL.slabThickness / 2;
  const t = HULL.slabThickness + 0.1;
  const stripes = useMemo(() => Array.from({ length: 12 }, (_, i) => i), []);
  return (
    <group position={[x, y, z]}>
      {/* 封锁闸外观保持 P1，仅合批 */}
      <StaticBatch>
        <B p={[0, 0, 0]} s={[s, t, s]} c={PALETTE.oathRed} e={PALETTE.oathRed} ei={0.5} metal={0.5} rough={0.5} />
        {/* 黄黑警示框 */}
        {stripes.map((i) => {
          const side = Math.floor(i / 3);
          const k = (i % 3) - 1;
          const off = (k * s) / 3;
          const pos: [number, number, number] = side === 0 ? [off, 0, s / 2] : side === 1 ? [off, 0, -s / 2] : side === 2 ? [s / 2, 0, off] : [-s / 2, 0, off];
          return <B key={i} p={pos} s={side < 2 ? [s / 3 - 0.06, t + 0.04, 0.16] : [0.16, t + 0.04, s / 3 - 0.06]} c={i % 2 ? '#111' : PALETTE.hazardYellow} />;
        })}
        {/* 中央闸轮 */}
        <B p={[0, t / 2 + 0.03, 0]} s={[s * 0.5, 0.06, 0.12]} c="#2a2a2a" metal={0.8} rough={0.3} />
        <B p={[0, t / 2 + 0.03, 0]} s={[0.12, 0.06, s * 0.5]} c="#2a2a2a" metal={0.8} rough={0.3} />
        {/* D8 侧警示灯 */}
        <B p={[0, -t / 2 - 0.08, 0]} s={[0.5, 0.1, 0.5]} c="#111" e={PALETTE.oathRed} ei={4} />
      </StaticBatch>
    </group>
  );
}
