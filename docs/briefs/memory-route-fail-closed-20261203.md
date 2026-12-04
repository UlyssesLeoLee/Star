# Brief: memory-route-fail-closed-20261203

**Agent**: memory_route_guard
**Phase**: memory-route-fail-closed-20261203
**Created**: 2026-12-03 18:31:14

---

Implement the narrow P0 fail-closed mitigation identified in docs/reviews/MEMORY-MANAGEMENT-SOURCE-AUDIT-001.md: production API assembly must not expose the current process-local Memory CRUD router until it has an authenticated Memory Owner, owner-scoped authorization, and durable storage/receipts. This code lane does not implement Memory itself and does not close WBS 10.1-10.7.

Read the current source through CodeGraph first. Parent evidence: `build_production_app()` merges `build_supplemental_routers()`; that router mounts `routes::memory::router()` at `/api/v1/memory`; legacy `build_router()` nests `/memory`; `build_router_with_oauth()` also nests `/memory` while applying only auth/rate-limit/audit stubs. `Memory` handler functions have no AuthenticatedUser/owner extractor, and write fixes tenant to Uuid::nil. Codebase Memory `check_index_coverage` returned Transport closed from the parent; coverage UNKNOWN. CodeGraph returned current source; use direct source/grep fallback for uncovered test code and note no completeness claim.

Owned paths: crates/star-api-rest/src/lib.rs, crates/star-api-rest/tests/production_router.rs, this brief only. Remove the unsafe Memory router from every externally assembled API (`build_supplemental_routers`, legacy `build_router`, `build_router_with_oauth`); keep `routes::memory::router_with_state` available to isolated legacy unit/integration tests only. Add concise comments documenting why this API is intentionally unavailable until a real owner/auth/persistence contract exists. Do not weaken auth, add fake auth, add local storage, or change existing CRUD internals. Do not alter any WBS, SRS, or BD files in this lane; WBS reconciliation is owned by the design remediation lane.

Add an integration regression to `production_router.rs` that assembles the actual production router with the existing fixture and proves unauthenticated GET and POST to `/api/v1/memory` are not routed to CRUD (expect 404, with/without trailing slash if Axum routing semantics require). Also check an agent-list path cannot expose records. If the existing fixture cannot issue a minimal request without unrelated changes, report the smallest safe alternative; do not expand manifest. Keep existing protected production routes tested and passing in that suite.

Run only focused Rust 1.99.1 test(s) relevant to the changed production-router integration test, with Cargo `-j 4`; run `git diff --check`. Record exact commands/results and distinguish route-unmounted proof from real DB/owner authorization. No PostgreSQL or deployment claims. Commit author: Ulysses <ulysses@mavis.local>; commit subject and body must reference `docs/briefs/memory-route-fail-closed-20261203.md` and `scripts/automation/dispatcher.py`. Do not rebase/merge/push/release claims or clean the worktree; report hash and gates. Do not revert other work.

## 6. Read COMMENTS (任务卡留言, 必读, per 守门 v33)

(无任务卡留言)
