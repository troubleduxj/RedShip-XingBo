/* ============================================================
   竖屏「薪」监控墙（p3-plan §7，已定方案：FBO 多相机 + 合成场景）
   - 3 个 PerspectiveCamera（各路 aspect = 画面宽高比），由 useShotCamera 按 state.feeds[i] 驱动（硬切）；
   - 3 个 WebGLRenderTarget（HalfFloat，尺寸 = 画面像素 × dpr），useFrame priority 1 中依次
     gl.setRenderTarget → gl.render(主场景, cam_i)，并记录每路渲染前后 gl.info.render.calls 的差值；
   - 合成场景 = 独立 THREE.Scene + 3 个贴 FBO 的四边形 + 正交相机（画布像素坐标），
     合成着色器做每路暗角、噪点、偶发横向撕裂 / 信号抖动（FX.monitorWall，速率全部来自 uniform / JS）；
   - <Effects scene=合成场景 camera=正交相机 renderPriority=2>：Bloom / 扫描线 / 噪点 / Glitch 在整面墙上只跑一次。
   角标与在场名单是 DOM 叠层（ui/FeedTags.tsx）。
   ============================================================ */
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { FX } from '../../fx.config';
import { CAMERAS, FEED_ASPECT, MONITOR_WALL } from '../../ship.config';
import { useShipStage } from '../../stage/ShipStageContext';
import { useShipWorld } from '../../stage/WorldContext';
import { useShotCamera } from '../CameraRig';
import { Effects } from '../Effects';
import { FRAG_HEAD, FRAG_TAIL, fxMaterial, uColor } from '../fx/glsl';
import { feedLayout, feedTargetSize } from './feedLayout';

const FEED_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

/** 每路画面：信号抖动（分带横向撕裂 + 纵向跳动 + 红通道错位）→ 噪点 → 暗角 → 边框 */
const FEED_FRAG = /* glsl */ `
${FRAG_HEAD}
uniform sampler2D tFeed;
uniform vec2 uRes;
uniform float uVignette;
uniform float uNoise;
uniform float uJitter;
uniform float uSeed;
uniform float uBands;
uniform float uBorder;
uniform vec3 uFrame;
varying vec2 vUv;
float h11(float n) { return fract(sin(n) * 43758.5453123); }
void main() {
  vec2 uv = vUv;
  float j = uJitter;
  if (j > 0.0) {
    float band = floor(uv.y * uBands);
    float tear = step(0.55, h11(band + uSeed));
    uv.x += (h11(band * 3.7 + uSeed) - 0.5) * 2.0 * j * tear;
    uv.y += (h11(uSeed + 1.3) - 0.5) * j;
  }
  vec3 c = texture2D(tFeed, clamp(uv, vec2(0.0), vec2(1.0))).rgb;
  if (j > 0.0) c.r = texture2D(tFeed, clamp(uv + vec2(j, 0.0), vec2(0.0), vec2(1.0))).r;
  float n = fract(sin(dot(vUv * uRes + uTime, vec2(12.9898, 78.233))) * 43758.5453);
  // 乘性噪点：暗部不会被抬成一片灰噪
  c *= 1.0 + (n - 0.5) * 2.0 * uNoise;
  vec2 d = vUv - 0.5;
  c *= clamp(1.0 - uVignette * dot(d, d) * 4.0, 0.0, 1.0);
  vec2 px = vUv * uRes;
  float e = min(min(px.x, uRes.x - px.x), min(px.y, uRes.y - px.y));
  c = mix(uFrame, c, step(uBorder, e));
  gl_FragColor = vec4(max(c, vec3(0.0)), 1.0);
  ${FRAG_TAIL}
}
`;

function feedMaterial(tex: THREE.Texture): THREE.ShaderMaterial {
  const w = FX.monitorWall;
  const m = fxMaterial({
    name: 'monitor-feed',
    vertexShader: FEED_VERT,
    fragmentShader: FEED_FRAG,
    depthWrite: false,
    uniforms: {
      tFeed: { value: tex },
      uRes: { value: new THREE.Vector2(1, 1) },
      uVignette: { value: w.vignette },
      uNoise: { value: w.noise },
      uJitter: { value: 0 },
      uSeed: { value: 0 },
      uBands: { value: w.jitter.bands },
      uBorder: { value: 1 },
      uFrame: uColor(MONITOR_WALL.frame.color),
    },
  });
  m.depthTest = false;
  return m;
}

function rand([a, b]: [number, number]): number {
  return a + Math.random() * (b - a);
}

/** 每路的信号抖动排程（JS 只写 uniform，不逐像素） */
interface JitterState {
  next: number;
  until: number;
  id: string;
}

export function MonitorWall({ onFeedStats }: { onFeedStats?: (calls: number[]) => void }) {
  const { state } = useShipStage();
  const { world } = useShipWorld();
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const size = useThree((s) => s.size);
  const dpr = useThree((s) => s.viewport.dpr);
  const layout = useMemo(() => feedLayout(size.width, size.height), [size.width, size.height]);

  const cams = useMemo(() => [0, 1, 2].map(() => new THREE.PerspectiveCamera(50, FEED_ASPECT, CAMERAS.near, CAMERAS.far)), []);
  const targets = useMemo(
    () => [0, 1, 2].map(() => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: true })),
    [],
  );
  const comp = useMemo(() => {
    const s = new THREE.Scene();
    s.background = new THREE.Color(MONITOR_WALL.background);
    const camera = new THREE.OrthographicCamera(0, 1, 0, -1, -10, 10);
    const geo = new THREE.PlaneGeometry(1, 1);
    const quads = targets.map((t) => {
      const q = new THREE.Mesh(geo, feedMaterial(t.texture));
      q.frustumCulled = false;
      s.add(q);
      return q;
    });
    return { scene: s, camera, geo, quads };
  }, [targets]);

  useEffect(
    () => () => {
      targets.forEach((t) => t.dispose());
      comp.quads.forEach((q) => (q.material as THREE.Material).dispose());
      comp.geo.dispose();
    },
    [targets, comp],
  );

  // 版面：正交相机 = 画布像素坐标（左上原点，y 向下为负）；四边形 / FBO 尺寸 / 各路 aspect 跟随画幅
  useLayoutEffect(() => {
    const c = comp.camera;
    c.left = 0;
    c.right = layout.width;
    c.top = 0;
    c.bottom = -layout.height;
    c.updateProjectionMatrix();
    layout.feeds.forEach((r, i) => {
      const q = comp.quads[i];
      q.position.set(r.x + r.w / 2, -(r.y + r.h / 2), 0);
      q.scale.set(r.w, r.h, 1);
      const px = feedTargetSize(r, dpr);
      targets[i].setSize(px.w, px.h);
      const u = (q.material as THREE.ShaderMaterial).uniforms;
      u.uRes.value.set(px.w, px.h);
      u.uBorder.value = Math.max(1, MONITOR_WALL.frame.width * layout.sx * dpr);
      cams[i].aspect = r.w / r.h;
      cams[i].updateProjectionMatrix();
    });
  }, [layout, dpr, comp, targets, cams]);

  const aspects = layout.feeds.map((r) => r.w / r.h);
  useShotCamera(cams[0], state.feeds[0], aspects[0], world, undefined, true);
  useShotCamera(cams[1], state.feeds[1], aspects[1], world, undefined, true);
  useShotCamera(cams[2], state.feeds[2], aspects[2], world, undefined, true);

  const jitter = useRef<JitterState[]>(state.feeds.map((f) => ({ next: rand(FX.monitorWall.jitter.interval), until: -1, id: f.id })));
  const calls = useRef([0, 0, 0]);
  const statAcc = useRef(0);

  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime;
    const j = FX.monitorWall.jitter;
    const prev = gl.getRenderTarget();
    for (let i = 0; i < 3; i++) {
      // 每路渲染前后读 gl.info（autoReset 打开时 render() 会先清零）
      const before = gl.info.autoReset ? 0 : gl.info.render.calls;
      gl.setRenderTarget(targets[i]);
      gl.render(scene, cams[i]);
      calls.current[i] = gl.info.render.calls - before;

      // 信号抖动：随机间隔触发；切机位时该路先抖一下
      const js = jitter.current[i];
      const id = state.feeds[i].id;
      if (id !== js.id) {
        js.id = id;
        js.until = t + FX.monitorWall.cutJitter;
        js.next = t + rand(j.interval);
      } else if (t >= js.next) {
        js.until = t + rand(j.duration);
        js.next = t + rand(j.interval);
      }
      const u = (comp.quads[i].material as THREE.ShaderMaterial).uniforms;
      const active = t < js.until;
      u.uJitter.value = active ? j.strength : 0;
      if (active) u.uSeed.value = Math.floor(Math.random() * 997);
    }
    gl.setRenderTarget(prev);

    if (onFeedStats) {
      statAcc.current += dt;
      if (statAcc.current > 0.5) {
        statAcc.current = 0;
        onFeedStats([...calls.current]);
      }
    }
  }, 1);

  return <Effects scene={comp.scene} camera={comp.camera} renderPriority={2} multisampling={0} />;
}
