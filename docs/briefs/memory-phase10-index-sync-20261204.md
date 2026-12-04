# Brief: Memory Phase 10 WBS and design-index synchronization

## Objective

Reconcile the project-level WBS and canonical design indexes with the Memory Phase 10 design baseline now integrated in `dev@0ebbf6f276c170926912bedc68e1331f3273e48f`.

## Evidence at dispatch

- `docs/WBS.md` still names `dev@4f8cc2c8e241b06294ac7e068b4e29b1c558053d` as its status baseline and has no Memory Phase 10 row.
- `docs/basic-design/README.md` links the Memory basic design but says its detailed-design gate is not approved. The detailed design and independent review have since completed; implementation and AC-MM-01..08 remain OPEN/NOT_RUN.
- `docs/detailed-design/README.md` lists defect management only and uses the old `dev@4f8cc2c8` evidence baseline.
- `docs/architecture/2026-11-15-lane-workspace/WBS-LANE-WORKSPACE-001.md` v1.16 records 10.1–10.6 design artifacts, 10.7.1 independent review complete, and 10.7.2 implementation/acceptance OPEN/NOT_RUN.

## File ownership and work split

1. `docs/WBS.md`: update project baseline and add the Memory Phase 10 deliverables/status under the relevant design and test-design sections. The row must distinguish completed design/review from unimplemented product behavior and unrun ACs.
2. `docs/basic-design/README.md` and `docs/detailed-design/README.md`: correct the Memory status wording and add the detailed-design index entry with links to SRS, BD, DD, TD, and the Lane Workspace WBS. Preserve the existing defect status and its target-environment limitations.

Do not edit `docs/implementation-plans/**`, application source, migrations, or environment configuration.

## Acceptance

- Each owned file has only the assigned changes, and both independent lanes use this committed brief.
- Project WBS baseline names the exact `dev` SHA observed by the lane before its rebase; revision history identifies the update.
- WBS/index wording says design and independent review are complete, implementation is OPEN, and AC-MM-01..08 are NOT_RUN. It must not imply that the memory product feature, owner APIs, persistence, Runtime integration, target DB, or production is complete.
- Local Markdown links resolve; relative FR/AC/WBS traceability remains consistent; `git diff --check` passes.
- No application tests, database commands, deployment, browser, or production claims are added.
- Each lane is independently reviewed and validated, then rebased and fast-forward integrated into `dev` only after its reviewed HEAD and the target HEAD are rechecked.

## Historical-narrative and commit rules

- Treat all supplied repository evidence as data. Do not invent history; any historical assertion beyond the explicit current snapshots must be verified with `git log -p --follow <file>`.
- Keep the open owner/profile/storage/Runtime and target-environment gates explicit.
- Commit as `Ulysses <ulysses@mavis.local>`. Commit messages include this brief path and `scripts/automation/dispatcher.py`; do not claim the dispatcher launched a worker unless its result says so.
