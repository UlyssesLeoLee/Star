# Brief: matrix-workflow-read-20261128

**Agent**: workflow-worker
**Phase**: matrix-workflow-read-20261128
**Created**: 2026-11-28 02:32:56

---

# Task: authorized Workflow / Schedule reading

This is an independent read-only integration slice; it is NOT the complete workflow or execution implementation. If the corresponding MAGOS manifest has been registered and its checkout exists, work ONLY in D:/Star/.worktrees/matrix-workflow-20261128 on codex/matrix-workflow-20261128. Own only:
- frontend/src/app/workflow/page.tsx
- frontend/src/app/workflow/page.test.tsx
- frontend/src/lib/group/worktreeGroupApi.ts
- frontend/src/lib/group/__tests__/worktreeGroupApi.test.ts

You are not alone in the repository. Do not revert others' edits, change the root checkout, create more branches or worktrees, or touch frontend/src/components/run: that directory is claimed by agent/p0-lane-20261120. The Lane shell integration and actual workflow/template editor remain open.

Implement an authorized, bounded, read-only Schedule rule view associated with the currently verified Project/Lane/Worktree focus. The backend endpoint is GET /api/v1/projects/{project_id}/engineering-runs/{run_id}/automation/schedule-rules with limit 1..100 and after_rule_id. It returns project_id, engineering_run_id, rules, limit, next_after_rule_id and authorizes the actor with authorize_run. Internal engineering_run_id is a compatibility contract, while UI says Lane. Reuse WorktreeGroupApiClient.request for current host token, 401 session invalidation and scoped 403 semantics; use the existing RunDirectory focus as the source of selected authorized scope, and do not read or persist bearer tokens yourself. An existing focus is only an input to requests: validate returned project/run identifiers, limits, cursors and fields; reject mismatches and malformed records. Bound pagination, never issue requests with absent or mismatched focus, and ensure session/focus changes and revoked authorization discard stale results. Render honest loading, empty, unauthorized, disconnected, pagination and failure states. Reading a rule never means execution is enabled. Do not replace Workflow definition functionality with a claim that schedules alone implement workflows; explicitly identify unconnected template editing/execution and do not display local seed/store data as authorized server facts.

Integration prerequisite: parent-run temporary React tests exposed a Group Provider generation race: after the current client is invalidated by a 401, a retired client's later 401 can make the Provider report ready again, even though the current client itself still rejects requests. The separate session-guard lane addresses this local race but is not yet committed or integrated. A further 11-case simulated-host probe showed that, for the same generation, a Group 401 leaves Run Directory ready and able to send requests, and a Run Directory 401 leaves Group ready and able to send requests. Remounting either provider forgets its previous 401; changing only Run Directory's fetcher or token callback identity also restores readiness. In one tested timing, an old directory 401 clears new-generation Project/Lane/Worktree cache. The probe confirms current client behavior only, not a real server authorization bypass. Unify and verify the host-owned invalidation lifecycle across both clients before integrating this Workflow read path. Do not claim this slice or the local Group fix closes that shared-session gap.

Cover genuine regressions: absent session/focus causes no request; correct scope and cursor; 401, 403; malformed or cross-scope responses; session/focus changes and late responses; bounded list behavior; no mutation replay. Preserve existing worktreeGroupApi behavior and run its focused tests. Do not expose private credentials, add lockfiles, or create node_modules within the checkout. Existing D:/Star/frontend/node_modules may be used read-only with a temporary Vitest config resolving dependencies from that directory. Reconcile and verify Cypher headers for changed owned files only; report precise checks and limitations.

Parent graph verification Tier 2 project D-Star: index generation and exact coverage unknown; list/search/index/coverage/CodeGraph calls timed out repeatedly. Parent directly inspected workflow/page.tsx, WorktreeGroupApiClient, RunDirectoryProvider focus semantics, and schedule_rules.rs list_rules (authorization, maximum page and response). Re-read exact relevant source when implementing; do not infer missing behavior from graph. The untracked APP-MATRIX-CONSOLIDATION-2026-11-27.md in root records remaining goals and is not present in the lane. Commit only if Git metadata is writable; otherwise preserve changes and report. Do not push, merge, reset, stash or remove another worktree.


## 6. Read COMMENTS (任务卡留言, 必读, per 守门 v33)

(无任务卡留言)
