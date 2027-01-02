import fs from "node:fs";
import path from "node:path";

export const DEFAULT_PORT = 3119;
export const DEFAULT_COVERAGE_THRESHOLD = 95;

export const CORE_REGRESSION_E2E_SPECS = [
  "e2e/geometric-invariants-e2e.spec.ts",
  "e2e/canvas-interaction-gate.spec.ts",
  "e2e/cross-module-collaboration-gate.spec.ts",
  "e2e/system-requirements-acceptance.spec.ts",
  "e2e/harness-security-e2e.spec.ts",
  "e2e/live-prod-contract.spec.ts",
  "e2e/uat-business-acceptance.spec.ts",
  "e2e/team-redesign-e2e.spec.ts",
  "e2e/v-model-coverage-gate.spec.ts",
  "e2e/regression-project-e2e.spec.ts",
  "e2e/ops-super-admin-e2e.spec.ts",
];

/**
 * Parses CLI flags for `run_v_model_coverage.mjs`.
 * @param {string[]} argv
 */
export function parseCliArgs(argv) {
  const options = {
    skipE2e: false,
    skipRust: false,
    withLlvmCov: false,
    requireRust: false,
    port: DEFAULT_PORT,
    threshold: DEFAULT_COVERAGE_THRESHOLD,
    reportOut: null,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") {
      options.help = true;
    } else if (arg === "--skip-e2e") {
      options.skipE2e = true;
    } else if (arg === "--skip-rust") {
      options.skipRust = true;
    } else if (arg === "--with-llvm-cov") {
      options.withLlvmCov = true;
    } else if (arg === "--require-rust") {
      options.requireRust = true;
    } else if (arg.startsWith("--port=")) {
      options.port = parseStrictPort(arg.slice("--port=".length));
    } else if (arg === "--port") {
      options.port = parseStrictPort(argv[++i]);
    } else if (arg.startsWith("--threshold=")) {
      options.threshold = parseStrictThreshold(arg.slice("--threshold=".length));
    } else if (arg === "--threshold") {
      options.threshold = parseStrictThreshold(argv[++i]);
    } else if (arg.startsWith("--report-out=")) {
      options.reportOut = requireNonEmptyValue("--report-out", arg.slice("--report-out=".length));
    } else if (arg === "--report-out") {
      options.reportOut = requireNonEmptyValue("--report-out", argv[++i]);
    } else {
      throw new Error(`Unknown CLI argument: ${arg}`);
    }
  }

  return options;
}

/**
 * @param {string | undefined} raw
 * @returns {number}
 */
function parseStrictPort(raw) {
  if (!raw || !/^\d+$/.test(raw.trim())) {
    throw new Error(`Invalid --port value: ${raw ?? ""}`);
  }
  const port = Number.parseInt(raw.trim(), 10);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Port out of range (1..65535): ${raw}`);
  }
  return port;
}

/**
 * @param {string | undefined} raw
 * @returns {number}
 */
function parseStrictThreshold(raw) {
  if (raw === undefined || raw.trim() === "") {
    throw new Error("Missing --threshold value");
  }
  const value = Number(raw.trim());
  if (!Number.isFinite(value) || value < 0 || value > 100) {
    throw new Error(`Threshold out of range (0..100): ${raw}`);
  }
  return value;
}

/**
 * @param {string} flag
 * @param {string | undefined} raw
 * @returns {string}
 */
function requireNonEmptyValue(flag, raw) {
  const trimmed = raw?.trim() ?? "";
  if (!trimmed) {
    throw new Error(`Missing value for ${flag}`);
  }
  return trimmed;
}

/**
 * Evaluates a Vitest `coverage-summary.json` object against the minimum metric threshold.
 * @param {Record<string, any> | null | undefined} summary
 * @param {number} threshold
 */
export function evaluateCoverageSummary(summary, threshold = DEFAULT_COVERAGE_THRESHOLD) {
  if (!summary || typeof summary !== "object" || !summary.total || typeof summary.total !== "object") {
    return {
      ok: false,
      threshold,
      metrics: null,
      failingMetrics: ["statements", "branches", "functions", "lines"],
      failingFiles: [],
      error: "Missing or invalid coverage summary total block",
    };
  }

  const metricKeys = ["statements", "branches", "functions", "lines"];
  /** @type {Record<string, { pct: number; covered: number; total: number }>} */
  const metrics = {};
  /** @type {string[]} */
  const failingMetrics = [];

  for (const key of metricKeys) {
    const entry = summary.total[key];
    const pct = typeof entry?.pct === "number" && Number.isFinite(entry.pct) ? entry.pct : 0;
    const covered = typeof entry?.covered === "number" ? entry.covered : 0;
    const total = typeof entry?.total === "number" ? entry.total : 0;
    metrics[key] = { pct, covered, total };
    if (pct < threshold) {
      failingMetrics.push(key);
    }
  }

  /** @type {Array<{ file: string; statements: number; branches: number; functions: number; lines: number }>} */
  const failingFiles = [];
  for (const [filePath, data] of Object.entries(summary)) {
    if (filePath === "total" || !data || typeof data !== "object") continue;
    const fileStmts = typeof data.statements?.pct === "number" ? data.statements.pct : 0;
    const fileBranches = typeof data.branches?.pct === "number" ? data.branches.pct : 0;
    const fileFuncs = typeof data.functions?.pct === "number" ? data.functions.pct : 0;
    const fileLines = typeof data.lines?.pct === "number" ? data.lines.pct : 0;
    if (
      fileStmts < threshold ||
      fileBranches < threshold ||
      fileFuncs < threshold ||
      fileLines < threshold
    ) {
      failingFiles.push({
        file: filePath,
        statements: fileStmts,
        branches: fileBranches,
        functions: fileFuncs,
        lines: fileLines,
      });
    }
  }

  return {
    ok: failingMetrics.length === 0,
    threshold,
    metrics,
    failingMetrics,
    failingFiles,
    error: null,
  };
}

/**
 * Resolves existing Playwright spec files inside `frontendDir`.
 * @param {string} frontendDir
 * @param {readonly string[]} candidateSpecs
 * @returns {string[]}
 */
export function resolveExistingE2eSpecs(frontendDir, candidateSpecs = CORE_REGRESSION_E2E_SPECS) {
  return candidateSpecs.filter((spec) => fs.existsSync(path.join(frontendDir, spec)));
}

/**
 * Builds the machine-readable JSON summary emitted by `run_v_model_coverage.mjs`.
 * @param {{
 *   steps: Array<{ name: string; status: "passed" | "failed" | "skipped"; durationMs: number; detail?: string }>;
 *   coverage: ReturnType<typeof evaluateCoverageSummary> | null;
 *   port: number;
 *   startedAt: string;
 *   finishedAt: string;
 * }} input
 */
export function buildVModelReport(input) {
  const allPassed = input.steps.every((s) => s.status !== "failed");
  const totalDurationMs = input.steps.reduce((acc, s) => acc + s.durationMs, 0);
  return {
    schemaVersion: "1.0",
    status: allPassed ? "pass" : "fail",
    startedAt: input.startedAt,
    finishedAt: input.finishedAt,
    durationMs: totalDurationMs,
    port: input.port,
    coverage: input.coverage,
    steps: input.steps,
  };
}
