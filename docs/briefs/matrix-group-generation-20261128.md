# Brief: matrix-group-generation-20261128

**Agent**: session-worker
**Phase**: matrix-group-generation-20261128
**Created**: 2026-11-28 02:38:11

---

# Task: prevent stale Group session callbacks from restoring readiness

Only after the associated manifest is registered and checkout exists, work in D:/Star/.worktrees/matrix-session-guard-20261128 on codex/matrix-session-guard-20261128. You own only:
- frontend/src/lib/group/groupProjection.tsx
- frontend/src/lib/group/__tests__/groupProjection.test.tsx

You are not alone in the repository. Do not revert others' edits, touch root checkout, create another branch/worktree, or modify other files. Preserve 401 global session invalidation for the active Group client, 403 scope-local behavior, and no mutation replay.

Parent Tier 2: graph search/status/coverage and CodeGraph timed out repeatedly, generation and coverage unknown; parent inspected exact source. A temporary React test reproduced: old Group client has an in-flight response; session is replaced; the new client returns 401, making Provider state invalidated; old client then returns delayed 401 and overwrites invalidatedSession with the retired key, so the Provider incorrectly reports ready and exposes the new client. The new client's own authorizationInvalidated flag still blocks requests and there is no further fetch; this is a front-end state inconsistency, not proven server authorization bypass.

Implement a generation fence at the Provider so callbacks from a retired session generation cannot change the current session's invalidation state, including an old 401 arriving after a current 401. The sessionKey is the host's non-secret authorization generation: rebuilding a client because fetcher/getAccessToken identity changes while sessionKey remains the same does not itself create a new authentication generation. A 401 from that same generation must still fail it closed, and rebuilding a client within an invalidated generation must not restore readiness. Do not store credentials or invent a host issuer. Verify current 401 remains invalidated, callbacks from a replaced generation cannot reopen or invalidate the current session, 403 remains local, the active invalidated client does not issue new requests, and an explicitly replaced generation can recover. Add meaningful tests in the owned test file. Run focused groupProjection and relevant existing worktreeGroupApi tests using the read-only D:/Star/frontend/node_modules via a temporary Vitest resolver if the lane has no dependencies. Reconcile and check Cypher headers for only changed files. Report exact checks and limitations; real production host auth is not proven. Commit only if the Git metadata permits; do not bypass the sandbox or guard, and do not push, merge, reset, stash or remove any other worktree.


## 6. Read COMMENTS (任务卡留言, 必读, per 守门 v33)

(无任务卡留言)
