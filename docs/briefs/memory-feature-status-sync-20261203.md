# Brief: memory-feature-status-sync-20261203

**Agent**: memory_feature_status_sync
**Phase**: memory-feature-status-sync-20261203
**Created**: 2026-12-03 18:25:01

---

Documentation-only status alignment for docs/features/G04-agent-runtime.md using the current dev Memory management draft SRS/BD and independent MEMORY-MANAGEMENT-DESIGN-REVIEW-001 findings. Modify only docs/features/G04-agent-runtime.md plus this brief. Do not change implementation, SRS/BD/WBS, or mark anything approved/completed.

Clarify that existing FR-04-28 / memory API status (if current source confirms) represents only the current process-local short-/long-term CRUD capability and is not evidence for the new six owner-backed durable scopes, authorization-first retrieval, candidate approval/promotion/forget receipts, source lineage/invalidation, or immutable per-Run snapshot/profile contract. Link to docs/requirements/SRS-MEMORY-MANAGEMENT-001.md and docs/basic-design/BD-MEMORY-MANAGEMENT-001.md. State the new SRS/BD are Draft and Phase 10.1–10.7 OPEN/NOT_RUN until owner/API/schema/profile contracts and acceptance evidence exist. Do not rewrite historical claims; only update current table/links and revision history with factual present-tense alignment. Before editing, inspect current source if necessary with CodeGraph for `crates/star-memory` and direct markdown file for G04; note any source-index limitation. Run `git diff --check` and trace link existence; no tests.

Commit author `Ulysses <ulysses@mavis.local>`; commit subject and body must reference `docs/briefs/memory-feature-status-sync-20261203.md` and `scripts/automation/dispatcher.py`. Do not rebase/merge/push/cleanup. Report exact hash, changed paths, checks, residual limits.

## 6. Read COMMENTS (任务卡留言, 必读, per 守门 v33)

(无任务卡留言)
