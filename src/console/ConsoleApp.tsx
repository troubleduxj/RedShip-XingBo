/* ============================================================
   导播 / 运营控制台（替代原型壳）：自持一条 WS /ws/stage 连接（role = debug，client_name = console），
   与舞台页互不影响。数据只来自 LiveStore；后端不可达时显示占位，不回退 Mock。
   当前视图：船员监测。Director / Dev 迁入前仍在原型壳（?page=director|dev）。
   URL：?page=console[&ws=ws://…][&token=…]
   ============================================================ */
import { useEffect, useState, useSyncExternalStore } from 'react';
import { readLiveParams } from '@/live/live.config';
import { LiveStore } from '@/live/liveStore';
import { StageClient } from '@/live/stageClient';
import { MonitorView } from './MonitorView';
import { CONN_ZH, EMPTY_HISTORY, PHASE_ZH, appendStressHistory, remainingS, type StressHistory } from './model';

/** 压力走势保留的回合数 */
const HISTORY_ROUNDS = 40;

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
  const [params] = useState(() => readLiveParams(window.location.search, import.meta.env.VITE_STAGE_WS_URL as string | undefined, true));
  const [history, setHistory] = useState<StressHistory>(EMPTY_HISTORY);

  useEffect(() => {
    const client = new StageClient({ ...params, clientName: 'console' });
    store.setConnection(client.state);
    const offState = client.onState((st) => store.setConnection(st));
    const offMsg = client.onMessage((m) => store.receive(m));
    client.start();
    return () => {
      offState();
      offMsg();
      client.close();
    };
  }, [store, params]);

  const s = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);

  useEffect(() => {
    setHistory((h) => appendStressHistory(h, s.crewRound, s.crew, HISTORY_ROUNDS));
  }, [s.crewRound, s.crew]);

  return { s, params, history };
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
  const { s, params, history } = useConsoleLive();
  const now = useNow(500);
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
          <div className="micro-label mt-1">CONSOLE · 船员监测</div>
        </div>

        <div className="hidden items-center gap-5 md:flex">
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
        <MonitorView s={s} history={history} />
      </main>
    </div>
  );
}
