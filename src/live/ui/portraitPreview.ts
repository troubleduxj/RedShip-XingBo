/* 立绘预览（调试面板「立绘预览」）：一条本地示例台词，DialogueBox 优先显示；local 模式也可用 */
import { useSyncExternalStore } from 'react';
import type { CrewId } from '@/ship3d/ship.config';
import type { Expression } from '../expression.config';

export interface PreviewLine {
  key: number;
  crew: CrewId;
  expr: Expression;
  line: string;
  startAt: number;
  endAt: number;
}

let current: PreviewLine | null = null;
let seq = 0;
const fns = new Set<() => void>();

export const portraitPreview = {
  get: (): PreviewLine | null => current,
  show(crew: CrewId, expr: Expression, line: string, durationMs: number, now = Date.now()) {
    current = { key: ++seq, crew, expr, line, startAt: now, endAt: now + durationMs };
    for (const fn of fns) fn();
  },
  subscribe(fn: () => void): () => void {
    fns.add(fn);
    return () => {
      fns.delete(fn);
    };
  },
};

export function usePortraitPreview(): PreviewLine | null {
  return useSyncExternalStore(portraitPreview.subscribe, portraitPreview.get, portraitPreview.get);
}
