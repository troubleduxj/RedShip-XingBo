/* 导播控制（调试面板联调区 ↔ DirectorDriver）：「同步到后端」开关、「自动」请求计数、当前导播模式读数 */
import { useSyncExternalStore } from 'react';
import type { DirectorMode } from './director';

export interface DirectorControlState {
  /** 开：本地手动覆盖同时发 director 指令给后端（OBS 端跟随） */
  sync: boolean;
  /** 每次点「自动」+1（DirectorDriver 见到变化就解除手动覆盖） */
  autoSeq: number;
  /** 导播是否在工作、当前模式（调试读数） */
  enabled: boolean;
  mode: DirectorMode | null;
  manualUntil: number;
}

let state: DirectorControlState = { sync: false, autoSeq: 0, enabled: false, mode: null, manualUntil: 0 };
const fns = new Set<() => void>();

export const directorControl = {
  get: (): DirectorControlState => state,
  patch(p: Partial<DirectorControlState>) {
    const next = { ...state, ...p };
    if ((Object.keys(p) as (keyof DirectorControlState)[]).every((k) => next[k] === state[k])) return;
    state = next;
    for (const fn of fns) fn();
  },
  requestAuto() {
    directorControl.patch({ autoSeq: state.autoSeq + 1 });
  },
  subscribe(fn: () => void): () => void {
    fns.add(fn);
    return () => {
      fns.delete(fn);
    };
  },
};

export function useDirectorControl(): DirectorControlState {
  return useSyncExternalStore(directorControl.subscribe, directorControl.get, directorControl.get);
}
