/* glb 加载状态（模块级 store）：ShipModel 挂载后置 ready，ShipStage 在此之前显示「信号接入中」占位 */
import { useSyncExternalStore } from 'react';

let ready = false;
const listeners = new Set<() => void>();

export function setGlbReady(v: boolean) {
  if (ready === v) return;
  ready = v;
  for (const l of listeners) l();
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useGlbReady(): boolean {
  return useSyncExternalStore(subscribe, () => ready, () => ready);
}
