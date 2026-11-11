import React, { Suspense } from 'react';
import { entryFromSearch } from '@/pageParam';

/* 入口分发：根路径为观众席；?page=experience 保留互动序章；?page=ship 为 OBS 舞台。
   各入口按需加载，舞台不依赖体验页或控制台。 */
const ExperienceApp = React.lazy(() => import('@/experience/ExperienceApp'));
const ShipStagePage = React.lazy(() => import('@/pages/ShipStagePage'));
const ConsoleApp = React.lazy(() => import('@/console/ConsoleApp'));

const ENTRY = entryFromSearch(window.location.search);

export default function App() {
  if (ENTRY === 'watch') {
    return (
      <Suspense fallback={<div className="fixed inset-0 bg-black" />}>
        <ShipStagePage standalone observer layout="landscape" />
      </Suspense>
    );
  }

  if (ENTRY === 'experience') {
    return (
      <Suspense fallback={<div className="flex min-h-dvh items-center justify-center bg-void text-ash-300" role="status">正在准备登船…</div>}>
        <ExperienceApp />
      </Suspense>
    );
  }

  if (ENTRY === 'console') {
    return (
      <Suspense fallback={<div className="micro-label p-6">LOADING…</div>}>
        <ConsoleApp />
      </Suspense>
    );
  }

  return (
    <Suspense fallback={<div className="fixed inset-0 bg-black" />}>
      <ShipStagePage standalone />
    </Suspense>
  );
}
