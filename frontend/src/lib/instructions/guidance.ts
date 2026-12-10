// =====================================================================
// 每轮引导调度 (FR-IP-030 / 031) — 纯函数, 不调用模型
// =====================================================================
// 规则按配置顺序逐条判断: 未启用或未触发则跳过; 文本超出剩余预算则跳过并记录 (贪心)。
// 轮次从 1 开始。本函数只给出"若执行将注入什么", 实际注入属于执行适配器 (G-IP-2)。
// =====================================================================

import type { GuidancePlacement, TurnGuidanceRule } from "./types";

export interface TurnContext {
  /** 从 1 开始的轮次编号。 */
  turnIndex: number;
  /** 上一轮是否有工具调用失败 (用于 after_tool_error 触发)。 */
  previousToolFailed: boolean;
}

export interface GuidanceInjection {
  ruleId: string;
  placement: GuidancePlacement;
  text: string;
}

export interface GuidancePlan {
  turnIndex: number;
  injections: GuidanceInjection[];
  /** 因超出字数预算被跳过的规则 id (按配置顺序)。 */
  budgetSkipped: string[];
  usedChars: number;
  budgetChars: number;
}

export function isRuleTriggered(rule: TurnGuidanceRule, context: TurnContext): boolean {
  switch (rule.trigger) {
    case "every_turn":
      return true;
    case "first_turn":
      return context.turnIndex === 1;
    case "every_n_turns":
      return rule.everyN !== null && rule.everyN >= 2 && context.turnIndex % rule.everyN === 0;
    case "after_tool_error":
      return context.previousToolFailed;
    default:
      return false;
  }
}

export function planTurnGuidance(
  profile: { rules: readonly TurnGuidanceRule[]; budgetChars: number },
  context: TurnContext,
): GuidancePlan {
  if (!Number.isInteger(context.turnIndex) || context.turnIndex < 1) {
    throw new RangeError(`turnIndex must be an integer >= 1, got ${String(context.turnIndex)}`);
  }
  const injections: GuidanceInjection[] = [];
  const budgetSkipped: string[] = [];
  let usedChars = 0;
  for (const rule of profile.rules) {
    if (!rule.enabled || !isRuleTriggered(rule, context)) continue;
    if (usedChars + rule.text.length > profile.budgetChars) {
      budgetSkipped.push(rule.id);
      continue;
    }
    usedChars += rule.text.length;
    injections.push({ ruleId: rule.id, placement: rule.placement, text: rule.text });
  }
  return {
    turnIndex: context.turnIndex,
    injections,
    budgetSkipped,
    usedChars,
    budgetChars: profile.budgetChars,
  };
}
