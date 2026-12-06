# Output: ui-agent-new-tab-modal-20261206

## Result
`NewTabModal` now portals into `[data-testid="app-main"]` when available and falls back to a viewport portal when AppShell is absent. The dialog is width and height constrained, its list/form scroll within the dialog, and dialog labeling/click boundaries are explicit. Existing profile choices and callback behavior remain unchanged; this change does not connect a CLI provider.

## Changed paths
- `frontend/src/components/agent-windows/NewTabModal.tsx`
- `frontend/src/components/agent-windows/__tests__/NewTabModal.test.tsx`
- `scripts/automation/ui_agent_new_tab_modal.py`

## Verification
- `py -3 scripts/automation/ui_agent_new_tab_modal.py --apply` twice: pass, idempotent.
- `py -3 scripts/automation/ui_agent_new_tab_modal.py --check` twice: pass.
- `pnpm exec vitest run src/components/agent-windows/__tests__/NewTabModal.test.tsx`: 2 passed.
- `pnpm run typecheck`: pass.
- `git diff --check`: pass.
- Worker-reported CGG: pass.

## Limitations
- The UI remains a shell; external CLI provider, runtime, authorization and execution acceptance are still OPEN / NOT_RUN.
- The WBS row was not edited in this lane; parent will synchronize it separately.
- Codebase Memory coverage checks returned `Transport closed`.
- Local dispatcher returned `deferred`; execution used the native collaboration agent and the status file records that fallback.
