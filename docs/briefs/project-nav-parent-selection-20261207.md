# Brief: project-nav-parent-selection-20261207

**Agent**: worker
**Phase**: project-nav-parent-selection-20261207
**Created**: 2026-12-07 08:07:09

---

## Objective
Fix stale descendant selection when a user changes Project in the Project -> Lane -> Worktree -> Branch tree.

## Parent discovery evidence
- CodeGraph project STAR-D-Star; indexed generation 2026-11-15T15:38:24Z, stale relative to current source.
- search_graph found ProjectRunTree.selectProject/selectLane/selectWorktree and navStore.setLaneContext.
- trace_path(ProjectRunTree.selectProject) found only setSelectedProjectId and setSidebarScope calls; project selection callers are fallback and authenticated trees.
- Coverage: ProjectRunTree.tsx/navStore.ts metadata_changed; ProjectRunTree.test.tsx excluded as fast-pattern. Parent directly inspected current source.
- Direct source: both FallbackProjectRunTree.selectProject (ProjectRunTree.tsx:278-281) and AuthenticatedProjectRunTree.selectProject (531-534) update Project/scope but do not update selected Lane/Worktree/Branch. selectLane clears descendants with setLaneContext(laneId, "", ""). Existing test "selecting a Project updates the Project context and clears Worktree focus" checks Run Directory focus only, not persisted nav descendants.
- WBS row 7.14.3 requires the hierarchy to stay intact and stale descendant/CLI checkout focus not to survive an incompatible parent selection.

## Worktree ownership
You own only:
- frontend/src/components/run/ProjectRunTree.tsx
- frontend/src/components/run/ProjectRunTree.test.tsx
- docs/briefs/project-nav-parent-selection-20261207.md
- scripts/automation/project_nav_parent_selection_20261207.py

Worktree/branch: C:/Users/leo19/.codex/worktrees/project-nav-parent-selection-20261207/Star, codex/project-nav-parent-selection-20261207, based on dev@6a272d119a1287d876dfab6ab9d351385ae41dd6.
You are not alone in the repository; preserve all changes outside these paths and do not revert other agents' work.

## Acceptance
1. Preserve Project -> Lane -> Worktree -> Branch structure and real authenticated Owner-backed directory behavior.
2. When selecting a different Project, do not retain Lane/Worktree/Branch unless current authoritative directory evidence proves each descendant still belongs beneath the selected Project. When not provable, clear the invalid descendants and old CLI checkout focus. Selecting the already active Project must not unnecessarily clear a valid child context.
3. Apply the same invariant in authenticated and explicitly badged demo fallback modes; never use demo seed data as authorization or production directory evidence.
4. Extend focused tests to assert selectedProjectId, selectedLaneId, selectedWorktreeId and selectedBranch after parent switches; cover same-project and new-project cases.
5. Add the registered Python focused-validation runner with the project @cypher header. Reconcile all changed source graph headers and run focused Vitest, frontend typecheck, CGG and diff-check.
6. Commit as Ulysses <ulysses@mavis.local>, with both docs/briefs/project-nav-parent-selection-20261207.md and scripts/automation/project_nav_parent_selection_20261207.py cited in the commit subject/body. Leave WBS 7.14.3 OPEN/PARTIAL; do not merge into root dev, which is dirty.

Do not expand into modal redesign or unrelated navigation. No evidence-free history claims.

## Implementation status
- Authenticated selection now keeps only the existing Lane/Worktree/Branch values whose complete Project → Lane → Worktree → Branch chain is present in the current owner-backed directory rows; missing or mismatched descendants are cleared from the deepest unproven level. Re-selecting the active Project leaves descendant context untouched.
- Demo fallback selection uses only its explicitly badged demo records to preserve a demo hierarchy. Those records do not enter the authenticated path or grant authorization.
- `setSelectedProjectId` clears descendant state when Project changes, so both selectors now set the Project first and then restore only the proven descendant prefix. The test mock models that clearing side effect.
- The authenticated Project link preserves Run Directory focus only when its current Worktree matches the Worktree retained by the selected Project; tests cover matching, mismatching, and unproven focus.
- Focused tests cover stale state clearing, a fully proven authenticated hierarchy, clearing only an unproven Branch while retaining its proven parents, same-Project selection, and demo fallback hierarchy handling.
- `py -3 scripts/automation/project_nav_parent_selection_20261207.py` passed: focused Vitest (16 tests), frontend TypeScript typecheck, CypherGraph Guardian (3 owned source files), and `git diff --check` (exit 0). Git emitted an LF-to-CRLF advisory for the pre-existing, out-of-scope `frontend/public/mockServiceWorker.js` status entry; its worktree/index/HEAD blob hashes match, and it is excluded from this change.
- WBS 7.14.3 remains OPEN/PARTIAL until its integration and wider owner/auth acceptance evidence is reviewed.

## 6. Read COMMENTS (任务卡留言, 必读, per 守门 v33)

(无任务卡留言)
