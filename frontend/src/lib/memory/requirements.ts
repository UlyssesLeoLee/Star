// =====================================================================
// 要件锚点与要件定义导入 (FR-MU-023 / FR-MU-024) — 纯函数
// =====================================================================
// - 每条功能需求 (FR-XX-000) 与非功能需求 (NFR-XX-00) 是独立的记忆条目; 编号即书签 (锚点)。
// - 种类由编号前缀推导, 不单独存储。锚点必须绑定 IPA 流程 (压缩以流程为基准)。
// - 默认流程按 IPA 目录中要件定义阶段的流程标题查找 (機能要件定義 / 非機能要件定義), 不硬编码流程 id。
// - 导入识别两类形式: 表格行 (首列以编号开头) 与以编号开头的段落 (可带 Markdown 标题或列表标记)。
//   次列为追溯或映射引用 (如 AC-MU-01、FR-MM-001、UT-MU-09) 的表格行, 以及含 → 的段落行, 不是需求定义。
// =====================================================================

import { IPA_SKILL_CATALOG } from "@/lib/ipa-skills/catalog";
import { MEMORY_LIMITS, REQUIREMENT_CODE_PATTERN } from "./types";
import type { MemoryEntryInput, MemoryRequirementKind, MemoryTiming } from "./types";

export function normalizeRequirementCode(raw: string): string {
  return raw.trim().toUpperCase();
}

export function isValidRequirementCode(code: string): boolean {
  return REQUIREMENT_CODE_PATTERN.test(normalizeRequirementCode(code));
}

/** 编号前缀推导种类: FR- 为功能需求, NFR- 为非功能需求。 */
export function requirementKindOf(code: string): MemoryRequirementKind {
  return normalizeRequirementCode(code).startsWith("NFR-") ? "non_functional" : "functional";
}

/** 要件定义阶段中对应种类的流程 id (按流程标题查找); 目录中找不到时返回 null。 */
export function requirementSkillIdFor(kind: MemoryRequirementKind): string | null {
  const title = kind === "non_functional" ? "非機能要件定義" : "機能要件定義";
  const skill = IPA_SKILL_CATALOG.find((item) => item.phaseJa === "要件定義" && item.titleJa === title);
  return skill ? skill.id : null;
}

export interface ParsedRequirement {
  code: string;
  kind: MemoryRequirementKind;
  title: string;
  body: string;
  /** 正文超过 contentMax 字时被截断。 */
  truncated: boolean;
  /** 在原文中的行号 (从 1 起)。 */
  line: number;
}

export interface SkippedRequirement {
  code: string;
  line: number;
  reason: "duplicate_in_text" | "over_limit";
}

export interface RequirementParseResult {
  items: ParsedRequirement[];
  skipped: SkippedRequirement[];
}

// 段落形式: 行首的编号, 可带 Markdown 标题或列表标记。
const LINE_CODE = /^(?:#{1,6}\s+|[-*+]\s+|\d+[.)]\s+)?((?:FR|NFR)-[A-Z]{2,4}-\d{2,4})(?=$|[\s:：|｜—–.、-])(.*)$/;
// 表格首列: 编号, 可带标题 (如 "NFR-MU-01 有界性")。
const CELL_CODE = /^((?:FR|NFR)-[A-Z]{2,4}-\d{2,4})(?:\s+(.*))?$/;
// 次列是追溯或映射引用 (如 AC-MU-01、FR-MM-001、UT-MU-09) 时, 该行不是需求定义。
const REFERENCE_CELL = /^[A-Z0-9]{1,4}-[A-Z]{2,4}-\d/;
const ARROW = /→|->/;
const TITLE_SEPARATOR = /^[:：|｜—–.、-]\s*/;

function stripEmphasis(text: string): string {
  return text.replace(/\*\*/g, "").trim();
}

/** 没有显式标题时, 取正文第一句 (以句号或换行为界)。 */
function titleFromBody(body: string, code: string): string {
  const first = (body.split(/[。．\n]/)[0] ?? "").trim();
  return first.length > 0 ? first : code;
}

/**
 * 从要件定义文本中拆出逐条需求 (FR-MU-024)。
 * 不修改输入; 重复编号保留第一次出现并报告; 超过 requirementImportMax 条的报告为 over_limit。
 */
export function parseRequirementDefinition(text: string): RequirementParseResult {
  const items: ParsedRequirement[] = [];
  const skipped: SkippedRequirement[] = [];
  const seen = new Set<string>();

  const accept = (code: string, titleText: string, bodyText: string, line: number): void => {
    if (seen.has(code)) {
      skipped.push({ code, line, reason: "duplicate_in_text" });
      return;
    }
    if (items.length >= MEMORY_LIMITS.requirementImportMax) {
      skipped.push({ code, line, reason: "over_limit" });
      return;
    }
    seen.add(code);
    const cleaned = stripEmphasis(bodyText);
    const truncated = cleaned.length > MEMORY_LIMITS.contentMax;
    const body = truncated ? cleaned.slice(0, MEMORY_LIMITS.contentMax) : cleaned;
    const explicitTitle = titleText.trim();
    const title = (explicitTitle !== "" ? explicitTitle : titleFromBody(body, code)).slice(0, MEMORY_LIMITS.titleMax);
    items.push({
      code,
      kind: requirementKindOf(code),
      title,
      body: body !== "" ? body : title,
      truncated,
      line,
    });
  };

  let open: { code: string; title: string; lines: string[]; line: number } | null = null;
  const closeOpen = (): void => {
    if (open === null) return;
    const block = open;
    open = null;
    accept(block.code, block.title, block.lines.join("\n").trim(), block.line);
  };

  text.split(/\r?\n/).forEach((raw, index) => {
    const lineNo = index + 1;
    const line = raw.trim();
    if (line === "") {
      if (open !== null) open.lines.push("");
      return;
    }
    if (line.startsWith("|")) {
      closeOpen();
      const cells = line.split("|").map((cell) => stripEmphasis(cell));
      if (cells[0] === "") cells.shift();
      if (cells[cells.length - 1] === "") cells.pop();
      const head = CELL_CODE.exec(cells[0] ?? "");
      if (head === null) return;
      const second = cells[1] ?? "";
      if (REFERENCE_CELL.test(second)) return;
      accept(head[1], head[2] ?? "", second, lineNo);
      return;
    }
    const lead = LINE_CODE.exec(line);
    if (lead !== null) {
      closeOpen();
      const rest = (lead[2] ?? "").trim().replace(TITLE_SEPARATOR, "").trim();
      if (ARROW.test(rest)) return;
      open = { code: lead[1], title: rest, lines: [], line: lineNo };
      return;
    }
    if (/^#{1,6}\s/.test(line)) {
      closeOpen();
      return;
    }
    if (open !== null) open.lines.push(line);
  });
  closeOpen();
  return { items, skipped };
}

export interface RequirementImportDefaults {
  calendarDate: string;
  scopeRef: string;
  timing: MemoryTiming;
}

/**
 * 解析结果转为待保存的锚点条目: 项目作用域、知识引用类型、生效状态、重要度 5,
 * 绑定对应种类的要件定义流程。
 */
export function requirementToEntryInput(item: ParsedRequirement, defaults: RequirementImportDefaults): MemoryEntryInput {
  return {
    title: item.title,
    content: item.body,
    scope: "project",
    scopeRef: defaults.scopeRef,
    kind: "knowledge_reference",
    state: "active",
    pinned: false,
    importance: 5,
    calendarDate: defaults.calendarDate,
    expiresOn: null,
    ipaSkillId: requirementSkillIdFor(item.kind),
    timing: defaults.timing,
    requirementCode: item.code,
  };
}
