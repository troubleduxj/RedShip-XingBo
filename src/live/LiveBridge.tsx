/* ============================================================
   LiveBridge（P5 plan §6.1 / D13）：放在 ShipStage 的 Letterbox 里，持有 StageClient + LiveStore，
   通过 LiveContext 提供给叠层（FEAT-005）与调试面板联调区；自身不渲染任何 DOM。
   - live：world.setMode('remote') + perf.setMock(false)；每个 round / snapshot：setDirective、applyStress；
     token.edge 为 true 时每回合每人 playToken 一次（round + crew 去重）；台词播放期间 setTalking。
   - local：world.setMode('local')、perf.setMock(true)、清 directive、停掉交谈。
   - reconnecting：保持 remote 与最近一次 directive（短暂掉线不来回切）。
   - ?debug=1 时挂 window.__redshipLive = { store, client }。
   - ?voice=1 时台词按 character_id 走 voiceCast（需本地 voice serve）；同门开启船底噪，告警走 shipSfx。
   ============================================================ */
import React, { createContext, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { CREW } from '@/ship3d/crew.config';
import type { CrewId } from '@/ship3d/ship.config';
import { setAltar } from '@/ship3d/stage/altarState';
import { useShipStage } from '@/ship3d/stage/ShipStageContext';
import { useShipWorld } from '@/ship3d/stage/WorldContext';
import { readLiveParams, scrubTokenFromUrl, type LiveParams } from './live.config';
import { LiveStore, type LiveState } from './liveStore';
import type { ClientControl, DirectorBody, OptionId } from './protocol';
import { StageClient } from './stageClient';
import { disposeVoiceCast, playCrewVoice, stopVoicePlayback } from './voiceCast';
import {
  installShipSfxDebug,
  playAlarmOnce,
  startShipAmbient,
  stopShipAmbient,
} from './shipSfx';

export interface LiveContextValue {
  store: LiveStore;
  params: LiveParams;
  debug: boolean;
  /** 当前 StageClient（StrictMode 重挂载会换实例；未启动时为 null） */
  client(): StageClient | null;
  /** 以下三个在非 live 时返回 false */
  sendVote(eventId: string, optionId: OptionId, userId: string): boolean;
  sendControl(action: ClientControl['action']): boolean;
  sendDirector(cmd: DirectorBody & { hold_ms?: number }): boolean;
}

const LiveContext = createContext<LiveContextValue | null>(null);

export function useLive(): LiveContextValue {
  const c = useContext(LiveContext);
  if (!c) throw new Error('useLive 必须在 LiveBridge 内使用');
  return c;
}

/** 订阅整个 LiveState（DOM 叠层用；Canvas 内组件请用 store.getSnapshot() 读） */
export function useLiveState(): LiveState {
  const { store } = useLive();
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
}

export function LiveBridge({ debug, observer = false, children }: { debug: boolean; observer?: boolean; children?: React.ReactNode }) {
  const { api, perf } = useShipStage();
  const { world } = useShipWorld();
  const [store] = useState(() => new LiveStore());
  const [params] = useState(() => {
    const p = readLiveParams(window.location.search, import.meta.env.VITE_STAGE_WS_URL as string | undefined, debug);
    // token 读出来就立刻从地址栏抹掉：?token= 会留在历史 / 复制分享里
    scrubTokenFromUrl();
    return p;
  });
  const clientRef = useRef<StageClient | null>(null);

  // 连接：每次挂载新建一个客户端，卸载时关闭（StrictMode 双挂载安全）
  useEffect(() => {
    const client = new StageClient(params);
    clientRef.current = client;
    store.setConnection(client.state);
    const offState = client.onState((s) => store.setConnection(s));
    const offMsg = client.onMessage((m) => store.receive(m));
    client.start();
    if (debug) window.__redshipLive = { store, client };
    return () => {
      offState();
      offMsg();
      client.close();
      if (clientRef.current === client) clientRef.current = null;
      if (window.__redshipLive?.client === client) delete window.__redshipLive;
    };
  }, [store, params, debug]);

  // store → 舞台：模式、directive、压力、信物、交谈
  
  // Ship SFX：?voice=1 时循环底噪；debug 挂 __redshipSfx
  useEffect(() => {
    if (!observer) startShipAmbient();
    if (debug) installShipSfxDebug();
    return () => {
      stopShipAmbient();
      disposeVoiceCast();
    };
  }, [debug, observer]);

useEffect(() => {
    const played = new Set<string>();
    const talkTimers = new Map<number, ReturnType<typeof setTimeout>[]>();
    const talkCount = new Map<CrewId, number>();
    let remote = false;
    let crewRef: LiveState['crew'] | null = null;
    let lastDialogueKey = 0;
    let lastXinAlarmKey = 0;

    const setTalk = (id: CrewId, on: boolean) => {
      const n = (talkCount.get(id) ?? 0) + (on ? 1 : -1);
      talkCount.set(id, Math.max(0, n));
      api.setTalking(id, n > 0);
    };
    const stopAllTalk = () => {
      for (const hs of talkTimers.values()) hs.forEach(clearTimeout);
      talkTimers.clear();
      for (const c of CREW) if ((talkCount.get(c.id) ?? 0) > 0) api.setTalking(c.id, false);
      talkCount.clear();
    };

    const sync = () => {
      const s = store.getSnapshot();
      if (s.connection === 'live' && !remote) {
        remote = true;
        world.setMode('remote');
        perf.setMock(false);
        crewRef = null;
      } else if (s.connection === 'local' && remote) {
        remote = false;
        world.setMode('local');
        for (const c of CREW) world.setDirective(c.id, null);
        perf.setMock(true);
        stopAllTalk();
        stopVoicePlayback();
      }
      // 祭台全息（ship3d/stage/altarState）：投票中 / 缓冲亮起，A–D 份额
      const ev = remote ? s.event : null;
      const valid = ev?.tally.valid ?? 0;
      setAltar(
        !!ev && (ev.stage === 'voting' || ev.stage === 'buffer'),
        (['A', 'B', 'C', 'D'] as const).map((o) => (ev && valid > 0 ? (ev.tally.counts[o] ?? 0) / valid : 0)),
      );
      if (!remote) return;

      if (s.crew !== crewRef) {
        crewRef = s.crew;
        const stress: Partial<Record<CrewId, number>> = {};
        for (const c of s.crew) {
          world.setDirective(c.id, { room: c.room, intent: c.intent });
          stress[c.id] = c.stress;
          const key = `${s.crewRound}:${c.id}`;
          if (c.token.edge && !played.has(key)) {
            played.add(key);
            api.playToken(c.id);
          }
        }
        perf.applyStress(stress);
      }

      // 新台词：按 store 排好的 startAt / endAt 驱动交谈手势（snapshot 带来的历史台词不播）
      const now = Date.now();
      for (const d of s.dialogue) {
        if (d.key <= lastDialogueKey) continue;
        lastDialogueKey = d.key;
        if (d.replay || d.endAt <= now) continue;
        const id = d.speaker;
        const hs = [
          setTimeout(() => {
            setTalk(id, true);
            // Watch has a single subtitle-owned audio scheduler, including narration.
            if (!observer) void playCrewVoice(id, d.line, { expiresAt: d.endAt });
          }, Math.max(0, d.startAt - now)),
          setTimeout(() => {
            setTalk(id, false);
            talkTimers.delete(d.key);
          }, Math.max(0, d.endAt - now)),
        ];
        talkTimers.set(d.key, hs);
      }

      // 紧急告警：xin.alert / major 事件 preview（one-shot，不打断 TTS）
      for (const x of s.xin) {
        if (x.kind !== 'alert') continue;
        if (x.key <= lastXinAlarmKey) continue;
        lastXinAlarmKey = Math.max(lastXinAlarmKey, x.key);
        playAlarmOnce(`xin:${x.stream_id ?? x.key}`, 'xin-alert');
      }
      if (s.event && s.event.info.kind === 'major' && (s.event.stage === 'preview' || s.event.stage === 'voting')) {
        playAlarmOnce(`event:${s.event.info.event_id}`, 'major-event');
      }
    };

    sync();
    const off = store.subscribe(sync);
    return () => {
      off();
      stopAllTalk();
      setAltar(false);
      if (remote) {
        world.setMode('local');
        for (const c of CREW) world.setDirective(c.id, null);
        perf.setMock(true);
      }
    };
  }, [store, world, perf, api, observer]);

  const value = useMemo<LiveContextValue>(
    () => ({
      store,
      params,
      debug,
      client: () => clientRef.current,
      sendVote: (e, o, u) => clientRef.current?.sendVote(e, o, u) ?? false,
      sendControl: (a) => clientRef.current?.sendControl(a) ?? false,
      sendDirector: (c) => clientRef.current?.sendDirector(c) ?? false,
    }),
    [store, params, debug],
  );

  return <LiveContext.Provider value={value}>{children}</LiveContext.Provider>;
}
