/* ============================================================
   ShipMap：右舷侧视剖面缩略导航（SVG，世界 x / y，viewBox x −4 → 46、y −7 → 9.8）
   - 船体剪影（HULL_SILHOUETTE）+ A/B/C 层舱室与火种库矩形（按 zone 上色；sealed / restricted 红色斜纹；居住舱标主人色）
   - 升降井与轿厢位置、船员色点（4 Hz 快照 pos.x / pos.y）
   - 当前机位（横屏 = 单视图机位，竖屏监控墙 = 第一路）所在舱 / 层高亮
   - 交互：舱室 → focusRoom，层标 → focusDeck，色点 / 图例 → followCharacter；全部可键盘聚焦（Enter / 空格）
   横屏放在底部 LANDSCAPE_MAP 条，竖屏放在顶部 MONITOR_WALL.map（134 → 384）。
   ============================================================ */
import { useId, type KeyboardEvent } from 'react';
import { CREW, CREW_BY_ID } from '../crew.config';
import {
  DECKS, ELEVATOR, FILLERS, HULL_SILHOUETTE, PALETTE, ROOMS, ROOM_IDS, SHAFT_BOX, SHIP_MAP, VIEW_DECKS, ZONE_STYLE,
  roomCamId, type Rect2, type RoomDef, type RoomId,
} from '../ship.config';
import { useShipStage } from '../stage/ShipStageContext';
import { leadShot } from '../stage/stageReducer';
import { useWorldSnapshot } from '../stage/WorldContext';

const M = SHIP_MAP;
const VIEWBOX = `${M.x[0]} ${-M.y[1]} ${M.x[1] - M.x[0]} ${M.y[1] - M.y[0]}`;
/** 剪影折线（SVG y = −世界 y） */
const HULL_POINTS = [...HULL_SILHOUETTE.map(([x, , y1]) => `${x},${-y1}`), ...HULL_SILHOUETTE.slice().reverse().map(([x, y0]) => `${x},${-y0}`)].join(' ');
/** 侧视图中可见的非舱室区：爬梯井、升降井、船首传感器段 */
const MAP_FILLERS = FILLERS.filter((f) => f.id === 'ladder' || f.id === 'nose_sensors');

/** 侧视矩形（世界 x / y 范围）；逃生舱坞在左舷，与居住舱重叠 → 画成 C 层底部窄带 */
function roomBox(r: RoomDef): { x: number; y: number; w: number; h: number } {
  const y0 = r.y[0];
  const y1 = r.id === 'escape_bay' ? y0 + M.escapeBand : r.y[1];
  return { x: r.x[0], y: -y1, w: r.x[1] - r.x[0], h: y1 - y0 };
}

/** 舱名缩写：居住舱写主人名，其余去掉「 · 」后缀 */
function roomLabel(r: RoomDef): string {
  if (r.access === 'private' && r.owner) return CREW_BY_ID[r.owner].name;
  return r.zh.split(' · ')[0];
}

function onActivate(fn: () => void) {
  return {
    onClick: fn,
    onKeyDown: (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        fn();
      }
    },
  };
}

export function ShipMap({ rect, s }: { rect: Rect2; s: number }) {
  const { state, api } = useShipStage();
  const snapshot = useWorldSnapshot();
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const hatchId = `sm-hatch-${uid}`;
  const clipId = `sm-hull-${uid}`;

  const lead = leadShot(state);
  const followed = lead.kind === 'follow' ? lead.crew! : null;
  const followRoom = followed ? snapshot.crew[followed].room : null;
  const activeRoom = (id: RoomId): boolean => {
    if (lead.kind === 'room') return lead.room === id;
    if (lead.kind === 'deck') return ROOMS[id].deck === lead.deck;
    return followRoom === id;
  };
  const activeDeck = lead.kind === 'deck' ? lead.deck : null;
  const carY = snapshot.elevator.y;

  return (
    <nav
      aria-label="全舰缩略导航"
      className="pointer-events-auto absolute z-20 flex items-stretch font-mono"
      style={{
        left: rect.x * s,
        top: rect.y * s,
        width: rect.w * s,
        height: rect.h * s,
        padding: `${6 * s}px ${16 * s}px`,
        gap: 12 * s,
        background: 'linear-gradient(180deg, rgba(4,8,12,0.72) 0%, rgba(4,8,12,0.86) 100%)',
        borderTop: `${Math.max(1, s)}px solid ${PALETTE.amber}33`,
        borderBottom: `${Math.max(1, s)}px solid ${PALETTE.amber}33`,
      }}
      data-testid="ship-map"
    >
      <svg viewBox={VIEWBOX} preserveAspectRatio="xMidYMid meet" className="h-full min-w-0 flex-1" role="group" aria-label="右舷剖面：A 指挥层、B 生活层、C 居住层、V 火种库">
        <defs>
          <pattern id={hatchId} patternUnits="userSpaceOnUse" width={0.5} height={0.5} patternTransform="rotate(45)">
            <line x1={0} y1={0} x2={0} y2={0.5} stroke={M.hatch} strokeWidth={0.16} strokeOpacity={0.85} />
          </pattern>
          <clipPath id={clipId}>
            <polygon points={HULL_POINTS} />
          </clipPath>
          <style>{`
            .sm-btn { cursor: pointer; outline: none; }
            .sm-btn:hover .sm-shape { stroke: ${M.highlight}; }
            .sm-btn:focus-visible .sm-shape { stroke: ${M.highlight}; stroke-width: ${M.strokeActive * 1.6}; stroke-dasharray: 0.3 0.15; }
          `}</style>
        </defs>

        <polygon points={HULL_POINTS} fill={M.hull} stroke={M.hullStroke} strokeWidth={M.stroke} strokeOpacity={0.7} />

        <g clipPath={`url(#${clipId})`}>
          {MAP_FILLERS.map((f) => (
            <rect key={f.id} x={f.x[0]} y={-f.y[1]} width={f.x[1] - f.x[0]} height={f.y[1] - f.y[0]} fill="#0b0f16" stroke={M.hullStroke} strokeWidth={M.stroke * 0.6} strokeOpacity={0.4} />
          ))}
          {/* 升降井 + 轿厢 */}
          <rect x={SHAFT_BOX.x[0]} y={-SHAFT_BOX.y[1]} width={SHAFT_BOX.x[1] - SHAFT_BOX.x[0]} height={SHAFT_BOX.y[1] - SHAFT_BOX.y[0]} fill="#0b0f16" stroke={M.hullStroke} strokeWidth={M.stroke} strokeOpacity={0.5} />
          <rect
            x={ELEVATOR.car.x - ELEVATOR.car.w / 2}
            y={-(carY + ELEVATOR.car.h)}
            width={ELEVATOR.car.w}
            height={ELEVATOR.car.h}
            fill="none"
            stroke={PALETTE.tungsten}
            strokeWidth={M.stroke * 1.5}
            style={{ transition: 'y 250ms linear' }}
            data-testid="ship-map-car"
          />

          {ROOM_IDS.map((id) => {
            const r = ROOMS[id];
            const b = roomBox(r);
            const on = activeRoom(id);
            const color = r.access === 'private' && r.owner ? CREW_BY_ID[r.owner].color : ZONE_STYLE[r.zone].strip;
            const hatched = r.access === 'sealed' || r.access === 'restricted';
            const label = roomLabel(r);
            const fs = Math.min(M.label, (b.w * 0.86) / Math.max(1, label.length), b.h * 0.42);
            return (
              <g
                key={id}
                className="sm-btn"
                role="button"
                tabIndex={0}
                aria-label={`${r.zh}（${roomCamId(id, 0)}）`}
                aria-current={on ? 'true' : undefined}
                data-room={id}
                {...onActivate(() => api.focusRoom(id))}
              >
                <rect
                  className="sm-shape"
                  x={b.x}
                  y={b.y}
                  width={b.w}
                  height={b.h}
                  fill={color}
                  fillOpacity={on ? M.fillActive : M.fill}
                  stroke={on ? M.highlight : color}
                  strokeOpacity={on ? 1 : 0.55}
                  strokeWidth={on ? M.strokeActive : M.stroke}
                />
                {hatched && <rect x={b.x} y={b.y} width={b.w} height={b.h} fill={`url(#${hatchId})`} pointerEvents="none" />}
                <text
                  x={b.x + b.w / 2}
                  y={b.y + b.h / 2}
                  fontSize={fs}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill={on ? M.highlight : '#d8dee9'}
                  fillOpacity={0.9}
                  pointerEvents="none"
                >
                  {label}
                </text>
              </g>
            );
          })}
        </g>

        {/* 层标：船尾端面之外，点击 → 楼层特写 */}
        {VIEW_DECKS.map((d) => {
          const y = DECKS[d].y;
          const on = activeDeck === d;
          const w = M.deckLabelX[1] - M.deckLabelX[0];
          return (
            <g key={d} className="sm-btn" role="button" tabIndex={0} aria-label={`${d} ${DECKS[d].zh}（楼层特写）`} aria-current={on ? 'true' : undefined} data-deck={d} {...onActivate(() => api.focusDeck(d))}>
              <rect
                className="sm-shape"
                x={M.deckLabelX[0]}
                y={-y[1] + 0.15}
                width={w}
                height={y[1] - y[0] - 0.3}
                rx={0.25}
                fill={on ? M.highlight : '#0b0f16'}
                fillOpacity={on ? 0.35 : 0.9}
                stroke={on ? M.highlight : M.hullStroke}
                strokeWidth={on ? M.strokeActive : M.stroke}
              />
              <text x={M.deckLabelX[0] + w / 2} y={-(y[0] + y[1]) / 2} fontSize={1.3} textAnchor="middle" dominantBaseline="central" fill={on ? M.highlight : PALETTE.amber} pointerEvents="none">
                {d}
              </text>
            </g>
          );
        })}
        <text x={(M.deckLabelX[0] + M.deckLabelX[1]) / 2} y={-(DECKS.V.y[0] + DECKS.V.y[1]) / 2} fontSize={1.0} textAnchor="middle" dominantBaseline="central" fill={M.hatch} aria-hidden="true">
          V
        </text>

        {/* 船员色点 */}
        {CREW.map((c) => {
          const k = snapshot.crew[c.id];
          const on = followed === c.id;
          return (
            <g
              key={c.id}
              className="sm-btn"
              role="button"
              tabIndex={0}
              aria-label={`跟随 ${c.name}`}
              aria-current={on ? 'true' : undefined}
              data-crew-dot={c.id}
              style={{ transform: `translate(${k.pos.x}px, ${-(k.pos.y + M.crewLift)}px)`, transition: 'transform 250ms linear' }}
              {...onActivate(() => api.followCharacter(c.id))}
            >
              {on && <circle r={M.crewR * 1.9} fill="none" stroke={M.highlight} strokeWidth={M.strokeActive} />}
              <circle className="sm-shape" r={M.crewR} fill={c.color} stroke="#05070a" strokeWidth={M.stroke * 1.4} />
            </g>
          );
        })}
      </svg>

      {/* 图例：同样可以跟随（键盘 / 读屏友好） */}
      <ul className="flex shrink-0 flex-col justify-center" style={{ gap: 3 * s, fontSize: Math.max(10, 17 * s) }} aria-label="船员">
        {CREW.map((c) => {
          const k = snapshot.crew[c.id];
          const where = k.room === 'elevator' ? '电梯' : k.room ? ROOMS[k.room].zh.split(' · ')[0] : '廊道';
          const on = followed === c.id;
          return (
            <li key={c.id}>
              <button
                type="button"
                className="flex w-full items-center whitespace-nowrap rounded-sm border text-left text-ash-200 hover:text-caution focus-visible:outline focus-visible:outline-1 focus-visible:outline-caution"
                style={{ gap: 6 * s, padding: `${1 * s}px ${6 * s}px`, borderColor: on ? PALETTE.amber : 'transparent', background: on ? `${PALETTE.amber}22` : 'transparent' }}
                aria-pressed={on}
                onClick={() => api.followCharacter(c.id)}
              >
                <span className="inline-block shrink-0 rounded-full" style={{ width: 10 * s, height: 10 * s, background: c.color }} />
                <span style={{ color: c.color }}>{c.name}</span>
                <span className="text-ash-400">
                  {k.deck} {where}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
