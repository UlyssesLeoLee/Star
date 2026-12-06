# Brief: Context Manager design remediation

**Agent**: worker
**Phase**: Context Manager design remediation
**Created**: 2026-12-06

---

Lane: `codex/context-manager-design-20261205`
Worktree: `D:\Star\.worktrees\context-manager-design-20261205`
Task: Repair the four untracked Context Manager candidate documents after independent Standards/Spec review. Preserve all existing candidate documents and the original transfer brief. Do not edit `docs/WBS.md`, commit, rebase, merge, push, or clean up.

Owned paths:
- `docs/requirements/SRS-CONTEXT-MANAGEMENT-001.md`
- `docs/basic-design/BD-CONTEXT-MANAGEMENT-001.md`
- `docs/detailed-design/DD-CONTEXT-MANAGEMENT-001.md`
- `docs/test-design/TD-CONTEXT-MANAGEMENT-001.md`
- `docs/briefs/context-memory-canvas-transfer-20261205.md` (only correct stale graph/coverage evidence)
- this brief

Parent CodeGraph evidence: project `STAR-D-Star`; generation `2026-11-15T15:38:24Z`, fast and stale. Parent search for AppShell/Context symbols was insufficient; coverage for context source paths reports metadata_changed or not_tracked, Canvas/DB test paths may be excluded. Current source was read directly; existing context service is in-memory, no Context UI route/tab exists, and Canvas WorkItem references do not establish a Context owner integration.

Independent review findings to repair:
1. Source/target revocation can race between final recheck and receiver commit. Specify a generation-bound grant/fence and its linearization point so revocation after the check cannot be accepted; add an AC and deterministic pause/revoke/commit test to TD.
2. Resource budgeting does not fully cover Project, Worktree, Run, Agent, and Plugin scopes. Add bounded budget dimensions, reservation/cancellation/drain/fairness behavior and AC/TD evidence across the required hierarchy.
3. Memory target-binding success followed by Task owner CAS failure lacks explicit saga state, idempotent recovery, compensation/revoke/reconciliation and failure-injection evidence. Define safe pending/partial state and recovery; target binding alone must never grant visibility.
4. Keep physical table inventory and W/T/M classification as an OPEN prerequisite until every proposed DB table is enumerated/classified; do not claim database design or implementation acceptance ahead of it.
5. Correct stale graph/coverage statements in the original brief; current generation is stale fast, coverage exists, and candidate Context docs themselves are not yet in dev/indexes.
6. Keep new FR/AC/WBS cross-references explicitly proposed until the WBS/document owner integrates matching IDs. Do not edit the WBS in this lane.

Preserve existing user decisions: actor-global scope, personal/home tenant solely as RLS anchor, per-read owner authorization, independent team scope, durable Memory versus transient Context, explicit bounded transfer with separate source/target authorization, same WorkItem identity for Task Card and Canvas node, fail-closed on missing production owner/API, and all unverified ACs OPEN / NOT_RUN. Avoid asserting current production connectivity.

Acceptance: update all four docs consistently; add the new requirements, ACs and trace rows with stable IDs; keep all production/environment gates OPEN / NOT_RUN; run link/ID consistency checks and `git diff --check`; report exact changed paths and remaining WBS sync dependencies. No commit or integration.

## Additional independent-review findings (2026-12-06)

A fresh Standards/Spec review found these consistency gaps in the existing candidate docs. Repair only the five owned candidate files and this brief; preserve all candidate text and keep production/database acceptance OPEN / NOT_RUN. Do not edit `docs/WBS.md`.

1. Bind the expected target binding revision into `ContextTransferPreviewV1` and its digest, and invalidate the preview if that revision changes after review/approval. Add an explicit test case for a revision-only change after preview (not just target generation change).
2. FR-CM-013 currently conflates Task binding and Memory target binding/promotion. Define this saga as selected-reference/context binding only; any durable Memory promotion remains a separate Memory Owner operation with its own explicit approval/current authorization per Memory FR-MM-012, unless the docs define that independent flow end to end.
3. Complete AC-CM-13 recovery coverage for definitive Memory activation failure after Task Owner CAS: keep the exact Task revision unreadable, compensate/supersede only that revision under Task Owner CAS, and verify same-operation reconciliation and source immutability. Add this failure-injection assertion to TD.
4. In BD W/T/M, distinguish expiring budget/fence reservation Work rows from durable transaction/audit receipts. Do not classify persisted aggregate outcomes as Transaction with bounded retention; specify whether they are ephemeral Work with TTL or durable Transaction facts with audit and no physical deletion. Keep physical table enumeration and database acceptance explicitly OPEN.
5. Correct the transfer brief: current `docs/WBS.md` already has row 7.8; only the proposed Context consumer linkage/FR-AC mapping is pending WBS-owner confirmation, not the row ID itself.

Parent's review was read-only. It checked all five documents; docs are untracked in this lane and excluded from CodeGraph. Do not claim requirements or implementation are accepted by this review. Add/update stable cross-references consistently and run link/ID uniqueness/trace checks plus `git diff --check`.

## Remediation status (2026-12-06)

Updated the candidates to bind target generation and expected target binding revision into the canonical transfer preview digest (excluding the digest and later approval receipt from its own hash); added revision-only invalidation cases. Limited the Task/Memory saga to reference binding, clarified that durable Memory promotion requires a distinct explicit Memory Owner approval/current authorization, and specified unreadable state plus exact Task revision CAS compensation only after definitive Memory activation failure. Refined BD Work versus Transaction facts, with active reservation/checkpoint state as TTL Work, durable issue/settlement and outcome receipts as audited append-only Transaction facts, and derived rollups as TTL Work; physical table inventory and database acceptance remain OPEN. Corrected WBS notes: parent 7.8 and Task Card row 8.7.9 exist; only proposed Context linkages await WBS-owner confirmation. Candidate ACs remain OPEN / NOT_RUN; no implementation acceptance is claimed.
