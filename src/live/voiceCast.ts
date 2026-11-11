/** Crew TTS with a Chinese device-voice fallback. Playback belongs to the current caption only. */
import type { CrewId } from '../ship3d/crew.config';
import { beginAmbientDuck, endAmbientDuck } from './shipSfx';

export const VOICE_CAST_IDS = ['zhou_shenxing', 'lin_zhiwan', 'su_yan', 'a_li', 'chen_mo', 'lu_ye'] as const satisfies readonly CrewId[];
export type VoiceCastId = (typeof VOICE_CAST_IDS)[number];
export type VoiceCastStatus = 'off' | 'connecting' | 'remote' | 'system' | 'blocked' | 'unavailable';
export const VOICE_CAST_EXAMPLES: Record<VoiceCastId, string> = {
  zhou_shenxing: '液压泄漏。先断那个阀。', lin_zhiwan: '先坐一下。我看看你的手。',
  su_yan: '偏航零点三，修正窗口还有四分钟。', a_li: '中庭还活着。别说放弃那两个字。',
  chen_mo: '够七天。第八天不行。', lu_ye: '确认。闸已锁死。',
};

let runtimeEnabled: boolean | null = null;
let gestureEnabled = false;
let status: VoiceCastStatus = 'off';
let context: AudioContext | null = null;
let activation = 0;
let generation = 0;
let probeAbort: AbortController | null = null;
let requestAbort: AbortController | null = null;
let activeStop: (() => void) | null = null;
const listeners = new Set<() => void>();

function publishStatus(next: VoiceCastStatus): void {
  if (status === next) return;
  status = next;
  for (const listener of listeners) listener();
}

export const getVoiceCastStatus = (): VoiceCastStatus => status;
export const voiceCastGestureEnabled = (): boolean => gestureEnabled;
export function subscribeVoiceCastStatus(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function voiceCastEnabled(search = typeof window === 'undefined' ? '' : window.location.search): boolean {
  if (runtimeEnabled !== null) return runtimeEnabled;
  const query = new URLSearchParams(search).get('voice');
  if (query === '1' || query === 'true') return true;
  if (query === '0' || query === 'false') return false;
  try { return localStorage.getItem('redship.voice') === '1'; } catch { return false; }
}

export function voiceCastBase(): string | null {
  let override: string | null = null;
  try { override = localStorage.getItem('redship.voiceBase'); } catch { /* private mode */ }
  const configured = override || (import.meta.env.VITE_VOICE_CAST_URL as string | undefined);
  if (configured?.trim()) return configured.trim().replace(/\/$/, '');
  if (typeof window !== 'undefined' && ['localhost', '127.0.0.1', '[::1]', '::1'].includes(window.location.hostname)) {
    return 'http://127.0.0.1:8766';
  }
  return null;
}

export function hasVoiceCast(id: string): id is VoiceCastId {
  return (VOICE_CAST_IDS as readonly string[]).includes(id);
}

function chineseVoice(): SpeechSynthesisVoice | undefined {
  if (typeof window === 'undefined' || !window.speechSynthesis || !window.SpeechSynthesisUtterance) return;
  return window.speechSynthesis.getVoices().find((voice) => /^zh(?:-|_)/i.test(voice.lang));
}

/** Some browsers populate getVoices asynchronously. API presence alone is not speech availability. */
function waitForChineseVoice(): Promise<boolean> {
  if (chineseVoice()) return Promise.resolve(true);
  if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return Promise.resolve(false);
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      window.speechSynthesis.removeEventListener('voiceschanged', changed);
      resolve(!!chineseVoice());
    };
    const changed = () => { if (chineseVoice()) done(); };
    const timer = setTimeout(done, 1500);
    window.speechSynthesis.addEventListener('voiceschanged', changed);
  });
}

function persist(enabled: boolean): void {
  runtimeEnabled = enabled;
  try { localStorage.setItem('redship.voice', enabled ? '1' : '0'); } catch { /* private mode */ }
}

/** Cancels requests as well as audio, without changing the saved sound preference. */
export function stopVoicePlayback(): void {
  generation += 1;
  requestAbort?.abort();
  requestAbort = null;
  const stop = activeStop;
  activeStop = null;
  stop?.();
}

export function disableVoiceCast(): void {
  activation += 1;
  probeAbort?.abort();
  gestureEnabled = false;
  persist(false);
  stopVoicePlayback();
  publishStatus('off');
}

/** Release stage-owned playback on navigation, preserving the preference for the next visit. */
export function disposeVoiceCast(): void {
  activation += 1;
  probeAbort?.abort();
  stopVoicePlayback();
  gestureEnabled = false;
  publishStatus('off');
}

/** Call directly from the sound button; the audio context resumes within that gesture. */
export async function enableVoiceCast(): Promise<boolean> {
  const version = ++activation;
  probeAbort?.abort();
  persist(true);
  gestureEnabled = true;
  publishStatus('connecting');

  let resumed: Promise<boolean> = Promise.resolve(false);
  try {
    if (window.AudioContext) {
      context ??= new window.AudioContext();
      resumed = new Promise((resolve) => {
        const timer = setTimeout(() => resolve(false), 1500);
        void context!.resume().then(() => { clearTimeout(timer); resolve(context?.state === 'running'); }, () => {
          clearTimeout(timer); resolve(false);
        });
      });
    }
  } catch { /* device speech can work without Web Audio */ }

  const controller = new AbortController();
  probeAbort = controller;
  const base = voiceCastBase();
  const timer = setTimeout(() => controller.abort(), 2500);
  const health = base
    ? fetch(`${base}/health`, { signal: controller.signal }).then((response) => response.ok, () => false)
    : Promise.resolve(false);
  const [remote, audioReady, device] = await Promise.all([health, resumed, waitForChineseVoice()]);
  clearTimeout(timer);
  if (probeAbort === controller) probeAbort = null;
  if (version !== activation || !voiceCastEnabled()) return false;
  const next = remote && audioReady ? 'remote' : device ? 'system' : 'unavailable';
  publishStatus(next);
  return next === 'remote' || next === 'system';
}

interface PlaybackOptions {
  expiresAt?: number;
  /** Watch requires a sound gesture; the existing OBS ?voice=1 path may autoplay. */
  requireGesture?: boolean;
}

function valid(token: number, deadline: number): boolean {
  return token === generation && voiceCastEnabled() && Date.now() < deadline;
}

function systemSpeech(text: string, id: VoiceCastId | null, token: number, deadline: number): void {
  const voice = chineseVoice();
  if (!voice) {
    // A device without Chinese speech can still play the remote character cast.
    if (id || status !== 'remote') publishStatus('unavailable');
    return;
  }
  if (!valid(token, deadline)) return;
  const utterance = new window.SpeechSynthesisUtterance(text);
  utterance.lang = voice.lang;
  utterance.voice = voice;
  utterance.rate = id === 'zhou_shenxing' || id === 'chen_mo' ? 0.94 : 1;
  utterance.pitch = id === 'a_li' ? 1.08 : 1;
  let ducked = false;
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    clearTimeout(expiry);
    clearTimeout(startGuard);
    if (ducked) endAmbientDuck();
    if (token === generation) activeStop = null;
  };
  const stop = () => { finish(); window.speechSynthesis.cancel(); };
  const expiry = setTimeout(stop, Math.max(0, deadline - Date.now()));
  const startGuard = setTimeout(() => {
    if (!finished && !ducked && token === generation) { stop(); publishStatus('blocked'); }
  }, 2500);
  activeStop = stop;
  utterance.onstart = () => {
    if (finished) return;
    if (!valid(token, deadline)) {
      if (token === generation) stop();
      else finish();
      return;
    }
    clearTimeout(startGuard);
    ducked = true;
    beginAmbientDuck();
    if (id || status !== 'remote') publishStatus('system');
  };
  utterance.onend = finish;
  utterance.onerror = (event) => {
    if (finished) return;
    finish();
    if (token === generation && event.error !== 'canceled' && event.error !== 'interrupted') {
      publishStatus(event.error === 'not-allowed' ? 'blocked' : 'unavailable');
    }
  };
  try { window.speechSynthesis.speak(utterance); } catch { finish(); publishStatus('unavailable'); }
}

async function remoteSpeech(id: VoiceCastId, text: string, token: number, deadline: number): Promise<boolean> {
  const base = voiceCastBase();
  if (!base || status === 'system') return false;
  // Preserve autoplay for the original OBS browser source.
  if (!gestureEnabled) {
    const audio = new Audio(`${base}/speak?id=${encodeURIComponent(id)}&text=${encodeURIComponent(text)}`);
    let ducked = false;
    let finished = false;
    const stop = () => {
      if (finished) return;
      finished = true;
      clearTimeout(expiry);
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      if (ducked) endAmbientDuck();
      if (token === generation) activeStop = null;
    };
    const expiry = setTimeout(stop, Math.max(0, deadline - Date.now()));
    activeStop = stop;
    audio.onended = stop;
    audio.onerror = () => { stop(); if (valid(token, deadline)) publishStatus('unavailable'); };
    try {
      await audio.play();
      if (finished || !valid(token, deadline)) { stop(); return true; }
      ducked = true;
      beginAmbientDuck();
      publishStatus('remote');
      return true;
    } catch { stop(); return false; }
  }

  const controller = new AbortController();
  requestAbort = controller;
  const timeout = setTimeout(() => controller.abort(), Math.min(1500, Math.max(0, deadline - Date.now())));
  try {
    const response = await fetch(`${base}/speak?id=${encodeURIComponent(id)}&text=${encodeURIComponent(text)}`, { signal: controller.signal });
    if (!response.ok) throw new Error(`voice HTTP ${response.status}`);
    const data = await response.arrayBuffer();
    if (!valid(token, deadline)) return true;
    if (!context || context.state !== 'running') return false;
    const buffer = await context.decodeAudioData(data);
    if (!valid(token, deadline)) return true;
    if (buffer.duration * 1000 > deadline - Date.now()) return false;
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(context.destination);
    let finished = false;
    const stop = () => {
      if (finished) return;
      finished = true;
      clearTimeout(expiry);
      source.onended = null;
      try { source.stop(); } catch { /* already ended */ }
      source.disconnect();
      endAmbientDuck();
      if (token === generation) activeStop = null;
    };
    const expiry = setTimeout(stop, Math.max(0, deadline - Date.now()));
    activeStop = stop;
    source.onended = stop;
    beginAmbientDuck();
    source.start();
    publishStatus('remote');
    return true;
  } catch {
    if (valid(token, deadline)) publishStatus(chineseVoice() ? 'system' : 'unavailable');
    return false;
  } finally {
    clearTimeout(timeout);
    if (requestAbort === controller) requestAbort = null;
  }
}

export async function playCrewVoice(id: string, text: string, options: PlaybackOptions = {}): Promise<void> {
  if (!hasVoiceCast(id) || !text.trim() || !voiceCastEnabled() || (options.requireGesture && !gestureEnabled)) return;
  const deadline = options.expiresAt ?? Date.now() + Math.max(5000, text.length * 300 + 2000);
  if (deadline <= Date.now()) return;
  stopVoicePlayback();
  const token = generation;
  if (await remoteSpeech(id, text, token, deadline)) return;
  if (valid(token, deadline)) systemSpeech(text, id, token, deadline);
}

/** Narration reads the displayed caption, using a neutral Chinese device voice. */
export function playNarratorVoice(text: string, expiresAt?: number): void {
  if (!text.trim() || !voiceCastEnabled() || !gestureEnabled) return;
  const deadline = expiresAt ?? Date.now() + Math.max(5000, text.length * 300 + 2000);
  if (deadline <= Date.now()) return;
  stopVoicePlayback();
  systemSpeech(text, null, generation, deadline);
}
