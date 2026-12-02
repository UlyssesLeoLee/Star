# Brief: matrix-inbox-auth-20261128

**Agent**: inbox-worker
**Phase**: matrix-inbox-auth-20261128
**Created**: 2026-11-28 02:23:33

---

# Task: Inbox authorization and stale-request protection

Work ONLY in the registered checkout D:/Star/.worktrees/matrix-inbox-20261127 on branch codex/matrix-inbox-20261127. You own only:
- frontend/src/app/(app)/inbox/page.tsx
- frontend/src/app/(app)/inbox/__tests__/inbox.test.tsx
- frontend/src/lib/notifications/notificationsApi.ts
- frontend/src/lib/notifications/notificationsApi.test.ts

You are not alone in the repository. Do not revert or overwrite changes by others, do not edit the root checkout, and adapt to concurrent work. Do not create further branches/worktrees. Preserve existing non-authorization error rollback and do not replay failed mutations.

Implement the Inbox portion of the APP MATRIX follow-up: currently a successful list followed by PATCH returning 401 or 403 retains the original private notification and shows only a generic failure. Clear the affected Inbox data and selection, stop admitting stale in-flight successes/errors from retired requests, and present an honest unauthorized state. Treat 403 as scoped (do not invalidate unrelated global auth). Distinguish current vs retired request generations and make concurrent load/read-toggle behavior safe; never automatically replay a mutation. A new explicit retry may request a fresh authorized list. Avoid storing/printing bearer credentials. Add meaningful component regressions for both 401 and 403, older list response arriving after denial, older mutation response arriving after denial, per-item concurrent toggles, ordinary 500 rollback, and retry behavior. Reuse existing API and status patterns where possible, preserve no-mock behavior and bounded limits.

Architecture/evidence: parent Tier 2 project D-Star / D:/Star. index_status/search_graph/check_index_coverage and CodeGraph timed out repeatedly; generation and coverage unknown. Parent directly inspected InboxPage, notificationsApi, existing inbox tests, and ran temporary tests confirming retention after PATCH 401 and 403. Existing WorktreeGroupApi 401 session invalidation, 403 scoped handling and stale-generation guards are relevant patterns, not proof that Inbox shares that session. Read exact source and follow applicable AGENTS.md, docs and CypherGraph Guardian. Parent untracked APP-MATRIX-CONSOLIDATION-2026-11-27.md records the gap but is not in your checkout; do not edit it. The lane owns only the four paths above. Explicitly reconcile Cypher headers and run cgg_guard.py --changed --stamp with only changed owned paths.

No node_modules exists in the lane. D:/Star/frontend/node_modules exists; do not modify it. If feasible run lane tests using its installed Vitest with a temporary config in system temp and module resolution pointed at the shared read-only dependencies; do not add an unclaimed node_modules junction or change lockfiles. Report exact test commands/results and blockers. If changes and tests are ready, create a commit on your lane only if the existing sandbox permits; do not request a Git override or bypass the guard. Provide commit SHA or report uncommitted changes if metadata remains read-only. No push, merge, reset, stash, or removal of another worktree.


## 6. Read COMMENTS (任务卡留言, 必读, per 守门 v33)

(无任务卡留言)
