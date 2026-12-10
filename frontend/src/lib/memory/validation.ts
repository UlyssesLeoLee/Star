// =====================================================================
// 记忆条目与策略的校验 (FR-MU-010 / FR-MU-020 / FR-MU-023 / FR-MU-041) — 纯函数
// =====================================================================

import { IPA_SKILL_BY_ID } from "@/lib/ipa-skills/catalog";
import { isIsoDate } from "./calendar";
import { normalizeRequirementCode } from "./requirements";
import {
  MEMORY_KINDS,
  MEMORY_LIMITS,
  MEMORY_SCOPES,
  MEMORY_STATES,
  MEMORY_TIMINGS,
  REQUIREMENT_CODE_PATTERN,
} from "./types";
import type { MemoryEntryInput, MemoryPolicyInput } from "./types";

export type MemoryIssueCode =
  | "title_required"
  | "title_too_long"
  | "content_required"
  | "content_too_long"
  | "scope_invalid"
  | "scope_ref_too_long"
  | "kind_invalid"
  | "state_invalid"
  | "importance_out_of_range"
  | "date_invalid"
  | "expires_invalid"
  | "expires_before_date"
  | "ipa_unknown"
  | "timing_required"
  | "timing_invalid"
  | "timing_without_ipa"
  | "window_out_of_range"
  | "cap_out_of_range"
  | "summary_out_of_range"
  | "requirement_code_invalid"
  | "requirement_requires_ipa"
  | "requirement_code_duplicate"
  | "requirement_code_immutable";

export interface MemoryIssue {
  code: MemoryIssueCode;
  /** 字段名, 例如 title、ipaSkillId。 */
  field: string;
}

export const MEMORY_ISSUE_MESSAGE: Record<MemoryIssueCode, string> = {
  title_required: "标题不能为空",
  title_too_long: `标题不能超过 ${MEMORY_LIMITS.titleMax} 字`,
  content_required: "正文不能为空",
  content_too_long: `正文不能超过 ${MEMORY_LIMITS.contentMax} 字`,
  scope_invalid: "作用域取值不合法",
  scope_ref_too_long: `作用域标识不能超过 ${MEMORY_LIMITS.scopeRefMax} 字`,
  kind_invalid: "类型取值不合法",
  state_invalid: "状态取值不合法",
  importance_out_of_range: `重要度须为 ${MEMORY_LIMITS.importanceMin}–${MEMORY_LIMITS.importanceMax} 的整数`,
  date_invalid: "日历日期须为真实存在的 YYYY-MM-DD",
  expires_invalid: "过期日期须为真实存在的 YYYY-MM-DD，或留空",
  expires_before_date: "过期日期不能早于日历日期",
  ipa_unknown: "所选 IPA 流程不在技能目录中",
  timing_required: "绑定 IPA 流程后必须选择生效时间点",
  timing_invalid: "生效时间点取值不合法",
  timing_without_ipa: "未绑定 IPA 流程时不能设置生效时间点",
  window_out_of_range: `上下文窗口须为 ${MEMORY_LIMITS.contextWindowMin}–${MEMORY_LIMITS.contextWindowMax} 之间的整数`,
  cap_out_of_range: `压缩上限百分比须为 ${MEMORY_LIMITS.capPercentMin}–${MEMORY_LIMITS.capPercentMax} 之间的整数`,
  summary_out_of_range: `摘要字数须为 ${MEMORY_LIMITS.summaryCharsMin}–${MEMORY_LIMITS.summaryCharsMax} 之间的整数`,
  requirement_code_invalid: "要件编号须为 FR-XX-000 或 NFR-XX-00 形式（如 FR-IP-010、NFR-MU-01）",
  requirement_requires_ipa: "要件锚点必须绑定到一个 IPA 流程（压缩以流程为基准）",
  requirement_code_duplicate: "该要件编号在同一作用域内已存在，锚点必须唯一",
  requirement_code_immutable: "要件编号保存后不可修改；如需更名，请新建条目并归档旧条目",
};

export function validateMemoryEntry(input: MemoryEntryInput): MemoryIssue[] {
  const issues: MemoryIssue[] = [];
  const title = input.title.trim();
  if (title.length === 0) issues.push({ code: "title_required", field: "title" });
  else if (title.length > MEMORY_LIMITS.titleMax) issues.push({ code: "title_too_long", field: "title" });

  if (input.content.trim().length === 0) issues.push({ code: "content_required", field: "content" });
  else if (input.content.length > MEMORY_LIMITS.contentMax) issues.push({ code: "content_too_long", field: "content" });

  if (!(MEMORY_SCOPES as readonly string[]).includes(input.scope)) issues.push({ code: "scope_invalid", field: "scope" });
  if (input.scopeRef.trim().length > MEMORY_LIMITS.scopeRefMax) {
    issues.push({ code: "scope_ref_too_long", field: "scopeRef" });
  }
  if (!(MEMORY_KINDS as readonly string[]).includes(input.kind)) issues.push({ code: "kind_invalid", field: "kind" });
  if (!(MEMORY_STATES as readonly string[]).includes(input.state)) issues.push({ code: "state_invalid", field: "state" });

  if (
    !Number.isInteger(input.importance) ||
    input.importance < MEMORY_LIMITS.importanceMin ||
    input.importance > MEMORY_LIMITS.importanceMax
  ) {
    issues.push({ code: "importance_out_of_range", field: "importance" });
  }

  const dateValid = isIsoDate(input.calendarDate);
  if (!dateValid) issues.push({ code: "date_invalid", field: "calendarDate" });
  if (input.expiresOn !== null) {
    if (!isIsoDate(input.expiresOn)) issues.push({ code: "expires_invalid", field: "expiresOn" });
    else if (dateValid && input.expiresOn < input.calendarDate) {
      issues.push({ code: "expires_before_date", field: "expiresOn" });
    }
  }

  if (input.ipaSkillId === null) {
    if (input.timing !== null) issues.push({ code: "timing_without_ipa", field: "timing" });
  } else {
    if (!IPA_SKILL_BY_ID.has(input.ipaSkillId)) issues.push({ code: "ipa_unknown", field: "ipaSkillId" });
    if (input.timing === null) issues.push({ code: "timing_required", field: "timing" });
    else if (!(MEMORY_TIMINGS as readonly string[]).includes(input.timing)) {
      issues.push({ code: "timing_invalid", field: "timing" });
    }
  }

  // 要件锚点 (FR-MU-023): 编号格式, 且必须绑定 IPA 流程。唯一性由存储层判定 (需要全部条目)。
  const code = input.requirementCode == null ? "" : normalizeRequirementCode(input.requirementCode);
  if (code !== "") {
    if (!REQUIREMENT_CODE_PATTERN.test(code)) issues.push({ code: "requirement_code_invalid", field: "requirementCode" });
    if (input.ipaSkillId === null) issues.push({ code: "requirement_requires_ipa", field: "ipaSkillId" });
  }
  return issues;
}

export function validateMemoryPolicy(input: MemoryPolicyInput): MemoryIssue[] {
  const issues: MemoryIssue[] = [];
  if (
    !Number.isInteger(input.contextWindowTokens) ||
    input.contextWindowTokens < MEMORY_LIMITS.contextWindowMin ||
    input.contextWindowTokens > MEMORY_LIMITS.contextWindowMax
  ) {
    issues.push({ code: "window_out_of_range", field: "contextWindowTokens" });
  }
  if (
    !Number.isInteger(input.compressionCapPercent) ||
    input.compressionCapPercent < MEMORY_LIMITS.capPercentMin ||
    input.compressionCapPercent > MEMORY_LIMITS.capPercentMax
  ) {
    issues.push({ code: "cap_out_of_range", field: "compressionCapPercent" });
  }
  if (
    !Number.isInteger(input.summaryChars) ||
    input.summaryChars < MEMORY_LIMITS.summaryCharsMin ||
    input.summaryChars > MEMORY_LIMITS.summaryCharsMax
  ) {
    issues.push({ code: "summary_out_of_range", field: "summaryChars" });
  }
  return issues;
}
