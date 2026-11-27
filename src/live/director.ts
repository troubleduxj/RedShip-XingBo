/* ============================================================
   自动导播（plan §6.3，纯函数）：directorStep(input, now) → {single, feeds, highlightSlot, badge, mode, mem}
   优先级：手动覆盖 > 事件预告 > 投票中 / 缓冲（舰桥 B-11 + highlightSlot 1）> 结果 > 台词 > 空闲轮换。
   每个镜头（单视图与墙的每一路分别计）至少保持 DIRECTOR.minHoldMs；手动覆盖立即生效。墙 3 路互不重复。
   导播记忆（mem）由调用方保存并在下一步传回；调用方在步进前把舞台实际机位写回 mem（syncActual）。
   ============================================================ */
import { ROOMS, type CrewId, type RoomId, type ViewDeck } from '@/ship3d/ship.config';
import { CUTAWAY_SHOT, deckShotState, followShotState, roomShotState } from '@/ship3d/stage/stageReducer';
import type { FeedSlot, Feeds, ShotState } from '@/ship3d/stage/types';
import { DIRECTOR } from './live.config';
import type { EventStage } from './liveStore';
import type { DirectorBody } from './protocol';
import type { StageConnState } from './stageClient';

export type DirectorMode = 'manual' | 'preview' | 'voting' | 'result' | 'dialogue' | 'idle';
export type CrewRooms = Partial<Record<CrewId, RoomId | 'elevator' | null>>;

export interface ManualHold {
  shot: ShotState;
  /** 墙上放在哪一路 */
  slot: FeedSlot;
  until: number;
}

export interface DirectorMemory {
  single: ShotState;
  singleAt: number;
  feeds: Feeds;
  feedsAt: [number, number, number];
  manual: ManualHold | null;
  idleIndex: number;
  idleAt: number;
  /** 进入空闲 / 前进一格时的有人舱排序（本格内不变，船员走动不致每 4 s 换舱；空 = 当时无人在舱，按实时算） */
  idleOcc?: RoomId[];
  lastMode: DirectorMode | null;
}

export interface DirectorInput {
  mem: DirectorMemory;
  /** Observer view follows event actors until they reach the event room. */
  approachActors?: boolean;
  /** 当前事件阶段（无事件为 null） */
  stage: EventStage | null;
  eventRoom: RoomId | null;
  actors: CrewId[];
  /** 正在说话的船员（无台词为 null） */
  speaker: CrewId | null;
  /** 前端世界快照里各船员所在舱 */
  crewRooms: CrewRooms;
}

export interface DirectorOutput {
  single: ShotState;
  feeds: Feeds;
  highlightSlot: FeedSlot | null;
  badge: boolean;
  mode: DirectorMode;
  mem: DirectorMemory;
}

const SLOTS: FeedSlot[] = [0, 1, 2];
const VIEW: ViewDeck[] = ['A', 'B', 'C'];

/** 舰桥 B-11 空船长席 */
export const BRIDGE_SHOT = roomShotState('bridge', 0);

/** 自动导播开关（D13）：live / reconnecting 默认开，local / connecting 关；?director=1 强制开 */
export function directorEnabled(connection: StageConnState, forced: boolean): boolean {
  return forced || connection === 'live' || connection === 'reconnecting';
}

export function initialDirectorMemory(single: ShotState, feeds: Feeds, now: number): DirectorMemory {
  return { single, singleAt: now - DIRECTOR.minHoldMs, feeds: [...feeds] as Feeds, feedsAt: [now - DIRECTOR.minHoldMs, now - DIRECTOR.minHoldMs, now - DIRECTOR.minHoldMs], manual: null, idleIndex: 0, idleAt: now, lastMode: null };
}

/** 舞台实际机位与记忆不一致（外部切换）时以实际为准，并从此刻重新计保持时间 */
export function syncActual(mem: DirectorMemory, single: ShotState, feeds: Feeds, now: number): DirectorMemory {
  let m = mem;
  if (single.id !== m.single.id) m = { ...m, single, singleAt: now };
  if (SLOTS.some((i) => feeds[i].id !== m.feeds[i].id)) {
    const f = [...m.feeds] as Feeds;
    const at = [...m.feedsAt] as [number, number, number];
    for (const i of SLOTS) {
      if (feeds[i].id !== f[i].id) {
        f[i] = feeds[i];
        at[i] = now;
      }
    }
    m = { ...m, feeds: f, feedsAt: at };
  }
  return m;
}

export function setManual(mem: DirectorMemory, shot: ShotState, now: number, holdMs: number = DIRECTOR.manualHoldMs, slot: FeedSlot = 0): DirectorMemory {
  return { ...mem, manual: { shot, slot, until: now + (holdMs > 0 ? holdMs : DIRECTOR.manualHoldMs) } };
}

export function clearManual(mem: DirectorMemory): DirectorMemory {
  return mem.manual ? { ...mem, manual: null } : mem;
}

/** 后端 / 调试面板 director 指令 → 机位（cmd auto 返回 null） */
export function shotFromDirector(d: DirectorBody): ShotState | null {
  switch (d.cmd) {
    case 'auto':
      return null;
    case 'focus_room':
      return d.room ? roomShotState(d.room as RoomId, d.cam_index ?? 0) : null;
    case 'follow':
      return d.crew ? followShotState(d.crew as CrewId) : null;
    case 'deck':
      return d.deck && (VIEW as string[]).includes(d.deck) ? deckShotState(d.deck as ViewDeck) : d.deck === 'V' ? roomShotState('vault', 0) : null;
    case 'cutaway':
      return CUTAWAY_SHOT;
  }
}

/** 机位 → director 指令（「同步到后端」用；外观机位没有对应指令） */
export function shotToDirector(s: ShotState): DirectorBody | null {
  switch (s.kind) {
    case 'room':
      return { cmd: 'focus_room', room: s.room!, cam_index: s.camIndex ?? 0 };
    case 'follow':
      return { cmd: 'follow', crew: s.crew! };
    case 'deck':
      return { cmd: 'deck', deck: s.deck as 'A' | 'B' | 'C' };
    case 'cutaway':
      return { cmd: 'cutaway' };
    default:
      return null;
  }
}

function isRoom(r: RoomId | 'elevator' | null | undefined): r is RoomId {
  return !!r && r !== 'elevator';
}

/** 船员所在舱 cams[0]；在廊道 / 电梯就跟随 */
function crewShot(c: CrewId, rooms: CrewRooms): ShotState {
  const r = rooms[c];
  return isRoom(r) ? roomShotState(r, 0) : followShotState(c);
}

/** 有人舱：按人数降序，舱 id 字母序打破平局 */
export function occupiedRooms(rooms: CrewRooms): RoomId[] {
  const n = new Map<RoomId, number>();
  for (const r of Object.values(rooms)) if (isRoom(r)) n.set(r, (n.get(r) ?? 0) + 1);
  return [...n.keys()].sort((a, b) => n.get(b)! - n.get(a)! || (a < b ? -1 : a > b ? 1 : 0));
}

/** 某舱的替补机位：cams[1]、所在楼层镜头 */
function altShots(room: RoomId | null): ShotState[] {
  if (!room) return [];
  const out: ShotState[] = [];
  if (ROOMS[room].cams.length > 1) out.push(roomShotState(room, 1));
  const deck = ROOMS[room].deck;
  if ((VIEW as string[]).includes(deck)) out.push(deckShotState(deck as ViewDeck));
  return out;
}

const GENERIC: ShotState[] = [CUTAWAY_SHOT, deckShotState('A'), deckShotState('B'), deckShotState('C'), roomShotState('mess', 0), roomShotState('hydro', 0), BRIDGE_SHOT, roomShotState('gym', 0)];

/** 按 order 依次保留，重复的那一路换成 fillers 里第一个未用的机位 */
function dedupe(feeds: ShotState[], order: FeedSlot[], fillers: ShotState[]): Feeds {
  const out = [...feeds] as Feeds;
  const used = new Set<string>();
  for (const i of order) {
    if (used.has(out[i].id)) out[i] = [...fillers, ...GENERIC].find((f) => !used.has(f.id))!;
    used.add(out[i].id);
  }
  return out;
}

function firstActorShot(room: RoomId, actors: CrewId[], rooms: CrewRooms): ShotState | null {
  const a = actors[0];
  if (!a) return null;
  const r = rooms[a];
  if (isRoom(r) && r === room) return null;
  return crewShot(a, rooms);
}

function firstUnarrivedActor(room: RoomId, actors: CrewId[], rooms: CrewRooms): CrewId | null {
  return actors.find((actor) => {
    const currentRoom = rooms[actor];
    return !isRoom(currentRoom) || currentRoom !== room;
  }) ?? null;
}

interface Want {
  mode: DirectorMode;
  single: ShotState;
  feeds: Feeds;
  /** 墙去重的保留顺序 */
  order: FeedSlot[];
  fillers: ShotState[];
}

function eventMode(stage: EventStage | null): DirectorMode | null {
  if (stage === 'preview') return 'preview';
  if (stage === 'voting' || stage === 'buffer' || stage === 'resolving') return 'voting';
  if (stage === 'result') return 'result';
  return null;
}

function want(input: DirectorInput, mem: DirectorMemory, now: number): Want {
  const { stage, eventRoom, actors, speaker, crewRooms } = input;
  if (mem.manual && now < mem.manual.until) {
    const f = [...mem.feeds] as Feeds;
    f[mem.manual.slot] = mem.manual.shot;
    return { mode: 'manual', single: mem.manual.shot, feeds: f, order: [mem.manual.slot, ...SLOTS.filter((i) => i !== mem.manual!.slot)], fillers: [] };
  }
  const em = eventRoom ? eventMode(stage) : null;
  if (em && eventRoom) {
    const room0 = roomShotState(eventRoom, 0);
    const alts = altShots(eventRoom);
    const actorShot = firstActorShot(eventRoom, actors, crewRooms);
    const approachingActor = firstUnarrivedActor(eventRoom, actors, crewRooms);
    const actor = actorShot ?? alts[0] ?? CUTAWAY_SHOT;
    if (em === 'result' && speaker) {
      const spoken = crewShot(speaker, crewRooms);
      return { mode: em, single: spoken, feeds: [spoken, room0, actor], order: [0, 1, 2], fillers: alts };
    }
    if (input.approachActors && (em === 'preview' || em === 'result') && approachingActor) {
      const follow = followShotState(approachingActor);
      return { mode: em, single: follow, feeds: [follow, room0, BRIDGE_SHOT], order: [0, 1, 2], fillers: alts };
    }
    if (em === 'voting') return { mode: em, single: BRIDGE_SHOT, feeds: [room0, BRIDGE_SHOT, actor], order: [1, 0, 2], fillers: alts };
    return { mode: em, single: room0, feeds: [room0, actor, BRIDGE_SHOT], order: [0, 2, 1], fillers: alts };
  }
  if (speaker) {
    const sp = crewShot(speaker, crewRooms);
    return { mode: 'dialogue', single: sp, feeds: [sp, mem.feeds[1], mem.feeds[2]], order: [0, 1, 2], fillers: [] };
  }
  // 空闲轮换
  const occ = mem.idleOcc?.length ? mem.idleOcc : occupiedRooms(crewRooms);
  const k = mem.idleIndex;
  const occShot = (j: number) => (occ.length ? roomShotState(occ[(j + 3 * Math.floor(k / 7)) % occ.length], 0) : CUTAWAY_SHOT);
  const seq = [CUTAWAY_SHOT, deckShotState('A'), occShot(0), deckShotState('B'), occShot(1), deckShotState('C'), occShot(2)];
  const lead = [CUTAWAY_SHOT, deckShotState('A'), deckShotState('B'), deckShotState('C')][k % 4];
  const defaults = [roomShotState('mess', 0), BRIDGE_SHOT, roomShotState('hydro', 0)];
  const f1 = occ.length ? roomShotState(occ[k % occ.length], 0) : defaults[0];
  const f2 = occ.length > 1 ? roomShotState(occ[(k + 1) % occ.length], 0) : defaults[2];
  return { mode: 'idle', single: seq[k % 7], feeds: [lead, f1, f2], order: [0, 1, 2], fillers: defaults };
}

export function directorStep(input: DirectorInput, now: number): DirectorOutput {
  let mem = input.mem;
  if (mem.manual && now >= mem.manual.until) mem = { ...mem, manual: null };
  // 空闲轮换指针：刚进入空闲从当前格开始计时，此后每 idleStepMs 前进一格
  const em = input.eventRoom ? eventMode(input.stage) : null;
  const idleNow = !mem.manual && !em && !input.speaker;
  if (idleNow) {
    if (mem.lastMode !== 'idle') mem = { ...mem, idleAt: now, idleOcc: occupiedRooms(input.crewRooms) };
    else if (now - mem.idleAt >= DIRECTOR.idleStepMs) mem = { ...mem, idleIndex: mem.idleIndex + 1, idleAt: now, idleOcc: occupiedRooms(input.crewRooms) };
  }
  const w = want(input, mem, now);
  const force = w.mode === 'manual';
  const wf = dedupe(w.feeds, w.order, w.fillers);

  // 单视图：最短保持
  let single = mem.single;
  let singleAt = mem.singleAt;
  if (w.single.id !== single.id && (force || now - singleAt >= DIRECTOR.minHoldMs)) {
    single = w.single;
    singleAt = now;
  }
  // 墙：每一路分别保持；换上的那一路与保持中的某路重复时改用替补
  const feeds = [...mem.feeds] as Feeds;
  const feedsAt = [...mem.feedsAt] as [number, number, number];
  const changed: FeedSlot[] = [];
  for (const i of SLOTS) {
    if (wf[i].id !== feeds[i].id && (force || now - feedsAt[i] >= DIRECTOR.minHoldMs)) {
      feeds[i] = wf[i];
      feedsAt[i] = now;
      changed.push(i);
    }
  }
  const kept = SLOTS.filter((i) => !changed.includes(i));
  const fixed = dedupe(feeds, [...kept, ...w.order.filter((i) => changed.includes(i))], [...w.fillers, ...wf]);
  for (const i of SLOTS) {
    if (fixed[i].id !== feeds[i].id) {
      feeds[i] = fixed[i];
      feedsAt[i] = now;
    }
  }

  const voting = em === 'voting';
  const hi = voting ? feeds.findIndex((f) => f.id === BRIDGE_SHOT.id) : -1;
  return {
    single,
    feeds,
    highlightSlot: hi >= 0 ? (hi as FeedSlot) : null,
    badge: voting,
    mode: w.mode,
    mem: { ...mem, single, singleAt, feeds, feedsAt, lastMode: w.mode },
  };
}
