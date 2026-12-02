// SPDX-License-Identifier: MIT OR Apache-2.0
/*
@cypher schema=1 source_sha256=007f13d430cadbd6838ec4f2945c57844ca584de216d4ebcc179496dd4f6b454
MERGE (self:File {path:"crates/star-api-rest/src/routes/pipelines.rs"})
MERGE (router:Symbol {id:"crates/star-api-rest/src/routes/pipelines.rs::router",kind:"function"})
MERGE (getStatus:Symbol {id:"crates/star-api-rest/src/routes/pipelines.rs::get_status",kind:"function"})
MERGE (getStatusImpl:Symbol {id:"crates/star-api-rest/src/routes/pipelines.rs::get_status_impl",kind:"function"})
MERGE (scmState:Type {id:"crates/star-api-rest/src/routes/scm_state.rs::ScmApiState",kind:"struct"})
MERGE (actorFromAuth:Symbol {id:"crates/star-api-rest/src/routes/scm_state.rs::actor_from_auth",kind:"function"})
MERGE (authUser:Type {id:"crates/star-api-rest/src/auth/oauth/middleware.rs::AuthenticatedUser",kind:"struct"})
MERGE (scmService:Type {id:"crates/domain-scm/src/lib.rs::InMemoryScmService",kind:"struct"})
MERGE (findPipeline:Symbol {id:"crates/domain-scm/src/lib.rs::InMemoryScmService.find_pipeline_by_external_id",kind:"method"})
MERGE (self)-[:DEFINES]->(router)
MERGE (self)-[:DEFINES]->(getStatus)
MERGE (self)-[:DEFINES]->(getStatusImpl)
MERGE (router)-[:USES_TYPE]->(scmState)
MERGE (router)-[:HANDLES]->(:Endpoint {path:"/api/v1/pipelines/{id}"})
MERGE (getStatus)-[:CALLS]->(getStatusImpl)
MERGE (getStatus)-[:CALLS]->(actorFromAuth)
MERGE (getStatus)-[:USES_TYPE]->(authUser)
MERGE (getStatusImpl)-[:CALLS]->(findPipeline)
@endcypher
*/
//! pipeline 路由真实接线 (per Phase I Batch 2; 2026-11-19 批次 B 真实化)
//!
//! 范式来源 (per `STAR-API-REST-BACKEND-TAKEOVER-WBS-001.md` §1.1 表 #16):
//! - `get_status` ← `star-mcp/src/tools/get_pipeline_status.rs::invoke`
//!
//! 批次 B 变更 (per F06 §6 "有名无实"治理):
//! - 身份: `AuthenticatedUser` → `actor_from_auth` (不再 default 假身份)
//! - service: 与 merge_requests / reviews **同一共享实例** (ScmApiState 注入),
//!   register_pipeline 写入的 pipeline 经 external_id 索引可查

use axum::extract::{Path, State};
use axum::routing::get;
use axum::{Json, Router};
use domain_scm::{ActorContext, InMemoryScmService};
use serde_json::{json, Value};

use crate::auth::oauth::middleware::AuthenticatedUser;
use crate::error::RestError;
use crate::response::RestResponse;

use super::scm_state::{actor_from_auth, ScmApiState};

/// `GET /api/v1/pipelines/{id}` (id = external_id, e.g. "PIPE-xxx") — 生产版
pub async fn get_status(
    State(state): State<ScmApiState>,
    auth: AuthenticatedUser,
    Path(id): Path<String>,
) -> Result<Json<RestResponse<Value>>, RestError> {
    get_status_impl(&state.service, actor_from_auth(&auth), id).await
}

async fn get_status_impl(
    svc: &InMemoryScmService,
    actor: ActorContext,
    id: String,
) -> Result<Json<RestResponse<Value>>, RestError> {
    if id.is_empty() {
        return Err(RestError::validation(
            "pipeline_run_id is required".to_string(),
            "Provide a non-empty id",
        ));
    }
    let pipeline = svc.find_pipeline_by_external_id(&id, actor).await?;
    Ok(Json(RestResponse::ok(json!({
        "pipeline": {
            "id": pipeline.id.to_string(),
            "external_id": pipeline.external_id,
            "status": pipeline.status.as_api_str(),
            "head_sha": pipeline.head_sha,
            "url": pipeline.url,
            "started_at": pipeline.started_at.map(|t| t.to_rfc3339()),
            "finished_at": pipeline.finished_at.map(|t| t.to_rfc3339()),
            "created_at": pipeline.created_at.to_rfc3339(),
            "lock_version": pipeline.lock_version,
        }
    }))))
}

/// 生产 router: 共享 ScmApiState + 真实身份 (由 build_supplemental_routers 挂载)
pub(crate) fn router(state: ScmApiState) -> Router {
    Router::new()
        .route("/api/v1/pipelines/{id}", get(get_status))
        .with_state(state)
}
