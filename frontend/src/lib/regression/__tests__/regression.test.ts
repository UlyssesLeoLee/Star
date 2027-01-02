// SPDX-License-Identifier: MIT OR Apache-2.0
import { beforeEach, describe, expect, it } from "vitest";
import {
  BASELINE_REGRESSION_CASES,
  HISTORICAL_ANOMALY_BASELINES,
  REGRESSION_FIXTURES,
  REGRESSION_PROJECT_SPEC,
  buildAnomalyBaselines,
  createInitialBaselineCases,
  createInitialFixtures,
  isSafeIsolatedTargetPath,
  referencesProductionScope,
} from "../fixtureProject";
import {
  MAX_ACTORS,
  MAX_CASES_PER_ACTOR,
  MAX_RESET_EVENTS_PER_ACTOR,
  MAX_RUNS_PER_ACTOR,
  _resetRegressionStoreForTests,
  createRegressionCase,
  deleteRegressionCase,
  evaluateCoverageGate,
  getRegressionLedgerSnapshot,
  isRegressionCasePriority,
  isRegressionCaseStatus,
  isRegressionRunLayer,
  isTestLayer,
  listRegressionRuns,
  recordRegressionRun,
  resetIsolatedFixtures,
  summarizeRegressionLedger,
  updateRegressionCase,
} from "../store";

describe("Isolated Regression Project Domain & Fixture Ledger", () => {
  beforeEach(() => {
    _resetRegressionStoreForTests();
  });

  it("defines strict-isolated REGRESSION_PROJECT_SPEC and tagged synthetic fixtures", () => {
    expect(REGRESSION_PROJECT_SPEC.id).toBe("prj-regression-qa");
    expect(REGRESSION_PROJECT_SPEC.key).toBe("REGQA");
    expect(REGRESSION_PROJECT_SPEC.name).toBe("Star 回归测试专用项目 (Isolated QA)");
    expect(REGRESSION_PROJECT_SPEC.tenantId).toBe("tenant-regression-isolated");
    expect(REGRESSION_PROJECT_SPEC.workspaceId).toBe("ws-regression-qa");
    expect(REGRESSION_PROJECT_SPEC.isolationMode).toBe("strict-isolated");
    expect(REGRESSION_PROJECT_SPEC.productionWriteBlocked).toBe(true);
    expect(REGRESSION_PROJECT_SPEC.minCoverageThresholdPct).toBe(95);

    expect(REGRESSION_FIXTURES.length).toBeGreaterThanOrEqual(5);
    for (const fixture of REGRESSION_FIXTURES) {
      expect(fixture.isolated).toBe(true);
      expect(fixture.canResetSafely).toBe(true);
      expect(fixture.productionTarget).toBe("none");
    }
    expect(REGRESSION_FIXTURES.some((f) => f.identifier === "wt-reg-sandbox")).toBe(true);

    const anomalyCodes = HISTORICAL_ANOMALY_BASELINES.map((a) => a.code);
    for (const expectedCode of [
      "UAT-ANO-01",
      "UAT-ANO-02",
      "UAT-ANO-03",
      "UAT-ANO-04",
      "UAT-ANO-05",
      "UAT-ANO-06",
      "UAT-ANO-07",
      "FEISHU-20029",
      "CANVAS-ANO-01",
      "INTEROP-ANO-01",
      "CMDK-ANO-01",
    ]) {
      expect(anomalyCodes).toContain(expectedCode);
    }

    const baselineIds = new Set(BASELINE_REGRESSION_CASES.map((c) => c.id));
    for (const anomaly of HISTORICAL_ANOMALY_BASELINES) {
      expect(baselineIds.has(anomaly.linkedCaseId)).toBe(true);
    }
  });

  it("validates isolation path safety and rejects production scope references", () => {
    expect(isSafeIsolatedTargetPath("frontend/src/lib/regression/__tests__/regression.test.ts")).toBe(true);
    expect(isSafeIsolatedTargetPath("")).toBe(false);
    expect(isSafeIsolatedTargetPath("   ")).toBe(false);
    expect(isSafeIsolatedTargetPath("a".repeat(261))).toBe(false);
    expect(isSafeIsolatedTargetPath("../secret/prod.ts")).toBe(false);
    expect(isSafeIsolatedTargetPath("/etc/passwd")).toBe(false);
    expect(isSafeIsolatedTargetPath("C:\\Windows\\System32\\cmd.exe")).toBe(false);
    expect(isSafeIsolatedTargetPath("\\\\fileserver\\share")).toBe(false);
    expect(isSafeIsolatedTargetPath("src/<script>alert(1)</script>")).toBe(false);

    expect(referencesProductionScope("")).toBe(false);
    expect(referencesProductionScope("prj-regression-qa")).toBe(false);
    expect(referencesProductionScope("ws-regression-qa")).toBe(false);
    expect(referencesProductionScope("tenant-regression-isolated")).toBe(false);
    expect(referencesProductionScope("REGQA")).toBe(false);
    expect(referencesProductionScope("prod")).toBe(true);
    expect(referencesProductionScope("production")).toBe(true);
    expect(referencesProductionScope("prod-cluster-1")).toBe(true);
    expect(referencesProductionScope("tenant-default")).toBe(true);
    expect(referencesProductionScope("ws-default")).toBe(true);
    expect(referencesProductionScope("prj-prod-main")).toBe(true);
    expect(referencesProductionScope("services/prod/db")).toBe(true);
    expect(referencesProductionScope("regression-qa-sandbox")).toBe(false);
  });

  it("validates enum type guards accurately", () => {
    expect(isTestLayer("UT")).toBe(true);
    expect(isTestLayer("E2E")).toBe(true);
    expect(isTestLayer("FULL")).toBe(false);
    expect(isTestLayer(123)).toBe(false);

    expect(isRegressionRunLayer("FULL")).toBe(true);
    expect(isRegressionRunLayer("IT")).toBe(true);
    expect(isRegressionRunLayer("UNKNOWN")).toBe(false);

    expect(isRegressionCaseStatus("passing")).toBe(true);
    expect(isRegressionCaseStatus("quarantined")).toBe(true);
    expect(isRegressionCaseStatus("pending")).toBe(false);

    expect(isRegressionCasePriority("P0")).toBe(true);
    expect(isRegressionCasePriority("P3")).toBe(true);
    expect(isRegressionCasePriority("P9")).toBe(false);
  });

  it("evaluates >= 95% 4-dimension V8 coverage gate with boundary precision", () => {
    const exactPass = evaluateCoverageGate({
      statements: 95,
      branches: 95,
      functions: 95,
      lines: 95,
    });
    expect(exactPass.passed).toBe(true);
    expect(exactPass.failingMetrics).toEqual([]);
    expect(exactPass.minMetricPct).toBe(95);
    expect(exactPass.reason).toContain("meet >= 95%");

    const belowThreshold = evaluateCoverageGate({
      statements: 96.4,
      branches: 94.99,
      functions: 98.1,
      lines: 93.2,
    });
    expect(belowThreshold.passed).toBe(false);
    expect(belowThreshold.failingMetrics).toEqual(["branches", "lines"]);
    expect(belowThreshold.minMetricPct).toBe(93.2);
    expect(belowThreshold.reason).toContain("branches, lines");

    const clamped = evaluateCoverageGate(
      {
        statements: 120,
        branches: -5,
        functions: Number.NaN,
        lines: 90,
      },
      90,
    );
    expect(clamped.metrics).toEqual({
      statements: 100,
      branches: 0,
      functions: 0,
      lines: 90,
    });
    expect(clamped.passed).toBe(false);
    expect(clamped.failingMetrics).toEqual(["branches", "functions"]);
  });

  it("summarizes empty, passing, flaky, quarantined, and failing ledgers deterministically", () => {
    const emptySummary = summarizeRegressionLedger([], [], 95, null);
    expect(emptySummary.summary.totalCases).toBe(0);
    expect(emptySummary.summary.utCoveragePct).toBe(0);
    expect(emptySummary.summary.stE2ePassRatePct).toBe(0);
    expect(emptySummary.coverageGate.passed).toBe(false);

    const baseCases = createInitialBaselineCases("2026-12-23T00:00:00.000Z");
    const healthySummary = summarizeRegressionLedger(baseCases, [], 95, null);
    expect(healthySummary.summary.gatePassed).toBe(true);
    expect(healthySummary.summary.utCoveragePct).toBeGreaterThanOrEqual(95);
    expect(healthySummary.summary.itCoveragePct).toBeGreaterThanOrEqual(95);
    expect(healthySummary.summary.stE2ePassRatePct).toBe(100);

    const mixedCases = baseCases.map((c, idx) => {
      if (idx === 0) return { ...c, status: "failing" as const };
      if (idx === 1) return { ...c, status: "flaky" as const };
      if (idx === 2) return { ...c, status: "quarantined" as const };
      return c;
    });
    const degraded = summarizeRegressionLedger(mixedCases, [], 95, "2026-12-23T01:00:00.000Z");
    expect(degraded.summary.failingCases).toBe(1);
    expect(degraded.summary.flakyCases).toBe(1);
    expect(degraded.summary.quarantinedCases).toBe(1);
    expect(degraded.summary.gatePassed).toBe(false);
    expect(degraded.coverageGate.reason).toContain("1 failing regression case");
    expect(degraded.summary.lastResetAt).toBe("2026-12-23T01:00:00.000Z");

    const flakyOnly = baseCases.map((c, idx) =>
      idx === 0 ? { ...c, status: "flaky" as const } : c,
    );
    const flakySummary = summarizeRegressionLedger(flakyOnly, []);
    expect(flakySummary.summary.flakyCases).toBe(1);
    expect(flakySummary.summary.failingCases).toBe(0);
  });

  it("enforces actor isolation, baseline protection, CRUD, run recording, and anomaly reaction", () => {
    const aliceSnap = getRegressionLedgerSnapshot("alice");
    expect(aliceSnap.project.id).toBe("prj-regression-qa");
    expect(aliceSnap.cases.length).toBe(BASELINE_REGRESSION_CASES.length);
    expect(aliceSnap.runs).toEqual([]);
    expect(aliceSnap.fixtures).toHaveLength(REGRESSION_FIXTURES.length);

    // Create custom case for Alice
    const created = createRegressionCase("alice", {
      layer: "IT",
      domain: "regression-api",
      title: "自定义回归用例",
      targetPath: "frontend/src/app/api/regression-project/__tests__/custom.test.ts",
      expectedInvariant: "自定义用例仅归属 Alice 租户沙盒",
      priority: "P0",
      notes: "initial note",
    });
    expect(created.case.isBaseline).toBe(false);
    expect(created.case.isolated).toBe(true);
    expect(created.case.notes).toBe("initial note");

    // Bob must NOT see Alice's custom case
    const bobSnap = getRegressionLedgerSnapshot("bob");
    expect(bobSnap.cases.some((c) => c.id === created.case.id)).toBe(false);

    // Update non-existent case returns found: false
    expect(updateRegressionCase("alice", "case-missing", { status: "failing" })).toEqual({
      found: false,
    });

    // Update custom case to failing -> gate blocks
    const updated = updateRegressionCase("alice", created.case.id, {
      status: "failing",
      lastCoveragePct: 91.5,
      notes: "reproduced failure",
      expectedInvariant: "updated invariant",
    });
    expect(updated.found).toBe(true);
    if (updated.found) {
      expect(updated.case.status).toBe("failing");
      expect(updated.case.notes).toBe("reproduced failure");
      expect(updated.summary.gatePassed).toBe(false);
    }

    // Baseline deletion is protected
    const baseDelete = deleteRegressionCase("alice", "case-base-ut-reg");
    expect(baseDelete.status).toBe("baseline_protected");

    // Missing deletion returns not_found
    expect(deleteRegressionCase("alice", "case-does-not-exist")).toEqual({
      status: "not_found",
    });

    // Delete custom case succeeds and restores gate
    const deleted = deleteRegressionCase("alice", created.case.id);
    expect(deleted.status).toBe("deleted");
    if (deleted.status === "deleted") {
      expect(deleted.summary.gatePassed).toBe(true);
    }

    // Record simulated failure run on anomaly-linked case
    const badRun = recordRegressionRun("alice", {
      layer: "FULL",
      simulateFailureCaseId: "unknown-case-id",
    });
    expect(badRun.ok).toBe(false);

    const simRun = recordRegressionRun("alice", {
      layer: "FULL",
      simulateFailureCaseId: "case-base-it-feishu",
      notes: "simulate 20029 regression",
    });
    expect(simRun.ok).toBe(true);
    if (simRun.ok) {
      expect(simRun.run.gatePassed).toBe(false);
      expect(simRun.run.failedCases).toBe(1);
      expect(simRun.summary.gatePassed).toBe(false);
    }

    // Anomaly FEISHU-20029 should reflect regression_detected
    const afterSimSnap = getRegressionLedgerSnapshot("alice");
    const feishuAnomaly = afterSimSnap.anomalies.find((a) => a.code === "FEISHU-20029");
    expect(feishuAnomaly?.status).toBe("regression_detected");

    // Clean UT run + FULL run
    const utRun = recordRegressionRun("alice", {
      layer: "UT",
      coverageOverride: { statements: 98, branches: 96, functions: 99, lines: 98 },
    });
    expect(utRun.ok).toBe(true);
    if (utRun.ok) {
      expect(utRun.run.gatePassed).toBe(true);
      expect(utRun.coverageGate.passed).toBe(true);
    }

    expect(listRegressionRuns("alice")).toHaveLength(2);
    expect(listRegressionRuns("bob")).toHaveLength(0);

    // Anomaly dynamically detects failing linked case status & handles empty cases gracefully
    expect(buildAnomalyBaselines([], []).every((a) => a.status === "guarded")).toBe(true);
    updateRegressionCase("alice", "case-base-ut-i18n", { status: "failing" });
    const anomalies = buildAnomalyBaselines(
      getRegressionLedgerSnapshot("alice").cases,
      listRegressionRuns("alice"),
    );
    expect(anomalies.find((a) => a.code === "UAT-ANO-06")?.status).toBe("regression_detected");
  });

  it("resets isolated fixtures safely without altering production data and bounds all maps", () => {
    const resetResult = resetIsolatedFixtures("actor-bounds");
    expect(resetResult.fixtures).toHaveLength(REGRESSION_FIXTURES.length);
    expect(resetResult.resetEvent.productionWriteBlocked).toBe(true);
    expect(resetResult.resetEvent.workspaceId).toBe("ws-regression-qa");

    // Exercise reset event bound
    for (let i = 0; i < MAX_RESET_EVENTS_PER_ACTOR + 5; i += 1) {
      resetIsolatedFixtures("actor-bounds");
    }
    expect(getRegressionLedgerSnapshot("actor-bounds").resetEvents).toHaveLength(
      MAX_RESET_EVENTS_PER_ACTOR,
    );

    // Exercise MAX_CASES_PER_ACTOR bound while preserving baselines
    for (let i = 0; i < MAX_CASES_PER_ACTOR + 5; i += 1) {
      createRegressionCase("actor-bounds", {
        layer: "UT",
        domain: "bounds",
        title: `Case ${i}`,
        targetPath: `frontend/src/lib/regression/__tests__/case-${i}.test.ts`,
        expectedInvariant: "bounded",
        priority: "P2",
      });
    }
    const snapAfterCases = getRegressionLedgerSnapshot("actor-bounds");
    expect(snapAfterCases.cases.length).toBeLessThanOrEqual(MAX_CASES_PER_ACTOR);
    expect(snapAfterCases.cases.filter((c) => c.isBaseline).length).toBe(
      BASELINE_REGRESSION_CASES.length,
    );

    // Exercise MAX_RUNS_PER_ACTOR bound
    for (let i = 0; i < MAX_RUNS_PER_ACTOR + 5; i += 1) {
      recordRegressionRun("actor-bounds", { layer: "UT" });
    }
    expect(listRegressionRuns("actor-bounds")).toHaveLength(MAX_RUNS_PER_ACTOR);

    // Exercise MAX_ACTORS bound eviction
    for (let i = 0; i < MAX_ACTORS + 5; i += 1) {
      getRegressionLedgerSnapshot(`actor-evict-${i}`);
    }
    // Oldest actor evicted cleanly; newest actor exists
    expect(getRegressionLedgerSnapshot(`actor-evict-${MAX_ACTORS + 4}`).project.id).toBe(
      "prj-regression-qa",
    );

    const freshFixtures = createInitialFixtures("2026-12-23T12:00:00.000Z");
    expect(freshFixtures.every((f) => f.state === "ready" && f.lastResetAt === "2026-12-23T12:00:00.000Z")).toBe(true);
  });
});
