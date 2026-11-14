/* Blender combined briefing / armory / watch furniture (public/models/briefing.glb).
   Room-local Y-up — place at the RoomLocal origin, no extra translation.
   No real lights — emissive only. Collision / doors stay on the existing furniture AABBs. */
import { useLayoutEffect, useMemo } from 'react';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { Struct } from '../../interior/props/common';

export const BRIEFING_GLB = '/models/briefing.glb';

/* SternStoreB occupies the same world box as the gym bow bays
   (cabinet body x[29.60, 29.82], leaves ~29.83, vs niche backs ~29.84–29.86).
   After the shared bulkhead is cut, discard briefing fragments inside this
   window so the cabinets do not fill the gym niches. A FrontSide seal plane
   on the briefing face of the hole (in RoomShell) keeps the briefing wall
   looking closed. Does not edit briefing.glb. */
const HOLE = { x0: 29.55, x1: 29.86, y0: -1.245, y1: 0.745, z0: 0.9, z1: 2.8 };

function attachGymBowHoleDiscard(mat: THREE.Material) {
  const prevKey = mat.customProgramCacheKey?.bind(mat);
  mat.customProgramCacheKey = () => `${prevKey ? prevKey() : mat.type}|gym-bow-hole`;
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    prev?.(shader, renderer);
    shader.vertexShader = `varying vec3 vGymBowHoleWorld;\n${shader.vertexShader}`.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
vGymBowHoleWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
    );
    shader.fragmentShader = `varying vec3 vGymBowHoleWorld;\n${shader.fragmentShader}`.replace(
      '#include <clipping_planes_fragment>',
      `#include <clipping_planes_fragment>
if (vGymBowHoleWorld.x > ${HOLE.x0} && vGymBowHoleWorld.x < ${HOLE.x1}
 && vGymBowHoleWorld.y > ${HOLE.y0} && vGymBowHoleWorld.y < ${HOLE.y1}
 && vGymBowHoleWorld.z > ${HOLE.z0} && vGymBowHoleWorld.z < ${HOLE.z1}) discard;`,
    );
  };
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
    const src = Array.isArray(obj.material) ? obj.material : [obj.material];
    const next = src.map((m) => {
      const mat = m.clone();
      attachGymBowHoleDiscard(mat);
      return mat;
    });
    obj.material = Array.isArray(obj.material) ? next : next[0];
  });
}

export function BriefingGlb() {
  const gltf = useGLTF(BRIEFING_GLB);
  const root = useMemo(() => {
    const scene = gltf.scene.clone(true);
    prepareScene(scene);
    if (typeof window !== 'undefined') {
      (window as unknown as { __briefingGlb?: THREE.Object3D }).__briefingGlb = scene;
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

useGLTF.preload(BRIEFING_GLB);
