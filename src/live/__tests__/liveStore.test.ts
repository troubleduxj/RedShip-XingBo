import { describe, expect, it } from 'vitest';
import { LIVE } from '../live.config';
import { INITIAL_LIVE_STATE, LiveStore, liveReducer, type LiveState } from '../liveStore';
import type { ServerMessage } from '../protocol';
import { serverFixture } from './fixtures';

const EID = 'MICRO_MEDBAY_ROUND';

function run(msgs: ServerMessage[], s: LiveState = INITIAL_LIVE_STATE, at = 1000): LiveState {
  return msgs.reduce((acc, msg, i) => liveReducer(acc, { kind: 'message', msg, at: at + i }), s);
}

describe('liveReducer', () => {
  it('connection 动作只改连接状态（同值返回原对象）', () => {
    const s = liveReducer(INITIAL_LIVE_STATE, { kind: 'connection', state: 'live' });
    expect(s.connection).toBe('live');
    expect(liveReducer(s, { kind: 'connection', state: 'live' })).toBe(s);
  });

  it('hello_ack / director / control_state / vote_ack / error / pong', () => {
    const s = run([
      serverFixture('hello_ack'),
      serverFixture('director'),
      serverFixture('control_state'),
      serverFixture('vote_ack'),
      serverFixture('error'),
    ]);
    expect(s.hello?.client_id).toBe('c-1');
    expect(s.director?.cmd).toBe('focus_room');
    expect(s.paused).toBe(true);
    expect(s.phase).toBe('result');
    expect(s.lastVoteAck?.reason).toBe('duplicate');
    expect(s.lastError?.code).toBe('bad_message');
    expect(run([serverFixture('pong')], s)).toBe(s);
  });

  it('snapshot：整体替换，事件按 phase 恢复，历史台词标 replay', () => {
    const s = run([serverFixture('snapshot')]);
    expect(s.round).toBe(4);
    expect(s.shipTime).toEqual({ day: 1, time: '06:45' });
    expect(s.phase).toBe('voting');
    expect(s.crew).toHaveLength(6);
    expect(s.crewFrom).toBe('snapshot');
    expect(s.event?.stage).toBe('voting');
    expect(s.event?.tally).toEqual({ counts: { A: 3, B: 0 }, valid: 3, remainingMs: 250 });
    expect(s.event?.narration.final).toBe(true);
    expect(s.event?.windowMs).toBe(25000);
    expect(s.xin).toHaveLength(4);
    expect(s.dialogue).toHaveLength(1);
    expect(s.dialogue[0]).toMatchObject({ replay: true, startAt: 1000, endAt: 1000 });
    expect(s.stateHash).toMatch(/^[0-9a-f]{64}$/);
    expect(s.snapshots).toBe(1);
    // 无事件的快照清掉旧事件
    const s2 = run([serverFixture('snapshot', { event: null, phase: { name: 'idle', remaining_ms: 0, paused: false } })], s);
    expect(s2.event).toBeNull();
    expect(s2.snapshots).toBe(2);
  });

  it('事件生命周期：preview → voting → buffer → result → 下一回合清除', () => {
    let s = run([serverFixture('round')]);
    expect(s.event).toBeNull();
    expect(s.phase).toBe('idle');
    s = run([serverFixture('event_preview')], s);
    expect(s.event?.stage).toBe('preview');
    expect(s.phase).toBe('preview');
    expect(s.phaseRemainingMs).toBe(10000);
    s = run(
      [
        serverFixture('narration_delta', { field: 'broadcast', text: '【薪' }),
        serverFixture('narration_delta', { field: 'narration', text: '警示灯' }),
        serverFixture('narration_delta', { field: 'broadcast', text: '·日志】' }),
      ],
      s,
    );
    expect(s.event?.narration).toMatchObject({ broadcast: '【薪·日志】', narration: '警示灯', final: false });
    s = run([serverFixture('narration_final', { replace: true })], s);
    expect(s.event?.narration.broadcast).toBe(serverFixture('narration_final').broadcast);
    expect(s.event?.narration.final).toBe(true);
    s = run([serverFixture('vote_open')], s);
    expect(s.event?.stage).toBe('voting');
    expect(s.event?.options).toHaveLength(2);
    s = run([serverFixture('vote_tally', { counts: { A: 2, B: 1 }, valid: 3, remaining_ms: 5000 })], s);
    expect(s.event?.tally).toEqual({ counts: { A: 2, B: 1 }, valid: 3, remainingMs: 5000 });
    s = run([serverFixture('vote_tally', { phase: 'buffer', remaining_ms: 2000 })], s);
    expect(s.event?.stage).toBe('buffer');
    expect(s.phase).toBe('buffer');
    s = run([serverFixture('vote_result')], s);
    expect(s.event?.stage).toBe('result');
    expect(s.event?.result?.chosen_option).toBe('A');
    expect(s.event?.result).not.toHaveProperty('type');
    // 同回合的 round（decision 指向本事件）保留结果
    s = run([serverFixture('round', { round: 4, decision: { event_id: EID, chosen_option: 'A', source: 'vote' } })], s);
    expect(s.event?.stage).toBe('result');
    expect(s.phase).toBe('result');
    // 下一回合（无决策）清除
    s = run([serverFixture('round', { round: 5, decision: null })], s);
    expect(s.event).toBeNull();
    expect(s.phase).toBe('idle');
  });

  it('其它事件的增量不影响当前事件', () => {
    const s = run([serverFixture('event_preview')]);
    const s2 = run([serverFixture('vote_open', { event_id: 'EVT_OTHER' })], s);
    expect(s2.event?.stage).toBe('preview');
    expect(s2.event?.options).toEqual([]);
  });

  it('narration reset 清空两段，final 以服务端为准', () => {
    let s = run([
      serverFixture('event_preview'),
      serverFixture('narration_delta', { field: 'broadcast', text: '错' }),
      serverFixture('narration_delta', { field: 'narration', text: '旧文本' }),
    ]);
    s = run([serverFixture('narration_delta', { attempt: 2, field: 'broadcast', text: '', reset: true })], s);
    expect(s.event?.narration).toMatchObject({ broadcast: '', narration: '', attempt: 2 });
    s = run([serverFixture('narration_delta', { attempt: 2, field: 'broadcast', text: '新' })], s);
    expect(s.event?.narration.broadcast).toBe('新');
    s = run([serverFixture('narration_final', { broadcast: '终稿', narration: '终稿正文', fallback: true, replace: true })], s);
    expect(s.event?.narration).toMatchObject({ broadcast: '终稿', narration: '终稿正文', fallback: true, final: true });
  });

  it('播报队列：上限 20、同 stream_id 原位替换', () => {
    const msgs = Array.from({ length: 25 }, (_, i) => serverFixture('xin', { seq: 100 + i, text: `第${i}条` }));
    let s = run(msgs);
    expect(s.xin).toHaveLength(LIVE.xinMax);
    expect(s.xin[0].text).toBe('第5条');
    expect(s.xin[19].text).toBe('第24条');
    expect(s.xin[0]).not.toHaveProperty('seq');
    s = run([serverFixture('xin', { kind: 'preview', text: '流', stream_id: 'preview-9', final: false })], s);
    const key = s.xin[19].key;
    s = run([serverFixture('xin', { kind: 'preview', text: '流式完整', stream_id: 'preview-9', final: true })], s);
    expect(s.xin).toHaveLength(20);
    expect(s.xin[19]).toMatchObject({ text: '流式完整', final: true, key });
  });

  it('台词队列：上限 10、顺序排期 startAt = max(到达, 上一条结束)', () => {
    const d = (i: number) => serverFixture('dialogue', { seq: 200 + i, line_id: `r1-${i}`, duration_ms: 3000 });
    let s = liveReducer(INITIAL_LIVE_STATE, { kind: 'message', msg: d(0), at: 1000 });
    s = liveReducer(s, { kind: 'message', msg: d(1), at: 1500 });
    expect(s.dialogue.map((e) => [e.startAt, e.endAt])).toEqual([
      [1000, 4000],
      [4000, 7000],
    ]);
    s = liveReducer(s, { kind: 'message', msg: d(2), at: 9000 });
    expect(s.dialogue[2]).toMatchObject({ startAt: 9000, endAt: 12000, replay: false });
    for (let i = 3; i < 15; i++) s = liveReducer(s, { kind: 'message', msg: d(i), at: 9000 });
    expect(s.dialogue).toHaveLength(LIVE.dialogueMax);
    expect(s.dialogue[9].line_id).toBe('r1-14');
  });
});

describe('LiveStore', () => {
  it('subscribe / getSnapshot / receive；无变化不通知', () => {
    let t = 5;
    const store = new LiveStore(() => t);
    let n = 0;
    const off = store.subscribe(() => n++);
    store.setConnection('live');
    store.receive(serverFixture('round'));
    expect(n).toBe(2);
    expect(store.getSnapshot().round).toBe(1);
    expect(store.getSnapshot().phaseAt).toBe(5);
    store.receive(serverFixture('pong'));
    store.setConnection('live');
    expect(n).toBe(2);
    off();
    t = 9;
    store.receive(serverFixture('event_preview'));
    expect(n).toBe(2);
    expect(store.getSnapshot().event?.stageAt).toBe(9);
  });
});
