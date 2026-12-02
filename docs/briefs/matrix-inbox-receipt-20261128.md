# Brief: matrix-inbox-receipt-20261128

**Agent**: inbox-worker
**Phase**: matrix-inbox-receipt-20261128
**Created**: 2026-11-28 11:38:15

---

# Task: make uncertain Inbox read-write outcomes explicit

Continue ONLY the existing registered checkout D:/Star/.worktrees/matrix-inbox-20261127, branch codex/matrix-inbox-20261127. Own only the four Inbox files in its registered manifest; preserve both prior uncommitted Inbox fixes. You are not alone in the repository: do not touch root checkout, revert anyone's edits, create branches, or write unclaimed files. Confirm HEAD and status before editing.

Parent review found the pre-existing generic failure text says the read state was rolled back, but a PATCH can have committed before the HTTP response is lost or a 5xx is returned. A local optimistic rollback does not establish the server result. Make the visible hint state accurately that only the displayed state was restored and the server result is unconfirmed; provide an explicit user action to reload authoritative notification state. Do not automatically replay the PATCH or claim rollback on the server. Keep all existing 401/403, generation, cross-document storage and same-turn write-admission protections. Use existing translations where truthful; the global i18n dictionaries are dirty and outside this lane, so do not edit them.

Add a behavior test that simulates the server committing the read state but the PATCH response failing, checks the uncertainty hint, explicitly reloads, and verifies the authoritative read state appears with exactly one PATCH. Preserve meaningful local-rollback coverage without asserting a remote rollback. Reconcile and validate owned Cypher headers, run focused Inbox tests and production-page local TypeScript check, and report exact results. Do not bypass Git metadata restrictions.
Parent graph Tier 2 coverage/generation unknown due repeated timeouts; source, tests, PgNotifyStore's update and handler response were read directly.

Review correction: a single later GET is only a current snapshot, not a durable final receipt for a PATCH whose network outcome is unknown; the server could commit after the GET. Keep the result explicitly unconfirmed after displaying that snapshot, do not automatically re-enable writes or declare it confirmed without an owner receipt. Add a regression where the GET sees the old state and the previous server-side write completes later. A pending unrelated write can remain unresolved if the transport never returns; disclose that limitation rather than claiming the UI recovered. Do not read/store secrets or replay the PATCH.


## 6. Read COMMENTS (任务卡留言, 必读, per 守门 v33)

(无任务卡留言)
