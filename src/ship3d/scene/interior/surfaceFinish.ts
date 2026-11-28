/* ============================================================
   舱内墙面 / 天花的统一饰面（不依赖 uv）。
   舱内 GLB 的墙面没有 uv，程序化内衬的 uv 也只按截面弧长铺，所以面板分缝在片元着色器里
   按**世界坐标**画：按法线挑两个切向轴（墙面用 x/z 与 y，天花用 x 与 z），每 PANEL.w × PANEL.h
   一块板，板缝处压暗一条 PANEL.seam 宽的线，板内按格子号加 ±PANEL.tone 的明度起伏，
   远处（屏幕上小于约 1.5 px 一条缝）按 fwidth 渐隐，避免远景摩尔纹和走动时缝线闪烁。
   只改 diffuseColor，不碰法线 / 粗糙度，Bloom 与色调映射照常。

   wallFinish(mat)：给一份已经克隆过的材质挂上分缝（自带 customProgramCacheKey，链式保留原 hook）。
   isWallMaterial(name)：GLB 里哪些材质名算墙面 / 天花（Paint / Wall* / Panel / Ceiling / PitWall）。
   ============================================================ */
import * as THREE from 'three';

/** 面板尺寸 m（宽 × 高）、缝宽 m、缝的压暗量（0..1）、板间明度起伏 */
export const PANEL = { w: 1.2, h: 0.9, seam: 0.012, seamDark: 0.32, tone: 0.035 };

/** 天花板缝与墙面错开半块，看起来是两套板 */
export const CEIL_PANEL = { w: 1.2, d: 0.6 };

const WALL_NAME = /^(paint|paintdark|wall|walllight|walldark|bathwall|panel|ceiling|pitwall)$/i;

export function isWallMaterial(name: string | undefined): boolean {
  return !!name && WALL_NAME.test(name.trim());
}

const VERT_HEAD = /* glsl */ `varying vec3 vFinishWorld;\nvarying vec3 vFinishNormal;\n`;
const VERT_BODY = /* glsl */ `
vFinishWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
vFinishNormal = normalize(mat3(modelMatrix) * objectNormal);
`;

const FRAG_HEAD = /* glsl */ `
varying vec3 vFinishWorld;
varying vec3 vFinishNormal;
float finishHash(vec2 c) { return fract(sin(dot(c, vec2(127.1, 311.7))) * 43758.5453); }
/* 一个方向上的缝：p 为以板宽为单位的坐标，返回 0（缝心）..1（板内），按屏幕导数渐隐 */
float finishSeam(float p, float seamUnits) {
  float d = abs(fract(p + 0.5) - 0.5);           // 到最近缝的距离（板宽单位）
  float aa = max(fwidth(p), 1e-5);
  float s = smoothstep(seamUnits * 0.5, seamUnits * 0.5 + aa, d);
  // 缝在屏幕上窄于 ~1.5 px 时整体淡掉（远景不出摩尔纹）
  float vis = clamp((seamUnits / aa - 0.8) / 1.2, 0.0, 1.0);
  return mix(1.0, s, vis);
}
`;

function fragBody(): string {
  const { w, h, seam, seamDark, tone } = PANEL;
  const { w: cw, d: cd } = CEIL_PANEL;
  return /* glsl */ `
{
  vec3 n = normalize(vFinishNormal);
  vec3 an = abs(n);
  vec2 q; vec2 size;
  if (an.y > 0.7) {                 // 天花 / 地面朝向：x × z 网格，错开半块
    q = vec2(vFinishWorld.x + ${(cw / 2).toFixed(3)}, vFinishWorld.z);
    size = vec2(${cw.toFixed(3)}, ${cd.toFixed(3)});
  } else if (an.x > an.z) {         // 朝 ±x 的横隔墙：z × y
    q = vec2(vFinishWorld.z, vFinishWorld.y);
    size = vec2(${w.toFixed(3)}, ${h.toFixed(3)});
  } else {                          // 后墙 / 前墙：x × y
    q = vec2(vFinishWorld.x, vFinishWorld.y);
    size = vec2(${w.toFixed(3)}, ${h.toFixed(3)});
  }
  vec2 p = q / size;
  float sx = finishSeam(p.x, ${seam.toFixed(4)} / size.x);
  float sy = finishSeam(p.y, ${seam.toFixed(4)} / size.y);
  float seamMask = min(sx, sy);
  float cell = finishHash(floor(p)) * 2.0 - 1.0;
  float shade = (1.0 + cell * ${tone.toFixed(4)}) * mix(1.0 - ${seamDark.toFixed(3)}, 1.0, seamMask);
  diffuseColor.rgb *= shade;
}
`;
}

/** 给一份已克隆的材质挂墙面分缝；同一材质重复调用无副作用 */
export function wallFinish<M extends THREE.Material>(mat: M): M {
  // 注意：Material.clone() 会带上 userData.wallFinish 但丢掉 onBeforeCompile，克隆件要先清标记再调用
  const tagged = mat as M & { userData: { wallFinish?: boolean } };
  if (tagged.userData.wallFinish) return mat;
  tagged.userData.wallFinish = true;
  const prevKey = mat.customProgramCacheKey?.bind(mat);
  mat.customProgramCacheKey = () => `${prevKey ? prevKey() : mat.type}|wall-finish`;
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    prev?.(shader, renderer);
    shader.vertexShader = VERT_HEAD + shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>\n${VERT_BODY}`);
    shader.fragmentShader = FRAG_HEAD + shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>\n${fragBody()}`);
  };
  mat.needsUpdate = true;
  return mat;
}

/** GLB 场景里所有墙面材质挂分缝（在 shareMaterials 之后调用：材质已是本实例的克隆） */
export function finishWalls(root: THREE.Object3D): number {
  let n = 0;
  const seen = new Set<THREE.Material>();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!(mesh as unknown as { isMesh?: boolean }).isMesh) return;
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      if (seen.has(m) || !isWallMaterial(m.name)) continue;
      seen.add(m);
      wallFinish(m);
      n++;
    }
  });
  return n;
}

/**
 * 舱内 GLB 金属件的金属度上限。场景没有环境贴图（scene.environment = null，船壳烘焙材质依赖这一点），
 * metalness 0.7–1 的件只能反射黑色背景，舱室镜头里成片发黑（舰桥 A 层回廊底面、天花边的 MetalDark）。
 * 压到 0.35 后漫反射回来，金属件读成哑光拉丝灰，与浅色墙板、天花协调。自发光件不动。
 */
export const INTERIOR_METAL_MAX = 0.35;

export function tameInteriorMetal(root: THREE.Object3D): number {
  let n = 0;
  const seen = new Set<THREE.Material>();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!(mesh as unknown as { isMesh?: boolean }).isMesh) return;
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      const std = m as THREE.MeshStandardMaterial;
      if (seen.has(m) || typeof std.metalness !== 'number') continue;
      seen.add(m);
      if (std.metalness > INTERIOR_METAL_MAX && !(std.emissiveIntensity > 0.05 && std.emissive?.getHex())) {
        std.metalness = INTERIOR_METAL_MAX;
        n++;
      }
    }
  });
  return n;
}
