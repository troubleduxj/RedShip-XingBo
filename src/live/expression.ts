/* 表情映射（plan §6.4）：按 expression.config.ts 的有序规则表求一行台词的表情 */
import { EXPRESSION_RULES, TIER_ORDER, type Expression, type ExpressionCond, type ExpressionRule } from './expression.config';
import type { Intent, StressTier } from './protocol';

export interface ExpressionCtx {
  tier: StressTier;
  /** 本行说话者本回合信物上升沿 */
  tokenEdge: boolean;
  eventId: string | null;
  /** 说话者是否是该事件的 actor */
  isActor: boolean;
  intent: Intent;
}

function holds(c: ExpressionCond, x: ExpressionCtx): boolean {
  if ('tokenEdge' in c) return x.tokenEdge;
  if ('tiers' in c) return c.tiers.includes(x.tier);
  if ('minTier' in c) return TIER_ORDER.indexOf(x.tier) >= TIER_ORDER.indexOf(c.minTier);
  if ('events' in c) return x.eventId !== null && c.events.includes(x.eventId);
  if ('actor' in c) return x.isActor;
  return c.intents.includes(x.intent);
}

export function ruleMatches(r: ExpressionRule, x: ExpressionCtx): boolean {
  if (r.all && !r.all.every((c) => holds(c, x))) return false;
  if (r.any && !r.any.some((c) => holds(c, x))) return false;
  return true;
}

export function expressionFor(x: ExpressionCtx, rules: ExpressionRule[] = EXPRESSION_RULES): Expression {
  for (const r of rules) if (ruleMatches(r, x)) return r.expr;
  return 'neutral';
}
