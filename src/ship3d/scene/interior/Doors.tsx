/* ============================================================
   舱门（世界坐标）：前脸门用 Blender 内嵌压力门（pressure_door.glb），
   舰桥门仍沿 z 滑开的栅格门扇。同层有 canEnter(船员, 舱) 的船员离门中心 < FX.doors.openRadius 时开门，
   按 FX.doors.speed 指数阻尼——别人的居住舱对其他人不开；escape_bay / vault 没有门。
   v4.5 武器库并入值更室，双锁灯 / 读卡器零件已随 RoomId 一并移除。
   图层：前脸压力门放 LAYERS.FRONT（舱室镜头不画）；
   舰桥门（不朝镜头）门扇单独 1 个 InstancedMesh 留在 layer 0。
   ============================================================ */
import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { FX } from '../../fx.config';
import { LAYERS, type RoomId } from '../../ship.config';
import { useShipWorld } from '../../stage/WorldContext';
import { UNIT_BOX } from '../decks/primitives';
import { doorFrames, doorLeafBars, doorWantsOpen, isFrontDoor } from './layout';
import { PressureDoorGlb } from './PressureDoorGlb';

const FRAMES = doorFrames();
const FRONT = FRAMES.map((f, i) => ({ f, i })).filter(({ f }) => isFrontDoor(f));
const SIDE = FRAMES.map((f, i) => ({ f, i })).filter(({ f }) => !isFrontDoor(f));
const BARS_PER = SIDE.length ? doorLeafBars(SIDE[0].f, 0).length : 0;
const tmp = new THREE.Object3D();

export function Doors() {
  const { world } = useShipWorld();
  const side = useRef<THREE.InstancedMesh>(null);
  const open = useMemo(() => new Float32Array(FRAMES.length), []);
  const mats = useMemo(
    () => ({
      leaf: new THREE.MeshStandardMaterial({ color: '#5a6372', metalness: 0.75, roughness: 0.35 }),
    }),
    [],
  );

  const writeSide = (slot: number, frameIndex: number) => {
    const m = side.current;
    if (!m) return;
    doorLeafBars(FRAMES[frameIndex], open[frameIndex]).forEach((b, k) => {
      tmp.position.set(...b.c);
      tmp.scale.set(...b.s);
      tmp.updateMatrix();
      m.setMatrixAt(slot * BARS_PER + k, tmp.matrix);
    });
  };

  useLayoutEffect(() => {
    SIDE.forEach((s, slot) => writeSide(slot, s.i));
    if (side.current) side.current.instanceMatrix.needsUpdate = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useFrame((_, dt) => {
    const w = window as unknown as { __ship3dDoorOpen?: Partial<Record<RoomId, number>> };
    const override = w.__ship3dDoorOpen;
    const R = FX.doors.openRadius;
    const k = 1 - Math.exp(-FX.doors.speed * Math.min(dt, 0.1));
    let sideDirty = false;
    for (let i = 0; i < FRAMES.length; i++) {
      const f = FRAMES[i];
      const pinned = override && override[f.room];
      const target = pinned != null ? pinned : doorWantsOpen(f, world.crew, R) ? 1 : 0;
      const next = pinned != null ? target : open[i] + (target - open[i]) * k;
      if (Math.abs(next - open[i]) > 1e-4) {
        open[i] = next;
        const sideSlot = SIDE.findIndex((s) => s.i === i);
        if (sideSlot >= 0) {
          writeSide(sideSlot, i);
          sideDirty = true;
        }
      }
    }
    if (sideDirty && side.current) side.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <group>
      {FRONT.map(({ f, i }) => (
        <PressureDoorGlb key={f.room} position={f.pos} open={open} index={i} layer={LAYERS.FRONT} />
      ))}
      {SIDE.length > 0 && (
        <instancedMesh ref={side} args={[UNIT_BOX, mats.leaf, SIDE.length * BARS_PER]} frustumCulled={false} />
      )}
    </group>
  );
}
