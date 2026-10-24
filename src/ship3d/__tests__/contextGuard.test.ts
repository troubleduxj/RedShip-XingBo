import { afterEach, describe, expect, it, vi } from 'vitest';
import { CONTEXT_REMOUNT_MS, watchContextLoss } from '../contextGuard';

const lostEvent = () => new Event('webglcontextlost', { cancelable: true });

describe('WebGL 上下文丢失守护 watchContextLoss（P6 R6 / H5）', () => {
  afterEach(() => vi.useRealTimers());

  it('lost：preventDefault、立即回调 onLost；restored 后重挂一次', () => {
    const c = new EventTarget();
    const remount = vi.fn();
    const lost = vi.fn();
    watchContextLoss(c, remount, CONTEXT_REMOUNT_MS, lost);
    const e = lostEvent();
    c.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true);
    expect(lost).toHaveBeenCalledTimes(1);
    expect(remount).not.toHaveBeenCalled();
    c.dispatchEvent(new Event('webglcontextrestored'));
    c.dispatchEvent(new Event('webglcontextrestored'));
    expect(remount).toHaveBeenCalledTimes(1);
  });

  it('lost 后超时仍未 restored：到点重挂，之后的 restored 不再重复触发', () => {
    vi.useFakeTimers();
    const c = new EventTarget();
    const remount = vi.fn();
    watchContextLoss(c, remount);
    c.dispatchEvent(lostEvent());
    vi.advanceTimersByTime(CONTEXT_REMOUNT_MS - 1);
    expect(remount).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(remount).toHaveBeenCalledTimes(1);
    c.dispatchEvent(new Event('webglcontextrestored'));
    expect(remount).toHaveBeenCalledTimes(1);
  });

  it('解除监听后不再响应，未到点的计时器被清掉', () => {
    vi.useFakeTimers();
    const c = new EventTarget();
    const remount = vi.fn();
    const off = watchContextLoss(c, remount);
    c.dispatchEvent(lostEvent());
    off();
    vi.advanceTimersByTime(CONTEXT_REMOUNT_MS * 2);
    c.dispatchEvent(new Event('webglcontextrestored'));
    expect(remount).not.toHaveBeenCalled();
  });
});
