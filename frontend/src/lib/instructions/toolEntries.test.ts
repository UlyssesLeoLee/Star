// =====================================================================
// 函数调用工具目录的用户部分 (FR-IP-022 / FR-IP-023)
// 覆盖: 工具校验、执行记录解析与汇总、可选目录合并、存储 CRUD / CAS / 引用保护 / 导入
// =====================================================================

import { beforeEach, describe, expect, it } from "vitest";
import { BUILTIN_TOOL_NAMES, availableToolNames, orderAvailable } from "./toolCatalog";
import {
  applyToolCallImport,
  normalizeSchemaText,
  parseToolCallLog,
  TOOL_ENTRY_LIMITS,
  validateToolEntry,
} from "./toolEntries";
import type { FunctionToolEntry, ToolEntryInput } from "./toolEntries";
import { useInstructionStore } from "./store";
import type { FunctionCallingInput } from "./types";

const NOW = "2026-02-01T00:00:00.000Z";

function makeTool(overrides: Partial<FunctionToolEntry> = {}): FunctionToolEntry {
  return {
    id: "ft_1",
    name: "lookup_doc",
    description: "查文档",
    source: "user",
    inputSchemaText: "{}",
    observedCount: 2,
    lastObservedAt: null,
    revision: 1,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function entryInput(overrides: Partial<ToolEntryInput> = {}): ToolEntryInput {
  return { name: "lookup_doc", description: "查文档", inputSchemaText: '{"type":"object"}', ...overrides };
}

function fcInput(overrides: Partial<FunctionCallingInput> = {}): FunctionCallingInput {
  return {
    name: "研究工具组",
    description: "",
    enabled: true,
    defaultForKinds: [],
    toolNames: [],
    confirmBeforeCall: [],
    toolChoice: "auto",
    parallelToolCalls: false,
    maxCallsPerTurn: 3,
    ...overrides,
  };
}

function sequentialIds(): () => string {
  let n = 0;
  return () => {
    n += 1;
    return `ft_new_${n}`;
  };
}

describe("validateToolEntry", () => {
  it("接受合法的用户工具; 参数结构留空保存为 {}", () => {
    expect(validateToolEntry(entryInput(), [])).toEqual([]);
    expect(validateToolEntry(entryInput({ inputSchemaText: "   " }), [])).toEqual([]);
    expect(normalizeSchemaText("   ")).toBe("{}");
    expect(normalizeSchemaText(' {"a":1} ')).toBe('{"a":1}');
  });

  it("名称格式、与内置工具同名、与已有工具重名分别报错", () => {
    const codes = (name: string, taken: string[] = []) =>
      validateToolEntry(entryInput({ name }), taken).map((issue) => issue.code);
    expect(codes("Lookup")).toEqual(["name_invalid"]);
    expect(codes("9lives")).toEqual(["name_invalid"]);
    expect(codes("")).toEqual(["name_invalid"]);
    expect(codes("get_issue")).toEqual(["name_builtin"]);
    expect(codes("lookup_doc", ["lookup_doc"])).toEqual(["name_duplicate"]);
  });

  it("说明长度与参数结构的类型、长度", () => {
    const codes = (patch: Partial<ToolEntryInput>) => validateToolEntry(entryInput(patch), []).map((issue) => issue.code);
    expect(codes({ description: "x".repeat(TOOL_ENTRY_LIMITS.descriptionMax + 1) })).toEqual(["description_too_long"]);
    expect(codes({ inputSchemaText: "[1,2]" })).toEqual(["schema_invalid"]);
    expect(codes({ inputSchemaText: "not json" })).toEqual(["schema_invalid"]);
    expect(codes({ inputSchemaText: JSON.stringify({ a: "x".repeat(TOOL_ENTRY_LIMITS.schemaMax) }) })).toEqual([
      "schema_too_long",
    ]);
  });
});

describe("parseToolCallLog", () => {
  it("空白输入为 empty", () => {
    expect(parseToolCallLog("   \n ").format).toBe("empty");
  });

  it("识别 Anthropic 工具调用块与 OpenAI tool_calls", () => {
    const anthropic = JSON.stringify([
      { type: "text", text: "hi" },
      { type: "tool_use", id: "1", name: "fresh_a", input: {} },
      { type: "tool_use", id: "2", name: "fresh_b", input: {} },
    ]);
    expect(parseToolCallLog(anthropic)).toEqual({ format: "json", names: ["fresh_a", "fresh_b"], errors: [] });

    const openai = JSON.stringify({
      choices: [
        { message: { tool_calls: [{ id: "a", type: "function", function: { name: "fresh_c", arguments: "{}" } }] } },
      ],
    });
    expect(parseToolCallLog(openai).names).toEqual(["fresh_c"]);
  });

  it("JSON Lines 逐行解析, 坏行报告行号", () => {
    const text = [
      '{"name":"fresh_a","arguments":{}}',
      '{"type":"tool_use","name":"fresh_b","input":{}}',
      "not json",
    ].join("\n");
    const parsed = parseToolCallLog(text);
    expect(parsed.format).toBe("jsonl");
    expect(parsed.names).toEqual(["fresh_a", "fresh_b"]);
    expect(parsed.errors).toEqual(["第 3 行不是合法 JSON"]);
  });

  it("无法识别的内容为 invalid, 超长输入同样拒绝", () => {
    expect(parseToolCallLog("hello world").format).toBe("invalid");
    expect(parseToolCallLog("x".repeat(TOOL_ENTRY_LIMITS.logMax + 1)).format).toBe("invalid");
  });
});

describe("applyToolCallImport", () => {
  it("汇总执行记录: 累计已有工具, 新增观察工具, 计入内置调用, 忽略非法名称; 不修改输入", () => {
    const existing = [makeTool({ name: "lookup_doc", observedCount: 2 })];
    const snapshot = JSON.stringify(existing);
    const log = parseToolCallLog(
      JSON.stringify([
        { type: "tool_use", name: "lookup_doc", input: {} },
        { type: "tool_use", name: "lookup_doc", input: {} },
        { type: "tool_use", name: "fresh_tool", input: {} },
        { type: "tool_use", name: "get_issue", input: {} },
        { type: "tool_use", name: "BadName", input: {} },
      ]),
    );
    const applied = applyToolCallImport({ tools: existing, log, nowIso: NOW, newId: sequentialIds() });

    expect(JSON.stringify(existing)).toBe(snapshot);
    expect(applied.summary).toMatchObject({
      format: "json",
      totalCalls: 5,
      createdTools: 1,
      updatedTools: 1,
      builtinCalls: 1,
      invalidNames: ["BadName"],
      skippedForCapacity: 0,
    });
    expect(applied.tools.find((tool) => tool.name === "lookup_doc")).toMatchObject({
      observedCount: 4,
      lastObservedAt: NOW,
      revision: 1,
    });
    expect(applied.tools.find((tool) => tool.name === "fresh_tool")).toMatchObject({
      id: "ft_new_1",
      source: "observed",
      observedCount: 1,
      description: "",
      inputSchemaText: "{}",
      revision: 1,
    });
  });

  it("达到工具上限后新工具被跳过并计数", () => {
    const full = Array.from({ length: TOOL_ENTRY_LIMITS.entriesMax }, (_, index) =>
      makeTool({ id: `ft_${index}`, name: `t_${index}` }),
    );
    const log = parseToolCallLog(JSON.stringify([{ type: "tool_use", name: "overflow_tool", input: {} }]));
    const applied = applyToolCallImport({ tools: full, log, nowIso: NOW, newId: sequentialIds() });
    expect(applied.summary.skippedForCapacity).toBe(1);
    expect(applied.tools).toHaveLength(TOOL_ENTRY_LIMITS.entriesMax);
  });
});

describe("可选工具目录的合并", () => {
  it("内置工具在前, 用户工具按传入顺序追加并去重, 与内置同名者忽略", () => {
    expect(availableToolNames()).toEqual([...BUILTIN_TOOL_NAMES]);
    expect(availableToolNames(["zeta_tool", "get_issue", "alpha_tool", "zeta_tool"])).toEqual([
      ...BUILTIN_TOOL_NAMES,
      "zeta_tool",
      "alpha_tool",
    ]);
  });

  it("orderAvailable 按可选顺序排列并去掉不可选名称", () => {
    const available = availableToolNames(["zeta_tool"]);
    expect(orderAvailable(["zeta_tool", "nope", "get_issue"], available)).toEqual(["get_issue", "zeta_tool"]);
  });
});

describe("工具目录存储", () => {
  beforeEach(() => {
    localStorage.clear();
    useInstructionStore.setState({
      systemPrompts: [],
      functionCallingProfiles: [],
      turnGuidanceProfiles: [],
      functionTools: [],
      bindings: {},
      persistenceError: null,
    });
  });

  it("新建用户工具: 版本 1, 来源 user, 名称去除首尾空白", () => {
    const result = useInstructionStore.getState().createFunctionTool(entryInput({ name: "  lookup_doc  " }));
    expect(result.ok).toBe(true);
    const tools = useInstructionStore.getState().functionTools;
    expect(tools).toHaveLength(1);
    expect(tools[0]).toMatchObject({ name: "lookup_doc", source: "user", revision: 1, observedCount: 0 });
  });

  it("重名与内置同名的新建被拒绝, 状态不变", () => {
    const store = useInstructionStore.getState();
    store.createFunctionTool(entryInput());
    expect(store.createFunctionTool(entryInput())).toEqual({
      ok: false,
      error: { code: "tool_validation", issues: [{ code: "name_duplicate", field: "name" }] },
    });
    expect(store.createFunctionTool(entryInput({ name: "get_issue" }))).toEqual({
      ok: false,
      error: { code: "tool_validation", issues: [{ code: "name_builtin", field: "name" }] },
    });
    expect(useInstructionStore.getState().functionTools).toHaveLength(1);
  });

  it("更新用户工具使用 CAS: 过期版本返回 revision_conflict 且状态不变", () => {
    const created = useInstructionStore.getState().createFunctionTool(entryInput());
    if (!created.ok) throw new Error("准备数据失败");
    const id = created.value.id;
    expect(useInstructionStore.getState().updateFunctionTool(id, 1, entryInput({ description: "第二版" })).ok).toBe(true);
    expect(useInstructionStore.getState().updateFunctionTool(id, 1, entryInput({ description: "过期" }))).toEqual({
      ok: false,
      error: { code: "revision_conflict", currentRevision: 2 },
    });
    expect(useInstructionStore.getState().functionTools[0]).toMatchObject({ description: "第二版", revision: 2 });
  });

  it("被函数调用配置引用的工具不可改名、不可删除; 解除引用后可删除", () => {
    const store = useInstructionStore.getState();
    const tool = store.createFunctionTool(entryInput());
    if (!tool.ok) throw new Error("准备数据失败");
    const profile = store.createFunctionCalling(fcInput({ toolNames: ["lookup_doc"] }));
    if (!profile.ok) throw new Error("准备数据失败");

    expect(
      useInstructionStore.getState().updateFunctionTool(tool.value.id, 1, entryInput({ name: "renamed_doc" })),
    ).toEqual({ ok: false, error: { code: "tool_in_use", profileIds: [profile.value.id] } });
    expect(useInstructionStore.getState().removeFunctionTool(tool.value.id, 1)).toEqual({
      ok: false,
      error: { code: "tool_in_use", profileIds: [profile.value.id] },
    });
    expect(useInstructionStore.getState().removeFunctionCalling(profile.value.id, 1).ok).toBe(true);
    expect(useInstructionStore.getState().removeFunctionTool(tool.value.id, 1).ok).toBe(true);
    expect(useInstructionStore.getState().functionTools).toEqual([]);
  });

  it("函数调用配置可选用户工具; 未知名称仍被拒绝", () => {
    const store = useInstructionStore.getState();
    store.createFunctionTool(entryInput());
    expect(store.createFunctionCalling(fcInput({ toolNames: ["lookup_doc"] })).ok).toBe(true);
    expect(store.createFunctionCalling(fcInput({ name: "另一组", toolNames: ["unknown_tool"] }))).toEqual({
      ok: false,
      error: { code: "validation", issues: [{ code: "tool_unknown", field: "toolNames[0]" }] },
    });
  });

  it("导入执行记录: 更新计数, 不改变版本; 空输入与无法识别的输入被拒绝", () => {
    const store = useInstructionStore.getState();
    const tool = store.createFunctionTool(entryInput());
    if (!tool.ok) throw new Error("准备数据失败");
    expect(store.importToolCallLog("   ")).toEqual({ ok: false, reason: "empty", errors: [] });
    expect(store.importToolCallLog("hello").ok).toBe(false);

    const outcome = useInstructionStore.getState().importToolCallLog(
      JSON.stringify([
        { type: "tool_use", name: "lookup_doc", input: {} },
        { type: "tool_use", name: "fresh_tool", input: {} },
      ]),
    );
    expect(outcome).toMatchObject({ ok: true, summary: { createdTools: 1, updatedTools: 1 } });
    const tools = useInstructionStore.getState().functionTools;
    expect(tools.find((item) => item.name === "lookup_doc")).toMatchObject({ observedCount: 1, revision: 1 });
    expect(tools.find((item) => item.name === "fresh_tool")).toMatchObject({ source: "observed", observedCount: 1 });
  });
});
