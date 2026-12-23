import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import {
  DEFAULT_COVERAGE_THRESHOLD,
  DEFAULT_PORT,
  buildVModelReport,
  evaluateCoverageSummary,
  parseCliArgs,
  resolveExistingE2eSpecs,
} from "../coverage_gate_helpers.mjs";

describe("coverage_gate_helpers", () => {
  it("parses default and explicit CLI flags accurately", () => {
    const defaults = parseCliArgs([]);
    assert.deepEqual(defaults, {
      skipE2e: false,
      skipRust: false,
      withLlvmCov: false,
      requireRust: false,
      port: DEFAULT_PORT,
      threshold: DEFAULT_COVERAGE_THRESHOLD,
      reportOut: null,
      help: false,
    });

    const parsed = parseCliArgs([
      "--skip-e2e",
      "--skip-rust",
      "--with-llvm-cov",
      "--require-rust",
      "--port=3220",
      "--threshold=96.5",
      "--report-out=tmp/report.json",
    ]);
    assert.equal(parsed.skipE2e, true);
    assert.equal(parsed.skipRust, true);
    assert.equal(parsed.withLlvmCov, true);
    assert.equal(parsed.requireRust, true);
    assert.equal(parsed.port, 3220);
    assert.equal(parsed.threshold, 96.5);
    assert.equal(parsed.reportOut, "tmp/report.json");

    const spaceFlags = parseCliArgs(["--port", "3115", "--threshold", "95", "--report-out", "out.json", "--help"]);
    assert.equal(spaceFlags.port, 3115);
    assert.equal(spaceFlags.threshold, 95);
    assert.equal(spaceFlags.reportOut, "out.json");
    assert.equal(spaceFlags.help, true);
  });

  it("rejects invalid port, threshold, missing report-out, and unknown flags", () => {
    assert.throws(() => parseCliArgs(["--port=0"]), /Port out of range/);
    assert.throws(() => parseCliArgs(["--port=abc"]), /Invalid --port/);
    assert.throws(() => parseCliArgs(["--threshold=101"]), /Threshold out of range/);
    assert.throws(() => parseCliArgs(["--report-out="]), /Missing value/);
    assert.throws(() => parseCliArgs(["--bogus"]), /Unknown CLI argument/);
  });

  it("evaluates coverage-summary.json against 95% threshold and flags failing files", () => {
    const passing = evaluateCoverageSummary({
      total: {
        statements: { pct: 96.2, covered: 962, total: 1000 },
        branches: { pct: 95.1, covered: 475, total: 500 },
        functions: { pct: 97.5, covered: 195, total: 200 },
        lines: { pct: 96.8, covered: 968, total: 1000 },
      },
      "src/lib/authCookie.ts": {
        statements: { pct: 100 },
        branches: { pct: 100 },
        functions: { pct: 100 },
        lines: { pct: 100 },
      },
    });
    assert.equal(passing.ok, true);
    assert.deepEqual(passing.failingMetrics, []);
    assert.deepEqual(passing.failingFiles, []);

    const failing = evaluateCoverageSummary({
      total: {
        statements: { pct: 95.0, covered: 95, total: 100 },
        branches: { pct: 94.9, covered: 949, total: 1000 },
        functions: { pct: 96.0, covered: 96, total: 100 },
        lines: { pct: 93.0, covered: 93, total: 100 },
      },
      "src/lib/auth.ts": {
        statements: { pct: 96 },
        branches: { pct: 91 },
        functions: { pct: 95 },
        lines: { pct: 96 },
      },
    });
    assert.equal(failing.ok, false);
    assert.deepEqual(failing.failingMetrics, ["branches", "lines"]);
    assert.equal(failing.failingFiles.length, 1);
    assert.equal(failing.failingFiles[0].file, "src/lib/auth.ts");

    const invalid = evaluateCoverageSummary(null);
    assert.equal(invalid.ok, false);
    assert.ok(invalid.error);
  });

  it("filters only existing E2E specs and builds a pass/fail V-model report", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "star-vmodel-specs-"));
    try {
      fs.mkdirSync(path.join(tmpDir, "e2e"), { recursive: true });
      fs.writeFileSync(path.join(tmpDir, "e2e", "a.spec.ts"), "");
      const found = resolveExistingE2eSpecs(tmpDir, ["e2e/a.spec.ts", "e2e/missing.spec.ts"]);
      assert.deepEqual(found, ["e2e/a.spec.ts"]);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }

    const passReport = buildVModelReport({
      steps: [
        { name: "typecheck", status: "passed", durationMs: 100 },
        { name: "rust_tests", status: "skipped", durationMs: 0 },
      ],
      coverage: null,
      port: 3119,
      startedAt: "2026-12-23T00:00:00.000Z",
      finishedAt: "2026-12-23T00:00:01.000Z",
    });
    assert.equal(passReport.status, "pass");
    assert.equal(passReport.durationMs, 100);

    const failReport = buildVModelReport({
      steps: [{ name: "frontend_coverage", status: "failed", durationMs: 250 }],
      coverage: null,
      port: 3119,
      startedAt: "2026-12-23T00:00:00.000Z",
      finishedAt: "2026-12-23T00:00:01.000Z",
    });
    assert.equal(failReport.status, "fail");
  });
});
