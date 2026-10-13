/* ============================================================
   舱室镜头剖切面遮罩（用户选 2A）：1 个全屏四边形（1 个 draw call），只在 LAYERS.MASK（SHOT_LAYERS.room）上。
   每次渲染前（onBeforeRender，拿到的是正在渲染的相机——主视图或监控墙某一路）按 camera.userData.roomCut
   用 layout.roomMaskEdges 求本舱天花 / 地板前沿的屏幕折线：上沿以上、下沿以下画暗钢剖切面，
   贴边一条亮钢 + 誓约红中线（与 SectionEdge 切口描边同色同光照），中间露出本舱。
   挑高舱（舰桥 A+B、聚变核心 B+C）与火种库按各自实际竖向范围求切线，不会切掉挑高空间。
   depthTest 关闭、renderOrder 最大、透明队列最后画：盖住上下层的一切（含透明件 / 粒子）。
   ============================================================ */
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { FX } from '../../fx.config';
import { LAYERS, PALETTE, type RoomId, type Vec3 } from '../../ship.config';
import { FRAG_HEAD, FRAG_TAIL, fxMaterial, uColor } from '../fx/glsl';
import { STERN_PLATE, roomMaskEdges, type Project } from './layout';

/** 折线点数上限（= 着色器数组长度） */
const N = 64;

const MASK_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
void main() {
  gl_Position = vec4(position.xy, 0.0, 1.0);
  #include <logdepthbuf_vertex>
}
`;

const MASK_FRAG = /* glsl */ `
${FRAG_HEAD}
#define N ${N}
uniform vec2 uTop[N];
uniform vec2 uBot[N];
uniform int uTopN;
uniform int uBotN;
uniform vec2 uRes;
uniform vec3 uSteel, uLine;
uniform float uLineGain, uBand, uLit, uShade, uGrain;
uniform vec2 uLineAt;
uniform vec3 uEye, uF, uR, uU;
uniform vec2 uSideX;
uniform float uPlaneZ, uSideOn, uNear;

/**
 * 视线在前脸平面 z = uPlaneZ 上的世界 x（near = 0），或在前脸交点与近裁面交点中较远者上的 x（near = uNear）；
 * 视线不朝 −z 时返回 −1e4 = 船外。与 layout.sideMasked 同一公式。
 */
float frontX(vec2 ndc, float near) {
  vec3 d = uF + uR * ndc.x + uU * ndc.y;
  if (d.z >= -1e-6) return -1e4;
  return uEye.x + max((uPlaneZ - uEye.z) / d.z, near) * d.x;
}

/** 本舱 x 范围之外的像素距离（> 0 = 在外；按 x 的屏幕梯度换算） */
float sideDist(vec2 ndc, float near) {
  float wx = frontX(ndc, near);
  if (wx < -1e3) return 1e4;
  vec2 px = 2.0 / max(uRes, vec2(1.0));
  float g = length(vec2(frontX(ndc + vec2(px.x, 0.0), near) - wx, frontX(ndc + vec2(0.0, px.y), near) - wx));
  return max(uSideX.x - wx, wx - uSideX.y) / max(g, 1e-6);
}

float polyY(int which, float x, float fallback) {
  int n = which == 0 ? uTopN : uBotN;
  if (n == 0) return fallback;
  vec2 prev = which == 0 ? uTop[0] : uBot[0];
  if (x <= prev.x) return prev.y;
  for (int i = 1; i < N; i++) {
    if (i >= n) break;
    vec2 p = which == 0 ? uTop[i] : uBot[i];
    if (x <= p.x) return mix(prev.y, p.y, (x - prev.x) / max(p.x - prev.x, 1e-6));
    prev = p;
  }
  return prev.y;
}

void main() {
  vec2 ndc = gl_FragCoord.xy / uRes * 2.0 - 1.0;
  float dT = (ndc.y - polyY(0, ndc.x, 1e4)) * 0.5 * uRes.y;
  float dB = (polyY(1, ndc.x, -1e4) - ndc.y) * 0.5 * uRes.y;
  float d = max(dT, dB);
  if (uSideOn > 0.5) {
    // 只拍一间舱：视线在前脸平面上 / 第一个画得出来的点上的世界 x 越出本舱 [x0, x1] 即看进邻舱或船外
    d = max(d, max(sideDist(ndc, 0.0), sideDist(ndc, uNear)));
  }
  if (d < 0.0) discard;
  float band = max(uBand * uRes.y, 2.0);
  float t = d / band;
  float grain = (fract(sin(dot(floor(gl_FragCoord.xy * 0.5), vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * uGrain;
  vec3 col;
  if (t < 1.0) {
    // 贴边描边条：与 SectionEdge 一样，中线誓约红（vEdge ∈ [−1, 1] → |2t − 1|）
    float line = 1.0 - smoothstep(uLineAt.x, uLineAt.y, abs(2.0 * t - 1.0));
    col = uSteel * uLit * (1.0 + grain) + uLine * line * uLineGain;
  } else {
    col = uSteel * uShade * (1.0 + grain);
  }
  gl_FragColor = vec4(col, 1.0);
  ${FRAG_TAIL}
}
`;

const v = new THREE.Vector3();
const dir = new THREE.Vector3();
const right = new THREE.Vector3();
const up = new THREE.Vector3();
const size = new THREE.Vector2();

export function RoomCutMask() {
  const mesh = useRef<THREE.Mesh>(null);
  const res = useMemo(() => {
    const M = FX.cutaway.roomMask;
    const mat = fxMaterial({
      name: 'room-cut-mask',
      vertexShader: MASK_VERT,
      fragmentShader: MASK_FRAG,
      uniforms: {
        uTop: { value: Array.from({ length: N }, () => new THREE.Vector2()) },
        uBot: { value: Array.from({ length: N }, () => new THREE.Vector2()) },
        uTopN: { value: 0 },
        uBotN: { value: 0 },
        uRes: { value: new THREE.Vector2(1, 1) },
        uSteel: uColor(PALETTE.steel),
        uLine: uColor(FX.cutaway.edgeColor),
        uLineGain: { value: FX.cutaway.edgeIntensity },
        uBand: { value: M.band },
        uLit: { value: M.lit },
        uShade: { value: M.shade },
        uGrain: { value: M.grain },
        uLineAt: { value: new THREE.Vector2(...M.line) },
        uEye: { value: new THREE.Vector3() },
        uF: { value: new THREE.Vector3(0, 0, -1) },
        uR: { value: new THREE.Vector3(1, 0, 0) },
        uU: { value: new THREE.Vector3(0, 1, 0) },
        uSideX: { value: new THREE.Vector2(0, 1) },
        uPlaneZ: { value: 0 },
        uSideOn: { value: 0 },
        uNear: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
    });
    mat.depthTest = false;
    const geo = new THREE.PlaneGeometry(2, 2);
    const plate = new THREE.MeshBasicMaterial({ color: new THREE.Color(PALETTE.steel).multiplyScalar(M.shade), side: THREE.DoubleSide, toneMapped: false });
    return { mat, geo, plate };
  }, []);

  useLayoutEffect(() => {
    const m = mesh.current!;
    const u = res.mat.uniforms;
    m.onBeforeRender = (renderer, _scene, camera) => {
      const room = camera.userData.roomCut as RoomId | null | undefined;
      if (!room) {
        u.uTopN.value = 0;
        u.uBotN.value = 0;
        return;
      }
      const project: Project = (p: Vec3) => {
        v.set(...p).applyMatrix4(camera.matrixWorldInverse);
        const depth = -v.z;
        v.applyMatrix4(camera.projectionMatrix);
        return { x: v.x, y: v.y, depth };
      };
      const eye: Vec3 = [camera.position.x, camera.position.y, camera.position.z];
      const pc = camera as THREE.PerspectiveCamera;
      camera.getWorldDirection(dir);
      const near = pc.near ?? 0.1;
      // 画面右 / 上方向（世界），乘半视角正切：NDC (x, y) 的视线 = f + right·x + up·y
      const t = Math.tan(THREE.MathUtils.degToRad(pc.fov / 2));
      right.setFromMatrixColumn(camera.matrixWorld, 0).normalize().multiplyScalar(t * pc.aspect);
      up.setFromMatrixColumn(camera.matrixWorld, 1).normalize().multiplyScalar(t);
      // 站位数 N − 4：首 / 尾端面各可能追加 2 个封口点
      const e = roomMaskEdges(room, eye, project, N - 4, undefined, undefined, {
        f: [dir.x, dir.y, dir.z], near, right: [right.x, right.y, right.z], up: [up.x, up.y, up.z],
      });
      if (e.side) {
        u.uEye.value.set(...e.side.eye);
        u.uF.value.set(...e.side.f);
        u.uR.value.set(...e.side.right);
        u.uU.value.set(...e.side.up);
        u.uSideX.value.set(e.side.x0, e.side.x1);
        u.uPlaneZ.value = e.side.planeZ;
        u.uNear.value = e.side.near;
      }
      u.uSideOn.value = e.side ? 1 : 0;
      e.top.forEach((p, i) => u.uTop.value[i].set(p[0], p[1]));
      e.bottom.forEach((p, i) => u.uBot.value[i].set(p[0], p[1]));
      // 没有可用站位时整幅不盖（退化保护）：上沿 / 下沿取 ±∞
      u.uTopN.value = e.top.length;
      u.uBotN.value = e.bottom.length;
      const rt = renderer.getRenderTarget();
      if (rt) u.uRes.value.set(rt.width, rt.height);
      else u.uRes.value.copy(renderer.getDrawingBufferSize(size));
      res.mat.uniformsNeedUpdate = true;
    };
    return () => {
      m.onBeforeRender = () => {};
    };
  }, [res]);

  const P = STERN_PLATE;
  return (
    <>
      <mesh ref={mesh} geometry={res.geo} material={res.mat} layers={LAYERS.MASK} frustumCulled={false} renderOrder={10000} />
      {/* 船尾挡板：从船尾端面外穿过的视线打在这里（深度测试，舱内隔墙 / 天花在它之前） */}
      <mesh position={[P.x, (P.y[0] + P.y[1]) / 2, (P.z[0] + P.z[1]) / 2]} rotation={[0, Math.PI / 2, 0]} material={res.plate} layers={LAYERS.MASK}>
        <planeGeometry args={[P.z[1] - P.z[0], P.y[1] - P.y[0]]} />
      </mesh>
    </>
  );
}
