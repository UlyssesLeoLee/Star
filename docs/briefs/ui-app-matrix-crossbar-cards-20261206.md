# Brief: ui-app-matrix-crossbar-cards-20261206

**Agent**: worker
**Phase**: ui-app-matrix-crossbar-cards-20261206
**Created**: 2026-12-06 23:29:48

---

## Task
Add direct regression coverage for independent sidebar and header pins in App Matrix cards.

## Owner and isolation
- Worker: this registered lane only.
- Branch: `codex/ui-app-matrix-crossbar-cards-20261206`.
- Worktree: `C:/Users/leo19/.codex/worktrees/ui-app-matrix-crossbar-cards-20261206/Star`.
- Base: `dev@6a272d119a1287d876dfab6ab9d351385ae41dd6`.
- Owned files: this brief, this automation script, and `frontend/src/components/nav/__tests__/AppMatrixDrawer.test.tsx`.
- Do not edit files outside the registered manifest. Do not rebase, merge, or clean up the lane.

## Current evidence
The baseline component already treats the destinations independently: a module remains available while either sidebar or header pin is missing, and the card exposes separate `pin-sidebar-<id>` and `pin-header-<id>` controls. Existing tests cover group header controls but do not cover the card-level cross-pin path. Preserve the current production implementation unless the new test demonstrates a concrete defect; report such a defect without editing unowned paths.

## Acceptance criteria
1. With a module pinned only in the sidebar, its card remains available; adding it to the header changes only `headerTabIds`, and the card disappears only after both destinations contain it.
2. With the same module pinned only in the header, its card remains available; adding it to the sidebar changes only `sidebarItemIds`, and the card disappears only after both destinations contain it.
3. Existing group-header control tests continue to pass.
4. Update the test file's Cypher graph header to match its actual imports, test cases, and exercised component.
5. Run the focused Vitest file, frontend typecheck, the idempotent automation `--check`, `git diff --check`, and CypherGraph Guardian for changed source files. Report each result and any limitations.

## Review and commit
- Keep the change limited to the two symmetric card-level regressions and their evidence.
- Do not use seed or mocked navigation behavior beyond the existing store setup in this test file.
- Commit author: `Ulysses <ulysses@mavis.local>`.
- Commit message must include `scripts/automation/ui_app_matrix_crossbar_cards_20261206.py` and the brief path.
- Before handoff, report current HEAD, changed files, validation output, and known gaps. Root agent performs review and integration.


## 6. Read COMMENTS (任务卡留言, 必读, per 守门 v33)

(无任务卡留言)

## Execution results
- Dependency setup: `pnpm install --offline --frozen-lockfile` from `frontend/` completed with 318 packages reused from the local pnpm store. The package manager reported that `msw` build scripts are ignored; focused tests and typecheck did not require them.
- Focused test: `pnpm exec vitest run src/components/nav/__tests__/AppMatrixDrawer.test.tsx` — 1 file, 6 tests passed.
- Frontend typecheck: `pnpm run typecheck` — passed.
- Automation: `py -3 scripts/automation/ui_app_matrix_crossbar_cards_20261206.py --root . --check` — passed.
- `git diff --check` — passed.
- Vite emitted its existing native config loader warning for `vitest.config.ts`; it did not affect the test result.
## Review follow-up
- Review found that the writer path could overwrite a completed brief on rerun. The automation now validates and preserves an existing complete brief, and fails closed on an incomplete one.
- Cypher headers now include the new symmetric test cases, their component/store interactions, and the dispatch script's file relationships.
- CodeGraph and Codebase Memory MCP were unavailable in the parent session (`Transport closed`); the review used the exact registered paths and current source/diff.
- This lane closes card-level cross-pin regression coverage only; broader WBS and production acceptance remain outside its manifest.
- Revalidation on 2026-12-07: focused Vitest 6/6, typecheck, brief check, repeat-run preservation, CypherGraph Guardian (2 changed source files), and diff check passed.
