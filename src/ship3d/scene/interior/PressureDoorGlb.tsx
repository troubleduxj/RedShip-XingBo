/* Blender flush pressure door (public/models/pressure_door.glb).
   Game-local Y-up, +Z toward the corridor, origin at the doorway center on the floor.
   Leaves: Door_L closed x = -0.250, Door_R closed x = +0.250; slide ±0.50 into the pocket.
   No extra lights — emissive frame/coves only. */
import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useMemo } from 'react';
import * as THREE from 'three';
import { LAYERS } from '../../ship.config';

export const PRESSURE_DOOR_GLB = '/models/pressure_door.glb';

const CLOSED_L = -0.25;
const CLOSED_R = 0.25;
const TRAVEL = 0.5;

function prepare(scene: THREE.Object3D, layer: number) {
  scene.traverse((obj) => {
    obj.layers.set(layer);
    if (obj instanceof THREE.Light) {
      obj.visible = false;
      obj.intensity = 0;
    }
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = false;
      obj.receiveShadow = true;
      const src = Array.isArray(obj.material) ? obj.material : [obj.material];
      const next = src.map((m) => m.clone());
      obj.material = Array.isArray(obj.material) ? next : next[0];
    }
  });
}

export function PressureDoorGlb({
  position,
  open,
  index,
  layer = LAYERS.FRONT,
}: {
  position: [number, number, number];
  /** Shared open-amount array (0 closed, 1 open). */
  open: Float32Array;
  index: number;
  layer?: number;
}) {
  const gltf = useGLTF(PRESSURE_DOOR_GLB);
  const root = useMemo(() => {
    const scene = gltf.scene.clone(true);
    prepare(scene, layer);
    return scene;
  }, [gltf, layer]);
  const leaves = useMemo(
    () => ({
      L: root.getObjectByName('Door_L'),
      R: root.getObjectByName('Door_R'),
    }),
    [root],
  );

  useFrame(() => {
    const a = open[index] ?? 0;
    if (leaves.L) leaves.L.position.x = CLOSED_L - TRAVEL * a;
    if (leaves.R) leaves.R.position.x = CLOSED_R + TRAVEL * a;
  });

  return <primitive object={root} position={position} />;
}

useGLTF.preload(PRESSURE_DOOR_GLB);
