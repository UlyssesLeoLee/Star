# Brief: tenant-ui-session-isolation-20261207

**Agent**: worker
**Phase**: tenant-ui-session-isolation-20261207
**Created**: 2026-12-07 07:59:35

---

## Objective
Harden the Google tenant management UI against stale cross-tenant display when an auth session changes while requests are in flight or in another browser tab.

## Evidence already inspected
- CodeGraph project STAR-D-Star, index generation 2026-11-15 (stale against current source):
  - TenantPanel is in frontend/src/components/settings/IdentityPanels.tsx:419-513; inbound SettingsInner/SettingsPage; outbound useStore. Exact snippet delegates to GoogleTenantManagement.
  - getSession is in frontend/src/lib/auth.ts:55-70; its graph traces decodeJwtPayload. Candidate auth/component files are untracked or metadata_changed in graph coverage, so source fallback was used.
- Direct source review:
  - GoogleTenantManagement captures the current session, fetches tenants, then members and invitations, but does not clear previous data before refresh or verify that the same token/tenant remains current before committing async responses.
  - GoogleTenantSwitcher stores the new token and reloads on same-tab tenant selection. The management component has no cross-tab storage/focus invalidation.
  - UI claims are hints only; canonical backend Owner authorization remains required.
- WBS 8.7.6 is PARTIAL/OPEN. The Project Owner currentness lane is dirty and 84 commits behind dev; do not alter or rebase it.

## Worktree ownership
You own only:
- frontend/src/lib/auth.ts
- frontend/src/components/auth/GoogleTenantManagement.tsx
- frontend/src/components/auth/GoogleTenantManagement.test.tsx
- docs/briefs/tenant-ui-session-isolation-20261207.md
- scripts/automation/tenant_ui_session_isolation_20261207.py

The lane is codex/tenant-ui-session-isolation-20261207 at C:/Users/leo19/.codex/worktrees/tenant-ui-session-isolation-20261207/Star, based on dev@6a272d119a1287d876dfab6ab9d351385ae41dd6. You are not alone in the repository: preserve all changes outside these paths and do not revert other agents' work.

## Acceptance
1. Clear tenant/member/invitation state immediately before refresh and whenever same-tab or cross-tab auth session changes; clear tenant-specific invite form drafts on session changes, while an ordinary focus refresh under the same session preserves the one-time link.
2. Ignore any async response whose captured session token or tenant no longer matches the current session; do not render one tenant's data under another tenant label.
3. Keep fail-closed behavior when the session or Owner API is unavailable: disable member-management actions when Owner reads fail or the active membership role cannot manage members. Do not treat client-decoded JWT claims as authorization and do not change backend authorization.
4. Add focused component tests for session replacement/logout during pending requests, invite-draft reset, Owner-read failure, ordinary focus refresh, and stale responses that must not restore data.
5. Add the registered Python automation runner with the project @cypher header; run focused Vitest, frontend typecheck, CypherGraph Guardian, and diff-check. Commit with author Ulysses and reference this brief and scripts/automation/tenant_ui_session_isolation_20261207.py in the commit message.
6. Keep WBS status OPEN/PARTIAL until full OAuth/owner/environment acceptance exists. Do not deploy, edit root dev, or touch the dirty Project Owner lane.

Read existing source and tests before editing. No evidence-free history claims.

## 6. Read COMMENTS (任务卡留言, 必读, per 守门 v33)

(无任务卡留言)
