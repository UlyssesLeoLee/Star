# Production Google OAuth for Star Vercel

## Goal

Enable the existing Google Identity Services login on https://star-ca.vercel.app/ using Star's current Rust identity owner and personal-tenant policy.

## Current evidence

- Read-only inspection on 2026-12-07 found the alias https://star-ca.vercel.app/ on Vercel project `star-`; its Root Directory is `frontend` and Node.js version is 26.x. The latest production deployment inspected was created on 2026-12-03.
- The existing login UI posts a Google ID token to /api/v1/auth/google; the existing Rust owner verifies it and resolves the user's personal tenant.
- The Production environment listing contained no `NEXT_PUBLIC_GOOGLE_CLIENT_ID`, `STAR_GOOGLE_AUTH_API_ORIGIN`, `STAR_AUTH_DATABASE_URL`, `GOOGLE_CLIENT_ID`, or `JWT_*` entries.
- Read-only GET requests to /api/v1/auth/google, /api/v1/auth/me, /api/v1/admin/status and /healthz returned 404 on the production alias.
- On 2026-12-07 the user stated that https://star-ca.vercel.app was already present in the target Web client's Authorized JavaScript origins. This turn did not obtain independent live Console evidence; T-051 remains NOT_RUN and only a read-only exact-origin check is required.
- Several database variable entries in the current Vercel project are assigned to both Preview and Production; values were not read, and separate database/role isolation is not proven.
- Phase 11 WBS still reports no canonical Project Owner currentness API and no target PostgreSQL/grant/browser acceptance. The checked `2026-12-04-google-tenant-auth.sql` defines identity tables, FORCE RLS and policies but does not provision the runtime app role/grants; this is an explicit AC-VC-015 blocker, not a deployment-ready proof.
- No remote deployment, Google Console mutation, Vercel environment mutation, or database write has been performed.

## Implementation in this lane

- Add a separate Rust Vercel project under vercel-auth-api, calling the existing Google auth router and Postgres owner adapter.
- Keep the auth function default-disabled with `STAR_GOOGLE_OAUTH_ENABLED`; only exact literal `true` mounts its auth/admin routes, while disabled mode serves health and returns 503 for other requests that reach this function without requiring secrets or opening a database pool. This switch does not gate the generic Star API rewrite; each tenant-backed API must enforce current authorization at its canonical Owner.
- Add a same-origin Next.js rewrite for auth/admin status endpoints and prevent production loopback fallback.
- Require explicit database, Google audience and JWT configuration; keep a one-connection pool and no migration behavior in the function.
- Synchronize SRS, basic design, detailed design and test design with FR-VC-022/023, AC-VC-014/015, GAP-12/13 and T-050..T-070; require AC-GTA-01..13, lifecycle T-068, all-domain inventory T-069 and real route-dispatch T-070 before Production enablement.

## Local validation

- `cargo test --manifest-path vercel-auth-api/Cargo.toml -j 4` passes 32 tests, including exact-literal switch parsing and route-level 503 checks for paths sent to the auth function. These unit tests do not prove the Next.js/Vercel rewrite behavior or generic Star API authorization; T-070 remains NOT_RUN. Build output includes existing warnings from shared auth modules and domain-kms.
- `rustfmt --edition 2024 --config skip_children=true --check vercel-auth-api/api/auth.rs`, `node --check frontend/next.config.js`, JSON parsing of `vercel-auth-api/vercel.json`, and `git diff --check` pass.
- The one-shot historical generator is intentionally anchored to the pre-OAuth v0.5/v0.4 baseline; it refuses before writing once the canonical documents advance and is not a current-state validator.
- Hosted OAuth, complete user/tenant lifecycle, all user/tenant data-scope and RLS checks, Production/Preview isolation, Owner/Project boundary, Console-origin evidence, deployment, and AC-VC-014/015 remain NOT_RUN.

## Activation gates

1. Prove the Vercel Rust Root Directory/path-dependency build, external-source-file setting, target Rust 1.99.1 runtime and package limits in an isolated Preview project.
2. Build the owner/scope inventory by reconciling domain crates, all API/BFF routes, PostgreSQL catalogs/migrations/roles/grants/RLS, object and search stores, consumers/outbox/realtime, caches, logs/secrets, export/BI and backup/restore. Record every lifecycle transition; any unknown or unowned item blocks enablement.
3. In an isolated acceptance/Preview environment, run AC-GTA-01..13 and T-057..T-070 using a database identity/branch and non-BYPASSRLS app role distinct from Production. Cover personal/team tenant lifecycle, invitation and membership revocation/currentness, Project Owner boundaries, actor-global Memory/Context, every discovered product surface and the deployed route-dispatch matrix. Unsupported or unimplemented paths must remain inaccessible.
4. Prove matching schema/migration fingerprint and separately provisioned least-privilege grants/RLS in the isolated database. The auth function cannot run migrations; the current migration file alone is not evidence of runtime grants.
5. Read-only verify the exact authorized Google Web client contains https://star-ca.vercel.app. The user says it is already present; do not repeat a Console mutation if the observed value matches.
6. On the actual Production database before activation, inspect only catalog/config and run explicitly rolled-back probes; do not create synthetic users, tenants, memberships or business rows. Confirm Production and Preview use different database identities/branches, roles, credentials, Google clients and JWT keys/issuer/audience.
7. Keep `STAR_GOOGLE_OAUTH_ENABLED` absent or false in Production until AC-VC-014/015, VCD-2/3 and the complete evidence bundle have been reviewed. Only exact `true` mounts routes reaching the auth function; verify generic tenant-backed Star APIs separately through their Owner current authorization and real route matrix.
8. Update the canonical WBS only after its separately registered owner releases/integrates that file.

Until all gates pass, report OAuth as not production-enabled.

## Follow-up: complete user and tenant lifecycle

User requirement: the release gate must correspond to a complete multi-user/multi-tenant management system, with the isolation boundary enforced end to end. Treat this as an implementation requirement for the identity/tenant system, not as satisfied by the current sign-in + personal tenant + invitation slice or by a list of unsupported operations.

Bounded source-audit findings to preserve as current gaps:

- The current Google surface provides sign-in, active-membership list/select, team creation, member listing, invitation create/preview/accept/revoke, and membership revocation.
- The audited source has no tenant rename/status lifecycle, member role-change, ownership-transfer, user account closure/suspension, or platform-grant management routes.
- Google membership currentness is checked for Google sessions, but a universal request-time currentness contract for every credential type accepted by tenant-backed APIs is not established.
- Project role checks are a separate owner boundary. Google schema RLS exists, but the deployed least-privilege/NOBYPASSRLS app role and full product data-surface isolation are unproven.

Task for the specification lane:

1. Extend `SRS-GOOGLE-TENANT-AUTH-001.md` with mandatory user/account, tenant, membership/role, ownership-transfer, session-revocation, and platform-grant lifecycle requirements. Define safe state transitions, who may perform them, last-owner protections, generation/currentness effects, audit facts, and close/archive behavior. Do not define hard deletion without retention and dependent-resource reconciliation; closed/suspended objects must be inaccessible.
2. Add acceptance criteria and executable test-design cases that exercise every required transition in isolated PostgreSQL and browser/API flows, including concurrent last-owner/role changes, tenant A/B isolation, revoked/closed account session denial, and separation from Project/Runtime owners and platform grants. A transition register alone is not test evidence.
3. Synchronize the Google Tenant BD/DD/TD and Vercel deployment SRS/BD/DD/TD traceability. Keep all new acceptance results `NOT_RUN`; do not claim the missing routes or currentness paths are implemented.
4. Preserve the existing decision: first Google sign-in creates a personal/home tenant; team participation uses invitation. `user-global` Memory/Context remains actor-owned and its home tenant is only an RLS anchor.
5. Do not edit `docs/WBS.md` in this lane; its separately registered owner will add exact WBS rows after the new requirement/test IDs are stable.

Expected identifiers: continue the Google Tenant SRS/TD sequences after `FR-GTA-013` / `AC-GTA-13`; continue Vercel test design after `T-070`. Use consistent IDs across all four Google Tenant documents and four Vercel documents. Do not add implementation code in this documentation task.
