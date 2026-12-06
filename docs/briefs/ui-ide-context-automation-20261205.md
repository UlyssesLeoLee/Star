# Brief: ui-ide-context-automation-20261205

**Agent**: worker
**Phase**: UI-REVIEW-AUTOMATION-REMEDIATION-20261205
**Created**: 2026-12-05 20:09:20

---

## Objective
Bring the existing IDE context fixes into compliance with AGENTS.md §4.1 v19 by making the source change reproducible through the lane's owned automation script.

## Owned files
- frontend/src/app/worktree/page.tsx
- frontend/src/app/remote/files/[id]/page.tsx
- scripts/automation/ui_ide_context_remediation.py (added to this lane's MAGOS manifest)

## Required outcome
- The script must deterministically apply the exact source edits from the pre-lane baseline; validate it on a scratch copy of those two baseline files and compare resulting hashes/diff to the committed source. Do not use a no-op validator as the change mechanism.
- Keep the already accepted behavior: no global nemaTasks in Worktree or Remote views; remote runtime FileBrowser is the default, and its visible mock/unconnected state remains honest.
- Preserve current Cypher graph relations and freshness stamp; after script/source reconciliation run `cgg_guard.py --changed --stamp` from the worktree root.
- Rewrite this private, unpushed lane history only as needed so the code-change commit contains the automation script and its message cites both this brief and `scripts/automation/ui_ide_context_remediation.py`. Keep the Cypher reconciliation commit ordered after source changes. Do not force push or touch other branches.
- Do not edit registry/i18n/prototype page: `codex/context-memory-ui-20261205` owns `registry.ts`.

## Verification
Do not add or run tests. You may execute the automation script against the scratch baseline, `git diff --check`, and the required Cypher guard. Report script command, reproduction comparison, commit SHAs, and deferred prototype navigation.


## 6. Read COMMENTS (任务卡留言, 必读, per 守门 v33)

(无任务卡留言)
