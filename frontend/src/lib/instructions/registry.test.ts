// UT-IP-13 — 导航注册与子路由
import { describe, expect, it } from "vitest";
import { ALL_MODULES, NAV_GROUPS } from "@/lib/nav/registry";
import { DEFAULT_SIDEBAR_ITEMS } from "@/lib/nav/navStore";
import { INSTRUCTION_TABS, isInstructionTab } from "./tabs";

describe("UT-IP-13 注册表与子路由 (FR-IP-001)", () => {
  it("导航注册 instructions 模块: 非核心, 位于管理-开发组, 默认不钉选", () => {
    const module = ALL_MODULES.find((item) => item.id === "instructions");
    expect(module).toBeDefined();
    expect(module?.code).toBe("INS");
    expect(module?.isCore).toBe(false);
    expect(module?.href).toBe("/settings/instructions/system-prompts");
    expect(NAV_GROUPS["admin-dev"]).toContain("instructions");
    expect(DEFAULT_SIDEBAR_ITEMS).toEqual([]);
  });

  it("三个子页面的 id 与 href 一致, 未知子路由不被接受", () => {
    expect(INSTRUCTION_TABS.map((tab) => tab.id)).toEqual(["system-prompts", "function-calling", "turn-guidance"]);
    for (const tab of INSTRUCTION_TABS) {
      expect(tab.href).toBe(`/settings/instructions/${tab.id}`);
      expect(isInstructionTab(tab.id)).toBe(true);
    }
    expect(isInstructionTab("unknown")).toBe(false);
    expect(isInstructionTab("")).toBe(false);
  });
});
