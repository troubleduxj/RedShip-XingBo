/* ============================================================
   占位小人：胶囊体（船员色、轻微自发光）+ 头顶 DOM 名牌。
   位置 / 朝向每帧从 ShipWorld 读取并写入 group（不触发 React 渲染）。
   外观模式下隐藏（人在船内）。
   舱室镜头（相机 userData.roomCut）：前脸门框不画后，跨门的人会被近裁面切开 → 按身体离前脸的距离抖动淡出
   （layout.crewDoorFade，在门线前完成），名牌随之隐藏；被剖切面遮罩盖住的上下层船员名牌也隐藏。
   ============================================================ */
import { Html } from '@react-three/drei';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { CREW, CREW_BODY, type CrewDef } from '../../crew.config';
import { FX } from '../../fx.config';
import type { RoomId } from '../../ship.config';
import { STBD_DITHER_DISCARD, STBD_DITHER_GLSL } from '../hull/cutaway';
import { crewDoorFade, crewTagVisibleInRoom } from '../interior/layout';
import { useShipStage } from '../../stage/ShipStageContext';
import { isMonitorWall } from '../../stage/stageReducer';
import { useShipWorld } from '../../stage/WorldContext';

const HALF_H = CREW_BODY.length / 2 + CREW_BODY.radius;

export function Crew({ debug, uiScale }: { debug: boolean; uiScale: number }) {
  const { state } = useShipStage();
  const cutaway = state.mode === 'cutaway';
  // Html 名牌只在单视图显示；监控墙改由每路角标的在场名单代替（拾取也随默认相机关闭）
  const single = !isMonitorWall(state);
  return (
    <group visible={cutaway}>
      {CREW.map((c) => (
        <CrewAvatar key={c.id} def={c} debug={debug && single} showTag={cutaway && single} uiScale={uiScale} />
      ))}
    </group>
  );
}

function CrewAvatar({ def, debug, showTag, uiScale }: { def: CrewDef; debug: boolean; showTag: boolean; uiScale: number }) {
  const { world } = useShipWorld();
  const { api } = useShipStage();
  const camera = useThree((s) => s.camera);
  const g = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const capsule = useRef<THREE.Mesh>(null);
  const visor = useRef<THREE.Mesh>(null);
  const tag = useRef<HTMLDivElement>(null);
  const phase = useRef(Math.random() * 10);
  // 舱室镜头跨门淡出：每人一个可见度 uniform，两块材质共用；有序抖动丢弃（不透明、不重编译）
  const fade = useMemo(() => ({ value: 1 }), []);
  const hook = useMemo(
    () => (shader: THREE.WebGLProgramParametersWithUniforms) => {
      shader.uniforms.uStbdFade = fade;
      shader.fragmentShader = STBD_DITHER_GLSL + shader.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${STBD_DITHER_DISCARD}`);
    },
    [fade],
  );

  useLayoutEffect(() => {
    // 渲染时的相机（主视图或监控墙某一路）决定可见度：舱室镜头按身体离前脸的距离淡出，其余镜头 = 1
    const before = (_r: THREE.WebGLRenderer, _s: THREE.Scene, cam: THREE.Camera) => {
      fade.value = cam.userData.roomCut ? crewDoorFade(world.byId[def.id].pos.z) : 1;
    };
    for (const m of [capsule.current, visor.current]) if (m) m.onBeforeRender = before;
  }, [fade, world, def.id]);

  useFrame((_, dt) => {
    const a = world.byId[def.id];
    if (tag.current) {
      // 舱室镜头：跨门淡出中 / 在本舱天花以上、地板以下（被剖切面遮罩盖住）的人不显示名牌
      const room = camera.userData.roomCut as RoomId | null | undefined;
      tag.current.style.visibility = !room || crewTagVisibleInRoom(room, a.pos) ? 'visible' : 'hidden';
    }
    if (!g.current || !body.current) return;
    g.current.position.set(a.pos.x, a.pos.y, a.pos.z);
    // 朝向平滑转向
    const cur = g.current.rotation.y;
    let d = a.heading - cur;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    g.current.rotation.y = cur + d * (1 - Math.exp(-10 * dt));
    // 行走摆动
    if (a.moving) phase.current += dt * FX.walkBob.freq;
    const bob = a.moving ? Math.abs(Math.sin(phase.current)) * FX.walkBob.amp : 0;
    body.current.position.y = HALF_H + bob;
  });

  const onClick = debug
    ? (e: ThreeEvent<MouseEvent>) => {
        e.stopPropagation();
        api.followCharacter(def.id);
      }
    : undefined;

  return (
    <group ref={g}>
      <group ref={body} position={[0, HALF_H, 0]}>
        <mesh ref={capsule} onClick={onClick}>
          <capsuleGeometry args={[CREW_BODY.radius, CREW_BODY.length, 4, 12]} />
          <meshStandardMaterial color={def.color} emissive={def.color} emissiveIntensity={0.35} roughness={0.5} metalness={0.1} onBeforeCompile={hook} />
        </mesh>
        {/* 面罩：指示朝向 */}
        <mesh ref={visor} position={[0, 0.42, CREW_BODY.radius * 0.82]}>
          <boxGeometry args={[0.36, 0.12, 0.1]} />
          <meshStandardMaterial color="#111" emissive="#e8f6ff" emissiveIntensity={1.6} toneMapped={false} onBeforeCompile={hook} />
        </mesh>
      </group>
      {showTag && (
        <Html position={[0, HALF_H * 2 + 0.35, 0]} center zIndexRange={[20, 10]} style={{ pointerEvents: 'none' }}>
          <div
            ref={tag}
            className="flex items-center whitespace-nowrap rounded-sm border bg-black/70 font-mono text-white"
            style={{ borderColor: def.color, fontSize: 13 * uiScale, padding: `${2 * uiScale}px ${6 * uiScale}px`, gap: 5 * uiScale, boxShadow: `0 0 ${8 * uiScale}px ${def.color}55` }}
          >
            <span className="inline-block rounded-full" style={{ background: def.color, width: 7 * uiScale, height: 7 * uiScale }} />
            {def.name}
          </div>
        </Html>
      )}
    </group>
  );
}
