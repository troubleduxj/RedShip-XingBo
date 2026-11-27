/* Blender water_storage furniture (public/models/water_storage.glb).
   C-deck FILLER, not a RoomId. Place at the filler origin in world space, no extra translation.
   No real lights — emissive only. Keep the procedural filler hull shell in Fillers.tsx;
   this GLB has no outer room shell. */
import { useLayoutEffect, useMemo } from 'react';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { Struct } from '../../interior/props/common';

export const USE_GLB = true;
export const WATER_STORAGE_GLB = '/models/water_storage.glb';

function prepareScene(scene: THREE.Object3D) {
  scene.traverse((obj) => {
    if (obj instanceof THREE.Light) {
      obj.visible = false;
      obj.intensity = 0;
    }
    if (!(obj instanceof THREE.Mesh)) return;
    obj.castShadow = false;
    obj.receiveShadow = true;
    const src = Array.isArray(obj.material) ? obj.material : [obj.material];
    const next = src.map((m) => m.clone());
    obj.material = Array.isArray(obj.material) ? next : next[0];
  });
}

export function WaterStorageGlb() {
  const gltf = useGLTF(WATER_STORAGE_GLB);
  const root = useMemo(() => {
    const scene = gltf.scene.clone(true);
    prepareScene(scene);
    if (typeof window !== 'undefined') {
      (window as unknown as { __waterStorageGlb?: THREE.Object3D }).__waterStorageGlb = scene;
    }
    return scene;
  }, [gltf]);

  useLayoutEffect(
    () => () => {
      root.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) m.dispose();
      });
    },
    [root],
  );

  return (
    <Struct>
      <primitive object={root} />
    </Struct>
  );
}

useGLTF.preload(WATER_STORAGE_GLB);
