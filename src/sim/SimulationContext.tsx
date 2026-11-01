import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { DanmakuMessage, WorldState } from '@/types';
import { createInitialWorld, forceEvent, stepTick } from '@/sim/engine';

/* ============================================================
   原型壳模拟上下文（2.0）
   - 纯本地 Mock 引擎，不连接后端（真实数据只走 3D 舞台的 WS /ws/stage）
   - 分发 world / danmaku / decisions
   ============================================================ */

export type SimSpeed = 0 | 1 | 2 | 4;

const SPEED_INTERVAL: Record<Exclude<SimSpeed, 0>, number> = { 1: 1600, 2: 800, 4: 380 };

export interface SimActions {
  setSpeed: (s: SimSpeed) => void;
  step: () => void;
  adjustDay: (delta: number) => void;
  setShipClock: (hhmm: string) => void;
  triggerEvent: () => void;
  reset: () => void;
  selectCharacter: (id: string | null) => void;
}

interface SimContextValue {
  world: WorldState;
  danmaku: DanmakuMessage[];
  speed: SimSpeed;
  selectedCharacterId: string | null;
  actions: SimActions;
}

const SimContext = createContext<SimContextValue | null>(null);

export function useSim(): SimContextValue {
  const ctx = useContext(SimContext);
  if (!ctx) throw new Error('useSim must be used within SimulationProvider');
  return ctx;
}

export function SimulationProvider({ children }: { children: React.ReactNode }) {
  const [world, setWorld] = useState<WorldState>(() => createInitialWorld());
  const [danmaku, setDanmaku] = useState<DanmakuMessage[]>([]);
  const [speed, setSpeedState] = useState<SimSpeed>(1);
  const [selectedCharacterId, setSelectedCharacterId] = useState<string | null>(null);

  const worldRef = useRef(world);
  worldRef.current = world;

  const pushDanmaku = useCallback((msgs: DanmakuMessage[]) => {
    if (!msgs.length) return;
    setDanmaku((prev) => [...msgs.reverse(), ...prev].slice(0, 60));
  }, []);

  const applyTickOutcome = useCallback(
    (outcome: ReturnType<typeof stepTick>) => {
      setWorld(outcome.state);
      if (outcome.danmaku.length) pushDanmaku(outcome.danmaku);
    },
    [pushDanmaku],
  );

  /* ---------- Mock 引擎 tick 循环 ---------- */

  useEffect(() => {
    if (speed === 0) return;
    const id = window.setInterval(() => {
      applyTickOutcome(stepTick(worldRef.current));
    }, SPEED_INTERVAL[speed as Exclude<SimSpeed, 0>]);
    return () => window.clearInterval(id);
  }, [speed, applyTickOutcome]);

  const actions = useMemo<SimActions>(() => ({
    setSpeed: (s) => setSpeedState(s),
    step: () => applyTickOutcome(stepTick(worldRef.current)),
    adjustDay: (delta) => {
      setWorld((prev) => {
        const day = Math.max(1, prev.day + delta);
        return { ...prev, day, shipDate: `MISSION DAY ${day}` };
      });
    },
    setShipClock: (hhmm) => setWorld((prev) => ({ ...prev, shipClock: hhmm })),
    triggerEvent: () => applyTickOutcome(forceEvent(worldRef.current)),
    reset: () => {
      setWorld(createInitialWorld());
      setDanmaku([]);
      setSpeedState(1);
    },
    selectCharacter: (id) => setSelectedCharacterId(id),
  }), [applyTickOutcome, pushDanmaku]);

  const value = useMemo<SimContextValue>(
    () => ({ world, danmaku, speed, selectedCharacterId, actions }),
    [world, danmaku, speed, selectedCharacterId, actions],
  );

  return <SimContext.Provider value={value}>{children}</SimContext.Provider>;
}
