import { describe, expect, it } from 'vitest';
import { createShipStageApi } from '../stage/api';
import { CrewPerfStore } from '../stage/crewPerf';
import { CUTAWAY_SHOT, deckShotState, exteriorShotState, followShotState, roomShotState, type StageAction } from '../stage/stageReducer';

function setup() {
  const actions: StageAction[] = [];
  const perf = new CrewPerfStore();
  const api = createShipStageApi((a) => actions.push(a), perf);
  return { actions, perf, api };
}

describe('createShipStageApi', () => {
  it('playToken / setTalking / setStress 写入 perf，不 dispatch', () => {
    const { actions, perf, api } = setup();
    api.playToken('a_li');
    expect(perf.hasToken('a_li')).toBe(true);
    api.setTalking('su_yan', true);
    expect(perf.isTalking('su_yan')).toBe(true);
    api.setTalking('su_yan', false);
    expect(perf.isTalking('su_yan')).toBe(false);
    api.setStress('lu_ye', 91);
    expect(perf.stressOf('lu_ye')).toBe(91);
    expect(perf.isDriven('lu_ye')).toBe(true);
    expect(actions).toEqual([]);
  });

  it('原有方法照旧 dispatch', () => {
    const { actions, api } = setup();
    api.setMode('exterior');
    api.setLayout('landscape');
    api.focusDeck('B');
    api.focusRoom('mess', 1);
    api.focusRoom('vault');
    api.followCharacter('chen_mo');
    api.focusExterior('orbit');
    api.assignFeed(2, CUTAWAY_SHOT);
    api.setGear(true);
    api.resetView();
    expect(actions).toEqual([
      { type: 'mode', mode: 'exterior' },
      { type: 'layout', layout: 'landscape' },
      { type: 'focus', shot: deckShotState('B') },
      { type: 'focus', shot: roomShotState('mess', 1) },
      { type: 'focus', shot: roomShotState('vault', 0) },
      { type: 'focus', shot: followShotState('chen_mo') },
      { type: 'focus', shot: exteriorShotState('orbit') },
      { type: 'assignFeed', slot: 2, shot: CUTAWAY_SHOT },
      { type: 'gear', deployed: true },
      { type: 'reset' },
    ]);
  });

  it('预留方法不抛错、不 dispatch', () => {
    const { actions, api } = setup();
    api.playCue('alarm');
    api.setGravity(0);
    expect(actions).toEqual([]);
  });
});
