# Brief: memory-user-global-anchor-contract-20261204

**Agent**: memory_contract_dependency
**Phase**: P10.7.2
**Created**: 2026-12-04 16:00:35

---

## Objective
Review and commit only the pending `IdentityHomeTenantAnchorV1` source-contract slice in this lane after the new `star-pg-adapter → star-memory` dependency has landed in dev. Do not create or trust owner authorization receipts; this slice maps the logical actor-global scope to a personal/home-tenant storage anchor and explicitly says that anchor is not an authorization grant.

## Parent evidence
- Parent CodeGraph query for `crates/star-memory/src/contracts.rs` produced unrelated broad output; the exact file was read directly as fallback. CodeGraph coverage plus codebase-memory MCP both return Transport closed this session.
- Existing source lane diff adds `IdentityHomeTenantAnchorV1` and `validates_user_global_scope`, validates contract version 1, positive generation, matching actor and user-global target scope; tests reject another actor, shared scope, zero generation and wrong contract version.
- Parent independently reviewed the diff and confirmed it does not check or claim authorization.
- Current dev includes adapter manifest dependency at `a12786d2`; generated Cargo.lock remains dirty in its separate dependency worktree and is not owned by this lane.
- Parent's prior pre-rebase verification on Rust/Cargo 1.99.1: `cargo test -p star-memory --all-targets -j 4` 10/10; `cargo clippy -p star-memory --all-targets -j 4 -- -D warnings`; `cargo fmt -p star-memory -- --check`; CypherGraph Guardian and `git diff --check` passed. Repeat focused checks after rebase if useful; do not claim database or Memory API acceptance.

## Constraints
- Own only `crates/star-memory/src/contracts.rs`.
- Preserve the explicit “not an authorization grant” comment. Do not accept caller-supplied receipt fields, add a fake verifier, implement storage, migration, endpoint, or enable Memory routes.
- Keep the Cypher header source hash and DEFINES edges current; run CypherGraph Guardian after any changes.
- Parent must review the exact diff before commit. Commit author Ulysses <ulysses@mavis.local>; subject must cite `scripts/automation/dispatcher.py` and `docs/briefs/memory-user-global-anchor-contract-20261204.md`. Do not push.
- You are not alone in the repo. Preserve other lanes and do not revert or clean their data.


## 6. Read COMMENTS (任务卡留言, 必读, per 守门 v33)

(无任务卡留言)
