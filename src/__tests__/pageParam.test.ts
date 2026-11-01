import { describe, expect, it } from 'vitest';
import { entryFromSearch, parsePageParam } from '../pageParam';

const TABLE = { ship: 1, console: 2 };

describe('parsePageParam', () => {
  it.each(['toString', '__proto__', 'constructor', 'hasOwnProperty', 'valueOf', '', 'foo'])('?page=%s → null', (v) => {
    expect(parsePageParam(`?page=${v}`, TABLE)).toBeNull();
  });

  it('缺少参数 → null', () => {
    expect(parsePageParam('', TABLE)).toBeNull();
    expect(parsePageParam('?layout=portrait', TABLE)).toBeNull();
  });

  it.each(['ship', 'console'] as const)('?page=%s → 原值', (v) => {
    expect(parsePageParam(`?page=${v}&debug=1`, TABLE)).toBe(v);
  });
});

describe('entryFromSearch（入口分发）', () => {
  it.each([
    '',
    '?layout=portrait&debug=1',
    '?page=ship',
    '?page=ship&layout=landscape',
    // 已删除的原型壳页面全部回落到舞台
    '?page=live',
    '?page=monitor',
    '?page=director',
    '?page=dev',
    '?page=foo',
    '?page=__proto__',
  ])('%s → 默认 3D 舞台', (q) => {
    expect(entryFromSearch(q)).toBe('stage');
  });

  it('?page=console → 控制台', () => {
    expect(entryFromSearch('?page=console&ws=ws://127.0.0.1:8775/ws/stage')).toBe('console');
  });
});
