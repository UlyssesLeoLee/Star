// =====================================================================
// 配置校验 (FR-IP-010 / 021 / 030)
// =====================================================================
// 纯函数, 不依赖存储。同类重名 (name_duplicate) 需要配置库列表, 在 profiles.ts 中检查。
// 错误以代码返回, UI 用 ISSUE_MESSAGE 映射为中文。
// 函数调用的可选工具 = 内置工具 + 用户添加与执行记录汇总的工具 (由调用方传入 available)。
// =====================================================================

import { INSTRUCTION_LIMITS, GUIDANCE_PLACEMENTS, GUIDANCE_TRIGGERS, TASK_KINDS, TOOL_CHOICES } from "./types";
import type { FunctionCallingInput, SystemPromptInput, TaskKind, TurnGuidanceInput } from "./types";
import { BUILTIN_TOOL_NAMES } from "./toolCatalog";

export type IssueCode =
  | "name_required"
  | "name_too_long"
  | "description_too_long"
  | "kinds_invalid"
  | "content_required"
  | "content_too_long"
  | "tool_unknown"
  | "tool_duplicate"
  | "tools_too_many"
  | "tool_choice_invalid"
  | "max_calls_out_of_range"
  | "confirm_not_selected"
  | "confirm_duplicate"
  | "rules_too_many"
  | "rule_trigger_invalid"
  | "rule_every_n_invalid"
  | "rule_placement_invalid"
  | "rule_text_required"
  | "rule_text_too_long"
  | "rule_exceeds_budget"
  | "budget_out_of_range";

export type WarningCode = "content_advisory_long" | "tool_choice_none_with_tools";

export interface ValidationIssue<C extends string = IssueCode> {
  code: C;
  /** 字段路径, 例如 name、content、rules[2].text。 */
  field: string;
}

export interface ValidationResult {
  errors: ValidationIssue[];
  warnings: ValidationIssue<WarningCode>[];
}

/** 错误代码的中文说明 (UI 展示用)。 */
export const ISSUE_MESSAGE: Record<IssueCode | "name_duplicate", string> = {
  name_required: "名称不能为空",
  name_too_long: `名称不能超过 ${INSTRUCTION_LIMITS.nameMax} 字`,
  name_duplicate: "同类配置中已存在相同名称（不区分大小写）",
  description_too_long: `说明不能超过 ${INSTRUCTION_LIMITS.descriptionMax} 字`,
  kinds_invalid: "默认适用的任务类型不合法或有重复",
  content_required: "正文不能为空",
  content_too_long: `正文不能超过 ${INSTRUCTION_LIMITS.systemPromptMax} 字`,
  tool_unknown: "工具不在可选目录中（内置工具或已添加的工具）",
  tool_duplicate: "同一工具不能重复选择",
  tools_too_many: "工具数量超过可选目录的上限",
  tool_choice_invalid: "工具选择策略取值不合法",
  max_calls_out_of_range: `单轮最大调用次数须在 ${INSTRUCTION_LIMITS.maxCallsMin}–${INSTRUCTION_LIMITS.maxCallsMax} 之间`,
  confirm_not_selected: "只能为已选择的工具增加确认",
  confirm_duplicate: "确认名单中有重复工具",
  rules_too_many: `引导规则不能超过 ${INSTRUCTION_LIMITS.guidanceRulesMax} 条`,
  rule_trigger_invalid: "触发条件取值不合法",
  rule_every_n_invalid: `"每 N 轮"的 N 须在 ${INSTRUCTION_LIMITS.everyNMin}–${INSTRUCTION_LIMITS.everyNMax} 之间，且仅用于"每 N 轮"触发`,
  rule_placement_invalid: "注入位置取值不合法",
  rule_text_required: "规则文本不能为空",
  rule_text_too_long: `规则文本不能超过 ${INSTRUCTION_LIMITS.guidanceTextMax} 字`,
  rule_exceeds_budget: "启用的规则超过字数预算，将永远无法注入",
  budget_out_of_range: `字数预算须在 ${INSTRUCTION_LIMITS.budgetMin}–${INSTRUCTION_LIMITS.budgetMax} 之间`,
};

export const WARNING_MESSAGE: Record<WarningCode, string> = {
  content_advisory_long: `正文超过 ${INSTRUCTION_LIMITS.systemPromptAdvisoryAt} 字，会增加每轮 token 成本，建议把动态内容放到每轮引导`,
  tool_choice_none_with_tools: "工具选择策略为 none 时，已选工具不会提供给模型",
};

function nameIssues(name: string): ValidationIssue[] {
  const trimmed = name.trim();
  if (trimmed.length === 0) return [{ code: "name_required", field: "name" }];
  if (trimmed.length > INSTRUCTION_LIMITS.nameMax) return [{ code: "name_too_long", field: "name" }];
  return [];
}

function descriptionIssues(description: string): ValidationIssue[] {
  return description.trim().length > INSTRUCTION_LIMITS.descriptionMax
    ? [{ code: "description_too_long", field: "description" }]
    : [];
}

function kindsIssues(kinds: readonly string[]): ValidationIssue[] {
  const valid = new Set<string>(TASK_KINDS);
  const unique = new Set(kinds);
  const bad = kinds.some((kind) => !valid.has(kind)) || unique.size !== kinds.length;
  return bad ? [{ code: "kinds_invalid", field: "defaultForKinds" }] : [];
}

export function validateSystemPrompt(input: SystemPromptInput): ValidationResult {
  const errors: ValidationIssue[] = [
    ...nameIssues(input.name),
    ...descriptionIssues(input.description),
    ...kindsIssues(input.defaultForKinds),
  ];
  const content = input.content;
  if (content.trim().length === 0) {
    errors.push({ code: "content_required", field: "content" });
  } else if (content.length > INSTRUCTION_LIMITS.systemPromptMax) {
    errors.push({ code: "content_too_long", field: "content" });
  }
  const warnings: ValidationIssue<WarningCode>[] = [];
  if (content.length > INSTRUCTION_LIMITS.systemPromptAdvisoryAt) {
    warnings.push({ code: "content_advisory_long", field: "content" });
  }
  return { errors, warnings };
}

/**
 * 函数调用校验。available 为可选工具名 (内置 + 用户与执行记录工具), 缺省为内置目录。
 */
export function validateFunctionCalling(
  input: FunctionCallingInput,
  available: readonly string[] = BUILTIN_TOOL_NAMES,
): ValidationResult {
  const errors: ValidationIssue[] = [
    ...nameIssues(input.name),
    ...descriptionIssues(input.description),
    ...kindsIssues(input.defaultForKinds),
  ];
  const warnings: ValidationIssue<WarningCode>[] = [];

  if (input.toolNames.length > available.length) {
    errors.push({ code: "tools_too_many", field: "toolNames" });
  }
  const known = new Set(available);
  const seenTools = new Set<string>();
  input.toolNames.forEach((tool, index) => {
    if (!known.has(tool)) errors.push({ code: "tool_unknown", field: `toolNames[${index}]` });
    if (seenTools.has(tool)) errors.push({ code: "tool_duplicate", field: `toolNames[${index}]` });
    seenTools.add(tool);
  });

  if (!(TOOL_CHOICES as readonly string[]).includes(input.toolChoice)) {
    errors.push({ code: "tool_choice_invalid", field: "toolChoice" });
  }
  if (
    !Number.isInteger(input.maxCallsPerTurn) ||
    input.maxCallsPerTurn < INSTRUCTION_LIMITS.maxCallsMin ||
    input.maxCallsPerTurn > INSTRUCTION_LIMITS.maxCallsMax
  ) {
    errors.push({ code: "max_calls_out_of_range", field: "maxCallsPerTurn" });
  }

  const selected = new Set(input.toolNames);
  const seenConfirm = new Set<string>();
  input.confirmBeforeCall.forEach((tool, index) => {
    const field = `confirmBeforeCall[${index}]`;
    if (seenConfirm.has(tool)) {
      errors.push({ code: "confirm_duplicate", field });
    } else if (!selected.has(tool)) {
      errors.push({ code: "confirm_not_selected", field });
    }
    seenConfirm.add(tool);
  });

  if (input.toolChoice === "none" && input.toolNames.length > 0) {
    warnings.push({ code: "tool_choice_none_with_tools", field: "toolChoice" });
  }
  return { errors, warnings };
}

export function validateTurnGuidance(input: TurnGuidanceInput): ValidationResult {
  const errors: ValidationIssue[] = [
    ...nameIssues(input.name),
    ...descriptionIssues(input.description),
    ...kindsIssues(input.defaultForKinds),
  ];

  if (
    !Number.isInteger(input.budgetChars) ||
    input.budgetChars < INSTRUCTION_LIMITS.budgetMin ||
    input.budgetChars > INSTRUCTION_LIMITS.budgetMax
  ) {
    errors.push({ code: "budget_out_of_range", field: "budgetChars" });
  }
  if (input.rules.length > INSTRUCTION_LIMITS.guidanceRulesMax) {
    errors.push({ code: "rules_too_many", field: "rules" });
  }

  input.rules.forEach((rule, index) => {
    const prefix = `rules[${index}]`;
    if (!(GUIDANCE_TRIGGERS as readonly string[]).includes(rule.trigger)) {
      errors.push({ code: "rule_trigger_invalid", field: `${prefix}.trigger` });
    }
    const needsN = rule.trigger === "every_n_turns";
    const nValid =
      rule.everyN !== null &&
      Number.isInteger(rule.everyN) &&
      rule.everyN >= INSTRUCTION_LIMITS.everyNMin &&
      rule.everyN <= INSTRUCTION_LIMITS.everyNMax;
    if (needsN ? !nValid : rule.everyN !== null) {
      errors.push({ code: "rule_every_n_invalid", field: `${prefix}.everyN` });
    }
    if (!(GUIDANCE_PLACEMENTS as readonly string[]).includes(rule.placement)) {
      errors.push({ code: "rule_placement_invalid", field: `${prefix}.placement` });
    }
    if (rule.text.trim().length === 0) {
      errors.push({ code: "rule_text_required", field: `${prefix}.text` });
    } else if (rule.text.length > INSTRUCTION_LIMITS.guidanceTextMax) {
      errors.push({ code: "rule_text_too_long", field: `${prefix}.text` });
    } else if (rule.enabled && rule.text.length > input.budgetChars) {
      errors.push({ code: "rule_exceeds_budget", field: `${prefix}.text` });
    }
  });

  return { errors, warnings: [] };
}

/** 类型守卫: 判断字符串是否为合法任务类型。 */
export function isTaskKind(value: string): value is TaskKind {
  return (TASK_KINDS as readonly string[]).includes(value);
}
