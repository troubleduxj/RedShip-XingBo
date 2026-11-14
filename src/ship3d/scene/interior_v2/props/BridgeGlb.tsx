/* Shared Blender bridge furniture (public/models/bridge.glb).
   The glb is authored in world Y-up (ship at the origin). BridgeV2 lives inside
   RoomLocal, so this component applies position={[-o[0], -o[1], -o[2]]}
   (o = roomFrame('bridge').o) to cancel the room-frame translation.
   No real lights — emissive only. Collision / doors stay on the existing furniture AABBs.
   Seat yaw is baked into the glb; do not reorient. */
import { useLayoutEffect, useMemo } from 'react';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { roomFrame } from '../../interior/layout';
import { Struct } from '../../interior/props/common';

export const BRIDGE_GLB = '/models/bridge.glb';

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

export function BridgeGlb() {
  const gltf = useGLTF(BRIDGE_GLB);
  const o = roomFrame('bridge').o;
  const root = useMemo(() => {
    const scene = gltf.scene.clone(true);
    prepareScene(scene);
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
      <group position={[-o[0], -o[1], -o[2]]}>
        <primitive object={root} />
      </group>
    </Struct>
  );
}

useGLTF.preload(BRIDGE_GLB);
