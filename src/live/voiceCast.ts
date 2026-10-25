/* 船员语音音色 MVP：按 character_id 取预设，经本地 edge-tts 服务播报。
 * 需先：cd backend && .venv/Scripts/python -m redship_engine.voice serve
 * 开启：URL ?voice=1 或 localStorage redship.voice=1
 * 预设与 backend/redship_engine/data/voice_cast.yaml 对齐（引擎参数在服务端）。
 */
import type { CrewId } from '../ship3d/crew.config';
import { beginAmbientDuck, endAmbientDuck } from './shipSfx';

export const VOICE_CAST_IDS = [
  'zhou_shenxing',
  'lin_zhiwan',
  'su_yan',
  'a_li',
  'chen_mo',
  'lu_ye',
] as const satisfies readonly CrewId[];

export type VoiceCastId = (typeof VOICE_CAST_IDS)[number];

/** 文档例句（验收 / 缺省台词） */
export const VOICE_CAST_EXAMPLES: Record<VoiceCastId, string> = {
  zhou_shenxing: '液压泄漏。先断那个阀。',
  lin_zhiwan: '先坐一下。我看看你的手。',
  su_yan: '偏航零点三，修正窗口还有四分钟。',
  a_li: '中庭还活着。别说放弃那两个字。',
  chen_mo: '够七天。第八天不行。',
  lu_ye: '确认。闸已锁死。',
};

const LS_KEY = 'redship.voice';
const DEFAULT_BASE = 'http://127.0.0.1:8766';

export function voiceCastEnabled(search: string = typeof window !== 'undefined' ? window.location.search : ''): boolean {
  const q = new URLSearchParams(search).get('voice');
  if (q === '1' || q === 'true') return true;
  if (q === '0' || q === 'false') return false;
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(LS_KEY) === '1';
  } catch {
    return false;
  }
}

export function voiceCastBase(): string {
  try {
    const fromLs = typeof localStorage !== 'undefined' ? localStorage.getItem('redship.voiceBase') : null;
    if (fromLs) return fromLs.replace(/\/$/, '');
  } catch { /* private mode */ }
  return DEFAULT_BASE;
}

export function hasVoiceCast(id: string): id is VoiceCastId {
  return (VOICE_CAST_IDS as readonly string[]).includes(id);
}

let current: HTMLAudioElement | null = null;

/** 播报链路：按 character_id 请求同一 TTS 引擎（服务端套预设）。薪/船长等无预设则静默跳过。 */
export async function playCrewVoice(characterId: string, text: string): Promise<void> {
  if (!hasVoiceCast(characterId) || !text.trim()) return;
  if (!voiceCastEnabled()) return;
  const url = `${voiceCastBase()}/speak?id=${encodeURIComponent(characterId)}&text=${encodeURIComponent(text)}`;
  try {
    if (current) {
      current.pause();
      current = null;
      endAmbientDuck();
    }
    const audio = new Audio(url);
    current = audio;
    const clearDuck = () => {
      if (current === audio) current = null;
      endAmbientDuck();
    };
    audio.addEventListener('ended', clearDuck);
    audio.addEventListener('error', clearDuck);
    beginAmbientDuck();
    await audio.play();
  } catch (err) {
    endAmbientDuck();
    console.warn('[voiceCast] play failed', characterId, err);
  }
}
