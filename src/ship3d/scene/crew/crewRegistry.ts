/* 船员 glb 骨架登记（Crew 挂载时写入，调试探针 __ship3dProbe.crewBones 读取） */
import type * as THREE from 'three';
import type { CrewId } from '../../ship.config';

export interface CrewRigRef {
  footL: THREE.Object3D;
  footR: THREE.Object3D;
  hips: THREE.Object3D;
  head: THREE.Object3D;
  /** 当前动作名（同 perf.debugClip） */
  clip: () => string;
}

export const CREW_RIGS = new Map<CrewId, CrewRigRef>();
