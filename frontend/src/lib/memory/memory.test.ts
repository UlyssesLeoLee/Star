// 记忆模块单元测试 — 覆盖 SRS-MEMORY-MODULE-001 §8 的 UT-MU-01 .. UT-MU-08、UT-MU-10
import { beforeEach, describe, expect, it, vi } from "vitest";
import { IPA_SKILL_CATALOG } from "@/lib/ipa-skills/catalog";
import { daysInMonth, formatIsoDate, isIsoDate, monthGrid, shiftMonth } from "./calendar";
import { activeFootprintTokens, capTokensOf, estimateTokens, planCompression, summarizeContent } from "./compression";
import { countByDate, entriesForJournalSlot, entriesTakingEffect, notebookEntriesOn, unboundEntries } from "./selection";
import { MEMORY_STORAGE_KEY, useMemoryStore } from "./store";
import { DEFAULT_MEMORY_POLICY_INPUT, MEMORY_LIMITS, MEMORY_SUMMARY_MARK } from "./types";
import type { MemoryEntry, MemoryEntryInput, MemoryPolicy } from "./types";
import { validateMemoryEntry, validateMemoryPolicy } from "./validation";
import { LOCAL_PERSIST_FAILURE_TEXT } from "@/lib/persistence/localPersist";

const SKILL_A = IPA_SKILL_CATALOG[0].id;
const SKILL_B = IPA_SKILL_CATALOG[1].id;

function entryInput(overrides: Partial<MemoryEntryInput> = {}): MemoryEntryInput {
  return {
    title: "备忘",
    content: "正文",
    scope: "user_global",
    scopeRef: "",
    kind: "user",
    state: "draft",
    pinned: false,
    importance: 3,
    calendarDate: "2026-12-10",
    expiresOn: null,
    ipaSkillId: null,
    timing: null,
    ...overrides,
  };
}

function entry(overrides: Partial<MemoryEntry> = {}): MemoryEntry {
  return {
    id: "e1",
    title: "条目",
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

const DEFAULT_POLICY: MemoryPolicy = { ...DEFAULT_MEMORY_POLICY_INPUT, revision: 1, updatedAt: "" };

function resetStore(): void {
  window.localStorage.clear();
  useMemoryStore.setState({ entries: [], policy: DEFAULT_POLICY, persistenceError: null });
}

describe("UT-MU-01 条目字段校验", () => {
  it("合法条目没有问题", () => {
    expect(validateMemoryEntry(entryInput())).toEqual([]);
  });

  it("标题、正文、重要度、日期与枚举取值被校验", () => {
    const codes = (input: MemoryEntryInput) => validateMemoryEntry(input).map((issue) => issue.code);
    expect(codes(entryInput({ title: "   " }))).toContain("title_required");
    expect(codes(entryInput({ title: "t".repeat(MEMORY_LIMITS.titleMax + 1) }))).toContain("title_too_long");
    expect(codes(entryInput({ content: "  " }))).toContain("content_required");
    expect(codes(entryInput({ content: "c".repeat(MEMORY_LIMITS.contentMax + 1) }))).toContain("content_too_long");
    expect(codes(entryInput({ importance: 0 }))).toContain("importance_out_of_range");
    expect(codes(entryInput({ importance: 6 }))).toContain("importance_out_of_range");
    expect(codes(entryInput({ importance: 2.5 }))).toContain("importance_out_of_range");
    expect(codes(entryInput({ calendarDate: "2026-02-30" }))).toContain("date_invalid");
    expect(codes(entryInput({ scope: "global" as MemoryEntryInput["scope"] }))).toContain("scope_invalid");
    expect(codes(entryInput({ kind: "fact" as MemoryEntryInput["kind"] }))).toContain("kind_invalid");
    expect(codes(entryInput({ state: "candidate" as MemoryEntryInput["state"] }))).toContain("state_invalid");
  });

  it("过期日期须合法且不早于日历日期", () => {
    const codes = (input: MemoryEntryInput) => validateMemoryEntry(input).map((issue) => issue.code);
    expect(codes(entryInput({ expiresOn: "2026-13-01" }))).toContain("expires_invalid");
    expect(codes(entryInput({ calendarDate: "2026-12-10", expiresOn: "2026-12-09" }))).toContain("expires_before_date");
    expect(codes(entryInput({ calendarDate: "2026-12-10", expiresOn: "2026-12-10" }))).toEqual([]);
  });
});

describe("UT-MU-02 IPA 流程绑定与生效时间点", () => {
  it("绑定流程时必须同时选择时间点", () => {
    const codes = (input: MemoryEntryInput) => validateMemoryEntry(input).map((issue) => issue.code);
    expect(codes(entryInput({ ipaSkillId: SKILL_A, timing: null }))).toEqual(["timing_required"]);
    expect(codes(entryInput({ ipaSkillId: SKILL_A, timing: "pre" }))).toEqual([]);
    expect(codes(entryInput({ ipaSkillId: SKILL_A, timing: "main" }))).toEqual([]);
    expect(codes(entryInput({ ipaSkillId: SKILL_A, timing: "post" }))).toEqual([]);
    expect(codes(entryInput({ ipaSkillId: SKILL_A, timing: "during" as MemoryEntryInput["timing"] }))).toEqual([
      "timing_invalid",
    ]);
  });

  it("未绑定流程时不能设置时间点; 未知流程被拒绝", () => {
    const codes = (input: MemoryEntryInput) => validateMemoryEntry(input).map((issue) => issue.code);
    expect(codes(entryInput({ ipaSkillId: null, timing: "pre" }))).toEqual(["timing_without_ipa"]);
    expect(codes(entryInput({ ipaSkillId: "not-a-skill", timing: "pre" }))).toEqual(["ipa_unknown"]);
  });
});

describe("UT-MU-03 修订冲突与修订历史", () => {
  beforeEach(resetStore);

  it("revision 不一致时更新被拒绝且数据不变; 修订历史最多保留 5 条", () => {
    const created = useMemoryStore.getState().createEntry(entryInput({ content: "v0" }));
    if (!created.ok) throw new Error("create failed");
    const id = created.value.id;

    const first = useMemoryStore.getState().updateEntry(id, 1, entryInput({ content: "v1" }));
    expect(first.ok).toBe(true);
    const stale = useMemoryStore.getState().updateEntry(id, 1, entryInput({ content: "stale" }));
    expect(stale).toEqual({ ok: false, error: { code: "revision_conflict", currentRevision: 2 } });
    expect(useMemoryStore.getState().entries[0].content).toBe("v1");

    let rev = 2;
    for (let i = 2; i <= 8; i += 1) {
      const result = useMemoryStore.getState().updateEntry(id, rev, entryInput({ content: `v${i}` }));
      if (!result.ok) throw new Error("update failed");
      rev = result.value.revision;
    }
    const latest = useMemoryStore.getState().entries[0];
    expect(latest.history).toHaveLength(MEMORY_LIMITS.historyMax);
    expect(latest.history.map((item) => item.content)).toEqual(["v3", "v4", "v5", "v6", "v7"]);
  });

  it("删除同样需要 revision", () => {
    const created = useMemoryStore.getState().createEntry(entryInput());
    if (!created.ok) throw new Error("create failed");
    expect(useMemoryStore.getState().removeEntry(created.value.id, 99)).toEqual({
      ok: false,
      error: { code: "revision_conflict", currentRevision: 1 },
    });
    expect(useMemoryStore.getState().entries).toHaveLength(1);
    expect(useMemoryStore.getState().removeEntry(created.value.id, 1).ok).toBe(true);
    expect(useMemoryStore.getState().entries).toHaveLength(0);
  });

  it("条目数量有界 (NFR-MU-01)", () => {
    const filled = Array.from({ length: MEMORY_LIMITS.entriesMax }, (_, index) => entry({ id: `e${index}` }));
    useMemoryStore.setState({ entries: filled });
    expect(useMemoryStore.getState().createEntry(entryInput())).toEqual({
      ok: false,
      error: { code: "capacity_full", max: MEMORY_LIMITS.entriesMax },
    });
  });
});

describe("UT-MU-04 压缩上限百分比与策略校验", () => {
  it("上限 = floor(窗口 × 百分比 ÷ 100)", () => {
    expect(capTokensOf({ contextWindowTokens: 128000, compressionCapPercent: 70 })).toBe(89600);
    expect(capTokensOf({ contextWindowTokens: 1000, compressionCapPercent: 1 })).toBe(10);
    expect(capTokensOf({ contextWindowTokens: 999, compressionCapPercent: 50 })).toBe(499);
  });

  it("估算 token 为 ceil(字数 ÷ 4)", () => {
    expect(estimateTokens("")).toBe(0);
    expect(estimateTokens("abcd")).toBe(1);
    expect(estimateTokens("abcde")).toBe(2);
  });

  it("策略参数超出范围被拒绝", () => {
    const issues = (input: Parameters<typeof validateMemoryPolicy>[0]) => validateMemoryPolicy(input).map((i) => i.code);
    expect(issues(DEFAULT_MEMORY_POLICY_INPUT)).toEqual([]);
    expect(issues({ ...DEFAULT_MEMORY_POLICY_INPUT, contextWindowTokens: 999 })).toContain("window_out_of_range");
    expect(issues({ ...DEFAULT_MEMORY_POLICY_INPUT, compressionCapPercent: 0 })).toContain("cap_out_of_range");
    expect(issues({ ...DEFAULT_MEMORY_POLICY_INPUT, compressionCapPercent: 101 })).toContain("cap_out_of_range");
    expect(issues({ ...DEFAULT_MEMORY_POLICY_INPUT, summaryChars: 19 })).toContain("summary_out_of_range");
  });
});

describe("UT-MU-05 压缩计划的候选顺序与边界", () => {
  const policy = { contextWindowTokens: 100, compressionCapPercent: 50, summaryChars: 20 };

  it("占用不超过上限时不压缩", () => {
    const plan = planCompression([entry()], { ...policy, compressionCapPercent: 100 });
    expect(plan.status).toBe("within_cap");
    expect(plan.actions).toEqual([]);
  });

  it("超限时按重要度升序、再按更新时间升序压缩, 直到不超过上限", () => {
    const entries = [
      entry({ id: "e1", importance: 3, updatedAt: "2026-12-01T00:00:00.000Z" }),
      entry({ id: "e2", importance: 1, updatedAt: "2026-12-05T00:00:00.000Z" }),
    ];
    const plan = planCompression(entries, policy);
    expect(plan.footprintBefore).toBe(100);
    expect(plan.actions.map((action) => action.entryId)).toEqual(["e2", "e1"]);
    expect(plan.status).toBe("compressed");
    expect(plan.footprintAfter).toBeLessThanOrEqual(plan.capTokens);
    expect(plan.actions[0].summary).toBe(`${"x".repeat(20)}${MEMORY_SUMMARY_MARK}`);
  });

  it("固定、已压缩、草稿与归档条目不参与压缩", () => {
    const entries = [
      entry({ id: "pinned", pinned: true, importance: 1 }),
      entry({ id: "done", compressed: true, importance: 1 }),
      entry({ id: "draft", state: "draft", importance: 1 }),
      entry({ id: "archived", state: "archived", importance: 1 }),
      entry({ id: "free", importance: 5 }),
    ];
    const plan = planCompression(entries, policy);
    expect(plan.actions.map((action) => action.entryId)).toEqual(["free"]);
    expect(activeFootprintTokens(entries)).toBe(50 * 3); // 固定、已压缩与生效中的 free 各 200 字
  });

  it("即使全部压缩仍超限时明示 cap_unreachable", () => {
    const entries = [entry({ id: "pinned", pinned: true, content: "y".repeat(200) }), entry({ id: "free" })];
    const plan = planCompression(entries, policy);
    expect(plan.status).toBe("cap_unreachable");
    expect(plan.footprintAfter).toBeGreaterThan(plan.capTokens);
  });

  it("摘要不短于原文时跳过该条目", () => {
    expect(summarizeContent("short", 120)).toBe("short");
    const plan = planCompression([entry({ content: "x".repeat(25) })], { ...policy, summaryChars: 20 });
    expect(plan.actions).toEqual([]);
  });
});

describe("UT-MU-06 压缩执行为原子写入并记入修订历史", () => {
  beforeEach(resetStore);

  it("runCompression 替换正文、标记已压缩、记入历史并递增 revision", () => {
    useMemoryStore.setState({
      entries: [entry({ id: "e1", content: "x".repeat(200) })],
      policy: { contextWindowTokens: 100, compressionCapPercent: 10, summaryChars: 20, revision: 1, updatedAt: "" },
    });
    const plan = useMemoryStore.getState().runCompression();
    expect(plan.status).toBe("compressed");
    const after = useMemoryStore.getState().entries[0];
    expect(after.compressed).toBe(true);
    expect(after.content).toBe(`${"x".repeat(20)}${MEMORY_SUMMARY_MARK}`);
    expect(after.revision).toBe(2);
    expect(after.history).toHaveLength(1);
    expect(after.history[0].content).toBe("x".repeat(200));
  });

  it("没有动作时不写入", () => {
    useMemoryStore.setState({ entries: [entry({ id: "e1" })], policy: DEFAULT_POLICY });
    const before = useMemoryStore.getState().entries;
    const plan = useMemoryStore.getState().runCompression();
    expect(plan.status).toBe("within_cap");
    expect(useMemoryStore.getState().entries).toBe(before);
  });

  it("策略写入须携带 revision (CAS)", () => {
    const ok = useMemoryStore.getState().setPolicy(1, { ...DEFAULT_MEMORY_POLICY_INPUT, compressionCapPercent: 50 });
    expect(ok.ok).toBe(true);
    expect(useMemoryStore.getState().policy.revision).toBe(2);
    expect(useMemoryStore.getState().setPolicy(1, DEFAULT_MEMORY_POLICY_INPUT)).toEqual({
      ok: false,
      error: { code: "revision_conflict", currentRevision: 2 },
    });
  });
});

describe("UT-MU-07 备忘日历", () => {
  it("月历从周一开始, 2026-02 首日为周日, 每行 7 格", () => {
    const weeks = monthGrid(2026, 2);
    expect(weeks.every((week) => week.length === 7)).toBe(true);
    expect(weeks[0].slice(0, 6).every((cell) => cell.date === null)).toBe(true);
    expect(weeks[0][6]).toEqual({ date: "2026-02-01", day: 1 });
    expect(weeks[weeks.length - 1].filter((cell) => cell.date !== null).length).toBeGreaterThan(0);
  });

  it("闰年与平年的天数正确", () => {
    expect(daysInMonth(2024, 2)).toBe(29);
    expect(daysInMonth(2026, 2)).toBe(28);
    expect(daysInMonth(2026, 12)).toBe(31);
  });

  it("日期校验拒绝不存在的日期, 接受闰日", () => {
    expect(isIsoDate("2026-02-30")).toBe(false);
    expect(isIsoDate("2024-02-29")).toBe(true);
    expect(isIsoDate("2026-1-01")).toBe(false);
    expect(formatIsoDate(2026, 3, 5)).toBe("2026-03-05");
  });

  it("月份偏移跨年正确", () => {
    expect(shiftMonth(2026, 1, -1)).toEqual({ year: 2025, month: 12 });
    expect(shiftMonth(2026, 12, 1)).toEqual({ year: 2027, month: 1 });
    expect(shiftMonth(2026, 6, 0)).toEqual({ year: 2026, month: 6 });
  });

  it("按日期统计条目并列出当天条目", () => {
    const entries = [
      entry({ id: "a", calendarDate: "2026-12-10", updatedAt: "2026-12-10T01:00:00.000Z" }),
      entry({ id: "b", calendarDate: "2026-12-10", updatedAt: "2026-12-10T02:00:00.000Z" }),
      entry({ id: "c", calendarDate: "2026-12-11" }),
    ];
    expect(countByDate(entries)).toEqual({ "2026-12-10": 2, "2026-12-11": 1 });
    expect(notebookEntriesOn(entries, "2026-12-10").map((item) => item.id)).toEqual(["b", "a"]);
  });
});

describe("UT-MU-08 手账分组", () => {
  it("流程栏位按时间点分组, 未绑定条目单列为全局", () => {
    const entries = [
      entry({ id: "pre", ipaSkillId: SKILL_A, timing: "pre" }),
      entry({ id: "main", ipaSkillId: SKILL_A, timing: "main" }),
      entry({ id: "other", ipaSkillId: SKILL_B, timing: "pre" }),
      entry({ id: "global", ipaSkillId: null }),
    ];
    expect(entriesForJournalSlot(entries, SKILL_A, "pre").map((item) => item.id)).toEqual(["pre"]);
    expect(entriesForJournalSlot(entries, SKILL_A, "post")).toEqual([]);
    expect(unboundEntries(entries).map((item) => item.id)).toEqual(["global"]);
  });
});

describe("UT-MU-10 生效预览", () => {
  it("只包含生效条目; 绑定条目需流程与时间点同时匹配; 未绑定条目视为全局", () => {
    const entries = [
      entry({ id: "match", ipaSkillId: SKILL_A, timing: "main", state: "active" }),
      entry({ id: "wrong-timing", ipaSkillId: SKILL_A, timing: "pre", state: "active" }),
      entry({ id: "draft", ipaSkillId: SKILL_A, timing: "main", state: "draft" }),
      entry({ id: "global-active", ipaSkillId: null, state: "active" }),
      entry({ id: "global-archived", ipaSkillId: null, state: "archived" }),
      entry({ id: "wrong-skill", ipaSkillId: SKILL_B, timing: "main", state: "active" }),
    ];
    const effect = entriesTakingEffect(entries, SKILL_A, "main");
    expect(effect.map((item) => item.entry.id).sort()).toEqual(["global-active", "match"]);
    expect(effect.find((item) => item.entry.id === "global-active")?.global).toBe(true);
    expect(effect.find((item) => item.entry.id === "match")?.global).toBe(false);
  });
});

describe("持久化与跨标签页同步 (FR-MU-011 / NFR-MU-02)", () => {
  beforeEach(resetStore);

  it("写入后保存到 star-memory:v1", () => {
    useMemoryStore.getState().createEntry(entryInput({ title: "持久化标题" }));
    expect(window.localStorage.getItem(MEMORY_STORAGE_KEY)).toContain("持久化标题");
  });

  it("其他标签页写入后重新载入", async () => {
    const payload = {
      state: { entries: [entry({ id: "remote", title: "来自其他标签页" })], policy: DEFAULT_POLICY },
      version: 1,
    };
    window.localStorage.setItem(MEMORY_STORAGE_KEY, JSON.stringify(payload));
    window.dispatchEvent(new StorageEvent("storage", { key: MEMORY_STORAGE_KEY }));
    await vi.waitFor(() => {
      expect(useMemoryStore.getState().entries.map((item) => item.id)).toEqual(["remote"]);
    });
  });

  it("写入失败时给出提示, 成功写入后清除", async () => {
    const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    useMemoryStore.getState().createEntry(entryInput());
    await vi.waitFor(() => {
      expect(useMemoryStore.getState().persistenceError).toBe(LOCAL_PERSIST_FAILURE_TEXT);
    });
    spy.mockRestore();
    useMemoryStore.getState().createEntry(entryInput({ title: "再次保存" }));
    await vi.waitFor(() => {
      expect(useMemoryStore.getState().persistenceError).toBeNull();
    });
  });
});
