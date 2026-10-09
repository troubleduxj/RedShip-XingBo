/* ============================================================
   舱门（世界坐标）：每个有门的舱一对栅格门扇（竖梃 + 横档），
   前脸门沿 x 滑开、舰桥门沿 z 滑开。同层有 canEnter(船员, 舱) 的船员离门中心 < FX.doors.openRadius 时开门，
   按 FX.doors.speed 指数阻尼——别人的居住舱、武器库（只对 lu_ye）对其他人不开；escape_bay / vault 没有门。
   武器库门两侧双锁指示灯（上下各 1 × 2 侧）：关 = 红、开 = 绿；读卡器常亮琥珀。逐帧只写 instance 矩阵 / 颜色。
   图层：前脸门扇与武器库锁灯 1 个 InstancedMesh 各一，放 LAYERS.FRONT（舱室镜头不画，用户选 1A）；
   舰桥门（不朝镜头）门扇单独 1 个 InstancedMesh 留在 layer 0。
   ============================================================ */
import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { FX } from '../../fx.config';
import { LAYERS, PALETTE } from '../../ship.config';
import { useShipWorld } from '../../stage/WorldContext';
import { UNIT_BOX } from '../decks/primitives';
import { armoryLockParts, doorFrames, doorLeafBars, doorWantsOpen, isFrontDoor } from './layout';

const FRAMES = doorFrames();
const BARS_PER = doorLeafBars(FRAMES[0], 0).length;
/** 每扇门所在的 InstancedMesh（0 = 前脸，1 = 舰桥）与组内序号 */
const SLOT = (() => {
  const n = [0, 0];
  return FRAMES.map((f) => {
    const g = isFrontDoor(f) ? 0 : 1;
    return { g, i: n[g]++ };
  });
})();
const COUNT = [SLOT.filter((s) => s.g === 0).length, SLOT.filter((s) => s.g === 1).length];
const LOCK = armoryLockParts();
const ARMORY = FRAMES.findIndex((f) => f.room === 'armory');
const C_RED = new THREE.Color(PALETTE.oathRed).multiplyScalar(3);
const C_GREEN = new THREE.Color('#33FF66').multiplyScalar(3);
const C_AMBER = new THREE.Color(PALETTE.amber).multiplyScalar(2);
const tmp = new THREE.Object3D();

export function Doors() {
  const { world } = useShipWorld();
  const front = useRef<THREE.InstancedMesh>(null);
  const side = useRef<THREE.InstancedMesh>(null);
  const lamps = useRef<THREE.InstancedMesh>(null);
  const open = useMemo(() => new Float32Array(FRAMES.length), []);
  const mats = useMemo(
    () => ({
      leaf: new THREE.MeshStandardMaterial({ color: '#5a6372', metalness: 0.75, roughness: 0.35 }),
      lamp: new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }),
    }),
    [],
  );
  const meshOf = (g: number) => (g === 0 ? front.current : side.current)!;

  const writeDoor = (i: number) => {
    const { g, i: j } = SLOT[i];
    const m = meshOf(g);
    doorLeafBars(FRAMES[i], open[i]).forEach((b, k) => {
      tmp.position.set(...b.c);
      tmp.scale.set(...b.s);
      tmp.updateMatrix();
      m.setMatrixAt(j * BARS_PER + k, tmp.matrix);
    });
  };

  const paintLock = () => {
    const unlocked = open[ARMORY] > 0.05;
    LOCK.lamps.forEach((_, j) => lamps.current!.setColorAt(j, unlocked ? C_GREEN : C_RED));
    LOCK.readers.forEach((_, j) => lamps.current!.setColorAt(LOCK.lamps.length + j, C_AMBER));
    lamps.current!.instanceColor!.needsUpdate = true;
  };

  useLayoutEffect(() => {
    for (let i = 0; i < FRAMES.length; i++) writeDoor(i);
    front.current!.instanceMatrix.needsUpdate = true;
    side.current!.instanceMatrix.needsUpdate = true;
    [...LOCK.lamps, ...LOCK.readers].forEach((b, j) => {
      tmp.position.set(...b.c);
      tmp.scale.set(...b.s);
      tmp.updateMatrix();
      lamps.current!.setMatrixAt(j, tmp.matrix);
    });
    lamps.current!.instanceMatrix.needsUpdate = true;
    paintLock();
    lamps.current!.computeBoundingSphere();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useFrame((_, dt) => {
    const R = FX.doors.openRadius;
    const k = 1 - Math.exp(-FX.doors.speed * Math.min(dt, 0.1));
    const dirty = [false, false];
    let lockDirty = false;
    for (let i = 0; i < FRAMES.length; i++) {
      const f = FRAMES[i];
      const target = doorWantsOpen(f, world.crew, R) ? 1 : 0;
      const next = open[i] + (target - open[i]) * k;
      if (Math.abs(next - open[i]) > 1e-4) {
        const was = open[i] > 0.05;
        open[i] = next;
        writeDoor(i);
        dirty[SLOT[i].g] = true;
        if (i === ARMORY && was !== open[i] > 0.05) lockDirty = true;
      }
    }
    if (dirty[0]) front.current!.instanceMatrix.needsUpdate = true;
    if (dirty[1]) side.current!.instanceMatrix.needsUpdate = true;
    if (lockDirty) paintLock();
  });

  return (
    <group>
      {/* 门扇会移动：关闭视锥裁剪 */}
      <instancedMesh ref={front} args={[UNIT_BOX, mats.leaf, COUNT[0] * BARS_PER]} frustumCulled={false} layers={LAYERS.FRONT} />
      <instancedMesh ref={side} args={[UNIT_BOX, mats.leaf, COUNT[1] * BARS_PER]} frustumCulled={false} />
      <instancedMesh ref={lamps} args={[UNIT_BOX, mats.lamp, LOCK.lamps.length + LOCK.readers.length]} layers={LAYERS.FRONT} />
    </group>
  );
}
