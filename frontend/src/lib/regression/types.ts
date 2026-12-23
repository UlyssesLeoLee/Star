// SPDX-License-Identifier: MIT OR Apache-2.0
// Isolated Regression Testing Project domain types (WBS N20).

export type TestLayer = "UT" | "IT" | "ST" | "E2E";

export type RegressionRunLayer = TestLayer | "FULL";

export type RegressionCaseStatus = "passing" | "failing" | "flaky" | "quarantined";

export type RegressionCasePriority = "P0" | "P1" | "P2" | "P3";

export interface CoverageMetrics {
  statements: number;
  branches: number;
  functions: number;
  lines: number;
}

export interface CoverageGateResult {
  passed: boolean;
  thresholdPct: number;
  minMetricPct: number;
  metrics: CoverageMetrics;
  failingMetrics: Array<keyof CoverageMetrics>;
  reason: string;
}

export interface RegressionCase {
  id: string;
  projectId: string;
  layer: TestLayer;
  domain: string;
  title: string;
  targetPath: string;
  expectedInvariant: string;
  priority: RegressionCasePriority;
  status: RegressionCaseStatus;
  lastCoveragePct: number;
  isBaseline: boolean;
  isolated: true;
  notes?: string;
  linkedAnomalyId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface RegressionRunRecord {
  id: string;
  actorId: string;
  projectId: string;
  layer: RegressionRunLayer;
  totalCases: number;
  passedCases: number;
  failedCases: number;
  flakyCases: number;
  quarantinedCases: number;
  coverage: CoverageMetrics;
  gatePassed: boolean;
  thresholdPct: number;
  triggeredBy: string;
  simulatedFailureCaseId?: string;
  notes?: string;
  executedAt: string;
  executedAtMs: number;
}

export type RegressionFixtureKind =
  | "git_repo"
  | "task_card"
  | "worktree"
  | "uat_identity"
  | "agent_session"
  | "workspace";

export interface RegressionFixtureResource {
  id: string;
  kind: RegressionFixtureKind;
  name: string;
  identifier: string;
  description: string;
  state: "ready" | "dirty";
  isolated: true;
  canResetSafely: true;
  productionTarget: "none";
  lastResetAt: string;
}

export interface AnomalyBaseline {
  id: string;
  code: string;
  title: string;
  severity: "critical" | "high" | "medium";
  domain: string;
  symptom: string;
  rootCause: string;
  preventionSpecPath: string;
  linkedCaseId: string;
  layer: TestLayer;
  status: "guarded" | "regression_detected";
}

export interface RegressionProjectSpec {
  id: "prj-regression-qa";
  key: "REGQA";
  name: "Star 回归测试专用项目 (Isolated QA)";
  tenantId: "tenant-regression-isolated";
  workspaceId: "ws-regression-qa";
  isolationMode: "strict-isolated";
  productionWriteBlocked: true;
  minCoverageThresholdPct: 95;
  description: string;
}

export interface LayerCoverageSummary {
  layer: TestLayer;
  total: number;
  passing: number;
  failing: number;
  flaky: number;
  quarantined: number;
  avgCoveragePct: number;
  passRatePct: number;
  meetsThreshold: boolean;
}

export interface RegressionLedgerSummary {
  projectId: string;
  thresholdPct: number;
  totalCases: number;
  passingCases: number;
  failingCases: number;
  flakyCases: number;
  quarantinedCases: number;
  utCoveragePct: number;
  itCoveragePct: number;
  stE2ePassRatePct: number;
  overallCoverage: CoverageMetrics;
  gatePassed: boolean;
  byLayer: Record<TestLayer, LayerCoverageSummary>;
  totalRuns: number;
  lastRunAt: string | null;
  lastResetAt: string | null;
}

export interface FixtureResetEvent {
  id: string;
  actorId: string;
  projectId: string;
  workspaceId: string;
  resetFixtureCount: number;
  productionWriteBlocked: true;
  resetAt: string;
}

export interface RegressionLedgerSnapshot {
  project: RegressionProjectSpec;
  summary: RegressionLedgerSummary;
  coverageGate: CoverageGateResult;
  cases: RegressionCase[];
  runs: RegressionRunRecord[];
  fixtures: RegressionFixtureResource[];
  anomalies: AnomalyBaseline[];
  resetEvents: FixtureResetEvent[];
}
