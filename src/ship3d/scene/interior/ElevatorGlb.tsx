/* Blender elevator car + landing doors (public/models/elevator.glb).
   Car is room-local Y-up, +Z toward the corridor door, origin at floor center.
   Landing door roots stay in world coordinates. No extra lights — emissive only.
   ShaftStatic / FloorIndicators stay in ElevatorShaft.tsx. */
import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import {
  ELEVATOR, ELEVATOR_DOOR, PALETTE, deckAtY, type ViewDeck,
} from '../../ship.config';
import { useShipWorld } from '../../stage/WorldContext';
import { Screen } from '../decks/Screen';

export const ELEVATOR_GLB = '/models/elevator.glb';

const CX = ELEVATOR.car.x;
const CZ = ELEVATOR.car.z;
/**
 * Closed local X of the car door empties.
 * Export empties sit at ±0.585, but the leaf meshes only reach ±0.010
 * (a 20 mm center gap — the review build used the wrong overlap sign).
 * Shift each empty 10 mm inward so the meeting edges touch, without
 * overlapping in the same Z plane or shrinking open travel enough to
 * pinch the walk path (opening loses 20 mm, still ~2.30 m).
 */
const CAR_CLOSED = { L: -0.575, R: 0.575 } as const;
/**
 * Closed world X of the landing door empties.
 * Same 20 mm gap as the car (leaves end at 23.84 / 23.86 around cx=23.85).
 */
const LAND_CLOSED = { L: 23.25, R: 24.45 } as const;
const DECKS: ViewDeck[] = ['A', 'B', 'C'];
/**
 * Live Screen sits just in front of CarScreenBezel.
 * The export dropped CarScreenPane (the textured face) but left a solid
 * bezel slab at z[-1.158, -1.140], y[1.68, 2.22], x[±0.51]. The previous
 * overlay at z=-1.149 was buried inside that slab, so the back wall read
 * as a black rectangle. Pane size was 0.96×0.48; keep the glb bezel as
 * the frame (frame={false}).
 */
const SCREEN_P: [number, number, number] = [0, 1.95, -1.134];
const SCREEN_SIZE: [number, number] = [0.96, 0.48];

function byName(root: THREE.Object3D, name: string): THREE.Object3D | undefined {
  return root.getObjectByName(name) ?? undefined;
}

export function ElevatorCarGlb() {
  const { world } = useShipWorld();
  const gltf = useGLTF(ELEVATOR_GLB);
  const car = useMemo(() => {
    const src = gltf.scene.getObjectByName('CarRoot') ?? gltf.scene;
    const clone = src.clone(true);
    clone.traverse((o) => {
      if (/CarScreenPane/i.test(o.name)) o.visible = false;
      if (o instanceof THREE.Mesh) {
        o.castShadow = false;
        o.receiveShadow = true;
      }
    });
    return clone;
  }, [gltf]);
  const doorL = useMemo(() => byName(car, 'CarDoor_L'), [car]);
  const doorR = useMemo(() => byName(car, 'CarDoor_R'), [car]);
  const g = useRef<THREE.Group>(null);

  useFrame(() => {
    const e = world.elevator;
    if (g.current) g.current.position.y = e.y;
    const travel = ELEVATOR_DOOR.halfOpen * e.door;
    if (doorL) doorL.position.x = CAR_CLOSED.L - travel;
    if (doorR) doorR.position.x = CAR_CLOSED.R + travel;
  });

  return (
    <group ref={g} position={[CX, world.elevator.y, CZ]}>
      <primitive object={car} />
      <Screen p={SCREEN_P} size={SCREEN_SIZE} color={PALETTE.amber} frame={false} />
    </group>
  );
}

export function LandingDoorsGlb() {
  const { world } = useShipWorld();
  const gltf = useGLTF(ELEVATOR_GLB);
  const root = useMemo(() => {
    const scene = gltf.scene.clone(true);
    const car = scene.getObjectByName('CarRoot');
    if (car?.parent) car.parent.remove(car);
    scene.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = false;
        o.receiveShadow = true;
      }
    });
    return scene;
  }, [gltf]);
  const doors = useMemo(() => {
    const map = {} as Record<string, THREE.Object3D | undefined>;
    for (const deck of DECKS) {
      map[`${deck}_L`] = byName(root, `LandDoor_${deck}_L`);
      map[`${deck}_R`] = byName(root, `LandDoor_${deck}_R`);
    }
    return map;
  }, [root]);

  useFrame(() => {
    const e = world.elevator;
    const cur = deckAtY(e.y + 0.01);
    const open = ELEVATOR_DOOR.halfOpen * e.door;
    for (const deck of DECKS) {
      const travel = deck === cur ? open : 0;
      const L = doors[`${deck}_L`];
      const R = doors[`${deck}_R`];
      if (L) L.position.x = LAND_CLOSED.L - travel;
      if (R) R.position.x = LAND_CLOSED.R + travel;
    }
  });

  return <primitive object={root} />;
}

useGLTF.preload(ELEVATOR_GLB);
