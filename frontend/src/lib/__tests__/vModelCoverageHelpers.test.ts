import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_COVERAGE_THRESHOLD,
  DEFAULT_PORT,
  buildVModelReport,
  evaluateCoverageSummary,
  parseCliArgs,
  resolveExistingE2eSpecs,
} from "../../../../scripts/test/coverage_gate_helpers.mjs";

describe("V-Model coverage gate orchestrator helpers", () => {
  it("parses CLI options and validates ports, thresholds, and report-out", () => {
    const defaults = parseCliArgs([]);
    expect(defaults.port).toBe(DEFAULT_PORT);
    expect(defaults.threshold).toBe(DEFAULT_COVERAGE_THRESHOLD);
    expect(defaults.skipE2e).toBe(false);
    expect(defaults.skipRust).toBe(false);

    const parsed = parseCliArgs([
      "--skip-e2e",
      "--skip-rust",
      "--port=3119",
      "--report-out=coverage/gate-report.json",
    ]);
    expect(parsed.skipE2e).toBe(true);
    expect(parsed.skipRust).toBe(true);
    expect(parsed.port).toBe(3119);
    expect(parsed.reportOut).toBe("coverage/gate-report.json");

    expect(() => parseCliArgs(["--port=70000"])).toThrow(/Port out of range/);
    expect(() => parseCliArgs(["--threshold=-1"])).toThrow(/Threshold out of range/);
    expect(() => parseCliArgs(["--unknown-flag"])).toThrow(/Unknown CLI argument/);
  });

  it("evaluates coverage-summary.json metrics and identifies below-threshold files", () => {
    const okRes = evaluateCoverageSummary({
      total: {
        statements: { pct: 96, covered: 96, total: 100 },
        branches: { pct: 95.5, covered: 191, total: 200 },
        functions: { pct: 98, covered: 49, total: 50 },
        lines: { pct: 97, covered: 97, total: 100 },
      },
      "src/lib/auth.ts": {
        statements: { pct: 97 },
        branches: { pct: 96 },
        functions: { pct: 100 },
        lines: { pct: 97 },
      },
    });
    expect(okRes.ok).toBe(true);
    expect(okRes.failingMetrics).toEqual([]);
    expect(okRes.failingFiles).toEqual([]);

    const failRes = evaluateCoverageSummary({
      total: {
        statements: { pct: 94.5, covered: 189, total: 200 },
        branches: { pct: 95.0, covered: 95, total: 100 },
        functions: { pct: 92.0, covered: 46, total: 50 },
        lines: { pct: 95.0, covered: 95, total: 100 },
      },
    });
    expect(failRes.ok).toBe(false);
    expect(failRes.failingMetrics).toEqual(["statements", "functions"]);
  });

  it("resolves existing E2E specs and constructs final V-model report", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "v-model-vitest-"));
    try {
      fs.mkdirSync(path.join(tmp, "e2e"), { recursive: true });
      fs.writeFileSync(path.join(tmp, "e2e", "v-model-coverage-gate.spec.ts"), "");
      expect(
        resolveExistingE2eSpecs(tmp, ["e2e/v-model-coverage-gate.spec.ts", "e2e/nonexistent.spec.ts"]),
      ).toEqual(["e2e/v-model-coverage-gate.spec.ts"]);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }

    const report = buildVModelReport({
      steps: [{ name: "typecheck", status: "passed", durationMs: 420 }],
      coverage: evaluateCoverageSummary(undefined),
      port: 3119,
      startedAt: "2026-12-23T00:00:00.000Z",
      finishedAt: "2026-12-23T00:00:01.000Z",
    });
    expect(report.status).toBe("pass");
    expect(report.coverage?.ok).toBe(false);
  });
});
