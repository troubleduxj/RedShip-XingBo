/* 「薪」播报条 / 监控角标文本：[薪] 机位 · 位置 · 机位名；监控画面在场名单 */
import { CREW, CREW_BY_ID } from '../crew.config';
import { DECKS, EXTERIOR_CAMS, ROOMS, roomsOnDeck, type CrewId } from '../ship.config';
import type { CrewSnapshot } from '../sim/scheduler';
import type { ShotState } from './types';

/** 不带「[薪]」前缀的机位说明（监控角标用）：机位 · 位置 · 机位名 */
export function shotCaption(shot: ShotState, crew?: CrewSnapshot | null): string {
  const head = shot.id;
  switch (shot.kind) {
    case 'exterior':
      return `${head} · ${EXTERIOR_CAMS[shot.extId ?? 'front34'].zh}`;
    case 'cutaway':
      return `${head} · 全舰剖面`;
    case 'deck': {
      const d = DECKS[shot.deck!];
      return `${head} · ${d.id} ${d.zh} · ${roomsOnDeck(d.id).map((r) => ROOMS[r].zh).join('｜')}`;
    }
    case 'room': {
      const r = ROOMS[shot.room!];
      const cam = r.cams[shot.camIndex ?? 0] ?? r.cams[0];
      // 机位名与舱名相同时只写一次（如「聚变核心」）
      return cam.label === r.zh ? `${head} · ${r.zh}` : `${head} · ${r.zh} · ${cam.label}`;
    }
    case 'follow': {
      const c = CREW_BY_ID[shot.crew!];
      if (!crew) return `${head} · ${c.name}`;
      const where = crew.room === 'elevator' ? `电梯井${crew.targetDeck ? ` → ${crew.targetDeck}` : ''}` : crew.room ? ROOMS[crew.room].zh : '廊道';
      return `${head} · ${c.name} · ${crew.deck} ${where}`;
    }
  }
}

export function shotLabel(shot: ShotState, crew?: CrewSnapshot | null): string {
  return `[薪] ${shotCaption(shot, crew)}`;
}

/**
 * 画面内在场船员（按 4 Hz 快照的 room / deck）：
 * 舱室机位 = 在该舱；楼层机位 = 在该层（不含乘梯中）；跟随 = 被跟随者 + 同舱的人；全景 = 全员；外观 = 无。
 */
export function presentCrew(shot: ShotState, crew: Record<CrewId, CrewSnapshot>): CrewId[] {
  const all = CREW.map((c) => crew[c.id]);
  switch (shot.kind) {
    case 'exterior':
      return [];
    case 'cutaway':
      return all.map((c) => c.id);
    case 'deck':
      return all.filter((c) => c.deck === shot.deck && c.room !== 'elevator').map((c) => c.id);
    case 'room':
      return all.filter((c) => c.room === shot.room).map((c) => c.id);
    case 'follow': {
      const me = crew[shot.crew!];
      return all.filter((c) => c.id === me.id || (me.room !== null && c.room === me.room)).map((c) => c.id);
    }
  }
}
