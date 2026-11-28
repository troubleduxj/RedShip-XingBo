import type { CrewId, DeckId, ExteriorId, RoomId, StageLayout, ViewDeck } from '../ship.config';
import type { ShipWorld } from '../sim/scheduler';

export type { StageLayout, ExteriorId } from '../ship.config';

export type StageMode = 'exterior' | 'cutaway';

export type ShotKind = 'exterior' | 'cutaway' | 'deck' | 'room' | 'follow';

export interface ShotState {
  /** 机位编号，如 CAM-B-07 */
  id: string;
  kind: ShotKind;
  /** 外观机位 */
  extId?: ExteriorId;
  deck?: DeckId;
  room?: RoomId;
  crew?: CrewId;
  camIndex?: number;
}

/** 竖屏监控墙 3 路画面的槽位 */
export type FeedSlot = 0 | 1 | 2;
export type Feeds = [ShotState, ShotState, ShotState];

export interface StageState {
  mode: StageMode;
  layout: StageLayout;
  /** 单视图（横屏 / 竖屏外观）当前机位 */
  shot: ShotState;
  /** 起落架：true = 放下（飞行时收起） */
  gear: boolean;
  /** 竖屏监控墙 3 路：focus* 推入 feeds[0]，原画面依次下移 */
  feeds: Feeds;
}

/** 导播接口：供调试面板、后续自动导播 / 后端指令调用 */
export interface ShipStageAPI {
  setMode(mode: StageMode): void;
  setLayout(layout: StageLayout): void;
  focusDeck(deck: ViewDeck): void;
  focusRoom(room: RoomId, camIndex?: number): void;
  followCharacter(crew: CrewId): void;
  /** 外观 4 机位 */
  focusExterior(extId: ExteriorId): void;
  /** 直接指定监控墙某一路 */
  assignFeed(slot: FeedSlot, shot: ShotState): void;
  /** 起落架收放（FEAT-002 接动画） */
  setGear(deployed: boolean): void;
  resetView(): void;
  /** 预留：事件演出提示（警报 / 断电 / 誓约仪式等），空实现 */
  playCue(cue: string, target?: string): void;
  /** 预留：重力系数（0 = 失重演出），空实现 */
  setGravity(g: number): void;
  /**
   * 播放该船员的信物动作（token_<crewId>）；播完回到当前状态动作。
   * 行走 / 坐 / 睡时排队，最多等 30 s（CREW_ANIM.tokenMaxWait）；开始播放时该船员原地驻留到播完。
   */
  playToken(crewId: CrewId): void;
  /** 叠加交谈手势（上半身 additive，0.3 s 淡入淡出），睡眠与信物期间不生效 */
  setTalking(crewId: CrewId, talking: boolean): void;
  /** 压力 0–100（夹取），驱动名牌压力环四档颜色；调用后该船员退出 mock 漂移 */
  setStress(crewId: CrewId, value: number): void;
}

/** 船员骨骼世界坐标（调试探针 crewBones，脚步打滑检查用） */
export interface CrewBonesProbe {
  footL: [number, number, number];
  footR: [number, number, number];
  hips: [number, number, number];
  /** 当前动作名（同 debug 面板 anim-<id>） */
  clip: string;
}

/** window.__ship3dProbe：射线探针 + crewBones 扩展 */
export interface ShipProbe {
  (ndcX: number, ndcY: number): ProbeHit | null;
  /** glb 角色加载前返回 null */
  crewBones: (crewId: CrewId) => CrewBonesProbe | null;
}

/** 调试探针命中结果（scene/debug/Probe） */
export interface ProbeHit {
  /** 命中物体名（R3F 件多数无名，见 parentChain / box） */
  name: string;
  type: string;
  /** 父链（由近到远，最多 6 级） */
  parentChain: { name: string; type: string }[];
  materialName: string;
  materialType: string;
  /** '#rrggbb'；无该属性时为 null */
  color: string | null;
  emissive: string | null;
  emissiveIntensity: number | null;
  /** 命中点（世界）与沿视线深度 */
  point: [number, number, number];
  depth: number;
  /** 命中物体的世界包围盒 */
  box: { min: [number, number, number]; max: [number, number, number] };
  /** 实际画出它的层（被合批隐藏的原 mesh = 合并 mesh 的层） */
  layer: number;
  /** 是否为被合批隐藏的原 mesh */
  batched: boolean;
}

declare global {
  interface Window {
    /** 仅 ?debug=1 时挂载：供 Playwright 等自动化脚本切机位（ShipStage 卸载时删除） */
    __ship3d?: ShipStageAPI;
    /** 仅 ?debug=1：模拟世界实例（验证脚本快进模拟用） */
    __ship3dWorld?: ShipWorld;
    /** 仅 ?debug=1：主相机从 NDC (x, y) 打射线，返回当前镜头里实际画出的最近物体（Probe 卸载时删除） */
    __ship3dProbe?: ShipProbe;
    /** debug=1：场景与 three 模块（QA 脚本 promo/tools/zfight.py 用来做多重命中射线） */
    __ship3dScene?: import('three').Scene;
    __ship3dTHREE?: typeof import('three');
    /** debug=1：被合批隐藏的原 mesh → 合并 mesh 所在层（zfight.py 用原 mesh 的名字定位来源） */
    __ship3dBatchHidden?: WeakMap<import('three').Object3D, number>;
  }
}
