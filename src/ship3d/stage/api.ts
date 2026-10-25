/* ============================================================
   ShipStageAPI 构造（纯函数，可单测）：导播指令 → stageReducer 的 action；
   船员表演指令（playToken / setTalking / setStress，P4）→ CrewPerfStore。
   ============================================================ */
import type { CrewPerfStore } from './crewPerf';
import { deckShotState, exteriorShotState, followShotState, roomShotState, type StageAction } from './stageReducer';
import type { ShipStageAPI } from './types';
import { playAlarmCue } from '@/live/shipSfx';

export function createShipStageApi(dispatch: (a: StageAction) => void, perf: CrewPerfStore): ShipStageAPI {
  return {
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
      if (cue === 'alarm' || cue === 'alert' || cue === 'emergency') {
        playAlarmCue(target ? `playCue:${cue}:${target}` : 'playCue');
      } else if (import.meta.env.DEV) {
        console.debug('[ship3d] playCue', cue, target);
      }
    },
    setGravity: (g) => {
      // 预留：修改角色 / 道具重力表现（失重漂浮），仅保留签名
      if (import.meta.env.DEV) console.debug('[ship3d] setGravity（未实现）', g);
    },
    playToken: (crew) => perf.requestToken(crew),
    setTalking: (crew, talking) => perf.setTalking(crew, talking),
    setStress: (crew, value) => perf.setStress(crew, value),
  };
}
