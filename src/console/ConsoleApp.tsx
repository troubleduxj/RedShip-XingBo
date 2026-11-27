/* ============================================================
   导播 / 运营控制台：自持一条 WS /ws/stage 连接（role = debug，client_name = console），
   与舞台页互不影响。数据只来自 LiveStore；后端不可达时显示占位，没有本地模拟兜底。
   视图：导播台（事件 / 计票 / 暂停 · 单步 / 导播指令）、船员监测、开发者（连接 / 状态 JSON / 原始消息 / 播报与台词日志）。
   URL：?page=console[&view=director|monitor|dev][&ws=ws://…][&token=…]
   ============================================================ */
import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { readLiveParams, scrubTokenFromUrl } from '@/live/live.config';
import { LiveStore } from '@/live/liveStore';
import { StageClient } from '@/live/stageClient';
import { DevView } from './DevView';
import { EMPTY_LOG, appendMsg, connInfo, type MsgLog } from './devModel';
import { DirectorView, type ConsoleSend } from './DirectorView';
import { MonitorView } from './MonitorView';
import { CONN_ZH, EMPTY_HISTORY, PHASE_ZH, appendStressHistory, remainingS, type StressHistory } from './model';

/** 压力走势保留的回合数 */
const HISTORY_ROUNDS = 40;
/** 原始消息日志保留条数 */
const MSG_LOG_MAX = 300;

const VIEWS = [
  { id: 'director', zh: '导播台', en: 'DIRECTOR' },
  { id: 'monitor', zh: '船员监测', en: 'MONITOR' },
  { id: 'dev', zh: '开发者', en: 'DEV' },
] as const;
type ViewId = (typeof VIEWS)[number]['id'];

function initialView(search: string): ViewId {
  const v = new URLSearchParams(search).get('view');
  return VIEWS.find((x) => x.id === v)?.id ?? 'director';
}

function useNow(ms: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const h = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(h);
  }, [ms]);
  return now;
}

function useConsoleLive() {
  const [store] = useState(() => new LiveStore());
  const [params] = useState(() => {
    const p = readLiveParams(window.location.search, import.meta.env.VITE_STAGE_WS_URL as string | undefined, true);
    scrubTokenFromUrl();
    return p;
  });
  const [history, setHistory] = useState<StressHistory>(EMPTY_HISTORY);
  const clientRef = useRef<StageClient | null>(null);
  const [log, setLog] = useState<MsgLog>(EMPTY_LOG);

  useEffect(() => {
    const client = new StageClient({ ...params, clientName: 'console' });
    clientRef.current = client;
    store.setConnection(client.state);
    const offState = client.onState((st) => store.setConnection(st));
    const offMsg = client.onMessage((m) => {
      store.receive(m);
      setLog((l) => appendMsg(l, m, Date.now(), MSG_LOG_MAX));
    });
    client.start();
    return () => {
      offState();
      offMsg();
      client.close();
      if (clientRef.current === client) clientRef.current = null;
    };
  }, [store, params]);

  const send = useMemo<ConsoleSend>(
    () => ({
      control: (a) => clientRef.current?.sendControl(a) ?? false,
      director: (c) => clientRef.current?.sendDirector(c) ?? false,
    }),
    [],
  );

  const s = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);

  useEffect(() => {
    setHistory((h) => appendStressHistory(h, s.crewRound, s.crew, HISTORY_ROUNDS));
  }, [s.crewRound, s.crew]);

  return { s, params, history, send, log, client: () => clientRef.current };
}

function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="text-center">
      <div className="micro-label">{label}</div>
      <div className="readout mt-0.5 text-sm text-ash-100">{children}</div>
    </div>
  );
}

export default function ConsoleApp() {
  const { s, params, history, send, log, client } = useConsoleLive();
  const now = useNow(500);
  const [view, setView] = useState<ViewId>(() => initialView(window.location.search));
  const selectView = (v: ViewId) => {
    setView(v);
    const u = new URL(window.location.href);
    u.searchParams.set('view', v);
    window.history.replaceState(null, '', u);
  };
  const live = s.connection === 'live';
  const remaining = remainingS(s.phaseAt, s.phaseRemainingMs, s.paused, now);
  const connTone = live ? 'border-telemetry/40 bg-telemetry-soft text-telemetry' : s.connection === 'local' ? 'border-signal/40 bg-signal-soft text-signal' : 'border-caution/40 bg-caution-soft text-caution';

  return (
    <div className="flex h-screen flex-col overflow-hidden">
      <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-line bg-hull-950/80 px-4">
        <div className="leading-none">
          <h1 className="text-[14px] font-semibold tracking-wide text-ash-100">
            RED SHIP <span className="text-signal">控制台</span>
          </h1>
          <div className="micro-label mt-1">CONSOLE</div>
        </div>

        <nav className="flex gap-1" aria-label="控制台视图">
          {VIEWS.map((v) => (
            <button
              key={v.id}
              type="button"
              aria-current={view === v.id ? 'page' : undefined}
              onClick={() => selectView(v.id)}
              className={`tnav-item !w-auto !px-3 ${view === v.id ? 'active' : ''}`}
            >
              <span className="text-[12.5px]">{v.zh}</span>
              <span className="micro-label ml-1.5 hidden lg:inline">{v.en}</span>
            </button>
          ))}
        </nav>

        <div className="hidden items-center gap-5 xl:flex">
          <Stat label="回合">{s.round || '—'}</Stat>
          <div className="h-7 w-px bg-line" />
          <Stat label="舰时">{s.shipTime ? `D${s.shipTime.day} ${s.shipTime.time}` : '—'}</Stat>
          <div className="h-7 w-px bg-line" />
          <Stat label="阶段">
            {live ? (
              <>
                {PHASE_ZH[s.phase]}
                {s.paused ? <span className="text-caution"> · 暂停</span> : s.phase !== 'idle' ? <span className="text-ash-400"> · {remaining}s</span> : null}
              </>
            ) : (
              '—'
            )}
          </Stat>
        </div>

        <div className="flex items-center gap-2.5">
          <span className={`chip ${connTone}`} title={params.url ?? '未配置后端地址（?live=0）'}>
            <span className={`inline-block h-1.5 w-1.5 rounded-full ${live ? 'bg-telemetry' : s.connection === 'local' ? 'bg-signal' : 'bg-caution'}`} aria-hidden />
            {CONN_ZH[s.connection]}
          </span>
          {live && s.hello && (
            <span className="chip hidden sm:inline-flex" title={`client ${s.hello.client_id}`}>
              {s.hello.role}
              {s.hello.controls ? ' · 可控' : ''}
            </span>
          )}
        </div>
      </header>

      <main className="min-h-0 flex-1 overflow-auto">
        {!live && (
          <div className="mx-3 mt-3 rounded-sm border border-caution/40 bg-caution-soft px-3 py-2 text-[12.5px] text-caution" role="status">
            {s.connection === 'local'
              ? `连不上后端 ${params.url ?? ''}，正在后台重连。先启动 backend serve（scripts/dev.ps1）。`
              : `${CONN_ZH[s.connection]}…`}
            {s.snapshots > 0 && ' 下方为断线前的最后数据。'}
          </div>
        )}
        {view === 'director' && <DirectorView s={s} send={send} now={now} />}
        {view === 'monitor' && <MonitorView s={s} history={history} />}
        {view === 'dev' && <DevView s={s} conn={connInfo(client(), params.url, now)} log={log} />}
      </main>
    </div>
  );
}
