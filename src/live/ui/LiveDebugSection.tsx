/* ============================================================
   调试面板「联调」区（plan §6.8），由 ShipStage 作为 DebugPanel 的 extra 传入（ship3d 不 import live）：
   连接状态 / 协议版本 / 回合 / 阶段 / 剩余时间；暂停 / 继续 / 单步（control，需 debug 角色）；
   模拟观众（人数 1–500、A–D 权重、自动投票开关、手动 A–D、同一用户重投）；
   导播（自动、同步到后端）；立绘预览（船员 × 表情 → 示例台词）。
   发往后端的控件在非 live 时禁用并提示「需连接后端」。
   ============================================================ */
import { useEffect, useRef, useState } from 'react';
import { CREW, CREW_BY_ID } from '@/ship3d/crew.config';
import type { CrewId } from '@/ship3d/ship.config';
import { planAudience, seedOf } from '../audienceSim';
import { directorControl, useDirectorControl } from '../directorControl';
import { EXPRESSIONS, EXPRESSION_STYLE, type Expression } from '../expression.config';
import { AUDIENCE } from '../live.config';
import { PROTOCOL_VERSION, type OptionId } from '../protocol';
import { useLive, useLiveState } from '../LiveBridge';
import { portraitPreview } from './portraitPreview';

const btn =
  'rounded-sm border border-line-strong bg-hull-800 px-1.5 py-0.5 text-[11px] text-ash-200 hover:border-caution hover:text-caution disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline focus-visible:outline-1 focus-visible:outline-caution';
const on = '!border-caution !text-caution';
const OPTS: OptionId[] = ['A', 'B', 'C', 'D'];
const sel = 'min-w-0 flex-1 rounded-sm border border-line-strong bg-hull-800 px-1 py-0.5 text-[11px] text-ash-200';

/** 剩余时间（秒，按收到时刻插值；暂停不倒数） */
function useRemainingS(phaseAt: number, remainingMs: number, paused: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const h = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(h);
  }, []);
  return Math.max(0, Math.ceil((remainingMs - (paused ? 0 : now - phaseAt)) / 1000));
}

export function LiveDebugSection() {
  const s = useLiveState();
  const live = useLive();
  const dc = useDirectorControl();
  const isLive = s.connection === 'live';
  const controls = isLive && !!s.hello?.controls;
  const remaining = useRemainingS(s.phaseAt, s.phaseRemainingMs, s.paused);

  // 模拟观众
  const [count, setCount] = useState(AUDIENCE.defaultCount);
  const [weights, setWeights] = useState<Record<OptionId, number>>({ A: 60, B: 30, C: 10, D: 0 });
  const [auto, setAuto] = useState(false);
  const manualN = useRef(0);
  const [sent, setSent] = useState(0);
  const ev = s.event;
  const voteOpen = isLive && !!ev && (ev.stage === 'voting' || ev.stage === 'buffer');
  const enabledOpts = ev ? ev.options.filter((o) => o.enabled).map((o) => o.option_id) : [];

  // 自动投票：每个事件进入投票时按分布排期一次，发送间隔 ≥ 1000 / maxPerSecond ms
  const autoRef = useRef({ auto, count, weights });
  autoRef.current = { auto, count, weights };
  const evKey = voteOpen && ev ? `${ev.round}:${ev.info.event_id}` : null;
  useEffect(() => {
    if (!evKey || !ev || !autoRef.current.auto) return;
    const plan = planAudience({ count: autoRef.current.count, weights: autoRef.current.weights, enabled: enabledOpts, windowMs: ev.windowMs, seed: seedOf(evKey) });
    const gap = 1000 / AUDIENCE.maxPerSecond;
    let t = 0;
    const eventId = ev.info.event_id;
    const hs = plan.map((v) => {
      t = Math.max(v.atMs, t + gap);
      return setTimeout(() => {
        if (live.sendVote(eventId, v.optionId, v.userId)) setSent((n) => n + 1);
      }, t);
    });
    return () => hs.forEach(clearTimeout);
    // 新事件进入投票或打开开关时排期一次；关闭开关取消未发出的票。
    // ev / enabledOpts / live 刻意不进依赖：事件的计票每秒都在变，进依赖会反复重排整批定时器。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [evKey, auto]);

  const vote = (o: OptionId, user?: string) => {
    if (!ev) return;
    const id = user ?? `manual-${++manualN.current}`;
    if (live.sendVote(ev.info.event_id, o, id)) setSent((n) => n + 1);
  };

  // 立绘预览
  const [pCrew, setPCrew] = useState<CrewId>('zhou_shenxing');
  const [pExpr, setPExpr] = useState<Expression>('neutral');

  const hint = isLive ? '' : '需连接后端';
  const ack = s.lastVoteAck;

  return (
    <div className="mb-1.5 space-y-1.5 border-t border-line pt-1.5 text-ash-400" data-testid="live-section">
      <div>
        联调 <span className="text-caution" data-testid="live-state">{s.connection}</span> · v{s.hello ? PROTOCOL_VERSION : '—'} · 回合{' '}
        <span data-testid="live-round">{s.round}</span>
        {s.shipTime ? ` · 舰时 D${s.shipTime.day} ${s.shipTime.time}` : ''} · <span data-testid="live-phase">{s.phase}</span>
        {s.phase !== 'idle' && s.phaseRemainingMs > 0 ? ` ${remaining}s` : ''}
        {s.paused ? ' · 暂停' : ''}
        {ev ? ` · ${ev.info.event_id}（${ev.stage}）` : ''}
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <button type="button" className={btn} disabled={!controls} data-testid="ctl-pause" onClick={() => live.sendControl('pause')}>
          暂停
        </button>
        <button type="button" className={btn} disabled={!controls} data-testid="ctl-resume" onClick={() => live.sendControl('resume')}>
          继续
        </button>
        <button type="button" className={btn} disabled={!controls || !s.paused} data-testid="ctl-step" onClick={() => live.sendControl('step')}>
          单步
        </button>
        {!isLive && <span className="text-caution">{hint}</span>}
        {isLive && !s.hello?.controls && <span className="text-caution">需 debug 角色</span>}
        {s.lastError && <span className="truncate text-red-400" title={s.lastError.detail}>err {s.lastError.code}</span>}
      </div>

      <div>
        <div className="micro-label mb-1">模拟观众</div>
        <label className="mb-0.5 flex items-center gap-2">
          <span className="w-10 shrink-0">人数</span>
          <input
            type="number"
            min={1}
            max={AUDIENCE.maxCount}
            value={count}
            onChange={(e) => setCount(Math.max(1, Math.min(AUDIENCE.maxCount, Math.floor(Number(e.target.value) || 1))))}
            className="w-16 rounded-sm border border-line-strong bg-hull-800 px-1 text-ash-200"
            data-testid="aud-count"
          />
          <button type="button" className={`${btn} ${auto ? on : ''}`} aria-pressed={auto} disabled={!isLive} data-testid="aud-auto" onClick={() => setAuto((v) => !v)}>
            开始自动投票
          </button>
          <span title="本页已发送票数">已发 {sent}</span>
        </label>
        {OPTS.map((o) => (
          <label key={o} className="mb-0.5 flex items-center gap-2">
            <span className="w-10 shrink-0">权重 {o}</span>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={weights[o]}
              onChange={(e) => setWeights((w) => ({ ...w, [o]: Number(e.target.value) }))}
              className="flex-1 accent-caution"
              data-testid={`aud-w-${o}`}
            />
            <span className="w-7 text-right text-caution">{weights[o]}</span>
          </label>
        ))}
        <div className="flex flex-wrap items-center gap-1">
          {OPTS.map((o) => (
            <button key={o} type="button" className={btn} disabled={!voteOpen || !enabledOpts.includes(o)} data-testid={`vote-btn-${o}`} onClick={() => vote(o)}>
              投 {o}
            </button>
          ))}
          <button type="button" className={btn} disabled={!voteOpen} data-testid="vote-dup" onClick={() => vote(enabledOpts[0] ?? 'A', 'manual-dup')}>
            同一用户重投
          </button>
        </div>
        <div className="truncate" data-testid="vote-ack">
          {!isLive ? hint : ack ? `ack ${ack.user_id} ${ack.accepted ? '✓' : `✗ ${ack.reason ?? ''}`}` : '—'}
          {ev ? ` · 有效 ${ev.tally.valid}` : ''}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1">
        <span className="micro-label">导播</span>
        <button
          type="button"
          className={btn}
          data-testid="dir-auto"
          onClick={() => {
            directorControl.requestAuto();
            if (dc.sync) live.sendDirector({ cmd: 'auto' });
          }}
        >
          自动
        </button>
        <button type="button" className={`${btn} ${dc.sync ? on : ''}`} aria-pressed={dc.sync} disabled={!controls} data-testid="dir-sync" onClick={() => directorControl.patch({ sync: !dc.sync })}>
          同步到后端
        </button>
        <span data-testid="dir-mode">{dc.enabled ? dc.mode : '关'}</span>
      </div>

      <div className="flex items-center gap-1">
        <span className="micro-label shrink-0">立绘</span>
        <select className={sel} value={pCrew} onChange={(e) => setPCrew(e.target.value as CrewId)} data-testid="portrait-crew" aria-label="立绘船员">
          {CREW.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select className={sel} value={pExpr} onChange={(e) => setPExpr(e.target.value as Expression)} data-testid="portrait-expr" aria-label="立绘表情">
          {EXPRESSIONS.map((x) => (
            <option key={x} value={x}>
              {EXPRESSION_STYLE[x].zh} · {x}
            </option>
          ))}
        </select>
        <button
          type="button"
          className={btn}
          data-testid="portrait-show"
          onClick={() => portraitPreview.show(pCrew, pExpr, `（立绘预览）${CREW_BY_ID[pCrew].name}：${EXPRESSION_STYLE[pExpr].zh}。这一程还长，先把手头的事做好。`, 6000)}
        >
          弹出
        </button>
      </div>
    </div>
  );
}
