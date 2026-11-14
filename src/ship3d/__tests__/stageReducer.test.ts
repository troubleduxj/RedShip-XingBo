import { describe, expect, it } from 'vitest';
import {
  CUTAWAY_SHOT, EXTERIOR_SHOT, deckShotState, defaultFeeds, exteriorShotState, followShotState, initialStageState, isMonitorWall, leadShot,
  roomShotState, stageReducer,
} from '../stage/stageReducer';

describe('stageReducer', () => {
  it('初始：剖面全景、起落架收起、默认 3 路监控', () => {
    const s = initialStageState('landscape');
    expect(s).toMatchObject({ mode: 'cutaway', layout: 'landscape', shot: CUTAWAY_SHOT, gear: false });
    expect(s.feeds.map((f) => f.id)).toEqual(defaultFeeds().map((f) => f.id));
    expect(s.feeds.map((f) => f.room)).toEqual(['mess', 'bridge', 'hydro']);
    expect(s.feeds.map((f) => f.id)).toEqual(['CAM-A-08', 'CAM-B-11', 'CAM-A-04']);
    expect(initialStageState('portrait', 'exterior').shot).toEqual(EXTERIOR_SHOT);
  });

  it('focus* 推入 feeds[0]，原画面依次下移；已在墙上的提到第一路', () => {
    let s = initialStageState('portrait');
    const [f0, f1] = s.feeds;
    s = stageReducer(s, { type: 'focus', shot: deckShotState('B') });
    expect(s.shot.id).toBe('CAM-B-00');
    expect(s.feeds.map((f) => f.id)).toEqual(['CAM-B-00', f0.id, f1.id]);
    s = stageReducer(s, { type: 'focus', shot: followShotState('a_li') });
    expect(s.feeds.map((f) => f.id)).toEqual(['CAM-TRK-a_li', 'CAM-B-00', f0.id]);
    s = stageReducer(s, { type: 'focus', shot: deckShotState('B') });
    expect(s.feeds.map((f) => f.id)).toEqual(['CAM-B-00', 'CAM-TRK-a_li', f0.id]);
  });

  it('外观机位切到外观模式（竖屏退回单视图），同时推入 feeds[0]', () => {
    const s0 = initialStageState('portrait');
    const s = stageReducer(s0, { type: 'focus', shot: exteriorShotState('orbit') });
    expect(s.mode).toBe('exterior');
    expect(s.shot).toMatchObject({ id: 'CAM-EXT-04', kind: 'exterior', extId: 'orbit' });
    expect(s.feeds.map((f) => f.id)).toEqual(['CAM-EXT-04', s0.feeds[0].id, s0.feeds[1].id]);
    expect(isMonitorWall(s)).toBe(false);
  });

  it("setMode('cutaway') 从外观回到全景：全景推入 feeds[0]（监控墙最坏情况 feed0 = 全景）；已在剖面时不变", () => {
    const s0 = initialStageState('portrait');
    let s = stageReducer(s0, { type: 'mode', mode: 'exterior' });
    expect(s.feeds).toBe(s0.feeds);
    s = stageReducer(s, { type: 'mode', mode: 'cutaway' });
    expect(s.shot).toEqual(CUTAWAY_SHOT);
    expect(s.feeds.map((f) => f.id)).toEqual(['CAM-SEC-01', s0.feeds[0].id, s0.feeds[1].id]);
    expect(isMonitorWall(s)).toBe(true);
    expect(leadShot(s).id).toBe('CAM-SEC-01');
    expect(stageReducer(s, { type: 'mode', mode: 'cutaway' })).toBe(s);
    // 舱室机位下切模式：只改模式，不动单视图机位
    const r = stageReducer(stageReducer(s0, { type: 'focus', shot: roomShotState('vault', 0) }), { type: 'mode', mode: 'cutaway' });
    expect(r.shot.id).toBe('CAM-V-01');
  });

  it('feeds 连续下移：第 4 个机位把最早的一路挤掉；三路始终不重复', () => {
    let s = initialStageState('portrait');
    const seq = [roomShotState('vault', 0), deckShotState('A'), followShotState('su_yan'), roomShotState('mess', 0)];
    s = stageReducer(s, { type: 'focus', shot: seq[0] });
    s = stageReducer(s, { type: 'focus', shot: seq[1] });
    s = stageReducer(s, { type: 'focus', shot: seq[2] });
    expect(s.feeds.map((f) => f.id)).toEqual(['CAM-TRK-su_yan', 'CAM-A-00', 'CAM-V-01']);
    s = stageReducer(s, { type: 'focus', shot: seq[3] });
    expect(s.feeds.map((f) => f.id)).toEqual(['CAM-A-08', 'CAM-TRK-su_yan', 'CAM-A-00']);
    expect(new Set(s.feeds.map((f) => f.id)).size).toBe(3);
  });

  it('leadShot：横屏 = 单视图机位，竖屏监控墙 = 第一路，竖屏外观 = 单视图', () => {
    let s = initialStageState('landscape');
    s = stageReducer(s, { type: 'assignFeed', slot: 0, shot: roomShotState('hydro', 0) });
    expect(isMonitorWall(s)).toBe(false);
    expect(leadShot(s)).toBe(s.shot);
    s = stageReducer(s, { type: 'layout', layout: 'portrait' });
    expect(isMonitorWall(s)).toBe(true);
    expect(leadShot(s).id).toBe('CAM-A-04');
    s = stageReducer(s, { type: 'focus', shot: exteriorShotState('rear34') });
    expect(leadShot(s).id).toBe('CAM-EXT-02');
  });

  it('舱内机位切回剖面模式', () => {
    let s = stageReducer(initialStageState('landscape'), { type: 'mode', mode: 'exterior' });
    expect(s.shot).toEqual(EXTERIOR_SHOT);
    s = stageReducer(s, { type: 'focus', shot: roomShotState('mess', 1) });
    expect(s.mode).toBe('cutaway');
    expect(s.shot.id).toBe('CAM-A-09');
    s = stageReducer(s, { type: 'mode', mode: 'exterior' });
    s = stageReducer(s, { type: 'mode', mode: 'cutaway' });
    expect(s.shot).toEqual(CUTAWAY_SHOT);
  });

  it('assignFeed 直接指定某一路：其余两路、单视图机位与模式不变', () => {
    const s0 = initialStageState('portrait');
    const s = stageReducer(s0, { type: 'assignFeed', slot: 2, shot: roomShotState('vault', 1) });
    expect(s.feeds[2].id).toBe('CAM-V-02');
    expect(s.feeds[0]).toBe(s0.feeds[0]);
    expect(s.feeds[1]).toBe(s0.feeds[1]);
    expect(s.shot).toBe(s0.shot);
    expect(s.mode).toBe('cutaway');
    // 全景也可直接放到第一路
    expect(stageReducer(s, { type: 'assignFeed', slot: 0, shot: CUTAWAY_SHOT }).feeds.map((f) => f.id)).toEqual(['CAM-SEC-01', s0.feeds[1].id, 'CAM-V-02']);
  });

  it('setGear', () => {
    const s0 = initialStageState('landscape');
    const s1 = stageReducer(s0, { type: 'gear', deployed: true });
    expect(s1.gear).toBe(true);
    expect(stageReducer(s1, { type: 'gear', deployed: true })).toBe(s1);
    expect(stageReducer(s1, { type: 'gear', deployed: false }).gear).toBe(false);
  });

  it('resetView：剖面全景 + 默认 3 路；setLayout 只改布局', () => {
    let s = initialStageState('portrait');
    s = stageReducer(s, { type: 'focus', shot: followShotState('lu_ye') });
    s = stageReducer(s, { type: 'layout', layout: 'landscape' });
    expect(s.layout).toBe('landscape');
    expect(s.shot.kind).toBe('follow');
    s = stageReducer(s, { type: 'reset' });
    expect(s).toMatchObject({ mode: 'cutaway', shot: CUTAWAY_SHOT });
    expect(s.feeds.map((f) => f.room)).toEqual(['mess', 'bridge', 'hydro']);
    expect(s.feeds.map((f) => f.id)).toEqual(['CAM-A-08', 'CAM-B-11', 'CAM-A-04']);
  });
});
