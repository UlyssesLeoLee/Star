// =====================================================================
// 要件锚点、IPA 流程分组压缩与要件定义导入 (FR-MU-022 / FR-MU-023 / FR-MU-024)
// UT-MU-11 压缩口径与层级顺序; UT-MU-12 锚点校验、唯一与不可改;
// UT-MU-13 压缩保留锚点编号与标题; UT-MU-14 要件定义解析与导入
// =====================================================================

import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { IPA_SKILL_CATALOG } from "@/lib/ipa-skills/catalog";
import { compressionTierOf, planCompression, summarizeEntry } from "./compression";
import {
  isValidRequirementCode,
  parseRequirementDefinition,
  requirementKindOf,
  requirementSkillIdFor,
  requirementToEntryInput,
} from "./requirements";
import { useMemoryStore } from "./store";
import { validateMemoryEntry } from "./validation";
import { GLOBAL_MEMORY_CONTEXT, MEMORY_LIMITS, MEMORY_SUMMARY_MARK } from "./types";
import type { MemoryContext, MemoryEntry, MemoryEntryInput } from "./types";

// vitest 从 frontend 目录运行 (npm --prefix frontend), 故相对 cwd 定位仓库根的 docs 目录。
const SRS_PATH = `${process.cwd()}/../docs/requirements/SRS-MEMORY-MODULE-001.md`;

const FUNCTIONAL_SKILL = requirementSkillIdFor("functional");
const OTHER_SKILL = IPA_SKILL_CATALOG.find((skill) => skill.id !== FUNCTIONAL_SKILL)?.id ?? "";
const PROCESS: MemoryContext = { kind: "process", ipaSkillId: FUNCTIONAL_SKILL ?? "", timing: "main" };

function policyOf(percent: number, summaryChars = 20) {
  return { contextWindowTokens: 1000, compressionCapPercent: percent, summaryChars };
}

function entry(overrides: Partial<MemoryEntry> = {}): MemoryEntry {
  return {
    id: "e",
    title: "标题",
    content: "x".repeat(200),
    scope: "user_global",
    scopeRef: "",
    kind: "user",
    state: "active",
    pinned: false,
    importance: 3,
    calendarDate: "2026-12-10",
    expiresOn: null,
    ipaSkillId: null,
    timing: null,
    requirementCode: null,
    compressed: false,
    history: [],
    revision: 1,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...overrides,
  };
}

function inputOf(overrides: Partial<MemoryEntryInput> = {}): MemoryEntryInput {
  return {
    title: "FR 条目",
    content: "正文内容",
    scope: "project",
    scopeRef: "",
    kind: "knowledge_reference",
    state: "active",
    pinned: false,
    importance: 5,
    calendarDate: "2026-12-10",
    expiresOn: null,
    ipaSkillId: FUNCTIONAL_SKILL,
    timing: "main",
    requirementCode: null,
    ...overrides,
  };
}

function mustCreate(input: MemoryEntryInput): MemoryEntry {
  const result = useMemoryStore.getState().createEntry(input);
  if (!result.ok) throw new Error(`create failed: ${JSON.stringify(result.error)}`);
  return result.value;
}

beforeEach(() => {
  window.localStorage.clear();
  useMemoryStore.setState({
    entries: [],
    policy: { contextWindowTokens: 128000, compressionCapPercent: 70, summaryChars: 120, revision: 1, updatedAt: "" },
    persistenceError: null,
  });
});

describe("UT-MU-11 压缩以 IPA 流程为口径 (FR-MU-022)", () => {
  it("要件定义流程可解析到目录中的流程", () => {
    expect(FUNCTIONAL_SKILL).toBeTruthy();
    expect(requirementSkillIdFor("non_functional")).toBeTruthy();
  });

  it("口径内生效集合只含本流程与时间点的条目, 以及未绑定的全局条目", () => {
    const entries = [
      entry({ id: "in", ipaSkillId: FUNCTIONAL_SKILL, timing: "main" }),
      entry({ id: "other-skill", ipaSkillId: OTHER_SKILL, timing: "main" }),
      entry({ id: "other-timing", ipaSkillId: FUNCTIONAL_SKILL, timing: "pre" }),
      entry({ id: "global", ipaSkillId: null }),
    ];
    const plan = planCompression(entries, policyOf(1), PROCESS);
    expect(plan.footprintBefore).toBe(100);
    expect(plan.actions.map((action) => action.entryId)).toEqual(["in", "global"]);
  });

  it("层级顺序: 本流程普通条目 → 全局普通条目 → 要件锚点正文", () => {
    const entries = [
      entry({
        id: "anchor",
        title: "功能锚点",
        requirementCode: "FR-IP-010",
        ipaSkillId: FUNCTIONAL_SKILL,
        timing: "main",
        importance: 1,
        updatedAt: "2026-12-01T00:00:00.000Z",
      }),
      entry({ id: "global", ipaSkillId: null, importance: 1, updatedAt: "2026-12-01T00:00:00.000Z" }),
      entry({
        id: "process",
        ipaSkillId: FUNCTIONAL_SKILL,
        timing: "main",
        importance: 5,
        updatedAt: "2026-12-05T00:00:00.000Z",
      }),
    ];
    const plan = planCompression(entries, policyOf(10), PROCESS);
    expect(plan.actions.map((action) => action.entryId)).toEqual(["process", "global"]);
    expect(plan.actions.map((action) => action.tier)).toEqual(["process_non_anchor", "global_non_anchor"]);
    expect(plan.status).toBe("compressed");
  });

  it("要件锚点正文最后压缩, 且其摘要以编号与标题开头", () => {
    const entries = [
      entry({
        id: "anchor",
        title: "功能锚点",
        requirementCode: "FR-IP-010",
        ipaSkillId: FUNCTIONAL_SKILL,
        timing: "main",
        importance: 1,
        updatedAt: "2026-12-01T00:00:00.000Z",
      }),
      entry({ id: "global", ipaSkillId: null, importance: 1, updatedAt: "2026-12-01T00:00:00.000Z" }),
      entry({
        id: "process",
        ipaSkillId: FUNCTIONAL_SKILL,
        timing: "main",
        importance: 5,
        updatedAt: "2026-12-05T00:00:00.000Z",
      }),
    ];
    const plan = planCompression(entries, policyOf(4), PROCESS);
    expect(plan.actions.map((action) => action.entryId)).toEqual(["process", "global", "anchor"]);
    const anchorAction = plan.actions[2];
    expect(anchorAction.tier).toBe("anchor");
    expect(anchorAction.requirementCode).toBe("FR-IP-010");
    expect(anchorAction.summary.startsWith("FR-IP-010 功能锚点｜")).toBe(true);
    expect(plan.status).toBe("compressed");
  });

  it("全局口径只统计未绑定流程的生效条目", () => {
    const entries = [
      entry({ id: "g", ipaSkillId: null }),
      entry({ id: "p", ipaSkillId: FUNCTIONAL_SKILL, timing: "main" }),
      entry({ id: "draft", ipaSkillId: null, state: "draft" }),
    ];
    const plan = planCompression(entries, policyOf(10), GLOBAL_MEMORY_CONTEXT);
    expect(plan.footprintBefore).toBe(50);
    expect(plan.status).toBe("within_cap");
  });

  it("层级判定: 要件锚点优先于绑定状态", () => {
    expect(compressionTierOf({ requirementCode: "FR-IP-010", ipaSkillId: FUNCTIONAL_SKILL })).toBe("anchor");
    expect(compressionTierOf({ requirementCode: null, ipaSkillId: null })).toBe("global_non_anchor");
    expect(compressionTierOf({ requirementCode: null, ipaSkillId: FUNCTIONAL_SKILL })).toBe("process_non_anchor");
  });
});

describe("UT-MU-12 要件锚点校验、唯一与不可改 (FR-MU-023)", () => {
  it("编号格式不区分大小写; 种类由前缀推导", () => {
    expect(isValidRequirementCode("fr-ip-010")).toBe(true);
    expect(isValidRequirementCode("NFR-MU-01")).toBe(true);
    expect(isValidRequirementCode("FR-010")).toBe(false);
    expect(isValidRequirementCode("AC-MU-01")).toBe(false);
    expect(requirementKindOf("NFR-MU-01")).toBe("non_functional");
    expect(requirementKindOf("fr-ip-010")).toBe("functional");
  });

  it("锚点必须绑定 IPA 流程; 编号非法时给出对应问题", () => {
    expect(
      validateMemoryEntry(inputOf({ requirementCode: "FR-IP-010", ipaSkillId: null, timing: null })).map((issue) => issue.code),
    ).toEqual(["requirement_requires_ipa"]);
    expect(validateMemoryEntry(inputOf({ requirementCode: "FR-010" })).map((issue) => issue.code)).toEqual([
      "requirement_code_invalid",
    ]);
    expect(validateMemoryEntry(inputOf({ requirementCode: "fr-ip-010" }))).toEqual([]);
    expect(validateMemoryEntry(inputOf({ requirementCode: "  " }))).toEqual([]);
  });

  it("同一作用域与作用域标识内编号唯一 (含归档条目); 不同作用域标识允许重复", () => {
    mustCreate(inputOf({ requirementCode: "FR-IP-010" }));
    const duplicate = useMemoryStore.getState().createEntry(inputOf({ requirementCode: "fr-ip-010", title: "另一条" }));
    expect(duplicate).toEqual({
      ok: false,
      error: { code: "validation", issues: [{ code: "requirement_code_duplicate", field: "requirementCode" }] },
    });
    expect(useMemoryStore.getState().createEntry(inputOf({ requirementCode: "FR-IP-010", scopeRef: "另一项目" })).ok).toBe(
      true,
    );
  });

  it("归档条目仍占用编号", () => {
    mustCreate(inputOf({ requirementCode: "NFR-MU-01", state: "archived" }));
    const attempt = useMemoryStore.getState().createEntry(inputOf({ requirementCode: "NFR-MU-01", state: "draft" }));
    expect(attempt.ok).toBe(false);
  });

  it("保存后编号不可改为其他值或清空; 标题可改", () => {
    const created = mustCreate(inputOf({ requirementCode: "FR-IP-011" }));
    const renamed = useMemoryStore.getState().updateEntry(created.id, 1, inputOf({ requirementCode: "FR-IP-012" }));
    expect(renamed).toEqual({
      ok: false,
      error: { code: "validation", issues: [{ code: "requirement_code_immutable", field: "requirementCode" }] },
    });
    const cleared = useMemoryStore.getState().updateEntry(created.id, 1, inputOf({ requirementCode: null }));
    expect(cleared.ok).toBe(false);
    const retitled = useMemoryStore
      .getState()
      .updateEntry(created.id, 1, inputOf({ requirementCode: "FR-IP-011", title: "新标题" }));
    expect(retitled.ok).toBe(true);
    expect(useMemoryStore.getState().entries[0]).toMatchObject({ requirementCode: "FR-IP-011", title: "新标题" });
  });

  it("普通条目可在保存后升级为锚点 (空编号 → 编号)", () => {
    const created = mustCreate(inputOf({ requirementCode: null }));
    const upgraded = useMemoryStore.getState().updateEntry(created.id, 1, inputOf({ requirementCode: "FR-IP-013" }));
    expect(upgraded.ok).toBe(true);
  });
});

describe("UT-MU-13 压缩保留锚点编号与标题 (FR-MU-023)", () => {
  it("摘要以编号与标题开头, 正文被截断并标注", () => {
    const summary = summarizeEntry({ title: "功能锚点", content: "y".repeat(300), requirementCode: "FR-IP-010" }, 20);
    expect(summary.startsWith("FR-IP-010 功能锚点｜")).toBe(true);
    expect(summary.endsWith(MEMORY_SUMMARY_MARK)).toBe(true);
  });

  it("store 压缩后锚点的编号、标题与绑定不变; 旧正文进入修订历史", () => {
    useMemoryStore.setState({
      policy: { contextWindowTokens: 1000, compressionCapPercent: 1, summaryChars: 20, revision: 1, updatedAt: "" },
    });
    const created = mustCreate(inputOf({ requirementCode: "FR-IP-020", title: "锚点标题", content: "z".repeat(300) }));
    const plan = useMemoryStore.getState().runCompression(PROCESS);
    expect(plan.actions).toHaveLength(1);
    const after = useMemoryStore.getState().entries.find((item) => item.id === created.id);
    expect(after).toMatchObject({
      requirementCode: "FR-IP-020",
      title: "锚点标题",
      ipaSkillId: FUNCTIONAL_SKILL,
      timing: "main",
      compressed: true,
      revision: 2,
    });
    expect(after?.content.startsWith("FR-IP-020 锚点标题｜")).toBe(true);
    expect(after?.history.at(-1)?.content).toBe("z".repeat(300));
  });

  it("摘要不短于原文的锚点不被压缩 (不增长)", () => {
    const plan = planCompression(
      [
        entry({
          id: "a1",
          requirementCode: "FR-IP-021",
          title: "标题甲",
          content: "x".repeat(30),
          ipaSkillId: FUNCTIONAL_SKILL,
          timing: "main",
        }),
        entry({
          id: "a2",
          requirementCode: "FR-IP-022",
          title: "标题乙",
          content: "y".repeat(30),
          ipaSkillId: FUNCTIONAL_SKILL,
          timing: "main",
        }),
      ],
      policyOf(1),
      PROCESS,
    );
    expect(plan.actions).toEqual([]);
    expect(plan.status).toBe("cap_unreachable");
    expect(plan.footprintAfter).toBe(16);
  });
});

describe("UT-MU-14 要件定义解析与导入 (FR-MU-024)", () => {
  it("SRS-MEMORY-MODULE-001 原文: 解析全部 FR/NFR 定义, 忽略 BR/C/G/AC/UT 等引用行", () => {
    const result = parseRequirementDefinition(readFileSync(SRS_PATH, "utf8"));
    expect(result.items.map((item) => item.code)).toEqual([
      "FR-MU-001",
      "FR-MU-010",
      "FR-MU-011",
      "FR-MU-020",
      "FR-MU-021",
      "FR-MU-022",
      "FR-MU-023",
      "FR-MU-024",
      "FR-MU-030",
      "FR-MU-040",
      "FR-MU-041",
      "FR-MU-042",
      "FR-MU-050",
      "FR-MU-051",
      "NFR-MU-01",
      "NFR-MU-02",
      "NFR-MU-03",
      "NFR-MU-04",
    ]);
    expect(result.skipped).toEqual([]);
    expect(result.items.find((item) => item.code === "NFR-MU-01")).toMatchObject({
      kind: "non_functional",
      title: "有界性",
    });
    expect(result.items.find((item) => item.code === "FR-MU-010")?.title).toBe("记忆条目字段");
    expect(result.items.every((item) => item.title.length > 0 && item.body.length > 0)).toBe(true);
  });

  it("段落与表格混排: 标题、列表、追溯行、重复编号与箭头行的处理", () => {
    const text = [
      "# 要件定义",
      "### FR-IP-010 指令配置",
      "系统提示词可按任务类型绑定。",
      "第二段说明。",
      "",
      "- NFR-IP-01：刷新后保持。",
      "| FR-IP-011 | 函数调用只能选择已注册工具。 | P0 |",
      "| FR-IP-012 | AC-IP-03 | UT-IP-01 | E2E-IP-02 |",
      "FR-IP-010 重复定义的编号",
      "FR-IP-013 调度链路 → UT-IP-08",
    ].join("\n");
    const result = parseRequirementDefinition(text);
    expect(result.items.map((item) => item.code)).toEqual(["FR-IP-010", "NFR-IP-01", "FR-IP-011"]);
    expect(result.items[0]).toMatchObject({
      title: "指令配置",
      body: "系统提示词可按任务类型绑定。\n第二段说明。",
      truncated: false,
      line: 2,
    });
    expect(result.items[1]).toMatchObject({ title: "刷新后保持。", body: "刷新后保持。" });
    expect(result.items[2]).toMatchObject({ title: "函数调用只能选择已注册工具", line: 7 });
    expect(result.skipped).toEqual([{ code: "FR-IP-010", line: 9, reason: "duplicate_in_text" }]);
  });

  it("正文超过 4000 字截断并标注; 超过上限的条目被跳过并报告", () => {
    const longBody = "字".repeat(MEMORY_LIMITS.contentMax + 50);
    const long = parseRequirementDefinition(`| FR-TR-001 | ${longBody} | P0 |`);
    expect(long.items[0].truncated).toBe(true);
    expect(long.items[0].body.length).toBe(MEMORY_LIMITS.contentMax);

    const rows = Array.from(
      { length: MEMORY_LIMITS.requirementImportMax + 1 },
      (_, index) => `| FR-LM-${String(index + 1).padStart(3, "0")} | 说明 | P0 |`,
    );
    const many = parseRequirementDefinition(rows.join("\n"));
    expect(many.items).toHaveLength(MEMORY_LIMITS.requirementImportMax);
    expect(many.skipped).toEqual([{ code: "FR-LM-101", line: 101, reason: "over_limit" }]);
  });

  it("导入条目绑定对应种类的要件定义流程, 且通过校验", () => {
    const [first] = parseRequirementDefinition("| NFR-MU-09 可用性 | 说明文字 |").items;
    const input = requirementToEntryInput(first, { calendarDate: "2026-12-10", scopeRef: "", timing: "main" });
    expect(input).toMatchObject({
      requirementCode: "NFR-MU-09",
      ipaSkillId: requirementSkillIdFor("non_functional"),
      timing: "main",
      state: "active",
      scope: "project",
      title: "可用性",
    });
    expect(validateMemoryEntry(input)).toEqual([]);
  });
});
