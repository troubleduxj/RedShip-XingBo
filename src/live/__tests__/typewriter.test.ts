import { describe, expect, it } from 'vitest';
import { append, createTypewriter, isDone, replace, step, typingMs, update, visibleText } from '../typewriter';

describe('typewriter', () => {
  it('step：按速率推进，不足一字的进度累积', () => {
    let s = createTypewriter('第一回合舰时');
    s = step(s, 100, 24); // 2.4 字
    expect(s.shown).toBe(2);
    expect(s.carry).toBeCloseTo(0.4);
    s = step(s, 25, 24); // +0.6 → 3
    expect(s.shown).toBe(3);
    expect(visibleText(s)).toBe('第一回');
    s = step(s, 10_000, 24);
    expect(isDone(s)).toBe(true);
    expect(visibleText(s)).toBe('第一回合舰时');
    expect(step(s, 100, 24)).toBe(s);
  });

  it('dt ≤ 0 不前进', () => {
    const s = createTypewriter('abc');
    expect(step(s, -50, 24).shown).toBe(0);
  });

  it('按码点计数，不切开代理对', () => {
    let s = createTypewriter('𝄞信𝄞');
    s = step(s, 1000 / 24, 24);
    expect(visibleText(s)).toBe('𝄞');
  });

  it('append：流式追加，已显示部分不变', () => {
    let s = step(createTypewriter('舰桥'), 1000, 24);
    expect(isDone(s)).toBe(true);
    s = append(s, '警报');
    expect(isDone(s)).toBe(false);
    expect(visibleText(s)).toBe('舰桥');
    expect(append(s, '')).toBe(s);
  });

  it('replace：保留与已显示部分的公共前缀，其余重打', () => {
    let s = step(createTypewriter('舰桥收到求救'), 4 * (1000 / 24), 24);
    expect(visibleText(s)).toBe('舰桥收到');
    s = replace(s, '舰桥截获求救信号');
    expect(visibleText(s)).toBe('舰桥');
    expect(s.chars.join('')).toBe('舰桥截获求救信号');
    // 已显示部分完全保留时 carry 不清
    const t = replace(step(createTypewriter('abcd'), 50, 24), 'abcdef');
    expect(t.shown).toBe(1);
  });

  it('update：前缀相同 → append；否则 replace；相同 → 原对象', () => {
    const s = step(createTypewriter('事件'), 1000, 24);
    expect(update(s, '事件')).toBe(s);
    const a = update(s, '事件预告');
    expect(a.shown).toBe(2);
    expect(a.chars.join('')).toBe('事件预告');
    const r = update(a, '决议');
    expect(r.shown).toBe(0);
  });

  it('typingMs', () => {
    expect(typingMs('一二三', 18)).toBeCloseTo(166.67, 1);
  });
});
