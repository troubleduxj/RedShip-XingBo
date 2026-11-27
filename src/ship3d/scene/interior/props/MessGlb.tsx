/* Blender combined mess/galley furniture (public/models/mess.glb).
   Room-local Y-up — place at the RoomLocal origin, no extra translation.
   No real lights — emissive only. Collision / doors stay on the existing furniture AABBs. */
import { useLayoutEffect, useMemo } from 'react';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { mergeStaticMeshes, shareMaterials } from './staticGlb';
import { Struct } from './common';

export const MESS_GLB = '/models/mess.glb';

/** 按件名分类：只有誓约灯 / 誓约铭牌两件需要单独提亮，其余共用源材质 */
function oathCategory(name: string): 'led' | 'plate' | 'plain' {
  if (/^OathLED$/i.test(name)) return 'led';
  if (/^OathPlate$/i.test(name)) return 'plate';
  return 'plain';
}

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
  shareMaterials(scene, (src, mesh) => {
    const cat = oathCategory(mesh.name);
    const mat = (src as THREE.MeshStandardMaterial).clone();
    // Game export drops fill lights; lift the oath plaque so the inscription stays readable.
    if (cat === 'led') {
      mat.emissive = new THREE.Color('#ffd4a0');
      mat.emissiveIntensity = Math.max(mat.emissiveIntensity || 0, 2.2);
    } else if (cat === 'plate') {
      if (mat.emissive) mat.emissive.lerp(new THREE.Color('#ffffff'), 0.35);
      else mat.emissive = new THREE.Color('#e8e0d4');
      mat.emissiveIntensity = Math.max(mat.emissiveIntensity || 0, 0.45);
    }
    return { key: `${cat}|${src.uuid}`, material: mat };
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

useGLTF.preload(MESS_GLB);
