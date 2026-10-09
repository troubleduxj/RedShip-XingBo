import React, { useMemo, useState } from 'react';
import { MicroLabel, Panel, SeverityDot } from '@/components/ui';
import { useSim, type SimSpeed } from '@/sim/SimulationContext';
import type { DecisionFactor, EventCategory } from '@/types';

/* ============================================================
   04 · DEVELOPER MODE —— 模拟调试台
   Tick / World State JSON / Event Queue / Memory Retrieval / Agent Decision
   ============================================================ */

function JsonView({ data }: { data: unknown }) {
  const html = useMemo(() => {
    const json = JSON.stringify(data, (_, v) => {
      if (Array.isArray(v) && v.length > 8) return [...v.slice(0, 8), `…(${v.length} items)`];
      return v;
    }, 2);
    const esc = json.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    return esc.replace(
      /("(\\u[a-zA-Z0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g,
      (m) => {
        let cls = 'jx-num';
        if (m.startsWith('"')) cls = m.endsWith(':') ? 'jx-key' : 'jx-str';
        else if (/true|false/.test(m)) cls = 'jx-bool';
        else if (/null/.test(m)) cls = 'jx-null';
        return `<span class="${cls}">${m}</span>`;
      },
    );
  }, [data]);
  return <pre className="readout h-full overflow-auto p-3 text-[11px] leading-[1.65] text-ash-300" dangerouslySetInnerHTML={{ __html: html }} />;
}

const FACTOR_META: Record<DecisionFactor['kind'], { label: string; cls: string }> = {
  personality: { label: 'PERSONALITY', cls: 'border-telemetry/40 text-telemetry' },
  memory: { label: 'MEMORY', cls: 'border-caution/40 text-caution' },
  relation: { label: 'RELATION', cls: 'border-signal/40 text-signal' },
  emotion: { label: 'EMOTION', cls: 'border-line-strong text-ash-300' },
};

/* ---------- AGENT DECISION ---------- */

function DecisionPanel() {
  const { world } = useSim();
  const list = world.decisions;
  return (
    <Panel title="Agent Decision" en="决策推理链" right={<span className="micro-label">latest {list.length}</span>} bodyClassName="p-3">
      <div className="max-h-[560px] space-y-2.5 overflow-y-auto pr-1">
        {list.length === 0 && <p className="py-6 text-center text-[12px] text-ash-600">no decisions logged yet</p>}
        {list.map((d) => {
          const agent = world.characters.find((c) => c.id === d.agentId);
          return (
            <div key={d.id} className="rounded border border-line bg-void/40 p-2.5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="text-[12.5px] text-ash-100">
                  <span style={{ color: agent?.color }} className="font-medium">{agent?.name ?? d.agentId}</span>
                  <span className="text-ash-500"> chooses:</span>
                  <span className="ml-1.5 font-medium text-telemetry">{d.chosen}</span>
                </span>
                <span className="readout text-[10px] text-ash-600">D{d.day} {d.clock} · {d.eventId}</span>
              </div>
              {d.alternatives.length > 0 && (
                <p className="mt-1 text-[10.5px] text-ash-600">alternatives: {d.alternatives.join(' · ')}</p>
              )}
              <div className="mt-1.5 space-y-1">
                {d.reasons.map((r, i) => (
                  <p key={i} className="flex items-start gap-1.5 text-[11px] leading-snug text-ash-400">
                    <span className={`chip shrink-0 !px-1 !py-0 !text-[8.5px] ${FACTOR_META[r.kind].cls}`}>{FACTOR_META[r.kind].label}</span>
                    <span className="min-w-0">{r.text}</span>
                  </p>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </Panel>
  );
}

/* ---------- CONTROL ---------- */

function ControlBar() {
  const { world, speed, actions } = useSim();
  const [clockInput, setClockInput] = useState(world.shipClock);
  const speeds: { v: SimSpeed; label: string }[] = [
    { v: 0, label: '⏸ Pause' },
    { v: 1, label: '1x' },
    { v: 2, label: '2x' },
    { v: 4, label: '4x' },
  ];
  return (
    <Panel title="Simulation Control" en="SIM CONTROL" bodyClassName="p-3">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <div className="flex items-center gap-3">
          <div>
            <MicroLabel>Current Tick</MicroLabel>
            <div className="readout mt-0.5 text-xl font-semibold text-ash-100">{String(world.tick).padStart(6, '0')}</div>
          </div>
          <div className="h-9 w-px bg-line" />
          <div className="flex flex-wrap gap-1">
            {speeds.map((s) => (
              <button key={s.v} onClick={() => actions.setSpeed(s.v)} className={`btn ${speed === s.v ? '!border-telemetry/50 !bg-telemetry-soft !text-telemetry' : ''}`}>{s.label}</button>
            ))}
            <button className="btn" onClick={actions.step}>⏭ Step</button>
            <button className="btn" onClick={actions.triggerEvent}>⚡ Fire event</button>
            <button className="btn" onClick={actions.reset}>↺ Reset</button>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <MicroLabel>Ship time</MicroLabel>
          <div className="flex items-center gap-1 rounded border border-line bg-void/40 px-2 py-1">
            <span className="readout text-[12.5px] text-ash-200">{world.shipDate}</span>
            <span className="readout ml-2 text-[12.5px] text-ash-200">{world.shipClock}</span>
          </div>
          <button className="btn !py-1" onClick={() => actions.adjustDay(-1)}>◀ Day-1</button>
          <button className="btn !py-1" onClick={() => actions.adjustDay(1)}>Day+1 ▶</button>
          <span className="flex items-center gap-1">
            <input type="time" value={clockInput} onChange={(e) => setClockInput(e.target.value)} className="readout w-[104px] px-2 py-1 text-[12px]" />
            <button className="btn !py-1" onClick={() => actions.setShipClock(clockInput)}>Set</button>
          </span>
        </div>
      </div>
    </Panel>
  );
}

/* ---------- MEMORY RETRIEVAL ---------- */

function MemoryPanel() {
  const { world, selectedCharacterId, actions } = useSim();
  const [query, setQuery] = useState('');
  const selected = world.characters.find((c) => c.id === selectedCharacterId) ?? world.characters[0];
  const memories = query.trim()
    ? selected.memories.filter((m) => (m.text + m.tags.join()).toLowerCase().includes(query.toLowerCase()))
    : selected.memories;

  return (
    <Panel title="Memory Retrieval" en="记忆检索" right={
      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="search memory…"
        className="w-36 px-2 py-0.5 !text-[11px] placeholder:text-ash-600"
      />
    } bodyClassName="flex flex-col h-full">
      <div className="flex flex-wrap gap-1.5 border-b border-line/60 p-2.5">
        {world.characters.map((c) => (
          <button key={c.id} onClick={() => actions.selectCharacter(c.id)}
            className={`chip cursor-pointer ${c.id === selected.id ? '' : 'opacity-70 hover:opacity-100'}`}
            style={c.id === selected.id ? { borderColor: `${c.color}88`, color: c.color } : undefined}>
            {c.name.split(' ')[0]}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-2.5">
        {memories.map((m, i) => (
          <div key={`${m.day}-${i}`} className="mb-1.5 rounded border border-line/60 bg-void/40 p-2">
            <div className="flex items-center justify-between">
              <span className="readout text-[10.5px] text-ash-600">Day {m.day}</span>
              <span className={m.importance >= 3 ? 'text-[10px] text-signal' : m.importance === 2 ? 'text-[10px] text-caution' : 'text-[10px] text-ash-600'}>
                {'◆'.repeat(m.importance)}
              </span>
            </div>
            <p className="mt-1 text-[12px] leading-relaxed text-ash-300">{m.text}</p>
            <div className="mt-1 flex gap-1">{m.tags.map((t) => <span key={t} className="chip !px-1.5 !py-0 !text-[9.5px]">{t}</span>)}</div>
          </div>
        ))}
        {memories.length === 0 && <p className="py-6 text-center text-[12px] text-ash-600">(no matching memory)</p>}
      </div>
    </Panel>
  );
}

/* ---------- EVENT QUEUE + LOG ---------- */

function QueuePanel() {
  const { world } = useSim();
  return (
    <Panel title="Event Queue" en="触发器队列" bodyClassName="p-3">
      <div className="space-y-1.5">
        {world.eventQueue.map((q) => (
          <div key={q.id} className="flex items-center gap-2.5 rounded border border-line/70 bg-void/40 px-2.5 py-2">
            <SeverityDot severity={q.severity} />
            <div className="min-w-0 flex-1">
              <div className="readout truncate text-[12px] font-medium text-ash-200">{q.eventId}</div>
              <div className="truncate text-[10.5px] text-ash-500">triggered by: {q.trigger}</div>
            </div>
            <div className="shrink-0 text-right">
              <div className="readout text-[11px] text-caution">T-{q.etaTicks}</div>
              <div className="micro-label">ticks</div>
            </div>
          </div>
        ))}
      </div>
    </Panel>
  );
}

function EventLogPanel() {
  const { world } = useSim();
  const [filter, setFilter] = useState<EventCategory | 'all'>('all');
  const list = world.events.filter((e) => filter === 'all' || e.category === filter);
  return (
    <Panel title="Event Log" en="事件日志" right={
      <div className="flex gap-1">
        {(['all', 'story', 'social', 'system', 'env'] as const).map((f) => (
          <button key={f} onClick={() => setFilter(f)} className={`chip !px-1.5 !py-0 cursor-pointer ${filter === f ? 'border-telemetry/50 text-telemetry' : '!border-transparent'}`}>
            {f.toUpperCase()}
          </button>
        ))}
      </div>
    } bodyClassName="p-0">
      <div className="h-full overflow-y-auto">
        <table className="w-full text-left">
          <thead className="sticky top-0 bg-hull-900">
            <tr className="micro-label border-b border-line">
              <th className="px-2.5 py-1.5 font-normal">TICK</th>
              <th className="px-2 py-1.5 font-normal">DAY</th>
              <th className="px-2 py-1.5 font-normal">SEV</th>
              <th className="px-2 py-1.5 font-normal">CAT</th>
              <th className="px-2 py-1.5 font-normal">EVENT</th>
            </tr>
          </thead>
          <tbody>
            {list.map((e) => (
              <tr key={e.id} className="border-b border-line/40 transition-colors hover:bg-hull-850/60">
                <td className="readout px-2.5 py-1.5 text-[11px] text-ash-500">{e.tick}</td>
                <td className="readout px-2 py-1.5 text-[11px] text-ash-500">D{e.day}</td>
                <td className="px-2 py-1.5"><SeverityDot severity={e.severity} /></td>
                <td className="readout px-2 py-1.5 text-[10.5px] uppercase text-ash-400">{e.category}</td>
                <td className="px-2 py-1.5 text-[11.5px] text-ash-200">{e.title}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {list.length === 0 && <p className="py-6 text-center text-[12px] text-ash-600">(no matching event)</p>}
      </div>
    </Panel>
  );
}

export function DeveloperPage() {
  const { world } = useSim();
  const [copied, setCopied] = useState(false);
  const debugState = useMemo(() => {
    const { transcript, ...rest } = world;
    return { ...rest, transcriptPreview: transcript.slice(0, 3) };
  }, [world]);

  return (
    <div className="page-in min-h-0 flex-1 overflow-y-auto p-3">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded border border-caution/25 bg-caution-soft/30 px-3.5 py-2">
        <span className="flex items-center gap-2 text-[12.5px] text-caution">
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
            <path d="M8 1.5 L14.5 13 H1.5 Z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
            <path d="M8 6 V9.2 M8 11 V11.2" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
          </svg>
          Simulation Debug Panel · 这里的操作直接写入模拟内核
        </span>
        <span className="micro-label">1 tick ≈ ship 10 min</span>
      </div>

      <ControlBar />

      <div className="mt-3 grid gap-3 xl:grid-cols-2">
        <div className="grid min-h-[460px] gap-3">
          <Panel
            title="World State JSON"
            en="GET /api/world"
            right={
              <button className="btn !py-0.5 !text-[11px]" onClick={() => {
                navigator.clipboard?.writeText(JSON.stringify(world, null, 2));
                setCopied(true);
                window.setTimeout(() => setCopied(false), 1500);
              }}>
                {copied ? 'Copied ✓' : 'Copy JSON'}
              </button>
            }
            className="min-h-[430px]"
            bodyClassName="min-h-0"
          >
            <JsonView data={debugState} />
          </Panel>
        </div>

        <div className="grid gap-3">
          <DecisionPanel />
          <QueuePanel />
        </div>
      </div>

      <div className="mt-3 grid gap-3 xl:grid-cols-2">
        <div className="h-[360px]"><MemoryPanel /></div>
        <div className="h-[360px]"><EventLogPanel /></div>
      </div>
    </div>
  );
}
