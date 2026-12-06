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

## Dispatch and verification notes

- Keep the existing real GemArc proxy and example generation path intact; label fixed preview/context/version data and disable every unhandled attachment, export, share, template, or interactive-preview control.
- The deterministic automation file is already present as an untracked partial result. Preserve and complete it; add its own valid Cypher header, keep edits idempotent, and report `--apply`/`--check` output.
- Add/update the focused page test and reconcile source/test graph headers. Run focused Vitest, frontend typecheck, Guardian, and `git diff --check` before committing only the registered page, page test, script, and brief.

## Verification result

- `py -3 scripts/automation/ui_prototype_readiness.py --apply` and `--check`: PASS.
- `pnpm exec vitest run 'src/app/(app)/prototype/page.test.tsx'`: 1 test passed. It checks the mock health endpoint, disables unconnected actions, and confirms the six generated GemArc calls keep `project=prototype-demo`.
- `pnpm run typecheck`: PASS.
- Cypher Graph Guardian `--changed --stamp`: PASS for the page, page test, and automation script.
- The GemArc test uses a stubbed `/api/gemarc` response; no live remote GemArc request was made.

## Independent review remediation — 2026-12-06

- Health state must follow only the currently selected GemArc endpoint. Remove the fallback that reports `up` when the non-selected endpoint is healthy. While the selected endpoint is checking or down, disable generation and do not issue pipeline requests.
- Extend the focused page tests to cover remote selected/local healthy/remote down and local selected/remote healthy/local down. Verify the displayed state and that generation stays disabled with no POST to the unavailable source.
- The zoom, fit, layers, comments, and color footer affordances have no handlers. Remove them or label them as static, unavailable examples with disabled semantics; do not leave them visually presented as working controls. Add assertions for their final state.
- Keep the existing `project=prototype-demo` and selected-source request boundary, preserve the provider proxy/API, and do not touch nav, Team, Settings, or shared i18n.
- Update `scripts/automation/ui_prototype_readiness.py` so its `--check` verifies source-specific availability, generation gating, both endpoint cases in the focused test, and truthful footer state. Keep the change limited to this lane's page, focused test, automation script, and brief.
- Re-run automation `--apply`/`--check`, focused Vitest, frontend typecheck, Cypher Graph Guardian, and `git diff --check`; commit as `Ulysses <ulysses@mavis.local>` with `scripts/automation/ui_prototype_readiness.py` in the message. Do not integrate until both review axes pass.

## Follow-up acceptance gap — 2026-12-06

- Add a focused test that leaves `/api/gemarc` health unresolved so the selected endpoint remains in `checking`; assert the status and generate control stay disabled, attempt the UI action, and explicitly assert that no POST pipeline request is issued.
- Extend `scripts/automation/ui_prototype_readiness.py --check` to require this checking-state no-POST case, with an idempotent `--apply` transformation for the focused test.
- Update the test's Cypher header for the additional scenario, then run the existing automation, focused Vitest, frontend typecheck, Guardian, and whitespace checks. Keep changes within the four files already owned by this lane.
## Independent review remediation verification — 2026-12-06

- Automation apply passed twice; SHA-256 hashes for the page and focused test were unchanged by the second apply. Check passed with the selected-source readiness and footer assertions.
- Focused Vitest passed: 1 file, 4 tests. The tests cover remote selected/local healthy/remote down, local selected/remote healthy/local down, a healthy local request, and the existing healthy remote request.
- Frontend typecheck passed.
- Cypher Graph Guardian changed-file stamp passed for 3 source files.
- Git diff whitespace check passed. GemArc health and pipeline responses are mocked; no live provider request was made.

## Follow-up verification result — 2026-12-06

- Two consecutive py -3 scripts/automation/ui_prototype_readiness.py --apply runs passed. The second run left the page and focused test SHA-256 hashes unchanged; page.tsx has no diff.
- py -3 scripts/automation/ui_prototype_readiness.py --check passed.
- Focused Vitest passed: 1 file, 5 tests. The added case leaves the health GET unresolved, verifies the checking status and disabled generation button, attempts the button action, and confirms zero POST requests.
- pnpm run typecheck passed.
- Cypher Graph Guardian --changed --stamp passed for 2 source files.
- git diff --check passed with exit code 0. Git printed its CRLF normalization warning for this brief; no whitespace errors were reported.
- The test uses an unresolved mocked health response; no live GemArc provider request was made.