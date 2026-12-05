# Brief: google-home-anchor-audit-20261204

**Agent**: verifier
**Phase**: P10.7.2
**Created**: 2026-12-04 15:24:27

---

# Brief: google-home-anchor-audit-20261204

**Phase:** P10.7.2
**Role:** verifier
**Lane:** codex/memory-home-tenant-anchor-20261204
**Worktree:** D:\Star\.worktrees\memory-home-tenant-anchor-20261204

Independently review committed identity-owner anchor slice b995ae291141ed05ba66c8d940483f7f9afb28c6 against docs/briefs/memory-home-tenant-anchor-impl-20261204.md and the current user decision. Read-only: do not edit or commit.

Parent graph evidence:
- codebase-memory MCP list_projects/index_status/search_graph/check_index_coverage returned Transport closed (no generation/coverage result).
- CodeGraph CLI search for PgGoogleTenantAuthRepository.resolve_home_tenant_anchor was broad and resolved unrelated symbols; it did not establish complete callers or coverage.
- Parent directly reviewed the new repository method and migration. Known limits: no anchor tests, no migration applied, and preflight fails because scripts/automation/google_tenant_auth_implementation.py hard-codes the earlier branch and migration name.

Review:
1. Does the repository operation read only the actor's own immutable home-tenant mapping and avoid treating it as authorization? Does RLS setup fit existing identity_people policies?
2. Does migration handle existing rows and prevent updates through relevant paths? Check qualification and trigger semantics.
3. Identify concrete blocking correctness/security issues separately from non-blocking limits.
4. Recommend focused tests/migration checks. Do not claim live DB coverage.
5. Inspect whether dispatcher/preflight references are stale; do not edit those files.

User decision: user-global logical scope remains actor-level; DB anchor is immutable personal/home tenant. Team tenant context still needs fresh per-operation actor authorization. Team tenant claims cannot replace the anchor.

Return exact file/line evidence, cause and recommendation. No historical narrative without git log -p --follow. Preserve other worktree changes.

## 6. Read COMMENTS (task-card messages, required by guard v33)

(None)


## 6. Read COMMENTS (任务卡留言, 必读, per 守门 v33)

(无任务卡留言)
