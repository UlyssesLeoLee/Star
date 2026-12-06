# Brief: ui-team-and-modal-layout-20261205

**Agent**: worker
**Phase**: UI-REVIEW-REMEDIATION-20261205
**Created**: 2026-12-05 19:56:13

---

## Objective
Implement the missing Team page layout redesign and responsive child-window sizing from the UI audit.

## Owned files
- frontend/src/app/team/page.tsx
- frontend/src/components/run/ProjectHierarchyManagerModal.tsx
- frontend/src/components/project/CreateProjectDialog.tsx
- frontend/src/components/agent-windows/AgentSettingsModal.tsx
- frontend/src/components/settings/HooksSettingsPanel.tsx
- frontend/src/components/settings/McpSettingsPanel.tsx
- frontend/src/app/(app)/settings/advanced/[tab]/McpSettingsPanel.tsx
- frontend/src/app/(app)/settings/advanced/[tab]/SkillsPluginsPanels.tsx
- frontend/src/components/sprint/SprintBoardView.tsx
- frontend/src/components/worktree-shared/StartFromPicker.tsx
- frontend/src/components/nav/AppHeader.tsx
- any new shared modal-layout helper you create

## Required outcome
- Redesign Team's internal layout while preserving AppShell's top navigation. Remove the redundant max-w-7xl restriction from the wide page and use the available central content area responsively.
- Make project/navigation and other owned child windows adapt to the center main area and available viewport, with scroll contained inside the panel. Prefer a shared layout contract where it fits existing ownership; don't introduce a global selector that changes active unowned dialogs.
- Remove the unused ChevronDown import.
- Do not modify frontend/src/components/board/WorkItemDetailDrawer.tsx; it is owned by an active task-card lane. Call out its sizing as an unresolved ownership dependency.

## Verification
Do not add or run tests. Review the final diff and run only `git diff --check` if useful. Commit message must include `docs/briefs/ui-team-and-modal-layout-20261205.md`. Report all remaining gaps.


## 6. Read COMMENTS (任务卡留言, 必读, per 守门 v33)

(无任务卡留言)
