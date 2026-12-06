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

- Portal the task subwindow into the Group route's positioned central-content host (`[data-testid="group-task-card-modal-host"]`) inside `[data-testid="app-main"]`. Do not portal to all of `app-main`: the route-local `ProjectNavigation` is rendered inside it and must remain visible and interactive. Keep the Group header, outer shell navigation, and chat rail outside the overlay. If AppShell exists but the route host is missing, do not fall back to a viewport overlay; retain the task view without opening the subwindow. Preserve a viewport fallback only for a route rendered without AppShell.
- The dialog surface must use the full available main-area width and height, with `min-h-0` and scrolling contained inside the dialog content. Remove the fixed 1180px width cap and 92vh cap.
- Keep the top navigation, ProjectNavigation sidebar, and chat rail uncovered and interactive outside the dialog region. Since those controls remain interactive, expose the task surface as a non-modal dialog (`aria-modal="false"`). Keep backdrop dismissal and the existing task/CLI behavior unchanged.
- Add a focused static source-contract test asserting that the dialog targets the bounded central-content host, the host sits after ProjectNavigation and before the right panel, and AppShell-present/host-missing resolves without selecting viewport fallback. The test does not render the route or observe DOM attach/detach.
- Use the registered automation script as the deterministic, idempotent `--apply` and `--check` entry point. Do not change other dialogs, Team, BI/Settings routes, task authorization, CLI provider behavior, or task data.

## Acceptance

1. The focused static source-contract test passes and verifies the source declarations for central-content host scoping, navigation placement, non-modal semantics, adaptive full-size layout, contained scrolling, and projection-aware target dependencies. Dynamic browser lifecycle remains OPEN / NOT_RUN.
2. Automation `--apply` is idempotent and `--check` passes.
3. Frontend typecheck, Cypher Graph Guardian for changed TypeScript, and `git diff --check` pass.
4. Only the four scoped paths change. Commit author is `Ulysses <ulysses@mavis.local>` and the message includes `scripts/automation/ui_group_task_subwindow_layout.py`.
5. Do not integrate until independent Standards and Spec reviews pass.

## Lifecycle correction — 2026-12-06

- The production effect resolves the modal host after the authorized Group projection and current Worktree are available, and reruns when projection mode or Worktree ID changes. This is intended to refresh the target through loading/live transitions; the static test asserts the dependencies and clearing expression but does not observe DOM mount/unmount. An AppShell with no route host continues to resolve to `undefined`, never the viewport fallback.
- The focused static source-contract test was first run against the mount-only effect and failed because the expected lifecycle dependencies were absent. After the fix, the focused Vitest file passed 3 static assertions.
- Two consecutive automation `--apply` runs left the page and focused test unchanged after convergence; `--check` passed.
- `pnpm run typecheck`, Cypher Graph Guardian `--changed --stamp`, Cypher Graph Guardian `--changed`, and `git diff --check` passed.
- The focused test and source review cover the bounded layout contract; they do not constitute a live-host or production Worktree API end-to-end test.

## Independent review clarification (2026-12-06)

The lifecycle fix is present in source: the target effect runs after the projection/Worktree binding and depends on projection mode and Worktree ID; AppShell-present/host-missing remains `undefined`, so it never selects viewport fallback. However, `page.cli-layout.test.tsx` reads source and asserts structure/dependencies; it does not render the Group route or exercise DOM attach/detach. Describe that check as static source-contract coverage. Dynamic browser lifecycle and production Worktree API E2E remain OPEN / NOT_RUN.

For navigation scope, “top navigation” in this brief means the outer AppShell header, sidebar, and chat rail. The `LANE 应用` tabs are inside the central content host and are occluded while the full-center Task Card subwindow is open; this matches the requested full-center overlay. If future acceptance requires those Lane tabs to stay interactive, that requires a separate layout decision.
