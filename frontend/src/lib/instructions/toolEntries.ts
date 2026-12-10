// =====================================================================
// 函数调用工具目录的用户部分: 自建工具与执行记录汇总 (FR-IP-022 / FR-IP-023) — 纯函数
// =====================================================================
// - 内置工具 (REGISTERED_TOOLS) 只读, 不可删除、不可改名、不可覆盖。
// - 用户添加的工具与由执行记录汇总出的工具可以新增、修改、删除;
//   被函数调用配置引用时, 删除与改名被拒绝 (store 中判定)。
// - 自动采集执行过程未接入: 汇总的唯一来源是用户导入的执行记录 (JSON 或 JSON Lines), 界面须标注。
// - 工具只保存名称、说明与参数结构文本 (必须是 JSON 对象), 不可执行, 不参与调用。
// - 执行记录导入只更新计数与最近出现时间, 不改变 revision (计数不是用户编辑的内容)。
// =====================================================================

import { BUILTIN_TOOL_NAMES, TOOL_NAME_PATTERN } from "./toolCatalog";

export const TOOL_ENTRY_LIMITS = {
  descriptionMax: 300,
  schemaMax: 8000,
  logMax: 200000,
  entriesMax: 200,
} as const;

export type ToolEntrySource = "observed" | "user";

export const TOOL_ENTRY_SOURCE_LABEL: Record<ToolEntrySource, string> = {
  observed: "执行记录",
  user: "用户添加",
};

export interface FunctionToolEntry {
  id: string;
  name: string;
  description: string;
  source: ToolEntrySource;
  /** 参数结构 (JSON 对象文本)。仅保存, 不执行。 */
  inputSchemaText: string;
  /** 导入的执行记录中出现的次数。 */
  observedCount: number;
  lastObservedAt: string | null;
  /** 乐观并发版本: 用户编辑时 CAS; 导入计数不改变版本号。 */
  revision: number;
  createdAt: string;
  updatedAt: string;
}

export interface ToolEntryInput {
  name: string;
  description: string;
  inputSchemaText: string;
}

export type ToolEntryIssueCode =
  | "name_invalid"
  | "name_builtin"
  | "name_duplicate"
  | "description_too_long"
  | "schema_invalid"
  | "schema_too_long";

export interface ToolEntryIssue {
  code: ToolEntryIssueCode;
  field: string;
}

export const TOOL_ENTRY_ISSUE_MESSAGE: Record<ToolEntryIssueCode, string> = {
  name_invalid: "工具名须以小写字母开头，仅含小写字母、数字与下划线，最长 64 字符",
  name_builtin: "与内置工具同名，内置工具不可覆盖",
  name_duplicate: "同名工具已存在（用户添加或执行记录）",
  description_too_long: `说明不能超过 ${TOOL_ENTRY_LIMITS.descriptionMax} 字`,
  schema_invalid: "参数结构须为合法的 JSON 对象（留空视为 {}）",
  schema_too_long: `参数结构不能超过 ${TOOL_ENTRY_LIMITS.schemaMax} 字符`,
};

/** 参数结构留空时保存为 "{}"。 */
export function normalizeSchemaText(text: string): string {
  const trimmed = text.trim();
  return trimmed === "" ? "{}" : trimmed;
}

function isJsonObjectText(text: string): boolean {
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === "object" && value !== null && !Array.isArray(value);
  } catch {
    return false;
  }
}

/** 校验: taken 为除自身外已占用的工具名 (用户与执行记录工具); 内置名称另行检查。 */
export function validateToolEntry(input: ToolEntryInput, taken: readonly string[]): ToolEntryIssue[] {
  const issues: ToolEntryIssue[] = [];
  const name = input.name.trim();
  if (!TOOL_NAME_PATTERN.test(name)) issues.push({ code: "name_invalid", field: "name" });
  else if (BUILTIN_TOOL_NAMES.includes(name)) issues.push({ code: "name_builtin", field: "name" });
  else if (taken.includes(name)) issues.push({ code: "name_duplicate", field: "name" });
  if (input.description.trim().length > TOOL_ENTRY_LIMITS.descriptionMax) {
    issues.push({ code: "description_too_long", field: "description" });
  }
  const schema = input.inputSchemaText.trim();
  if (schema.length > TOOL_ENTRY_LIMITS.schemaMax) {
    issues.push({ code: "schema_too_long", field: "inputSchemaText" });
  } else if (schema !== "" && !isJsonObjectText(schema)) {
    issues.push({ code: "schema_invalid", field: "inputSchemaText" });
  }
  return issues;
}

export interface ToolCallLogParse {
  format: "json" | "jsonl" | "empty" | "invalid";
  /** 按出现顺序的工具名; 同名多次出现则多次列出。 */
  names: string[];
  errors: string[];
}

const ARGUMENT_KEYS = ["input", "arguments", "parameters", "args"] as const;

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

/**
 * 从任意 JSON 结构中收集工具调用的名称。识别:
 * - Anthropic 内容块 { type: "tool_use", name }
 * - OpenAI 工具调用 { function: { name } }
 * - 通用 { name, input | arguments | parameters | args } 与 { tool: name }
 * 命中的节点不再向下展开 (避免重复计数); 其余节点递归查找 (例如 messages、choices、content)。
 */
function collectToolNames(node: unknown, out: string[]): void {
  if (Array.isArray(node)) {
    for (const item of node) collectToolNames(item, out);
    return;
  }
  const record = asRecord(node);
  if (record === null) return;
  if (record.type === "tool_use" && typeof record.name === "string") {
    out.push(record.name);
    return;
  }
  const fn = asRecord(record.function);
  if (fn !== null && typeof fn.name === "string") {
    out.push(fn.name);
    return;
  }
  if (typeof record.name === "string" && ARGUMENT_KEYS.some((key) => key in record)) {
    out.push(record.name);
    return;
  }
  if (typeof record.tool === "string") {
    out.push(record.tool);
    return;
  }
  for (const value of Object.values(record)) collectToolNames(value, out);
}

/** 解析执行记录: 先按整体 JSON, 失败则按 JSON Lines 逐行解析。 */
export function parseToolCallLog(text: string): ToolCallLogParse {
  const trimmed = text.trim();
  if (trimmed === "") return { format: "empty", names: [], errors: [] };
  if (trimmed.length > TOOL_ENTRY_LIMITS.logMax) {
    return { format: "invalid", names: [], errors: [`执行记录超过 ${TOOL_ENTRY_LIMITS.logMax} 字符`] };
  }
  try {
    const value: unknown = JSON.parse(trimmed);
    const names: string[] = [];
    collectToolNames(value, names);
    return { format: "json", names, errors: [] };
  } catch {
    // 不是整体 JSON, 按 JSON Lines 处理。
  }
  const names: string[] = [];
  const errors: string[] = [];
  let parsedLines = 0;
  trimmed.split(/\r?\n/).forEach((raw, index) => {
    const line = raw.trim();
    if (line === "") return;
    try {
      collectToolNames(JSON.parse(line), names);
      parsedLines += 1;
    } catch {
      errors.push(`第 ${index + 1} 行不是合法 JSON`);
    }
  });
  if (parsedLines === 0) {
    return { format: "invalid", names: [], errors: errors.length > 0 ? errors : ["无法识别为 JSON 或 JSON Lines"] };
  }
  return { format: "jsonl", names, errors };
}

export interface ToolImportSummary {
  format: "json" | "jsonl";
  totalCalls: number;
  createdTools: number;
  updatedTools: number;
  builtinCalls: number;
  invalidNames: string[];
  skippedForCapacity: number;
  errors: string[];
}

export type ToolImportOutcome =
  | { ok: true; summary: ToolImportSummary }
  | { ok: false; reason: "empty" | "invalid"; errors: string[] };

/**
 * 把解析出的工具调用汇总进工具目录 (纯函数, 不修改输入)。
 * - 内置工具只计入 builtinCalls, 不入库;
 * - 已有的用户或执行记录工具累计 observedCount 并更新 lastObservedAt;
 * - 新名称创建执行记录工具 (说明为空, 参数结构为 {});
 * - 不符合工具名格式的名称列入 invalidNames; 超过 entriesMax 的新工具计入 skippedForCapacity。
 */
export function applyToolCallImport(args: {
  tools: readonly FunctionToolEntry[];
  log: ToolCallLogParse;
  nowIso: string;
  newId: () => string;
}): { tools: FunctionToolEntry[]; summary: ToolImportSummary } {
  const { log, nowIso } = args;
  const counts = new Map<string, number>();
  for (const name of log.names) counts.set(name, (counts.get(name) ?? 0) + 1);

  const tools = args.tools.slice();
  const indexByName = new Map<string, number>();
  tools.forEach((tool, index) => indexByName.set(tool.name, index));

  let builtinCalls = 0;
  let createdTools = 0;
  let updatedTools = 0;
  let skippedForCapacity = 0;
  const invalidNames: string[] = [];

  for (const [name, count] of counts) {
    if (BUILTIN_TOOL_NAMES.includes(name)) {
      builtinCalls += count;
      continue;
    }
    if (!TOOL_NAME_PATTERN.test(name)) {
      invalidNames.push(name);
      continue;
    }
    const index = indexByName.get(name);
    if (index !== undefined && tools[index] !== undefined) {
      const existing = tools[index];
      tools[index] = { ...existing, observedCount: existing.observedCount + count, lastObservedAt: nowIso };
      updatedTools += 1;
      continue;
    }
    if (tools.length >= TOOL_ENTRY_LIMITS.entriesMax) {
      skippedForCapacity += 1;
      continue;
    }
    tools.push({
      id: args.newId(),
      name,
      description: "",
      source: "observed",
      inputSchemaText: "{}",
      observedCount: count,
      lastObservedAt: nowIso,
      revision: 1,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
    indexByName.set(name, tools.length - 1);
    createdTools += 1;
  }

  return {
    tools,
    summary: {
      format: log.format === "jsonl" ? "jsonl" : "json",
      totalCalls: log.names.length,
      createdTools,
      updatedTools,
      builtinCalls,
      invalidNames,
      skippedForCapacity,
      errors: log.errors,
    },
  };
}
