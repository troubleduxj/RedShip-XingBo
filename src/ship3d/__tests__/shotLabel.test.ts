import { describe, expect, it } from 'vitest';
import { deckCamId, roomCamId, type CrewId, type DeckId } from '../ship.config';
import type { CrewSnapshot } from '../sim/scheduler';
import { CUTAWAY_SHOT, exteriorShotState } from '../stage/stageReducer';
import { presentCrew, shotCaption, shotLabel } from '../stage/shotLabel';

const POS = { x: 0, y: 0, z: 0 };

describe('shotLabel', () => {
  it('全舰剖面 / 外观', () => {
    expect(shotLabel(CUTAWAY_SHOT)).toBe('[薪] CAM-SEC-01 · 全舰剖面');
    expect(shotLabel(exteriorShotState('flyby'))).toBe('[薪] CAM-EXT-03 · 右舷掠飞');
    expect(shotLabel(exteriorShotState('front34'))).toBe('[薪] CAM-EXT-01 · 3/4 前视');
  });

  it('舱室机位：餐厅誓约墙', () => {
    const id = roomCamId('mess', 0);
    expect(id).toBe('CAM-A-08');
    expect(shotLabel({ id, kind: 'room', room: 'mess', camIndex: 0 })).toBe('[薪] CAM-A-08 · 厨餐合一 · 誓约墙');
  });

  it('楼层特写', () => {
    expect(shotLabel({ id: deckCamId('C'), kind: 'deck', deck: 'C' })).toBe(
      '[薪] CAM-C-00 · C 居住层 · 老周居住舱｜陆野居住舱｜林知晚居住舱｜阿荔居住舱｜苏砚居住舱｜陈默居住舱｜逃生舱坞｜登陆艇坞',
    );
  });

  it('角色跟随：舱内 / 廊道 / 电梯', () => {
    const base = { id: 'lu_ye' as const, deck: 'A' as const, state: 'idle' as const, targetDeck: null, pos: POS };
    const shot = { id: 'CAM-TRK-lu_ye', kind: 'follow' as const, crew: 'lu_ye' as const };
    expect(shotLabel(shot, { ...base, deck: 'B', room: 'briefing' })).toBe('[薪] CAM-TRK-lu_ye · 陆野 · B 安保 · 武器 · 值更');
    expect(shotLabel(shot, { ...base, room: null })).toBe('[薪] CAM-TRK-lu_ye · 陆野 · A 廊道');
    expect(shotLabel(shot, { ...base, room: 'elevator', state: 'riding', targetDeck: 'C' })).toBe('[薪] CAM-TRK-lu_ye · 陆野 · A 电梯井 → C');
  });

  it.each([
    ['vault', 0, 'CAM-V-01', '火种库 · 储存罐长廊'],
    ['core', 0, 'CAM-B-01', '聚变核心'],
    ['core', 1, 'CAM-B-02', '聚变核心 · 核心控制台'],
    ['hydro', 0, 'CAM-A-04', '生态中庭 · 垂直农场'],
  ] as const)('%s #%i → %s', (room, i, id, text) => {
    expect(shotLabel({ id: roomCamId(room, i), kind: 'room', room, camIndex: i })).toBe(`[薪] ${id} · ${text}`);
  });
});

describe('监控角标 shotCaption / presentCrew', () => {
  const snap = (id: CrewId, deck: DeckId, room: CrewSnapshot['room']): CrewSnapshot => ({ id, deck, room, state: 'idle', targetDeck: null, pos: POS });
  const crew: Record<CrewId, CrewSnapshot> = {
    zhou_shenxing: snap('zhou_shenxing', 'A', 'mess'),
    lin_zhiwan: snap('lin_zhiwan', 'A', 'mess'),
    su_yan: snap('su_yan', 'B', 'bridge'),
    a_li: snap('a_li', 'B', null),
    chen_mo: snap('chen_mo', 'B', 'elevator'),
    lu_ye: snap('lu_ye', 'B', 'briefing'),
  };

  it('角标 = 播报条去掉「[薪] 」前缀', () => {
    const shot = { id: 'CAM-A-08', kind: 'room' as const, room: 'mess' as const, camIndex: 0 };
    expect(shotCaption(shot)).toBe('CAM-A-08 · 厨餐合一 · 誓约墙');
    expect(shotLabel(shot)).toBe(`[薪] ${shotCaption(shot)}`);
  });

  it('舱室 = 在该舱；楼层 = 在该层且不在电梯里；全景 = 全员；外观 = 无', () => {
    expect(presentCrew({ id: 'CAM-A-10', kind: 'room', room: 'mess', camIndex: 0 }, crew)).toEqual(['zhou_shenxing', 'lin_zhiwan']);
    expect(presentCrew({ id: 'CAM-B-00', kind: 'deck', deck: 'B' }, crew)).toEqual(['su_yan', 'a_li', 'lu_ye']);
    expect(presentCrew(CUTAWAY_SHOT, crew)).toHaveLength(6);
    expect(presentCrew(exteriorShotState('orbit'), crew)).toEqual([]);
  });

  it('跟随 = 被跟随者 + 同舱的人（在廊道时只有自己）', () => {
    expect(presentCrew({ id: 'CAM-TRK-lin_zhiwan', kind: 'follow', crew: 'lin_zhiwan' }, crew)).toEqual(['zhou_shenxing', 'lin_zhiwan']);
    expect(presentCrew({ id: 'CAM-TRK-a_li', kind: 'follow', crew: 'a_li' }, crew)).toEqual(['a_li']);
  });
});
