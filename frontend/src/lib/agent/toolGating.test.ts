// =====================================================================
// toolGating.test.ts — Stage-Aware Dynamic Tool Gating unit tests
// =====================================================================

import { describe, it, expect } from "vitest";
import {
  DEFAULT_PM_TOOL_CATALOG,
  selectToolsForStage,
  isToolPermitted,
  renderDeferredToolsBlock,
  type WorkflowStage,
} from "./toolGating";

const ALL_STAGES: WorkflowStage[] = [
  "planning",
  "discovery",
  "implementation",
  "verification",
  "release",
];

describe("selectToolsForStage", () => {
  it("filters discovery stage to read-only exploration tools", () => {
    const result = selectToolsForStage("discovery");
    expect(result.activeTools.map((t) => t.name)).toEqual([
      "read_file",
      "grep_search",
      "list_files",
    ]);
    expect(result.activeTools.every((t) => !t.destructive)).toBe(true);
    expect(result.deferredIndex).toContain(
      "edit_file: Apply targeted edits to an existing workspace file",
    );
  });

  it("accounts for all catalog tokens across active and deferred partitions", () => {
    const totalTokens = DEFAULT_PM_TOOL_CATALOG.reduce(
      (sum, tool) => sum + tool.schemaTokensEstimate,
      0,
    );

    for (const stage of ALL_STAGES) {
      const result = selectToolsForStage(stage, DEFAULT_PM_TOOL_CATALOG, []);
      const activeTokens = result.activeTools.reduce(
        (sum, tool) => sum + tool.schemaTokensEstimate,
        0,
      );
      expect(activeTokens + result.savedSchemaTokens).toBe(totalTokens);
      expect(result.savedSchemaTokens).toBeGreaterThan(0);
      expect(result.activeTools.length + result.deferredIndex.length).toBe(
        DEFAULT_PM_TOOL_CATALOG.length,
      );
    }
  });

  it("promotes explicitly expanded deferred tools into activeTools", () => {
    const baseline = selectToolsForStage("discovery");
    const expanded = selectToolsForStage("discovery", DEFAULT_PM_TOOL_CATALOG, [
      "edit_file",
      "run_tests",
    ]);

    expect(expanded.activeTools.some((t) => t.name === "edit_file")).toBe(true);
    expect(expanded.activeTools.some((t) => t.name === "run_tests")).toBe(true);
    expect(
      expanded.deferredIndex.some((entry) => entry.startsWith("edit_file:")),
    ).toBe(false);
    expect(baseline.savedSchemaTokens - expanded.savedSchemaTokens).toBe(
      380 + 310,
    );
  });
});

describe("isToolPermitted", () => {
  it("checks stage allowance, explicit expansion, and unknown tools", () => {
    expect(isToolPermitted("planning", "update_wbs")).toBe(true);
    expect(isToolPermitted("planning", "delete_file")).toBe(false);
    // Destructive tools MUST NOT be expandable in read-only stages
    expect(
      isToolPermitted("planning", "delete_file", DEFAULT_PM_TOOL_CATALOG, [
        "delete_file",
      ]),
    ).toBe(false);
    // Non-destructive tools can still be explicitly expanded
    expect(
      isToolPermitted("planning", "run_tests", DEFAULT_PM_TOOL_CATALOG, [
        "run_tests",
      ]),
    ).toBe(true);
    expect(
      isToolPermitted("planning", "unknown_tool", DEFAULT_PM_TOOL_CATALOG, [
        "unknown_tool",
      ]),
    ).toBe(false);
  });
});

describe("renderDeferredToolsBlock", () => {
  it("renders XML block with deferred tool index entries", () => {
    const result = selectToolsForStage("discovery");
    const xml = renderDeferredToolsBlock(result);

    expect(xml.startsWith("<deferred_tools>\n")).toBe(true);
    expect(xml.endsWith("\n</deferred_tools>")).toBe(true);
    expect(xml).toContain(
      "- edit_file: Apply targeted edits to an existing workspace file",
    );
    expect(xml).toContain(
      "- promote_deployment: Promote a verified artifact to production",
    );
  });

  it("renders empty XML block when no tools are deferred", () => {
    const allNames = DEFAULT_PM_TOOL_CATALOG.map((t) => t.name);
    const result = selectToolsForStage(
      "implementation",
      DEFAULT_PM_TOOL_CATALOG,
      allNames,
    );

    expect(result.deferredIndex).toEqual([]);
    expect(result.savedSchemaTokens).toBe(0);
    expect(renderDeferredToolsBlock(result)).toBe(
      "<deferred_tools></deferred_tools>",
    );
  });
});
