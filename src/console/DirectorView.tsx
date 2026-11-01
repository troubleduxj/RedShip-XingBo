/* ============================================================
   导播台（替代原型壳 AI Director）：事件生命周期 · 实时计票 / 结果拆解 · 暂停 / 继续 / 单步 · 导播指令。
   读 LiveStore；写操作走 ConsoleApp 的 StageClient（control / director 需后端授予 debug 控制权）。
   导播指令由后端广播给所有连接，舞台页（OBS）据此切镜。
   ============================================================ */
import { useState } from 'react';
import { CREW, CREW_BY_ID } from '@/ship3d/crew.config';
import { DECKS, ROOMS, ROOM_IDS, type DeckId, type RoomId } from '@/ship3d/ship.config';
import type { LiveEventState, LiveState } from '@/live/liveStore';
import type { ClientControl, DirectorBody } from '@/live/protocol';
import {
  ACTION_ZH,
  HOLD_OPTIONS_MS,
  SOURCE_ZH,
  buildDirector,
  controlAvail,
  directorZh,
  resultRuleZh,
  sendOutcome,
  tallyRows,
  type DirectorDraft,
  type SendRecord,
} from './directorModel';
import { PHASE_ZH, remainingS } from './model';
import { Empty, Panel } from './Panel';

export interface ConsoleSend {
  control(action: ClientControl['action']): boolean;
  director(cmd: DirectorBody & { hold_ms?: number }): boolean;
}

const LABEL = {
  room: (r: string) => ROOMS[r as RoomId]?.zh ?? r,
  crew: (c: string) => CREW_BY_ID[c as keyof typeof CREW_BY_ID]?.name ?? c,
  deck: (k: string) => (k === 'V' ? '保险库' : DECKS[k as DeckId]?.zh ?? k),
};

const btn =
  'btn !px-2.5 !py-1 text-[12px] disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline focus-visible:outline-1 focus-visible:outline-caution';
const field = 'min-w-0 rounded-sm border border-line-strong bg-hull-800 px-1.5 py-1 text-[12px] text-ash-200 disabled:opacity-40';

/* ---------------- 事件 ---------------- */

const STAGES = ['preview', 'voting', 'buffer', 'resolving', 'result'] as const;

function StageTrack({ e }: { e: LiveEventState }) {
  const cur = STAGES.indexOf(e.stage);
  return (
    <ol className="flex gap-1" aria-label="事件阶段">
      {STAGES.map((st, i) => (
        <li
          key={st}
          aria-current={i === cur ? 'step' : undefined}
          className={`flex-1 rounded-sm border px-1.5 py-1 text-center text-[11.5px] ${
            i === cur ? 'border-caution/60 bg-caution-soft text-caution' : i < cur ? 'border-line text-ash-400' : 'border-line text-ash-600'
          }`}
        >
          {i < cur ? '✓ ' : ''}
          {PHASE_ZH[st]}
        </li>
      ))}
    </ol>
  );
}

function TallyTable({ e }: { e: LiveEventState }) {
  const rows = tallyRows(e);
  const valid = e.result?.valid ?? e.tally.valid;
  const minValid = e.result?.min_valid;
  if (rows.length === 0) return <Empty text="选项待公布（预告阶段）" />;
  return (
    <div className="space-y-1.5">
      {rows.map((r) => (
        <div key={r.id} className={`rounded-sm border px-2 py-1.5 ${r.winner ? 'border-caution/60 bg-caution-soft' : 'border-line bg-hull-850/60'} ${r.enabled ? '' : 'opacity-50'}`}>
          <div className="flex items-baseline justify-between gap-2 text-[12.5px]">
            <span className="min-w-0 text-ash-100">
              <span className="readout mr-1.5 text-ash-300">{r.id}</span>
              {r.text}
              {r.winner && <span className="ml-1.5 text-caution">✓ 胜出</span>}
              {!r.enabled && <span className="micro-label ml-1.5">未解锁{r.reason ? ` · ${r.reason}` : ''}</span>}
            </span>
            <span className="shrink-0 tabular-nums text-ash-100">
              {r.votes} 票 · {Math.round(r.share * 100)}%
              {r.fused !== null && <span className="ml-1.5 text-ash-400">融合 {r.fused.toFixed(2)}</span>}
            </span>
          </div>
          <div
            className="mt-1 h-1.5 overflow-hidden rounded-full bg-hull-700/70"
            role="meter"
            aria-label={`选项 ${r.id} 份额`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(r.share * 100)}
          >
            <div className={`h-full rounded-full transition-all duration-300 ${r.winner ? 'bg-caution' : 'bg-ash-400'}`} style={{ width: `${r.share * 100}%` }} />
          </div>
        </div>
      ))}
      <div className="micro-label">
        有效票 {valid}
        {minValid !== undefined ? ` / 最少 ${minValid}` : ''}
      </div>
    </div>
  );
}

function EventPanel({ s, now }: { s: LiveState; now: number }) {
  const e = s.event;
  const remaining = remainingS(s.phaseAt, s.phaseRemainingMs, s.paused, now);
  return (
    <Panel
      title="当前事件"
      en="EVENT LIFECYCLE"
      right={e ? <span className="micro-label">R{e.round} · {e.info.kind === 'major' ? '重大事件' : '日常事件'}</span> : undefined}
    >
      {!e ? (
        <Empty text={s.connection === 'live' ? `本回合无事件 · ${PHASE_ZH[s.phase]}` : '等待后端快照…'} />
      ) : (
        <div className="space-y-3">
          <div>
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-[15px] font-medium text-ash-100">{e.info.title}</h3>
              <span className="shrink-0 text-[12px] tabular-nums text-ash-300">
                {e.stage === 'result' ? '已决议' : s.paused ? <span className="text-caution">已暂停 · 剩 {remaining}s</span> : `剩 ${remaining}s`}
              </span>
            </div>
            <div className="micro-label mt-0.5">
              {e.info.location_label} · 相关：{e.info.actors.map((a) => LABEL.crew(a)).join('、') || '—'}
            </div>
          </div>
          <StageTrack e={e} />
          {(e.narration.broadcast || e.narration.narration) && (
            <div className="space-y-1 rounded-sm border border-line bg-hull-900/60 p-2 text-[12.5px] leading-relaxed">
              {e.narration.broadcast && <p className="text-ash-100">{e.narration.broadcast}</p>}
              {e.narration.narration && <p className="text-ash-300">{e.narration.narration}</p>}
              {!e.narration.final && <p className="micro-label">生成中…{e.narration.attempt > 1 ? `（第 ${e.narration.attempt} 次）` : ''}</p>}
              {e.narration.fallback && <p className="micro-label">LLM 失败，已用模板文本</p>}
            </div>
          )}
          <TallyTable e={e} />
          {e.result && (
            <div className="rounded-sm border border-line bg-hull-900/60 p-2 text-[12.5px]">
              <div className="text-ash-100">
                决议：{e.result.chosen_option} · {e.result.chosen_text}
              </div>
              <div className="micro-label mt-0.5">
                {SOURCE_ZH[e.result.source]} · {resultRuleZh(e)}
              </div>
            </div>
          )}
        </div>
      )}
    </Panel>
  );
}

/* ---------------- 回执 ---------------- */

function useSendLog(s: LiveState) {
  const [log, setLog] = useState<SendRecord[]>([]);
  const record = (label: string, sent: boolean) => setLog((l) => [{ at: Date.now(), label, errorBefore: s.lastError, sent }, ...l].slice(0, 6));
  return { log, record };
}

function SendLog({ log, s, now }: { log: SendRecord[]; s: LiveState; now: number }) {
  if (log.length === 0) return null;
  return (
    <ul className="space-y-0.5 text-[11.5px]" aria-live="polite" aria-label="最近操作">
      {log.map((r, i) => {
        // 每条操作只认它和下一条操作之间出现的 error
        const o = sendOutcome(r, i === 0 ? s.lastError : log[i - 1].errorBefore, now);
        const tone = o.kind === 'error' || o.kind === 'unsent' ? 'text-signal' : o.kind === 'ok' ? 'text-ash-300' : 'text-caution';
        const text = o.kind === 'unsent' ? '未发出（未连接）' : o.kind === 'error' ? `被拒 · ${o.detail}` : o.kind === 'ok' ? '已发送' : '发送中…';
        return (
          <li key={r.at + r.label} className="flex justify-between gap-2">
            <span className="text-ash-300">
              {new Date(r.at).toLocaleTimeString('zh-CN', { hour12: false })} {r.label}
            </span>
            <span className={tone}>{text}</span>
          </li>
        );
      })}
    </ul>
  );
}

/* ---------------- 控制 + 导播 ---------------- */

function ControlPanel({ s, send, now }: { s: LiveState; send: ConsoleSend; now: number }) {
  const av = controlAvail(s);
  const { log, record } = useSendLog(s);
  const [room, setRoom] = useState<RoomId>('bridge');
  const [camIndex, setCamIndex] = useState(0);
  const [crew, setCrew] = useState<string>(CREW[0].id);
  const [deck, setDeck] = useState<string>('A');
  const [hold, setHold] = useState<number>(20000);
  const cams = ROOMS[room]?.cams ?? [];

  const control = (a: ClientControl['action']) => record(ACTION_ZH[a], send.control(a));
  const direct = (d: DirectorDraft, label: string) => record(label, send.director(buildDirector(d, hold)));

  return (
    <Panel title="控制与导播" en="CONTROL · DIRECTOR" right={<span className={`micro-label ${s.paused ? '!text-caution' : ''}`}>{s.paused ? '已暂停' : PHASE_ZH[s.phase]}</span>}>
      <div className="space-y-4">
        {av.why && (
          <p className="rounded-sm border border-caution/40 bg-caution-soft px-2 py-1 text-[12px] text-caution" role="status">
            {av.why}，以下操作不可用
          </p>
        )}

        <div>
          <div className="micro-label mb-1.5">回合时序</div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={btn} disabled={!av.pause} onClick={() => control('pause')}>
              暂停
            </button>
            <button type="button" className={btn} disabled={!av.resume} onClick={() => control('resume')}>
              继续
            </button>
            <button type="button" className={btn} disabled={!av.step} onClick={() => control('step')} title="暂停中把当前等待快进一次">
              单步
            </button>
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="micro-label">导播（广播给所有舞台）</span>
            <label className="flex items-center gap-1.5 text-[12px] text-ash-300">
              保持
              <select className={field} value={hold} disabled={!av.canControl} onChange={(e) => setHold(Number(e.target.value))}>
                {HOLD_OPTIONS_MS.map((ms) => (
                  <option key={ms} value={ms}>
                    {ms >= 60000 ? `${ms / 60000} 分钟` : `${ms / 1000} 秒`}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="text-[12px] text-ash-300">
            当前：<span className="text-ash-100">{directorZh(s.director, LABEL)}</span>
          </div>

          <div className="flex flex-wrap gap-2">
            <button type="button" className={btn} disabled={!av.canControl} onClick={() => direct({ cmd: 'auto' }, '导播 · 自动')}>
              自动
            </button>
            <button type="button" className={btn} disabled={!av.canControl} onClick={() => direct({ cmd: 'cutaway' }, '导播 · 全舰剖面')}>
              全舰剖面
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              className={`${field} flex-1`}
              aria-label="舱室"
              value={room}
              disabled={!av.canControl}
              onChange={(e) => {
                setRoom(e.target.value as RoomId);
                setCamIndex(0);
              }}
            >
              {ROOM_IDS.map((r) => (
                <option key={r} value={r}>
                  {ROOMS[r].zh}
                </option>
              ))}
            </select>
            <select className={field} aria-label="机位" value={camIndex} disabled={!av.canControl} onChange={(e) => setCamIndex(Number(e.target.value))}>
              {cams.map((c, i) => (
                <option key={i} value={i}>
                  {i + 1} · {c.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              className={btn}
              disabled={!av.canControl}
              onClick={() => direct({ cmd: 'focus_room', room, camIndex }, `导播 · ${ROOMS[room].zh} 机位 ${camIndex + 1}`)}
            >
              切到舱室
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select className={`${field} flex-1`} aria-label="跟随船员" value={crew} disabled={!av.canControl} onChange={(e) => setCrew(e.target.value)}>
              {CREW.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} · {c.role}
                </option>
              ))}
            </select>
            <button type="button" className={btn} disabled={!av.canControl} onClick={() => direct({ cmd: 'follow', crew }, `导播 · 跟随 ${LABEL.crew(crew)}`)}>
              跟随
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select className={`${field} flex-1`} aria-label="楼层" value={deck} disabled={!av.canControl} onChange={(e) => setDeck(e.target.value)}>
              {(['A', 'B', 'C', 'V'] as const).map((k) => (
                <option key={k} value={k}>
                  {k} · {LABEL.deck(k)}
                </option>
              ))}
            </select>
            <button type="button" className={btn} disabled={!av.canControl} onClick={() => direct({ cmd: 'deck', deck }, `导播 · 楼层 ${deck}`)}>
              切到楼层
            </button>
          </div>
        </div>

        <SendLog log={log} s={s} now={now} />
      </div>
    </Panel>
  );
}

export function DirectorView({ s, send, now }: { s: LiveState; send: ConsoleSend; now: number }) {
  return (
    <div className="grid min-h-0 gap-3 p-3 xl:grid-cols-[minmax(0,1.5fr)_minmax(360px,1fr)]">
      <EventPanel s={s} now={now} />
      <ControlPanel s={s} send={send} now={now} />
    </div>
  );
}
