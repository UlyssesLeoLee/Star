# Production Google OAuth for Star Vercel

## Goal

Enable the existing Google Identity Services login on https://star-ca.vercel.app/ using Star's current Rust identity owner and personal-tenant policy.

## Current evidence

- Read-only inspection on 2026-12-07 found the alias https://star-ca.vercel.app/ on Vercel project `star-`; its Root Directory is `frontend` and Node.js version is 26.x. The latest production deployment inspected was created on 2026-12-03.
- The existing login UI posts a Google ID token to /api/v1/auth/google; the existing Rust owner verifies it and resolves the user's personal tenant.
- The Production environment listing contained no `NEXT_PUBLIC_GOOGLE_CLIENT_ID`, `STAR_GOOGLE_AUTH_API_ORIGIN`, `STAR_AUTH_DATABASE_URL`, `GOOGLE_CLIENT_ID`, or `JWT_*` entries.
- Read-only GET requests to /api/v1/auth/google, /api/v1/auth/me, /api/v1/admin/status and /healthz returned 404 on the production alias.
- The provided Google Console screenshot does not show https://star-ca.vercel.app in Authorized JavaScript origins.
- Several database variable entries in the current Vercel project are assigned to both Preview and Production; values were not read, and separate database/role isolation is not proven.
- No remote deployment, Google Console mutation, Vercel environment mutation, or database write has been performed.

## Implementation in this lane

- Add a separate Rust Vercel project under vercel-auth-api, calling the existing Google auth router and Postgres owner adapter.
- Add a same-origin Next.js rewrite for auth/admin status endpoints and prevent production loopback fallback.
- Require explicit database, Google audience and JWT configuration; keep a one-connection pool and no migration behavior in the function.
- Synchronize SRS, basic design, detailed design and test design with FR-VC-022, AC-VC-014, GAP-12 and T-050..T-056.

## Local validation

- `cargo check --manifest-path vercel-auth-api/Cargo.toml -j 4` passes on the pinned Windows Rust 1.99.1 toolchain. It emits non-fatal warnings from shared auth modules and domain-kms; this does not prove Vercel's Linux runtime build, package size, or hosted path behavior.
- `node --check frontend/next.config.js`, parsing `vercel-auth-api/vercel.json`, and `git diff --check` pass.
- Hosted OAuth, Production/Preview isolation, Owner/DB/RLS, Google Console origin, deployment, and AC-VC-014 remain NOT_RUN.

## Activation gates

1. Vercel Rust Root Directory/path-dependency build and runtime prove compatible with the target account, Rust 1.99.1 and package limits.
2. Production identity owner database grants/RLS, migrations, connection role and least privilege are verified. Production/Preview use independent credentials and data.
3. JWT private/public pair, issuer and audience match the Star API verifier contract.
4. The Google Console owner signs in and adds exactly https://star-ca.vercel.app as an Authorized JavaScript origin.
5. Deploy the auth Project and configure production-only frontend/API env; confirm public production login, membership currentness and failure modes without using mock data.
6. Update the canonical WBS after the separately registered WBS lane releases and integrates its ownership.

Until all gates pass, report OAuth as not production-enabled.
