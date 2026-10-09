/* ============================================================
   《红船·星泊》3D 舞台 · 动效参数（P2 → P3：删除竖塔散热翼，新增剖面 / glb / 监控墙）
   所有常驻动效 / 后期参数的唯一来源。本文件不 import 任何模块，
   避免与 ship.config 循环引用；颜色在组件里取 PALETTE。
   bloom 与 core 亮度为 FEAT-003（B5）降曝后的数值。
   ============================================================ */

export const FX = {
  /** 誓约灯 / 誓约信标呼吸；haloScale 光晕缩放区间，coneLength / coneOpacity 柔光锥 */
  oathLight: { period: 3, min: 1.2, max: 6, haloScale: [1.6, 2.6] as [number, number], coneLength: 6, coneOpacity: 0.22, coneRadius: 0.55 },
  /**
   * 尾焰：脉动频率、长度抖动、基准长度、不透明度、噪声流速 / 尺度、激波环数量与间距（按 长度 / baseLength 缩放）；
   * coreRadius / coreLength 焰芯相对外焰的比例；outerGain / coreGain 亮度；throat 喉部炽热盘（内外半径比例、亮度）；inset 尾焰根部缩进喷口唇口内的距离 m
   */
  thruster: {
    freq: 7.5, lengthJitter: 0.12, baseLength: 7, opacity: 0.75, flowSpeed: 2.2, noiseScale: 3.0, machCount: 4, machSpacing: 1.3,
    coreRadius: 0.5, coreLength: 0.6, outerGain: 0.6, coreGain: 0.55, throat: { inner: 0.15, outer: 0.9, gain: 1 }, inset: 0.35,
  },
  /** 预留：散热翼 / 尾焰亮度系数（写入 uPower） */
  engine: { power: 1 },
  /** 聚变核心：约束环转速、等离子体亮度呼吸区间 / 频率、环向能量流速（P1 亮度为 3.5 / 6.5，B5 降曝） */
  core: { ringSpeed: [0.35, -0.55, 0.8] as [number, number, number], glowMin: 1.2, glowMax: 2.2, glowFreq: 1.3, flowSpeed: 0.6, churn: [0.4, 0.7] as [number, number] },
  /** 多层视差星空 */
  stars: [
    { radius: 160, depth: 60, count: 2200, factor: 3, speed: 0.004 },
    { radius: 260, depth: 80, count: 1400, factor: 5, speed: 0.0022 },
    { radius: 380, depth: 100, count: 700, factor: 8, speed: 0.001 },
  ],
  /** 星云球 */
  nebula: { radius: 600, intensity: 0.35, drift: 0.002 },
  /** 航行灯：舷灯闪烁周期 / 占空比，顶底频闪周期；offLevel 熄灭时的残余亮度比例，haloSize 光晕直径 m */
  navLights: { period: 1.4, duty: 0.18, strobePeriod: 2.2, intensity: 4, offLevel: 0.08, haloSize: 1.4 },
  /** 全息星图：自转 / 扫描速度、数据点闪烁角频率 */
  holo: { spin: 0.25, scanSpeed: 0.8, twinkle: 3.1 },
  /** 垂直农场：补光呼吸、水雾粒子；mistSway 为水雾横摆（x / z 角频率、幅度 m） */
  hydro: {
    growPeriod: 8, growMin: 1.4, growMax: 2.6, mistCount: 160, mistRise: 0.25,
    mistSway: { freqX: 0.6, freqZ: 0.45, amp: 0.18 },
  },
  /** 导航室「薪」环与「眼」呼吸：I = base + amp·sin(t·freq)；eyeSpin 为虹膜条纹转速 */
  xin: { base: 2.2, amp: 0.6, freq: 1.6, eyeSpin: 0.6 },
  /** 医疗舱心电监护屏：扫描头每秒扫过的屏宽比例 */
  medMonitor: { sweep: 0.22 },
  /** 指针仪表：摆幅 rad、摆速 = swingFreq + swingFreqVar·hash(k)、高频抖动幅度 / 角频率 */
  gauge: { swingAmp: 0.22, swingFreq: 0.8, swingFreqVar: 1.4, jitterAmp: 0.04, jitterFreq: 9.0 },
  /** 终端屏（CRT）：基准亮度、闪烁幅度 / 频率、扫描线数、滚动速度 */
  screen: { base: 1.6, amp: 0.18, freq: 23, scanlines: 220, scrollSpeed: 0.12 },
  /** 井道楼层指示灯 */
  elevatorIndicator: { blinkPeriod: 0.8 },
  /** 分舱门：开门半径、开合速率 */
  doors: { openRadius: 1.6, speed: 4 },
  /** 监控滤镜（扫描线 / 噪点 / 故障） */
  monitor: {
    enabled: true,
    scanlineDensity: 1.6,
    scanlineOpacity: 0.06,
    noiseOpacity: 0.035,
    glitch: { delay: [7, 16] as [number, number], duration: [0.04, 0.09] as [number, number], strength: [0.008, 0.02] as [number, number] },
  },
  bloom: { intensity: 0.95, threshold: 0.78, smoothing: 0.25, radius: 0.65 },
  vignette: { offset: 0.28, darkness: 0.72 },
  /** 行走上下摆动 */
  walkBob: { amp: 0.05, freq: 8 },
  /* ---------- P3 新增 ---------- */
  /**
   * 剖面：切面推进时长 s、被切开船壳背面（内壁）压暗系数、切口描边誓约红自发光；
   * stbdFade：右舷 03 / 04 引擎舱件（CUTAWAY.stbdEngines）在外观 ↔ 剖面切换时的抖动淡出 / 淡入时长 s
   */
  cutaway: {
    revealTime: 1.2, innerShade: 0.22, edgeColor: '#C8102E', edgeIntensity: 2.2, stbdFade: 0.5,
    /**
     * 舱室镜头剖切面遮罩（RoomCutMask，与切口描边同材质语言）：贴边一条 band（画面高度比例）宽的亮钢条，
     * 中线誓约红自发光（line = 中线两侧 smoothstep 区间，与 SectionEdge 一致），其余为 shade 压暗的钢面 + grain 细噪
     */
    roomMask: { band: 0.014, lit: 0.91, line: [0.18, 0.4] as [number, number], shade: 0.36, grain: 0.06 },
  },
  /** 03 号引擎电火花：爆发间隔区间 s、单次时长、粒子数、速度、扩散、尺寸 */
  sparks: {
    burstInterval: [0.5, 2.4] as [number, number], burstDuration: 0.22, count: 48, speed: 2.5, spread: 0.9, size: 0.06, color: '#bfe4ff',
    /** 每次爆发时 E_Ember 余烬亮度的额外倍数（随爆发线性衰减） */
    emberFlash: 2.5,
    /** 爆发主方向（03 号引擎舱右舷外表面法线，世界坐标） */
    normal: [0.2, 0.35, 1] as [number, number, number],
  },
  /**
   * glb 自发光：全局增益、按 glb 材质名覆盖强度（未列出的沿用 glb 的 emissiveStrength）、进气环亮度。
   * 烘焙版 READY.json 的强度是 Blender 渲染值（信标 30、航行灯 22、船体灯 12），网页端 Bloom 下过曝，这里压回。
   * aoIntensity：烘焙版底色已乘 50% AO，ORM 的 R 通道又存了一份 → aoMapIntensity ≤ 0.5（交接说明 1）。
   */
  glb: {
    emissiveGain: 1,
    emissive: {
      EMIT_navlight_port: 4, EMIT_navlight_stbd: 4, EMIT_status_red: 3, EMIT_hull_lamps: 2.5, EMIT_bow_lamps: 2.5,
      EMIT_windows: 2.2, EMIT_airlock_lamp: 2.2, EMIT_fin_grille: 1.6, EMIT_ember_damaged: 1.6,
    } as Record<string, number>,
    intake: 2.4,
    aoIntensity: 0.5,
  },
  /** 起落架收放时长 s */
  gear: { duration: 2.5 },
  /** 外观机位：环绕 / 掠飞周期 s */
  exteriorCam: { orbitPeriod: 40, flybyPeriod: 24 },
  /* ---------- FEAT-003 舱内新增（全部经 uniform 进着色器） ---------- */
  /** 火种库长明灯（暖色）呼吸：I = mix(min, max, breath(t, period)) */
  eternalLamp: { period: 4.5, min: 1.4, max: 2.8 },
  /** 逃生舱 02 故障红灯：闪烁周期 s / 占空比 / 亮、灭强度 */
  faultLamp: { period: 0.9, duty: 0.45, on: 3.2, off: 0.12 },
  /**
   * 监控墙每路画面：暗角、偶发信号抖动（间隔 / 时长区间 s、强度 = 画面宽度比例、撕裂分带数）、噪点；
   * 切换机位时该路先抖一下（cutJitter s）
   */
  monitorWall: {
    vignette: 0.35,
    jitter: { interval: [6, 14] as [number, number], duration: [0.08, 0.2] as [number, number], strength: 0.012, bands: 24 },
    noise: 0.04,
    cutJitter: 0.25,
  },
};
