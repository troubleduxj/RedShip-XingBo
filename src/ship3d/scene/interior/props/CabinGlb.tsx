/* Shared Blender crew-cabin furniture (public/models/crew_cabin.glb).
   One GLB, cloned per cabin. Accent trim + mild linen grade keep each berth distinct.
   No real lights — emissive only. Collision / doors stay on the existing furniture AABBs. */
import { useLayoutEffect, useMemo } from 'react';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import type { RoomId } from '../../../ship.config';
import { mergeStaticMeshes, shareMaterials } from './staticGlb';
import { Struct } from './common';

export const CREW_CABIN_GLB = '/models/crew_cabin.glb';

/** Soft linen / metal grade per occupant, on top of the shared hero look. */
const LINEN: Record<string, string> = {
  cabin_zhou: '#c9b89a',
  cabin_lu: '#9aa48e',
  cabin_lin: '#d7e2e0',
  cabin_ali: '#c5d4b0',
  cabin_su: '#c9c2d8',
  cabin_chen: '#c4c0b8',
};

/** 按件名分类：同类件共享一份材质，才能被合批合成一次 draw */
function accentCategory(name: string): 'mattress' | 'pillow' | 'led' | 'metal' | 'plain' {
  if (/Mattress/i.test(name)) return 'mattress';
  if (/Pillow/i.test(name)) return 'pillow';
  if (/LED|Cove|CtrlLED|LightFixture/i.test(name)) return 'led';
  if (/Pull|Gasket|CtrlBtn|FlushBtn/i.test(name)) return 'metal';
  return 'plain';
}

function cloneAccent(scene: THREE.Object3D, id: RoomId, accent: string) {
  const accentColor = new THREE.Color(accent);
  const linen = new THREE.Color(LINEN[id] ?? '#c8c3bb');
  const pillow = linen.clone().lerp(new THREE.Color('#f2eee6'), 0.35);
  scene.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.castShadow = false;
    obj.receiveShadow = true;
  });
  shareMaterials(scene, (src, mesh) => {
    const cat = accentCategory(mesh.name);
    const mat = (src as THREE.MeshStandardMaterial).clone();
    if (cat === 'mattress') {
      mat.color = linen.clone();
      mat.roughness = 0.92;
      mat.metalness = 0.04;
    } else if (cat === 'pillow') {
      mat.color = pillow.clone();
      mat.roughness = 0.9;
      mat.metalness = 0.03;
    } else if (cat === 'led') {
      mat.emissive = accentColor.clone();
      mat.emissiveIntensity = Math.min(Math.max(mat.emissiveIntensity, 0.28), 0.55);
    } else if (cat === 'metal') {
      mat.color = accentColor.clone().lerp(mat.color ?? new THREE.Color('#888'), 0.35);
      mat.metalness = Math.max(mat.metalness, 0.35);
    }
    return { key: `${cat}|${src.uuid}`, material: mat };
  });
}

export function CrewCabinGlb({ id, accent }: { id: RoomId; accent: string }) {
  const gltf = useGLTF(CREW_CABIN_GLB);
  const root = useMemo(() => {
    const scene = gltf.scene.clone(true);
    cloneAccent(scene, id, accent);
    mergeStaticMeshes(scene);
    return scene;
  }, [gltf, id, accent]);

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

useGLTF.preload(CREW_CABIN_GLB);
