/* ============================================================
   剖面裁切状态（纯 TS，无 document 依赖）：
   - CLIP_PLANES：shell / belly 两组共享 Plane 数组，被 glbProcess 克隆出的裁切材质直接引用。
     clipIntersection = true → 被裁掉的是各平面负侧的交集（一个凸盒）：
       z 平面 normal (0,0,−1)、constant = 当前切面 z → z > c 被裁；
       x 平面 (−1,0,0, x0) → x > x0；(1,0,0, −x1) → x < x1。
   - 模式切换只改 z 平面的 constant（数组长度不变，不触发着色器重编译）。
   - CUTAWAY_REVEAL：切口描边淡入的共享 uniform（0 = 外观，1 = 剖面完全展开）。
   ============================================================ */
import * as THREE from 'three';
import { CUTAWAY, type ClipGroup } from '../../ship.config';

export type CutGroup = Exclude<ClipGroup, 'none' | 'stbd'>;

function boxPlanes(x: [number, number]): THREE.Plane[] {
  return [
    new THREE.Plane(new THREE.Vector3(0, 0, -1), CUTAWAY.exteriorZ),
    new THREE.Plane(new THREE.Vector3(-1, 0, 0), x[0]),
    new THREE.Plane(new THREE.Vector3(1, 0, 0), -x[1]),
  ];
}

export const CLIP_PLANES: Record<CutGroup, THREE.Plane[]> = {
  shell: boxPlanes(CUTAWAY.shell.x),
  belly: boxPlanes(CUTAWAY.belly.x),
};

export const CUTAWAY_REVEAL = { value: 0 };

/** smoothstep 缓动 */
export function easeReveal(p: number): number {
  const t = Math.min(1, Math.max(0, p));
  return t * t * (3 - 2 * t);
}

/** 展开进度 p ∈ [0, 1] → 两组切面 z；p = 0 推到 exteriorZ（不裁切），否则从 revealFromZ 平滑推进到 minZ */
export function cutawayZ(p: number): Record<CutGroup, number> {
  if (p <= 0) return { shell: CUTAWAY.exteriorZ, belly: CUTAWAY.exteriorZ };
  const e = easeReveal(p);
  const lerp = (to: number) => CUTAWAY.revealFromZ + (to - CUTAWAY.revealFromZ) * e;
  return { shell: lerp(CUTAWAY.shell.minZ), belly: lerp(CUTAWAY.belly.minZ) };
}

/* ---------------- 右舷 03 / 04 引擎舱：剖面模式淡出隐藏 ---------------- */

/** 右舷引擎舱件可见度（1 = 完全可见，0 = 隐藏）：glb stbd 组材质、04 号尾焰、03 号电火花、右舷航行灯光晕共享 */
export const STBD_FADE = { value: 1 };

/** 按模式把可见度朝目标（外观 1 / 剖面 0）推进 dt / duration（线性；着色器里是有序抖动，视觉上是逐像素溶解） */
export function stepStbdFade(prev: number, mode: 'exterior' | 'cutaway', dt: number, duration: number): number {
  const target = mode === 'cutaway' ? 0 : 1;
  const step = duration > 0 ? dt / duration : 1;
  return target > prev ? Math.min(target, prev + step) : Math.max(target, prev - step);
}

/** 4×4 有序抖动阈值 ∈ [0, 1)：阈值 ≥ 可见度的像素丢弃（不透明材质保持不透明，不触发排序 / 重编译） */
export const STBD_DITHER_GLSL = /* glsl */ `
uniform float uStbdFade;
float ship3dBayer2(vec2 a) { a = mod(floor(a), 2.0); return fract(a.x * 0.5 + a.y * 0.75); }
float ship3dBayer4(vec2 a) { return ship3dBayer2(0.5 * a) * 0.25 + ship3dBayer2(a); }
`;
export const STBD_DITHER_DISCARD = 'if (uStbdFade < 1.0 && ship3dBayer4(gl_FragCoord.xy) >= uStbdFade) discard;';

/** 标准材质 onBeforeCompile：片元开头按 STBD_FADE 抖动丢弃 */
export function stbdFadeHook(shader: THREE.WebGLProgramParametersWithUniforms) {
  shader.uniforms.uStbdFade = STBD_FADE;
  shader.fragmentShader = STBD_DITHER_GLSL + shader.fragmentShader.replace(
    '#include <clipping_planes_fragment>',
    `#include <clipping_planes_fragment>\n${STBD_DITHER_DISCARD}`,
  );
}

/** 写入共享平面与描边 uniform */
export function applyCutaway(p: number, planes: Record<CutGroup, THREE.Plane[]> = CLIP_PLANES) {
  const z = cutawayZ(p);
  planes.shell[0].constant = z.shell;
  planes.belly[0].constant = z.belly;
  CUTAWAY_REVEAL.value = easeReveal(p);
}
