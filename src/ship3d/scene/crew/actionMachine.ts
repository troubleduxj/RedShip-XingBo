/* ============================================================
   船员动作状态机（P4 FEAT-003，p4-plan §4.2；纯 TS，不 import three）
   输入：CrewAgent 状态 / 是否移动 / 实测速度 / 所在锚点类型 / 交谈 / 信物请求；输出：各动画片段权重。
   - 基础层（idle / walk / sit_idle / console_operate / sleep / elevator_idle）权重和恒为 1：切换时记下当时的混合
     （from），在 fadeDur 内线性移到新的 base，中途再切换从当前混合继续，不跳变。
   - 信物（token_<crewId>，LoopOnce）：只在 idle / console_operate / elevator_idle 时开始，权重以 tokenIn 淡入到 1，
     基础层按 (1 − tokenW) 缩放；播完以 tokenOut 淡回当时的基础动作；中途变成 walk 时以 toWalk 淡出。
     walk / sit / sleep 时请求挂起，最多 tokenMaxWait s，超时丢弃。
   - 交谈（talk_gesture，上半身 additive）：talkW 线性趋近 talking ? 1 : 0；sleep 与信物期间目标 0。
   - 锚点贴合 rootBlend：sit / sleep 时趋 1，其余趋 0（速率 = 当前淡化时长）。
   - 降频 crewAnimRate：外观 0；本舱舱室镜头 / 跟随本人 60；全景 / 本层楼层 20；其余 5（Hz）。
   ============================================================ */
import { CREW_ANIM } from '../../crew.config';
import type { AnchorKind, CrewId, DeckId, RoomId } from '../../ship.config';
import type { AgentState } from '../../sim/crewAgent';
import type { ShotState, StageMode } from '../../stage/types';
import { CREW_RIG, type ClipName } from './crewRig.gen';

export type BaseClip = 'idle' | 'walk' | 'sit_idle' | 'console_operate' | 'sleep' | 'elevator_idle';
export const BASE_CLIPS: BaseClip[] = ['idle', 'walk', 'sit_idle', 'console_operate', 'sleep', 'elevator_idle'];

export interface ActorInput {
  agentState: AgentState;
  moving: boolean;
  /** 本帧实际位移 / dt（m/s，平滑后） */
  speed: number;
  /** idle 且离锚点 < anchorEps 时为锚点类型 */
  atAnchor: AnchorKind | null;
  talking: boolean;
  /** perf 队列里有未处理的信物请求 */
  tokenRequested: boolean;
  /** 身高 / baseHeight */
  scale: number;
}

export interface ActorAnim {
  base: BaseClip;
  prev: BaseClip | null;
  /** 当前基础层切换已进行的时间 s（≤ fadeDur） */
  fade: number;
  fadeDur: number;
  /** 切换开始时的基础层混合（权重和 = 1） */
  from: Record<BaseClip, number>;
  token: { t: number; dur: number } | null;
  /** 挂起中的信物请求已等待的时间 s */
  tokenWait: number | null;
  tokenW: number;
  /** tokenW 当前的淡入 / 淡出时长 */
  tokenFadeDur: number;
  talkW: number;
  rootBlend: number;
  walkRate: number;
}

export type AnimEvent = 'tokenStart' | 'tokenEnd' | 'tokenDropped';

/** 可以开始信物动作的基础动作 */
const TOKEN_OK = new Set<BaseClip>(['idle', 'console_operate', 'elevator_idle']);

function oneHot(c: BaseClip): Record<BaseClip, number> {
  const w = {} as Record<BaseClip, number>;
  for (const b of BASE_CLIPS) w[b] = b === c ? 1 : 0;
  return w;
}

/** 状态映射（p4-plan §4.2 表） */
export function baseFor(i: Pick<ActorInput, 'agentState' | 'moving' | 'atAnchor'>): BaseClip {
  switch (i.agentState) {
    case 'walking':
      return i.moving ? 'walk' : 'idle';
    case 'boarding':
    case 'exiting':
      return i.moving ? 'walk' : 'elevator_idle';
    case 'waitingElevator':
    case 'riding':
      return 'elevator_idle';
    case 'idle':
      switch (i.atAnchor) {
        case 'seat':
          return 'sit_idle';
        case 'console':
          return 'console_operate';
        case 'bed':
          return 'sleep';
        default:
          return 'idle';
      }
  }
}

/** 基础动作切换的淡化时长：离开睡姿 > 进入睡姿 > 坐下 > 起步 > 缺省 */
export function fadeDurFor(from: BaseClip, to: BaseClip): number {
  const f = CREW_ANIM.fade;
  if (from === 'sleep') return f.fromSleep;
  if (to === 'sleep') return f.toSleep;
  if (to === 'sit_idle') return f.toSit;
  if (to === 'walk') return f.toWalk;
  return f.default;
}

function rootTarget(b: BaseClip): number {
  return b === 'sit_idle' || b === 'sleep' ? 1 : 0;
}

/** 初始状态：直接处于输入对应的基础动作（开场不淡化、已贴合锚点） */
export function initAnim(i: ActorInput): ActorAnim {
  const base = baseFor(i);
  return {
    base, prev: null, fade: 0, fadeDur: 0, from: oneHot(base),
    token: null, tokenWait: null, tokenW: 0, tokenFadeDur: CREW_ANIM.fade.tokenIn,
    talkW: 0, rootBlend: rootTarget(base), walkRate: base === 'walk' ? walkTimeScale(i.speed, i.scale) : 1,
  };
}

/** 基础层权重（和 = 1）：from 线性移到 base */
export function baseWeights(s: Pick<ActorAnim, 'base' | 'fade' | 'fadeDur' | 'from'>): Record<BaseClip, number> {
  const k = s.fadeDur > 0 ? Math.min(1, s.fade / s.fadeDur) : 1;
  const w = {} as Record<BaseClip, number>;
  for (const b of BASE_CLIPS) w[b] = s.from[b] * (1 - k) + (b === s.base ? k : 0);
  return w;
}

/** 线性趋近 */
function approach(v: number, target: number, dt: number, dur: number): number {
  if (dur <= 0) return target;
  const step = dt / dur;
  return v < target ? Math.min(target, v + step) : Math.max(target, v - step);
}

export function tokenClip(crewId: CrewId): ClipName {
  return `token_${crewId}`;
}

/**
 * dt：夹过的帧间隔（淡化、交谈、锚点贴合用）；wallDt：墙钟帧间隔（缺省 = dt），信物进度按它累加——
 * 低帧率时 dt 被夹到 0.1，信物不能因此被拉长（P5 R4）。
 */
export function stepAnim(s: ActorAnim, i: ActorInput, dt: number, crewId: CrewId, wallDt: number = dt): { s: ActorAnim; events: AnimEvent[] } {
  const events: AnimEvent[] = [];
  const f = CREW_ANIM.fade;
  const n: ActorAnim = { ...s, fade: Math.min(s.fade + dt, s.fadeDur) };

  // 基础层切换：从当前混合继续
  const target = baseFor(i);
  if (target !== n.base) {
    n.from = baseWeights(n);
    n.prev = n.base;
    n.base = target;
    n.fade = 0;
    n.fadeDur = fadeDurFor(n.prev, target);
  }

  // 信物：播放 / 结束 / walk 打断
  if (n.token) {
    if (n.base === 'walk') {
      n.token = null;
      n.tokenFadeDur = f.toWalk;
      events.push('tokenEnd');
    } else {
      const t = n.token.t + wallDt;
      if (t >= n.token.dur) {
        n.token = null;
        n.tokenFadeDur = f.tokenOut;
        events.push('tokenEnd');
      } else n.token = { t, dur: n.token.dur };
    }
  }
  // 请求：可播时开始，否则挂起计时，超时丢弃（信物播放中的新请求等它播完）
  if (i.tokenRequested) {
    if (!n.token && TOKEN_OK.has(n.base)) {
      n.token = { t: 0, dur: CREW_RIG.clips[tokenClip(crewId)].duration };
      n.tokenWait = null;
      n.tokenFadeDur = f.tokenIn;
      events.push('tokenStart');
    } else if (!n.token) {
      n.tokenWait = (n.tokenWait ?? 0) + dt;
      if (n.tokenWait >= CREW_ANIM.tokenMaxWait) {
        n.tokenWait = null;
        events.push('tokenDropped');
      }
    }
  } else n.tokenWait = null;
  n.tokenW = approach(n.tokenW, n.token ? 1 : 0, dt, n.tokenFadeDur);

  // 交谈叠加：睡眠 / 信物期间目标 0
  n.talkW = approach(n.talkW, i.talking && n.base !== 'sleep' && !n.token ? 1 : 0, dt, f.talk);
  // 锚点贴合
  n.rootBlend = approach(n.rootBlend, rootTarget(n.base), dt, n.fadeDur || f.default);
  if (n.base === 'walk') n.walkRate = walkTimeScale(i.speed, i.scale);
  return { s: n, events };
}

/** 各片段权重：基础层 × (1 − tokenW) + token；talk_gesture 为 additive 权重（不计入和） */
export function weightsOf(s: ActorAnim, crewId: CrewId): Partial<Record<ClipName, number>> {
  const out: Partial<Record<ClipName, number>> = {};
  const bw = baseWeights(s);
  const k = 1 - s.tokenW;
  for (const b of BASE_CLIPS) if (bw[b] * k > 0) out[b] = bw[b] * k;
  if (s.tokenW > 0) out[tokenClip(crewId)] = s.tokenW;
  if (s.talkW > 0) out.talk_gesture = s.talkW;
  return out;
}

/** walk 片段播放倍率：脚步位移 = 移动速度（walk.speed 是 1.75 m 基准的原地步速） */
export function walkTimeScale(speed: number, scale: number): number {
  return speed / (CREW_RIG.walk.speed * scale);
}

/** 角度差折到 (−π, π] */
export function wrapAngle(a: number): number {
  const w = Math.atan2(Math.sin(a), Math.cos(a));
  return w <= -Math.PI ? Math.PI : w;
}

/** 按最短角差指数趋近（rate 1/s），结果折到 (−π, π] */
export function turnToward(cur: number, target: number, dt: number, rate: number): number {
  const d = wrapAngle(target - cur);
  return wrapAngle(cur + d * (1 - Math.exp(-rate * dt)));
}

/** 角度插值（最短路径） */
export function lerpAngle(a: number, b: number, t: number): number {
  return wrapAngle(a + wrapAngle(b - a) * t);
}

/**
 * 蒙皮更新频率 Hz（0 = 暂停）：shots 为当前所有画面（单视图 1 路、监控墙 3 路），取最大值。
 * snap：船员所在舱室（电梯里 'elevator'，廊道 null）与甲板。
 */
export function crewAnimRate(crew: CrewId, shots: readonly ShotState[], snap: { room: RoomId | 'elevator' | null; deck: DeckId }, mode: StageMode): number {
  if (mode === 'exterior') return 0;
  const { close, wide, far } = CREW_ANIM.lod;
  let r = far;
  for (const s of shots) {
    if ((s.kind === 'room' && s.room === snap.room) || (s.kind === 'follow' && s.crew === crew)) return close;
    if (s.kind === 'cutaway' || (s.kind === 'deck' && s.deck === snap.deck)) r = Math.max(r, wide);
  }
  return r;
}
