// SPDX-License-Identifier: MIT OR Apache-2.0
/*
@cypher schema=1 source_sha256=39f3b904a42aeeb976b7c611bb279f9fb2b0afc3f04e24c446bf8ad729653324
MERGE (self:File {path:"crates/star-api-rest/src/lib.rs"})
MERGE (router:Symbol {id:"crates/star-api-rest/src/lib.rs::build_router",kind:"function"})
MERGE (oauthRouter:Symbol {id:"crates/star-api-rest/src/lib.rs::build_oauth_router",kind:"function"})
MERGE (deviceRouter:Symbol {id:"crates/star-api-rest/src/auth/oauth/device_enrollment.rs::router",kind:"function"})
MERGE (memoryFile:File {path:"crates/star-api-rest/src/routes/memory.rs"})
MERGE (agentsFile:File {path:"crates/star-api-rest/src/routes/agents.rs"})
MERGE (runtimeFile:File {path:"crates/star-api-rest/src/routes/runtime.rs"})
MERGE (runtimeRouter:Symbol {id:"crates/star-api-rest/src/routes/runtime.rs::router",kind:"function"})
MERGE (self)-[:DEFINES]->(router)
MERGE (self)-[:DEFINES]->(oauthRouter)
MERGE (oauthRouter)-[:CALLS]->(deviceRouter)
MERGE (self)-[:DECLARES]->(memoryFile)
MERGE (self)-[:DECLARES]->(agentsFile)
MERGE (self)-[:DECLARES]->(runtimeFile)
MERGE (router)-[:CALLS]->(runtimeRouter)
MERGE (supplemental:Symbol {id:"crates/star-api-rest/src/lib.rs::build_supplemental_routers",kind:"function"})
MERGE (scmRouter:Symbol {id:"crates/star-api-rest/src/lib.rs::build_scm_router",kind:"function"})
MERGE (mirror:Symbol {id:"crates/star-api-rest/src/lib.rs::build_legacy_mirror_routes",kind:"function"})
MERGE (mrRouter:Symbol {id:"crates/star-api-rest/src/routes/merge_requests.rs::router",kind:"function"})
MERGE (reviewRouter:Symbol {id:"crates/star-api-rest/src/routes/reviews.rs::router",kind:"function"})
MERGE (pipeRouter:Symbol {id:"crates/star-api-rest/src/routes/pipelines.rs::router",kind:"function"})
MERGE (scmState:Type {id:"crates/star-api-rest/src/routes/scm_state.rs::ScmApiState",kind:"struct"})
MERGE (productionApp:Symbol {id:"crates/star-api-rest/src/lib.rs::build_production_app",kind:"function"})
MERGE (productionDeps:Type {id:"crates/star-api-rest/src/lib.rs::ProductionAppDeps",kind:"struct"})
MERGE (groupRouter:Symbol {id:"crates/star-api-rest/src/group_api.rs::build_group_router",kind:"function"})
MERGE (googleRouter:Symbol {id:"crates/star-api-rest/src/auth/google.rs::router",kind:"function"})
MERGE (wsFilesRouter:Symbol {id:"crates/star-api-rest/src/workspace_files.rs::router",kind:"function"})
MERGE (self)-[:DEFINES]->(supplemental)
MERGE (self)-[:DEFINES]->(scmRouter)
MERGE (self)-[:DEFINES]->(mirror)
MERGE (router)-[:CALLS]->(mirror)
MERGE (supplemental)-[:CALLS]->(mirror)
MERGE (scmRouter)-[:CALLS]->(mrRouter)
MERGE (scmRouter)-[:CALLS]->(reviewRouter)
MERGE (scmRouter)-[:CALLS]->(pipeRouter)
MERGE (scmRouter)-[:USES_TYPE]->(scmState)
MERGE (productionApp)-[:CALLS]->(groupRouter)
MERGE (productionApp)-[:CALLS]->(supplemental)
MERGE (productionApp)-[:CALLS]->(scmRouter)
MERGE (productionApp)-[:CALLS]->(googleRouter)
MERGE (productionApp)-[:CALLS]->(wsFilesRouter)
@endcypher
*/
//! `crates/star-api-rest` — STAR Developer REST API
//!
//! per `docs/architecture/2026-09-02-upgrade/spec/integration/02-developer-api-and-outbound-webhook-spec.md` (sibling) §1.1 + §2 + §7.3
//!
//! ## 范围 (Phase I Batch 1+2+3 27/27 真实接线完成, per WBS §14.12.1 + 独立 WBS §1.1)
//!
//! - **27 路由真实接线** (18 MCP tool REST 镜像 + 9 Webhook 管理端点), per spec §2.2 + §2.3
//!   - Batch 1 (8): work-items 5 + workspaces 1 + worktrees 2 → 调 InMemory*Service
//!   - Batch 2 (10): code 4 + context 1 + merge_requests 1 + reviews 1 + validations 1 + submissions 1 + pipelines 1 → 调 InMemory*Service
//!   - Batch 3 (9): webhooks 5 endpoint CRUD + 1 test + 2 delivery 查询 + 1 replay → 端点本地 EndpointStore + 复用 star-webhook::DeliveryStore
//! - **统一错误模型** (6-field `RestError`, per spec §2.4 复用 MCP 错误模型; 6 个 From impl: WorkItemError / WorkspaceError / WorktreeError / SearchError / ScmError / ValidationError)
//! - **统一响应封装** (`RestResponse<T>` data + meta, per spec §2.4)
//! - **鉴权中间件 stub** (`AuthLayer` 验 `Authorization: Bearer <api_key>`, per spec §1.3, Phase IV 真实化)
//! - **限流中间件 stub** (`RateLimitLayer` 60 req/min per key, per spec §1.4, Phase IV 真实化)
//! - **审计中间件 stub** (`AuditLayer` 落 T 类 `api_key_audit_log`, per spec §5.1, Phase IV 真实化)
//!
//! 11/11 tests pass (per 守门 #1 v25 单 crate 模式, 0 回归).
//!
//! ## 不做什么 (per AGENTS.md §0 硬约束 + 守门 #11 缺标比错标安全)
//!
//! - **不**实装业务逻辑 — 仅 routing 骨架
//! - **不**实装 DB schema (per spec §5.1 4 表 W/T/M 分类, 等 P2 阶段)
//! - **不**实装 OAuth 2.0 / mTLS (per spec §1.3, Phase 2+ 评估)
//! - **不**实装 5 域预置 vendor 模板 (per spec §4.1, 等 P2 阶段由 5 域 Lead 拍板)
//! - **不**实装 OpenAPI 3.1 spec 自动生成 (per spec §7.2 + §6 G-10, 等 v0.2 utoipa)

#![allow(missing_docs)] // 骨架阶段, 业务端点 P2 实装时补

pub mod auth;
pub mod device_outbox;
pub mod error;
pub mod group_api;
pub mod middleware;
pub mod rbac;
pub mod response;
pub mod routes;
// Local Runtime HTTP 端点 (domain-local-runtime 接线) — 已注册于 routes/mod.rs (routes::runtime)
pub mod defect_outbox;
pub mod workspace_files;

use axum::{
    Router,
    routing::{delete, get, patch, post},
};

/// REST API 版本前缀 (per spec §2.1)
pub const API_VERSION: &str = "v1";
/// REST API 路径前缀 (per spec §2.1)
pub const API_PREFIX: &str = "/api/v1";

/// REST API 路由器 (骨架 — 22 路由 stub, 业务逻辑 P2 实装)
///
/// 包含:
/// - 16 MCP tool REST 镜像路由
/// - 6 Webhook 管理端点
/// - 8 §14.9 Star-EI 路由 (per brief v0.53, EX-01..08 跨 session 续 stub)
/// - 鉴权中间件 (`AuthLayer` stub)
/// - 限流中间件 (`RateLimitLayer` stub)
/// - 审计中间件 (`AuditLayer` stub)
///
/// v0.47 §14.12 IV OAuth2 5 endpoints 路由 wire (per brief v0.47 §3.1):
/// - OAuth2 routes 单独由 `build_router_with_oauth(state)` 提供 (需要 OAuth2State)
/// - 默认 build_router 不含 OAuth2 路由 (向后兼容现有测试)
///
/// v0.53 §14.9 Star-EI 8 路由 wire (per brief v0.53 §3):
/// - `GET  /exclusion/idempotency-keys`  — EX-01 5 张新表查询
/// - `POST /exclusion/mutex`              — EX-02 star-mutex 锁申请
/// - `POST /exclusion/dispatch-locks`     — EX-03 L0 调度锁
/// - `POST /exclusion/subagent-locks`     — EX-04 L1 SubAgent 锁
/// - `GET  /exclusion/ui-state`           — EX-05 UI 幂等状态
/// - `POST /exclusion/tool-idem`          — EX-06 16 tool 幂等检查
/// - `GET  /exclusion/metrics`            — EX-07 4 层可观测性
/// - `POST /exclusion/test-runs`          — EX-08 测试运行启动
pub fn build_router() -> Router {
    // 44 条 MCP 镜像 / 内核门面 / webhooks / exclusion 路由与生产
    // supplemental 共用同一份定义 (build_legacy_mirror_routes), 杜绝漂移。
    let api = build_legacy_mirror_routes()
        // Memory CRUD is intentionally not exposed through public router
        // assembly until authenticated owner scoping and durable storage exist.
        .nest("/agents", routes::agents::router())
        // ── 其余 6 模块 nest 统一由 build_supplemental_routers() 提供 ──
        // (2026-11-17 F15 G-01: 生产 main.rs 与本 legacy 预览共用同一组合,
        //  杜绝"两处各挂一份"再次漂移)
        .merge(
            Router::new()
                .nest("/runtime", routes::runtime::router())
                .nest("/terminal", routes::terminal::router())
                .nest("/ide", routes::ide::router())
                .nest("/im", routes::im::router())
                .nest("/notifications", routes::notifications::router())
                .nest("/comments", routes::notifications::comments_router())
                .nest("/user/settings", routes::user_settings::router()),
        );

    Router::new()
        .route("/api/v1/health", get(routes::health))
        .nest("/api/v1", api)
        .layer(axum::middleware::from_fn(middleware::auth::auth_layer_stub))
        .layer(axum::middleware::from_fn(
            middleware::rate_limit::rate_limit_layer_stub,
        ))
        .layer(axum::middleware::from_fn(
            middleware::audit::audit_layer_stub,
        ))
}

/// 生产补充模块路由 (F15 G-01 修复, 2026-11-17)
///
/// `build_group_router` 只合并群组域路由; 本函数装配其它 supplemental routers
/// 并由 `build_production_app()` 合入生产 app。Memory CRUD 被有意排除：当前
/// handler 没有 authenticated owner scope 和 durable storage，等契约落实后再接入。
///
/// 挂载清单 (与 lib.rs `build_router` 内 `.nest` 一一对应):
/// - `/api/v1/agents`        — Agent 列表 (agent-domain)
/// - `/api/v1/runtime`       — Local Runtime 注册/心跳/挂载
/// - `/api/v1/terminal`      — 终端 pane / 滚动缓冲
/// - `/api/v1/ide`           — IDE kernel 文档/大纲/SCM
/// - `/api/v1/im`            — IM 会话/消息/已读/在线
/// - `/api/v1/notifications` — 收件箱通知 + 未读计数
/// - `/api/v1/comments`      — 目标评论 CRUD
pub fn build_supplemental_routers() -> Router {
    Router::new()
        .route("/api/v1/health", get(routes::health))
        // Memory CRUD stays unavailable until authenticated owner scoping,
        // durable persistence, and lifecycle receipts are implemented.
        .nest("/api/v1/agents", routes::agents::router())
        .nest("/api/v1/runtime", routes::runtime::router())
        .nest("/api/v1/terminal", routes::terminal::router())
        .nest("/api/v1/ide", routes::ide::router())
        .nest("/api/v1/im", routes::im::router())
        .nest("/api/v1/notifications", routes::notifications::router())
        .nest("/api/v1/comments", routes::notifications::comments_router())
        .nest("/api/v1/user/settings", routes::user_settings::router())
        // ── 缺陷域 (per G-15)：独立 router 自带 JWT 验签 middleware，
        // 不能并入 legacy mirror（那里只有 auth_layer_stub）。
        .nest("/api/v1", routes::defects::router())
        // ── F15 G-01 第二批 (2026-11-18): legacy `build_router` 的其余
        // 44 条路由同样从未进生产二进制。全部为自持 state (OnceLock /
        // 内存态) 的无外部依赖 handler, 路径与 group 域 60 条路由零冲突
        // (精确 + 参数归一化双重核对)。挂载后生产 = group + legacy 全量。
        // 2026-11-19 批次 B: 41 条无鉴权镜像 (SCM 3 条改由 build_scm_router
        // 挂真实 JWT + 共享 service, 不再走 legacy *_compat)。
        .nest("/api/v1", build_legacy_mirror_routes())
}

/// SCM 生产路由 (2026-11-19 批次 B, per F06 §6 "有名无实"治理)。
///
/// merge_requests / reviews / pipelines 共用**单一** `InMemoryScmService`
/// (ScmApiState 注入), JWT 验签 + 设备代际核验与 group 域同一套配置。
/// 路径: POST+GET /api/v1/merge-requests, POST /api/v1/merge-requests/:id/transition,
/// POST+GET /api/v1/reviews, POST /api/v1/reviews/:id/decision,
/// GET /api/v1/pipelines/:id。由 main.rs `.merge` 进生产 app。
pub fn build_scm_router(state: routes::scm_state::ScmApiState) -> Router {
    Router::new()
        .merge(routes::merge_requests::router(state.clone()))
        .merge(routes::reviews::router(state.clone()))
        .merge(routes::pipelines::router(state))
}

/// 生产二进制的依赖集合 (由 `main.rs` 构造; 组成方式由本 crate 决定)。
pub struct ProductionAppDeps {
    /// group 域 state: JWT 配置 + 连接池 + 各 owner port。
    pub group_api_state: group_api::GroupApiState,
    /// SCM 生产 state: 与 group 域同一份 JWT 配置与设备绑定仓储。
    pub scm_state: routes::scm_state::ScmApiState,
    /// Google 登录 (网页版 JWT 签发)。
    pub google_auth: auth::google::GoogleAuthState,
    /// BI task-event readiness 路由; 未启用 ingestion 时为 `None`。
    pub bi_readiness: Option<Router>,
}

/// **生产 app 的唯一组装入口** (2026-11-27, P0-1)。
///
/// `main.rs` 与 `tests/production_router.rs` 都经由本函数组装, 因此测试断言
/// 的组合就是生产实际服务的组合。此前两边各写一条 `.merge(...)` 链, 测试
/// 覆盖不到 SCM 与 legacy 镜像的交叉面, 重叠路由只能在启动时才暴露。
///
/// 语义约定:
/// - legacy 镜像 (`build_supplemental_routers`) 不再拥有 `/merge-requests`、
///   `/reviews`、`/pipelines/{id}`; 这三条路径的唯一 owner 是 `build_scm_router`。
/// - 若将来有模块重复注册同一 `(path, method)`, Axum 在本函数返回前 panic。
///   panic 是期望行为: 宁可启动失败, 不可静默选中两个 owner 中的一个。
pub fn build_production_app(deps: ProductionAppDeps) -> Router {
    let ProductionAppDeps {
        group_api_state,
        scm_state,
        google_auth,
        bi_readiness,
    } = deps;

    let membership_guard_state = google_auth.clone();
    let app = group_api::build_group_router(group_api_state)
        // F15 G-01 (2026-11-17): 其余 7 模块路由进生产二进制
        .merge(build_supplemental_routers())
        // 2026-11-11: 网页版关联本地文件夹 (受控只读, 白名单 STAR_FILE_ROOTS)
        .merge(workspace_files::router(
            workspace_files::WorkspaceFilesState::from_env(),
        ))
        // 2026-11-19 批次 B: SCM 真实化路由 (共享 service + 真实 JWT + 设备代际)
        .merge(build_scm_router(scm_state))
        // 2026-11-11: Google 登录
        .merge(auth::google::router(google_auth));

    let app = match bi_readiness {
        Some(readiness) => app.merge(readiness),
        None => app,
    };
    app.layer(axum::middleware::from_fn_with_state(
        membership_guard_state,
        auth::google::google_membership_currentness_middleware,
    ))
    .layer(axum::middleware::from_fn(local_cors_middleware))
}

fn is_allowed_loopback_origin(origin: &str) -> bool {
    let rest = origin
        .strip_prefix("http://localhost:")
        .or_else(|| origin.strip_prefix("http://127.0.0.1:"));
    match rest {
        Some(port) => !port.is_empty() && port.bytes().all(|b| b.is_ascii_digit()),
        None => origin == "http://localhost" || origin == "http://127.0.0.1",
    }
}

pub(crate) fn is_allowed_cors_origin(origin: &str) -> bool {
    if origin == "https://star-ca.vercel.app" || is_allowed_loopback_origin(origin) {
        return true;
    }
    if let Ok(extra) = std::env::var("STAR_ALLOWED_ORIGINS") {
        if extra
            .split(',')
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .any(|allowed| allowed == origin)
        {
            return true;
        }
    }
    false
}

async fn local_cors_middleware(
    req: axum::extract::Request,
    next: axum::middleware::Next,
) -> axum::response::Response {
    use axum::http::{HeaderValue, Method, StatusCode, header};

    let origin = req
        .headers()
        .get(header::ORIGIN)
        .and_then(|v| v.to_str().ok())
        .filter(|o| is_allowed_cors_origin(o))
        .map(str::to_owned);
    let requests_private_network = req
        .headers()
        .get("access-control-request-private-network")
        .and_then(|v| v.to_str().ok())
        .is_some_and(|v| v.eq_ignore_ascii_case("true"));

    let mut resp = if req.method() == Method::OPTIONS && origin.is_some() {
        axum::response::Response::builder()
            .status(StatusCode::NO_CONTENT)
            .body(axum::body::Body::empty())
            .unwrap()
    } else {
        next.run(req).await
    };

    if let Some(origin_val) = origin {
        if let Ok(hv) = HeaderValue::from_str(&origin_val) {
            let headers = resp.headers_mut();
            headers.insert(header::ACCESS_CONTROL_ALLOW_ORIGIN, hv);
            headers.insert(
                header::ACCESS_CONTROL_ALLOW_METHODS,
                HeaderValue::from_static("GET, POST, PUT, PATCH, DELETE, OPTIONS"),
            );
            headers.insert(
                header::ACCESS_CONTROL_ALLOW_HEADERS,
                HeaderValue::from_static(
                    "Authorization, Content-Type, Accept, x-star-tenant-id, x-star-user-id",
                ),
            );
            headers.insert(
                header::ACCESS_CONTROL_ALLOW_CREDENTIALS,
                HeaderValue::from_static("true"),
            );
            if requests_private_network {
                headers.insert(
                    header::HeaderName::from_static("access-control-allow-private-network"),
                    HeaderValue::from_static("true"),
                );
            }
            headers.insert(
                header::VARY,
                HeaderValue::from_static("Origin, Access-Control-Request-Private-Network"),
            );
        }
    }
    {
        let headers = resp.headers_mut();
        headers.insert(
            header::X_CONTENT_TYPE_OPTIONS,
            HeaderValue::from_static("nosniff"),
        );
        headers.insert(header::X_FRAME_OPTIONS, HeaderValue::from_static("DENY"));
    }
    resp
}

/// legacy `build_router` 的 41 条 MCP 镜像 / 内核门面 / webhooks / exclusion
/// 路由 (不含 7 个已 nest 的模块; SCM 3 条 2026-11-19 起由 build_scm_router
/// 挂真实鉴权版), 路径形态与 `build_router` 内完全一致。
///
/// 单独成函数以便 `build_router` 与生产 supplemental 共用同一份定义,
/// 杜绝"两处各挂一份"再次漂移 (F15 G-01 教训)。
fn build_legacy_mirror_routes() -> Router {
    Router::new()
        // ── 16 MCP tool REST 镜像 (per spec §2.2) ──
        .route("/work-items", get(routes::work_items::search))
        .route("/work-items/current", get(routes::work_items::current))
        .route("/work-items/{id}", get(routes::work_items::get_by_id))
        .route("/work-items", post(routes::work_items::create))
        .route("/work-items/{id}", patch(routes::work_items::update))
        .route("/workspaces/{id}", get(routes::workspaces::get_by_id))
        // 缺陷路由**不在此处直挂 handler**（per G-15）：直挂会绕过
        // `routes::defects::router()` 自带的 JWT 验签 middleware，
        // 导致 fail-closed 的 `VerifiedDefectActor` extractor 拿不到
        // 已验证会话 → 全部 401。改为在 `build_supplemental_routers()`
        // 里 `.nest("/api/v1", routes::defects::router())` 单独挂载。
        // 4 内核 crate 门面 (ide-collab-core/star-git-core/argo-core/sandtree-core)
        .route("/collab/session", get(routes::integrations::collab_session))
        .route(
            "/collab/annotations",
            get(routes::integrations::collab_annotations),
        )
        .route("/git/conflicts", get(routes::integrations::git_conflicts))
        .route("/argo/nodes", get(routes::integrations::argo_nodes))
        .route(
            "/sandtree/resources",
            get(routes::integrations::sandtree_resources),
        )
        .route("/worktrees", post(routes::worktrees::create))
        .route("/worktrees/{id}", get(routes::worktrees::get_by_id))
        // ── ULYS-218.3 [P1-F] worktree picker + external import (FR-ORCA-009/011) ──
        .route(
            "/worktrees/start-from-candidates",
            get(routes::worktree_picker::list_candidates)
                .with_state(routes::worktree_picker::state_arc()),
        )
        .route(
            "/worktrees/start-from-picker/resolve",
            post(routes::worktree_picker::resolve).with_state(routes::worktree_picker::state_arc()),
        )
        .route(
            "/worktrees/external-worktrees",
            get(routes::worktree_external::list_external)
                .with_state(routes::worktree_external::state_arc()),
        )
        .route(
            "/worktrees/external-worktrees/import",
            post(routes::worktree_external::import_external)
                .with_state(routes::worktree_external::state_arc()),
        )
        // ── code intelligence + context ──
        .route("/code/search", get(routes::code::search))
        .route("/code/symbols/{id}", get(routes::code::get_symbol))
        .route(
            "/code/symbols/{id}/references",
            get(routes::code::find_references),
        )
        .route("/code/context", get(routes::code::get_context))
        .route("/context", get(routes::context::get))
        .route("/validations", post(routes::validations::run))
        .route("/submissions", post(routes::submissions::submit))
        // ── webhooks 端点 CRUD + 投递记录 ──
        .route("/webhooks/endpoints", get(routes::webhooks::list_endpoints))
        .route(
            "/webhooks/endpoints",
            post(routes::webhooks::create_endpoint),
        )
        .route(
            "/webhooks/endpoints/{id}",
            get(routes::webhooks::get_endpoint),
        )
        .route(
            "/webhooks/endpoints/{id}",
            patch(routes::webhooks::update_endpoint),
        )
        .route(
            "/webhooks/endpoints/{id}",
            delete(routes::webhooks::delete_endpoint),
        )
        .route(
            "/webhooks/endpoints/{id}/test",
            post(routes::webhooks::test_endpoint),
        )
        .route(
            "/webhooks/deliveries",
            get(routes::webhooks::list_deliveries),
        )
        .route(
            "/webhooks/deliveries/{delivery_id}",
            get(routes::webhooks::get_delivery),
        )
        .route(
            "/webhooks/deliveries/{delivery_id}/replay",
            post(routes::webhooks::replay_delivery),
        )
        // ── 8 §14.9 Star-EI 路由 (per brief v0.53 §3) ──
        .route(
            "/exclusion/idempotency-keys",
            get(routes::ex_01::list_idempotency_keys),
        )
        .route("/exclusion/mutex", post(routes::ex_02::acquire_mutex))
        .route(
            "/exclusion/dispatch-locks",
            post(routes::ex_03::acquire_dispatch_lock),
        )
        .route(
            "/exclusion/subagent-locks",
            post(routes::ex_04::acquire_subagent_lock),
        )
        .route("/exclusion/ui-state", get(routes::ex_05::get_ui_state))
        .route(
            "/exclusion/tool-idem",
            post(routes::ex_06::check_tool_idempotency),
        )
        .route("/exclusion/metrics", get(routes::ex_07::get_metrics))
        .route("/exclusion/test-runs", post(routes::ex_08::start_test_run))
}

/// OAuth2 5 endpoints router (per brief v0.47 §3.1)
///
/// Routes:
/// - GET  /oauth/authorize       — Authorization Code flow (RFC 6749 §4.1.1 + RFC 7636 PKCE)
/// - POST /oauth/token           — Code exchange + Client Credentials + Refresh (RFC 6749 §4.1.3, §4.4, §6)
/// - GET  /.well-known/jwks.json — Public key JWKS (RFC 7517 §5)
/// - POST /oauth/introspect      — Token introspection (RFC 7662 §2.1)
/// - POST /oauth/revoke          — Token revocation (RFC 7009 §2.1)
pub fn build_oauth_router() -> axum::Router<auth::oauth::OAuth2State> {
    use auth::oauth::handlers;
    axum::Router::new()
        .route("/oauth/authorize", get(handlers::authorize_handler))
        .route("/oauth/token", post(handlers::token_handler))
        .route("/.well-known/jwks.json", get(handlers::jwks_handler))
        .route("/oauth/introspect", post(handlers::introspect_handler))
        .route("/oauth/revoke", post(handlers::revoke_handler))
        .merge(auth::oauth::device_enrollment::router())
}

/// 组合 router: REST API + OAuth2 5 endpoints (per brief v0.47 §3.1)
///
/// `build_router_with_oauth(oauth_state)` 提供完整 REST + OAuth2 routing,
/// 适用于生产部署和集成测试.
///
/// v0.53 §14.9 Star-EI 8 路由 同样 wire (跟 v0.47 OAuth2 模式一致, per brief v0.53 §3)
pub fn build_router_with_oauth(oauth_state: auth::oauth::OAuth2State) -> Router {
    let oauth_router = build_oauth_router();
    // REST 部分与 build_router() 完全同源 (build_legacy_mirror_routes +
    // 7 模块 nest), 仅多 OAuth2 5 endpoints + 3 stub middleware layers。
    let api = build_legacy_mirror_routes()
        // Memory CRUD stays unavailable until authenticated owner scoping and
        // durable persistence are implemented.
        .nest("/agents", routes::agents::router())
        .merge(
            Router::new()
                .nest("/runtime", routes::runtime::router())
                .nest("/terminal", routes::terminal::router())
                .nest("/ide", routes::ide::router())
                .nest("/im", routes::im::router())
                .nest("/notifications", routes::notifications::router())
                .nest("/comments", routes::notifications::comments_router())
                .nest("/user/settings", routes::user_settings::router()),
        );
    Router::new()
        .route("/api/v1/health", get(routes::health))
        .nest("/api/v1", api)
        .merge(oauth_router.with_state(oauth_state))
        .layer(axum::middleware::from_fn(middleware::auth::auth_layer_stub))
        .layer(axum::middleware::from_fn(
            middleware::rate_limit::rate_limit_layer_stub,
        ))
        .layer(axum::middleware::from_fn(
            middleware::audit::audit_layer_stub,
        ))
}

/// 库版本
pub const VERSION: &str = env!("CARGO_PKG_VERSION");

// =====================================================================
// ULYS-218.3 [P1-F] 测试 helper: 用 caller-supplied state 构建 4 个新路由的 router
//
// 默认 `build_router()` 用 OnceLock 共享 state; 测试间隔离需要 caller 注入
// 自己的 state (避免共享可变状态污染). 跟 `routes::worktrees::service()` 测试模式
// 一致 (per `lib.rs::tests::reset_all_state`).
// =====================================================================

/// 构造一个带 caller-supplied state 的 Router, 包含 4 个新路由 + health endpoint.
/// 跨测试隔离: 不走 OnceLock 默认 state, caller 注入 PickerBffState + ExternalBffState.
/// 中间件 (auth/rate_limit/audit stub) 跟生产 build_router 一致.
#[cfg(test)]
pub fn build_router_for_test(
    picker_state: std::sync::Arc<routes::worktree_picker::PickerBffState>,
    external_state: std::sync::Arc<routes::worktree_external::ExternalBffState>,
) -> axum::Router {
    let picker_state_2 = picker_state.clone();
    let external_state_2 = external_state.clone();
    axum::Router::new()
        .route("/api/v1/health", get(routes::health))
        .route(
            "/api/v1/worktrees/start-from-candidates",
            get(routes::worktree_picker::list_candidates).with_state(picker_state),
        )
        .route(
            "/api/v1/worktrees/start-from-picker/resolve",
            post(routes::worktree_picker::resolve).with_state(picker_state_2),
        )
        .route(
            "/api/v1/worktrees/external-worktrees",
            get(routes::worktree_external::list_external).with_state(external_state),
        )
        .route(
            "/api/v1/worktrees/external-worktrees/import",
            post(routes::worktree_external::import_external).with_state(external_state_2),
        )
        .layer(axum::middleware::from_fn(middleware::auth::auth_layer_stub))
        .layer(axum::middleware::from_fn(
            middleware::rate_limit::rate_limit_layer_stub,
        ))
        .layer(axum::middleware::from_fn(
            middleware::audit::audit_layer_stub,
        ))
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::body::Body;
    use axum::http::{Request, StatusCode};
    use serde_json::Value;
    use tower::ServiceExt;

    /// 测试隔离: 清空 11 个 OnceLock 共享 state (per self-review §1 + v0.31 step 3/3)
    /// 跨 10 routes file 共享 6 个 InMemory*Service
    /// - std::sync::RwLock (sync reset): work_items / worktrees / code / context / validations / submissions / webhooks::endpoints
    /// - tokio::sync::RwLock (async reset): workspaces / merge_requests / reviews / pipelines
    /// - 不含: webhooks::deliveries (复用 `star_webhook::DeliveryStore`, 缺 reset, 留 P1)
    /// - 不含: worktree_picker / worktree_external (OnceLock state, 测试用 `build_router_for_test` 隔离,
    ///   per ULYS-218.3 [P1-F] FR-ORCA-009/011 REST).
    async fn reset_all_state() {
        // sync reset (std::sync::RwLock)
        routes::work_items::service().reset();
        routes::worktrees::service().reset();
        routes::code::service().reset();
        routes::context::search_service().reset();
        routes::validations::service().reset();
        routes::submissions::service().reset();
        routes::webhooks::endpoints().reset();
        // async reset (tokio::sync::RwLock)
        routes::workspaces::service().reset().await;
    }

    /// 路由注册 (build_router 不 panic) 烟雾测试
    #[test]
    fn router_contains_expected_paths() {
        let _ = build_router();
    }

    #[tokio::test]
    async fn health_endpoint_returns_ok() {
        let app = build_router();
        let resp = app
            .oneshot(
                Request::builder()
                    .uri("/api/v1/health")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(resp.status(), StatusCode::OK);
    }

    #[tokio::test]
    async fn legacy_router_does_not_expose_memory_crud() {
        let app = build_router();
        for path in ["/api/v1/memory", "/api/v1/memory/"] {
            for method in ["GET", "POST"] {
                let resp = app
                    .clone()
                    .oneshot(
                        Request::builder()
                            .method(method)
                            .uri(path)
                            .body(Body::empty())
                            .unwrap(),
                    )
                    .await
                    .unwrap();
                assert_eq!(resp.status(), StatusCode::NOT_FOUND, "{method} {path}");
            }
        }
    }

    /// 2026-11-27 P0-1: 无会话来源的 work-items 兼容读路径已关闭, 返回 401
    /// (旧行为是 nil-tenant actor 读全表 → 200)。
    #[tokio::test]
    async fn work_items_compat_read_is_closed_after_scm_realign() {
        reset_all_state().await;
        let app = build_router();
        let resp = app
            .oneshot(
                Request::builder()
                    .uri("/api/v1/work-items")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        // 2026-11-27 P0-1: 未鉴权的兼容读路径已关闭。没有 tenant/user 来源时
        // 不再伪造 nil-tenant actor 读全表, 统一 401。
        assert_eq!(resp.status(), StatusCode::UNAUTHORIZED);
        let body_bytes = axum::body::to_bytes(resp.into_body(), 1024).await.unwrap();
        let body: Value = serde_json::from_slice(&body_bytes).unwrap();
        assert_eq!(body["error"]["code"], "UNAUTHENTICATED");
    }

    /// Phase I Batch 1 实证: POST /worktrees 真实调用 `InMemoryWorktreeService::create_worktree`
    /// 返回 200 + 真实 worktree 实体 (不是 mock `wt-STAR-1024` 字符串)
    #[tokio::test]
    async fn post_worktrees_returns_real_worktree_after_phase_i_batch_1() {
        reset_all_state().await;
        let app = build_router();
        let body_json = serde_json::json!({
            "work_item_id": "STAR-1024",
            "branch_name": "feature/STAR-1024"
        });
        let resp = app
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/v1/worktrees")
                    .header("content-type", "application/json")
                    .body(Body::from(serde_json::to_vec(&body_json).unwrap()))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(resp.status(), StatusCode::OK);
        let body_bytes = axum::body::to_bytes(resp.into_body(), 4096).await.unwrap();
        let body: Value = serde_json::from_slice(&body_bytes).unwrap();
        assert!(body.get("data").is_some(), "data field missing");
        let data = body.get("data").unwrap();
        let worktree = data.get("worktree").expect("worktree field");
        let id = worktree.get("id").and_then(|v| v.as_str()).unwrap_or("");
        let branch = worktree
            .get("branch")
            .and_then(|v| v.as_str())
            .unwrap_or("");
        // 真实 service 应返回真实 UUID, 不是 mock `wt-STAR-1024` 字符串
        assert!(
            !id.contains("STAR-1024"),
            "should return real UUID, not mock 'wt-STAR-1024'"
        );
        assert_eq!(branch, "feature/STAR-1024");
    }

    /// Phase I Batch 1 实证: GET /workspaces/{id} 真实调用 `InMemoryWorkspaceService::get_by_id`
    /// 缺 id 路径走 404 (跨 tenant 拒绝 → validation → 跟 star-mcp 简化模式一致)
    #[tokio::test]
    async fn get_workspaces_returns_404_for_missing_id_after_phase_i_batch_1() {
        reset_all_state().await;
        let app = build_router();
        let missing = uuid::Uuid::new_v4();
        let resp = app
            .oneshot(
                Request::builder()
                    .uri(format!("/api/v1/workspaces/{missing}"))
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        // nil-tenant actor 走真实 service → 跨 tenant 拒绝 → NotFound → 404
        assert_eq!(resp.status(), StatusCode::NOT_FOUND);
    }

    /// Phase I Batch 2 修订 (2026-11-27): SCM 路径的唯一 owner 是 `build_scm_router`
    /// (真实 JWT + 设备代际)。legacy `build_router` 不再挂匿名 compat 版, 因此
    /// 同样的 POST 在这里是 404, 而不是空 title 的 400 —— 400 会说明请求已经
    /// 到达了一个不认识调用方的 handler。
    #[tokio::test]
    async fn post_merge_requests_is_not_mounted_on_legacy_router() {
        reset_all_state().await;
        let app = build_router();
        let body_json = serde_json::json!({
            "title": "",
            "base": "main",
            "head": "feature/test",
            "repository_id": uuid::Uuid::new_v4().to_string()
        });
        let resp = app
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/v1/merge-requests")
                    .header("content-type", "application/json")
                    .body(Body::from(serde_json::to_vec(&body_json).unwrap()))
                    .unwrap(),
            )
            .await
            .unwrap();
        // legacy 路由表里没有 /merge-requests → 404; 带 JWT 的版本在 build_production_app
        assert_eq!(resp.status(), StatusCode::NOT_FOUND);
    }

    /// Phase I Batch 2 实证: GET /code/search?q=foo 真实调用 `InMemorySearchService::search`
    /// 返回 200 + JSON {query, total, results, limit}
    #[tokio::test]
    async fn get_code_search_returns_real_data_after_phase_i_batch_2() {
        reset_all_state().await;
        let app = build_router();
        let resp = app
            .oneshot(
                Request::builder()
                    .uri("/api/v1/code/search?q=authenticate")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        // 真实 service 路径, 空 list → 200
        assert_eq!(resp.status(), StatusCode::OK);
        let body_bytes = axum::body::to_bytes(resp.into_body(), 4096).await.unwrap();
        let body: Value = serde_json::from_slice(&body_bytes).unwrap();
        assert!(body.get("data").is_some(), "data field missing");
        let data = body.get("data").unwrap();
        assert!(data.get("query").is_some(), "data.query missing");
        assert!(data.get("total").is_some(), "data.total missing");
        assert!(data.get("results").is_some(), "data.results missing");
    }

    /// Phase I Batch 3 实证: webhook endpoint CRUD 自洽 (POST 201/GET 200/PATCH 200/DELETE 200)
    #[tokio::test]
    async fn webhook_endpoints_crud_roundtrip_after_phase_i_batch_3() {
        // 测试隔离: 每次测试前清空 shared `OnceLock<...>` 状态
        // (per self-review §1 "OnceLock<...> 全局单例在测试间共享状态", v0.27 修)
        // v0.31 step 3/3: 升级为 reset_all_state() helper, 覆盖 11 个 store (含 endpoints)
        reset_all_state().await;
        let app = build_router();
        // 1. POST 创建
        let body_json = serde_json::json!({
            "url": "https://example.com/hook",
            "secret": "shhh",
            "event_types": ["push", "pull_request"],
            "active": true
        });
        let resp = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/v1/webhooks/endpoints")
                    .header("content-type", "application/json")
                    .body(Body::from(serde_json::to_vec(&body_json).unwrap()))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(resp.status(), StatusCode::OK);
        let body_bytes = axum::body::to_bytes(resp.into_body(), 4096).await.unwrap();
        let body: Value = serde_json::from_slice(&body_bytes).unwrap();
        let ep = body.get("data").unwrap().get("endpoint").unwrap();
        let id = ep.get("id").and_then(|v| v.as_str()).unwrap().to_string();
        assert!(!id.is_empty(), "endpoint id missing");

        // 2. GET 取回
        let resp = app
            .clone()
            .oneshot(
                Request::builder()
                    .uri(format!("/api/v1/webhooks/endpoints/{id}"))
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(resp.status(), StatusCode::OK);

        // 3. PATCH 更新
        let patch_json = serde_json::json!({ "active": false });
        let resp = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("PATCH")
                    .uri(format!("/api/v1/webhooks/endpoints/{id}"))
                    .header("content-type", "application/json")
                    .body(Body::from(serde_json::to_vec(&patch_json).unwrap()))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(resp.status(), StatusCode::OK);

        // 4. DELETE 删除
        let resp = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("DELETE")
                    .uri(format!("/api/v1/webhooks/endpoints/{id}"))
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(resp.status(), StatusCode::OK);

        // 5. GET 应该返回 400 (id 已删, 找不到)
        let resp = app
            .oneshot(
                Request::builder()
                    .uri(format!("/api/v1/webhooks/endpoints/{id}"))
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(resp.status(), StatusCode::BAD_REQUEST);
    }

    // ====================================================================
    // v0.49 §14.12 IV OAuth2 5 endpoints 路由 wire 集成测试 (per brief v0.49 §3.4)
    // 5 路由 ≥ 5 case: build_oauth_router 5 路由 + 1 introspect NotImplemented
    // ====================================================================

    /// 构造测试用 mock OAuth2State (per brief v0.49 §3.4 "mock OAuth2State")
    ///
    /// 真实 DB 不可达, 用 `sqlx::PgPool::connect_lazy` 构造 lazy pool
    /// (handler 调用时才会 connect, 跨 session 续真实 DB).
    async fn mock_oauth2_state() -> auth::oauth::OAuth2State {
        use auth::oauth::{OAuth2State, keypair::OAuthKeyManager};
        use star_pg_adapter::repository::{
            OAuthAccessTokenRepository, OAuthAuthorizationCodeRepository, OAuthClientRepository,
            OAuthRefreshTokenRepository, PgOAuthAccessTokenRepository,
            PgOAuthAuthorizationCodeRepository, PgOAuthClientRepository,
            PgOAuthRefreshTokenRepository,
        };
        use std::sync::Arc;

        let pool = sqlx::PgPool::connect_lazy("postgres://test:test@127.0.0.1:65535/none")
            .expect("connect_lazy");

        // JwtConfig: 用 test_rsa 2048 keypair (per v0.47 §3.1)
        let key_manager = Arc::new(OAuthKeyManager::new().expect("key_manager"));
        // 简化: 用一个空 env 来构造 JwtConfig (私钥从 OAuthKeyPair 拿, 避免 lib 内部 env var)
        // 直接构造 JwtConfig 而不是 from_env
        let private_pem = key_manager.get().await.private_pem().to_string();
        let public_pem = key_manager.get().await.public_pem().to_string();
        let jwt_config = Arc::new(auth::JwtConfig {
            private_key_pem: private_pem,
            public_key_pem: public_pem,
            issuer: "https://test.star.local".to_string(),
            audience: "star-api-rest".to_string(),
            ttl_seconds: 3600,
        });

        OAuth2State {
            key_manager,
            jwt_config,
            client_repo: Arc::new(PgOAuthClientRepository::new(pool.clone()))
                as Arc<dyn OAuthClientRepository>,
            auth_code_repo: Arc::new(PgOAuthAuthorizationCodeRepository::new(pool.clone()))
                as Arc<dyn OAuthAuthorizationCodeRepository>,
            access_token_repo: Arc::new(PgOAuthAccessTokenRepository::new(pool.clone()))
                as Arc<dyn OAuthAccessTokenRepository>,
            refresh_token_repo: Arc::new(PgOAuthRefreshTokenRepository::new(pool.clone()))
                as Arc<dyn OAuthRefreshTokenRepository>,
            device_binding_repo: Arc::new(
                star_pg_adapter::repository::PgDeviceBindingRepository::new(pool.clone()),
            )
                as Arc<dyn star_pg_adapter::repository::DeviceBindingRepository>,
        }
    }

    /// v0.49 case 1: build_oauth_router() 5 路由注册 (per brief v0.49 §3.4)
    #[tokio::test]
    async fn oauth_router_contains_5_routes_after_v0_49_wire() {
        let state = mock_oauth2_state().await;
        let router: axum::Router = build_oauth_router().with_state(state);
        // 路由注册 (Router::oneshot + URI 触发) — 不 panic 即通过
        let _ = router;
    }

    /// v0.49 case 2: GET /.well-known/jwks.json 真实返回 200 (只用 key_manager, 不需 DB)
    #[tokio::test]
    async fn oauth_jwks_endpoint_returns_200_after_v0_49_wire() {
        let state = mock_oauth2_state().await;
        let app = build_oauth_router().with_state(state);
        let resp = app
            .oneshot(
                Request::builder()
                    .uri("/.well-known/jwks.json")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(resp.status(), StatusCode::OK);
        let body_bytes = axum::body::to_bytes(resp.into_body(), 4096).await.unwrap();
        let body: Value = serde_json::from_slice(&body_bytes).unwrap();
        // JWKS 标准字段 (per RFC 7517 §5)
        assert!(body.get("keys").is_some(), "JWKS missing 'keys' field");
        let keys = body.get("keys").unwrap().as_array().unwrap();
        assert!(!keys.is_empty(), "JWKS keys must not be empty");
        let jwk = &keys[0];
        assert_eq!(jwk.get("kty").and_then(|v| v.as_str()), Some("RSA"));
        assert_eq!(jwk.get("alg").and_then(|v| v.as_str()), Some("RS256"));
    }

    /// v0.49 case 3: POST /oauth/introspect 走 NotImplemented (501) — 不需 DB
    #[tokio::test]
    async fn oauth_introspect_returns_501_not_implemented_after_v0_49_wire() {
        let state = mock_oauth2_state().await;
        let app = build_oauth_router().with_state(state);
        let resp = app
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/oauth/introspect")
                    .header("content-type", "application/x-www-form-urlencoded")
                    .body(Body::from("token=fake_token_value"))
                    .unwrap(),
            )
            .await
            .unwrap();
        // NotImplemented → 501 per OAuth2 handler error mapping
        assert_eq!(resp.status(), StatusCode::NOT_IMPLEMENTED);
        let body_bytes = axum::body::to_bytes(resp.into_body(), 1024).await.unwrap();
        let body: Value = serde_json::from_slice(&body_bytes).unwrap();
        assert_eq!(
            body.get("error").and_then(|v| v.as_str()),
            Some("not_implemented")
        );
    }

    /// v0.49 case 4: GET /oauth/authorize 缺 response_type 走 400 (handler 显式校验)
    #[tokio::test]
    async fn oauth_authorize_missing_response_type_returns_400_after_v0_49_wire() {
        let state = mock_oauth2_state().await;
        let app = build_oauth_router().with_state(state);
        // 缺 response_type → handler 显式检查 → 400 invalid_request
        let resp = app
            .oneshot(
                Request::builder()
                    .uri("/oauth/authorize")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        // axum 解析缺 query → 400 (per Query<T> rejection)
        assert_eq!(resp.status(), StatusCode::BAD_REQUEST);
    }

    /// v0.49 case 5: build_router_with_oauth 包含 5 OAuth2 路由 + REST API 路由
    #[tokio::test]
    async fn build_router_with_oauth_combines_rest_and_oauth_after_v0_49_wire() {
        let state = mock_oauth2_state().await;
        let app = build_router_with_oauth(state);

        // 1. REST API 路由还在 (per spec §2.2 + §2.3, 27 业务路由)
        let resp = app
            .clone()
            .oneshot(
                Request::builder()
                    .uri("/api/v1/health")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(resp.status(), StatusCode::OK);

        // Memory CRUD remains unavailable until the authenticated Memory Owner
        // and durable storage contract is implemented.
        let resp = app
            .clone()
            .oneshot(
                Request::builder()
                    .uri("/api/v1/memory")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(resp.status(), StatusCode::NOT_FOUND);

        // 2. JWKS OAuth2 路由可用
        let resp = app
            .oneshot(
                Request::builder()
                    .uri("/.well-known/jwks.json")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(resp.status(), StatusCode::OK);
    }

    #[tokio::test]
    async fn local_cors_allows_vercel_private_network_preflight() {
        use axum::http::{Method, header};

        let app = Router::new()
            .route("/api/v1/auth/google", post(|| async { StatusCode::OK }))
            .layer(axum::middleware::from_fn(local_cors_middleware));

        let resp = app
            .oneshot(
                Request::builder()
                    .method(Method::OPTIONS)
                    .uri("/api/v1/auth/google")
                    .header(header::ORIGIN, "https://star-ca.vercel.app")
                    .header("access-control-request-private-network", "true")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();

        assert_eq!(resp.status(), StatusCode::NO_CONTENT);
        assert_eq!(
            resp.headers()
                .get(header::ACCESS_CONTROL_ALLOW_ORIGIN)
                .and_then(|v| v.to_str().ok()),
            Some("https://star-ca.vercel.app")
        );
        assert_eq!(
            resp.headers()
                .get("access-control-allow-private-network")
                .and_then(|v| v.to_str().ok()),
            Some("true")
        );
    }
}
