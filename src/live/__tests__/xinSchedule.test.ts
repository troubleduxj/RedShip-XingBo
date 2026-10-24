import { describe, expect, it } from 'vitest';
import type { LiveEventState, XinEntry } from '../liveStore';
import type { XinBody } from '../protocol';
import { visibleText } from '../typewriter';
import { LIVE } from '../live.config';
import { createXinRun, PLAYED_MAX, STALL_MS, xinTick, type XinRun, type XinSource } from '../xinSchedule';

const cfg = { xinCps: 24, xinLingerMs: 4000, xinBacklog: 3 };
const FRAME = 50;

function xin(key: number, kind: XinBody['kind'], text: string, extra: Partial<XinEntry> = {}): XinEntry {
  return { key, at: 0, kind, text, final: true, ...extra };
}

function previewEvent(round: number, broadcast: string, final: boolean): LiveEventState {
  return { round, stage: 'preview', narration: { broadcast, narration: '', final, fallback: false, attempt: 1 } } as LiveEventState;
}

/** 逐帧推进，记录每次换上来的条目 id（null 不记），返回结束时刻 */
function play(run: XinRun, src: XinSource, from: number, ms: number, log: string[]): number {
  let t = from;
  for (const end = from + ms; t < end; t += FRAME) {
    const shown = xinTick(run, src, t, FRAME, cfg);
    if (shown && shown.spoken === '') log.push(shown.id);
  }
  return t;
}

describe('「薪」播报排期 xinTick', () => {
  it('result 播放中预告插队，之后排队的 system / alert 仍按顺序播出（P5-R8）', () => {
    const run = createXinRun();
    const log: string[] = [];
    const src: XinSource = { connection: 'live', snapshots: 1, xin: [], event: null };
    let t = play(run, src, 0, 200, log);

    // 第 1 回合结果开播
    src.xin = [xin(2, 'result', '船长的选择：A. 老周，继续抢修。（观众投票）')];
    t = play(run, src, t, 1000, log);
    expect(run.id).toBe('k2');

    // 同一批推送：system、alert 排在后面；第 2 回合预告流式插队
    src.xin = [...src.xin, xin(3, 'system', '第1回合 · 舰时 06:30'), xin(4, 'alert', '陆野压力进入临界')];
    src.event = previewEvent(2, '警示灯在动力舱', false);
    t = play(run, src, t, 2000, log);
    expect(run.id).toBe('preview-2');

    // 预告的真实 xin 到达（key 更大、同 stream_id），final 后整条替换
    src.xin = [...src.xin, xin(8, 'preview', '警示灯在动力舱一明一灭，老周还在抢修。', { stream_id: 'preview-2' })];
    src.event = previewEvent(2, '警示灯在动力舱一明一灭，老周还在抢修。', true);
    t = play(run, src, t, 40000, log);

    expect(log).toEqual(['k2', 'preview-2', 'k3', 'k4']);
    expect(run.id).toBeNull();
    expect(run.shownId).toBeNull();
  });

  it('预告虚拟条目被真实 xin 接替时接着打，不从头重打', () => {
    const run = createXinRun();
    const log: string[] = [];
    const src: XinSource = { connection: 'live', snapshots: 1, xin: [], event: previewEvent(3, '舱门', false) };
    let t = play(run, src, 0, 1000, log);
    expect(visibleText(run.tw)).toBe('舱门');

    src.xin = [xin(5, 'preview', '舱门缓缓打开', { stream_id: 'preview-3', final: false })];
    xinTick(run, src, t, 0, cfg);
    expect(run.id).toBe('preview-3');
    expect(visibleText(run.tw)).toBe('舱门');
    play(run, src, t, 1000, log);
    expect(visibleText(run.tw)).toBe('舱门缓缓打开');
    expect(log).toEqual(['preview-3']);
  });

  it('（重）连接快照只补播最后一条历史播报', () => {
    const run = createXinRun();
    const log: string[] = [];
    const src: XinSource = { connection: 'live', snapshots: 1, xin: [xin(1, 'system', '甲'), xin(2, 'system', '乙'), xin(3, 'result', '丙')], event: null };
    play(run, src, 0, 20000, log);
    expect(log).toEqual(['k3']);
  });

  it('待播超过 backlog 时跳到最近几条', () => {
    const run = createXinRun();
    const log: string[] = [];
    const src: XinSource = { connection: 'live', snapshots: 1, xin: [], event: null };
    let t = play(run, src, 0, 100, log);
    src.xin = [1, 2, 3, 4, 5].map((k) => xin(k, 'system', `第${k}条`));
    play(run, src, t, 60000, log);
    expect(log).toEqual(['k3', 'k4', 'k5']);
  });

  it('流式条目停滞超过 STALL_MS 后放弃，换下一条', () => {
    const run = createXinRun();
    const log: string[] = [];
    const src: XinSource = { connection: 'live', snapshots: 1, xin: [], event: null };
    let t = play(run, src, 0, 100, log);
    src.xin = [xin(1, 'system', '流式未完', { stream_id: 's1', final: false })];
    t = play(run, src, t, 1000, log);
    src.xin = [...src.xin, xin(2, 'system', '下一条')];
    t = play(run, src, t, STALL_MS - 2000, log);
    expect(run.id).toBe('s1');
    play(run, src, t, cfg.xinLingerMs + 4000, log);
    expect(log).toEqual(['s1', 'k2']);
  });

  it('连续两个回合都在 result 播放中被预告插队，两回合排队的 system / alert 全部按顺序播出（P6-R8）', () => {
    const run = createXinRun();
    const log: string[] = [];
    const src: XinSource = { connection: 'live', snapshots: 1, xin: [], event: null };
    let t = play(run, src, 0, 200, log);
    let key = 1;
    for (const round of [2, 3]) {
      const r = key++;
      src.xin = [...src.xin, xin(r, 'result', `第${round - 1}回合船长的选择：A。`)];
      t = play(run, src, t, 500, log);
      expect(run.id).toBe(`k${r}`);
      const s = key++;
      const a = key++;
      src.xin = [...src.xin, xin(s, 'system', `第${round - 1}回合 · 舰时`), xin(a, 'alert', `压力告警${round}`)];
      src.event = previewEvent(round, '警示灯', false);
      t = play(run, src, t, 1000, log);
      expect(run.id).toBe(`preview-${round}`);
      const p = key++;
      src.xin = [...src.xin, xin(p, 'preview', '警示灯一明一灭。', { stream_id: `preview-${round}` })];
      src.event = previewEvent(round, '警示灯一明一灭。', true);
      t = play(run, src, t, 30000, log);
      src.event = null;
    }
    expect(log).toEqual(['k1', 'preview-2', 'k2', 'k3', 'k5', 'preview-3', 'k6', 'k7']);
    expect(run.id).toBeNull();
  });

  it('被预告打断的 result 在预告结束后不重播（P6-R8）', () => {
    const run = createXinRun();
    const log: string[] = [];
    const src: XinSource = { connection: 'live', snapshots: 1, xin: [], event: null };
    let t = play(run, src, 0, 200, log);
    src.xin = [xin(1, 'result', '船长的选择：B. 林知晚，封闭舱门。（观众投票）')];
    t = play(run, src, t, 300, log);
    expect(run.id).toBe('k1');
    src.event = previewEvent(2, '舱压告警', true);
    t = play(run, src, t, 20000, log);
    src.event = null;
    play(run, src, t, 20000, log);
    expect(log).toEqual(['k1', 'preview-2']);
    expect(log.filter((id) => id === 'k1')).toHaveLength(1);
  });

  it('长时间直播：played 剪枝后不超过 PLAYED_MAX + 1，无重播、无漏播（P6-R8）', () => {
    const run = createXinRun();
    const log: string[] = [];
    const src: XinSource = { connection: 'live', snapshots: 1, xin: [], event: null };
    let t = play(run, src, 0, 200, log);
    const expected: string[] = [];
    let key = 1;
    let maxPlayed = 0;
    for (let round = 1; round <= 300; round++) {
      const s = key++;
      const r = key++;
      // 与 liveStore 的 cap 一致：只留最近 LIVE.xinMax 条
      src.xin = [...src.xin, xin(s, 'system', `第${round}回合`), xin(r, 'result', `选择${round}`)].slice(-LIVE.xinMax);
      expected.push(`k${s}`, `k${r}`);
      for (const end = t + 12000; t < end; t += FRAME) {
        const shown = xinTick(run, src, t, FRAME, cfg);
        if (shown && shown.spoken === '') log.push(shown.id);
        maxPlayed = Math.max(maxPlayed, run.played.size);
      }
    }
    expect(maxPlayed).toBeLessThanOrEqual(PLAYED_MAX + 1);
    expect(run.played.size).toBeLessThanOrEqual(PLAYED_MAX + 1);
    expect(new Set(log).size).toBe(log.length);
    expect(log).toEqual(expected);
  });

  it('剪枝过的 run 遇到重连快照：只补播最后一条，不重播旧条目（P6-R8）', () => {
    const run = createXinRun();
    const log: string[] = [];
    const src: XinSource = { connection: 'live', snapshots: 1, xin: [], event: null };
    let t = play(run, src, 0, 200, log);
    let key = 1;
    for (let round = 1; round <= 60; round++) {
      src.xin = [...src.xin, xin(key++, 'system', `第${round}回合`), xin(key++, 'result', `选择${round}`)].slice(-LIVE.xinMax);
      t = play(run, src, t, 12000, log);
    }
    expect(run.played.size).toBeLessThanOrEqual(PLAYED_MAX + 1);
    const before = log.length;
    // 断线 → 重连：快照带回最近 20 条历史播报，store 重新编 key（与 liveStore snapshot 分支一致）
    src.connection = 'reconnecting';
    src.snapshots += 1;
    src.xin = src.xin.map((x) => ({ ...x, key: key++ }));
    src.connection = 'live';
    play(run, src, t, 40000, log);
    expect(log.slice(before)).toEqual([`k${key - 1}`]);
  });

  it('断开（local）时清空显示并停播', () => {
    const run = createXinRun();
    const src: XinSource = { connection: 'live', snapshots: 1, xin: [], event: null };
    xinTick(run, src, 0, FRAME, cfg);
    src.xin = [xin(1, 'system', '在播')];
    expect(xinTick(run, src, 50, FRAME, cfg)?.id).toBe('k1');
    src.connection = 'local';
    expect(xinTick(run, src, 100, FRAME, cfg)).toBeNull();
    expect(run.id).toBeNull();
    expect(xinTick(run, src, 150, FRAME, cfg)).toBeUndefined();
  });
});
