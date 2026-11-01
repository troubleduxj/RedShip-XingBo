import React, { Suspense } from 'react';
import { entryFromSearch } from '@/pageParam';

/* 入口分发：默认（含无 ?page= / 非法值）为 3D 舞台（OBS 源）；?page=console 为导播控制台。
   两者按需加载：舞台不打包控制台，控制台不下载 three.js */
const ShipStagePage = React.lazy(() => import('@/pages/ShipStagePage'));
const ConsoleApp = React.lazy(() => import('@/console/ConsoleApp'));

const ENTRY = entryFromSearch(window.location.search);

export default function App() {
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
