# Brief: google-home-tenant-catalog-guard-20261204

**Agent**: worker
**Phase**: P10.7.2
**Created**: 2026-12-04 15:32:07

---

# Brief: google-home-tenant-catalog-guard-20261204

**Phase:** P10.7.2 identity-anchor integrity
**Role:** worker
**Lane:** codex/memory-home-tenant-anchor-20261204
**Worktree:** D:\Star\.worktrees\memory-home-tenant-anchor-20261204

Implement the specific independent-review finding: before an identity-owner home tenant value can be returned as an RLS anchor, validate that the catalog row exists, is kind personal, and is owned by the same actor. Preserve fail-closed behavior.

Owned path:
- crates/star-pg-adapter/src/repository/google_tenant_auth.rs only. The registered lane manifest includes this file. Do not edit migration, scripts, docs, or other files.

Parent graph evidence:
- codebase-memory MCP list/index/search/coverage calls returned Transport closed; no completeness claim.
- CodeGraph CLI was broad/unrelated for the exact method.
- Direct source fallback confirmed star_identity.tenant_catalog columns tenant_id, tenant_kind, owner_user_id; existing Google login transaction already enforces ('personal', actor_id) for a newly ensured personal tenant. The current new resolver reads only identity_people.home_tenant_id and home_tenant_generation.
- Independent review found no blocker for mapping-only behavior but identified that historical row/catalog integrity must be verified before the mapping is used as an RLS anchor.

Requirements:
- Modify resolve_home_tenant_anchor to read the identity person and verify the referenced tenant catalog row matches tenant_id=home_tenant_id, tenant_kind='personal', owner_user_id=actor_id. Distinguish absent identity from inconsistent/missing tenant catalog: absent actor may return None; a present but invalid mapping must return a generic fail-closed error.
- Query only under the Identity owner transaction and actor RLS scope; do not infer any Memory read/write authorization.
- Add focused unit coverage for valid anchor, missing/invalid catalog row, wrong owner, non-personal kind, nil actor and invalid generation using a pure row validation helper if necessary. Mark DB/RLS/migration behavior untested.
- Preserve current committed code. You are not alone in the repo; do not revert, clean, or edit other lanes.
- Run focused package tests/check/fmt and CGG plus git diff --check at Rust 1.99.1. No live DB claim.
- Run the purpose-specific home-anchor automation script once it is available; if it has not yet been integrated into this worktree, report that exact blocker and do not claim it passed.
- Commit only if focused tests/gates pass, author Ulysses <ulysses@mavis.local>, subject includes scripts/automation/memory_home_tenant_anchor_implementation.py and docs/briefs/google-home-tenant-catalog-guard-20261204.md. No push.

## 6. Read COMMENTS (task-card messages, required by guard v33)

(None)


## 6. Read COMMENTS (任务卡留言, 必读, per 守门 v33)

(无任务卡留言)
