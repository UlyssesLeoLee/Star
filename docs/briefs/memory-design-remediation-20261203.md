# Brief: memory-design-remediation-20261203

**Agent**: memory_design_remediator
**Phase**: memory-design-remediation-20261203
**Created**: 2026-12-03 18:19:38

---

Goal: reconcile the memory management draft SRS/basic design/WBS with the 2026-12-03 independent design review. This is a documentation-only design closure lane; do not implement source code, SQL migrations, UI, or tests, and do not approve/finalize requirements.

Exclusive edited files (besides this brief): docs/requirements/SRS-MEMORY-MANAGEMENT-001.md; docs/basic-design/BD-MEMORY-MANAGEMENT-001.md; docs/architecture/2026-11-15-lane-workspace/WBS-LANE-WORKSPACE-001.md; docs/requirements/SRS-STAR-AGENT-RUNTIME-001.md; docs/architecture/2026-09-03-agent-runtime/02-basic-design.md; docs/requirements/README.md; docs/basic-design/README.md. Keep all requirements/AC and Phase 10 items in Draft/OPEN/NOT_RUN. Update versions and revision history only from current contents and supported changes; no fabricated historical narrative.

Independent review findings to resolve in drafts: (P1) make distinction explicit between Memory Owner (owns stored memory record, ACL, revision, retention, lifecycle receipts) and each source resource owner (Project/Lane/Worktree/Task Card/Canvas/Run owns source ACL/current revision and must provide an authoritative currentness/authorization receipt); specify fail-closed owner contract and do not write across owner tables. State unresolved implementation/profile choices precisely. (P1) align SRS-STAR-AGENT-RUNTIME §13/§41 and Agent Runtime BD with the memory Run snapshot contract: MemoryRef must identify the immutable snapshot/revision (and its owner/scope, profile/version/digest or equivalent current draft fields, fencing/currentness, evidence/source lineage and budget/cancel metadata as required by the existing memory SRS/BD); no bare memory_id if it cannot prove pinned content. Preserve Agent Runtime draft status. (P1) Lane WBS Phase 10.6 must include the user-global entry point and provenance UI trace to FR-MM-006 / AC-MM-06; clarify approvals/forget controls and connected/not-connected state. (P2) reconcile AC-MM-05 promotion target scope incl. Worktree; clarify requesting actor vs approving actor vs owner, and ensure a reviewer cannot approve their own candidate if current policy requires separation; reconcile G04 partial in-memory support with the new durable scoped memory target.

Before edits, read the committed independent design report at docs/reviews/MEMORY-MANAGEMENT-DESIGN-REVIEW-001.md in this worktree's current branch ancestry (if not present in dev because review lane is separate, use the parent-provided findings above; do not cherry-pick it). Confirm exact relevant section numbers and current text. Keep scope hierarchy aligned with prior user requirement: Task Card memory, Canvas memory, Worktree/Lane/Project memory, user-global memory, plus only justified operational memory tiers. Avoid adding any new tier without a clear owner, access policy, retention and acceptance.

Trace each modified FR/AC into BD and Lane WBS; update README indexes and current document versions if needed. Add a concise change table and explicit open decisions/dependencies. Design changes must not turn any requirement Approved or imply production implementation. No tests; perform only link/ID/traceability/document consistency checks and `git diff --check`.

Commit only lane-owned paths. Author: Ulysses <ulysses@mavis.local>. Commit subject and body must reference this brief path and scripts/automation/dispatcher.py. Do not rebase, merge, push, release claims, or clean up the worktree; report hash, exact changed paths, checks and remaining blockers. Do not revert work by others.

## 6. Read COMMENTS (任务卡留言, 必读, per 守门 v33)

(无任务卡留言)
