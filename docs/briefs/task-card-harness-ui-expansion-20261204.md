# Brief: task-card-harness-ui-expansion-20261204

**Agent**: worker
**Phase**: task-card-harness-ui-expansion
**Created**: 2026-12-04 20:06:20

---


Task: implement the Task Card harness tab surfaces clarified by the user: Agent CLI, Agent GUI, and Shared Memory within the Task Card detail drawer.

Existing lane: codex/task-card-cli-layout-20261202
Worktree: D:\\Star\\.worktrees\\task-card-cli-layout-20261202
Base HEAD: 624859e7ec446890e078642d6142157e195c3770; current integration target dev is ab0db65c31786db21b65d62eba587fda422b81f2. The existing dirty diff has already been reviewed read-only by the parent and one verifier.

User authorization: the active user goal is to complete the Memory Phase 10, Google Phase 11, and Task Card harness-composition WBS. The user explicitly clarified that the Task Card needs an option to open other Agent GUIs alongside CLI and to compose their memory. This follow-up authorizes extending the already registered Task Card drawer lane. Preserve all pre-existing changes; do not reset, overwrite, or drop them.

Verifier findings to preserve:
- The drawer's current dirty CLI change is a link to /worktree/{id}/group?app=backlog&work_item_id=...&scope=WORKTREE&cli=1, not an embedded provider session.
- The group route checks task/worktree binding and requires a session/ticket, but GroupApiState defaults its session provisioner to None; therefore no real provider/runtime session is proven.
- The prior drawer's terminal REST path only appended text to in-memory terminal scrollback; it did not prove shell execution. The new local-note/chat language avoids overstating execution.
- Task Card page must not claim that the CLI runtime is connected; startup is controlled by server capability/authorization and may be unavailable.
- Current tab set is details/cli/comments/history. The harness design requires distinct CLI, GUI, and Shared Memory tabs. GUI and memory must show honest unavailable states until provider adapters and Memory Owner are actually wired.

Only edit these owned source paths:
- frontend/src/components/board/WorkItemDetailDrawer.tsx
- frontend/src/components/board/WorkItemDetailDrawer.test.tsx
- docs/briefs/task-card-harness-ui-expansion-20261204.md (this dispatch brief)

Do not edit TaskCardCommand.tsx or its test in this follow-up; preserve their existing dirty changes. Do not touch backend/provider files, docs/implementation-plans/**, Cargo.lock, other worktrees, or any unowned files.

Implementation requirements:
1. Keep the existing CLI link and its Worktree/Task binding checks, but make UI copy truthful about server-side session availability; don't claim that local notes or the route itself are an external Agent session.
2. Add a separate Agent GUI tab. It may only show a verified provider capability if an existing API actually supplies one. No arbitrary URLs, iframe, browser-cookie sharing, or fake provider list. With no capability source, show a clear unavailable state and disabled open action.
3. Add a separate Shared Memory tab. Do not read, seed, or write any memory in this lane. Show that Memory Owner/current-scope authorization is not connected and disable memory actions; do not treat Worktree/tenant/JWT context as authorization. Keep Task Card and Canvas separate.
4. Add focused tests for tab visibility/selection, Worktree-bound CLI link gating, GUI unavailable behavior, and Shared Memory fail-closed behavior. Update the CypherGraph source header hash if required.
5. Run the focused Vitest file(s), frontend typecheck, git diff --check, and the CypherGraph Guardian check/stamp for edited source files. Report the commands and exit statuses. Do not run provider install, external GUI, OAuth, DB migration, deployment, or target acceptance.
6. Keep WBS rows 7.8.2–7.8.6, 8.7.7–8.7.9, and 9.14 OPEN/PARTIAL as evidence dictates. UI tabs do not close provider/runtime/Memory Owner/RLS/AC gates.

Commit only accepted Task Card UI source/test/brief changes as Ulysses <ulysses@mavis.local>. Include scripts/automation/dispatcher.py and docs/briefs/task-card-harness-ui-expansion-20261204.md in the commit message. Do not rebase, merge, push, release, or clean up; parent owns review and integration.


## 6. Read COMMENTS (任务卡留言, 必读, per 守门 v33)

(无任务卡留言)

## Implementation result — 2026-12-04

- Added separate CLI, Agent GUI, and Shared Memory tabs to the Task Card detail drawer. The tab bar scrolls horizontally on narrow layouts.
- CLI remains a link to the Worktree Task CLI route. Copy states that server authorization and a matching Session/ticket control terminal access; this drawer does not claim a provider/runtime session is connected or execute commands.
- Agent GUI has no verified capability source, so it reports unavailable and keeps its open action disabled. It accepts no URL and renders no iframe.
- Shared Memory does not read, prefill, or write memory. Memory Owner authorization/revision/receipt is unavailable; read and candidate-write actions are disabled. Task Card and Canvas scopes remain independent and user-global memory is not loaded.
- WBS and backend/provider files were not changed. These UI surfaces do not close the provider, Runtime, Memory Owner, RLS, or acceptance gates; rows 7.8.2–7.8.6, 8.7.7–8.7.9, and 9.14 remain OPEN/PARTIAL as applicable.

### Validation evidence

| Command | Result |
|---|---|
| `npm ci --no-audit --no-fund` (from `frontend/`) | PASS; installed from the existing lockfile. Node 22.19.0 emitted an engine warning because `jsdom@31.0.0` declares Node `^22.22.2 || ^24.15.0 || >=26.0.0`; focused test and typecheck still passed. |
| `npm run test -- src/components/board/WorkItemDetailDrawer.test.tsx src/components/board/TaskCardCommand.test.tsx` (from `frontend/`) | PASS; 2 files, 30 tests. |
| `npm run typecheck` (from `frontend/`) | PASS (`tsc --noEmit`). |
| `py -3 C:\Users\leo19\.codex\skills\CypherGraph-Guardian\skill\cypher-graph-guardian\scripts\cgg_guard.py --stamp frontend/src/components/board/WorkItemDetailDrawer.tsx` | PASS; 1 source file. |
| `py -3 C:\Users\leo19\.codex\skills\CypherGraph-Guardian\skill\cypher-graph-guardian\scripts\cgg_guard.py frontend/src/components/board/WorkItemDetailDrawer.tsx frontend/src/components/board/WorkItemDetailDrawer.test.tsx` | PASS; 2 owned drawer paths. |
| `git diff --check` and `git diff --cached --check` | PASS; no whitespace errors. |

`npm ci` caused `frontend/public/mockServiceWorker.js` to appear modified in Git status; its content diff was empty and it was restored to the clean HEAD version because it was not listed before installation. No lockfile or persistent change to that file is included. No provider install, external GUI, OAuth, migration, deployment, or target acceptance was run.

## Independent review remediation — 2026-12-04

- The verifier found incomplete tab keyboard/ARIA relationships. Added roving focus with Left/Right/Home/End navigation, one tab stop, stable `aria-controls`/`aria-labelledby` links, and tabpanel roles for view-mode panels. New-task details does not claim a tab relationship when its tab bar is absent.
- Follow-up review found inactive panels were unmounted, leaving some `aria-controls` targets absent. Added hidden tabpanel anchors for inactive tabs and assertions that all tab targets always resolve.
- The verifier found that Worktree chat used the globally selected branch even when it differed from the Task Card binding. Worktree chat now requires the selected Project and Worktree to match the Task Card and derives the topic branch from the Task Card's bound `branch_name`; mismatches show an alert and do not post.
- Added focused coverage for keyboard selection, ARIA linkage, task-branch routing, and mismatched Worktree rejection.

### Follow-up validation evidence

| Command | Result |
|---|---|
| `npx vitest run src/components/board/WorkItemDetailDrawer.test.tsx src/components/board/TaskCardCommand.test.tsx` (from `frontend/`) | PASS; 2 files, 32 tests. |
| `npm run typecheck` (from `frontend/`) | PASS (`tsc --noEmit`). |
| `py -3 C:\Users\leo19\.codex\skills\CypherGraph-Guardian\skill\cypher-graph-guardian\scripts\cgg_guard.py --changed --stamp` | PASS; both changed source files. |
| `git diff --check` | PASS; no whitespace errors. |

External Provider GUI, real CLI provider/runtime, and Memory Owner remain unavailable and are not represented as connected by these UI changes.
