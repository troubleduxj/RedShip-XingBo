/* 横屏左侧全塔缩略导航：10 层按层高比例排布，高亮当前镜头所在层，标出各船员所在层。
   点击楼层 → focusDeck；点击船员色点 → followCharacter。 */
import { CREW } from '../crew.config';
import { DECKS, DECK_ORDER, PALETTE, ROOMS, isDeckLocked, type DeckId } from '../ship.config';
import { useShipStage } from '../stage/ShipStageContext';
import { useWorldSnapshot } from '../stage/WorldContext';

export function DeckNavigator({ s }: { s: number }) {
  const { state, api } = useShipStage();
  const snapshot = useWorldSnapshot();
  const shot = state.shot;
  const current: DeckId | null =
    shot.kind === 'deck' ? shot.deck! : shot.kind === 'room' ? ROOMS[shot.room!].deck : shot.kind === 'follow' ? snapshot.crew[shot.crew!].deck : null;
  const total = DECK_ORDER.reduce((a, d) => a + DECKS[d].height, 0);

  return (
    <nav
      aria-label="全塔楼层导航"
      className="absolute z-20 flex flex-col font-mono"
      style={{ left: 20 * s, top: 90 * s, bottom: 30 * s, width: 230 * s, gap: 3 * s }}
    >
      {DECK_ORDER.map((d) => {
        const locked = isDeckLocked(d);
        const active = d === current;
        const here = CREW.filter((c) => snapshot.crew[c.id].deck === d);
        return (
          <div
            key={d}
            className="relative flex min-h-0 items-center"
            style={{
              flex: `${DECKS[d].height / total} 1 0`,
              gap: 8 * s,
              padding: `0 ${10 * s}px`,
              background: active ? 'rgba(240,180,41,0.18)' : 'rgba(8,12,18,0.72)',
              border: `${Math.max(1, 1.5 * s)}px solid ${active ? PALETTE.amber : locked ? `${PALETTE.oathRed}88` : 'rgba(90,101,120,0.45)'}`,
              borderRadius: 3 * s,
            }}
          >
            <button
              type="button"
              onClick={() => api.focusDeck(d)}
              className="flex min-w-0 flex-1 items-baseline text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1"
              style={{ gap: 6 * s, color: active ? PALETTE.amber : locked ? '#ff6b7a' : '#c6d0dd', fontSize: 15 * s, outlineColor: PALETTE.amber }}
              aria-label={`切换到 ${d} ${DECKS[d].zh}`}
              aria-current={active ? 'true' : undefined}
            >
              <span style={{ fontWeight: 700 }}>{d}</span>
              <span className="truncate" style={{ fontSize: 12 * s, opacity: 0.8 }}>
                {locked ? '封锁' : DECKS[d].zh.replace('甲板', '')}
              </span>
            </button>
            <div className="flex shrink-0 items-center" style={{ gap: 4 * s }}>
              {here.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => api.followCharacter(c.id)}
                  aria-label={`跟随 ${c.name}`}
                  title={c.name}
                  className="rounded-full focus-visible:outline focus-visible:outline-2"
                  style={{ width: 13 * s, height: 13 * s, background: c.color, boxShadow: `0 0 ${6 * s}px ${c.color}`, outlineColor: c.color }}
                />
              ))}
            </div>
          </div>
        );
      })}
    </nav>
  );
}
