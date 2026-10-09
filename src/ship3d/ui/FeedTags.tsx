/* 竖屏监控墙角标（DOM 叠层）：每路左上「● REC CAM-B-07 · 餐厅 · 誓约墙」，右下在场船员色签（按 4 Hz 快照）。
   位置取 MONITOR_WALL.feeds（设计坐标 × s），与 scene/monitor/feedLayout 的 FBO 版面同源。 */
import { CREW_BY_ID } from '../crew.config';
import { MONITOR_WALL, PALETTE } from '../ship.config';
import { useShipStage } from '../stage/ShipStageContext';
import { presentCrew, shotCaption } from '../stage/shotLabel';
import { useWorldSnapshot } from '../stage/WorldContext';

export function FeedTags({ s }: { s: number }) {
  const { state } = useShipStage();
  const snapshot = useWorldSnapshot();
  return (
    <>
      {state.feeds.map((shot, i) => {
        const r = MONITOR_WALL.feeds[i];
        const crew = shot.crew ? snapshot.crew[shot.crew] : null;
        const present = presentCrew(shot, snapshot.crew);
        return (
          <div
            key={i}
            className="pointer-events-none absolute z-20 font-mono"
            style={{ left: r.x * s, top: r.y * s, width: r.w * s, height: r.h * s }}
            data-testid={`feed-tag-${i}`}
            data-cam={shot.id}
            role="group"
            aria-label={`监控画面 ${i + 1}：${shotCaption(shot, crew)}`}
          >
            <div
              className="absolute flex max-w-[92%] items-center truncate"
              style={{
                left: 10 * s,
                top: 8 * s,
                gap: 8 * s,
                padding: `${2 * s}px ${8 * s}px`,
                fontSize: Math.max(10, 20 * s),
                color: PALETTE.amber,
                background: 'rgba(4,8,6,0.62)',
                textShadow: `0 0 ${5 * s}px ${PALETTE.amber}99`,
              }}
            >
              <span className="live-dot inline-block shrink-0 rounded-full" style={{ width: 10 * s, height: 10 * s, background: '#ff4d5e' }} />
              <span className="shrink-0" style={{ color: '#ff4d5e' }}>
                REC
              </span>
              <span className="truncate">{shotCaption(shot, crew)}</span>
            </div>
            {present.length > 0 && (
              <ul className="absolute flex flex-wrap justify-end" style={{ right: 10 * s, bottom: 8 * s, gap: 5 * s, maxWidth: '70%' }} aria-label="在场">
                {present.map((id) => {
                  const c = CREW_BY_ID[id];
                  return (
                    <li
                      key={id}
                      className="flex items-center whitespace-nowrap rounded-sm border bg-black/65 text-white"
                      style={{ borderColor: c.color, gap: 4 * s, padding: `${1 * s}px ${6 * s}px`, fontSize: Math.max(9, 16 * s) }}
                    >
                      <span className="inline-block rounded-full" style={{ width: 7 * s, height: 7 * s, background: c.color }} />
                      {c.name}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        );
      })}
    </>
  );
}
