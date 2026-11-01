import React, { Suspense, useState } from 'react';
import { MobileNav, NavRail, StatusStrip, TopBar } from '@/components/Shell';
import { LivePage } from '@/pages/LivePage';
import { WorldMonitorPage } from '@/pages/WorldMonitorPage';
import { DirectorPage } from '@/pages/DirectorPage';
import { DeveloperPage } from '@/pages/DeveloperPage';
import { SimulationProvider } from '@/sim/SimulationContext';
import type { PageId } from '@/pageParam';

/* ============================================================
   2.0 原型壳（旧四页，纯本地 Mock 引擎，不接后端）
   仅通过 ?page=live|monitor|director|dev 进入；开播走默认 3D 舞台
   ============================================================ */

/** 壳内第 05 页：three.js 只在切到该页时下载 */
const ShipStagePage = React.lazy(() => import('@/pages/ShipStagePage'));

const PAGE_COMPONENTS: Record<PageId, React.ComponentType> = {
  live: LivePage,
  monitor: WorldMonitorPage,
  director: DirectorPage,
  dev: DeveloperPage,
  ship: ShipStagePage,
};

export default function PrototypeApp({ initialPage }: { initialPage: PageId }) {
  const [page, setPage] = useState<PageId>(initialPage);
  const Page = PAGE_COMPONENTS[page];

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
