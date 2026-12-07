# Brief: context-route-failclosed-20261207

**Agent**: worker
**Phase**: context-route-failclosed-20261207
**Created**: 2026-12-07 00:48:22

---

# Context Route Fail-Closed

**Date:** 2026-12-07
**Scope:** legacy GET /api/v1/context route only
**Status:** implemented in isolated lane; legacy endpoint fail-closed only

## Purpose
Disable the legacy context facade until a request-authorized Context Owner and durable source are connected. Do not present process-local search results or a fabricated actor as production context.

## Exact source findings
- `crates/star-api-rest/src/routes/context.rs` constructs `ActorContext::default().with_role("developer")` and reads a process-wide `InMemorySearchService`.
- The route is mounted from `crates/star-api-rest/src/lib.rs`. That file has uncommitted user changes in the main checkout and is outside this lane; do not edit it.
- `RestError::service_unavailable` already maps to HTTP 503 and the stable `SERVICE_UNAVAILABLE` error code.
- `lib.rs` unit-test setup calls `routes::context::search_service().reset()`; preserve a test-only helper or otherwise keep that existing test compiling without changing `lib.rs`.

## Acceptance criteria
1. GET /api/v1/context returns a bounded 503 SERVICE_UNAVAILABLE indicating the Context Owner is not connected.
2. The handler does not construct a default ActorContext, query InMemorySearchService, return hits, or echo query values.
3. Existing test-only reset compatibility is retained without enabling the in-memory service in the production path.
4. Focused tests prove status/code/body and that no process-local result is returned.
5. Update the route's Cypher header and add an idempotent purpose automation with --apply/--check.
6. Run the focused Rust tests, cargo fmt check and cargo check for star-api-rest using -j 4, CypherGraph Guardian for changed source, and git diff --check. Report each exact result; do not claim owner, database, authorization, transfer or end-to-end acceptance.

## Owner and isolation
- Branch: `codex/context-route-failclosed-20261207`
- Base: `dev@6a272d119a1287d876dfab6ab9d351385ae41dd6`
- Worktree: `C:/Users/leo19/.codex/worktrees/context-route-failclosed-20261207/Star`
- Manifest: route source, this brief, `scripts/automation/context_route_failclosed.py`.
- Do not modify `crates/star-api-rest/src/lib.rs`, other routes, Memory owner files, docs/WBS.md or the main checkout.

## Known boundaries
This is only fail-closed cleanup of the old facade. Context Manager/Owner API, current authorization, source allowlist/provenance, durable storage, bounded authorized assembly, Runtime/Task transfer, receipts and AC-CM acceptance remain OPEN / NOT_RUN.

## Graph evidence limitation
Parent Codebase Memory search and coverage returned Transport closed. Parent used direct source reads and scoped rg for route mount/callers; do not claim graph completeness.

## Implementation and verification (2026-12-07)
- `cargo test -p star-api-rest --lib routes::context::tests::legacy_context_route_fails_closed_without_echoing_query -j 4` — PASS, 1 passed / 0 failed.
- `cargo check -p star-api-rest --lib -j 4` — PASS; emitted existing warnings in other REST/domain modules.
- `rustfmt --check --edition 2024 crates/star-api-rest/src/routes/context.rs` — PASS for the changed Rust source.
- `cargo fmt --check` — BLOCKED by Windows `os error 206` while Cargo fmt expanded the workspace file set. `cargo fmt --package star-api-rest --check` ran but reported formatting diffs in pre-existing files outside this lane, including auth, `lib.rs`, group API, and other routes; those files were not changed.
- `py -3 scripts/automation/context_route_failclosed.py --apply` and `--check` — PASS; apply is lane-restricted and refuses divergent source content.
- CypherGraph Guardian on the route and automation source — PASS (2 source files).
- `git diff --check` — PASS; Git only noted the route worktree line-ending normalization warning.
- CodeRabbit review was attempted through the installed Windows/WSL wrapper, but the wrapper failed with permission denied and the Ubuntu shell had no `coderabbit` command on PATH; local source and test review completed instead.

Acceptance is limited to the route fail-closed behavior. Context Owner, current authorization, durable storage, transfer, receipts and AC-CM remain OPEN / NOT_RUN.

## Review and commit
- Keep changes within the MAGOS manifest.
- Commit author: `Ulysses <ulysses@mavis.local>`.
- Commit message must include `scripts/automation/context_route_failclosed.py` and `docs/briefs/context-route-failclosed-20261207.md`.
- Do not rebase, merge, push, release the lane or clean its worktree.


## 6. Read COMMENTS (任务卡留言, 必读, per 守门 v33)

(无任务卡留言)
