# Brief: matrix-inbox-timeout-20261129

**Agent**: inbox-worker
**Phase**: matrix-inbox-timeout-20261129
**Created**: 2026-11-29 05:59:30

---

# Task: bound notification API wait times

Work only in the already registered D:/Star/.worktrees/matrix-inbox-20261127 worktree, codex/matrix-inbox-20261127, and own exactly these manifest paths:
- frontend/src/lib/notifications/notificationsApi.ts
- frontend/src/lib/notifications/notificationsApi.test.ts
You are not alone: the user may commit the already-reviewed Inbox page and its tests concurrently. Do not edit those files or any other paths, revert others' work, stage, commit, merge, reset, stash, or create a worktree. If HEAD changes because the user commits those separate files, preserve and adapt to it.

Parent Tier 2 project D-Star: graph status/coverage repeatedly timed out, and the latest parallel attempt did not return. Direct source inspected notificationsApi.ts, src/mocks/real-mode.ts and the modified InboxPage in this lane. The request wrapper currently awaits both realFetch and JSON without a deadline; realFetch forwards RequestInit including signal. InboxPage treats every non-authorization write error as outcome unknown and blocks later mutations, while reads can show an error. Its uncertain status is still only in memory. A bounded request can stop waiting but cannot prove a sent server write was canceled or committed; do not retry or replay writes, infer a durable receipt, persist credentials, or claim production auth/DB validation.

Implement a bounded overall deadline for notification API requests, including a stalled response body; use a clearly named, documented 30-second default unless existing repo policy requires a different concrete bound. Abort underlying transport on expiry and release local waiting even if a mocked or broken fetch/body ignores AbortSignal; settle only once, clean timers/listeners on every completion, and preserve current prompt 401/403 behavior and real-mode fail-closed behavior. Preserve existing function signatures and error compatibility or document any minimal necessary change. A timed-out mutation must surface an error to InboxPage so its existing unknown-outcome guard remains active; do not return fake success or auto-retry. Avoid introducing an unbounded response accumulator or new credential storage.

Add meaningful tests in the owned API test file: hanging fetch and hanging JSON settle by the deadline and abort transport; a successful request clears its timeout; 401/403 remain immediate; timed-out mutations are sent at most once and their outcome is not declared failed or successful. Use fake timers with deterministic cleanup. Independently run these tests plus Inbox page regression tests using D:/Star/frontend/node_modules read-only and a temporary Vitest resolver; run focused TypeScript checking if feasible. Reconcile Cypher relationships and stamp/validate the two owned files with the CypherGraph Guardian; inspect git diff --check. Report exact test counts and limitations. Do not claim the full Inbox, real network, or host authentication is complete.


## 6. Read COMMENTS (任务卡留言, 必读, per 守门 v33)

(无任务卡留言)

## Parent review and verification

The parent reproduced and corrected two additional cases in the owned API files: cancellation while installing the caller listener must not start transport, and unread error or late response bodies must be canceled without delaying the original error. After the corrections, the API and Inbox page suites passed 45/45; a separate temporary page/API timeout probe passed 1/1; focused TypeScript checking included the API source, API tests, and Inbox page; the CypherGraph Guardian checked both API files and `git diff --check` passed. These results remain local and do not prove server-side write outcome, persistence, real host authentication, or production deployment.
