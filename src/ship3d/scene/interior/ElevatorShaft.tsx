/* ============================================================
   升降井（x 23.5 → 26，z 2.4 → 4.9，世界坐标；改写自 P2 ElevatorShaft）：
   - ShaftStatic（合批）：轿厢导轨 ×2、配重导轨 + 配重块、每层停靠口门框（前脸只留框，没有玻璃楼层门）、
     井底 = 火种库停靠口封锁闸（红闸板 + 黄黑边，下方 4 根红横杆在 VaultProps）
   - FloorIndicators：每层门楣上方楼层灯 + 上 / 下箭头（1 个 InstancedMesh，逐帧着色）
   - ElevatorCar / LandingDoors：Blender 科技感轿厢与 A/B/C 层门（public/models/elevator.glb），随 world.elevator 移动与开合
   ============================================================ */
import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { FX } from '../../fx.config';
import {
  ELEVATOR, ELEVATOR_DOOR, INTERIOR, PALETTE, SHAFT_BOX, VIEW_DECKS, deckAtY, deckFloorY, type Vec3, type ViewDeck,
} from '../../ship.config';
import { useShipWorld } from '../../stage/WorldContext';
import { Hazard } from '../decks/decor';
import { B, UNIT_BOX } from '../decks/primitives';
import { shaftFrames } from './layout';
import { Detail, Struct } from './props/common';
import { ElevatorCarGlb, LandingDoorsGlb } from './ElevatorGlb';
export { LandingDoorsGlb };

const CX = ELEVATOR.car.x;
const CZ = ELEVATOR.car.z;
const FRAME = '#4a5568';
const RAIL_X = ELEVATOR.car.w / 2 + 0.1;
/** Counterweight sits on the shaft's aft face. The previous z[0]+0.12
 *  (front at 2.57) poked through the car back wall (interior z=2.49) and
 *  covered the lower half of the live status screen. Thickness is 0.1,
 *  so center at z[0]=2.4 keeps the front face at 2.45, flush with the
 *  car exterior, and out of the cabin. */
const CW_Z = SHAFT_BOX.z[0];
const SHAFT_H: [number, number] = SHAFT_BOX.y;

export function ShaftStatic() {
  const frames = shaftFrames();
  const S = INTERIOR.shaft;
  const h = SHAFT_H[1] - SHAFT_H[0];
  const cwY = deckFloorY('B') + 1.2;
  return (
    <group>
      <Struct>
        {[-1, 1].map((s) => (
          <B key={s} p={[CX + s * RAIL_X, SHAFT_H[0] + h / 2, CZ]} s={[S.rail[0], h, S.rail[1]]} c={FRAME} metal={0.8} rough={0.3} />
        ))}
        {frames.map((f) => (
          <B key={f.id} p={[(f.min[0] + f.max[0]) / 2, (f.min[1] + f.max[1]) / 2, (f.min[2] + f.max[2]) / 2]} s={[f.max[0] - f.min[0], f.max[1] - f.min[1], f.max[2] - f.min[2]]} c={FRAME} metal={0.8} rough={0.35} />
        ))}
        <group position={[CX, cwY, CW_Z]}>
          <B p={[0, 0, 0]} s={[0.9, 1.6, 0.1]} c="#2a2f38" metal={0.8} rough={0.3} />
        </group>
        {/* 井底：火种库停靠口封锁闸 */}
        <B p={[CX, SHAFT_H[0] + 0.04, (SHAFT_BOX.z[0] + SHAFT_BOX.z[1]) / 2]} s={[SHAFT_BOX.x[1] - SHAFT_BOX.x[0] - 0.1, 0.08, SHAFT_BOX.z[1] - SHAFT_BOX.z[0] - 0.1]} c={PALETTE.oathRed} e={PALETTE.oathRed} ei={0.5} metal={0.5} rough={0.5} />
      </Struct>
      <Detail>
        {[-1, 1].map((s) => (
          <B key={s} p={[CX + s * 0.55, SHAFT_H[0] + h / 2, CW_Z]} s={[0.04, h, 0.04]} c={FRAME} metal={0.8} rough={0.3} />
        ))}
        <group position={[CX, cwY, CW_Z]}>
          {[-0.6, -0.2, 0.2, 0.6].map((y) => (
            <B key={y} p={[0, y, 0.055]} s={[0.92, 0.03, 0.02]} c={FRAME} metal={0.8} rough={0.3} />
          ))}
          <Hazard w={0.9} h={0.14} p={[0, 0.72, 0.054]} />
        </group>
        <Hazard w={2.3} h={0.16} p={[CX, SHAFT_H[0] + 0.085, SHAFT_BOX.z[1] - 0.2]} r={[-Math.PI / 2, 0, 0]} />
      </Detail>
    </group>
  );
}

/* ---------------- 楼层指示灯 ---------------- */

interface Indicator {
  deck: ViewDeck;
  kind: 'lamp' | 'up' | 'down';
}

const INDICATORS: { def: Indicator; pos: Vec3; rotZ: number; scale: Vec3 }[] = VIEW_DECKS.flatMap((deck) => {
  const y = deckFloorY(deck) + ELEVATOR_DOOR.frameH + 0.3;
  const z = SHAFT_BOX.z[1] + 0.07;
  const out: { def: Indicator; pos: Vec3; rotZ: number; scale: Vec3 }[] = [{ def: { deck, kind: 'lamp' }, pos: [CX, y, z], rotZ: 0, scale: [0.5, 0.1, 0.04] }];
  const bar: Vec3 = [0.1, 0.026, 0.03];
  for (const [kind, dx, sgn] of [['up', -0.45, 1], ['down', 0.45, -1]] as const) {
    out.push({ def: { deck, kind }, pos: [CX + dx - 0.033, y, z], rotZ: (sgn * Math.PI) / 4, scale: bar });
    out.push({ def: { deck, kind }, pos: [CX + dx + 0.033, y, z], rotZ: (-sgn * Math.PI) / 4, scale: bar });
  }
  return out;
});

const C_AMBER = new THREE.Color(PALETTE.amber);
const C_TMP = new THREE.Color();

export function FloorIndicators() {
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
      if (def.kind === 'lamp') C_TMP.copy(C_AMBER).multiplyScalar(def.deck === cur ? 2.4 : 0.22);
      else C_TMP.copy(C_AMBER).multiplyScalar(e.dir === def.kind ? (blinkOn ? 2.6 : 0.3) : 0.08);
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

/* ---------------- 轿厢（Blender glb） ---------------- */

export const ElevatorCar = ElevatorCarGlb;
