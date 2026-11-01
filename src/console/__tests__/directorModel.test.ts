import { describe, expect, it } from 'vitest';
import { serverFixture } from '@/live/__tests__/fixtures';
import { INITIAL_LIVE_STATE, liveReducer, type LiveState } from '@/live/liveStore';
import { isClientMessage, PROTOCOL_VERSION, type ErrorMsg, type HelloAckMsg } from '@/live/protocol';
import { buildDirector, controlAvail, directorZh, resultRuleZh, sendOutcome, tallyRows, type DirectorDraft } from '../directorModel';

const feed = (msgs: Parameters<typeof liveReducer>[1][]): LiveState => msgs.reduce(liveReducer, INITIAL_LIVE_STATE);
const msg = (m: unknown, at = 1000) => ({ kind: 'message' as const, msg: m as never, at });

describe('tallyRows', () => {
  it('投票中：份额 = 票数 / 有效票，无胜出、无融合分', () => {
    const s = feed([
      msg(serverFixture('event_preview')),
      msg(serverFixture('vote_open')),
      msg(serverFixture('vote_tally', { counts: { A: 3, B: 1 }, valid: 4 })),
    ]);
    const rows = tallyRows(s.event!);
    const a = rows.find((r) => r.id === 'A')!;
    expect(a).toMatchObject({ votes: 3, share: 0.75, fused: null, winner: false });
    expect(rows.find((r) => r.id === 'B')!.share).toBe(0.25);
  });

  it('结果：以 vote_result 的 counts / breakdown 为准，标出胜出项', () => {
    const s = feed([msg(serverFixture('event_preview')), msg(serverFixture('vote_open')), msg(serverFixture('vote_result'))]);
    const rows = tallyRows(s.event!);
    const win = rows.find((r) => r.winner)!;
    expect(win.id).toBe('A');
    expect(win.fused).toBe(1);
    expect(rows.filter((r) => r.winner)).toHaveLength(1);
  });

  it('有效票为 0 时份额为 0（不除以 0）', () => {
    const s = feed([msg(serverFixture('event_preview')), msg(serverFixture('vote_open'))]);
    expect(tallyRows(s.event!).every((r) => r.share === 0)).toBe(true);
  });

  it('预告阶段还没有选项', () => {
    const s = feed([msg(serverFixture('event_preview'))]);
    expect(tallyRows(s.event!)).toEqual([]);
  });
});

describe('resultRuleZh', () => {
  it('加权融合写出权重与票数门槛', () => {
    const s = feed([msg(serverFixture('event_preview')), msg(serverFixture('vote_open')), msg(serverFixture('vote_result'))]);
    expect(resultRuleZh(s.event!)).toBe('加权融合：观众 70% + 预设 30% · 有效票 3 / 最少 3');
  });

  it('票数不足回退到自动决策', () => {
    const base = serverFixture('vote_result');
    const s = feed([
      msg(serverFixture('event_preview')),
      msg(serverFixture('vote_open')),
      msg({ ...base, source: 'auto_agent_fallback', valid: 1, breakdown: { ...base.breakdown, rule: 'none', valid: 1 } }),
    ]);
    expect(resultRuleZh(s.event!)).toBe('票数不足 · 自动决策 · 有效票 1 / 最少 3');
  });
});

describe('buildDirector', () => {
  const wrap = (body: object) => ({ type: 'director', v: PROTOCOL_VERSION, ...body });
  it.each<[DirectorDraft, object]>([
    [{ cmd: 'auto' }, { cmd: 'auto' }],
    [{ cmd: 'cutaway' }, { cmd: 'cutaway', hold_ms: 20000 }],
    [{ cmd: 'focus_room', room: 'bridge', camIndex: 1 }, { cmd: 'focus_room', room: 'bridge', cam_index: 1, hold_ms: 20000 }],
    [{ cmd: 'follow', crew: 'su_yan' }, { cmd: 'follow', crew: 'su_yan', hold_ms: 20000 }],
    [{ cmd: 'deck', deck: 'V' }, { cmd: 'deck', deck: 'V', hold_ms: 20000 }],
  ])('%j → 协议指令，且通过客户端 schema 校验', (draft, expected) => {
    const body = buildDirector(draft, 20000);
    expect(body).toEqual(expected);
    expect(isClientMessage(wrap(body))).toBe(true);
  });

  it('hold_ms 夹到 [0, 600000]，cam_index 夹到 [0, 7]', () => {
    expect(buildDirector({ cmd: 'cutaway' }, 9_999_999).hold_ms).toBe(600000);
    expect(buildDirector({ cmd: 'focus_room', room: 'bridge', camIndex: 12 }, 1000).cam_index).toBe(7);
  });
});

describe('directorZh', () => {
  const label = { room: (r: string) => `<${r}>`, crew: (c: string) => `[${c}]`, deck: (k: string) => `{${k}}` };
  it('无指令 / auto / 各种覆盖', () => {
    expect(directorZh(null, label)).toBe('自动（无手动覆盖）');
    expect(directorZh({ cmd: 'auto' }, label)).toBe('自动（已解除覆盖）');
    expect(directorZh({ cmd: 'focus_room', room: 'bridge', cam_index: 0, hold_ms: 20000 }, label)).toBe('舱室 <bridge> · 机位 1 · 保持 20s');
    expect(directorZh({ cmd: 'follow', crew: 'su_yan', hold_ms: 60000 }, label)).toBe('跟随 [su_yan] · 保持 60s');
  });

  it('后端广播的 director 样例可读', () => {
    expect(directorZh(serverFixture('director'), label)).toMatch(/保持 \d+s$/);
  });
});

describe('controlAvail', () => {
  const hello = (controls: boolean) => ({ ...serverFixture('hello_ack'), controls }) as HelloAckMsg;
  it('未连接 → 全部不可用并说明原因', () => {
    expect(controlAvail({ connection: 'local', hello: null, paused: false })).toMatchObject({ canControl: false, why: '需连接后端', pause: false });
  });

  it('已连接但无控制权（stage 角色）', () => {
    expect(controlAvail({ connection: 'live', hello: hello(false), paused: false })).toMatchObject({ canControl: false, why: '后端未授予控制权（需 role=debug）' });
  });

  it('运行中只能暂停；暂停后可继续、可单步', () => {
    expect(controlAvail({ connection: 'live', hello: hello(true), paused: false })).toMatchObject({ pause: true, resume: false, step: false });
    expect(controlAvail({ connection: 'live', hello: hello(true), paused: true })).toMatchObject({ pause: false, resume: true, step: true });
  });
});

describe('sendOutcome', () => {
  const err = (detail: string) => ({ ...serverFixture('error'), detail }) as ErrorMsg;
  it('未发出', () => {
    expect(sendOutcome({ at: 0, label: 'x', errorBefore: null, sent: false }, null, 9999)).toEqual({ kind: 'unsent' });
  });

  it('发送后出现新的 error → 被拒', () => {
    const e = err('control needs role debug');
    expect(sendOutcome({ at: 0, label: 'x', errorBefore: null, sent: true }, e, 10)).toEqual({ kind: 'error', detail: `${e.code}：control needs role debug` });
  });

  it('发送前就有的旧 error 不算；settle 前 pending、之后 ok', () => {
    const old = err('old');
    const r = { at: 1000, label: 'x', errorBefore: old, sent: true };
    expect(sendOutcome(r, old, 1500)).toEqual({ kind: 'pending' });
    expect(sendOutcome(r, old, 2600)).toEqual({ kind: 'ok' });
  });
});
