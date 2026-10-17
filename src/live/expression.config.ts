/* ============================================================
   表情映射配置（plan D11 / §6.4）：8 种表情（文件后缀同 art/portraits/portrait_prompts.md）、
   中文名 / 色调 / 符号（占位立绘用），以及有序规则表（命中即停）。
   改映射只改这张表，逻辑在 expression.ts。
   ============================================================ */
import type { Intent, StressTier } from './protocol';

export const EXPRESSIONS = ['neutral', 'focused', 'warm', 'worried', 'stressed', 'breaking', 'angry', 'token'] as const;
export type Expression = (typeof EXPRESSIONS)[number];

/** 占位立绘的表情外观：中文名、色调、符号类型（PortraitPlaceholder 画） */
export const EXPRESSION_STYLE: Record<Expression, { zh: string; tint: string; glyph: 'dash' | 'reticle' | 'glow' | 'wave' | 'drops' | 'glitch' | 'hatch' | 'ring' }> = {
  neutral: { zh: '平静', tint: '#7C93B5', glyph: 'dash' },
  focused: { zh: '专注', tint: '#22D3EE', glyph: 'reticle' },
  warm: { zh: '温和', tint: '#F5B04A', glyph: 'glow' },
  worried: { zh: '担忧', tint: '#FACC15', glyph: 'wave' },
  stressed: { zh: '高压', tint: '#FB923C', glyph: 'drops' },
  breaking: { zh: '濒临崩溃', tint: '#EF4444', glyph: 'glitch' },
  angry: { zh: '愤怒', tint: '#9F1239', glyph: 'hatch' },
  token: { zh: '信物', tint: '#E8C547', glyph: 'ring' },
};

/** 冲突事件（规则 3） */
export const CONFLICT_EVENTS = [
  'EVT_SEPARATION_SHADOW', 'EVT_ARMORY_REQUEST', 'EVT_VAULT_DEBATE', 'EVT_RATION_QUARREL', 'EVT_SUPPLY_SHORTFALL', 'EVT_ROUTE_DOUBT',
];
/** 工作类事件（规则 6） */
export const WORK_EVENTS = ['EVT_ENGINE_OVERLOAD', 'EVT_POWER_DILEMMA', 'MICRO_ROUTE_CHECK', 'MICRO_NIGHT_WATCH'];
/** 温和事件（规则 7） */
export const WARM_EVENTS = ['MICRO_DINNER'];

/** 单个条件；一条规则的 all 全部成立、且 any（若有）至少一个成立才命中 */
export type ExpressionCond =
  | { tokenEdge: true }
  | { tiers: StressTier[] }
  | { minTier: StressTier }
  | { events: string[] }
  | { actor: true }
  | { intents: Intent[] };

export interface ExpressionRule {
  expr: Expression;
  all?: ExpressionCond[];
  any?: ExpressionCond[];
}

/** 有序规则表（plan §6.4，命中即停） */
export const EXPRESSION_RULES: ExpressionRule[] = [
  { expr: 'token', all: [{ tokenEdge: true }] },
  { expr: 'breaking', all: [{ tiers: ['critical'] }] },
  { expr: 'angry', all: [{ events: CONFLICT_EVENTS }, { actor: true }, { minTier: 'elevated' }] },
  { expr: 'stressed', all: [{ tiers: ['high'] }] },
  { expr: 'worried', all: [{ tiers: ['elevated'] }] },
  { expr: 'focused', any: [{ intents: ['work', 'duty'] }, { events: WORK_EVENTS }] },
  { expr: 'warm', any: [{ intents: ['meal', 'rest'] }, { events: WARM_EVENTS }] },
  { expr: 'neutral' },
];

/** 档位顺序（minTier 比较用） */
export const TIER_ORDER: StressTier[] = ['calm', 'elevated', 'high', 'critical'];
