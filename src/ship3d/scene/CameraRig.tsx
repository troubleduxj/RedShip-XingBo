/* ============================================================
   镜头系统：useShotCamera(camera, shot, aspect, world) 根据机位状态计算目标机位，
   每帧指数阻尼平滑过渡 position / target / fov；near 与 layers 直接取 Shot。
   相机 userData：roomCut（舱室镜头的舱 id，RoomCutMask / Crew 读）、tagMode（船员名牌 full / small / hide / self）、
   followCrew（跟随镜头的被跟随者，tagMode = self 时只显示他的名牌）。
   主视图（CameraRig）与 FEAT-004 监控墙的每一路画面共用这个 hook。
   跟随模式每帧以角色实时位置更新目标；电梯流程中镜头随被跟随者纵向位移同步升降，
   只对相对偏移做阻尼（见 cameraStep.ts）。
   进出舱室镜头一律硬切（见 roomCutChanged）：舱室镜头不画前脸、靠遮罩盖住上下层，
   这些设置换机位时是瞬间生效的，如果相机还在慢慢滑过去，就会穿墙、两层楼同时入画。
   near 按相机当前位置每帧重算（Shot.nearPlane），过渡中不会切掉近处的东西。
   ============================================================ */
import { useFrame, useThree } from '@react-three/fiber';
import { useRef } from 'react';
import * as THREE from 'three';
import {
  CAMERAS, NO_SAFE, cutawayShot, deckShot, exteriorShot, followShot, nearTo, nearToSphere, roomShot, roomTagMode, type CrewId, type RoomId, type Shot, type TagMode, type ViewDeck,
} from '../ship.config';
import type { AgentState, CrewAgent } from '../sim/crewAgent';
import { findRoomAt } from '../sim/navigation';
import type { ShipWorld } from '../sim/scheduler';
import { useShipStage } from '../stage/ShipStageContext';
import type { ShotState, StageLayout } from '../stage/types';
import { useShipWorld } from '../stage/WorldContext';
import { dampFactor, stepCamera } from './cameraStep';

/** 处于电梯流程中的状态：跟随机位切到井道机位 */
export const ELEVATOR_STATES = new Set<AgentState>(['waitingElevator', 'boarding', 'riding', 'exiting']);

/** ShotState → Shot（t 为场景时钟，驱动掠飞 / 环绕）；横屏剖面 / 楼层 / 舱室镜头避开播报条与 ShipMap */
export function computeShot(shot: ShotState, aspect: number, world: ShipWorld, t: number, layout?: StageLayout): Shot {
  const landscape = layout === 'landscape';
  switch (shot.kind) {
    case 'exterior':
      return exteriorShot(shot.extId ?? 'front34', aspect, t);
    case 'cutaway':
      return cutawayShot(aspect, landscape ? CAMERAS.safe.landscape : CAMERAS.safe.feed);
    case 'deck':
      return deckShot(shot.deck as ViewDeck, aspect, landscape ? CAMERAS.safe.landscape : NO_SAFE);
    case 'room':
      return roomShot(shot.room!, shot.camIndex ?? 0, aspect, landscape ? CAMERAS.safe.landscape : NO_SAFE);
    case 'follow': {
      const a = world.byId[shot.crew!];
      // D14：停在舱内时借用该舱 cams[0] 的舱室机位（遮罩规则已由舱室机位测试覆盖）
      const room = followRoom(a);
      if (room) return roomShot(room, 0, aspect, landscape ? CAMERAS.safe.landscape : NO_SAFE);
      return followShot(a.pos, ELEVATOR_STATES.has(a.state), aspect, a.state === 'riding' ? world.elevator.y : undefined);
    }
  }
}

/** 跟随镜头借用舱室机位的条件（D14）：被跟随者 idle 且在某舱内 → 该舱 id；走廊 / 电梯段 → null */
export function followRoom(a: CrewAgent): RoomId | null {
  return a.state === 'idle' ? findRoomAt(a.deck, a.pos.x, a.pos.z) : null;
}

/** 相机 userData 的舱室裁切与名牌模式：舱室镜头 / 舱内 idle 跟随取该舱值；走廊 / 电梯跟随只显示被跟随者 */
export function shotCutAndTag(shot: ShotState, world: ShipWorld): { roomCut: RoomId | null; tagMode: TagMode } {
  if (shot.kind === 'room') return { roomCut: shot.room!, tagMode: roomTagMode(shot.room!, shot.camIndex ?? 0) };
  if (shot.kind === 'follow') {
    const room = followRoom(world.byId[shot.crew!]);
    return room ? { roomCut: room, tagMode: roomTagMode(room, 0) } : { roomCut: null, tagMode: 'self' };
  }
  return { roomCut: null, tagMode: 'full' };
}

/**
 * 两帧之间镜头所处的「舱室空间」变了（进舱、出舱、换舱）→ 必须硬切，不能阻尼滑过去。
 * 舱室镜头与其他镜头的渲染层、前脸、剖切面遮罩不同，而这些都是即时生效的：
 * 跟随镜头在船员停下（借用舱室机位）与起步（走廊机位）之间切换时，滑行的相机会穿过前脸墙板。
 * 走廊跟随 / 剖面 / 楼层 / 外观之间（都是 roomCut = null）照旧平滑过渡。
 */
export function roomCutChanged(prev: RoomId | null | undefined, next: RoomId | null): boolean {
  return prev !== undefined && prev !== next;
}

/**
 * cut = true：机位编号变化时直接切过去（监控墙各路画面像真实监控一样硬切，不从上一路的机位飞过来）。
 * camera.aspect 由调用方负责（主视图由 R3F 维护，监控墙按每路画面宽高比设置）。
 */
export function useShotCamera(camera: THREE.PerspectiveCamera, shot: ShotState, aspect: number, world: ShipWorld, layout?: StageLayout, cut = false) {
  const target = useRef(new THREE.Vector3());
  const inited = useRef(false);
  const lastId = useRef(shot.id);
  const layersKey = useRef('');
  /** 上一帧的舱室空间（undefined = 还没渲染过） */
  const lastRoom = useRef<RoomId | null | undefined>(undefined);
  /** 电梯流程跟随：上一帧被跟随者的纵向位置（让镜头随轿厢同步升降） */
  const carried = useRef<{ crew: CrewId; y: number } | null>(null);

  useFrame(({ clock }, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    if (cut && shot.id !== lastId.current) inited.current = false;
    lastId.current = shot.id;
    const s = computeShot(shot, aspect, world, clock.elapsedTime, layout);
    const ct = shotCutAndTag(shot, world);
    if (roomCutChanged(lastRoom.current, ct.roomCut)) inited.current = false;
    lastRoom.current = ct.roomCut;

    let carryY = 0;
    const a = shot.kind === 'follow' ? world.byId[shot.crew!] : null;
    if (a && ELEVATOR_STATES.has(a.state)) {
      const prev = carried.current;
      if (prev && prev.crew === a.id) carryY = a.pos.y - prev.y;
      carried.current = { crew: a.id, y: a.pos.y };
    } else carried.current = null;

    if (!inited.current) {
      // 首帧直接就位，避免开场从原点飞入
      camera.position.set(...s.pos);
      target.current.set(...s.target);
      camera.fov = s.fov;
      camera.far = CAMERAS.far;
      inited.current = true;
    }
    const k = dampFactor(CAMERAS.damping, dt);
    stepCamera(camera.position, target.current, s, carryY, k);
    camera.lookAt(target.current);
    camera.fov += (s.fov - camera.fov) * k;
    // near 跟着相机当前位置走（过渡途中相机还没到 s.pos）；已经到位时与 s.near 相同
    const cp: [number, number, number] = [camera.position.x, camera.position.y, camera.position.z];
    camera.near = s.nearPlane
      ? nearTo(cp, [target.current.x, target.current.y, target.current.z], s.nearPlane.z, s.nearPlane.gap)
      : s.nearSphere
        ? nearToSphere(cp, s.nearSphere.c, s.nearSphere.r)
        : (s.near ?? CAMERAS.near);
    camera.updateProjectionMatrix();

    // 舱室镜头（含舱内 idle 跟随）：RoomCutMask（剖切面遮罩）与 Crew（跨门淡出）按渲染时的相机读这个字段
    // 船员名牌模式：舱室机位 = CamDef.tag ?? (wide → small / detail → hide)；走廊 / 电梯跟随 self；其余 full
    camera.userData.roomCut = ct.roomCut;
    camera.userData.tagMode = ct.tagMode;
    camera.userData.followCrew = shot.kind === 'follow' ? shot.crew : null;

    const key = s.layers.join(',');
    if (key !== layersKey.current) {
      camera.layers.disableAll();
      for (const l of s.layers) camera.layers.enable(l);
      layersKey.current = key;
    }

    // QA / debug: pin the main camera when window.__ship3dCamOverride is set.
    type CamOv = { pos: [number, number, number]; target: [number, number, number]; fov?: number; near?: number; roomCut?: string | null };
    const w = typeof window !== 'undefined' ? (window as unknown as { __ship3dCamOverride?: CamOv; __ship3dCamera?: THREE.PerspectiveCamera }) : undefined;
    if (w) w.__ship3dCamera = camera;
    const ov = w?.__ship3dCamOverride;
    if (ov?.pos && ov?.target) {
      camera.position.set(ov.pos[0], ov.pos[1], ov.pos[2]);
      target.current.set(ov.target[0], ov.target[1], ov.target[2]);
      camera.lookAt(target.current);
      if (ov.fov != null) camera.fov = ov.fov;
      if (ov.near != null) camera.near = ov.near;
      if ('roomCut' in ov) camera.userData.roomCut = ov.roomCut ?? null;
      camera.updateProjectionMatrix();
    }
  });
}

/** 主视图镜头 */
export function CameraRig({ instantCuts = false }: { instantCuts?: boolean }) {
  const { state } = useShipStage();
  const { world } = useShipWorld();
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const size = useThree((s) => s.size);
  useShotCamera(camera, state.shot, size.width / Math.max(1, size.height), world, state.layout, instantCuts);
  return null;
}
