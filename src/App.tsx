import React, { Suspense, useState } from 'react';
import { MobileNav, NavRail, StatusStrip, TopBar } from '@/components/Shell';
import { LivePage } from '@/pages/LivePage';
import { WorldMonitorPage } from '@/pages/WorldMonitorPage';
import { DirectorPage } from '@/pages/DirectorPage';
import { DeveloperPage } from '@/pages/DeveloperPage';
import { SimulationProvider } from '@/sim/SimulationContext';
import { parsePageParam } from '@/pageParam';

export type PageId = 'live' | 'monitor' | 'director' | 'dev' | 'ship';

/** 3D 舞台按需加载：three.js 只在打开该页时下载 */
const ShipStagePage = React.lazy(() => import('@/pages/ShipStagePage'));

const PAGE_COMPONENTS: Record<PageId, React.ComponentType> = {
  live: LivePage,
  monitor: WorldMonitorPage,
  director: DirectorPage,
  dev: DeveloperPage,
  ship: ShipStagePage,
};

/** URL ?page=：ship 时全屏独立渲染（OBS 源）；其它合法值作为初始页，非法值（含原型键）回退 live */
const URL_PAGE = parsePageParam(window.location.search, PAGE_COMPONENTS);
const INITIAL_PAGE: PageId = URL_PAGE ?? 'live';

export default function App() {
  const [page, setPage] = useState<PageId>(INITIAL_PAGE);
  const Page = PAGE_COMPONENTS[page];

  if (URL_PAGE === 'ship') {
    return (
      <Suspense fallback={<div className="fixed inset-0 bg-black" />}>
        <ShipStagePage standalone />
      </Suspense>
    );
  }

  return (
    <SimulationProvider>
      <div className="flex h-screen flex-col overflow-hidden">
        <TopBar />
        <div className="flex min-h-0 flex-1">
          <NavRail page={page} onChange={setPage} />
          <main key={page} className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
            <Suspense fallback={<div className="micro-label p-6">LOADING…</div>}>
              <Page />
            </Suspense>
          </main>
        </div>
        <MobileNav page={page} onChange={setPage} />
        <StatusStrip />
      </div>
    </SimulationProvider>
  );
}
