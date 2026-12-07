# @cypher schema=1 source_sha256=afd7cda70eb9f5dd6ff14e6533b9a4382c44ae8eabd10fc607635476d0033593
# MERGE (self:File {path:"scripts/automation/context_route_failclosed.py"})
# MERGE (main:Symbol {id:"scripts/automation/context_route_failclosed.py::main",kind:"function"})
# MERGE (apply:Symbol {id:"scripts/automation/context_route_failclosed.py::apply",kind:"function"})
# MERGE (check:Symbol {id:"scripts/automation/context_route_failclosed.py::check",kind:"function"})
# MERGE (stamp:Symbol {id:"scripts/automation/context_route_failclosed.py::stamp_headers",kind:"function"})
# MERGE (run_checked:Symbol {id:"scripts/automation/context_route_failclosed.py::run_checked",kind:"function"})
# MERGE (rust_source:Symbol {id:"scripts/automation/context_route_failclosed.py::rust_source",kind:"function"})
# MERGE (normalized_source:Symbol {id:"scripts/automation/context_route_failclosed.py::normalized_source",kind:"function"})
# MERGE (verify_brief:Symbol {id:"scripts/automation/context_route_failclosed.py::verify_brief",kind:"function"})
# MERGE (baseline:Symbol {id:"scripts/automation/context_route_failclosed.py::BASELINE_SOURCE_SHA256",kind:"constant"})
# MERGE (context:File {path:"crates/star-api-rest/src/routes/context.rs"})
# MERGE (brief:File {path:"docs/briefs/context-route-failclosed-20261207.md"})
# MERGE (guardian:ExternalService {name:"CypherGraph Guardian",type:"external_service"})
# MERGE (subprocess_run:ExternalService {name:"python.subprocess.run",type:"external_service"})
# MERGE (sha256:ExternalService {name:"python.hashlib.sha256",type:"external_service"})
# MERGE (self)-[:DEFINES]->(main)
# MERGE (self)-[:DEFINES]->(apply)
# MERGE (self)-[:DEFINES]->(check)
# MERGE (self)-[:DEFINES]->(stamp)
# MERGE (self)-[:DEFINES]->(run_checked)
# MERGE (self)-[:DEFINES]->(rust_source)
# MERGE (self)-[:DEFINES]->(normalized_source)
# MERGE (self)-[:DEFINES]->(verify_brief)
# MERGE (self)-[:DEFINES]->(baseline)
# MERGE (main)-[:CALLS]->(apply)
# MERGE (main)-[:CALLS]->(check)
# MERGE (apply)-[:CALLS]->(rust_source)
# MERGE (apply)-[:CALLS]->(normalized_source)
# MERGE (apply)-[:CALLS]->(verify_brief)
# MERGE (apply)-[:CALLS]->(sha256)
# MERGE (apply)-[:READS]->(baseline)
# MERGE (apply)-[:READS]->(context)
# MERGE (apply)-[:WRITES]->(context)
# MERGE (apply)-[:CALLS]->(stamp)
# MERGE (check)-[:CALLS]->(rust_source)
# MERGE (check)-[:CALLS]->(normalized_source)
# MERGE (check)-[:CALLS]->(verify_brief)
# MERGE (check)-[:CALLS]->(run_checked)
# MERGE (stamp)-[:CALLS]->(guardian)
# MERGE (stamp)-[:CALLS]->(run_checked)
# MERGE (run_checked)-[:CALLS]->(subprocess_run)
# MERGE (check)-[:READS]->(context)
# MERGE (check)-[:READS]->(brief)
# MERGE (verify_brief)-[:READS]->(brief)
# @endcypher
from __future__ import annotations

import argparse
import hashlib
import re
import subprocess
import sys
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
ROUTE = Path("crates/star-api-rest/src/routes/context.rs")
SCRIPT = Path("scripts/automation/context_route_failclosed.py")
BRIEF = Path("docs/briefs/context-route-failclosed-20261207.md")
LANE = "codex/context-route-failclosed-20261207"
BASELINE_SOURCE_SHA256 = "fb9022d3567319bbaa2bff0120209a16f2453255d0e63964141ff1a31380fe95"
GUARD = Path.home() / ".codex" / "skills" / "CypherGraph-Guardian" / "skill" / "cypher-graph-guardian" / "scripts" / "cgg_guard.py"

RUST_SOURCE_TEMPLATE = r'''/*
__OPEN_CYPHER__ schema=1 source_sha256=0000000000000000000000000000000000000000000000000000000000000000
MERGE (self:File {path:"crates/star-api-rest/src/routes/context.rs"})
MERGE (get:Symbol {id:"crates/star-api-rest/src/routes/context.rs::get",kind:"function"})
MERGE (search_service:Symbol {id:"crates/star-api-rest/src/routes/context.rs::search_service",kind:"function"})
MERGE (unavailable_message:Symbol {id:"crates/star-api-rest/src/routes/context.rs::CONTEXT_OWNER_UNAVAILABLE_MESSAGE",kind:"constant"})
MERGE (unavailable_hint:Symbol {id:"crates/star-api-rest/src/routes/context.rs::CONTEXT_OWNER_UNAVAILABLE_HINT",kind:"constant"})
MERGE (route_test:Symbol {id:"crates/star-api-rest/src/routes/context.rs::tests.legacy_context_route_fails_closed_without_echoing_query",kind:"test"})
MERGE (rest_error:Type {id:"crates/star-api-rest/src/error.rs::RestError",kind:"struct"})
MERGE (service_unavailable:Symbol {id:"crates/star-api-rest/src/error.rs::RestError.service_unavailable",kind:"method"})
MERGE (search_service_type:Type {id:"domain_search::InMemorySearchService",kind:"struct"})
MERGE (self)-[:DEFINES]->(get)
MERGE (self)-[:DEFINES]->(search_service)
MERGE (self)-[:DEFINES]->(unavailable_message)
MERGE (self)-[:DEFINES]->(unavailable_hint)
MERGE (self)-[:DEFINES]->(route_test)
MERGE (get)-[:USES_TYPE]->(rest_error)
MERGE (get)-[:CALLS]->(service_unavailable)
MERGE (search_service)-[:USES_TYPE]->(search_service_type)
MERGE (route_test)-[:TESTS]->(get)
__CLOSE_CYPHER__
*/
// SPDX-License-Identifier: MIT OR Apache-2.0
//! Legacy context endpoint, deliberately unavailable until a request-authorized owner is wired.

#[cfg(test)]
use std::sync::{Arc, OnceLock};

use axum::Json;
#[cfg(test)]
use domain_search::InMemorySearchService;
use serde_json::Value;

use crate::error::RestError;
use crate::response::RestResponse;

const CONTEXT_OWNER_UNAVAILABLE_MESSAGE: &str =
    "Context Owner is not connected; source-backed context is unavailable.";
const CONTEXT_OWNER_UNAVAILABLE_HINT: &str =
    "Connect a request-authorized Context Owner before requesting context data.";

/// Test-only compatibility for the legacy REST test setup. Production requests never access it.
#[cfg(test)]
pub(crate) fn search_service() -> &'static Arc<InMemorySearchService> {
    static SERVICE: OnceLock<Arc<InMemorySearchService>> = OnceLock::new();
    SERVICE.get_or_init(|| Arc::new(InMemorySearchService::new()))
}

/// `GET /api/v1/context` remains closed until it can use a current, authorized Context Owner.
/// Query parameters are intentionally not extracted, used, or reflected in the response.
pub async fn get() -> Result<Json<RestResponse<Value>>, RestError> {
    Err(RestError::service_unavailable(
        CONTEXT_OWNER_UNAVAILABLE_MESSAGE,
        CONTEXT_OWNER_UNAVAILABLE_HINT,
    ))
}

#[cfg(test)]
mod tests {
    use axum::{
        Router,
        body::{Body, to_bytes},
        http::{Request, StatusCode},
        routing::get as get_route,
    };
    use tower::ServiceExt;

    #[tokio::test]
    async fn legacy_context_route_fails_closed_without_echoing_query() {
        let app = Router::new().route("/api/v1/context", get_route(super::get));
        let request = Request::builder()
            .method("GET")
            .uri("/api/v1/context?type=work_item&id=private-query-20261207")
            .body(Body::empty())
            .expect("valid request");

        let response = app.oneshot(request).await.expect("route response");
        assert_eq!(response.status(), StatusCode::SERVICE_UNAVAILABLE);

        let body = to_bytes(response.into_body(), 512)
            .await
            .expect("bounded error body");
        assert!(body.len() < 512, "error response must remain bounded");
        let body_text = std::str::from_utf8(&body).expect("JSON response is UTF-8");
        assert!(
            !body_text.contains("private-query-20261207"),
            "the request query must not be echoed"
        );

        let payload: serde_json::Value =
            serde_json::from_slice(&body).expect("error response is JSON");
        assert_eq!(payload["error"]["code"], "SERVICE_UNAVAILABLE");
        assert!(payload.get("data").is_none());
        assert!(payload["error"].get("hits").is_none());
    }
}
'''


def rust_source() -> str:
    return RUST_SOURCE_TEMPLATE.replace(
        "__OPEN_CYPHER__", "@" + "cypher"
    ).replace("__CLOSE_CYPHER__", "@" + "endcypher")


def run_checked(command: list[str]) -> None:
    subprocess.run(command, cwd=ROOT, check=True)


def normalized_source(text: str) -> str:
    return re.sub(
        r"source_sha256=[0-9a-f]{64}",
        "source_sha256=" + "0" * 64,
        text,
        count=1,
    )


def verify_brief() -> None:
    brief_text = (ROOT / BRIEF).read_text(encoding="utf-8")
    required = (
        "Context Owner is not connected",
        "SERVICE_UNAVAILABLE",
        "search_service().reset()",
        "NOT_RUN",
    )
    missing = [item for item in required if item not in brief_text]
    if missing:
        raise SystemExit(f"brief is missing required acceptance/boundary text: {missing}")


def stamp_headers() -> None:
    if not GUARD.is_file():
        raise SystemExit(f"CypherGraph Guardian is unavailable: {GUARD}")
    run_checked(
        [
            sys.executable,
            str(GUARD),
            "--root",
            str(ROOT),
            "--stamp",
            str(ROUTE),
            str(SCRIPT),
        ]
    )


def check() -> None:
    route_text = (ROOT / ROUTE).read_text(encoding="utf-8")
    if normalized_source(route_text) != rust_source():
        raise SystemExit(f"{ROUTE} does not match the fail-closed route template")
    verify_brief()
    run_checked(
        [
            sys.executable,
            str(GUARD),
            "--root",
            str(ROOT),
            str(ROUTE),
            str(SCRIPT),
        ]
    )
    print("context route fail-closed check: OK")


def apply() -> None:
    branch = subprocess.run(
        ["git", "rev-parse", "--abbrev-ref", "HEAD"],
        cwd=ROOT,
        check=True,
        capture_output=True,
        text=True,
    ).stdout.strip()
    if branch != LANE:
        raise SystemExit(f"--apply is restricted to lane {LANE}; current branch is {branch}")
    verify_brief()
    target = ROOT / ROUTE
    expected = rust_source()
    if not target.is_file():
        raise SystemExit(f"refusing to create missing source file: {ROUTE}")
    current = target.read_text(encoding="utf-8").replace("\r\n", "\n")
    if normalized_source(current) != expected:
        digest = hashlib.sha256(current.encode("utf-8")).hexdigest()
        if digest != BASELINE_SOURCE_SHA256:
            raise SystemExit(
                f"refusing to overwrite divergent {ROUTE}; expected baseline SHA-256 "
                f"{BASELINE_SOURCE_SHA256}, found {digest}"
            )
        target.write_text(expected, encoding="utf-8", newline="\n")
    stamp_headers()
    check()


def main() -> None:
    parser = argparse.ArgumentParser(description="Enforce the legacy context route fail-closed state.")
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--apply", action="store_true", help="write the approved route template and refresh graph stamps")
    mode.add_argument("--check", action="store_true", help="verify the route, brief, and graph headers")
    args = parser.parse_args()
    if args.apply:
        apply()
    else:
        check()


if __name__ == "__main__":
    main()
