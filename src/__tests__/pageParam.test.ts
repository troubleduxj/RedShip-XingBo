import { describe, expect, it } from 'vitest';
import { entryFromSearch, parsePageParam } from '../pageParam';

const TABLE = { director: 1, dev: 2, ship: 3 };

describe('parsePageParam', () => {
  it.each(['toString', '__proto__', 'constructor', 'hasOwnProperty', 'valueOf', '', 'foo'])('?page=%s → null', (v) => {
    expect(parsePageParam(`?page=${v}`, TABLE)).toBeNull();
  });

  it('缺少参数 → null', () => {
    expect(parsePageParam('', TABLE)).toBeNull();
    expect(parsePageParam('?layout=portrait', TABLE)).toBeNull();
  });

  it.each(['ship', 'dev', 'director'] as const)('?page=%s → 原值', (v) => {
    expect(parsePageParam(`?page=${v}&debug=1`, TABLE)).toBe(v);
  });
});

describe('entryFromSearch（入口分发）', () => {
  it.each(['', '?layout=portrait&debug=1', '?page=ship', '?page=ship&layout=landscape', '?page=live', '?page=monitor', '?page=foo', '?page=__proto__'])(
    '%s → 默认 3D 舞台',
    (q) => {
      expect(entryFromSearch(q)).toEqual({ kind: 'stage' });
    },
  );

  it('?page=console → 控制台', () => {
    expect(entryFromSearch('?page=console&ws=ws://127.0.0.1:8775/ws/stage')).toEqual({ kind: 'console' });
  });

  it.each(['director', 'dev'] as const)('?page=%s → 原型壳', (v) => {
    expect(entryFromSearch(`?page=${v}`)).toEqual({ kind: 'prototype', page: v });
  });
});
