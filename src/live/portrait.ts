/* 立绘地址与探测缓存（plan D12）：/portraits/<crewId>_<expr>.png；成功结果整场缓存，
   失败结果 PORTRAIT_RETRY_MS 后允许重探（OBS 长时间运行时一次瞬时失败不让该立绘整场变占位，P6 D4） */
import type { CrewId } from '@/ship3d/ship.config';
import type { Expression } from './expression.config';

/** 失败结果过期时间（ms），过期后再次请求同一 URL 会重新探测 */
export const PORTRAIT_RETRY_MS = 30000;

export function portraitUrl(crew: CrewId, expr: Expression): string {
  return `/portraits/${crew}_${expr}.png`;
}

const cache = new Map<string, Promise<boolean>>();
const known = new Map<string, { ok: boolean; at: number }>();

function expired(k: { ok: boolean; at: number }, now: number): boolean {
  return !k.ok && now - k.at >= PORTRAIT_RETRY_MS;
}

/** 已探测完成的结果（未探测 / 进行中 / 失败已过期为 undefined），给组件首帧同步取值 */
export function portraitKnown(url: string, now: number = Date.now()): boolean | undefined {
  const k = known.get(url);
  return k && !expired(k, now) ? k.ok : undefined;
}

/** 探测图片是否存在（加载成功 = true）；同一 URL 只发一次请求，失败过期后重发 */
export function probePortrait(url: string, make: () => HTMLImageElement = () => new Image(), now: number = Date.now()): Promise<boolean> {
  const k = known.get(url);
  if (k && expired(k, now)) {
    known.delete(url);
    cache.delete(url);
  }
  let p = cache.get(url);
  if (!p) {
    p = new Promise<boolean>((resolve) => {
      const img = make();
      img.onload = () => resolve(true);
      img.onerror = () => resolve(false);
      img.src = url;
    }).then((ok) => {
      known.set(url, { ok, at: now });
      return ok;
    });
    cache.set(url, p);
  }
  return p;
}

/** 测试用：清空缓存 */
export function resetPortraitCache() {
  cache.clear();
  known.clear();
}
