import {
  ACTIVITIES,
  AMBIENT_CAPTIONS,
  DANMAKU_POOL,
  DANMAKU_USERS,
  DIALOGUES,
  DIRECTOR_INIT,
  EVENT_POOL,
  EVENT_QUEUE_SEED,
  ROOMS,
  ROOM_MAP,
  SHOTS,
  THOUGHTS,
  WEATHERS,
  WORK_ROOM,
  createInitialWorld,
  nextId,
} from '@/data/mock';
import type { EventTemplate } from '@/data/mock';
import type {
  ActivityState,
  AgentDecision,
  Character,
  DanmakuMessage,
  DecisionFactor,
  Emotion,
  QueuedEvent,
  Relation,
  LegacyRoomId,
  SimEvent,
  TranscriptEntry,
  WorldState,
} from '@/types';

type RelationEffect = NonNullable<NonNullable<EventTemplate['effects']>>['relation'] extends (infer E)[] | undefined ? E : never;

/* ============================================================
   RED SHIP AI LIVE 2.0 · 客户端模拟引擎
   1 tick ≈ 船内 10 分钟（默认真实 1.6s）
   AI Director 自动运镜 · 观察者集体影响力 · Agent 决策日志
   ============================================================ */

const rnd = (min: number, max: number) => min + Math.random() * (max - min);
const pick = <T>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];
const clamp = (v: number, min = 0, max = 100) => Math.max(min, Math.min(max, v));
const chance = (p: number) => Math.random() < p;

const PARAMS = {
  dangerousThreshold: 70,
  highRisk: 85,
  stressDecay: 1.2,
  stressWorkInc: { kai: 4.2, default: 2.4 },
  directorSwitchEvery: 5,
  autoDirectorChance: 0.55,
};

/* ---------- 英文情绪标签（纪录片字幕） ---------- */

export function emotionLabel(valence: number, energy: number, stress: number): string {
  if (stress >= PARAMS.dangerousThreshold) return 'High Stress';
  const v = valence;
  const e = energy;
  if (v > 25 && e > 62) return 'Elated';
  if (v > 15) return e > 55 ? 'Hopeful' : 'Calm';
  if (v > -15) return e > 58 ? 'Alert' : e < 30 ? 'Weary' : 'Steady';
  if (e > 58) return 'Frustrated';
  if (e < 28) return 'Weary';
  return 'Anxious';
}

function driftEmotion(c: Character): Emotion {
  const targetValence = clamp(28 - c.stress * 0.8, -80, 60);
  const valence = clamp(c.emotion.valence + (targetValence - c.emotion.valence) * 0.3 + rnd(-6, 6), -95, 80);
  const energy = clamp(c.emotion.energy + rnd(-8, 8) + (c.ocean.E - 50) * 0.05, 8, 96);
  return {
    label: emotionLabel(valence, energy, c.stress),
    valence: Math.round(valence),
    energy: Math.round(energy),
  };
}

function advanceClock(state: WorldState): void {
  const [h, m] = state.shipClock.split(':').map(Number);
  let total = h * 60 + m + 10;
  if (total >= 24 * 60) {
    total -= 24 * 60;
    state.day += 1;
    state.shipDate = `MISSION DAY ${state.day}`;
  }
  state.shipClock = `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

function isNight(state: WorldState): boolean {
  const h = Number(state.shipClock.split(':')[0]);
  return h >= 22 || h < 6;
}

/* ---------- 角色行为 ---------- */

function updateCharacters(state: WorldState): void {
  const night = isNight(state);
  const nightRooms: LegacyRoomId[] = ['habitat', 'habitat', 'mess', 'reactor'];

  for (const c of state.characters) {
    let moving = false;
    if (chance(night ? 0.12 : 0.18)) {
      const target: LegacyRoomId = night
        ? (chance(0.7) ? pick(nightRooms) : WORK_ROOM[c.id])
        : chance(0.75) ? WORK_ROOM[c.id] : pick(ROOMS.map((r) => r.id));
      if (target !== c.room) {
        c.room = target;
        c.x = 20 + Math.random() * 60;
        c.z = 30 + Math.random() * 50;
        c.activity = pick(ACTIVITIES[target]);
        moving = true;
      }
    }
    if (chance(0.3) && !moving) c.activity = pick(ACTIVITIES[c.room]);
    // 走动时在房间内小幅移动
    if (moving) {
      c.x = clamp(c.x + rnd(-8, 8), 12, 88);
      c.z = clamp(c.z + rnd(-6, 6), 22, 86);
    }
    // 行为状态机：Walking → Working / Observing
    if (moving) c.activityState = 'walking';
    else if (c.activityState === 'walking') c.activityState = chance(0.8) ? 'working' : 'observing';
    else if (chance(0.12)) c.activityState = pick(['working', 'observing', 'observing'] as ActivityState[]);

    // 压力：工作增压（工程师更高）+ 衰减 + 夜间恢复
    const workInc = PARAMS.stressWorkInc[c.id as keyof typeof PARAMS.stressWorkInc] ?? PARAMS.stressWorkInc.default;
    const relief = night && c.room === 'habitat' ? 2.2 : 0;
    c.stress = Math.round(clamp(c.stress + workInc * 0.5 - PARAMS.stressDecay - relief + rnd(-2, 2) + c.ocean.N * 0.015, 0, 100));
    c.emotion = driftEmotion(c);
    c.emotionHistory = [...c.emotionHistory, c.emotion.valence].slice(-60);
  }
}

/* ---------- 台词 / 内心独白 ---------- */

function runDialogue(state: WorldState): void {
  if (!chance(0.44)) return;
  const here = state.characters.filter((c) => c.room === state.activeRoom);
  const pool = here.length && chance(0.65) ? here : state.characters;
  // 台词按外向性加权；内心独白按神经质加权
  const inner = chance(0.42);
  const weights = pool.map((c) => (inner ? 10 + c.ocean.N * 0.6 : 20 + c.ocean.E));
  let r = Math.random() * weights.reduce((s, w) => s + w, 0);
  let speaker = pool[0];
  for (let i = 0; i < pool.length; i++) {
    r -= weights[i];
    if (r <= 0) { speaker = pool[i]; break; }
  }
  const lines = inner ? THOUGHTS[speaker.id] : DIALOGUES[speaker.id];
  if (!lines?.length) return;
  const text = pick(lines);
  speaker.speaking = { text, inner, duration: inner ? 5200 : 5600, at: Date.now() };
  if (!inner) speaker.activityState = 'talking';
  const entry: TranscriptEntry = {
    id: nextId('tr'),
    tick: state.tick,
    clock: state.shipClock,
    characterId: speaker.id,
    characterName: speaker.name,
    text,
    inner,
  };
  state.transcript = [entry, ...state.transcript].slice(0, 40);
}

/* ---------- 世界演化 ---------- */

function updateWorld(state: WorldState): void {
  for (const r of state.resources) {
    let d = r.delta;
    if (state.weather.id === 'turbulence') d *= 1.6;
    r.value = Math.round(clamp(r.value + d, 3, 100) * 10) / 10;
  }
  state.ship.reactor = Math.round(clamp(state.ship.reactor + rnd(-0.8, 0.5), 30, 100));
  state.ship.hull = Math.round(clamp(state.ship.hull + rnd(-0.15, 0.05), 40, 100));
  state.ship.oxygen = Math.round(clamp(state.ship.oxygen + rnd(-0.2, 0.1), 60, 100));
  state.ship.environment = Math.round(clamp(state.ship.environment + rnd(-0.3, 0.25), 40, 100));
  state.ship.power = Math.round(clamp(state.ship.power + rnd(-0.4, 0.4), 45, 100));
  if (chance(0.06)) {
    const next = pick(['calm', 'radiation', 'dust', 'turbulence'] as const);
    state.weather = { ...WEATHERS[next], intensity: Math.round(clamp(WEATHERS[next].intensity + rnd(-12, 12), 5, 98)) };
  } else {
    state.weather.intensity = Math.round(clamp(state.weather.intensity + rnd(-6, 6), 5, 99));
  }
  state.viewers = Math.round(clamp(state.viewers + rnd(-400, 460) + (state.dramaScore - 50) * 4, 8000, 220000));
}

/* ---------- 多维关系应用 ---------- */

function applyRelationEffect(state: WorldState, pair: [string, string], e: RelationEffect): void {
  const rel = state.relations.find((r) => (r.a === pair[0] && r.b === pair[1]) || (r.a === pair[1] && r.b === pair[0]));
  if (!rel) return;
  rel.trust = Math.round(clamp(rel.trust + (e.trust ?? 0)));
  rel.respect = Math.round(clamp(rel.respect + (e.respect ?? 0)));
  rel.tension = Math.round(clamp(rel.tension + (e.tension ?? 0)));
  rel.resentment = Math.round(clamp(rel.resentment + (e.resentment ?? 0)));
  rel.memoryBond = Math.round(clamp(rel.memoryBond + (e.memoryBond ?? 0)));
  if (e.unresolved === null) rel.unresolved = undefined;
  else if (e.unresolved) rel.unresolved = e.unresolved;
}

function remember(state: WorldState, charId: string, text: string, importance: 1 | 2 | 3, tags: string[]): void {
  const c = state.characters.find((x) => x.id === charId);
  if (!c) return;
  c.memories = [{ day: state.day, text, importance, tags }, ...c.memories].slice(0, 14);
}

/* ---------- Agent 决策（Developer · Agent Decision） ---------- */

function agentDecide(state: WorldState, agentId: string, eventId: string, options: string[]): AgentDecision {
  const c = state.characters.find((x) => x.id === agentId)!;
  const reasons: DecisionFactor[] = [];
  // 性格因子：最高维度决定理由
  const dims: [keyof typeof c.ocean, string][] = [
    ['C', 'High conscientiousness'], ['O', 'High openness'], ['N', 'High neuroticism'],
    ['A', 'Low agreeableness — resists deference'], ['E', 'Extravert — prefers people'],
  ];
  const sorted = [...Object.entries(c.ocean)].sort((a, b) => b[1] - a[1]);
  const topDim = sorted[0][0];
  const dimText = dims.find(([k]) => k === topDim)?.[1] ?? `OCEAN ${topDim} ${sorted[0][1]}`;
  reasons.push({ kind: 'personality', text: `${dimText} (${topDim} ${sorted[0][1]})` });
  // 记忆因子
  const heavy = c.memories.find((m) => m.importance >= 3) ?? c.memories[0];
  if (heavy) reasons.push({ kind: 'memory', text: `Day ${heavy.day}: ${heavy.text.replace(/\.$/, '')} — previous experience bias` });
  // 关系因子：与当前聚焦对象的信任
  const focus = state.characters.find((x) => x.id === state.focusCharacterId && x.id !== c.id);
  if (focus) {
    const rel = state.relations.find((r) => (r.a === c.id && r.b === focus.id) || (r.a === focus.id && r.b === c.id));
    if (rel) reasons.push({ kind: 'relation', text: `Trust toward ${focus.name.split(' ')[0]} at ${rel.trust} — ${rel.trust < 45 ? 'goodwill strained' : 'goodwill available'}` });
  }
  if (c.stress >= 60) reasons.push({ kind: 'emotion', text: `Stress ${c.stress} — tunnel-vision risk` });
  // 选择：尽责高→首个选项（尽责/独立），宜人高→协作项，神经质高→保守项
  let idx = 0;
  if (options.length > 1) {
    if (c.ocean.A > 60) idx = options.findIndex((o) => /backup|report|together|tell/i.test(o)) >= 0 ? options.findIndex((o) => /backup|report|together|tell/i.test(o)) : 1;
    else if (c.ocean.N > 60) idx = options.length - 1;
    else idx = 0;
    if (idx < 0) idx = 0;
  }
  const decision: AgentDecision = {
    id: nextId('dec'),
    tick: state.tick,
    day: state.day,
    clock: state.shipClock,
    eventId,
    agentId,
    chosen: options[idx] ?? options[0],
    alternatives: options.filter((_, i) => i !== idx),
    reasons,
  };
  state.decisions = [decision, ...state.decisions].slice(0, 40);
  // 决策影响台词
  c.speaking = { text: `${decision.chosen}.`, inner: false, duration: 4200, at: Date.now() };
  return decision;
}

/* ---------- 事件 ---------- */

function fireEvent(state: WorldState, forcedTemplate?: EventTemplate): { event: SimEvent; burst: string[] } | null {
  const tpl = forcedTemplate ?? (chance(0.10 + (state.dramaScore > 72 ? 0.06 : 0)) ? pick(EVENT_POOL) : null);
  if (!tpl) return null;
  const ev: SimEvent = {
    id: nextId('ev'),
    tick: state.tick,
    day: state.day,
    clock: state.shipClock,
    category: tpl.category,
    severity: tpl.severity,
    title: tpl.title,
    desc: tpl.desc,
  };
  const fx = tpl.effects ?? {};
  if (fx.hull) state.ship.hull = Math.round(clamp(state.ship.hull + fx.hull, 40, 100));
  if (fx.reactor) state.ship.reactor = Math.round(clamp(state.ship.reactor + fx.reactor, 30, 100));
  if (fx.resource) {
    for (const [id, v] of Object.entries(fx.resource)) {
      const r = state.resources.find((x) => x.id === id);
      if (r && v) r.value = Math.round(clamp(r.value + v, 3, 100) * 10) / 10;
    }
  }
  if (fx.stress) {
    for (const [id, v] of Object.entries(fx.stress)) {
      const c = state.characters.find((x) => x.id === id);
      if (c && v) c.stress = Math.round(clamp(c.stress + v, 0, 100));
    }
  }
  if (fx.relation) fx.relation.forEach((e) => applyRelationEffect(state, e.pair, e));
  if (tpl.dramaDelta) state.dramaScore = Math.round(clamp(state.dramaScore + tpl.dramaDelta, 5, 98));
  // 当事人记忆 + Agent 决策
  if (fx.stress) {
    for (const [id, v] of Object.entries(fx.stress)) {
      if (v && v > 0) remember(state, id, `[${tpl.title}] ${tpl.desc}`, tpl.severity >= 3 ? 3 : 2, [tpl.category, tpl.title]);
    }
  }
  if (tpl.decision) agentDecide(state, tpl.decision.agentId, tpl.title, tpl.decision.options);
  state.events = [ev, ...state.events].slice(0, 60);
  return { event: ev, burst: tpl.danmakuBurst ?? [] };
}

/* ---------- 事件队列 ---------- */

function updateEventQueue(state: WorldState, outcome: { danmaku: DanmakuMessage[] }): void {
  const remaining: QueuedEvent[] = [];
  for (const q of state.eventQueue) {
    const eta = q.etaTicks - 1;
    if (eta <= 0) {
      const tpl = EVENT_POOL.find((e) => e.title === q.eventId);
      if (tpl) {
        const fired = fireEvent(state, tpl);
        if (fired?.burst.length) outcome.danmaku.push(...fired.burst.map((text) => makeDanmaku({ text })));
      } else {
        fireEvent(state);
      }
      // 重新播种一条新队列事件
      const seed = pick(EVENT_QUEUE_SEED);
      remaining.push({ ...seed, id: nextId('q'), etaTicks: 20 + Math.floor(Math.random() * 40) });
    } else {
      remaining.push({ ...q, etaTicks: eta });
    }
  }
  state.eventQueue = remaining;
}

/* ---------- AI 导演：自动运镜 + 聚焦 ---------- */

function autoDirector(state: WorldState): void {
  if (state.camMode !== 'auto') return;
  if (state.tick % PARAMS.directorSwitchEvery !== 0 || !chance(PARAMS.autoDirectorChance)) return;
  const ranked = [...SHOTS].sort((a, b) => b.score - a.score);
  // 有小概率跳过最优机位（避免死板）
  const shot = chance(0.25) && ranked[1] ? ranked[1] : ranked[0];
  const present = state.characters.filter((c) => c.room === shot.room);
  const inFrame = present.find((c) => shot.targets.includes(c.id)) ?? present[0];
  const target = inFrame ?? state.characters.find((c) => c.id === shot.targets[0]);
  if (!target) return;
  // 目标不在推荐机位房间时，镜头跟随目标实际位置
  const finalRoom: LegacyRoomId = inFrame ? shot.room : target.room;
  state.activeCam = inFrame ? shot.camId : ROOM_MAP[finalRoom].camId;
  state.activeRoom = finalRoom;
  state.focusCharacterId = target.id;
  const relHot = state.relations
    .filter((r) => r.a === target.id || r.b === target.id)
    .sort((a, b) => b.tension - a.tension)[0];
  const other = relHot ? state.characters.find((c) => c.id === (relHot.a === target.id ? relHot.b : relHot.a)) : undefined;
  DIRECTOR_INIT.focus = {
    characterId: target.id,
    roomId: shot.room,
    reason: relHot && relHot.tension > 50
      ? `High tension between ${target.name.split(' ')[0]} and ${other?.name ?? 'crew'}`
      : shot.reason,
    dramaScore: state.dramaScore,
    recommendedCam: shot.camId,
    narrativeSummary: DIRECTOR_INIT.storylines[0]?.beats.find((b) => b.predicted)?.text.replace(/^\(Predicted\)\s*/, '') ?? 'Watching.',
  };
}

/* ---------- 观察者集体影响力 ---------- */

function updateInfluence(state: WorldState, outcome: { danmaku: DanmakuMessage[] }): void {
  const inf = state.influence;
  // 机器人观众投票（偏向聚焦角色）
  if (chance(0.5)) {
    const ids = state.characters.map((c) => c.id);
    const key = chance(0.5) ? state.focusCharacterId : pick(ids);
    inf.supports[key] = (inf.supports[key] ?? 0) + 1 + Math.floor(Math.random() * 3);
    inf.participants += 1;
    if (chance(0.3)) outcome.danmaku.push(makeDanmaku({ text: pick(['we stand with Kai', 'support the Commander', 'Mira deserves rest', 'Sora nation rise', 'protect them all']) }));
  }
  // 士气：受支持集中度与戏剧度影响
  const total = Object.values(inf.supports).reduce((s, n) => s + n, 0) || 1;
  const topPct = Math.max(...Object.values(inf.supports)) / total;
  const avgTension = state.relations.reduce((s, r) => s + r.tension, 0) / state.relations.length;
  const moraleTarget = 38 + topPct * 30 + (100 - avgTension) * 0.2;
  const atmoTarget = 52 + (state.dramaScore - 55) * -0.6 + topPct * 10;
  inf.morale = Math.round(clamp(inf.morale + (moraleTarget - inf.morale) * 0.1));
  inf.atmosphere = Math.round(clamp(inf.atmosphere + (atmoTarget - inf.atmosphere) * 0.08));
  // 效果：最高支持者获得微小减压（集体支持的温暖）
  const topId = Object.entries(inf.supports).sort((a, b) => b[1] - a[1])[0]?.[0];
  const topChar = state.characters.find((c) => c.id === topId);
  if (topChar && topPct > 0.4) topChar.stress = Math.round(clamp(topChar.stress - 0.5, 0, 100));
}

export function influencePct(inf: { supports: Record<string, number> }, id: string): number {
  const total = Object.values(inf.supports).reduce((s, n) => s + n, 0) || 1;
  return Math.round(((inf.supports[id] ?? 0) / total) * 100);
}

/* ---------- Drama Score ---------- */

function updateDrama(state: WorldState): void {
  const kai = state.characters.find((c) => c.id === 'kai')!;
  const hotRel = [...state.relations].sort((a, b) => (b.tension + b.resentment) - (a.tension + a.resentment))[0];
  const target = 28
    + clamp(kai.stress - 35, 0, 60) * 0.4
    + ((hotRel?.tension ?? 40) + (hotRel?.resentment ?? 20)) * 0.18
    + (state.weather.id === 'turbulence' ? 8 : 0);
  state.dramaScore = Math.round(clamp(state.dramaScore + (target - state.dramaScore) * 0.12 + rnd(-2, 3), 5, 98));
  state.dramaHistory = [...state.dramaHistory, state.dramaScore].slice(-60);
  // 剧情线戏剧度跟随
  const slReact = DIRECTOR_INIT.storylines.find((s) => s.id === 'sl-reactor');
  if (slReact) slReact.drama = Math.round(clamp(45 + ((hotRel?.tension ?? 60) + (hotRel?.resentment ?? 40)) * 0.32, 10, 99));
}

/* ---------- 弹幕 ---------- */

export function makeDanmaku(overrides?: Partial<DanmakuMessage>): DanmakuMessage {
  return {
    id: nextId('dm'),
    user: pick(DANMAKU_USERS),
    text: pick(DANMAKU_POOL),
    at: Date.now(),
    ...overrides,
  };
}

/* ---------- 主 tick ---------- */

export interface TickOutcome {
  state: WorldState;
  event?: SimEvent;
  danmaku: DanmakuMessage[];
}

export function stepTick(prev: WorldState): TickOutcome {
  const state: WorldState = {
    ...prev,
    ship: { ...prev.ship },
    weather: { ...prev.weather },
    resources: prev.resources.map((r) => ({ ...r })),
    characters: prev.characters.map((c) => ({
      ...c,
      emotion: { ...c.emotion },
      ocean: { ...c.ocean },
      oceanHistory: c.oceanHistory.map((s) => ({ day: s.day, ocean: { ...s.ocean } })),
      emotionHistory: [...c.emotionHistory],
      memories: [...c.memories],
    })),
    relations: prev.relations.map((r) => ({ ...r })),
    events: [...prev.events],
    eventQueue: prev.eventQueue.map((q) => ({ ...q })),
    decisions: [...prev.decisions],
    transcript: [...prev.transcript],
    dramaHistory: [...prev.dramaHistory],
    influence: { ...prev.influence, supports: { ...prev.influence.supports } },
  };

  state.tick += 1;
  advanceClock(state);
  updateCharacters(state);
  updateWorld(state);
  runDialogue(state);

  const danmaku: DanmakuMessage[] = [];
  updateEventQueue(state, { danmaku });
  const fired = fireEvent(state);
  autoDirector(state);
  updateInfluence(state, { danmaku });
  updateDrama(state);

  if (chance(0.62)) danmaku.push(makeDanmaku());
  if (state.dramaScore > 78 && chance(0.6)) danmaku.push(makeDanmaku());
  if (fired?.burst.length) danmaku.push(...fired.burst.map((text) => makeDanmaku({ text })));

  return { state, event: fired?.event, danmaku };
}

/** 观众支持投票（Live 页 Influence 面板） */
export function castSupport(state: WorldState, charId: string): void {
  state.influence.supports[charId] = (state.influence.supports[charId] ?? 0) + 1;
  state.influence.participants += 1;
}

/** 开发者模式：手动触发一次高戏剧事件 */
export function forceEvent(state: WorldState): TickOutcome {
  const outcome = stepTick(state);
  if (!outcome.event) {
    const pool = EVENT_POOL.filter((e) => e.severity >= 3);
    const tpl = pick(pool);
    const ev: SimEvent = {
      id: nextId('ev'), tick: state.tick, day: state.day, clock: state.shipClock,
      category: tpl.category, severity: tpl.severity, title: tpl.title, desc: tpl.desc,
    };
    outcome.state.events = [ev, ...outcome.state.events].slice(0, 60);
    outcome.event = ev;
  }
  return outcome;
}

/* ---------- 导演快照 ---------- */

export function deriveDirector(state: WorldState) {
  const focusChar = state.characters.find((c) => c.id === state.focusCharacterId);
  const shot = SHOTS.find((s) => s.camId === state.activeCam);
  return {
    focus: {
      ...DIRECTOR_INIT.focus,
      characterId: state.focusCharacterId,
      roomId: state.activeRoom,
      dramaScore: state.dramaScore,
      recommendedCam: state.activeCam,
      reason: DIRECTOR_INIT.focus.characterId === state.focusCharacterId
        ? DIRECTOR_INIT.focus.reason
        : shot?.reason ?? DIRECTOR_INIT.focus.reason,
    },
    focusName: focusChar?.name ?? '—',
    dramaScore: state.dramaScore,
    dramaHistory: state.dramaHistory,
    storylines: DIRECTOR_INIT.storylines,
    shots: SHOTS,
    narratives: DIRECTOR_INIT.narratives,
  };
}

export function randomAmbient(): string {
  return pick(AMBIENT_CAPTIONS);
}

/** 关系综合评价：positive / conflict / unresolved（关系图着色） */
export function relationTone(r: Relation): 'positive' | 'conflict' | 'unresolved' {
  if (r.unresolved) return 'unresolved';
  const negative = (r.tension + r.resentment) / 2;
  const positive = (r.trust + r.respect + r.memoryBond) / 3;
  return negative >= 45 || r.resentment >= 55 ? 'conflict' : positive >= 55 ? 'positive' : 'conflict';
}

export { createInitialWorld };
