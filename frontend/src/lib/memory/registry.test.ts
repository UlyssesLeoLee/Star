// UT-MU-09 — 导航注册、页签与模块入口
import { describe, expect, it } from "vitest";
import { ALL_MODULES, NAV_GROUPS } from "@/lib/nav/registry";
import { DEFAULT_SIDEBAR_ITEMS } from "@/lib/nav/navStore";
import { isMemoryTab, MEMORY_TABS } from "./tabs";

describe("UT-MU-09 注册表与页签 (FR-MU-001 / FR-MU-050)", () => {
  it("全局导航注册 memory 模块, 指向 /memory, 非核心, 位于全局组", () => {
    const module = ALL_MODULES.find((item) => item.id === "memory");
    expect(module).toBeDefined();
    expect(module?.code).toBe("MEM");
    expect(module?.href).toBe("/memory");
    expect(module?.isCore).toBe(false);
    expect(NAV_GROUPS["home-personal"]).toEqual(["inbox", "agents", "analytics", "prototype"]);
    expect(DEFAULT_SIDEBAR_ITEMS).toEqual([]);
  });

  it("四个页签依次为策略、手账、备忘、项目记忆; 未知页签不被接受", () => {
    expect(MEMORY_TABS.map((tab) => tab.id)).toEqual(["policy", "journal", "notebook", "project"]);
    expect(isMemoryTab("journal")).toBe(true);
    expect(isMemoryTab("calendar")).toBe(false);
  });
});
