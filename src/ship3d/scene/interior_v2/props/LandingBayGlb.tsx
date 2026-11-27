/* Blender landing_bay furniture (public/models/landing_bay.glb).
   Room-local Y-up — place at the RoomLocal origin, no extra translation.
   No real lights — emissive only. Collision / doors stay on the existing furniture AABBs. */
import { useLayoutEffect, useMemo } from 'react';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { Struct } from '../../interior/props/common';

export const LANDING_BAY_GLB = '/models/landing_bay.glb';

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

export function LandingBayGlb() {
  const gltf = useGLTF(LANDING_BAY_GLB);
  const root = useMemo(() => {
    const scene = gltf.scene.clone(true);
    prepareScene(scene);
    if (typeof window !== 'undefined') {
      (window as unknown as { __landingBayGlb?: THREE.Object3D }).__landingBayGlb = scene;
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

useGLTF.preload(LANDING_BAY_GLB);
