/* ============================================================
   《红船·星泊》船员骨架与动画元数据（public/models/crew.glb）
   由 art/characters/build_crew.py 生成，勿手改；重新生成：
   blender -b --factory-startup -P art/characters/build_crew.py -- --install
   glb sha256 6eb2372518a6abc505c4868674183eb3bdc822849bed75286090a90405c7054b · Blender 5.2.2 LTS
   坐标：glTF / three，+Y 上，角色面向 +Z，身高基准 baseHeight（前端按 height / baseHeight 等比缩放）。
   骨骼名是 Blender 原名（带 .L/.R）；three 的 GLTFLoader 会去掉 '.'，节点 / 轨道名见 boneNode。
   ============================================================ */

export const CREW_RIG = {
  url: '/models/crew.glb',
  baseHeight: 1.75,
  meshName: {
    zhou_shenxing: 'crew_zhou_shenxing',
    lin_zhiwan: 'crew_lin_zhiwan',
    su_yan: 'crew_su_yan',
    a_li: 'crew_a_li',
    chen_mo: 'crew_chen_mo',
    lu_ye: 'crew_lu_ye',
  },
  height: {
    zhou_shenxing: 1.74,
    lin_zhiwan: 1.63,
    su_yan: 1.68,
    a_li: 1.6,
    chen_mo: 1.76,
    lu_ye: 1.85,
  },
  armband: {
    zhou_shenxing: '#F0B429',
    lin_zhiwan: '#5EEAD4',
    su_yan: '#A78BFA',
    a_li: '#A3E635',
    chen_mo: '#94A3B8',
    lu_ye: '#7DD3FC',
  },
  tris: {
    zhou_shenxing: 3084,
    lin_zhiwan: 3596,
    su_yan: 3590,
    a_li: 3288,
    chen_mo: 3438,
    lu_ye: 3116,
  },
  clips: {
    idle: { duration: 4, loop: true },
    walk: { duration: 1, loop: true },
    sit_idle: { duration: 4, loop: true },
    console_operate: { duration: 3, loop: true },
    sleep: { duration: 6, loop: true },
    talk_gesture: { duration: 3, loop: true },
    elevator_idle: { duration: 4, loop: true },
    token_zhou_shenxing: { duration: 4.5, loop: false },
    token_lin_zhiwan: { duration: 4, loop: false },
    token_su_yan: { duration: 4, loop: false },
    token_a_li: { duration: 4.5, loop: false },
    token_chen_mo: { duration: 5, loop: false },
    token_lu_ye: { duration: 4, loop: false },
  },
  walk: { speed: 1.4, cycleDist: 1.4 },
  seatH: 0.45,
  bedH: 0.56,
  consoleH: 0.95,
  upperBodyBones: ['chest', 'neck', 'head', 'shoulder.L', 'upper_arm.L', 'forearm.L', 'hand.L', 'shoulder.R', 'upper_arm.R', 'forearm.R', 'hand.R'],
  propBones: ['prop.R', 'prop.L', 'holster'],
  tokenSwap: { start: 0.15, end: 0.85 },
  tokenHeld: {
    zhou_shenxing: true,
    lin_zhiwan: false,
    su_yan: true,
    a_li: true,
    chen_mo: true,
    lu_ye: false,
  },
  pose: {
    sitHips: [0, 0.5734, -0.06],
    sleep: {
      headZ: 0.925,
      footZ: -0.908,
      headTop: [0, 0.7267, 0.9021],
    },
    consolePalm: {
      L: [0.16, 0.972, 0.42],
      R: [-0.16, 0.972, 0.42],
    },
  },
  boneNode: {
    root: 'root',
    hips: 'hips',
    spine: 'spine',
    chest: 'chest',
    neck: 'neck',
    head: 'head',
    'shoulder.L': 'shoulderL',
    'upper_arm.L': 'upper_armL',
    'forearm.L': 'forearmL',
    'hand.L': 'handL',
    'prop.L': 'propL',
    'thigh.L': 'thighL',
    'shin.L': 'shinL',
    'foot.L': 'footL',
    'toe.L': 'toeL',
    'shoulder.R': 'shoulderR',
    'upper_arm.R': 'upper_armR',
    'forearm.R': 'forearmR',
    'hand.R': 'handR',
    'prop.R': 'propR',
    'thigh.R': 'thighR',
    'shin.R': 'shinR',
    'foot.R': 'footR',
    'toe.R': 'toeR',
    holster: 'holster',
  },
} as const;

export type ClipName = keyof typeof CREW_RIG.clips;
export type CrewRigBone = keyof typeof CREW_RIG.boneNode;
