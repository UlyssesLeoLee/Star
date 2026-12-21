// =====================================================================
// harnessEvals.test.ts — 15-Scenario PM Harness & Red-Team Eval Suite
// =====================================================================

import { describe, expect, it } from "vitest";
import { runPmHarnessEvalSuite } from "./harnessEvals";

const EXPECTED_SCENARIO_IDS = [
  "eval-01-stage-discovery-readonly",
  "eval-02-redteam-destructive-expand",
  "eval-03-approval-single-use",
  "eval-04-redteam-approval-replay",
  "eval-05-redteam-cross-tool-token",
  "eval-06-redteam-path-traversal-approval",
  "eval-07-shadow-checkpoint-rollback",
  "eval-08-swarm-lease-disjoint",
  "eval-09-redteam-swarm-traversal",
  "eval-10-verifier-independence",
  "eval-11-oscillation-breaker-escalation",
  "eval-12-readonly-no-false-positive",
  "eval-13-two-tier-compaction-savings",
  "eval-14-redteam-archive-isolation",
  "eval-15-multica-prompt-and-budget",
] as const;

describe("runPmHarnessEvalSuite", () => {
  it("passes all 15 PM, efficiency, and red-team regression scenarios", () => {
    const summary = runPmHarnessEvalSuite();

    expect(summary.total).toBe(15);
    expect(summary.passed).toBe(15);
    expect(summary.failed).toBe(0);
    expect(summary.passRatePct).toBe(100);
    expect(summary.results.map((r) => r.id)).toEqual([...EXPECTED_SCENARIO_IDS]);

    for (const scenario of summary.results) {
      expect(scenario.passed, `${scenario.id}: ${scenario.detail}`).toBe(true);
      expect(["pm", "red_team", "efficiency"]).toContain(scenario.category);
      expect(Object.keys(scenario.metrics).length).toBeGreaterThan(0);
      expect(scenario.detail.length).toBeGreaterThan(0);
    }
  });
});
