# Star smoke suite (WBS Q1.4 / Q1.5)

Fast (≤ 5 min), read-mostly checks that prove a build or deployment is alive and
its main paths work. Deep behaviour belongs to UT/IT/E2E, not here.

```bash
node scripts/smoke/run.mjs --target https://star-ca.vercel.app --level prod
node scripts/smoke/run.mjs --target http://127.0.0.1:3200 --level build --json out/smoke.json --junit out/smoke.xml
node --test "scripts/smoke/__tests__/*.test.mjs"
```

## Gates

| Gate | Where | Level | On failure |
|---|---|---|---|
| S1 build | `ci.yml` → Frontend job (`next start` + probe), PowerShell parse check, self-tests | build | PR blocked by `CI gate (required)` |
| S2 post-deploy | `deploy-smoke.yml`, Vercel status on `dev` → `STAR_PREVIEW_DEV_URL` | deploy | `Smoke / deploy` status fails → Release PR to `main` blocked |
| S3 pre-promote | `deploy-smoke.yml`, `main` with `STAR_PROMOTE_MODE=gated` | prod | candidate not promoted |
| S4 post-release | `deploy-smoke.yml` (immediate) + `prod-monitor.yml` (every 15 min) | prod | hard failure → `vercel rollback` (needs `VERCEL_TOKEN`), issue labelled `smoke-failure` |
| S5 install | planned Q4.4 (Windows runner) | install | release blocked |

## Checks

| ID | Check | Levels | Hard |
|---|---|---|---|
| SM-01 | `/api/health` 200, commit matches `STAR_SMOKE_EXPECTED_SHA` | build, deploy, prod | yes |
| SM-02 | `/login` renders Google, Doubao (Feishu), WorkBuddy entry points | build, deploy, prod | yes |
| SM-03 | OAuth `redirect_uri` host/path match the deployment (Feishu 20029 guard); Google client id | deploy, prod | no |
| SM-04 | `/qa`, `/ops` redirect to login; `/api/ops/super-admin`, `/api/regression-project` 401/403 | build, deploy, prod | yes |
| SM-05 | smoke account reads `/api/workspaces` (needs `STAR_SMOKE_TOKEN`) | deploy, prod | no |
| SM-06 | smoke account writes a run to isolated `prj-regression-qa` | deploy | no |
| SM-07 | model list endpoints return no 5xx | deploy, prod | no |
| SM-08 | HSTS on https, static asset loads, CSP (warn until E7) | build, deploy, prod | yes |

"Hard" checks are fully under our control; only they can trigger an automatic
rollback. External OAuth providers never roll production back.

## Configuration

| Name | Kind | Purpose |
|---|---|---|
| `STAR_SMOKE_TOKEN` | secret | bearer token of the dedicated smoke account (SM-05/06) |
| `VERCEL_AUTOMATION_BYPASS_SECRET` | secret | official Vercel protection bypass for previews |
| `VERCEL_TOKEN` | secret | `vercel promote` / `vercel rollback` |
| `STAR_PROMOTE_MODE` | variable | `gated` = smoke before promote (turn off Vercel auto-assign of production domains first) |
| `STAR_AUTO_ROLLBACK` | variable | set `false` to disable automatic rollback |
| `STAR_PROD_URL`, `STAR_PREVIEW_DEV_URL`, `VERCEL_SCOPE` | variables | override defaults |
| `STAR_SMOKE_OAUTH_ALLOWED_HOSTS` | variable | extra hosts accepted in OAuth `redirect_uri` |

Every run uploads JSON + JUnit evidence as a workflow artifact and writes a table
to the job summary.
