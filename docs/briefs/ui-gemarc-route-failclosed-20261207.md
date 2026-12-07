# Brief: ui-gemarc-route-failclosed-20261207

**Agent**: worker
**Phase**: ui-gemarc-route-failclosed-20261207
**Created**: 2026-12-07 00:18:03

---

## Goal
Close the unauthenticated GemArc proxy gap tracked under WBS 7.14.2. The current dev route forwards GET health checks to local/remote services and forwards POST MCP calls without Star actor, Project owner, or capability checks. Until a versioned Star authorization owner is connected, the route must fail closed and must not contact either upstream.

## Ownership
This lane owns only:
- frontend/src/app/api/gemarc/route.ts
- frontend/src/app/api/gemarc/route.test.ts
- scripts/automation/ui_gemarc_route_failclosed.py
- docs/briefs/ui-gemarc-route-failclosed-20261207.md
Do not edit docs/WBS.md; the parent owns WBS reconciliation in its separate lane. Do not edit Prototype page.tsx; a separate candidate lane owns that file. Other agents and worktrees are active. Do not revert their changes; adapt only within this manifest.

## Required implementation
1. Make GET and POST return an explicit not-connected response without reading environment credentials, parsing or forwarding caller data, probing localhost, or making any fetch.
2. Keep the response bounded and free of internal URLs, secrets, upstream health, and false success data.
3. Add route tests that assert both methods fail closed and global fetch is never called.
4. Make all owned source changes reproducible through scripts/automation/ui_gemarc_route_failclosed.py with idempotent --apply and --check modes. Do not use seed/mock success as evidence.
5. Keep the existing route disabled until Star current-session, Project owner authorization, capability, and revocation/currentness checks are implemented in a separately accepted phase.

## Acceptance
- Run the new automation script twice with --apply, then --check; prove idempotency.
- Run the focused route tests and frontend typecheck through the purpose script or its recorded wrapper, and report exact commands and results.
- Run CypherGraph Guardian for changed source files and git diff --check.
- Confirm no upstream fetch occurs for GET or POST, including malformed POST.
- Commit only this manifest's files. Commit message must name scripts/automation/ui_gemarc_route_failclosed.py and this brief path.
- Do not merge, push, deploy, touch production, or change MAGOS claims. Parent will independently review and update WBS.
- Preserve the parent dev worktree and all existing lane registrations.

## Graph/source evidence from parent
Codebase Memory MCP search and check_index_coverage returned Transport closed. CodeGraph budget was exhausted after returning the current NAV_GROUPS source. Parent then read the exact current route source and searched consumers directly: route.ts contains an unauthenticated POST allowlist proxy and GET health probes; frontend/src/app/(app)/prototype/page.tsx is its only consumer found by rg. Re-check exact source before editing and disclose this graph-coverage limitation.


## 6. Read COMMENTS (任务卡留言, 必读, per 守门 v33)

(无任务卡留言)
