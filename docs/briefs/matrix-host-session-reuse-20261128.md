# Brief: matrix-host-session-reuse-20261128

**Agent**: explorer
**Phase**: matrix-host-session-reuse-20261128
**Created**: 2026-11-28 23:44:04

---

# Task: identify reusable host session invalidation contracts

Read-only investigation in registered worktree D:/Star/.worktrees/matrix-session-guard-20261128 (branch codex/matrix-session-guard-20261128). You are not alone. Do not edit source, tests, docs, git metadata, the root checkout, or other worktrees; do not commit, reset, stash, merge, or create worktrees. The owner may be committing the lane, so treat all files as read-only.

Bounded question: identify any existing host-owned mechanism that can unify session invalidation across RunDirectoryProvider and WorktreeGroupApiProvider for a single injected host generation, without persisting credentials or inventing an issuer. Describe exact reusable interfaces, lifetimes, callbacks, and the minimum affected files; distinguish existing code from proposed design. Identify whether a provider remount can preserve invalidation using current contracts, and whether missing/invalidated host session fails closed. Preserve 403 as scope-local, old-generation callbacks must not invalidate new generation, and in-flight writes must not be replayed.

Parent Tier 2, project D-Star: index_status and check_index_coverage timed out after 15s; graph generation and coverage remain unknown. Direct source inspected: frontend/src/app/providers.tsx and layout.tsx, frontend/src/lib/run/runDirectorySession.tsx and runDirectoryApi.ts, frontend/src/lib/group/groupProjection.tsx and worktreeGroupApi.ts. Parent ran 11 temporary component probes with mocked host: Group 401 leaves Run Directory ready and able to send a request; Run Directory 401 leaves Group ready and able to send a request; remounting either provider under the same generation forgets 401; changing only the directory fetcher or token callback identity restores readiness; a delayed old directory 401 can clear the new generation's Project/Lane/Worktree cache; each individual 403 stays scoped. These are mocked frontend observations, not proof of a production server authorization bypass. Group local generation guard remains uncommitted in this worktree and must be preserved. The current RootLayout passes no host session to Providers.

Return file:line evidence and limitations. Do not make exhaustive absence claims without covering candidate scopes and explaining graph/source limitations. No historical narrative without evidence.


## 6. Read COMMENTS (任务卡留言, 必读, per 守门 v33)

(无任务卡留言)
