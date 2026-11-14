import { describe, expect, it } from 'vitest';
import { INITIAL_LIVE_STATE, liveReducer, type LiveState } from '../liveStore';
import { serverFixture } from './fixtures';
import { getObserverCaption, ObserverCaptionCursor } from '../ui/observerCaption';

function connected(): LiveState {
  return { ...INITIAL_LIVE_STATE, connection: 'live' };
}

function eventWith(text: string, final = false): LiveState {
  let state = liveReducer(connected(), { kind: 'message', msg: serverFixture('event_preview'), at: 1000 });
  state = liveReducer(state, {
    kind: 'message', msg: serverFixture(final ? 'narration_final' : 'narration_delta', final
      ? { narration: text, broadcast: '现场简报。' }
      : { field: 'narration', text }), at: 1100,
  });
  return state;
}

describe('observer captions', () => {
  it('shows stream fragments without speaking an incomplete line', () => {
    const cursor = new ObserverCaptionCursor();
    const partial = eventWith('警示灯');
    expect(getObserverCaption(partial, 1200, cursor)).toMatchObject({ kind: 'narration', text: '警示灯', speechText: null });
    const complete = eventWith('警示灯亮起。');
    const cue = getObserverCaption(complete, 2000, cursor);
    expect(cue).toMatchObject({ speaker: '薪 · 现场播报', text: '警示灯亮起。', speechText: '警示灯亮起。', expiresAt: 6000 });
    expect(getObserverCaption(complete, 2500, cursor).key).toBe(cue.key);
  });

  it('starts at the first sentence regardless of wall clock and advances after reading time', () => {
    const cursor = new ObserverCaptionCursor();
    const state = eventWith('警示灯亮起。老周正在检查面板。', true);
    const first = getObserverCaption(state, 1760000000123, cursor);
    expect(first.text).toBe('警示灯亮起。');
    expect(getObserverCaption(state, first.expiresAt! - 1, cursor).text).toBe(first.text);
    const next = getObserverCaption(state, first.expiresAt!, cursor);
    expect(next.text).toBe('老周正在检查面板。');
    expect(next.key).not.toBe(first.key);
    expect(getObserverCaption(state, next.expiresAt! + 100000, cursor).key).toBe(next.key);
  });

  it('does not jump past a sentence when more streamed text arrives', () => {
    const cursor = new ObserverCaptionCursor();
    const first = getObserverCaption(eventWith('警示灯亮起。'), 1000, cursor);
    const appended = eventWith('警示灯亮起。陆野停下脚步。');
    expect(getObserverCaption(appended, 2000, cursor).key).toBe(first.key);
    expect(getObserverCaption(appended, first.expiresAt!, cursor).text).toBe('陆野停下脚步。');
  });

  it('gives a completed stream a full reading window even when its text has not changed', () => {
    const cursor = new ObserverCaptionCursor();
    const text = '船员检查设备'.repeat(20);
    expect(getObserverCaption(eventWith(text), 1000, cursor).speechText).toBeNull();
    const cue = getObserverCaption(eventWith(text, true), 30000, cursor);
    expect(cue.text).toBe(Array.from(text).slice(0, 50).join(''));
    expect(cue.speechText).toBe(cue.text);
    expect(cue.expiresAt).toBe(41000);
  });

  it('limits long narration to fifty code points per page without losing text', () => {
    const text = `${'船员检查设备'.repeat(23)}，${'航行继续'.repeat(18)}。`;
    const state = eventWith(text, true);
    const cursor = new ObserverCaptionCursor();
    const seen = new Set<string>();
    const displayed: string[] = [];
    let now = 1000;
    for (let index = 0; index < 20; index += 1) {
      const cue = getObserverCaption(state, now, cursor);
      if (seen.has(cue.key)) break;
      seen.add(cue.key);
      displayed.push(cue.text);
      expect(Array.from(cue.text).length).toBeLessThanOrEqual(50);
      expect(cue.expiresAt! - now).toBeGreaterThanOrEqual(4000);
      expect(cue.expiresAt! - now).toBeLessThanOrEqual(12000);
      now = cue.expiresAt!;
    }
    expect(displayed.join('')).toBe(text);
  });

  it('prioritizes dialogue, preserves speaker identity and pauses narration reading time', () => {
    const cursor = new ObserverCaptionCursor();
    let state = eventWith('警示灯亮起。老周检查面板。', true);
    getObserverCaption(state, 1000, cursor);
    state = liveReducer(state, { kind: 'message', msg: serverFixture('dialogue'), at: 2000 });
    expect(getObserverCaption(state, 2000, cursor)).toMatchObject({
      kind: 'dialogue', speaker: '陆野', speakerId: 'lu_ye', text: '这一勺给你，别客气。', expiresAt: 4500,
    });
    expect(getObserverCaption(state, 4500, cursor)).toMatchObject({ text: '警示灯亮起。', expiresAt: 7500 });
    expect(getObserverCaption(state, 7500, cursor).text).toBe('老周检查面板。');
  });

  it('shows committed decisions instead of replaying setup narration', () => {
    let state = eventWith('警示灯亮起。', true);
    state = liveReducer(state, { kind: 'message', msg: serverFixture('vote_result', { chosen_text: '安排医疗检查。' }), at: 2000 });
    expect(getObserverCaption(state, 2500)).toMatchObject({ kind: 'event', speaker: '自动船长 · 决策', text: '本次决定：安排医疗检查。' });
  });

  it('uses event location, title and participants while narration loads', () => {
    const state = liveReducer(connected(), { kind: 'message', msg: serverFixture('event_preview'), at: 1000 });
    const cursor = new ObserverCaptionCursor();
    const location = getObserverCaption(state, 1000, cursor);
    expect(location.text).toBe('现场：医疗舱。');
    const title = getObserverCaption(state, location.expiresAt!, cursor);
    expect(title.text).toBe('医疗舱巡诊。');
    expect(getObserverCaption(state, title.expiresAt!, cursor).text).toBe('参与船员：林知晚、阿荔。');
  });

  it('labels backend crew states as arrangements rather than physical locations', () => {
    const state = liveReducer(connected(), {
      kind: 'message', msg: serverFixture('snapshot', { event: null, phase: { name: 'idle', remaining_ms: 0, paused: false } }), at: 1000,
    });
    const cursor = new ObserverCaptionCursor();
    const first = getObserverCaption(state, 1760000000123, cursor);
    expect(first).toMatchObject({ kind: 'crew', speaker: '轮值安排', text: '周慎行的当前安排：厨餐合一 · 用餐。' });
    expect(getObserverCaption(state, first.expiresAt!, cursor).text).toBe('林知晚的当前安排：医疗舱 · 事件处理。');
  });

  it('does not describe stale crew or narration as live after disconnecting', () => {
    const state = eventWith('警示灯亮起。', true);
    for (const connection of ['connecting', 'reconnecting', 'local'] as const) {
      const cue = getObserverCaption({ ...state, connection }, 2000);
      expect(cue.kind).toBe('signal');
      expect(cue.speechText).toBeNull();
      expect(cue.text).not.toContain('警示灯');
    }
  });

  it('restarts corrected narration and freezes reading while the show is paused', () => {
    const cursor = new ObserverCaptionCursor();
    const state = eventWith('警示灯亮起。老周检查面板。', true);
    getObserverCaption(state, 1000, cursor);
    expect(getObserverCaption({ ...state, paused: true }, 2000, cursor).text).toContain('暂停');
    expect(getObserverCaption(state, 12000, cursor).expiresAt).toBe(15000);
    expect(getObserverCaption(eventWith('照明恢复。', true), 13000, cursor)).toMatchObject({ text: '照明恢复。', expiresAt: 17000 });
  });
});
