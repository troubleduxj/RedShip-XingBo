/* 调试面板（?debug=1）：切换模式 / 布局、外观机位 / 起落架、进气环 / 自发光滑条与 glb 来源、监控墙 3 路分配、
   楼层 A/B/C / 舱室机位 / 角色跟随、船员表演（信物 / 交谈 / 压力，P4）、重置；
   显示 draw call（总计 + 监控墙各路）、每秒蒙皮更新次数（anim-updates）与最近事件。
   右下角，可折叠；键盘 H 切换隐藏。 */
import { useEffect, useReducer, useState } from 'react';
import { CREW, CREW_ANIM, CREW_BY_ID } from '../crew.config';
import { stressTier } from '../stage/crewPerf';
import { fxOverrides, setFxOverride } from '../scene/hull/fxOverrides';
import { DECKS, ELEVATOR, EXTERIOR_CAMS, EXTERIOR_IDS, GLB, ROOMS, ROOM_IDS, VIEW_DECKS, deckCamId, roomCamId } from '../ship.config';
import { CUTAWAY_SHOT, deckShotState, exteriorShotState, followShotState, roomShotState, useShipStage } from '../stage/ShipStageContext';
import type { FeedSlot, ShotState } from '../stage/types';
import { useWorldSnapshot } from '../stage/WorldContext';

const btn = 'rounded-sm border border-line-strong bg-hull-800 px-1.5 py-0.5 text-[11px] text-ash-200 hover:border-caution hover:text-caution focus-visible:outline focus-visible:outline-1 focus-visible:outline-caution';
const on = '!border-caution !text-caution';

/** 监控墙可分配的全部机位：全景 / 楼层 / 舱室 / 跟随 / 外观 */
const FEED_OPTIONS: { shot: ShotState; label: string }[] = [
  { shot: CUTAWAY_SHOT, label: `${CUTAWAY_SHOT.id} 全舰剖面` },
  ...VIEW_DECKS.map((d) => ({ shot: deckShotState(d), label: `${deckCamId(d)} ${d} ${DECKS[d].zh}` })),
  ...ROOM_IDS.flatMap((r) => ROOMS[r].cams.map((c, i) => ({ shot: roomShotState(r, i), label: `${roomCamId(r, i)} ${ROOMS[r].zh}·${c.label}` }))),
  ...CREW.map((c) => ({ shot: followShotState(c.id), label: `CAM-TRK ${c.name}` })),
  ...EXTERIOR_IDS.map((e) => ({ shot: exteriorShotState(e), label: `${EXTERIOR_CAMS[e].id} ${EXTERIOR_CAMS[e].zh}` })),
];
const FEED_BY_ID = new Map(FEED_OPTIONS.map((o) => [o.shot.id, o.shot]));
const FEED_SLOTS: FeedSlot[] = [0, 1, 2];

export function DebugPanel({
  stats,
  feedStats,
  extra,
}: {
  stats: { calls: number; tris: number };
  feedStats?: number[] | null;
  /** 状态行下方的附加区（P5：联调区 LiveDebugSection，由 ShipStage 传入，ship3d 不 import live） */
  extra?: React.ReactNode;
}) {
  const { state, api, perf } = useShipStage();
  const snapshot = useWorldSnapshot();
  const [hidden, setHidden] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'h' || e.key === 'H') setHidden((v) => !v);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (hidden) return null;
  const shot = state.shot;

  return (
    <aside
      aria-label="3D 舞台调试面板"
      className="fixed bottom-3 right-3 z-50 max-h-[92vh] w-[340px] overflow-y-auto rounded border border-line bg-hull-950/92 p-2.5 font-mono text-[11px] text-ash-300 shadow-lg"
      data-testid="debug-panel"
    >
      <div className="mb-1.5 flex items-center justify-between">
        <span className="micro-label !text-caution">SHIP3D DEBUG · H 隐藏</span>
        <button type="button" className={btn} onClick={() => setCollapsed((v) => !v)} aria-expanded={!collapsed}>
          {collapsed ? '展开' : '折叠'}
        </button>
      </div>
      <div className="mb-1.5 text-ash-400">
        机位 <span className="text-caution">{shot.id}</span> · DC <span data-testid="draw-calls">{stats.calls}</span> · △ {(stats.tris / 1000).toFixed(0)}k
        <br />
        各路 DC <span data-testid="draw-calls-feeds">{feedStats ? feedStats.join(' / ') : '—'}</span> · 蒙皮{' '}
        <span data-testid="anim-updates">{perf.animRate}</span>/s
      </div>
      {extra}
      {!collapsed && (
        <div className="space-y-2">
          <Row label="模式">
            {(['exterior', 'cutaway'] as const).map((m) => (
              <button key={m} type="button" className={`${btn} ${state.mode === m ? on : ''}`} onClick={() => api.setMode(m)}>
                {m === 'exterior' ? '外观' : '剖面'}
              </button>
            ))}
            <button type="button" className={btn} onClick={() => api.resetView()}>
              重置
            </button>
        <button type="button" className={btn} onClick={() => api.playCue('alarm')} title="ship SFX alarm one-shot">
          alarm SFX
        </button>
          </Row>
          <Row label="布局">
            {(['portrait', 'landscape'] as const).map((l) => (
              <button key={l} type="button" className={`${btn} ${state.layout === l ? on : ''}`} onClick={() => api.setLayout(l)}>
                {l === 'portrait' ? '竖屏 9:16' : '横屏 16:9'}
              </button>
            ))}
          </Row>
          <Row label="外观">
            {EXTERIOR_IDS.map((e) => (
              <button key={e} type="button" className={`${btn} ${shot.extId === e ? on : ''}`} onClick={() => api.focusExterior(e)}>
                {EXTERIOR_CAMS[e].zh}
              </button>
            ))}
            <button type="button" className={`${btn} ${state.gear ? on : ''}`} aria-pressed={state.gear} onClick={() => api.setGear(!state.gear)}>
              起落架{state.gear ? '放下' : '收起'}
            </button>
          </Row>
          <GlbControls />
          <div>
            <div className="micro-label mb-1">监控墙 3 路（竖屏剖面）</div>
            {FEED_SLOTS.map((slot) => (
              <label key={slot} className="mb-0.5 flex items-center gap-2">
                <span className="w-8 shrink-0">F{slot}</span>
                <select
                  className="min-w-0 flex-1 rounded-sm border border-line-strong bg-hull-800 px-1 py-0.5 text-[11px] text-ash-200 focus-visible:outline focus-visible:outline-1 focus-visible:outline-caution"
                  value={state.feeds[slot].id}
                  onChange={(e) => {
                    const s = FEED_BY_ID.get(e.target.value);
                    if (s) api.assignFeed(slot, s);
                  }}
                  data-testid={`feed-select-${slot}`}
                >
                  {FEED_OPTIONS.map((o) => (
                    <option key={o.shot.id} value={o.shot.id}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          <Row label="楼层">
            {VIEW_DECKS.map((d) => (
              <button key={d} type="button" title={DECKS[d].zh} className={`${btn} ${shot.kind === 'deck' && shot.deck === d ? on : ''}`} onClick={() => api.focusDeck(d)}>
                {d}
              </button>
            ))}
          </Row>
          <div>
            <div className="micro-label mb-1">舱室机位</div>
            <div className="flex flex-wrap gap-1">
              {ROOM_IDS.flatMap((r) =>
                ROOMS[r].cams.map((c, i) => {
                  const id = roomCamId(r, i);
                  return (
                    <button
                      key={id}
                      type="button"
                      data-cam={id}
                      className={`${btn} ${shot.id === id ? on : ''}`}
                      title={`${id} · ${ROOMS[r].zh} · ${c.label}`}
                      onClick={() => api.focusRoom(r, i)}
                    >
                      {ROOMS[r].zh}·{c.label}
                    </button>
                  );
                }),
              )}
            </div>
          </div>
          <Row label="跟随">
            {CREW.map((c) => (
              <button
                key={c.id}
                type="button"
                className={`${btn} ${shot.crew === c.id ? on : ''}`}
                style={{ borderLeft: `3px solid ${c.color}` }}
                onClick={() => api.followCharacter(c.id)}
              >
                {c.name}
              </button>
            ))}
          </Row>
          <CrewPerfControls />
          <div>
            <div className="micro-label mb-1">船员状态</div>
            <ul className="space-y-0.5">
              {CREW.map((c) => {
                const k = snapshot.crew[c.id];
                const where = k.room === 'elevator' ? '电梯' : k.room ? ROOMS[k.room].zh : '廊道';
                return (
                  <li key={c.id} data-crew={c.id} data-state={k.state} data-deck={k.deck}>
                    <span style={{ color: c.color }}>{c.name}</span> {k.deck} {where} · {k.state}
                  </li>
                );
              })}
            </ul>
          </div>
          <div>
            <div className="micro-label mb-1">
              电梯 {snapshot.elevator.phase}
              {snapshot.elevator.dir ? (snapshot.elevator.dir === 'up' ? ' ↑' : ' ↓') : ''}
              {snapshot.elevator.targetDeck ? ` ${snapshot.elevator.targetDeck}` : ''} · y {snapshot.elevator.y.toFixed(1)} · 载{' '}
              <span data-testid="elevator-load">{snapshot.elevator.load}</span>/{ELEVATOR.capacity}
            </div>
            <div className="mb-1 text-ash-400" data-testid="elevator-passengers">
              乘客：
              {snapshot.elevator.passengers.length
                ? snapshot.elevator.passengers.map((id) => (
                    <span key={id} className="mr-1" style={{ color: CREW_BY_ID[id].color }}>
                      {CREW_BY_ID[id].name}
                    </span>
                  ))
                : '—'}
            </div>
            <ol className="max-h-40 space-y-0.5 overflow-y-auto text-ash-400" data-testid="event-log">
              {snapshot.events
                .slice()
                .reverse()
                .map((e, i) => (
                  <li key={`${e.t}-${i}`}>
                    <span className="text-ash-500">{e.t.toFixed(1)}s</span> <span style={{ color: CREW_BY_ID[e.crew].color }}>{CREW_BY_ID[e.crew].name}</span> {e.text}
                  </li>
                ))}
            </ol>
          </div>
        </div>
      )}
    </aside>
  );
}

interface GlbSource {
  source: string;
  kind?: string;
  sha256: string;
  ready: boolean;
}

/** glb 来源（public/models/xingbo.source.json）+ 进气环亮度 / 自发光增益滑条（写 fxOverrides） */
function GlbControls() {
  const [src, setSrc] = useState<GlbSource | null>(null);
  const [failed, setFailed] = useState(false);
  const [gain, setGain] = useState(fxOverrides.emissiveGain);
  const [intake, setIntake] = useState(fxOverrides.intake);
  const [sparkScale, setSparkScale] = useState(fxOverrides.sparkTimeScale);

  useEffect(() => {
    let alive = true;
    fetch(GLB.sourceUrl)
      .then((r) => (r.ok ? (r.json() as Promise<GlbSource>) : Promise.reject(new Error(String(r.status)))))
      .then((j) => alive && setSrc(j))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, []);

  const sliders: { id: string; label: string; value: number; max: number; set: (v: number) => void }[] = [
    { id: 'intake', label: '进气环亮度', value: intake, max: 8, set: (v) => (setIntake(v), setFxOverride('intake', v)) },
    { id: 'gain', label: '自发光增益', value: gain, max: 3, set: (v) => (setGain(v), setFxOverride('emissiveGain', v)) },
    // 电火花爆发节奏慢放（1 = 实时，0 = 定格），用于在低帧率下截取可辨认的火花
    { id: 'spark-scale', label: '电火花慢放', value: sparkScale, max: 1, set: (v) => (setSparkScale(v), setFxOverride('sparkTimeScale', v)) },
  ];

  return (
    <div>
      <div className="micro-label mb-1">外观动效</div>
      {sliders.map((s) => (
        <label key={s.id} className="mb-0.5 flex items-center gap-2">
          <span className="w-20 shrink-0">{s.label}</span>
          <input
            type="range"
            min={0}
            max={s.max}
            step={0.05}
            value={s.value}
            onChange={(e) => s.set(Number(e.target.value))}
            className="flex-1 accent-caution"
            data-testid={`fx-${s.id}`}
          />
          <span className="w-9 text-right text-caution">{s.value.toFixed(2)}</span>
        </label>
      ))}
      <div className="text-ash-400" data-testid="glb-source" title={src?.sha256}>
        glb：
        {src ? (
          <>
            <span className="text-caution">{src.kind ?? (src.ready ? 'web' : 'temp')}</span> · {src.source} · {src.sha256.slice(0, 8)}
          </>
        ) : failed ? (
          '来源记录读取失败'
        ) : (
          '…'
        )}
      </div>
    </div>
  );
}

/**
 * 船员表演（P4）：每人一行 信物按钮 / 信物排队数（P5）/ 交谈开关 / 压力滑条 / 当前动作名；全局「压力 mock 自动」。
 * 读数来自 perf（不触发渲染的可变对象），面板随 4 Hz 快照重渲染刷新；操作后立即强制刷新一次。
 */
function CrewPerfControls() {
  const { api, perf } = useShipStage();
  const [, bump] = useReducer((n: number) => n + 1, 0);
  return (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <span className="micro-label">船员</span>
        <button
          type="button"
          className={`${btn} ${perf.mock ? on : ''}`}
          aria-pressed={perf.mock}
          data-testid="stress-mock"
          onClick={() => {
            perf.setMock(!perf.mock);
            bump();
          }}
        >
          压力 mock 自动
        </button>
      </div>
      <ul className="space-y-1">
        {CREW.map((c) => {
          const talking = perf.isTalking(c.id);
          const v = Math.round(perf.stressOf(c.id));
          const sid = `stress-${c.id}`;
          return (
            <li key={c.id} className="flex items-center gap-1">
              <label htmlFor={sid} className="w-12 shrink-0 truncate" style={{ color: c.color }}>
                {c.name}
              </label>
              <button type="button" className={btn} data-testid={`token-${c.id}`} onClick={() => api.playToken(c.id)}>
                信物
              </button>
              <span className="w-4 text-center text-ash-400" title="信物排队数" aria-label={`${c.name} 信物排队 ${perf.tokenCount(c.id)}`} data-testid={`token-queue-${c.id}`}>
                {perf.tokenCount(c.id)}
              </span>
              <button
                type="button"
                className={`${btn} ${talking ? on : ''}`}
                aria-pressed={talking}
                data-testid={`talk-${c.id}`}
                onClick={() => {
                  api.setTalking(c.id, !talking);
                  bump();
                }}
              >
                交谈
              </button>
              <input
                id={sid}
                type="range"
                min={0}
                max={100}
                step={1}
                value={v}
                onChange={(e) => {
                  api.setStress(c.id, Number(e.target.value));
                  bump();
                }}
                className="w-16 min-w-0 accent-caution"
                data-testid={sid}
                aria-valuetext={`压力 ${v} · ${CREW_ANIM.stressZh[stressTier(v)]}`}
              />
              <span className="w-6 text-right" style={{ color: CREW_ANIM.stressColors[stressTier(v)] }}>
                {v}
              </span>
              <span className="min-w-0 flex-1 truncate text-ash-400" data-testid={`anim-${c.id}`} title={perf.debugClip[c.id]}>
                {perf.debugClip[c.id]}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="micro-label mb-1">{label}</div>
      <div className="flex flex-wrap gap-1">{children}</div>
    </div>
  );
}
