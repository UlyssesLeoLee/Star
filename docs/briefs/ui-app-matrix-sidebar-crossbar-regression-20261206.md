# Brief: ui-app-matrix-sidebar-crossbar-regression-20261206

**Owner**: root
**Phase**: W13 App Matrix navigation regression
**Created**: 2026-12-06
**Base**: dev@6a272d119a1287d876dfab6ab9d351385ae41dd6

---

## Objective

Repair the focused Sidebar regression tests so they match the accepted App Matrix behavior: sidebar shortcut and header tab membership are independent. A module remains selectable in the other destination until it is pinned in both. The group header control represents none/partial/all header membership, and a partial click adds only missing group tabs.

## Evidence

Sidebar default/global availability and explicit sidebar pin membership are separate facts. The current `dev@6a272d1` registry does not place Prototype in `NAV_GROUPS.home-personal`; a navigation candidate may add a default global entry. This regression therefore checks explicit `sidebarItemIds` and `headerTabIds` membership, then verifies that the App Matrix card is available when only one destination is pinned. It does not infer global-entry presence from explicit pin state. CodeGraph and Codebase Memory MCP were unavailable (`Transport closed`); the tested store and Matrix behavior was verified from exact source paths and the focused test.

## Required changes

- Replace stale assertions with a behavior test proving one-destination pinning leaves the other destination selectable, both-destination pinning removes the card, and unpinning one destination restores it.
- After removing Prototype's sidebar pin, assert that `sidebarItemIds` no longer contains it, `headerTabIds` still does, and its App Matrix card is available again. Default global entry presence is not an explicit pin assertion.
- Expect `aria-pressed="mixed"` for partial group membership; after clicking, verify all group tabs are pinned and unrelated/sidebar state remains unchanged.
- Add a deterministic, idempotent Python automation entry point for the bounded test update; do not change AppMatrix production behavior in this lane.
- Reconcile the Sidebar test Cypher relationships and source hash.

## Acceptance

- Focused AppMatrix/Sidebar tests pass.
- `pnpm -C frontend run typecheck` passes.
- Automation can run twice without further edits and checks its exact expected source state.
- CypherGraph Guardian changed-file validation passes.
- `git diff --check` passes.

## Update 2026-12-07

The registered lane was clean at `c51d9d2fa73adcc804684b61da14f6388d943d2d`, which was an ancestor of `dev@6a272d119a1287d876dfab6ab9d351385ae41dd6`. It was fast-forwarded to that exact `dev` commit with `--ff-only` and no merge commit before applying this correction.

## Verification 2026-12-07

- Focused Sidebar and AppMatrixDrawer Vitest: **PASS**, 2 files and 12 tests.
- Frontend typecheck (`pnpm run typecheck`): **PASS**.
- Automation `--apply` and `--check`: **PASS**; a repeated apply reported the assertions were already current.
- CypherGraph Guardian `--changed --stamp`: **PASS**, 2 source files checked.
- `git diff --check`: **PASS**.

Known gap: this regression verifies explicit pin state and Matrix availability, not whether Prototype has a default global navigation entry; that default belongs to the separately managed navigation registry work.

## Review follow-up 2026-12-07

Spec review found that the automation's pin-removal patch was a self-replacement and did not reject the obsolete whole-Sidebar absence assertion. The script now replaces that exact stale assertion with the destination-state checks and makes `--check` fail if the stale assertion remains anywhere in the test. The test source keeps the accepted store/Matrix semantics and is not changed by this follow-up.

Follow-up verification: automation `--apply` ran twice, `--check` passed, and an in-memory legacy-source fixture confirmed the patch removes the stale assertion while the detector flags it. Focused Sidebar/AppMatrixDrawer Vitest passed (2 files, 12 tests), and frontend typecheck passed.

## Scope

Only these MAGOS-registered files are owned: this brief, `frontend/src/components/__tests__/Sidebar.test.tsx`, and `scripts/automation/ui_app_matrix_sidebar_crossbar_regression.py`. Do not modify AppMatrix production components or any active Team/Settings/Prototype/Context lane.

## 6. Read COMMENTS

No linked task-card comments were provided for this lane.
