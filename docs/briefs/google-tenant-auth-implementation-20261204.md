# Brief: Google multi-tenant authentication implementation

**Lane:** codex/google-tenant-auth-implementation-20261204  
**Base:** dev@dd938a23496f6fc9491cdcf7c6e3d1c5e232869b  
**Task:** implement Phase 11 after its requirements/design/WBS baseline was merged to dev as 1f429dbe.

## Objective

Replace the fixed Google tenant and email-derived administrator mapping with durable Star identities, a personal tenant on first login, explicitly created team tenants, invitation-only team membership, tenant switching, and request-time membership revocation checks.

## Scope

- Google identity key is normalized issuer plus stable subject; email is mutable profile and invitation matching only.
- Persistent PostgreSQL owner and migration for users, external identities, tenants, memberships, invitations, and platform operator grants.
- Star JWT binds provider, membership ID, tenant ID, and membership generation.
- Every protected auth extractor must fail closed on revoked/stale membership, including GoogleUser and device-bound requests.
- Tenant and invite API flows plus frontend login, tenant selection, and invitation entry points.
- Keep tenant membership separate from Project owner authorization.

## Constraints

- First Google login creates one personal tenant and owner membership idempotently.
- Team membership is invitation-only; team creation is explicit and policy-gated.
- Invitation token is high entropy, stored only as a hash, returned once in a first-party URL fragment, and consumed atomically.
- No role is derived from email/domain. Platform operator grants remain separate from tenant roles.
- No Google access/refresh token is stored. Never log Google ID token, Star JWT, raw invite token, or email.
- Unknown owner/DB/migration state fails closed. This lane does not establish target PostgreSQL/Neon or production readiness.
- Do not edit docs/implementation-plans/**; that scope remains registered to dedupe/lane-b.

## Acceptance

Implement the versioned owner contract, persistent migration/RLS boundaries, current membership checks, and user-facing flows. Record each executable gate and keep any unavailable target/environment gate OPEN/NOT_RUN. Only mark a feature complete when its source, test, target database, browser, and deployment evidence all meet the linked AC-GTA criteria.

## Evidence

- SRS/BD/DD/TD: docs/requirements/SRS-GOOGLE-TENANT-AUTH-001.md, docs/basic-design/BD-GOOGLE-TENANT-AUTH-001.md, docs/detailed-design/DD-GOOGLE-TENANT-AUTH-001.md, docs/test-design/TD-GOOGLE-TENANT-AUTH-001.md.
- WBS: docs/architecture/2026-11-15-lane-workspace/WBS-LANE-WORKSPACE-001.md Phase 11.
- Official Google OIDC sources are linked from SRS §4.

## Read COMMENTS

No task comments were supplied; comments-read: none.

## Execution update — 2026-12-04

- Implemented the Google identity repository/migration, personal and team tenant lifecycle, member/invitation API, request currentness guard, and frontend login/tenant/invitation flows.
- `cargo check -p star-pg-adapter -p star-api-rest --lib -j 4` passed in the isolated implementation worktree. Existing warnings remain. No tests, frontend typecheck, database migration, RLS/grants exercise, browser E2E, or real OAuth flow were run.
- Team tenant creation remains disabled unless `STAR_TEAM_TENANT_CREATION_ENABLED=true` and `STAR_TEAM_TENANT_MAX_PER_USER` is an integer in 1..100. The current invite link must be shared manually; no email provider or distributed rate limiter is wired. Platform operator grant provisioning has no API/runbook.
- Session issuance is centralized so personal login, tenant selection, team creation, and invitation acceptance share the same live operator lookup and membership-bound JWT construction.
- `cargo test -p star-api-rest -p star-pg-adapter --lib -j 4 google` passed: `star-api-rest` Google verifier tests 6/6; no `star-pg-adapter` tests matched this filter, so this provides no adapter test evidence.
- Independent review found no versioned Project authorization owner API. Google JWTs currently have only Worktree scopes and no Project memberships; the Project list route requires `project:read`, while defect authorization reads Project IDs from JWT claims. Even separately authorized Project members therefore cannot use those Project flows with this Google session. Do not infer Project ACL from tenant membership or copy an unversioned Project snapshot into the token; Phase 11 remains open until a canonical Project owner currentness contract is integrated.
- All AC-GTA-01..13 remain `NOT_RUN`. The migration file is not applied by app startup; target DB identity/role/grants and legacy account/resource inventory are unknown. The migration defines no runtime grants; verify least-privilege roles and FORCE RLS on the target DB before deployment. The main WBS records these review findings in v1.19 on the design lane.
