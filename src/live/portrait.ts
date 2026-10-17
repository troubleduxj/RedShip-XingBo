/* 立绘地址与探测缓存（plan D12）：/portraits/<crewId>_<expr>.png；每个 URL 一次会话只用 Image 探测一次 */
import type { CrewId } from '@/ship3d/ship.config';
import type { Expression } from './expression.config';

export function portraitUrl(crew: CrewId, expr: Expression): string {
  return `/portraits/${crew}_${expr}.png`;
}

const cache = new Map<string, Promise<boolean>>();
const known = new Map<string, boolean>();

/** 已探测完成的结果（未探测 / 进行中为 undefined），给组件首帧同步取值 */
export function portraitKnown(url: string): boolean | undefined {
  return known.get(url);
}

/** 探测图片是否存在（加载成功 = true）；同一 URL 只发一次请求 */
export function probePortrait(url: string, make: () => HTMLImageElement = () => new Image()): Promise<boolean> {
  let p = cache.get(url);
  if (!p) {
    p = new Promise<boolean>((resolve) => {
      const img = make();
      img.onload = () => resolve(true);
      img.onerror = () => resolve(false);
      img.src = url;
    }).then((ok) => {
      known.set(url, ok);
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
