import React, { useMemo, useState } from 'react';
import { Bar, DialGauge, MicroLabel, Panel, RadarChart, SegBar, Sparkline, StatusTag } from '@/components/ui';
import { useSim } from '@/sim/SimulationContext';
import { relationTone } from '@/sim/engine';
import type { Relation, WeatherId } from '@/types';

/* ============================================================
   02 · WORLD MONITOR —— 舰况 / AI 心理 / 多维关系
   ============================================================ */

const WEATHER_ICON: Record<WeatherId, React.ReactNode> = {
  calm: <svg width="34" height="34" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="4.5" stroke="#35d0ba" strokeWidth="1.4" /><circle cx="12" cy="12" r="8.5" stroke="#2c3849" strokeWidth="1" strokeDasharray="2 3" /></svg>,
  radiation: <svg width="34" height="34" viewBox="0 0 24 24" fill="none"><circle cx="9" cy="12" r="4" stroke="#f0b429" strokeWidth="1.4" /><path d="M15 7 L19 4 M16 12 H21 M15 17 L19 20" stroke="#f0b429" strokeWidth="1.4" strokeLinecap="round" /></svg>,
  turbulence: <svg width="34" height="34" viewBox="0 0 24 24" fill="none"><path d="M13 2 L6 13 H11 L9.5 22 L18 10 H12.5 Z" stroke="#ff5c4d" strokeWidth="1.4" strokeLinejoin="round" /></svg>,
  dust: <svg width="34" height="34" viewBox="0 0 24 24" fill="none"><path d="M3 8 H16 M6 12 H21 M4 16 H15" stroke="#74839a" strokeWidth="1.4" strokeLinecap="round" /><circle cx="18" cy="6" r="1.2" fill="#74839a" /><circle cx="12" cy="19" r="1" fill="#56657c" /></svg>,
};

/* ---------- SHIP STATE ---------- */

function ShipStatePanel() {
  const { world } = useSim();
  const s = world.ship;
  const overall = Math.round((s.hull + s.oxygen + s.fuel + s.reactor + s.environment) / 5);
  const systems: [string, string, number, string?][] = [
    ['Hull Integrity', 'HULL', s.hull],
    ['Oxygen', 'O₂', s.oxygen],
    ['Fuel', 'FUEL', s.fuel],
    ['Reactor', 'CORE', s.reactor, world.ship.reactor < 75 ? 'REPAIR UNDERWAY' : undefined],
    ['Environment', 'HAB', s.environment],
  ];
  return (
    <Panel title="Ship State" en="RED-01 SYSTEMS" bodyClassName="p-3 space-y-4">
      <div className="flex items-center gap-4">
        <DialGauge value={overall} label="VESSEL" sub="RED-01" danger={60} />
        <div className="min-w-0 flex-1 space-y-2.5">
          {systems.map(([zh, en, v, note]) => (
            <div key={en}>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[12px] text-ash-200">{zh} <span className="micro-label ml-1">{en}</span></span>
                <span className="flex items-baseline gap-1.5">
                  {note && <span className="chip !border-signal/40 !py-0 !text-[9px] text-signal live-dot-eyes">{note}</span>}
                  <span className={`readout text-[12px] ${v >= 70 ? 'text-telemetry' : v >= 45 ? 'text-caution' : 'text-signal'}`}>{v}%</span>
                </span>
              </div>
              <SegBar value={v} className="mt-1" color="auto" />
            </div>
          ))}
        </div>
      </div>

      <div className="rounded border border-line bg-void/40 p-3">
        <div className="flex items-center gap-3">
          <div className="shrink-0">{WEATHER_ICON[world.weather.id]}</div>
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[13px] font-medium text-ash-100">{world.weather.label}</span>
              <span className="micro-label">{world.weather.en}</span>
            </div>
            <p className="mt-1 text-[11.5px] leading-relaxed text-ash-400">{world.weather.note}</p>
          </div>
        </div>
        <div className="mt-2.5 flex items-center gap-2">
          <MicroLabel className="shrink-0">Intensity</MicroLabel>
          <Bar value={world.weather.intensity} barClass={world.weather.intensity > 70 ? 'bg-signal' : world.weather.intensity > 40 ? 'bg-caution' : 'bg-telemetry'} />
          <span className="readout shrink-0 text-[11px] text-ash-300">{world.weather.intensity}%</span>
        </div>
      </div>

      <div>
        <MicroLabel>Consumables</MicroLabel>
        <div className="mt-2 space-y-2">
          {world.resources.map((r) => (
            <div key={r.id} className="flex items-center gap-2.5">
              <span className="w-16 shrink-0 text-[12px] text-ash-200">{r.label} <span className="micro-label">{r.en}</span></span>
              <div className="flex-1"><Bar value={r.value} barClass={r.value >= 60 ? 'bg-telemetry' : r.value >= 35 ? 'bg-caution' : 'bg-signal'} /></div>
              <span className={`readout w-11 shrink-0 text-right text-[11.5px] ${r.value >= 60 ? 'text-telemetry' : r.value >= 35 ? 'text-caution' : 'text-signal'}`}>{r.value.toFixed(0)}%</span>
            </div>
          ))}
        </div>
        <div className="mt-3 flex items-center justify-between rounded border border-line/70 bg-void/40 px-2.5 py-2 text-[11.5px] text-ash-400">
          <span>Voyage · Crew <span className="text-ash-200">{world.meta.crewCount}</span></span>
          <span className="readout text-ash-200">{(world.meta.lyTotal - world.meta.lyRemaining).toFixed(1)} / {world.meta.lyTotal} ly</span>
        </div>
      </div>
    </Panel>
  );
}

/* ---------- AI PSYCHOLOGY ---------- */

function GrowthChart({ snaps, color, dim }: { snaps: { day: number; ocean: { O: number; C: number; E: number; A: number; N: number } }[]; color: string; dim: keyof typeof DIMS }) {
  const w = 260;
  const h = 72;
  const min = Math.min(...snaps.map((s) => s.ocean[dim])) - 6;
  const max = Math.max(...snaps.map((s) => s.ocean[dim])) + 6;
  const range = max - min || 1;
  const pts = snaps.map((s, i) => {
    const x = (i / (snaps.length - 1)) * w;
    const y = h - 4 - ((s.ocean[dim] - min) / range) * (h - 10);
    return [x, y] as const;
  });
  const line = pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const last = pts[pts.length - 1];
  const first = snaps[0].ocean[dim];
  const cur = snaps[snaps.length - 1].ocean[dim];
  const delta = cur - first;
  return (
    <div>
      <div className="flex items-baseline justify-between">
        <span className="micro-label">{DIMS[dim]} · N-{dim}</span>
        <span className="readout text-[11px]">
          <span className="text-ash-500">Day 1: {first}</span>
          <span className="mx-1 text-ash-600">→</span>
          <span style={{ color: delta >= 0 ? '#ff8a7d' : '#35d0ba' }}>Day {snaps[snaps.length - 1].day}: {cur} ({delta >= 0 ? '+' : ''}{delta})</span>
        </span>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="mt-1 w-full" style={{ height: h }}>
        <line x1="0" y1={h - 4} x2={w} y2={h - 4} stroke="#1f2836" />
        <polygon points={`${line} ${w},${h} 0,${h}`} fill={`${color}14`} />
        <polyline points={line} fill="none" stroke={color} strokeWidth="1.6" strokeLinejoin="round" />
        {pts.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="2" fill={color} />)}
        <circle cx={last[0]} cy={last[1]} r="3" fill={color} stroke="#0b0e14" strokeWidth="1.5" />
      </svg>
    </div>
  );
}

const DIMS = { O: 'Openness', C: 'Conscientiousness', E: 'Extraversion', A: 'Agreeableness', N: 'Neuroticism' } as const;

function PsychologyPanel() {
  const { world, selectedCharacterId, actions } = useSim();
  const crew = world.characters;
  const selected = crew.find((c) => c.id === selectedCharacterId) ?? crew[0];
  const avg = useMemo(() => {
    const sum = crew.reduce((acc, c) => ({ O: acc.O + c.ocean.O, C: acc.C + c.ocean.C, E: acc.E + c.ocean.E, A: acc.A + c.ocean.A, N: acc.N + c.ocean.N }), { O: 0, C: 0, E: 0, A: 0, N: 0 });
    const n = crew.length || 1;
    return [sum.O / n, sum.C / n, sum.E / n, sum.A / n, sum.N / n];
  }, [crew]);
  const growthDim: keyof typeof DIMS = selected.ocean.N >= Math.max(selected.ocean.O, selected.ocean.C, selected.ocean.E, selected.ocean.A) ? 'N' : 'O';
  const [dim, setDim] = useState<keyof typeof DIMS>(growthDim);

  return (
    <Panel title="AI Psychology" en="心理档案" right={<span className="micro-label">{selected.name}</span>} bodyClassName="p-3">
      <div className="flex flex-wrap gap-1.5">
        {crew.map((c) => (
          <button
            key={c.id}
            onClick={() => actions.selectCharacter(c.id)}
            className={`chip cursor-pointer transition-opacity ${c.id === selected.id ? '' : 'opacity-70 hover:opacity-100'}`}
            style={c.id === selected.id ? { borderColor: `${c.color}88`, color: c.color, background: `${c.color}14` } : undefined}
          >
            {c.name.split(' ')[0]}
          </button>
        ))}
      </div>

      <div className="mt-3 flex flex-col items-center gap-3 sm:flex-row">
        <div className="shrink-0 text-center">
          <RadarChart
            axes={['O', 'C', 'E', 'A', 'N']}
            values={[selected.ocean.O, selected.ocean.C, selected.ocean.E, selected.ocean.A, selected.ocean.N]}
            compare={avg}
            size={168}
            color={selected.color}
          />
          <div className="mt-1 text-[10px] text-ash-500">OCEAN BIG FIVE · fixed at birth</div>
        </div>

        <div className="min-w-0 flex-1 space-y-2">
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded border border-line/70 bg-void/40 p-2">
              <MicroLabel>Emotion</MicroLabel>
              <div className="mt-0.5 text-[13px] font-medium" style={{ color: selected.emotion.valence > 15 ? '#35d0ba' : selected.emotion.valence < -15 ? '#ff5c4d' : '#c6d0dd' }}>
                {selected.emotion.label}
              </div>
            </div>
            <div className="rounded border border-line/70 bg-void/40 p-2">
              <MicroLabel>Valence</MicroLabel>
              <div className={`readout mt-0.5 text-base ${selected.emotion.valence > 15 ? 'text-telemetry' : selected.emotion.valence < -15 ? 'text-signal' : 'text-ash-200'}`}>
                {selected.emotion.valence > 0 ? '+' : ''}{selected.emotion.valence}
              </div>
            </div>
            <div className="rounded border border-line/70 bg-void/40 p-2">
              <MicroLabel>Stress</MicroLabel>
              <div className={`readout mt-0.5 text-base ${selected.stress >= 60 ? 'text-signal' : selected.stress >= 30 ? 'text-caution' : 'text-telemetry'}`}>{selected.stress}</div>
            </div>
          </div>

          {/* Personality Growth */}
          <div className="rounded border border-line/70 bg-void/40 p-2">
            <div className="flex items-center justify-between">
              <MicroLabel>Personality Growth</MicroLabel>
              <div className="flex gap-1">
                {(Object.keys(DIMS) as (keyof typeof DIMS)[]).map((k) => (
                  <button key={k} onClick={() => setDim(k)} className={`chip !px-1.5 !py-0 !text-[9.5px] cursor-pointer ${dim === k ? 'border-telemetry/50 text-telemetry' : '!border-transparent text-ash-500'}`}>{k}</button>
                ))}
              </div>
            </div>
            <div className="mt-1.5">
              <GrowthChart snaps={selected.oceanHistory} color={selected.color} dim={dim} />
            </div>
          </div>

          {/* Emotional History */}
          <div className="rounded border border-line/70 bg-void/40 p-2">
            <div className="flex items-center justify-between">
              <MicroLabel>Emotional History · valence trend</MicroLabel>
              <StatusTag tone={selected.emotion.valence > 15 ? 'telemetry' : selected.emotion.valence < -15 ? 'signal' : 'neutral'}>{selected.emotion.label}</StatusTag>
            </div>
            <Sparkline data={selected.emotionHistory.length > 1 ? selected.emotionHistory : [0, 0]} width={240} height={34} stroke={selected.color} fill={`${selected.color}18`} className="mt-1 w-full" />
            <div className="mt-1 flex justify-between text-[9.5px] text-ash-600">
              <span>60 ticks ago</span>
              <span className="text-ash-500">Psychological Trend: {selected.emotion.valence < -25 ? 'DECLINING' : selected.emotion.valence > 15 ? 'STABLE POSITIVE' : 'STABLE'}</span>
              <span>now</span>
            </div>
          </div>
        </div>
      </div>

      {/* Memory */}
      <div className="mt-4">
        <MicroLabel>Memory Retrieval · recent</MicroLabel>
        <div className="mt-2 max-h-52 space-y-1.5 overflow-y-auto pr-1">
          {selected.memories.map((m, i) => (
            <div key={i} className="flex gap-2.5 rounded border border-transparent px-2 py-1.5 transition-colors hover:border-line hover:bg-void/40">
              <span className="readout w-14 shrink-0 pt-px text-[10.5px] text-ash-600">Day {m.day}</span>
              <span className="shrink-0 leading-5">
                {Array.from({ length: m.importance }).map((_, k) => (
                  <span key={k} className={m.importance >= 3 ? 'text-signal' : m.importance === 2 ? 'text-caution' : 'text-ash-600'}>◆</span>
                ))}
              </span>
              <p className="min-w-0 flex-1 text-[12px] leading-relaxed text-ash-300">{m.text}</p>
              <span className="hidden shrink-0 gap-1 sm:flex">{m.tags.map((t) => <span key={t} className="chip !px-1.5 !py-0 !text-[9.5px]">{t}</span>)}</span>
            </div>
          ))}
        </div>
      </div>
    </Panel>
  );
}

/* ---------- RELATIONSHIP GRAPH（五维） ---------- */

const TONE_COLOR = { positive: '#35d0ba', conflict: '#ff5c4d', unresolved: '#f0b429' } as const;

function relColor(r: Relation): string {
  return TONE_COLOR[relationTone(r)];
}

function RelationshipPanel() {
  const { world, selectedCharacterId, actions } = useSim();
  const [hover, setHover] = useState<Relation | null>(null);
  const [dim, setDim] = useState<'composite' | keyof Pick<Relation, 'trust' | 'respect' | 'tension' | 'resentment' | 'memoryBond'>>('composite');
  const W = 340;
  const H = 320;
  const cx = W / 2;
  const cy = H / 2 - 4;
  const R = 112;

  const nodes = world.characters.map((c, i) => {
    const ang = (Math.PI * 2 * i) / world.characters.length - Math.PI / 2;
    return { c, x: cx + R * Math.cos(ang), y: cy + R * Math.sin(ang) };
  });
  const nodeOf = (id: string) => nodes.find((n) => n.c.id === id);

  const valueOf = (r: Relation): number => {
    if (dim === 'composite') {
      return Math.round((r.trust + r.respect + r.memoryBond) / 3 - r.tension * 0.3 - r.resentment * 0.3 + 30);
    }
    return r[dim];
  };

  return (
    <Panel
      title="Relationship Graph"
      en="五维关系"
      right={
        <div className="flex flex-wrap gap-1">
          {(['composite', 'trust', 'respect', 'tension', 'resentment', 'memoryBond'] as const).map((d) => (
            <button key={d} onClick={() => setDim(d)} className={`chip !px-1.5 !py-0 !text-[9.5px] cursor-pointer ${dim === d ? 'border-telemetry/50 text-telemetry' : '!border-transparent text-ash-500'}`}>
              {d === 'composite' ? 'ALL' : d === 'memoryBond' ? 'BOND' : d.slice(0, 4).toUpperCase()}
            </button>
          ))}
        </div>
      }
      bodyClassName="p-3"
    >
      <div className="flex flex-col items-center gap-3 xl:flex-row">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full max-w-[340px] shrink-0">
          <circle cx={cx} cy={cy} r={R} fill="none" stroke="#1f2836" strokeWidth="1" strokeDasharray="3 5" />
          <circle cx={cx} cy={cy} r={R * 0.55} fill="none" stroke="#161d29" strokeWidth="1" />
          <text x={cx} y={cy - 4} textAnchor="middle" fontSize="10" fill="#56657c" fontFamily="var(--font-mono)" letterSpacing="2">RED-01</text>
          <text x={cx} y={cy + 10} textAnchor="middle" fontSize="9" fill="#404d61" fontFamily="var(--font-mono)">CREW NET</text>

          {world.relations.map((r, i) => {
            const na = nodeOf(r.a);
            const nb = nodeOf(r.b);
            if (!na || !nb) return null;
            const v = valueOf(r);
            const dim = selectedCharacterId ? r.a !== selectedCharacterId && r.b !== selectedCharacterId : false;
            const hl = hover === r;
            const unresolved = relationTone(r) === 'unresolved';
            return (
              <g key={i} onMouseEnter={() => setHover(r)} onMouseLeave={() => setHover(null)}>
                <line x1={na.x} y1={na.y} x2={nb.x} y2={nb.y} stroke="transparent" strokeWidth="10" />
                <line
                  x1={na.x} y1={na.y} x2={nb.x} y2={nb.y}
                  stroke={relColor(r)}
                  strokeWidth={hl ? 3.2 : Math.max(1, v / 34)}
                  opacity={dim ? 0.15 : hl ? 1 : 0.62}
                  strokeDasharray={unresolved ? '2 4' : undefined}
                  style={{ transition: 'all .5s' }}
                />
                {unresolved && !dim && (
                  <circle cx={(na.x + nb.x) / 2} cy={(na.y + nb.y) / 2} r="2.4" fill="#f0b429">
                    <animate attributeName="opacity" values="1;0.3;1" dur="1.8s" repeatCount="indefinite" />
                  </circle>
                )}
              </g>
            );
          })}

          {nodes.map(({ c, x, y }) => {
            const sel = c.id === selectedCharacterId;
            const involved = hover && (hover.a === c.id || hover.b === c.id);
            return (
              <g key={c.id} className="cursor-pointer" onClick={() => actions.selectCharacter(sel ? null : c.id)} style={{ transition: 'all .3s' }}>
                <circle cx={x} cy={y} r={sel ? 13 : 10} fill="#0e1219" stroke={c.color} strokeWidth={sel || involved ? 2.5 : 1.6} />
                <circle cx={x} cy={y} r={4} fill={c.color} />
                <text x={x} y={y + 24} textAnchor="middle" fontSize="10" fill={sel ? '#e9eef5' : '#74839a'}>
                  {c.name.split(' ')[0]}
                </text>
              </g>
            );
          })}
        </svg>

        <div className="min-w-0 flex-1 self-stretch">
          <MicroLabel>Pair Bonds · {dim === 'composite' ? 'composite' : DIMS[dim as keyof typeof DIMS] ?? dim}</MicroLabel>
          <div className="mt-2 max-h-60 space-y-1 overflow-y-auto pr-1">
            {[...world.relations].sort((a, b) => valueOf(a) - valueOf(b)).map((r, i) => {
              const a = world.characters.find((c) => c.id === r.a);
              const b = world.characters.find((c) => c.id === r.b);
              if (!a || !b) return null;
              const tone = relationTone(r);
              return (
                <div
                  key={i}
                  onMouseEnter={() => setHover(r)}
                  onMouseLeave={() => setHover(null)}
                  onClick={() => actions.selectCharacter(a.id)}
                  className={`flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-[12px] transition-colors ${hover === r ? 'bg-hull-800' : 'hover:bg-hull-850'}`}
                >
                  <span className="w-28 shrink-0 truncate text-ash-200">
                    {a.name.split(' ')[0]} <span className="text-ash-600">×</span> {b.name.split(' ')[0]}
                  </span>
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-hull-700">
                    <div className="h-full rounded-full transition-all duration-700" style={{ width: `${Math.max(4, valueOf(r))}%`, background: relColor(r) }} />
                  </div>
                  <span className="readout w-7 shrink-0 text-right text-[11px] text-ash-300">{valueOf(r)}</span>
                  <span className="w-[74px] shrink-0 text-right text-[9.5px]" style={{ color: relColor(r) }}>
                    {tone === 'unresolved' ? '◌ UNRESOLVED' : tone === 'conflict' ? '✕ CONFLICT' : '● POSITIVE'}
                  </span>
                </div>
              );
            })}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-ash-600">
            <span className="flex items-center gap-1"><span className="h-0.5 w-4" style={{ background: TONE_COLOR.positive }} />Positive</span>
            <span className="flex items-center gap-1"><span className="h-0.5 w-4" style={{ background: TONE_COLOR.conflict }} />Conflict</span>
            <span className="flex items-center gap-1"><span className="h-0.5 w-4 border-t border-dashed" style={{ borderColor: TONE_COLOR.unresolved }} />Unresolved event</span>
          </div>
          <div className="mt-2 grid grid-cols-5 gap-1 text-center">
            {(['trust', 'respect', 'tension', 'resentment', 'memoryBond'] as const).map((k) => (
              <div key={k} className="rounded border border-line/70 bg-void/40 px-1 py-1">
                <div className="micro-label !text-[8.5px]">{k === 'memoryBond' ? 'BOND' : k.slice(0, 4).toUpperCase()}</div>
              </div>
            ))}
          </div>
          {hover && (
            <div className="bubble-in mt-2 grid grid-cols-5 gap-1 text-center">
              {(['trust', 'respect', 'tension', 'resentment', 'memoryBond'] as const).map((k) => (
                <div key={k} className="rounded border border-line/70 bg-void/40 px-1 py-1">
                  <div className="readout text-[12px] text-ash-200">{hover[k]}</div>
                  <div className="micro-label !text-[8.5px]">{k === 'memoryBond' ? 'BOND' : k.slice(0, 4).toUpperCase()}</div>
                </div>
              ))}
              {hover.unresolved && <p className="col-span-5 mt-1 text-[10.5px] text-caution">◌ unresolved: {hover.unresolved}</p>}
            </div>
          )}
        </div>
      </div>
    </Panel>
  );
}

export function WorldMonitorPage() {
  return (
    <div className="page-in min-h-0 flex-1 overflow-y-auto p-3">
      <div className="grid gap-3 xl:grid-cols-3">
        <ShipStatePanel />
        <PsychologyPanel />
        <RelationshipPanel />
      </div>
    </div>
  );
}
