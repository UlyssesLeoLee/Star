# Brief: agent-harness-local-host-bridge-20261204

**Owner**: root
**Phase**: Agent Harness composition requirements sync
**Created**: 2026-12-04

---

## User-approved objective

Task Cards must expose distinct external Agent CLI and Agent GUI options. Star composes those native harnesses rather than replacing their Agent loops. Star mediates current Task/Run/Worktree authorization and controlled shared Memory through its Memory Owner.

The user also prioritized mainstream United States and Chinese Agent harness coverage, with Google, OpenAI Codex, Anthropic Claude, Hermes, and MiniMax as the first priority families. CLI, embedded GUI, companion-window GUI, and Memory exchange capabilities must be registered and accepted independently per product release/version/platform. T3/Orca are workflow references only; do not copy their brands, visuals, or navigation. Star built-in UI labels remain neutral.

## Historical / provisional implementation snapshot

The following notes were recorded during the 2026-12-04 discovery pass. Raw command output and a complete source coverage report are not attached, so they are not current verification. The current WBS review baseline is `dev@2bb32bce`; recheck source and runtime capabilities before relying on these notes as present-day facts.

- The historical Task Card frontend snapshot showed CLI, GUI and Shared Memory shells; this is not evidence of a local provider bridge. Current WBS rows 7.8 and 8.7.7–8.7.11 keep provider, Host and Runtime integration open.
- The historical desktop shell and REST provisioner notes were not rechecked against the current baseline. Do not infer web-to-desktop IPC or production provider wiring from a UI tab, external link, terminal preview or local command text.
- Local harness discovery/version/PATH observations were host-specific and have not been repeated for this revision. They are not evidence of any Star adapter, Task binding or provider session.

## Required document changes

Update Agent Harness SRS, BD, DD, TD, and project WBS to specify a versioned Star Host Broker/bridge for local Provider CLI and GUI access.

- Define Host identity and explicit pairing/connection state; every operation must bind actor, Task, Run, owner-resolved Worktree, host identity, provider profile digest, capability, request nonce, generation and expiry.
- Only the trusted Star Host Broker resolves registered executable, arguments, environment, working directory, provider session and GUI target. The browser must not submit arbitrary command/path/URL, call an unrestricted localhost endpoint, reuse ambient browser cookies, or receive provider credentials.
- Revalidate current owner authorization and Host/Worktree binding immediately before process/GUI launch and each later operation. Stale, replayed, disconnected, or unverified capabilities fail closed; cancel/revoke drains the session where the adapter can prove it.
- GUI mode is separate from CLI mode. A provider capability must explicitly support the requested chat/GUI surface. An unsupported chat launch or fallback to terminal cannot be displayed as GUI success. Embedded origin and companion scheme must be fixed by the registered adapter.
- Prioritize a versioned coverage matrix for Google, OpenAI Codex, Anthropic Claude, Hermes, and MiniMax. Verify exact product/release identity and per-platform CLI/GUI/memory/lifecycle capabilities before declaring a version supported; a result for one provider never stands in for another.
- Add a separate Host Broker/Host pairing status and provider capability selector state to the Task Card WBS; browser UI must not craft local commands, executable paths, URLs, or an arbitrary localhost request.
- Use an authenticated, versioned Host channel but keep transport/pairing protocol details as an open design decision unless existing Star contracts prove the choice.
- Add a dedicated AC that rejects arbitrary/local-origin requests, wrong Host/Worktree/profile bindings, expired/replayed grants, revoked currentness and fallback surface mismatch before any process launch or data egress. Add provider-by-version target coverage for the user-prioritized families.
- Expand WBS 7.8.1 and dependencies to include the Host bridge, and 8.7.10 for pairing/provider status UI; keep CLI/GUI/provider target acceptance OPEN / NOT_RUN until a real integration is proven.

## Acceptance and limits

- Do not claim Orca or any other Provider is integrated based on its CLI help or local runtime inventory.
- Preserve the existing rules: Task Card and Canvas are sibling memory scopes; only owner-authorized, user-selected MemoryRef/summary data crosses providers; never copy provider-private memory or raw transcript automatically.
- Do not run providers, change credentials, start sessions, apply migrations, or claim production/target acceptance in this documentation lane.
- Keep the design documents in Draft and every product AC OPEN / NOT_RUN. Independent document review has been performed, but no real Provider, Host bridge, Memory Owner, OAuth, database/RLS/grants, sandbox or end-to-end acceptance has run.

## Scope

Only the six MAGOS-registered files are owned: this brief, Agent Harness SRS, BD, DD, TD, and `docs/WBS.md`. Do not change implementation files or the Google-owned Lane Workspace WBS.
