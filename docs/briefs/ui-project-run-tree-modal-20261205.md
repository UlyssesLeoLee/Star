# Brief: ui-project-run-tree-modal-20261205

**Agent**: worker
**Phase**: ui-review-20261205
**Created**: 2026-12-05 20:39:37

---

Scope: only `frontend/src/components/run/ProjectRunTree.tsx`, `scripts/automation/ui_project_run_tree_modal.py`, and this brief.

Goal: correct the new Lane modal sizing called out in the 2026-12-05 UI audit (`max-w-md`) so it adapts to AppShell's central `app-main` region and keeps the shell navigation/chat rail visible. Match the project modal behavior already integrated on dev where appropriate, but inspect current source and requirements before editing. Preserve existing create-lane behavior and authorization/state logic.

Graph evidence (provisional due stale coverage): Codebase Memory project STAR-D-Star, generation 2026-11-15T15:38:24Z, fast mode. `search_graph` found `ProjectRunTree` in `frontend/src/components/run/ProjectRunTree.tsx` (module lines 1-537; function lines 92-102); `trace_path` inbound showed `Sidebar` and `MobileBottomNav`. `check_index_coverage` reported metadata_changed, so read current source directly. Parent confirmed no MAGOS path conflict and registered this exact manifest.

Implementation constraints: follow `AGENTS.md` v19 by applying code only through this purpose script; commit message must include the script path and this brief path. Maintain a real Cypher header and run `cgg_guard.py --changed --stamp`. Make the script fail closed on source drift, restrict writes to the manifest path, and verify deterministic scratch replay and diff parity before source writes. Do not change Team, advanced settings routes, WorkItemDetailDrawer, AppMatrix, WBS, or automation registry. Do not add or run tests. Run only non-test checks such as replay, Cypher guard, and `git diff --check`.

Acceptance: the Lane dialog bounds align with the AppShell central workspace on narrow and wide viewports, preserve top/side navigation, and keep long content scrollable. Source transformation is replayable from the lane base, only manifest-owned files change, Cypher metadata is current, and worktree is clean after a commit authored as `Ulysses <ulysses@mavis.local>`.

## 6. Read COMMENTS (任务卡留言, 必读, per 守门 v33)

(无任务卡留言)
