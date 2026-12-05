# Brief: memory-owner-storage-impl-20261204

**Agent**: worker
**Phase**: P10.7.2
**Created**: 2026-12-04 15:24:16

---

# Brief: memory-owner-storage-impl-20261204

**Phase:** P10.7.2
**Role:** worker
**Lane:** codex/memory-owner-storage-20261204
**Worktree:** D:\Star\.worktrees\memory-owner-storage-20261204

Implement the smallest reviewable user-global, human-entered generic preference durable-storage slice from DD-MEMORY-MANAGEMENT-001 §3.3. Do not expand into agent memory, team-shared memory, KMS/vector, Runtime, or UI. Do not mark disconnected capability complete.

Parent evidence and graph limits:
- Parent called codebase-memory MCP list_projects, index_status, search_graph and check_index_coverage for D-Star; all returned Transport closed. No generation/freshness or coverage result is available.
- Parent ran CodeGraph CLI queries for IdentityHomeTenantAnchorV1, resolve_home_tenant_anchor and MemoryOwner; results were broad/unrelated and did not locate a Memory Owner call chain. Do not claim graph coverage.
- Direct fallback already read: crates/star-memory/src/contracts.rs (current uncommitted diff adds IdentityHomeTenantAnchorV1 and tests), DD §3.3 physical model proposal, WBS Phase 10.7.2, and the home-anchor implementation diff. Re-read exact relevant source/docs as needed.
- User decision: scope is actor-global; physical RLS anchor is that actor's immutable personal/home tenant. Team tenant request context does not alter the anchor and still requires per-operation actor authorization.

Owned paths in this registered lane:
- crates/star-memory/src/**
- crates/star-pg-adapter/src/repository/memory_owner.rs (new)
- crates/star-pg-adapter/src/repository/mod.rs
- db/migrations/2026-12-05-memory-owner-storage.sql (new)

You are not alone in the repository. Do not revert, overwrite, or clean others' changes. Preserve the current contracts.rs changes and adapt around them. Do not edit docs or the Google identity lane.

Constraints:
- Read SRS/BD/DD/TD and exact existing PG adapter / Identity owner patterns before editing.
- Memory Owner must not read/write star_identity tables. It may consume a versioned actor-bound home-anchor value from Identity Owner; that value is not authorization.
- Every operation requires capability-specific actor authorization for the exact actor, scope and operation. Never derive Memory authorization from tenant membership/JWT claims/team context. If no authoritative resolver/receipt verifier exists, do not invent a trusted fake receipt or expose an enabled API path; keep integration fail-closed.
- Never trust client-supplied tenant_id. No cross-owner FKs or cross-owner transactions.
- Follow DD §3.3 candidate W, confirmed revision and operation receipt T, lookup M; append-only audit, owner CAS and idempotency. Use FORCE RLS and actor/home-tenant fences only if current role/context is established. Do not invent production role names/grants or claim target DB/Neon validation.
- Do not add a mock/in-memory production proof or enable Memory HTTP routes.
- Keep profile numbers, TTL/bytes, KMS/erase, external owner endpoints and target DB choices OPEN unless an approved source resolves them.
- Update Cypher graph headers for generated/edited source files and run CGG.

Verification / handoff:
- Use Rust 1.99.1 focused fmt/check/clippy/tests for changed packages and available migration/static checks; label DB integration absent if no configured target.
- Run git diff --check. Report files, exact validation results, migration apply state, security/owner/API gaps and remaining OPEN items.
- Do not push. Commit only if coherent and gates pass, author Ulysses <ulysses@mavis.local>. Commit subject must reference scripts/automation/<purpose>.py and this brief path. If an automation purpose script is missing, create/use one rather than claiming it was run.
- No unsupported history narratives.

## 6. Read COMMENTS (task-card messages, required by guard v33)

(None)


## 6. Read COMMENTS (任务卡留言, 必读, per 守门 v33)

(无任务卡留言)
