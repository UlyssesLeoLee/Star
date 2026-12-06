# Brief: ui-agent-new-tab-modal-20261206

**Agent**: worker
**Phase**: ui-agent-new-tab-modal-20261206
**Created**: 2026-12-06 10:14:49

---

## Task and owner
Implement the Agent Windows New Tab modal workspace-boundary and responsive sizing slice. Owner: worker; parent reviews and commits.

## Evidence and scope
Current CodeGraph source for `frontend/src/components/agent-windows/NewTabModal.tsx` shows a `fixed inset-0` overlay and a 400px content cap. `AgentSettingsModal` in the same feature uses a portal targeting `[data-testid=app-main]` with a viewport fallback. The current `dev` WBS marks 8.3.1.2 PARTIAL / OPEN. Codebase Memory MCP coverage check returned `Transport closed`; do not claim graph coverage is complete. The current `dev` baseline is 50919f2cb7c3e549aec3cf0d566f4649ffe04c70.

## Required changes
1. Make NewTabModal render within `[data-testid=app-main]` when that host exists; preserve a viewport fallback outside AppShell.
2. Size and constrain the dialog relative to its host, including small viewport scrolling and focus/dialog semantics. Keep the profile list behavior unchanged and do not present mock providers as connected.
3. Add focused component coverage for portal host, fallback, and constrained layout.
4. Implement `scripts/automation/ui_agent_new_tab_modal.py` as an idempotent, check/apply automation for this exact change; include safe source-drift checks.

## Ownership and exclusions
Only modify the manifest paths for this lane. Do not edit `docs/WBS.md`, Team, settings, Prototype navigation, or any held registration. Do not release claims, change product APIs, add providers, or claim production integration. Parent will sync WBS after ownership allows.

## Verification and delivery
Run the automation apply twice and check twice; run the focused component test and frontend typecheck if available. Report exact commands/results, changed paths, limitations, and evidence. Do not commit; parent reviews then commits with `scripts/automation/ui_agent_new_tab_modal.py` and this brief path in the message.

## Failure handling
If the app-main host cannot provide a stable containing block without changing shared AppShell paths, stop and report the evidence; do not widen the manifest. No unsupported historical claims or “freely edit” scope.


## 6. Read COMMENTS (任务卡留言, 必读, per 守门 v33)

(无任务卡留言)
