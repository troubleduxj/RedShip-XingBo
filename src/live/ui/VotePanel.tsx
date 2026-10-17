/* ============================================================
   投票面板（plan §6.7 / §6.5）与 VoteLayer（版面接入）：
   - 预告：事件标题、地点、流式情境文本、预告倒计时；投票 / 缓冲：A–D（未解锁灰显 + 原因）、倒计时条、
     实时票数条（宽度 = 份额，带票数，role="meter"）、有效票 / 最少票；结果：高亮胜出项、来源、融合拆解一行。
   - 横屏右栏 OVERLAY.landscape.vote；竖屏事件生命周期内替换 ShipMap 区（VoteLayer 不渲染 map）。
   - 倒计时：后端 remaining_ms + 本地单调时钟（performance.now）插值；暂停时不倒数。
   - 「观众即船长 · 投票中」角标：横屏单视图左上（竖屏监控墙由 FeedTags 画在高亮那一路）。
   live / reconnecting 才显示（local = P4 行为）。
   ============================================================ */
import { useEffect, useRef, useState } from 'react';
import { PALETTE, type StageLayout } from '@/ship3d/ship.config';
import { useFeedHighlight } from '@/ship3d/stage/feedHighlight';
import { useShipStage } from '@/ship3d/stage/ShipStageContext';
import { isMonitorWall } from '@/ship3d/stage/stageReducer';
import { OVERLAY, type OverlayRect } from '../live.config';
import type { EventStage, LiveEventState, LiveState } from '../liveStore';
import type { VoteSource } from '../protocol';
import { useLiveState } from '../LiveBridge';
import { isLiveConn } from './LiveXin';

const STAGE_ZH: Record<EventStage, string> = { preview: '事件预告', voting: '投票中', buffer: '缓冲', resolving: '结算中', result: '决议' };
export const SOURCE_ZH: Record<VoteSource, string> = { vote: '观众投票', auto_agent_fallback: '票数不足·自动决策', auto_agent: '自动决策' };

/** 剩余 ms：以收到 phase / remaining 的时刻为锚，用单调时钟插值 */
function useRemaining(s: LiveState): number {
  const anchor = useRef({ at: -1, rem: 0, perf: 0 });
  if (anchor.current.at !== s.phaseAt || anchor.current.rem !== s.phaseRemainingMs) {
    anchor.current = { at: s.phaseAt, rem: s.phaseRemainingMs, perf: performance.now() };
  }
  const [, tick] = useState(0);
  useEffect(() => {
    const h = setInterval(() => tick((n) => n + 1), 100);
    return () => clearInterval(h);
  }, []);
  if (s.paused) return anchor.current.rem;
  return Math.max(0, anchor.current.rem - (performance.now() - anchor.current.perf));
}

function stageTotal(e: LiveEventState): number {
  if (e.stage === 'preview') return e.previewMs;
  if (e.stage === 'voting') return e.windowMs;
  if (e.stage === 'buffer') return e.bufferMs;
  return 0;
}

function Panel({ s, rect, compact, live }: { s: number; rect: OverlayRect; compact: boolean; live: LiveState }) {
  const e = live.event!;
  const remaining = useRemaining(live);
  const total = stageTotal(e);
  const frac = total > 0 ? Math.min(1, remaining / total) : 0;
  const counting = e.stage === 'preview' || e.stage === 'voting' || e.stage === 'buffer';
  const valid = e.tally.valid;
  const minValid = e.result?.min_valid ?? live.config?.vote.min_valid ?? 0;
  const winner = e.result?.chosen_option ?? null;
  const text = e.narration.narration || e.narration.broadcast;
  const fs = (n: number) => n * s;
  const weights = e.result?.breakdown.weights;
  /** 横屏窄栏（356 宽）里 3–4 个选项时收紧字号与内边距，保证选项和结果行都放得下 */
  const dense = !compact && e.options.length > 2;

  const options = (
    <div className={compact ? 'grid grid-cols-2' : 'flex flex-col'} style={{ gap: fs(compact ? 8 : dense ? 8 : 12) }} role="list" aria-label="选项">
      {(e.options.length ? e.options : []).map((o) => {
        const votes = e.tally.counts[o.option_id] ?? 0;
        const share = valid > 0 ? votes / valid : 0;
        const win = winner === o.option_id;
        return (
          <div
            key={o.option_id}
            role="listitem"
            className="relative overflow-hidden rounded-sm"
            style={{
              padding: `${fs(compact ? 6 : dense ? 7 : 10)}px ${fs(12)}px`,
              border: `${Math.max(1, 2 * s)}px solid ${win ? PALETTE.amber : o.enabled ? '#5a6578' : '#2a2f38'}`,
              background: win ? 'rgba(240,180,41,0.16)' : 'rgba(10,14,20,0.75)',
              opacity: o.enabled ? (winner && !win ? 0.6 : 1) : 0.4,
            }}
            data-testid={`vote-opt-${o.option_id}`}
            data-enabled={o.enabled ? '1' : '0'}
            data-winner={win ? '1' : undefined}
          >
            <div className="flex items-start" style={{ gap: fs(10) }}>
              <span className="shrink-0 font-mono font-bold" style={{ color: win ? PALETTE.amber : '#fff', fontSize: fs(compact ? 24 : 28) }}>
                {o.option_id}
              </span>
              <span className={`min-w-0 flex-1 text-ash-100 ${compact ? 'truncate' : ''}`} style={{ fontSize: fs(compact || dense ? 20 : 22), lineHeight: 1.35 }}>
                {o.text}
                {!o.enabled && o.reason && <span className="block text-ash-400" style={{ fontSize: fs(16) }}>未解锁：{o.reason}</span>}
              </span>
              <span className="shrink-0 font-mono text-white" style={{ fontSize: fs(compact || dense ? 20 : 22) }}>
                {votes}
              </span>
            </div>
            <div
              className="relative overflow-hidden rounded-sm bg-white/10"
              style={{ height: fs(compact ? 6 : 8), marginTop: fs(6) }}
              role="meter"
              aria-label={`${o.option_id} 票数`}
              aria-valuemin={0}
              aria-valuemax={Math.max(1, valid)}
              aria-valuenow={votes}
              aria-valuetext={`${votes} 票，${Math.round(share * 100)}%`}
            >
              <div className="absolute inset-y-0 left-0" style={{ width: `${share * 100}%`, background: win ? PALETTE.amber : PALETTE.oathRed, transition: 'width 240ms linear' }} />
            </div>
          </div>
        );
      })}
    </div>
  );

  return (
    <section
      role="region"
      aria-label="船长投票"
      className="pointer-events-none absolute z-[25] flex overflow-hidden font-sans text-white"
      style={{
        left: rect.x * s,
        top: rect.y * s,
        width: rect.w * s,
        height: rect.h * s,
        flexDirection: compact ? 'row' : 'column',
        gap: fs(compact ? 16 : 14),
        padding: fs(compact ? 14 : 20),
        background: compact ? 'rgba(4,7,12,0.96)' : 'rgba(4,7,12,0.84)',
        border: `${Math.max(1, 2 * s)}px solid ${PALETTE.oathRed}aa`,
      }}
      data-testid="vote-panel"
      data-stage={e.stage}
    >
      <div className="flex shrink-0 flex-col" style={{ gap: fs(8), width: compact ? fs(330) : undefined }}>
        <div className="flex items-center font-mono" style={{ gap: fs(10), fontSize: fs(18) }}>
          <span style={{ background: PALETTE.oathRed, padding: `${fs(2)}px ${fs(8)}px` }} data-testid="vote-stage">
            {STAGE_ZH[e.stage]}
          </span>
          <span className="text-ash-300">船长投票</span>
          {counting && (
            <span className="ml-auto" style={{ color: PALETTE.amber, fontSize: fs(22) }} data-testid="vote-countdown">
              {live.paused ? '暂停 ' : ''}
              {Math.ceil(remaining / 1000)}s
            </span>
          )}
        </div>
        {counting && (
          <div className="overflow-hidden bg-white/10" style={{ height: fs(6) }} aria-hidden="true">
            <div className="h-full" style={{ width: `${frac * 100}%`, background: PALETTE.amber }} />
          </div>
        )}
        <div className="font-bold" style={{ fontSize: fs(compact ? 26 : 30), lineHeight: 1.25 }} data-testid="vote-title">
          {e.info.title}
        </div>
        <div className="font-mono text-ash-300" style={{ fontSize: fs(16) }}>
          ◆ {e.info.location_label} · {e.info.kind === 'major' ? '重大事件' : '日常事件'}
        </div>
        {compact && e.options.length > 0 && (
          <div className="font-mono text-ash-300" style={{ fontSize: fs(16) }}>
            有效票 {valid} / 最少 {minValid}
          </div>
        )}
        {compact && e.result && <ResultLine e={e} s={s} weights={weights} />}
      </div>
      {(!compact || e.options.length === 0) && text && (
        <p className={`m-0 text-ash-200 ${compact ? 'min-w-0 flex-1' : ''}`} style={{ fontSize: fs(compact ? 20 : 20), lineHeight: 1.5, maxHeight: compact ? undefined : fs(190), overflow: 'hidden' }} data-testid="vote-narration">
          {text}
        </p>
      )}
      {e.options.length > 0 && <div className={compact ? 'min-w-0 flex-1' : ''}>{options}</div>}
      {!compact && e.options.length > 0 && (
        <div className="mt-auto font-mono text-ash-300" style={{ fontSize: fs(18) }}>
          有效票 {valid} / 最少 {minValid}
          {e.result && <ResultLine e={e} s={s} weights={weights} />}
        </div>
      )}
    </section>
  );
}

function ResultLine({ e, s, weights }: { e: LiveEventState; s: number; weights?: { poll: number; preset: number } }) {
  const r = e.result!;
  const w = r.breakdown.per_option[r.chosen_option];
  const rule =
    r.breakdown.rule === 'weighted' && weights
      ? `观众 ${Math.round(weights.poll * 100)}% · 船长风格 ${Math.round(weights.preset * 100)}%`
      : r.breakdown.rule === 'majority'
        ? '简单多数'
        : '';
  return (
    <div className="font-sans text-white" style={{ fontSize: 18 * s, marginTop: 6 * s, lineHeight: 1.4 }} data-testid="vote-result" data-source={r.source}>
      <span style={{ color: PALETTE.amber }}>■ {r.chosen_option}</span> · {SOURCE_ZH[r.source]}
      {rule && <span className="block text-ash-300">{rule}{w && r.source === 'vote' ? ` · 融合 ${w.fused.toFixed(2)}` : ''}</span>}
    </div>
  );
}

function Badge({ s, x, y }: { s: number; x: number; y: number }) {
  return (
    <div
      className="pointer-events-none absolute z-[26] whitespace-nowrap font-bold text-white"
      style={{ left: x * s, top: y * s, padding: `${4 * s}px ${14 * s}px`, fontSize: 22 * s, background: PALETTE.oathRed, letterSpacing: '0.08em', boxShadow: `0 0 ${14 * s}px ${PALETTE.oathRed}aa` }}
      data-testid="captain-badge"
    >
      观众即船长 · 投票中
    </div>
  );
}

/**
 * 版面接入：横屏 = map + 右栏面板 + 单视图角标；竖屏 = 事件生命周期内面板替换 ShipMap 区，否则 map。
 * map 由 ShipStage 传入（ship3d 的 ShipMap）。
 */
export function VoteLayer({ layout, s, map }: { layout: StageLayout; s: number; map: React.ReactNode }) {
  const live = useLiveState();
  const { state } = useShipStage();
  const hl = useFeedHighlight();
  const ev = isLiveConn(live.connection) ? live.event : null;
  const o = OVERLAY[layout];
  const wall = isMonitorWall(state);
  const badge = hl.badge && !wall && state.mode === 'cutaway';
  if (layout === 'portrait') {
    return (
      <>
        {ev ? <Panel s={s} rect={o.vote} compact live={live} /> : map}
        {badge && <Badge s={s} x={o.badge.x} y={o.badge.y} />}
      </>
    );
  }
  return (
    <>
      {map}
      {ev && <Panel s={s} rect={o.vote} compact={false} live={live} />}
      {badge && <Badge s={s} x={o.badge.x} y={o.badge.y} />}
    </>
  );
}
