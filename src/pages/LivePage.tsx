import React, { useEffect, useRef, useState } from 'react';
import { Viewport3D } from '@/components/Viewport3D';
import { Bar, Panel, StatusTag } from '@/components/ui';
import { ROOMS } from '@/data/mock';
import { influencePct } from '@/sim/engine';
import { useSim } from '@/sim/SimulationContext';
import type { Character } from '@/types';

/* ============================================================
   01 · LIVE BROADCAST —— 3D 直播观察页
   观众 = Observer：不控制角色，通过集体影响力参与氛围
   ============================================================ */

function stressTone(v: number) {
  if (v >= 80) return { bar: 'bg-signal', label: 'Critical' };
  if (v >= 60) return { bar: 'bg-signal', label: 'High' };
  if (v >= 30) return { bar: 'bg-caution', label: 'Elevated' };
  return { bar: 'bg-telemetry', label: 'Calm' };
}

/* ---------- CHARACTER SPOTLIGHT ---------- */

function Spotlight() {
  const { world, actions } = useSim();
  const focus = world.characters.find((c) => c.id === world.focusCharacterId);
  if (!focus) return null;
  const hotRel = world.relations
    .filter((r) => r.a === focus.id || r.b === focus.id)
    .sort((a, b) => b.tension - a.tension)[0];
  const rival = hotRel ? world.characters.find((c) => c.id === (hotRel.a === focus.id ? hotRel.b : hotRel.a)) : undefined;
  const st = stressTone(focus.stress);

  return (
    <Panel
      title="Character Spotlight"
      en="STORY FOCUS"
      right={<span className="chip border-signal/50 text-signal">DIRECTOR PICK</span>}
      bodyClassName="p-3"
    >
      <div className="flex items-start gap-3">
        <span
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-2 text-[15px] font-semibold"
          style={{ borderColor: focus.color, color: focus.color, background: `${focus.color}14`, boxShadow: `0 0 18px ${focus.color}33` }}
        >
          {focus.name.split(' ').map((w) => w[0]).slice(0, 2).join('')}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[15px] font-semibold text-ash-100">{focus.name}</span>
            <span className="readout text-[15px] font-semibold text-signal">{world.dramaScore}<span className="text-[10px] text-ash-500">/100</span></span>
          </div>
          <div className="micro-label mt-0.5">{focus.role}</div>
          <div className="mt-2 space-y-1 text-[12px]">
            <p><span className="micro-label inline-block w-[92px]">Current Action</span><span className="text-ash-200">{focus.activity}</span></p>
            <p><span className="micro-label inline-block w-[92px]">Emotional State</span><span className="text-ash-200">{st.label} · {focus.emotion.label}</span></p>
            <p>
              <span className="micro-label inline-block w-[92px]">Conflict</span>
              {rival && hotRel && hotRel.tension >= 45 ? (
                <button className="text-signal underline-offset-2 hover:underline cursor-pointer" onClick={() => actions.selectCharacter(rival.id)}>
                  {rival.name}
                </button>
              ) : (
                <span className="text-ash-500">— none active —</span>
              )}
            </p>
          </div>
          <Bar value={world.dramaScore} className="mt-2.5" barClass="bg-signal" />
          <p className="mt-1.5 text-[11px] italic leading-relaxed text-ash-500">
            “{focus.thought}”
          </p>
          <button className="btn mt-2 w-full !py-1 !text-[11.5px]" onClick={() => actions.setActiveCam(ROOMS.find((r) => r.id === focus.room)!.camId, focus.room)}>
            Follow with camera → {ROOMS.find((r) => r.id === focus.room)?.camId}
          </button>        </div>
      </div>
    </Panel>
  );
}

/* ---------- CREW TELEMETRY & PSYCH ---------- */

function CrewTelemetryCard({ c }: { c: Character }) {
  const { world, selectedCharacterId, actions } = useSim();
  const selected = selectedCharacterId === c.id;
  const st = stressTone(c.stress);
  const supPct = influencePct(world.influence, c.id);
  const lastMem = c.memories[0];

  return (
    <div
      className={`cursor-pointer border-b border-line/60 px-3 py-2.5 transition-colors last:border-0 ${selected ? 'bg-hull-800/70' : 'hover:bg-hull-850/60'}`}
      onClick={() => actions.selectCharacter(selected ? null : c.id)}
    >
      <div className="flex items-center gap-2.5">
        <span
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 text-[11px] font-semibold ${selected ? 'scale-105' : ''}`}
          style={{ borderColor: c.color, color: c.color, background: `${c.color}14`, transition: 'all .2s' }}
        >
          {c.name.split(' ').map((w) => w[0]).slice(0, 2).join('')}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-2">
            <span className="text-[13px] font-medium text-ash-100">{c.name}</span>
            {world.focusCharacterId === c.id && <span className="chip !border-signal/50 !py-0 !text-[9px] text-signal">FOCUS</span>}
            {c.speaking && <span className="h-1.5 w-1.5 rounded-full bg-signal live-dot" />}
          </div>
          <div className="mt-0.5 truncate text-[11px] text-ash-500">{c.role}</div>
        </div>
        <div className="shrink-0 text-right">
          <div className="readout text-[12px]" style={{ color: c.emotion.valence > 15 ? '#35d0ba' : c.emotion.valence < -15 ? '#ff5c4d' : '#9daabb' }}>
            {c.emotion.label}
          </div>
          <div className="flex items-center justify-end gap-1.5">
            <span className="micro-label">stress</span>
            <span className={`readout text-[12px] ${st.bar === 'bg-signal' ? 'text-signal' : st.bar === 'bg-caution' ? 'text-caution' : 'text-telemetry'}`}>{c.stress}</span>
          </div>
          <Bar value={c.stress} className="mt-1 w-20" barClass={st.bar} />
        </div>
      </div>

      {/* 心理层：内心独白 / 隐藏动机 */}
      <p className="mt-1.5 truncate pl-11 text-[11.5px] italic leading-snug text-ash-300" title={c.thought}>
        “{c.thought}”
      </p>
      <p className="truncate pl-11 text-[10.5px] leading-snug text-ash-600" title={c.hiddenMotivation}>
        ↳ motive: {c.hiddenMotivation}
      </p>

      {/* 状态行 */}
      <div className="mt-1.5 flex items-center gap-1.5 pl-11">
        <StatusTag tone={c.emotion.valence > 15 ? 'telemetry' : c.emotion.valence < -15 ? 'signal' : 'neutral'}>{c.activityState.toUpperCase()}</StatusTag>
        <span className="chip !px-1.5 !py-0 !text-[9.5px]" title="Observer collective support">{supPct}% support</span>
      </div>

      {selected && (
        <div className="mt-2.5 space-y-2 rounded border border-line/70 bg-void/40 p-2">
          <div>
            <div className="micro-label">Hidden Motivation</div>
            <p className="mt-0.5 text-[12px] text-ash-200">{c.hiddenMotivation}</p>
          </div>
          <div>
            <div className="micro-label">Recent Memory</div>
            {c.memories.slice(0, 3).map((m, i) => (
              <p key={i} className="mt-0.5 flex gap-2 text-[11.5px] leading-snug text-ash-300">
                <span className="readout shrink-0 text-[10px] text-ash-600">Day {m.day}</span>
                <span className="min-w-0">{m.text}</span>
              </p>
            ))}
            {!c.memories.length && <p className="mt-0.5 text-[11px] text-ash-600">—</p>}
          </div>
          <button
            className="btn w-full !py-1 !text-[11.5px] !border-telemetry/40 !text-telemetry"
            onClick={(e) => { e.stopPropagation(); actions.castSupport(c.id); }}
          >
            ◈ Add observer support
          </button>
        </div>
      )}
      {lastMem && !selected && (
        <p className="mt-1 truncate pl-11 text-[10px] text-ash-600">
          Day {lastMem.day}: {lastMem.text}
        </p>
      )}
    </div>
  );
}

/* ---------- OBSERVER INFLUENCE ---------- */

function InfluenceBar() {
  const { world, actions } = useSim();
  const inf = world.influence;
  const total = Object.values(inf.supports).reduce((s, n) => s + n, 0) || 1;
  const sorted = [...world.characters].sort((a, b) => (inf.supports[b.id] ?? 0) - (inf.supports[a.id] ?? 0));
  const top = sorted[0];

  return (
    <Panel
      title="Observer Influence"
      en="COLLECTIVE · 集体影响力"
      right={<span className="chip">{inf.participants.toLocaleString()} participating</span>}
      bodyClassName="p-3"
    >
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <div>
          <div className="micro-label">Crew Morale</div>
          <div className="mt-0.5 flex items-baseline gap-2">
            <span className={`readout text-lg ${inf.morale >= 55 ? 'text-telemetry' : inf.morale >= 40 ? 'text-caution' : 'text-signal'}`}>{inf.morale}</span>
            <Bar value={inf.morale} className="w-24" barClass={inf.morale >= 55 ? 'bg-telemetry' : inf.morale >= 40 ? 'bg-caution' : 'bg-signal'} />
          </div>
        </div>
        <div>
          <div className="micro-label">Social Atmosphere</div>
          <div className="mt-0.5 flex items-baseline gap-2">
            <span className={`readout text-lg ${inf.atmosphere >= 55 ? 'text-telemetry' : inf.atmosphere >= 40 ? 'text-caution' : 'text-signal'}`}>{inf.atmosphere}</span>
            <Bar value={inf.atmosphere} className="w-24" barClass={inf.atmosphere >= 55 ? 'bg-telemetry' : inf.atmosphere >= 40 ? 'bg-caution' : 'bg-signal'} />
          </div>
        </div>
        <div className="min-w-0 flex-1">
          <div className="micro-label">
            Collective signal — <span style={{ color: top.color }}>{top.name.split(' ')[0]} {Math.round(((inf.supports[top.id] ?? 0) / total) * 100)}%</span>
            <span className="text-ash-600"> · shapes morale & future decisions</span>
          </div>
          <div className="mt-1.5 flex h-2 overflow-hidden rounded-full bg-hull-700">
            {sorted.map((c) => (
              <div
                key={c.id}
                title={`${c.name}: ${inf.supports[c.id] ?? 0}`}
                className="h-full transition-all duration-700"
                style={{ width: `${((inf.supports[c.id] ?? 0) / total) * 100}%`, background: c.color, opacity: 0.85 }}
              />
            ))}
          </div>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {sorted.slice(0, 4).map((c) => (
          <button key={c.id} className="chip cursor-pointer transition-opacity hover:opacity-100 opacity-80" style={{ borderColor: `${c.color}66` }} onClick={() => actions.castSupport(c.id)}>
            ◈ {c.name.split(' ')[0]}
          </button>
        ))}
        <span className="micro-label self-center">Observer 不能控制角色，只能影响氛围</span>
      </div>
    </Panel>
  );
}

/* ---------- LIVE STREAM CHAT ---------- */

function ChatPanel() {
  const { danmaku, actions } = useSim();
  const [text, setText] = useState('');
  const listRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  useEffect(() => {
    const el = listRef.current;
    if (el && stick.current) el.scrollTop = 0;
  }, [danmaku]);

  return (
    <Panel title="Live Stream Chat" en="DANMAKU" right={<span className="chip">{danmaku.length} msgs</span>} className="h-44 lg:h-[188px]">
      <div className="flex h-full flex-col">
        <div
          ref={listRef}
          className="min-h-0 flex-1 space-y-1 overflow-y-auto px-3 py-2"
          onScroll={(e) => { stick.current = e.currentTarget.scrollTop < 24; }}
        >
          {danmaku.length === 0 && <p className="py-4 text-center text-[12px] text-ash-600">Waiting for observers…</p>}
          {danmaku.map((d) => (
            <p key={d.id} className={`text-[12.5px] leading-snug ${d.self ? 'text-ash-100' : 'text-ash-300'}`}>
              <span className={`readout mr-1.5 text-[10.5px] ${d.self ? 'text-signal' : 'text-telemetry'}`}>{d.self ? 'you' : d.user}</span>
              {d.text}
            </p>
          ))}
        </div>
        <form
          className="flex shrink-0 items-center gap-2 border-t border-line/70 p-2"
          onSubmit={(e) => { e.preventDefault(); actions.sendDanmaku(text); setText(''); }}
        >
          <span className="chip shrink-0 border-signal/40 text-signal">OBSERVER</span>
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Say something to the stream…"
            className="min-w-0 flex-1 px-2.5 py-1.5 text-[12.5px] placeholder:text-ash-600"
            maxLength={60}
          />
          <button type="submit" className="btn shrink-0">Send</button>
        </form>
      </div>
    </Panel>
  );
}

/* ---------- 页面 ---------- */

export function LivePage() {
  const { world, danmaku, actions } = useSim();

  return (
    <div className="page-in flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3 xl:grid xl:grid-cols-[minmax(0,1fr)_360px] xl:grid-rows-[minmax(0,1fr)_auto] xl:overflow-hidden">
      {/* 中央：3D 视口 + 机位 + 影响力 + 聊天 */}
      <div className="flex min-w-0 flex-col gap-3">
        <div className="panel panel-corners panel-glow p-2">
          <Viewport3D danmaku={danmaku} />
          {/* 机位排 */}
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span className="micro-label shrink-0 pr-1">CAMERAS</span>
            {ROOMS.map((r) => (
              <button
                key={r.id}
                onClick={() => actions.setActiveCam(r.camId, r.id)}
                className={`chip shrink-0 cursor-pointer transition-colors ${
                  world.activeRoom === r.id && world.camMode === 'manual' ? 'border-signal/50 bg-signal-soft text-signal'
                  : world.activeRoom === r.id ? 'border-signal/40 text-signal' : 'hover:border-line-strong'
                }`}
              >
                {r.camId} {r.en}
              </button>
            ))}
            <button
              onClick={() => actions.setCamMode('auto')}
              className={`chip shrink-0 cursor-pointer transition-colors ${world.camMode === 'auto' ? 'border-telemetry/50 bg-telemetry-soft text-telemetry' : 'hover:border-line-strong'}`}
            >
              ◉ AUTO AI DIRECTOR
            </button>
          </div>
        </div>

        {/* 移动端：SPOTLIGHT + 角色卡 */}
        <div className="xl:hidden">
          <Spotlight />
        </div>
        <div className="xl:hidden">
          <Panel title="Crew Telemetry & Psych" en="PSYCH" className="max-h-96">
            <div className="h-full overflow-y-auto">
              {world.characters.map((c) => <CrewTelemetryCard key={c.id} c={c} />)}
            </div>
          </Panel>
        </div>

        <InfluenceBar />
        <ChatPanel />
      </div>

      {/* 右侧：SPOTLIGHT + 心理遥测（桌面） */}
      <div className="hidden min-w-0 flex-col gap-3 xl:flex">
        <Spotlight />
        <Panel
          title="Crew Telemetry & Psych"
          en="心理遥测"
          className="min-h-0 flex-1"
          right={<span className="micro-label">6 SOULS ABOARD</span>}
          bodyClassName="overflow-y-auto"
        >
          <div className="h-full">
            <div className="border-b border-line/60 px-3 py-2 text-[11px] leading-relaxed text-ash-500">
              点击船员展开隐藏动机与记忆。红船没有血条——只有人。
            </div>
            {world.characters.map((c) => <CrewTelemetryCard key={c.id} c={c} />)}
          </div>
        </Panel>
      </div>
    </div>
  );
}
