# Brief: task-card-harness-ui-scope-addendum-20261204

**Agent**: integrator
**Phase**: task-card-harness-ui-scope-addendum
**Created**: 2026-12-04 20:25:01

---

Task: addendum to Task Card harness UI expansion scope after independent review.

Lane/worktree: codex/task-card-cli-layout-20261202 at D:\\Star\\.worktrees\\task-card-cli-layout-20261202.
Integration target dev: ab0db65c31786db21b65d62eba587fda422b81f2.

The independent read-only reviewer compared the dirty CLI layout diff with current dev. It found that the Drawer removes the onHandoff callback from the task command widget, while the pre-existing dirty TaskCardCommand.tsx and test diff conditionally renders the handoff control only when a handler is supplied. Without those already-existing changes, the rebased Drawer path can expose a handoff control without a handler. The two focused test files passed together: 30/30.

Commit cdb6bb44 includes the two already-reviewed, pre-existing TaskCardCommand files, the Drawer source/test, and the UI expansion brief. The TaskCardCommand content was not further edited; it was included to preserve the existing conditional handoff fix. The commit did not include mockServiceWorker.js or the older CLI/review briefs.

This addendum records why those two existing source diffs were included in the UI commit. It does not claim that the CLI runtime, third-party providers, GUI adapter, Memory Owner, current authorization, target DB/RLS, OAuth, or any AC gate is complete.

Only this addendum brief path is in scope for the follow-up commit. Do not modify source, stage unrelated files, touch another worktree, or rebase/merge/push/release/clean up. Commit author is Ulysses <ulysses@mavis.local>; commit message must cite scripts/automation/dispatcher.py and this brief path.

## 6. Read COMMENTS (任务卡留言, 必读, per 守门 v33)

(无任务卡留言)
