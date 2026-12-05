# Brief: memory-owner-hardening-20261204

**Agent**: worker
**Phase**: memory-owner-storage-hardening
**Created**: 2026-12-04

---

## Objective

Harden the already integrated, deliberately unreachable user-global preference storage seam before any Memory Owner verifier or API is wired. Keep all incomplete Memory operations fail-closed. This slice must not be described as cross-agent shared Memory or as completion of Phase 10.

## Baseline and lane ownership

- Target baseline: local `dev@ad83cf7588d48f7b188420d42ddc0ec2938f2f16`.
- Existing storage implementation lane: `codex/memory-owner-storage-20261204`, worktree `D:\Star\.worktrees\memory-owner-storage-20261204`, current implementation `25fd807f`.
- That lane remains registered and contains a dirty `Cargo.lock` plus untracked `docs/briefs/memory-owner-phase10-slice-20261204.md`; preserve both exactly unless the parent explicitly selects a verified lockfile delta for commit.
- Do not edit the Group/Lane WBS file owned by `codex/google-tenant-auth-design-20261204`.

## Review findings

1. Authorization token validity is checked before acquiring the transaction lock; an absent expiry is accepted indefinitely. There is no live currentness verifier or public token issuer today.
2. A Memory candidate can be promoted more than once using different request IDs because the candidate is not consumed and receipt uniqueness is request-based.
3. The repository only implements the user-global preference write slice. It has no read/retrieve, forget/delete, expiry cleanup, route, or production owner API.
4. Migration/RLS/grant behavior has only been statically inspected; target database application and role grants are unverified.

## Required work

- Own only `crates/star-pg-adapter/src/repository/memory_owner.rs` and the existing user-global storage migration, plus focused tests for those behaviors. Do not edit route/API wiring or other lanes.
- Make authorization expiry mandatory and reject missing or expired authorization. Recheck the private capability after database locking and at the commit boundary. Clearly state that this expiry check is not a substitute for live owner currentness; keep all issuers and call paths unreachable until a verified currentness fence is connected.
- Make candidate promotion single-use and race-safe in the same transaction, while preserving idempotent replay for the original request identity. A different request identity for an already consumed candidate must be rejected and audited.
- Add focused unit/database-test coverage for missing/expired capability, original request replay, different-request replay, and concurrent promotion where supported. Do not claim database acceptance if the disposable target is unavailable.
- Review migration ordering and RLS assumptions. Do not add broad runtime grants or bypass RLS to make tests pass.
- Keep scope limited to user-global preference storage. Do not implement or expose shared Task/Canvas/Worktree/Lane/Project Memory reads, provider transcript import, or automatic user-global injection in this slice.

## Acceptance and evidence

- `cargo test -p star-pg-adapter --all-targets --locked -j 4` and focused checks pass for the modified code; PostgreSQL-dependent cases are reported as ignored unless an isolated database is verified.
- `git diff --check` passes. Report exact modified paths and any migration re-run limitation.
- Update the original implementation brief only if necessary without deleting its contents; leave all Memory AC-MM and Agent Harness AC-AHC acceptance OPEN / NOT_RUN.

## Integration

Write an implementation report/commit only in the existing registered memory storage lane after parent review of exact changes. Use commit author `Ulysses <ulysses@mavis.local>` and include `scripts/automation/dispatcher.py` plus this brief path in the code commit message. Do not rebase, merge, push, release, or clean that existing lane. Do not revert changes made by others.
