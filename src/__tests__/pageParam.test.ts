import { describe, expect, it } from 'vitest';
import { parsePageParam, prototypePageParam } from '../pageParam';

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

describe('prototypePageParam（入口分发）', () => {
  it.each(['', '?layout=portrait&debug=1', '?page=ship', '?page=ship&layout=landscape', '?page=foo', '?page=__proto__'])('%s → null（默认 3D 舞台）', (q) => {
    expect(prototypePageParam(q)).toBeNull();
  });

  it.each(['live', 'monitor', 'director', 'dev'] as const)('?page=%s → 原型壳', (v) => {
    expect(prototypePageParam(`?page=${v}`)).toBe(v);
  });
});
