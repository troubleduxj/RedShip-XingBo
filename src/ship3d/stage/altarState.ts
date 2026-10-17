/* ============================================================
   舰桥投票祭台全息的数据（P5 plan §6.7）：可变对象，联调层（src/live/LiveBridge）写入，
   scene/fx/AltarHologram 在 useFrame 里读取，不触发 React 渲染。ship3d 不 import live。
   ============================================================ */

export interface AltarState {
  /** 投票中 / 缓冲：全息亮起；其余时间暗到 15% */
  active: boolean;
  /** A–D 票数份额 0–1（未开放 / 无票为 0） */
  shares: [number, number, number, number];
}

export const altarState: AltarState = { active: false, shares: [0, 0, 0, 0] };

export function setAltar(active: boolean, shares: readonly number[] = [0, 0, 0, 0]) {
  altarState.active = active;
  for (let i = 0; i < 4; i++) altarState.shares[i] = Math.max(0, Math.min(1, shares[i] ?? 0));
}
