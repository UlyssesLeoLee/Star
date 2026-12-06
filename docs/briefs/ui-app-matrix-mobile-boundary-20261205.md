# Brief: ui-app-matrix-mobile-boundary-20261205

**Agent**: worker
**Phase**: ui-review-20261205
**Created**: 2026-12-05 20:51:45

---

Scope: only `frontend/src/components/nav/AppMatrixDrawer.tsx`, `scripts/automation/ui_app_matrix_mobile_top_boundary.py`, and this brief. This is a narrow correction to the already merged App Matrix lane.

Finding: current overlay uses mobile `top-14` (56px), but AppHeader is fixed at 76px at every viewport. The overlay must start at 76px on every breakpoint. `RightChatRail` is fixed to the viewport at every breakpoint and occupies 56px collapsed or 320px expanded, so the overlay must also leave `var(--chat-rail-w,56px)` on the right on mobile and desktop. Preserve desktop sidebar boundary (64px collapsed / 256px expanded), mobile bottom navigation and safe-area boundary, and existing destination behavior. Do not leave the chat rail covered on narrow viewports.

Graph evidence: STAR-D-Star graph generation 2026-11-15T15:38:24Z, fast and stale. Parent located `AppMatrixDrawer` and `AppShell` with `search_graph`, traced AppShell calls, and checked exact path coverage (`metadata_changed`); source fallback confirmed AppShell main height `calc(100vh - 76px)`, AppHeader fixed height 76px, sidebar widths 64/256px, RightChatRail fixed at all breakpoints with width `var(--chat-rail-w,56px)` (56px / 320px), and mobile bottom nav 56px plus safe-area. Verify current source before editing.

Use only a new fail-closed purpose script `scripts/automation/ui_app_matrix_mobile_top_boundary.py` to apply the exact class correction. Preserve source line endings; do not rerun the old lane script or rewrite unrelated fields. Add/update Cypher metadata and run `cgg_guard.py --changed --stamp`. Rebuild in scratch, prove exact replay and idempotent/fail-closed behavior, then apply. Do not edit tests or run tests. `git diff --check` is allowed. Commit message must include the new script path and this brief. Commit author `Ulysses <ulysses@mavis.local>`. No merge; parent will independently review, rebase and integrate.

Acceptance: at all breakpoints, AppMatrix starts below the actual 76px AppHeader and leaves the live right chat rail width; mobile keeps bottom navigation/safe area visible; desktop keeps sidebar and chat bounds; navigation behavior is unchanged; only manifest paths change; scratch replay and Cypher guard pass.

## 6. Read COMMENTS (任务卡留言, 必读, per 守门 v33)

(无任务卡留言)
