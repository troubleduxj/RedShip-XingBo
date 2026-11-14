/* Blender combined mess/galley furniture (public/models/mess.glb).
   Room-local Y-up — place at the RoomLocal origin, no extra translation.
   No real lights — emissive only. Collision / doors stay on the existing furniture AABBs. */
import { useLayoutEffect, useMemo } from 'react';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { Struct } from '../../interior/props/common';

export const MESS_GLB = '/models/mess.glb';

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
    const next = src.map((m) => {
      const mat = (m as THREE.MeshStandardMaterial).clone();
      // Game export drops fill lights; lift the oath plaque so the inscription stays readable.
      if (/^OathLED$/i.test(obj.name)) {
        mat.emissive = new THREE.Color('#ffd4a0');
        mat.emissiveIntensity = Math.max(mat.emissiveIntensity || 0, 2.2);
      } else if (/^OathPlate$/i.test(obj.name)) {
        if (mat.emissive) mat.emissive.lerp(new THREE.Color('#ffffff'), 0.35);
        else mat.emissive = new THREE.Color('#e8e0d4');
        mat.emissiveIntensity = Math.max(mat.emissiveIntensity || 0, 0.45);
      }
      return mat;
    });
    obj.material = Array.isArray(obj.material) ? next : next[0];
  });
}

export function MessGlb() {
  const gltf = useGLTF(MESS_GLB);
  const root = useMemo(() => {
    const scene = gltf.scene.clone(true);
    prepareScene(scene);
    if (typeof window !== 'undefined') {
      (window as unknown as { __messGlb?: THREE.Object3D }).__messGlb = scene;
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

useGLTF.preload(MESS_GLB);
