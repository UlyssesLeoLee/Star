#!/usr/bin/env node
// SPDX-License-Identifier: MIT OR Apache-2.0
// Star smoke-test runner (WBS Q1.4).
//
// Usage:
//   node scripts/smoke/run.mjs --target <url> --level build|deploy|prod
//        [--only SM-01,SM-03] [--json out.json] [--junit out.xml]
//        [--retries N] [--retry-delay-ms 30000]
//
// Env (all optional):
//   STAR_SMOKE_EXPECTED_SHA          commit the deployment must report (SM-01)
//   STAR_SMOKE_TOKEN                 bearer token of the dedicated smoke account (SM-05/06)
//   STAR_SMOKE_OAUTH_ALLOWED_HOSTS   extra hosts allowed in OAuth redirect_uri (SM-03)
//   VERCEL_AUTOMATION_BYPASS_SECRET  official Vercel protection bypass for previews
//
// Exit codes: 0 all non-failing, 1 at least one failure, 2 usage error.
// When at least one *hard* check fails the runner also writes
// `hard_failed=true` to $GITHUB_OUTPUT so workflows can decide on rollback.

import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { createContext, runChecks, selectChecks, summarize, toJUnit } from "./checks.mjs";

export function parseArgs(argv) {
  const args = { only: [], retries: 0, retryDelayMs: 30000 };
  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i];
    const next = () => {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith("--")) throw new Error(`missing value for ${key}`);
      i += 1;
      return value;
    };
    switch (key) {
      case "--target":
        args.target = next();
        break;
      case "--level":
        args.level = next();
        break;
      case "--only":
        args.only = next()
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        break;
      case "--json":
        args.json = next();
        break;
      case "--junit":
        args.junit = next();
        break;
      case "--retries":
        args.retries = Number.parseInt(next(), 10);
        break;
      case "--retry-delay-ms":
        args.retryDelayMs = Number.parseInt(next(), 10);
        break;
      default:
        throw new Error(`unknown argument ${key}`);
    }
  }
  if (!args.target) throw new Error("--target is required");
  if (!args.level) throw new Error("--level is required");
  new URL(args.target);
  if (!Number.isInteger(args.retries) || args.retries < 0) throw new Error("--retries must be >= 0");
  return args;
}

function writeFile(path, content) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

const ICON = { pass: "PASS", fail: "FAIL", skip: "SKIP", warn: "WARN" };

async function main() {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(`smoke: ${error.message}`);
    process.exit(2);
  }

  const checks = selectChecks(args.level, args.only);
  const ctx = createContext({ target: args.target, level: args.level, env: process.env });
  console.log(`smoke: ${checks.length} checks · level=${args.level} · target=${ctx.origin}`);

  let results = await runChecks(checks, ctx);
  for (let attempt = 1; attempt <= args.retries && !summarize(results).ok; attempt += 1) {
    const failedIds = results.filter((r) => r.status === "fail").map((r) => r.id);
    console.log(`smoke: retry ${attempt}/${args.retries} for ${failedIds.join(", ")} in ${args.retryDelayMs}ms`);
    await new Promise((resolve) => setTimeout(resolve, args.retryDelayMs));
    const rerun = await runChecks(checks.filter((c) => failedIds.includes(c.id)), ctx);
    results = results.map((r) => rerun.find((x) => x.id === r.id) ?? r);
  }

  for (const r of results) {
    console.log(`  [${ICON[r.status]}] ${r.id} ${r.name} (${r.durationMs}ms) — ${r.detail}`);
    if (r.status === "fail" && r.evidence) console.log(`         evidence: ${JSON.stringify(r.evidence)}`);
  }
  const summary = summarize(results);
  console.log(
    `smoke: ${summary.passed} passed, ${summary.failed} failed, ${summary.warned} warned, ${summary.skipped} skipped`,
  );

  const report = { target: ctx.origin, level: args.level, finishedAt: new Date().toISOString(), summary, results };
  if (args.json) writeFile(args.json, `${JSON.stringify(report, null, 2)}\n`);
  if (args.junit) writeFile(args.junit, toJUnit(results));
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(
      process.env.GITHUB_OUTPUT,
      `ok=${summary.ok}\nhard_failed=${summary.hardFailed.length > 0}\nhard_failed_ids=${summary.hardFailed.join(",")}\n`,
    );
  }
  if (process.env.GITHUB_STEP_SUMMARY) {
    const rows = results.map((r) => `| ${r.id} | ${ICON[r.status]} | ${r.name} | ${String(r.detail).replace(/\|/g, "\\|")} |`);
    appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      `### Smoke (${args.level}) · ${ctx.origin}\n\n| ID | Result | Check | Detail |\n|---|---|---|---|\n${rows.join("\n")}\n\n`,
    );
  }
  process.exit(summary.ok ? 0 : 1);
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith("run.mjs")) {
  await main();
}
