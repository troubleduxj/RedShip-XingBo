import { describe, expect, it } from 'vitest';
import { entryFromSearch, parsePageParam } from '../pageParam';

const TABLE = { watch: 0, ship: 1, console: 2, experience: 3 };

describe('parsePageParam', () => {
  it.each(['toString', '__proto__', 'constructor', 'hasOwnProperty', 'valueOf', '', 'foo'])('?page=%s → null', (v) => {
    expect(parsePageParam(`?page=${v}`, TABLE)).toBeNull();
  });

  it('缺少参数 → null', () => {
    expect(parsePageParam('', TABLE)).toBeNull();
    expect(parsePageParam('?layout=portrait', TABLE)).toBeNull();
  });

  it.each(['watch', 'ship', 'console', 'experience'] as const)('?page=%s → 原值', (v) => {
    expect(parsePageParam(`?page=${v}&debug=1`, TABLE)).toBe(v);
  });
});

describe('entryFromSearch（入口分发）', () => {
  it.each(['', '?', '?utm_source=invite', '?page=watch'])('%s → 观众席', (q) => {
    expect(entryFromSearch(q)).toBe('watch');
  });

  it.each(['?page=experience', '?page=experience&layout=portrait&live=0'])('%s → 保留互动序章', (q) => {
    expect(entryFromSearch(q)).toBe('experience');
  });

  it.each([
    '?layout=portrait&debug=1',
    '?debug=1',
    '?ws=ws://127.0.0.1:8775/ws/stage',
    '?token=local-test',
    '?live=0',
    '?director=1',
    '?interior=v2',
    '?voice=1',
    '?page=ship',
    '?page=ship&layout=landscape',
    '?page=',
    // 已删除的原型壳页面全部回落到舞台
    '?page=live',
    '?page=monitor',
    '?page=director',
    '?page=dev',
    '?page=foo',
    '?page=__proto__',
    '?page=toString',
  ])('%s → 兼容 3D 舞台入口', (q) => {
    expect(entryFromSearch(q)).toBe('stage');
  });

  it('?page=console → 控制台', () => {
    expect(entryFromSearch('?page=console&ws=ws://127.0.0.1:8775/ws/stage')).toBe('console');
  });
});
