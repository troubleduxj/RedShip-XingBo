/* ============================================================
   导播接线（plan §6.3）：每 DIRECTOR.tickMs 调一次 directorStep，
   - 横屏 / 竖屏外观以外的单视图：机位变化时 api.focusRoom / followCharacter / focusDeck / resetView；
   - 竖屏监控墙：哪一路变了就 api.assignFeed(slot, shot)（不用 focus，避免 pushFeed 让 3 路一起下移）；
   - highlightSlot / badge 写 ship3d 的 feedHighlight（FeedTags 与 VoteLayer 读）。
   手动覆盖：舞台机位被导播以外的操作改变（调试面板机位按钮、ShipMap 点击、监控墙下拉）→ 本地 hold 20 s；
   「同步到后端」开时同时发 director 指令。收到后端 director 消息同样覆盖（cmd auto 解除）。
   外观模式不导播。live / reconnecting 默认开，local 默认关（?director=1 强制开）。不渲染 DOM。
   ============================================================ */
import { useEffect, useRef } from 'react';
import type { CrewId } from '@/ship3d/ship.config';
import { feedHighlight } from '@/ship3d/stage/feedHighlight';
import { useShipStage } from '@/ship3d/stage/ShipStageContext';
import { isMonitorWall } from '@/ship3d/stage/stageReducer';
import type { FeedSlot, ShipStageAPI, ShotState } from '@/ship3d/stage/types';
import { useShipWorld } from '@/ship3d/stage/WorldContext';
import {
  clearManual, directorEnabled, directorStep, initialDirectorMemory, setManual, shotFromDirector, shotToDirector, syncActual,
  type CrewRooms, type DirectorMemory,
} from './director';
import { directorControl } from './directorControl';
import { DIRECTOR, directorForced } from './live.config';
import type { LiveState } from './liveStore';
import type { DirectorMsg } from './protocol';
import { useLive } from './LiveBridge';

function focusShot(api: ShipStageAPI, s: ShotState) {
  switch (s.kind) {
    case 'room':
      return api.focusRoom(s.room!, s.camIndex ?? 0);
    case 'follow':
      return api.followCharacter(s.crew!);
    case 'deck':
      return api.focusDeck(s.deck as 'A' | 'B' | 'C');
    case 'cutaway':
      return api.resetView();
    case 'exterior':
      return api.focusExterior(s.extId ?? 'front34');
  }
}

/** 当前正在说的台词的说话者（非 replay，startAt ≤ now < endAt） */
export function speakerAt(s: LiveState, now: number): CrewId | null {
  const d = s.dialogue.find((x) => !x.replay && x.startAt <= now && now < x.endAt);
  return d ? d.speaker : null;
}

export function DirectorDriver({ observer = false }: { observer?: boolean }) {
  const { state, api } = useShipStage();
  const { world } = useShipWorld();
  const live = useLive();
  const stateRef = useRef(state);
  stateRef.current = state;
  const memRef = useRef<DirectorMemory | null>(null);
  const issued = useRef<{ single: string | null; feeds: (string | null)[] }>({ single: null, feeds: [null, null, null] });
  const seen = useRef<{ single: string; feeds: string[] } | null>(null);
  const forced = useRef(directorForced(window.location.search)).current;

  const manual = (shot: ShotState, slot: FeedSlot) => {
    if (!memRef.current || shot.kind === 'exterior') return;
    const now = Date.now();
    memRef.current = setManual(memRef.current, shot, now, DIRECTOR.manualHoldMs, slot);
    directorControl.patch({ manualUntil: now + DIRECTOR.manualHoldMs });
    const cmd = shotToDirector(shot);
    if (directorControl.get().sync && cmd) live.sendDirector({ ...cmd, hold_ms: DIRECTOR.manualHoldMs });
  };

  // 手动覆盖检测：舞台机位变化且不是导播刚下的指令
  // 只跟 state.shot / state.feeds 走：state 是全量舞台快照（每帧层面的更新都会换引用），
  // manual 每次渲染都重建；把这两个塞进依赖会让本效果每帧重跑，覆盖检测就失去"变化"语义。
  useEffect(() => {
    const cur = { single: state.shot.id, feeds: state.feeds.map((f) => f.id) };
    const prev = seen.current;
    seen.current = cur;
    if (!prev || !memRef.current) return;
    if (isMonitorWall(state)) {
      const i = ([0, 1, 2] as FeedSlot[]).find((k) => cur.feeds[k] !== prev.feeds[k] && cur.feeds[k] !== issued.current.feeds[k]);
      if (i !== undefined) manual(state.feeds[i], i);
    } else if (cur.single !== prev.single && cur.single !== issued.current.single) {
      manual(state.shot, 0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.shot, state.feeds]);

  useEffect(() => {
    let lastDirector: DirectorMsg | null | undefined;
    let autoSeq = directorControl.get().autoSeq;
    const tick = () => {
      const s = live.store.getSnapshot();
      const st = stateRef.current;
      const enabled = directorEnabled(s.connection, forced) && st.mode === 'cutaway';
      if (!enabled) {
        memRef.current = null;
        lastDirector = undefined;
        feedHighlight.set({ slot: null, badge: false });
        directorControl.patch({ enabled: false, mode: null });
        return;
      }
      const now = Date.now();
      const wall = isMonitorWall(st);
      let mem = memRef.current ?? initialDirectorMemory(st.shot, st.feeds, now);
      if (lastDirector === undefined) lastDirector = s.director; // 启用前收到的旧指令不重放
      if (s.director !== lastDirector) {
        lastDirector = s.director;
        if (s.director) {
          const shot = shotFromDirector(s.director);
          mem = shot ? setManual(mem, shot, now, s.director.hold_ms) : clearManual(mem);
        }
      }
      const ctl = directorControl.get();
      if (ctl.autoSeq !== autoSeq) {
        autoSeq = ctl.autoSeq;
        mem = clearManual(mem);
      }
      // 舞台实际机位写回记忆（只同步看得见的那部分）
      mem = syncActual(mem, wall ? mem.single : st.shot, wall ? st.feeds : mem.feeds, now);
      const snap = world.getSnapshot();
      const crewRooms: CrewRooms = {};
      for (const id of Object.keys(snap.crew) as CrewId[]) crewRooms[id] = snap.crew[id].room;
      const ev = s.event;
      const out = directorStep(
        { mem, approachActors: observer, stage: ev?.stage ?? null, eventRoom: ev ? ev.info.location : null, actors: ev ? ev.info.actors : [], speaker: speakerAt(s, now), crewRooms },
        now,
      );
      memRef.current = out.mem;
      if (wall) {
        for (const i of [0, 1, 2] as FeedSlot[]) {
          if (out.feeds[i].id !== st.feeds[i].id) {
            issued.current.feeds[i] = out.feeds[i].id;
            api.assignFeed(i, out.feeds[i]);
          }
        }
      } else if (out.single.id !== st.shot.id) {
        issued.current.single = out.single.id;
        focusShot(api, out.single);
      }
      feedHighlight.set({ slot: wall ? out.highlightSlot : null, badge: out.badge });
      directorControl.patch({ enabled: true, mode: out.mode, manualUntil: out.mem.manual?.until ?? 0 });
    };
    const h = setInterval(tick, DIRECTOR.tickMs);
    tick();
    return () => {
      clearInterval(h);
      feedHighlight.set({ slot: null, badge: false });
    };
  }, [live, api, world, forced, observer]);

  return null;
}
