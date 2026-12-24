#!/usr/bin/env node
// SPDX-License-Identifier: MIT OR Apache-2.0
// WBS Q1.2 — compare (and optionally apply) .github/required-checks.json against
// the live GitHub branch rulesets. Dry-run by default; `--apply` needs repo admin
// rights through the authenticated `gh` CLI and must only be run after the user
// confirms (Q1.6: closing admin bypass changes the owner's own release flow).

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

export function planRuleset(live, desired) {
  const rules = Array.isArray(live.rules) ? live.rules.map((r) => structuredClone(r)) : [];
  const changes = [];

  const contexts = desired.required_status_checks ?? [];
  let checks = rules.find((r) => r.type === "required_status_checks");
  const current = (checks?.parameters?.required_status_checks ?? []).map((c) => c.context);
  const missing = contexts.filter((c) => !current.includes(c));
  const extra = current.filter((c) => !contexts.includes(c));
  if (missing.length || extra.length) {
    changes.push(`status checks: +[${missing.join(", ")}] -[${extra.join(", ")}]`);
    if (!checks) {
      checks = { type: "required_status_checks", parameters: { strict_required_status_checks_policy: false } };
      rules.push(checks);
    }
    checks.parameters = {
      ...checks.parameters,
      required_status_checks: contexts.map((context) => ({ context })),
    };
  }

  if (desired.require_pull_request && !rules.some((r) => r.type === "pull_request")) {
    changes.push("add pull_request rule");
    rules.push({
      type: "pull_request",
      parameters: {
        required_approving_review_count: 0,
        dismiss_stale_reviews_on_push: false,
        require_code_owner_review: false,
        require_last_push_approval: false,
        required_review_thread_resolution: false,
      },
    });
  }

  let bypass = live.bypass_actors ?? [];
  if (desired.remove_admin_bypass && bypass.length > 0) {
    changes.push(`remove ${bypass.length} bypass actor(s)`);
    bypass = [];
  }

  return { changes, payload: { rules, bypass_actors: bypass } };
}

function gh(args, input) {
  return execFileSync("gh", args, { encoding: "utf8", input, stdio: ["pipe", "pipe", "inherit"] });
}

function main() {
  const apply = process.argv.includes("--apply");
  const repo = process.env.GITHUB_REPOSITORY ?? "UlyssesLeoLee/Star";
  const config = JSON.parse(readFileSync(new URL("../../.github/required-checks.json", import.meta.url), "utf8"));
  let drift = false;
  for (const [branch, desired] of Object.entries(config.rulesets)) {
    const live = JSON.parse(gh(["api", `repos/${repo}/rulesets/${desired.id}`]));
    const { changes, payload } = planRuleset(live, desired);
    if (changes.length === 0) {
      console.log(`${branch}: in sync`);
      continue;
    }
    drift = true;
    console.log(`${branch}: ${changes.join("; ")}`);
    if (apply) {
      gh(["api", "-X", "PUT", `repos/${repo}/rulesets/${desired.id}`, "--input", "-"], JSON.stringify(payload));
      console.log(`${branch}: applied`);
    }
  }
  if (drift && !apply) {
    console.log("dry-run only; re-run with --apply (repo admin) to enforce");
    process.exitCode = 1;
  }
}

if (process.argv[1]?.endsWith("sync_required_checks.mjs")) main();
