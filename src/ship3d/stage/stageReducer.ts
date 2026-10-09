/* ============================================================
   导播状态（纯函数，可单测）：{mode, layout, shot, gear, feeds}
   - focus*（楼层 / 舱室 / 跟随 / 外观）与 setMode('cutaway')（从外观回到全景）把新机位推入 feeds[0]，
     原 feeds[0]、[1] 依次下移；已在墙上的机位会被提到第一路（不重复）。
     外观机位同时把单视图切到外观模式（竖屏退回全幅外观）。
   - resetView：横屏回到 CAM-SEC-01 全舰剖面，竖屏监控墙回到默认 3 路。
   ============================================================ */
import { EXTERIOR_CAMS, ROOMS, deckCamId, roomCamId, type CrewId, type ExteriorId, type RoomId, type StageLayout, type ViewDeck } from '../ship.config';
import type { FeedSlot, Feeds, ShotState, StageMode, StageState } from './types';

export const CUTAWAY_SHOT: ShotState = { id: 'CAM-SEC-01', kind: 'cutaway' };

export function exteriorShotState(extId: ExteriorId = 'front34'): ShotState {
  return { id: EXTERIOR_CAMS[extId].id, kind: 'exterior', extId };
}

export const EXTERIOR_SHOT: ShotState = exteriorShotState('front34');

export function deckShotState(deck: ViewDeck): ShotState {
  return { id: deckCamId(deck), kind: 'deck', deck };
}

export function roomShotState(room: RoomId, camIndex = 0): ShotState {
  const idx = camIndex >= 0 && camIndex < ROOMS[room].cams.length ? camIndex : 0;
  return { id: roomCamId(room, idx), kind: 'room', room, camIndex: idx };
}

export function followShotState(crew: CrewId): ShotState {
  return { id: `CAM-TRK-${crew}`, kind: 'follow', crew };
}

/** 竖屏默认 3 路：餐厅誓约墙、舰桥空船长席、生态中庭 */
export function defaultFeeds(): Feeds {
  return [roomShotState('mess', 0), roomShotState('bridge', 0), roomShotState('hydro', 0)];
}

export function initialStageState(layout: StageLayout, mode: StageMode = 'cutaway'): StageState {
  return { mode, layout, shot: mode === 'exterior' ? EXTERIOR_SHOT : CUTAWAY_SHOT, gear: false, feeds: defaultFeeds() };
}

export type StageAction =
  | { type: 'mode'; mode: StageMode }
  | { type: 'layout'; layout: StageLayout }
  | { type: 'focus'; shot: ShotState }
  | { type: 'assignFeed'; slot: FeedSlot; shot: ShotState }
  | { type: 'gear'; deployed: boolean }
  | { type: 'reset' };

/** 新机位推入第一路，其余下移；已在墙上的机位提到第一路 */
export function pushFeed(feeds: Feeds, shot: ShotState): Feeds {
  const rest = feeds.filter((f) => f.id !== shot.id);
  return [shot, rest[0], rest[1]];
}

/** 竖屏剖面模式 = 「薪」监控墙（3 路 FBO）；横屏与竖屏外观模式为单视图 */
export function isMonitorWall(s: Pick<StageState, 'layout' | 'mode'>): boolean {
  return s.layout === 'portrait' && s.mode === 'cutaway';
}

/** 监控墙第一路（竖屏播报条 / ShipMap 高亮跟随它）；单视图时为当前机位 */
export function leadShot(s: StageState): ShotState {
  return isMonitorWall(s) ? s.feeds[0] : s.shot;
}

export function stageReducer(s: StageState, a: StageAction): StageState {
  switch (a.type) {
    case 'mode':
      if (a.mode === 'exterior') return { ...s, mode: 'exterior', shot: s.shot.kind === 'exterior' ? s.shot : EXTERIOR_SHOT };
      if (s.shot.kind !== 'exterior') return s.mode === 'cutaway' ? s : { ...s, mode: 'cutaway' };
      // 从外观回到剖面：单视图回到全景，全景同时推入监控墙第一路
      return { ...s, mode: 'cutaway', shot: CUTAWAY_SHOT, feeds: pushFeed(s.feeds, CUTAWAY_SHOT) };
    case 'layout':
      return { ...s, layout: a.layout };
    case 'focus':
      // 外观机位：单视图切到外观模式（竖屏退回全幅外观），同时推入监控墙第一路，回到剖面后仍可看
      if (a.shot.kind === 'exterior') return { ...s, mode: 'exterior', shot: a.shot, feeds: pushFeed(s.feeds, a.shot) };
      // 舱内机位 / 全景一律切到剖面模式（外观模式下看不到舱室）
      return { ...s, mode: 'cutaway', shot: a.shot, feeds: pushFeed(s.feeds, a.shot) };
    case 'assignFeed': {
      const feeds = [...s.feeds] as Feeds;
      feeds[a.slot] = a.shot;
      return { ...s, feeds };
    }
    case 'gear':
      return s.gear === a.deployed ? s : { ...s, gear: a.deployed };
    case 'reset':
      return { ...s, mode: 'cutaway', shot: CUTAWAY_SHOT, feeds: defaultFeeds() };
  }
}
