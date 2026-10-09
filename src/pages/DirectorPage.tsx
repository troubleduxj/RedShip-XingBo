import React, { useState } from 'react';
import { DialGauge, MicroLabel, Panel, SeverityDot, Sparkline, StatusTag } from '@/components/ui';
import { DIRECTOR_INIT, ROOM_MAP, SHOTS } from '@/data/mock';
import { deriveDirector } from '@/sim/engine';
import { useSim } from '@/sim/SimulationContext';
import type { EventCategory } from '@/types';

/* ============================================================
   03 · AI DIRECTOR —— AI 导演决策面板（核心页）
   ============================================================ */

const CATEGORY_META: Record<EventCategory, { zh: string; cls: string }> = {
  story: { zh: 'STORY', cls: 'border-signal/40 text-signal' },
  social: { zh: 'SOCIAL', cls: 'border-caution/40 text-caution' },
  system: { zh: 'SYSTEM', cls: 'border-telemetry/40 text-telemetry' },
  env: { zh: 'ENV', cls: 'border-line-strong text-ash-300' },
};

/* ---------- CURRENT FOCUS ---------- */

function FocusCard() {
  const { world, actions } = useSim();
  const d = deriveDirector(world);
  const char = world.characters.find((c) => c.id === d.focus.characterId);
  const room = char ? ROOM_MAP[char.room] : ROOM_MAP[d.focus.roomId];
  if (!char) return null;
  const hotRel = world.relations
    .filter((r) => r.a === char.id || r.b === char.id)
    .sort((a, b) => b.tension - a.tension)[0];
  const rival = hotRel ? world.characters.find((c) => c.id === (hotRel.a === char.id ? hotRel.b : hotRel.a)) : undefined;

  return (
    <Panel
      title="Current Focus"
      en="AI DIRECTOR IS WATCHING"
      right={<span className="chip border-signal/50 text-signal live-dot-eyes">● DIRECTING</span>}
      className="border-signal/30"
      bodyClassName="p-4"
    >
      <div className="flex flex-col gap-4 lg:flex-row">
        <div className="min-w-0 flex-1 space-y-2.5">
          <div className="flex items-center gap-3">
            <span
              className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full border-2 text-[16px] font-semibold"
              style={{ borderColor: char.color, color: char.color, background: `${char.color}14`, boxShadow: `0 0 24px ${char.color}44` }}
            >
              {char.name.split(' ').map((w) => w[0]).slice(0, 2).join('')}
            </span>
            <div>
              <div className="text-[17px] font-semibold text-ash-100">{char.name}</div>
              <div className="micro-label">{char.role}</div>
            </div>
          </div>
          <div className="space-y-1.5 text-[12.5px]">
            <p><span className="micro-label inline-block w-[130px]">Character</span><span className="text-ash-100">{char.name}</span></p>
            <p><span className="micro-label inline-block w-[130px]">Location</span><span className="text-ash-200">{room.en} <span className="text-ash-600">({char.activity})</span></span></p>
            <p>
              <span className="micro-label inline-block w-[130px]">Reason</span>
              <span className="text-caution">“{d.focus.reason}”</span>
            </p>
            <p><span className="micro-label inline-block w-[130px]">Drama Score</span><span className="readout font-semibold text-signal">{d.focus.dramaScore}/100</span></p>
            <p>
              <span className="micro-label inline-block w-[130px]">Recommended Camera</span>
              <button className="chip cursor-pointer !border-telemetry/50 text-telemetry" onClick={() => actions.setActiveCam(d.focus.recommendedCam, d.focus.roomId)}>
                {d.focus.recommendedCam} · follow →
              </button>
            </p>
            {rival && hotRel && hotRel.tension >= 45 && (
              <p>
                <span className="micro-label inline-block w-[130px]">Conflict With</span>
                <button className="cursor-pointer text-signal underline-offset-2 hover:underline" onClick={() => actions.selectCharacter(rival.id)}>{rival.name}</button>
                <span className="text-ash-600"> · tension {hotRel.tension}</span>
              </p>
            )}
          </div>
        </div>

        <div className="flex shrink-0 flex-col items-center justify-center gap-2 lg:w-52">
          <DialGauge value={d.focus.dramaScore} label="DRAMA" size={128} danger={70} />
          <p className="max-w-[200px] text-center text-[11.5px] italic leading-relaxed text-ash-400">
            “{d.focus.narrativeSummary}”
          </p>
        </div>
      </div>
    </Panel>
  );
}

/* ---------- DRAMA ---------- */

function DramaPanel() {
  const { world } = useSim();
  const d = world.dramaScore;
  const tone = d >= 75 ? 'signal' : d >= 55 ? 'caution' : 'telemetry';
  return (
    <Panel title="Drama Score" en="实时戏剧强度" bodyClassName="p-3">
      <div className="flex items-center gap-4">
        <DialGauge value={d} label="DRAMA" size={118} danger={75} />
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap gap-1.5">
            <StatusTag tone={tone as 'signal' | 'caution' | 'telemetry'}>
              {d >= 75 ? 'PEAK TV' : d >= 55 ? 'RISING' : 'SIMMER'}
            </StatusTag>
            <StatusTag>thresholds 55 / 75</StatusTag>
          </div>
          <div>
            <MicroLabel>60-tick trend</MicroLabel>
            <Sparkline data={world.dramaHistory} width={220} height={38} className="mt-1 w-full"
              stroke={d >= 75 ? '#ff5c4d' : d >= 55 ? '#f0b429' : '#35d0ba'} />
          </div>
          <p className="text-[11.5px] leading-relaxed text-ash-500">
            聚合关系张力、事件密度与环境风险。导演据此切镜、聚焦与编排叙事。
          </p>
        </div>
      </div>
    </Panel>
  );
}

/* ---------- EVENT STREAM ---------- */

function EventFeed() {
  const { world } = useSim();
  const [filter, setFilter] = useState<EventCategory | 'all'>('all');
  const list = world.events.filter((e) => filter === 'all' || e.category === filter);
  return (
    <Panel
      title="Event Stream"
      en="事件流"
      right={
        <div className="flex gap-1">
          {(['all', 'story', 'social', 'system', 'env'] as const).map((f) => (
            <button key={f} onClick={() => setFilter(f)}
              className={`chip !px-1.5 !py-0 cursor-pointer ${filter === f ? 'border-telemetry/50 text-telemetry' : '!border-transparent'}`}>
              {f === 'all' ? 'ALL' : CATEGORY_META[f].zh}
            </button>
          ))}
        </div>
      }
      bodyClassName="p-0"
    >
      <div className="max-h-[300px] space-y-px overflow-y-auto">
        {list.length === 0 && <p className="px-3 py-6 text-center text-[12px] text-ash-600">no events in this lane</p>}
        {list.map((e) => (
          <div key={e.id} className="flex gap-2.5 px-3 py-2 transition-colors hover:bg-hull-850/60">
            <span className="pt-1.5"><SeverityDot severity={e.severity} /></span>
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline gap-2">
                <span className={`readout truncate text-[12.5px] font-medium ${e.severity >= 4 ? 'text-signal' : e.severity === 3 ? 'text-caution' : 'text-ash-100'}`}>{e.title}</span>
                <span className={`chip shrink-0 !px-1.5 !py-0 ${CATEGORY_META[e.category].cls}`}>{CATEGORY_META[e.category].zh}</span>
              </div>
              <p className="mt-0.5 line-clamp-2 text-[11.5px] leading-relaxed text-ash-400">{e.desc}</p>
            </div>
            <div className="shrink-0 text-right">
              <div className="readout text-[10.5px] text-ash-500">D{e.day} {e.clock}</div>
              <div className="micro-label mt-0.5">SEV {e.severity}</div>
            </div>
          </div>
        ))}
      </div>
    </Panel>
  );
}

/* ---------- SHOTS ---------- */

function ShotPanel() {
  const { world, actions } = useSim();
  return (
    <Panel title="Recommended Cameras" en="镜头调度" right={<span className="micro-label">director preference weight</span>} bodyClassName="p-3">
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-5">
        {SHOTS.map((s) => {
          const room = ROOM_MAP[s.room];
          const names = s.targets.map((t) => world.characters.find((c) => c.id === t)?.name.split(' ')[0]).filter(Boolean).join(' / ');
          const active = world.activeRoom === s.room;
          const isPick = d_activeShot(world) === s.camId;
          return (
            <div key={s.id} className={`flex flex-col rounded border p-2.5 transition-colors ${active ? 'border-signal/50 bg-signal-soft' : 'border-line bg-void/40 hover:border-line-strong'}`}>
              <div className="flex items-center justify-between">
                <span className="readout text-[11.5px] text-ash-300">{s.camId}</span>
                {isPick && <span className="chip !border-signal/50 !py-0 !text-[9px] text-signal">DIRECTOR</span>}
                <span className={`readout text-[12px] font-semibold ${s.score >= 85 ? 'text-signal' : s.score >= 70 ? 'text-caution' : 'text-telemetry'}`}>{s.score}</span>
              </div>
              <div className="mt-0.5 text-[12.5px] font-medium text-ash-100">{room.en} <span className="micro-label">{room.zh}</span></div>
              <div className="mt-0.5 text-[11px] text-ash-500">on frame · {names}</div>
              <p className="mt-1.5 min-h-[48px] text-[11px] leading-relaxed text-ash-400">{s.reason}</p>
              <div className="mt-2 h-0.5 w-full overflow-hidden rounded-full bg-hull-700">
                <div className={`h-full ${s.score >= 85 ? 'bg-signal' : s.score >= 70 ? 'bg-caution' : 'bg-telemetry'}`} style={{ width: `${s.score}%` }} />
              </div>
              <button
                className={`btn mt-2 w-full !py-1 !text-[11.5px] ${active ? '!border-signal/50 !text-signal' : ''}`}
                onClick={() => actions.setActiveCam(s.camId, s.room)}
              >
                {active ? '● ON AIR' : 'Cut to this camera'}
              </button>
            </div>
          );
        })}
      </div>
    </Panel>
  );
}

function d_activeShot(world: { activeCam: string }): string {
  return world.activeCam;
}

/* ---------- STORYLINES / NARRATIVES ---------- */

function StorylinesPanel() {
  const { world, actions } = useSim();
  return (
    <Panel title="Storylines" en="剧情线" right={<span className="micro-label">tracked by the director</span>} bodyClassName="p-3">
      <div className="space-y-2.5">
        {DIRECTOR_INIT.storylines.map((sl) => {
          const names = sl.characterIds.map((id) => world.characters.find((c) => c.id === id)?.name.split(' ')[0]).filter(Boolean).join(' / ');
          return (
            <details key={sl.id} className="group rounded border border-line bg-void/40 open:bg-hull-850/50">
              <summary className="flex cursor-pointer list-none items-center gap-2.5 px-3 py-2.5 [&::-webkit-details-marker]:hidden">
                <span className="readout w-9 shrink-0 text-center text-[15px] font-semibold text-ash-100">{sl.drama}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-2">
                    <span className="text-[13px] font-medium text-ash-100">{sl.title}</span>
                    <StatusTag tone={sl.drama >= 70 ? 'signal' : sl.drama >= 50 ? 'caution' : 'neutral'}>{sl.status}</StatusTag>
                  </div>
                  <div className="mt-0.5 truncate text-[11px] text-ash-500">{names} · {sl.summary}</div>
                </div>
                <span className="micro-label shrink-0 transition-transform group-open:rotate-90">▶</span>
              </summary>
              <div className="border-t border-line/60 px-3 py-2.5">
                <div className="space-y-1.5 border-l border-line-strong pl-3">
                  {sl.beats.map((b, i) => (
                    <div key={i} className="relative flex items-center gap-2 text-[12px]">
                      <span className={`absolute -left-[17px] h-2 w-2 rounded-full border ${
                        b.predicted ? 'border-dashed border-ash-500 bg-void' : b.done ? 'border-telemetry bg-telemetry' : 'border-line-strong bg-hull-700'
                      }`} />
                      <span className={b.predicted ? 'text-ash-500 italic' : b.done ? 'text-ash-200' : 'text-ash-500'}>{b.text}</span>
                      {b.predicted && <span className="chip !px-1.5 !py-0 !text-[9.5px]">PREDICTED</span>}
                    </div>
                  ))}
                </div>
                <button className="btn mt-2.5 !py-0.5 !text-[11px]" onClick={() => {
                  const first = sl.characterIds[0];
                  if (first) actions.setFocusCharacter(first);
                }}>
                  Direct focus here
                </button>
              </div>
            </details>
          );
        })}
      </div>
    </Panel>
  );
}

function NarrativesPanel() {
  const riskTone = { low: 'telemetry', mid: 'caution', high: 'signal' } as const;
  return (
    <Panel title="Narrative Planning" en="叙事提案" right={<span className="micro-label">director interventions</span>} bodyClassName="p-3">
      <div className="grid gap-2 md:grid-cols-2">
        {DIRECTOR_INIT.narratives.map((n) => {
          const sl = DIRECTOR_INIT.storylines.find((s) => s.id === n.storylineId);
          return (
            <div key={n.id} className="rounded border border-line bg-void/40 p-3 transition-colors hover:border-line-strong">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13px] font-medium text-ash-100">{n.title}</span>
                <StatusTag tone={riskTone[n.risk]}>RISK {n.risk.toUpperCase()}</StatusTag>
              </div>
              <p className="mt-1.5 text-[11.5px] leading-relaxed text-ash-400">{n.desc}</p>
              <div className="mt-2 flex items-center justify-between">
                <span className="micro-label">line · {sl?.title ?? '—'}</span>
                <button className="btn !py-0.5 !text-[11px]">Adopt intent</button>
              </div>
            </div>
          );
        })}
      </div>
      <p className="mt-3 text-[11px] leading-relaxed text-ash-600">
        * 原型阶段「Adopt intent」仅记录导演意图；接入后端后经 /api/story 下发至模拟内核。
      </p>
    </Panel>
  );
}

export function DirectorPage() {
  return (
    <div className="page-in min-h-0 flex-1 overflow-y-auto p-3">
      <div className="grid gap-3 lg:grid-cols-2">
        <FocusCard />
        <DramaPanel />
      </div>
      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <EventFeed />
        <Panel title="Event Queue" en="已排队事件（预测）" bodyClassName="p-3" >
          <QueueList />
        </Panel>
      </div>
      <div className="mt-3 space-y-3">
        <ShotPanel />
        <div className="grid gap-3 xl:grid-cols-2">
          <StorylinesPanel />
          <NarrativesPanel />
        </div>
      </div>
    </div>
  );
}

function QueueList() {
  const { world } = useSim();
  return (
    <div className="space-y-1.5">
      {world.eventQueue.map((q) => (
        <div key={q.id} className="flex items-center gap-2.5 rounded border border-line/70 bg-void/40 px-2.5 py-2">
          <SeverityDot severity={q.severity} />
          <div className="min-w-0 flex-1">
            <div className="readout truncate text-[12px] font-medium text-ash-200">{q.eventId}</div>
            <div className="truncate text-[10.5px] text-ash-500">trigger: {q.trigger}</div>
          </div>
          <div className="shrink-0 text-right">
            <div className="readout text-[11px] text-caution">T-{q.etaTicks}</div>
            <div className="micro-label">ticks</div>
          </div>
        </div>
      ))}
    </div>
  );
}
