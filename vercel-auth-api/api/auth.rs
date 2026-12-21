/*
@cypher schema=1 source_sha256=860087b6f63a7a46766050e5385cb4dcc7778d92e6a992c6f05409462a3f1333
MERGE (self:File {path:"vercel-auth-api/api/auth.rs"})
MERGE (main:Symbol {id:"vercel-auth-api/api/auth.rs::main",kind:"function"})
MERGE (health:Symbol {id:"vercel-auth-api/api/auth.rs::healthz",kind:"function"})
MERGE (required:Symbol {id:"vercel-auth-api/api/auth.rs::required_env",kind:"function"})
MERGE (enabled:Symbol {id:"vercel-auth-api/api/auth.rs::google_oauth_enabled",kind:"function"})
MERGE (enabled_value:Symbol {id:"vercel-auth-api/api/auth.rs::google_oauth_enabled_value",kind:"function"})
MERGE (disabled:Symbol {id:"vercel-auth-api/api/auth.rs::oauth_disabled",kind:"function"})
MERGE (disabled_router:Symbol {id:"vercel-auth-api/api/auth.rs::oauth_disabled_router",kind:"function"})
MERGE (tests:Symbol {id:"vercel-auth-api/api/auth.rs::tests.oauth_switch_is_fail_closed",kind:"test"})
MERGE (route_test:Symbol {id:"vercel-auth-api/api/auth.rs::tests.disabled_router_rejects_requests_routed_to_auth_function",kind:"test"})
MERGE (self)-[:DEFINES]->(main)
MERGE (self)-[:DEFINES]->(health)
MERGE (self)-[:DEFINES]->(required)
MERGE (self)-[:DEFINES]->(enabled)
MERGE (self)-[:DEFINES]->(enabled_value)
MERGE (self)-[:DEFINES]->(disabled)
MERGE (self)-[:DEFINES]->(disabled_router)
MERGE (self)-[:DEFINES]->(tests)
MERGE (self)-[:DEFINES]->(route_test)
MERGE (self)-[:IMPORTS]->(:File {path:"crates/star-api-rest/src/auth/google.rs"})
MERGE (self)-[:IMPORTS]->(:File {path:"crates/star-api-rest/src/auth/mod.rs"})
MERGE (self)-[:IMPORTS]->(:File {path:"crates/star-pg-adapter/src/lib.rs"})
MERGE (self)-[:IMPORTS]->(:File {path:"crates/star-pg-adapter/src/repository/google_tenant_auth.rs"})
MERGE (main)-[:CALLS]->(required)
MERGE (main)-[:CALLS]->(enabled)
MERGE (main)-[:CALLS]->(disabled_router)
MERGE (main)-[:CALLS]->(:Symbol {id:"crates/star-api-rest/src/auth/mod.rs::JwtConfig.from_env",kind:"method"})
MERGE (main)-[:CALLS]->(:Symbol {id:"crates/star-pg-adapter/src/lib.rs::connect_pool",kind:"function"})
MERGE (main)-[:CALLS]->(:Symbol {id:"crates/star-pg-adapter/src/repository/google_tenant_auth.rs::PgGoogleTenantAuthRepository.new",kind:"method"})
MERGE (main)-[:CALLS]->(:Symbol {id:"crates/star-api-rest/src/auth/google.rs::router",kind:"function"})
MERGE (main)-[:CALLS]->(:ExternalService {id:"vercel_runtime::run"})
MERGE (enabled)-[:CALLS]->(enabled_value)
MERGE (enabled)-[:READS]->(:Config {id:"STAR_GOOGLE_OAUTH_ENABLED"})
MERGE (health)-[:CALLS]->(enabled)
MERGE (tests)-[:TESTS]->(enabled_value)
MERGE (disabled_router)-[:REGISTERS]->(disabled)
MERGE (route_test)-[:TESTS]->(disabled_router)
MERGE (required)-[:READS]->(:Config {id:"vercel-auth-api::environment"})
MERGE (self)-[:EXPOSES]->(:Endpoint {id:"vercel-auth-api::/api/v1/auth/{path}"})
MERGE (self)-[:EXPOSES]->(:Endpoint {id:"vercel-auth-api::/api/v1/admin/status"})
MERGE (self)-[:EXPOSES]->(:Endpoint {id:"vercel-auth-api::/healthz"})
@endcypher
*/

use std::{env, io, sync::Arc, time::Duration};

use auth::{
    JwtConfig,
    google::{GoogleAuthState, router as google_auth_router},
};
use axum::{Json, Router, http::StatusCode, routing::get};
use star_pg_adapter::{PgConfig, connect_pool, repository::PgGoogleTenantAuthRepository};
use tower::ServiceBuilder;
use vercel_runtime::{Error, axum::VercelLayer, run};

#[path = "../../crates/star-api-rest/src/auth/mod.rs"]
mod auth;

#[tokio::main]
async fn main() -> Result<(), Error> {
    let app = if google_oauth_enabled() {
        required_env("GOOGLE_CLIENT_ID")?;
        required_env("JWT_ISSUER")?;
        required_env("JWT_AUDIENCE")?;

        let database_url = required_env("STAR_AUTH_DATABASE_URL")?;
        let jwt = Arc::new(JwtConfig::from_env().map_err(|error| {
            io::Error::new(
                io::ErrorKind::InvalidInput,
                format!("JWT configuration invalid ({})", error.code()),
            )
        })?);
        let pg_config = PgConfig {
            url: database_url,
            max_connections: 1,
            min_connections: 0,
            connect_timeout: Duration::from_secs(5),
            idle_timeout: Duration::from_secs(60),
            max_lifetime: Duration::from_secs(1800),
        };
        let pool = connect_pool(&pg_config).await.map_err(|error| {
            io::Error::other(format!(
                "Google auth database unavailable ({})",
                error.code()
            ))
        })?;
        let google_auth = GoogleAuthState::from_env(jwt)
            .with_repository(Arc::new(PgGoogleTenantAuthRepository::new(pool)));
        google_auth_router(google_auth).route("/healthz", get(healthz))
    } else {
        oauth_disabled_router()
    };
    let app = ServiceBuilder::new().layer(VercelLayer::new()).service(app);

    run(app).await
}

fn required_env(name: &'static str) -> Result<String, io::Error> {
    env::var(name)
        .ok()
        .filter(|value| !value.trim().is_empty())
        .ok_or_else(|| {
            io::Error::new(
                io::ErrorKind::InvalidInput,
                format!("required environment configuration missing: {name}"),
            )
        })
}

fn google_oauth_enabled_value(value: Option<&str>) -> bool {
    value == Some("true")
}

fn google_oauth_enabled() -> bool {
    google_oauth_enabled_value(env::var("STAR_GOOGLE_OAUTH_ENABLED").ok().as_deref())
}

fn oauth_disabled_router() -> Router {
    Router::new()
        .route("/healthz", get(healthz))
        .fallback(oauth_disabled)
        .method_not_allowed_fallback(oauth_disabled)
}

async fn healthz() -> Json<serde_json::Value> {
    Json(serde_json::json!({
        "status": "ready",
        "google_oauth": if google_oauth_enabled() { "enabled" } else { "disabled" },
    }))
}

async fn oauth_disabled() -> (StatusCode, Json<serde_json::Value>) {
    (
        StatusCode::SERVICE_UNAVAILABLE,
        Json(serde_json::json!({ "error": "google_oauth_disabled" })),
    )
}

#[cfg(test)]
mod tests {
    use super::{google_oauth_enabled_value, oauth_disabled_router};
    use axum::{
        body::Body,
        http::{Request, StatusCode},
    };
    use tower::ServiceExt;

    #[test]
    fn oauth_switch_is_fail_closed() {
        assert!(!google_oauth_enabled_value(None));
        assert!(!google_oauth_enabled_value(Some("")));
        assert!(!google_oauth_enabled_value(Some("false")));
        assert!(!google_oauth_enabled_value(Some("TRUE")));
        assert!(!google_oauth_enabled_value(Some("yes")));
        assert!(!google_oauth_enabled_value(Some(" true ")));
        assert!(google_oauth_enabled_value(Some("true")));
    }

    #[tokio::test]
    async fn disabled_router_rejects_requests_routed_to_auth_function() {
        let app = oauth_disabled_router();
        for (method, path) in [
            ("POST", "/api/v1/auth/google"),
            ("GET", "/api/v1/auth/me"),
            ("POST", "/api/v1/auth/tenants"),
            ("POST", "/api/v1/auth/invitations/accept"),
            ("GET", "/api/v1/admin/status"),
            ("POST", "/healthz"),
        ] {
            let request = Request::builder()
                .method(method)
                .uri(path)
                .body(Body::empty())
                .expect("valid route request");
            let response = app.clone().oneshot(request).await.expect("route response");
            assert_eq!(
                response.status(),
                StatusCode::SERVICE_UNAVAILABLE,
                "{method} {path}"
            );
        }

        let health_request = Request::builder()
            .uri("/healthz")
            .body(Body::empty())
            .expect("valid health request");
        let health = app.oneshot(health_request).await.expect("health response");
        assert_eq!(health.status(), StatusCode::OK);
    }
}
