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
//   GET  /api/v1/runtime/host/capabilities      — 探测本机沙盒/CLI 能力
//   POST /api/v1/runtime/cli/exec               — 受控白名单原生 CLI 执行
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

use std::collections::{HashMap, VecDeque};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::Instant;

use axum::{
    extract::{Path, Query, State},
    http::HeaderMap,
    routing::{get, post},
    Json, Router,
};
use domain_agent::approval_checkpoint::{
    ApprovalCheckpointStore, ApprovalStatus, ApprovalTicket, ShadowCheckpoint,
};
use domain_agent::git_snapshot::GitShadowExecutor;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use star_agent_runtime::{
    AgentIdentity, AgentState, AgentType, LifecycleState, RuntimeMetrics, RuntimeMode,
    RuntimeModeManager, World,
};
use uuid::Uuid;

use domain_local_runtime::{
    cli_runner::{
        probe_host_sandbox_capabilities, AllowedCliBinary, CliExecRequest, CliRunnerError,
        NativeCliRunner,
    },
    hot_update::{HotUpdateCoordinator, HotUpdateError},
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

const APPROVAL_STORE_CAPACITY: usize = 256;
const DEFAULT_APPROVAL_TTL_MS: u64 = 5 * 60 * 1000;
const MAX_APPROVAL_TTL_MS: u64 = 24 * 60 * 60 * 1000;

/// 有界审批与 Shadow Checkpoint ID 索引 (capacity = 256)。
#[derive(Debug, Default)]
pub struct ApprovalRuntimeIndex {
    /// 已创建的审批票据 ID (按插入顺序，超限时淘汰最旧项)
    pub ticket_ids: VecDeque<Uuid>,
    /// 已创建的 Shadow Checkpoint ID (按插入顺序，超限时淘汰最旧项)
    pub checkpoint_ids: VecDeque<Uuid>,
}

impl ApprovalRuntimeIndex {
    fn record_ticket(&mut self, id: Uuid) {
        if self.ticket_ids.len() >= APPROVAL_STORE_CAPACITY {
            self.ticket_ids.pop_front();
        }
        self.ticket_ids.push_back(id);
    }

    fn record_checkpoint(&mut self, id: Uuid) {
        if self.checkpoint_ids.len() >= APPROVAL_STORE_CAPACITY {
            self.checkpoint_ids.pop_front();
        }
        self.checkpoint_ids.push_back(id);
    }
}

/// Runtime 端点共享状态。
///
/// 内存态 (`Arc<Mutex<HashMap>>`) — 持久化 PostgreSQL 接入后替换:
/// - `service`: 领域命令/查询入口 (`InMemoryRuntimeService` → PgPool + repository)
/// - `runtimes`: runtime_id → LocalRuntime 快照索引, GET 列表 + tenant 回查用
///   (service 无 list_all 公开 API, 列表端点依赖此索引; 持久化后由 SQL 查询替换)
/// - `ecs`: `star-agent-runtime` ECS World / ModeManager / Metrics 内存态
/// - `approvals`: `domain-agent` 交互式审批与 Shadow Checkpoint 存储
pub struct RuntimeApiState {
    /// 领域服务 (RuntimeCommandPort + RuntimeQueryPort 内存实现)
    pub service: Arc<InMemoryRuntimeService>,
    /// runtime_id → LocalRuntime 快照索引 (PostgreSQL 接入后由 SQL 查询替换)
    pub runtimes: Arc<Mutex<HashMap<Uuid, LocalRuntime>>>,
    /// `star-agent-runtime` ECS 状态
    pub ecs: Arc<Mutex<EcsRuntimeState>>,
    /// 交互式审批与 Shadow Checkpoint 存储
    pub approvals: Arc<ApprovalCheckpointStore>,
    /// 有界审批/快照索引 (capacity = 256)
    pub approval_index: Arc<Mutex<ApprovalRuntimeIndex>>,
    /// 任务安全热更新协调器 (Multica/Orca 风格防打断排期)
    pub hot_update: Arc<Mutex<HotUpdateCoordinator>>,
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
        approvals: Arc::new(ApprovalCheckpointStore::new()),
        approval_index: Arc::new(Mutex::new(ApprovalRuntimeIndex::default())),
        hot_update: Arc::new(Mutex::new(HotUpdateCoordinator::new(env!("CARGO_PKG_VERSION")))),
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
        .route("/hot-update", get(get_hot_update_status))
        .route("/hot-update/stage", post(stage_hot_update))
        .route("/hot-update/apply", post(apply_hot_update))
        .route("/hot-update/rollback", post(rollback_hot_update))
        .route("/host/capabilities", get(get_host_capabilities))
        .route("/agents", get(list_local_agents))
        .route("/agents/chat", post(chat_with_local_agent))
        .route("/computer-use/status", get(get_computer_use_status))
        .route("/computer-use/action", post(post_computer_use_action))
        .route("/computer-use/swarm", get(get_computer_use_swarm))
        .route("/computer-use/stop", post(stop_computer_use))
        .route("/computer-use/resume", post(resume_computer_use))
        .route("/github/status", get(get_github_bridge_status))
        .route("/github/repos", post(create_github_repo))
        .route("/github/branches", post(create_github_branch))
        .route("/git/status", get(get_local_git_status))
        .route("/git/diff", get(get_local_git_diff))
        .route("/cli/exec", post(exec_native_cli))
        .route("/approvals", get(list_approvals).post(post_approval_action))
        .route("/{runtime_id}/heartbeat", post(heartbeat))
        .route("/{runtime_id}/mount", post(mount_worktree))
        .route("/{runtime_id}/heartbeats", get(list_heartbeats))
        .with_state(state)
}

// ---------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------

pub(super) const HEADER_TENANT_ID: &str = "x-star-tenant-id";
pub(super) const HEADER_USER_ID: &str = "x-star-user-id";

/// 未知 runtime_id → RUNTIME_NOT_FOUND (404)
fn runtime_not_found(runtime_id: Uuid) -> RestError {
    RuntimeError::NotFound(format!("runtime:{runtime_id}")).into()
}

pub(super) fn parse_uuid_header(headers: &HeaderMap, name: &str) -> Result<Option<Uuid>, RestError> {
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

const DEFAULT_CLI_TIMEOUT_MS: u64 = 10_000;

/// `POST /api/v1/runtime/cli/exec` body — 受控白名单原生 CLI 执行请求
#[derive(Debug, Deserialize)]
pub struct ExecNativeCliRequest {
    /// 租户 ID (与 `x-star-tenant-id` 校验一致性)
    #[serde(alias = "tenantId")]
    pub tenant_id: Uuid,
    /// 可选用户 ID (若提供则与 `x-star-user-id` 校验一致性)
    #[serde(alias = "userId")]
    pub user_id: Option<Uuid>,
    /// 白名单 CLI 二进制 (`codex` | `claude` | `gemini` | `git` | `cargo`)
    pub binary: String,
    /// 参数列表 (直接透传给进程，不经过 shell 插值)
    #[serde(default)]
    pub args: Vec<String>,
    /// Worktree 工作目录 (禁止空字符串、NUL 字节或 `..` 路径穿越)
    #[serde(alias = "worktreePath", alias = "cwd")]
    pub worktree_path: String,
    /// 可选执行超时毫秒 (`100..=30_000`, 默认 `10_000`)
    #[serde(alias = "timeoutMs")]
    pub timeout_ms: Option<u64>,
}

/// `POST /api/v1/runtime/approvals` 请求体 (镜像 `/api/agent/approvals` camelCase 形态)
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ApprovalActionRequest {
    /// 动作: `"create"` (兼容 `"request"`) | `"approve"` | `"reject"` | `"consume"` | `"rollback"`
    pub action: String,
    /// 可选租户 ID (若提供则与 `x-star-tenant-id` 校验一致性)
    #[serde(alias = "tenant_id")]
    pub tenant_id: Option<Uuid>,
    /// 可选用户 ID (若提供则与 `x-star-user-id` 校验一致性)
    #[serde(alias = "user_id")]
    pub user_id: Option<Uuid>,
    /// 审批票据 ID
    #[serde(alias = "ticket_id")]
    pub ticket_id: Option<Uuid>,
    /// Shadow Checkpoint ID
    #[serde(alias = "checkpoint_id")]
    pub checkpoint_id: Option<Uuid>,
    /// Agent 会话 ID (省略时在 create 动作下自动生成 UUID)
    #[serde(alias = "session_id")]
    pub session_id: Option<Uuid>,
    /// 请求审批的工具名
    pub tool: Option<String>,
    /// 目标路径
    #[serde(alias = "target_path")]
    pub target_path: Option<String>,
    /// 审批原因
    pub reason: Option<String>,
    /// 票据 TTL (毫秒)
    #[serde(alias = "ttl_ms")]
    pub ttl_ms: Option<u64>,
    /// 一次性审批令牌 (consume 动作)
    #[serde(alias = "one_time_token")]
    pub one_time_token: Option<String>,
    /// 一次性审批令牌别名 (consume 动作)
    pub token: Option<String>,
    /// Worktree 路径 (create 动作可选创建 Shadow Checkpoint)
    #[serde(alias = "worktree_path")]
    pub worktree_path: Option<String>,
    /// Git 引用 (create 动作可选创建 Shadow Checkpoint)
    #[serde(alias = "git_ref")]
    pub git_ref: Option<String>,
    /// Checkpoint 标签
    pub label: Option<String>,
    /// 是否强制创建 Shadow Checkpoint
    #[serde(alias = "create_checkpoint")]
    pub create_checkpoint: Option<bool>,
}

/// 镜像 `/api/agent/approvals` camelCase 响应的 `ApprovalTicket` DTO。
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ApprovalTicketDto {
    ticket_id: Uuid,
    tenant_id: Uuid,
    session_id: Uuid,
    tool: String,
    target_path: String,
    reason: String,
    status: ApprovalStatus,
    created_at_ms: u64,
    expires_at_ms: u64,
    one_time_token: Option<String>,
}

impl ApprovalTicketDto {
    fn from_redacted(ticket: ApprovalTicket) -> Self {
        Self {
            ticket_id: ticket.ticket_id,
            tenant_id: ticket.tenant_id,
            session_id: ticket.session_id,
            tool: ticket.tool,
            target_path: ticket.target_path,
            reason: ticket.reason,
            status: ticket.status,
            created_at_ms: ticket.created_at_ms,
            expires_at_ms: ticket.expires_at_ms,
            one_time_token: None,
        }
    }
}

/// 镜像 `/api/agent/approvals` camelCase 响应的 `ShadowCheckpoint` DTO。
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ShadowCheckpointDto {
    checkpoint_id: Uuid,
    tenant_id: Uuid,
    session_id: Uuid,
    worktree_path: String,
    git_ref: String,
    label: String,
    created_at_ms: u64,
    rolled_back: bool,
}

impl From<ShadowCheckpoint> for ShadowCheckpointDto {
    fn from(cp: ShadowCheckpoint) -> Self {
        Self {
            checkpoint_id: cp.checkpoint_id,
            tenant_id: cp.tenant_id,
            session_id: cp.session_id,
            worktree_path: cp.worktree_path,
            git_ref: cp.git_ref,
            label: cp.label,
            created_at_ms: cp.created_at_ms,
            rolled_back: cp.rolled_back,
        }
    }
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
        .map_err(|_| RestError::internal("runtimes index poisoned", "retry request"))?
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
        let index = state
            .runtimes
            .lock()
            .map_err(|_| RestError::internal("runtimes index poisoned", "retry request"))?;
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
        .map_err(|_| RestError::internal("runtimes index poisoned", "retry request"))?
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
        let index = state
            .runtimes
            .lock()
            .map_err(|_| RestError::internal("runtimes index poisoned", "retry request"))?;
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
    let index = state
        .runtimes
        .lock()
        .map_err(|_| RestError::internal("runtimes index poisoned", "retry request"))?;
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
        let index = state
            .runtimes
            .lock()
            .map_err(|_| RestError::internal("runtimes index poisoned", "retry request"))?;
        index
            .get(&runtime_id)
            .cloned()
            .ok_or_else(|| runtime_not_found(runtime_id))?
    };
    let actor = resolve_actor_context(&headers, owner.tenant_id.0, Some(owner.user_id.0))?;
    let bounded_limit = Some(params.limit.unwrap_or(200).clamp(1, 1000));
    let heartbeats = state
        .service
        .get_heartbeats(
            GetHeartbeatsQuery {
                tenant_id: owner.tenant_id,
                runtime_id: LocalRuntimeId(runtime_id),
                limit: bounded_limit,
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
    let mut ecs = state
        .ecs
        .lock()
        .map_err(|_| RestError::internal("ecs runtime state poisoned", "retry request"))?;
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
    let mut scoped_hot = 0usize;
    let mut scoped_warm = 0usize;
    let mut scoped_cold = 0usize;
    for id in &agent_ids {
        if let Some(st) = scoped_tenant {
            let matches_tenant = ecs
                .world
                .get_identity(*id)
                .map(|identity| identity.tenant_id.0 == st.as_u128())
                .unwrap_or(false);
            if !matches_tenant {
                continue;
            }
        }
        scoped_entity_count += 1;
        if let Some(lc) = ecs.world.get_lifecycle(*id) {
            match lc.current {
                star_agent_runtime::LifecycleStateEnum::Hot => scoped_hot += 1,
                star_agent_runtime::LifecycleStateEnum::Warm => scoped_warm += 1,
                star_agent_runtime::LifecycleStateEnum::Cold => scoped_cold += 1,
            }
        }
        if let Some(arch) = ecs.world.archetype(*id) {
            let key = format!("0x{:x}", arch.0);
            *archetype_counts.entry(key).or_insert(0) += 1;
        }
    }
    let reported_agent_count = if scoped_tenant.is_some() {
        scoped_entity_count
    } else {
        agent_count
    };
    let (reported_hot, reported_warm, reported_cold) = if scoped_tenant.is_some() {
        (scoped_hot, scoped_warm, scoped_cold)
    } else {
        (hot, warm, cold)
    };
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
        "agent_count": reported_agent_count,
        "scoped_entity_count": scoped_entity_count,
        "hysteresis_band": {
            "min": 10,
            "max": 11,
            "range": "10..=11",
            "in_band": in_hysteresis,
        },
        "world": {
            "entity_count": reported_agent_count,
            "archetypes": archetype_counts,
            "lifecycle": {
                "hot": reported_hot,
                "warm": reported_warm,
                "cold": reported_cold,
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
    const MAX_ECS_ENTITIES: usize = 2048;
    let mut ecs = state
        .ecs
        .lock()
        .map_err(|_| RestError::internal("ecs runtime state poisoned", "retry request"))?;
    if ecs.world.agent_ids().len() >= MAX_ECS_ENTITIES {
        return Err(RestError::validation(
            "ECS_CAPACITY_EXCEEDED",
            "ECS runtime entity capacity reached; despawn idle agents before spawning more",
        ));
    }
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

fn map_cli_runner_error(err: CliRunnerError) -> RestError {
    match &err {
        CliRunnerError::DisallowedBinary(_) | CliRunnerError::DisallowedArgument(_) => RestError {
            code: "RUNTIME_PERMISSION_DENIED".to_string(),
            message: err.to_string(),
            source_module: "domain-local-runtime".to_string(),
            source_kind: "Policy".to_string(),
            retriable: false,
            hint: "Only allowlisted bare binaries (codex, claude, gemini, git, cargo) without dangerous override flags are permitted".to_string(),
        },
        CliRunnerError::InvalidTenantId
        | CliRunnerError::TooManyArgs { .. }
        | CliRunnerError::NulByteInInput { .. }
        | CliRunnerError::InvalidCwd(_)
        | CliRunnerError::InvalidTimeout { .. } => RestError {
            code: "VALIDATION_FAILED".to_string(),
            message: err.to_string(),
            source_module: "domain-local-runtime".to_string(),
            source_kind: "Validation".to_string(),
            retriable: false,
            hint: "Check worktree_path, args count (<= 32), and timeout_ms (100..=30000)"
                .to_string(),
        },
        CliRunnerError::TimedOut { .. } => RestError {
            code: "BATCH_NODE_TIMEOUT".to_string(),
            message: err.to_string(),
            source_module: "domain-local-runtime".to_string(),
            source_kind: "Timeout".to_string(),
            retriable: true,
            hint: "Reduce command scope or increase timeout_ms within 100..=30000".to_string(),
        },
        CliRunnerError::SpawnFailed { .. } | CliRunnerError::IoFailed { .. } => RestError {
            code: "RUNTIME_INTERNAL".to_string(),
            message: err.to_string(),
            source_module: "domain-local-runtime".to_string(),
            source_kind: "Internal".to_string(),
            retriable: true,
            hint: "Verify the CLI binary is installed on PATH and worktree_path is accessible"
                .to_string(),
        },
    }
}

/// `GET /api/v1/runtime/host/capabilities` — 探测宿主沙盒与 CLI 工具可用性
pub async fn get_host_capabilities(
    headers: HeaderMap,
) -> Result<Json<RestResponse<Value>>, RestError> {
    let _tenant_id = parse_uuid_header(&headers, HEADER_TENANT_ID)?.ok_or_else(|| {
        RestError::unauthenticated("missing x-star-tenant-id header for host capabilities probe")
    })?;
    let caps = probe_host_sandbox_capabilities();
    Ok(Json(RestResponse::ok(json!(caps))))
}

/// `POST /api/v1/runtime/cli/exec` — 通过 `NativeCliRunner` 执行受控白名单原生 CLI
pub async fn exec_native_cli(
    headers: HeaderMap,
    Json(req): Json<ExecNativeCliRequest>,
) -> Result<Json<RestResponse<Value>>, RestError> {
    let actor = resolve_actor_context(&headers, req.tenant_id, req.user_id)?;

    let worktree_path = req.worktree_path.trim();
    if worktree_path.is_empty() || has_path_traversal(worktree_path) {
        return Err(RestError::validation(
            "worktree_path must be non-empty and must not contain '..' or null bytes",
            "provide a valid worktree_path without path traversal",
        ));
    }

    let binary = AllowedCliBinary::parse(&req.binary).map_err(map_cli_runner_error)?;

    let exec_req = CliExecRequest {
        tenant_id: TenantId(actor.tenant_id),
        binary,
        args: req.args,
        cwd: worktree_path.to_string(),
        timeout_ms: req.timeout_ms.unwrap_or(DEFAULT_CLI_TIMEOUT_MS),
    };

    let runner = NativeCliRunner::new();
    let output = runner
        .execute(exec_req)
        .await
        .map_err(map_cli_runner_error)?;

    Ok(Json(RestResponse::ok(json!({
        "tenant_id": actor.tenant_id,
        "binary": binary.as_str(),
        "worktree_path": worktree_path,
        "exit_code": output.exit_code,
        "success": output.success,
        "stdout": output.stdout,
        "stderr": output.stderr,
        "duration_ms": output.duration_ms,
    }))))
}

pub(super) fn has_path_traversal(raw_path: &str) -> bool {
    if raw_path.contains('\0') {
        return true;
    }
    raw_path.replace('\\', "/").split('/').any(|seg| seg == "..")
}

fn map_approval_store_error(actor_tenant_id: Uuid, err: String) -> RestError {
    if err.contains("tenant mismatch") {
        RuntimeError::CrossTenantDenied(TenantId(actor_tenant_id), TenantId(Uuid::nil())).into()
    } else if err.contains("not found") {
        RuntimeError::NotFound(err).into()
    } else if err.contains("session mismatch")
        || err.contains("tool mismatch")
        || err.contains("target path mismatch")
        || err.contains("token mismatch")
        || err.contains("invalid approval token")
        || err.contains("unknown approval token")
    {
        RuntimeError::PermissionDenied.into()
    } else {
        RuntimeError::Conflict(err).into()
    }
}

fn resolve_approval_actor(
    headers: &HeaderMap,
    body_tenant_id: Option<Uuid>,
    body_user_id: Option<Uuid>,
) -> Result<ActorContext, RestError> {
    let header_tenant = parse_uuid_header(headers, HEADER_TENANT_ID)?;
    let target_tenant = match (header_tenant, body_tenant_id) {
        (_, Some(bt)) => bt,
        (Some(ht), None) => ht,
        (None, None) => {
            return Err(RestError::unauthenticated(
                "missing x-star-tenant-id header for approval endpoint",
            ));
        }
    };
    resolve_actor_context(headers, target_tenant, body_user_id)
}


// Re-export extracted atomic host bridge handlers so existing callers stay unchanged.
pub use super::runtime_host_bridge::*;

/// `GET /api/v1/runtime/approvals` — 返回当前租户作用域下的审批票据与 Shadow Checkpoint 列表 (token 脱敏)
pub async fn list_approvals(
    State(state): State<Arc<RuntimeApiState>>,
    headers: HeaderMap,
) -> Result<Json<RestResponse<Value>>, RestError> {
    let tenant_id = parse_uuid_header(&headers, HEADER_TENANT_ID)?.ok_or_else(|| {
        RestError::unauthenticated("missing x-star-tenant-id header for approval listing")
    })?;

    let (ticket_ids, checkpoint_ids) = {
        let idx = state
            .approval_index
            .lock()
            .map_err(|_| RestError::internal("approval index poisoned", "retry request"))?;
        (
            idx.ticket_ids.iter().copied().collect::<Vec<_>>(),
            idx.checkpoint_ids.iter().copied().collect::<Vec<_>>(),
        )
    };

    let mut tickets: Vec<ApprovalTicketDto> = ticket_ids
        .into_iter()
        .filter_map(|id| state.approvals.get_ticket(tenant_id, id))
        .map(ApprovalTicketDto::from_redacted)
        .collect();
    tickets.sort_by(|a, b| b.created_at_ms.cmp(&a.created_at_ms));

    let mut checkpoints: Vec<ShadowCheckpointDto> = checkpoint_ids
        .into_iter()
        .filter_map(|id| state.approvals.get_checkpoint(tenant_id, id))
        .map(ShadowCheckpointDto::from)
        .collect();
    checkpoints.sort_by(|a, b| b.created_at_ms.cmp(&a.created_at_ms));

    Ok(Json(RestResponse::ok(json!({
        "tickets": tickets,
        "checkpoints": checkpoints,
    }))))
}

/// `POST /api/v1/runtime/approvals` — 执行审批与 Shadow Checkpoint 生命周期操作
pub async fn post_approval_action(
    State(state): State<Arc<RuntimeApiState>>,
    headers: HeaderMap,
    Json(req): Json<ApprovalActionRequest>,
) -> Result<Json<RestResponse<Value>>, RestError> {
    let actor = resolve_approval_actor(&headers, req.tenant_id, req.user_id)?;

    match req.action.trim() {
        "create" | "request" => {
            let tool = req.tool.as_deref().unwrap_or("").trim();
            let target_path = req.target_path.as_deref().unwrap_or("").trim();
            let reason = req.reason.as_deref().unwrap_or("").trim();
            if tool.is_empty() || target_path.is_empty() || reason.is_empty() {
                return Err(RestError::validation(
                    "tool, targetPath, and reason are required",
                    "provide non-empty tool, targetPath, and reason",
                ));
            }
            if has_path_traversal(target_path) {
                return Err(RestError::validation(
                    "targetPath must not contain '..' or null bytes",
                    "provide a safe relative or normalized path without '..'",
                ));
            }
            let worktree_path = req
                .worktree_path
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .unwrap_or(".");
            if has_path_traversal(worktree_path) {
                return Err(RestError::validation(
                    "worktreePath must not contain '..' or null bytes",
                    "provide a safe worktreePath without '..'",
                ));
            }

            let session_id = req.session_id.unwrap_or_else(Uuid::new_v4);
            let ttl_ms = req
                .ttl_ms
                .unwrap_or(DEFAULT_APPROVAL_TTL_MS)
                .min(MAX_APPROVAL_TTL_MS);

            let ticket = state.approvals.request_approval(
                actor.tenant_id,
                session_id,
                tool,
                target_path,
                reason,
                ttl_ms,
            );

            let git_ref = req.git_ref.as_deref().unwrap_or("").trim();
            let checkpoint = if !git_ref.is_empty() || req.create_checkpoint == Some(true) {
                let label = req
                    .label
                    .as_deref()
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                    .map(ToString::to_string)
                    .unwrap_or_else(|| format!("{tool}: {target_path}"));
                let resolved_ref =
                    resolve_shadow_git_ref(worktree_path, git_ref, session_id, &label);
                let cp = state.approvals.record_shadow_checkpoint(
                    actor.tenant_id,
                    session_id,
                    worktree_path,
                    resolved_ref,
                    label,
                );
                Some(cp)
            } else {
                None
            };

            {
                let mut idx = state
                    .approval_index
                    .lock()
                    .map_err(|_| RestError::internal("approval index poisoned", "retry request"))?;
                idx.record_ticket(ticket.ticket_id);
                if let Some(ref cp) = checkpoint {
                    idx.record_checkpoint(cp.checkpoint_id);
                }
            }

            Ok(Json(RestResponse::ok(json!({
                "ticket": ApprovalTicketDto::from_redacted(ticket),
                "checkpoint": checkpoint.map(ShadowCheckpointDto::from),
            }))))
        }
        "approve" => {
            let ticket_id = req.ticket_id.ok_or_else(|| {
                RestError::validation("ticketId is required", "provide a valid ticketId UUID")
            })?;
            let raw_worktree = req
                .worktree_path
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty());
            if let Some(wt) = raw_worktree {
                if has_path_traversal(wt) {
                    return Err(RestError::validation(
                        "worktreePath must not contain '..' or null bytes",
                        "provide a safe worktreePath without '..'",
                    ));
                }
            }
            let token = state
                .approvals
                .approve_ticket(actor.tenant_id, ticket_id)
                .map_err(|e| map_approval_store_error(actor.tenant_id, e))?;
            let ticket = state
                .approvals
                .get_ticket(actor.tenant_id, ticket_id)
                .ok_or_else(|| {
                    RuntimeError::NotFound(format!("approval ticket not found: {ticket_id}"))
                })?;

            let git_ref = req.git_ref.as_deref().unwrap_or("").trim();
            let checkpoint = if raw_worktree.is_some()
                || !git_ref.is_empty()
                || req.create_checkpoint == Some(true)
            {
                let worktree_path = raw_worktree.unwrap_or(".");
                let label = req
                    .label
                    .as_deref()
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                    .map(ToString::to_string)
                    .unwrap_or_else(|| format!("{}: {}", ticket.tool, ticket.target_path));
                let resolved_ref =
                    resolve_shadow_git_ref(worktree_path, git_ref, ticket.session_id, &label);
                let cp = state.approvals.record_shadow_checkpoint(
                    actor.tenant_id,
                    ticket.session_id,
                    worktree_path,
                    resolved_ref,
                    label,
                );
                state
                    .approval_index
                    .lock()
                    .map_err(|_| RestError::internal("approval index poisoned", "retry request"))?
                    .record_checkpoint(cp.checkpoint_id);
                Some(cp)
            } else {
                None
            };

            Ok(Json(RestResponse::ok(json!({
                "ticket": ApprovalTicketDto::from_redacted(ticket),
                "oneTimeToken": token,
                "checkpoint": checkpoint.map(ShadowCheckpointDto::from),
            }))))
        }
        "reject" => {
            let ticket_id = req.ticket_id.ok_or_else(|| {
                RestError::validation("ticketId is required", "provide a valid ticketId UUID")
            })?;
            let ticket = state
                .approvals
                .reject_ticket(actor.tenant_id, ticket_id)
                .map_err(|e| map_approval_store_error(actor.tenant_id, e))?;

            Ok(Json(RestResponse::ok(json!({
                "ticket": ApprovalTicketDto::from_redacted(ticket),
            }))))
        }
        "consume" => {
            let token = req
                .one_time_token
                .as_deref()
                .or(req.token.as_deref())
                .unwrap_or("")
                .trim();
            let session_id = req.session_id.ok_or_else(|| {
                RestError::validation("sessionId is required", "provide a valid sessionId UUID")
            })?;
            let tool = req.tool.as_deref().unwrap_or("").trim();
            let target_path = req.target_path.as_deref().unwrap_or("").trim();

            if token.is_empty() || tool.is_empty() || target_path.is_empty() {
                return Err(RestError::validation(
                    "token, sessionId, tool, and targetPath are required",
                    "provide token, sessionId, tool, and targetPath",
                ));
            }
            if has_path_traversal(target_path) {
                return Err(RestError::validation(
                    "targetPath must not contain '..' or null bytes",
                    "provide a safe targetPath without '..'",
                ));
            }

            state
                .approvals
                .consume_token(actor.tenant_id, session_id, tool, target_path, token)
                .map_err(|e| map_approval_store_error(actor.tenant_id, e))?;

            let ticket = req
                .ticket_id
                .and_then(|id| state.approvals.get_ticket(actor.tenant_id, id))
                .map(ApprovalTicketDto::from_redacted);

            Ok(Json(RestResponse::ok(json!({
                "ticket": ticket,
                "consumed": true,
            }))))
        }
        "rollback" => {
            let checkpoint_id = req.checkpoint_id.ok_or_else(|| {
                RestError::validation(
                    "checkpointId is required",
                    "provide a valid checkpointId UUID",
                )
            })?;
            let checkpoint = state
                .approvals
                .mark_rolled_back(actor.tenant_id, checkpoint_id)
                .map_err(|e| map_approval_store_error(actor.tenant_id, e))?;
            let git_ref_verified = GitShadowExecutor::verify_shadow_ref(
                std::path::Path::new(&checkpoint.worktree_path),
                &checkpoint.git_ref,
            )
            .ok();

            Ok(Json(RestResponse::ok(json!({
                "checkpoint": ShadowCheckpointDto::from(checkpoint),
                "gitRefVerified": git_ref_verified,
            }))))
        }
        other => Err(RestError::validation(
            format!("unsupported approval action: {other}"),
            "action must be one of create, approve, reject, consume, rollback",
        )),
    }
}

fn is_safe_shadow_ref(git_ref: &str) -> bool {
    !git_ref.is_empty()
        && git_ref.len() <= 256
        && !git_ref.starts_with('-')
        && !git_ref.contains("..")
        && git_ref
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'.' | b'/' | b'-'))
}

fn resolve_shadow_git_ref(
    worktree_path: &str,
    requested_git_ref: &str,
    session_id: Uuid,
    label: &str,
) -> String {
    if let Ok(oid) =
        GitShadowExecutor::capture_shadow_ref(std::path::Path::new(worktree_path), label)
    {
        return oid;
    }
    if is_safe_shadow_ref(requested_git_ref) {
        requested_git_ref.to_string()
    } else {
        format!("refs/star/shadow/{session_id}")
    }
}

#[derive(Debug, Deserialize)]
struct StageHotUpdateBody {
    version: String,
    sha256: String,
    staged_path: String,
}

#[derive(Debug, Deserialize, Default)]
struct ApplyHotUpdateBody {
    #[serde(default)]
    force: bool,
    backup_path: Option<String>,
}

#[derive(Debug, Deserialize)]
struct RollbackHotUpdateBody {
    reason: String,
}

fn live_active_runtime_tasks(state: &RuntimeApiState) -> Result<usize, RestError> {
    let ecs = state
        .ecs
        .lock()
        .map_err(|_| RestError::internal("ecs lock poisoned", "retry request"))?;
    Ok(ecs.world.agent_ids().len())
}

fn map_hot_update_error(err: HotUpdateError) -> RestError {
    match err {
        HotUpdateError::DeferredActiveTasks { active_tasks } => RuntimeError::Conflict(format!(
            "UPDATE_DEFERRED_ACTIVE_TASKS: 热更新已暂存，当前仍有 {active_tasks} 个 Runtime 任务运行中，将在任务完成后自动热更新"
        ))
        .into(),
        HotUpdateError::InvalidTransition(msg) => {
            RuntimeError::Conflict(format!("INVALID_HOT_UPDATE_STATE: {msg}")).into()
        }
        HotUpdateError::InvalidVersion(msg)
        | HotUpdateError::InvalidSha256(msg)
        | HotUpdateError::InvalidStagingPath(msg) => {
            RestError::validation("INVALID_HOT_UPDATE_INPUT", msg)
        }
    }
}

async fn get_hot_update_status(
    State(state): State<Arc<RuntimeApiState>>,
) -> Result<Json<RestResponse<Value>>, RestError> {
    let mut coord = state
        .hot_update
        .lock()
        .map_err(|_| RestError::internal("hot_update lock poisoned", "retry request"))?;
    let active_tasks = live_active_runtime_tasks(&state)?;
    let snapshot = coord.on_active_tasks_changed(active_tasks);
    Ok(Json(RestResponse::ok(json!(snapshot))))
}

async fn stage_hot_update(
    State(state): State<Arc<RuntimeApiState>>,
    Json(body): Json<StageHotUpdateBody>,
) -> Result<Json<RestResponse<Value>>, RestError> {
    let mut coord = state
        .hot_update
        .lock()
        .map_err(|_| RestError::internal("hot_update lock poisoned", "retry request"))?;
    let active_tasks = live_active_runtime_tasks(&state)?;
    let snapshot = coord
        .stage_update(&body.version, &body.sha256, &body.staged_path, active_tasks)
        .map_err(map_hot_update_error)?;
    Ok(Json(RestResponse::ok(json!(snapshot))))
}

async fn apply_hot_update(
    State(state): State<Arc<RuntimeApiState>>,
    Json(body): Json<ApplyHotUpdateBody>,
) -> Result<Json<RestResponse<Value>>, RestError> {
    let mut coord = state
        .hot_update
        .lock()
        .map_err(|_| RestError::internal("hot_update lock poisoned", "retry request"))?;
    let active_tasks = live_active_runtime_tasks(&state)?;
    let snapshot = coord
        .begin_apply(active_tasks, body.force, body.backup_path)
        .map_err(map_hot_update_error)?;
    Ok(Json(RestResponse::ok(json!(snapshot))))
}

async fn rollback_hot_update(
    State(state): State<Arc<RuntimeApiState>>,
    Json(body): Json<RollbackHotUpdateBody>,
) -> Result<Json<RestResponse<Value>>, RestError> {
    let mut coord = state
        .hot_update
        .lock()
        .map_err(|_| RestError::internal("hot_update lock poisoned", "retry request"))?;
    let snapshot = coord
        .rollback(&body.reason)
        .map_err(map_hot_update_error)?;
    Ok(Json(RestResponse::ok(json!(snapshot))))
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

    #[tokio::test]
    async fn approvals_lifecycle_and_token_redaction() {
        let app = test_app();
        let tenant_id = Uuid::new_v4();
        let session_id = Uuid::new_v4();

        // 1. Missing x-star-tenant-id fails closed with 401
        let unauth_req = Request::builder()
            .method("GET")
            .uri("/api/v1/runtime/approvals")
            .body(Body::empty())
            .unwrap();
        let (status, _) = read_json(app.clone().oneshot(unauth_req).await.unwrap()).await;
        assert_eq!(status, StatusCode::UNAUTHORIZED);

        // 2. Create ticket + shadow checkpoint
        let create_req = Request::builder()
            .method("POST")
            .uri("/api/v1/runtime/approvals")
            .header("content-type", "application/json")
            .header("x-star-tenant-id", tenant_id.to_string())
            .body(Body::from(
                json!({
                    "action": "create",
                    "sessionId": session_id,
                    "tool": "delete_file",
                    "targetPath": "src/legacy.rs",
                    "reason": "Remove deprecated file",
                    "gitRef": "refs/star-shadow/test",
                    "worktreePath": "D:/Star/.wt-n15-1"
                })
                .to_string(),
            ))
            .unwrap();
        let (status, create_body) = read_json(app.clone().oneshot(create_req).await.unwrap()).await;
        assert_eq!(status, StatusCode::OK);
        let ticket_id = create_body["data"]["ticket"]["ticketId"]
            .as_str()
            .expect("ticketId should be present");
        let checkpoint_id = create_body["data"]["checkpoint"]["checkpointId"]
            .as_str()
            .expect("checkpointId should be present");
        assert_eq!(create_body["data"]["ticket"]["status"], "pending");
        assert!(create_body["data"]["ticket"]["oneTimeToken"].is_null());

        // 3. Approve ticket -> returns oneTimeToken
        let approve_req = Request::builder()
            .method("POST")
            .uri("/api/v1/runtime/approvals")
            .header("content-type", "application/json")
            .header("x-star-tenant-id", tenant_id.to_string())
            .body(Body::from(
                json!({
                    "action": "approve",
                    "ticketId": ticket_id,
                })
                .to_string(),
            ))
            .unwrap();
        let (status, approve_body) =
            read_json(app.clone().oneshot(approve_req).await.unwrap()).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(approve_body["data"]["ticket"]["status"], "approved");
        assert!(approve_body["data"]["ticket"]["oneTimeToken"].is_null());
        let token = approve_body["data"]["oneTimeToken"]
            .as_str()
            .expect("oneTimeToken should be issued on approve")
            .to_string();
        assert!(token.starts_with("appr_"));

        // 4. GET /approvals returns tickets & checkpoints with oneTimeToken redacted
        let list_req = Request::builder()
            .method("GET")
            .uri("/api/v1/runtime/approvals")
            .header("x-star-tenant-id", tenant_id.to_string())
            .body(Body::empty())
            .unwrap();
        let (status, list_body) = read_json(app.clone().oneshot(list_req).await.unwrap()).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(list_body["data"]["tickets"].as_array().unwrap().len(), 1);
        assert!(list_body["data"]["tickets"][0]["oneTimeToken"].is_null());
        assert_eq!(
            list_body["data"]["checkpoints"].as_array().unwrap().len(),
            1
        );

        // 5. Consume token once, replay fails with 409
        let consume_req = Request::builder()
            .method("POST")
            .uri("/api/v1/runtime/approvals")
            .header("content-type", "application/json")
            .header("x-star-tenant-id", tenant_id.to_string())
            .body(Body::from(
                json!({
                    "action": "consume",
                    "ticketId": ticket_id,
                    "sessionId": session_id,
                    "tool": "delete_file",
                    "targetPath": "src/legacy.rs",
                    "token": token,
                })
                .to_string(),
            ))
            .unwrap();
        let (status, consume_body) =
            read_json(app.clone().oneshot(consume_req).await.unwrap()).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(consume_body["data"]["consumed"], true);
        assert_eq!(consume_body["data"]["ticket"]["status"], "consumed");

        let replay_req = Request::builder()
            .method("POST")
            .uri("/api/v1/runtime/approvals")
            .header("content-type", "application/json")
            .header("x-star-tenant-id", tenant_id.to_string())
            .body(Body::from(
                json!({
                    "action": "consume",
                    "ticketId": ticket_id,
                    "sessionId": session_id,
                    "tool": "delete_file",
                    "targetPath": "src/legacy.rs",
                    "token": token,
                })
                .to_string(),
            ))
            .unwrap();
        let (status, _) = read_json(app.clone().oneshot(replay_req).await.unwrap()).await;
        assert_eq!(status, StatusCode::CONFLICT);

        // 6. Rollback checkpoint
        let rollback_req = Request::builder()
            .method("POST")
            .uri("/api/v1/runtime/approvals")
            .header("content-type", "application/json")
            .header("x-star-tenant-id", tenant_id.to_string())
            .body(Body::from(
                json!({
                    "action": "rollback",
                    "checkpointId": checkpoint_id,
                })
                .to_string(),
            ))
            .unwrap();
        let (status, rollback_body) =
            read_json(app.clone().oneshot(rollback_req).await.unwrap()).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(rollback_body["data"]["checkpoint"]["rolledBack"], true);

        // 7. Reject flow on a second ticket
        let create_req_2 = Request::builder()
            .method("POST")
            .uri("/api/v1/runtime/approvals")
            .header("content-type", "application/json")
            .header("x-star-tenant-id", tenant_id.to_string())
            .body(Body::from(
                json!({
                    "action": "create",
                    "tool": "git_reset_hard",
                    "targetPath": "src/main.rs",
                    "reason": "Reset file"
                })
                .to_string(),
            ))
            .unwrap();
        let (status, create_body_2) =
            read_json(app.clone().oneshot(create_req_2).await.unwrap()).await;
        assert_eq!(status, StatusCode::OK);
        let ticket_id_2 = create_body_2["data"]["ticket"]["ticketId"]
            .as_str()
            .unwrap();

        let reject_req = Request::builder()
            .method("POST")
            .uri("/api/v1/runtime/approvals")
            .header("content-type", "application/json")
            .header("x-star-tenant-id", tenant_id.to_string())
            .body(Body::from(
                json!({
                    "action": "reject",
                    "ticketId": ticket_id_2,
                })
                .to_string(),
            ))
            .unwrap();
        let (status, reject_body) = read_json(app.oneshot(reject_req).await.unwrap()).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(reject_body["data"]["ticket"]["status"], "rejected");
    }

    #[tokio::test]
    async fn approvals_cross_tenant_rejected_with_403() {
        let app = test_app();
        let tenant_a = Uuid::new_v4();
        let tenant_b = Uuid::new_v4();

        // Create ticket as tenant A
        let create_req = Request::builder()
            .method("POST")
            .uri("/api/v1/runtime/approvals")
            .header("content-type", "application/json")
            .header("x-star-tenant-id", tenant_a.to_string())
            .body(Body::from(
                json!({
                    "action": "create",
                    "tool": "delete_file",
                    "targetPath": "src/protected.rs",
                    "reason": "Test isolation",
                    "gitRef": "refs/star-shadow/a"
                })
                .to_string(),
            ))
            .unwrap();
        let (status, create_body) = read_json(app.clone().oneshot(create_req).await.unwrap()).await;
        assert_eq!(status, StatusCode::OK);
        let ticket_id = create_body["data"]["ticket"]["ticketId"].as_str().unwrap();
        let checkpoint_id = create_body["data"]["checkpoint"]["checkpointId"]
            .as_str()
            .unwrap();

        // Tenant B cannot approve Tenant A's ticket -> 403
        let cross_approve = Request::builder()
            .method("POST")
            .uri("/api/v1/runtime/approvals")
            .header("content-type", "application/json")
            .header("x-star-tenant-id", tenant_b.to_string())
            .body(Body::from(
                json!({
                    "action": "approve",
                    "ticketId": ticket_id,
                })
                .to_string(),
            ))
            .unwrap();
        let (status, body) = read_json(app.clone().oneshot(cross_approve).await.unwrap()).await;
        assert_eq!(status, StatusCode::FORBIDDEN);
        assert_eq!(body["error"]["code"], "RUNTIME_CROSS_TENANT_DENIED");

        // Tenant B cannot rollback Tenant A's checkpoint -> 403
        let cross_rollback = Request::builder()
            .method("POST")
            .uri("/api/v1/runtime/approvals")
            .header("content-type", "application/json")
            .header("x-star-tenant-id", tenant_b.to_string())
            .body(Body::from(
                json!({
                    "action": "rollback",
                    "checkpointId": checkpoint_id,
                })
                .to_string(),
            ))
            .unwrap();
        let (status, body) = read_json(app.clone().oneshot(cross_rollback).await.unwrap()).await;
        assert_eq!(status, StatusCode::FORBIDDEN);
        assert_eq!(body["error"]["code"], "RUNTIME_CROSS_TENANT_DENIED");

        // Header/body tenant_id mismatch -> 403
        let mismatch_req = Request::builder()
            .method("POST")
            .uri("/api/v1/runtime/approvals")
            .header("content-type", "application/json")
            .header("x-star-tenant-id", tenant_b.to_string())
            .body(Body::from(
                json!({
                    "action": "create",
                    "tenantId": tenant_a,
                    "tool": "delete_file",
                    "targetPath": "src/x.rs",
                    "reason": "Mismatch"
                })
                .to_string(),
            ))
            .unwrap();
        let (status, body) = read_json(app.oneshot(mismatch_req).await.unwrap()).await;
        assert_eq!(status, StatusCode::FORBIDDEN);
        assert_eq!(body["error"]["code"], "RUNTIME_CROSS_TENANT_DENIED");
    }

    #[tokio::test]
    async fn approvals_real_git_shadow_capture_and_virtual_fallback() {
        let app = test_app();
        let tenant_id = Uuid::new_v4();
        let session_id = Uuid::new_v4();

        // 1. Virtual / non-existent worktreePath falls back to logical refs/star/shadow/<session_id>
        let virtual_req = Request::builder()
            .method("POST")
            .uri("/api/v1/runtime/approvals")
            .header("content-type", "application/json")
            .header("x-star-tenant-id", tenant_id.to_string())
            .body(Body::from(
                json!({
                    "action": "create",
                    "sessionId": session_id,
                    "tool": "edit_file",
                    "targetPath": "src/lib.rs",
                    "reason": "Virtual fallback check",
                    "worktreePath": "Z:/non-existent-virtual-worktree",
                    "createCheckpoint": true
                })
                .to_string(),
            ))
            .unwrap();
        let (status, virtual_body) =
            read_json(app.clone().oneshot(virtual_req).await.unwrap()).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(
            virtual_body["data"]["checkpoint"]["gitRef"],
            format!("refs/star/shadow/{session_id}")
        );

        // 2. Real git repo on disk captures a real 40/64-hex SHA and verifies on rollback
        let repo_dir = std::env::temp_dir().join(format!("star-rest-git-{}", Uuid::new_v4()));
        std::fs::create_dir_all(&repo_dir).expect("create temp git repo dir");
        for args in [
            vec!["init"],
            vec!["config", "user.name", "Star Test"],
            vec!["config", "user.email", "star-test@example.com"],
        ] {
            let out = std::process::Command::new("git")
                .arg("-C")
                .arg(&repo_dir)
                .args(&args)
                .output()
                .expect("run git setup");
            assert!(out.status.success());
        }
        std::fs::write(repo_dir.join("file.txt"), "hello\n").expect("write file");
        let add_out = std::process::Command::new("git")
            .arg("-C")
            .arg(&repo_dir)
            .args(["add", "file.txt"])
            .output()
            .expect("git add");
        assert!(add_out.status.success());
        let commit_out = std::process::Command::new("git")
            .arg("-C")
            .arg(&repo_dir)
            .args(["commit", "-m", "init"])
            .output()
            .expect("git commit");
        assert!(commit_out.status.success());

        let repo_str = repo_dir.to_string_lossy().to_string();
        let real_create = Request::builder()
            .method("POST")
            .uri("/api/v1/runtime/approvals")
            .header("content-type", "application/json")
            .header("x-star-tenant-id", tenant_id.to_string())
            .body(Body::from(
                json!({
                    "action": "create",
                    "sessionId": session_id,
                    "tool": "edit_file",
                    "targetPath": "file.txt",
                    "reason": "Real git capture check",
                    "worktreePath": repo_str,
                    "createCheckpoint": true
                })
                .to_string(),
            ))
            .unwrap();
        let (status, real_body) = read_json(app.clone().oneshot(real_create).await.unwrap()).await;
        assert_eq!(status, StatusCode::OK);
        let captured_ref = real_body["data"]["checkpoint"]["gitRef"]
            .as_str()
            .expect("captured gitRef");
        assert!(
            (captured_ref.len() == 40 || captured_ref.len() == 64)
                && captured_ref.bytes().all(|b| b.is_ascii_hexdigit()),
            "expected real git OID, got {captured_ref}"
        );

        let cp_id = real_body["data"]["checkpoint"]["checkpointId"]
            .as_str()
            .expect("checkpointId");
        let rollback_req = Request::builder()
            .method("POST")
            .uri("/api/v1/runtime/approvals")
            .header("content-type", "application/json")
            .header("x-star-tenant-id", tenant_id.to_string())
            .body(Body::from(
                json!({
                    "action": "rollback",
                    "checkpointId": cp_id
                })
                .to_string(),
            ))
            .unwrap();
        let (status, rollback_body) = read_json(app.oneshot(rollback_req).await.unwrap()).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(rollback_body["data"]["checkpoint"]["rolledBack"], true);
        assert_eq!(rollback_body["data"]["gitRefVerified"], true);

        let _ = std::fs::remove_dir_all(&repo_dir);
    }

    #[tokio::test]
    async fn hot_update_defers_while_ecs_agents_active() {
        let app = test_app();
        let tenant_id = Uuid::new_v4();
        let sha = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

        // Spawn 1 active agent in ECS runtime
        let spawn_req = Request::builder()
            .method("POST")
            .uri("/api/v1/runtime/ecs/spawn")
            .header("content-type", "application/json")
            .header("x-star-tenant-id", tenant_id.to_string())
            .body(Body::from(
                json!({
                    "tenant_id": tenant_id,
                    "agent_type": "SA-01",
                    "activate": true
                })
                .to_string(),
            ))
            .unwrap();
        let (spawn_status, _) = read_json(app.clone().oneshot(spawn_req).await.unwrap()).await;
        assert_eq!(spawn_status, StatusCode::OK);

        // Stage hot update while agent is active -> StagedWaitingIdle
        let stage_req = Request::builder()
            .method("POST")
            .uri("/api/v1/runtime/hot-update/stage")
            .header("content-type", "application/json")
            .body(Body::from(
                json!({
                    "version": "0.2.0",
                    "sha256": sha,
                    "staged_path": ".star-update-staging/star-0.2.0.exe"
                })
                .to_string(),
            ))
            .unwrap();
        let (stage_status, stage_body) =
            read_json(app.clone().oneshot(stage_req).await.unwrap()).await;
        assert_eq!(stage_status, StatusCode::OK);
        assert_eq!(stage_body["data"]["state"]["kind"], "staged_waiting_idle");
        assert_eq!(stage_body["data"]["active_tasks"], 1);

        // Apply without force -> 409 UPDATE_DEFERRED_ACTIVE_TASKS
        let apply_req = Request::builder()
            .method("POST")
            .uri("/api/v1/runtime/hot-update/apply")
            .header("content-type", "application/json")
            .body(Body::from(json!({ "force": false }).to_string()))
            .unwrap();
        let (apply_status, apply_body) =
            read_json(app.clone().oneshot(apply_req).await.unwrap()).await;
        assert_eq!(apply_status, StatusCode::CONFLICT);
        assert!(
            apply_body["error"]["message"]
                .as_str()
                .unwrap_or("")
                .contains("UPDATE_DEFERRED_ACTIVE_TASKS"),
            "unexpected conflict body: {apply_body}"
        );

        // GET status still reports staged_waiting_idle
        let get_req = Request::builder()
            .method("GET")
            .uri("/api/v1/runtime/hot-update")
            .body(Body::empty())
            .unwrap();
        let (get_status, get_body) = read_json(app.oneshot(get_req).await.unwrap()).await;
        assert_eq!(get_status, StatusCode::OK);
        assert_eq!(get_body["data"]["state"]["kind"], "staged_waiting_idle");
    }

    #[tokio::test]
    async fn host_capabilities_requires_tenant_header_and_returns_probe() {
        let app = test_app();

        // Missing x-star-tenant-id -> 401 UNAUTHENTICATED
        let unauth_req = Request::builder()
            .method("GET")
            .uri("/api/v1/runtime/host/capabilities")
            .body(Body::empty())
            .unwrap();
        let (status, body) = read_json(app.clone().oneshot(unauth_req).await.unwrap()).await;
        assert_eq!(status, StatusCode::UNAUTHORIZED);
        assert_eq!(body["error"]["code"], "UNAUTHENTICATED");

        // Valid tenant header -> 200 OK with HostSandboxCapabilities payload
        let tenant_id = Uuid::new_v4();
        let ok_req = Request::builder()
            .method("GET")
            .uri("/api/v1/runtime/host/capabilities")
            .header("x-star-tenant-id", tenant_id.to_string())
            .body(Body::empty())
            .unwrap();
        let (status, body) = read_json(app.oneshot(ok_req).await.unwrap()).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(body["data"]["git_available"], true);
        assert!(body["data"]["docker_available"].is_boolean());
        assert!(body["data"]["multipass_available"].is_boolean());
        assert!(body["data"]["wsl_available"].is_boolean());
        assert!(body["data"]["windows_sandbox_available"].is_boolean());
    }

    #[tokio::test]
    async fn cli_exec_rejects_cross_tenant_disallowed_binary_and_traversal() {
        let app = test_app();
        let header_tenant = Uuid::new_v4();
        let body_tenant = Uuid::new_v4();
        let manifest_dir = env!("CARGO_MANIFEST_DIR");

        // 1. Cross-tenant header mismatch -> 403 RUNTIME_CROSS_TENANT_DENIED
        let cross_req = Request::builder()
            .method("POST")
            .uri("/api/v1/runtime/cli/exec")
            .header("content-type", "application/json")
            .header("x-star-tenant-id", header_tenant.to_string())
            .body(Body::from(
                json!({
                    "tenant_id": body_tenant,
                    "binary": "git",
                    "args": ["--version"],
                    "worktree_path": manifest_dir,
                })
                .to_string(),
            ))
            .unwrap();
        let (status, body) = read_json(app.clone().oneshot(cross_req).await.unwrap()).await;
        assert_eq!(status, StatusCode::FORBIDDEN);
        assert_eq!(body["error"]["code"], "RUNTIME_CROSS_TENANT_DENIED");

        // 2. Disallowed binaries ("bash", "powershell") -> 403 RUNTIME_PERMISSION_DENIED
        for bad_bin in ["bash", "powershell", "/bin/sh"] {
            let bad_bin_req = Request::builder()
                .method("POST")
                .uri("/api/v1/runtime/cli/exec")
                .header("content-type", "application/json")
                .header("x-star-tenant-id", header_tenant.to_string())
                .body(Body::from(
                    json!({
                        "tenant_id": header_tenant,
                        "binary": bad_bin,
                        "args": ["-c", "echo pwned"],
                        "worktree_path": manifest_dir,
                    })
                    .to_string(),
                ))
                .unwrap();
            let (status, body) = read_json(app.clone().oneshot(bad_bin_req).await.unwrap()).await;
            assert!(
                status == StatusCode::FORBIDDEN || status == StatusCode::BAD_REQUEST,
                "expected 400 or 403 for disallowed binary '{bad_bin}', got {status}: {body}"
            );
            assert_eq!(body["error"]["code"], "RUNTIME_PERMISSION_DENIED");
        }

        // 3. Path traversal in worktree_path -> 400 VALIDATION_FAILED
        let traversal_req = Request::builder()
            .method("POST")
            .uri("/api/v1/runtime/cli/exec")
            .header("content-type", "application/json")
            .header("x-star-tenant-id", header_tenant.to_string())
            .body(Body::from(
                json!({
                    "tenant_id": header_tenant,
                    "binary": "git",
                    "args": ["--version"],
                    "worktree_path": "../escape",
                })
                .to_string(),
            ))
            .unwrap();
        let (status, body) = read_json(app.oneshot(traversal_req).await.unwrap()).await;
        assert_eq!(status, StatusCode::BAD_REQUEST);
        assert_eq!(body["error"]["code"], "VALIDATION_FAILED");
    }

    #[tokio::test]
    async fn cli_exec_runs_allowlisted_git_and_maps_error_statuses() {
        use axum::response::IntoResponse;

        let app = test_app();
        let tenant_id = Uuid::new_v4();
        let manifest_dir = env!("CARGO_MANIFEST_DIR");

        let exec_req = Request::builder()
            .method("POST")
            .uri("/api/v1/runtime/cli/exec")
            .header("content-type", "application/json")
            .header("x-star-tenant-id", tenant_id.to_string())
            .body(Body::from(
                json!({
                    "tenant_id": tenant_id,
                    "binary": "git",
                    "args": ["--version"],
                    "worktree_path": manifest_dir,
                    "timeout_ms": 5000,
                })
                .to_string(),
            ))
            .unwrap();
        let (status, body) = read_json(app.oneshot(exec_req).await.unwrap()).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(body["data"]["binary"], "git");
        assert_eq!(body["data"]["success"], true);
        assert_eq!(body["data"]["exit_code"], 0);
        assert!(body["data"]["stdout"]
            .as_str()
            .unwrap_or("")
            .to_lowercase()
            .contains("git version"));

        assert_eq!(
            map_cli_runner_error(CliRunnerError::InvalidCwd("missing".into()))
                .into_response()
                .status(),
            StatusCode::BAD_REQUEST
        );
        assert_eq!(
            map_cli_runner_error(CliRunnerError::DisallowedBinary("bash".into()))
                .into_response()
                .status(),
            StatusCode::FORBIDDEN
        );
        assert_eq!(
            map_cli_runner_error(CliRunnerError::TimedOut {
                binary: "git".into(),
                timeout_ms: 100,
            })
            .into_response()
            .status(),
            StatusCode::REQUEST_TIMEOUT
        );
        assert_eq!(
            map_cli_runner_error(CliRunnerError::SpawnFailed {
                binary: "codex".into(),
                source: std::io::Error::new(std::io::ErrorKind::NotFound, "not found"),
            })
            .into_response()
            .status(),
            StatusCode::INTERNAL_SERVER_ERROR
        );
    }
}
