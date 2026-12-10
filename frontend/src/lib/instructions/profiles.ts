// =====================================================================
// 配置库的纯操作: 归一化、重名检查、revision 乐观并发 (FR-IP-010 / 011 / 022)
// =====================================================================

import type {
  FunctionCallingInput,
  FunctionCallingProfile,
  ProfileBase,
  SystemPromptInput,
  TurnGuidanceInput,
} from "./types";
import type { ValidationIssue } from "./validation";
import type { ToolEntryIssue } from "./toolEntries";
import { BUILTIN_TOOL_NAMES, orderAvailable } from "./toolCatalog";

export type MutationError =
  | { code: "validation"; issues: ValidationIssue[] }
  | { code: "tool_validation"; issues: ToolEntryIssue[] }
  | { code: "capacity_full" }
  | { code: "name_duplicate" }
  | { code: "revision_conflict"; currentRevision: number }
  | { code: "not_found" }
  | { code: "in_use"; workItemIds: string[] }
  | { code: "tool_in_use"; profileIds: string[] }
  | { code: "unknown_profile"; profileId: string };

export type MutationResult<T> = { ok: true; value: T } | { ok: false; error: MutationError };

export function mutationOk<T>(value: T): MutationResult<T> {
  return { ok: true, value };
}

export function mutationFail<T = never>(error: MutationError): MutationResult<T> {
  return { ok: false, error };
}

/** 去除名称与说明的首尾空白 (正文保持原样)。 */
export function normalizeSystemPromptInput(input: SystemPromptInput): SystemPromptInput {
  return { ...input, name: input.name.trim(), description: input.description.trim() };
}

/**
 * 归一化: 去除名称与说明首尾空白; 工具名按可选目录顺序保存 (FR-IP-020, 须在校验通过后调用)。
 * available 为内置工具与用户/执行记录工具合并后的可选名称; 缺省为内置目录。
 */
export function normalizeFunctionCallingInput(
  input: FunctionCallingInput,
  available: readonly string[] = BUILTIN_TOOL_NAMES,
): FunctionCallingInput {
  return {
    ...input,
    name: input.name.trim(),
    description: input.description.trim(),
    toolNames: orderAvailable(input.toolNames, available),
    confirmBeforeCall: orderAvailable(input.confirmBeforeCall, available),
  };
}

/** 引用某工具名的函数调用配置 id (用于删除与改名保护)。 */
export function functionProfileIdsReferencingTool(
  profiles: readonly FunctionCallingProfile[],
  toolName: string,
): string[] {
  return profiles
    .filter((profile) => profile.toolNames.includes(toolName) || profile.confirmBeforeCall.includes(toolName))
    .map((profile) => profile.id);
}

export function normalizeTurnGuidanceInput(input: TurnGuidanceInput): TurnGuidanceInput {
  return { ...input, name: input.name.trim(), description: input.description.trim() };
}

/** 同类配置内名称不重复 (去首尾空白, 不区分大小写); excludeId 用于更新时排除自身。 */
export function isNameTaken<T extends ProfileBase>(list: readonly T[], name: string, excludeId?: string): boolean {
  const key = name.trim().toLocaleLowerCase();
  return list.some((item) => item.id !== excludeId && item.name.trim().toLocaleLowerCase() === key);
}

/**
 * revision 检查 (CAS): 找不到返回 not_found; 版本不一致返回 revision_conflict; 通过返回 null。
 * 调用方应在通过后才做校验与写入, 保证失败时状态不变。
 */
export function checkRevision<T extends { id: string; revision: number }>(
  list: readonly T[],
  id: string,
  expectedRevision: number,
): MutationError | null {
  const current = list.find((item) => item.id === id);
  if (!current) return { code: "not_found" };
  if (current.revision !== expectedRevision) {
    return { code: "revision_conflict", currentRevision: current.revision };
  }
  return null;
}

export function replaceById<T extends { id: string }>(list: readonly T[], entity: T): T[] {
  return list.map((item) => (item.id === entity.id ? entity : item));
}

/** 生成配置 id。前缀用于在日志和快照中区分模块。 */
export function newProfileId(prefix: string): string {
  const uuid =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${uuid}`;
}
