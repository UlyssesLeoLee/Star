/* @cypher schema=1 source_sha256=0fad02e9e9575ea9881d45085750cd9cdb26bca592324361a49cb9664a7d2bad
MERGE (self:File {path:"crates/domain-defect/src/lib.rs"})
MERGE (svc:Type {id:"crates/domain-defect/src/lib.rs::InMemoryDefectService",kind:"struct"})
MERGE (err:Type {id:"crates/domain-defect/src/lib.rs::DefectError",kind:"enum"})
MERGE (self)-[:DEFINES]->(svc)
MERGE (self)-[:DEFINES]->(err)
@endcypher */
//! domain-defect crate — 智能缺陷管理领域
//!
//! 详细 spec: docs/detailed-design/DD-DEFECT-INTELLIGENCE-001.md
//! 基本设计: docs/basic-design/BD-DEFECT-INTELLIGENCE-001.md
//! 要件定义: docs/requirements/SRS-DEFECT-INTELLIGENCE-001.md
//!
//! ## 职责
//! 缺陷（Bug WorkItem）的生命周期：分诊、确认、处理、提交验证、关闭、重开；
//! 缺陷字段、关系、验证记录、智能建议草稿、分诊操作。
//!
//! ## 复用原则（per SRS §1.3、BD §4）
//! 复用 WorkItem、看板、验证、评论、附件、审计、通知、授权组件；
//! 不新造第二套权威缺陷列表。缺陷以 Bug WorkItem 承载，扩展字段由本域持久化。
//!
//! ## 持久化与授权边界
//! - 生产适配器 `PgDefectService` 通过 PostgreSQL 事务写入 `defect.*` 表并同事务写审计与 Outbox；
//! - `InMemoryDefectService` 仅供单元测试与无数据库契约测试显式构造使用；
//! - 所有读写均 fail-closed 校验租户与 Project 归属及写/验证权限。

use async_trait::async_trait;
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::{Arc, RwLock};
use thiserror::Error;
use uuid::Uuid;

pub mod pg_schema;
pub use crate::pg_service::PgDefectService;

/// Combined trait for defect service (command + query)
pub trait DefectPort: DefectCommandPort + DefectQueryPort + Send + Sync {}

impl<T: DefectCommandPort + DefectQueryPort + Send + Sync> DefectPort for T {}
pub mod pg_service;
// Re-export ActorContext for external use (e.g., star-api-rest routes)
pub use star_context::ActorContext;

use domain_work_item::WorkItemId;

// =====================================================================
// 强类型 ID（复用 domain-work-item 的 WorkItemId，缺陷复用同一 ID 空间）
// =====================================================================

/// 缺陷 ID = WorkItem ID（Bug 类型 WorkItem 承载）
pub type DefectId = WorkItemId;

/// 验证记录 ID
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(transparent)]
pub struct VerificationId(pub Uuid);
impl VerificationId {
    /// 生成新的随机验证记录 ID
    pub fn new() -> Self {
        Self(Uuid::new_v4())
    }
    /// 返回底层 UUID
    pub fn as_uuid(&self) -> Uuid {
        self.0
    }
}
impl From<Uuid> for VerificationId {
    fn from(u: Uuid) -> Self {
        Self(u)
    }
}

/// 智能建议 ID
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(transparent)]
pub struct SuggestionId(pub Uuid);
impl SuggestionId {
    /// 生成新的随机建议 ID
    pub fn new() -> Self {
        Self(Uuid::new_v4())
    }
    /// 返回底层 UUID
    pub fn as_uuid(&self) -> Uuid {
        self.0
    }
}
impl From<Uuid> for SuggestionId {
    fn from(u: Uuid) -> Self {
        Self(u)
    }
}

/// 幂等键（用于重复命令去重，开发阶段以字符串承载，生产迁移至数据库唯一约束）
#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub struct IdempotencyKey(pub String);
impl IdempotencyKey {
    /// 生成随机幂等键
    pub fn new() -> Self {
        Self(uuid::Uuid::new_v4().to_string())
    }
}

/// 缺陷生命周期状态（SRS §2.1）
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum DefectStatus {
    /// 待分诊
    Triage,
    /// 已确认
    Confirmed,
    /// 修复中
    InProgress,
    /// 待验证
    PendingVerify,
    /// 已关闭（须经验证通过）
    Closed,
    /// 待补充信息
    PendingInfo,
    /// 重复缺陷（终态）
    Duplicate,
    /// 无需处理（终态）
    NoAction,
    /// 重新打开
    Reopened,
}

impl DefectStatus {
    /// 返回持久化层小写枚举字符串
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Triage => "triage",
            Self::Confirmed => "confirmed",
            Self::InProgress => "in_progress",
            Self::PendingVerify => "pending_verify",
            Self::Closed => "closed",
            Self::PendingInfo => "pending_info",
            Self::Duplicate => "duplicate",
            Self::NoAction => "no_action",
            Self::Reopened => "reopened",
        }
    }

    /// 校验状态流转是否符合缺陷状态机规则
    pub fn can_transition(from: Self, to: Self) -> Result<(), String> {
        use DefectStatus::*;
        matches_terminal_transition(from, to)?;

        let allowed = match (from, to) {
            (Triage, Confirmed)
            | (Triage, PendingInfo)
            | (Triage, Duplicate)
            | (Triage, NoAction) => true,
            (PendingInfo, Triage) | (PendingInfo, Confirmed) => true,
            (Confirmed, InProgress) => true,
            (InProgress, PendingVerify) => true,
            (PendingVerify, Closed) | (PendingVerify, Reopened) => true,
            (Closed, Reopened) => true,
            (Reopened, InProgress) => true,
            _ => false,
        };
        if allowed {
            return Ok(());
        }
        Err(format!(
            "禁止的状态流转：{} -> {}。缺陷必须经过“待验证”验证通过后才能关闭；\
             Duplicate/NoAction 为终态，不可再流转。",
            from.as_str(),
            to.as_str()
        ))
    }
}

fn matches_terminal_transition(from: DefectStatus, to: DefectStatus) -> Result<(), String> {
    use DefectStatus::*;
    if matches!(from, Duplicate | NoAction) {
        return Err(format!(
            "禁止的状态流转：{} -> {}。{} 已是终态，不可再流转。",
            from.as_str(),
            to.as_str(),
            from.as_str()
        ));
    }
    Ok(())
}

/// 缺陷严重度（SRS §2.1）
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum DefectSeverity {
    /// 阻断级（P0 核心不可用）
    S1,
    /// 严重（主要功能受损）
    S2,
    /// 一般（次要或存在绕行方案）
    S3,
    /// 轻微（体验/文案/外观问题）
    S4,
    /// 待定/未知严重度
    Unknown,
}
impl DefectSeverity {
    /// 返回持久化层枚举字符串
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::S1 => "S1",
            Self::S2 => "S2",
            Self::S3 => "S3",
            Self::S4 => "S4",
            Self::Unknown => "unknown",
        }
    }
}

/// 缺陷优先级（SRS §2.1）
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum DefectPriority {
    /// 最高优先级（立即修复）
    P0,
    /// 高优先级
    P1,
    /// 中优先级
    P2,
    /// 低优先级
    P3,
    /// 未排期
    Unscheduled,
}
impl DefectPriority {
    /// 返回持久化层枚举字符串
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::P0 => "P0",
            Self::P1 => "P1",
            Self::P2 => "P2",
            Self::P3 => "P3",
            Self::Unscheduled => "unscheduled",
        }
    }
}

/// 缺陷发现阶段（SRS FR-DI-003）
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum DiscoveryStage {
    /// 需求阶段
    Requirements,
    /// 设计阶段
    Design,
    /// 实现阶段
    Implementation,
    /// 单元测试阶段
    UnitTest,
    /// 集成测试阶段
    IntegrationTest,
    /// 系统测试阶段
    SystemTest,
    /// 发布后线上阶段
    ReleasePost,
    /// 未知阶段
    Unknown,
}
impl DiscoveryStage {
    /// 返回持久化层枚举字符串
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Requirements => "requirements",
            Self::Design => "design",
            Self::Implementation => "implementation",
            Self::UnitTest => "unit_test",
            Self::IntegrationTest => "integration_test",
            Self::SystemTest => "system_test",
            Self::ReleasePost => "release_post",
            Self::Unknown => "unknown",
        }
    }
}

/// 缺陷验证结果（SRS FR-DI-006 / BD §6）
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum VerificationResult {
    /// 验证通过
    Passed,
    /// 验证未通过
    Failed,
}
impl VerificationResult {
    /// 返回持久化层小写枚举字符串
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Passed => "passed",
            Self::Failed => "failed",
        }
    }
}

/// 缺陷验证记录实体
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DefectVerification {
    /// 验证记录 ID
    pub id: VerificationId,
    /// 所属缺陷 ID
    pub defect_id: DefectId,
    /// 执行验证的用户 ID
    pub verifier_id: Uuid,
    /// 本次验证针对的修复版本
    pub fix_version: String,
    /// 验证方法说明
    pub method: Option<String>,
    /// 验证结果
    pub result: VerificationResult,
    /// 关联证据对象 ID
    pub evidence_id: Option<Uuid>,
    /// 创建时间
    pub created_at: DateTime<Utc>,
    /// 软删除时间
    pub deleted_at: Option<DateTime<Utc>>,
}

impl DefectVerification {
    /// 构建一条新的缺陷验证记录
    pub fn new(
        id: VerificationId,
        defect_id: DefectId,
        verifier_id: Uuid,
        fix_version: String,
        method: Option<String>,
        result: VerificationResult,
        evidence_id: Option<Uuid>,
    ) -> Self {
        Self {
            id,
            defect_id,
            verifier_id,
            fix_version,
            method,
            result,
            evidence_id,
            created_at: Utc::now(),
            deleted_at: None,
        }
    }
}

/// 智能分诊建议采纳状态（SRS FR-DI-007 / BD §7）
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum SuggestionStatus {
    /// 草稿待审阅
    Draft,
    /// 已采纳
    Adopted,
    /// 已忽略
    Ignored,
}

/// 智能分诊建议实体
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DefectSuggestion {
    /// 建议 ID
    pub id: SuggestionId,
    /// 所属缺陷 ID
    pub defect_id: DefectId,
    /// 建议严重度
    pub suggested_severity: Option<DefectSeverity>,
    /// 建议优先级
    pub suggested_priority: Option<DefectPriority>,
    /// 建议发现阶段
    pub suggested_discovery_stage: Option<DiscoveryStage>,
    /// 建议理由
    pub reason: Option<String>,
    /// 建议处理状态
    pub status: SuggestionStatus,
    /// 生成时间
    pub created_at: DateTime<Utc>,
}

impl DefectSuggestion {
    /// 构建一条待审阅的智能分诊建议草稿
    pub fn new(
        id: SuggestionId,
        defect_id: DefectId,
        suggested_severity: Option<DefectSeverity>,
        suggested_priority: Option<DefectPriority>,
        suggested_discovery_stage: Option<DiscoveryStage>,
        reason: Option<String>,
    ) -> Self {
        Self {
            id,
            defect_id,
            suggested_severity,
            suggested_priority,
            suggested_discovery_stage,
            reason,
            status: SuggestionStatus::Draft,
            created_at: Utc::now(),
        }
    }
}

/// 缺陷实体（T，SCD2，业务事实禁止物理删除）
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Defect {
    /// 缺陷 ID（与 Bug WorkItem 同空间）
    pub id: DefectId,
    /// 所属租户 ID
    pub tenant_id: Uuid,
    /// 所属 Project ID
    pub project_id: Uuid,
    /// 关联 Lane ID
    pub lane_id: Option<Uuid>,
    /// 关联 Worktree ID
    pub worktree_id: Option<WorkItemId>,
    /// 关联 Branch ID
    pub branch_id: Option<Uuid>,
    /// 关联分支名称
    pub branch_name: Option<String>,
    /// 缺陷标题
    pub title: String,
    /// 问题现象描述
    pub phenomenon: String,
    /// 预期结果
    pub expected_result: Option<String>,
    /// 实际结果
    pub actual_result: Option<String>,
    /// 复现步骤
    pub reproduction_steps: Option<String>,
    /// 影响范围
    pub impact_scope: Option<String>,
    /// 发现阶段
    pub discovery_stage: Option<DiscoveryStage>,
    /// 严重度
    pub severity: DefectSeverity,
    /// 优先级
    pub priority: DefectPriority,
    /// 当前生命周期状态
    pub status: DefectStatus,
    /// 报告人 ID
    pub reporter_id: Uuid,
    /// 当前经办人 ID
    pub assignee_id: Option<Uuid>,
    /// **实际修复者/执行者**身份（per FR-DI-018 + 决策 D-DI-02）。
    ///
    /// 由"进入 in_progress / pending_verify 的那次状态流转"的**已验证会话**
    /// 写入（服务端从 ActorContext 取，不接受客户端指定）——
    /// 这才是"谁真正修了它"的事实，区别于 `assignee_id`（分派责任人，
    /// 可能从未动手）。
    ///
    /// 验证独立性以此为准：验证人不得等于 `fixer_id`（管理员豁免须留理由）。
    pub fixer_id: Option<Uuid>,
    /// 复现环境描述
    pub environment: Option<String>,
    /// 标签集合
    pub labels: Vec<String>,
    /// 发现版本号
    pub discovery_version: Option<String>,
    /// 修复版本号
    pub fix_version: Option<String>,
    /// 乐观锁版本号
    pub lifecycle_version: u32,
    /// 创建时间
    pub created_at: DateTime<Utc>,
    /// 最近更新时间
    pub updated_at: DateTime<Utc>,
    /// 软删除时间
    pub deleted_at: Option<DateTime<Utc>>,
}

impl Defect {
    /// 创建一个处于 `Triage` 初始状态的缺陷实例
    pub fn new(
        id: DefectId,
        tenant_id: Uuid,
        project_id: Uuid,
        reporter_id: Uuid,
        title: String,
        phenomenon: String,
    ) -> Self {
        let now = Utc::now();
        Self {
            id,
            tenant_id,
            project_id,
            lane_id: None,
            worktree_id: None,
            branch_id: None,
            branch_name: None,
            title,
            phenomenon,
            expected_result: None,
            actual_result: None,
            reproduction_steps: None,
            impact_scope: None,
            discovery_stage: None,
            severity: DefectSeverity::Unknown,
            priority: DefectPriority::Unscheduled,
            status: DefectStatus::Triage,
            reporter_id,
            fixer_id: None,
            assignee_id: None,
            environment: None,
            labels: vec![],
            discovery_version: None,
            fix_version: None,
            lifecycle_version: 1,
            created_at: now,
            updated_at: now,
            deleted_at: None,
        }
    }
}

/// 缺陷领域错误类型
#[derive(Debug, Error)]
pub enum DefectError {
    /// 缺陷或关联记录不存在
    #[error("not found: {0}")]
    NotFound(String),
    /// 调用者缺少必要操作权限
    #[error("permission denied: {0}")]
    PermissionDenied(String),
    /// 跨租户访问被拒绝
    #[error("cross-tenant access denied: defect tenant {0} vs actor tenant {1}")]
    CrossTenantDenied(Uuid, Uuid),
    /// 跨 Project 访问被拒绝
    #[error("cross-project access denied: defect project {0} vs actor project {1}")]
    CrossProjectDenied(Uuid, Uuid),
    /// 状态机流转不合法
    #[error("invalid state transition: {from} -> {to}: {reason}")]
    InvalidTransition {
        /// 当前状态
        from: String,
        /// 目标状态
        to: String,
        /// 拒绝原因
        reason: String,
    },
    /// 版本或状态并发冲突
    #[error("conflict: {0}")]
    Conflict(String),
    /// 幂等键已消耗且请求不匹配
    #[error("idempotency key already used: {0}")]
    IdempotencyKeyUsed(String),
    /// 验证版本与修复版本不匹配
    #[error("verification mismatch: {0}")]
    VerificationMismatch(String),
    /// 内部或存储层错误
    #[error("internal: {0}")]
    Internal(String),
}

// =====================================================================
// 命令 DTO
// =====================================================================

/// 创建缺陷命令
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CreateDefectCommand {
    /// 幂等键（可选）
    pub idempotency_key: Option<IdempotencyKey>,
    /// 所属租户 ID
    pub tenant_id: Uuid,
    /// 所属 Project ID
    pub project_id: Uuid,
    /// 关联 Lane ID
    pub lane_id: Option<Uuid>,
    /// 关联 Worktree ID
    pub worktree_id: Option<WorkItemId>,
    /// 关联 Branch ID
    pub branch_id: Option<Uuid>,
    /// 关联分支名称
    pub branch_name: Option<String>,
    /// 缺陷标题
    pub title: String,
    /// 现象描述
    pub phenomenon: String,
    /// 预期结果
    pub expected_result: Option<String>,
    /// 实际结果
    pub actual_result: Option<String>,
    /// 复现步骤
    pub reproduction_steps: Option<String>,
    /// 影响范围
    pub impact_scope: Option<String>,
    /// 发现阶段
    pub discovery_stage: Option<String>,
    /// 严重度
    pub severity: Option<String>,
    /// 优先级
    pub priority: Option<String>,
    /// 报告人 ID
    pub reporter_id: Uuid,
    /// 复现环境
    pub environment: Option<String>,
    /// 标签集合
    pub labels: Vec<String>,
    /// 发现版本号
    pub discovery_version: Option<String>,
}

/// 缺陷状态流转命令
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TransitionDefectCommand {
    /// 幂等键（可选）
    pub idempotency_key: Option<IdempotencyKey>,
    /// 目标生命周期状态
    pub target_status: DefectStatus,
    /// 乐观锁期望版本号
    pub expected_version: Option<u32>,
    /** 提交修复版本（在进入 in_progress / pending_verify 时设定，供 submit_verification 校验） */
    pub fix_version: Option<String>,
    /// 实际修复者（可选）。由进入 in_progress 的会话声明**真正执行修复的人**，
    /// 不等于代改状态的经办人。缺省 = 经办人本人。非管理员不得代他人声明；
    /// 进入 pending_verify 后修复者冻结，变更须先 Reopened → InProgress。
    pub fixer_id: Option<Uuid>,
}

/// 提交缺陷验证命令
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SubmitVerificationCommand {
    /// 幂等键（可选）
    pub idempotency_key: Option<IdempotencyKey>,
    /// 被验证的修复版本号
    pub fix_version: String,
    /// 验证方式说明
    pub verification_method: Option<String>,
    /// 验证结果（true 通过 / false 未通过）
    pub result: bool,
    /// 验证证据 ID
    pub evidence_id: Option<Uuid>,
    /// 管理员豁免理由（当验证人 = 实际修复者/报告人 且为管理员时必填，per FR-DI-018 + D-DI-02）。
    /// 非管理员或无独立性冲突时可为空。
    pub exemption_reason: Option<String>,
}

/// 缺陷列表摘要 DTO
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DefectListItem {
    /// 缺陷 ID
    pub id: DefectId,
    /// 缺陷标题
    pub title: String,
    /// 当前状态
    pub status: DefectStatus,
    /// 严重度
    pub severity: DefectSeverity,
    /// 优先级
    pub priority: DefectPriority,
    /// 报告人 ID
    pub reporter_id: Uuid,
    /// 经办人 ID
    pub assignee_id: Option<Uuid>,
    /// 关联 Lane ID
    pub lane_id: Option<Uuid>,
    /// 关联 Worktree ID
    pub worktree_id: Option<WorkItemId>,
    /// 关联分支名称
    pub branch_name: Option<String>,
    /// 修复版本号
    pub fix_version: Option<String>,
    /// 生命周期版本号
    pub lifecycle_version: u32,
    /// 最近更新时间
    pub updated_at: DateTime<Utc>,
}

impl From<&Defect> for DefectListItem {
    fn from(d: &Defect) -> Self {
        Self {
            id: d.id,
            title: d.title.clone(),
            status: d.status,
            severity: d.severity,
            priority: d.priority,
            reporter_id: d.reporter_id,
            assignee_id: d.assignee_id,
            lane_id: d.lane_id,
            worktree_id: d.worktree_id,
            branch_name: d.branch_name.clone(),
            fix_version: d.fix_version.clone(),
            lifecycle_version: d.lifecycle_version,
            updated_at: d.updated_at,
        }
    }
}

/// 缺陷领域写命令端口
#[async_trait]
pub trait DefectCommandPort: Send + Sync {
    /// 创建缺陷
    async fn create_defect(
        &self,
        cmd: CreateDefectCommand,
        actor: &ActorContext,
    ) -> Result<Defect, DefectError>;
    /// 执行受控状态流转
    async fn transition_status(
        &self,
        defect_id: DefectId,
        cmd: TransitionDefectCommand,
        actor: &ActorContext,
    ) -> Result<Defect, DefectError>;
    /// 提交独立验证结果
    async fn submit_verification(
        &self,
        defect_id: DefectId,
        cmd: SubmitVerificationCommand,
        actor: &ActorContext,
    ) -> Result<(Defect, DefectVerification), DefectError>;
}

/// 缺陷领域查询端口
#[async_trait]
pub trait DefectQueryPort: Send + Sync {
    /// 查询单个缺陷详情
    async fn get_defect(
        &self,
        defect_id: DefectId,
        actor: &ActorContext,
    ) -> Result<Defect, DefectError>;
    /// 查询指定 Project（及可选 Lane）下的缺陷列表
    async fn list_defects(
        &self,
        project_id: Uuid,
        lane_id: Option<Uuid>,
        actor: &ActorContext,
    ) -> Result<Vec<DefectListItem>, DefectError>;
    /// 查询指定缺陷的验证记录
    async fn list_verifications(
        &self,
        defect_id: DefectId,
        actor: &ActorContext,
    ) -> Result<Vec<DefectVerification>, DefectError>;
}

// =====================================================================
// 授权上下文帮助
// =====================================================================

fn actor_tenant(actor: &ActorContext) -> Uuid {
    actor.tenant_id
}

fn actor_user(actor: &ActorContext) -> Uuid {
    actor.user_id
}

pub(crate) fn check_project_access(
    actor: &ActorContext,
    project_id: Uuid,
) -> Result<(), DefectError> {
    if actor.can_access_project(project_id) {
        return Ok(());
    }
    Err(DefectError::CrossProjectDenied(
        project_id,
        actor_tenant(actor),
    ))
}

pub(crate) fn check_defect_write_capability(actor: &ActorContext) -> Result<(), DefectError> {
    use star_context::roles::*;
    if actor.is_platform_admin()
        || actor.has_role(TENANT_ADMIN)
        || actor.has_role(PROJECT_ADMIN)
        || actor.has_role(DEVELOPER)
    {
        return Ok(());
    }
    Err(DefectError::PermissionDenied(
        "当前角色无缺陷写入权限，需 developer / project_admin / tenant_admin 或平台管理员".into(),
    ))
}

/// 是否缺陷管理员（平台管理员 / 租户管理员 / 项目管理员）
pub(crate) fn is_defect_admin(actor: &ActorContext) -> bool {
    use star_context::roles::*;
    actor.is_platform_admin() || actor.has_role(TENANT_ADMIN) || actor.has_role(PROJECT_ADMIN)
}

/// 解析实际修复者身份（per FR-DI-018 + D-DI-02）。
///
/// 缺省取**经办会话主体**；仅管理员可代他人声明（代记事实须进审计）。
/// 非管理员代他人声明 → 拒绝，防止通过改身份绕过"验证人 ≠ 修复人"。
pub(crate) fn resolve_fixer_identity(
    actor: &ActorContext,
    declared: Option<Uuid>,
) -> Result<Uuid, DefectError> {
    let actor_id = actor_user(actor);
    match declared {
        Some(fixer) if fixer != actor_id && !is_defect_admin(actor) => {
            Err(DefectError::PermissionDenied(
                "只有管理员可以代他人声明实际修复者（修复独立性约束）".into(),
            ))
        }
        Some(fixer) => Ok(fixer),
        None => Ok(actor_id),
    }
}

/// 验证能力与**独立性**校验（per FR-DI-018 + 决策 D-DI-02）。
///
/// 独立性基准 = **实际修复者/执行者**（`fixer_id`，由进入 in_progress /
/// pending_verify 的那次流转的已验证会话或管理员代记写入），**不是**报告人。
/// 报告人只有在其同时也是实际修复者时才构成冲突。
///
/// - `fixer_id = Some(f)`：验证人不得等于 `f`。
/// - `fixer_id = None`：修复者身份未知 → **不能推断独立验证成立**，
///   非管理员一律拒绝；管理员须显式豁免并留理由。
///
/// 管理员豁免不静默：`exemption_reason` 必须非空，并写入审计事件 payload
/// （per DD §5.2 D-DI-02 "例外须显式记录授权理由"）。
fn check_defect_verify_capability(
    actor: &ActorContext,
    defect_reporter_id: Uuid,
    defect_fixer_id: Option<Uuid>,
    exemption_reason: Option<&str>,
) -> Result<(), DefectError> {
    use star_context::roles::*;
    let is_admin = is_defect_admin(actor);
    let is_dev = actor.has_role(DEVELOPER);
    if !is_admin && !is_dev {
        return Err(DefectError::PermissionDenied(
            "当前角色无缺陷验证权限".into(),
        ));
    }
    let verifier = actor_user(actor);
    let require_exemption = || -> Result<(), DefectError> {
        exemption_reason
            .filter(|s| !s.trim().is_empty())
            .map(|_| ())
            .ok_or_else(|| {
                DefectError::PermissionDenied(
                    "管理员豁免独立性校验需提供非空 exemption_reason".into(),
                )
            })
    };
    // 无修复者记录：不能假定独立性成立（保守 fail-closed）。
    let Some(fixer) = defect_fixer_id else {
        if is_admin {
            return require_exemption();
        }
        if verifier == defect_reporter_id {
            return Err(DefectError::PermissionDenied(
                "验证独立性要求：缺陷缺少实际修复者记录，且验证人是报告人，不能验证自己报告的缺陷"
                    .into(),
            ));
        }
        return Err(DefectError::PermissionDenied(
            "无法证明独立验证：缺陷缺少实际修复者记录。请先由修复执行者在进入 in_progress 时登记修复者，或由管理员提供 exemption_reason 豁免"
                .into(),
        ));
    };
    if verifier == fixer {
        if !is_admin {
            return Err(DefectError::PermissionDenied(
                "验证独立性要求：验证人不能是实际修复者".to_string(),
            ));
        }
        require_exemption()?;
    }
    Ok(())
}

// =====================================================================
// 审计与 Outbox 接口预留（生产未接入前保持 fail-closed）
// =====================================================================

/// 缺陷审计事件
#[derive(Debug, Clone)]
pub struct AuditEvent {
    /// 事件类型
    pub event_type: String,
    /// 操作者用户 ID
    pub actor_user_id: Uuid,
    /// 租户 ID
    pub tenant_id: Uuid,
    /// 关联 Project ID
    pub project_id: Option<Uuid>,
    /// 目标实体 ID
    pub target_id: Option<String>,
    /// 审计载荷
    pub payload: serde_json::Value,
    /// 记录时间
    pub created_at: DateTime<Utc>,
}

/// 缺陷审计端口
pub trait AuditPort: Send + Sync {
    /// 写入一条审计事件
    fn record(&self, event: AuditEvent) -> Result<(), DefectError>;
}

/// 缺陷 Outbox 待投递消息
#[derive(Debug, Clone)]
pub struct OutboxMessage {
    /// 聚合类型
    pub aggregate_type: String,
    /// 聚合 ID
    pub aggregate_id: String,
    /// 事件类型
    pub event_type: String,
    /// 消息载荷
    pub payload: serde_json::Value,
}

/// 缺陷 Outbox 端口
pub trait OutboxPort: Send + Sync {
    /// 发送一条 Outbox 消息
    fn emit(&self, msg: OutboxMessage) -> Result<(), DefectError>;
}

/// 空审计端口实现（仅内存测试用）
pub struct NoopAuditPort;
impl AuditPort for NoopAuditPort {
    fn record(&self, _event: AuditEvent) -> Result<(), DefectError> {
        Ok(())
    }
}

/// 空 Outbox 端口实现（仅内存测试用）
pub struct NoopOutboxPort;
impl OutboxPort for NoopOutboxPort {
    fn emit(&self, _msg: OutboxMessage) -> Result<(), DefectError> {
        Ok(())
    }
}

/// 内存缺陷服务实现（仅单元测试与无数据库契约测试显式使用）
pub struct InMemoryDefectService {
    defects: Arc<RwLock<HashMap<DefectId, Defect>>>,
    verifications: Arc<RwLock<HashMap<VerificationId, DefectVerification>>>,
    #[allow(dead_code)] // 智能建议读侧端口待接线（per WBS Phase B）
    suggestions: Arc<RwLock<HashMap<SuggestionId, DefectSuggestion>>>,
    idempotency_records: Arc<RwLock<HashMap<IdempotencyKey, DefectId>>>,
    audit: Arc<dyn AuditPort + Send + Sync>,
    outbox: Arc<dyn OutboxPort + Send + Sync>,
}

impl InMemoryDefectService {
    /// 构造默认内存缺陷服务（空审计与空 Outbox）
    pub fn new() -> Self {
        Self {
            defects: Arc::new(RwLock::new(HashMap::new())),
            verifications: Arc::new(RwLock::new(HashMap::new())),
            suggestions: Arc::new(RwLock::new(HashMap::new())),
            idempotency_records: Arc::new(RwLock::new(HashMap::new())),
            audit: Arc::new(NoopAuditPort),
            outbox: Arc::new(NoopOutboxPort),
        }
    }

    /// 使用自定义审计与 Outbox 端口构造内存缺陷服务
    pub fn with_ports(
        audit: Arc<dyn AuditPort + Send + Sync>,
        outbox: Arc<dyn OutboxPort + Send + Sync>,
    ) -> Self {
        Self {
            defects: Arc::new(RwLock::new(HashMap::new())),
            verifications: Arc::new(RwLock::new(HashMap::new())),
            suggestions: Arc::new(RwLock::new(HashMap::new())),
            idempotency_records: Arc::new(RwLock::new(HashMap::new())),
            audit,
            outbox,
        }
    }
}

impl Default for InMemoryDefectService {
    fn default() -> Self {
        Self::new()
    }
}

#[async_trait]
impl DefectCommandPort for InMemoryDefectService {
    async fn create_defect(
        &self,
        cmd: CreateDefectCommand,
        actor: &ActorContext,
    ) -> Result<Defect, DefectError> {
        check_defect_write_capability(actor)?;
        if cmd.tenant_id != actor_tenant(actor) {
            return Err(DefectError::CrossTenantDenied(
                cmd.tenant_id,
                actor_tenant(actor),
            ));
        }
        check_project_access(actor, cmd.project_id)?;

        if let Some(key) = &cmd.idempotency_key {
            let records = self.idempotency_records.read().unwrap();
            if let Some(existing_id) = records.get(key) {
                let defects = self.defects.read().unwrap();
                if let Some(d) = defects.get(existing_id) {
                    return Ok(d.clone());
                }
                drop(records);
            }
        }

        let now = Utc::now();
        let defect =
            Defect {
                id: DefectId::new(),
                tenant_id: cmd.tenant_id,
                project_id: cmd.project_id,
                lane_id: cmd.lane_id,
                worktree_id: cmd.worktree_id,
                branch_id: cmd.branch_id,
                branch_name: cmd.branch_name,
                title: cmd.title,
                phenomenon: cmd.phenomenon,
                expected_result: cmd.expected_result,
                actual_result: cmd.actual_result,
                reproduction_steps: cmd.reproduction_steps,
                impact_scope: cmd.impact_scope,
                discovery_stage: cmd.discovery_stage.as_ref().map(|s| s.as_str()).map(
                    |s| match s {
                        "requirements" => DiscoveryStage::Requirements,
                        "design" => DiscoveryStage::Design,
                        "implementation" => DiscoveryStage::Implementation,
                        "unit_test" => DiscoveryStage::UnitTest,
                        "integration_test" => DiscoveryStage::IntegrationTest,
                        "system_test" => DiscoveryStage::SystemTest,
                        "release_post" => DiscoveryStage::ReleasePost,
                        _ => DiscoveryStage::Unknown,
                    },
                ),
                severity: cmd
                    .severity
                    .as_deref()
                    .map(|s| match s {
                        "S1" => DefectSeverity::S1,
                        "S2" => DefectSeverity::S2,
                        "S3" => DefectSeverity::S3,
                        "S4" => DefectSeverity::S4,
                        _ => DefectSeverity::Unknown,
                    })
                    .unwrap_or(DefectSeverity::Unknown),
                priority: cmd
                    .priority
                    .as_deref()
                    .map(|s| match s {
                        "P0" => DefectPriority::P0,
                        "P1" => DefectPriority::P1,
                        "P2" => DefectPriority::P2,
                        "P3" => DefectPriority::P3,
                        _ => DefectPriority::Unscheduled,
                    })
                    .unwrap_or(DefectPriority::Unscheduled),
                status: DefectStatus::Triage,
                reporter_id: cmd.reporter_id,
                fixer_id: None,
                assignee_id: None,
                environment: cmd.environment,
                labels: cmd.labels,
                discovery_version: cmd.discovery_version,
                fix_version: None,
                lifecycle_version: 1,
                created_at: now,
                updated_at: now,
                deleted_at: None,
            };

        let audit_event = AuditEvent {
            event_type: "defect.created".into(),
            actor_user_id: actor_user(actor),
            tenant_id: cmd.tenant_id,
            project_id: Some(cmd.project_id),
            target_id: Some(defect.id.as_uuid().to_string()),
            payload: serde_json::json!({
                "title": &defect.title,
                "severity": defect.severity.as_str(),
                "priority": defect.priority.as_str(),
            }),
            created_at: now,
        };
        self.audit.record(audit_event)?;
        self.outbox.emit(OutboxMessage {
            aggregate_type: "Defect".into(),
            aggregate_id: defect.id.as_uuid().to_string(),
            event_type: "defect.created".into(),
            payload: serde_json::json!({
                "defect_id": defect.id.as_uuid(),
                "project_id": cmd.project_id,
                "tenant_id": cmd.tenant_id,
                "title": &defect.title,
            }),
        })?;

        self.defects
            .write()
            .unwrap()
            .insert(defect.id, defect.clone());

        if let Some(key) = cmd.idempotency_key {
            self.idempotency_records
                .write()
                .unwrap()
                .insert(key, defect.id);
        }

        Ok(defect)
    }

    async fn transition_status(
        &self,
        defect_id: DefectId,
        cmd: TransitionDefectCommand,
        actor: &ActorContext,
    ) -> Result<Defect, DefectError> {
        check_defect_write_capability(actor)?;

        if let Some(key) = &cmd.idempotency_key {
            let records = self.idempotency_records.read().unwrap();
            if let Some(existing_id) = records.get(key) {
                if *existing_id == defect_id {
                    let defects = self.defects.read().unwrap();
                    if let Some(d) = defects.get(existing_id) {
                        return Ok(d.clone());
                    }
                }
                drop(records);
            }
        }

        let mut defects = self.defects.write().unwrap();
        let defect = defects
            .get_mut(&defect_id)
            .ok_or_else(|| DefectError::NotFound(defect_id.as_uuid().to_string()))?;

        if defect.tenant_id != actor_tenant(actor) {
            return Err(DefectError::CrossTenantDenied(
                defect.tenant_id,
                actor_tenant(actor),
            ));
        }
        check_project_access(actor, defect.project_id)?;

        if let Some(expected) = cmd.expected_version {
            if defect.lifecycle_version != expected {
                return Err(DefectError::Conflict(format!(
                    "版本冲突：期望版本 {}, 当前版本 {}，请刷新后重试。",
                    expected, defect.lifecycle_version
                )));
            }
        }

        DefectStatus::can_transition(defect.status, cmd.target_status).map_err(|reason| {
            DefectError::InvalidTransition {
                from: defect.status.as_str().to_string(),
                to: cmd.target_status.as_str().to_string(),
                reason,
            }
        })?;

        let prev_status = defect.status;

        // --- G-25 / INV-SM-03: 关闭前置校验 ---
        // 进入 closed 必须存在**通过的**独立验证记录，且其 fix_version 与
        // 缺陷当前 fix_version 匹配。与 PG 路径 (pg_service.rs) 保持同一口径。
        if cmd.target_status == DefectStatus::Closed {
            let current_fix = defect.fix_version.as_deref();
            let verifications = self.verifications.read().unwrap();
            let latest_passed = verifications
                .values()
                .filter(|v| v.defect_id == defect_id && v.result == VerificationResult::Passed)
                .max_by_key(|v| v.created_at)
                .map(|v| v.fix_version.as_str());
            match (current_fix, latest_passed) {
                (None, _) => {
                    return Err(DefectError::VerificationMismatch(
                        "缺陷尚未设定修复版本，无法关闭：请先提交修复并进入待验证。".into(),
                    ));
                }
                (Some(_), None) => {
                    return Err(DefectError::VerificationMismatch(
                        "关闭前必须存在通过的独立验证记录。请先提交验证（结果为通过）。".into(),
                    ));
                }
                (Some(current), Some(passed)) if current != passed => {
                    return Err(DefectError::VerificationMismatch(format!(
                        "验证记录的修复版本 {passed} 与缺陷当前修复版本 {current} 不一致，无法关闭。"
                    )));
                }
                (Some(_), Some(_)) => {}
            }
        }

        // Validate fixer identity BEFORE any mutation: a rejected transition
        // must not leave partial state behind.
        let is_fix_transition = matches!(
            cmd.target_status,
            DefectStatus::InProgress | DefectStatus::PendingVerify
        );
        if is_fix_transition {
            if cmd.target_status == DefectStatus::PendingVerify && defect.fixer_id.is_some() {
                if let Some(declared) = cmd.fixer_id {
                    if defect.fixer_id != Some(declared) {
                        return Err(DefectError::PermissionDenied(
                            "修复者已在进入 in_progress 时固定；如需变更请先 Reopened 再重新进入 InProgress"
                                .into(),
                        ));
                    }
                }
            } else {
                resolve_fixer_identity(actor, cmd.fixer_id)?;
            }
        }

        defect.status = cmd.target_status;
        defect.lifecycle_version += 1;
        defect.updated_at = Utc::now();
        if matches!(
            cmd.target_status,
            DefectStatus::InProgress | DefectStatus::PendingVerify
        ) {
            // G-20 / FR-DI-018: 修复者由进入 in_progress 的会话声明（缺省 = 经办人），
            // 进入 pending_verify 后冻结，不得在此改写。
            if cmd.target_status == DefectStatus::PendingVerify && defect.fixer_id.is_some() {
                if let Some(declared) = cmd.fixer_id {
                    if defect.fixer_id != Some(declared) {
                        return Err(DefectError::PermissionDenied(
                            "修复者已在进入 in_progress 时固定；如需变更请先 Reopened 再重新进入 InProgress"
                                .into(),
                        ));
                    }
                }
            } else {
                defect.fixer_id = Some(resolve_fixer_identity(actor, cmd.fixer_id)?);
            }
            defect.fix_version = cmd.fix_version.clone();
        }
        let result = defect.clone();

        let audit_event = AuditEvent {
            event_type: "defect.transitioned".into(),
            actor_user_id: actor_user(actor),
            tenant_id: defect.tenant_id,
            project_id: Some(defect.project_id),
            target_id: Some(defect_id.as_uuid().to_string()),
            payload: serde_json::json!({
                "from": prev_status.as_str(),
                "to": cmd.target_status.as_str(),
                "version": defect.lifecycle_version,
                "fixer_id": defect.fixer_id,
                "fixer_declared_by_actor": cmd.fixer_id.is_some(),
            }),
            created_at: Utc::now(),
        };
        self.audit.record(audit_event)?;
        self.outbox.emit(OutboxMessage {
            aggregate_type: "Defect".into(),
            aggregate_id: defect_id.as_uuid().to_string(),
            event_type: "defect.transitioned".into(),
            payload: serde_json::json!({
                "defect_id": defect_id.as_uuid(),
                "from": defect.status.as_str(),
                "to": cmd.target_status.as_str(),
            }),
        })?;

        if let Some(key) = cmd.idempotency_key {
            self.idempotency_records
                .write()
                .unwrap()
                .insert(key, defect_id);
        }

        Ok(result)
    }

    async fn submit_verification(
        &self,
        defect_id: DefectId,
        cmd: SubmitVerificationCommand,
        actor: &ActorContext,
    ) -> Result<(Defect, DefectVerification), DefectError> {
        let mut defects = self.defects.write().unwrap();
        let mut defect = defects
            .get(&defect_id)
            .ok_or_else(|| DefectError::NotFound(defect_id.as_uuid().to_string()))?
            .clone();

        if defect.tenant_id != actor_tenant(actor) {
            return Err(DefectError::CrossTenantDenied(
                defect.tenant_id,
                actor_tenant(actor),
            ));
        }
        check_project_access(actor, defect.project_id)?;
        check_defect_verify_capability(
            actor,
            defect.reporter_id,
            defect.fixer_id,
            cmd.exemption_reason.as_deref(),
        )?;

        if !matches!(
            defect.status,
            DefectStatus::PendingVerify | DefectStatus::Closed | DefectStatus::Reopened
        ) {
            return Err(DefectError::InvalidTransition {
                from: defect.status.as_str().to_string(),
                to: "submit_verification".into(),
                reason: "仅处于“待验证/已关闭/重新打开”的缺陷才能提交验证记录".into(),
            });
        }

        let current_fix = defect.fix_version.as_deref();
        if current_fix.is_none() {
            return Err(DefectError::VerificationMismatch(
                "缺陷尚未设定修复版本，无法提交验证".into(),
            ));
        }
        if current_fix != Some(cmd.fix_version.as_str()) {
            return Err(DefectError::VerificationMismatch(format!(
                "修复版本不匹配：缺陷当前 fix_version={:?}，提交的 fix_version={}",
                current_fix, cmd.fix_version
            )));
        }

        let verification_id = VerificationId::new();
        let result = if cmd.result {
            VerificationResult::Passed
        } else {
            VerificationResult::Failed
        };
        let verification = DefectVerification::new(
            verification_id,
            defect_id,
            actor_user(actor),
            cmd.fix_version.clone(),
            cmd.verification_method.clone(),
            result,
            cmd.evidence_id,
        );

        let new_status = if cmd.result {
            DefectStatus::Closed
        } else {
            DefectStatus::Reopened
        };
        DefectStatus::can_transition(defect.status, new_status).map_err(|reason| {
            DefectError::InvalidTransition {
                from: defect.status.as_str().to_string(),
                to: new_status.as_str().to_string(),
                reason,
            }
        })?;

        defect.status = new_status;
        defect.fix_version = Some(cmd.fix_version.clone());
        defect.lifecycle_version += 1;
        defect.updated_at = Utc::now();

        defects.insert(defect.id, defect.clone());
        self.verifications
            .write()
            .unwrap()
            .insert(verification.id, verification.clone());
        drop(defects);

        if let Some(key) = cmd.idempotency_key {
            self.idempotency_records
                .write()
                .unwrap()
                .insert(key, defect_id);
        }

        let audit_event = AuditEvent {
            event_type: if cmd.result {
                "defect.verification_passed".into()
            } else {
                "defect.verification_failed".into()
            },
            actor_user_id: actor_user(actor),
            tenant_id: defect.tenant_id,
            project_id: Some(defect.project_id),
            target_id: Some(defect_id.as_uuid().to_string()),
            payload: serde_json::json!({
                "fix_version": cmd.fix_version,
                "result": result.as_str(),
                "verification_id": verification_id.as_uuid(),
                "exemption_reason": cmd.exemption_reason,
            }),
            created_at: Utc::now(),
        };
        self.audit.record(audit_event)?;
        self.outbox.emit(OutboxMessage {
            aggregate_type: "Defect".into(),
            aggregate_id: defect_id.as_uuid().to_string(),
            event_type: "defect.verification_submitted".into(),
            payload: serde_json::json!({
                "defect_id": defect_id.as_uuid(),
                "verification_id": verification_id.as_uuid(),
                "result": result.as_str(),
            }),
        })?;

        Ok((defect, verification))
    }
}

#[async_trait]
impl DefectQueryPort for InMemoryDefectService {
    async fn get_defect(
        &self,
        defect_id: DefectId,
        actor: &ActorContext,
    ) -> Result<Defect, DefectError> {
        let defects = self.defects.read().unwrap();
        let defect = defects
            .get(&defect_id)
            .ok_or_else(|| DefectError::NotFound(defect_id.as_uuid().to_string()))?;
        if defect.tenant_id != actor_tenant(actor) {
            return Err(DefectError::CrossTenantDenied(
                defect.tenant_id,
                actor_tenant(actor),
            ));
        }
        check_project_access(actor, defect.project_id)?;
        Ok(defect.clone())
    }

    async fn list_defects(
        &self,
        project_id: Uuid,
        lane_id: Option<Uuid>,
        actor: &ActorContext,
    ) -> Result<Vec<DefectListItem>, DefectError> {
        check_project_access(actor, project_id)?;
        let defects = self.defects.read().unwrap();
        Ok(defects
            .values()
            .filter(|d| d.project_id == project_id)
            .filter(|d| d.tenant_id == actor_tenant(actor))
            .filter(|d| lane_id.map_or(true, |l| d.lane_id == Some(l)))
            .map(DefectListItem::from)
            .collect())
    }

    async fn list_verifications(
        &self,
        defect_id: DefectId,
        actor: &ActorContext,
    ) -> Result<Vec<DefectVerification>, DefectError> {
        let defect = {
            let defects = self.defects.read().unwrap();
            defects
                .get(&defect_id)
                .ok_or_else(|| DefectError::NotFound(defect_id.as_uuid().to_string()))?
                .clone()
        };
        if defect.tenant_id != actor_tenant(actor) {
            return Err(DefectError::CrossTenantDenied(
                defect.tenant_id,
                actor_tenant(actor),
            ));
        }
        check_project_access(actor, defect.project_id)?;
        let verifications = self.verifications.read().unwrap();
        Ok(verifications
            .values()
            .filter(|v| v.defect_id == defect_id)
            .cloned()
            .collect())
    }
}

#[cfg(test)]
mod independence_unknown_fixer_tests {
    use super::*;
    use star_context::ActorContext;

    fn actor(user: Uuid, role: &str) -> ActorContext {
        ActorContext::new(user, Uuid::new_v4()).with_role(role)
    }

    #[test]
    fn unknown_fixer_denies_developer_even_when_not_reporter() {
        let reporter = Uuid::new_v4();
        let dev = actor(Uuid::new_v4(), "developer");
        let err = check_defect_verify_capability(&dev, reporter, None, None)
            .expect_err("unknown fixer must fail closed");
        assert!(matches!(err, DefectError::PermissionDenied(_)));
    }

    #[test]
    fn unknown_fixer_requires_admin_reason() {
        let admin = actor(Uuid::new_v4(), "tenant_admin");
        assert!(check_defect_verify_capability(&admin, Uuid::new_v4(), None, None).is_err());
        assert!(check_defect_verify_capability(&admin, Uuid::new_v4(), None, Some("  ")).is_err());
        assert!(check_defect_verify_capability(
            &admin,
            Uuid::new_v4(),
            None,
            Some("legacy defect without fixer record")
        )
        .is_ok());
    }

    #[test]
    fn fixer_self_verification_requires_admin_reason() {
        let user = Uuid::new_v4();
        let dev = actor(user, "developer");
        assert!(check_defect_verify_capability(&dev, Uuid::new_v4(), Some(user), None).is_err());

        let admin = actor(user, "tenant_admin");
        assert!(check_defect_verify_capability(&admin, Uuid::new_v4(), Some(user), None).is_err());
        assert!(check_defect_verify_capability(
            &admin,
            Uuid::new_v4(),
            Some(user),
            Some("on-call rotation")
        )
        .is_ok());
    }

    #[test]
    fn independent_developer_is_allowed() {
        let dev = actor(Uuid::new_v4(), "developer");
        assert!(
            check_defect_verify_capability(&dev, Uuid::new_v4(), Some(Uuid::new_v4()), None)
                .is_ok()
        );
    }
}
