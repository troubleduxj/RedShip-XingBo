import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CREW } from '@/ship3d/crew.config';
import { expressionFor, type ExpressionCtx } from '../expression';
import { CONFLICT_EVENTS, EXPRESSIONS, EXPRESSION_RULES, EXPRESSION_STYLE, WARM_EVENTS, WORK_EVENTS } from '../expression.config';
import { PORTRAIT_RETRY_MS, portraitKnown, portraitUrl, probePortrait, resetPortraitCache } from '../portrait';

const base: ExpressionCtx = { tier: 'calm', tokenEdge: false, eventId: null, isActor: false, intent: 'sleep' };
const x = (p: Partial<ExpressionCtx>) => expressionFor({ ...base, ...p });

describe('expressionFor（plan §6.4 有序规则）', () => {
  it('规则表共 8 条，顺序与 plan 一致', () => {
    expect(EXPRESSION_RULES.map((r) => r.expr)).toEqual(['token', 'breaking', 'angry', 'stressed', 'worried', 'focused', 'warm', 'neutral']);
  });

  it('1 token_edge 为 true → token（压过 critical / 冲突）', () => {
    expect(x({ tokenEdge: true })).toBe('token');
    expect(x({ tokenEdge: true, tier: 'critical', eventId: CONFLICT_EVENTS[0], isActor: true })).toBe('token');
  });

  it('2 critical → breaking（压过冲突事件）', () => {
    expect(x({ tier: 'critical' })).toBe('breaking');
    expect(x({ tier: 'critical', eventId: 'EVT_ARMORY_REQUEST', isActor: true })).toBe('breaking');
  });

  it('3 冲突事件 + actor + tier ≥ elevated → angry；任一条件不满足则不是', () => {
    for (const ev of CONFLICT_EVENTS) {
      expect(x({ eventId: ev, isActor: true, tier: 'elevated' })).toBe('angry');
      expect(x({ eventId: ev, isActor: true, tier: 'high' })).toBe('angry');
    }
    expect(x({ eventId: 'EVT_VAULT_DEBATE', isActor: false, tier: 'high' })).toBe('stressed');
    expect(x({ eventId: 'EVT_VAULT_DEBATE', isActor: true, tier: 'calm', intent: 'event' })).toBe('neutral');
    expect(x({ eventId: 'EVT_ENGINE_OVERLOAD', isActor: true, tier: 'elevated' })).toBe('worried');
  });

  it('4 high → stressed', () => {
    expect(x({ tier: 'high', intent: 'work' })).toBe('stressed');
  });

  it('5 elevated → worried', () => {
    expect(x({ tier: 'elevated', intent: 'meal' })).toBe('worried');
  });

  it('6 work / duty 或工作类事件 → focused', () => {
    expect(x({ intent: 'work' })).toBe('focused');
    expect(x({ intent: 'duty' })).toBe('focused');
    for (const ev of WORK_EVENTS) expect(x({ eventId: ev, intent: 'event' })).toBe('focused');
    // 工作类事件压过用餐意图（规则 6 在 7 之前）
    expect(x({ eventId: 'MICRO_NIGHT_WATCH', intent: 'meal' })).toBe('focused');
  });

  it('7 meal / rest 或晚餐事件 → warm', () => {
    expect(x({ intent: 'meal' })).toBe('warm');
    expect(x({ intent: 'rest' })).toBe('warm');
    for (const ev of WARM_EVENTS) expect(x({ eventId: ev, intent: 'event' })).toBe('warm');
  });

  it('8 其余 → neutral', () => {
    expect(x({})).toBe('neutral');
    expect(x({ intent: 'event', eventId: 'MICRO_MEDBAY_ROUND' })).toBe('neutral');
  });

  it('8 种表情的中文名、色调互不相同（占位可区分）', () => {
    expect(new Set(EXPRESSIONS.map((e) => EXPRESSION_STYLE[e].zh)).size).toBe(8);
    expect(new Set(EXPRESSIONS.map((e) => EXPRESSION_STYLE[e].tint)).size).toBe(8);
    expect(new Set(EXPRESSIONS.map((e) => EXPRESSION_STYLE[e].glyph)).size).toBe(8);
  });
});

describe('portrait 命名与 art/portraits/portrait_prompts.md 一致', () => {
  const md = readFileSync(resolve(process.cwd(), 'art/portraits/portrait_prompts.md'), 'utf8');

  it('表情后缀表 = Expression 的 8 个值（同序）', () => {
    const sec = md.slice(md.indexOf('## 2.'), md.indexOf('## 3.'));
    const suffixes = sec
      .split(/\r?\n/)
      .map((l) => /^\|\s*([a-z]+)\s*\|/.exec(l)?.[1])
      .filter((s): s is string => !!s);
    expect(suffixes).toEqual([...EXPRESSIONS]);
  });

  it('角色 id = 6 名船员；每人 8 个表情段落', () => {
    const ids = [...md.matchAll(/^### .+?·\s*([a-z_]+)\s*·/gm)].map((m) => m[1]);
    expect(ids).toEqual(CREW.map((c) => c.id));
    const blocks = md.split(/^### /m).filter((b) => /·\s*[a-z_]+\s*·/.test(b.split('\n')[0]));
    expect(blocks).toHaveLength(6);
    for (const b of blocks) {
      const keys = [...b.matchAll(/^- ([a-z]+): /gm)].map((m) => m[1]);
      expect(keys).toEqual([...EXPRESSIONS]);
    }
  });

  it('portraitUrl = /portraits/<id>_<expr>.png（6 × 8），与交付命名示例一致', () => {
    expect(md).toContain('`<角色id>_<表情>.png`');
    expect(md).toContain(portraitUrl('zhou_shenxing', 'neutral').replace('/portraits/', ''));
    const urls = CREW.flatMap((c) => EXPRESSIONS.map((e) => portraitUrl(c.id, e)));
    expect(urls).toHaveLength(48);
    expect(new Set(urls).size).toBe(48);
    for (const c of CREW) for (const e of EXPRESSIONS) expect(portraitUrl(c.id, e)).toBe(`/portraits/${c.id}_${e}.png`);
  });

  it('probePortrait：同一 URL 只探测一次，结果缓存', async () => {
    resetPortraitCache();
    let made = 0;
    const make = () => {
      made++;
      const img = { onload: null as null | (() => void), onerror: null as null | (() => void), set src(_v: string) { queueMicrotask(() => img.onerror?.()); } };
      return img as unknown as HTMLImageElement;
    };
    const url = portraitUrl('lu_ye', 'angry');
    expect(portraitKnown(url)).toBeUndefined();
    const [a, b] = await Promise.all([probePortrait(url, make), probePortrait(url, make)]);
    expect(a).toBe(false);
    expect(b).toBe(false);
    expect(await probePortrait(url, make)).toBe(false);
    expect(made).toBe(1);
    expect(portraitKnown(url)).toBe(false);
  });

  /** 假 Image：按 results 依次返回成功 / 失败，记录创建次数 */
  function fakeImages(results: boolean[]) {
    const s = { made: 0 };
    const make = () => {
      const ok = results[Math.min(s.made, results.length - 1)];
      s.made++;
      const img = { onload: null as null | (() => void), onerror: null as null | (() => void), set src(_v: string) { queueMicrotask(() => (ok ? img.onload?.() : img.onerror?.())); } };
      return img as unknown as HTMLImageElement;
    };
    return { s, make };
  }

  it('probePortrait：失败 PORTRAIT_RETRY_MS 内不重发，过期后重探，成功后永久缓存（P6 D4）', async () => {
    resetPortraitCache();
    const { s, make } = fakeImages([false, true]);
    const url = portraitUrl('lin_zhiwan', 'stressed');
    const t0 = 1_000_000;
    expect(await probePortrait(url, make, t0)).toBe(false);
    expect(await probePortrait(url, make, t0 + PORTRAIT_RETRY_MS - 1)).toBe(false);
    expect(s.made).toBe(1);
    expect(portraitKnown(url, t0 + PORTRAIT_RETRY_MS - 1)).toBe(false);
    // 过期：同步取值先回 undefined（组件显示占位），再重探
    expect(portraitKnown(url, t0 + PORTRAIT_RETRY_MS)).toBeUndefined();
    expect(await probePortrait(url, make, t0 + PORTRAIT_RETRY_MS)).toBe(true);
    expect(s.made).toBe(2);
    expect(portraitKnown(url, t0 + 10 * PORTRAIT_RETRY_MS)).toBe(true);
    expect(await probePortrait(url, make, t0 + 10 * PORTRAIT_RETRY_MS)).toBe(true);
    expect(s.made).toBe(2);
  });

  it('probePortrait：成功结果不会重探', async () => {
    resetPortraitCache();
    const { s, make } = fakeImages([true]);
    const url = portraitUrl('a_li', 'token');
    expect(await probePortrait(url, make, 0)).toBe(true);
    expect(await probePortrait(url, make, 24 * 3600 * 1000)).toBe(true);
    expect(s.made).toBe(1);
  });
});
