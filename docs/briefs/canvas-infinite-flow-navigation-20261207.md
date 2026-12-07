# Brief: canvas-infinite-flow-navigation-20261207

**Agent**: worker
**Phase**: W13-G03
**Created**: 2026-12-07 01:13:41

---

Update the Canvas low-code flow and Project navigation design in this registered lane.

Decisions to encode:
- Low-code automation flows are created and edited in the infinite Canvas flow interface. Do not define a separate low-code Workflow module/page.
- Keep `/workflow` only for its distinct WorkItem status-transition configuration semantics; do not conflate it with Automation Flow.
- Project navigation selection must preserve the Project -> Lane -> Worktree -> Branch hierarchy and selected context. On Project change, retain only descendant selections that are valid under the selected Project; clear stale descendants and checkout focus otherwise.

Evidence already checked by parent:
- `docs/requirements/SRS-CANVAS-WORKFLOW-001.md` defines Automation Flow as an infinite-canvas capability but §2.4 still leaves its UI at `/board` or separate `/canvas/automation` TBD. `/workflow` is explicitly described as the unrelated WorkItem status-transition state machine.
- `docs/design/BD-CANVAS-WORKFLOW-001.md` leaves Flow editor viewport ownership and route TBD.
- `docs/features/G03-canvas-graph.md` incorrectly calls `/workflow` the low-code independent page. Source fallback shows `frontend/src/app/workflow/page.tsx` is the status-flow page and `frontend/src/app/canvas/[id]/page.tsx` already hosts a Flow tab with `WorkflowBuilder`.
- Root `AGENTS.md` currently lists Workflow/LangGraph as a lane app without stating that low-code flow authoring belongs inside Canvas, and the Project navigation clause does not explicitly protect descendant selection/context.
- CodeGraph `search_graph` and `check_index_coverage` returned `Transport closed`; parent used direct documentation/source reads. Do not claim graph coverage.

Deliverables:
1. Amend root `AGENTS.md` with concise, testable navigation rules for Canvas-hosted infinite low-code flows and Project -> Lane -> Worktree -> Branch selection/currentness.
2. Resolve the SRS and BD route/viewport TBDs consistently. Preserve the separate WorkItem status-transition page as a different concept. Keep backend Automation Flow domain/API design unchanged unless a contradiction is unavoidable.
3. Correct the G03 feature audit classification and record the implementation gap accurately: current WorkflowBuilder tab is not proof of a unified infinite Canvas editor.
4. Update document revisions/traceability only where needed; do not invent historical decisions. Keep unimplemented UI and authorization gates OPEN.
5. Do not edit `docs/WBS.md` in this lane; parent owns that file in another registered lane. Do not change production source code in this documentation lane.

Review criteria: no separate low-code editor module, Canvas owns the visual graph/viewport and scope; `/workflow` remains status transition only; project changes cannot retain invalid Lane/Worktree/Branch or stale CLI focus. Add explicit acceptance conditions in the existing requirements/design text. Keep changes narrowly scoped to the lane manifest.

## 6. Read COMMENTS (任务卡留言, 必读, per 守门 v33)

(无任务卡留言)

## Updated status after first independent review

The evidence bullets above describe the lane baseline. The current candidate now records:

- SRS v1.3: Flow graphics use the current Canvas document's infinite viewport; /workflow remains WorkItem status-transition configuration; /automation lists/manages flows and links to the owning Canvas document without drawing or editing nodes there.
- BD v1.0.5 and DD v1.0.5: viewport ownership is a settled product boundary. Shared viewport implementation and authorization regression remain OPEN; DD T-01 is decision set; implementation OPEN.
- Root AGENTS.md: Project → Lane → Worktree → Branch selection and stale descendant/checkout-focus clearing are explicit rules.
- Source evidence still shows WorkflowBuilder is mounted in the Canvas tab but owns a separate viewport; this candidate is documentation/policy only and does not claim the integrated editor is implemented.
- Independent first review found no Standards violation and two Spec findings (P1 stale T-01 choice; P2 /automation editor-entry ambiguity); both have been corrected. Final re-review is pending.
- CodeGraph CLI source discovery succeeded in the repository checkout; MCP coverage returned Transport closed, so no completeness claim is made from coverage.

Verification for this documentation lane: git diff --check; no application tests are applicable. Implementation remains tracked in WBS 8.5.5 and Project navigation UI behavior remains subject to current-source verification.
