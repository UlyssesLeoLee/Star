# Brief: ui-app-matrix-automation-20261205

**Agent**: worker
**Phase**: UI-REVIEW-AUTOMATION-REMEDIATION-20261205
**Created**: 2026-12-05 20:09:20

---

## Objective
Rework the current uncommitted AppMatrix fix so its source modification is applied by the lane's automation script per AGENTS.md §4.1 v19.

## Owned files
- frontend/src/components/nav/AppMatrixDrawer.tsx
- frontend/src/components/__tests__/Sidebar.test.tsx (only existing assertions if needed)
- scripts/automation/ui_app_matrix_navigation.py (added to this lane's MAGOS manifest)

## Required outcome
- Preserve independent sidebarItemIds/headerTabIds behavior: modules remain available for the other destination; group state/action describe the actual header destination.
- Keep the modal within the center workspace region with responsive dimensions.
- Save the exact current AppMatrix diff before restoring its source file; make the automation script apply the change deterministically from the lane base, then compare the script result against the saved diff. The script must fail closed on unexpected source anchors and be safe to rerun or clearly reject an already-applied patch.
- Update the Python script's Cypher metadata with evidence; run `cgg_guard.py --changed --stamp` after final reconciliation.
- Do not modify registry/i18n or create a shared helper. Do not add tests.

## Verification
Do not run tests. Static diff review, scratch-base reproduction, `git diff --check`, and the required Cypher guard are allowed. Commit message must include this brief and `scripts/automation/ui_app_matrix_navigation.py`. Report commands, SHA, and residuals.


## 6. Read COMMENTS (任务卡留言, 必读, per 守门 v33)

(无任务卡留言)
