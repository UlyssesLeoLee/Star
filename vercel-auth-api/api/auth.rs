/*
@cypher schema=1 source_sha256=3d84a7635bbe14cbda004b438c9975ca10a317fcc74a6cd9adc91224f7efbfe5
MERGE (self:File {path:"vercel-auth-api/api/auth.rs"})
MERGE (main:Symbol {id:"vercel-auth-api/api/auth.rs::main",kind:"function"})
MERGE (health:Symbol {id:"vercel-auth-api/api/auth.rs::healthz",kind:"function"})
MERGE (required:Symbol {id:"vercel-auth-api/api/auth.rs::required_env",kind:"function"})
MERGE (self)-[:DEFINES]->(main)
MERGE (self)-[:DEFINES]->(health)
MERGE (self)-[:DEFINES]->(required)
MERGE (self)-[:IMPORTS]->(:File {path:"crates/star-api-rest/src/auth/google.rs"})
MERGE (self)-[:IMPORTS]->(:File {path:"crates/star-api-rest/src/auth/mod.rs"})
MERGE (self)-[:IMPORTS]->(:File {path:"crates/star-pg-adapter/src/lib.rs"})
MERGE (self)-[:IMPORTS]->(:File {path:"crates/star-pg-adapter/src/repository/google_tenant_auth.rs"})
MERGE (main)-[:CALLS]->(required)
MERGE (main)-[:CALLS]->(:Symbol {id:"crates/star-api-rest/src/auth/mod.rs::JwtConfig.from_env",kind:"method"})
MERGE (main)-[:CALLS]->(:Symbol {id:"crates/star-pg-adapter/src/lib.rs::connect_pool",kind:"function"})
MERGE (main)-[:CALLS]->(:Symbol {id:"crates/star-pg-adapter/src/repository/google_tenant_auth.rs::PgGoogleTenantAuthRepository.new",kind:"method"})
MERGE (main)-[:CALLS]->(:Symbol {id:"crates/star-api-rest/src/auth/google.rs::router",kind:"function"})
MERGE (main)-[:CALLS]->(:ExternalService {id:"vercel_runtime::run"})
MERGE (required)-[:READS]->(:Config {id:"vercel-auth-api::environment"})
MERGE (self)-[:EXPOSES]->(:Endpoint {id:"vercel-auth-api::/api/v1/auth/{path}"})
MERGE (self)-[:EXPOSES]->(:Endpoint {id:"vercel-auth-api::/api/v1/admin/status"})
@endcypher
*/

use std::{env, io, sync::Arc, time::Duration};

use axum::{routing::get, Json};
use auth::{
    google::{router as google_auth_router, GoogleAuthState},
    JwtConfig,
};
use star_pg_adapter::{
    connect_pool,
    repository::PgGoogleTenantAuthRepository,
    PgConfig,
};
use tower::ServiceBuilder;
use vercel_runtime::{axum::VercelLayer, run, Error};

#[path = "../../crates/star-api-rest/src/auth/mod.rs"]
mod auth;

#[tokio::main]
async fn main() -> Result<(), Error> {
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
    };
    let pool = connect_pool(&pg_config).await.map_err(|error| {
        io::Error::other(format!(
            "Google auth database unavailable ({})",
            error.code()
        ))
    })?;
    let google_auth = GoogleAuthState::from_env(jwt).with_repository(Arc::new(
        PgGoogleTenantAuthRepository::new(pool),
    ));
    let app = google_auth_router(google_auth).route("/healthz", get(healthz));
    let app = ServiceBuilder::new()
        .layer(VercelLayer::new())
        .service(app);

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

async fn healthz() -> Json<serde_json::Value> {
    Json(serde_json::json!({ "status": "ready" }))
}
