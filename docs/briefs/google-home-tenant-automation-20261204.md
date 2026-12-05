# Brief: google-home-tenant-automation-20261204

**Agent**: worker
**Phase**: P10.7.2
**Created**: 2026-12-04 15:25:56

---

# Brief: google-home-tenant-automation-20261204

**Phase:** P10.7.2
**Role:** worker
**Lane:** codex/google-home-tenant-automation-20261204
**Worktree:** D:\Star\.worktrees\google-home-tenant-automation-20261204

Create a purpose-specific, read-only implementation preflight/inventory tool for the Identity Owner home-tenant anchor slice. The existing google_tenant_auth_implementation.py script is explicitly bound to the earlier Google-auth branch and migration; do not weaken or rewrite that guard for another lane.

Owned files:
- scripts/automation/memory_home_tenant_anchor_implementation.py (new)
- scripts/automation/__tests__/test_memory_home_tenant_anchor_implementation.py (new, only if the existing test layout supports it)

Repository evidence:
- codebase-memory MCP graph and coverage calls returned Transport closed; no complete graph evidence.
- CodeGraph CLI returned broad/unrelated source for the anchor query.
- Parent directly inspected commit b995ae291141ed05ba66c8d940483f7f9afb28c6 in worktree codex/memory-home-tenant-anchor-20261204 and found migration db/migrations/2026-12-05-google-home-tenant-anchor.sql and repository operation in crates/star-pg-adapter/src/repository/google_tenant_auth.rs.
- Existing google_tenant_auth_implementation.py preflight has fixed EXPECTED_BRANCH=codex/google-tenant-auth-implementation-20261204 and MIGRATION=2026-12-04-google-tenant-auth.sql, so it fails on the anchor lane by design.

Requirements:
- Use Rust-independent Python standard library only.
- Script must support --preflight and --migration-inventory, defaulting repository root from its own file path. Preflight checks the exact new branch and worktree root. Inventory reads the exact new migration and validates the expected generation column, positive check, immutable trigger/function, and transaction ownership (no explicit BEGIN/COMMIT). Report that it does not apply the migration or prove live PostgreSQL behavior.
- Keep checks bounded and deterministic. Unit test branch/root and migration inventory against temporary fixtures if possible without changing the public CLI contract.
- Add the required Cypher graph header to every generated Python file; run CypherGraph Guardian.
- Do not inspect environment variables or print secrets.
- Do not change SQL/Rust or docs. Do not push.

Run py -3 scripts/automation/memory_home_tenant_anchor_implementation.py --preflight --migration-inventory in this lane and relevant focused tests, py_compile or equivalent, CGG, and git diff --check. Report exact results and any limitations. Commit only if coherent; author Ulysses <ulysses@mavis.local>; commit subject must contain scripts/automation/memory_home_tenant_anchor_implementation.py and docs/briefs/google-home-tenant-automation-20261204.md. No unsupported history narrative.

You are not alone in the repository. Preserve all other lanes and don't revert other work.

## 6. Read COMMENTS (task-card messages, required by guard v33)

(None)


## 6. Read COMMENTS (任务卡留言, 必读, per 守门 v33)

(无任务卡留言)
