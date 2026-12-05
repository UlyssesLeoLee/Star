# Brief: master-wbs-current-evidence-sync-20261204

**Agent**: master_wbs_sync
**Phase**: WBS
**Created**: 2026-12-04 16:00:35

---

## Objective
Update the canonical project-level `docs/WBS.md` and this lane brief to reflect current Memory Phase 10 / Google multi-tenant Phase 11 implementation evidence and user decisions. Do not claim product acceptance or phase completion where gates remain OPEN/NOT_RUN.

## Current baseline and evidence
- Current code evidence baseline: `e3204e55`. It includes Google identity home-tenant anchor mapping/catalog validation, the read-only preflight, adapter dependency manifest, and `IdentityHomeTenantAnchorV1` actor-scope validation. Phase 10 requirements/design/test indexes were fast-forwarded afterward at `c5e1f997`; the WBS baseline reflects that latest local `dev` commit.
- Verification recorded by the parent: `cargo test -p star-memory --all-targets -j 4` 10/10; home-tenant anchor focused tests 7/7; `star-pg-adapter --all-targets` 42 unit tests plus 1 non-DB integration passed, 9 DB tests ignored; adapter focused `cargo check` passed. The migration has not been applied to a target DB.
- The generated `Cargo.lock` adapter dependency update remains unintegrated due to a MAGOS lane conflict; state this explicitly and do not claim a complete lockfile update.
- The user-global mapping contract helper is now integrated in dev. It checks actor/scope/home-anchor mapping only; the anchor is not an authorization grant and Memory still needs a trusted per-operation actor authorization check.
- The current Phase 10 design lane draft versions are SRS v0.4, BD v0.6, DD v0.4 and TD v0.3. The Google Phase 11 SRS, BD, DD and TD title versions are all v0.2; WBS rows 1.2.8 and 2.2.6 match, and row 4.7 links the test design without a conflicting version literal.
- Phase 10 requirements/design/test indexes were integrated into dev at `c5e1f997`, with SRS v0.4, BD v0.6, DD v0.4 and TD v0.3. The global WBS now records that revision; the code test evidence remains from `e3204e55`.
- Phase 11 Google OIDC implementation is in dev, but Project canonical owner currentness integration is still under review; DB/RLS/grants, real OAuth/browser/integration and AC-GTA-01..13 remain OPEN/NOT_RUN.
- User-selected onboarding: first Google login creates a personal tenant; joining a team is by invitation.
- User-selected user-global persistence: logical scope remains actor-level, RLS anchor is that actor's immutable personal/home tenant. The anchor is not authorization. Team tenant context/JWT claim/membership alone never authorizes the actor’s personal memory; revalidate actor-specific authorization for every operation.

## Current baseline caveats
- Project owner currentness API is not connected. Do not derive Project grants from Google tenant membership or JWT snapshots.
- Memory AC-MM-01..08 and Google AC-GTA-01..13 remain OPEN / NOT_RUN; target PostgreSQL/RLS/grants, live OAuth, browser/integration checks and Project owner verification remain open.
- Do not rebase or merge this lane into dev. Parent owns integration.

## Requirements
1. Read current `docs/WBS.md` and update stale Memory Phase 10 language (including the earlier “implementation unauthorized” statement) to “authorized/in progress” without marking the feature or any AC complete.
2. Keep global WBS linked to Lane Workspace Phase 10 and Google Phase 11 canonical WBS. Update applicable rows/revision history succinctly; do not duplicate the whole phase plan.
3. Separate code-slice/test evidence from integration, live DB, RLS, OAuth/browser, Runtime/UI, deployment and performance evidence. Memory AC-MM-01..08 and Google AC-GTA-01..13 stay NOT_RUN.
4. Preserve the existing project WBS structure and stable row identifiers. Do not alter other files.
5. Use current source/docs for wording; historical commit explanations only with source/git evidence. Parent separately reviews before merge.
6. After the parent’s explicit go-ahead, run `git diff --check` and necessary document checks; commit only `docs/WBS.md` and this brief with author Ulysses <ulysses@mavis.local>. Subject must cite `scripts/automation/dispatcher.py` and this brief path. Do not push, rebase or merge to dev.


## 6. Read COMMENTS (任务卡留言, 必读, per 守门 v33)

(无任务卡留言)
