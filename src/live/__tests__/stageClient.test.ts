import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fragmentToken, LIVE, readLiveParams } from '../live.config';
import type { ServerMessage } from '../protocol';
import { StageClient, type StageConnState, type WebSocketLike } from '../stageClient';
import { serverFixture } from './fixtures';

class FakeWS implements WebSocketLike {
  sent: Record<string, unknown>[] = [];
  closed: number | null = null;
  onopen: WebSocketLike['onopen'] = null;
  onmessage: WebSocketLike['onmessage'] = null;
  onclose: WebSocketLike['onclose'] = null;
  onerror: WebSocketLike['onerror'] = null;
  constructor(
    readonly url: string,
    readonly at: number,
  ) {}
  send(d: string) {
    this.sent.push(JSON.parse(d));
  }
  close(code?: number) {
    this.closed = code ?? 1000;
  }
  open() {
    this.onopen?.({});
  }
  recv(m: unknown) {
    this.onmessage?.({ data: JSON.stringify(m) });
  }
  fail(code = 1006) {
    this.onclose?.({ code });
  }
}

let sockets: FakeWS[];
let states: StageConnState[];
let got: ServerMessage[];

function make(opts: { url?: string | null; token?: string | null } = {}) {
  const c = new StageClient(
    { url: opts.url === undefined ? 'ws://127.0.0.1:8775/ws/stage' : opts.url, token: opts.token ?? null, role: 'stage' },
    {
      wsFactory: (url) => {
        const s = new FakeWS(url, Date.now());
        sockets.push(s);
        return s;
      },
    },
  );
  c.onState((s) => states.push(s));
  c.onMessage((m) => got.push(m));
  return c;
}

const last = () => sockets[sockets.length - 1];

/** 打开最后一个连接并完成 hello → hello_ack → snapshot(seq) */
function goLive(seq = 10) {
  const s = last();
  s.open();
  s.recv(serverFixture('hello_ack'));
  s.recv(serverFixture('snapshot', { seq }));
  return s;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
  sockets = [];
  states = [];
  got = [];
});
afterEach(() => {
  vi.useRealTimers();
});

describe('StageClient', () => {
  it('首连：hello（stage、无空 token）→ hello_ack → snapshot 后才转 live', () => {
    const c = make();
    c.start();
    expect(c.state).toBe('connecting');
    expect(sockets).toHaveLength(1);
    const s = last();
    s.open();
    expect(s.sent[0]).toMatchObject({ type: 'hello', v: 1, role: 'stage' });
    expect(s.sent[0]).not.toHaveProperty('token');
    expect(s.sent[0]).not.toHaveProperty('last_seq');
    s.recv(serverFixture('hello_ack'));
    expect(c.state).toBe('connecting');
    s.recv(serverFixture('snapshot', { seq: 10 }));
    expect(c.state).toBe('live');
    expect(states).toEqual(['live']);
    expect(got.map((m) => m.type)).toEqual(['hello_ack', 'snapshot']);
    expect(c.lastSeq).toBe(10);
  });

  it('token 非空才带；debug 角色', () => {
    const c = new StageClient({ url: 'ws://x/ws/stage', token: 'tk', role: 'debug' }, { wsFactory: (u) => (sockets.push(new FakeWS(u, 0)), last()) });
    c.start();
    last().open();
    expect(last().sent[0]).toMatchObject({ type: 'hello', role: 'debug', token: 'tk' });
  });

  it('snapshot 之前的增量丢弃；之后丢弃 seq ≤ lastSeq；应答类消息（seq 0）不过滤', () => {
    const c = make();
    c.start();
    const s = last();
    s.open();
    s.recv(serverFixture('round', { seq: 5 }));
    s.recv(serverFixture('hello_ack'));
    s.recv(serverFixture('xin', { seq: 6 }));
    s.recv(serverFixture('snapshot', { seq: 10 }));
    s.recv(serverFixture('round', { seq: 9 }));
    s.recv(serverFixture('round', { seq: 10 }));
    s.recv(serverFixture('round', { seq: 11 }));
    s.recv(serverFixture('vote_ack'));
    s.recv(serverFixture('pong'));
    s.recv(serverFixture('round', { seq: 11 }));
    s.recv('not json');
    expect(got.map((m) => `${m.type}:${m.seq}`)).toEqual(['hello_ack:0', 'snapshot:10', 'round:11', 'vote_ack:0', 'pong:0']);
    expect(c.lastSeq).toBe(11);
  });

  it('无后端：2.5 s 转 local，后台按 1 / 2 / 4 / 8 / 15 / 15 s 退避重连', () => {
    const c = make();
    c.start();
    last().fail();
    const expected = [1000, 3000, 7000, 15000, 30000, 45000];
    for (const t of expected) {
      vi.advanceTimersByTime(t - Date.now() - 1);
      const n = sockets.length;
      vi.advanceTimersByTime(1);
      expect(sockets.length, `t=${t}`).toBe(n + 1);
      expect(last().at).toBe(t);
      if (t === 1000 || t === 3000) expect(c.state).not.toBe('live');
      last().fail();
    }
    expect(states).toEqual(['local']);
    expect(c.attempts).toBe(7);
  });

  it('2.5 s 判定：2499 ms 仍 connecting，2500 ms 转 local；之后连上转 live', () => {
    const c = make();
    c.start();
    vi.advanceTimersByTime(2499);
    expect(c.state).toBe('connecting');
    vi.advanceTimersByTime(1);
    expect(c.state).toBe('local');
    goLive();
    expect(c.state).toBe('live');
    expect(states).toEqual(['local', 'live']);
  });

  it('live 掉线 → reconnecting → 1 s 后重连，hello 带 last_seq；新快照前的增量丢弃，之后按新快照 seq 去重', () => {
    const c = make();
    c.start();
    const s1 = goLive(10);
    s1.recv(serverFixture('round', { seq: 12 }));
    s1.fail(1006);
    expect(c.state).toBe('reconnecting');
    vi.advanceTimersByTime(999);
    expect(sockets).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(sockets).toHaveLength(2);
    const s2 = last();
    s2.open();
    expect(s2.sent[0]).toMatchObject({ type: 'hello', last_seq: 12 });
    got = [];
    s2.recv(serverFixture('round', { seq: 13 }));
    s2.recv(serverFixture('hello_ack'));
    s2.recv(serverFixture('snapshot', { seq: 20 }));
    s2.recv(serverFixture('round', { seq: 15 }));
    s2.recv(serverFixture('round', { seq: 21 }));
    expect(got.map((m) => `${m.type}:${m.seq}`)).toEqual(['hello_ack:0', 'snapshot:20', 'round:21']);
    expect(states).toEqual(['live', 'reconnecting', 'live']);
  });

  it('掉线后 2.5 s 没回到 live → local', () => {
    const c = make();
    c.start();
    goLive().fail();
    vi.advanceTimersByTime(1000);
    last().fail();
    vi.advanceTimersByTime(1500);
    expect(c.state).toBe('local');
    expect(states).toEqual(['live', 'reconnecting', 'local']);
  });

  it('心跳：每 10 s ping；25 s 无消息判断线并重连', () => {
    const c = make();
    c.start();
    const s = goLive();
    vi.advanceTimersByTime(10000);
    expect(s.sent.filter((m) => m.type === 'ping')).toHaveLength(1);
    s.recv(serverFixture('pong'));
    vi.advanceTimersByTime(10000);
    expect(s.sent.filter((m) => m.type === 'ping')).toHaveLength(2);
    // 最后一条消息在 t = 10 s；25 s 无消息 → t = 35 s 断开
    vi.advanceTimersByTime(14999);
    expect(s.closed).toBeNull();
    vi.advanceTimersByTime(1);
    expect(s.closed).not.toBeNull();
    expect(c.state).toBe('reconnecting');
    vi.advanceTimersByTime(LIVE.backoffMs[0]);
    expect(sockets).toHaveLength(2);
  });

  it('握手超时：打开后迟迟没有 snapshot → 关闭重试', () => {
    const c = make();
    c.start();
    last().open();
    vi.advanceTimersByTime(LIVE.handshakeMs);
    expect(sockets[0].closed).not.toBeNull();
    vi.advanceTimersByTime(LIVE.backoffMs[0]);
    expect(sockets).toHaveLength(2);
    expect(c.state).toBe('local');
  });

  it('?live=0：不连接，直接 local', () => {
    const p = readLiveParams('?page=ship&live=0', undefined, false);
    expect(p.url).toBeNull();
    const c = make({ url: null });
    c.start();
    expect(c.state).toBe('local');
    vi.advanceTimersByTime(60000);
    expect(sockets).toHaveLength(0);
  });

  it('sendVote / sendControl / sendDirector：非 live 返回 false；live 发出合规消息；不合规返回 false', () => {
    const c = make();
    c.start();
    expect(c.sendVote('EVT_X', 'A', 'manual-1')).toBe(false);
    const s = goLive();
    expect(c.sendVote('EVT_X', 'A', 'manual-1')).toBe(true);
    expect(c.sendControl('pause')).toBe(true);
    expect(c.sendDirector({ cmd: 'focus_room', room: 'bridge', cam_index: 1 })).toBe(true);
    expect(c.sendVote('EVT_X', 'A', 'bad id')).toBe(false);
    expect(c.sendDirector({ cmd: 'follow' })).toBe(false);
    expect(s.sent.slice(1)).toEqual([
      { type: 'vote', v: 1, event_id: 'EVT_X', option_id: 'A', user_id: 'manual-1' },
      { type: 'control', v: 1, action: 'pause' },
      { type: 'director', v: 1, cmd: 'focus_room', room: 'bridge', cam_index: 1 },
    ]);
  });

  it('关闭码 4401 后用最长退避', () => {
    const c = make();
    c.start();
    last().open();
    last().fail(4401);
    vi.advanceTimersByTime(LIVE.backoffMs[LIVE.backoffMs.length - 1] - 1);
    expect(sockets).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(sockets).toHaveLength(2);
    expect(c.lastClose).toEqual({ code: 4401, reason: '' });
  });

  it('close() 关闭连接并停止重连', () => {
    const c = make();
    c.start();
    const s = goLive();
    c.close();
    expect(s.closed).toBe(1000);
    vi.advanceTimersByTime(120000);
    expect(sockets).toHaveLength(1);
    expect(c.sendVote('EVT_X', 'A', 'u')).toBe(false);
  });
});

describe('resolveStageUrl / readLiveParams', () => {
  it('默认端点、?ws= 覆盖、环境变量次之、非 ws 地址忽略、token 空串视为无', () => {
    expect(readLiveParams('', undefined, false)).toEqual({ url: LIVE.defaultUrl, token: null, role: 'stage' });
    expect(readLiveParams('?ws=ws://127.0.0.1:8775/ws/stage&token=abc', 'ws://env/ws', true)).toEqual({
      url: 'ws://127.0.0.1:8775/ws/stage',
      token: 'abc',
      role: 'debug',
    });
    expect(readLiveParams('?token=', 'wss://env.example/ws/stage', false)).toEqual({ url: 'wss://env.example/ws/stage', token: null, role: 'stage' });
    expect(readLiveParams('?ws=http://evil', 'javascript:x', false).url).toBe(LIVE.defaultUrl);
  });

  it('token 可从 fragment 读，且 # 优先于 ?', () => {
    expect(fragmentToken('#token=s3cret')).toBe('s3cret');
    expect(fragmentToken('#foo=1&token=s3cret')).toBe('s3cret');
    expect(fragmentToken('')).toBeNull();
    expect(fragmentToken('#other=1')).toBeNull();
    expect(readLiveParams('', undefined, false, '#token=from-hash')).toEqual({ url: LIVE.defaultUrl, token: 'from-hash', role: 'stage' });
    // 两个都给时以 fragment 为准（query 那份随后会被 scrub 掉）
    expect(readLiveParams('?token=from-query', undefined, false, '#token=from-hash').token).toBe('from-hash');
    expect(readLiveParams('?token=from-query', undefined, false).token).toBe('from-query');
  });
});
