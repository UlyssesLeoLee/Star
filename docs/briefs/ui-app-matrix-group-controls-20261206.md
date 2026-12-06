# App Matrix Group Header Controls

## Goal

Correct the group-level control in AppMatrixDrawer: its state and action must represent every module in the group on the header bar, while sidebar pins remain independent.

## Evidence

The current group button derives added only from g.defaultTab and toggles only that tab. MODULE_GROUPS defines each group's full tabs collection. The navigation store exposes toggleHeaderTab(id) as a per-module toggle. The Matrix already tracks header and sidebar membership separately.

## Behavior

- Compute group header state from all g.tabs: none pinned, partially pinned, or all pinned.
- Show an accessible mixed state for partial membership.
- Clicking none or partial state pins every missing group tab to the header.
- Clicking the fully pinned state removes all group tabs from the header.
- Never change sidebar membership from the group header control.
- Keep the existing module availability and cross-bar pin behavior unchanged.
- Keep the existing localized pin/unpin wording and avoid changing shared translation files in this lane.

## Scope

Owned source: frontend/src/components/nav/AppMatrixDrawer.tsx.
Owned focused test: frontend/src/components/nav/__tests__/AppMatrixDrawer.test.tsx.
Owned verification entry point: scripts/automation/ui_app_matrix_group_controls.py.

## Acceptance

1. None pinned: the group control is unpressed and clicking pins every group tab to the header.
2. Partial membership: the control exposes aria-pressed="mixed"; clicking adds only missing header tabs.
3. Full membership: the control exposes aria-pressed="true"; clicking removes all group tabs from the header.
4. Sidebar membership is unchanged in each case.
5. Focused Vitest, frontend typecheck, CypherGraph Guardian, and git diff --check pass.
6. Diff contains only the owned files above plus this brief.

## Revision History

| Version | Change | Reviewer |
| --- | --- | --- |
| 0.1 | Added scoped behavior and acceptance criteria from the current App Matrix review. | Mavis |

## Independent review remediation

- Keep each group control rendered while its tabs are pinned in both the sidebar and header. A fully pinned group must remain operable so the header tabs can be unpinned without changing sidebar pins.
- Add a focused test for the fully pinned-in-both-destinations case and verify the group control removes header pins while preserving sidebar pins.
- Re-run focused tests, typecheck, Cypher Graph Guardian, automation verification, and `git diff --check` before integration.
