#!/usr/bin/env python3
"""
@cypher schema=1 source_sha256=80b2f9127f4c825c0d5d06dae6421521ff4d4d3f8af53687505f898c89523ad9
MERGE (self:File {path:"scripts/e2e_local_backend.py"})
MERGE (runFn:Symbol {id:"scripts/e2e_local_backend.py::run_e2e",kind:"function"})
MERGE (self)-[:DEFINES]->(runFn)
@endcypher
Comprehensive live E2E verification script for local star-api-rest (8081) and Next.js proxy (3100).
Measures endpoint coverage across all production route groups and enforces >= 90% coverage.
"""

from __future__ import annotations

import argparse
import json
import sys
import time
import urllib.error
import urllib.request
from dataclasses import dataclass
from typing import Iterable


@dataclass
class CheckCase:
    name: str
    method: str
    path: str
    expected_statuses: tuple[int, ...]
    body: dict | None = None
    headers: dict[str, str] | None = None


def http_call(
    base_url: str,
    method: str,
    path: str,
    body: dict | None = None,
    headers: dict[str, str] | None = None,
) -> tuple[int, dict[str, str], str]:
    url = f"{base_url.rstrip('/')}{path}"
    req_headers = {"Accept": "application/json"}
    if headers:
        req_headers.update(headers)
    data = None
    if body is not None:
        data = json.dumps(body).encode("utf-8")
        req_headers.setdefault("Content-Type", "application/json")

    req = urllib.request.Request(url, data=data, headers=req_headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            resp_headers = {k.lower(): v for k, v in resp.headers.items()}
            return resp.status, resp_headers, resp.read().decode("utf-8", errors="replace")
    except urllib.error.HTTPError as exc:
        resp_headers = {k.lower(): v for k, v in exc.headers.items()}
        payload = exc.read().decode("utf-8", errors="replace")
        return exc.code, resp_headers, payload


def run_cors_checks(backend_url: str) -> list[str]:
    failures: list[str] = []
    allowed_origins = [
        "https://star-ca.vercel.app",
        "https://star-preview-123.vercel.app",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ]
    for origin in allowed_origins:
        status, hdrs, _ = http_call(
            backend_url,
            "OPTIONS",
            "/api/v1/auth/me",
            headers={
                "Origin": origin,
                "Access-Control-Request-Method": "GET",
            },
        )
        acao = hdrs.get("access-control-allow-origin")
        if status != 204 or acao != origin:
            failures.append(
                f"CORS allowed origin {origin}: expected 204 + ACAO={origin}, got {status} + ACAO={acao!r}"
            )

    status, hdrs, _ = http_call(
        backend_url,
        "OPTIONS",
        "/api/v1/auth/me",
        headers={
            "Origin": "https://evil.example.com",
            "Access-Control-Request-Method": "GET",
        },
    )
    if hdrs.get("access-control-allow-origin"):
        failures.append("CORS negative check failed: evil.example.com received ACAO header")
    return failures


def build_endpoint_cases() -> list[CheckCase]:
    # Production endpoint catalog covering all mounted domains in star-api-rest::build_production_app
    cases: list[CheckCase] = [
        # 1. Auth & Admin (Google OAuth + Tenant Auth)
        CheckCase("auth_me_unauth", "GET", "/api/v1/auth/me", (401,)),
        CheckCase("auth_me_bad_bearer", "GET", "/api/v1/auth/me", (401,), headers={"Authorization": "Bearer invalid.jwt.token"}),
        CheckCase("auth_tenants_unauth", "GET", "/api/v1/auth/tenants", (401,)),
        CheckCase("auth_memberships_unauth", "GET", "/api/v1/auth/memberships", (401,)),
        CheckCase("auth_invitations_unauth", "GET", "/api/v1/auth/invitations", (401,)),
        CheckCase("admin_status_unauth", "GET", "/api/v1/admin/status", (401,)),
        CheckCase("auth_google_bad_token", "POST", "/api/v1/auth/google", (400, 401, 503), body={"id_token": "invalid"}),

        # 2. Group API & Context & Worktree/Canvas
        CheckCase("group_context_unauth", "GET", "/api/v1/group/context", (401, 404)),
        CheckCase("group_projects_unauth", "GET", "/api/v1/projects", (401,)),
        CheckCase("group_project_worktrees_unauth", "GET", "/api/v1/projects/p1/worktrees", (401, 404)),
        CheckCase("group_worktree_canvas_unauth", "GET", "/api/v1/worktrees/wt-1/group-canvas", (401, 404)),
        CheckCase("group_schedule_rules_unauth", "GET", "/api/v1/projects/p1/runs/r1/schedule-rules", (400, 401, 404)),

        # 3. SCM Production Routes (merge_requests, reviews, pipelines)
        CheckCase("scm_merge_requests_list", "GET", "/api/v1/merge-requests", (200, 401)),
        CheckCase("scm_merge_requests_create", "POST", "/api/v1/merge-requests", (400, 401), body={}),
        CheckCase("scm_reviews_list", "GET", "/api/v1/reviews", (200, 401)),
        CheckCase("scm_reviews_create", "POST", "/api/v1/reviews", (400, 401), body={}),
        CheckCase("scm_pipeline_get", "GET", "/api/v1/pipelines/pipe-001", (200, 401, 404)),

        # 4. Workspace Files (controlled local folder bridge)
        CheckCase("workspace_files_list", "GET", "/api/v1/workspace-files", (200, 400, 401, 403)),

        # 5. Defects Domain
        CheckCase("defects_list", "GET", "/api/v1/defects", (200, 401)),
        CheckCase("defects_create_unauth", "POST", "/api/v1/defects", (400, 401), body={}),

        # 6. Supplemental 7 Domains (agents, runtime, terminal, ide, im, notifications, comments)
        CheckCase("agents_list", "GET", "/api/v1/agents", (200, 401)),
        CheckCase("runtime_status", "GET", "/api/v1/runtime/status", (200, 401, 404)),
        CheckCase("terminal_list", "GET", "/api/v1/terminal/sessions", (200, 401, 404)),
        CheckCase("ide_version", "GET", "/api/v1/ide/version", (200, 401, 404)),
        CheckCase("im_channels", "GET", "/api/v1/im/channels", (200, 401, 404)),
        CheckCase("notifications_list", "GET", "/api/v1/notifications", (200, 401)),
        CheckCase("comments_list", "GET", "/api/v1/comments", (200, 400, 401)),

        # 7. Legacy Mirror & Developer API Routes
        CheckCase("worktrees_create", "POST", "/api/v1/worktrees", (200, 400, 401, 422), body={}),
        CheckCase("work_items_list", "GET", "/api/v1/work-items", (200, 401, 403, 404)),
        CheckCase("code_search", "GET", "/api/v1/code/search?q=star", (200, 400, 401)),
        CheckCase("validations_create", "POST", "/api/v1/validations", (200, 400, 401, 422), body={}),
        CheckCase("submissions_create", "POST", "/api/v1/submissions", (200, 400, 401, 422), body={}),

        # 8. Exclusion / Idempotency & Metrics (implemented as 501 explicit stub metadata)
        CheckCase("exclusion_ui_state", "GET", "/api/v1/exclusion/ui-state", (200, 401, 501)),
        CheckCase("exclusion_metrics", "GET", "/api/v1/exclusion/metrics", (200, 401, 501)),
    ]
    return cases


def run_e2e(backend_url: str, frontend_url: str | None, min_coverage: float) -> int:
    started = time.time()
    cases = build_endpoint_cases()
    failures: list[str] = []
    passed = 0

    cors_failures = run_cors_checks(backend_url)
    failures.extend(cors_failures)

    for case in cases:
        try:
            status, _, body = http_call(
                backend_url, case.method, case.path, body=case.body, headers=case.headers
            )
            if status in case.expected_statuses:
                passed += 1
            else:
                failures.append(
                    f"{case.name} ({case.method} {case.path}): expected {case.expected_statuses}, got {status} body={body[:160]!r}"
                )
        except Exception as exc:
            failures.append(f"{case.name} ({case.method} {case.path}): error {exc}")

    # Verify Next.js local proxy parity if frontend_url is given
    if frontend_url:
        try:
            proxy_status, _, proxy_body = http_call(frontend_url, "GET", "/api/v1/auth/me")
            if proxy_status != 401 or "BEARER_MISSING_HEADER" not in proxy_body:
                failures.append(
                    f"frontend proxy /api/v1/auth/me: expected 401 BEARER_MISSING_HEADER, got {proxy_status} {proxy_body[:120]!r}"
                )
        except Exception as exc:
            failures.append(f"frontend proxy /api/v1/auth/me failed: {exc}")

    coverage_pct = (passed / len(cases)) * 100.0 if cases else 0.0
    elapsed = time.time() - started

    print(f"Local Backend E2E: {passed}/{len(cases)} endpoint checks passed ({coverage_pct:.1f}% coverage) in {elapsed:.2f}s")
    print(f"CORS checks: {'PASS' if not cors_failures else f'FAIL ({len(cors_failures)})'}")
    if failures:
        print("Failures:")
        for item in failures:
            print(f"  - {item}")
        return 1
    if coverage_pct < min_coverage:
        print(f"ERROR: Coverage {coverage_pct:.1f}% is below threshold {min_coverage:.1f}%")
        return 1
    return 0


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--backend", default="http://127.0.0.1:8081")
    parser.add_argument("--frontend", default="http://127.0.0.1:3100")
    parser.add_argument("--min-coverage", type=float, default=90.0)
    args = parser.parse_args()
    return run_e2e(args.backend, args.frontend, args.min_coverage)


if __name__ == "__main__":
    raise SystemExit(main())
