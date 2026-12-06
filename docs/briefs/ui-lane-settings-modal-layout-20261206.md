# Lane Settings Modal Layout

Date: 2026-12-06
Branch: `codex/ui-lane-settings-modal-layout-20261206`
Base at lane creation: `dev@000ccf8e6110f34b1cb923a5b0b2bc138ecfff91`
Integration target reviewed: `dev@aaae17f222c0b0a9763d0542b8baab3372aad463`

## Objective

Make the Git operation result dialog in `/lane/[laneId]/settings` fill the available AppShell central workspace height while keeping the application header, sidebar, and chat rail visible. This is the remaining Lane settings dialog item from the supplied UI audit.

## Current source evidence

- CodeGraph `STAR-D-Star` generation is stale fast (`2026-11-15T15:38:24Z`); its search surfaced lane and settings symbols but not this route implementation. Coverage marks `frontend/src/app/(app)/lane/[laneId]/settings/page.tsx` not tracked. Parent read the current source directly.
- At lane creation, the route at base `dev@000ccf8e6110f34b1cb923a5b0b2bc138ecfff91` used `fixed inset-0`, a `max-w-2xl` panel, and `max-h-[70vh]`; the candidate now portals to `app-main` and uses host-relative `absolute inset-0`.
- `AppShell` exposes positioned `[data-testid="app-main"]`; the `(app)` route is inside the shell. The modal must render within that central region, keep scroll inside, and preserve shell navigation.

## Scope and boundaries

Owned paths:
- `frontend/src/app/(app)/lane/[laneId]/settings/page.tsx`
- `frontend/src/app/(app)/lane/[laneId]/settings/page.modal-layout.test.tsx`
- `scripts/automation/ui_lane_settings_modal_layout.py`
- this brief

Do not edit `frontend/src/app/(app)/settings/**`, `frontend/src/components/settings/**`, Team routes, Git operation semantics, auth, or WBS. The active Settings and Team MAGOS registrations stay preserved. Do not change Push behavior or claim that the Git operation itself was performed by this dialog layout fix.

## Acceptance

- When AppShell exists, render the dialog within the positioned central workspace; if the central host is unexpectedly missing, do not fall back to a viewport overlay.
- If deliberately used without AppShell, any fallback must be explicit and separately tested.
- Panel width/height adapt to the central workspace through the host containing block; contain overflow/scroll within dialog content; no viewport-derived fixed height or `max-w-2xl` / `max-h-[70vh]` cap.
- Add focused source-contract assertions for host scoping, removal of the viewport overlay, available-size classes, internal scrolling, and fail-closed host absence. These assertions do not mount React or prove browser layout behavior.
- Deterministic automation `--apply` is idempotent and `--check` verifies the owned files.
- Run focused Vitest, frontend typecheck, CGG `--changed --stamp` then `--changed`, and `git diff --check`. Keep generated lockfiles unchanged.
- Commit only owned paths as `Ulysses <ulysses@mavis.local>`. After review and validation, rebase onto the requested local `dev` and fast-forward only if the target checkout remains clean and unchanged. Do not push. Target environment/browser acceptance remains OPEN / NOT_RUN.

## Verification limits

The focused Vitest file checks source strings only. It does not mount the page, exercise the React effect or portal lifecycle, or measure the rendered layout in a browser. Browser acceptance remains OPEN / NOT_RUN.
