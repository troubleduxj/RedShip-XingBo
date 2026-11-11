import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const duck = vi.hoisted(() => ({ begin: vi.fn(), end: vi.fn() }));
vi.mock('../shipSfx', () => ({ beginAmbientDuck: duck.begin, endAmbientDuck: duck.end }));

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

function response(ok = true): Response {
  return { ok, status: ok ? 200 : 503, arrayBuffer: async () => new ArrayBuffer(8) } as Response;
}

const zhVoice = { lang: 'zh-CN', name: 'Chinese voice' } as SpeechSynthesisVoice;
const englishVoice = { lang: 'en-US', name: 'English voice' } as SpeechSynthesisVoice;

class FakeUtterance {
  lang = '';
  voice: SpeechSynthesisVoice | null = null;
  rate = 1;
  pitch = 1;
  onstart: (() => void) | null = null;
  onend: (() => void) | null = null;
  onerror: ((event: { error: SpeechSynthesisErrorCode }) => void) | null = null;
  constructor(readonly text: string) {}
}

class FakeSource {
  buffer: AudioBuffer | null = null;
  onended: (() => void) | null = null;
  connect = vi.fn();
  disconnect = vi.fn();
  start = vi.fn();
  stop = vi.fn();
}

let contexts: FakeAudioContext[];
let sources: FakeSource[];
let audios: FakeAudio[];

class FakeAudioContext {
  state: AudioContextState = 'suspended';
  destination = {};
  resume = vi.fn(async () => { this.state = 'running'; });
  decodeAudioData = vi.fn(async (_data: ArrayBuffer): Promise<AudioBuffer> => ({ duration: 0.3 }) as AudioBuffer);
  createBufferSource = vi.fn(() => {
    const source = new FakeSource();
    sources.push(source);
    return source;
  });
  constructor() { contexts.push(this); }
}

class FakeAudio {
  onended: (() => void) | null = null;
  onerror: (() => void) | null = null;
  play = vi.fn(async () => undefined);
  pause = vi.fn();
  load = vi.fn();
  removeAttribute = vi.fn();
  constructor(readonly src: string) { audios.push(this); }
}

let voice: typeof import('../voiceCast');
let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>;
let spoken: FakeUtterance[];
let speech: {
  getVoices: ReturnType<typeof vi.fn<() => SpeechSynthesisVoice[]>>;
  speak: ReturnType<typeof vi.fn<(utterance: FakeUtterance) => void>>;
  cancel: ReturnType<typeof vi.fn<() => void>>;
  addEventListener: ReturnType<typeof vi.fn>;
  removeEventListener: ReturnType<typeof vi.fn>;
};
let location: { search: string; hostname: string };
let storage: Map<string, string>;

async function flushPromises() {
  for (let i = 0; i < 8; i += 1) await Promise.resolve();
}

beforeEach(async () => {
  vi.resetModules();
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(10_000);
  vi.stubEnv('VITE_VOICE_CAST_URL', '');
  contexts = [];
  sources = [];
  audios = [];
  spoken = [];
  storage = new Map();
  location = { search: '?page=watch', hostname: 'localhost' };
  speech = {
    getVoices: vi.fn(() => [zhVoice]),
    speak: vi.fn((utterance: FakeUtterance) => {
      spoken.push(utterance);
      utterance.onstart?.();
    }),
    cancel: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };
  fetchMock = vi.fn<typeof fetch>().mockResolvedValue(response());
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('Audio', FakeAudio);
  vi.stubGlobal('window', {
    location,
    AudioContext: FakeAudioContext,
    SpeechSynthesisUtterance: FakeUtterance,
    speechSynthesis: speech,
  });
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => { storage.set(key, value); },
  });
  voice = await import('../voiceCast');
});

afterEach(() => {
  voice?.disposeVoiceCast();
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('voiceCast availability and activation', () => {
  it('falls back to an installed Chinese voice and does not retry a failed service for every line', async () => {
    fetchMock.mockRejectedValue(new Error('service offline'));

    expect(await voice.enableVoiceCast()).toBe(true);
    expect(voice.getVoiceCastStatus()).toBe('system');
    await voice.playCrewVoice('lu_ye', '确认。闸已锁死。', { requireGesture: true });
    await voice.playCrewVoice('lin_zhiwan', '先坐一下。', { requireGesture: true });

    expect(spoken.map((utterance) => utterance.text)).toEqual(['确认。闸已锁死。', '先坐一下。']);
    expect(spoken.every((utterance) => utterance.voice === zhVoice)).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(speech.cancel).toHaveBeenCalledTimes(1);
  });

  it('reports unavailable when the remote service fails and no Chinese voice is installed', async () => {
    fetchMock.mockRejectedValue(new Error('service offline'));
    speech.getVoices.mockReturnValue([englishVoice]);
    const enable = voice.enableVoiceCast();

    await vi.advanceTimersByTimeAsync(1500);
    expect(await enable).toBe(false);
    expect(voice.getVoiceCastStatus()).toBe('unavailable');
    await voice.playCrewVoice('lu_ye', '确认。', { requireGesture: true });
    expect(spoken).toHaveLength(0);
  });

  it.each(['disableVoiceCast', 'disposeVoiceCast'] as const)(
    '%s prevents a pending enable request from restoring sound or ready status',
    async (cancel) => {
      const health = deferred<Response>();
      fetchMock.mockReturnValueOnce(health.promise);
      const enable = voice.enableVoiceCast();
      const signal = fetchMock.mock.calls[0][1]?.signal;

      voice[cancel]();
      expect(signal?.aborted).toBe(true);
      health.resolve(response());

      expect(await enable).toBe(false);
      expect(voice.getVoiceCastStatus()).toBe('off');
      expect(voice.voiceCastGestureEnabled()).toBe(false);
      expect(voice.voiceCastEnabled()).toBe(cancel === 'disposeVoiceCast');
      expect(spoken).toHaveLength(0);
      expect(sources).toHaveLength(0);
    },
  );

  it('does not assume an unconfigured public page has a loopback TTS service', async () => {
    location.hostname = 'watch.example.org';
    expect(voice.voiceCastBase()).toBeNull();

    expect(await voice.enableVoiceCast()).toBe(true);
    await voice.playCrewVoice('su_yan', '航线已确认。', { requireGesture: true });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(spoken[0].text).toBe('航线已确认。');

    vi.stubEnv('VITE_VOICE_CAST_URL', 'https://watch.example.org/voice/');
    expect(voice.voiceCastBase()).toBe('https://watch.example.org/voice');
    storage.set('redship.voiceBase', 'https://studio.example.org/tts/');
    expect(voice.voiceCastBase()).toBe('https://studio.example.org/tts');
  });

  it('keeps the original stage voice=1 autoplay path on HTMLAudio without a watch gesture', async () => {
    location.search = '?page=ship&voice=1';
    expect(voice.voiceCastGestureEnabled()).toBe(false);
    await voice.playCrewVoice('lu_ye', '确认。闸已锁死。');

    expect(audios).toHaveLength(1);
    expect(audios[0].src).toContain('http://127.0.0.1:8766/speak?id=lu_ye&text=');
    expect(audios[0].play).toHaveBeenCalledOnce();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(voice.getVoiceCastStatus()).toBe('remote');

    voice.stopVoicePlayback();
    expect(audios[0].pause).toHaveBeenCalledOnce();
    expect(audios[0].removeAttribute).toHaveBeenCalledWith('src');
    expect(duck.begin).toHaveBeenCalledOnce();
    expect(duck.end).toHaveBeenCalledOnce();
  });

  it('does not play a watch caption before its required user gesture', async () => {
    location.search = '?page=watch&voice=1';
    await voice.playCrewVoice('lu_ye', '确认。', { requireGesture: true });
    voice.playNarratorVoice('舰桥的灯亮了。');
    expect(audios).toHaveLength(0);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(spoken).toHaveLength(0);
  });

  it('keeps remote crew speech available when narration has no installed Chinese voice', async () => {
    speech.getVoices.mockReturnValue([englishVoice]);
    const enable = voice.enableVoiceCast();
    await vi.advanceTimersByTimeAsync(1500);
    expect(await enable).toBe(true);
    expect(voice.getVoiceCastStatus()).toBe('remote');

    voice.playNarratorVoice('舰桥的灯亮了。');
    expect(spoken).toHaveLength(0);
    expect(voice.getVoiceCastStatus()).toBe('remote');

    await voice.playCrewVoice('lu_ye', '确认。闸已锁死。', { requireGesture: true });
    expect(sources).toHaveLength(1);
    expect(sources[0].start).toHaveBeenCalledOnce();
    expect(voice.getVoiceCastStatus()).toBe('remote');
  });
});

describe('voiceCast caption ownership and deadlines', () => {
  it('aborts old synthesis and discards its late response after the next caption starts', async () => {
    await voice.enableVoiceCast();
    const oldResponse = deferred<Response>();
    fetchMock.mockReturnValueOnce(oldResponse.promise);
    const oldPlayback = voice.playCrewVoice('lu_ye', '旧台词。', { requireGesture: true });
    const oldSignal = fetchMock.mock.calls[1][1]?.signal;

    await voice.playCrewVoice('lin_zhiwan', '新台词。', { requireGesture: true });
    expect(oldSignal?.aborted).toBe(true);
    expect(sources).toHaveLength(1);
    oldResponse.resolve(response());
    await oldPlayback;

    expect(sources).toHaveLength(1);
    expect(sources[0].start).toHaveBeenCalledOnce();
    expect(spoken).toHaveLength(0);
  });

  it('discards an old decode result after playback is stopped', async () => {
    await voice.enableVoiceCast();
    const decoded = deferred<AudioBuffer>();
    contexts[0].decodeAudioData.mockReturnValueOnce(decoded.promise);
    const playback = voice.playCrewVoice('lu_ye', '即将过时的台词。', { requireGesture: true });
    await flushPromises();
    expect(contexts[0].decodeAudioData).toHaveBeenCalledOnce();

    voice.stopVoicePlayback();
    decoded.resolve({ duration: 0.2 } as AudioBuffer);
    await playback;

    expect(sources).toHaveLength(0);
    expect(spoken).toHaveLength(0);
  });

  it('never requests or plays an already expired caption', async () => {
    await voice.enableVoiceCast();
    fetchMock.mockClear();
    await voice.playCrewVoice('lu_ye', '过期台词。', { expiresAt: Date.now(), requireGesture: true });
    voice.playNarratorVoice('过期旁白。', Date.now() - 1);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(sources).toHaveLength(0);
    expect(spoken).toHaveLength(0);
  });

  it('discards synthesis that finishes after its caption expires', async () => {
    await voice.enableVoiceCast();
    const synthesized = deferred<Response>();
    fetchMock.mockReturnValueOnce(synthesized.promise);
    const playback = voice.playCrewVoice('lu_ye', '即将过期。', { expiresAt: Date.now() + 100, requireGesture: true });
    vi.setSystemTime(10_101);
    synthesized.resolve(response());
    await playback;

    expect(contexts[0].decodeAudioData).not.toHaveBeenCalled();
    expect(sources).toHaveLength(0);
    expect(spoken).toHaveLength(0);
  });

  it('stops device speech at its subtitle deadline and restores ambient volume', async () => {
    fetchMock.mockRejectedValue(new Error('service offline'));
    await voice.enableVoiceCast();
    await voice.playCrewVoice('lu_ye', '确认。', { expiresAt: Date.now() + 800, requireGesture: true });
    expect(duck.begin).toHaveBeenCalledOnce();

    await vi.advanceTimersByTimeAsync(800);

    expect(speech.cancel).toHaveBeenCalledOnce();
    expect(duck.end).toHaveBeenCalledOnce();
    spoken[0].onend?.();
    expect(duck.end).toHaveBeenCalledOnce();
  });

  it('ignores a replaced utterance delayed onstart without canceling the new cue', async () => {
    fetchMock.mockRejectedValue(new Error('service offline'));
    await voice.enableVoiceCast();
    await voice.playCrewVoice('lu_ye', '旧台词。', { requireGesture: true });
    const oldUtterance = spoken[0];
    await voice.playCrewVoice('lin_zhiwan', '新台词继续播放。', { requireGesture: true });
    const newUtterance = spoken[1];

    expect(speech.cancel).toHaveBeenCalledOnce();
    expect(duck.begin).toHaveBeenCalledTimes(2);
    expect(duck.end).toHaveBeenCalledOnce();

    // A browser may dispatch this queued callback after cancellation has completed.
    oldUtterance.onstart?.();
    oldUtterance.onend?.();

    expect(speech.cancel).toHaveBeenCalledOnce();
    expect(duck.begin).toHaveBeenCalledTimes(2);
    expect(duck.end).toHaveBeenCalledOnce();
    expect(voice.getVoiceCastStatus()).toBe('system');

    newUtterance.onend?.();
    expect(duck.end).toHaveBeenCalledTimes(2);
  });

  it('falls back after a synthesis failure and skips later remote retries until explicitly re-enabled', async () => {
    await voice.enableVoiceCast();
    fetchMock.mockRejectedValue(new Error('synthesis offline'));
    await voice.playCrewVoice('lu_ye', '第一句。', { requireGesture: true });
    await voice.playCrewVoice('lin_zhiwan', '第二句。', { requireGesture: true });

    expect(voice.getVoiceCastStatus()).toBe('system');
    expect(spoken.map((utterance) => utterance.text)).toEqual(['第一句。', '第二句。']);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
