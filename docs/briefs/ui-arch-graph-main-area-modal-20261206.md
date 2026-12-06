# Brief: ui-arch-graph-main-area-modal-20261206

**Agent**: worker
**Phase**: ui-arch-graph-main-area-modal-20261206
**Created**: 2026-12-06 10:20:37

---

## Task and owner
Move the Architecture Graph modal into the AppShell main work area and make it responsive there. Owner: worker; parent reviews and commits.

## Evidence and scope
CodeGraph source for `frontend/src/components/board/ArchGraphModal.tsx` shows an 80% viewport modal with 800x600 minimum dimensions and a portal; there is no covering test. AppShell has a positioned `data-testid=app-main` host. Codebase Memory MCP coverage check returned `Transport closed`, so graph completeness is unknown. Current dev baseline is 50919f2cb7c3e549aec3cf0d566f4649ffe04c70.

## Required changes
1. Portal the modal into `[data-testid=app-main]` when available; keep a viewport fallback when AppShell is absent.
2. Size the graph canvas to the available main-area bounds so it does not cover global nav/header; remove minimum dimensions that overflow small viewports while retaining usable full-area graph interaction.
3. Preserve graph data, authorization, query lifecycle, loading/error behavior, and focus/close semantics.
4. Add a focused component test for main-area containment, fallback, and responsive bounds.
5. Add `scripts/automation/ui_arch_graph_main_area_modal.py` with idempotent apply/check and source-drift guards.

## Ownership and exclusions
Only modify this lane manifest. Do not edit WBS, AppShell, Team, Settings, Prototype navigation, Harness, Context/Memory, or the Gantt modal; the Gantt component path is held by an existing registered lane. Do not release registrations or widen scope.

## Verification and delivery
Run apply twice and check twice, focused tests, and frontend typecheck if available. Report exact commands and outcomes. Do not commit; parent owns review and commit. Commit message must reference `scripts/automation/ui_arch_graph_main_area_modal.py` and this brief.


## 6. Read COMMENTS (任务卡留言, 必读, per 守门 v33)

(无任务卡留言)
