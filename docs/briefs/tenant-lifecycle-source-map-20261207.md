# Brief: tenant-lifecycle-source-map-20261207

**Agent**: read-only source auditor
**Phase**: Google Tenant Auth / release gate implementation planning
**Created**: 2026-12-07

## Goal

Prepare an evidence-backed implementation map for the complete user/account, tenant, membership/role, session-currentness and platform-grant lifecycle being added to the Google Tenant requirements as `FR-GTA-014..018` / `AC-GTA-14..18`. This is planning evidence only; do not implement code in this task.

## Required scope

1. Trace the current Rust identity/tenant route and owner/repository surfaces for user identity/profile/account state, team tenant lifecycle, invitations, membership role changes/removal/owner transfer, session revocation and platform grants.
2. Trace every accepted request credential path relevant to tenant-backed APIs. Distinguish Google membership-currentness middleware, generic JWT/device extraction, Project owner checks and any other verified provider/legacy session path. Identify exact route composition boundaries that prevent a Google-only guard from being treated as universal currentness.
3. Inspect relevant PostgreSQL migrations, table constraints, triggers, RLS policies, runtime role/grant provisioning and tests. Separate schema-policy presence from proof that a least-privilege non-superuser/non-BYPASSRLS app role enforces it.
4. Identify the existing tenant management UI components and missing user-facing/API workflows. Record if each capability exists, is a shell, is disabled, or has no route.
5. For every finding, give repository-relative paths, exact symbols/routes or bounded line ranges, callers/owners where available, current tests, data boundaries, and an implementation/test dependency order. Call out any scope requiring a new product decision instead of inventing one.
6. Check the MAGOS ownership/manifest constraints for prospective implementation paths if the current tooling exposes that safely; do not release claims, open lanes, or mutate repository/host state.

## Evidence rules

- Use CodeGraph for structure first and call coverage checks for every source path relied on. The current graph snapshot is dated 2026-11-15 and some relevant sources have changed metadata or are excluded; read those source ranges directly and label direct-source findings accordingly.
- Distinguish the clean committed `dev@6a272d11` baseline from dirty `D:\Star` changes and from unintegrated candidate worktrees. Do not treat local JWT-only patches or static-503 candidates as owner authorization or complete tenancy.
- Do not infer production database grants, hosted OAuth, tenant lifecycle completeness, or cross-domain isolation from a migration, UI, unit test, mock, or route shell.
- Do not read or print environment variables, secrets, tokens, or credential values.

## Deliverable

Return a concise source-to-requirement matrix for FR-GTA-014..018 / AC-GTA-14..18 with: current implementation, canonical owner, missing route/UI/storage boundary, required tests, MAGOS path ownership/merge note, and any blocking decision. Do not edit, stage, commit, rebase, merge, deploy, or run tests.
