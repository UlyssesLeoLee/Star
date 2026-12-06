# Brief: ui-app-matrix-sidebar-crossbar-regression-20261206

**Owner**: root
**Phase**: W13 App Matrix navigation regression
**Created**: 2026-12-06
**Base**: dev@2bb32bcea16b445f3f5140eeaeea59ce6e278574

---

## Objective

Repair the focused Sidebar regression tests so they match the accepted App Matrix behavior: sidebar shortcut and header tab membership are independent. A module remains selectable in the other destination until it is pinned in both. The group header control represents none/partial/all header membership, and a partial click adds only missing group tabs.

## Evidence

On the current `dev` baseline, the focused frontend command produced 30 passed and 2 failed across 6 files. `Sidebar.test.tsx` still expects a sidebar-pinned module to disappear from the Matrix and expects a partially pinned group control to be `aria-pressed="false"`. Current `AppMatrixDrawer.tsx` keeps the module available until both destinations contain it and reports partial group state as `mixed`. Its group click adds missing group tabs while preserving sidebar pins. CodeGraph source discovery plus direct source fallback established these behaviors; Codebase Memory MCP coverage lookup was unavailable because its transport was closed.

## Required changes

- Replace stale assertions with a behavior test proving one-destination pinning leaves the other destination selectable, both-destination pinning removes the card, and unpinning one destination restores it.
- Expect `aria-pressed="mixed"` for partial group membership; after clicking, verify all group tabs are pinned and unrelated/sidebar state remains unchanged.
- Add a deterministic, idempotent Python automation entry point for the bounded test update; do not change AppMatrix production behavior in this lane.
- Reconcile the Sidebar test Cypher relationships and source hash.

## Acceptance

- Focused AppMatrix/Sidebar tests pass.
- `pnpm -C frontend run typecheck` passes.
- Automation can run twice without further edits and checks its exact expected source state.
- CypherGraph Guardian changed-file validation passes.
- `git diff --check` passes.

## Scope

Only these MAGOS-registered files are owned: this brief, `frontend/src/components/__tests__/Sidebar.test.tsx`, and `scripts/automation/ui_app_matrix_sidebar_crossbar_regression.py`. Do not modify AppMatrix production components or any active Team/Settings/Prototype/Context lane.

## 6. Read COMMENTS

No linked task-card comments were provided for this lane.