import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type {
  AgentDecision,
  DanmakuMessage,
  FeedSource,
  LiveMessage,
  LegacyRoomId,
  WorldState,
} from '@/types';
import { createInitialWorld, forceEvent, makeDanmaku, stepTick, castSupport } from '@/sim/engine';
import { connectLiveFeed } from '@/api/ws';

/* ============================================================
   全站模拟上下文（2.0）
   - 优先连接真实 WS /ws/live，失败自动回退本地 Mock 引擎
   - 分发 world / danmaku / decisions / 连接状态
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
  sendDanmaku: (text: string) => void;
  selectCharacter: (id: string | null) => void;
  /** 手动切机位（自动切 MANUAL） */
  setActiveCam: (cam: string, room: LegacyRoomId) => void;
  /** AUTO = AI 导演自动运镜 */
  setCamMode: (mode: 'auto' | 'manual') => void;
  /** 覆盖 AI 导演聚焦角色 */
  setFocusCharacter: (id: string) => void;
  /** 观众集体影响力：支持某角色 */
  castSupport: (charId: string) => void;
}

interface SimContextValue {
  world: WorldState;
  danmaku: DanmakuMessage[];
  speed: SimSpeed;
  source: FeedSource;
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
  const [source, setSource] = useState<FeedSource>('mock');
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

  /* ---------- 数据源：先试 WS，失败则 Mock 引擎 ---------- */

  useEffect(() => {
    let cancelled = false;
    const feed = connectLiveFeed({
      onOpen: () => { if (!cancelled) setSource('live'); },
      onClose: () => { if (!cancelled) setSource('mock'); },
      onMessage: (msg: LiveMessage) => {
        if (cancelled) return;
        switch (msg.type) {
          case 'snapshot':
          case 'tick':
            setWorld(msg.payload);
            break;
          case 'danmaku':
            pushDanmaku([msg.payload]);
            break;
          case 'decision':
            setWorld((prev) => ({ ...prev, decisions: [msg.payload as AgentDecision, ...prev.decisions].slice(0, 40) }));
            break;
          case 'dialogue': {
            const { entry, speaking } = msg.payload;
            setWorld((prev) => ({
              ...prev,
              transcript: [entry, ...prev.transcript].slice(0, 40),
              characters: prev.characters.map((c) =>
                c.id === speaking.characterId
                  ? { ...c, speaking: { text: speaking.text, inner: speaking.inner, duration: speaking.duration, at: speaking.at } }
                  : c,
              ),
            }));
            break;
          }
          case 'event':
            setWorld((prev) => ({ ...prev, events: [msg.payload, ...prev.events].slice(0, 60) }));
            break;
          case 'story':
            setSource('live');
            break;
        }
      },
    });
    return () => { cancelled = true; feed.close(); };
  }, [pushDanmaku]);

  /* ---------- Mock 引擎 tick 循环 ---------- */

  useEffect(() => {
    if (source !== 'mock' || speed === 0) return;
    const id = window.setInterval(() => {
      applyTickOutcome(stepTick(worldRef.current));
    }, SPEED_INTERVAL[speed as Exclude<SimSpeed, 0>]);
    return () => window.clearInterval(id);
  }, [source, speed, applyTickOutcome]);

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
    sendDanmaku: (text) => {
      const t = text.trim();
      if (!t) return;
      pushDanmaku([makeDanmaku({ text: t, user: 'you', self: true })]);
    },
    selectCharacter: (id) => setSelectedCharacterId(id),
    setActiveCam: (cam, room) => setWorld((prev) => ({ ...prev, activeCam: cam, activeRoom: room, camMode: 'manual' })),
    setCamMode: (mode) => setWorld((prev) => ({ ...prev, camMode: mode })),
    setFocusCharacter: (id) => setWorld((prev) => ({ ...prev, focusCharacterId: id })),
    castSupport: (charId) => {
      pushDanmaku([makeDanmaku({ text: 'Observer support +1', user: 'you', self: true })]);
      setWorld((prev) => {
        const next = { ...prev, influence: { ...prev.influence, supports: { ...prev.influence.supports } } };
        castSupport(next, charId);
        return next;
      });
    },
  }), [applyTickOutcome, pushDanmaku]);

  const value = useMemo<SimContextValue>(
    () => ({ world, danmaku, speed, source, selectedCharacterId, actions }),
    [world, danmaku, speed, source, selectedCharacterId, actions],
  );

  return <SimContext.Provider value={value}>{children}</SimContext.Provider>;
}
