/* ============================================================
   舱门动效（FEAT-004 C2），挂在 Decks 的剖面可见组内，世界坐标。
   - 分舱推拉门：每个分舱（side ≠ full、非 sealed）门洞 2 扇，沿 ±z 滑进加厚隔墙；
     同层有船员离门洞中心水平距离 < FX.doors.openRadius 时开门，按 FX.doors.speed 指数阻尼。
     全部门扇 1 个 InstancedMesh。
   - 电梯楼层门：每个非封锁层停靠口 2 扇（另 1 个 InstancedMesh），向两侧收拢；
     仅当轿厢停在该层（|y − 地板| < 0.05）时开度 = elevator.door，否则关闭。
   D8 不放门（停靠口的红色封锁横杆在 ElevatorShaft 中保持原样）。
   逐帧只写 instanceMatrix，不触发 React 渲染。
   ============================================================ */
import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { FX } from '../../fx.config';
import { DECK_ORDER, DOORWAY, DOOR_Z, ELEVATOR, ELEVATOR_DOOR, ROOMS, ROOM_IDS, SHAFT, WALL_T, deckFloorY, isDeckLocked } from '../../ship.config';
import { useShipWorld } from '../../stage/WorldContext';
import { UNIT_BOX } from './primitives';

interface Doorway {
  x: number;
  y: number;
}

/** 分舱门洞（世界坐标中心 x、地板 y） */
const DOORWAYS: Doorway[] = ROOM_IDS.filter((id) => ROOMS[id].side !== 'full' && !ROOMS[id].sealed).map((id) => {
  const r = ROOMS[id];
  return { x: (r.side === 'left' ? -1 : 1) * (SHAFT.halfX + WALL_T / 2), y: deckFloorY(r.deck) };
});

/** 电梯停靠口（非封锁层）地板 y */
const LANDINGS: number[] = DECK_ORDER.filter((d) => !isDeckLocked(d)).map((d) => deckFloorY(d));

const DOOR_T = 0.06;
/** 楼层门：门框立柱内沿之间的半宽 */
const LANDING_HALF = ELEVATOR_DOOR.frameX - 0.06;
const LANDING_Z = SHAFT.halfZ + 0.04;
/** 同层判定：船员脚底与门洞地板的高差 */
const SAME_DECK_DY = 0.5;

const tmp = new THREE.Object3D();

export function Doors() {
  const { world } = useShipWorld();
  const room = useRef<THREE.InstancedMesh>(null);
  const landing = useRef<THREE.InstancedMesh>(null);
  const open = useMemo(() => new Float32Array(DOORWAYS.length), []);

  const mats = useMemo(
    () => ({
      room: new THREE.MeshStandardMaterial({ color: '#5a6372', metalness: 0.75, roughness: 0.35 }),
      landing: new THREE.MeshStandardMaterial({ color: '#9fb8cf', metalness: 0.5, roughness: 0.25, transparent: true, opacity: 0.24, depthWrite: false }),
    }),
    [],
  );

  /** 分舱门：第 i 个门洞的两扇（k = 0 朝 −z，k = 1 朝 +z） */
  const writeRoom = (i: number) => {
    const d = DOORWAYS[i];
    const W = DOORWAY.width;
    for (let k = 0; k < 2; k++) {
      const s = k === 0 ? -1 : 1;
      tmp.position.set(d.x, d.y + DOORWAY.height / 2, DOOR_Z + s * (W / 4 + (W / 2) * open[i]));
      tmp.scale.set(DOOR_T, DOORWAY.height, W / 2);
      tmp.updateMatrix();
      room.current!.setMatrixAt(i * 2 + k, tmp.matrix);
    }
  };

  /** 楼层门：第 j 层两扇，开度 o（向两侧收拢，内沿开到 ±halfOpen） */
  const writeLanding = (j: number, o: number) => {
    const inner = ELEVATOR_DOOR.halfOpen * o;
    const width = LANDING_HALF - inner;
    for (let k = 0; k < 2; k++) {
      const s = k === 0 ? -1 : 1;
      tmp.position.set(s * (inner + width / 2), LANDINGS[j] + ELEVATOR.car.h / 2, LANDING_Z);
      tmp.scale.set(width, ELEVATOR.car.h, 0.04);
      tmp.updateMatrix();
      landing.current!.setMatrixAt(j * 2 + k, tmp.matrix);
    }
  };

  useLayoutEffect(() => {
    for (let i = 0; i < DOORWAYS.length; i++) writeRoom(i);
    for (let j = 0; j < LANDINGS.length; j++) writeLanding(j, 0);
    room.current!.instanceMatrix.needsUpdate = true;
    landing.current!.instanceMatrix.needsUpdate = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useFrame((_, dt) => {
    const R = FX.doors.openRadius;
    const k = 1 - Math.exp(-FX.doors.speed * dt);
    let dirty = false;
    for (let i = 0; i < DOORWAYS.length; i++) {
      const d = DOORWAYS[i];
      let target = 0;
      for (const a of world.crew) {
        if (a.state === 'riding') continue;
        if (Math.abs(a.pos.y - d.y) > SAME_DECK_DY) continue;
        if (Math.hypot(a.pos.x - d.x, a.pos.z - DOOR_Z) < R) {
          target = 1;
          break;
        }
      }
      const next = open[i] + (target - open[i]) * k;
      if (Math.abs(next - open[i]) > 1e-4) {
        open[i] = next;
        writeRoom(i);
        dirty = true;
      }
    }
    if (dirty) room.current!.instanceMatrix.needsUpdate = true;

    const e = world.elevator;
    for (let j = 0; j < LANDINGS.length; j++) writeLanding(j, Math.abs(e.y - LANDINGS[j]) < 0.05 ? e.door : 0);
    landing.current!.instanceMatrix.needsUpdate = true;
  });

  return (
    <group>
      {/* 门扇会移动：关闭视锥裁剪（包围球只算一次） */}
      <instancedMesh ref={room} args={[UNIT_BOX, mats.room, DOORWAYS.length * 2]} frustumCulled={false} />
      <instancedMesh ref={landing} args={[UNIT_BOX, mats.landing, LANDINGS.length * 2]} frustumCulled={false} />
    </group>
  );
}
