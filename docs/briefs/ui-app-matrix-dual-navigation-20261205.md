# Brief: ui-app-matrix-dual-navigation-20261205

**Agent**: worker
**Phase**: UI-REVIEW-REMEDIATION-20261205
**Created**: 2026-12-05 19:56:13

---

## Objective
Fix App Matrix availability and group-add state for independent sidebar pins and top-tab pins.

## Owned files
- frontend/src/components/nav/AppMatrixDrawer.tsx
- frontend/src/components/nav/__tests__/Sidebar.test.tsx only if an existing assertion must reflect the corrected behavior

## Required outcome
- Preserve independent sidebarItemIds and headerTabIds semantics; a module pinned in one place remains available to add to the other.
- Group card checked/available state must describe the actual destination and action, not a merged Set that conflates both nav collections.
- Align modal dimensions with the center content area and responsive viewport without a hard pixel cap; coordinate no shared files with other lanes.
- Keep runtime behavior explicit; no seed data or mock workflow.

## Verification
Do not add or run tests. Review the final diff and run only `git diff --check` if useful. Commit message must include `docs/briefs/ui-app-matrix-dual-navigation-20261205.md`. Report all remaining gaps.


## 6. Read COMMENTS (任务卡留言, 必读, per 守门 v33)

(无任务卡留言)
