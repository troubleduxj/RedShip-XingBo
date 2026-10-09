/* ============================================================
   glb 船体：useGLTF(GLB.url) → processGlb（按 WeakMap 缓存，同一份 gltf 只处理一次）。
   - 合并 mesh、起落架原件全部设 layer LAYERS.GLB（舱室 / 跟随镜头不渲染船壳）
   - 剖面：mode 切换时在 FX.cutaway.revealTime 内推进共享裁切平面（applyCutaway，只改 constant）；
     右舷 03 / 04 引擎舱件在 FX.cutaway.stbdFade 内抖动淡出 / 淡入（STBD_FADE），完全隐藏时 visible = false
   - 自发光：fxOverrides.version 变化时重新应用非动态 E_* 强度（动态的由 Beacon / NavLights / DamageSparks 逐帧写）
   - children（SectionEdge / Thrusters / …）通过 useGlb() 取处理结果
   gl.localClippingEnabled 在 ShipStage 的 Canvas onCreated 里打开（首帧编译前）。
   ============================================================ */
import { useGLTF } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { createContext, useContext, useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import type * as THREE from 'three';
import { FX } from '../../fx.config';
import { GLB, LAYERS } from '../../ship.config';
import { useShipStage } from '../../stage/ShipStageContext';
import { STBD_FADE, applyCutaway, stepStbdFade } from './cutaway';
import { fxOverrides } from './fxOverrides';
import { emissiveIntensity, processGlb, type GlbProcessed } from './glbProcess';
import { setGlbReady } from './glbStatus';

export interface GlbBundle extends GlbProcessed {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
}

const cache = new WeakMap<THREE.Object3D, GlbBundle>();

function bundleFor(scene: THREE.Group, animations: THREE.AnimationClip[]): GlbBundle {
  let b = cache.get(scene);
  if (!b) {
    const p = processGlb(scene, { clips: animations });
    for (const m of p.merged) m.layers.set(LAYERS.GLB);
    for (const m of p.gearMeshes) m.layers.set(LAYERS.GLB);
    b = { ...p, scene, animations };
    cache.set(scene, b);
  }
  return b;
}

const GlbCtx = createContext<GlbBundle | null>(null);

export function useGlb(): GlbBundle {
  const c = useContext(GlbCtx);
  if (!c) throw new Error('useGlb 必须在 <ShipModel> 内使用');
  return c;
}

export function ShipModel({ children }: { children?: ReactNode }) {
  const gltf = useGLTF(GLB.url);
  const bundle = bundleFor(gltf.scene, gltf.animations);
  const { state } = useShipStage();
  const gl = useThree((s) => s.gl);
  const reveal = useRef(0);
  const version = useRef(-1);
  const mode = useRef(state.mode);
  mode.current = state.mode;

  useLayoutEffect(() => {
    gl.localClippingEnabled = true;
    applyCutaway(0);
  }, [gl]);

  useEffect(() => {
    setGlbReady(true);
    return () => setGlbReady(false);
  }, []);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    const target = mode.current === 'cutaway' ? 1 : 0;
    const step = dt / FX.cutaway.revealTime;
    const prev = reveal.current;
    reveal.current = target > prev ? Math.min(target, prev + step) : Math.max(target, prev - step);
    if (reveal.current !== prev || version.current < 0) applyCutaway(reveal.current);

    // 右舷 03 / 04 引擎舱：剖面淡出、外观淡入；完全隐藏时不提交 draw call
    // 首帧直接落到目标值（默认剖面加载时不播淡出）
    const fade = version.current < 0 ? stepStbdFade(STBD_FADE.value, mode.current, 1, 0) : stepStbdFade(STBD_FADE.value, mode.current, dt, FX.cutaway.stbdFade);
    if (fade !== STBD_FADE.value || version.current < 0) {
      STBD_FADE.value = fade;
      for (const m of bundle.stbdMeshes) m.visible = fade > 0;
    }

    if (version.current !== fxOverrides.version) {
      version.current = fxOverrides.version;
      for (const e of bundle.emissive) if (!e.dynamic) e.material.emissiveIntensity = emissiveIntensity(e);
    }
  });

  return (
    <GlbCtx.Provider value={bundle}>
      {/* 原场景：静态 mesh 已隐藏，只剩起落架动画层级 */}
      <primitive object={bundle.scene} />
      {bundle.merged.map((m) => (
        <primitive key={m.uuid} object={m} />
      ))}
      {children}
    </GlbCtx.Provider>
  );
}

useGLTF.preload(GLB.url);
