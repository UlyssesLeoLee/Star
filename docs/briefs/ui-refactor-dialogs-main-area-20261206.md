# Brief: ui-refactor-dialogs-main-area-20261206

**Agent**: worker
**Phase**: ui-refactor-dialogs-main-area-20261206
**Created**: 2026-12-06 10:26:34

---

## Task and owner
Move the two Refactor dialogs into the AppShell main region and give them responsive main-area bounds. Owner: worker; parent reviews and commits.

## Evidence and scope
CodeGraph confirms `AddRefactorColumnDialog` is rendered by RefactorSweepBoard and `AddRefactorCardsDialog` by the Refactor page. Current source uses `fixed inset-0`; neither has a covering component test. AppShell provides a positioned `[data-testid=app-main]` host. Codebase Memory MCP coverage returned `Transport closed`; index coverage is unknown. Baseline is `50919f2cb7c3e549aec3cf0d566f4649ffe04c70`.

## Required changes
1. Portal both dialogs into app-main when present and retain a viewport fallback outside AppShell.
2. Constrain each dialog to the available center area, support internal scroll at smaller sizes, keep global navigation visible, and preserve current keyboard/close/form behavior.
3. Add focused component coverage for containment, fallback and bounded layout.
4. Add `scripts/automation/ui_refactor_dialogs_main_area.py` with idempotent apply/check and source-drift guards.

## Ownership and exclusions
Only edit this lane manifest. Do not change Refactor data/API behavior, WBS, AppShell, Team, Settings, Prototype, Gantt, Harness, Context/Memory or Project Owner. Do not release or widen registrations.

## Verification and delivery
Run apply twice/check twice, focused tests and frontend typecheck if available. Report exact results. Do not commit; parent reviews and commits with the automation and this brief cited.


## 6. Read COMMENTS (任务卡留言, 必读, per 守门 v33)

(无任务卡留言)
