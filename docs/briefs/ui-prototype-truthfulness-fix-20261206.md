# Prototype UI Truthfulness Fix

**Date:** 2026-12-06
**Scope:** `/prototype` page and focused regression coverage
**Status:** Implemented and locally validated in the isolated lane

## Purpose

Keep the Prototype page useful as a static example while making its integration state accurate. A connected provider health check does not prove that the current Star actor is authorized for a Project, or that an owner-backed generation operation exists.

## Source findings

- The page has no binding to the active Star Project, Lane, Worktree, task card, or Canvas. Before this change, its preview, context references, and version list were fixed examples.
- `frontend/src/app/api/gemarc/route.ts` exposes a read-only `GET` health check. Its `POST` handler validates the MCP method and tool allowlist and uses server environment credentials, but it does not validate a current Star actor, Project authorization, owner binding, or execution budget.
- Therefore the page may display connector health, but it must not send the prompt to the proxy or report that a Star generation succeeded.

## Behavior

- Keep the static preview and example references explicitly labeled; show version history as unavailable until a persisted source is connected.
- Make the prompt a read-only example and disable generation until a current authorized Star Project binding and owner-backed API are available.
- Label the flow as a plan/example, without live execution status.
- Keep the provider health display read-only and describe the choices as service status, not as bound projects.
- Keep task-card, Canvas, export, share, and editor actions visibly marked as unconnected and disabled.

## Acceptance criteria

| ID | Criterion | Status |
|---|---|---|
| AC-PT-01 | No `/prototype` UI action sends a `POST` to `/api/gemarc` while no Star owner binding exists, even when the connector health check returns online. | PASS |
| AC-PT-02 | Generation and persistence actions show an explicit unconnected state and are disabled. | PASS |
| AC-PT-03 | Static preview and references are labeled as examples; no generated version is shown without a persisted source. | PASS |
| AC-PT-04 | Connector health is presented as connectivity only, without implying Star authorization or Project ownership. | PASS |
| AC-PT-05 | The page shows no fabricated task, requirement, or generated-version identifier. | PASS |
| AC-PT-06 | Static success styling does not claim that a repository action was executed. | PASS |

## Known gaps

- A Star-owned generation path remains open: it needs request-time actor and Project authorization, a current owner binding, policy/budget checks, and auditable result handling before the UI can enable generation.
- The existing `/api/gemarc` `POST` route is outside this lane and still lacks Star owner authorization. The Prototype UI no longer calls it; server-side authorization remains an independent follow-up.
- No Star persistence binding for prototype versions, task cards, Canvas, or exports was found in this lane's scope.

## Validation

- Focused Prototype Vitest: 5 passed.
- `pnpm --dir frontend run typecheck`: passed.
- `git diff --check`: passed.
- `scripts/automation/ui_prototype_truthfulness_20261206.py --apply` followed by `--check`: passed; repeated apply produced no file changes.
- CypherGraph Guardian `--changed --stamp`: passed for all 3 changed source files.
- Frontend dependencies were installed using `pnpm --dir frontend install --frozen-lockfile`; `frontend/pnpm-lock.yaml` stayed unchanged.

## Revision history

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-12-06 | Disabled unbound generation, preserved the read-only connector health display, and documented the example boundary and open server-side authorization gap. |
