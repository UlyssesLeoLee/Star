# Brief: memory-phase10-implementation-20261204

**Phase**: WBS Memory Management Phase 10.1–10.7, implementation and acceptance
**Created**: 2026-12-04
**Target integration branch**: `dev`
**Base**: `dev@770a82145e46b81b8fe0f37a5101bd7597276293`

## Objective

Complete Memory Management Phase 10 against the current SRS, BD, DD, TD and WBS. This includes canonical scope identity and current authorization, owner-local receipts and persistence, candidate/revision/approval/forget lifecycle, auth-first retrieval, source invalidation, exact Run snapshots and runtime/profile binding, UI/API integration, and the AC-MM-01..08 execution evidence required to close the WBS. Design documents and this brief are inputs, not implementation or acceptance proof.

The user has continued the previously scoped Memory Management Phase 10 and authorized implementation, subagents, isolated worktrees, and integration to `dev`. Follow the repository `AGENTS.md` and the decisions in `docs/detailed-design/DD-MEMORY-MANAGEMENT-001.md`. Do not push.

## Current evidence and hard boundaries

1. `dev@770a8214` contains candidate SRS/BD/DD/TD and the Phase 10 WBS. WBS 10.7.2, project WBS 6.7 and 9.12 correctly remain OPEN; AC-MM-01..08 remain NOT_RUN.
2. Current `star-memory` and legacy REST routes are in-memory PoCs and are not the target product contract. Do not mount the old unscoped `/api/v1/memory` route or treat `agent_id`, GLOBAL chat, a Run snapshot, or a historical authorization result as authorization.
3. Existing Project membership, Task Card, Canvas and Run implementations have different owner and parentage semantics from the product contract. Task Card is a Branch child; Canvas is Lane-owned with optional Worktree binding; Project owner owns current membership facts; Worktree checkout refs do not become remote Branch identity. Resolve each through its own current owner contract. Do not cross-write owner tables or invent zero-reference/reconciliation receipts.
4. The CodeGraph index provided relevant source, but Codebase Memory MCP `list_projects` is unavailable (`Transport closed`). Treat MCP graph coverage as unknown and inspect exact source/fallback ranges for every operated-on file. Do not claim graph coverage.
5. User data, dirty/ignored/untracked files, existing worktrees, and all unrelated MAGOS registrations must be preserved. In particular, do not release or modify `dedupe/lane-b`; avoid `docs/implementation-plans/**`.

## Delivery sequence and lane boundaries

### Stage A — shared domain contract

Create a new Rust `domain-memory` contract layer with versioned persistent scope identity (Task Card, Canvas, Worktree, Lane, Project, user-global), separate memory kinds, typed authorization/currentness receipts, candidate/revision/lineage and operation receipt identities, bounded retrieval allowlists, and immutable Run memory references. Run snapshots are not persistent scopes. User-global identity is the authenticated actor. Agent callers cannot approve, promote, or forget. No in-memory or mock repository may be wired as production storage.

This is the dependency for downstream lanes. Land and review it to `dev` before starting lanes that import its types. Add the workspace member and public contract/unit tests. Every new Rust file must carry an evidence-backed Cypher header; reconcile changed existing headers with the repository guard.

### Stage B — parallel owner-backed product lanes

After Stage A is on `dev`, start independent isolated lanes with disjoint MAGOS manifests:

1. **Memory Owner**: versioned PostgreSQL schema, complete per-table W/T/M classification, indexes, tenant/resource RLS and least-privilege grants; owner-local CAS/idempotency/receipts, candidate/revision/lineage/approval/rejection/forget/source-invalidation operations, durable outbox/inbox where owned, expiry/erase behavior, and real PostgreSQL integration tests. Do not claim Neon/deployment acceptance from local tests.
2. **Resource Owners**: explicit per-owner adapters for Project/Lane/Worktree, Branch-child Task Card, and Lane-owned Canvas with optional Worktree. Each returns a versioned, revalidatable actor/capability/resource-fence receipt and owner-local durable change evidence. Fix or adapt parentage only within the relevant owner; keep commits owner-local. Split sub-lanes further if manifests remain disjoint.
3. **Run Owner and Agent Runtime**: bind the exact MemoryRef set, allowlist, current owner fences, execution profile id/version/digest and bounded budget to one Run; persist consumption and cancel/drain receipts in the Run owner; revalidate before each dispatch and at tool commit owners. Extend the runtime contract without making memory available when owner/currentness/profile is unknown.
4. **UI/API surface**: add context-aware Backlog Task Card, Canvas and other authorized scope controls, visible owner/scope and status, candidate review, reject/forget and partial/unknown states. Use real typed API contracts, no seed or localStorage as authority. Keep unsupported owners visibly disabled.

Integration order: Memory contract → Memory Owner + Resource Owner + Run Runtime + UI lanes → serialized review/rebase/fast-forward integration to `dev` → end-to-end and target gates. If a later lane depends on an interface change, rebase and reconcile before proceeding. Do not allow parallel writers on overlapping paths.

### Stage C — acceptance and WBS closure

Execute every TD-MEMORY-MANAGEMENT-001 layer that is available: unit/property, owner integration, real disposable PostgreSQL/RLS, failure-injection, UI/E2E, performance/stability, and configured target environment. Retain exact commands, SHA, toolchain, migration version, owner receipt identifiers, outcomes, and safe evidence paths. A missing target database, owner provider, KMS/key-erasure proof, external owner contract, budget threshold, or hosted environment is an OPEN gate with `BLOCKED/NOT_RUN`; it is not a pass.

Update SRS/BD/DD/TD and WBS at each accepted implementation boundary. Close a row only when every required product behavior and evidence is present. Keep the project WBS 6.7 and 9.12 open while any relevant implementation/AC remains open. Correct docs to actual code and evidence; do not lower acceptance criteria to manufacture closure.

## Mandatory execution rules

- Before each subagent dispatch, commit its task brief and include both that brief path and `scripts/automation/dispatcher.py` in the commit message. Run the dispatcher workflow and verify its status/output plus Git evidence; a `succeeded` status alone is insufficient. If the configured dispatcher backend is unavailable, record that fact and continue useful work in the authorized root lane.
- One lane has one write owner. Register exact paths with MAGOS before creating its worktree. Check target HEAD and clean state immediately before every integration; rebase lane onto the current `dev`, inspect its full diff, run its relevant gates, then fast-forward only if target HEAD has not changed.
- Use Rust 1.99.1 and Cargo `-j 4` for Rust checks. Run only checks relevant to the change; all required WBS acceptance tests are in scope. Do not push.
- Preserve all non-owned worktrees and branch data. Release/clean only an integrated lane with a clean source checkout, no unpreserved ignored/untracked files, no live owner and no active terminal.
- Respect `docs/automation-design.md`: repeated/volume/audit-heavy work belongs in a purpose-specific Python automation script, and its path must be in the relevant commit.
- Do not report a design-only contract, mock pass, migration file, API shape, local test, or unavailable target environment as an end-to-end/production pass.

## Definition of done

Phase 10 is complete only when:

1. All SRS/BD/DD/TD/WBS artifacts agree with implementation and preserve the full FR/AC trace.
2. Every required owner is canonical and revalidatable; ACL, currentness, parentage, lineage, forget, revocation and unknown-result semantics are proven with owner-local facts.
3. PostgreSQL schema/RLS, bounded storage and retrieval, owner-local receipts/outbox/inbox recovery, Run snapshot/cancel-drain and all authorized UI surfaces are integrated without seed/mock authority.
4. AC-MM-01..08 and every applicable TD gate have complete, independently reviewable evidence in the required target environment; any unmet external prerequisite remains visibly open and prevents WBS completion.
5. All accepted work is integrated into `dev`, the tree and each source lane are reconciled, and the user receives an exact status of completed versus blocked gates.

## Read COMMENTS

(No task-card comments were supplied with this brief.)
