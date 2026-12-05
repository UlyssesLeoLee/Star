# Brief: phase11-project-owner-fencing-remediation-20261204

**Agent**: worker
**Phase**: phase11-project-owner-fencing-remediation
**Created**: 2026-12-04

---

## Objective

Remediate the independent review findings in the existing isolated Project Owner currentness lane. Keep Phase 11 fail-closed wherever the current cross-owner architecture cannot prove authorization at the resource owner's commit boundary. Do not describe a pre-write receipt as a race-proof fence.

## Baseline and preserved state

- Lane: `codex/project-owner-currentness-20261204`
- Worktree: `D:\Star\.worktrees\project-owner-currentness-20261204`
- Existing implementation commit: `19dca7e752636939db3a076b610ddf24b71e8f68`
- Existing dirty user/lane data to preserve: modified `Cargo.lock`; untracked `docs/briefs/phase11-project-owner-currentness-fix-20261204.md`.
- Parent integration target: local `dev`; do not push.
- The branch is behind current `dev`; do not rebase or integrate until the parent reviews this remediation.

## Review findings to resolve

1. **P1 currentness race:** Project Owner authorization receipt commits before the Lane or defect resource transaction. No generation/CAS fence prevents revocation between receipt issuance and the later resource write.
2. **P1 bootstrap ambiguity:** owner identity/member tables lack a trusted initialization/backfill path; an empty owner result can appear to mean no projects.
3. **P2 pagination:** member listing caps at 200 and does not accept a cursor.
4. **Open deployment gates:** target PostgreSQL roles, RLS and grants, migration application, Google OAuth/browser integration, and AC-GTA-01..13 have not been proven.

## Required work

- Trace every affected mutating route to its final owner commit. If an existing versioned owner fence/revocation barrier can serialize currentness with that commit without cross-owner direct table writes, implement it and add focused concurrency/revocation coverage.
- If the repository has no such protocol, keep affected writes unavailable/fail-closed and return an explicit not-ready/currentness-fence error. Do not invent an authorization guarantee from receipt expiry alone.
- Distinguish an uninitialized Project Owner from a verified empty result. Add an idempotent, collision-checked backfill only when a trusted canonical source exists; otherwise keep listing and writes fail-closed with an explicit bootstrap-required result.
- Add bounded keyset/cursor pagination for Project member listing. Recheck actor authorization/currentness for every page and bind cursors to tenant, Project, actor, and owner revision.
- Inspect the dirty `Cargo.lock` delta. Preserve it; include only the exact dependency edge required by the committed Project Owner source after reviewing it.
- Preserve explicit Project owner, actor authorization, immutable personal/home-tenant anchor, tenant isolation, and no cross-owner direct writes.

## Acceptance and evidence

- Focused unit/route tests cover current, revoked, stale, unavailable, uninitialized, cross-tenant, pagination-boundary, and replay cases that the implemented path supports.
- Run only the focused Rust validation required for modified crates with `-j 4`, formatting, and `git diff --check`; report database-dependent tests as ignored/not run unless a disposable target is actually configured and verified.
- Document any unfixed design blocker and leave the corresponding WBS / AC-GTA status OPEN / NOT_RUN.
- Do not claim target PostgreSQL/RLS/grants, legacy-data migration, live OAuth, browser E2E, or production acceptance without direct evidence.

## Ownership and integration

Edit only the existing Project Owner implementation lane's Rust, migration, and required lockfile paths. Do not alter the preserved original brief or other dirty/untracked files. Commit only reviewed changes as `Ulysses <ulysses@mavis.local>`; include `scripts/automation/dispatcher.py`, this brief path, and the original currentness brief path in the code commit message. Do not rebase, merge, push, release, or clean the lane; the parent integrator owns review and integration.

## Read comments

(none)
