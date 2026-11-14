/* Shared Blender crew-cabin furniture (public/models/crew_cabin.glb).
   One GLB, cloned per cabin. Accent trim + mild linen grade keep each berth distinct.
   No real lights — emissive only. Collision / doors stay on the existing furniture AABBs. */
import { useLayoutEffect, useMemo } from 'react';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import type { RoomId } from '../../../ship.config';
import { Struct } from '../../interior/props/common';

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

function cloneAccent(scene: THREE.Object3D, id: RoomId, accent: string) {
  const accentColor = new THREE.Color(accent);
  const linen = new THREE.Color(LINEN[id] ?? '#c8c3bb');
  const pillow = linen.clone().lerp(new THREE.Color('#f2eee6'), 0.35);
  scene.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.castShadow = false;
    obj.receiveShadow = true;
    const src = Array.isArray(obj.material) ? obj.material : [obj.material];
    const next = src.map((m) => {
      const mat = (m as THREE.MeshStandardMaterial).clone();
      const name = obj.name;
      if (/Mattress/i.test(name)) {
        mat.color = linen.clone();
        mat.roughness = 0.92;
        mat.metalness = 0.04;
      } else if (/Pillow/i.test(name)) {
        mat.color = pillow.clone();
        mat.roughness = 0.9;
        mat.metalness = 0.03;
      } else if (/LED|Cove|CtrlLED|LightFixture/i.test(name)) {
        mat.emissive = accentColor.clone();
        mat.emissiveIntensity = Math.min(Math.max(mat.emissiveIntensity, 0.28), 0.55);
      } else if (/Pull|Gasket|CtrlBtn|FlushBtn/i.test(name)) {
        mat.color = accentColor.clone().lerp(mat.color ?? new THREE.Color('#888'), 0.35);
        mat.metalness = Math.max(mat.metalness, 0.35);
      }
      return mat;
    });
    obj.material = Array.isArray(obj.material) ? next : next[0];
  });
}

export function CrewCabinGlb({ id, accent }: { id: RoomId; accent: string }) {
  const gltf = useGLTF(CREW_CABIN_GLB);
  const root = useMemo(() => {
    const scene = gltf.scene.clone(true);
    cloneAccent(scene, id, accent);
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
