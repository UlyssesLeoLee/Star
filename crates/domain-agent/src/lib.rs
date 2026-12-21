//! @cypher schema=1 source_sha256=8fa89a8569560c811f4f51a13c53d18d344036421fff3046e579e336c5ddf16a
//! MERGE (self:File {path:"crates/domain-agent/src/lib.rs"})
//! MERGE (execution_profile:Symbol {id:"crates/domain-agent/src/lib.rs::execution_profile",kind:"module"})
//! MERGE (engineering_loop:Symbol {id:"crates/domain-agent/src/lib.rs::engineering_loop",kind:"module"})
//! MERGE (self)-[:DEFINES]->(execution_profile)
//! MERGE (self)-[:DEFINES]->(engineering_loop)
//! @endcypher
//!
//! domain-agent crate
//!
//! 详细 spec: docs/specs/domain-agent-spec.md §4.2 / §24 Agent 适配层
//! 上游基本设计: docs/basic-design.md §2.1 / §4.2 / §7.4
//! 数据设计: docs/data-design.md §4.3 (`agent` schema)
//! API 设计: docs/api-design.md §3.7 (Agent CRUD + AgentSession 状态机)
//!
//! ## 职责
//!
//! Agent 一级领域对象 + AgentSession 14 状态机(§7.4,F-08 修正后)
//! - 适配 Codex / Claude Code / Gemini CLI / OpenAI Compatible / Local / Future
//! - Domain 不耦合 AI Provider SDK
//! - 12 强制点(§4.2.5,REQ-PERM-002)
//!
//! ## 关键不变量(INV-AGT-01~10)
//!
//! - INV-AGT-01:14 状态机严格迁移(§7.4 接口稳定承诺 #8)
//! - INV-AGT-02:1 AgentSession ↔ 1 Active Worktree(REQ-DEV-003)
//! - INV-AGT-03:1 Worktree → N AgentSession(REQ-DEV-002)
//! - INV-AGT-04:Domain 不耦合 Provider SDK(§4.2.4)
//! - INV-AGT-05:12 强制点由 Application 强加(§4.2.5,REQ-PERM-002)
//! - INV-AGT-07:Agent 必带 tenant_id(security §3.1)
//! - INV-AGT-08:CRASHED 由 Local Runtime 上报(§4.2.3)
//!
//! ## 状态机(14 状态,M07-AG-01 必做)
//!
//! - 启动:Created → Starting → Running
//! - Tool 循环:Running → WaitingTool → ToolRunning → ToolCompleted → Running
//! - Feedback 循环:Running → WaitingFeedback → FeedbackReceived → Running
//! - 验证:Running → Validating → Completed | Failed
//! - 异常:任何活跃态 → Aborted / Crashed / Timeout
//!
//! Lead 责任: agent Lead

use std::collections::HashMap;
use std::sync::{Arc, RwLock};

use async_trait::async_trait;
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
pub use star_context::ActorContext;
use thiserror::Error;
use uuid::Uuid;

// =====================================================================
// ID 类型(本 crate 内强类型)
// =====================================================================

define_uuid_id!(AgentId);
define_uuid_id!(AgentSessionId);
define_uuid_id!(AgentPolicyTemplateId);
// ULYS-207 PI-9 W4 P-B: TenantId 跨 crate 公开 (SteeringSinkBridge 测试需要从
// domain_comment 构造 TenantId). 手写 pub struct 而非 macro,因为 `pub define_uuid_id!`
// 在 macro_rules 1.x 不允许。生成的 struct 字段保持与 macro 一致。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(transparent)]
/// 领域强类型租户 ID(ULYS-207 PI-9 W4 P-B 公开)
pub struct TenantId(pub Uuid);

impl TenantId {
    /// 生成一个新的随机 ID
    pub fn new() -> Self {
        Self(Uuid::new_v4())
    }
    /// 返回内部原始的 `Uuid` 值
    pub fn as_uuid(&self) -> Uuid {
        self.0
    }
}

impl From<Uuid> for TenantId {
    fn from(u: Uuid) -> Self {
        Self(u)
    }
}

impl std::fmt::Display for TenantId {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}", self.0)
    }
}
define_uuid_id!(ProjectId);
define_uuid_id!(UserId);
define_uuid_id!(WorktreeId);
define_uuid_id!(WorkItemId);

// =====================================================================
// =====================================================================
// 14 状态机(§7.4,F-08 修正后)
// =====================================================================

/// AgentSession 14 状态(§7.4)
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum AgentSessionStatus {
    /// 0. 初始创建(尚未启动)
    Created,
    /// 1. 启动中(Local Runtime 接收指令)
    Starting,
    /// 2. 运行中(LLM 推理 / 工具调用循环)
    Running,
    /// 3. 等待工具执行(等子进程结果)
    WaitingTool,
    /// 4. 工具执行中
    ToolRunning,
    /// 5. 工具执行完成,等待 LLM 继续
    ToolCompleted,
    /// 6. 等待人工反馈(INV-N-07 关键突破抑制)
    WaitingFeedback,
    /// 7. 反馈已收到
    FeedbackReceived,
    /// 8. Validation 验证中
    Validating,
    /// 9. 验证通过,完成
    Completed,
    /// 10. 失败(Validation 不通过 / 业务错误)
    Failed,
    /// 11. 主动中止(用户/系统)
    Aborted,
    /// 12. 崩溃(INV-AGT-08:Local Runtime 上报)
    Crashed,
    /// 13. 超时
    Timeout,
}

impl AgentSessionStatus {
    /// 返回状态对应的字符串标识(用于持久化/API 序列化)
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Created => "CREATED",
            Self::Starting => "STARTING",
            Self::Running => "RUNNING",
            Self::WaitingTool => "WAITING_TOOL",
            Self::ToolRunning => "TOOL_RUNNING",
            Self::ToolCompleted => "TOOL_COMPLETED",
            Self::WaitingFeedback => "WAITING_FEEDBACK",
            Self::FeedbackReceived => "FEEDBACK_RECEIVED",
            Self::Validating => "VALIDATING",
            Self::Completed => "COMPLETED",
            Self::Failed => "FAILED",
            Self::Aborted => "ABORTED",
            Self::Crashed => "CRASHED",
            Self::Timeout => "TIMEOUT",
        }
    }

    /// 是否终态(Completed/Failed/Aborted/Crashed/Timeout)
    pub fn is_terminal(&self) -> bool {
        matches!(
            self,
            Self::Completed | Self::Failed | Self::Aborted | Self::Crashed | Self::Timeout
        )
    }

    /// 是否活跃态(需要 Local Runtime 心跳)
    pub fn is_active(&self) -> bool {
        !self.is_terminal() && *self != Self::Created
    }

    /// 触发通知(§12,INV-N-07 关键突破点)
    pub fn triggers_notification(&self) -> bool {
        matches!(self, Self::Failed | Self::Crashed | Self::Timeout)
    }
}

/// 14 状态机迁移表(§7.4)
/// 严格迁移:任何不在表中的迁移返回 InvalidTransition
pub fn check_status_transition(
    from: AgentSessionStatus,
    to: AgentSessionStatus,
) -> Result<(), AgentError> {
    use AgentSessionStatus::*;
    let allowed = matches!(
        (from, to),
        // 启动序列
        (Created, Starting)
            | (Starting, Running)
            | (Starting, Crashed) // 启动失败崩溃
            // Tool 循环
            | (Running, WaitingTool)
            | (WaitingTool, ToolRunning)
            | (ToolRunning, ToolCompleted)
            | (ToolCompleted, Running)
            | (ToolRunning, Running) // 工具直接返回(无 completed 中间态)
            | (ToolRunning, Crashed) // 工具进程崩溃
            // Feedback 循环
            | (Running, WaitingFeedback)
            | (WaitingFeedback, FeedbackReceived)
            | (FeedbackReceived, Running)
            // 验证
            | (Running, Validating)
            | (Validating, Completed)
            | (Validating, Failed)
            // 异常路径
            | (Running, Failed)
            | (Running, Aborted)
            | (Running, Crashed)
            | (Running, Timeout)
            | (Starting, Failed)
            | (Starting, Aborted)
            | (Starting, Timeout)
            | (WaitingTool, Aborted)
            | (WaitingTool, Timeout)
            | (ToolRunning, Aborted)
            | (WaitingFeedback, Aborted)
            | (WaitingFeedback, Timeout)
            | (Validating, Aborted)
    );
    if !allowed {
        return Err(AgentError::InvalidTransition {
            from: from.as_str().to_string(),
            to: to.as_str().to_string(),
        });
    }
    Ok(())
}

// =====================================================================
// UUID 强类型 ID 宏
// =====================================================================

#[macro_export]
/// 生成基于 UUID 的领域强类型 ID(结构体 + new/as_uuid/`From<Uuid>`/Display 实现)的声明宏
macro_rules! define_uuid_id {
    ($name:ident) => {
        #[derive(
            Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize,
        )]
        #[serde(transparent)]
        /// 领域强类型 ID(由 `define_uuid_id!` 宏统一生成)
        pub struct $name(pub Uuid);

        impl $name {
            /// 生成新的随机 ID 实例(由 `define_uuid_id!` 宏统一生成)
            pub fn new() -> Self {
                Self(Uuid::new_v4())
            }
            /// 返回内部原始 UUID 值(由 `define_uuid_id!` 宏统一生成)
            pub fn as_uuid(&self) -> Uuid {
                self.0
            }
        }

        impl From<Uuid> for $name {
            fn from(u: Uuid) -> Self {
                Self(u)
            }
        }

        impl std::fmt::Display for $name {
            fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
                write!(f, "{}", self.0)
            }
        }
    };
}

// =====================================================================
// 实体
// =====================================================================

/// Agent 适配器(§4.2.1,data-design §4.3)
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Agent {
    /// Agent 唯一标识
    pub id: AgentId,
    /// 所属租户
    pub tenant_id: TenantId,
    /// Agent 类型(Codex/ClaudeCode/GeminiCli 等)
    pub agent_type: AgentType,
    /// 底层 Provider 名称
    pub provider: String,
    /// Provider 版本号
    pub version: String,
    /// 支持的能力列表
    pub capabilities: Vec<String>,
    /// 关联的策略模板(可选)
    pub policy_template_id: Option<AgentPolicyTemplateId>,
    /// 是否启用
    pub enabled: bool,
    /// 创建时间
    pub created_at: DateTime<Utc>,
    /// 最近更新时间
    pub updated_at: DateTime<Utc>,
}

/// Agent 类型(§4.2.1)
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum AgentType {
    /// OpenAI Codex
    Codex,
    /// Anthropic Claude Code
    ClaudeCode,
    /// Google Gemini CLI
    GeminiCli,
    /// OpenAI 兼容协议的第三方 Provider
    OpenAiCompatible,
    /// 本地 Runtime
    Local,
    /// 预留扩展类型
    Future,
}

impl AgentType {
    /// 返回类型对应的字符串标识(用于持久化/API 序列化)
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Codex => "codex",
            Self::ClaudeCode => "claude_code",
            Self::GeminiCli => "gemini_cli",
            Self::OpenAiCompatible => "openai_compatible",
            Self::Local => "local",
            Self::Future => "future",
        }
    }
}

/// AgentSession 聚合根(§4.2.1,§24.1,data-design §4.3)
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AgentSession {
    /// 会话唯一标识
    pub id: AgentSessionId,
    /// 所属租户
    pub tenant_id: TenantId,
    /// 关联的 Agent
    pub agent_id: AgentId,
    /// 冗余存储的 Agent 类型(便于查询)
    pub agent_type: AgentType,
    /// 冗余存储的 Provider 名称
    pub provider: String,
    /// 冗余存储的 Provider 版本
    pub version: String,
    /// 绑定的 Worktree(INV-AGT-02:1 会话对应 1 活跃 Worktree)
    pub worktree_id: WorktreeId,
    /// 关联的工作项
    pub work_item_id: WorkItemId,
    /// 当前状态(14 状态机)
    pub status: AgentSessionStatus,
    /// 会话意图/任务描述
    pub intent: String,
    /// 关联的上下文包(可选)
    pub context_packet_id: Option<Uuid>,
    /// Agent 生成的执行计划(可选)
    pub plan: Option<String>,
    /// 决策记录 ID 列表
    pub decisions: Vec<Uuid>,
    /// 工具调用次数汇总(按工具名)
    pub tool_activity_summary: HashMap<String, u32>,
    /// 产生的变更集 ID 列表
    pub change_set_ids: Vec<Uuid>,
    /// 验证结果 ID 列表
    pub validation_result_ids: Vec<Uuid>,
    /// 已消费的反馈 ID 列表
    pub feedback_consumed_ids: Vec<Uuid>,
    /// 结果摘要(可选)
    pub result_summary: Option<String>,
    /// 追踪引用(可选)
    pub trace_reference: Option<String>,
    /// Token 统计(JSONB-like,简化为 HashMap)
    pub token_usage: HashMap<String, u64>,
    /// 成本摘要
    pub cost_summary: HashMap<String, f64>,
    /// 会话开始时间
    pub started_at: DateTime<Utc>,
    /// 会话结束时间(终态时设置)
    pub ended_at: Option<DateTime<Utc>>,
    /// 创建时间
    pub created_at: DateTime<Utc>,
    /// 最近更新时间
    pub updated_at: DateTime<Utc>,
    /// 乐观锁
    pub lock_version: u32,
}

/// Todo 条目状态（随会话重连/重开自动持久化并回灌上下文）
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AgentTodoStatus {
    /// 待执行
    Pending,
    /// 进行中
    InProgress,
    /// 已阻塞
    Blocked,
    /// 已完成
    Done,
}

/// Agent 任务 Todo 条目（用于断线重连 / 任务重开时无损恢复进度）
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AgentTodoItem {
    /// Todo 唯一标识
    pub id: String,
    /// 任务标题
    pub title: String,
    /// 当前状态
    pub status: AgentTodoStatus,
    /// 负责 Agent / Subagent 名称（可选）
    pub owner: Option<String>,
    /// 断点恢复备注（可选）
    pub checkpoint_note: Option<String>,
}

/// 会话重连 / 重开原因
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ReopenReason {
    /// 用户主动重开已完成或已中止的任务
    UserReopen,
    /// 网络/客户端断开后的自动重连
    NetworkReconnect,
    /// 存在未完成 Todo 触发断点续跑
    TodoResume,
    /// 崩溃/超时后的检查点恢复
    CheckpointRecovery,
}

/// 会话重连/重开检查点快照（供 LLM 上下文识别模块直接回灌）
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AgentSessionCheckpoint {
    /// 关联会话 ID
    pub session_id: AgentSessionId,
    /// 重连/重开原因
    pub reason: ReopenReason,
    /// 累计重连/重开次数
    pub reconnect_count: u64,
    /// 尚未完成的 Todo 列表
    pub pending_todos: Vec<AgentTodoItem>,
    /// 生成检查点时的时间
    pub captured_at: DateTime<Utc>,
}

impl AgentSession {
    /// 重连或重开已处于终态（或异常中断）的 AgentSession，保留所有未完成 Todo 并返回恢复检查点。
    ///
    /// - 仅允许从终态 (`Completed` / `Failed` / `Aborted` / `Crashed` / `Timeout`) 重开回 `Starting`；
    /// - 自动递增 `lock_version` 与 `token_usage["reconnect_count"]`，清空 `ended_at`；
    /// - 返回包含所有未完成 Todo 的 [`AgentSessionCheckpoint`]，可直接注入下一轮上下文。
    pub fn reopen_for_reconnect(
        &mut self,
        reason: ReopenReason,
        todos: &[AgentTodoItem],
    ) -> Result<AgentSessionCheckpoint, AgentError> {
        if !self.status.is_terminal() {
            return Err(AgentError::InvalidTransition {
                from: self.status.as_str().to_string(),
                to: AgentSessionStatus::Starting.as_str().to_string(),
            });
        }
        let now = Utc::now();
        self.status = AgentSessionStatus::Starting;
        self.ended_at = None;
        self.updated_at = now;
        self.lock_version = self.lock_version.saturating_add(1);
        let reconnect_count = {
            let entry = self
                .token_usage
                .entry("reconnect_count".to_string())
                .or_insert(0);
            *entry = entry.saturating_add(1);
            *entry
        };
        let pending_todos: Vec<AgentTodoItem> = todos
            .iter()
            .filter(|t| t.status != AgentTodoStatus::Done)
            .cloned()
            .collect();
        Ok(AgentSessionCheckpoint {
            session_id: self.id,
            reason,
            reconnect_count,
            pending_todos,
            captured_at: now,
        })
    }
}

/// AgentPolicy(§4.2.5,§24.3,12 强制点 + SRS-PI-BORROW-001 §4 FR-25 + ULYS-181 PI-5)
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AgentPolicy {
    /// 允许访问的仓库列表
    pub allowed_repositories: Vec<Uuid>,
    /// 允许访问的 Worktree 列表
    pub allowed_worktrees: Vec<WorktreeId>,
    /// 允许访问的路径(为空表示不限制)
    pub allowed_paths: Vec<String>,
    /// 禁止访问的路径(永远拒绝,见 enforce)
    pub forbidden_paths: Vec<String>,
    /// 允许调用的工具列表(为空表示不限制)
    pub allowed_tools: Vec<String>,
    /// 允许的命令类别
    pub allowed_command_categories: Vec<String>,
    /// 网络访问策略
    pub network_access: NetworkAccess,
    /// 密钥访问策略
    pub secret_access: SecretAccess,
    /// 最大运行时长(秒)
    pub max_runtime_seconds: u32,
    /// 最大上下文 Token 数
    pub max_context_tokens: u32,
    /// 最大可变更文件数
    pub max_change_files: u32,
    /// 最大可变更行数
    pub max_change_lines: u32,
    /// 是否强制要求代码评审
    pub require_review: bool,
    /// 是否强制要求测试
    pub require_test: bool,
    /// 是否强制要求人工审批
    pub require_approval: bool,
    /// 删除权限策略 (默认 Deny，防止 Agent / Subagent 误删代码、分支或用户数据)
    #[serde(default)]
    pub delete_policy: DeletePermissionPolicy,
    /// `PolicyHooks` 注入 (per SRS-PI-BORROW-001 §4 FR-25 + ULYS-181 PI-5).
    ///
    /// 运行时由 application 层注册, 序列化时**跳过**(hooks 不能从 JSON 反序列化,
    /// 必须运行时注入, per 守门 #11 缺标比错标). 老数据反序列化 = 空 hooks, 等价于
    /// FR-26 默认 conservative 行为.
    #[serde(skip, default)]
    pub policy_hooks: crate::policy_hooks::PolicyHooks,
}

impl AgentPolicy {
    /// 默认保守策略
    pub fn conservative() -> Self {
        Self {
            allowed_repositories: vec![],
            allowed_worktrees: vec![],
            allowed_paths: vec![],
            forbidden_paths: vec!["**/.env".to_string(), "**/secrets/**".to_string()],
            allowed_tools: vec!["read_file".to_string(), "grep".to_string()],
            allowed_command_categories: vec!["query".to_string()],
            network_access: NetworkAccess::Deny,
            secret_access: SecretAccess::None,
            max_runtime_seconds: 300,
            max_context_tokens: 32_000,
            max_change_files: 10,
            max_change_lines: 500,
            require_review: true,
            require_test: true,
            require_approval: true,
            delete_policy: DeletePermissionPolicy::Deny,
            // PI-5: 默认保守策略 = 0 hooks (per SRS-PI-BORROW-001 §4 FR-26).
            // 12 强制点由 application 层按需注入 (per ULYS-175 §"关键发现").
            policy_hooks: crate::policy_hooks::PolicyHooks::new(),
        }
    }

    /// 项目管理型总控 Agent (L0 PM Coordinator) 调优预设：
    /// - 大上下文预算 (160K tokens) 与长编排时长 (1800s)
    /// - 开放规划、任务拆解、子代理/蜂群派发与上下文压缩工具
    /// - 删除权限默认需要显式人工审批 (`RequireApproval`) 并注入 `DeleteGuardHook` 强制审计
    pub fn project_manager() -> Self {
        let delete_policy = DeletePermissionPolicy::RequireApproval;
        Self {
            allowed_repositories: vec![],
            allowed_worktrees: vec![],
            allowed_paths: vec![],
            forbidden_paths: vec![
                "**/.env".to_string(),
                "**/.env.*".to_string(),
                "**/secrets/**".to_string(),
                "**/.git/**".to_string(),
            ],
            allowed_tools: vec![
                "read_file".to_string(),
                "grep".to_string(),
                "list_tasks".to_string(),
                "update_wbs".to_string(),
                "spawn_subagent".to_string(),
                "dispatch_swarm".to_string(),
                "handoff".to_string(),
                "compact_context".to_string(),
                "request_approval".to_string(),
            ],
            allowed_command_categories: vec![
                "query".to_string(),
                "plan".to_string(),
                "orchestrate".to_string(),
                "verify".to_string(),
            ],
            network_access: NetworkAccess::Scoped,
            secret_access: SecretAccess::BrokerOnly,
            max_runtime_seconds: 1_800,
            max_context_tokens: 160_000,
            max_change_files: 30,
            max_change_lines: 2_000,
            require_review: true,
            require_test: true,
            require_approval: true,
            delete_policy: delete_policy.clone(),
            policy_hooks: crate::policy_hooks::PolicyHooks::new()
                .with_before(crate::policy_hooks::DeleteGuardHook::new(delete_policy)),
        }
    }

    /// 蜂群执行子代理 (L1 Swarm Worker) 调优预设：
    /// - 严格绑定 Worktree 与允许路径，禁止跨目录越权
    /// - 紧凑上下文预算 (64K tokens) 配合高频压缩
    /// - 默认禁止所有删除操作 (`DeletePermissionPolicy::Deny`)，并预置 `DeleteGuardHook`
    pub fn swarm_worker(allowed_worktrees: Vec<WorktreeId>, allowed_paths: Vec<String>) -> Self {
        let delete_policy = DeletePermissionPolicy::Deny;
        Self {
            allowed_repositories: vec![],
            allowed_worktrees,
            allowed_paths,
            forbidden_paths: vec![
                "**/.env".to_string(),
                "**/.env.*".to_string(),
                "**/secrets/**".to_string(),
                "**/.git/**".to_string(),
            ],
            allowed_tools: vec![
                "read_file".to_string(),
                "grep".to_string(),
                "edit_file".to_string(),
                "write_file".to_string(),
                "run_tests".to_string(),
                "compact_context".to_string(),
            ],
            allowed_command_categories: vec![
                "query".to_string(),
                "build".to_string(),
                "test".to_string(),
            ],
            network_access: NetworkAccess::Deny,
            secret_access: SecretAccess::None,
            max_runtime_seconds: 900,
            max_context_tokens: 64_000,
            max_change_files: 15,
            max_change_lines: 1_000,
            require_review: true,
            require_test: true,
            require_approval: false,
            delete_policy: delete_policy.clone(),
            policy_hooks: crate::policy_hooks::PolicyHooks::new()
                .with_before(crate::policy_hooks::DeleteGuardHook::new(delete_policy)),
        }
    }

    /// 12 强制点检查(REQ-PERM-002,§4.2.5)
    /// 由 Application 层在每次工具调用/操作前调用
    pub fn enforce(&self, check: &PolicyCheck) -> Result<(), AgentError> {
        // 1. path 必须在 allowed_paths(或 allowed_repositories 内)
        if !self.allowed_paths.is_empty() {
            if !self.allowed_paths.iter().any(|p| check.path.starts_with(p)) {
                return Err(AgentError::PolicyViolation(format!(
                    "path not allowed: {}",
                    check.path
                )));
            }
        }
        // 2. forbidden_paths 永远拒绝 (支持 ** 前缀/目录通配与前缀匹配)
        if self
            .forbidden_paths
            .iter()
            .any(|p| path_matches_forbidden(&check.path, p))
        {
            return Err(AgentError::PolicyViolation(format!(
                "forbidden path: {}",
                check.path
            )));
        }
        // 2.5 删除工具权限强制检查
        if is_delete_tool_name(&check.tool) {
            match &self.delete_policy {
                DeletePermissionPolicy::Deny => {
                    return Err(AgentError::PolicyViolation(format!(
                        "delete denied by policy: tool={} path={}",
                        check.tool, check.path
                    )));
                }
                DeletePermissionPolicy::RequireApproval => {
                    return Err(AgentError::PolicyViolation(format!(
                        "delete requires explicit approval: tool={} path={}",
                        check.tool, check.path
                    )));
                }
                DeletePermissionPolicy::ScopedAllow {
                    allowed_delete_paths,
                    ..
                } => {
                    if allowed_delete_paths.is_empty()
                        || !allowed_delete_paths
                            .iter()
                            .any(|prefix| check.path.starts_with(prefix))
                    {
                        return Err(AgentError::PolicyViolation(format!(
                            "delete path outside allowed_delete_paths: {}",
                            check.path
                        )));
                    }
                }
            }
        }
        // 3. tool 必须在 allowed_tools
        if !self.allowed_tools.is_empty() && !self.allowed_tools.contains(&check.tool) {
            return Err(AgentError::PolicyViolation(format!(
                "tool not allowed: {}",
                check.tool
            )));
        }
        // 4. network 策略
        if matches!(self.network_access, NetworkAccess::Deny) && check.requires_network {
            return Err(AgentError::PolicyViolation(
                "network access denied".to_string(),
            ));
        }
        // 5. secret 策略
        if matches!(self.secret_access, SecretAccess::None) && check.requires_secret {
            return Err(AgentError::PolicyViolation(
                "secret access denied".to_string(),
            ));
        }
        // 6. runtime 上限
        if check.elapsed_seconds > self.max_runtime_seconds {
            return Err(AgentError::PolicyViolation(format!(
                "runtime exceeded: {} > {}",
                check.elapsed_seconds, self.max_runtime_seconds
            )));
        }
        // 7. change file 上限
        if check.changed_files > self.max_change_files {
            return Err(AgentError::PolicyViolation(format!(
                "change_files exceeded: {} > {}",
                check.changed_files, self.max_change_files
            )));
        }
        Ok(())
    }
}

/// 12 强制点的检查输入
#[derive(Debug, Clone)]
pub struct PolicyCheck {
    /// 待检查的文件/资源路径
    pub path: String,
    /// 待检查的工具名
    pub tool: String,
    /// 是否需要网络访问
    pub requires_network: bool,
    /// 是否需要密钥访问
    pub requires_secret: bool,
    /// 已运行时长(秒)
    pub elapsed_seconds: u32,
    /// 已变更文件数
    pub changed_files: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(tag = "mode", rename_all = "snake_case")]
/// 删除权限策略 (项目管理型 Agent / 蜂群子代理删除边界)
pub enum DeletePermissionPolicy {
    /// 默认完全禁止所有删除类工具与破坏性命令
    #[default]
    Deny,
    /// 允许删除但必须携带人工审批凭证 (`approval_token`) 并强制写入 WORM 审计
    RequireApproval,
    /// 仅允许在限定路径白名单内执行删除，并受单会话次数与递归开关约束
    ScopedAllow {
        /// 允许删除的路径前缀白名单 (不能为空)
        allowed_delete_paths: Vec<String>,
        /// 单会话最大删除次数上限
        max_deletes_per_session: u32,
        /// 是否允许递归删除目录
        allow_recursive: bool,
    },
}

/// 判断工具名是否属于删除/破坏性清理工具
pub fn is_delete_tool_name(tool: &str) -> bool {
    let t = tool.trim().to_ascii_lowercase();
    matches!(
        t.as_str(),
        "rm" | "rmdir" | "unlink" | "delete" | "remove" | "git_reset_hard" | "git_clean"
    ) || t.starts_with("delete_")
        || t.starts_with("remove_")
        || t.starts_with("purge_")
        || t.starts_with("drop_")
}

/// 路径是否命中 `forbidden_paths` 规则 (兼容 `**/.env`、`**/secrets/**` 与直接前缀，且对 `..` 路径穿越 fail-closed)
pub fn path_matches_forbidden(path: &str, pattern: &str) -> bool {
    let norm_path = path.replace('\\', "/");
    if norm_path.split('/').any(|seg| seg == "..") {
        return true;
    }
    let norm_pat = pattern.replace('\\', "/");
    if norm_path.starts_with(&norm_pat) {
        return true;
    }
    if let Some(rest) = norm_pat.strip_prefix("**/") {
        if let Some(dir) = rest.strip_suffix("/**") {
            return norm_path == dir
                || norm_path.starts_with(&format!("{dir}/"))
                || norm_path.contains(&format!("/{dir}/"))
                || norm_path.ends_with(&format!("/{dir}"));
        }
        if let Some(prefix) = rest.strip_suffix('*') {
            return norm_path
                .rsplit('/')
                .next()
                .is_some_and(|name| name.starts_with(prefix));
        }
        return norm_path == rest || norm_path.ends_with(&format!("/{rest}"));
    }
    false
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
/// 网络访问策略
pub enum NetworkAccess {
    /// 允许网络访问
    Allow,
    /// 拒绝网络访问
    Deny,
    /// 限定范围内允许网络访问
    Scoped,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
/// 密钥访问策略
pub enum SecretAccess {
    /// 仅通过 Secret Broker 间接访问
    BrokerOnly,
    /// 限定范围内允许直接访问
    Scoped,
    /// 禁止访问密钥
    None,
}

/// AgentPolicyTemplate(§4.2.5)
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AgentPolicyTemplate {
    /// 模板唯一标识
    pub id: AgentPolicyTemplateId,
    /// 所属租户
    pub tenant_id: TenantId,
    /// 模板名称
    pub name: String,
    /// 模板对应的策略内容
    pub policy: AgentPolicy,
    /// 创建时间
    pub created_at: DateTime<Utc>,
    /// 最近更新时间
    pub updated_at: DateTime<Utc>,
}

// =====================================================================
// 错误
// =====================================================================

#[derive(Debug, Error)]
/// domain-agent 领域错误
pub enum AgentError {
    #[error("not found: {0}")]
    /// 资源未找到
    NotFound(String),
    #[error("invalid state transition: {from} -> {to}")]
    /// 非法的状态迁移
    InvalidTransition {
        /// 迁移前状态
        from: String,
        /// 迁移目标状态
        to: String,
    },
    #[error("permission denied")]
    /// 权限不足
    PermissionDenied,
    #[error("cross-tenant access denied: tenant {0} vs required {1}")]
    /// 跨租户访问被拒绝
    CrossTenantDenied(TenantId, TenantId),
    #[error("policy violation: {0}")]
    /// 违反 Agent 策略
    PolicyViolation(String),
    #[error("agent already exists: {0}")]
    /// Agent 已存在
    AgentAlreadyExists(AgentId),
    #[error("worktree mismatch: agent session must reference active worktree (INV-AGT-02)")]
    /// Worktree 不匹配(INV-AGT-02)
    WorktreeMismatch,
    #[error("conflict: {0}")]
    /// 状态冲突
    Conflict(String),
    #[error("internal: {0}")]
    /// 内部错误
    Internal(String),
}

// =====================================================================
// 命令 / 查询 DTO
// =====================================================================

#[derive(Debug, Clone, Serialize, Deserialize)]
/// 注册 Agent 命令
pub struct RegisterAgentCommand {
    /// 所属租户
    pub tenant_id: TenantId,
    /// 待注册的 Agent 类型
    pub agent_type: AgentType,
    /// Provider 名称
    pub provider: String,
    /// Provider 版本号
    pub version: String,
    /// 支持的能力列表
    pub capabilities: Vec<String>,
    /// 关联的策略模板(可选)
    pub policy_template_id: Option<AgentPolicyTemplateId>,
    /// 操作发起人
    pub actor_user_id: UserId,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
/// 启动 AgentSession 命令
pub struct StartSessionCommand {
    /// 所属租户
    pub tenant_id: TenantId,
    /// 使用的 Agent
    pub agent_id: AgentId,
    /// 绑定的 Worktree
    pub worktree_id: WorktreeId,
    /// 关联的工作项
    pub work_item_id: WorkItemId,
    /// 会话意图/任务描述
    pub intent: String,
    /// 关联的上下文包(可选)
    pub context_packet_id: Option<Uuid>,
    /// 操作发起人
    pub actor_user_id: UserId,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
/// 迁移 AgentSession 状态命令
pub struct TransitionStatusCommand {
    /// 所属租户
    pub tenant_id: TenantId,
    /// 目标会话
    pub session_id: AgentSessionId,
    /// 迁移前状态
    pub from: AgentSessionStatus,
    /// 迁移后状态
    pub to: AgentSessionStatus,
    /// 迁移原因(可选)
    pub reason: Option<String>,
    /// 操作发起人
    pub actor_user_id: UserId,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
/// 记录工具调用活动命令
pub struct RecordToolActivityCommand {
    /// 所属租户
    pub tenant_id: TenantId,
    /// 目标会话
    pub session_id: AgentSessionId,
    /// 工具名
    pub tool: String,
    /// 调用次数
    pub count: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
/// 提交人工反馈命令
pub struct SubmitFeedbackCommand {
    /// 所属租户
    pub tenant_id: TenantId,
    /// 目标会话
    pub session_id: AgentSessionId,
    /// 反馈给 Agent 的指令内容
    pub agent_instruction: String,
    /// 操作发起人
    pub actor_user_id: UserId,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
/// 中止 AgentSession 命令
pub struct AbortSessionCommand {
    /// 所属租户
    pub tenant_id: TenantId,
    /// 目标会话
    pub session_id: AgentSessionId,
    /// 中止原因
    pub reason: String,
    /// 操作发起人
    pub actor_user_id: UserId,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
/// 创建策略模板命令
pub struct CreatePolicyTemplateCommand {
    /// 所属租户
    pub tenant_id: TenantId,
    /// 模板名称
    pub name: String,
    /// 策略内容
    pub policy: AgentPolicy,
    /// 操作发起人
    pub actor_user_id: UserId,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
/// 查询单个 AgentSession
pub struct GetSessionQuery {
    /// 所属租户
    pub tenant_id: TenantId,
    /// 目标会话
    pub session_id: AgentSessionId,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
/// 按 Worktree 查询 AgentSession 列表
pub struct ListByWorktreeQuery {
    /// 所属租户
    pub tenant_id: TenantId,
    /// 目标 Worktree
    pub worktree_id: WorktreeId,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
/// AgentSession 摘要视图(用于列表查询)
pub struct AgentSessionSummary {
    /// 会话唯一标识
    pub id: AgentSessionId,
    /// 所属租户
    pub tenant_id: TenantId,
    /// 关联的 Agent
    pub agent_id: AgentId,
    /// 绑定的 Worktree
    pub worktree_id: WorktreeId,
    /// 当前状态
    pub status: AgentSessionStatus,
    /// 会话开始时间
    pub started_at: DateTime<Utc>,
    /// 会话结束时间(可选)
    pub ended_at: Option<DateTime<Utc>>,
}

// =====================================================================
// 端口(Port Traits)
// =====================================================================

#[async_trait]
/// Agent 命令端口(写操作)
pub trait AgentCommandPort: Send + Sync {
    /// 注册新 Agent
    async fn register_agent(
        &self,
        cmd: RegisterAgentCommand,
        actor: &ActorContext,
    ) -> Result<Agent, AgentError>;

    /// 启动新的 AgentSession
    async fn start_session(
        &self,
        cmd: StartSessionCommand,
        actor: &ActorContext,
    ) -> Result<AgentSession, AgentError>;

    /// 迁移 AgentSession 状态
    async fn transition_status(
        &self,
        cmd: TransitionStatusCommand,
        actor: &ActorContext,
    ) -> Result<AgentSession, AgentError>;

    /// 记录工具调用活动
    async fn record_tool_activity(
        &self,
        cmd: RecordToolActivityCommand,
        actor: &ActorContext,
    ) -> Result<AgentSession, AgentError>;

    /// 提交人工反馈
    async fn submit_feedback(
        &self,
        cmd: SubmitFeedbackCommand,
        actor: &ActorContext,
    ) -> Result<AgentSession, AgentError>;

    /// 中止 AgentSession
    async fn abort_session(
        &self,
        cmd: AbortSessionCommand,
        actor: &ActorContext,
    ) -> Result<AgentSession, AgentError>;

    /// 创建策略模板
    async fn create_policy_template(
        &self,
        cmd: CreatePolicyTemplateCommand,
        actor: &ActorContext,
    ) -> Result<AgentPolicyTemplate, AgentError>;
}

#[async_trait]
/// Agent 查询端口(读操作)
pub trait AgentQueryPort: Send + Sync {
    /// 查询单个 AgentSession
    async fn get_session(
        &self,
        q: GetSessionQuery,
        actor: &ActorContext,
    ) -> Result<AgentSession, AgentError>;

    /// 按 Worktree 查询 AgentSession 列表
    async fn list_by_worktree(
        &self,
        q: ListByWorktreeQuery,
        actor: &ActorContext,
    ) -> Result<Vec<AgentSessionSummary>, AgentError>;

    /// 查询租户下所有活跃 AgentSession
    async fn list_active_sessions(
        &self,
        tenant_id: TenantId,
        actor: &ActorContext,
    ) -> Result<Vec<AgentSessionSummary>, AgentError>;
}

#[async_trait]
/// Agent 持久化仓储端口
pub trait AgentRepository: Send + Sync {
    /// 新增 Agent
    async fn insert_agent(&self, agent: Agent) -> Result<(), AgentError>;
    /// 按 ID 获取 Agent
    async fn get_agent(&self, id: AgentId) -> Result<Agent, AgentError>;
    /// 按租户列出 Agent
    async fn list_agents(&self, tenant_id: TenantId) -> Result<Vec<Agent>, AgentError>;

    /// 新增 AgentSession
    async fn insert_session(&self, session: AgentSession) -> Result<(), AgentError>;
    /// 按 ID 获取 AgentSession
    async fn get_session(&self, id: AgentSessionId) -> Result<AgentSession, AgentError>;
    /// 更新 AgentSession
    async fn update_session(&self, session: AgentSession) -> Result<(), AgentError>;
    /// 按 Worktree 列出 AgentSession
    async fn list_sessions_by_worktree(
        &self,
        tenant_id: TenantId,
        worktree_id: WorktreeId,
    ) -> Result<Vec<AgentSession>, AgentError>;
    /// 按租户列出活跃 AgentSession
    async fn list_active_sessions(
        &self,
        tenant_id: TenantId,
    ) -> Result<Vec<AgentSession>, AgentError>;

    /// 新增策略模板
    async fn insert_policy_template(&self, template: AgentPolicyTemplate)
        -> Result<(), AgentError>;
    /// 按 ID 获取策略模板
    async fn get_policy_template(
        &self,
        id: AgentPolicyTemplateId,
    ) -> Result<AgentPolicyTemplate, AgentError>;
}

// =====================================================================
// InMemoryAgentService
// =====================================================================

/// 基于内存的 Agent 应用服务实现(测试/开发用途)
pub struct InMemoryAgentService {
    repo: Arc<dyn AgentRepository>,
    agents: Arc<RwLock<HashMap<AgentId, Agent>>>,
    sessions: Arc<RwLock<HashMap<AgentSessionId, AgentSession>>>,
    policies: Arc<RwLock<HashMap<AgentPolicyTemplateId, AgentPolicyTemplate>>>,
}

impl InMemoryAgentService {
    /// 创建默认的内存服务实例(内置内存仓储)
    pub fn new() -> Self {
        Self {
            repo: Arc::new(InMemoryAgentRepository::new()),
            agents: Arc::new(RwLock::new(HashMap::new())),
            sessions: Arc::new(RwLock::new(HashMap::new())),
            policies: Arc::new(RwLock::new(HashMap::new())),
        }
    }
    /// 使用指定仓储创建内存服务实例
    pub fn with_repo(repo: Arc<dyn AgentRepository>) -> Self {
        Self {
            repo,
            agents: Arc::new(RwLock::new(HashMap::new())),
            sessions: Arc::new(RwLock::new(HashMap::new())),
            policies: Arc::new(RwLock::new(HashMap::new())),
        }
    }
}

impl Default for InMemoryAgentService {
    fn default() -> Self {
        Self::new()
    }
}

#[async_trait]
impl AgentCommandPort for InMemoryAgentService {
    async fn register_agent(
        &self,
        cmd: RegisterAgentCommand,
        actor: &ActorContext,
    ) -> Result<Agent, AgentError> {
        if TenantId::from(actor.tenant_id) != cmd.tenant_id {
            return Err(AgentError::CrossTenantDenied(
                TenantId::from(actor.tenant_id),
                cmd.tenant_id,
            ));
        }
        if !actor.has_role("project_admin") && !actor.has_role("tenant_admin") {
            return Err(AgentError::PermissionDenied);
        }
        let now = Utc::now();
        let agent = Agent {
            id: AgentId::new(),
            tenant_id: cmd.tenant_id,
            agent_type: cmd.agent_type,
            provider: cmd.provider,
            version: cmd.version,
            capabilities: cmd.capabilities,
            policy_template_id: cmd.policy_template_id,
            enabled: true,
            created_at: now,
            updated_at: now,
        };
        // 同 tenant 下 name 不重复(name = provider:version)
        let key = format!("{}:{}", agent.provider, agent.version);
        let dup = {
            let agents = self.agents.read().unwrap();
            agents.values().any(|a| {
                format!("{}:{}", a.provider, a.version) == key && a.tenant_id == agent.tenant_id
            })
        };
        if dup {
            return Err(AgentError::Conflict(format!(
                "agent already exists for {}",
                key
            )));
        }
        self.repo.insert_agent(agent.clone()).await?;
        self.agents.write().unwrap().insert(agent.id, agent.clone());
        Ok(agent)
    }

    async fn start_session(
        &self,
        cmd: StartSessionCommand,
        actor: &ActorContext,
    ) -> Result<AgentSession, AgentError> {
        if TenantId::from(actor.tenant_id) != cmd.tenant_id {
            return Err(AgentError::CrossTenantDenied(
                TenantId::from(actor.tenant_id),
                cmd.tenant_id,
            ));
        }
        let agent = {
            let agents = self.agents.read().unwrap();
            agents.get(&cmd.agent_id).cloned()
        }
        .ok_or_else(|| AgentError::NotFound(format!("agent:{}", cmd.agent_id.as_uuid())))?;
        if agent.tenant_id != cmd.tenant_id {
            return Err(AgentError::CrossTenantDenied(
                agent.tenant_id,
                cmd.tenant_id,
            ));
        }
        if !agent.enabled {
            return Err(AgentError::Conflict("agent disabled".to_string()));
        }
        let now = Utc::now();
        let session = AgentSession {
            id: AgentSessionId::new(),
            tenant_id: cmd.tenant_id,
            agent_id: cmd.agent_id,
            agent_type: agent.agent_type,
            provider: agent.provider.clone(),
            version: agent.version.clone(),
            worktree_id: cmd.worktree_id,
            work_item_id: cmd.work_item_id,
            status: AgentSessionStatus::Created,
            intent: cmd.intent,
            context_packet_id: cmd.context_packet_id,
            plan: None,
            decisions: vec![],
            tool_activity_summary: HashMap::new(),
            change_set_ids: vec![],
            validation_result_ids: vec![],
            feedback_consumed_ids: vec![],
            result_summary: None,
            trace_reference: None,
            token_usage: HashMap::new(),
            cost_summary: HashMap::new(),
            started_at: now,
            ended_at: None,
            created_at: now,
            updated_at: now,
            lock_version: 1,
        };
        self.repo.insert_session(session.clone()).await?;
        self.sessions
            .write()
            .unwrap()
            .insert(session.id, session.clone());
        Ok(session)
    }

    async fn transition_status(
        &self,
        cmd: TransitionStatusCommand,
        actor: &ActorContext,
    ) -> Result<AgentSession, AgentError> {
        if TenantId::from(actor.tenant_id) != cmd.tenant_id {
            return Err(AgentError::CrossTenantDenied(
                TenantId::from(actor.tenant_id),
                cmd.tenant_id,
            ));
        }
        check_status_transition(cmd.from, cmd.to)?;
        let mut session = self
            .sessions
            .write()
            .unwrap()
            .get_mut(&cmd.session_id)
            .cloned()
            .ok_or_else(|| AgentError::NotFound(format!("session:{}", cmd.session_id.as_uuid())))?;
        if session.tenant_id != cmd.tenant_id {
            return Err(AgentError::CrossTenantDenied(
                session.tenant_id,
                cmd.tenant_id,
            ));
        }
        if session.status != cmd.from {
            return Err(AgentError::InvalidTransition {
                from: session.status.as_str().to_string(),
                to: cmd.to.as_str().to_string(),
            });
        }
        let now = Utc::now();
        session.status = cmd.to;
        if cmd.to.is_terminal() && session.ended_at.is_none() {
            session.ended_at = Some(now);
        }
        session.updated_at = now;
        session.lock_version += 1;
        self.repo.update_session(session.clone()).await?;
        self.sessions
            .write()
            .unwrap()
            .insert(session.id, session.clone());
        Ok(session)
    }

    async fn record_tool_activity(
        &self,
        cmd: RecordToolActivityCommand,
        actor: &ActorContext,
    ) -> Result<AgentSession, AgentError> {
        if TenantId::from(actor.tenant_id) != cmd.tenant_id {
            return Err(AgentError::CrossTenantDenied(
                TenantId::from(actor.tenant_id),
                cmd.tenant_id,
            ));
        }
        let mut session = self
            .sessions
            .write()
            .unwrap()
            .get_mut(&cmd.session_id)
            .cloned()
            .ok_or_else(|| AgentError::NotFound(format!("session:{}", cmd.session_id.as_uuid())))?;
        if session.tenant_id != cmd.tenant_id {
            return Err(AgentError::CrossTenantDenied(
                session.tenant_id,
                cmd.tenant_id,
            ));
        }
        *session.tool_activity_summary.entry(cmd.tool).or_insert(0) += cmd.count;
        session.updated_at = Utc::now();
        session.lock_version += 1;
        self.repo.update_session(session.clone()).await?;
        self.sessions
            .write()
            .unwrap()
            .insert(session.id, session.clone());
        Ok(session)
    }

    async fn submit_feedback(
        &self,
        cmd: SubmitFeedbackCommand,
        actor: &ActorContext,
    ) -> Result<AgentSession, AgentError> {
        if TenantId::from(actor.tenant_id) != cmd.tenant_id {
            return Err(AgentError::CrossTenantDenied(
                TenantId::from(actor.tenant_id),
                cmd.tenant_id,
            ));
        }
        // 隐式迁移:WaitingFeedback → FeedbackReceived
        let session = self
            .sessions
            .read()
            .unwrap()
            .get(&cmd.session_id)
            .cloned()
            .ok_or_else(|| AgentError::NotFound(format!("session:{}", cmd.session_id.as_uuid())))?;
        if session.status != AgentSessionStatus::WaitingFeedback {
            return Err(AgentError::InvalidTransition {
                from: session.status.as_str().to_string(),
                to: AgentSessionStatus::FeedbackReceived.as_str().to_string(),
            });
        }
        self.transition_status(
            TransitionStatusCommand {
                tenant_id: cmd.tenant_id,
                session_id: cmd.session_id,
                from: AgentSessionStatus::WaitingFeedback,
                to: AgentSessionStatus::FeedbackReceived,
                reason: Some(cmd.agent_instruction),
                actor_user_id: UserId::from(actor.user_id),
            },
            actor,
        )
        .await
    }

    async fn abort_session(
        &self,
        cmd: AbortSessionCommand,
        actor: &ActorContext,
    ) -> Result<AgentSession, AgentError> {
        let session = self
            .sessions
            .read()
            .unwrap()
            .get(&cmd.session_id)
            .cloned()
            .ok_or_else(|| AgentError::NotFound(format!("session:{}", cmd.session_id.as_uuid())))?;
        if session.tenant_id != cmd.tenant_id {
            return Err(AgentError::CrossTenantDenied(
                session.tenant_id,
                cmd.tenant_id,
            ));
        }
        if session.status.is_terminal() {
            return Err(AgentError::Conflict(format!(
                "session already terminal: {}",
                session.status.as_str()
            )));
        }
        self.transition_status(
            TransitionStatusCommand {
                tenant_id: cmd.tenant_id,
                session_id: cmd.session_id,
                from: session.status,
                to: AgentSessionStatus::Aborted,
                reason: Some(cmd.reason),
                actor_user_id: UserId::from(actor.user_id),
            },
            actor,
        )
        .await
    }

    async fn create_policy_template(
        &self,
        cmd: CreatePolicyTemplateCommand,
        actor: &ActorContext,
    ) -> Result<AgentPolicyTemplate, AgentError> {
        if TenantId::from(actor.tenant_id) != cmd.tenant_id {
            return Err(AgentError::CrossTenantDenied(
                TenantId::from(actor.tenant_id),
                cmd.tenant_id,
            ));
        }
        if !actor.has_role("project_admin") && !actor.has_role("tenant_admin") {
            return Err(AgentError::PermissionDenied);
        }
        let now = Utc::now();
        let template = AgentPolicyTemplate {
            id: AgentPolicyTemplateId::new(),
            tenant_id: cmd.tenant_id,
            name: cmd.name,
            policy: cmd.policy,
            created_at: now,
            updated_at: now,
        };
        self.repo.insert_policy_template(template.clone()).await?;
        self.policies
            .write()
            .unwrap()
            .insert(template.id, template.clone());
        Ok(template)
    }
}

#[async_trait]
impl AgentQueryPort for InMemoryAgentService {
    async fn get_session(
        &self,
        q: GetSessionQuery,
        actor: &ActorContext,
    ) -> Result<AgentSession, AgentError> {
        if TenantId::from(actor.tenant_id) != q.tenant_id {
            return Err(AgentError::CrossTenantDenied(
                TenantId::from(actor.tenant_id),
                q.tenant_id,
            ));
        }
        self.sessions
            .read()
            .unwrap()
            .get(&q.session_id)
            .cloned()
            .ok_or_else(|| AgentError::NotFound(format!("session:{}", q.session_id.as_uuid())))
    }

    async fn list_by_worktree(
        &self,
        q: ListByWorktreeQuery,
        actor: &ActorContext,
    ) -> Result<Vec<AgentSessionSummary>, AgentError> {
        if TenantId::from(actor.tenant_id) != q.tenant_id {
            return Err(AgentError::CrossTenantDenied(
                TenantId::from(actor.tenant_id),
                q.tenant_id,
            ));
        }
        let sessions = self.sessions.read().unwrap();
        Ok(sessions
            .values()
            .filter(|s| s.tenant_id == q.tenant_id && s.worktree_id == q.worktree_id)
            .map(|s| AgentSessionSummary {
                id: s.id,
                tenant_id: s.tenant_id,
                agent_id: s.agent_id,
                worktree_id: s.worktree_id,
                status: s.status,
                started_at: s.started_at,
                ended_at: s.ended_at,
            })
            .collect())
    }

    async fn list_active_sessions(
        &self,
        tenant_id: TenantId,
        actor: &ActorContext,
    ) -> Result<Vec<AgentSessionSummary>, AgentError> {
        if TenantId::from(actor.tenant_id) != tenant_id {
            return Err(AgentError::CrossTenantDenied(
                TenantId::from(actor.tenant_id),
                tenant_id,
            ));
        }
        let sessions = self.sessions.read().unwrap();
        Ok(sessions
            .values()
            .filter(|s| s.tenant_id == tenant_id && s.status.is_active())
            .map(|s| AgentSessionSummary {
                id: s.id,
                tenant_id: s.tenant_id,
                agent_id: s.agent_id,
                worktree_id: s.worktree_id,
                status: s.status,
                started_at: s.started_at,
                ended_at: s.ended_at,
            })
            .collect())
    }
}

// =====================================================================
// InMemoryAgentRepository
// =====================================================================

/// 基于内存的 Agent 仓储实现(测试/开发用途)
pub struct InMemoryAgentRepository {
    agents: RwLock<HashMap<AgentId, Agent>>,
    sessions: RwLock<HashMap<AgentSessionId, AgentSession>>,
    policies: RwLock<HashMap<AgentPolicyTemplateId, AgentPolicyTemplate>>,
}

impl InMemoryAgentRepository {
    /// 创建空的内存仓储实例
    pub fn new() -> Self {
        Self {
            agents: RwLock::new(HashMap::new()),
            sessions: RwLock::new(HashMap::new()),
            policies: RwLock::new(HashMap::new()),
        }
    }
}

impl Default for InMemoryAgentRepository {
    fn default() -> Self {
        Self::new()
    }
}

#[async_trait]
impl AgentRepository for InMemoryAgentRepository {
    async fn insert_agent(&self, agent: Agent) -> Result<(), AgentError> {
        self.agents.write().unwrap().insert(agent.id, agent);
        Ok(())
    }
    async fn get_agent(&self, id: AgentId) -> Result<Agent, AgentError> {
        self.agents
            .read()
            .unwrap()
            .get(&id)
            .cloned()
            .ok_or_else(|| AgentError::NotFound(format!("agent:{}", id.as_uuid())))
    }
    async fn list_agents(&self, tenant_id: TenantId) -> Result<Vec<Agent>, AgentError> {
        Ok(self
            .agents
            .read()
            .unwrap()
            .values()
            .filter(|a| a.tenant_id == tenant_id)
            .cloned()
            .collect())
    }
    async fn insert_session(&self, session: AgentSession) -> Result<(), AgentError> {
        self.sessions.write().unwrap().insert(session.id, session);
        Ok(())
    }
    async fn get_session(&self, id: AgentSessionId) -> Result<AgentSession, AgentError> {
        self.sessions
            .read()
            .unwrap()
            .get(&id)
            .cloned()
            .ok_or_else(|| AgentError::NotFound(format!("session:{}", id.as_uuid())))
    }
    async fn update_session(&self, session: AgentSession) -> Result<(), AgentError> {
        self.sessions.write().unwrap().insert(session.id, session);
        Ok(())
    }
    async fn list_sessions_by_worktree(
        &self,
        tenant_id: TenantId,
        worktree_id: WorktreeId,
    ) -> Result<Vec<AgentSession>, AgentError> {
        Ok(self
            .sessions
            .read()
            .unwrap()
            .values()
            .filter(|s| s.tenant_id == tenant_id && s.worktree_id == worktree_id)
            .cloned()
            .collect())
    }
    async fn list_active_sessions(
        &self,
        tenant_id: TenantId,
    ) -> Result<Vec<AgentSession>, AgentError> {
        Ok(self
            .sessions
            .read()
            .unwrap()
            .values()
            .filter(|s| s.tenant_id == tenant_id && s.status.is_active())
            .cloned()
            .collect())
    }
    async fn insert_policy_template(
        &self,
        template: AgentPolicyTemplate,
    ) -> Result<(), AgentError> {
        self.policies.write().unwrap().insert(template.id, template);
        Ok(())
    }
    async fn get_policy_template(
        &self,
        id: AgentPolicyTemplateId,
    ) -> Result<AgentPolicyTemplate, AgentError> {
        self.policies
            .read()
            .unwrap()
            .get(&id)
            .cloned()
            .ok_or_else(|| AgentError::NotFound(format!("policy:{}", id.as_uuid())))
    }
}

// =====================================================================
// 单元测试
// =====================================================================

#[cfg(test)]
mod tests {
    use super::*;
    fn make_actor(tenant_id: TenantId) -> ActorContext {
        ActorContext::new(Uuid::new_v4(), tenant_id.0).with_role("project_admin")
    }

    #[test]
    fn status_as_str() {
        assert_eq!(AgentSessionStatus::Created.as_str(), "CREATED");
        assert_eq!(AgentSessionStatus::Running.as_str(), "RUNNING");
        assert_eq!(AgentSessionStatus::Completed.as_str(), "COMPLETED");
    }

    #[test]
    fn status_is_terminal() {
        assert!(AgentSessionStatus::Completed.is_terminal());
        assert!(AgentSessionStatus::Failed.is_terminal());
        assert!(AgentSessionStatus::Aborted.is_terminal());
        assert!(AgentSessionStatus::Crashed.is_terminal());
        assert!(AgentSessionStatus::Timeout.is_terminal());
        assert!(!AgentSessionStatus::Running.is_terminal());
        assert!(!AgentSessionStatus::WaitingFeedback.is_terminal());
    }

    #[test]
    fn status_triggers_notification_inv_agt_n07() {
        // 关键突破抑制:Agent 中间步骤不触发,Failed/Crashed/Timeout 触发
        assert!(AgentSessionStatus::Failed.triggers_notification());
        assert!(AgentSessionStatus::Crashed.triggers_notification());
        assert!(AgentSessionStatus::Timeout.triggers_notification());
        assert!(!AgentSessionStatus::Running.triggers_notification());
        assert!(!AgentSessionStatus::WaitingTool.triggers_notification());
        assert!(!AgentSessionStatus::Validating.triggers_notification());
    }

    #[test]
    fn transition_start_sequence() {
        assert!(
            check_status_transition(AgentSessionStatus::Created, AgentSessionStatus::Starting)
                .is_ok()
        );
        assert!(
            check_status_transition(AgentSessionStatus::Starting, AgentSessionStatus::Running)
                .is_ok()
        );
    }

    #[test]
    fn transition_tool_loop() {
        assert!(check_status_transition(
            AgentSessionStatus::Running,
            AgentSessionStatus::WaitingTool
        )
        .is_ok());
        assert!(check_status_transition(
            AgentSessionStatus::WaitingTool,
            AgentSessionStatus::ToolRunning
        )
        .is_ok());
        assert!(check_status_transition(
            AgentSessionStatus::ToolRunning,
            AgentSessionStatus::ToolCompleted
        )
        .is_ok());
        assert!(check_status_transition(
            AgentSessionStatus::ToolCompleted,
            AgentSessionStatus::Running
        )
        .is_ok());
    }

    #[test]
    fn transition_feedback_loop() {
        assert!(check_status_transition(
            AgentSessionStatus::Running,
            AgentSessionStatus::WaitingFeedback
        )
        .is_ok());
        assert!(check_status_transition(
            AgentSessionStatus::WaitingFeedback,
            AgentSessionStatus::FeedbackReceived
        )
        .is_ok());
        assert!(check_status_transition(
            AgentSessionStatus::FeedbackReceived,
            AgentSessionStatus::Running
        )
        .is_ok());
    }

    #[test]
    fn transition_validation() {
        assert!(check_status_transition(
            AgentSessionStatus::Running,
            AgentSessionStatus::Validating
        )
        .is_ok());
        assert!(check_status_transition(
            AgentSessionStatus::Validating,
            AgentSessionStatus::Completed
        )
        .is_ok());
        assert!(check_status_transition(
            AgentSessionStatus::Validating,
            AgentSessionStatus::Failed
        )
        .is_ok());
    }

    #[test]
    fn transition_invalid_skipped() {
        // 跳跃:Created → Running 不允许
        assert!(
            check_status_transition(AgentSessionStatus::Created, AgentSessionStatus::Running)
                .is_err()
        );
        // 终态不可再迁移
        assert!(check_status_transition(
            AgentSessionStatus::Completed,
            AgentSessionStatus::Running
        )
        .is_err());
        assert!(
            check_status_transition(AgentSessionStatus::Aborted, AgentSessionStatus::Running)
                .is_err()
        );
    }

    #[test]
    fn policy_conservative_default() {
        let p = AgentPolicy::conservative();
        assert_eq!(p.network_access, NetworkAccess::Deny);
        assert_eq!(p.secret_access, SecretAccess::None);
        assert!(p.require_approval);
    }

    #[test]
    fn policy_conservative_has_empty_hooks_by_default() {
        // PI-5: 默认保守策略 = 0 hooks (per SRS-PI-BORROW-001 §4 FR-26).
        let p = AgentPolicy::conservative();
        assert!(p.policy_hooks.is_empty());
        assert_eq!(p.policy_hooks.before_len(), 0);
        assert_eq!(p.policy_hooks.after_len(), 0);
    }

    #[test]
    fn policy_hooks_field_deserializes_as_empty_from_legacy_json() {
        // PI-5: 老数据反序列化 = 空 hooks, 等价于 FR-26 默认 conservative 行为.
        // 模拟一个不含 policy_hooks 字段的老 JSON (per AGENTS.md 守门 #11 缺标比错标).
        let legacy_json = r#"{
            "allowed_repositories": [],
            "allowed_worktrees": [],
            "allowed_paths": [],
            "forbidden_paths": ["**/.env"],
            "allowed_tools": ["read_file"],
            "allowed_command_categories": ["query"],
            "network_access": "Deny",
            "secret_access": "None",
            "max_runtime_seconds": 300,
            "max_context_tokens": 32000,
            "max_change_files": 10,
            "max_change_lines": 500,
            "require_review": true,
            "require_test": true,
            "require_approval": true
        }"#;
        let p: AgentPolicy = serde_json::from_str(legacy_json).unwrap();
        assert!(
            p.policy_hooks.is_empty(),
            "legacy JSON must deserialize with empty hooks"
        );
    }

    #[test]
    fn policy_hooks_field_serializes_as_skip() {
        // PI-5: hooks 不能从 JSON 反序列化, 必须运行时注入 (per ULYS-181 issue description).
        // 序列化时整体 skip, 即使有 hook 注入也不进 JSON.
        struct CountHook;
        impl crate::policy_hooks::PolicyHook for CountHook {
            fn name(&self) -> &str {
                "count"
            }
        }
        let p = AgentPolicy {
            policy_hooks: crate::policy_hooks::PolicyHooks::new().with_before(CountHook),
            ..AgentPolicy::conservative()
        };
        let json = serde_json::to_string(&p).unwrap();
        assert!(!json.contains("policy_hooks"));
        assert!(!json.contains("count"), "hook name must not leak to JSON");
    }

    #[test]
    fn policy_enforce_forbidden_path() {
        let p = AgentPolicy {
            forbidden_paths: vec!["secrets/".to_string()],
            ..AgentPolicy::conservative()
        };
        let check = PolicyCheck {
            path: "secrets/api_key.txt".to_string(),
            tool: "read_file".to_string(),
            requires_network: false,
            requires_secret: false,
            elapsed_seconds: 10,
            changed_files: 0,
        };
        assert!(p.enforce(&check).is_err());
    }

    #[test]
    fn policy_enforce_tool_not_allowed() {
        let p = AgentPolicy::conservative();
        let check = PolicyCheck {
            path: "src/main.rs".to_string(),
            tool: "shell_exec".to_string(),
            requires_network: false,
            requires_secret: false,
            elapsed_seconds: 10,
            changed_files: 0,
        };
        assert!(p.enforce(&check).is_err());
    }

    #[test]
    fn policy_enforce_network_deny() {
        let p = AgentPolicy::conservative();
        let check = PolicyCheck {
            path: "src/main.rs".to_string(),
            tool: "read_file".to_string(),
            requires_network: true,
            requires_secret: false,
            elapsed_seconds: 10,
            changed_files: 0,
        };
        assert!(p.enforce(&check).is_err());
    }

    #[test]
    fn policy_enforce_runtime_exceeded() {
        let p = AgentPolicy::conservative();
        let check = PolicyCheck {
            path: "src/main.rs".to_string(),
            tool: "read_file".to_string(),
            requires_network: false,
            requires_secret: false,
            elapsed_seconds: 999,
            changed_files: 0,
        };
        assert!(p.enforce(&check).is_err());
    }

    #[test]
    fn policy_enforce_pass() {
        let p = AgentPolicy::conservative();
        let check = PolicyCheck {
            path: "src/main.rs".to_string(),
            tool: "read_file".to_string(),
            requires_network: false,
            requires_secret: false,
            elapsed_seconds: 10,
            changed_files: 0,
        };
        assert!(p.enforce(&check).is_ok());
    }

    #[tokio::test]
    async fn register_and_start_session() {
        let svc = InMemoryAgentService::new();
        let tenant_id = uuid::Uuid::new_v4();
        let actor = make_actor(TenantId(tenant_id));
        let agent = svc
            .register_agent(
                RegisterAgentCommand {
                    tenant_id: TenantId(tenant_id),
                    agent_type: AgentType::Codex,
                    provider: "openai".to_string(),
                    version: "1.0".to_string(),
                    capabilities: vec!["code".to_string()],
                    policy_template_id: None,
                    actor_user_id: UserId::from(actor.user_id),
                },
                &actor,
            )
            .await
            .unwrap();
        assert_eq!(agent.tenant_id, TenantId(tenant_id));
        assert!(agent.enabled);
        let session = svc
            .start_session(
                StartSessionCommand {
                    tenant_id: TenantId(tenant_id),
                    agent_id: agent.id,
                    worktree_id: WorktreeId::new(),
                    work_item_id: WorkItemId::new(),
                    intent: "fix bug".to_string(),
                    context_packet_id: None,
                    actor_user_id: UserId::from(actor.user_id),
                },
                &actor,
            )
            .await
            .unwrap();
        assert_eq!(session.status, AgentSessionStatus::Created);
    }

    #[tokio::test]
    async fn cross_tenant_register_denied() {
        let svc = InMemoryAgentService::new();
        let actor_tenant = uuid::Uuid::new_v4();
        let cmd_tenant = uuid::Uuid::new_v4();
        let actor = make_actor(TenantId(actor_tenant));
        let res = svc
            .register_agent(
                RegisterAgentCommand {
                    tenant_id: TenantId(cmd_tenant),
                    agent_type: AgentType::Codex,
                    provider: "openai".to_string(),
                    version: "1.0".to_string(),
                    capabilities: vec![],
                    policy_template_id: None,
                    actor_user_id: UserId::from(actor.user_id),
                },
                &actor,
            )
            .await;
        assert!(matches!(res, Err(AgentError::CrossTenantDenied(_, _))));
    }

    #[tokio::test]
    async fn full_session_lifecycle() {
        let svc = InMemoryAgentService::new();
        let tenant_id = uuid::Uuid::new_v4();
        let actor = make_actor(TenantId(tenant_id));
        let agent = svc
            .register_agent(
                RegisterAgentCommand {
                    tenant_id: TenantId(tenant_id),
                    agent_type: AgentType::Codex,
                    provider: "openai".to_string(),
                    version: "1.0".to_string(),
                    capabilities: vec![],
                    policy_template_id: None,
                    actor_user_id: UserId::from(actor.user_id),
                },
                &actor,
            )
            .await
            .unwrap();
        let session = svc
            .start_session(
                StartSessionCommand {
                    tenant_id: TenantId(tenant_id),
                    agent_id: agent.id,
                    worktree_id: WorktreeId::new(),
                    work_item_id: WorkItemId::new(),
                    intent: "test".to_string(),
                    context_packet_id: None,
                    actor_user_id: UserId::from(actor.user_id),
                },
                &actor,
            )
            .await
            .unwrap();
        let id = session.id;
        // Created → Starting → Running → Validating → Completed
        let s = svc
            .transition_status(
                TransitionStatusCommand {
                    tenant_id: TenantId(tenant_id),
                    session_id: id,
                    from: AgentSessionStatus::Created,
                    to: AgentSessionStatus::Starting,
                    reason: None,
                    actor_user_id: UserId::from(actor.user_id),
                },
                &actor,
            )
            .await
            .unwrap();
        assert_eq!(s.status, AgentSessionStatus::Starting);
        let s = svc
            .transition_status(
                TransitionStatusCommand {
                    tenant_id: TenantId(tenant_id),
                    session_id: id,
                    from: AgentSessionStatus::Starting,
                    to: AgentSessionStatus::Running,
                    reason: None,
                    actor_user_id: UserId::from(actor.user_id),
                },
                &actor,
            )
            .await
            .unwrap();
        assert_eq!(s.status, AgentSessionStatus::Running);
        let s = svc
            .transition_status(
                TransitionStatusCommand {
                    tenant_id: TenantId(tenant_id),
                    session_id: id,
                    from: AgentSessionStatus::Running,
                    to: AgentSessionStatus::Validating,
                    reason: None,
                    actor_user_id: UserId::from(actor.user_id),
                },
                &actor,
            )
            .await
            .unwrap();
        assert_eq!(s.status, AgentSessionStatus::Validating);
        let s = svc
            .transition_status(
                TransitionStatusCommand {
                    tenant_id: TenantId(tenant_id),
                    session_id: id,
                    from: AgentSessionStatus::Validating,
                    to: AgentSessionStatus::Completed,
                    reason: None,
                    actor_user_id: UserId::from(actor.user_id),
                },
                &actor,
            )
            .await
            .unwrap();
        assert_eq!(s.status, AgentSessionStatus::Completed);
        assert!(s.ended_at.is_some());
    }

    #[tokio::test]
    async fn feedback_loop_transition() {
        let svc = InMemoryAgentService::new();
        let tenant_id = uuid::Uuid::new_v4();
        let actor = make_actor(TenantId(tenant_id));
        let agent = svc
            .register_agent(
                RegisterAgentCommand {
                    tenant_id: TenantId(tenant_id),
                    agent_type: AgentType::ClaudeCode,
                    provider: "anthropic".to_string(),
                    version: "1.0".to_string(),
                    capabilities: vec![],
                    policy_template_id: None,
                    actor_user_id: UserId::from(actor.user_id),
                },
                &actor,
            )
            .await
            .unwrap();
        let session = svc
            .start_session(
                StartSessionCommand {
                    tenant_id: TenantId(tenant_id),
                    agent_id: agent.id,
                    worktree_id: WorktreeId::new(),
                    work_item_id: WorkItemId::new(),
                    intent: "test".to_string(),
                    context_packet_id: None,
                    actor_user_id: UserId::from(actor.user_id),
                },
                &actor,
            )
            .await
            .unwrap();
        let id = session.id;
        // Created → Starting → Running → WaitingFeedback
        svc.transition_status(
            TransitionStatusCommand {
                tenant_id: TenantId(tenant_id),
                session_id: id,
                from: AgentSessionStatus::Created,
                to: AgentSessionStatus::Starting,
                reason: None,
                actor_user_id: UserId::from(actor.user_id),
            },
            &actor,
        )
        .await
        .unwrap();
        svc.transition_status(
            TransitionStatusCommand {
                tenant_id: TenantId(tenant_id),
                session_id: id,
                from: AgentSessionStatus::Starting,
                to: AgentSessionStatus::Running,
                reason: None,
                actor_user_id: UserId::from(actor.user_id),
            },
            &actor,
        )
        .await
        .unwrap();
        svc.transition_status(
            TransitionStatusCommand {
                tenant_id: TenantId(tenant_id),
                session_id: id,
                from: AgentSessionStatus::Running,
                to: AgentSessionStatus::WaitingFeedback,
                reason: None,
                actor_user_id: UserId::from(actor.user_id),
            },
            &actor,
        )
        .await
        .unwrap();
        // 提交反馈
        let s = svc
            .submit_feedback(
                SubmitFeedbackCommand {
                    tenant_id: TenantId(tenant_id),
                    session_id: id,
                    agent_instruction: "请用 Redis 实现".to_string(),
                    actor_user_id: UserId::from(actor.user_id),
                },
                &actor,
            )
            .await
            .unwrap();
        assert_eq!(s.status, AgentSessionStatus::FeedbackReceived);
    }

    #[tokio::test]
    async fn abort_from_active() {
        let svc = InMemoryAgentService::new();
        let tenant_id = uuid::Uuid::new_v4();
        let actor = make_actor(TenantId(tenant_id));
        let agent = svc
            .register_agent(
                RegisterAgentCommand {
                    tenant_id: TenantId(tenant_id),
                    agent_type: AgentType::Codex,
                    provider: "openai".to_string(),
                    version: "1.0".to_string(),
                    capabilities: vec![],
                    policy_template_id: None,
                    actor_user_id: UserId::from(actor.user_id),
                },
                &actor,
            )
            .await
            .unwrap();
        let session = svc
            .start_session(
                StartSessionCommand {
                    tenant_id: TenantId(tenant_id),
                    agent_id: agent.id,
                    worktree_id: WorktreeId::new(),
                    work_item_id: WorkItemId::new(),
                    intent: "test".to_string(),
                    context_packet_id: None,
                    actor_user_id: UserId::from(actor.user_id),
                },
                &actor,
            )
            .await
            .unwrap();
        let id = session.id;
        svc.transition_status(
            TransitionStatusCommand {
                tenant_id: TenantId(tenant_id),
                session_id: id,
                from: AgentSessionStatus::Created,
                to: AgentSessionStatus::Starting,
                reason: None,
                actor_user_id: UserId::from(actor.user_id),
            },
            &actor,
        )
        .await
        .unwrap();
        svc.transition_status(
            TransitionStatusCommand {
                tenant_id: TenantId(tenant_id),
                session_id: id,
                from: AgentSessionStatus::Starting,
                to: AgentSessionStatus::Running,
                reason: None,
                actor_user_id: UserId::from(actor.user_id),
            },
            &actor,
        )
        .await
        .unwrap();
        let s = svc
            .abort_session(
                AbortSessionCommand {
                    tenant_id: TenantId(tenant_id),
                    session_id: id,
                    reason: "user requested".to_string(),
                    actor_user_id: UserId::from(actor.user_id),
                },
                &actor,
            )
            .await
            .unwrap();
        assert_eq!(s.status, AgentSessionStatus::Aborted);
        assert!(s.ended_at.is_some());
    }

    #[tokio::test]
    async fn list_by_worktree() {
        let svc = InMemoryAgentService::new();
        let tenant_id = uuid::Uuid::new_v4();
        let actor = make_actor(TenantId(tenant_id));
        let agent = svc
            .register_agent(
                RegisterAgentCommand {
                    tenant_id: TenantId(tenant_id),
                    agent_type: AgentType::Codex,
                    provider: "openai".to_string(),
                    version: "1.0".to_string(),
                    capabilities: vec![],
                    policy_template_id: None,
                    actor_user_id: UserId::from(actor.user_id),
                },
                &actor,
            )
            .await
            .unwrap();
        let wt = WorktreeId::new();
        svc.start_session(
            StartSessionCommand {
                tenant_id: TenantId(tenant_id),
                agent_id: agent.id,
                worktree_id: wt,
                work_item_id: WorkItemId::new(),
                intent: "a".to_string(),
                context_packet_id: None,
                actor_user_id: UserId::from(actor.user_id),
            },
            &actor,
        )
        .await
        .unwrap();
        svc.start_session(
            StartSessionCommand {
                tenant_id: TenantId(tenant_id),
                agent_id: agent.id,
                worktree_id: wt,
                work_item_id: WorkItemId::new(),
                intent: "b".to_string(),
                context_packet_id: None,
                actor_user_id: UserId::from(actor.user_id),
            },
            &actor,
        )
        .await
        .unwrap();
        let sessions = svc
            .list_by_worktree(
                ListByWorktreeQuery {
                    tenant_id: TenantId(tenant_id),
                    worktree_id: wt,
                },
                &actor,
            )
            .await
            .unwrap();
        assert_eq!(sessions.len(), 2);
    }

    #[tokio::test]
    async fn create_policy_template() {
        let svc = InMemoryAgentService::new();
        let tenant_id = uuid::Uuid::new_v4();
        let actor = make_actor(TenantId(tenant_id));
        let tpl = svc
            .create_policy_template(
                CreatePolicyTemplateCommand {
                    tenant_id: TenantId(tenant_id),
                    name: "conservative".to_string(),
                    policy: AgentPolicy::conservative(),
                    actor_user_id: UserId::from(actor.user_id),
                },
                &actor,
            )
            .await
            .unwrap();
        assert_eq!(tpl.name, "conservative");
    }

    #[tokio::test]
    async fn record_tool_activity() {
        let svc = InMemoryAgentService::new();
        let tenant_id = uuid::Uuid::new_v4();
        let actor = make_actor(TenantId(tenant_id));
        let agent = svc
            .register_agent(
                RegisterAgentCommand {
                    tenant_id: TenantId(tenant_id),
                    agent_type: AgentType::Codex,
                    provider: "openai".to_string(),
                    version: "1.0".to_string(),
                    capabilities: vec![],
                    policy_template_id: None,
                    actor_user_id: UserId::from(actor.user_id),
                },
                &actor,
            )
            .await
            .unwrap();
        let session = svc
            .start_session(
                StartSessionCommand {
                    tenant_id: TenantId(tenant_id),
                    agent_id: agent.id,
                    worktree_id: WorktreeId::new(),
                    work_item_id: WorkItemId::new(),
                    intent: "test".to_string(),
                    context_packet_id: None,
                    actor_user_id: UserId::from(actor.user_id),
                },
                &actor,
            )
            .await
            .unwrap();
        let s = svc
            .record_tool_activity(
                RecordToolActivityCommand {
                    tenant_id: TenantId(tenant_id),
                    session_id: session.id,
                    tool: "read_file".to_string(),
                    count: 3,
                },
                &actor,
            )
            .await
            .unwrap();
        assert_eq!(s.tool_activity_summary.get("read_file"), Some(&3));
    }
}

// =====================================================================
// AI Session loop (ULYS-98-W4.3 Agent mode)
// Per docs/briefs/ulys-98-star-cursor-min-v1.md Sub-task 4.3
// v0.0.1: 1-mock-step loop. W4.3 wires DispatchProvider + agent-bridge::tool.
// =====================================================================

// v1.0.1 follow-up: ai_session_inline stub 文档暂不全, allow(missing_docs) 兜底.
// v1.0.2 文档补全 (per docs/specs/star-cursor-min-spec.md section 1.4).
//
// v1.0.3 (ULYS-204 PI-3) follow-up: registered `pub mod loop_boundary;`
// below with full docs (per SRS-PI-BORROW-001 §4 FR-13~18 + §7 AC-4).
// 守门 #11 缺标比错标: 0 重复加 serde/tokio/uuid/chrono/async-trait/thiserror/star-context.
//
// ULYS-204 (PI-3): `AgentLoopBoundary` trait + StreamFn no-throw contract
// (per SRS-PI-BORROW-001 §4 FR-13~18 + §7 AC-4). 100% 文档化 -- 守门
// `missing_docs = "deny"` 已 verify (per ULYS-181 PI-5 policy_hooks.rs 同款).
pub mod loop_boundary;

// Versioned provider/profile snapshots used by Run admission and execution.
pub mod engineering_loop;
pub mod execution_profile;

// ULYS-181 (PI-5): `PolicyHook` trait + `PolicyHooks` container + audit hooks
// (per SRS-PI-BORROW-001 §4 FR-24~26 + §7 AC-6). PI-3 (`loop_boundary.rs`)
// 直接 use 这套抽象; 守门 `unreachable_pub = "deny"` 通过 re-export 暴露
// 给 Application 层 (`crates/api`).
pub mod policy_hooks;

// PI-3 公共符号 re-export (避免 Application 层 `crate::loop_boundary::policy_hooks` 双段路径).
pub use loop_boundary::{
    default_stream_fn, simulated_failure_stream, AgentLoopBoundary, BoundaryError, ConvertOutcome,
    DefaultLoopBoundary, FailureMode, InternalContext, InternalMessage, InternalRole,
    LoopBoundaryContext, NoThrowProbe, StreamFn, ToolCallRequest, TransformOutcome,
};
pub use policy_hooks::{
    apply_after_tool_call_hooks, apply_before_tool_call_hooks, AuditEventSpec, AuditSink,
    NoopAuditSink, PolicyDecision, PolicyHook, PolicyHooks, ToolCallHookContext, ToolCallOutcome,
};

#[allow(missing_docs)]
pub mod ai_session_inline {
    use domain_llm::chat::{ChatMessage, ChatRequest, ChatRole};
    use domain_llm::{LlmProvider, LlmProviderRegistryError};
    use serde::{Deserialize, Serialize};
    use std::sync::Arc;
    use thiserror::Error;
    use uuid::Uuid;

    #[derive(Debug, Error)]
    pub enum AiSessionError {
        #[error("provider error: {0}")]
        Provider(#[from] LlmProviderRegistryError),
        #[error("tool error: {0}")]
        Tool(String),
        #[error("max steps exceeded")]
        MaxStepsExceeded,
        #[error("invalid state: {0}")]
        InvalidState(String),
    }

    #[derive(Debug, Clone, Serialize, Deserialize)]
    pub struct AiStep {
        pub step_id: Uuid,
        pub thought: String,
        pub tool_call: Option<serde_json::Value>,
        pub observation: Option<String>,
    }

    #[derive(Debug, Clone, Serialize, Deserialize)]
    pub struct AiSessionState {
        pub session_id: Uuid,
        pub steps: Vec<AiStep>,
        pub final_answer: Option<String>,
        pub max_steps: u32,
    }

    pub async fn run_agent_loop(
        provider: Arc<dyn LlmProvider>,
        user_prompt: String,
        max_steps: u32,
    ) -> Result<AiSessionState, AiSessionError> {
        let mut state = AiSessionState {
            session_id: Uuid::new_v4(),
            steps: Vec::new(),
            final_answer: None,
            max_steps,
        };

        let mut messages = vec![ChatMessage::user(user_prompt.clone())];
        for step_idx in 0..max_steps {
            let req = ChatRequest {
                model: "claude-3-5-sonnet-20241022".to_string(),
                messages: messages.clone(),
                temperature: None,
                max_tokens: Some(512),
                request_id: Some(Uuid::new_v4()),
                thinking_level: None,
            };
            let resp = provider.chat_completion(req).await?;
            let thought = resp.message.content.clone();
            let step = AiStep {
                step_id: Uuid::new_v4(),
                thought: thought.clone(),
                tool_call: None,
                observation: None,
            };
            state.steps.push(step);
            if !thought.trim().is_empty() {
                messages.push(ChatMessage {
                    role: ChatRole::Assistant,
                    content: thought.clone(),
                });
            }
            let looks_done = thought.to_ascii_lowercase().contains("done")
                || thought.to_ascii_lowercase().contains("final answer");
            if looks_done || step_idx + 1 >= max_steps {
                state.final_answer = Some(thought);
                break;
            }
        }

        if state.final_answer.is_none() && state.steps.len() as u32 >= state.max_steps {
            return Err(AiSessionError::MaxStepsExceeded);
        }
        Ok(state)
    }
}

// PI-9 W5/W6 (per ULYS-207 PI-9): CollabPreemptionBridge + CollabSteeringCommand
// (per SRS-PI-BORROW-001 §4 FR-30). 跟 application crate 的 SteeringSinkBridge
// 集成.
pub mod queue;

// W12 第一阶段 (WBS 7.13): capability profile 固定 (name/version/digest,
// digest 不匹配 fail closed) + 插件生命周期状态机 (安装/升级/卸载/drain,
// 热卸载 = 先停新准入再 drain)。纯逻辑 + 测试, 插件不加载进主进程。
pub mod capability_profile;
pub mod plugin_lifecycle;
/// Stage-aware dynamic tool gating and deferred tool loading.
pub mod tool_gating;
/// Interactive one-time approval tokens and shadow checkpoint rollback guard.
pub mod approval_checkpoint;
/// Swarm file-ownership lease lock, independent verifier verdict, and oscillation circuit breaker.
pub mod swarm_governance;
/// Two-tier smart context compaction and tenant-isolated transcript archive.
pub mod transcript_archive;
/// Trusted Star Host Broker pairing and single-use RuntimeOperationGrantV1 anti-replay registry.
pub mod host_broker;
/// Real Git shadow snapshot capture and verification executor.
pub mod git_snapshot;
