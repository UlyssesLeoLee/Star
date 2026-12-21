/*
@cypher schema=1 source_sha256=1b72bf47beadf61be9e79162b5885e47c414cd4b9b79578baffd59343ffb8415
MERGE (self:File {path:"crates/star-api-rest/src/routes/runtime.rs"})
MERGE (svc:Type {id:"crates/domain-local-runtime/src/lib.rs::InMemoryRuntimeService",kind:"struct"})
MERGE (runtime:Type {id:"crates/domain-local-runtime/src/lib.rs::LocalRuntime",kind:"struct"})
MERGE (hb:Type {id:"crates/domain-local-runtime/src/lib.rs::RuntimeHeartbeat",kind:"struct"})
MERGE (mount:Type {id:"crates/domain-local-runtime/src/lib.rs::WorktreeMount",kind:"struct"})
MERGE (cmdport:Symbol {id:"crates/domain-local-runtime/src/lib.rs::RuntimeCommandPort",kind:"trait"})
MERGE (qport:Symbol {id:"crates/domain-local-runtime/src/lib.rs::RuntimeQueryPort",kind:"trait"})
MERGE (self)-[:USES]->(svc)
MERGE (self)-[:USES]->(runtime)
MERGE (self)-[:USES]->(hb)
MERGE (self)-[:USES]->(mount)
MERGE (self)-[:USES]->(cmdport)
MERGE (self)-[:USES]->(qport)
@endcypher
*/
// SPDX-License-Identifier: MIT OR Apache-2.0
// =====================================================================
// runtime.rs — Local Runtime 端点 (domain-local-runtime 内存态门面, 2026-11-16 新增)
//
//   POST /api/v1/runtime/register               — 注册 Local Runtime, 返回 runtime_id
//   POST /api/v1/runtime/{runtime_id}/heartbeat — 心跳, 返回 accepted
//   POST /api/v1/runtime/{runtime_id}/mount     — 挂载 Worktree, 返回 mounted
//   GET  /api/v1/runtime?user_id=               — 列出运行时 (user_id 可选)
//   GET  /api/v1/runtime/{runtime_id}/heartbeats?limit= — 最近心跳列表 (倒序)
//
// 请求体字段 = domain-local-runtime 命令 DTO 的真实字段 (RegisterRuntimeCommand /
// HeartbeatCommand / MountWorktreeCommand, per lib.rs §命令/查询 DTO), 不自行发明:
// - register: tenant_id / user_id / device_id / version / capabilities / metadata
//   (hostname 约定放 metadata["host_name"]; 命令本身无 worktree_id 字段, 挂载走 mount 端点)
// - heartbeat: tenant_id / load_average / memory_used_bytes (runtime_id 来自路径)
// - mount: tenant_id / worktree_id / local_path (runtime_id 来自路径)
//
// 内存态 State (Arc<Mutex<HashMap>>) — 持久化 PostgreSQL 接入后替换:
// - 写命令走 RuntimeCommandPort (register/heartbeat/mount, service 内部自持状态)
// - runtimes 索引 (GET 列表 + tenant 回查) 由 SQL 查询替换
// - 心跳流读取走 RuntimeQueryPort::get_heartbeats (service 内部 Append-only 流)
//
// 鉴权: 中间件实装前, ActorContext 由请求体 tenant/user 派生 (is_local_runtime=true);
// 实装后从 JWT claim 注入 (同 routes/memory.rs tenant 占位模式, per 守门 #13 a)
// =====================================================================

use std::collections::HashMap;
use std::sync::{Arc, Mutex, OnceLock};
use std::time::Instant;

use axum::{
    extract::{Path, Query, State},
    http::HeaderMap,
    routing::{get, post},
    Json, Router,
};
use serde::Deserialize;
use serde_json::{json, Value};
use star_agent_runtime::{
    AgentIdentity, AgentState, AgentType, LifecycleState, RuntimeMetrics, RuntimeMode,
    RuntimeModeManager, World,
};
use uuid::Uuid;

use domain_local_runtime::{
    ActorContext, DeviceId, GetHeartbeatsQuery, HeartbeatCommand, InMemoryRuntimeService,
    LocalRuntime, LocalRuntimeId, MountWorktreeCommand, RegisterRuntimeCommand, RuntimeCommandPort,
    RuntimeError, RuntimeQueryPort, TenantId, UserId, WorktreeId,
};

use crate::error::RestError;
use crate::response::RestResponse;

// ---------------------------------------------------------------------
// 共享状态 (内存态, 持久化 PostgreSQL 接入后替换)
// ---------------------------------------------------------------------

/// `star-agent-runtime` ECS 内存态子状态 (per SRS §6-§7)。
#[derive(Debug, Default)]
pub struct EcsRuntimeState {
    /// Hybrid Runtime 双模式管理器 (Lightweight < 10 / 迟滞区 10..=11 / ECS >= 12)
    pub mode_manager: RuntimeModeManager,
    /// 自研 Minimal ECS World
    pub world: World,
    /// 可观测性指标快照
    pub metrics: RuntimeMetrics,
}

/// Runtime 端点共享状态。
///
/// 内存态 (`Arc<Mutex<HashMap>>`) — 持久化 PostgreSQL 接入后替换:
/// - `service`: 领域命令/查询入口 (`InMemoryRuntimeService` → PgPool + repository)
/// - `runtimes`: runtime_id → LocalRuntime 快照索引, GET 列表 + tenant 回查用
///   (service 无 list_all 公开 API, 列表端点依赖此索引; 持久化后由 SQL 查询替换)
/// - `ecs`: `star-agent-runtime` ECS World / ModeManager / Metrics 内存态
pub struct RuntimeApiState {
    /// 领域服务 (RuntimeCommandPort + RuntimeQueryPort 内存实现)
    pub service: Arc<InMemoryRuntimeService>,
    /// runtime_id → LocalRuntime 快照索引 (PostgreSQL 接入后由 SQL 查询替换)
    pub runtimes: Arc<Mutex<HashMap<Uuid, LocalRuntime>>>,
    /// `star-agent-runtime` ECS 状态
    pub ecs: Arc<Mutex<EcsRuntimeState>>,
}

/// 测试/多实例隔离用: 每次调用返回全新状态
pub fn default_state() -> Arc<RuntimeApiState> {
    let mut metrics = RuntimeMetrics::default();
    metrics.runtime_mode = "Lightweight";
    Arc::new(RuntimeApiState {
        service: Arc::new(InMemoryRuntimeService::new()),
        runtimes: Arc::new(Mutex::new(HashMap::new())),
        ecs: Arc::new(Mutex::new(EcsRuntimeState {
            mode_manager: RuntimeModeManager::default(),
            world: World::new(),
            metrics,
        })),
    })
}

/// 生产 build_router 用共享状态 (OnceLock)
fn state_arc() -> Arc<RuntimeApiState> {
    static STATE: OnceLock<Arc<RuntimeApiState>> = OnceLock::new();
    Arc::clone(STATE.get_or_init(default_state))
}

/// 生产嵌套路由 (共享 OnceLock 状态)
pub fn router() -> Router {
    router_with_state(state_arc())
}

/// caller-supplied state 嵌套路由 (集成测试隔离用, per 守门 #25 v25)
pub fn router_with_state(state: Arc<RuntimeApiState>) -> Router {
    Router::new()
        .route("/", get(list_runtimes))
        .route("/register", post(register_runtime))
        .route("/ecs/status", get(ecs_status))
        .route("/ecs/spawn", post(ecs_spawn))
        .route("/{runtime_id}/heartbeat", post(heartbeat))
        .route("/{runtime_id}/mount", post(mount_worktree))
        .route("/{runtime_id}/heartbeats", get(list_heartbeats))
        .with_state(state)
}

// ---------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------

const HEADER_TENANT_ID: &str = "x-star-tenant-id";
const HEADER_USER_ID: &str = "x-star-user-id";

/// 未知 runtime_id → RUNTIME_NOT_FOUND (404)
fn runtime_not_found(runtime_id: Uuid) -> RestError {
    RuntimeError::NotFound(format!("runtime:{runtime_id}")).into()
}

fn parse_uuid_header(headers: &HeaderMap, name: &str) -> Result<Option<Uuid>, RestError> {
    let Some(raw) = headers.get(name) else {
        return Ok(None);
    };
    let s = raw.to_str().map_err(|_| {
        RestError::validation(
            format!("invalid {name} header encoding"),
            format!("provide a valid non-nil UUID in {name}"),
        )
    })?;
    let id = Uuid::parse_str(s.trim()).map_err(|_| {
        RestError::validation(
            format!("invalid {name} header UUID: {s}"),
            format!("provide a valid non-nil UUID in {name}"),
        )
    })?;
    if id.is_nil() {
        return Err(RestError::validation(
            format!("{name} header cannot be nil"),
            format!("provide a non-nil UUID in {name}"),
        ));
    }
    Ok(Some(id))
}

/// 从请求头 (`x-star-tenant-id` / `x-star-user-id`) 解析 ActorContext，
/// 并校验与请求体 `body_tenant_id` / `body_user_id` 的一致性。
///
/// - 若请求头存在 `x-star-tenant-id` 且与 `body_tenant_id` 不一致，返回 `403 Forbidden`
///   (`RUNTIME_CROSS_TENANT_DENIED`)。
/// - 若请求头存在 `x-star-user-id` 且与 `body_user_id` 不一致，返回 `403 Forbidden`
///   (`RUNTIME_PERMISSION_DENIED`)。
/// - 若请求头未携带对应 claim，则回退到已校验非 nil 的请求体字段 (兼容无鉴权中间件直连测试)。
fn resolve_actor_context(
    headers: &HeaderMap,
    body_tenant_id: Uuid,
    body_user_id: Option<Uuid>,
) -> Result<ActorContext, RestError> {
    if body_tenant_id.is_nil() {
        return Err(RestError::validation(
            "tenant_id 不能为 nil (INV-RT-01)",
            "body 必带非 nil tenant_id",
        ));
    }
    if let Some(uid) = body_user_id {
        if uid.is_nil() {
            return Err(RestError::validation(
                "user_id 不能为 nil (INV-RT-05)",
                "body 必带非 nil user_id",
            ));
        }
    }

    let header_tenant = parse_uuid_header(headers, HEADER_TENANT_ID)?;
    if let Some(ht) = header_tenant {
        if ht != body_tenant_id {
            return Err(RuntimeError::CrossTenantDenied(
                TenantId(ht),
                TenantId(body_tenant_id),
            )
            .into());
        }
    }

    let header_user = parse_uuid_header(headers, HEADER_USER_ID)?;
    if let (Some(hu), Some(bu)) = (header_user, body_user_id) {
        if hu != bu {
            return Err(RuntimeError::PermissionDenied.into());
        }
    }

    let resolved_tenant = header_tenant.unwrap_or(body_tenant_id);
    let resolved_user = header_user.or(body_user_id).unwrap_or(resolved_tenant);
    Ok(ActorContext::new(resolved_user, resolved_tenant).as_local_runtime())
}

// ---------------------------------------------------------------------
// request / query DTO (字段与 domain-local-runtime 命令 DTO 一一对应)
// ---------------------------------------------------------------------

/// `POST /api/v1/runtime/register` body — 对应 `RegisterRuntimeCommand` 真实字段
#[derive(Debug, Deserialize)]
pub struct RegisterRuntimeRequest {
    /// 租户 ID (INV-RT-01 必带)
    pub tenant_id: Uuid,
    /// 用户 ID (INV-RT-05: 1 Runtime → 1 User)
    pub user_id: Uuid,
    /// 设备 ID ((tenant, user, device) 三元组唯一)
    pub device_id: Uuid,
    /// 运行时版本, 如 "1.0.0"
    pub version: String,
    /// 能力清单 (git / docker / rust / ...)
    #[serde(default)]
    pub capabilities: Vec<String>,
    /// 元数据 (hostname 约定放 `metadata["host_name"]`, os / arch 同放此表)
    #[serde(default)]
    pub metadata: HashMap<String, String>,
}

/// `POST /api/v1/runtime/{runtime_id}/heartbeat` body — 对应 `HeartbeatCommand` 真实字段
/// (runtime_id 来自路径; 无 status 字段 — 状态由领域逻辑从心跳推导, per INV-RT-04)
#[derive(Debug, Deserialize)]
pub struct HeartbeatRequest {
    /// 租户 ID
    pub tenant_id: Uuid,
    /// load average (1-min, 可选)
    pub load_average: Option<f32>,
    /// 已用内存字节数 (可选)
    pub memory_used_bytes: Option<u64>,
}

/// `POST /api/v1/runtime/{runtime_id}/mount` body — 对应 `MountWorktreeCommand` 真实字段
/// (runtime_id 来自路径)
#[derive(Debug, Deserialize)]
pub struct MountWorktreeRequest {
    /// 租户 ID
    pub tenant_id: Uuid,
    /// 挂载的 Worktree ID (INV-RT-02 必带)
    pub worktree_id: Uuid,
    /// 平台相关本地路径 — 仅作引用, 平台不可信 (INV-RT-03 / INV-WT-04)
    pub local_path: String,
}

/// `GET /api/v1/runtime` query (user_id 可选)
#[derive(Debug, Deserialize)]
pub struct ListRuntimesParams {
    /// 按用户过滤 (可选; 缺省列出全部)
    pub user_id: Option<Uuid>,
}

/// `GET /api/v1/runtime/{runtime_id}/heartbeats` query
#[derive(Debug, Deserialize)]
pub struct ListHeartbeatsParams {
    /// 返回条数上限 (可选, 默认全量, 按 received_at 倒序)
    pub limit: Option<usize>,
}

/// `POST /api/v1/runtime/ecs/spawn` body — 准入 Agent 到 `star-agent-runtime` ECS World
#[derive(Debug, Deserialize)]
pub struct EcsSpawnRequest {
    /// 租户 ID (INV-RT-01 必带)
    pub tenant_id: Uuid,
    /// 可选用户 ID (若提供则与 `x-star-user-id` 校验一致性)
    pub user_id: Option<Uuid>,
    /// SA-01..SA-09 / SA-N (默认 `"SA-09"`)
    pub agent_type: Option<String>,
    /// 是否立即激活为 Hot (默认 false → Cold)
    #[serde(default)]
    pub activate: bool,
}

// ---------------------------------------------------------------------
// handlers
// ---------------------------------------------------------------------

/// `POST /api/v1/runtime/register` — 注册 Local Runtime (调 register 命令), 返回 runtime_id
pub async fn register_runtime(
    State(state): State<Arc<RuntimeApiState>>,
    headers: HeaderMap,
    Json(req): Json<RegisterRuntimeRequest>,
) -> Result<Json<RestResponse<Value>>, RestError> {
    if req.device_id.is_nil() {
        return Err(RestError::validation(
            "device_id 不能为 nil",
            "(tenant, user, device) 三元组唯一, device_id 必带非 nil",
        ));
    }
    let actor = resolve_actor_context(&headers, req.tenant_id, Some(req.user_id))?;
    let runtime = state
        .service
        .register_runtime(
            RegisterRuntimeCommand {
                tenant_id: TenantId(req.tenant_id),
                user_id: UserId(req.user_id),
                device_id: DeviceId(req.device_id),
                version: req.version.clone(),
                capabilities: req.capabilities.clone(),
                metadata: req.metadata.clone(),
            },
            &actor,
        )
        .await?;
    // 索引镜像 (持久化 PostgreSQL 接入后由 SQL 查询替换)
    state
        .runtimes
        .lock()
        .expect("runtimes index poisoned")
        .insert(runtime.id.as_uuid(), runtime.clone());
    Ok(Json(RestResponse::ok(json!({
        "runtime_id": runtime.id.as_uuid(),
        "status": runtime.status.as_str(),
        "runtime": runtime,
    }))))
}

/// `POST /api/v1/runtime/{runtime_id}/heartbeat` — 心跳 (调 heartbeat 命令), 返回 accepted
pub async fn heartbeat(
    State(state): State<Arc<RuntimeApiState>>,
    headers: HeaderMap,
    Path(runtime_id): Path<Uuid>,
    Json(req): Json<HeartbeatRequest>,
) -> Result<Json<RestResponse<Value>>, RestError> {
    if req.tenant_id.is_nil() {
        return Err(RestError::validation(
            "tenant_id 不能为 nil (INV-RT-01)",
            "heartbeat body 必带非 nil tenant_id",
        ));
    }
    let owner = {
        let index = state.runtimes.lock().expect("runtimes index poisoned");
        index
            .get(&runtime_id)
            .cloned()
            .ok_or_else(|| runtime_not_found(runtime_id))?
    };
    let actor = resolve_actor_context(&headers, req.tenant_id, Some(owner.user_id.0))?;
    if actor.tenant_id != owner.tenant_id.0 {
        return Err(
            RuntimeError::CrossTenantDenied(TenantId(actor.tenant_id), owner.tenant_id).into(),
        );
    }
    let updated = state
        .service
        .heartbeat(
            HeartbeatCommand {
                tenant_id: TenantId(req.tenant_id),
                runtime_id: LocalRuntimeId(runtime_id),
                load_average: req.load_average,
                memory_used_bytes: req.memory_used_bytes,
            },
            &actor,
        )
        .await?;
    // 索引镜像更新 (status / last_heartbeat)
    state
        .runtimes
        .lock()
        .expect("runtimes index poisoned")
        .insert(runtime_id, updated.clone());
    Ok(Json(RestResponse::ok(json!({
        "accepted": true,
        "runtime_id": runtime_id,
        "status": updated.status.as_str(),
        "last_heartbeat": updated.last_heartbeat,
    }))))
}

/// `POST /api/v1/runtime/{runtime_id}/mount` — 挂载 Worktree (调 mount 命令), 返回 mounted
pub async fn mount_worktree(
    State(state): State<Arc<RuntimeApiState>>,
    headers: HeaderMap,
    Path(runtime_id): Path<Uuid>,
    Json(req): Json<MountWorktreeRequest>,
) -> Result<Json<RestResponse<Value>>, RestError> {
    if req.tenant_id.is_nil() {
        return Err(RestError::validation(
            "tenant_id 不能为 nil (INV-RT-01)",
            "mount body 必带非 nil tenant_id",
        ));
    }
    if req.worktree_id.is_nil() {
        return Err(RestError::validation(
            "worktree_id 不能为 nil (INV-RT-02)",
            "mount body 必带非 nil worktree_id",
        ));
    }
    let owner = {
        let index = state.runtimes.lock().expect("runtimes index poisoned");
        index
            .get(&runtime_id)
            .cloned()
            .ok_or_else(|| runtime_not_found(runtime_id))?
    };
    let actor = resolve_actor_context(&headers, req.tenant_id, Some(owner.user_id.0))?;
    if actor.tenant_id != owner.tenant_id.0 {
        return Err(
            RuntimeError::CrossTenantDenied(TenantId(actor.tenant_id), owner.tenant_id).into(),
        );
    }
    let mount = state
        .service
        .mount_worktree(
            MountWorktreeCommand {
                tenant_id: TenantId(req.tenant_id),
                runtime_id: LocalRuntimeId(runtime_id),
                worktree_id: WorktreeId(req.worktree_id),
                local_path: req.local_path.clone(),
            },
            &actor,
        )
        .await?;
    Ok(Json(RestResponse::ok(json!({
        "mounted": true,
        "runtime_id": runtime_id,
        "mount_id": mount.id.as_uuid(),
        "worktree_id": mount.worktree_id.as_uuid(),
        "mount": mount,
    }))))
}

/// `GET /api/v1/runtime?user_id=` — 列出运行时 (user_id 可选; 无则全量)
pub async fn list_runtimes(
    State(state): State<Arc<RuntimeApiState>>,
    headers: HeaderMap,
    Query(params): Query<ListRuntimesParams>,
) -> Result<Json<RestResponse<Value>>, RestError> {
    let scoped_tenant = parse_uuid_header(&headers, HEADER_TENANT_ID)?;
    let index = state.runtimes.lock().expect("runtimes index poisoned");
    let mut runtimes: Vec<LocalRuntime> = index
        .values()
        .filter(|r| match scoped_tenant {
            Some(tid) => r.tenant_id.0 == tid,
            None => true,
        })
        .filter(|r| match params.user_id {
            Some(user_id) => r.user_id.0 == user_id,
            None => true,
        })
        .cloned()
        .collect();
    // HashMap 迭代序不定, 按 runtime id 排序保证输出稳定
    runtimes.sort_by_key(|r| r.id);
    let total = runtimes.len();
    Ok(Json(RestResponse::ok(json!({
        "total": total,
        "runtimes": runtimes,
    }))))
}

/// `GET /api/v1/runtime/{runtime_id}/heartbeats?limit=` — 最近心跳列表 (倒序, Append-only 流)
pub async fn list_heartbeats(
    State(state): State<Arc<RuntimeApiState>>,
    headers: HeaderMap,
    Path(runtime_id): Path<Uuid>,
    Query(params): Query<ListHeartbeatsParams>,
) -> Result<Json<RestResponse<Value>>, RestError> {
    let owner = {
        let index = state.runtimes.lock().expect("runtimes index poisoned");
        index
            .get(&runtime_id)
            .cloned()
            .ok_or_else(|| runtime_not_found(runtime_id))?
    };
    let actor = resolve_actor_context(&headers, owner.tenant_id.0, Some(owner.user_id.0))?;
    let heartbeats = state
        .service
        .get_heartbeats(
            GetHeartbeatsQuery {
                tenant_id: owner.tenant_id,
                runtime_id: LocalRuntimeId(runtime_id),
                limit: params.limit,
            },
            &actor,
        )
        .await?;
    let total = heartbeats.len();
    Ok(Json(RestResponse::ok(json!({
        "runtime_id": runtime_id,
        "total": total,
        "heartbeats": heartbeats,
    }))))
}

/// `GET /api/v1/runtime/ecs/status` — 返回 `star-agent-runtime` 模式、agent_count、迟滞区及 World 摘要
pub async fn ecs_status(
    State(state): State<Arc<RuntimeApiState>>,
    headers: HeaderMap,
) -> Result<Json<RestResponse<Value>>, RestError> {
    let scoped_tenant = parse_uuid_header(&headers, HEADER_TENANT_ID)?;
    let mut ecs = state.ecs.lock().expect("ecs runtime state poisoned");
    let agent_count = ecs.world.resident_count();
    let mode = ecs.mode_manager.get_mode();
    let mode_str = match mode {
        RuntimeMode::Lightweight => "Lightweight",
        RuntimeMode::Ecs => "Ecs",
    };
    let in_hysteresis = ecs.mode_manager.hysteresis_zone(agent_count);
    let (hot, warm, cold) = ecs.world.lifecycle_counts();
    let agent_ids = ecs.world.agent_ids();
    let mut archetype_counts: HashMap<String, usize> = HashMap::new();
    let mut scoped_entity_count = 0usize;
    for id in &agent_ids {
        if let Some(identity) = ecs.world.get_identity(*id) {
            if let Some(st) = scoped_tenant {
                if identity.tenant_id.0 != st.as_u128() {
                    continue;
                }
            }
        }
        scoped_entity_count += 1;
        if let Some(arch) = ecs.world.archetype(*id) {
            let key = format!("0x{:x}", arch.0);
            *archetype_counts.entry(key).or_insert(0) += 1;
        }
    }
    ecs.metrics.logical_agent_count = agent_count;
    ecs.metrics.resident_agent_count = agent_count;
    ecs.metrics.hot_agent_count = hot;
    ecs.metrics.warm_agent_count = warm;
    ecs.metrics.cold_agent_count = cold;
    ecs.metrics.runtime_mode = match mode {
        RuntimeMode::Lightweight => "Lightweight",
        RuntimeMode::Ecs => "ECS",
    };
    ecs.metrics.ecs_switch_count = ecs.mode_manager.switch_count();

    Ok(Json(RestResponse::ok(json!({
        "mode": mode_str,
        "agent_count": agent_count,
        "scoped_entity_count": scoped_entity_count,
        "hysteresis_band": {
            "min": 10,
            "max": 11,
            "range": "10..=11",
            "in_band": in_hysteresis,
        },
        "world": {
            "entity_count": agent_count,
            "archetypes": archetype_counts,
            "lifecycle": {
                "hot": hot,
                "warm": warm,
                "cold": cold,
            },
        },
        "metrics": {
            "runtime_mode": ecs.metrics.runtime_mode,
            "ecs_switch_count": ecs.metrics.ecs_switch_count,
            "resident_agent_count": ecs.metrics.resident_agent_count,
        }
    }))))
}

/// `POST /api/v1/runtime/ecs/spawn` — 准入 Agent 到 `World` 并更新 `RuntimeModeManager`
pub async fn ecs_spawn(
    State(state): State<Arc<RuntimeApiState>>,
    headers: HeaderMap,
    Json(req): Json<EcsSpawnRequest>,
) -> Result<Json<RestResponse<Value>>, RestError> {
    let actor = resolve_actor_context(&headers, req.tenant_id, req.user_id)?;
    let agent_type = match req.agent_type.as_deref() {
        Some(raw) => AgentType::parse(raw).map_err(|e| {
            RestError::validation(
                e.to_string(),
                "agent_type must be one of SA-01..SA-09 or SA-N",
            )
        })?,
        None => AgentType::SA09,
    };

    let now = Instant::now();
    let mut ecs = state.ecs.lock().expect("ecs runtime state poisoned");
    let identity = AgentIdentity::new(
        star_agent_runtime::TenantId(actor.tenant_id.as_u128()),
        agent_type,
    );
    let agent_id = ecs.world.spawn_agent(identity);
    ecs.world.insert_component(agent_id, AgentState::default());
    let mut lifecycle = LifecycleState::new();
    if req.activate {
        lifecycle.activate(now);
    }
    ecs.world.insert_component(agent_id, lifecycle);

    let agent_count = ecs.world.resident_count();
    let mode = ecs.mode_manager.decide(now, agent_count);
    let mode_str = match mode {
        RuntimeMode::Lightweight => "Lightweight",
        RuntimeMode::Ecs => "Ecs",
    };
    let archetype = ecs.world.archetype(agent_id).map(|a| format!("0x{:x}", a.0));
    let (hot, warm, cold) = ecs.world.lifecycle_counts();
    ecs.metrics.logical_agent_count = agent_count;
    ecs.metrics.resident_agent_count = agent_count;
    ecs.metrics.hot_agent_count = hot;
    ecs.metrics.warm_agent_count = warm;
    ecs.metrics.cold_agent_count = cold;
    ecs.metrics.runtime_mode = match mode {
        RuntimeMode::Lightweight => "Lightweight",
        RuntimeMode::Ecs => "ECS",
    };
    ecs.metrics.ecs_switch_count = ecs.mode_manager.switch_count();

    Ok(Json(RestResponse::ok(json!({
        "agent_id": agent_id.to_string(),
        "tenant_id": actor.tenant_id,
        "agent_type": agent_type.code(),
        "mode": mode_str,
        "agent_count": agent_count,
        "archetype": archetype,
    }))))
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::{
        body::{to_bytes, Body},
        http::{Request, StatusCode},
    };
    use tower::ServiceExt;

    fn test_app() -> Router {
        Router::new().nest("/api/v1/runtime", router_with_state(default_state()))
    }

    async fn read_json(resp: axum::response::Response) -> (StatusCode, Value) {
        let status = resp.status();
        let bytes = to_bytes(resp.into_body(), 1024 * 1024).await.unwrap();
        let val: Value = serde_json::from_slice(&bytes).unwrap();
        (status, val)
    }

    #[tokio::test]
    async fn ecs_status_returns_lightweight_and_hysteresis_band() {
        let app = test_app();
        let req = Request::builder()
            .method("GET")
            .uri("/api/v1/runtime/ecs/status")
            .body(Body::empty())
            .unwrap();
        let (status, body) = read_json(app.oneshot(req).await.unwrap()).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(body["data"]["mode"], "Lightweight");
        assert_eq!(body["data"]["agent_count"], 0);
        assert_eq!(body["data"]["hysteresis_band"]["min"], 10);
        assert_eq!(body["data"]["hysteresis_band"]["max"], 11);
        assert_eq!(body["data"]["hysteresis_band"]["range"], "10..=11");
        assert_eq!(body["data"]["hysteresis_band"]["in_band"], false);
        assert_eq!(body["data"]["world"]["entity_count"], 0);
    }

    #[tokio::test]
    async fn ecs_spawn_admits_agent_and_updates_status() {
        let app = test_app();
        let tenant_id = Uuid::new_v4();
        let spawn_req = Request::builder()
            .method("POST")
            .uri("/api/v1/runtime/ecs/spawn")
            .header("content-type", "application/json")
            .header("x-star-tenant-id", tenant_id.to_string())
            .body(Body::from(
                json!({
                    "tenant_id": tenant_id,
                    "agent_type": "SA-01",
                    "activate": true,
                })
                .to_string(),
            ))
            .unwrap();
        let (status, body) = read_json(app.clone().oneshot(spawn_req).await.unwrap()).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(body["data"]["agent_type"], "SA-01");
        assert_eq!(body["data"]["agent_count"], 1);
        assert_eq!(body["data"]["mode"], "Lightweight");
        assert!(body["data"]["agent_id"].as_str().is_some());

        let status_req = Request::builder()
            .method("GET")
            .uri("/api/v1/runtime/ecs/status")
            .header("x-star-tenant-id", tenant_id.to_string())
            .body(Body::empty())
            .unwrap();
        let (status, body) = read_json(app.oneshot(status_req).await.unwrap()).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(body["data"]["agent_count"], 1);
        assert_eq!(body["data"]["scoped_entity_count"], 1);
        assert_eq!(body["data"]["world"]["lifecycle"]["hot"], 1);
    }

    #[tokio::test]
    async fn cross_tenant_header_mismatch_rejected_with_403() {
        let app = test_app();
        let header_tenant = Uuid::new_v4();
        let body_tenant = Uuid::new_v4();
        let user_id = Uuid::new_v4();

        // 1. ecs/spawn mismatch -> 403
        let spawn_req = Request::builder()
            .method("POST")
            .uri("/api/v1/runtime/ecs/spawn")
            .header("content-type", "application/json")
            .header("x-star-tenant-id", header_tenant.to_string())
            .body(Body::from(
                json!({
                    "tenant_id": body_tenant,
                    "agent_type": "SA-02",
                })
                .to_string(),
            ))
            .unwrap();
        let (status, body) = read_json(app.clone().oneshot(spawn_req).await.unwrap()).await;
        assert_eq!(status, StatusCode::FORBIDDEN);
        assert_eq!(body["error"]["code"], "RUNTIME_CROSS_TENANT_DENIED");

        // 2. register mismatch -> 403
        let reg_req = Request::builder()
            .method("POST")
            .uri("/api/v1/runtime/register")
            .header("content-type", "application/json")
            .header("x-star-tenant-id", header_tenant.to_string())
            .body(Body::from(
                json!({
                    "tenant_id": body_tenant,
                    "user_id": user_id,
                    "device_id": Uuid::new_v4(),
                    "version": "1.0.0",
                })
                .to_string(),
            ))
            .unwrap();
        let (status, body) = read_json(app.oneshot(reg_req).await.unwrap()).await;
        assert_eq!(status, StatusCode::FORBIDDEN);
        assert_eq!(body["error"]["code"], "RUNTIME_CROSS_TENANT_DENIED");
    }
}
