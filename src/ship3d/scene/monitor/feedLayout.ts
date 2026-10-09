/* ============================================================
   竖屏「薪」监控墙版面（纯函数，可单测）：把 MONITOR_WALL 的设计坐标（1080×1920）
   换算到实际画幅像素。返回播报条、缩略导航与 3 路监控画面的矩形（左上角原点，y 向下）。
   画幅宽高比与设计稿略有出入时（letterbox 取整），x / y 分别按各自比例缩放，保证都在画布内。
   ============================================================ */
import { LAYOUT_SIZE, MONITOR_WALL, type Rect2 } from '../../ship.config';

export interface FeedLayout {
  /** 画布像素尺寸 */
  width: number;
  height: number;
  /** 设计坐标 → 像素的缩放（x / y） */
  sx: number;
  sy: number;
  ticker: Rect2;
  map: Rect2;
  feeds: [Rect2, Rect2, Rect2];
}

function scaleRect(r: Rect2, sx: number, sy: number): Rect2 {
  return { x: r.x * sx, y: r.y * sy, w: r.w * sx, h: r.h * sy };
}

export function feedLayout(width: number, height: number): FeedLayout {
  const base = LAYOUT_SIZE.portrait;
  const sx = width / base.w;
  const sy = height / base.h;
  const f = MONITOR_WALL.feeds;
  return {
    width,
    height,
    sx,
    sy,
    ticker: scaleRect(MONITOR_WALL.ticker, sx, sy),
    map: scaleRect(MONITOR_WALL.map, sx, sy),
    feeds: [scaleRect(f[0], sx, sy), scaleRect(f[1], sx, sy), scaleRect(f[2], sx, sy)],
  };
}

/** 渲染目标像素尺寸 = 画面像素 × dpr（至少 1×1） */
export function feedTargetSize(r: Rect2, dpr: number): { w: number; h: number } {
  return { w: Math.max(1, Math.round(r.w * dpr)), h: Math.max(1, Math.round(r.h * dpr)) };
}
