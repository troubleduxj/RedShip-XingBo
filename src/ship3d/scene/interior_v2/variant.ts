export type InteriorVariant = 'v1' | 'v2';

const LS_KEY = 'redship.interior';

/**
 * 默认 v2（v4.5 全 20 舱已覆盖）。
 * URL `interior=v1|v2` 优先；没有 query 时看 localStorage：只有明确存过 'v1' 才回退，
 * 其余一律 v2 —— 这样 OBS 源加 `&interior=v1` 就能一键回滚，不用改 localStorage。
 */
export function readInteriorVariant(search: string = typeof window !== 'undefined' ? window.location.search : ''): InteriorVariant {
  const q = new URLSearchParams(search).get('interior');
  if (q === 'v1') return 'v1';
  if (q === 'v2') return 'v2';
  try {
    if (typeof localStorage !== 'undefined' && localStorage.getItem(LS_KEY) === 'v1') return 'v1';
  } catch {
    /* private mode */
  }
  return 'v2';
}
