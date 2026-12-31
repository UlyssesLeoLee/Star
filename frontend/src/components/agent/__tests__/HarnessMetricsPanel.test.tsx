// =====================================================================
// HarnessMetricsPanel.test.tsx — N16.1 Harness Observability UI Tests
// =====================================================================
import { beforeEach, describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { HarnessMetricsPanel } from "@/components/agent/HarnessMetricsPanel";
import {
  DEFAULT_PM_TOOL_CATALOG,
  selectToolsForStage,
} from "@/lib/agent/toolGating";
import {
  recordHarnessTelemetryEvent,
  useHarnessTelemetryStore,
} from "@/lib/agent/harnessRuntimeGuard";

describe("HarnessMetricsPanel", () => {
  beforeEach(() => {
    useHarnessTelemetryStore.getState().resetTelemetry();
  });

  it("renders the 20-scenario eval summary and planning tool gating token savings", () => {
    render(<HarnessMetricsPanel />);

    const panel = screen.getByTestId("harness-metrics-panel");
    expect(panel).toBeTruthy();

    const evalCard = screen.getByTestId("harness-eval-pass-rate");
    expect(evalCard.textContent).toContain("20 / 20");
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

  it("renders all 6 security & governance guard statuses, live telemetry, and expands 20 scenarios", () => {
    recordHarnessTelemetryEvent("guarded_run", "langgraph", "Completed guarded run", 420);
    recordHarnessTelemetryEvent("lock_conflict", "kanban", "Blocked concurrent move");

    render(<HarnessMetricsPanel />);

    const guardsSummary = screen.getByTestId("harness-guards-summary");
    expect(guardsSummary.textContent).toContain("6 / 6 项");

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
    expect(
      screen.getByTestId("harness-guard-concurrency-lease-lock").textContent,
    ).toContain("通过");
    expect(
      screen.getByTestId("harness-guard-budget-breaker").textContent,
    ).toContain("通过");

    const liveCard = screen.getByTestId("harness-live-telemetry");
    expect(liveCard.textContent).toContain("420");
    expect(liveCard.textContent).toContain("[kanban]");

    expect(screen.queryByTestId("harness-scenarios-list")).toBeNull();
    fireEvent.click(screen.getByTestId("harness-scenarios-toggle"));

    const list = screen.getByTestId("harness-scenarios-list");
    expect(list).toBeTruthy();
    expect(
      screen.getByTestId("harness-scenario-eval-01-stage-discovery-readonly"),
    ).toBeTruthy();
    expect(
      screen.getByTestId("harness-scenario-eval-20-pm-office-a2a-deterministic-handoff"),
    ).toBeTruthy();
  });
});
