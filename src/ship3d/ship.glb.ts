/* ship.glb —— 外观件：剖面参数、glb 材质与锚点、尾焰。依赖 base。 */
import { Range, Vec3 } from './ship.base';

/* ---------------- glb 与剖面（§2 §10，FEAT-002 使用） ---------------- */

export const CUTAWAY = {
  /** 裁切盒：被裁掉的区域 = 各平面负侧的交集 */
  shell: { minZ: 4.6, x: [1.0, 45.5] as Range },
  belly: { minZ: 2.0, x: [11.5, 26.5] as Range },
  /** 切口描边带：宽 / 向 −z 的厚度 */
  edge: { width: 0.12, depth: 0.2 },
  /** 外观模式：z 平面推到 30（相当于不裁切）；切到剖面时从 revealFromZ 推进到 shell.minZ */
  exteriorZ: 30,
  revealFromZ: 8,
  /**
   * 剖面模式隐藏的右舷引擎（引擎舱 z ≈ 9.4 → 13.8，在全景近裁面 z = 9 之外，会被横切成空心半壳并挡住船尾舱室）：
   * glb 的 stbd 组（引擎舱 / 挂架 / 进气环 / 余烬 / 喷口自发光 / 右舷航行灯）+ 这些编号的尾焰 + 03 号电火花，
   * 按 FX.cutaway.stbdFade 抖动淡出 / 淡入。左舷 01 / 02 与主喷口不受影响。
   */
  stbdEngines: ['03', '04'] as EngineId[],
};

export type EngineId = '01' | '02' | '03' | '04';

/** glb 件分组：shell / belly = 剖面裁切；none = 不裁切；stbd = 不裁切、剖面模式淡出隐藏（右舷 03 / 04 引擎舱件） */
export type ClipGroup = 'shell' | 'belly' | 'none' | 'stbd';

/**
 * 连通块分组规则：烘焙版 xingbo_web.glb 把静态件合成了 XB_hull / XB_details / XB_engines 三个 mesh，
 * 节点前缀分不开，所以按「位置焊接后的连通块」包围盒再分组。按顺序匹配，全部给出的条件都成立才命中；
 * 都不命中则用该节点的前缀分组。absZGt：块的 max|z| 大于此值；minZGt：块的 min z 大于此值（整块在右舷一侧）；
 * maxYLt：块顶 y 小于此值；x：块的 x 范围落在区间内。
 */
export interface IslandRule {
  group: ClipGroup;
  absZGt?: number;
  minZGt?: number;
  maxYLt?: number;
  x?: Range;
}

export const GLB = {
  url: '/models/xingbo.glb',
  /** 调试面板读取的来源记录（public/models/xingbo.source.json） */
  sourceUrl: '/models/xingbo.source.json',
  /** 起落架动画名（第 0 帧收起，末帧放下） */
  gearClip: 'gear_deploy',
  /** 按顶层节点名前缀分组；未命中的节点归 none（不裁切）。GEAR_* / ANCHOR_* 另行处理（见 glbProcess.classify） */
  groups: {
    shell: [
      'HULL_fuselage', 'HULL_chine', 'HULL_repair_patches', 'CANOPY_', 'GLASS_canopy', 'GLASS_windows', 'WIN_', 'EMI_windows', 'EMI_atrium',
      'EMI_dining', 'EMI_hull_lamps', 'EMI_airlock_lamp', 'EMI_bow_lamps', 'DECAL_name_stbd', 'DECAL_stencils', 'GRB_hull',
      'PAINT_oath_stripe', 'HATCH_port_side', 'RCS_thrusters', 'GEAR_', 'XB_hull', 'XB_details',
    ],
    belly: ['BELLY_', 'EMI_cryo_tanks'],
    /** 右舷 03 / 04 引擎舱件（先于 ANCHOR_ / shell / belly 匹配）：04 号喷口自发光、04 号进气环、03 号余烬；v4 的独立引擎舱节点 */
    stbd: ['EMI_exhaust_lower_stbd', 'ANCHOR_intake_lower_stbd', 'ANCHOR_intake_upper_stbd', 'EMI_ember_damaged', 'ENG_pod_upper_stbd', 'ENG_pod_lower_stbd'],
  },
  /**
   * 烘焙版合并 mesh 的连通块规则（实测 xingbo_web.glb 2026-10-05 / 2026-10-08）：
   * - XB_hull：挂架整流罩（|z| 到 8.3–10.6，对应 v4 的 HULL_pylon_fillets）不裁切；其中右舷的（整块 z > 0）→ stbd，其余是机身 / 边条 → shell；
   * - XB_engines：整块 z > 3 的连通块 = 右舷 03 / 04 引擎舱与挂架（最内侧挂架根部 z 3.45）→ stbd，其余（左舷、主喷口）→ none；
   * - XB_details：腹部火种库装甲与储存罐（块顶 y < −4.0、x 落在 5 → 31）→ belly，其余细节件 → shell。
   * v4 的 ENG_pylons / HULL_pylon_fillets 两舷在同一节点，按同样的 z 规则拆。
   */
  islandRules: {
    XB_hull: [{ group: 'stbd', absZGt: 7.8, minZGt: 0 }, { group: 'none', absZGt: 7.8 }],
    XB_engines: [{ group: 'stbd', minZGt: 3 }],
    XB_details: [{ group: 'belly', maxYLt: -4.0, x: [5, 31] }],
    ENG_pylons: [{ group: 'stbd', minZGt: 3 }],
    HULL_pylon_fillets: [{ group: 'stbd', minZGt: 0 }],
  } as Record<string, IslandRule[]>,
  /** 锚点回退坐标（getObjectByName 读不到时使用；实测自临时 glb） */
  anchors: {
    beacon: [31.3, 9.5, 0] as Vec3,
    exhaust_main: [-3.6, 0.2, 0] as Vec3,
    exhaust_upper_port: [-2.78, 4.2, -11.6] as Vec3,
    exhaust_lower_port: [-2.78, -3, -11.6] as Vec3,
    exhaust_upper_stbd: [-2.78, 3.15, 11.34] as Vec3,
    exhaust_lower_stbd: [-2.78, -3, 11.6] as Vec3,
    navlight_port: [2.55, -3, -14] as Vec3,
    navlight_stbd: [2.55, -3, 14] as Vec3,
    spark_damaged: [6.41, 3.06, 13.66] as Vec3,
  },
  /** 引擎编号 → 锚点后缀；03 号（右舷上）损毁，无尾焰，只有电火花 */
  engineIds: { '01': 'upper_port', '02': 'lower_port', '03': 'upper_stbd', '04': 'lower_stbd' } as Record<EngineId, string>,
  damagedEngine: '03' as EngineId,
  /** 自发光材质名前缀（v4 为 E_*，烘焙版为 EMIT_*） */
  emissivePrefixes: ['E_', 'EMIT_'],
  /**
   * READY.json（2026-10-05）给出的材质名与 v4 不同：规范名（v4）→ glb 内名。
   * 烘焙版的航行灯是两种独立材质（不再与气闸灯 / 船体灯共用 E_NavRed），EMIT_status_red 是新增的小红灯。
   */
  materialAlias: {
    E_Beacon: 'EMIT_beacon',
    E_Intake: 'EMIT_intake',
    E_Window: 'EMIT_windows',
    E_NavRed: 'EMIT_navlight_port',
    E_NavGreen: 'EMIT_navlight_stbd',
    E_Atrium: 'EMIT_atrium',
    E_BowLamp: 'EMIT_bow_lamps',
    E_Dining: 'EMIT_dining',
    E_Cryo: 'EMIT_vault_tanks',
    E_Ember: 'EMIT_ember_damaged',
    E_Exhaust: 'EMIT_exhaust',
    E_ExhaustCore: 'EMIT_exhaust_core',
    E_ExhaustCone: 'EMIT_exhaust_cone',
    E_FinGrille: 'EMIT_fin_grille',
    E_Lamp: 'EMIT_hull_lamps',
  } as Record<string, string>,
};

export interface ThrusterDef {
  id: 'main' | EngineId;
  anchor: keyof typeof GLB.anchors;
  /** 喷流方向（单位向量） */
  axis: Vec3;
  radius: number;
  length: number;
}

/**
 * 尾焰：主喷口 + 01 / 02 / 04（03 损毁）。根部在 ANCHOR_exhaust_* （喷口唇口）。
 * 半径按烘焙版实测喷口：主喷口钟罩半径约 2.1（x −3.5 → −0.9），引擎舱钟罩半径约 1.9，
 * 中心塞锥伸出唇口 0.5–0.7 m，尾焰须盖住塞锥（READY 交接：尾锥在 3/4 角度下像「银锥」）。
 */
export const THRUSTERS: ThrusterDef[] = [
  { id: 'main', anchor: 'exhaust_main', axis: [-1, 0, 0], radius: 1.8, length: 7.4 },
  { id: '01', anchor: 'exhaust_upper_port', axis: [-1, 0, 0], radius: 1.45, length: 6 },
  { id: '02', anchor: 'exhaust_lower_port', axis: [-1, 0, 0], radius: 1.45, length: 6 },
  { id: '04', anchor: 'exhaust_lower_stbd', axis: [-1, 0, 0], radius: 1.45, length: 6 },
];

/**
 * 渲染层：0 = 舱内结构 / 船员；1 = glb 船体；2 = 小道具；
 * 3 = 前脸（z = 4.9，朝剖面镜头一侧）的门框 / 门扇 / 横隔墙端头包边 / 武器库双锁灯；
 * 4 = 舱室镜头的剖切面遮罩（RoomCutMask）；5 = 舱名牌（「B·餐厅」，只在全景 / 楼层显示，P4 §2.4）
 */
