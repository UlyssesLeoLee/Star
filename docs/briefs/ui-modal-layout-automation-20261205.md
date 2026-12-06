# Brief: ui-modal-layout-automation-20261205

**Agent**: worker
**Phase**: UI-REVIEW-AUTOMATION-REMEDIATION-20261205
**Created**: 2026-12-05 20:09:20

---

## Objective
Implement the owned modal sizing/import cleanup through the lane's automation script per AGENTS.md §4.1 v19.

## Owned files
- frontend/src/components/run/ProjectHierarchyManagerModal.tsx
- frontend/src/components/project/CreateProjectDialog.tsx
- frontend/src/components/agent-windows/AgentSettingsModal.tsx
- frontend/src/components/settings/HooksSettingsPanel.tsx
- frontend/src/components/settings/McpSettingsPanel.tsx
- frontend/src/components/sprint/SprintBoardView.tsx
- frontend/src/components/worktree-shared/StartFromPicker.tsx
- frontend/src/components/AppHeader.tsx
- scripts/automation/ui_modal_layout.py (added to this lane's MAGOS manifest)

## Required outcome
- Use an idempotent, fail-closed script to apply source transformations; verify it on a scratch copy and compare outputs before finalizing the lane.
- Keep dialogs inside AppShell's central workspace frame, using responsive full-area sizing and contained scrolling; remove unused ChevronDown import.
- Do not alter AppShell or create unmanifested files.
- Preserve the blocked files exactly: Team page, all `frontend/src/app/(app)/settings/**`, and `frontend/src/components/board/WorkItemDetailDrawer.tsx`. User chose to keep those MAGOS registrations.
- Update Cypher metadata and run `cgg_guard.py --changed --stamp` after all source edits.

## Verification
Do not add or run tests. Static diff review, scratch-base script reproduction, `git diff --check`, and required Cypher guard are allowed. Commit message must include this brief and `scripts/automation/ui_modal_layout.py`. Report covered files and blocked Team/settings/task-card items.


## 6. Read COMMENTS (任务卡留言, 必读, per 守门 v33)

(无任务卡留言)
