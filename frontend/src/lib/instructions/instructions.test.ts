// 指令配置单元测试 — 覆盖 SRS-INSTRUCTION-PROFILE-001 §8 的 UT-IP-01 .. UT-IP-12 (UT-IP-13 见 registry.test.ts)
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fingerprintOf, stableStringify } from "./fingerprint";
import { planTurnGuidance, isRuleTriggered } from "./guidance";
import { INSTRUCTION_STORAGE_KEY, useInstructionStore } from "./store";
import { resolveBinding, resolveModule } from "./resolve";
import { buildInstructionSnapshot, EXECUTION_NOT_CONNECTED_REASON, SNAPSHOT_SCHEMA } from "./snapshot";
import { inheritAllBinding, INSTRUCTION_LIMITS } from "./types";
import type {
  FunctionCallingInput,
  FunctionCallingProfile,
  InstructionLibrary,
  SystemPromptInput,
  SystemPromptProfile,
  TaskInstructionBinding,
  TurnGuidanceInput,
  TurnGuidanceProfile,
  TurnGuidanceRule,
} from "./types";
import { validateFunctionCalling, validateSystemPrompt, validateTurnGuidance } from "./validation";
import { isRegisteredTool, orderTools, REGISTERED_TOOLS, TOOL_NAME_PATTERN, toolCatalogIndex } from "./toolCatalog";

function spInput(overrides: Partial<SystemPromptInput> = {}): SystemPromptInput {
  return { name: "默认提示", description: "", content: "正文", enabled: true, defaultForKinds: [], ...overrides };
}

function fcInput(overrides: Partial<FunctionCallingInput> = {}): FunctionCallingInput {
  return {
    name: "工具策略",
    description: "",
    enabled: true,
    defaultForKinds: [],
    toolNames: [],
    confirmBeforeCall: [],
    toolChoice: "auto",
    parallelToolCalls: false,
    maxCallsPerTurn: 5,
    ...overrides,
  };
}

function tgInput(overrides: Partial<TurnGuidanceInput> = {}): TurnGuidanceInput {
  return {
    name: "每轮引导",
    description: "",
    enabled: true,
    defaultForKinds: [],
    rules: [],
    budgetChars: 2000,
    ...overrides,
  };
}

function rule(overrides: Partial<TurnGuidanceRule> = {}): TurnGuidanceRule {
  return {
    id: "r1",
    trigger: "every_turn",
    everyN: null,
    placement: "system",
    text: "规则文本",
    enabled: true,
    ...overrides,
  };
}

function sp(overrides: Partial<SystemPromptProfile> = {}): SystemPromptProfile {
  return {
    id: "sp_1",
    name: "提示",
    description: "",
    enabled: true,
    defaultForKinds: [],
    revision: 1,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    content: "内容",
    ...overrides,
  };
}

function fc(overrides: Partial<FunctionCallingProfile> = {}): FunctionCallingProfile {
  return {
    id: "fc_1",
    name: "工具",
    description: "",
    enabled: true,
    defaultForKinds: [],
    revision: 1,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    toolNames: [],
    confirmBeforeCall: [],
    toolChoice: "auto",
    parallelToolCalls: false,
    maxCallsPerTurn: 5,
    ...overrides,
  };
}

function tg(overrides: Partial<TurnGuidanceProfile> = {}): TurnGuidanceProfile {
  return {
    id: "tg_1",
    name: "引导",
    description: "",
    enabled: true,
    defaultForKinds: [],
    revision: 1,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    rules: [],
    budgetChars: 2000,
    ...overrides,
  };
}

function resetStore(): void {
  window.localStorage.clear();
  useInstructionStore.setState({
    systemPrompts: [],
    functionCallingProfiles: [],
    turnGuidanceProfiles: [],
    bindings: {},
    persistenceError: null,
  });
}

describe("UT-IP-01 系统提示词校验", () => {
  it("合法输入无错误", () => {
    expect(validateSystemPrompt(spInput()).errors).toEqual([]);
  });

  it("名称、说明、正文与任务类型的边界被校验", () => {
    const codes = (input: SystemPromptInput) => validateSystemPrompt(input).errors.map((e) => e.code);
    expect(codes(spInput({ name: "   " }))).toContain("name_required");
    expect(codes(spInput({ name: "名".repeat(INSTRUCTION_LIMITS.nameMax + 1) }))).toContain("name_too_long");
    expect(codes(spInput({ description: "说".repeat(INSTRUCTION_LIMITS.descriptionMax + 1) }))).toContain(
      "description_too_long",
    );
    expect(codes(spInput({ content: "   " }))).toContain("content_required");
    expect(codes(spInput({ content: "文".repeat(INSTRUCTION_LIMITS.systemPromptMax + 1) }))).toContain(
      "content_too_long",
    );
    expect(codes(spInput({ defaultForKinds: ["story", "story"] }))).toContain("kinds_invalid");
    expect(codes(spInput({ defaultForKinds: ["unknown" as never] }))).toContain("kinds_invalid");
  });

  it("正文超过 4000 字只给出非阻断提示", () => {
    const result = validateSystemPrompt(spInput({ content: "文".repeat(INSTRUCTION_LIMITS.systemPromptAdvisoryAt + 1) }));
    expect(result.errors).toEqual([]);
    expect(result.warnings.map((w) => w.code)).toEqual(["content_advisory_long"]);
  });
});

describe("UT-IP-02 配置名称唯一与保存拒绝", () => {
  beforeEach(resetStore);

  it("同类内名称不区分大小写且忽略首尾空白重复时拒绝", () => {
    const store = useInstructionStore.getState();
    expect(store.createSystemPrompt(spInput({ name: "Review" })).ok).toBe(true);
    expect(useInstructionStore.getState().createSystemPrompt(spInput({ name: "  review " }))).toEqual({
      ok: false,
      error: { code: "name_duplicate" },
    });
    expect(useInstructionStore.getState().systemPrompts).toHaveLength(1);
  });

  it("正文为空时拒绝保存并返回校验问题", () => {
    const result = useInstructionStore.getState().createSystemPrompt(spInput({ content: "  " }));
    expect(result.ok).toBe(false);
    if (!result.ok && result.error.code === "validation") {
      expect(result.error.issues.map((i) => i.code)).toEqual(["content_required"]);
    }
    expect(useInstructionStore.getState().systemPrompts).toEqual([]);
  });

  it("更新时允许保留自身名称", () => {
    const created = useInstructionStore.getState().createSystemPrompt(spInput({ name: "A" }));
    if (!created.ok) throw new Error("create failed");
    const updated = useInstructionStore
      .getState()
      .updateSystemPrompt(created.value.id, 1, spInput({ name: "a", content: "新正文" }));
    expect(updated.ok).toBe(true);
    expect(useInstructionStore.getState().systemPrompts[0].revision).toBe(2);
  });
});

describe("UT-IP-03 版本冲突拦截 (CAS)", () => {
  beforeEach(resetStore);

  it("revision 不一致时更新与删除均被拒绝, 数据保持不变", () => {
    const created = useInstructionStore.getState().createSystemPrompt(spInput());
    if (!created.ok) throw new Error("create failed");
    const id = created.value.id;
    expect(useInstructionStore.getState().updateSystemPrompt(id, 1, spInput({ content: "第二版" })).ok).toBe(true);

    const stale = useInstructionStore.getState().updateSystemPrompt(id, 1, spInput({ content: "过期版本" }));
    expect(stale).toEqual({ ok: false, error: { code: "revision_conflict", currentRevision: 2 } });
    expect(useInstructionStore.getState().systemPrompts[0].content).toBe("第二版");

    expect(useInstructionStore.getState().removeSystemPrompt(id, 1)).toEqual({
      ok: false,
      error: { code: "revision_conflict", currentRevision: 2 },
    });
    expect(useInstructionStore.getState().systemPrompts).toHaveLength(1);
  });

  it("不存在的配置返回 not_found", () => {
    expect(useInstructionStore.getState().updateSystemPrompt("missing", 1, spInput())).toEqual({
      ok: false,
      error: { code: "not_found" },
    });
  });
});

describe("UT-IP-04 引用保护", () => {
  beforeEach(resetStore);

  it("被任务卡引用的配置不可删除, 返回引用的任务卡", () => {
    const created = useInstructionStore.getState().createSystemPrompt(spInput());
    if (!created.ok) throw new Error("create failed");
    const bound = useInstructionStore.getState().setTaskBinding("wi_1", 0, {
      ...inheritAllBinding(),
      systemPrompt: { mode: "profile", profileId: created.value.id },
    });
    expect(bound.ok).toBe(true);

    expect(useInstructionStore.getState().removeSystemPrompt(created.value.id, 1)).toEqual({
      ok: false,
      error: { code: "in_use", workItemIds: ["wi_1"] },
    });
    expect(useInstructionStore.getState().systemPrompts).toHaveLength(1);
  });

  it("停用配置不会删除, 引用方解析为 blocked (FR-IP-012)", () => {
    const created = useInstructionStore.getState().createSystemPrompt(spInput());
    if (!created.ok) throw new Error("create failed");
    useInstructionStore.getState().setTaskBinding("wi_1", 0, {
      ...inheritAllBinding(),
      systemPrompt: { mode: "profile", profileId: created.value.id },
    });
    expect(useInstructionStore.getState().updateSystemPrompt(created.value.id, 1, spInput({ enabled: false })).ok).toBe(
      true,
    );
    const state = useInstructionStore.getState();
    expect(state.systemPrompts).toHaveLength(1);
    const resolution = resolveBinding(state.bindings.wi_1.selection, "task", {
      systemPrompts: state.systemPrompts,
      functionCallingProfiles: [],
      turnGuidanceProfiles: [],
    });
    expect(resolution.systemPrompt.status).toBe("blocked");
    expect(resolution.blockers).toEqual([
      { module: "system_prompt", blocker: "disabled_profile", profileId: created.value.id },
    ]);
  });
});

describe("UT-IP-05 函数调用只能选择已注册工具", () => {
  beforeEach(resetStore);

  it("未知工具与重复工具被拒绝", () => {
    const codes = (input: FunctionCallingInput) => validateFunctionCalling(input).errors.map((e) => e.code);
    expect(codes(fcInput({ toolNames: ["exec_shell"] }))).toEqual(["tool_unknown"]);
    expect(codes(fcInput({ toolNames: ["submit", "submit"] }))).toContain("tool_duplicate");
  });

  it("确认名单必须是已选工具的子集且不能重复", () => {
    const codes = (input: FunctionCallingInput) => validateFunctionCalling(input).errors.map((e) => e.code);
    expect(codes(fcInput({ toolNames: ["submit"], confirmBeforeCall: ["get_issue"] }))).toEqual([
      "confirm_not_selected",
    ]);
    expect(codes(fcInput({ toolNames: ["submit"], confirmBeforeCall: ["submit", "submit"] }))).toContain(
      "confirm_duplicate",
    );
    expect(codes(fcInput({ toolNames: ["submit"], confirmBeforeCall: ["submit"] }))).toEqual([]);
  });

  it("保存后工具名按目录顺序存放", () => {
    const created = useInstructionStore
      .getState()
      .createFunctionCalling(fcInput({ toolNames: ["submit", "get_issue"], confirmBeforeCall: ["submit"] }));
    if (!created.ok) throw new Error("create failed");
    expect(created.value.toolNames).toEqual(["get_issue", "submit"]);
    expect(created.value.confirmBeforeCall).toEqual(["submit"]);
  });
});

describe("UT-IP-06 函数调用策略取值", () => {
  it("toolChoice、并行开关与单轮上限取值受限", () => {
    const codes = (input: FunctionCallingInput) => validateFunctionCalling(input).errors.map((e) => e.code);
    expect(codes(fcInput({ toolChoice: "maybe" as never }))).toContain("tool_choice_invalid");
    expect(codes(fcInput({ maxCallsPerTurn: 0 }))).toContain("max_calls_out_of_range");
    expect(codes(fcInput({ maxCallsPerTurn: 21 }))).toContain("max_calls_out_of_range");
    expect(codes(fcInput({ maxCallsPerTurn: 1 }))).toEqual([]);
    expect(codes(fcInput({ maxCallsPerTurn: 20, toolChoice: "required", parallelToolCalls: true }))).toEqual([]);
  });

  it("toolChoice 为 none 且已选工具时给出提示", () => {
    const result = validateFunctionCalling(fcInput({ toolChoice: "none", toolNames: ["submit"] }));
    expect(result.errors).toEqual([]);
    expect(result.warnings.map((w) => w.code)).toEqual(["tool_choice_none_with_tools"]);
  });
});

describe("UT-IP-07 每轮引导规则校验", () => {
  it("预算范围与规则条数受限", () => {
    const codes = (input: TurnGuidanceInput) => validateTurnGuidance(input).errors.map((e) => e.code);
    expect(codes(tgInput({ budgetChars: 199 }))).toContain("budget_out_of_range");
    expect(codes(tgInput({ budgetChars: 8001 }))).toContain("budget_out_of_range");
    const many = Array.from({ length: INSTRUCTION_LIMITS.guidanceRulesMax + 1 }, (_, i) => rule({ id: `r${i}` }));
    expect(codes(tgInput({ rules: many }))).toContain("rules_too_many");
  });

  it("N 值只用于每 N 轮触发, 且须在 2–50 之间", () => {
    const codes = (r: TurnGuidanceRule) => validateTurnGuidance(tgInput({ rules: [r] })).errors.map((e) => e.code);
    expect(codes(rule({ trigger: "every_n_turns", everyN: null }))).toContain("rule_every_n_invalid");
    expect(codes(rule({ trigger: "every_n_turns", everyN: 1 }))).toContain("rule_every_n_invalid");
    expect(codes(rule({ trigger: "every_n_turns", everyN: 51 }))).toContain("rule_every_n_invalid");
    expect(codes(rule({ trigger: "every_n_turns", everyN: 2 }))).toEqual([]);
    expect(codes(rule({ trigger: "every_turn", everyN: 3 }))).toContain("rule_every_n_invalid");
  });

  it("文本为空或超长被拒绝; 启用规则超过预算为错误, 停用规则不报错", () => {
    const codes = (r: TurnGuidanceRule, budgetChars = 2000) =>
      validateTurnGuidance(tgInput({ rules: [r], budgetChars })).errors.map((e) => e.code);
    expect(codes(rule({ text: "  " }))).toContain("rule_text_required");
    expect(codes(rule({ text: "字".repeat(INSTRUCTION_LIMITS.guidanceTextMax + 1) }))).toContain("rule_text_too_long");
    expect(codes(rule({ text: "字".repeat(300), enabled: true }), 200)).toContain("rule_exceeds_budget");
    expect(codes(rule({ text: "字".repeat(300), enabled: false }), 200)).toEqual([]);
  });
});

describe("UT-IP-08 逐轮调度与预算 (FR-IP-031)", () => {
  const rules = [
    rule({ id: "every", trigger: "every_turn", text: "每轮" }),
    rule({ id: "first", trigger: "first_turn", text: "首轮" }),
    rule({ id: "n2", trigger: "every_n_turns", everyN: 2, text: "偶数轮" }),
    rule({ id: "fail", trigger: "after_tool_error", text: "失败后" }),
    rule({ id: "off", trigger: "every_turn", text: "停用", enabled: false }),
  ];

  it("触发条件按轮次与上一轮失败标记正确计算", () => {
    expect(isRuleTriggered(rules[1], { turnIndex: 1, previousToolFailed: false })).toBe(true);
    expect(isRuleTriggered(rules[1], { turnIndex: 2, previousToolFailed: false })).toBe(false);
    expect(isRuleTriggered(rules[2], { turnIndex: 4, previousToolFailed: false })).toBe(true);
    expect(isRuleTriggered(rules[2], { turnIndex: 3, previousToolFailed: false })).toBe(false);
    expect(isRuleTriggered(rules[3], { turnIndex: 5, previousToolFailed: true })).toBe(true);
  });

  it("第 1 轮与第 2 轮的注入结果正确; 停用规则不注入", () => {
    const first = planTurnGuidance({ rules, budgetChars: 2000 }, { turnIndex: 1, previousToolFailed: false });
    expect(first.injections.map((i) => i.ruleId)).toEqual(["every", "first"]);
    const second = planTurnGuidance({ rules, budgetChars: 2000 }, { turnIndex: 2, previousToolFailed: true });
    expect(second.injections.map((i) => i.ruleId)).toEqual(["every", "n2", "fail"]);
  });

  it("超出预算时按配置顺序贪心跳过并记录", () => {
    const plan = planTurnGuidance(
      {
        rules: [rule({ id: "a", text: "x".repeat(60) }), rule({ id: "b", text: "y".repeat(60) }), rule({ id: "c", text: "z".repeat(30) })],
        budgetChars: 100,
      },
      { turnIndex: 1, previousToolFailed: false },
    );
    expect(plan.injections.map((i) => i.ruleId)).toEqual(["a", "c"]);
    expect(plan.budgetSkipped).toEqual(["b"]);
    expect(plan.usedChars).toBe(90);
  });

  it("轮次必须是从 1 开始的整数", () => {
    expect(() => planTurnGuidance({ rules, budgetChars: 2000 }, { turnIndex: 0, previousToolFailed: false })).toThrow(
      RangeError,
    );
  });
});

describe("UT-IP-09 绑定解析顺序与失败语义 (FR-IP-040 / FR-IP-041)", () => {
  const library: InstructionLibrary = {
    systemPrompts: [
      sp({ id: "old", defaultForKinds: ["task"], updatedAt: "2026-12-01T00:00:00.000Z" }),
      sp({ id: "new", defaultForKinds: ["task"], updatedAt: "2026-12-05T00:00:00.000Z" }),
      sp({ id: "off", defaultForKinds: ["task"], enabled: false, updatedAt: "2026-12-09T00:00:00.000Z" }),
    ],
    functionCallingProfiles: [],
    turnGuidanceProfiles: [],
  };

  it("跟随默认时选择启用且类型匹配、最近更新的配置, 并告警多个默认", () => {
    const result = resolveModule("system_prompt", { mode: "inherit" }, library.systemPrompts, "task");
    expect(result.status).toBe("default");
    expect(result.profile?.id).toBe("new");
    expect(result.warnings).toEqual(["multiple_defaults"]);
  });

  it("没有匹配的默认时为 no_default; 选择 none 时为 none", () => {
    expect(resolveModule("system_prompt", { mode: "inherit" }, library.systemPrompts, "bug").status).toBe("no_default");
    expect(resolveModule("system_prompt", { mode: "none" }, library.systemPrompts, "task").status).toBe("none");
  });

  it("显式引用缺失或停用时 blocked, 且不回退到默认", () => {
    const missing = resolveModule("system_prompt", { mode: "profile", profileId: "gone" }, library.systemPrompts, "task");
    expect(missing).toMatchObject({ status: "blocked", profile: null, blocker: "missing_profile" });
    const disabled = resolveModule("system_prompt", { mode: "profile", profileId: "off" }, library.systemPrompts, "task");
    expect(disabled).toMatchObject({ status: "blocked", profile: null, blocker: "disabled_profile" });
  });

  it("显式引用有效时优先于类型默认", () => {
    const result = resolveModule("system_prompt", { mode: "profile", profileId: "old" }, library.systemPrompts, "task");
    expect(result).toMatchObject({ status: "explicit", profile: expect.objectContaining({ id: "old" }) });
    expect(result.warnings).toEqual([]);
  });

  it("绑定解析汇总全部阻断项", () => {
    const binding: TaskInstructionBinding = {
      systemPrompt: { mode: "profile", profileId: "gone" },
      functionCalling: { mode: "inherit" },
      turnGuidance: { mode: "none" },
    };
    const resolution = resolveBinding(binding, "task", library);
    expect(resolution.blockers).toEqual([{ module: "system_prompt", blocker: "missing_profile", profileId: "gone" }]);
    // 显式引用已阻断, 不会解析类型默认, 因此不产生 multiple_defaults 告警。
    expect(resolution.warnings).toEqual([]);
    expect(resolution.functionCalling.status).toBe("no_default");
  });
});

describe("UT-IP-10 指令快照 (FR-IP-050 / FR-IP-070)", () => {
  const library: InstructionLibrary = {
    systemPrompts: [sp({ id: "sp_a", content: "任务正文", name: "甲", revision: 3 })],
    functionCallingProfiles: [fc({ id: "fc_a", toolNames: ["submit", "get_issue"], confirmBeforeCall: ["submit"], name: "乙" })],
    turnGuidanceProfiles: [tg({ id: "tg_a", rules: [rule({ id: "x" })], budgetChars: 500, name: "丙" })],
  };
  const binding: TaskInstructionBinding = {
    systemPrompt: { mode: "profile", profileId: "sp_a" },
    functionCalling: { mode: "profile", profileId: "fc_a" },
    turnGuidance: { mode: "profile", profileId: "tg_a" },
  };

  it("分层顺序固定, 镜像 system 与工具名 (仅名称、按目录顺序)", () => {
    const snapshot = buildInstructionSnapshot({ taskKind: "task", binding, library });
    expect(snapshot.schema).toBe(SNAPSHOT_SCHEMA);
    expect(snapshot.layers.map((l) => l.layer)).toEqual([
      "platform_guard",
      "repo_policy",
      "agent_base",
      "task_system_prompt",
      "tool_policy",
      "turn_guidance",
    ]);
    expect(snapshot.layers.map((l) => l.order)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(snapshot.system).toBe("任务正文");
    expect(snapshot.tools).toEqual(["get_issue", "submit"]);
    expect(snapshot.toolPolicy?.confirmBeforeCall).toEqual(["submit"]);
    expect(snapshot.sources.systemPrompt).toMatchObject({ profileId: "sp_a", revision: 3, name: "甲" });
  });

  it("execution 固定为 not_connected, 快照不含工具 schema", () => {
    const snapshot = buildInstructionSnapshot({ taskKind: "task", binding, library });
    expect(snapshot.execution).toEqual({ state: "not_connected", reason: EXECUTION_NOT_CONNECTED_REASON });
    expect(JSON.stringify(snapshot)).not.toMatch(/"parameters"|"schema":\s*\{/);
  });

  it("指纹与键顺序无关; 内容变化时指纹变化 (AC-IP-08)", () => {
    expect(fingerprintOf({ a: 1, b: { c: 2, d: 3 } })).toBe(fingerprintOf({ b: { d: 3, c: 2 }, a: 1 }));
    expect(fingerprintOf({ a: 1 })).not.toBe(fingerprintOf({ a: 2 }));
    expect(fingerprintOf({ a: 1 })).toMatch(/^fp1-[0-9a-f]{16}$/);
    expect(stableStringify({ b: 1, a: undefined, c: [{ z: 1, y: 2 }] })).toBe('{"b":1,"c":[{"y":2,"z":1}]}');
    const changed = buildInstructionSnapshot({
      taskKind: "task",
      binding,
      library: { ...library, systemPrompts: [sp({ id: "sp_a", content: "改动后", name: "甲", revision: 3 })] },
    });
    const original = buildInstructionSnapshot({ taskKind: "task", binding, library });
    expect(changed.fingerprint).not.toBe(original.fingerprint);
  });

  it("显式引用阻断时快照为 blocked, 其余分层仍可预览", () => {
    const snapshot = buildInstructionSnapshot({
      taskKind: "task",
      binding: { ...binding, systemPrompt: { mode: "profile", profileId: "gone" } },
      library,
    });
    expect(snapshot.validity).toBe("blocked");
    expect(snapshot.system).toBeNull();
    expect(snapshot.tools).toEqual(["get_issue", "submit"]);
  });
});

describe("UT-IP-11 绑定持久化与跨标签页同步 (FR-IP-040 / FR-IP-060)", () => {
  beforeEach(resetStore);

  it("绑定带 revision 并保存到 star-instructions:v1; 过期 revision 被拒绝", () => {
    const first = useInstructionStore.getState().setTaskBinding("wi_1", 0, inheritAllBinding());
    expect(first.ok).toBe(true);
    expect(useInstructionStore.getState().bindings.wi_1.revision).toBe(1);
    expect(window.localStorage.getItem(INSTRUCTION_STORAGE_KEY)).toContain("wi_1");

    expect(useInstructionStore.getState().setTaskBinding("wi_1", 0, inheritAllBinding())).toEqual({
      ok: false,
      error: { code: "revision_conflict", currentRevision: 1 },
    });
  });

  it("只能引用已存在的配置", () => {
    expect(
      useInstructionStore.getState().setTaskBinding("wi_1", 0, {
        ...inheritAllBinding(),
        turnGuidance: { mode: "profile", profileId: "missing" },
      }),
    ).toEqual({ ok: false, error: { code: "unknown_profile", profileId: "missing" } });
  });

  it("其他标签页写入后重新载入", async () => {
    const payload = {
      state: {
        systemPrompts: [sp({ id: "remote", name: "来自其他标签页" })],
        functionCallingProfiles: [],
        turnGuidanceProfiles: [],
        bindings: {},
      },
      version: 1,
    };
    window.localStorage.setItem(INSTRUCTION_STORAGE_KEY, JSON.stringify(payload));
    window.dispatchEvent(new StorageEvent("storage", { key: INSTRUCTION_STORAGE_KEY }));
    await vi.waitFor(() => {
      expect(useInstructionStore.getState().systemPrompts.map((p) => p.id)).toEqual(["remote"]);
    });
  });
});

describe("UT-IP-12 工具目录", () => {
  it("目录含 16 个唯一且符合格式的工具名", () => {
    expect(REGISTERED_TOOLS).toHaveLength(16);
    const names = REGISTERED_TOOLS.map((t) => t.name);
    expect(new Set(names).size).toBe(16);
    expect(names.every((name) => TOOL_NAME_PATTERN.test(name))).toBe(true);
    expect(names).toContain("submit");
    expect(names).toContain("get_issue");
  });

  it("orderTools 去除未知名称并按目录顺序排序", () => {
    expect(orderTools(["submit", "nope", "get_issue"])).toEqual(["get_issue", "submit"]);
    expect(isRegisteredTool("exec")).toBe(false);
    expect(toolCatalogIndex("nope")).toBe(-1);
  });
});
