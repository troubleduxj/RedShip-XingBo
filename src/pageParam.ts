/* URL ?page= 解析：只接受 table 的自有键，拒绝 toString / __proto__ 等原型链上的键 */

/** 入口：stage = 默认 3D 舞台（OBS 源）；console = 导播控制台 */
export type Entry = 'stage' | 'console';

const ENTRY_PAGES = { ship: 'stage', console: 'console' } as const satisfies Record<string, Entry>;

export function parsePageParam<T extends object>(search: string, table: T): keyof T | null {
  const v = new URLSearchParams(search).get('page');
  if (!v || !Object.hasOwn(table, v)) return null;
  return v as keyof T;
}

/** 入口分发：?page=console → 控制台；其余（无参数 / ship / 非法值 / 已删除的旧页面）→ 舞台 */
export function entryFromSearch(search: string): Entry {
  const page = parsePageParam(search, ENTRY_PAGES);
  return page ? ENTRY_PAGES[page] : 'stage';
}
