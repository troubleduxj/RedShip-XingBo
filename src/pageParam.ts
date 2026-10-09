/* URL ?page= 解析：只接受 table 的自有键，拒绝 toString / __proto__ 等原型链上的键 */

export function parsePageParam<T extends object>(search: string, table: T): keyof T | null {
  const v = new URLSearchParams(search).get('page');
  if (!v || !Object.hasOwn(table, v)) return null;
  return v as keyof T;
}
