# Worktree Group Task Card Subwindow Layout

## Objective

Make the Task Card subwindow opened from a Worktree Group use the available AppShell main workspace, adapting to the current viewport while keeping the top navigation, sidebar, and chat rail visible.

## Evidence

- User review report at the current conversation fixed the task subwindow as remaining work: it used a viewport-wide fixed overlay and `max-w-[1180px]`.
- Current `dev` baseline is `33963430793a3499a7f1d391aad2450b094e348b`. `frontend/src/app/worktree/layout.tsx` wraps this route in `AppShell`; `AppShell` exposes a positioned `[data-testid="app-main"]` workspace and reserves the right chat rail.
- Current `frontend/src/app/worktree/[id]/group/page.tsx` renders the task subwindow around lines 2905-2906 using `fixed inset-0` and `max-w-[1180px]`.
- Existing in-shell dialogs such as `ProjectHierarchyManagerModal` and the ProjectRunTree New Lane dialog use the AppShell main area and full available width/height. Reuse this behavior; do not build another shell.
- CodeGraph `STAR-D-Star` is indexed at stale fast generation `2026-11-15T15:38:24Z`. Search did not locate this large route component; coverage marks the page `metadata_changed`, focused test `missing`, and docs excluded. Direct source reads above are the current evidence.

## Scope

- `frontend/src/app/worktree/[id]/group/page.tsx`
- `frontend/src/app/worktree/[id]/group/page.cli-layout.test.tsx`
- `scripts/automation/ui_group_task_subwindow_layout.py`
- this brief

## Requirements

- Portal the task subwindow into `[data-testid="app-main"]` when present. Within AppShell, the overlay must be positioned relative to that main workspace, not the entire viewport; preserve a viewport fallback only for a route rendered without AppShell.
- The dialog surface must use the full available main-area width and height, with `min-h-0` and scrolling contained inside the dialog content. Remove the fixed 1180px width cap and 92vh cap.
- Keep the top navigation, sidebar, and chat rail uncovered and interactive outside the dialog region. Keep backdrop dismissal and the existing task/CLI behavior unchanged.
- Add a focused contract test proving the dialog is attached to the main workspace and no longer uses viewport-wide fixed sizing or fixed pixel caps.
- Use the registered automation script as the deterministic, idempotent `--apply` and `--check` entry point. Do not change other dialogs, Team, BI/Settings routes, task authorization, CLI provider behavior, or task data.

## Acceptance

1. The focused layout test passes and verifies main-workspace scoping, adaptive full-size layout, and contained scrolling.
2. Automation `--apply` is idempotent and `--check` passes.
3. Frontend typecheck, Cypher Graph Guardian for changed TypeScript, and `git diff --check` pass.
4. Only the four scoped paths change. Commit author is `Ulysses <ulysses@mavis.local>` and the message includes `scripts/automation/ui_group_task_subwindow_layout.py`.
5. Do not integrate until independent Standards and Spec reviews pass.
