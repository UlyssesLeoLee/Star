# Brief: google-project-owner-currentness-impl-20261204

**Phase:** Google multi-tenant Phase 11.5.1
**Role:** worker
**Lane:** `codex/project-owner-currentness-20261204`
**Worktree:** `D:\Star\.worktrees\project-owner-currentness-20261204`
**Base:** `dev@697894162ded089c46b54c6302355089af1874aa`

## Objective

Implement the smallest reviewable canonical Project Owner identity and per-request current-authorization slice needed by Google-authenticated actors, then connect the authorized Project listing and existing Project-scoped Worktree/defect routes to that owner boundary where the existing contracts permit. Keep every route fail-closed until it uses current owner authorization. Do not mark AC-GTA or Project Owner acceptance complete without target database and integration evidence.

## User decisions and non-negotiable boundaries

- First Google login creates a personal tenant; joining a team requires a team invitation.
- Tenant membership authenticates tenant context only. It does not imply Project membership or capability.
- Project identity, Project membership authorization facts, and 0..N Repository associations are owned by the canonical Project Owner. A default Repository is optional display/selection metadata, never an ACL or implicit Run binding.
- Google JWT Project IDs/scopes may not replace current Project Owner decisions. Every Project operation must re-check the requesting actor, tenant, Project, capability and current owner revision. Missing, revoked, stale, mismatched or unavailable owner facts fail closed.
- Do not create cross-owner transactions or write another owner's tables. No tenant membership or frontend/JWT snapshot may widen Project access.

## Parent source and graph evidence

- CodeGraph direct source for `crates/domain-project/src/lib.rs` shows the legacy `ProjectRepository` exposes `insert/get/update/list_by_workspace` and project policy methods; the current in-memory adapter is not production proof. `search_graph` matched the public methods but did not find a canonical Project Owner currentness API.
- Independent source review found `GET /api/v1/projects` in `crates/star-api-rest/src/group_api/worktrees.rs` requires `project:read` and reads `permission.project_role_binding` directly. That SCD2 membership table has tenant RLS but no Project identity FK and is not a versioned Project Owner currentness API.
- Independent source review found `crates/star-api-rest/src/routes/defects.rs` consumes Project IDs from JWT snapshots for Project scope. Google JWT issuance currently grants only Worktree scopes and carries no Project membership snapshot; do not fix that by adding `project:read` alone or copying tenant membership into `projects` claims.
- `mcp__codebase_memory_mcp` `list_projects`, `search_graph`, and `check_index_coverage` returned `Transport closed`; code index generation/coverage is UNKNOWN. Use current direct source and migration reads where graph output is incomplete; do not claim graph completeness.

## Owned paths

- `docs/briefs/google-project-owner-currentness-impl-20261204.md` (this brief only)
- `crates/domain-project/src/**`
- `crates/star-pg-adapter/src/repository/project_owner.rs` (new)
- `crates/star-api-rest/src/group_api/worktrees.rs`
- `crates/star-api-rest/src/routes/defects.rs`
- `db/migrations/2026-12-06-project-owner-currentness.sql` (new)
- `crates/star-api-rest/tests/project_owner_currentness_pg.rs` (new, if required by current test patterns)

You are not alone in the repository. Do not revert or overwrite other lanes' changes. Keep the change within this manifest. Do not edit the Google identity implementation or global WBS/docs indexes.

## Implementation requirements

1. Read current `AGENTS.md`, Google SRS/BD/DD/TD, Project/Run/Worktree owner contracts, the two route implementations above, relevant migrations, and existing PostgreSQL owner/currentness adapter patterns before editing.
2. Establish the canonical Project identity and current Project membership/authorization facts inside the Project Owner. Preserve tenant scoping and project-level capability semantics. Repository associations remain 0..N and optional; never manufacture a repository binding for a Project.
3. Provide a versioned, actor-bound owner query/receipt that can be revalidated on each request and represents allow/deny, Project identity/revision, actor, tenant, capability, authorization generation and freshness. Do not trust a serialized caller-supplied receipt as authoritative; verification/issuance must be rooted in the owner transaction.
4. Route Project listing, Worktree Project scope, and defect Project scope through Project Owner current facts. If the complete owner adapter or target identity facts are not available, leave the affected route unavailable/fail-closed rather than retaining a weaker direct-table or JWT-snapshot authorization path.
5. Add migration and source-level tests for identity/membership/association and stale/revoked/mismatched/unavailable actor authorization cases. Apply W/T/M classification and `ENABLE + FORCE ROW LEVEL SECURITY` to tenant-owned facts. Do not invent production role names, grants, deployment database, or migration application. If required DB identity/grant facts are unresolved, record the precise implementation limit and keep routes closed.
6. Keep Google tenant membership currentness separate from Project capability currentness. Do not widen Google JWT scopes or Project claims to make tests/UI pass.
7. Add/update Cypher headers for every edited/generated Rust file. Run the current Rust 1.99.1 focused `cargo fmt`/check/clippy/tests with `-j 4`, focused frontend typecheck/tests for touched UI/API contracts if applicable, static migration checks, CGG and `git diff --check`. Note target DB/RLS/OAuth/browser gaps explicitly.
8. Commit only if the source slice is internally coherent and focused gates pass. Author: `Ulysses <ulysses@mavis.local>`. Commit subject must cite `scripts/automation/dispatcher.py` and this brief path. Do not push, rebase or merge; parent reviews and integrates.

## Acceptance status

AC-GTA-01..13 and Project Owner production acceptance remain OPEN/NOT_RUN until the owner API is exercised with the target non-superuser database role, migrations/grants/RLS and concurrency/revocation cases, and real OAuth/browser integration. A local mock or static contract test cannot close those gates.

## Local implementation evidence and open limits (2026-12-04)

- Implemented the v1 Project Owner query/receipt, PostgreSQL read adapter, canonical Project listing, and current owner checks for the scoped Worktree, Lane, management-plan, and defect routes. JWT Project IDs and tenant-wide roles do not grant Project access. Lane writes query `project:write`; Lane reads query `project:read`.
- Local checks passed with Rust 1.99.1: `cargo check -p star-pg-adapter --all-targets --locked -j 4`, `cargo check -p star-api-rest --all-targets --locked -j 4`, `cargo test -p domain-project --lib project_owner::tests --locked -j 4` (5 passed), and `cargo test -p star-api-rest --lib project_owner_error_tests --locked -j 4` (2 passed). Build warnings remain in unrelated existing modules.
- `rustfmt --edition 2024 --check --config skip_children=true` passed for the six changed Rust files. `cargo fmt --all -- --check` could not complete because Cargo metadata followed `platform-messaging-proto` from this worktree to the original `D:\Star` workspace; package-wide formatting also surfaced unrelated unformatted files, which were left untouched.
- `cargo clippy -p domain-project -p star-pg-adapter -p star-api-rest --all-targets --locked -j 4` exited 0. It reported the repository's broad warning set, including large `RestError` result warnings and unrelated crate/test warnings; this was not a warning-free gate.
- The local `--locked` checks used the worktree's uncommitted single `star-pg-adapter -> domain-project` Cargo.lock edge. Cargo.lock is intentionally left dirty and excluded from this lane commit due the separate lock owner; `--locked` evidence against the eventual dev-integrated manifest/lock pair remains OPEN.
- The Project Owner read transaction commits before Worktree, Lane, and defect owner transactions perform their reads/writes. No shared transaction, owner command, or generation/CAS fence connects those owners. Revocation between the Project Owner query and a target-owner commit is therefore not excluded; the in-process receipt is explicitly not a downstream fence, and this concurrency acceptance remains OPEN.
- The receipt has no age limit or expected-generation input. It cannot be treated as proof that authority stayed current after `observed_at`; stale-receipt and revocation-race acceptance remains OPEN pending an owner-fence contract.
- The migration is authored but not applied. Existing Projects are not backfilled, and no trusted provisioning/grant workflow is included here. Target PostgreSQL/Neon role grants, RLS behavior, migration execution, and concurrency/revocation evidence are NOT_RUN.
- No local `psql` or `sqlfluff` executable is available, so migration syntax parsing was NOT_RUN; the SQL was source-reviewed only.
- No real Google OAuth or browser E2E was run. AC-GTA-01..13 remain OPEN/NOT_RUN.

## Review remediation evidence (2026-12-06)

- Corrected the W/T/M finding in the migration: `owner_bootstrap_event` and `project_identity_key` are Transaction facts (T), not Master rows without SCD2. Both reject UPDATE/DELETE and are under `ENABLE + FORCE ROW LEVEL SECURITY`; `project_identity_key` insertion appends a `project_created` audit event in the same transaction.
- Bootstrap readiness is now derived from the latest immutable event. The migration inserts no synthetic bootstrap event: an empty event table continues to map to `BootstrapRequired` and fail closed. Every persisted bootstrap event requires an actor and correlation ID; generation inserts are serialized with a transaction advisory lock and must advance by exactly one.
- A read-only standards follow-up found no RLS bypass in the identity audit trigger: it runs with invoker permissions, so absent tenant context or audit insertion permission rolls the identity insert back. Production grants remain undefined; do not grant runtime roles unrestricted direct `INSERT` on the audit table. Target-role behavior still needs database verification.
- Focused Rust 1.99.1 checks after the remediation: `cargo +1.99.1 test -p domain-project --lib project_owner::tests --locked -j 4` passed (7/7) and `cargo +1.99.1 test -p star-api-rest --lib project_owner_error_tests --locked -j 4` passed (4/4). Existing workspace warnings remain.
- CypherGraph Guardian passed for the changed Rust source. The SQL Cypher header digest was recomputed and `validate_file` passed for the migration. `git diff --check` passed. These checks do not parse or execute the SQL migration.
- No PostgreSQL/Neon database was available for migration, RLS, grant, or concurrent-generation verification. Google OAuth/browser acceptance, trusted bootstrap/backfill, owner-fenced downstream writes, and the previously reported legacy membership reads remain OPEN/NOT_RUN. CodeGraph MCP and coverage calls returned `Transport closed`, so graph coverage is UNKNOWN.

### Google JWT route gates and member-list disclosure (2026-12-06)

- Removed Project `project:read` / `project:write` JWT-scope gates from Project, Worktree, Lane, and Branch handlers. Each route now relies on its existing Project Owner currentness query; the route does not widen Google JWT claims. ProjectWrite is checked against current owner facts before the handler returns the existing unavailable response while the resource-owner fence is absent.
- The member-list response contains user IDs, Project roles, and authorization generations, so it is now limited to a current `project_admin` role using the existing manager-role guard. The broader disclosure policy remains a product requirement gap; this conservative restriction must not be relaxed without an explicit requirement.
- Local validation on 2026-12-06: `cargo +1.99.1 test -p star-api-rest --lib --locked -j 4` from this lane passed (226 passed, 0 failed, 3 ignored) with an isolated temporary `CARGO_TARGET_DIR`. This covers the Rust library/unit-test target only. Google OAuth/browser, target PostgreSQL/RLS, trusted bootstrap/backfill, downstream revocation fencing, and production acceptance remain OPEN/NOT_RUN.
