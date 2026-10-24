/* ============================================================
   「薪」播报排期（plan §6.6，从 LiveXin 的 rAF 循环抽出，可单测）：
   - xinItems：待播条目 = 真实播报 + 事件预告流式虚拟条目（对应 xin 到达前先播）。
   - xinTick：每帧推进一次，决定当前播哪条、打字机进度、何时收尾换下一条；
     返回 show（要显示的条目，null = 清空，undefined = 不变）。DOM 写入留在组件里。
   规则：
   - 每次（重）连接的快照：历史播报只补播最后一条。
   - 事件预告流式条目插队（打断正在播的非预告条目）；插队不抬高 run.key，
     所以排在它前面还没播的条目（如上一回合的 system / alert）之后仍会按顺序播出。
   - 一条打完：final（或流式停滞 STALL_MS）后停留 TYPEWRITER.xinLingerMs 再出下一条。
   - 待播超过 TYPEWRITER.xinBacklog 条时跳到最近几条。
   - run.played 超过 PLAYED_MAX 时剪掉已不在待播列表里的 id（store 的 xin 上限 LIVE.xinMax）。
   ============================================================ */
import { TYPEWRITER } from './live.config';
import type { LiveState } from './liveStore';
import type { XinBody } from './protocol';
import { createTypewriter, isDone, step, update, type TypewriterState } from './typewriter';

export interface XinItem {
  id: string;
  key: number;
  kind: XinBody['kind'];
  text: string;
  final: boolean;
  virtual: boolean;
}

export type XinSource = Pick<LiveState, 'connection' | 'snapshots' | 'xin' | 'event'>;

export interface XinShown {
  id: string;
  kind: XinBody['kind'];
  /** 读屏用的完整文本（打完才填） */
  spoken: string;
}

export interface XinRun {
  id: string | null;
  key: number;
  tw: TypewriterState;
  doneAt: number;
  grewAt: number;
  lastKey: number;
  lastSnap: number;
  played: Set<string>;
  /** 当前显示中的条目 id（show 的结果） */
  shownId: string | null;
}

export type XinConfig = Pick<typeof TYPEWRITER, 'xinCps' | 'xinLingerMs' | 'xinBacklog'>;

/** 流式条目打完后最多再等这么久没有新字就放弃（ms） */
export const STALL_MS = 10000;

/** run.played 超过这么多条时剪枝，只保留当前待播列表里的 id（长时间直播不无界增长） */
export const PLAYED_MAX = 64;

export function isLiveConn(c: LiveState['connection']): boolean {
  return c === 'live' || c === 'reconnecting';
}

/** 待播条目：真实播报 + 事件预告流式虚拟条目 */
export function xinItems(s: Pick<LiveState, 'xin' | 'event'>): XinItem[] {
  const out: XinItem[] = s.xin.map((x) => ({ id: x.stream_id ?? `k${x.key}`, key: x.key, kind: x.kind, text: x.text, final: x.final, virtual: false }));
  const e = s.event;
  if (e && e.stage === 'preview' && e.narration.broadcast) {
    const id = `preview-${e.round}`;
    if (!out.some((x) => x.id === id)) out.push({ id, key: Number.MAX_SAFE_INTEGER, kind: 'preview', text: e.narration.broadcast, final: e.narration.final, virtual: true });
  }
  return out;
}

export function createXinRun(): XinRun {
  return { id: null, key: 0, tw: createTypewriter(), doneAt: 0, grewAt: 0, lastKey: 0, lastSnap: -1, played: new Set(), shownId: null };
}

/**
 * 推进一帧（就地修改 run）。t = 单调时钟 ms，dt = 距上一帧 ms。
 * 返回 show：undefined = 显示不变；null = 清空；否则换成该条目。
 */
export function xinTick(run: XinRun, st: XinSource, t: number, dt: number, cfg: XinConfig = TYPEWRITER): XinShown | null | undefined {
  let out: XinShown | null | undefined;
  const show = (v: XinShown | null) => {
    run.shownId = v?.id ?? null;
    out = v;
  };
  if (!isLiveConn(st.connection)) {
    if (run.shownId) show(null);
    run.id = null;
    return out;
  }
  if (st.snapshots !== run.lastSnap) {
    run.lastSnap = st.snapshots;
    run.lastKey = st.xin.length > 1 ? st.xin[st.xin.length - 2].key : 0;
    run.id = null;
  }
  const list = xinItems(st);
  let entry = run.id ? list.find((x) => x.id === run.id) : undefined;
  const virt = list.find((x) => x.virtual);
  if (virt && !run.played.has(virt.id) && run.id !== virt.id && !(entry && entry.kind === 'preview')) {
    run.id = null;
    entry = undefined;
  }
  if (run.id && entry) {
    const before = run.tw.chars.length;
    run.tw = update(run.tw, entry.text);
    if (run.tw.chars.length !== before) run.grewAt = t;
  }
  const finished = run.id !== null && isDone(run.tw) && (!entry || entry.final || t - run.grewAt > STALL_MS);
  if (finished) {
    if (!run.doneAt) {
      run.doneAt = t;
      if (run.shownId) show({ id: run.id!, kind: entry?.kind ?? 'system', spoken: run.tw.chars.join('') });
    }
    if (t - run.doneAt >= cfg.xinLingerMs) {
      run.lastKey = Math.max(run.lastKey, run.key);
      run.id = null;
    }
  }
  if (!run.id) {
    let next: XinItem | undefined;
    if (virt && !run.played.has(virt.id)) next = virt;
    else {
      const pending = list.filter((x) => !x.virtual && x.key > run.lastKey && !run.played.has(x.id));
      next = pending.length > cfg.xinBacklog ? pending[pending.length - cfg.xinBacklog] : pending[0];
    }
    if (next) {
      run.id = next.id;
      run.key = next.virtual ? run.lastKey : next.key;
      run.tw = createTypewriter(next.text);
      run.doneAt = 0;
      run.grewAt = t;
      run.played.add(next.id);
      if (run.played.size > PLAYED_MAX) {
        // 不在当前列表里的条目不可能再被选中，删掉不改变排期
        const keep = new Set(list.map((x) => x.id));
        keep.add(next.id);
        for (const id of run.played) if (!keep.has(id)) run.played.delete(id);
      }
      show({ id: next.id, kind: next.kind, spoken: '' });
    } else if (run.shownId) {
      show(null);
    }
  }
  if (run.id) run.tw = step(run.tw, dt, cfg.xinCps);
  return out;
}
