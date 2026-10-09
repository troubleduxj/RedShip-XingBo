import { describe, expect, it } from 'vitest';
import { parsePageParam } from '../pageParam';

const TABLE = { live: 1, monitor: 2, director: 3, dev: 4, ship: 5 };

describe('parsePageParam', () => {
  it.each(['toString', '__proto__', 'constructor', 'hasOwnProperty', 'valueOf', '', 'foo'])('?page=%s → null', (v) => {
    expect(parsePageParam(`?page=${v}`, TABLE)).toBeNull();
  });

  it('缺少参数 → null', () => {
    expect(parsePageParam('', TABLE)).toBeNull();
    expect(parsePageParam('?layout=portrait', TABLE)).toBeNull();
  });

  it.each(['ship', 'dev', 'live'] as const)('?page=%s → 原值', (v) => {
    expect(parsePageParam(`?page=${v}&debug=1`, TABLE)).toBe(v);
  });
});
