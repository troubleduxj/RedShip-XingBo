/* ============================================================
   船员监测（替代原型壳 World Monitor）：船员状态表 · 压力走势 · 亲和矩阵。
   只读：全部数据来自 LiveStore；未连接时显示占位，不回退任何 Mock。
   ============================================================ */
import React, { useState } from 'react';
import { CREW_ANIM, CREW_BY_ID } from '@/ship3d/crew.config';
import { ROOMS, type RoomId } from '@/ship3d/ship.config';
import type { LiveState } from '@/live/liveStore';
import { ENUMS, type CrewIdP, type CrewState } from '@/live/protocol';
import {
  INTENT_ZH,
  MOODS,
  MOOD_STYLE,
  affinityMatrix,
  reasonZh,
  type AffinityCell,
  type StressHistory,
} from './model';

const ORDER = ENUMS.crew_id;
const roomZh = (r: string) => ROOMS[r as RoomId]?.zh ?? r;
const shortName = (id: CrewIdP) => CREW_BY_ID[id]?.name ?? id;

export function Panel({ title, en, right, children }: { title: string; en: string; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="panel panel-corners panel-glow flex min-w-0 flex-col">
      <header className="flex h-9 shrink-0 items-center justify-between border-b border-line px-3">
        <div className="flex min-w-0 items-baseline gap-2">
          <h2 className="truncate text-[13px] font-medium text-ash-100">{title}</h2>
          <span className="micro-label hidden truncate sm:inline">{en}</span>
        </div>
        {right}
      </header>
      <div className="min-w-0 flex-1 p-3">{children}</div>
    </section>
  );
}

function Empty({ text }: { text: string }) {
  return <div className="micro-label py-6 text-center">{text}</div>;
}

/* ---------------- 船员状态 ---------------- */

function StressCell({ c }: { c: CrewState }) {
  const color = CREW_ANIM.stressColors[c.tier];
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-24 overflow-hidden rounded-full bg-hull-700/70" aria-hidden>
        <div className="h-full rounded-full transition-all duration-700" style={{ width: `${Math.max(0, Math.min(100, c.stress))}%`, background: color }} />
      </div>
      <span className="readout w-10 text-right text-[12px] tabular-nums text-ash-100">{c.stress.toFixed(1)}</span>
      <span className="chip !px-1.5 !py-0 text-[11px]" style={{ borderColor: `${color}66`, color }}>
        {CREW_ANIM.stressZh[c.tier]}
      </span>
    </div>
  );
}

function Trend({ data }: { data: number[] | undefined }) {
  const w = 96;
  const h = 24;
  if (!data || data.length < 2) return <span className="micro-label">—</span>;
  // 压力量程固定 0–100，便于船员间横向比较
  const pts = data.map((v, i) => `${((i / (data.length - 1)) * w).toFixed(1)},${(h - 2 - (Math.max(0, Math.min(100, v)) / 100) * (h - 4)).toFixed(1)}`);
  const lastY = pts[pts.length - 1].split(',')[1];
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`近 ${data.length} 回合压力 ${data[0].toFixed(0)} → ${data[data.length - 1].toFixed(0)}`}>
      <line x1="0" x2={w} y1={h - 2 - 0.6 * (h - 4)} y2={h - 2 - 0.6 * (h - 4)} stroke="#2c3849" strokeWidth="1" strokeDasharray="2 3" />
      <polyline points={pts.join(' ')} fill="none" stroke="#9daabb" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={w} cy={lastY} r="2.5" fill="#e9eef5" />
    </svg>
  );
}

function CrewPanel({ s, history }: { s: LiveState; history: StressHistory }) {
  const byId = new Map(s.crew.map((c) => [c.id, c]));
  return (
    <Panel
      title="船员状态"
      en="CREW STATUS"
      right={<span className="micro-label">{s.crewRound ? `R${s.crewRound} · ${s.crewFrom === 'snapshot' ? '快照' : '回合推送'}` : ''}</span>}
    >
      {s.crew.length === 0 ? (
        <Empty text="等待后端快照…" />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] border-separate border-spacing-y-1 text-left text-[12.5px]">
            <thead>
              <tr className="micro-label">
                <th className="px-2 font-normal">船员</th>
                <th className="px-2 font-normal">压力</th>
                <th className="px-2 font-normal">走势（0–100，虚线 = 高压线 60）</th>
                <th className="px-2 font-normal">位置</th>
                <th className="px-2 font-normal">意图 · 原因</th>
                <th className="px-2 font-normal">信物</th>
              </tr>
            </thead>
            <tbody>
              {ORDER.map((id) => {
                const c = byId.get(id);
                const def = CREW_BY_ID[id];
                if (!c) return null;
                return (
                  <tr key={id} className="bg-hull-850/60">
                    <td className="rounded-l-sm px-2 py-1.5">
                      <div className="flex items-center gap-2">
                        <span className="inline-block h-2 w-2 rounded-full" style={{ background: def?.color }} aria-hidden />
                        <span className="text-ash-100">{c.name}</span>
                        <span className="micro-label">{def?.role}</span>
                      </div>
                    </td>
                    <td className="px-2 py-1.5">
                      <StressCell c={c} />
                    </td>
                    <td className="px-2 py-1.5">
                      <Trend data={history.series[id]} />
                    </td>
                    <td className="px-2 py-1.5 text-ash-200">{roomZh(c.room)}</td>
                    <td className="px-2 py-1.5 text-ash-200">
                      {INTENT_ZH[c.intent]} <span className="micro-label ml-1">{reasonZh(c.reason, roomZh)}</span>
                    </td>
                    <td className="rounded-r-sm px-2 py-1.5">
                      {c.token.triggered ? <span className="text-caution">已触发{c.token.edge ? ' · 本回合' : ''}</span> : <span className="micro-label">—</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

/* ---------------- 亲和矩阵 ---------------- */

function cellLabel(c: AffinityCell): string {
  const mood = MOODS.find((m) => m.id === c.mood)!.zh;
  const d = c.delta ? ` · 本回合 ${c.delta > 0 ? '+' : ''}${c.delta.toFixed(1)}` : '';
  return `${shortName(c.source)} → ${shortName(c.target)}：${c.value.toFixed(1)}（${mood}）${d}`;
}

function AffinityPanel({ s }: { s: LiveState }) {
  const matrix = affinityMatrix(s.affinity, ORDER);
  const [hover, setHover] = useState<AffinityCell | null>(null);
  const changes = s.affinity?.changes ?? [];
  const hasData = (s.affinity?.pairs.length ?? 0) > 0;

  return (
    <Panel title="亲和矩阵" en="AFFINITY · 行 → 列" right={<span className="micro-label">0–100</span>}>
      {!hasData ? (
        <Empty text="等待后端快照…" />
      ) : (
        <div className="space-y-3">
          <table className="w-full table-fixed border-separate border-spacing-[2px] text-center text-[12px]" onMouseLeave={() => setHover(null)}>
            <caption className="sr-only">船员有向亲和度，行为评价者，列为被评价者</caption>
            <thead>
              <tr>
                <th className="w-16" />
                {ORDER.map((id) => (
                  <th key={id} scope="col" className="micro-label truncate pb-1 font-normal">
                    {shortName(id)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {matrix.map((row, i) => (
                <tr key={ORDER[i]}>
                  <th scope="row" className="micro-label truncate pr-1 text-right font-normal">
                    {shortName(ORDER[i])}
                  </th>
                  {row.map((cell, j) =>
                    cell ? (
                      <td
                        key={ORDER[j]}
                        tabIndex={0}
                        title={cellLabel(cell)}
                        aria-label={cellLabel(cell)}
                        onMouseEnter={() => setHover(cell)}
                        onFocus={() => setHover(cell)}
                        className="relative h-9 rounded-[4px] tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ash-100"
                        style={{
                          background: MOOD_STYLE[cell.mood].fill,
                          color: MOOD_STYLE[cell.mood].ink,
                          boxShadow: hover === cell ? 'inset 0 0 0 2px #e9eef5' : undefined,
                        }}
                      >
                        {cell.value.toFixed(0)}
                        {cell.delta !== 0 && (
                          <span className="absolute right-0.5 top-0 text-[9px] font-semibold" aria-hidden>
                            {cell.delta > 0 ? '▲' : '▼'}
                          </span>
                        )}
                      </td>
                    ) : (
                      <td key={ORDER[j]} className="h-9 rounded-[4px] bg-hull-900/60" aria-hidden />
                    ),
                  )}
                </tr>
              ))}
            </tbody>
          </table>

          <div className="min-h-[18px] text-[12px] text-ash-200" aria-live="polite">
            {hover ? cellLabel(hover) : <span className="micro-label">悬停或聚焦格子查看详情；▲▼ = 本回合变化</span>}
          </div>

          <ul className="flex flex-wrap gap-x-3 gap-y-1" aria-label="心境档位图例">
            {MOODS.map((m, k) => (
              <li key={m.id} className="flex items-center gap-1.5 text-[11.5px] text-ash-300">
                <span className="inline-block h-3 w-3 rounded-[3px]" style={{ background: MOOD_STYLE[m.id].fill }} aria-hidden />
                {m.zh}
                <span className="micro-label">
                  {m.min}–{k + 1 < MOODS.length ? MOODS[k + 1].min : 100}
                </span>
              </li>
            ))}
          </ul>

          <div>
            <div className="micro-label mb-1">本回合变化</div>
            {changes.length === 0 ? (
              <span className="micro-label">无</span>
            ) : (
              <ul className="space-y-0.5 text-[12px]">
                {changes.map((c, k) => (
                  <li key={k} className="flex justify-between gap-2 text-ash-200">
                    <span>
                      {shortName(c.source)} → {shortName(c.target)}
                    </span>
                    <span className="tabular-nums text-ash-100">
                      {c.delta > 0 ? '▲ +' : '▼ '}
                      {c.delta.toFixed(1)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </Panel>
  );
}

export function MonitorView({ s, history }: { s: LiveState; history: StressHistory }) {
  return (
    <div className="grid min-h-0 gap-3 p-3 xl:grid-cols-[minmax(0,1.6fr)_minmax(360px,1fr)]">
      <CrewPanel s={s} history={history} />
      <AffinityPanel s={s} />
    </div>
  );
}
