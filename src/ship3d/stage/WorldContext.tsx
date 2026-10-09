/* ============================================================
   模拟世界容器：拆成两个 context，避免 Canvas 内组件被 4 Hz 快照带着重渲染
   - WorldCtx：{ world, setSnapshot }，value 用 useMemo 固定，永不变化（useShipWorld）
   - SnapshotCtx：4 Hz 节流快照（useWorldSnapshot，仅 DOM 叠层使用）
   世界只在 ref 初始化时创建一次，StrictMode 双渲染安全；推进由 useFrame 完成。
   ============================================================ */
import React, { createContext, useContext, useMemo, useRef, useState } from 'react';
import { ShipWorld, type WorldSnapshot } from '../sim/scheduler';

interface WorldValue {
  world: ShipWorld;
  setSnapshot: (s: WorldSnapshot) => void;
}

const WorldCtx = createContext<WorldValue | null>(null);
const SnapshotCtx = createContext<WorldSnapshot | null>(null);

export function WorldProvider({ seed, children }: { seed: number; children: React.ReactNode }) {
  const ref = useRef<ShipWorld | null>(null);
  if (!ref.current) ref.current = new ShipWorld(seed);
  const [snapshot, setSnapshot] = useState(() => ref.current!.getSnapshot());
  const world = ref.current;
  const value = useMemo(() => ({ world, setSnapshot }), [world]);
  return (
    <WorldCtx.Provider value={value}>
      <SnapshotCtx.Provider value={snapshot}>{children}</SnapshotCtx.Provider>
    </WorldCtx.Provider>
  );
}

/** 稳定部分：世界实例与快照写入函数（不随快照变化） */
export function useShipWorld(): WorldValue {
  const c = useContext(WorldCtx);
  if (!c) throw new Error('useShipWorld 必须在 WorldProvider 内使用');
  return c;
}

/** 最近一次快照（4 Hz 更新） */
export function useWorldSnapshot(): WorldSnapshot {
  const s = useContext(SnapshotCtx);
  if (!s) throw new Error('useWorldSnapshot 必须在 WorldProvider 内使用');
  return s;
}
