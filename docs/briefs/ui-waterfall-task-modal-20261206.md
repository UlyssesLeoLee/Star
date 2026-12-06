# Brief: ui-waterfall-task-modal-20261206

**Agent**: worker
**Phase**: ui-waterfall-task-modal-20261206
**Created**: 2026-12-06 10:23:26

---

## Task and owner
Move the Waterfall Task Create modal into the AppShell main workspace and constrain it to that area. Owner: worker; parent reviews and commits.

## Evidence and scope
CodeGraph source locates `frontend/src/components/ipa-skills/WaterfallTaskCreateModal.tsx`; current on-disk source uses a `fixed inset-0` viewport overlay. AppShell main host is positioned at `[data-testid=app-main]`. Codebase Memory MCP coverage check returned `Transport closed`, so index coverage is unknown. Current dev baseline is 50919f2cb7c3e549aec3cf0d566f4649ffe04c70.

## Required changes
1. Portal the modal into `[data-testid=app-main]` when available and use a viewport fallback outside AppShell.
2. Fit the form to the available center region, allow internal scrolling on constrained viewports, and keep the global nav/header visible.
3. Preserve submission, directory status, provider draft behavior, accessibility and close interactions. Do not claim any mock or provider as connected.
4. Add focused component coverage and `scripts/automation/ui_waterfall_task_modal.py` with idempotent check/apply and source-drift guards.

## Ownership and exclusions
Only change this lane manifest. Do not edit WBS, AppShell, Team, Settings, Prototype, Gantt, Harness, Context/Memory or Project Owner files. Do not release registrations or widen scope.

## Verification and delivery
Run apply twice/check twice, focused tests and frontend typecheck if available. Report exact commands, results and limitations. Do not commit; parent reviews and commits with the automation and this brief cited.


## 6. Read COMMENTS (任务卡留言, 必读, per 守门 v33)

(无任务卡留言)
