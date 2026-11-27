import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { CREW, CREW_BY_ID } from '@/ship3d/crew.config';
import type { CrewId } from '@/ship3d/ship.config';
import { useShipStage } from '@/ship3d/stage/ShipStageContext';
import { useLiveState } from '../LiveBridge';
import { directorControl } from '../directorControl';
import { disableVoiceCast, enableVoiceCast, getVoiceCastStatus, playCrewVoice, playNarratorVoice, stopVoicePlayback, subscribeVoiceCastStatus, voiceCastEnabled, voiceCastGestureEnabled } from '../voiceCast';
import { syncShipAmbientFromUrl, stopShipAmbient } from '../shipSfx';
import { getObserverCaption, ObserverCaptionCursor } from './observerCaption';
import './observer.css';

interface ArchivedEvent {
  id: string;
  title: string;
  location: string;
  narration: string;
  decision: string;
  round: number;
}

const CONNECTION_LABEL = {
  connecting: '正在接入',
  live: '实时模拟',
  reconnecting: '信号重连中',
  local: '等待演播信号',
} as const;

export function ObserverOverlay() {
  const live = useLiveState();
  const { api } = useShipStage();
  const [now, setNow] = useState(Date.now());
  const [captions, setCaptions] = useState(true);
  const [cameraMenu, setCameraMenu] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [history, setHistory] = useState<ArchivedEvent[]>([]);
  const [voiceEnabled, setVoiceEnabled] = useState(voiceCastEnabled);
  const [voiceArmed, setVoiceArmed] = useState(voiceCastGestureEnabled);
  const voiceStatus = useSyncExternalStore(subscribeVoiceCastStatus, getVoiceCastStatus, getVoiceCastStatus);
  const cursor = useRef(new ObserverCaptionCursor());
  const spokenCaption = useRef('');
  const voiceRequest = useRef(0);
  const caption = getObserverCaption(live, now, cursor.current);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => () => { voiceRequest.current += 1; stopVoicePlayback(); }, []);

  useEffect(() => {
    const event = live.event;
    if (!event) return;
    const item: ArchivedEvent = {
      id: `${event.round}:${event.info.event_id}`,
      title: event.info.title,
      location: event.info.location_label,
      narration: event.narration.narration || event.narration.broadcast,
      decision: event.result?.chosen_text ?? '',
      round: event.round,
    };
    setHistory((items) => {
      const at = items.findIndex((entry) => entry.id === item.id);
      if (at < 0) return [...items, item].slice(-20);
      const next = [...items];
      next[at] = { ...next[at], ...item };
      return next;
    });
  }, [live.event]);

  useEffect(() => {
    if (!voiceEnabled || !voiceArmed || (voiceStatus !== 'remote' && voiceStatus !== 'system')) return;
    if (!caption.speechText || live.connection !== 'live' || live.paused) return;
    const key = `${caption.key}:${caption.speechText}`;
    if (spokenCaption.current === key) return;
    spokenCaption.current = key;
    if (caption.speakerId) {
      void playCrewVoice(caption.speakerId, caption.speechText, { requireGesture: true, expiresAt: caption.expiresAt ?? undefined });
    } else {
      // The last narration page stays visible after its reading window. A viewer
      // enabling sound then should still hear it; changing cues cancels playback.
      playNarratorVoice(caption.speechText);
    }
  }, [caption.key, caption.speechText, caption.speakerId, caption.expiresAt, live.connection, live.paused, voiceArmed, voiceEnabled, voiceStatus]);

  // A replaced cue cannot keep speaking over the next speaker or a disconnect notice.
  useEffect(() => () => {
    stopVoicePlayback();
    spokenCaption.current = '';
  }, [caption.key]);

  const cameraCrew = useMemo(() => {
    const ids = live.event?.info.actors.length
      ? live.event.info.actors
      : (live.crew.length ? live.crew : CREW).map((item) => item.id);
    return [...new Set(ids)].slice(0, 6);
  }, [live.event?.info.actors, live.crew]);
  const isConnected = live.connection === 'live';
  const voiceStatusLabel = voiceStatus === 'connecting'
    ? '正在准备声音'
    : voiceStatus === 'blocked'
      ? '浏览器暂停了声音，请重试'
      : voiceStatus === 'unavailable'
        ? '语音不可用，字幕继续'
    : voiceEnabled && !voiceArmed
    ? '等待启用'
    : voiceStatus === 'remote'
      ? '角色配音已连接'
      : voiceStatus === 'system'
        ? '系统语音'
        : voiceEnabled
          ? '不可用'
          : '已关闭';
  const voiceButtonLabel = voiceStatus === 'connecting'
    ? '取消开启'
    : voiceStatus === 'unavailable' || voiceStatus === 'blocked'
        ? '重试语音'
        : !voiceEnabled || !voiceArmed ? '开启声音' : '关闭声音';

  const toggleVoice = async () => {
    const request = ++voiceRequest.current;
    if (voiceStatus === 'connecting' || (voiceArmed && voiceStatus !== 'unavailable' && voiceStatus !== 'blocked')) {
      disableVoiceCast();
      stopShipAmbient();
      setVoiceEnabled(false);
      setVoiceArmed(false);
      return;
    }
    setVoiceArmed(false);
    setVoiceEnabled(true);
    const available = await enableVoiceCast();
    if (request !== voiceRequest.current) return;
    spokenCaption.current = '';
    setVoiceArmed(available);
    if (available) syncShipAmbientFromUrl();
  };

  return (
    <div className="observer-frame">
      <header className="observer-topline">
        <div className="observer-brand">
          <span className="observer-brand-mark" aria-hidden="true">红</span>
          <div><strong>红船 · 星泊</strong><small>AI 虚拟船员实况剧</small></div>
        </div>
        <div className="observer-onair">
          <span className={`observer-live-dot ${isConnected ? 'is-live' : ''}`} />
          <span
            title={
              isConnected
                ? undefined
                : '连不上 /ws/stage：确认 backend serve 已启动（scripts/dev.ps1 会一起起），且页面端口在 serve.yaml 的 server.allowed_origins 里（默认 5173 / 4173）'
            }
          >
            {isConnected ? 'LIVE' : CONNECTION_LABEL[live.connection]}
          </span>
          <span className="observer-time">
            {live.shipTime ? `D${live.shipTime.day} · ${live.shipTime.time}` : '舰时同步中'}
          </span>
        </div>
      </header>

      <div className="observer-event-heading" aria-live="polite">
        <span>{live.event ? `${live.event.info.location_label} · 第 ${live.event.round} 回合` : '星泊号 · 深空航行'}</span>
        <h1>{live.event?.info.title ?? (isConnected ? '夜航仍在继续' : '等待下一段航行')}</h1>
        {live.event?.result && (
          <p>自动船长已作出决定：{live.event.result.chosen_text}</p>
        )}
      </div>

      <footer className="observer-bottomline">
        <div className={`observer-caption ${caption.text && captions ? 'is-visible' : ''}`} aria-live="polite" aria-atomic="true">
          {captions && (
            <>
              <strong>{caption.speaker}</strong>
              <p>{caption.text}</p>
            </>
          )}
        </div>

        <nav className="observer-tools" aria-label="观看设置">
          <span className="observer-engine-note">AI 自动演播</span>
          <button type="button" aria-pressed={captions} onClick={() => setCaptions((value) => !value)}>
            字幕{captions ? '开' : '关'}
          </button>
          <span className={`observer-voice-status is-${voiceStatus}`} aria-live="polite" title={voiceStatus === 'system' ? '当前使用设备的中文系统语音；不等于六个独立角色音色' : voiceStatus === 'remote' ? '角色使用配音服务，旁白使用设备中文语音' : voiceStatus === 'unavailable' ? '需要可用的角色配音服务或设备中文语音；剧情字幕不受影响' : undefined}>
            {voiceStatusLabel}
          </span>
          <button type="button" aria-pressed={voiceArmed} onClick={() => void toggleVoice()}>
            {voiceButtonLabel}
          </button>
          <button
            type="button"
            aria-expanded={historyOpen}
            onClick={() => { setHistoryOpen((value) => !value); setCameraMenu(false); }}
          >
            航行记录
          </button>
          <button
            type="button"
            aria-expanded={cameraMenu}
            onClick={() => { setCameraMenu((value) => !value); setHistoryOpen(false); }}
          >
            镜头
          </button>
        </nav>
      </footer>

      {cameraMenu && (
        <section className="observer-popover observer-camera-menu" aria-label="镜头选择">
          <p>观看视角</p>
          <button type="button" onClick={() => { directorControl.requestAuto(); setCameraMenu(false); }}>
            自动导播
          </button>
          {cameraCrew.map((id) => (
            <button key={id} type="button" onClick={() => { api.followCharacter(id as CrewId); setCameraMenu(false); }}>
              跟随 {CREW_BY_ID[id as CrewId].name}
            </button>
          ))}
        </section>
      )}

      {historyOpen && (
        <section className="observer-popover observer-history" aria-label="航行记录">
          <div className="observer-history-head">
            <h2>航行记录</h2>
            <button type="button" aria-label="关闭航行记录" onClick={() => setHistoryOpen(false)}>关闭</button>
          </div>
          {history.length ? (
            <ol>
              {[...history].reverse().map((item) => (
                <li key={item.id}>
                  <span>第 {item.round} 回合 · {item.location}</span>
                  <strong>{item.title}</strong>
                  {item.narration && <p>{item.narration}</p>}
                  {item.decision && <small>自动决策 · {item.decision}</small>}
                </li>
              ))}
            </ol>
          ) : (
            <p className="observer-history-empty">事件发生后会留在这里。</p>
          )}
        </section>
      )}
    </div>
  );
}
