/* ============================================================
   船员渲染（P4 FEAT-003，p4-plan §4）：public/models/crew.glb（FEAT-002，1 副骨架 + 6 个蒙皮网格 + 13 个片段）。
   - 每人 SkeletonUtils.clone 一份，只保留自己的网格（CREW_RIG.meshName），换成 6 人共用的顶点色材质（crewMaterial，
     带 P3 跨门抖动淡出），frustumCulled = false（蒙皮包围球不随动作更新）；整体缩放 身高 / baseHeight。
   - AnimationMixer + 每人 13 个 action 里自己用到的 8 个（6 基础 + 交谈 additive + 自己的信物）：全部 play，
     每次更新按 actionMachine.weightsOf 设权重（0 权重 enabled = false）；walk timeScale 匹配实测移动速度；
     talk_gesture 只保留 upperBodyBones 的旋转轨道后 makeClipAdditive（参考帧 0）。
   - 每帧：读 CrewAgent（状态、moving、位移 → 速度、是否在锚点上）与 perf（信物请求 / 交谈）→ stepAnim；
     tokenStart 时 world.holdCrew；位置 / 朝向 = 锚点贴合 rootBlend 插值 + turnToward；
     mixer.update 按 crewAnimRate 降频（累计 dt），写 perf.debugClip 与 animUpdates 计数。
   - 加载中（Suspense fallback）用 P3 胶囊小人 CapsuleAvatar 占位。名牌（压力环）见 CrewTag。
   外观模式下整组隐藏、蒙皮不更新。
   ============================================================ */
import { useGLTF } from '@react-three/drei';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { CREW, CREW_ANIM, CREW_BODY, type CrewDef } from '../../crew.config';
import { FX } from '../../fx.config';
import type { CrewId } from '../../ship.config';
import { STBD_DITHER_DISCARD, STBD_DITHER_GLSL } from '../hull/cutaway';
import { crewDoorFade } from '../interior/layout';
import { useShipStage } from '../../stage/ShipStageContext';
import { isMonitorWall } from '../../stage/stageReducer';
import type { ShotState, StageMode } from '../../stage/types';
import { useShipWorld } from '../../stage/WorldContext';
import { crewAnimRate, initAnim, lerpAngle, stepAnim, tokenClip, turnToward, weightsOf, type ActorAnim, type ActorInput } from './actionMachine';
import { anchorPose, rootOffsetY, type AnchorPose } from './anchorPoses';
import { crewBeforeRender, crewMaterial } from './crewMaterial';
import { CREW_RIGS, type CrewRigRef } from './crewRegistry';
import { CREW_RIG, type ClipName } from './crewRig.gen';
import { CrewTag } from './CrewTag';

interface AvatarProps {
  def: CrewDef;
  debug: boolean;
  showTag: boolean;
  uiScale: number;
}

export function Crew({ debug, uiScale, webExperience = false }: { debug: boolean; uiScale: number; webExperience?: boolean }) {
  const { state } = useShipStage();
  const cutaway = state.mode === 'cutaway';
  // Html 名牌只在单视图显示；监控墙改由每路角标的在场名单代替（拾取也随默认相机关闭）
  const single = !isMonitorWall(state);
  const props = (c: CrewDef): AvatarProps => ({ def: c, debug: debug && single, showTag: cutaway && single && !webExperience, uiScale });
  return (
    <group visible={cutaway}>
      <Suspense fallback={CREW.map((c) => <CapsuleAvatar key={c.id} {...props(c)} />)}>
        {CREW.map((c) => (
          <GlbAvatar key={c.id} {...props(c)} />
        ))}
      </Suspense>
    </group>
  );
}

/* ---------------- glb 角色 ---------------- */

type Gltf = { scene: THREE.Group; animations: THREE.AnimationClip[] };

const ALL_CLIPS = Object.keys(CREW_RIG.clips) as ClipName[];
const clipCache = new WeakMap<THREE.AnimationClip[], Map<ClipName, THREE.AnimationClip>>();

/** 片段表（每份 gltf 只处理一次）：talk_gesture 过滤为上半身旋转轨道并转成 additive */
function clipsOf(animations: THREE.AnimationClip[]): Map<ClipName, THREE.AnimationClip> {
  let m = clipCache.get(animations);
  if (m) return m;
  m = new Map();
  for (const name of ALL_CLIPS) {
    const c = animations.find((x) => x.name === name);
    if (!c) throw new Error(`crew.glb 缺少动画片段 ${name}`);
    if (name === 'talk_gesture') {
      const keep = new Set(CREW_RIG.upperBodyBones.map((b) => `${CREW_RIG.boneNode[b]}.quaternion`));
      const add = new THREE.AnimationClip('talk_gesture_additive', c.duration, c.tracks.filter((t) => keep.has(t.name)).map((t) => t.clone()));
      THREE.AnimationUtils.makeClipAdditive(add, 0);
      m.set(name, add);
    } else m.set(name, c);
  }
  clipCache.set(animations, m);
  return m;
}

interface Rig {
  root: THREE.Object3D;
  mesh: THREE.SkinnedMesh;
  mixer: THREE.AnimationMixer;
  actions: Partial<Record<ClipName, THREE.AnimationAction>>;
  ref: CrewRigRef;
}

function bone(root: THREE.Object3D, b: keyof typeof CREW_RIG.boneNode): THREE.Object3D {
  const o = root.getObjectByName(CREW_RIG.boneNode[b]);
  if (!o) throw new Error(`crew.glb 缺少骨骼 ${b}`);
  return o;
}

function buildRig(gltf: Gltf, id: CrewId, clipName: () => string): Rig {
  const root = cloneSkinned(gltf.scene);
  const keep = CREW_RIG.meshName[id];
  let mesh: THREE.SkinnedMesh | null = null;
  const drop: THREE.Object3D[] = [];
  root.traverse((o) => {
    if (!(o as THREE.SkinnedMesh).isSkinnedMesh) return;
    if (o.name === keep) mesh = o as THREE.SkinnedMesh;
    else drop.push(o);
  });
  for (const o of drop) o.removeFromParent();
  if (!mesh) throw new Error(`crew.glb 缺少网格 ${keep}`);
  const m = mesh as THREE.SkinnedMesh;
  m.material = crewMaterial();
  m.frustumCulled = false;
  m.onBeforeRender = crewBeforeRender;

  const clips = clipsOf(gltf.animations);
  const mixer = new THREE.AnimationMixer(root);
  const actions: Rig['actions'] = {};
  for (const name of ALL_CLIPS) {
    if (name.startsWith('token_') && name !== tokenClip(id)) continue;
    const a = mixer.clipAction(clips.get(name)!, root, name === 'talk_gesture' ? THREE.AdditiveAnimationBlendMode : THREE.NormalAnimationBlendMode);
    if (name.startsWith('token_')) {
      // 信物片段的播放时间由状态机给出（action.time），mixer 不推进
      a.setLoop(THREE.LoopOnce, 1);
      a.clampWhenFinished = true;
      a.paused = true;
    }
    a.play();
    a.enabled = false;
    a.setEffectiveWeight(0);
    actions[name] = a;
  }
  const ref: CrewRigRef = { footL: bone(root, 'foot.L'), footR: bone(root, 'foot.R'), hips: bone(root, 'hips'), head: bone(root, 'head'), clip: clipName };
  return { root, mesh: m, mixer, actions, ref };
}

interface Live {
  anim: ActorAnim | null;
  yaw: number;
  speed: number;
  lastX: number;
  lastZ: number;
  /** 最近一次所在锚点的姿态（离开锚点后 rootBlend 淡出期间仍用它） */
  pose: AnchorPose | null;
  /** 距上次 mixer.update 累计的 dt */
  acc: number;
}

function GlbAvatar({ def, debug, showTag, uiScale }: AvatarProps) {
  const gltf = useGLTF(CREW_RIG.url) as unknown as Gltf;
  const { world } = useShipWorld();
  const { state, api, perf } = useShipStage();
  const id = def.id;
  const scale = CREW_RIG.height[id] / CREW_RIG.baseHeight;
  const rig = useMemo(() => buildRig(gltf, id, () => perf.debugClip[id]), [gltf, id, perf]);
  const g = useRef<THREE.Group>(null);
  const live = useRef<Live>({ anim: null, yaw: 0, speed: 0, lastX: 0, lastZ: 0, pose: null, acc: 1 });
  // 降频用的当前画面（单视图 1 路 / 监控墙 3 路）与模式；导播状态变化时组件重渲染刷新
  const view = useRef<{ shots: readonly ShotState[]; mode: StageMode }>({ shots: [state.shot], mode: state.mode });
  view.current = { shots: isMonitorWall(state) ? state.feeds : [state.shot], mode: state.mode };

  useEffect(() => {
    CREW_RIGS.set(id, rig.ref);
    return () => {
      if (CREW_RIGS.get(id) === rig.ref) CREW_RIGS.delete(id);
      rig.mixer.stopAllAction();
      rig.mixer.uncacheRoot(rig.root);
    };
  }, [id, rig]);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    // 信物进度按墙钟走（只防切后台回来的超长帧），淡化 / 转身仍用夹到 0.1 的 dt
    const wallDt = Math.min(rawDt, 1.0);
    const a = world.byId[id];
    const s = live.current;

    // 实测水平速度（平滑）：walk timeScale 用
    const inst = dt > 0 ? Math.hypot(a.pos.x - s.lastX, a.pos.z - s.lastZ) / dt : 0;
    s.lastX = a.pos.x;
    s.lastZ = a.pos.z;
    if (s.anim) s.speed += (inst - s.speed) * (1 - Math.exp(-CREW_ANIM.speedSmooth * dt));
    else s.speed = a.moving ? CREW_BODY.walkSpeed : 0;

    let atAnchor: ActorInput['atAnchor'] = null;
    if (a.state === 'idle') {
      const p = anchorPose(a.room, a.anchor);
      if (Math.hypot(a.pos.x - p.at[0], a.pos.z - p.at[2]) < CREW_ANIM.anchorEps && Math.abs(a.pos.y - p.at[1]) < 0.1) {
        atAnchor = p.kind;
        s.pose = p;
      }
    }
    const input: ActorInput = {
      agentState: a.state, moving: a.moving, speed: s.speed, atAnchor,
      talking: perf.isTalking(id), tokenRequested: perf.hasToken(id), scale,
    };
    if (!s.anim) {
      s.anim = initAnim(input);
      s.yaw = atAnchor && s.pose ? s.pose.yaw : a.heading;
    } else {
      const r = stepAnim(s.anim, input, dt, id, wallDt);
      s.anim = r.s;
      for (const e of r.events) {
        if (e === 'tokenStart') {
          perf.takeToken(id);
          world.holdCrew(id, s.anim.token!.dur);
        } else if (e === 'tokenDropped') perf.takeToken(id);
      }
    }
    const an = s.anim;

    // 朝向：在锚点上 faceAnchorTime 内转向锚点朝向，否则按行走方向；坐 / 卧时再按 rootBlend 贴合
    const anchored = atAnchor !== null && s.pose !== null;
    s.yaw = turnToward(s.yaw, anchored ? s.pose!.yaw : a.heading, dt, anchored ? 4 / CREW_ANIM.faceAnchorTime : CREW_ANIM.turnRate);
    let x = a.pos.x;
    let y = a.pos.y;
    let z = a.pos.z;
    let yaw = s.yaw;
    const rb = an.rootBlend;
    const p = s.pose;
    if (rb > 0 && p && p.surfaceH !== undefined) {
      const oy = rootOffsetY(p.surfaceH, p.lie ? CREW_RIG.bedH : CREW_RIG.seatH, scale);
      x += (p.pos[0] - x) * rb;
      y += (p.pos[1] + oy - y) * rb;
      z += (p.pos[2] - z) * rb;
      yaw = lerpAngle(s.yaw, p.yaw, rb);
    }
    if (g.current) {
      g.current.position.set(x, y, z);
      g.current.rotation.y = yaw;
    }

    perf.debugClip[id] = (an.token ? tokenClip(id) : an.base) + (an.talkW > 0.5 ? '+talk' : '');

    // 蒙皮降频：累计 dt，到 1 / rate 才更新（外观模式 rate = 0）；close 档每帧都更新——
    // 浏览器帧间隔会略短于 1/60 s，按阈值跳帧时着地脚会被根节点带着滑一帧（运行期实测 2.4 cm）
    const rate = crewAnimRate(id, view.current.shots, { room: world.roomOf(a), deck: a.deck }, view.current.mode);
    s.acc = Math.min(s.acc + dt, 1);
    if (rate <= 0 || (rate < CREW_ANIM.lod.close && s.acc < 1 / rate - 1e-4)) return;
    const w = weightsOf(an, id);
    for (const name of ALL_CLIPS) {
      const act = rig.actions[name];
      if (!act) continue;
      const wi = w[name] ?? 0;
      act.enabled = wi > 0;
      act.setEffectiveWeight(wi);
    }
    rig.actions.walk!.timeScale = an.walkRate;
    const tok = rig.actions[tokenClip(id)]!;
    if (an.token) tok.time = Math.min(an.token.t, an.token.dur - 1e-3);
    rig.mixer.update(s.acc);
    s.acc = 0;
    perf.countAnim();
  });

  const headWorld = useCallback((out: THREE.Vector3) => {
    rig.ref.head.getWorldPosition(out);
    return true;
  }, [rig]);

  const onClick = debug
    ? (e: ThreeEvent<MouseEvent>) => {
        e.stopPropagation();
        api.followCharacter(id);
      }
    : undefined;

  return (
    <>
      <group ref={g}>
        <primitive object={rig.root} scale={scale} onClick={onClick} />
      </group>
      {showTag && <CrewTag def={def} uiScale={uiScale} headWorld={headWorld} />}
    </>
  );
}

useGLTF.preload(CREW_RIG.url);

/* ---------------- 加载占位：P3 胶囊小人 ---------------- */

const HALF_H = CREW_BODY.length / 2 + CREW_BODY.radius;

function CapsuleAvatar({ def, debug, showTag, uiScale }: AvatarProps) {
  const { world } = useShipWorld();
  const { api } = useShipStage();
  const g = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const capsule = useRef<THREE.Mesh>(null);
  const visor = useRef<THREE.Mesh>(null);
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
    if (!g.current || !body.current) return;
    g.current.position.set(a.pos.x, a.pos.y, a.pos.z);
    g.current.rotation.y = turnToward(g.current.rotation.y, a.heading, dt, CREW_ANIM.turnRate);
    // 行走摆动
    if (a.moving) phase.current += dt * FX.walkBob.freq;
    const bob = a.moving ? Math.abs(Math.sin(phase.current)) * FX.walkBob.amp : 0;
    body.current.position.y = HALF_H + bob;
  });

  const headWorld = useCallback((out: THREE.Vector3) => {
    if (!g.current) return false;
    out.copy(g.current.position);
    out.y += HALF_H * 2 + 0.35 - CREW_ANIM.tag.headGap;
    return true;
  }, []);

  const onClick = debug
    ? (e: ThreeEvent<MouseEvent>) => {
        e.stopPropagation();
        api.followCharacter(def.id);
      }
    : undefined;

  return (
    <>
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
      </group>
      {showTag && <CrewTag def={def} uiScale={uiScale} headWorld={headWorld} />}
    </>
  );
}
