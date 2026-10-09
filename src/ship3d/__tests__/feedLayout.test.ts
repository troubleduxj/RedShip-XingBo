import { describe, expect, it } from 'vitest';
import { feedLayout, feedTargetSize } from '../scene/monitor/feedLayout';
import { FEED_ASPECT, MONITOR_WALL, type Rect2 } from '../ship.config';

const EPS = 1e-9;

function overlaps(a: Rect2, b: Rect2): boolean {
  return a.x < b.x + b.w - EPS && b.x < a.x + a.w - EPS && a.y < b.y + b.h - EPS && b.y < a.y + a.h - EPS;
}

// 设计稿、常见 letterbox 尺寸（含取整后宽高比略偏）
const SIZES: [number, number][] = [
  [1080, 1920],
  [540, 960],
  [360, 640],
  [607, 1080],
  [421, 749],
];

describe('竖屏监控墙版面 feedLayout', () => {
  it.each(SIZES)('%i×%i：3 路互不重叠、在画布内、避开播报条与缩略导航', (w, h) => {
    const l = feedLayout(w, h);
    const [a, b, c] = l.feeds;
    expect(overlaps(a, b)).toBe(false);
    expect(overlaps(b, c)).toBe(false);
    expect(overlaps(a, c)).toBe(false);
    for (const f of l.feeds) {
      expect(f.w).toBeGreaterThan(0);
      expect(f.h).toBeGreaterThan(0);
      expect(f.x).toBeGreaterThanOrEqual(0);
      expect(f.y).toBeGreaterThanOrEqual(0);
      expect(f.x + f.w).toBeLessThanOrEqual(w + EPS);
      expect(f.y + f.h).toBeLessThanOrEqual(h + EPS);
      expect(overlaps(f, l.ticker)).toBe(false);
      expect(overlaps(f, l.map)).toBe(false);
      // 在播报条与缩略导航之下
      expect(f.y).toBeGreaterThanOrEqual(l.map.y + l.map.h - EPS);
      expect(f.y).toBeGreaterThanOrEqual(l.ticker.y + l.ticker.h - EPS);
    }
    // 自上而下排列
    expect(a.y).toBeLessThan(b.y);
    expect(b.y).toBeLessThan(c.y);
    // 缩略导航紧接播报条，二者都在画布内
    expect(l.map.y).toBeGreaterThanOrEqual(l.ticker.y + l.ticker.h - EPS);
    expect(l.map.y + l.map.h).toBeLessThanOrEqual(h + EPS);
  });

  it('设计坐标 1080×1920 与 MONITOR_WALL 一致：顶部 0 → 134 播报条、134 → 384 缩略导航、3 路 1032×488', () => {
    const l = feedLayout(1080, 1920);
    expect(l.ticker).toEqual({ x: 0, y: 0, w: 1080, h: 134 });
    expect(l.map).toEqual({ x: 0, y: 134, w: 1080, h: 250 });
    expect(l.feeds).toEqual(MONITOR_WALL.feeds);
    expect(l.feeds.map((f) => f.y)).toEqual([400, 904, 1408]);
    for (const f of l.feeds) expect(f.w / f.h).toBeCloseTo(FEED_ASPECT, 9);
  });

  it('按画幅等比缩放；各路宽高比保持 FEED_ASPECT', () => {
    const l = feedLayout(540, 960);
    expect(l.sx).toBeCloseTo(0.5, 9);
    expect(l.sy).toBeCloseTo(0.5, 9);
    expect(l.feeds[1]).toEqual({ x: 12, y: 452, w: 516, h: 244 });
    for (const f of l.feeds) expect(f.w / f.h).toBeCloseTo(FEED_ASPECT, 9);
  });

  it('渲染目标尺寸 = 画面像素 × dpr，至少 1×1', () => {
    const f = feedLayout(540, 960).feeds[0];
    expect(feedTargetSize(f, 1)).toEqual({ w: 516, h: 244 });
    expect(feedTargetSize(f, 2)).toEqual({ w: 1032, h: 488 });
    expect(feedTargetSize({ x: 0, y: 0, w: 0.2, h: 0 }, 1)).toEqual({ w: 1, h: 1 });
  });
});
