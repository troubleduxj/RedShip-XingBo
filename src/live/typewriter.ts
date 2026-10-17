/* ============================================================
   打字机步进（纯函数，plan §6.6）：按码点计数，避免切开代理对。
   - step(state, dtMs, cps)：按速率推进已显示字数（小数部分累积在 carry）
   - append(state, more)：流式追加（已显示部分不变）
   - replace(state, text)：final 整条替换；与已显示部分的公共前缀保留，其余重新打
   ============================================================ */

export interface TypewriterState {
  /** 目标全文（按码点拆开） */
  chars: string[];
  /** 已显示码点数 */
  shown: number;
  /** 不足一个字的累积进度 */
  carry: number;
}

export function createTypewriter(text = ''): TypewriterState {
  return { chars: Array.from(text), shown: 0, carry: 0 };
}

export function step(s: TypewriterState, dtMs: number, cps: number): TypewriterState {
  if (s.shown >= s.chars.length) return s.carry === 0 ? s : { ...s, carry: 0 };
  const acc = s.carry + (Math.max(0, dtMs) * cps) / 1000;
  // 容忍浮点累积误差（0.4 + 0.6 = 0.9999…）
  const n = Math.floor(acc + 1e-9);
  if (n === 0) return { ...s, carry: acc };
  const shown = Math.min(s.chars.length, s.shown + n);
  return { chars: s.chars, shown, carry: shown >= s.chars.length ? 0 : acc - n };
}

export function append(s: TypewriterState, more: string): TypewriterState {
  if (!more) return s;
  return { ...s, chars: [...s.chars, ...Array.from(more)] };
}

export function replace(s: TypewriterState, text: string): TypewriterState {
  const next = Array.from(text);
  let k = 0;
  const lim = Math.min(s.shown, next.length);
  while (k < lim && next[k] === s.chars[k]) k++;
  return { chars: next, shown: k, carry: k === s.shown ? s.carry : 0 };
}

/** 新文本以旧全文为前缀 → append，否则 replace */
export function update(s: TypewriterState, text: string): TypewriterState {
  const cur = s.chars.join('');
  if (text === cur) return s;
  if (text.startsWith(cur)) return append(s, text.slice(cur.length));
  return replace(s, text);
}

export function visibleText(s: TypewriterState): string {
  return s.chars.slice(0, s.shown).join('');
}

export function isDone(s: TypewriterState): boolean {
  return s.shown >= s.chars.length;
}

/** 打完一段 n 码点文本需要的 ms */
export function typingMs(text: string, cps: number): number {
  return (Array.from(text).length * 1000) / cps;
}
