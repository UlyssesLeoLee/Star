# Worktree preview readiness correction

## Objective

Remove the remaining hard-coded Monaco sample from the Worktree detail UI so it cannot be mistaken for Worktree-scoped source content.

## Scope

- Update `frontend/src/app/worktree/page.tsx` to remove the local `src/lib/store.ts` sample preview and its unused Monaco-only wiring.
- Keep a clear, localized `未接入` state in the place where a real, authorized Worktree file preview would appear. The state must not render local seed content or imply that file access is connected.
- Add `scripts/automation/ui_worktree_preview_readiness.py` as the deterministic change/verification entry point for this single-file correction.

## Boundaries

- Do not reintroduce `IdeFileWorkspace` or use global `nemaTasks` from the Worktree detail route.
- Do not change the already runtime-bound Remote FileBrowser or the authorized `按文件开卡` route.
- Do not expand the scope to Team, Settings, App Matrix, or other modal work.

## Acceptance

- A focused Worktree page test verifies the unavailable state and absence of the sample preview.
- Frontend typecheck passes.
- Cypher Graph Guardian passes for changed source and generated metadata.
- `git diff --check` passes and only the registered Worktree page, script, and this brief change.
- Commit message includes `scripts/automation/ui_worktree_preview_readiness.py` and author is `Ulysses <ulysses@mavis.local>`.

## Review context

Codebase Memory project `STAR-D-Star` is indexed at stale fast generation `2026-11-15T15:38:24Z`. `LiveWorktreeDetails` and `MonacoEditor` were found by graph search (`has_more=false`); the outbound trace is incomplete for the sample block and not relied upon. Coverage for `frontend/src/app/worktree/page.tsx` is `metadata_changed`; `scripts/**` is excluded. Direct source in this worktree showed `Code preview` rendering a literal `src/lib/store.ts` seed at lines 969-995. This branch had no unique commits and was 7 commits behind `dev`; it was clean and fast-forwarded to `dev@5b17a069` before this brief was created.
