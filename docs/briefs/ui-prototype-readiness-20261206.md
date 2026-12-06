# Prototype truthfulness correction

## Objective

Keep the Prototype page and its real GemArc example pipeline, while making its sample scope and unconnected Star workflows explicit.

## Scope

- Update `frontend/src/app/(app)/prototype/page.tsx` so local and remote GemArc calls are described as demo/example projects, not as the current Star Branch. The current request always sends `project: "prototype-demo"`.
- Mark the hard-coded preview, T-142/IPA context rows, and version history as sample content.
- Disable and label as `未接入` the controls without handlers: template selection, interactive preview, export/share, context attachment, task-card attachment, and Canvas association.
- Add a focused `page.test.tsx` asserting the example boundary and disabled/unconnected actions.
- Add `scripts/automation/ui_prototype_readiness.py` as a deterministic, idempotent change/verification entry point for the page.

## Boundaries

- Preserve the existing `/api/gemarc` provider calls and health check; do not store or expose credentials in the browser.
- Do not claim a Star Project/Branch/Task binding, persistence, or association that is not implemented.
- Do not modify navigation registry, Team/Settings, App Matrix, API route, or other files.

## Acceptance

- The page continues to expose the explicit GemArc example pipeline and accurately names local/remote demo source.
- No static sample or unhandled action is presented as a completed Star workflow.
- The focused Vitest test, frontend typecheck, Cypher Graph Guardian, and `git diff --check` pass.
- Commit only the registered page, test, script, and this brief; author `Ulysses <ulysses@mavis.local>` and include the script path in the commit message.

## Review context

Codebase Memory project `STAR-D-Star`, stale fast generation `2026-11-15T15:38:24Z`. `PrototypePage` search returned the route component (`has_more=false`); outbound trace found `callGemArc` by LSP at confidence 0.95. A broad GemArc route search was truncated (`has_more=true`), so the parent narrowed to exact POST/GET snippets. Coverage marks `page.tsx` and `/api/gemarc/route.ts` as `metadata_changed`; the direct sources were read. They show a real allowlisted GemArc proxy with env-only remote credentials, but the UI always sends `project: "prototype-demo"`; `branch` only selects the local GemArc endpoint. Static preview/context/version data are fixed, and several visible controls have no handler or only navigate without persisting an association.
