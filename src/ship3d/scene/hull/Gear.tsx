/* ============================================================
   起落架：gear_deploy（第 0 帧收起，末帧放下）。
   - 默认停在第 0 帧；StageState.gear = true → timeScale +1 播到末帧（clampWhenFinished），false → −1 倒放回 0
   - 播放速度 = clip 时长 / FX.gear.duration
   - 播放期间（或停在非 0 帧）显示动画原件、隐藏舱门代理件；回到第 0 帧静止后隐藏 4 条腿与动画舱门、显示代理件
     （收起静止时起落架只占 1 个 draw call）
   ============================================================ */
import { useAnimations } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { FX } from '../../fx.config';
import { GLB } from '../../ship.config';
import { useShipStage } from '../../stage/ShipStageContext';
import { useGlb } from './ShipModel';

export function Gear() {
  const glb = useGlb();
  const { state } = useShipStage();
  const { actions, clips } = useAnimations(glb.animations, glb.scene);
  const shown = useRef<boolean | null>(null);
  const action = actions[GLB.gearClip] ?? null;

  useEffect(() => {
    if (!action) {
      if (import.meta.env.DEV) console.warn(`[ship3d] glb 缺少动画 ${GLB.gearClip}`);
      return;
    }
    action.setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true;
    action.play();
    action.time = 0;
    action.paused = true;
    return () => {
      action.stop();
    };
  }, [action]);

  useEffect(() => {
    if (!action) return;
    const clip = clips.find((c) => c.name === GLB.gearClip);
    const speed = (clip?.duration ?? FX.gear.duration) / FX.gear.duration;
    const end = action.getClip().duration;
    if (state.gear ? action.time >= end - 1e-4 : action.time <= 1e-4) return;
    action.timeScale = state.gear ? speed : -speed;
    action.paused = false;
    action.enabled = true;
  }, [action, clips, state.gear]);

  useFrame(() => {
    const show = !!action && (!action.paused || action.time > 1e-4);
    if (show === shown.current) return;
    shown.current = show;
    for (const m of glb.gearMeshes) m.visible = show;
    if (glb.gearProxy) glb.gearProxy.visible = !show;
  });

  return null;
}
