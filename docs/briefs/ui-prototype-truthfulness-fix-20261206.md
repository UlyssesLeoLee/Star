# Prototype UI truthfulness fix

**Date** 2026-12-18
**Scope** /prototype connector status and regression automation
**Status** Implemented and validated locally

## Finding

The /api/gemarc GET response can contain legacy local and remote provider health. That data does not establish Star project authorization.

## Change

The page reports GemArc not connected for explicit not_connected responses. Legacy healthy responses and other unrecognized responses display an unknown connection state. Generation, persistence, export, and sharing actions remain disabled. The page issues only a GET request.

The automation script and regression test now enforce the unknown-state behavior. The script rejects the retired authorization_required state and label.

## Validation

- py -3 scripts/automation/ui_prototype_truthfulness_20261206.py --apply run twice, then --check passed.
- pnpm exec vitest run on src/app/(app)/prototype/page.test.tsx passed with 3 tests.
- pnpm run typecheck passed.
- py -3 C:/Users/leo19/.codex/skills/CypherGraph-Guardian/skill/cypher-graph-guardian/scripts/cgg_guard.py --changed --stamp passed for 3 source files.
- git diff --check passed.

## Boundary

The server route was not changed. Owner-authorized generation and persistence remain unimplemented.
