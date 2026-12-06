# Brief: ui-ide-context-and-prototype-20261205

**Agent**: worker
**Phase**: UI-REVIEW-REMEDIATION-20261205
**Created**: 2026-12-05 19:56:13

---

## Objective
Resolve the security/context and navigation findings from the UI audit on current dev.

## Owned files
- frontend/src/app/worktree/page.tsx
- frontend/src/app/remote/files/[id]/page.tsx
- frontend/src/lib/nav/registry.ts
- frontend/src/lib/i18n/en.ts
- frontend/src/lib/i18n/ja.ts
- frontend/src/lib/i18n/zh-CN.ts
- frontend/src/app/(app)/prototype/page.tsx (only if needed to prevent simulated actions appearing live)

## Required outcome
- Remove the Worktree detail IDE mount that feeds global localStorage `nemaTasks`; do not add a replacement local seed. Keep file editing on the existing authorized `kanban?view=files` path with its current `probeKernel` contract.
- Restore `/remote/files/[id]` to the remote runtime's FileBrowser as the primary/default view, retain runtime.id/hostname binding, and remove unrelated local Nema data and the inconsistent AppShell wrapper unless the sibling route contract proves otherwise.
- Keep the requested prototype surface discoverable only with an unambiguous simulated/not-connected status; disable or relabel operations that imply persistence/export/task attachment when not wired. Synchronize English/Japanese/Chinese copy and Canvas group description.
- Do not claim production integration that source does not prove. No historical claims without `git log -p --follow` evidence.

## Verification
Do not add or run tests. Review the final diff and run only `git diff --check` if useful. Commit message must include `docs/briefs/ui-ide-context-and-prototype-20261205.md`. Report all remaining gaps.


## 6. Read COMMENTS (任务卡留言, 必读, per 守门 v33)

(无任务卡留言)
