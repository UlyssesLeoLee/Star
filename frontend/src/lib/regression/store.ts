// SPDX-License-Identifier: MIT OR Apache-2.0
// Bounded actor-scoped in-memory ledger & V-Model coverage gate engine (WBS N20).

import crypto from "node:crypto";
import { evictOldestIfFull } from "@/app/api/providers/_shared/apiHelpers";
import {
  REGRESSION_PROJECT_SPEC,
  buildAnomalyBaselines,
  createInitialBaselineCases,
  createInitialFixtures,
} from "./fixtureProject";
import type {
  CoverageGateResult,
  CoverageMetrics,
  FixtureResetEvent,
  LayerCoverageSummary,
  RegressionCase,
  RegressionCasePriority,
  RegressionCaseStatus,
  RegressionFixtureResource,
  RegressionLedgerSnapshot,
  RegressionLedgerSummary,
  RegressionRunLayer,
  RegressionRunRecord,
  TestLayer,
} from "./types";

export const MAX_ACTORS = 512;
export const MAX_CASES_PER_ACTOR = 200;
export const MAX_RUNS_PER_ACTOR = 200;
export const MAX_RESET_EVENTS_PER_ACTOR = 50;
export const DEFAULT_COVERAGE_THRESHOLD_PCT = REGRESSION_PROJECT_SPEC.minCoverageThresholdPct;

export const TEST_LAYERS: readonly TestLayer[] = ["UT", "IT", "ST", "E2E"];
export const REGRESSION_RUN_LAYERS: readonly RegressionRunLayer[] = [
  "UT",
  "IT",
  "ST",
  "E2E",
  "FULL",
];
export const REGRESSION_CASE_STATUSES: readonly RegressionCaseStatus[] = [
  "passing",
  "failing",
  "flaky",
  "quarantined",
];
export const REGRESSION_CASE_PRIORITIES: readonly RegressionCasePriority[] = [
  "P0",
  "P1",
  "P2",
  "P3",
];

interface ActorRegressionBucket {
  cases: RegressionCase[];
  runs: RegressionRunRecord[];
  fixtures: RegressionFixtureResource[];
  resetEvents: FixtureResetEvent[];
  lastResetAt: string | null;
  lastCaseMutationMs: number;
  updatedAtMs: number;
}

const actorBuckets = new Map<string, ActorRegressionBucket>();

/** Test-only helper to clear all actor-scoped regression buckets between test cases. */
export function _resetRegressionStoreForTests(): void {
  actorBuckets.clear();
}

export function isTestLayer(value: unknown): value is TestLayer {
  return typeof value === "string" && (TEST_LAYERS as readonly string[]).includes(value);
}

export function isRegressionRunLayer(value: unknown): value is RegressionRunLayer {
  return typeof value === "string" && (REGRESSION_RUN_LAYERS as readonly string[]).includes(value);
}

export function isRegressionCaseStatus(value: unknown): value is RegressionCaseStatus {
  return (
    typeof value === "string" &&
    (REGRESSION_CASE_STATUSES as readonly string[]).includes(value)
  );
}

export function isRegressionCasePriority(value: unknown): value is RegressionCasePriority {
  return (
    typeof value === "string" &&
    (REGRESSION_CASE_PRIORITIES as readonly string[]).includes(value)
  );
}

function roundPct(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Number(Math.min(100, Math.max(0, value)).toFixed(2));
}

function getOrCreateActorBucket(actorId: string): ActorRegressionBucket {
  const existing = actorBuckets.get(actorId);
  if (existing) {
    existing.updatedAtMs = Date.now();
    return existing;
  }

  evictOldestIfFull(actorBuckets, MAX_ACTORS);

  const nowIso = new Date().toISOString();
  const bucket: ActorRegressionBucket = {
    cases: createInitialBaselineCases(nowIso),
    runs: [],
    fixtures: createInitialFixtures(nowIso),
    resetEvents: [],
    lastResetAt: null,
    lastCaseMutationMs: Date.parse(nowIso),
    updatedAtMs: Date.now(),
  };
  actorBuckets.set(actorId, bucket);
  return bucket;
}

/** Evaluates 4-dimension V8 coverage metrics against the release gate threshold (default 95%). */
export function evaluateCoverageGate(
  metrics: CoverageMetrics,
  threshold = DEFAULT_COVERAGE_THRESHOLD_PCT,
): CoverageGateResult {
  const normalizedThreshold = roundPct(threshold);
  const normalized: CoverageMetrics = {
    statements: roundPct(metrics.statements),
    branches: roundPct(metrics.branches),
    functions: roundPct(metrics.functions),
    lines: roundPct(metrics.lines),
  };

  const keys: Array<keyof CoverageMetrics> = [
    "statements",
    "branches",
    "functions",
    "lines",
  ];
  const failingMetrics = keys.filter((key) => normalized[key] < normalizedThreshold);
  const minMetricPct = roundPct(
    Math.min(
      normalized.statements,
      normalized.branches,
      normalized.functions,
      normalized.lines,
    ),
  );
  const passed = failingMetrics.length === 0;

  return {
    passed,
    thresholdPct: normalizedThreshold,
    minMetricPct,
    metrics: normalized,
    failingMetrics,
    reason: passed
      ? `All 4 coverage metrics meet >= ${normalizedThreshold}% release gate`
      : `Coverage gate blocked: ${failingMetrics.join(", ")} below ${normalizedThreshold}%`,
  };
}

function computeDerivedCoverage(
  cases: readonly RegressionCase[],
  simulatedFailureCaseId?: string,
): {
  coverage: CoverageMetrics;
  totalCases: number;
  passedCases: number;
  failedCases: number;
  flakyCases: number;
  quarantinedCases: number;
} {
  let passedCases = 0;
  let failedCases = 0;
  let flakyCases = 0;
  let quarantinedCases = 0;
  let coverageSum = 0;

  for (const item of cases) {
    const effectiveStatus: RegressionCaseStatus =
      simulatedFailureCaseId && item.id === simulatedFailureCaseId
        ? "failing"
        : item.status;

    if (effectiveStatus === "passing") {
      passedCases += 1;
      coverageSum += item.lastCoveragePct;
    } else if (effectiveStatus === "failing") {
      failedCases += 1;
      coverageSum += Math.min(item.lastCoveragePct, 82);
    } else if (effectiveStatus === "flaky") {
      flakyCases += 1;
      coverageSum += Math.min(item.lastCoveragePct, 94);
    } else {
      quarantinedCases += 1;
      coverageSum += item.lastCoveragePct;
    }
  }

  const totalCases = cases.length;
  if (totalCases === 0) {
    return {
      coverage: { statements: 0, branches: 0, functions: 0, lines: 0 },
      totalCases: 0,
      passedCases: 0,
      failedCases: 0,
      flakyCases: 0,
      quarantinedCases: 0,
    };
  }

  const baseAvg = coverageSum / totalCases;
  const penalty = failedCases > 0 ? Math.max(5.5, failedCases * 4.5) : flakyCases * 1.2;
  const effectiveAvg = baseAvg - penalty;
  const statements = roundPct(effectiveAvg);
  const branches = roundPct(effectiveAvg - 0.8);
  const functions = roundPct(Math.min(100, effectiveAvg + 0.4));
  const lines = roundPct(effectiveAvg - 0.2);

  return {
    coverage: { statements, branches, functions, lines },
    totalCases,
    passedCases,
    failedCases,
    flakyCases,
    quarantinedCases,
  };
}

/** Summarizes case health, per-layer V-Model coverage, and overall release gate status. */
export function summarizeRegressionLedger(
  cases: readonly RegressionCase[],
  runs: readonly RegressionRunRecord[],
  threshold = DEFAULT_COVERAGE_THRESHOLD_PCT,
  lastResetAt: string | null = null,
): { summary: RegressionLedgerSummary; coverageGate: CoverageGateResult } {
  const byLayer = {} as Record<TestLayer, LayerCoverageSummary>;

  let totalCases = 0;
  let passingCases = 0;
  let failingCases = 0;
  let flakyCases = 0;
  let quarantinedCases = 0;
  let latestCaseMutationMs = 0;

  for (const layer of TEST_LAYERS) {
    const layerCases = cases.filter((c) => c.layer === layer);
    let passing = 0;
    let failing = 0;
    let flaky = 0;
    let quarantined = 0;
    let covSum = 0;

    for (const c of layerCases) {
      totalCases += 1;
      const updatedMs = Date.parse(c.updatedAt) || 0;
      if (updatedMs > latestCaseMutationMs) {
        latestCaseMutationMs = updatedMs;
      }

      if (c.status === "passing") {
        passing += 1;
        passingCases += 1;
        covSum += c.lastCoveragePct;
      } else if (c.status === "failing") {
        failing += 1;
        failingCases += 1;
        covSum += Math.min(c.lastCoveragePct, 82);
      } else if (c.status === "flaky") {
        flaky += 1;
        flakyCases += 1;
        covSum += Math.min(c.lastCoveragePct, 94);
      } else {
        quarantined += 1;
        quarantinedCases += 1;
        covSum += c.lastCoveragePct;
      }
    }

    const total = layerCases.length;
    const rawAvg = total > 0 ? covSum / total : 0;
    const layerPenalty = failing > 0 ? Math.max(5.5, failing * 4.5) : 0;
    const avgCoveragePct = roundPct(rawAvg - layerPenalty);
    const passRatePct = total > 0 ? roundPct((passing / total) * 100) : 0;

    byLayer[layer] = {
      layer,
      total,
      passing,
      failing,
      flaky,
      quarantined,
      avgCoveragePct,
      passRatePct,
      meetsThreshold: total > 0 && failing === 0 && avgCoveragePct >= threshold,
    };
  }

  const stTotal = byLayer.ST.total + byLayer.E2E.total;
  const stPassing = byLayer.ST.passing + byLayer.E2E.passing;
  const stE2ePassRatePct = stTotal > 0 ? roundPct((stPassing / stTotal) * 100) : 0;

  const derived = computeDerivedCoverage(cases);
  const latestRun = runs[0];
  const useLatestRun =
    Boolean(latestRun) &&
    failingCases === 0 &&
    (latestRun?.executedAtMs ?? 0) >= latestCaseMutationMs;

  const effectiveMetrics = useLatestRun ? latestRun!.coverage : derived.coverage;
  const coverageGate = evaluateCoverageGate(effectiveMetrics, threshold);
  const gatePassed =
    coverageGate.passed &&
    failingCases === 0 &&
    (!useLatestRun || latestRun!.gatePassed);

  const summary: RegressionLedgerSummary = {
    projectId: REGRESSION_PROJECT_SPEC.id,
    thresholdPct: roundPct(threshold),
    totalCases,
    passingCases,
    failingCases,
    flakyCases,
    quarantinedCases,
    utCoveragePct: byLayer.UT.avgCoveragePct,
    itCoveragePct: byLayer.IT.avgCoveragePct,
    stE2ePassRatePct,
    overallCoverage: coverageGate.metrics,
    gatePassed,
    byLayer,
    totalRuns: runs.length,
    lastRunAt: latestRun?.executedAt ?? null,
    lastResetAt,
  };

  return {
    summary,
    coverageGate: {
      ...coverageGate,
      passed: gatePassed,
      reason:
        failingCases > 0
          ? `Coverage gate blocked: ${failingCases} failing regression case(s)`
          : coverageGate.reason,
    },
  };
}

export function getRegressionLedgerSnapshot(actorId: string): RegressionLedgerSnapshot {
  const bucket = getOrCreateActorBucket(actorId);
  const { summary, coverageGate } = summarizeRegressionLedger(
    bucket.cases,
    bucket.runs,
    REGRESSION_PROJECT_SPEC.minCoverageThresholdPct,
    bucket.lastResetAt,
  );
  const anomalies = buildAnomalyBaselines(bucket.cases, bucket.runs);

  return {
    project: REGRESSION_PROJECT_SPEC,
    summary,
    coverageGate,
    cases: bucket.cases.map((c) => ({ ...c })),
    runs: bucket.runs.map((r) => ({ ...r, coverage: { ...r.coverage } })),
    fixtures: bucket.fixtures.map((f) => ({ ...f })),
    anomalies,
    resetEvents: bucket.resetEvents.map((e) => ({ ...e })),
  };
}

export function listRegressionRuns(actorId: string): RegressionRunRecord[] {
  const bucket = getOrCreateActorBucket(actorId);
  return bucket.runs.map((r) => ({ ...r, coverage: { ...r.coverage } }));
}

export interface CreateRegressionCaseInput {
  layer: TestLayer;
  domain: string;
  title: string;
  targetPath: string;
  expectedInvariant: string;
  priority: RegressionCasePriority;
  lastCoveragePct?: number;
  notes?: string;
}

export function createRegressionCase(
  actorId: string,
  input: CreateRegressionCaseInput,
): {
  case: RegressionCase;
  summary: RegressionLedgerSummary;
  coverageGate: CoverageGateResult;
} {
  const bucket = getOrCreateActorBucket(actorId);
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  const created: RegressionCase = {
    id: `case-${crypto.randomUUID().slice(0, 8)}`,
    projectId: REGRESSION_PROJECT_SPEC.id,
    layer: input.layer,
    domain: input.domain,
    title: input.title,
    targetPath: input.targetPath,
    expectedInvariant: input.expectedInvariant,
    priority: input.priority,
    status: "passing",
    lastCoveragePct: roundPct(input.lastCoveragePct ?? 97.0),
    isBaseline: false,
    isolated: true,
    ...(input.notes ? { notes: input.notes } : {}),
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  bucket.cases.unshift(created);
  if (bucket.cases.length > MAX_CASES_PER_ACTOR) {
    // Evict oldest custom non-baseline case while keeping core baseline specs intact.
    for (let i = bucket.cases.length - 1; i >= 0 && bucket.cases.length > MAX_CASES_PER_ACTOR; i -= 1) {
      if (!bucket.cases[i].isBaseline) {
        bucket.cases.splice(i, 1);
      }
    }
  }
  bucket.lastCaseMutationMs = nowMs;

  const { summary, coverageGate } = summarizeRegressionLedger(
    bucket.cases,
    bucket.runs,
    REGRESSION_PROJECT_SPEC.minCoverageThresholdPct,
    bucket.lastResetAt,
  );
  return {
    case: { ...created },
    summary,
    coverageGate,
  };
}

export interface UpdateRegressionCaseInput {
  status?: RegressionCaseStatus;
  lastCoveragePct?: number;
  notes?: string;
  expectedInvariant?: string;
}

export function updateRegressionCase(
  actorId: string,
  caseId: string,
  patch: UpdateRegressionCaseInput,
):
  | { found: false }
  | {
      found: true;
      case: RegressionCase;
      summary: RegressionLedgerSummary;
      coverageGate: CoverageGateResult;
    } {
  const bucket = getOrCreateActorBucket(actorId);
  const index = bucket.cases.findIndex((item) => item.id === caseId);
  if (index === -1) {
    return { found: false };
  }

  const current = bucket.cases[index];
  const nowMs = Date.now();
  const updated: RegressionCase = {
    ...current,
    ...(patch.status !== undefined ? { status: patch.status } : {}),
    ...(patch.lastCoveragePct !== undefined
      ? { lastCoveragePct: roundPct(patch.lastCoveragePct) }
      : {}),
    ...(patch.notes !== undefined ? { notes: patch.notes } : {}),
    ...(patch.expectedInvariant !== undefined
      ? { expectedInvariant: patch.expectedInvariant }
      : {}),
    updatedAt: new Date(nowMs).toISOString(),
  };
  bucket.cases[index] = updated;
  bucket.lastCaseMutationMs = nowMs;

  const { summary, coverageGate } = summarizeRegressionLedger(
    bucket.cases,
    bucket.runs,
    REGRESSION_PROJECT_SPEC.minCoverageThresholdPct,
    bucket.lastResetAt,
  );

  return {
    found: true,
    case: { ...updated },
    summary,
    coverageGate,
  };
}

export function deleteRegressionCase(
  actorId: string,
  caseId: string,
):
  | { status: "not_found" }
  | { status: "baseline_protected"; case: RegressionCase }
  | {
      status: "deleted";
      deletedId: string;
      summary: RegressionLedgerSummary;
      coverageGate: CoverageGateResult;
    } {
  const bucket = getOrCreateActorBucket(actorId);
  const index = bucket.cases.findIndex((item) => item.id === caseId);
  if (index === -1) {
    return { status: "not_found" };
  }
  const target = bucket.cases[index];
  if (target.isBaseline) {
    return { status: "baseline_protected", case: { ...target } };
  }

  bucket.cases.splice(index, 1);
  bucket.lastCaseMutationMs = Date.now();

  const { summary, coverageGate } = summarizeRegressionLedger(
    bucket.cases,
    bucket.runs,
    REGRESSION_PROJECT_SPEC.minCoverageThresholdPct,
    bucket.lastResetAt,
  );
  return {
    status: "deleted",
    deletedId: caseId,
    summary,
    coverageGate,
  };
}

export interface RecordRegressionRunInput {
  layer?: RegressionRunLayer;
  coverageOverride?: Partial<CoverageMetrics>;
  simulateFailureCaseId?: string;
  notes?: string;
}

export function recordRegressionRun(
  actorId: string,
  input: RecordRegressionRunInput = {},
):
  | {
      ok: true;
      run: RegressionRunRecord;
      coverageGate: CoverageGateResult;
      summary: RegressionLedgerSummary;
    }
  | { ok: false; error: "UNKNOWN_CASE_ID"; message: string } {
  const bucket = getOrCreateActorBucket(actorId);
  const layer: RegressionRunLayer = input.layer ?? "FULL";

  if (input.simulateFailureCaseId) {
    const exists = bucket.cases.some((c) => c.id === input.simulateFailureCaseId);
    if (!exists) {
      return {
        ok: false,
        error: "UNKNOWN_CASE_ID",
        message: `Regression case '${input.simulateFailureCaseId}' was not found in isolated actor ledger.`,
      };
    }
  }

  const scopedCases =
    layer === "FULL"
      ? bucket.cases
      : bucket.cases.filter((c) => c.layer === layer);

  const computed = computeDerivedCoverage(scopedCases, input.simulateFailureCaseId);
  const metrics: CoverageMetrics = {
    statements:
      input.coverageOverride?.statements !== undefined
        ? roundPct(input.coverageOverride.statements)
        : computed.coverage.statements,
    branches:
      input.coverageOverride?.branches !== undefined
        ? roundPct(input.coverageOverride.branches)
        : computed.coverage.branches,
    functions:
      input.coverageOverride?.functions !== undefined
        ? roundPct(input.coverageOverride.functions)
        : computed.coverage.functions,
    lines:
      input.coverageOverride?.lines !== undefined
        ? roundPct(input.coverageOverride.lines)
        : computed.coverage.lines,
  };

  const gate = evaluateCoverageGate(
    metrics,
    REGRESSION_PROJECT_SPEC.minCoverageThresholdPct,
  );
  const gatePassed = gate.passed && computed.failedCases === 0;
  const effectiveGate: CoverageGateResult = {
    ...gate,
    passed: gatePassed,
    reason:
      computed.failedCases > 0 && gate.passed
        ? `Coverage gate blocked: ${computed.failedCases} failing case(s) in ${layer} run`
        : gate.reason,
  };

  const nowMs = Math.max(Date.now(), bucket.lastCaseMutationMs + 1);
  const run: RegressionRunRecord = {
    id: `run-${crypto.randomUUID().slice(0, 8)}`,
    actorId,
    projectId: REGRESSION_PROJECT_SPEC.id,
    layer,
    totalCases: computed.totalCases,
    passedCases: computed.passedCases,
    failedCases: computed.failedCases,
    flakyCases: computed.flakyCases,
    quarantinedCases: computed.quarantinedCases,
    coverage: effectiveGate.metrics,
    gatePassed,
    thresholdPct: REGRESSION_PROJECT_SPEC.minCoverageThresholdPct,
    triggeredBy: actorId,
    ...(input.simulateFailureCaseId
      ? { simulatedFailureCaseId: input.simulateFailureCaseId }
      : {}),
    ...(input.notes ? { notes: input.notes } : {}),
    executedAt: new Date(nowMs).toISOString(),
    executedAtMs: nowMs,
  };

  bucket.runs.unshift(run);
  if (bucket.runs.length > MAX_RUNS_PER_ACTOR) {
    bucket.runs.length = MAX_RUNS_PER_ACTOR;
  }

  const { summary, coverageGate } = summarizeRegressionLedger(
    bucket.cases,
    bucket.runs,
    REGRESSION_PROJECT_SPEC.minCoverageThresholdPct,
    bucket.lastResetAt,
  );

  return {
    ok: true,
    run: { ...run, coverage: { ...run.coverage } },
    coverageGate: effectiveGate.passed === coverageGate.passed ? coverageGate : effectiveGate,
    summary,
  };
}

export function resetIsolatedFixtures(actorId: string): {
  fixtures: RegressionFixtureResource[];
  resetEvent: FixtureResetEvent;
  summary: RegressionLedgerSummary;
  coverageGate: CoverageGateResult;
} {
  const bucket = getOrCreateActorBucket(actorId);
  const nowIso = new Date().toISOString();

  bucket.fixtures = createInitialFixtures(nowIso);
  bucket.lastResetAt = nowIso;

  const resetEvent: FixtureResetEvent = {
    id: `rst-${crypto.randomUUID().slice(0, 8)}`,
    actorId,
    projectId: REGRESSION_PROJECT_SPEC.id,
    workspaceId: REGRESSION_PROJECT_SPEC.workspaceId,
    resetFixtureCount: bucket.fixtures.length,
    productionWriteBlocked: true,
    resetAt: nowIso,
  };
  bucket.resetEvents.unshift(resetEvent);
  if (bucket.resetEvents.length > MAX_RESET_EVENTS_PER_ACTOR) {
    bucket.resetEvents.length = MAX_RESET_EVENTS_PER_ACTOR;
  }

  const { summary, coverageGate } = summarizeRegressionLedger(
    bucket.cases,
    bucket.runs,
    REGRESSION_PROJECT_SPEC.minCoverageThresholdPct,
    bucket.lastResetAt,
  );

  return {
    fixtures: bucket.fixtures.map((f) => ({ ...f })),
    resetEvent: { ...resetEvent },
    summary,
    coverageGate,
  };
}
