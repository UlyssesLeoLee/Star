# Brief: matrix-shortcuts-hooks-20261129

**Agent**: worker
**Phase**: matrix-shortcuts-hooks-20261129
**Created**: 2026-11-29 06:20:03

---

# Task: fix the sidebar shortcuts Hook order

Only after the exact manifest is registered and the worktree exists, work in D:/Star/.worktrees/matrix-shortcuts-hooks-20261129 on codex/matrix-shortcuts-hooks-20261129, based on commit 68ac4b8f779edf0d72678a3b5aac7e77907d5d6a. Own only:
- frontend/src/components/nav/SidebarShortcuts.tsx
- frontend/src/components/nav/__tests__/SidebarShortcuts.test.tsx

You are not alone in the repository. Preserve the dirty root dev checkout and the existing inbox and Group worktrees; do not edit any other files, revert others' changes, change lane ownership, or perform Git mutations. The root Sidebar.test.tsx is dirty and must not be changed. Commit only if Git metadata is writable and the owner instructs; otherwise leave the result uncommitted.

Parent Tier 2 project D-Star: graph status and coverage calls timed out, so generation and coverage remain unknown; exact source and related tests were directly inspected. With the current root WIP, a focused 5-file navigation suite reported 34/34 assertions passing, but React emitted a Hook-order warning when shortcuts opened. SidebarShortcuts calls useModuleTranslation(item) inside utilityModules.map under the conditional open subtree; useModuleTranslation itself calls useTranslation. This conditionally changes the hooks of the parent. The normal TypeScript Vitest config could not start due node_modules realpath EPERM; an equivalent plain temporary config succeeded from frontend cwd. This warning is a current runtime test observation, not proof of a production crash.

Fix the Hook-order violation without changing navigation destinations, pin semantics, keyboard/focus behavior, hover, touch, or user-visible scope. A dedicated utility row component that calls its own hooks at the top level is one possible approach. Add a real component regression that opens and closes the shortcuts repeatedly and checks no Hook-order warning, plus meaningful keyboard/touch/hover behavior as appropriate; do not change the root WIP test file. A separate existing localization gap exists because shortcut labels consult navModules/modules while newer matrix labels live in appMatrix.modules; it depends on uncommitted dictionary changes and is outside this isolated fix. Do not claim it is fixed.

Run the new focused test and relevant existing baseline tests from the isolated branch, plus local type checking if feasible. Reconcile Cypher headers on the owned source and test, stamp and run the guardian against exactly those files. Report exact checks and unresolved integration, localization and production validation. No inferred or fabricated history.


## 6. Read COMMENTS (任务卡留言, 必读, per 守门 v33)

(无任务卡留言)
