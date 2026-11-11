import { ROOMS, type CrewId } from '@/ship3d/ship.config';
import { CREW_BY_ID } from '@/ship3d/crew.config';
import type { EventStage, LiveState } from '../liveStore';

export interface ObserverCaption {
  key: string;
  kind: 'dialogue' | 'narration' | 'event' | 'crew' | 'signal';
  speaker: string;
  speakerId?: CrewId;
  text: string;
  /** Complete text can be spoken; growing stream fragments stay readable but silent. */
  speechText: string | null;
  expiresAt: number | null;
}

interface CaptionPage {
  text: string;
  complete: boolean;
}

const MAX_PAGE_CHARS = 50;
const MIN_READ_MS = 4000;
const MAX_READ_MS = 12000;
const INTENT_LABEL: Record<LiveState['crew'][number]['intent'], string> = {
  work: '岗位工作', rest: '休整', meal: '用餐', sleep: '睡眠', duty: '值班', event: '事件处理',
};

function readTime(text: string): number {
  return Math.min(MAX_READ_MS, Math.max(MIN_READ_MS, Array.from(text).length * 200 + 1000));
}

function fingerprint(text: string): string {
  let hash = 2166136261;
  for (const character of text) hash = Math.imul(hash ^ character.codePointAt(0)!, 16777619);
  return (hash >>> 0).toString(36);
}

/** Sentence boundaries stay fixed when more streamed text arrives. */
function pagesOf(text: string, final: boolean): CaptionPage[] {
  const sentences = text.trim().match(/[^。！？!?；;\n]+[。！？!?；;][”」』"]?|[^。！？!?；;\n]+|\n/g) ?? [];
  const pages: CaptionPage[] = [];
  for (let index = 0; index < sentences.length; index += 1) {
    const sentence = sentences[index].trim();
    if (!sentence) continue;
    const complete = /[。！？!?；;][”」』"]?$/.test(sentence) || final || index < sentences.length - 1;
    let remaining = Array.from(sentence);
    while (remaining.length > MAX_PAGE_CHARS) {
      const head = remaining.slice(0, MAX_PAGE_CHARS).join('');
      const boundary = Math.max(head.lastIndexOf('，'), head.lastIndexOf(','), head.lastIndexOf('、'), head.lastIndexOf('：'));
      const length = boundary >= 19 ? Array.from(head.slice(0, boundary + 1)).length : MAX_PAGE_CHARS;
      pages.push({ text: remaining.slice(0, length).join('').trim(), complete });
      remaining = remaining.slice(length);
    }
    if (remaining.length) pages.push({ text: remaining.join('').trim(), complete });
  }
  return pages;
}

/** One cursor belongs to one mounted viewer; reading starts when a cue becomes visible. */
export class ObserverCaptionCursor {
  private source = '';
  private text = '';
  private index = 0;
  private startedAt = 0;
  private currentText = '';
  private currentComplete = false;
  private pausedAt: number | null = null;

  pause(now: number): void {
    this.pausedAt ??= now;
  }

  page(source: string, text: string, final: boolean, now: number): { key: string; page: CaptionPage; expiresAt: number } {
    if (this.pausedAt !== null) {
      this.startedAt += Math.max(0, now - this.pausedAt);
      this.pausedAt = null;
    }
    if (this.source !== source || !text.startsWith(this.text)) {
      this.source = source;
      this.index = 0;
      this.startedAt = now;
      this.currentText = '';
      this.currentComplete = false;
    }
    this.text = text;
    const pages = pagesOf(text, final);
    this.index = Math.min(this.index, Math.max(0, pages.length - 1));
    let page = pages[this.index] ?? { text: '', complete: false };
    if (this.currentText !== page.text || (page.complete && !this.currentComplete)) {
      // Give an appended fragment a full reading window once its text settles.
      this.startedAt = now;
      this.currentText = page.text;
    }
    this.currentComplete = page.complete;
    if (page.complete && now >= this.startedAt + readTime(page.text) && this.index + 1 < pages.length) {
      this.index += 1;
      this.startedAt = now;
      page = pages[this.index];
      this.currentText = page.text;
      this.currentComplete = page.complete;
    }
    return {
      key: `${source}:${this.index}:${fingerprint(page.text)}`,
      page,
      expiresAt: this.startedAt + readTime(page.text),
    };
  }
}

function pagedCaption(cursor: ObserverCaptionCursor, source: string, kind: ObserverCaption['kind'], speaker: string, text: string, final: boolean, now: number): ObserverCaption {
  const cue = cursor.page(source, text, final, now);
  return {
    key: cue.key, kind, speaker, text: cue.page.text,
    speechText: cue.page.complete ? cue.page.text : null,
    expiresAt: cue.page.complete ? cue.expiresAt : null,
  };
}

/** Use a persistent cursor to advance pages; without one this is a first-page preview. */
export function getObserverCaption(live: LiveState, now: number, cursor = new ObserverCaptionCursor()): ObserverCaption {
  if (live.connection !== 'live' || live.paused) {
    cursor.pause(now);
    const text = live.paused && live.connection === 'live'
      ? '演播已暂停，等待恢复航行。'
      : live.connection === 'connecting'
        ? '正在连接演播信号，船员状态载入中。'
        : live.connection === 'reconnecting'
          ? '演播信号中断，正在重连。'
          : '当前为场景演示，尚未接入实时剧情信号。';
    return { key: `signal:${live.connection}:${live.paused}`, kind: 'signal', speaker: '信号提示', text, speechText: null, expiresAt: null };
  }

  const dialogue = live.dialogue.find((item) => !item.replay && item.startAt <= now && now < item.endAt);
  if (dialogue) {
    cursor.pause(now);
    return {
      key: `dialogue:${dialogue.key}:${dialogue.line_id}`,
      kind: 'dialogue', speaker: CREW_BY_ID[dialogue.speaker].name, speakerId: dialogue.speaker,
      text: dialogue.line, speechText: dialogue.line, expiresAt: dialogue.endAt,
    };
  }

  if (live.event) {
    const event = live.event;
    const source = `event:${event.round}:${event.info.event_id}`;
    // Results supersede setup narration retained in the store.
    if (event.result) {
      return pagedCaption(cursor, `${source}:result`, 'event', '自动船长 · 决策', `本次决定：${event.result.chosen_text}`, true, now);
    }
    const narration = event.narration.narration.trim() || event.narration.broadcast.trim();
    if (narration) {
      const field = event.narration.narration.trim() ? 'narration' : 'broadcast';
      return pagedCaption(cursor, `${source}:${event.narration.attempt}:${field}`, 'narration', '薪 · 现场播报', narration, event.narration.final, now);
    }
    const stageLabels: Record<EventStage, string> = {
      preview: `现场：${event.info.location_label}。${event.info.title}。${event.info.actors.length ? `参与船员：${event.info.actors.map((id) => CREW_BY_ID[id].name).join('、')}。` : ''}`,
      voting: '船长决策阶段，正在等待决策结果。',
      buffer: '决策结果正在汇总。',
      resolving: '本次事件正在结算。',
      result: '事件已结算，等待后续航行安排。',
    };
    return pagedCaption(cursor, `${source}:${event.stage}`, 'event', '航行播报', stageLabels[event.stage], true, now);
  }

  if (live.crew.length) {
    // Backend room/intent describe a directive, not the character's animated position.
    const schedule = live.crew.map((crew) => `${crew.name}的当前安排：${ROOMS[crew.room].zh} · ${INTENT_LABEL[crew.intent]}。`).join('');
    return pagedCaption(cursor, `crew:${fingerprint(schedule)}`, 'crew', '轮值安排', schedule, true, now);
  }

  cursor.pause(now);
  return {
    key: 'signal:waiting-crew', kind: 'signal', speaker: '航行播报',
    text: '演播信号已接通，正在等待船员状态。', speechText: null, expiresAt: null,
  };
}
