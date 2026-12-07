/*
@cypher schema=1 source_sha256=c545eb8abfd85c520f1080dde15d7bca10cbe5acb4bc45e2db9a4d3f85ce6609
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
@endcypher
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
