/* URL ?page= 解析：只接受 table 的自有键，拒绝 toString / __proto__ 等原型链上的键 */

/** 原型壳页面（Mock 引擎） */
export type PageId = 'director' | 'dev' | 'ship';
export type PrototypePageId = Exclude<PageId, 'ship'>;

/** 入口：stage = 默认 3D 舞台；console = 导播控制台（WS）；其余为原型壳初始页 */
export type Entry = { kind: 'stage' } | { kind: 'console' } | { kind: 'prototype'; page: PrototypePageId };

const ENTRY_PAGES = { ship: true, console: true, director: true, dev: true } as const;

export function parsePageParam<T extends object>(search: string, table: T): keyof T | null {
  const v = new URLSearchParams(search).get('page');
  if (!v || !Object.hasOwn(table, v)) return null;
  return v as keyof T;
}

/** 入口分发：无参数 / 非法值 / ship → 舞台；console → 控制台；director|dev → 原型壳 */
export function entryFromSearch(search: string): Entry {
  const page = parsePageParam(search, ENTRY_PAGES);
  if (page === 'console') return { kind: 'console' };
  if (page === 'director' || page === 'dev') return { kind: 'prototype', page };
  return { kind: 'stage' };
}
