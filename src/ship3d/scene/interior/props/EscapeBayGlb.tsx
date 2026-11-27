/* Blender escape_bay furniture (public/models/escape_bay.glb).
   Room-local Y-up — place at the RoomLocal origin, no extra translation or rotation, no scale.x=-1.
   No real lights — emissive only.
   Pods are scene geometry (not registered furniture); collision / doors stay on the existing furniture AABBs (this cabin has no registered furniture). */
import { useLayoutEffect, useMemo } from 'react';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { mergeStaticMeshes, sharePlainMaterials } from './staticGlb';
import { Struct } from './common';

export const ESCAPE_BAY_GLB = '/models/escape_bay.glb';

function prepareScene(scene: THREE.Object3D) {
  scene.traverse((obj) => {
    if (obj instanceof THREE.Light) {
      obj.visible = false;
      obj.intensity = 0;
    }
    if (!(obj instanceof THREE.Mesh)) return;
    obj.castShadow = false;
    obj.receiveShadow = true;
  });
  sharePlainMaterials(scene);
}

export function EscapeBayGlb() {
  const gltf = useGLTF(ESCAPE_BAY_GLB);
  const root = useMemo(() => {
    const scene = gltf.scene.clone(true);
    prepareScene(scene);
    if (typeof window !== 'undefined') {
      (window as unknown as { __escapeBayGlb?: THREE.Object3D }).__escapeBayGlb = scene;
    }
    mergeStaticMeshes(scene);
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

useGLTF.preload(ESCAPE_BAY_GLB);
