/* 顶部「薪」播报条：CRT 风等宽字（琥珀 / 磷光绿）、扫描线、轻微闪烁；显示当前机位与位置（竖屏监控墙为第一路） */
import { useEffect, useState } from 'react';
import { PALETTE } from '../ship.config';
import { useShipStage } from '../stage/ShipStageContext';
import { shotLabel } from '../stage/shotLabel';
import { leadShot } from '../stage/stageReducer';
import { useWorldSnapshot } from '../stage/WorldContext';

function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  return now;
}

/**
 * P5：联调层通过两个 render prop 接入（ShipStage 传入，ship3d 不 import live）：
 * renderCenter(label) 画中间文本区（live 时打字机播报，队列空 / local 时回到机位标签 label）；
 * renderClock(local) 画右侧舰时（live 时后端 ship_time，否则本机时间 local）。不传时与 P4 相同。
 */
export function XinTicker({
  s,
  renderCenter,
  renderClock,
}: {
  s: number;
  renderCenter?: (label: string) => React.ReactNode;
  renderClock?: (local: string) => React.ReactNode;
}) {
  const { state } = useShipStage();
  const snapshot = useWorldSnapshot();
  const now = useClock();
  // 单视图显示当前机位；竖屏监控墙显示第一路
  const shot = leadShot(state);
  const crew = shot.crew ? snapshot.crew[shot.crew] : null;
  const text = shotLabel(shot, crew);
  const time = now.toTimeString().slice(0, 8);

  return (
    <div
      className="pointer-events-none absolute inset-x-0 top-0 z-30 flex items-center overflow-hidden font-mono"
      style={{
        height: 64 * s,
        padding: `0 ${24 * s}px`,
        gap: 18 * s,
        fontSize: 26 * s,
        letterSpacing: '0.06em',
        background: 'linear-gradient(180deg, rgba(4,8,6,0.92) 0%, rgba(4,8,6,0.72) 100%)',
        borderBottom: `${Math.max(1, 2 * s)}px solid ${PALETTE.amber}55`,
        color: PALETTE.amber,
        textShadow: `0 0 ${6 * s}px ${PALETTE.amber}aa`,
      }}
      role="status"
      aria-live="polite"
    >
      <span className="flex shrink-0 items-center" style={{ gap: 8 * s, color: '#ff4d5e', textShadow: `0 0 ${6 * s}px #ff4d5e` }}>
        <span className="live-dot inline-block rounded-full" style={{ width: 12 * s, height: 12 * s, background: '#ff4d5e' }} />
        REC
      </span>
      <span className="xin-flicker min-w-0 flex-1 truncate" data-testid="xin-ticker">
        {renderCenter ? renderCenter(text) : text}
      </span>
      <span className="shrink-0" style={{ color: PALETTE.crtGreen, textShadow: `0 0 ${6 * s}px ${PALETTE.crtGreen}aa`, fontSize: 22 * s }}>
        舰时 {renderClock ? renderClock(time) : time}
      </span>
      {/* 扫描线 */}
      <span
        className="absolute inset-0"
        style={{ background: `repeating-linear-gradient(0deg, rgba(0,0,0,0.28) 0px, rgba(0,0,0,0.28) ${Math.max(1, 2 * s)}px, transparent ${Math.max(1, 2 * s)}px, transparent ${Math.max(2, 4 * s)}px)` }}
      />
      <style>{`@keyframes xin-flicker{0%,100%{opacity:1}92%{opacity:1}93%{opacity:.82}94%{opacity:1}97%{opacity:.9}}.xin-flicker{animation:xin-flicker 4.2s steps(1) infinite}`}</style>
    </div>
  );
}
