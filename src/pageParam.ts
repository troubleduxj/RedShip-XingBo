/* URL ?page= 解析：只接受 table 的自有键，拒绝 toString / __proto__ 等原型链上的键 */

/** 入口：watch = 网页观众席；experience = 旧网页序章；stage = OBS 舞台；console = 导播控制台 */
export type Entry = 'watch' | 'experience' | 'stage' | 'console';

const ENTRY_PAGES = { watch: 'watch', experience: 'experience', ship: 'stage', console: 'console' } as const satisfies Record<string, Entry>;

/**
 * 早期 OBS 地址省略 page；这些已有参数仍应进入舞台。
 * `interior` 已随 v1 内装一起废弃，留着只是为了让带它的旧 OBS 地址仍落舞台（参数本身不再生效）。
 */
const STAGE_PARAMS = ['layout', 'debug', 'ws', 'token', 'live', 'director', 'interior', 'voice'] as const;

export function parsePageParam<T extends object>(search: string, table: T): keyof T | null {
  const v = new URLSearchParams(search).get('page');
  if (!v || !Object.hasOwn(table, v)) return null;
  return v as keyof T;
}

/** 纯根路径默认观众席；显式入口优先，旧舞台参数与非法 / 已删除的 page 仍回落舞台。 */
export function entryFromSearch(search: string): Entry {
  const params = new URLSearchParams(search);
  const page = parsePageParam(search, ENTRY_PAGES);
  if (page) return ENTRY_PAGES[page];
  if (params.has('page') || STAGE_PARAMS.some((name) => params.has(name))) return 'stage';
  return 'watch';
}
