import React from 'react';
import { useSim } from '@/sim/SimulationContext';
import type { PageId } from '@/App';

/* ============================================================
   全局框架：顶栏（时钟/LIVE 状态）+ 侧边导航 + 底部遥测条
   ============================================================ */

export const PAGES: { id: PageId; num: string; zh: string; en: string; icon: React.ReactNode }[] = [
  {
    id: 'live', num: '01', zh: 'Live Broadcast', en: '直播',
    icon: (
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
        <rect x="1.5" y="3" width="13" height="9.5" rx="1.5" stroke="currentColor" strokeWidth="1.2" />
        <path d="M6.5 5.8 L10.5 7.75 L6.5 9.7 Z" fill="currentColor" />
      </svg>
    ),
  },
  {
    id: 'monitor', num: '02', zh: 'World Monitor', en: '世界监测',
    icon: (
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
        <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth="1.2" />
        <path d="M8 2 V8 L13 10.5" stroke="currentColor" strokeWidth="1.2" />
      </svg>
    ),
  },
  {
    id: 'director', num: '03', zh: 'AI Director', en: 'AI 导演',
    icon: (
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
        <path d="M2 11 L2 4 L10 4 L14 2 L14 12 L10 10 L5 10" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
        <circle cx="12" cy="12.5" r="1.4" fill="currentColor" />
      </svg>
    ),
  },
  {
    id: 'dev', num: '04', zh: 'Developer Mode', en: '开发者',
    icon: (
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
        <path d="M5.5 4.5 L2 8 L5.5 11.5 M10.5 4.5 L14 8 L10.5 11.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    id: 'ship', num: '05', zh: '3D Stage', en: '3D 舞台',
    icon: (
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
        <path d="M8 1.5 L10.5 4 V12.5 L8 14.5 L5.5 12.5 V4 Z" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
        <path d="M5.5 7 H10.5 M5.5 10 H10.5" stroke="currentColor" strokeWidth="1" />
      </svg>
    ),
  },
];

function ShipLogo() {
  return (
    <div className="flex items-center gap-2.5">
      <svg width="28" height="28" viewBox="0 0 32 32">
        <rect width="32" height="32" rx="6" fill="#0b0e14" stroke="#1f2836" />
        <path d="M7 20 L16 6 L25 20 L16 26 Z" fill="none" stroke="#ff5c4d" strokeWidth="2" />
        <circle cx="16" cy="17" r="2.4" fill="#ff5c4d" />
        <circle cx="16" cy="17" r="5.5" fill="none" stroke="#ff5c4d" strokeWidth="0.8" opacity="0.5">
          <animate attributeName="r" values="4.5;7;4.5" dur="3s" repeatCount="indefinite" />
          <animate attributeName="opacity" values="0.5;0.1;0.5" dur="3s" repeatCount="indefinite" />
        </circle>
      </svg>
      <div className="leading-none">
        <div className="text-[14px] font-semibold tracking-wide text-ash-100">
          RED SHIP <span className="text-signal">AI LIVE</span> <span className="micro-label !text-[9px] text-telemetry">2.0</span>
        </div>
        <div className="micro-label mt-1 hidden md:block">AI LIFE SIMULATION · OBSERVER STREAM</div>
      </div>
    </div>
  );
}

export function TopBar() {
  const { world, source, speed } = useSim();
  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-line bg-hull-950/80 px-4 backdrop-blur">
      <ShipLogo />

      {/* 中央：任务时钟 */}
      <div className="hidden items-center gap-5 lg:flex">
        <div className="text-center">
          <div className="micro-label">SHIP DATE</div>
          <div className="readout mt-0.5 text-sm text-ash-100">{world.shipDate}</div>
        </div>
        <div className="h-7 w-px bg-line" />
        <div className="text-center">
          <div className="micro-label">VOYAGE DAY</div>
          <div className="readout mt-0.5 text-sm text-ash-100">
            DAY <span className="text-signal">{world.day}</span>
          </div>
        </div>
        <div className="h-7 w-px bg-line" />
        <div className="text-center">
          <div className="micro-label">SHIP TIME</div>
          <div className="readout mt-0.5 text-sm text-ash-100">{world.shipClock}</div>
        </div>
      </div>

      {/* 右侧：直播状态 */}
      <div className="flex items-center gap-2.5">
        <span className="chip border-signal/40 bg-signal-soft text-signal">
          <span className="live-dot inline-block h-1.5 w-1.5 rounded-full bg-signal" />
          LIVE
        </span>
        <span className="chip hidden sm:inline-flex">
          <svg width="11" height="11" viewBox="0 0 16 16" fill="none">
            <path d="M8 5.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Z M2.5 8c0-1 .2-1.9.6-2.7 M13.5 8c0 1-.2 1.9-.6 2.7 M4.8 3.2A6.4 6.4 0 0 0 1.9 6.5 M11.2 12.8a6.4 6.4 0 0 0 2.9-3.3" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" />
          </svg>
          {world.viewers.toLocaleString()}
        </span>
        <span className={`chip hidden md:inline-flex ${speed === 0 ? 'border-caution/40 text-caution' : ''}`}>
          SIM {speed === 0 ? 'PAUSED' : `${speed}x`}
        </span>
        <span className={`chip ${source === 'live' ? 'border-telemetry/40 bg-telemetry-soft text-telemetry' : ''}`}>
          <span className={`inline-block h-1.5 w-1.5 rounded-full ${source === 'live' ? 'bg-telemetry' : 'bg-caution'}`} />
          {source === 'live' ? 'WS LIVE' : 'MOCK ENGINE'}
        </span>
      </div>
    </header>
  );
}

export function NavRail({ page, onChange }: { page: PageId; onChange: (p: PageId) => void }) {
  const { world } = useSim();
  return (
    <nav className="hidden w-44 shrink-0 flex-col gap-1 border-r border-line bg-hull-950/50 p-2.5 md:flex">
      <div className="micro-label px-2 pb-2 pt-1">频道 CHANNELS</div>
      {PAGES.map((p) => (
        <button key={p.id} className={`tnav-item ${page === p.id ? 'active' : ''}`} onClick={() => onChange(p.id)}>
          <span className="text-ash-500">{p.icon}</span>
          <span className="flex-1 text-left text-[12.5px]">{p.zh}</span>
          <span className="micro-label">{p.num}</span>
        </button>
      ))}
      <div className="mt-auto space-y-2 px-2 pb-2">
        <div className="micro-label">RED-01 · DEEP EXPLORATION VESSEL</div>
        <div className="h-px bg-line" />
        <p className="text-[11px] leading-relaxed text-ash-500">
          Crew {world.meta.crewCount} · Day {world.day}
          <br />
          Observers watch. Directors cut.
        </p>
      </div>
    </nav>
  );
}

/** 移动端底部导航 */
export function MobileNav({ page, onChange }: { page: PageId; onChange: (p: PageId) => void }) {
  return (
    <nav className="flex shrink-0 items-stretch border-t border-line bg-hull-950/95 md:hidden">
      {PAGES.map((p) => (
        <button
          key={p.id}
          onClick={() => onChange(p.id)}
          className={`flex flex-1 flex-col items-center gap-1 py-2.5 text-[10.5px] ${page === p.id ? 'text-signal' : 'text-ash-400'}`}
        >
          {p.icon}
          {p.zh}
        </button>
      ))}
    </nav>
  );
}

export function StatusStrip() {
  const { world } = useSim();
  const segs = [
    `HULL ${world.ship.hull}%`,
    `O₂ ${world.ship.oxygen}%`,
    `FUEL ${world.ship.fuel}%`,
    `CORE ${world.ship.reactor}%`,
    `HAB ${world.ship.environment}%`,
    `${world.weather.en} ${world.weather.intensity}%`,
    `${(world.meta.lyTotal - world.meta.lyRemaining).toFixed(1)} / ${world.meta.lyTotal} ly`,
    `DRAMA ${world.dramaScore}`,
    `MORALE ${world.influence.morale}`,
    `WATCHING ${world.viewers.toLocaleString()}`,
    `TICK ${world.tick}`,
    world.camMode === 'auto' ? '◉ AUTO DIRECTOR' : 'MANUAL CAM',
    'RED SHIP AI LIVE 2.0',
  ];
  const line = segs.join('  ·  ');
  return (
    <footer className="flex h-7 shrink-0 items-center overflow-hidden border-t border-line bg-hull-950/90">
      <span className="micro-label shrink-0 border-r border-line px-3 py-1 text-telemetry">TELEMETRY</span>
      <div className="relative flex-1 overflow-hidden">
        <div className="marquee-track readout text-[10.5px] tracking-wider text-ash-500">
          <span className="pr-12">{line}</span>
          <span className="pr-12">{line}</span>
        </div>
      </div>
    </footer>
  );
}
