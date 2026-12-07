# Prototype UI Truthfulness Fix

**Date:** 2026-12-07
**Scope:** `/prototype` page and focused regression coverage
**Status:** Implemented and locally validated in the isolated lane

## Purpose

Keep the Prototype page useful as a static example while making its integration state accurate. A connected provider health check does not prove that the current Star actor is authorized for a Project, or that an owner-backed generation operation exists.

## Source findings

- The page has no binding to the active Star Project, Lane, Worktree, task card, or Canvas. Before this change, its preview, context references, and version list were fixed examples.
- This lane's base still contains the older `/api/gemarc` handler: GET probes local/remote health and POST forwards allowlisted MCP requests without Star actor, Project-owner, or execution-budget authorization.
- A separate route-lane commit (`91fd6f63f18df091ded8ecb66d89a1629ccb20b7`) now defines the fail-closed contract: GET and POST return 503 `GEMARC_NOT_CONNECTED`, `status: not_connected`, and local/remote `not_connected` without upstream requests. It is not in this lane's history, so this UI change handles that response shape without importing or relying on the route-lane source.
- Connector health does not prove Star authorization. The page must never render a healthy response as online or enable a Star operation from it.

## Behavior

- Keep the static preview and example references explicitly labeled; show version history as unavailable until a persisted source is connected.
- Make the prompt a read-only example and disable generation until a current authorized Star Project binding and owner-backed API are available.
- Label the flow as a plan/example, without live execution status.
- Render `GEMARC_NOT_CONNECTED` or `not_connected` as “GemArc 未接入”; treat legacy health payloads as “Star 项目授权未接入”. Do not show online/offline labels or local/remote health selectors.
- Keep the connector status read-only; it does not imply a bound Project or enabled generation capability.
- Keep task-card, Canvas, export, share, and editor actions visibly marked as unconnected and disabled.

## Acceptance criteria

| ID | Criterion | Status |
|---|---|---|
| AC-PT-01 | No `/prototype` UI action sends a `POST` to `/api/gemarc` while no Star owner binding exists, even when a legacy provider health response is healthy. | PASS |
| AC-PT-02 | Generation and persistence actions show an explicit unconnected state and are disabled. | PASS |
| AC-PT-03 | Static preview and references are labeled as examples; no generated version is shown without a persisted source. | PASS |
| AC-PT-04 | Explicit `GEMARC_NOT_CONNECTED` / `not_connected` is shown as “GemArc 未接入”; legacy health never implies Star authorization, and no online/offline or local/remote health switch remains. | PASS |
| AC-PT-05 | The page shows no fabricated task, requirement, or generated-version identifier. | PASS |
| AC-PT-06 | Static success styling does not claim that a repository action was executed. | PASS |

## Known gaps

- A Star-owned generation path remains open: it needs request-time actor and Project authorization, a current owner binding, policy/budget checks, and auditable result handling before the UI can enable generation.
- The route fail-closed commit remains a separate candidate and is not integrated into this lane. The base route still exposes its older health/forwarding behavior; this UI never sends POST, and route integration remains a separate server-side gate.
- No Star persistence binding for prototype versions, task cards, Canvas, or exports was found in this lane's scope.

## Validation

- `py -3 scripts/automation/ui_prototype_truthfulness_20261206.py --apply` twice, then `--check`: passed; SHA-256 for page and test was unchanged after the repeated apply.
- `pnpm exec vitest run "src/app/(app)/prototype/page.test.tsx"`: 3 passed.
- `pnpm run typecheck`: passed.
- CypherGraph Guardian `--changed --stamp`: passed for all 3 changed source files.
- `git diff --check`: passed.
- Parent CodeGraph/Codebase Memory MCP calls returned `Transport closed`; both lane briefs and route/page/test sources were checked directly in their separate worktrees. The route-lane commit is not an ancestor of this lane.

## Revision history

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-12-06 | Disabled unbound generation, preserved the read-only connector health display, and documented the example boundary and open server-side authorization gap. |
| 0.2 | 2026-12-07 | Map the fail-closed response to “GemArc 未接入”, remove local/remote health switching and online/offline wording, and test zero-POST behavior against explicit and legacy responses. |
