#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  CORE_REGRESSION_E2E_SPECS,
  buildVModelReport,
  evaluateCoverageSummary,
  parseCliArgs,
  resolveExistingE2eSpecs,
} from "./coverage_gate_helpers.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..", "..");
const FRONTEND_DIR = path.join(REPO_ROOT, "frontend");
const DEFAULT_UAT_SECRET = "star-uat-mock-session-secret-v1-deterministic";

function printHelp() {
  console.log(`Usage: node scripts/test/run_v_model_coverage.mjs [options]

Options:
  --skip-e2e          Skip Playwright ST/UAT/E2E step
  --skip-rust         Skip Rust unit/coverage step
  --with-llvm-cov     Use cargo llvm-cov when available in Rust step
  --require-rust      Fail instead of skipping if cargo is unavailable
  --port=3119         Isolated local port for Playwright E2E (default: 3119)
  --threshold=95      Minimum V8 coverage % across all 4 metrics (default: 95)
  --report-out=PATH   Write machine-readable JSON summary to PATH
  --help, -h          Show this help message`);
}

function runSubprocess(command, args, options = {}) {
  const started = Date.now();
  const res = spawnSync(command, args, {
    cwd: options.cwd ?? REPO_ROOT,
    env: options.env ?? process.env,
    stdio: options.stdio ?? "inherit",
    shell: process.platform === "win32",
  });
  return {
    ok: res.status === 0,
    status: res.status ?? 1,
    durationMs: Date.now() - started,
    error: res.error ? res.error.message : null,
  };
}

function commandAvailable(cmd, args = ["--version"]) {
  const res = spawnSync(cmd, args, {
    cwd: REPO_ROOT,
    stdio: "ignore",
    shell: process.platform === "win32",
  });
  return res.status === 0;
}

function writeReportIfRequested(reportOut, report) {
  if (!reportOut) return;
  const resolved = path.isAbsolute(reportOut)
    ? reportOut
    : path.resolve(process.cwd(), reportOut);
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  fs.writeFileSync(resolved, `${JSON.stringify(report, null, 2)}\n`, "utf8");
}

function main() {
  let opts;
  try {
    opts = parseCliArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`[v-model-gate] ${err instanceof Error ? err.message : String(err)}`);
    process.exit(2);
  }

  if (opts.help) {
    printHelp();
    process.exit(0);
  }

  const startedAt = new Date().toISOString();
  /** @type {Array<{ name: string; status: "passed" | "failed" | "skipped"; durationMs: number; detail?: string }>} */
  const steps = [];
  let coverageEval = null;

  // Step 1: TypeScript typecheck
  console.log("\n=== Step 1: Frontend Typecheck ===");
  const typecheckRes = runSubprocess("npm", ["run", "typecheck"], { cwd: FRONTEND_DIR });
  steps.push({
    name: "typecheck",
    status: typecheckRes.ok ? "passed" : "failed",
    durationMs: typecheckRes.durationMs,
    detail: typecheckRes.ok ? "tsc --noEmit passed" : `Exited with ${typecheckRes.status}`,
  });

  // Step 2: UT + IT V8 Coverage >= threshold
  if (typecheckRes.ok) {
    console.log(`\n=== Step 2: Frontend UT+IT V8 Coverage (>=${opts.threshold}%) ===`);
    const covRes = runSubprocess("npm", ["run", "test:coverage"], { cwd: FRONTEND_DIR });
    const summaryPath = path.join(FRONTEND_DIR, "coverage", "coverage-summary.json");
    if (fs.existsSync(summaryPath)) {
      try {
        const parsedSummary = JSON.parse(fs.readFileSync(summaryPath, "utf8"));
        coverageEval = evaluateCoverageSummary(parsedSummary, opts.threshold);
      } catch (err) {
        coverageEval = evaluateCoverageSummary(null, opts.threshold);
        coverageEval.error = err instanceof Error ? err.message : String(err);
      }
    } else {
      coverageEval = evaluateCoverageSummary(null, opts.threshold);
      coverageEval.error = `Coverage summary not found at ${summaryPath}`;
    }

    const covOk = covRes.ok && Boolean(coverageEval?.ok);
    const metricsText = coverageEval?.metrics
      ? `stmts=${coverageEval.metrics.statements.pct}% branches=${coverageEval.metrics.branches.pct}% funcs=${coverageEval.metrics.functions.pct}% lines=${coverageEval.metrics.lines.pct}%`
      : coverageEval?.error ?? "no coverage data";
    steps.push({
      name: "frontend_coverage",
      status: covOk ? "passed" : "failed",
      durationMs: covRes.durationMs,
      detail: metricsText,
    });
  } else {
    steps.push({
      name: "frontend_coverage",
      status: "skipped",
      durationMs: 0,
      detail: "Skipped due to typecheck failure",
    });
  }

  // Step 3: Rust unit tests / cargo llvm-cov
  if (opts.skipRust) {
    steps.push({
      name: "rust_tests",
      status: "skipped",
      durationMs: 0,
      detail: "Skipped via --skip-rust",
    });
  } else if (!commandAvailable("cargo", ["--version"])) {
    steps.push({
      name: "rust_tests",
      status: opts.requireRust ? "failed" : "skipped",
      durationMs: 0,
      detail: "cargo not installed",
    });
  } else {
    console.log("\n=== Step 3: Rust Domain & Ops Lib Tests ===");
    const rustEnv = {
      ...process.env,
      CARGO_TARGET_DIR:
        process.env.CARGO_TARGET_DIR || path.join(REPO_ROOT, "target-v-model-cov"),
    };
    const hasLlvmCov = opts.withLlvmCov && commandAvailable("cargo", ["llvm-cov", "--version"]);
    const cargoArgs = hasLlvmCov
      ? [
          "llvm-cov",
          "-p",
          "star-ops",
          "-p",
          "domain-agent",
          "-p",
          "domain-local-runtime",
          "--lib",
          "--summary-only",
        ]
      : [
          "test",
          "-p",
          "star-ops",
          "-p",
          "domain-agent",
          "-p",
          "domain-local-runtime",
          "--lib",
        ];
    const rustRes = runSubprocess("cargo", cargoArgs, {
      cwd: REPO_ROOT,
      env: rustEnv,
    });
    steps.push({
      name: "rust_tests",
      status: rustRes.ok ? "passed" : "failed",
      durationMs: rustRes.durationMs,
      detail: `${hasLlvmCov ? "cargo llvm-cov" : "cargo test"} exited ${rustRes.status}`,
    });
  }

  // Step 4: Playwright ST + UAT + E2E suite on isolated port
  const priorFailed = steps.some((s) => s.status === "failed");
  if (opts.skipE2e) {
    steps.push({
      name: "playwright_e2e",
      status: "skipped",
      durationMs: 0,
      detail: "Skipped via --skip-e2e",
    });
  } else if (priorFailed) {
    steps.push({
      name: "playwright_e2e",
      status: "skipped",
      durationMs: 0,
      detail: "Skipped due to earlier gate failure",
    });
  } else {
    const specs = resolveExistingE2eSpecs(FRONTEND_DIR, CORE_REGRESSION_E2E_SPECS);
    if (specs.length === 0) {
      steps.push({
        name: "playwright_e2e",
        status: "failed",
        durationMs: 0,
        detail: "No Playwright regression specs found",
      });
    } else {
      console.log(`\n=== Step 4: Playwright E2E Suite (${specs.length} specs on port ${opts.port}) ===`);
      const e2eEnv = {
        ...process.env,
        BASE_URL: process.env.BASE_URL || `http://localhost:${opts.port}`,
        UAT_MOCK: process.env.UAT_MOCK || "1",
        STAR_SESSION_SECRET: process.env.STAR_SESSION_SECRET || DEFAULT_UAT_SECRET,
        PLAYWRIGHT_CHANNEL: process.env.PLAYWRIGHT_CHANNEL || "chrome",
      };
      const e2eRes = runSubprocess(
        "npx",
        ["playwright", "test", ...specs, "--project=chromium", "--workers=3"],
        { cwd: FRONTEND_DIR, env: e2eEnv },
      );
      steps.push({
        name: "playwright_e2e",
        status: e2eRes.ok ? "passed" : "failed",
        durationMs: e2eRes.durationMs,
        detail: `${specs.length} specs exited ${e2eRes.status}`,
      });
    }
  }

  const finishedAt = new Date().toISOString();
  const report = buildVModelReport({
    steps,
    coverage: coverageEval,
    port: opts.port,
    startedAt,
    finishedAt,
  });

  writeReportIfRequested(opts.reportOut, report);
  console.log("\n=== V-Model 95% Coverage Gate Summary ===");
  console.log(JSON.stringify(report, null, 2));

  process.exit(report.status === "pass" ? 0 : 1);
}

main();
