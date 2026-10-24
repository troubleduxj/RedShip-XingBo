export type InteriorVariant = 'v1' | 'v2';

const LS_KEY = 'redship.interior';

/** URL `interior=v2|v1` wins; else optional localStorage; default v1 (OBS safe). */
export function readInteriorVariant(search: string = typeof window !== 'undefined' ? window.location.search : ''): InteriorVariant {
  const q = new URLSearchParams(search).get('interior');
  if (q === 'v2') return 'v2';
  if (q === 'v1') return 'v1';
  try {
    if (typeof localStorage !== 'undefined' && localStorage.getItem(LS_KEY) === 'v2') return 'v2';
  } catch {
    /* private mode */
  }
  return 'v1';
}
