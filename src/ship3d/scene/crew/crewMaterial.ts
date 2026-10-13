/* ============================================================
   船员共享材质（P4 FEAT-003）：6 人共用 1 个顶点色 MeshStandardMaterial（crew.glb 的 COLOR_0），
   挂 P3 的跨门抖动淡出（cutaway.ts 的 4×4 有序抖动丢弃，不透明、不排序）。
   与 p4-plan §4.1 的差异：plan 写「每个 mesh 在 onBeforeRender 写共享 uniform uStbdFade 并设 uniformsNeedUpdate」，
   但 three 0.170 的 WebGLRenderer 只对 ShaderMaterial 处理 uniformsNeedUpdate（同材质连续绘制时不会重传 uniform），
   共用 MeshStandardMaterial 时 6 人只会拿到第一个人的可见度。改为在顶点着色器里按本 mesh 的世界平移
   modelMatrix[3].z（= 角色根 z）算 layout.crewDoorFade 同一公式，经 varying 传给片元；
   只有「当前相机是否舱室镜头」走 uniform（同一相机内恒定，换相机时 three 会重传材质 uniform）。
   ============================================================ */
import * as THREE from 'three';
import { CAMERAS, ROOM_FRONT_Z } from '../../ship.config';
import { STBD_DITHER_DISCARD, STBD_DITHER_GLSL } from '../hull/cutaway';

/** 共享 uniform：uCrewRoomCut 由每个 SkinnedMesh 的 onBeforeRender 按渲染相机写入 */
export const CREW_UNIFORMS = {
  uCrewRoomCut: { value: 0 },
  uCrewFrontZ: { value: ROOM_FRONT_Z },
  uCrewFadeFull: { value: CAMERAS.room.crewFade.full },
  uCrewFadeGone: { value: CAMERAS.room.crewFade.gone },
};

const VERT_HEAD = /* glsl */ `
uniform float uCrewRoomCut;
uniform float uCrewFrontZ;
uniform float uCrewFadeFull;
uniform float uCrewFadeGone;
varying float vCrewFade;
`;
/** 与 layout.crewDoorFade 同一公式：d = 前脸 z − 身体 z，(d − gone) / (full − gone) 夹到 [0, 1] */
const VERT_FADE = /* glsl */ `
vCrewFade = uCrewRoomCut > 0.5 ? clamp((uCrewFrontZ - modelMatrix[3].z - uCrewFadeGone) / (uCrewFadeFull - uCrewFadeGone), 0.0, 1.0) : 1.0;
`;
const FRAG_HEAD = STBD_DITHER_GLSL.replace('uniform float uStbdFade;', 'varying float vCrewFade;');
const FRAG_DISCARD = STBD_DITHER_DISCARD.replace(/uStbdFade/g, 'vCrewFade');

let cached: THREE.MeshStandardMaterial | null = null;

export function crewMaterial(): THREE.MeshStandardMaterial {
  if (cached) return cached;
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.05 });
  m.name = 'crew';
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, CREW_UNIFORMS);
    shader.vertexShader = VERT_HEAD + shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>\n${VERT_FADE}`);
    shader.fragmentShader = FRAG_HEAD + shader.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${FRAG_DISCARD}`);
  };
  m.customProgramCacheKey = () => 'ship3d-crew-fade';
  cached = m;
  return m;
}

/** 挂到每个船员 SkinnedMesh：渲染前按当前相机（主视图或监控墙某一路）写「是否舱室镜头」 */
export function crewBeforeRender(_r: THREE.WebGLRenderer, _s: THREE.Scene, cam: THREE.Camera) {
  CREW_UNIFORMS.uCrewRoomCut.value = cam.userData.roomCut ? 1 : 0;
}
