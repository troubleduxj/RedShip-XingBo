/* ============================================================
   开发者视图：连接读数 · 状态 JSON + state_hash · 原始消息日志 · 薪播报 / 台词日志。
   全部只读；数据来自 LiveStore 与 ConsoleApp 的 StageClient。
   ============================================================ */
import { useMemo, useState } from 'react';
import { CREW_BY_ID } from '@/ship3d/crew.config';
import { ROOMS, type RoomId } from '@/ship3d/ship.config';
import type { LiveState } from '@/live/liveStore';
import type { ServerType } from '@/live/protocol';
import { CONN_ZH } from './model';
import { closeZh, highlightJson, msgSummary, stateForJson, type ConnInfo, type MsgLog, type MsgLogEntry } from './devModel';
import { Empty, Panel } from './Panel';

const clock = (at: number) => new Date(at).toLocaleTimeString('zh-CN', { hour12: false });
const crewName = (id: string) => CREW_BY_ID[id as keyof typeof CREW_BY_ID]?.name ?? id;
const roomZh = (r: string) => ROOMS[r as RoomId]?.zh ?? r;
const field = 'min-w-0 rounded-sm border border-line-strong bg-hull-800 px-1.5 py-1 text-[12px] text-ash-200';

function Json({ value, className = '' }: { value: unknown; className?: string }) {
  const html = useMemo(() => highlightJson(value), [value]);
  return <pre className={`readout overflow-auto text-[11px] leading-[1.6] text-ash-300 ${className}`} dangerouslySetInnerHTML={{ __html: html }} />;
}

function Row({ k, children }: { k: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-3 border-b border-line/60 py-1 text-[12px] last:border-0">
      <span className="micro-label shrink-0">{k}</span>
      <span className="min-w-0 truncate text-right text-ash-200">{children}</span>
    </div>
  );
}

/* ---------------- 连接 ---------------- */

function ConnPanel({ s, conn }: { s: LiveState; conn: ConnInfo }) {
  const h = s.hello;
  return (
    <Panel title="连接" en="CONNECTION">
      <Row k="状态">{CONN_ZH[conn.state]}</Row>
      <Row k="地址">
        <span title={conn.url ?? undefined}>{conn.url ?? '未配置（?live=0）'}</span>
      </Row>
      <Row k="协议">{h ? `${h.protocol} · server ${h.server_version}` : '—'}</Row>
      <Row k="客户端">{h ? `${h.client_id} · role=${h.role} · auth=${h.auth} · controls=${h.controls}` : '—'}</Row>
      <Row k="连接次数">{conn.attempts}</Row>
      <Row k="快照次数">{s.snapshots}</Row>
      <Row k="last seq">
        <span className="tabular-nums">{conn.lastSeq}</span>
      </Row>
      <Row k="距上条消息">{conn.silenceMs === null ? '—' : `${(conn.silenceMs / 1000).toFixed(1)}s`}</Row>
      <Row k="最近关闭">{closeZh(conn.lastClose)}</Row>
      <Row k="最近错误">{s.lastError ? `${s.lastError.code}：${s.lastError.detail}` : '—'}</Row>
      <Row k="节拍">{s.config ? `tick ${s.config.tick_seconds}s · ×${s.config.time_scale} · 投票 ${s.config.vote.window_s}s / 最少 ${s.config.vote.min_valid} · ${s.config.vote.fusion}` : '—'}</Row>
    </Panel>
  );
}

/* ---------------- 状态 JSON ---------------- */

function StatePanel({ s }: { s: LiveState }) {
  const [copied, setCopied] = useState(false);
  const data = useMemo(() => stateForJson(s), [s]);
  const copy = () => {
    void navigator.clipboard?.writeText(JSON.stringify(stateForJson(s, Infinity), null, 2)).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    });
  };
  return (
    <Panel
      title="状态 JSON"
      en="LIVE STATE"
      right={
        <button type="button" className="btn !px-2 !py-0.5 text-[11px]" onClick={copy}>
          {copied ? '已复制' : '复制完整 JSON'}
        </button>
      }
    >
      <div className="mb-2 rounded-sm border border-line bg-hull-900/60 px-2 py-1.5">
        <div className="micro-label">state_hash（snapshot 时刻，仅 debug 角色收到）</div>
        <div className="readout mt-0.5 break-all text-[11.5px] text-ash-100">{s.stateHash ?? '—'}</div>
      </div>
      <Json value={data} className="max-h-[520px]" />
    </Panel>
  );
}

/* ---------------- 原始消息 ---------------- */

const ALL = '*';

function MessagesPanel({ log }: { log: MsgLog }) {
  const [filter, setFilter] = useState<string>(ALL);
  const [open, setOpen] = useState<MsgLogEntry | null>(null);
  const types = Object.keys(log.counts).sort() as ServerType[];
  const rows = (filter === ALL ? log.entries : log.entries.filter((e) => e.type === filter)).slice().reverse();
  return (
    <Panel
      title="原始消息"
      en="WS FRAMES"
      right={
        <select className={field} aria-label="按类型筛选" value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value={ALL}>全部类型</option>
          {types.map((t) => (
            <option key={t} value={t}>
              {t} · {log.counts[t]}
            </option>
          ))}
        </select>
      }
    >
      {rows.length === 0 ? (
        <Empty text="还没有收到消息" />
      ) : (
        <div className="grid gap-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <ul className="max-h-[420px] space-y-px overflow-auto text-[11.5px]" aria-label="消息列表">
            {rows.map((e) => (
              <li key={e.n}>
                <button
                  type="button"
                  onClick={() => setOpen(e)}
                  aria-pressed={open?.n === e.n}
                  className={`flex w-full gap-2 rounded-sm px-1.5 py-0.5 text-left hover:bg-hull-800 ${open?.n === e.n ? 'bg-hull-800 text-ash-100' : 'text-ash-300'}`}
                >
                  <span className="readout shrink-0 text-ash-500">{clock(e.at)}</span>
                  <span className="readout w-8 shrink-0 text-right tabular-nums text-ash-500">{e.seq || ''}</span>
                  <span className={`shrink-0 ${e.type === 'error' ? 'text-signal' : 'text-ash-100'}`}>{e.type}</span>
                  <span className="truncate">{msgSummary(e.msg)}</span>
                </button>
              </li>
            ))}
          </ul>
          <div className="min-w-0 rounded-sm border border-line bg-hull-900/60 p-2">
            {open ? <Json value={open.msg} className="max-h-[400px]" /> : <Empty text="点左侧一条消息查看完整内容" />}
          </div>
        </div>
      )}
      <div className="micro-label mt-2">保留最近 {log.entries.length} 条；pong 只计数（{log.counts.pong ?? 0}）</div>
    </Panel>
  );
}

/* ---------------- 薪播报 / 台词 ---------------- */

function XinPanel({ s }: { s: LiveState }) {
  const list = s.xin.slice().reverse();
  return (
    <Panel title="薪 · 播报" en="XIN LOG" right={<span className="micro-label">最近 {list.length}</span>}>
      {list.length === 0 ? (
        <Empty text="暂无播报" />
      ) : (
        <ul className="max-h-[320px] space-y-1.5 overflow-auto text-[12px]">
          {list.map((x) => (
            <li key={x.key} className="border-l-2 border-line pl-2">
              <div className="micro-label">
                {clock(x.at)} · {x.kind}
                {x.stream_id ? ` · ${x.stream_id}` : ''}
                {x.final ? '' : ' · 流式中'}
              </div>
              <div className={x.kind === 'alert' ? 'text-signal' : 'text-ash-200'}>{x.text}</div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function DialoguePanel({ s }: { s: LiveState }) {
  const list = s.dialogue.slice().reverse();
  return (
    <Panel title="台词" en="DIALOGUE LOG" right={<span className="micro-label">最近 {list.length}</span>}>
      {list.length === 0 ? (
        <Empty text="暂无台词" />
      ) : (
        <ul className="max-h-[320px] space-y-1.5 overflow-auto text-[12px]">
          {list.map((d) => (
            <li key={d.key} className="border-l-2 pl-2" style={{ borderColor: CREW_BY_ID[d.speaker]?.color ?? '#2c3849' }}>
              <div className="micro-label">
                {clock(d.at)} · {crewName(d.speaker)} @ {roomZh(d.room)} · {d.source === 'llm' ? 'LLM' : '模板'} · {d.stress_tier}
                {d.event_id ? ` · ${d.event_id}` : ''}
                {d.replay ? ' · 快照回放' : ''}
              </div>
              <div className="text-ash-200">{d.line}</div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

export function DevView({ s, conn, log }: { s: LiveState; conn: ConnInfo; log: MsgLog }) {
  return (
    <div className="grid min-h-0 gap-3 p-3 xl:grid-cols-2">
      <ConnPanel s={s} conn={conn} />
      <StatePanel s={s} />
      <div className="xl:col-span-2">
        <MessagesPanel log={log} />
      </div>
      <XinPanel s={s} />
      <DialoguePanel s={s} />
    </div>
  );
}
