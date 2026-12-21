// =====================================================================
// HarnessMetricsPanel.test.tsx — N16.1 Harness Observability UI Tests
// =====================================================================
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { HarnessMetricsPanel } from "@/components/agent/HarnessMetricsPanel";
import {
  DEFAULT_PM_TOOL_CATALOG,
  selectToolsForStage,
} from "@/lib/agent/toolGating";

describe("HarnessMetricsPanel", () => {
  it("renders the 15-scenario eval summary and planning tool gating token savings", () => {
    render(<HarnessMetricsPanel />);

    const panel = screen.getByTestId("harness-metrics-panel");
    expect(panel).toBeTruthy();

    const evalCard = screen.getByTestId("harness-eval-pass-rate");
    expect(evalCard.textContent).toContain("15 / 15");
    expect(evalCard.textContent).toContain("100%");

    const planningGating = selectToolsForStage(
      "planning",
      DEFAULT_PM_TOOL_CATALOG,
      [],
    );
    const totalSchemaTokens = DEFAULT_PM_TOOL_CATALOG.reduce(
      (sum, tool) => sum + tool.schemaTokensEstimate,
      0,
    );
    const gatingCard = screen.getByTestId("harness-tool-gating-savings");
    expect(gatingCard.textContent).toContain(
      `${planningGating.savedSchemaTokens} / ${totalSchemaTokens} tokens`,
    );
    expect(gatingCard.textContent).toContain(
      `活跃工具 ${planningGating.activeTools.length} 个`,
    );
  });

  it("renders all 4 security & governance guard statuses and expands 15 scenarios", () => {
    render(<HarnessMetricsPanel />);

    const guardsSummary = screen.getByTestId("harness-guards-summary");
    expect(guardsSummary.textContent).toContain("4 / 4 项");

    expect(
      screen.getByTestId("harness-guard-approval-single-use").textContent,
    ).toContain("通过");
    expect(
      screen.getByTestId("harness-guard-compaction-xml-escape").textContent,
    ).toContain("通过");
    expect(
      screen.getByTestId("harness-guard-swarm-lease-traversal").textContent,
    ).toContain("通过");
    expect(
      screen.getByTestId("harness-guard-oscillation-breaker").textContent,
    ).toContain("通过");

    expect(screen.queryByTestId("harness-scenarios-list")).toBeNull();
    fireEvent.click(screen.getByTestId("harness-scenarios-toggle"));

    const list = screen.getByTestId("harness-scenarios-list");
    expect(list).toBeTruthy();
    expect(
      screen.getByTestId("harness-scenario-eval-01-stage-discovery-readonly"),
    ).toBeTruthy();
    expect(
      screen.getByTestId("harness-scenario-eval-15-multica-prompt-and-budget"),
    ).toBeTruthy();
  });
});
