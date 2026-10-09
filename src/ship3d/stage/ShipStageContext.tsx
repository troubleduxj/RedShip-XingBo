/* ============================================================
   导播状态容器：stageReducer（纯函数，见 stageReducer.ts）+ ShipStageAPI
   - useShipStage() 在组件树内取得 state 与 api
   - apiRef（ref）向外暴露同一套 api，供后续导播程序挂载
   ============================================================ */
import React, { createContext, useContext, useImperativeHandle, useMemo, useReducer } from 'react';
import type { StageLayout } from '../ship.config';
import { deckShotState, exteriorShotState, followShotState, initialStageState, roomShotState, stageReducer } from './stageReducer';
import type { ShipStageAPI, StageMode, StageState } from './types';

export { CUTAWAY_SHOT, EXTERIOR_SHOT, deckShotState, exteriorShotState, followShotState, roomShotState } from './stageReducer';

interface Ctx {
  state: StageState;
  api: ShipStageAPI;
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

  const api = useMemo<ShipStageAPI>(
    () => ({
      setMode: (mode) => dispatch({ type: 'mode', mode }),
      setLayout: (layout) => dispatch({ type: 'layout', layout }),
      focusDeck: (deck) => dispatch({ type: 'focus', shot: deckShotState(deck) }),
      focusRoom: (room, camIndex = 0) => dispatch({ type: 'focus', shot: roomShotState(room, camIndex) }),
      followCharacter: (crew) => dispatch({ type: 'focus', shot: followShotState(crew) }),
      focusExterior: (extId) => dispatch({ type: 'focus', shot: exteriorShotState(extId) }),
      assignFeed: (slot, shot) => dispatch({ type: 'assignFeed', slot, shot }),
      // 状态变化由 scene/hull/Gear.tsx 驱动 gear_deploy 正放 / 倒放
      setGear: (deployed) => dispatch({ type: 'gear', deployed }),
      resetView: () => dispatch({ type: 'reset' }),
      playCue: (cue, target) => {
        // 预留：触发事件演出（警报灯、断电、誓约仪式等），仅保留签名
        if (import.meta.env.DEV) console.debug('[ship3d] playCue（未实现）', cue, target);
      },
      setGravity: (g) => {
        // 预留：修改角色 / 道具重力表现（失重漂浮），仅保留签名
        if (import.meta.env.DEV) console.debug('[ship3d] setGravity（未实现）', g);
      },
    }),
    [],
  );

  useImperativeHandle(apiRef, () => api, [api]);

  const value = useMemo(() => ({ state, api }), [state, api]);
  return <StageCtx.Provider value={value}>{children}</StageCtx.Provider>;
}

export function useShipStage(): Ctx {
  const c = useContext(StageCtx);
  if (!c) throw new Error('useShipStage 必须在 ShipStageProvider 内使用');
  return c;
}
