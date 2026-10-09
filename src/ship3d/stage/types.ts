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
}

declare global {
  interface Window {
    /** 仅 ?debug=1 时挂载：供 Playwright 等自动化脚本切机位（ShipStage 卸载时删除） */
    __ship3d?: ShipStageAPI;
    /** 仅 ?debug=1：模拟世界实例（验证脚本快进模拟用） */
    __ship3dWorld?: ShipWorld;
  }
}
