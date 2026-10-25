/* Ship page SFX MVP: ambient loop + alarm one-shot.
 * Enabled with ?voice=1 (same gate as voiceCast). Does not use voice HTTP :8766.
 * Assets: /audio/* served from public/audio/ (canonical copies in art/audio/).
 */
import { voiceCastEnabled } from './voiceCast';

const AMBIENT_URL = '/audio/ship_ambient.wav';
const ALARM_URL = '/audio/alarm_short.wav';

/** Far under dialogue: ≤ ~25% of TTS (TTS ≈ 1.0). */
const AMBIENT_VOL = 0.22;
const AMBIENT_DUCK_VOL = 0.08;
const ALARM_VOL = 0.7;

let ambient: HTMLAudioElement | null = null;
let ambientWanted = false;
let ducked = false;
let duckCount = 0;
const alarmedKeys = new Set<string>();

function applyAmbientVol() {
  if (!ambient) return;
  ambient.volume = ducked || duckCount > 0 ? AMBIENT_DUCK_VOL : AMBIENT_VOL;
}

export function startShipAmbient(search?: string): void {
  if (typeof window === 'undefined') return;
  if (!voiceCastEnabled(search)) return;
  ambientWanted = true;
  if (!ambient) {
    ambient = new Audio(AMBIENT_URL);
    ambient.loop = true;
    ambient.preload = 'auto';
  }
  applyAmbientVol();
  const a = ambient;
  void a.play().catch((err) => console.warn('[shipSfx] ambient play failed', err));
}

export function stopShipAmbient(): void {
  ambientWanted = false;
  duckCount = 0;
  ducked = false;
  if (ambient) {
    ambient.pause();
    ambient.currentTime = 0;
  }
}

/** TTS 播放期间 duck 一档；可嵌套（多句对白）。不停止 ambient。 */
export function beginAmbientDuck(): void {
  duckCount += 1;
  ducked = duckCount > 0;
  applyAmbientVol();
}

export function endAmbientDuck(): void {
  duckCount = Math.max(0, duckCount - 1);
  ducked = duckCount > 0;
  applyAmbientVol();
}

/** 紧急告警 one-shot：可盖过底噪，不打断 TTS。 */
export function playAlarmCue(reason = 'alarm'): void {
  if (typeof window === 'undefined') return;
  // debug / playCue 可强制触发（听感验）；live 钩子仍受 ?voice=1 约束。
  const force =
    reason === 'debug' ||
    reason === 'playCue' ||
    reason.startsWith('debug:') ||
    reason.startsWith('playCue');
  if (!force && !voiceCastEnabled()) return;
  try {
    const a = new Audio(ALARM_URL);
    a.volume = ALARM_VOL;
    void a.play().catch((err) => console.warn('[shipSfx] alarm play failed', err));
  } catch (err) {
    console.warn('[shipSfx] alarm create failed', err);
  }
}

/** Dedupe live hooks (xin alert / major event). */
export function playAlarmOnce(key: string, reason: string): void {
  if (alarmedKeys.has(key)) return;
  alarmedKeys.add(key);
  if (alarmedKeys.size > 80) {
    const first = alarmedKeys.values().next().value as string | undefined;
    if (first) alarmedKeys.delete(first);
  }
  playAlarmCue(reason);
}

export function installShipSfxDebug(): void {
  if (typeof window === 'undefined') return;
  (window as unknown as { __redshipSfx?: object }).__redshipSfx = {
    startAmbient: () => startShipAmbient(),
    stopAmbient: stopShipAmbient,
    playAlarm: () => playAlarmCue('debug'),
    duck: beginAmbientDuck,
    unduck: endAmbientDuck,
  };
}

export function syncShipAmbientFromUrl(): void {
  if (voiceCastEnabled()) startShipAmbient();
  else stopShipAmbient();
}
