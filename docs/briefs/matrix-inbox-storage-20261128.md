# Brief: matrix-inbox-storage-20261128

**Agent**: inbox-worker
**Phase**: matrix-inbox-storage-20261128
**Created**: 2026-11-28 11:34:02

---

# Task: protect Inbox against legacy cross-document configuration changes

Continue the existing registered lane D:/Star/.worktrees/matrix-inbox-20261127, branch codex/matrix-inbox-20261127. The reviewed, uncommitted 401/403 changes are yours; preserve them. You own only:
- frontend/src/app/(app)/inbox/page.tsx
- frontend/src/app/(app)/inbox/__tests__/inbox.test.tsx
- frontend/src/lib/notifications/notificationsApi.ts
- frontend/src/lib/notifications/notificationsApi.test.ts

You are not alone in the repository. Do not revert others' work, touch the root checkout, create another branch/worktree, or write outside these owned paths. Parent told the user to defer the earlier commit while this fix is under way; confirm HEAD/status have not changed before editing.

Parent Tier 2 graph coverage/generation unknown because graph calls timed out; exact source, existing patch and real-mode.ts were inspected. Parent's temporary React test against your current lane confirmed that a simulated cross-document storage change to real_api_key leaves old notifications visible. Real-mode is an existing legacy credential source and is NOT proven to match the injected host session. Do not treat its 401 as a global host-session failure. Do not add token storage, read event oldValue/newValue, log secrets, invent an issuer, or replay a mutation.

Handle StorageEvent keys real_api_key, real_api_base, use_real_api and null (storage clear) as retirement of the existing Inbox-only request/data generation: synchronously block new mutation admission via a ref, invalidate older callbacks, clear notifications/selection/pending state, and show an honest authorization or connection notice. Ignore unrelated keys. Do not automatically fetch or replay writes; allow a fresh list only on explicit retry. A same-document localStorage write does not generate a storage event: do not claim this legacy fix handles such changes, host session generation changes, real host auth, or durable receipt reconciliation. The intended later production fix is shared injected host-session identity and fresh token handling with 401/403 boundaries.

Add meaningful tests for all relevant keys and storage clear, irrelevant keys, delayed old list and mutation callbacks, no write admission in the same event turn before React re-renders, and explicit retry with no automatic mutation. Retain the 13 passing tests, 401/403 scoped clearing, general failure rollback, per-item duplicate guard, and StrictMode behavior. Reconcile semantic Cypher headers, stamp/verify only changed owned files, run the full focused Inbox tests and local production page type check using temporary config and read-only root frontend dependencies. Report exact checks and limitations. Do not bypass Git metadata restrictions; if commit remains unavailable, preserve the worktree and report.


## 6. Read COMMENTS (任务卡留言, 必读, per 守门 v33)

(无任务卡留言)
