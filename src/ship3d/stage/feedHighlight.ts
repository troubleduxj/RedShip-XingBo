/* ============================================================
   「观众即船长」高亮（P5 plan §6.5）：小型外部 store（useSyncExternalStore）。
   联调层的自动导播写入 {slot, badge}；ui/FeedTags 读取 slot 给那一路画誓约红呼吸边框与角标。
   ship3d 不 import live。
   ============================================================ */
import { useSyncExternalStore } from 'react';
import type { FeedSlot } from './types';

export interface FeedHighlight {
  /** 竖屏监控墙被高亮的那一路（null = 无） */
  slot: FeedSlot | null;
  /** 投票中：显示「观众即船长 · 投票中」角标 */
  badge: boolean;
}

let current: FeedHighlight = { slot: null, badge: false };
const fns = new Set<() => void>();

export const feedHighlight = {
  get: (): FeedHighlight => current,
  set(next: FeedHighlight) {
    if (next.slot === current.slot && next.badge === current.badge) return;
    current = next;
    for (const fn of fns) fn();
  },
  subscribe(fn: () => void): () => void {
    fns.add(fn);
    return () => {
      fns.delete(fn);
    };
  },
};

export function useFeedHighlight(): FeedHighlight {
  return useSyncExternalStore(feedHighlight.subscribe, feedHighlight.get, feedHighlight.get);
}
