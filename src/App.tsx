import React, { Suspense } from 'react';
import { prototypePageParam } from '@/pageParam';

export type { PageId } from '@/pageParam';

/* 入口分发：默认（含无 ?page= / 非法值）为 3D 舞台（OBS 源）；?page=live|monitor|director|dev 进 Mock 原型壳。
   两者都按需加载：舞台不下载原型壳，原型壳不在打开时下载 three.js */
const ShipStagePage = React.lazy(() => import('@/pages/ShipStagePage'));
const PrototypeApp = React.lazy(() => import('@/PrototypeApp'));

const PROTOTYPE_PAGE = prototypePageParam(window.location.search);

export default function App() {
  if (!PROTOTYPE_PAGE) {
    return (
      <Suspense fallback={<div className="fixed inset-0 bg-black" />}>
        <ShipStagePage standalone />
      </Suspense>
    );
  }

  return (
    <Suspense fallback={<div className="micro-label p-6">LOADING…</div>}>
      <PrototypeApp initialPage={PROTOTYPE_PAGE} />
    </Suspense>
  );
}
