// node --test scripts/ci/__tests__/sync_required_checks.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { planRuleset } from "../sync_required_checks.mjs";

const live = {
  bypass_actors: [{ actor_id: 5, actor_type: "RepositoryRole", bypass_mode: "always" }],
  rules: [
    { type: "deletion" },
    {
      type: "required_status_checks",
      parameters: {
        strict_required_status_checks_policy: false,
        required_status_checks: [{ context: "CI gate (required)" }, { context: "Old check" }],
      },
    },
  ],
};

test("adds missing checks, removes extra ones and drops admin bypass", () => {
  const { changes, payload } = planRuleset(live, {
    required_status_checks: ["CI gate (required)", "Smoke / deploy"],
    remove_admin_bypass: true,
  });
  assert.equal(changes.length, 2);
  assert.match(changes[0], /\+\[Smoke \/ deploy\] -\[Old check\]/);
  const rule = payload.rules.find((r) => r.type === "required_status_checks");
  assert.deepEqual(
    rule.parameters.required_status_checks.map((c) => c.context),
    ["CI gate (required)", "Smoke / deploy"],
  );
  assert.equal(rule.parameters.strict_required_status_checks_policy, false);
  assert.deepEqual(payload.bypass_actors, []);
  assert.equal(live.rules[1].parameters.required_status_checks.length, 2, "input not mutated");
});

test("in-sync ruleset yields no changes and keeps bypass when not requested", () => {
  const { changes, payload } = planRuleset(live, {
    required_status_checks: ["CI gate (required)", "Old check"],
    remove_admin_bypass: false,
  });
  assert.deepEqual(changes, []);
  assert.equal(payload.bypass_actors.length, 1);
});

test("creates status-check and pull_request rules when absent", () => {
  const { changes, payload } = planRuleset(
    { rules: [{ type: "deletion" }] },
    { required_status_checks: ["CI gate (required)"], require_pull_request: true },
  );
  assert.equal(changes.length, 2);
  assert.ok(payload.rules.some((r) => r.type === "pull_request"));
  assert.ok(payload.rules.some((r) => r.type === "required_status_checks"));
});
