import type {
  AgentDecision,
  Character,
  DanmakuMessage,
  DirectorSnapshot,
  EventCategory,
  Memory,
  OceanSnapshot,
  QueuedEvent,
  Relation,
  Resource,
  Room,
  LegacyRoomId,
  Severity,
  ShipMeta,
  SimEvent,
  Storyline,
  Weather,
  WeatherId,
  WorldState,
} from '@/types';

/* ============================================================
   RED-01 深空探索舰 · Mock 世界数据（2.0 原型壳专用）
   航行第 418 天 · 6 名 AI 船员自主生活

   双轨命名（阶段 C）：
   - 本文件船员 id 为英文 Mock 轨：kai / zhao / mira / sora / juna / elias
   - 主路径 /?page=ship 与 WS 协议用中文拼音 CrewId（zhou_shenxing 等）
   - 两套 ID 不可互换；仅 Live/Monitor/Director/Dev 原型壳消费本 Mock
   - 详见根 README「双轨命名」
   ============================================================ */

export const SHIP_META: ShipMeta = {
  name: 'RED-01',
  code: 'DEEP EXPLORATION VESSEL RED-01',
  origin: 'Earth · Uplift Station',
  destination: 'Kepler Thread · Deep Survey',
  crewCount: 6,
  lyRemaining: 14.2,
  lyTotal: 21.0,
};

export const ROOMS: Room[] = [
  { id: 'bridge',  zh: '舰桥',   en: 'BRIDGE',     camId: 'CAM01' },
  { id: 'habitat', zh: '居住舱', en: 'HABITAT',    camId: 'CAM02' },
  { id: 'mess',    zh: '餐厅',   en: 'MESS HALL',  camId: 'CAM03' },
  { id: 'reactor', zh: '反应堆', en: 'REACTOR',    camId: 'CAM04' },
  { id: 'medbay',  zh: '医疗舱', en: 'MEDICAL BAY', camId: 'CAM05' },
];

export const ROOM_MAP: Record<LegacyRoomId, Room> = Object.fromEntries(ROOMS.map((r) => [r.id, r])) as Record<LegacyRoomId, Room>;

export const ACTIVITIES: Record<LegacyRoomId, string[]> = {
  bridge:  ['Running diagnostics', 'Reviewing course logs', 'Commanding the watch', 'Staring at the starfield'],
  habitat: ['Tending the crops', 'Adjusting grow-lights', 'Loging plant growth', 'Watering the tomato vines'],
  mess:    ['Preparing meals', 'Racking ration crates', 'Wiping the long table', 'Brewing synthetic coffee'],
  reactor: ['Repairing the reactor', 'Calibrating coolant flow', 'Inspecting the core shell', 'Alone with the blue hum'],
  medbay:  ['Updating crew charts', 'Sorting med supplies', 'Studying old scans', 'On quiet watch'],
};

export const WORK_ROOM: Record<string, LegacyRoomId> = {
  kai: 'reactor',
  zhao: 'bridge',
  mira: 'medbay',
  sora: 'habitat',
  juna: 'bridge',
  elias: 'mess',
};

/* ---------- 心理史工具：构造人格成长轨迹 ---------- */

function oceanTrack(day1: [number, number, number, number, number], current: [number, number, number, number, number], waypoints: number[]): OceanSnapshot[] {
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const snaps: OceanSnapshot[] = [{ day: 1, ocean: { O: day1[0], C: day1[1], E: day1[2], A: day1[3], N: day1[4] } }];
  waypoints.forEach((d, i) => {
    const t = (i + 1) / (waypoints.length + 1);
    snaps.push({
      day: d,
      ocean: {
        O: Math.round(lerp(day1[0], current[0], t)),
        C: Math.round(lerp(day1[1], current[1], t)),
        E: Math.round(lerp(day1[2], current[2], t)),
        A: Math.round(lerp(day1[3], current[3], t)),
        N: Math.round(lerp(day1[4], current[4], t)),
      },
    });
  });
  snaps.push({ day: 418, ocean: { O: current[0], C: current[1], E: current[2], A: current[3], N: current[4] } });
  return snaps;
}

export const CHARACTERS: Character[] = [
  {
    id: 'kai', name: 'Kai Thorne', role: 'Chief Engineer', color: '#f0b429',
    room: 'reactor', x: 46, z: 62, activity: 'Repairing the reactor', activityState: 'working',
    stress: 68, emotion: { label: 'Frustrated', valence: -38, energy: 66 },
    ocean: { O: 74, C: 82, E: 44, A: 36, N: 66 },
    oceanHistory: oceanTrack([70, 76, 50, 48, 45], [74, 82, 44, 36, 66], [140, 260, 350, 396]),
    emotionHistory: [10, 6, 2, -6, -10, -18, -24, -20, -28, -34, -30, -38],
    thought: 'I need to prove my reactor theory.',
    hiddenMotivation: 'Gain recognition from Commander Zhao',
    memories: [
      { day: 412, text: 'Commander rejected my proposal.', importance: 3, tags: ['CONFLICT', 'REACTOR'] },
      { day: 409, text: 'She overrode my shutdown request. The core ran hot for six hours.', importance: 3, tags: ['REACTOR_OVERRIDE'] },
      { day: 402, text: 'Coolant patch held. Nobody said thank you.', importance: 2, tags: ['REPAIR'] },
      { day: 388, text: 'Late shift with Mira. She noticed my hands shaking.', importance: 2, tags: ['MIRA'] },
    ],
  },
  {
    id: 'zhao', name: 'Wei Zhao', role: 'Commander', color: '#ff5c4d',
    room: 'bridge', x: 50, z: 40, activity: 'Commanding the watch', activityState: 'observing',
    stress: 54, emotion: { label: 'Tense', valence: -14, energy: 58 },
    ocean: { O: 42, C: 86, E: 50, A: 33, N: 42 },
    oceanHistory: oceanTrack([46, 80, 54, 44, 36], [42, 86, 50, 33, 42], [120, 240, 330, 390]),
    emotionHistory: [12, 10, 8, 4, 2, 0, -2, -4, -8, -10, -12, -14],
    thought: 'Dissent spreads faster than fire in a tin can.',
    hiddenMotivation: 'Keep the mission on schedule — at any cost',
    memories: [
      { day: 412, text: 'Rejected Thorne\u2019s redesign. Too much schedule risk.', importance: 3, tags: ['DECISION'] },
      { day: 409, text: 'Overrode the shutdown. The mission window was closing.', importance: 3, tags: ['REACTOR_OVERRIDE'] },
      { day: 401, text: 'Earth traffic is 14 months behind. We are alone out here.', importance: 2, tags: ['COMMAND'] },
      { day: 366, text: 'Mira asked if I sleep. I lied.', importance: 2, tags: ['MIRA'] },
    ],
  },
  {
    id: 'mira', name: 'Dr. Mira Vale', role: 'Medical Officer', color: '#6ee7d8',
    room: 'medbay', x: 44, z: 55, activity: 'Updating crew charts', activityState: 'working',
    stress: 41, emotion: { label: 'Weary', valence: -8, energy: 30 },
    ocean: { O: 66, C: 78, E: 48, A: 88, N: 70 },
    oceanHistory: oceanTrack([64, 80, 52, 90, 52], [66, 78, 48, 88, 70], [150, 270, 360, 400]),
    emotionHistory: [18, 14, 12, 8, 6, 4, 2, 0, -2, -4, -6, -8],
    thought: 'Everyone\u2019s chart is updated except mine.',
    hiddenMotivation: 'Hide my own burnout',
    memories: [
      { day: 415, text: 'Prescribed sedatives off-record for the Commander.', importance: 3, tags: ['SECRET'] },
      { day: 413, text: 'Kai\u2019s cortisol is spiking again. He won\u2019t slow down.', importance: 2, tags: ['KAI'] },
      { day: 388, text: 'Sat with Kai after the coolant scare. He almost talked.', importance: 2, tags: ['KAI'] },
      { day: 370, text: 'Sora brought flowers to medbay. First bloom since departure.', importance: 1, tags: ['SORA'] },
    ],
  },
  {
    id: 'sora', name: 'Sora Ito', role: 'Habitat Botanist', color: '#a3e635',
    room: 'habitat', x: 52, z: 58, activity: 'Tending the crops', activityState: 'working',
    stress: 22, emotion: { label: 'Hopeful', valence: 42, energy: 52 },
    ocean: { O: 80, C: 70, E: 64, A: 82, N: 38 },
    oceanHistory: oceanTrack([78, 66, 60, 84, 42], [80, 70, 64, 82, 38], [130, 250, 340, 398]),
    emotionHistory: [30, 32, 34, 33, 36, 38, 37, 39, 40, 41, 42, 42],
    thought: 'The tomatoes forgive us. I think.',
    hiddenMotivation: 'Make something Earth-green live again',
    memories: [
      { day: 411, text: 'First flower bloomed since departure. Cried in the storeroom.', importance: 2, tags: ['HABITAT'] },
      { day: 405, text: 'Harvest shared at Movie Night. Elias made it an occasion.', importance: 1, tags: ['ELIAS'] },
      { day: 398, text: 'Reactor alarm killed three saplings. Kai apologized twice.', importance: 2, tags: ['KAI', 'REACTOR'] },
    ],
  },
  {
    id: 'juna', name: 'Juna Park', role: 'Navigator', color: '#7dd3fc',
    room: 'bridge', x: 62, z: 46, activity: 'Reviewing course logs', activityState: 'working',
    stress: 35, emotion: { label: 'Curious', valence: 26, energy: 62 },
    ocean: { O: 72, C: 54, E: 78, A: 58, N: 50 },
    oceanHistory: oceanTrack([70, 52, 74, 60, 46], [72, 54, 78, 58, 50], [145, 265, 355, 397]),
    emotionHistory: [10, 14, 16, 18, 20, 19, 22, 24, 23, 25, 26, 26],
    thought: 'The star charts show a shortcut no one wants to hear.',
    hiddenMotivation: 'Be the first to see what\u2019s out there',
    memories: [
      { day: 417, text: 'Found an unlogged signal echo. Repeated three times.', importance: 3, tags: ['SIGNAL'] },
      { day: 410, text: 'Told Sora about the echo. She didn\u2019t laugh.', importance: 1, tags: ['SORA'] },
      { day: 396, text: 'Course correction saved 0.3 ly. The Commander nodded. Once.', importance: 2, tags: ['BRIDGE'] },
    ],
  },
  {
    id: 'elias', name: 'Elias Ward', role: 'Crew Welfare Officer', color: '#c4b5fd',
    room: 'mess', x: 48, z: 55, activity: 'Preparing meals', activityState: 'working',
    stress: 27, emotion: { label: 'Steady', valence: 18, energy: 44 },
    ocean: { O: 58, C: 66, E: 70, A: 74, N: 34 },
    oceanHistory: oceanTrack([56, 62, 68, 72, 32], [58, 66, 70, 74, 34], [135, 255, 345, 395]),
    emotionHistory: [16, 17, 16, 18, 17, 18, 19, 18, 19, 18, 18, 18],
    thought: 'Morale is a recipe you cook daily.',
    hiddenMotivation: 'Keep this crew a family',
    memories: [
      { day: 410, text: 'Cooked Movie Night rations without authorization. Worth it.', importance: 1, tags: ['MESS'] },
      { day: 412, text: 'Kai and the Commander didn\u2019t come to dinner. The table felt long.', importance: 2, tags: ['CONFLICT'] },
      { day: 383, text: 'Learned everyone\u2019s comfort meal by heart. Even mine.', importance: 2, tags: ['CREW'] },
    ],
  },
];

/* ---------- 多维关系矩阵 ---------- */

export const RELATIONS: Relation[] = [
  { a: 'kai', b: 'zhao',  trust: 32, respect: 55, tension: 78, resentment: 62, memoryBond: 40, unresolved: 'REACTOR_OVERRIDE_DAY409' },
  { a: 'kai', b: 'mira',  trust: 68, respect: 72, tension: 22, resentment: 5,  memoryBond: 74 },
  { a: 'kai', b: 'sora',  trust: 72, respect: 64, tension: 12, resentment: 0,  memoryBond: 66 },
  { a: 'kai', b: 'juna',  trust: 58, respect: 62, tension: 18, resentment: 8,  memoryBond: 48 },
  { a: 'kai', b: 'elias', trust: 70, respect: 60, tension: 15, resentment: 4,  memoryBond: 62 },
  { a: 'zhao', b: 'mira', trust: 60, respect: 66, tension: 30, resentment: 12, memoryBond: 52, unresolved: 'OFF_RECORD_SEDATIVES' },
  { a: 'zhao', b: 'juna', trust: 54, respect: 70, tension: 26, resentment: 10, memoryBond: 44 },
  { a: 'zhao', b: 'sora', trust: 58, respect: 62, tension: 14, resentment: 0,  memoryBond: 38 },
  { a: 'zhao', b: 'elias',trust: 64, respect: 74, tension: 20, resentment: 8,  memoryBond: 58 },
  { a: 'mira', b: 'sora', trust: 76, respect: 80, tension: 6,  resentment: 0,  memoryBond: 70 },
  { a: 'sora', b: 'juna', trust: 80, respect: 70, tension: 8,  resentment: 0,  memoryBond: 78 },
  { a: 'sora', b: 'elias',trust: 82, respect: 78, tension: 4,  resentment: 0,  memoryBond: 84 },
  { a: 'juna', b: 'mira', trust: 66, respect: 74, tension: 10, resentment: 0,  memoryBond: 56 },
  { a: 'juna', b: 'elias',trust: 74, respect: 68, tension: 6,  resentment: 2,  memoryBond: 64 },
];

/* ---------- 世界初始 ---------- */

export const WEATHERS: Record<WeatherId, Weather> = {
  calm:       { id: 'calm',       label: '深空静默',   en: 'DEEP CALM',    intensity: 8,  note: '背景辐射平稳。船壳只有热胀的轻响。' },
  radiation:  { id: 'radiation',  label: '辐射带涨落', en: 'RADIATION',   intensity: 46, note: '辐射抬升，舱外作业暂停，观测窗泛起微光。' },
  dust:       { id: 'dust',       label: '星尘漂流带', en: 'DRIFT DUST',  intensity: 58, note: '船壳磨损率上升，导航规避窗口紧张。' },
  turbulence: { id: 'turbulence', label: '引力乱流',   en: 'TURBULENCE',  intensity: 82, note: '全船货物固定。反应堆输出波动。' },
};

export const RESOURCES: Resource[] = [
  { id: 'oxygen',  label: '氧气',   en: 'OXYGEN',    value: 91, delta: -0.01, unit: '%' },
  { id: 'fuel',    label: '燃料',   en: 'FUEL',      value: 46, delta: -0.04, unit: '%' },
  { id: 'food',    label: '食品',   en: 'FOOD',      value: 63, delta: -0.05, unit: '%' },
  { id: 'water',   label: '淡水',   en: 'WATER',     value: 78, delta: -0.02, unit: '%' },
  { id: 'spare',   label: '备件',   en: 'SPARES',    value: 33, delta: -0.04, unit: '%' },
  { id: 'medical', label: '医疗',   en: 'MEDICAL',   value: 57, delta: -0.02, unit: '%' },
];

/* ---------- 事件池 ---------- */

export interface EventTemplate {
  category: EventCategory;
  severity: Severity;
  title: string;
  desc: string;
  effects?: {
    resource?: Partial<Record<string, number>>;
    hull?: number;
    reactor?: number;
    stress?: Partial<Record<string, number>>;
    relation?: { pair: [string, string]; trust?: number; respect?: number; tension?: number; resentment?: number; memoryBond?: number; unresolved?: string | null }[];
  };
  /** 涉事 Agent 的候选决策（Developer · Agent Decision） */
  decision?: { agentId: string; options: [string, string, ...string[]] };
  dramaDelta?: number;
  danmakuBurst?: string[];
}

export const EVENT_POOL: EventTemplate[] = [
  {
    category: 'system', severity: 4, title: 'REACTOR_FAILURE', desc: '反应堆芯温度突破阈值，主冷却回路失效。引擎舱红色警报。',
    effects: { reactor: -8, stress: { kai: 10, zhao: 6 } },
    decision: { agentId: 'kai', options: ['Repair Alone', 'Request Backup', 'Full Shutdown'] },
    dramaDelta: 14, danmakuBurst: ['REACTOR!', 'Kai be careful!!', 'Not again...', 'CAM04 NOW'],
  },
  { category: 'env', severity: 3, title: 'GRAVITY_TURBULENCE', desc: '引力乱流掠过，全船震颤 12 秒。生态舱掉落三株幼苗。', effects: { hull: -2, stress: { sora: 5, elias: 3 } }, dramaDelta: 7 },
  { category: 'system', severity: 2, title: 'O2_RECYCLER_WEAR', desc: '氧循环器滤芯磨损 71%。列入下一检修窗口。', effects: { resource: { oxygen: -2 } }, dramaDelta: 3 },
  { category: 'social', severity: 3, title: 'MESS_HALL_ARGUMENT', desc: 'Kai 与 Zhao 在餐厅就反应堆改装再次争执，全体在场。', effects: { relation: [{ pair: ['kai', 'zhao'], tension: 8, resentment: 5, trust: -3 }], stress: { kai: 6, zhao: 4 } }, dramaDelta: 9, danmakuBurst: ['oh no', 'not at dinner', 'Team Kai', 'Team Commander?', 'someone stop this'] },
  { category: 'social', severity: 2, title: 'LATE_SHIFT_COFFEE', desc: 'Elias 给夜班的 Kai 留了咖啡和一张字条。Kai 没提，但喝完了。', effects: { relation: [{ pair: ['kai', 'elias'], trust: 4, memoryBond: 5, tension: -4 }] }, dramaDelta: 4, danmakuBurst: ['my heart', 'Elias knows', 'this show has everything'] },
  { category: 'story', severity: 3, title: 'SIGNAL_ECHO_REPEATS', desc: 'Juna 的未记录回波第三次出现，间隔精确相等。她还没有上报。', effects: { stress: { juna: 6 } }, decision: { agentId: 'juna', options: ['Report to Commander', 'Keep Studying Alone', 'Tell Sora Only'] }, dramaDelta: 8, danmakuBurst: ['the signal!!', 'report it Juna', 'what IS that', 'sci-fi horror incoming'] },
  { category: 'story', severity: 4, title: 'AUTHORITY_CHALLENGE', desc: 'Kai 在全员频道公开质疑指挥官的反应堆决策："上一次你否决我，堆芯烧了六个小时。"', effects: { relation: [{ pair: ['kai', 'zhao'], tension: 10, resentment: 6, trust: -5 }], stress: { kai: 8, zhao: 8 } }, dramaDelta: 16, danmakuBurst: ['HE SAID IT', 'day 418 history', 'kai no / kai YES', 'commander\u2019s face rn'] },
  { category: 'social', severity: 2, title: 'MEDBAY_CONFIDENCE', desc: 'Mira 把未入账的镇静剂记录锁进了抽屉，然后照常做了全员晚间巡诊。', effects: { stress: { mira: 5 } }, dramaDelta: 6 },
  { category: 'social', severity: 1, title: 'MOVIE_NIGHT', desc: 'Elias 放映了旧地球电影，Sora 用新收成的番茄做了爆米花替代品。', effects: { relation: [{ pair: ['sora', 'elias'], trust: 3, memoryBond: 4 }] }, dramaDelta: 3, danmakuBurst: ['wholesome episode', 'protect them', 'tomato popcorn lol'] },
  { category: 'system', severity: 3, title: 'HABITAT_POWER_DIP', desc: '居住舱供电骤降，生长灯熄灭 40 分钟。Sora 用备用电池保住了育苗架。', effects: { resource: { food: -2 }, stress: { sora: 6 } }, dramaDelta: 6 },
  { category: 'story', severity: 2, title: 'COURSE_SHORTCUT', desc: 'Juna 悄悄演算了那条"没人想听的捷径"：能省 0.8 光年，但要穿过尘埃带。', effects: { stress: { juna: 4 } }, dramaDelta: 7 },
  { category: 'env', severity: 2, title: 'HULL_MICROMETEORS', desc: '微陨石群掠过 C 区船壳，磨损 +0.4%，未击穿。', effects: { hull: -1 }, dramaDelta: 3 },
];

/* ---------- 事件队列种子（Developer · Event Queue） ---------- */

export const EVENT_QUEUE_SEED: QueuedEvent[] = [
  { id: 'q-1', eventId: 'REACTOR_FAILURE',    trigger: 'Reactor core temp > threshold',        etaTicks: 9,  severity: 4 },
  { id: 'q-2', eventId: 'AUTHORITY_CHALLENGE',trigger: 'Kai stress ≥ 75 AND co-located with Zhao', etaTicks: 26, severity: 4 },
  { id: 'q-3', eventId: 'HABITAT_HARVEST',    trigger: 'Habitat growth cycle completes (Day 420)', etaTicks: 16, severity: 1 },
  { id: 'q-4', eventId: 'SIGNAL_ECHO_REPEATS',trigger: 'Signal echo window reopens',           etaTicks: 34, severity: 3 },
];

/* ---------- 导演侧 ---------- */

export const STORYLINES: Storyline[] = [
  {
    id: 'sl-reactor', title: 'The Reactor Argument', drama: 88, status: 'Escalating',
    summary: '一次被否决的停堆、一份被拒绝的方案。工程师正在逼近指挥权威的边界。',
    characterIds: ['kai', 'zhao'],
    beats: [
      { text: 'Day 409 · Commander overrides the shutdown request', done: true },
      { text: 'Day 412 · Reactor redesign proposal rejected', done: true },
      { text: 'Now · Kai repairs alone, off-shift', done: true },
      { text: '(Predicted) Kai challenges command authority in public', done: false, predicted: true },
      { text: '(Predicted) Reconciliation — or an irreparable split', done: false, predicted: true },
    ],
  },
  {
    id: 'sl-signal', title: 'The Unlogged Echo', drama: 66, status: 'Rising',
    summary: 'Juna 的星图上有一条没人想听的捷径，和一个精确重复的回波。',
    characterIds: ['juna', 'sora'],
    beats: [
      { text: 'Day 417 · Echo found, not logged', done: true },
      { text: 'Day 410 · Told Sora only', done: true },
      { text: '(Predicted) The echo repeats during a full-crew meal', done: false, predicted: true },
    ],
  },
  {
    id: 'sl-offrecord', title: 'Off the Record', drama: 58, status: 'Simmering',
    summary: '医疗官为指挥官开出了不入账的镇静剂。两个人的秘密，两份煎熬。',
    characterIds: ['mira', 'zhao'],
    beats: [
      { text: 'Day 415 · Sedatives prescribed off-record', done: true },
      { text: '(Predicted) Kai notices the Commander\u2019s hands', done: false, predicted: true },
      { text: '(Predicted) The record drawer opens', done: false, predicted: true },
    ],
  },
  {
    id: 'sl-green', title: 'Something Earth-Green', drama: 47, status: 'Warm thread',
    summary: 'Sora 的作物是这艘船上唯一在生长的东西。希望线。',
    characterIds: ['sora', 'elias'],
    beats: [
      { text: 'Day 411 · First bloom since departure', done: true },
      { text: 'Day 420 · Harvest cycle (queued)', done: false, predicted: true },
    ],
  },
  {
    id: 'sl-family', title: 'Movie Night', drama: 41, status: 'Background warmth',
    summary: 'Elias 用晚餐和电影把这个 crew 缝在一起。桌边的空位越来越多。',
    characterIds: ['elias'],
    beats: [
      { text: 'Day 410 · Unauthorized Movie Night rations', done: true },
      { text: '(Predicted) A dinner where everyone shows up', done: false, predicted: true },
    ],
  },
];

export const SHOTS = [
  { id: 'shot-1', camId: 'CAM04', room: 'reactor' as LegacyRoomId, targets: ['kai'], reason: 'High tension between Kai and Commander Zhao — authority challenge likely', score: 92 },
  { id: 'shot-2', camId: 'CAM01', room: 'bridge' as LegacyRoomId, targets: ['zhao', 'juna'], reason: 'Commander under pressure; Juna hiding the echo chart', score: 84 },
  { id: 'shot-3', camId: 'CAM05', room: 'medbay' as LegacyRoomId, targets: ['mira'], reason: 'Solitary integrity — the off-record drawer', score: 71 },
  { id: 'shot-4', camId: 'CAM02', room: 'habitat' as LegacyRoomId, targets: ['sora'], reason: 'Warmth counterpoint — hope line before the storm', score: 62 },
  { id: 'shot-5', camId: 'CAM03', room: 'mess' as LegacyRoomId, targets: ['elias'], reason: 'Crew barometer — where conflicts surface', score: 55 },
];

export const NARRATIVES = [
  { id: 'nar-1', title: 'The Challenge', desc: 'Let Kai\u2019s public challenge land during Movie Night — maximum witnesses, maximum stakes.', risk: 'high' as const, storylineId: 'sl-reactor' },
  { id: 'nar-2', title: 'Quiet Witness', desc: 'Let Mira be the one who notices the Commander\u2019s trembling hands before anyone else.', risk: 'mid' as const, storylineId: 'sl-offrecord' },
  { id: 'nar-3', title: 'The Third Echo', desc: 'Time the next signal echo to a full-crew meal, forcing Juna\u2019s secret into the open.', risk: 'mid' as const, storylineId: 'sl-signal' },
  { id: 'nar-4', title: 'Harvest Table', desc: 'Let the Day-420 harvest feed a dinner where every chair is filled — one last warm frame.', risk: 'low' as const, storylineId: 'sl-green' },
];

export const DIRECTOR_INIT: DirectorSnapshot = {
  focus: {
    characterId: 'kai',
    roomId: 'reactor',
    reason: 'High tension between Kai and Commander Zhao',
    dramaScore: 88,
    recommendedCam: 'CAM04',
    narrativeSummary: 'Engineer may challenge command authority.',
  },
  dramaScore: 72,
  dramaHistory: [52, 55, 54, 58, 61, 60, 63, 66, 65, 68, 70, 69, 71, 72],
  storylines: STORYLINES,
  shots: SHOTS,
  narratives: NARRATIVES,
};

/* ---------- 台词 / 内心独白池（纪录片语气） ---------- */

export const DIALOGUES: Record<string, string[]> = {
  kai: [
    'Coolant line\u2019s holding. Barely.',
    'I told her this would happen.',
    'Hand me the spanner. The big one.',
    'Nobody touches this valve but me.',
    'Twelve hours. Then we\u2019ll know if my math holds.',
  ],
  zhao: [
    'Keep the schedule. That\u2019s the mission.',
    'I don\u2019t need agreement. I need the ship alive.',
    'Log it and move on.',
    'Thorne. My office. Now.',
    'We are 14 light-years from anyone who can help us.',
  ],
  mira: [
    'Sleep. That\u2019s an order and a request.',
    'Your chart says you\u2019re fine. Your hands say otherwise.',
    'I\u2019m fine. Really.',
    'Take the medi-kit. Yes, the last one.',
    'Everyone eats today. Doctor\u2019s note.',
  ],
  sora: [
    'They grew an inch. An actual inch!',
    'Earth used to smell like this, I think.',
    'Don\u2019t apologize. Just— next time, warn me.',
    'The tomatoes forgive us. I think.',
  ],
  juna: [
    'That star shouldn\u2019t be there twice.',
    'Course correction saved point-three. You\u2019re welcome.',
    'It\u2019s probably an echo. Probably.',
    'Can a shortcut be a mistake if nobody takes it?',
  ],
  elias: [
    'Dinner in ten. Everyone.',
    'You missed movie night. I kept your seat.',
    'Morale is a recipe. Today it\u2019s stew.',
    'Sit. Eat. Talk after.',
  ],
};

/** 内心独白池（Inner Thought，气泡低语展示） */
export const THOUGHTS: Record<string, string[]> = {
  kai: [
    'I need to prove my reactor theory.',
    'Commander ignored my warning again.',
    'If this patch holds, they\u2019ll have to listen.',
    'Day 409. Six hours. I still hear the alarm.',
  ],
  zhao: [
    'Dissent spreads faster than fire in a tin can.',
    'I made the right call. I made the right call.',
    'The mission doesn\u2019t have room for maybes.',
    'Thorne doesn\u2019t see the schedule. Only the machine.',
  ],
  mira: [
    'Everyone\u2019s chart is updated except mine.',
    'Who watches the watcher\u2019s pulse?',
    'The drawer. I should burn what\u2019s in the drawer.',
    'Kai is one bad shift from collapse. So am I.',
  ],
  sora: [
    'The tomatoes forgive us. I think.',
    'If one thing lives, the mission means something.',
    'Grow. Please. Just grow.',
  ],
  juna: [
    'The star charts show a shortcut no one wants to hear.',
    'Three echoes. Exactly three. That\u2019s not noise.',
    'Report it — or be the first to see it?',
  ],
  elias: [
    'Morale is a recipe you cook daily.',
    'Two empty chairs tonight. Fix it tomorrow.',
    'A crew that eats together stays together.',
  ],
};

export const AMBIENT_CAPTIONS = [
  'AMBIENT · reactor hum, 40.2 Hz — steady',
  'AMBIENT · habitat irrigation cycle — 03:00 local',
  'AMBIENT · hull tick, thermal expansion, sector C',
  'AMBIENT · mess hall kettle, synthetic coffee',
  'SHIPNET · Observation stream archived — Day 418',
  'SHIPNET · 61,204 watchers connected',
];

/* ---------- 弹幕池 ---------- */

export const DANMAKU_USERS = [
  'starchaser_ko', 'observer_9', 'deepfreight', 'keplerbars', 'void ethnographer',
  'tomservo', 'arc_light', 'signal_03', '0xhalcyon', 'reactorwidow',
  'coldbrew_cassie', 'driftwatch', 'primary_mirror', 'kestral', 'orbital_annie',
];

export const DANMAKU_POOL = [
  'Kai protection squad', 'team Kai', 'team Commander (sorry)', 'not the reactor again',
  'this doc crew is insane', 'day 418 LET HIM COOK', 'Mira please rest',
  'the echo is NOT an echo', 'Sora my beloved', 'Elias for captain honestly',
  'someone check on Mira', 'first time here, who is Kai?', 'THE TABLE HAS AN EMPTY CHAIR',
  'cameraman go to medbay', 'zoom on the drawer', ' Commander\u2019s hands omg',
  'we are watching history', 'Juna report it!!', 'space reality tv is real',
  'Chat behave', 'observers support Kai 80% fr', 'KAI KAI KAI', 'chefs kiss episode',
  'protagonist energy', 'that silence hurt', 'the tomatoes are a metaphor',
  'he repaired it ALONE', 'clip that', 'how is this AI', 'they feel so real',
];

/* ---------- 初始世界快照 ---------- */

let seq = 0;
export const nextId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${(seq++).toString(36)}`;

export function createInitialWorld(): WorldState {
  const initialEvents: SimEvent[] = [
    { id: nextId('ev'), tick: 10244, day: 417, clock: '21:40', category: 'story', severity: 3, title: 'SIGNAL_ECHO_REPEATS', desc: '未记录回波第三次出现，间隔精确相等。' },
    { id: nextId('ev'), tick: 10238, day: 417, clock: '19:02', category: 'social', severity: 3, title: 'MESS_HALL_ARGUMENT', desc: 'Kai 与 Zhao 就反应堆改装再次争执。' },
    { id: nextId('ev'), tick: 10226, day: 416, clock: '14:31', category: 'system', severity: 2, title: 'O2_RECYCLER_WEAR', desc: '氧循环器滤芯磨损 71%。' },
    { id: nextId('ev'), tick: 10215, day: 416, clock: '08:12', category: 'social', severity: 2, title: 'MEDBAY_CONFIDENCE', desc: 'Mira 锁起了未入账的镇静剂记录。' },
    { id: nextId('ev'), tick: 10201, day: 415, clock: '22:47', category: 'story', severity: 2, title: 'COURSE_SHORTCUT', desc: 'Juna 演算了穿过尘埃带的捷径。' },
  ];

  const initialDecisions: AgentDecision[] = [
    {
      id: nextId('dec'), tick: 10238, day: 417, clock: '19:02', eventId: 'MESS_HALL_ARGUMENT',
      agentId: 'kai', chosen: 'Keep arguing', alternatives: ['Walk away', 'Apologize'],
      reasons: [
        { kind: 'personality', text: 'High conscientiousness (C 82) — the design is his responsibility' },
        { kind: 'memory', text: 'Day 409: previous failure experience — override cost six hot hours' },
        { kind: 'relation', text: 'Trust toward Commander at 32 — goodwill bank empty' },
      ],
    },
    {
      id: nextId('dec'), tick: 10244, day: 417, clock: '21:40', eventId: 'SIGNAL_ECHO_REPEATS',
      agentId: 'juna', chosen: 'Keep Studying Alone', alternatives: ['Report to Commander', 'Tell Sora Only'],
      reasons: [
        { kind: 'personality', text: 'High openness (O 72) — discovery over protocol' },
        { kind: 'memory', text: 'Day 396: correction praised with a single nod — recognition hunger' },
      ],
    },
  ];

  return {
    tick: 10245,
    shipDate: 'MISSION DAY 418',
    shipClock: '09:12',
    day: 418,
    meta: SHIP_META,
    ship: { hull: 84, oxygen: 91, fuel: 46, reactor: 71, environment: 76, power: 74 },
    weather: { ...WEATHERS.radiation },
    resources: RESOURCES.map((r) => ({ ...r })),
    characters: CHARACTERS.map((c) => ({
      ...c,
      emotion: { ...c.emotion },
      ocean: { ...c.ocean },
      oceanHistory: c.oceanHistory.map((s) => ({ day: s.day, ocean: { ...s.ocean } })),
      emotionHistory: [...c.emotionHistory],
      memories: c.memories.map((m) => ({ ...m })),
    })),
    relations: RELATIONS.map((r) => ({ ...r })),
    events: initialEvents,
    eventQueue: EVENT_QUEUE_SEED.map((q) => ({ ...q })),
    decisions: initialDecisions,
    viewers: 61204,
    dramaScore: DIRECTOR_INIT.dramaScore,
    dramaHistory: [...DIRECTOR_INIT.dramaHistory],
    camMode: 'auto',
    activeCam: 'CAM04',
    activeRoom: 'reactor',
    focusCharacterId: 'kai',
    influence: { supports: { kai: 1840, zhao: 320, mira: 960, sora: 1180, juna: 520, elias: 890 }, morale: 54, atmosphere: 41, participants: 5710 },
    transcript: [
      { id: nextId('tr'), tick: 10244, clock: '09:03', characterId: 'kai', characterName: 'Kai Thorne', text: 'Coolant line\u2019s holding. Barely.' },
      { id: nextId('tr'), tick: 10245, clock: '09:08', characterId: 'zhao', characterName: 'Wei Zhao', text: 'Keep the schedule. That\u2019s the mission.' },
      { id: nextId('tr'), tick: 10246, clock: '09:11', characterId: 'kai', characterName: 'Kai Thorne', text: 'Commander ignored my warning again.', inner: true },
    ],
  };
}
