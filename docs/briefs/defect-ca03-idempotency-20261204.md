# Brief: defect-ca03-idempotency-20261204

**Agent**: worker
**Phase**: WBS-CA-03
**Created**: 2026-12-04 00:51:24

---

Task: Implement WBS-CA-03 defect command idempotency correctly in this lane.

Owner: worker. Branch: codex/defect-idempotency-20261204. Worktree: D:\Star\.worktrees\defect-idempotency-20261204. Base: dev@35e7e7225b2f80cc110eb1076c438a9c4973505d. No dependencies.

Scope: edit only crates/domain-defect/src/pg_service.rs plus the declared docs/briefs artifacts. Do not edit defect SRS/BD/DD/WBS: the separate CA04 lane owns those documents. Do not touch docs/implementation-plans/** or docs/reports/**. Keep the existing API and owner transaction boundary.

Evidence already collected: CodeGraph Tier 2 query found create_defect_on_connection, transition_status_on_connection, submit_verification_on_connection and the shared lookup/save functions in pg_service.rs. Codebase Memory MCP list/index/coverage calls all returned Transport closed; direct source fallback was used for uncovered ranges. Current lookup_idempotency reads defect_id, request_hash and response_body but ignores request_hash, then reloads the mutable current defect row; save_defect_idempotency hashes the result state rather than the incoming command and upserts the receipt. The submit_verification replay rebuilds a response from the latest verification list rather than returning the original tuple. Domain commands all derive Serialize/Deserialize and carry idempotency_key.

Required behavior from docs/architecture/DEFECT-WBS-2026-11-23.md WBS-CA-03 and current DD §4.2: hash the full normalized command plus operation discriminator and target defect id where applicable, excluding only Idempotency-Key itself; same actor/tenant/key with a different digest returns DefectError::IdempotencyKeyUsed; same request replays the originally stored response_body without reading mutable current facts. Create and status transition replay the original Defect; verification replay must preserve the original (Defect, DefectVerification), not return an empty/latest verification. Ensure active keys cannot be overwritten by ON CONFLICT. Preserve transaction/advisory-lock semantics and safe behavior for expired rows.

Add focused unit coverage for stable digests, changed command/operation/target differences, exclusion of the idempotency key, and typed receipt round-trip as practical. Keep real PostgreSQL integration claims OPEN/NOT_RUN because the target database is not configured here; do not make environment assumptions or alter migration data. Preserve existing CA02 semantics: missing expected_version is rejected before replay lookup; exact replay with a present version may return the saved receipt.

CypherGraph Guardian is mandatory: reconcile the existing pg_service.rs header to current code/test relationships, and run the canonical cgg_guard.py --changed --stamp from repository root after edits. Keep the source header's file-relative path exactly. Do not invent graph edges.

Validation expected: rustfmt --edition 2021 --check crates/domain-defect/src/pg_service.rs; cargo test -p domain-defect --all-targets -j 4; record existing unrelated fmt/clippy failures only if rerun. PG integration tests may be ignored when STAR_DEFECT_TEST_DATABASE_URL is absent; state that explicitly. Do not claim PG/E2E/production acceptance.

Commit one focused change with author Ulysses <ulysses@mavis.local>. Commit subject/body must reference docs/briefs/defect-ca03-idempotency-20261204.md and scripts/automation/dispatcher.py. Do not rebase, merge, release claim, clean worktree, or push. Report exact SHA, diff paths, commands/results, limitations, and any design decisions to parent for independent review.

## 6. Read COMMENTS (任务卡留言, 必读, per 守门 v33)

(无任务卡留言)
