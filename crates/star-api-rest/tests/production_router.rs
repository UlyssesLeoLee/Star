/*
@cypher schema=1 source_sha256=a95cdd03fd98e1b2da606d342cf1906222b9c9b64752565bec86e59ec6a3107b
MERGE (self:File {path:"crates/star-api-rest/tests/production_router.rs"})
MERGE (suite:Symbol {id:"crates/star-api-rest/tests/production_router.rs::production_router",kind:"test_suite"})
MERGE (harness:Type {id:"crates/star-api-rest/tests/production_router.rs::Harness",kind:"struct"})
MERGE (entry:Symbol {id:"crates/star-api-rest/src/lib.rs::build_production_app",kind:"function"})
MERGE (scmRouter:Symbol {id:"crates/star-api-rest/src/lib.rs::build_scm_router",kind:"function"})
MERGE (t1:Symbol {id:"crates/star-api-rest/tests/production_router.rs::production_app_builds_and_health_is_public",kind:"test"})
MERGE (t2:Symbol {id:"crates/star-api-rest/tests/production_router.rs::supplemental_modules_mounted_in_production_router",kind:"test"})
MERGE (t3:Symbol {id:"crates/star-api-rest/tests/production_router.rs::legacy_scm_compat_paths_are_not_served",kind:"test"})
MERGE (t4:Symbol {id:"crates/star-api-rest/tests/production_router.rs::work_item_compat_reads_reject_even_a_valid_session",kind:"test"})
MERGE (t5:Symbol {id:"crates/star-api-rest/tests/production_router.rs::revoked_device_generation_is_401_in_production_app",kind:"test"})
MERGE (t6:Symbol {id:"crates/star-api-rest/tests/production_router.rs::cross_project_create_is_forbidden_in_production_app",kind:"test"})
MERGE (t7:Symbol {id:"crates/star-api-rest/tests/production_router.rs::foreign_repository_filter_is_not_found",kind:"test"})
MERGE (self)-[:DEFINES]->(suite)
MERGE (suite)-[:DEFINES]->(harness)
MERGE (t1)-[:TESTS]->(entry)
MERGE (t2)-[:TESTS]->(entry)
MERGE (t3)-[:TESTS]->(entry)
MERGE (t4)-[:TESTS]->(entry)
MERGE (t5)-[:TESTS]->(entry)
MERGE (t6)-[:TESTS]->(entry)
MERGE (t7)-[:TESTS]->(entry)
MERGE (entry)-[:CALLS]->(scmRouter)
@endcypher
*/
// SPDX-License-Identifier: MIT OR Apache-2.0
//! Production router composition check (F15 G-01 2026-11-17; P0-1 2026-11-27).
//!
//! 守门 #25 v25: no real HTTP -- every request goes through axum::Router::oneshot.
//! No real PostgreSQL -- lazy dummy DSN, device bindings come from the mock below.
//!
//! These tests drive the output of `build_production_app`, the same function
//! `src/main.rs` calls. The previous version assembled its own
//! `build_group_router(..).merge(build_supplemental_routers())` chain, which made
//! the SCM / legacy-mirror overlap untestable: a duplicate `(path, method)` only
//! surfaced when the real binary started.
//!
//! Covered here:
//! - composition itself does not panic (Axum's duplicate-route guard)
//! - `/health` stays anonymous
//! - the 7 enabled supplemental modules are mounted under `/api/v1/...` (not 404)
//! - anonymous access to the three SCM paths is 401 -- the anonymous `*_compat`
//!   preview handlers used to answer 200/400 without a token
//! - work-item compat reads answer 401 with and without a valid session:
//!   there is no actor to derive, so there is nothing to authorize
//! - a revoked device generation is 401 even though the JWT itself verifies
//! - INV-SCM-04: cross-project create is 403, foreign repository filter is 422

use std::sync::Arc;

use async_trait::async_trait;
use axum::body::Body;
use axum::http::{Request, StatusCode};
use axum::Router;
use chrono::{DateTime, Utc};
use domain_scm::{
    ActorContext, ConflictStrategy, InMemoryScmService, ProjectId, RegisterRepositoryCommand,
    RepositoryOwnership, ScmCommandPort, ScmProvider, TenantId,
};
use serde_json::{json, Value};
use star_api_rest::auth::google::GoogleAuthState;
use star_api_rest::auth::{issue_token_with_project_memberships, DeviceTokenContext, JwtConfig};
use star_api_rest::group_api::GroupApiState;
use star_api_rest::routes::scm_state::ScmApiState;
use star_api_rest::{build_production_app, ProductionAppDeps};
use star_pg_adapter::repository::{
    DeviceBinding, DeviceBindingRepository, DeviceChallengeCreateResult, DeviceEnrollmentChallenge,
};
use star_pg_adapter::PgAdapterError;
use tower::ServiceExt;
use uuid::Uuid;

/// Device binding source for the composed app. Only `is_active` is reached by
/// these routes; the enrollment methods stay unimplemented on purpose so an
/// accidental call is loud rather than silently "active".
struct ActiveDeviceRepo {
    accept: bool,
}

#[async_trait]
impl DeviceBindingRepository for ActiveDeviceRepo {
    async fn create_challenge(
        &self,
        _challenge: &DeviceEnrollmentChallenge,
    ) -> Result<DeviceChallengeCreateResult, PgAdapterError> {
        unimplemented!("not exercised by production router tests")
    }

    async fn find_challenge(
        &self,
        _tenant_id: Uuid,
        _actor_id: Uuid,
        _challenge_id: Uuid,
    ) -> Result<Option<DeviceEnrollmentChallenge>, PgAdapterError> {
        unimplemented!("not exercised by production router tests")
    }

    async fn complete_challenge(
        &self,
        _tenant_id: Uuid,
        _actor_id: Uuid,
        _challenge_id: Uuid,
        _challenge_hash: &[u8],
        _device_id: Uuid,
        _now: DateTime<Utc>,
    ) -> Result<Option<DeviceBinding>, PgAdapterError> {
        unimplemented!("not exercised by production router tests")
    }

    async fn is_active(
        &self,
        _tenant_id: Uuid,
        _actor_id: Uuid,
        _device_id: Uuid,
        _generation: i64,
    ) -> Result<bool, PgAdapterError> {
        Ok(self.accept)
    }

    async fn revoke(
        &self,
        _tenant_id: Uuid,
        _actor_id: Uuid,
        _device_id: Uuid,
        _now: DateTime<Utc>,
    ) -> Result<Option<DeviceBinding>, PgAdapterError> {
        unimplemented!("not exercised by production router tests")
    }
}

fn jwt_config() -> Arc<JwtConfig> {
    Arc::new(JwtConfig {
        private_key_pem: include_str!("fixtures/schedule-route-test-private.pem").to_owned(),
        public_key_pem: include_str!("fixtures/schedule-route-test-public.pem").to_owned(),
        issuer: "https://api.star.local".to_owned(),
        audience: "star-api-rest".to_owned(),
        ttl_seconds: 3600,
    })
}

struct Harness {
    app: Router,
    service: Arc<InMemoryScmService>,
    jwt: Arc<JwtConfig>,
    tenant: Uuid,
    project: Uuid,
}

impl Harness {
    fn new(device_active: bool) -> Self {
        let jwt = jwt_config();
        let service = InMemoryScmService::new_for_test();
        let tenant = Uuid::new_v4();
        let project = Uuid::new_v4();
        // Lazy pool: never connects. GroupApiState only needs it for resolvers
        // that these route-level assertions do not reach.
        let pool = sqlx::PgPool::connect_lazy(
            "postgresql://dummy:dummy@127.0.0.1:1/production_router_test",
        )
        .expect("lazy pool");

        let group_api_state = GroupApiState::new(Arc::clone(&jwt), pool);
        let scm_state = ScmApiState::new(
            Arc::clone(&service),
            Arc::clone(&jwt),
            Arc::new(ActiveDeviceRepo {
                accept: device_active,
            }),
        );
        let google_auth = GoogleAuthState::from_env(Arc::clone(&jwt));

        Self {
            app: build_production_app(ProductionAppDeps {
                group_api_state,
                scm_state,
                google_auth,
                bi_readiness: None,
            }),
            service,
            jwt,
            tenant,
            project,
        }
    }

    fn token(&self, user: Uuid, projects: Vec<Uuid>, device: Option<(Uuid, i64)>) -> String {
        self.token_in(self.tenant, user, projects, device)
    }

    fn token_in(
        &self,
        tenant: Uuid,
        user: Uuid,
        projects: Vec<Uuid>,
        device: Option<(Uuid, i64)>,
    ) -> String {
        issue_token_with_project_memberships(
            &self.jwt,
            user,
            tenant,
            vec!["developer".to_owned()],
            "read write".to_owned(),
            device.map(|(device_id, generation)| DeviceTokenContext {
                device_id,
                generation,
            }),
            projects,
        )
        .expect("fixed test-only RSA key should sign production router tokens")
        .0
    }

    /// Register a repository directly on the shared service (no HTTP).
    async fn seed_repo(&self, project: Uuid) -> Uuid {
        let admin = ActorContext::new(Uuid::new_v4(), self.tenant)
            .with_role("project_admin")
            .with_project(project);
        let cmd = RegisterRepositoryCommand {
            tenant_id: TenantId::from(self.tenant),
            project_id: ProjectId::from_uuid(project),
            provider: ScmProvider::Github,
            external_id: format!("acme/repo-{}", Uuid::new_v4()),
            url: "https://github.com/acme/repo".to_owned(),
            default_branch: "main".to_owned(),
            ownership: RepositoryOwnership::Connected,
            conflict_strategy: ConflictStrategy::LatestWins,
            credential_id: Some(Uuid::new_v4()),
        };
        self.service
            .register_repository(cmd, admin)
            .await
            .expect("seed repository")
            .id
            .as_uuid()
    }
}

async fn send(app: &Router, req: Request<Body>) -> (StatusCode, Value) {
    let resp = app.clone().oneshot(req).await.expect("oneshot");
    let status = resp.status();
    let bytes = axum::body::to_bytes(resp.into_body(), 256 * 1024)
        .await
        .expect("body");
    let body = serde_json::from_slice(&bytes).unwrap_or(Value::Null);
    (status, body)
}

fn get_req(path: &str, token: Option<&str>) -> Request<Body> {
    let mut builder = Request::builder().method("GET").uri(path);
    if let Some(token) = token {
        builder = builder.header("authorization", format!("Bearer {token}"));
    }
    builder.body(Body::empty()).unwrap()
}

fn post_json(path: &str, token: Option<&str>, payload: Value) -> Request<Body> {
    let mut builder = Request::builder()
        .method("POST")
        .uri(path)
        .header("content-type", "application/json");
    if let Some(token) = token {
        builder = builder.header("authorization", format!("Bearer {token}"));
    }
    builder
        .body(Body::from(serde_json::to_vec(&payload).unwrap()))
        .unwrap()
}

fn mr_payload(repo: Uuid) -> Value {
    json!({"title": "t", "head": "f", "base": "main", "repository_id": repo.to_string()})
}

// ---------------------------------------------------------------------
// Composition + authentication gate
// ---------------------------------------------------------------------

/// The composition must build; `/health` must not inherit the session gate.
#[tokio::test]
async fn production_app_builds_and_health_is_public() {
    let h = Harness::new(true);
    let (status, _) = send(&h.app, get_req("/api/v1/health", None)).await;
    assert_eq!(status, StatusCode::OK, "health must stay anonymous");
}

/// Neither the supplemental mirror nor the group router owns the SCM paths:
/// each answers 401 without a token. A legacy `*_compat` handler would answer
/// 200 (create/list) or 400 (empty title) instead.
#[tokio::test]
async fn legacy_scm_compat_paths_are_not_served() {
    let h = Harness::new(true);
    let id = Uuid::new_v4();
    let cases = [
        get_req("/api/v1/merge-requests", None),
        post_json("/api/v1/merge-requests", None, mr_payload(id)),
        post_json(
            &format!("/api/v1/merge-requests/{id}/transition"),
            None,
            json!({"to_state": "OPEN"}),
        ),
        get_req("/api/v1/reviews", None),
        post_json(
            "/api/v1/reviews",
            None,
            json!({"mr_id": id.to_string(), "reviewers": []}),
        ),
        post_json(
            &format!("/api/v1/reviews/{id}/decision"),
            None,
            json!({"decision": "APPROVED"}),
        ),
        get_req("/api/v1/pipelines/PIPE-x", None),
    ];

    for req in cases {
        let method = req.method().clone();
        let path = req.uri().path().to_owned();
        let (status, _) = send(&h.app, req).await;
        assert_eq!(
            status,
            StatusCode::UNAUTHORIZED,
            "{method} {path} must be owned by the authenticated SCM router"
        );
    }
}

/// The work-item compat reads have no session to bind to. Supplying a valid
/// JWT must not change that: the old code fabricated `ActorContext::default()`
/// (nil tenant) and answered 200 with whatever that actor could see.
#[tokio::test]
async fn work_item_compat_reads_reject_even_a_valid_session() {
    let h = Harness::new(true);
    let token = h.token(Uuid::new_v4(), vec![h.project], Some((Uuid::new_v4(), 1)));
    let id = Uuid::new_v4();

    let with_token = [
        "/api/v1/work-items?q=star".to_owned(),
        "/api/v1/work-items/current".to_owned(),
        format!("/api/v1/work-items/{id}"),
    ];
    for path in with_token {
        let (status, _) = send(&h.app, get_req(&path, Some(&token))).await;
        assert_eq!(status, StatusCode::UNAUTHORIZED, "{path}");
    }

    let (status, _) = send(&h.app, get_req("/api/v1/work-items?q=star", None)).await;
    assert_eq!(status, StatusCode::UNAUTHORIZED, "anonymous search");
}

/// A verified JWT whose device generation is no longer active must be refused
/// by the composed app, not only by `build_scm_router` in isolation.
#[tokio::test]
async fn revoked_device_generation_is_401_in_production_app() {
    let h = Harness::new(false);
    let repo = h.seed_repo(h.project).await;
    let token = h.token(Uuid::new_v4(), vec![h.project], Some((Uuid::new_v4(), 2)));
    let (status, body) = send(
        &h.app,
        post_json("/api/v1/merge-requests", Some(&token), mr_payload(repo)),
    )
    .await;
    assert_eq!(status, StatusCode::UNAUTHORIZED, "{body}");
}

/// INV-SCM-04: `InMemoryScmService::create_mr` checks repository Project
/// membership in addition to tenant, so a tenant member holding a claim for
/// an unrelated project cannot open an MR against this repository. Listing
/// and review requests were already project-scoped; the write path now matches.
#[tokio::test]
async fn cross_project_create_is_forbidden_in_production_app() {
    let h = Harness::new(true);
    let repo = h.seed_repo(h.project).await;

    let insider = h.token(Uuid::new_v4(), vec![h.project], Some((Uuid::new_v4(), 1)));
    let (status, body) = send(
        &h.app,
        post_json("/api/v1/merge-requests", Some(&insider), mr_payload(repo)),
    )
    .await;
    assert_eq!(status, StatusCode::OK, "insider create: {body}");

    let outsider = h.token(
        Uuid::new_v4(),
        vec![Uuid::new_v4()],
        Some((Uuid::new_v4(), 1)),
    );
    let (status, body) = send(
        &h.app,
        post_json("/api/v1/merge-requests", Some(&outsider), mr_payload(repo)),
    )
    .await;
    assert_eq!(status, StatusCode::FORBIDDEN, "outsider create: {body}");
    assert_eq!(body["error"]["code"], "POLICY_DENIED");
}

/// Tenant isolation is the one boundary `create_mr` does enforce today: a token
/// minted for another tenant cannot create against this tenant's repository.
#[tokio::test]
async fn cross_tenant_create_is_forbidden_in_production_app() {
    let h = Harness::new(true);
    let repo = h.seed_repo(h.project).await;

    let foreign = h.token_in(
        Uuid::new_v4(),
        Uuid::new_v4(),
        vec![h.project],
        Some((Uuid::new_v4(), 1)),
    );
    let (status, body) = send(
        &h.app,
        post_json("/api/v1/merge-requests", Some(&foreign), mr_payload(repo)),
    )
    .await;
    assert_eq!(status, StatusCode::FORBIDDEN, "{body}");
}

/// Listing is project scoped: an outsider sees no MRs, and naming a repository
/// they cannot see is 422 SCM_NOT_FOUND rather than an empty 200 (which would
/// confirm that the repository exists).
#[tokio::test]
async fn foreign_repository_filter_is_not_found() {
    let h = Harness::new(true);
    let repo = h.seed_repo(h.project).await;

    let insider = h.token(Uuid::new_v4(), vec![h.project], Some((Uuid::new_v4(), 1)));
    let (status, body) = send(
        &h.app,
        post_json("/api/v1/merge-requests", Some(&insider), mr_payload(repo)),
    )
    .await;
    assert_eq!(status, StatusCode::OK, "seed mr: {body}");

    let outsider = h.token(
        Uuid::new_v4(),
        vec![Uuid::new_v4()],
        Some((Uuid::new_v4(), 1)),
    );
    let (status, body) = send(&h.app, get_req("/api/v1/merge-requests", Some(&outsider))).await;
    assert_eq!(status, StatusCode::OK, "{body}");
    assert_eq!(
        body["data"]["merge_requests"].as_array().map(Vec::len),
        Some(0),
        "outsider must not see foreign MRs"
    );

    let path = format!("/api/v1/merge-requests?repository_id={repo}");
    let (status, body) = send(&h.app, get_req(&path, Some(&outsider))).await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY, "{body}");
    assert_eq!(body["error"]["code"], "SCM_NOT_FOUND");
}

/// Every supplemental module answers something other than 404. 405/422/500 all
/// count: this is a mounting assertion, not a business assertion.
#[tokio::test]
async fn supplemental_modules_mounted_in_production_router() {
    let h = Harness::new(true);
    let token = h.token(Uuid::new_v4(), vec![h.project], Some((Uuid::new_v4(), 1)));

    let endpoints = [
        "/api/v1/agents",
        "/api/v1/runtime",
        "/api/v1/terminal/pane",
        "/api/v1/ide/version",
        "/api/v1/im/conversations",
        "/api/v1/notifications",
        "/api/v1/comments",
        "/api/v1/health",
        "/api/v1/worktrees",
        "/api/v1/worktrees/start-from-candidates",
        "/api/v1/worktrees/external-worktrees",
        "/api/v1/code/search",
        "/api/v1/code/context",
        "/api/v1/context",
        "/api/v1/validations",
        "/api/v1/submissions",
        "/api/v1/webhooks/endpoints",
        "/api/v1/webhooks/deliveries",
        "/api/v1/exclusion/idempotency-keys",
        "/api/v1/exclusion/ui-state",
        "/api/v1/exclusion/metrics",
        "/api/v1/exclusion/mutex",
    ];

    for path in endpoints {
        let (status, _) = send(&h.app, get_req(path, Some(&token))).await;
        assert_ne!(
            status,
            StatusCode::NOT_FOUND,
            "{path} should be mounted in the production router"
        );
    }
}

/// The legacy in-memory Memory CRUD API stays unavailable until authenticated
/// owner scoping and durable storage are wired into production.
#[tokio::test]
async fn memory_routes_are_unmounted_in_production_router() {
    let h = Harness::new(true);
    let token = h.token(Uuid::new_v4(), vec![h.project], Some((Uuid::new_v4(), 1)));
    let agent_id = Uuid::new_v4();
    let paths = [
        "/api/v1/memory".to_owned(),
        "/api/v1/memory/".to_owned(),
        format!("/api/v1/memory/agent/{agent_id}"),
    ];

    for path in paths {
        let (status, _) = send(&h.app, get_req(&path, None)).await;
        assert_eq!(status, StatusCode::NOT_FOUND, "unauthenticated GET {path}");

        let (status, _) = send(&h.app, get_req(&path, Some(&token))).await;
        assert_eq!(status, StatusCode::NOT_FOUND, "authenticated GET {path}");
    }

    let payload = json!({
        "agent_id": agent_id,
        "kind": "context",
        "content": {"private": "must not be returned"},
        "weight": 0.5
    });
    let (status, _) = send(&h.app, post_json("/api/v1/memory", None, payload.clone())).await;
    assert_eq!(status, StatusCode::NOT_FOUND, "unauthenticated POST");

    let (status, _) = send(&h.app, post_json("/api/v1/memory", Some(&token), payload)).await;
    assert_eq!(status, StatusCode::NOT_FOUND, "authenticated POST");
}
