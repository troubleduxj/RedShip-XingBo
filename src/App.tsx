import React, { Suspense } from 'react';
import { entryFromSearch } from '@/pageParam';

export type { PageId } from '@/pageParam';

/* 入口分发：默认（含无 ?page= / 非法值）为 3D 舞台（OBS 源）；?page=console 为导播控制台（WS）；
   ?page=director|dev 进 Mock 原型壳。三者都按需加载，互不打包进对方的首屏 */
const ShipStagePage = React.lazy(() => import('@/pages/ShipStagePage'));
const ConsoleApp = React.lazy(() => import('@/console/ConsoleApp'));
const PrototypeApp = React.lazy(() => import('@/PrototypeApp'));

const ENTRY = entryFromSearch(window.location.search);

export default function App() {
  if (ENTRY.kind === 'console') {
    return (
      <Suspense fallback={<div className="micro-label p-6">LOADING…</div>}>
        <ConsoleApp />
      </Suspense>
    );
  }

  if (ENTRY.kind === 'prototype') {
    return (
      <Suspense fallback={<div className="micro-label p-6">LOADING…</div>}>
        <PrototypeApp initialPage={ENTRY.page} />
      </Suspense>
    );
  }

  return (
    <Suspense fallback={<div className="fixed inset-0 bg-black" />}>
      <ShipStagePage standalone />
    </Suspense>
  );
}
