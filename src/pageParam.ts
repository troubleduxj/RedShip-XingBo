/* URL ?page= 解析：只接受 table 的自有键，拒绝 toString / __proto__ 等原型链上的键 */

export type PageId = 'live' | 'monitor' | 'director' | 'dev' | 'ship';
export type PrototypePageId = Exclude<PageId, 'ship'>;

export const PAGE_IDS: Record<PageId, true> = { live: true, monitor: true, director: true, dev: true, ship: true };

export function parsePageParam<T extends object>(search: string, table: T): keyof T | null {
  const v = new URLSearchParams(search).get('page');
  if (!v || !Object.hasOwn(table, v)) return null;
  return v as keyof T;
}

/** 入口分发：无参数 / 非法值 / ship → null（3D 舞台）；live|monitor|director|dev → 原型壳初始页 */
export function prototypePageParam(search: string): PrototypePageId | null {
  const page = parsePageParam(search, PAGE_IDS);
  return page && page !== 'ship' ? page : null;
}
