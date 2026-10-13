/* ============================================================
   导播状态容器：stageReducer（纯函数，见 stageReducer.ts）+ ShipStageAPI（stage/api.ts 构造）
   + CrewPerfStore（船员表演：信物 / 交谈 / 压力，P4）
   - useShipStage() 在组件树内取得 state、api 与 perf
   - apiRef（ref）向外暴露同一套 api，供后续导播程序挂载
   ============================================================ */
import React, { createContext, useContext, useImperativeHandle, useMemo, useReducer, useState } from 'react';
import type { StageLayout } from '../ship.config';
import { createShipStageApi } from './api';
import { CrewPerfStore } from './crewPerf';
import { initialStageState, stageReducer } from './stageReducer';
import type { ShipStageAPI, StageMode, StageState } from './types';

export { CUTAWAY_SHOT, EXTERIOR_SHOT, deckShotState, exteriorShotState, followShotState, roomShotState } from './stageReducer';

interface Ctx {
  state: StageState;
  api: ShipStageAPI;
  perf: CrewPerfStore;
}

const StageCtx = createContext<Ctx | null>(null);

export function ShipStageProvider({
  initialLayout,
  initialMode = 'cutaway',
  apiRef,
  children,
}: {
  initialLayout: StageLayout;
  initialMode?: StageMode;
  apiRef?: React.Ref<ShipStageAPI>;
  children: React.ReactNode;
}) {
  const [state, dispatch] = useReducer(stageReducer, undefined, () => initialStageState(initialLayout, initialMode));
  const [perf] = useState(() => new CrewPerfStore());
  const api = useMemo(() => createShipStageApi(dispatch, perf), [perf]);

  useImperativeHandle(apiRef, () => api, [api]);

  const value = useMemo(() => ({ state, api, perf }), [state, api, perf]);
  return <StageCtx.Provider value={value}>{children}</StageCtx.Provider>;
}

export function useShipStage(): Ctx {
  const c = useContext(StageCtx);
  if (!c) throw new Error('useShipStage 必须在 ShipStageProvider 内使用');
  return c;
}
