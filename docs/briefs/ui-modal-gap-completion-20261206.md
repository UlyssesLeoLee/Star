# Brief: ui-modal-gap-completion-20261206

**Agent**: worker
**Phase**: UI-MODAL-GAP-REMEDIATION-20261206
**Created**: 2026-12-06 23:48:01

---

## Objective
Recheck WBS 8.3.1.2 responsive dialog sizing against the current dev baseline and finish only gaps in this MAGOS lane.

## Ownership and boundaries
This lane owns only:
- frontend/src/components/run/ProjectHierarchyManagerModal.tsx
- frontend/src/components/project/CreateProjectDialog.tsx
- frontend/src/components/agent-windows/AgentSettingsModal.tsx
- frontend/src/components/settings/HooksSettingsPanel.tsx
- frontend/src/components/sprint/SprintBoardView.tsx
- frontend/src/components/worktree-shared/StartFromPicker.tsx
- frontend/src/components/AppHeader.tsx
- scripts/automation/ui_modal_layout.py
- scripts/automation/__tests__/test_ui_modal_layout.py
- docs/briefs/ui-modal-gap-completion-20261206.md
Do not edit McpSettingsPanel.tsx: D:\Star has user-owned uncommitted changes there. Do not edit Team page, frontend/src/app/(app)/settings/**, WorkItemDetailDrawer, docs/WBS.md, or any other path.

## Required outcome
Keep each owned dialog within AppShell's central content area with responsive dimensions and bounded internal scrolling. Preserve current behavior and authorization boundaries; only change layout. Remove unused ChevronDown import only if still present. Update @cypher relations for edited source files. The automation script must be idempotent, fail closed, and skip McpSettingsPanel entirely so it cannot overwrite the user's dirty file. Use the existing brief's static verification workflow on a scratch copy.

## Verification
Run the automation against a scratch copy and compare its output; run focused tests, frontend typecheck, git diff --check and cgg_guard.py --changed --stamp for changed source files. Report any source already compliant and any remaining viewport/browser limitation. Commit message must include docs/briefs/ui-modal-gap-completion-20261206.md and scripts/automation/ui_modal_layout.py.

## 2026-12-07 follow-up

The coordinator superseded the original no-test instruction for this follow-up. Add an explicit non-mutating `--check` mode to the automation CLI and a focused Python test proving it checks the seven owned component files without requiring or touching `McpSettingsPanel.tsx`. Run that test and the available focused frontend modal tests. Keep component source unchanged unless a concrete regression is found.

## 6. Read COMMENTS (任务卡留言, 必读, per 守门 v33)

(无任务卡留言)
