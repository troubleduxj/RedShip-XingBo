import { describe, expect, it } from 'vitest';
import { fixtureFiles, serverFixture } from '@/live/__tests__/fixtures';
import { INITIAL_LIVE_STATE, liveReducer } from '@/live/liveStore';
import { parseServerMessage, type ServerMessage } from '@/live/protocol';
import { EMPTY_LOG, appendMsg, closeZh, connInfo, highlightJson, msgSummary, stateForJson } from '../devModel';

describe('appendMsg', () => {
  it('按到达顺序追加并按类型计数', () => {
    let log = appendMsg(EMPTY_LOG, serverFixture('hello_ack'), 1, 10);
    log = appendMsg(log, serverFixture('snapshot'), 2, 10);
    log = appendMsg(log, serverFixture('xin'), 3, 10);
    expect(log.entries.map((e) => e.type)).toEqual(['hello_ack', 'snapshot', 'xin']);
    expect(log.entries.map((e) => e.n)).toEqual([1, 2, 3]);
    expect(log.counts).toEqual({ hello_ack: 1, snapshot: 1, xin: 1 });
  });

  it('超过上限丢最旧的，编号继续递增', () => {
    let log = EMPTY_LOG;
    for (let i = 0; i < 5; i++) log = appendMsg(log, serverFixture('xin'), i, 3);
    expect(log.entries.map((e) => e.n)).toEqual([3, 4, 5]);
    expect(log.counts.xin).toBe(5);
  });

  it('pong 只计数不入列', () => {
    const log = appendMsg(EMPTY_LOG, serverFixture('pong'), 1, 10);
    expect(log.entries).toEqual([]);
    expect(log.counts.pong).toBe(1);
  });
});

describe('msgSummary', () => {
  it.each(fixtureFiles('server').map((f) => [f.name, f.text] as const))('%s 有摘要且不抛错', (name, text) => {
    const m = parseServerMessage(text) as ServerMessage;
    expect(m).not.toBeNull();
    const line = msgSummary(m);
    if (m.type === 'pong') expect(line).toBe('');
    else expect(line.length).toBeGreaterThan(0);
    expect(name).toContain(m.type);
  });

  it('error 带 code 与 detail', () => {
    expect(msgSummary({ ...serverFixture('error'), code: 'forbidden', detail: 'needs debug' })).toBe('forbidden: needs debug');
  });
});

describe('connInfo / closeZh', () => {
  it('没有客户端时给安全默认值', () => {
    expect(connInfo(null, 'ws://x/ws/stage', 0)).toEqual({ state: 'connecting', url: 'ws://x/ws/stage', attempts: 0, lastSeq: 0, lastClose: null, silenceMs: null });
  });

  it('距上条消息按 now 计算', () => {
    const c = { state: 'live' as const, attempts: 2, lastSeq: 40, lastClose: null, lastMessageAt: 1000 };
    expect(connInfo(c, null, 3500).silenceMs).toBe(2500);
  });

  it.each([
    [null, '—'],
    [{ code: null, reason: 'silence' }, '客户端主动断开：silence'],
    [{ code: 4401, reason: '' }, '4401 鉴权失败（token 缺失或错误）'],
    [{ code: 1013, reason: 'busy' }, '1013 服务繁忙（连接数满 / 发送队列溢出） · busy'],
    [{ code: 4999, reason: '' }, '4999'],
  ] as const)('%j → %s', (close, zh) => {
    expect(closeZh(close)).toBe(zh);
  });
});

describe('stateForJson', () => {
  const s = liveReducer(INITIAL_LIVE_STATE, { kind: 'message', msg: serverFixture('snapshot'), at: 1 });

  it('带上 state_hash，去掉内部 nextKey / phaseAt', () => {
    const j = stateForJson(s);
    expect(j.stateHash).toBe(serverFixture('snapshot').state_hash);
    expect(j).not.toHaveProperty('nextKey');
    expect(j).not.toHaveProperty('phaseAt');
  });

  it('长列表截断并注明总数；Infinity 不截', () => {
    const pairs = (stateForJson(s, 8).affinity as { pairs: unknown[] }).pairs;
    expect(pairs).toHaveLength(9);
    expect(pairs[8]).toBe('…共 30 条');
    expect((stateForJson(s, Infinity).affinity as { pairs: unknown[] }).pairs).toHaveLength(30);
  });
});

describe('highlightJson', () => {
  it('转义 HTML，再给键 / 字符串 / 数字 / 布尔 / null 上色', () => {
    const html = highlightJson({ a: '<b>', n: 1.5, t: true, z: null });
    expect(html).not.toContain('<b>');
    expect(html).toContain('&lt;b&gt;');
    expect(html).toContain('<span class="jx-key">"a":</span>');
    expect(html).toContain('<span class="jx-num">1.5</span>');
    expect(html).toContain('<span class="jx-bool">true</span>');
    expect(html).toContain('<span class="jx-null">null</span>');
  });
});
