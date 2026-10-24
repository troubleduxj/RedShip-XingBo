/* ============================================================
   WebGL 上下文丢失守护（P6 R6 / H5）：three.js 自带的 restore 在本舞台上恢复不出画面
   （GLB 纹理、FBO、合批几何不会重建，实测 restore 后整幅全黑）。
   lost → preventDefault（允许浏览器恢复）；restored 或 lost 后 timeoutMs 仍未恢复 → onRemount()，
   由 ShipStage 递增 <Canvas key> 整个重挂，场景按当前导播状态重建。
   ============================================================ */

import { Component, type ReactNode } from 'react';

/** lost 后最多等这么久没有 restored 就直接重挂（ms） */
export const CONTEXT_REMOUNT_MS = 3000;

/**
 * 3D 画布错误边界：上下文丢失期间 getContextAttributes() 为 null，postprocessing 的
 * EffectComposer.addPass 读 .alpha 抛错，R3F 把错误抛到 Canvas 外，没有边界时整个舞台（含投票 / 台词叠层）被卸载。
 * 这里接住错误、画布区留空（舞台底色），retryMs 后调 onRetry（ShipStage 递增 key 重挂）。
 */
export class GlBoundary extends Component<{ children: ReactNode; onRetry: () => void; retryMs?: number }, { failed: boolean }> {
  state = { failed: false };
  private timer: ReturnType<typeof setTimeout> | null = null;
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(err: unknown) {
    console.warn('[ship3d] 3D 画布出错，稍后重挂：', err);
    if (!this.timer) this.timer = setTimeout(() => this.props.onRetry(), this.props.retryMs ?? CONTEXT_REMOUNT_MS);
  }
  componentWillUnmount() {
    if (this.timer) clearTimeout(this.timer);
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** onLost：丢失瞬间回调（ShipStage 用它先卸下场景，避免后期链在无上下文时重建抛错） */
export function watchContextLoss(canvas: EventTarget, onRemount: () => void, timeoutMs = CONTEXT_REMOUNT_MS, onLost?: () => void): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let fired = false;
  const fire = () => {
    if (fired) return;
    fired = true;
    if (timer) clearTimeout(timer);
    timer = null;
    onRemount();
  };
  const lost = (e: Event) => {
    e.preventDefault();
    if (!timer && !fired) {
      timer = setTimeout(fire, timeoutMs);
      onLost?.();
    }
  };
  const restored = () => fire();
  canvas.addEventListener('webglcontextlost', lost);
  canvas.addEventListener('webglcontextrestored', restored);
  return () => {
    if (timer) clearTimeout(timer);
    timer = null;
    canvas.removeEventListener('webglcontextlost', lost);
    canvas.removeEventListener('webglcontextrestored', restored);
  };
}
