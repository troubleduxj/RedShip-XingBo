import { describe, expect, it } from 'vitest';
import {
  CHOICES, CHOICE_BY_ID, EPISODE, EPISODE_STORAGE_KEY, currentBeat, episodeReducer,
  initialEpisodeState, loadEpisodeState, restoreEpisodeState, saveEpisodeState, seenBeats,
  type ChoiceId, type EpisodeState,
} from '../episode';

function atDecision(): EpisodeState {
  return initialEpisodeState();
}

function choose(choice: ChoiceId): EpisodeState {
  return episodeReducer(atDecision(), { type: 'choose', choice });
}

describe('authored web episode', () => {
  it('opens on the live incident and lets the visitor respond immediately', () => {
    const initial = initialEpisodeState();
    expect(episodeReducer(initial, { type: 'next' })).toBe(initial);
    expect(initial).toMatchObject({ phase: 'decision', beatIndex: 0, confirmedChoice: null });
    expect(seenBeats(initial)).toEqual(EPISODE.beats);
    const chosen = episodeReducer(initial, { type: 'choose', choice: 'decode' });
    expect(chosen).toMatchObject({ phase: 'aftermath', beatIndex: 0, confirmedChoice: 'decode' });
    expect(currentBeat(chosen)).toBe(CHOICE_BY_ID.decode.outcome.beats[0]);
    expect(episodeReducer(chosen, { type: 'choose', choice: 'divert' })).toBe(chosen);
  });

  it.each(CHOICES.map(({ id }) => id))('%s has its own complete, reachable consequence and debrief', (id) => {
    let state = choose(id);
    const outcome = CHOICE_BY_ID[id].outcome;
    for (const beat of outcome.beats) {
      expect(state.phase).toBe('aftermath');
      expect(currentBeat(state)).toBe(beat);
      state = episodeReducer(state, { type: 'next' });
    }
    expect(state).toMatchObject({ phase: 'debrief', beatIndex: 0, confirmedChoice: id });
    expect(seenBeats(state)).toEqual([...EPISODE.beats, ...outcome.beats]);
    expect(episodeReducer(state, { type: 'next' })).toBe(state);
  });

  it('each branch changes who bears the workload and records a distinct memory', () => {
    expect(new Set(CHOICES.map((choice) => choice.outcome.memory)).size).toBe(3);
    expect(CHOICE_BY_ID.decode.outcome.changes.find((change) => change.crew === 'su_yan')?.tone).toBe('strain');
    expect(CHOICE_BY_ID.divert.outcome.changes.find((change) => change.crew === 'chen_mo')?.tone).toBe('strain');
    expect(CHOICE_BY_ID.record.outcome.changes.find((change) => change.crew === 'lu_ye')?.tone).toBe('mixed');
    expect(CHOICE_BY_ID.record.outcome.changes.find((change) => change.crew === 'su_yan')?.tone).toBe('relief');
    for (const choice of CHOICES) {
      expect(choice.tradeoff.length).toBeGreaterThan(10);
      expect(choice.outcome.changes.some((change) => change.tone !== 'relief')).toBe(true);
    }
  });

  it('restart clears the confirmed branch and keeps the fixed incident opening', () => {
    const restarted = episodeReducer(choose('record'), { type: 'restart' });
    expect(restarted).toEqual(initialEpisodeState());
    expect(currentBeat(restarted)).toBeNull();
    expect(seenBeats(restarted)).toEqual(EPISODE.beats);
    expect(choose('decode').confirmedChoice).toBe('decode');
  });
});

describe('episode progress persistence', () => {
  it('round-trips every reachable state', () => {
    const states: EpisodeState[] = [initialEpisodeState()];
    const state = states[0];
    for (const { id } of CHOICES) {
      let branch = episodeReducer(state, { type: 'choose', choice: id });
      states.push(branch);
      while (branch.phase === 'aftermath') {
        states.push(branch);
        branch = episodeReducer(branch, { type: 'next' });
      }
      states.push(branch);
    }
    for (const reachable of states) expect(restoreEpisodeState(JSON.stringify(reachable))).toEqual(reachable);
  });

  it.each([
    null, '', '{broken', 'null', '[]', '4', '{}',
    JSON.stringify({ ...initialEpisodeState(), version: 1 }),
    JSON.stringify({ ...initialEpisodeState(), phase: 'unknown' }),
    JSON.stringify({ ...initialEpisodeState(), phase: 'boarding' }),
    JSON.stringify({ ...initialEpisodeState(), phase: 'story' }),
    JSON.stringify({ ...initialEpisodeState(), phase: 'story', beatIndex: -1 }),
    JSON.stringify({ ...initialEpisodeState(), phase: 'story', beatIndex: 0.5 }),
    JSON.stringify({ ...initialEpisodeState(), phase: 'decision', confirmedChoice: '__proto__' }),
    JSON.stringify({ ...initialEpisodeState(), phase: 'aftermath' }),
    JSON.stringify({ ...choose('divert'), beatIndex: 50 }),
    JSON.stringify({ ...choose('divert'), phase: 'debrief', beatIndex: 1 }),
  ])('rejects malformed or impossible persisted state %#', (raw) => {
    expect(restoreEpisodeState(raw)).toEqual(initialEpisodeState());
  });

  it('only restores known state fields', () => {
    expect(restoreEpisodeState(JSON.stringify({ ...choose('divert'), userText: 'ignored', token: 'ignored' }))).toEqual(choose('divert'));
  });

  it('uses the versioned key and degrades safely when storage is unavailable', () => {
    const values = new Map<string, string>();
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value); },
    };
    const state = choose('decode');
    expect(saveEpisodeState(state, storage)).toBe(true);
    expect(values.has(EPISODE_STORAGE_KEY)).toBe(true);
    expect(loadEpisodeState(storage)).toEqual(state);
    const blocked = {
      getItem: (_key: string): string | null => { throw new Error('storage disabled'); },
      setItem: (_key: string, _value: string): void => { throw new Error('quota exceeded'); },
    };
    expect(saveEpisodeState(state, blocked)).toBe(false);
    expect(loadEpisodeState(blocked)).toEqual(initialEpisodeState());
  });
});
