import { describe, expect, it } from 'vitest';
import { LANDSCAPE_MAP, LAYOUT_SIZE, MONITOR_WALL } from '@/ship3d/ship.config';
import { dialogueGeometry, OVERLAY, SUBJECT_FRAC, type OverlayRect } from '../live.config';

/** 两个矩形的相交面积 */
function overlap(a: OverlayRect, b: OverlayRect): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

describe('叠层版面（plan §6.5）', () => {
  const size = LAYOUT_SIZE.landscape;
  const m = (1 - SUBJECT_FRAC) / 2;
  const center: OverlayRect = { x: size.w * m, y: size.h * m, w: size.w * SUBJECT_FRAC, h: size.h * SUBJECT_FRAC };

  it('横屏对话框与立绘不覆盖舱室镜头中心 60%', () => {
    const box = OVERLAY.landscape.dialogue;
    const g = dialogueGeometry('landscape');
    const portrait: OverlayRect = { ...g.portrait, x: box.x + g.portrait.x, y: box.y + g.portrait.y };
    expect(center).toEqual({ x: 384, y: 216, w: 1152, h: 648 });
    expect(overlap(box, center)).toBe(0);
    expect(overlap(portrait, center)).toBe(0);
    // 都在画幅内；立绘不压进「薪」顶条（0–64）
    expect(box.x + box.w).toBeLessThanOrEqual(size.w);
    expect(box.y + box.h).toBeLessThanOrEqual(size.h);
    expect(portrait.y).toBeGreaterThanOrEqual(64);
  });

  it('横屏投票面板在中心 60% 区右侧，不压主体、不出画幅', () => {
    const v = OVERLAY.landscape.vote;
    expect(overlap(v, center)).toBe(0);
    expect(v.x).toBeGreaterThanOrEqual(center.x + center.w);
    expect(v.x + v.w).toBeLessThanOrEqual(size.w);
    expect(v.y).toBeGreaterThanOrEqual(64);
  });

  it('横屏对话框落在 ShipMap 底带左侧空档，台词占满框宽', () => {
    const box = OVERLAY.landscape.dialogue;
    expect(box.y).toBeGreaterThanOrEqual(center.y + center.h);
    expect(box.y + box.h).toBeLessThanOrEqual(LANDSCAPE_MAP.y + LANDSCAPE_MAP.h);
    // 剖面图（preserveAspectRatio meet 居中）从 x ≈ 553 起
    expect(box.x + box.w).toBeLessThanOrEqual(550);
    expect(dialogueGeometry('landscape').textLeft).toBe(24);
  });

  it('竖屏投票面板不压画幅中心 60%、不压任何一路监控画面，正好替换 ShipMap 区（P6-R7）', () => {
    const ps = LAYOUT_SIZE.portrait;
    const pc: OverlayRect = { x: ps.w * m, y: ps.h * m, w: ps.w * SUBJECT_FRAC, h: ps.h * SUBJECT_FRAC };
    const v = OVERLAY.portrait.vote;
    expect(pc).toEqual({ x: 216, y: 384, w: 648, h: 1152 });
    expect(overlap(v, pc)).toBe(0);
    for (const f of MONITOR_WALL.feeds) expect(overlap(v, f)).toBe(0);
    expect(v).toEqual(MONITOR_WALL.map);
  });

  it('两种版式：「薪」顶条（y 0–64）与对话框、立绘、投票面板都不相交（P6-R7）', () => {
    for (const layout of ['landscape', 'portrait'] as const) {
      const sz = LAYOUT_SIZE[layout];
      const xin: OverlayRect = { x: 0, y: 0, w: sz.w, h: 64 };
      const box = OVERLAY[layout].dialogue;
      const g = dialogueGeometry(layout);
      const portrait: OverlayRect = { ...g.portrait, x: box.x + g.portrait.x, y: box.y + g.portrait.y };
      expect(overlap(xin, box)).toBe(0);
      expect(overlap(xin, portrait)).toBe(0);
      expect(overlap(xin, OVERLAY[layout].vote)).toBe(0);
    }
  });

  it('横屏投票面板底边不压 ShipMap 底带（P6-R7）', () => {
    const v = OVERLAY.landscape.vote;
    expect(v.y + v.h).toBeLessThanOrEqual(LANDSCAPE_MAP.y);
  });

  it('竖屏对话框完全落在第 3 路画面内（plan §6.5 既定设计）', () => {
    const r = OVERLAY.portrait.dialogue;
    const f = MONITOR_WALL.feeds[2];
    expect(r.x).toBeGreaterThanOrEqual(f.x);
    expect(r.y).toBeGreaterThanOrEqual(f.y);
    expect(r.x + r.w).toBeLessThanOrEqual(f.x + f.w);
    expect(r.y + r.h).toBeLessThanOrEqual(f.y + f.h);
  });

  it('竖屏保持原样：立绘在框内左侧', () => {
    const g = dialogueGeometry('portrait');
    const r = OVERLAY.portrait.dialogue;
    expect(r).toEqual({ x: 24, y: 1648, w: 1032, h: 248 });
    expect(g.portrait).toEqual({ x: 4, y: 248 - 4 - 240, w: 160, h: 240 });
    expect(g.textLeft).toBe(4 + 160 + 20);
  });
});
