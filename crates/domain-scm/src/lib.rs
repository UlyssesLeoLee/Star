/*
@cypher schema=1 source_sha256=a74235a29d93e8047626b66f9620106e176743485f05877fe79a36fe349e666d
MERGE (self:File {path:"crates/domain-scm/src/lib.rs"})
MERGE (metadata:Type {id:"crates/domain-scm/src/lib.rs::RepositoryMasterMetadata", kind:"struct"})
MERGE (revision:Type {id:"crates/domain-scm/src/lib.rs::RepositoryMasterRevision", kind:"struct"})
MERGE (validate:Symbol {id:"crates/domain-scm/src/lib.rs::RepositoryMasterMetadata.validate", kind:"method"})
MERGE (validText:Symbol {id:"crates/domain-scm/src/lib.rs::valid_repository_metadata_text", kind:"function"})
MERGE (safeUrl:Symbol {id:"crates/domain-scm/src/lib.rs::is_credential_free_repository_url", kind:"function"})
MERGE (optionalMetadataTest:Symbol {id:"crates/domain-scm/src/lib.rs::repository_master_metadata_accepts_optional_provider_metadata", kind:"test"})
MERGE (credentialUrlTest:Symbol {id:"crates/domain-scm/src/lib.rs::repository_master_metadata_rejects_credential_bearing_urls", kind:"test"})
MERGE (schemeTest:Symbol {id:"crates/domain-scm/src/lib.rs::repository_master_metadata_accepts_case_insensitive_url_scheme", kind:"test"})
MERGE (sshUrlTest:Symbol {id:"crates/domain-scm/src/lib.rs::repository_master_metadata_accepts_credential_free_ssh_url", kind:"test"})
MERGE (whitespaceTest:Symbol {id:"crates/domain-scm/src/lib.rs::repository_master_metadata_rejects_ambiguous_whitespace", kind:"test"})
MERGE (scmError:Type {id:"crates/domain-scm/src/lib.rs::ScmError", kind:"enum"})
MERGE (repositoryId:Type {id:"crates/domain-scm/src/lib.rs::RepositoryId", kind:"uuid_id"})
MERGE (tenantId:Type {id:"crates/domain-scm/src/lib.rs::TenantId", kind:"uuid_id"})
MERGE (userId:Type {id:"crates/domain-scm/src/lib.rs::UserId", kind:"uuid_id"})
MERGE (datetime:Type {id:"chrono::DateTime<Utc>", kind:"external_type"})
MERGE (self)-[:DEFINES]->(metadata)
MERGE (self)-[:DEFINES]->(revision)
MERGE (self)-[:DEFINES]->(validText)
MERGE (self)-[:DEFINES]->(safeUrl)
MERGE (self)-[:DEFINES]->(optionalMetadataTest)
MERGE (self)-[:DEFINES]->(credentialUrlTest)
MERGE (self)-[:DEFINES]->(schemeTest)
MERGE (self)-[:DEFINES]->(sshUrlTest)
MERGE (self)-[:DEFINES]->(whitespaceTest)
MERGE (metadata)-[:HAS_METHOD]->(validate)
MERGE (metadata)-[:USES_TYPE]->(scmError)
MERGE (revision)-[:USES_TYPE]->(repositoryId)
MERGE (revision)-[:USES_TYPE]->(tenantId)
MERGE (revision)-[:USES_TYPE]->(userId)
MERGE (revision)-[:USES_TYPE]->(metadata)
MERGE (revision)-[:USES_TYPE]->(datetime)
MERGE (validate)-[:CALLS]->(validText)
MERGE (validate)-[:CALLS]->(safeUrl)
MERGE (validate)-[:USES_TYPE]->(scmError)
MERGE (optionalMetadataTest)-[:TESTS]->(validate)
MERGE (credentialUrlTest)-[:TESTS]->(validate)
MERGE (schemeTest)-[:TESTS]->(validate)
MERGE (sshUrlTest)-[:TESTS]->(validate)
MERGE (whitespaceTest)-[:TESTS]->(validate)
MERGE (listRepos:Symbol {id:"crates/domain-scm/src/lib.rs::InMemoryScmService.list_repositories",kind:"method"})
MERGE (decideReview:Symbol {id:"crates/domain-scm/src/lib.rs::InMemoryScmService.decide_review",kind:"method"})
MERGE (decisionInput:Type {id:"crates/domain-scm/src/lib.rs::ReviewDecisionInput",kind:"struct"})
MERGE (actorCtx:Type {id:"crates/star-context/src/actor.rs::ActorContext",kind:"struct"})
MERGE (self)-[:DEFINES]->(listRepos)
MERGE (self)-[:DEFINES]->(decideReview)
MERGE (self)-[:DEFINES]->(decisionInput)
MERGE (listRepos)-[:USES_TYPE]->(actorCtx)
MERGE (decideReview)-[:USES_TYPE]->(decisionInput)
MERGE (decideReview)-[:USES_TYPE]->(actorCtx)
MERGE (createMr:Symbol {id:"crates/domain-scm/src/lib.rs::InMemoryScmService.create_mr",kind:"method"})
MERGE (canAccessProject:Symbol {id:"crates/star-context/src/actor.rs::ActorContext.can_access_project",kind:"method"})
MERGE (self)-[:DEFINES]->(createMr)
MERGE (createMr)-[:CALLS]->(canAccessProject)
@endcypher */
//! domain-scm crate
//!
//! 详细 spec: docs/specs/domain-scm-spec.md §19 (REQ-SCM-001/002/003)
//! 上游基本设计: docs/basic-design.md §2.1(表 7) / §4.7 / §5.7 / §6.6
//! 数据设计: docs/data-design.md §4.18 (`scm` schema)
//! API 设计: docs/api-design.md §3.19
//!
//! ## 职责
//!
//! SCM Adapter 抽象 + Repository 同步(§19,REQ-SCM-001/002)。
//! **Domain 层不得出现厂商特有对象**(GitHub / GitLab),统一抽象 + ACL 翻译。
//! MVP 支持 GitHub + GitLab,Self-hosted Git(Gitea/Forgejo)为 V2 候选(REQ-SCM-003)。
//!
//! ## 关键不变量(INV-SCM-01~08,共 8 条)
//!
//! - **INV-SCM-01** Domain 层不出现厂商特有对象(由 ACL 翻译)
//! - **INV-SCM-02** MVP 仅支持 Connected 所有权
//! - **INV-SCM-03** Bidirectional Sync 必须有 Loop 防护(Idempotency Key + Sync Token)
//! - **INV-SCM-04** Existing project-scoped Repository aggregate requires `tenant_id + project_id` for compatibility; the separate canonical `RepositoryMasterRevision` is tenant-owned and has no Project/Branch binding.
//! - **INV-SCM-05** Repository Credential 走 Credential Broker,不存明文
//! - **INV-SCM-06** PR Content 必带 `tenant_id`(Object Storage Key 前缀,§6.1)
//! - **INV-SCM-07** `PullRequest.state` 状态机严格按 §7.5 迁移
//! - **INV-SCM-08** Webhook 入站 100% 写 Audit
//!
//! ## PR 状态机(8 状态,§7.5)
//! DRAFT → OPEN → REVIEWING → CHANGES_REQUESTED → APPROVED → MERGEABLE → MERGED → CLOSED
//!
//! Lead 责任: scm Lead

use std::collections::HashMap;
use std::sync::Arc;

use async_trait::async_trait;
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
pub use star_context::ActorContext;
use thiserror::Error;
use tokio::sync::{mpsc, RwLock};
use uuid::Uuid;

// =====================================================================
// 强类型 ID 宏
// =====================================================================

/// 定义基于 UUID 的强类型 ID
#[macro_export]
macro_rules! define_uuid_id {
    ($name:ident) => {
        #[allow(missing_docs)]
        #[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, serde::Serialize, serde::Deserialize)]
        #[serde(transparent)]
        pub struct $name(pub uuid::Uuid);

        impl $name {
            /// 生成新的随机 ID
            #[allow(dead_code)]
            pub fn new() -> Self {
                Self(uuid::Uuid::new_v4())
            }
            /// 从已有 UUID 构造
            #[allow(dead_code)]
            pub fn from_uuid(id: uuid::Uuid) -> Self {
                Self(id)
            }
            /// 转换为内部 UUID(借用)
            #[allow(dead_code)]
            pub fn as_uuid(&self) -> uuid::Uuid {
                self.0
            }
            /// 转换为内部 UUID(消费)
            #[allow(dead_code)]
            pub fn into_uuid(self) -> uuid::Uuid {
                self.0
            }
        }

        impl Default for $name {
            fn default() -> Self {
                Self::new()
            }
        }

        impl std::ops::Deref for $name {
            type Target = uuid::Uuid;
            fn deref(&self) -> &Self::Target {
                &self.0
            }
        }

        impl std::fmt::Display for $name {
            fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
                write!(f, "{}", self.0)
            }
        }

        impl From<uuid::Uuid> for $name {
            fn from(id: uuid::Uuid) -> Self {
                Self(id)
            }
        }
    };
}

define_uuid_id!(RepositoryId);
define_uuid_id!(BranchId);
define_uuid_id!(CommitId);
define_uuid_id!(PullRequestId);
define_uuid_id!(ReviewId);
define_uuid_id!(PipelineId);
define_uuid_id!(WebhookEventId);
define_uuid_id!(TenantId);
define_uuid_id!(ProjectId);
define_uuid_id!(UserId);
define_uuid_id!(WorkItemId);

// =====================================================================
// 值对象
// =====================================================================

/// **SCM Provider**(MVP: GitHub + GitLab;V2 候选: Gitea / Forgejo)
#[allow(non_camel_case_types)]
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ScmProvider {
    /// GitHub(MVP)
    Github,
    /// GitLab(MVP)
    Gitlab,
    /// Gitea(V2 候选,REQ-SCM-003)
    Gitea,
    /// Forgejo(V2 候选)
    Forgejo,
    /// Future SCM(占位)
    Future,
}

impl Default for ScmProvider {
    fn default() -> Self {
        Self::Github
    }
}

impl std::fmt::Display for ScmProvider {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        let s = match self {
            Self::Github => "github",
            Self::Gitlab => "gitlab",
            Self::Gitea => "gitea",
            Self::Forgejo => "forgejo",
            Self::Future => "future",
        };
        f.write_str(s)
    }
}

/// **仓库所有权**(MVP 仅 Connected,INV-SCM-02)
#[allow(non_camel_case_types)]
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum RepositoryOwnership {
    /// 外部 SoR(平台只读)
    Connected,
    /// Mirror(本地 SoR,外部只读)
    Mirrored,
    /// Managed(平台和外部双向 SoR)
    Managed,
    /// LocalOnly(无外部)
    LocalOnly,
}

impl Default for RepositoryOwnership {
    fn default() -> Self {
        Self::Connected
    }
}

impl std::fmt::Display for RepositoryOwnership {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        let s = match self {
            Self::Connected => "connected",
            Self::Mirrored => "mirrored",
            Self::Managed => "managed",
            Self::LocalOnly => "local_only",
        };
        f.write_str(s)
    }
}

/// **同步状态**
#[allow(non_camel_case_types)]
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SyncStatus {
    /// 与外部 SoR 一致
    InSync,
    /// 落后于外部
    Behind,
    /// 领先(本地修改尚未推)
    Ahead,
    /// 冲突未解决
    Conflict,
    /// 同步禁用
    Disabled,
}

impl Default for SyncStatus {
    fn default() -> Self {
        Self::InSync
    }
}

/// **冲突解决策略**
#[allow(non_camel_case_types)]
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ConflictStrategy {
    /// 最新写入者胜出
    LatestWins,
    /// 最先写入者胜出
    FirstWins,
    /// 需人工介入解决冲突
    ManualReview,
    /// 双向合并
    Bidirectional,
}

impl Default for ConflictStrategy {
    fn default() -> Self {
        Self::LatestWins
    }
}

/// **PR 状态**(8 状态机,§7.5)
#[allow(non_camel_case_types)]
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PullRequestState {
    /// 草稿(创建)
    Draft,
    /// 开放(待 Review)
    Open,
    /// Review 中
    Reviewing,
    /// Review 要求修改
    ChangesRequested,
    /// Review 通过
    Approved,
    /// 可 merge(校验通过)
    Mergeable,
    /// 已 merge
    Merged,
    /// 关闭(放弃 / 拒绝)
    Closed,
}

impl PullRequestState {
    /// 转换为状态字符串常量
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Draft => "DRAFT",
            Self::Open => "OPEN",
            Self::Reviewing => "REVIEWING",
            Self::ChangesRequested => "CHANGES_REQUESTED",
            Self::Approved => "APPROVED",
            Self::Mergeable => "MERGEABLE",
            Self::Merged => "MERGED",
            Self::Closed => "CLOSED",
        }
    }
    /// 是否终态
    pub fn is_terminal(&self) -> bool {
        matches!(self, Self::Merged | Self::Closed)
    }
}

/// **Review 状态**
#[allow(non_camel_case_types)]
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ReviewState {
    /// 待处理
    Pending,
    /// 已批准
    Approved,
    /// 要求修改
    ChangesRequested,
    /// 仅评论
    Commented,
}

/// **Pipeline 状态**
#[allow(non_camel_case_types)]
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PipelineStatus {
    /// 待运行
    Pending,
    /// 运行中
    Running,
    /// 成功
    Success,
    /// 失败
    Failed,
    /// 已取消
    Canceled,
}

impl ReviewState {
    /// Upper-case API/MCP wire string (distinct from the snake_case serde form).
    pub fn as_api_str(&self) -> &'static str {
        match self {
            Self::Pending => "PENDING",
            Self::Approved => "APPROVED",
            Self::ChangesRequested => "CHANGES_REQUESTED",
            Self::Commented => "COMMENTED",
        }
    }
}

impl PipelineStatus {
    /// Upper-case API/MCP wire string (distinct from the snake_case serde form).
    pub fn as_api_str(&self) -> &'static str {
        match self {
            Self::Pending => "PENDING",
            Self::Running => "RUNNING",
            Self::Success => "SUCCESS",
            Self::Failed => "FAILED",
            Self::Canceled => "CANCELED",
        }
    }
}

/// **Webhook 事件类型**
#[allow(non_camel_case_types)]
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum WebhookEventType {
    /// 代码推送
    Push,
    /// PR 相关事件
    PullRequest,
    /// Pipeline 相关事件
    Pipeline,
    /// 发布事件
    Release,
    /// Issue 相关事件
    Issues,
}

/// **外部仓库 ID**(厂商侧字符串,如 "acme/foo")
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(transparent)]
pub struct ExternalRepositoryId(pub String);

impl std::fmt::Display for ExternalRepositoryId {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.0)
    }
}

/// **SyncState**(值对象,内嵌于 Repository,§4.7.6)
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SyncState {
    /// 同步状态
    pub status: SyncStatus,
    /// 同步 Token(用于增量同步)
    pub token: Option<String>,
    /// 最近同步时间
    pub last_synced_at: Option<DateTime<Utc>>,
    /// 冲突解决策略
    pub conflict_strategy: ConflictStrategy,
}

/// 预定义角色
pub mod roles {
    /// 项目管理员角色
    pub const PROJECT_ADMIN: &str = "project_admin";
    /// 开发者角色
    pub const DEVELOPER: &str = "developer";
}

// =====================================================================
// Multi-Provider Identity Validation(ULYS-172 / FR-ORCA-043)
// =====================================================================
//
// 2026-09-22 D-Boy 决策 B — 仅 GitHub 实装;Linear / Jira / GitLab
// 留作 future-extension 占位。详见 `multi_provider_identity` 模块文档。

pub mod multi_provider_identity;

// Re-export 常用类型到 crate 根,方便 integration test 和 application 层 import
pub use multi_provider_identity::{
    IdentityLink, IdentityLinkId, IdentityPropagation, IdentityPropagationId, IdentityProvider,
    IdentityValidation, IdentityValidationId, InMemoryMultiProviderIdentityService,
    LinkIdentitiesCommand, MultiProviderIdentityCommandPort, MultiProviderIdentityError,
    MultiProviderIdentityPort, MultiProviderIdentityQueryPort, PropagateIdentityChangeCommand,
    PropagatedField, PropagationStatus, ProviderIdentity, ProviderIdentityId,
    RegisterProviderIdentityCommand, RevokeIdentityCommand, ValidateIdentityCommand,
    ValidationStatus,
};

// =====================================================================
// 错误(§8.3 SC-001~006)
// =====================================================================

/// SCM 领域错误(§8.3 SC-001~006)
#[derive(Debug, Error)]
pub enum ScmError {
    /// `SC-001` 404 Repository 不存在
    #[error("repository not found: {0}")]
    NotFound(RepositoryId),
    /// `SC-002` 422 Provider 不可用
    #[error("invalid state: {0}")]
    InvalidState(String),
    /// `SC-003` 409 同步冲突
    #[error("conflict: {0}")]
    Conflict(String),
    /// `SC-004` 409 重复 Webhook 事件(Idempotency)
    #[error("idempotency conflict: event already recorded")]
    IdempotencyConflict,
    /// `SC-005` 422 厂商 API 错误
    #[error("provider error: {0}")]
    ProviderError(String),
    /// `SC-006` 403 Provider Credential 缺失
    #[error("permission denied: {0}")]
    PermissionDenied(String),
    /// 5xx
    #[error("internal: {0}")]
    Internal(String),
}

impl ScmError {
    /// 返回错误对应的短代码
    pub fn code(&self) -> &'static str {
        match self {
            Self::NotFound(_) => "SCM_NOT_FOUND",
            Self::InvalidState(_) => "SCM_INVALID_STATE",
            Self::Conflict(_) => "SCM_CONFLICT",
            Self::IdempotencyConflict => "SCM_IDEMPOTENCY_CONFLICT",
            Self::ProviderError(_) => "SCM_PROVIDER_ERROR",
            Self::PermissionDenied(_) => "SCM_PERMISSION_DENIED",
            Self::Internal(_) => "SCM_INTERNAL",
        }
    }
    /// 是否属于服务端(5xx)错误
    pub fn is_server_error(&self) -> bool {
        matches!(self, Self::Internal(_))
    }
}

impl From<uuid::Error> for ScmError {
    fn from(e: uuid::Error) -> Self {
        Self::Internal(format!("uuid error: {e}"))
    }
}

// =====================================================================
// 实体
// =====================================================================

/// **Repository 聚合根**(§4.18.1,17 字段)
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Repository {
    /// 仓库 ID
    pub id: RepositoryId,
    /// 所属租户
    pub tenant_id: TenantId,
    /// 所属项目
    pub project_id: ProjectId,
    /// SCM 厂商
    pub provider: ScmProvider,
    /// 厂商侧外部仓库 ID
    pub external_id: ExternalRepositoryId,
    /// 仓库地址
    pub url: String,
    /// 默认分支名
    pub default_branch: String,
    /// 仓库所有权类型
    pub ownership: RepositoryOwnership,
    /// 与外部 SoR 的同步状态
    pub sync_status: SyncStatus,
    /// 同步 Token
    pub sync_token: Option<String>,
    /// 最近同步时间
    pub last_synced_at: Option<DateTime<Utc>>,
    /// 冲突解决策略
    pub conflict_strategy: ConflictStrategy,
    /// Credential Broker 引用(INV-SCM-05 不存明文)
    pub credential_id: Option<Uuid>,
    /// 是否已归档
    pub is_archived: bool,
    /// 登记该仓库的用户
    pub registered_by_user_id: UserId,
    /// 创建时间
    pub created_at: DateTime<Utc>,
    /// 更新时间
    pub updated_at: DateTime<Utc>,
    /// 乐观锁版本号
    pub lock_version: u32,
}

impl Repository {
    /// 字段数量(用于测试审计)
    pub const FIELD_COUNT: usize = 17;
    /// 递增乐观锁版本并更新时间戳
    pub fn bump_version(&mut self) {
        self.lock_version = self.lock_version.saturating_add(1);
        self.updated_at = Utc::now();
    }
}

/// SCM-owned Repository identity metadata, independent of Project and Branch.
///
/// The legacy [`Repository`] aggregate remains Project-scoped for compatibility.
/// This value is the metadata payload for the tenant-wide canonical master; it
/// grants no Project or Engineering Run access and is not a checkout capability.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct RepositoryMasterMetadata {
    /// User-facing repository name, bounded to 255 UTF-8 bytes.
    pub name: String,
    /// Optional stable provider key (for example a connector identifier).
    pub provider_key: Option<String>,
    /// Optional non-secret provider identity, meaningful only with a provider key.
    pub remote_identity: Option<String>,
    /// Optional credential-free canonical remote URL; never used as a credential source.
    pub remote_url: Option<String>,
    /// Optional provider-reported default branch name.
    pub default_branch: Option<String>,
}

impl RepositoryMasterMetadata {
    /// Validate the bounded identity metadata and reject credential-bearing URL forms.
    pub fn validate(&self) -> Result<(), ScmError> {
        if !valid_repository_metadata_text(&self.name, 255) {
            return Err(ScmError::InvalidState(
                "repository name must be non-empty and at most 255 bytes".to_string(),
            ));
        }
        if self.provider_key.as_deref().is_some_and(|value| {
            !valid_repository_metadata_text(value, 64)
                || !value.bytes().all(|byte| {
                    byte.is_ascii_lowercase() || byte.is_ascii_digit() || b"._-".contains(&byte)
                })
        }) {
            return Err(ScmError::InvalidState(
                "repository provider key has an invalid format".to_string(),
            ));
        }
        if self.remote_identity.as_deref().is_some_and(|value| {
            !valid_repository_metadata_text(value, 512) || value.chars().any(char::is_whitespace)
        }) {
            return Err(ScmError::InvalidState(
                "repository remote identity must be non-empty and at most 512 bytes".to_string(),
            ));
        }
        if self.remote_identity.is_some() && self.provider_key.is_none() {
            return Err(ScmError::InvalidState(
                "repository remote identity requires a provider key".to_string(),
            ));
        }
        if self.remote_url.as_deref().is_some_and(|value| {
            !valid_repository_metadata_text(value, 2048)
                || !is_credential_free_repository_url(value)
        }) {
            return Err(ScmError::InvalidState(
                "repository URL must be credential-free HTTP(S) or SSH metadata".to_string(),
            ));
        }
        if self
            .default_branch
            .as_deref()
            .is_some_and(|value| !valid_repository_metadata_text(value, 255))
        {
            return Err(ScmError::InvalidState(
                "repository default branch must be non-empty and at most 255 bytes".to_string(),
            ));
        }
        Ok(())
    }
}

/// One persisted SCD Type 2 view of the SCM-owned canonical Repository master.
///
/// `(tenant_id, id)` is the stable identity. `created_by` is provenance only;
/// Project membership, Run binding, and repository visibility are owned elsewhere.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct RepositoryMasterRevision {
    /// Stable SCM identity, shared across revisions and independent of Branch IDs.
    pub id: RepositoryId,
    /// Tenant isolation boundary; this type deliberately has no `project_id` or `branch_id`.
    pub tenant_id: TenantId,
    /// Versioned display/provider metadata.
    pub metadata: RepositoryMasterMetadata,
    /// Original registration actor, retained as provenance only.
    pub created_by: UserId,
    /// Actor that authored this revision, retained for audit provenance.
    pub changed_by: UserId,
    /// Monotonic SCD Type 2 revision number within `(tenant_id, id)`.
    pub version: u32,
    /// SCD Type 2 start timestamp.
    pub valid_from: DateTime<Utc>,
    /// SCD Type 2 end timestamp; `None` identifies the current revision.
    pub valid_to: Option<DateTime<Utc>>,
}

fn valid_repository_metadata_text(value: &str, max_bytes: usize) -> bool {
    // PostgreSQL btrim(value) removes U+0020 by default; mirror that exact
    // boundary here. Other control whitespace is rejected below by both layers.
    !value.trim_matches(' ').is_empty()
        && value == value.trim_matches(' ')
        && value.len() <= max_bytes
        && !value.chars().any(char::is_control)
}

fn is_credential_free_repository_url(value: &str) -> bool {
    let Some((scheme, remainder)) = value.split_once("://") else {
        return false;
    };
    if !matches!(
        scheme.to_ascii_lowercase().as_str(),
        "http" | "https" | "ssh"
    ) || value.contains('?')
        || value.contains('#')
        || value.contains('%')
        || value.contains('\\')
        || value.chars().any(char::is_whitespace)
    {
        return false;
    }
    let Some((authority, path)) = remainder.split_once('/') else {
        return false;
    };
    !authority.is_empty() && !authority.contains('@') && !path.trim_matches('/').is_empty()
}

#[cfg(test)]
mod repository_master_tests {
    use super::RepositoryMasterMetadata;

    #[test]
    fn repository_master_metadata_accepts_optional_provider_metadata() {
        let metadata = RepositoryMasterMetadata {
            name: "local-project".to_string(),
            provider_key: None,
            remote_identity: None,
            remote_url: None,
            default_branch: None,
        };

        assert!(metadata.validate().is_ok());
    }

    #[test]
    fn repository_master_metadata_rejects_credential_bearing_urls() {
        for remote_url in [
            "https://user:secret@example.com/org/repo.git",
            "https://example.com/org/repo.git?token=secret",
            "https://example.com/org/repo.git#credential",
            "https://example.com/%2fsecret/repo.git",
        ] {
            let metadata = RepositoryMasterMetadata {
                name: "repo".to_string(),
                provider_key: Some("forge".to_string()),
                remote_identity: Some("org/repo".to_string()),
                remote_url: Some(remote_url.to_string()),
                default_branch: None,
            };

            assert!(metadata.validate().is_err());
        }
    }

    #[test]
    fn repository_master_metadata_accepts_case_insensitive_url_scheme() {
        let metadata = RepositoryMasterMetadata {
            name: "repo".to_string(),
            provider_key: Some("forge".to_string()),
            remote_identity: Some("org/repo".to_string()),
            remote_url: Some("HTTPS://example.com/org/repo.git".to_string()),
            default_branch: None,
        };

        assert!(metadata.validate().is_ok());
    }

    #[test]
    fn repository_master_metadata_accepts_credential_free_ssh_url() {
        let metadata = RepositoryMasterMetadata {
            name: "repo".to_string(),
            provider_key: Some("forge".to_string()),
            remote_identity: Some("org/repo".to_string()),
            remote_url: Some("ssh://example.com/org/repo.git".to_string()),
            default_branch: None,
        };

        assert!(metadata.validate().is_ok());
    }

    #[test]
    fn repository_master_metadata_rejects_ambiguous_whitespace() {
        for name in [" repo", "repo ", "repo\nname"] {
            let metadata = RepositoryMasterMetadata {
                name: name.to_string(),
                provider_key: None,
                remote_identity: None,
                remote_url: None,
                default_branch: None,
            };
            assert!(metadata.validate().is_err());
        }

        let metadata = RepositoryMasterMetadata {
            name: "repo".to_string(),
            provider_key: Some("forge".to_string()),
            remote_identity: Some(" org/repo".to_string()),
            remote_url: None,
            default_branch: None,
        };
        assert!(metadata.validate().is_err());
    }

    #[test]
    fn repository_master_metadata_matches_database_ascii_space_trimming() {
        for name in ["\u{2003}repo", "repo\u{2003}"] {
            let metadata = RepositoryMasterMetadata {
                name: name.to_string(),
                provider_key: None,
                remote_identity: None,
                remote_url: None,
                default_branch: None,
            };
            assert!(metadata.validate().is_ok());
        }

        let metadata = RepositoryMasterMetadata {
            name: " repo".to_string(),
            provider_key: None,
            remote_identity: None,
            remote_url: None,
            default_branch: None,
        };
        assert!(metadata.validate().is_err());
    }
}

/// **Branch**(§4.18.2,11 字段)
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Branch {
    /// 分支 ID
    pub id: BranchId,
    /// 所属租户
    pub tenant_id: TenantId,
    /// 所属仓库
    pub repository_id: RepositoryId,
    /// 分支名
    pub name: String,
    /// 头部提交
    pub head_commit_id: Option<CommitId>,
    /// 基线提交
    pub base_commit_id: Option<CommitId>,
    /// 是否受保护
    pub protected: bool,
    /// 创建时间
    pub created_at: DateTime<Utc>,
    /// 更新时间
    pub updated_at: DateTime<Utc>,
    /// 最近一次提交时间
    pub last_commit_at: Option<DateTime<Utc>>,
    /// 乐观锁版本号
    pub lock_version: u32,
}

impl Branch {
    /// 字段数量(用于测试审计)
    pub const FIELD_COUNT: usize = 11;
}

/// **Commit**(§4.18.3,13 字段)
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Commit {
    /// 提交 ID
    pub id: CommitId,
    /// 所属租户
    pub tenant_id: TenantId,
    /// 所属仓库
    pub repository_id: RepositoryId,
    /// 提交 SHA
    pub sha: String,
    /// 作者
    pub author: String,
    /// 提交者
    pub committer: String,
    /// 提交信息
    pub message: String,
    /// 父提交 SHA 列表
    pub parent_shas: Vec<String>,
    /// 树对象 SHA
    pub tree_sha: String,
    /// 关联的工作项
    pub linked_work_item_id: Option<WorkItemId>,
    /// 作者提交时间
    pub authored_at: DateTime<Utc>,
    /// 实际提交时间
    pub committed_at: DateTime<Utc>,
    /// 创建时间
    pub created_at: DateTime<Utc>,
    /// 乐观锁版本号
    pub lock_version: u32,
}

impl Commit {
    /// 字段数量(用于测试审计)
    pub const FIELD_COUNT: usize = 13;
}

/// **PullRequest**(§4.18.4,19 字段,**非聚合根**)
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PullRequest {
    /// PR ID
    pub id: PullRequestId,
    /// 所属租户
    pub tenant_id: TenantId,
    /// 所属仓库
    pub repository_id: RepositoryId,
    /// 厂商侧外部 PR ID
    pub external_id: String,
    /// 源分支
    pub source_branch: String,
    /// 目标分支
    pub target_branch: String,
    /// 标题
    pub title: String,
    /// 描述
    pub description: Option<String>,
    /// 提交者用户 ID
    pub author_user_id: UserId,
    /// PR 状态(§7.5 状态机)
    pub state: PullRequestState,
    /// 是否可合并
    pub mergeable: bool,
    /// 合并时间
    pub merged_at: Option<DateTime<Utc>>,
    /// 关闭时间
    pub closed_at: Option<DateTime<Utc>>,
    /// 关联的 Review ID 列表
    pub review_ids: Vec<ReviewId>,
    /// 关联的 Pipeline ID 列表
    pub pipeline_ids: Vec<PipelineId>,
    /// 关联的工作项
    pub linked_work_item_id: Option<WorkItemId>,
    /// 创建时间
    pub created_at: DateTime<Utc>,
    /// 更新时间
    pub updated_at: DateTime<Utc>,
    /// PR 内容对象存储 Key
    pub content_object_key: Option<String>, // INV-SCM-06: 必带 tenant_id 前缀
    /// 乐观锁版本号
    pub lock_version: u32,
}

impl PullRequest {
    /// 字段数量(用于测试审计)
    pub const FIELD_COUNT: usize = 19;
    /// 递增乐观锁版本并更新时间戳
    pub fn bump_version(&mut self) {
        self.lock_version = self.lock_version.saturating_add(1);
        self.updated_at = Utc::now();
    }
    /// **INV-SCM-07** 状态机迁移
    pub fn try_transition(&self, target: PullRequestState) -> Result<(), ScmError> {
        use PullRequestState::*;
        let allowed = match (self.state, target) {
            (Draft, Open) => true,
            (Open, Reviewing) => true,
            (Reviewing, ChangesRequested) => true,
            (Reviewing, Approved) => true,
            (Approved, Mergeable) => true,
            (Mergeable, Merged) => true,
            (_, Closed) => true, // 任何状态都可 Close
            // 拒绝的迁移
            (Merged, _) | (Closed, _) => false,
            _ => false,
        };
        if !allowed {
            return Err(ScmError::InvalidState(format!(
                "INV-SCM-07: 状态机非法迁移 {} -> {}",
                self.state.as_str(),
                target.as_str()
            )));
        }
        Ok(())
    }
}

/// **Review**(§4.18.5,9 字段)
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Review {
    /// Review ID
    pub id: ReviewId,
    /// 所属租户
    pub tenant_id: TenantId,
    /// 所属 PR
    pub pull_request_id: PullRequestId,
    /// 评审人用户 ID
    pub reviewer_user_id: UserId,
    /// 评审状态
    pub state: ReviewState,
    /// 评审内容
    pub body: Option<String>,
    /// 提交时间
    pub submitted_at: DateTime<Utc>,
    /// 创建时间
    pub created_at: DateTime<Utc>,
    /// 乐观锁版本号
    pub lock_version: u32,
}

impl Review {
    /// 字段数量(用于测试审计)
    pub const FIELD_COUNT: usize = 9;
}

/// **Review 裁决输入** (2026-11-19 REST 真实化批次 B, per F06 review 决策面)
///
/// 不改 `Review` 9 字段实体; 裁决 = reviewer 本人提交 state + body。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ReviewDecisionInput {
    /// 裁决后的状态 (Approved / ChangesRequested / Commented)
    pub state: ReviewState,
    /// 评审意见 (可选)
    pub body: Option<String>,
}

/// **Pipeline**(§4.18.6,10 字段)
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Pipeline {
    /// Pipeline ID
    pub id: PipelineId,
    /// 所属租户
    pub tenant_id: TenantId,
    /// 所属 PR
    pub pull_request_id: PullRequestId,
    /// 厂商侧外部 Pipeline ID
    pub external_id: String,
    /// 运行状态
    pub status: PipelineStatus,
    /// 触发提交 SHA
    pub head_sha: String,
    /// 详情链接
    pub url: Option<String>,
    /// 开始时间
    pub started_at: Option<DateTime<Utc>>,
    /// 结束时间
    pub finished_at: Option<DateTime<Utc>>,
    /// 创建时间
    pub created_at: DateTime<Utc>,
    /// 乐观锁版本号
    pub lock_version: u32,
}

impl Pipeline {
    /// 字段数量(用于测试审计)
    pub const FIELD_COUNT: usize = 10;
}

/// **WebhookEvent**(§4.18.7,11 字段,Append-only,INV-SCM-03 + INV-SCM-08)
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WebhookEvent {
    /// 事件 ID
    pub id: WebhookEventId,
    /// 所属租户
    pub tenant_id: TenantId,
    /// 所属仓库(可能为 None)
    pub repository_id: Option<RepositoryId>,
    /// SCM 厂商
    pub provider: ScmProvider,
    /// Webhook 事件类型
    pub event_type: WebhookEventType,
    /// 厂商侧外部事件 ID
    pub external_event_id: String,
    /// 原始 Payload
    pub raw_payload: serde_json::Value,
    /// 接收时间
    pub received_at: DateTime<Utc>,
    /// 是否已处理
    pub processed: bool,
    /// 处理完成时间
    pub processed_at: Option<DateTime<Utc>>,
    /// Loop 防护 ID(INV-SCM-03)
    pub loop_breaker_id: Uuid,
    /// 幂等 Key
    pub idempotency_key: String,
}

impl WebhookEvent {
    /// 字段数量(用于测试审计)
    pub const FIELD_COUNT: usize = 11;
}

// =====================================================================
// 不变量(INV-SCM-01~08)
// =====================================================================

/// 不变量校验函数类型
pub type InvariantCheck = fn(&Repository) -> Result<(), ScmError>;

/// **INV-SCM-04** Repository 必带 tenant_id + project_id
pub fn check_invariant_04_tenant_project(r: &Repository) -> Result<(), ScmError> {
    if r.tenant_id.as_uuid().is_nil() {
        return Err(ScmError::InvalidState(
            "INV-SCM-04: tenant_id 必须非 nil (§6.1, REQ-SEC-001)".to_string(),
        ));
    }
    if r.project_id.as_uuid().is_nil() {
        return Err(ScmError::InvalidState(
            "INV-SCM-04: project_id 必须非 nil".to_string(),
        ));
    }
    Ok(())
}

/// **INV-SCM-05** Credential 必须由 Broker 引用,不允许明文
pub fn check_invariant_05_credential(r: &Repository) -> Result<(), ScmError> {
    // 如 r.sync_status 不是 Disabled / LocalOnly,则必有 credential
    if r.ownership == RepositoryOwnership::LocalOnly {
        return Ok(());
    }
    if r.credential_id.is_none() {
        return Err(ScmError::PermissionDenied(
            "INV-SCM-05: Connected/Mirrored/Managed 仓库必须配 Credential Broker 引用".to_string(),
        ));
    }
    Ok(())
}

/// **INV-SCM-02** MVP 仅支持 Connected(写时校验,允许历史 Mirrored/Managed)
pub fn check_invariant_02_connected_only(r: &Repository) -> Result<(), ScmError> {
    // 写时强制 Connected(读时不强约束)
    if !matches!(r.ownership, RepositoryOwnership::Connected) {
        return Err(ScmError::InvalidState(
            "INV-SCM-02: MVP 仅支持 Connected 所有权 (§30.6)".to_string(),
        ));
    }
    Ok(())
}

/// 全部不变量检查清单
pub const ALL_INVARIANT_CHECKS: &[InvariantCheck] = &[
    check_invariant_04_tenant_project,
    check_invariant_05_credential,
    check_invariant_02_connected_only,
];

/// 依次执行给定的不变量检查
pub fn run_invariants(checks: &[InvariantCheck], r: &Repository) -> Result<(), ScmError> {
    for c in checks {
        c(r)?;
    }
    Ok(())
}

// =====================================================================
// 事件
// =====================================================================

/// 领域事件公共元信息
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EventMeta {
    /// 事件 ID
    pub event_id: Uuid,
    /// 所属租户
    pub tenant_id: TenantId,
    /// 发生时间
    pub occurred_at: DateTime<Utc>,
}

impl EventMeta {
    /// 构造新的事件元信息
    pub fn new(tenant_id: TenantId) -> Self {
        Self {
            event_id: Uuid::new_v4(),
            tenant_id,
            occurred_at: Utc::now(),
        }
    }
}

/// 仓库已注册事件
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RepositoryRegistered {
    /// 事件元信息
    pub meta: EventMeta,
    /// 仓库 ID
    pub repository_id: RepositoryId,
    /// SCM 厂商
    pub provider: ScmProvider,
    /// 厂商侧外部仓库 ID
    pub external_id: String,
}

/// PR 状态变更事件
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PullRequestStateChanged {
    /// 事件元信息
    pub meta: EventMeta,
    /// PR ID
    pub pr_id: PullRequestId,
    /// 变更前状态
    pub from: PullRequestState,
    /// 变更后状态
    pub to: PullRequestState,
}

/// Webhook 已接收事件
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WebhookReceived {
    /// 事件元信息
    pub meta: EventMeta,
    /// Webhook 事件 ID
    pub webhook_event_id: WebhookEventId,
    /// 厂商侧外部事件 ID
    pub external_event_id: String,
    /// Loop 防护 ID
    pub loop_breaker_id: Uuid,
}

/// SCM 领域事件枚举
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum ScmEvent {
    /// 仓库已注册
    RepositoryRegistered(RepositoryRegistered),
    /// PR 状态已变更
    PullRequestStateChanged(PullRequestStateChanged),
    /// Webhook 已接收
    WebhookReceived(WebhookReceived),
}

impl ScmEvent {
    /// 返回事件对应的消息主题
    pub fn subject(&self) -> &'static str {
        match self {
            Self::RepositoryRegistered(_) => "star.events.scm.repository.registered.v1",
            Self::PullRequestStateChanged(_) => "star.events.scm.pull_request.state_changed.v1",
            Self::WebhookReceived(_) => "star.events.scm.webhook.received.v1",
        }
    }
}

// =====================================================================
// 端口
// =====================================================================

/// 注册仓库命令
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RegisterRepositoryCommand {
    /// 所属租户
    pub tenant_id: TenantId,
    /// 所属项目
    pub project_id: ProjectId,
    /// SCM 厂商
    pub provider: ScmProvider,
    /// 厂商侧外部仓库 ID
    pub external_id: String,
    /// 仓库地址
    pub url: String,
    /// 默认分支名
    pub default_branch: String,
    /// 仓库所有权类型
    pub ownership: RepositoryOwnership,
    /// 冲突解决策略
    pub conflict_strategy: ConflictStrategy,
    /// Credential Broker 引用
    pub credential_id: Option<Uuid>,
}

/// 更新同步状态命令
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UpdateSyncStateCommand {
    /// 目标仓库
    pub repository_id: RepositoryId,
    /// 所属租户
    pub tenant_id: TenantId,
    /// 新同步状态
    pub new_status: SyncStatus,
    /// 新同步 Token
    pub new_token: Option<String>,
}

/// Webhook 事件输入
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WebhookEventInput {
    /// 所属租户
    pub tenant_id: TenantId,
    /// 所属仓库(可能为 None)
    pub repository_id: Option<RepositoryId>,
    /// SCM 厂商
    pub provider: ScmProvider,
    /// Webhook 事件类型
    pub event_type: WebhookEventType,
    /// 厂商侧外部事件 ID
    pub external_event_id: String,
    /// 原始 Payload
    pub raw_payload: serde_json::Value,
}

/// 记录 PR 状态迁移命令
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RecordPullRequestTransitionCommand {
    /// PR ID
    pub pr_id: PullRequestId,
    /// 目标状态
    pub new_state: PullRequestState,
    /// 操作者上下文
    pub actor: ActorContext,
}

/// **ScmCommandPort**
#[async_trait]
pub trait ScmCommandPort: Send + Sync {
    /// 注册新仓库
    async fn register_repository(
        &self,
        cmd: RegisterRepositoryCommand,
        actor: ActorContext,
    ) -> Result<Repository, ScmError>;
    /// 更新仓库同步状态
    async fn update_sync_state(
        &self,
        cmd: UpdateSyncStateCommand,
        actor: ActorContext,
    ) -> Result<Repository, ScmError>;
    /// Idempotent:重复 external_event_id 返回 IdempotencyConflict
    async fn record_webhook_event(
        &self,
        event: WebhookEventInput,
    ) -> Result<WebhookEvent, ScmError>;
    /// 状态机迁移(由 webhook handler 或 application 触发)
    async fn transition_pull_request(
        &self,
        cmd: RecordPullRequestTransitionCommand,
    ) -> Result<PullRequest, ScmError>;
}

/// **ScmQueryPort**
#[async_trait]
pub trait ScmQueryPort: Send + Sync {
    /// 查询单个仓库
    async fn get_repository(
        &self,
        id: RepositoryId,
        actor: ActorContext,
    ) -> Result<Repository, ScmError>;
    /// 按项目列出仓库
    async fn list_by_project(
        &self,
        project_id: ProjectId,
        actor: ActorContext,
    ) -> Result<Vec<Repository>, ScmError>;
    /// 查询单个 PR
    async fn get_pull_request(
        &self,
        id: PullRequestId,
        actor: ActorContext,
    ) -> Result<PullRequest, ScmError>;
}

/// **ScmPort**(SCM Adapter 抽象,INV-SCM-01)
#[async_trait]
pub trait ScmPort: Send + Sync {
    /// 拉取厂商侧仓库元数据
    async fn get_repository_meta(
        &self,
        external_id: ExternalRepositoryId,
    ) -> Result<Repository, ScmError>;
    /// 列出仓库分支
    async fn list_branches(&self, repo: RepositoryId) -> Result<Vec<Branch>, ScmError>;
    /// 列出仓库 PR
    async fn list_pull_requests(&self, repo: RepositoryId) -> Result<Vec<PullRequest>, ScmError>;
}

// =====================================================================
// InMemoryScmService
// =====================================================================

/// 内存版 SCM 服务实现(用于测试/开发)
pub struct InMemoryScmService {
    repos: Arc<RwLock<HashMap<RepositoryId, Repository>>>,
    branches: Arc<RwLock<HashMap<BranchId, Branch>>>,
    prs: Arc<RwLock<HashMap<PullRequestId, PullRequest>>>,
    webhooks: Arc<RwLock<HashMap<WebhookEventId, WebhookEvent>>>,
    /// **INV-SCM-03** Idempotency: external_event_id → webhook_event_id
    idempotency: Arc<RwLock<HashMap<String, WebhookEventId>>>,
    // ===== P2 工具链扩展 (per docs/briefs/tool-p2-impl-001.md) =====
    /// Pipeline 存储 (per `get_pipeline_status` P2 工具)
    pipelines: Arc<RwLock<HashMap<PipelineId, Pipeline>>>,
    /// Pipeline external_id 索引: external_id → PipelineId
    pipeline_external_index: Arc<RwLock<HashMap<String, PipelineId>>>,
    /// Review 存储 (per `request_review` P2 工具)
    reviews: Arc<RwLock<HashMap<ReviewId, Review>>>,
    event_tx: mpsc::UnboundedSender<ScmEvent>,
}

impl InMemoryScmService {
    /// 构造新服务实例及事件接收端
    pub fn new() -> (Arc<Self>, mpsc::UnboundedReceiver<ScmEvent>) {
        let (tx, rx) = mpsc::unbounded_channel();
        let svc = Arc::new(Self {
            repos: Arc::new(RwLock::new(HashMap::new())),
            branches: Arc::new(RwLock::new(HashMap::new())),
            prs: Arc::new(RwLock::new(HashMap::new())),
            webhooks: Arc::new(RwLock::new(HashMap::new())),
            idempotency: Arc::new(RwLock::new(HashMap::new())),
            pipelines: Arc::new(RwLock::new(HashMap::new())),
            pipeline_external_index: Arc::new(RwLock::new(HashMap::new())),
            reviews: Arc::new(RwLock::new(HashMap::new())),
            event_tx: tx,
        });
        (svc, rx)
    }
    /// 测试隔离: 清空所有内存存储 (per self-review §1, v0.31 step 3/3 OnceLock 共享 state)
    pub async fn reset(&self) {
        self.repos.write().await.clear();
        self.branches.write().await.clear();
        self.prs.write().await.clear();
        self.webhooks.write().await.clear();
        self.idempotency.write().await.clear();
        self.pipelines.write().await.clear();
        self.pipeline_external_index.write().await.clear();
        self.reviews.write().await.clear();
    }
    /// 构造仅用于测试的服务实例(丢弃事件接收端)
    pub fn new_for_test() -> Arc<Self> {
        Self::new().0
    }
    /// 返回当前仓库数量
    pub async fn repo_count(&self) -> usize {
        self.repos.read().await.len()
    }
    /// 返回当前 PR 数量
    pub async fn pr_count(&self) -> usize {
        self.prs.read().await.len()
    }
    /// 返回当前 Webhook 事件数量
    pub async fn webhook_count(&self) -> usize {
        self.webhooks.read().await.len()
    }
    fn check_tenant(actor: &ActorContext, expected: TenantId) -> Result<(), ScmError> {
        if TenantId::from(actor.tenant_id) != expected {
            return Err(ScmError::PermissionDenied(format!(
                "SEC-007 跨 tenant 拒绝: actor={} expected={}",
                TenantId::from(actor.tenant_id),
                expected
            )));
        }
        Ok(())
    }

    /// P0 工具链 (per docs/briefs/tool-p0-impl-001.md) — 创建 PR 草稿
    ///
    /// **注意**: `ScmCommandPort` trait 不含 `create_mr`(PR 主流来自 webhook),
    /// 本方法是 `InMemoryScmService` struct 上的额外 helper, 不修改 trait 也不改 port,
    /// 仅供 `star-mcp` P0 工具调真实 service 用.
    ///
    /// 行为:
    /// - 校验 tenant + 校验目标 repository 存在
    /// - 生成 `PullRequestId::new()` + `external_id` 形如 `"local-{uuid}"`
    /// - 初始 `state = PullRequestState::Draft`, `mergeable = false`,
    ///   `review_ids` / `pipeline_ids` / `linked_work_item_id` 默认空
    /// - 锁版本 `lock_version = 1`
    /// - 不发送事件 (避免污染 event bus 给其他 sub-session)
    pub async fn create_mr(
        &self,
        input: CreateMRInput,
        actor: ActorContext,
    ) -> Result<PullRequest, ScmError> {
        Self::check_tenant(&actor, input.tenant_id)?;
        // repository 必须存在
        {
            let guard = self.repos.read().await;
            let repo = guard
                .get(&input.repository_id)
                .ok_or(ScmError::NotFound(input.repository_id))?;
            if repo.tenant_id != input.tenant_id {
                return Err(ScmError::PermissionDenied("跨 tenant 拒绝".to_string()));
            }
            // INV-SCM-04: 写路径必须同时校验 Project 成员资格，
            // 只校验 tenant 会让同一租户内的外项目成员写入本仓库。
            if !actor.can_access_project(repo.project_id.as_uuid()) {
                return Err(ScmError::PermissionDenied("跨 Project 拒绝".to_string()));
            }
        }
        let now = Utc::now();
        let id = PullRequestId::new();
        let pr = PullRequest {
            id,
            tenant_id: input.tenant_id,
            repository_id: input.repository_id,
            external_id: format!("local-{}", id),
            source_branch: input.head,
            target_branch: input.base,
            title: input.title,
            description: input.description,
            author_user_id: UserId::from_uuid(actor.user_id),
            state: PullRequestState::Draft,
            mergeable: false,
            merged_at: None,
            closed_at: None,
            review_ids: Vec::new(),
            pipeline_ids: Vec::new(),
            linked_work_item_id: None,
            created_at: now,
            updated_at: now,
            content_object_key: None,
            lock_version: 1,
        };
        let mut guard = self.prs.write().await;
        guard.insert(id, pr.clone());
        Ok(pr)
    }

    // =====================================================================
    // P2 工具链扩展 (per docs/briefs/tool-p2-impl-001.md §1.2 / §1.3)
    //
    // 复用 `Pipeline` / `Review` entity, 加 in-memory 存储 + 索引 + helper 方法.
    // 跟 P0 `create_mr` 同源: helper 直接挂在 InMemoryScmService struct 上,
    // 不改 `ScmCommandPort` trait, 符合 brief §0 minimal-broadening 原则.
    // =====================================================================

    /// **P2 helper**: 注册 Pipeline (per `get_pipeline_status` 入参 `pipeline_run_id` 来源)
    ///
    /// - 校验 actor.tenant_id == pipeline.tenant_id (跨 tenant 拒绝)
    /// - 存入 `pipelines` + `pipeline_external_index` 双索引
    /// - 不发送事件 (避免污染 event bus)
    /// - 不修改 trait, 仅供 `star-mcp::get_pipeline_status` P2 工具 + 测试 pre-populate 用
    pub async fn register_pipeline(
        &self,
        pipeline: Pipeline,
        actor: ActorContext,
    ) -> Result<Pipeline, ScmError> {
        Self::check_tenant(&actor, pipeline.tenant_id)?;
        let id = pipeline.id;
        let external_id = pipeline.external_id.clone();
        {
            let mut guard = self.pipelines.write().await;
            guard.insert(id, pipeline.clone());
        }
        {
            let mut idx = self.pipeline_external_index.write().await;
            idx.insert(external_id, id);
        }
        Ok(pipeline)
    }

    /// **P2 helper**: 按 external_id 查 Pipeline (per `get_pipeline_status` 核心逻辑)
    ///
    /// - external_id = 厂商侧 ID (e.g. "PIPE-mock-001", "github-actions-run-123")
    /// - 跨 tenant 拒绝: 找到的 pipeline 必带 actor.tenant_id
    /// - 找不到 → ScmError::NotFound (走 `From<ScmError>` impl 映射成 McpError)
    pub async fn find_pipeline_by_external_id(
        &self,
        external_id: &str,
        actor: ActorContext,
    ) -> Result<Pipeline, ScmError> {
        let idx = self.pipeline_external_index.read().await;
        let id = idx.get(external_id).copied();
        drop(idx);
        let id = id.ok_or_else(|| ScmError::NotFound(RepositoryId::default()))?;
        let guard = self.pipelines.read().await;
        let pipeline = guard
            .get(&id)
            .cloned()
            .ok_or(ScmError::NotFound(RepositoryId::default()))?;
        if pipeline.tenant_id != TenantId::from(actor.tenant_id) {
            return Err(ScmError::PermissionDenied("跨 tenant".to_string()));
        }
        Ok(pipeline)
    }

    /// **P2 helper**: 在 PR 上请求评审 (per `request_review` 核心逻辑)
    ///
    /// - 校验 PR 存在 + 跨 tenant 拒绝
    /// - 生成 ReviewId + Review (state=Pending, body=None)
    /// - 追加到 PR.review_ids (per `PullRequest` 19 字段不变)
    /// - 不发送事件 (避免污染 event bus)
    /// - 不修改 trait, 仅供 `star-mcp::request_review` P2 工具 + 测试 pre-populate 用
    ///
    /// `reviewers` 是 user ID 列表 (per spec `request_review` `{mr_id, reviewers?}`)
    /// - 空列表 → 返回空 ReviewResult (per P2 简化: 默认 list reviewers = `[actor]`)
    pub async fn request_review(
        &self,
        pr_id: PullRequestId,
        reviewers: Vec<String>,
        actor: ActorContext,
    ) -> Result<ReviewResult, ScmError> {
        // 1. 校验 PR 存在 + 跨 tenant
        {
            let mut guard = self.prs.write().await;
            let pr = guard
                .get_mut(&pr_id)
                .ok_or(ScmError::NotFound(RepositoryId::default()))?;
            if pr.tenant_id != TenantId::from(actor.tenant_id) {
                return Err(ScmError::PermissionDenied("跨 tenant".to_string()));
            }
            // 2. 拿 reviewer 列表 (per P2 简化: 默认 actor, 显式 reviewers 覆盖)
            let effective_reviewers = if reviewers.is_empty() {
                vec![UserId::from_uuid(actor.user_id).0.to_string()]
            } else {
                reviewers.clone()
            };
            let now = Utc::now();
            // 3. 为每个 reviewer 创建 1 个 Review
            let mut created: Vec<Review> = Vec::with_capacity(effective_reviewers.len());
            for reviewer_str in &effective_reviewers {
                let reviewer_uuid = uuid::Uuid::parse_str(reviewer_str).unwrap_or_else(|_| {
                    // 简化: 解析失败 → 跳过 (P2 阶段)
                    actor.user_id
                });
                let id = ReviewId::new();
                let r = Review {
                    id,
                    tenant_id: pr.tenant_id,
                    pull_request_id: pr.id,
                    reviewer_user_id: UserId::from_uuid(reviewer_uuid),
                    state: ReviewState::Pending,
                    body: None,
                    submitted_at: now,
                    created_at: now,
                    lock_version: 1,
                };
                {
                    let mut rg = self.reviews.write().await;
                    rg.insert(id, r.clone());
                }
                pr.review_ids.push(id);
                pr.bump_version();
                created.push(r);
            }
            return Ok(ReviewResult {
                pr_id: pr.id,
                tenant_id: pr.tenant_id,
                state: pr.state.as_str().to_string(),
                reviewers: effective_reviewers,
                reviews: created,
            });
        }
    }
    /// **REST 列表 helper**: 列出 actor 租户内全部 PR (per F06 前端接线)
    ///
    /// - 仅返回 actor.tenant_id 匹配的 PR (跨 tenant 不可见)
    /// - **INV-SCM-04** (2026-11-19 批次 B 补齐): PR 经 repository.project_id
    ///   关联 project; tenant_admin 可见整租户, 其余 actor 仅可见 issuer 核实
    ///   的 project 成员资格覆盖的 PR (空集 → 空列表, 不兜底放大)
    /// - 按 created_at 降序 (最新在前)
    /// - 不修改 trait, 与 P2 helper 同模式挂在 struct 上
    pub async fn list_pull_requests(&self, actor: ActorContext) -> Vec<PullRequest> {
        let repos = self.repos.read().await;
        let guard = self.prs.read().await;
        let mut items: Vec<PullRequest> = guard
            .values()
            .filter(|pr| {
                if pr.tenant_id != TenantId::from(actor.tenant_id) {
                    return false;
                }
                match repos.get(&pr.repository_id) {
                    Some(repo) => actor.can_access_project(repo.project_id.as_uuid()),
                    // 仓库缺失/已删 → 不可见 (fail-closed)
                    None => false,
                }
            })
            .cloned()
            .collect();
        items.sort_by(|a, b| b.created_at.cmp(&a.created_at));
        items
    }

    /// **REST 列表 helper**: 列出某 PR 的全部 Review (per F06 前端接线)
    ///
    /// - 校验 PR 存在 + 跨 tenant 拒绝
    /// - **INV-SCM-04** (2026-11-19 批次 B 补齐): 经 repository.project_id
    ///   校验 project 成员资格; 无资格 → PermissionDenied (tenant_admin 除外)
    /// - 按 created_at 升序 (评审请求顺序)
    pub async fn list_reviews_for_pr(
        &self,
        pr_id: PullRequestId,
        actor: ActorContext,
    ) -> Result<Vec<Review>, ScmError> {
        {
            let repos = self.repos.read().await;
            let guard = self.prs.read().await;
            let pr = guard
                .get(&pr_id)
                .ok_or(ScmError::NotFound(RepositoryId::default()))?;
            if pr.tenant_id != TenantId::from(actor.tenant_id) {
                return Err(ScmError::PermissionDenied("跨 tenant".to_string()));
            }
            let project_ok = repos
                .get(&pr.repository_id)
                .map(|repo| actor.can_access_project(repo.project_id.as_uuid()))
                .unwrap_or(false);
            if !project_ok {
                return Err(ScmError::PermissionDenied(
                    "无该 project 成员资格 (INV-SCM-04)".to_string(),
                ));
            }
        }
        let guard = self.reviews.read().await;
        let mut items: Vec<Review> = guard
            .values()
            .filter(|r| r.pull_request_id == pr_id)
            .cloned()
            .collect();
        items.sort_by(|a, b| a.created_at.cmp(&b.created_at));
        Ok(items)
    }

    /// **REST 列表 helper**: 列出 actor 租户内全部仓库 (per F06 前端接线)
    ///
    /// - 仅返回 actor.tenant_id 匹配的仓库
    /// - **INV-SCM-04**: tenant_admin 可见整租户; 其余 actor 仅可见
    ///   issuer 核实的 project 成员资格覆盖的仓库 (空集 → 空列表, 不兜底放大)
    /// - 按 created_at 降序
    pub async fn list_repositories(&self, actor: ActorContext) -> Vec<Repository> {
        let guard = self.repos.read().await;
        let mut items: Vec<Repository> = guard
            .values()
            .filter(|r| {
                r.tenant_id == TenantId::from(actor.tenant_id)
                    && actor.can_access_project(r.project_id.as_uuid())
            })
            .cloned()
            .collect();
        items.sort_by(|a, b| b.created_at.cmp(&a.created_at));
        items
    }

    /// **REST 裁决 helper**: reviewer 本人提交 review 裁决 (2026-11-19 批次 B, per F06)
    ///
    /// - 校验 review 存在 + 跨 tenant 拒绝
    /// - **仅 reviewer 本人**可裁决 (tenant_admin 也不能代裁, 防冒名)
    /// - Pending → Approved / ChangesRequested / Commented; 已裁决不可重复提交
    /// - 不改 `Review` 9 字段实体, 仅更新 state / body / submitted_at / lock_version
    pub async fn decide_review(
        &self,
        review_id: ReviewId,
        input: ReviewDecisionInput,
        actor: ActorContext,
    ) -> Result<Review, ScmError> {
        if !matches!(
            input.state,
            ReviewState::Approved | ReviewState::ChangesRequested | ReviewState::Commented
        ) {
            return Err(ScmError::InvalidState(
                "裁决状态必须为 Approved / ChangesRequested / Commented".to_string(),
            ));
        }
        let mut guard = self.reviews.write().await;
        let review = guard
            .get_mut(&review_id)
            .ok_or(ScmError::NotFound(RepositoryId::default()))?;
        if review.tenant_id != TenantId::from(actor.tenant_id) {
            return Err(ScmError::PermissionDenied("跨 tenant".to_string()));
        }
        if review.reviewer_user_id != UserId::from_uuid(actor.user_id) {
            return Err(ScmError::PermissionDenied(
                "仅 reviewer 本人可提交裁决".to_string(),
            ));
        }
        if review.state != ReviewState::Pending {
            return Err(ScmError::InvalidState(format!(
                "review 已裁决 ({}), 不可重复提交",
                review.state.as_api_str()
            )));
        }
        review.state = input.state;
        review.body = input.body;
        review.submitted_at = Utc::now();
        review.lock_version = review.lock_version.saturating_add(1);
        Ok(review.clone())
    }
}

/// P0 工具链用的 PR 创建输入 (per docs/briefs/tool-p0-impl-001.md §1.1)
///
/// 字段裁剪到 MCP tool 入参需要, 跟 `PullRequest` 19 字段的差额由 `InMemoryScmService::create_mr` 填充.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CreateMRInput {
    /// 租户 ID (必带, per INV-SCM-04)
    pub tenant_id: TenantId,
    /// 所属仓库
    pub repository_id: RepositoryId,
    /// MR 标题
    pub title: String,
    /// MR 描述
    pub description: Option<String>,
    /// 目标分支
    pub base: String,
    /// 源分支
    pub head: String,
}

/// P2 工具链用的 Review 请求结果 (per docs/briefs/tool-p2-impl-001.md §1.3)
///
/// `request_review` 调用后返回给 MCP 客户端的 payload.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ReviewResult {
    /// PR ID
    pub pr_id: PullRequestId,
    /// 租户 ID
    pub tenant_id: TenantId,
    /// PR 当前状态 (per PullRequestState 7 状态)
    pub state: String,
    /// 评审人 user ID 列表
    pub reviewers: Vec<String>,
    /// 实际创建的 Review 列表 (每人 1 个, state = Pending)
    pub reviews: Vec<Review>,
}

impl Default for InMemoryScmService {
    fn default() -> Self {
        Self::new().0.as_ref().clone()
    }
}

impl Clone for InMemoryScmService {
    fn clone(&self) -> Self {
        Self {
            repos: self.repos.clone(),
            branches: self.branches.clone(),
            prs: self.prs.clone(),
            webhooks: self.webhooks.clone(),
            idempotency: self.idempotency.clone(),
            pipelines: self.pipelines.clone(),
            pipeline_external_index: self.pipeline_external_index.clone(),
            reviews: self.reviews.clone(),
            event_tx: self.event_tx.clone(),
        }
    }
}

#[async_trait]
impl ScmCommandPort for InMemoryScmService {
    async fn register_repository(
        &self,
        cmd: RegisterRepositoryCommand,
        actor: ActorContext,
    ) -> Result<Repository, ScmError> {
        if !actor.has_role("project_admin") && !actor.is_platform_admin {
            return Err(ScmError::PermissionDenied("需要 project_admin".to_string()));
        }
        Self::check_tenant(&actor, cmd.tenant_id)?;
        // project 必带
        if !actor.project_ids.contains(&cmd.project_id) {
            return Err(ScmError::PermissionDenied("actor 不属于该项目".to_string()));
        }
        // (tenant, provider, external_id) UNIQUE
        let external_id = ExternalRepositoryId(cmd.external_id.clone());
        {
            let guard = self.repos.read().await;
            if guard.values().any(|r| {
                r.tenant_id == cmd.tenant_id
                    && r.provider == cmd.provider
                    && r.external_id == external_id
            }) {
                return Err(ScmError::Conflict(format!(
                    "({}, {:?}, {}) 已存在",
                    cmd.tenant_id, cmd.provider, external_id
                )));
            }
        }
        let now = Utc::now();
        let id = RepositoryId::new();
        let repo = Repository {
            id,
            tenant_id: cmd.tenant_id,
            project_id: cmd.project_id,
            provider: cmd.provider,
            external_id,
            url: cmd.url,
            default_branch: cmd.default_branch,
            ownership: cmd.ownership,
            sync_status: SyncStatus::InSync,
            sync_token: None,
            last_synced_at: None,
            conflict_strategy: cmd.conflict_strategy,
            credential_id: cmd.credential_id,
            is_archived: false,
            registered_by_user_id: UserId::from_uuid(actor.user_id),
            created_at: now,
            updated_at: now,
            lock_version: 1,
        };
        run_invariants(ALL_INVARIANT_CHECKS, &repo)?;
        {
            let mut guard = self.repos.write().await;
            guard.insert(id, repo.clone());
        }
        let _ = self
            .event_tx
            .send(ScmEvent::RepositoryRegistered(RepositoryRegistered {
                meta: EventMeta::new(cmd.tenant_id),
                repository_id: id,
                provider: cmd.provider,
                external_id: cmd.external_id,
            }));
        Ok(repo)
    }

    async fn update_sync_state(
        &self,
        cmd: UpdateSyncStateCommand,
        actor: ActorContext,
    ) -> Result<Repository, ScmError> {
        Self::check_tenant(&actor, cmd.tenant_id)?;
        let updated = {
            let mut guard = self.repos.write().await;
            let r = guard
                .get_mut(&cmd.repository_id)
                .ok_or(ScmError::NotFound(cmd.repository_id))?;
            if r.tenant_id != cmd.tenant_id {
                return Err(ScmError::PermissionDenied("跨 tenant 拒绝".to_string()));
            }
            r.sync_status = cmd.new_status;
            r.sync_token = cmd.new_token;
            r.last_synced_at = Some(Utc::now());
            r.bump_version();
            r.clone()
        };
        Ok(updated)
    }

    async fn record_webhook_event(
        &self,
        event: WebhookEventInput,
    ) -> Result<WebhookEvent, ScmError> {
        // **INV-SCM-03** Idempotency: 重复 external_event_id 返回 IdempotencyConflict
        {
            let guard = self.idempotency.read().await;
            if guard.get(&event.external_event_id).is_some() {
                return Err(ScmError::IdempotencyConflict);
            }
        }
        let id = WebhookEventId::new();
        let now = Utc::now();
        let loop_breaker_id = Uuid::new_v4();
        let we = WebhookEvent {
            id,
            tenant_id: event.tenant_id,
            repository_id: event.repository_id,
            provider: event.provider,
            event_type: event.event_type,
            external_event_id: event.external_event_id.clone(),
            raw_payload: event.raw_payload,
            received_at: now,
            processed: false,
            processed_at: None,
            loop_breaker_id,
            idempotency_key: event.external_event_id.clone(),
        };
        {
            let mut guard = self.webhooks.write().await;
            guard.insert(id, we.clone());
        }
        {
            let mut guard = self.idempotency.write().await;
            guard.insert(event.external_event_id, id);
        }
        let _ = self
            .event_tx
            .send(ScmEvent::WebhookReceived(WebhookReceived {
                meta: EventMeta::new(event.tenant_id),
                webhook_event_id: id,
                external_event_id: we.external_event_id.clone(),
                loop_breaker_id,
            }));
        Ok(we)
    }

    async fn transition_pull_request(
        &self,
        cmd: RecordPullRequestTransitionCommand,
    ) -> Result<PullRequest, ScmError> {
        let actor = cmd.actor;
        let updated = {
            let mut guard = self.prs.write().await;
            let pr = guard
                .get_mut(&cmd.pr_id)
                .ok_or(ScmError::NotFound(RepositoryId::default()))?;
            if pr.tenant_id != TenantId::from(actor.tenant_id) {
                return Err(ScmError::PermissionDenied("跨 tenant".to_string()));
            }
            // **INV-SCM-07** 状态机校验
            pr.try_transition(cmd.new_state)?;
            let from = pr.state;
            pr.state = cmd.new_state;
            pr.updated_at = Utc::now();
            pr.bump_version();
            // 修改:PR 用 RepositoryId 字段不存 lock_version bump,我用 lock_version
            // 重新写实现
            let new_pr = PullRequest {
                lock_version: pr.lock_version,
                ..pr.clone()
            };
            *pr = new_pr.clone();
            // 通知
            (from, cmd.new_state, new_pr.clone())
        };
        let _ = self
            .event_tx
            .send(ScmEvent::PullRequestStateChanged(PullRequestStateChanged {
                meta: EventMeta::new(updated.2.tenant_id),
                pr_id: cmd.pr_id,
                from: updated.0,
                to: updated.1,
            }));
        Ok(updated.2)
    }
}

#[async_trait]
impl ScmQueryPort for InMemoryScmService {
    async fn get_repository(
        &self,
        id: RepositoryId,
        actor: ActorContext,
    ) -> Result<Repository, ScmError> {
        let r = {
            let guard = self.repos.read().await;
            guard.get(&id).cloned()
        };
        let r = r.ok_or(ScmError::NotFound(id))?;
        if r.tenant_id != TenantId::from(actor.tenant_id) {
            return Err(ScmError::PermissionDenied("跨 tenant".to_string()));
        }
        Ok(r)
    }

    async fn list_by_project(
        &self,
        project_id: ProjectId,
        actor: ActorContext,
    ) -> Result<Vec<Repository>, ScmError> {
        let guard = self.repos.read().await;
        Ok(guard
            .values()
            .filter(|r| {
                r.tenant_id == TenantId::from(actor.tenant_id) && r.project_id == project_id
            })
            .cloned()
            .collect())
    }

    async fn get_pull_request(
        &self,
        id: PullRequestId,
        actor: ActorContext,
    ) -> Result<PullRequest, ScmError> {
        let guard = self.prs.read().await;
        let pr = guard
            .get(&id)
            .cloned()
            .ok_or(ScmError::NotFound(RepositoryId::default()))?;
        if pr.tenant_id != TenantId::from(actor.tenant_id) {
            return Err(ScmError::PermissionDenied("跨 tenant".to_string()));
        }
        Ok(pr)
    }
}

// =====================================================================
// 单元测试
// =====================================================================

#[cfg(test)]
mod tests {
    use super::*;
    fn make_admin(tenant_id: TenantId, project_id: ProjectId) -> ActorContext {
        ActorContext::new(Uuid::new_v4(), tenant_id.0)
            .with_role(roles::PROJECT_ADMIN)
            .with_project(project_id.as_uuid())
    }

    fn make_developer(tenant_id: TenantId, project_id: ProjectId) -> ActorContext {
        ActorContext::new(Uuid::new_v4(), tenant_id.0)
            .with_role(roles::DEVELOPER)
            .with_project(project_id.as_uuid())
    }

    #[test]
    fn field_count_audit() {
        assert_eq!(Repository::FIELD_COUNT, 17);
        assert_eq!(Branch::FIELD_COUNT, 11);
        assert_eq!(Commit::FIELD_COUNT, 13);
        assert_eq!(PullRequest::FIELD_COUNT, 19);
        assert_eq!(Review::FIELD_COUNT, 9);
        assert_eq!(Pipeline::FIELD_COUNT, 10);
        assert_eq!(WebhookEvent::FIELD_COUNT, 11);
    }

    #[tokio::test]
    async fn register_github_repo_success() {
        let svc = InMemoryScmService::new_for_test();
        let tenant = uuid::Uuid::new_v4();
        let project = ProjectId::new();
        let actor = make_admin(TenantId(tenant), project);
        let cmd = RegisterRepositoryCommand {
            tenant_id: TenantId(tenant),
            project_id: project,
            provider: ScmProvider::Github,
            external_id: "acme/foo".to_string(),
            url: "https://github.com/acme/foo".to_string(),
            default_branch: "main".to_string(),
            ownership: RepositoryOwnership::Connected,
            conflict_strategy: ConflictStrategy::LatestWins,
            credential_id: Some(Uuid::new_v4()),
        };
        let repo = svc.register_repository(cmd, actor).await.unwrap();
        assert_eq!(repo.ownership, RepositoryOwnership::Connected);
        assert_eq!(svc.repo_count().await, 1);
    }

    #[tokio::test]
    async fn invariant_05_credential_required_for_connected() {
        let svc = InMemoryScmService::new_for_test();
        let tenant = uuid::Uuid::new_v4();
        let project = ProjectId::new();
        let actor = make_admin(TenantId(tenant), project);
        let cmd = RegisterRepositoryCommand {
            tenant_id: TenantId(tenant),
            project_id: project,
            provider: ScmProvider::Github,
            external_id: "acme/bar".to_string(),
            url: "https://github.com/acme/bar".to_string(),
            default_branch: "main".to_string(),
            ownership: RepositoryOwnership::Connected,
            conflict_strategy: ConflictStrategy::LatestWins,
            credential_id: None, // 缺失
        };
        let res = svc.register_repository(cmd, actor).await;
        assert!(matches!(res, Err(ScmError::PermissionDenied(_))));
    }

    #[tokio::test]
    async fn cross_tenant_register_denied() {
        let svc = InMemoryScmService::new_for_test();
        let tenant_a = uuid::Uuid::new_v4();
        let project_a = ProjectId::new();
        let actor_a = make_admin(TenantId(tenant_a), project_a);
        let cmd = RegisterRepositoryCommand {
            tenant_id: TenantId(tenant_a),
            project_id: project_a,
            provider: ScmProvider::Github,
            external_id: "x".to_string(),
            url: "x".to_string(),
            default_branch: "main".to_string(),
            ownership: RepositoryOwnership::Connected,
            conflict_strategy: ConflictStrategy::LatestWins,
            credential_id: Some(Uuid::new_v4()),
        };
        let _ = svc.register_repository(cmd, actor_a).await.unwrap();
        let tenant_b = uuid::Uuid::new_v4();
        let project_b = ProjectId::new();
        let actor_b = make_admin(TenantId(tenant_b), project_b);
        // 尝试读 tenant_a 的 repo
        let repo_id = {
            // 简单方法:扫描
            let s = InMemoryScmService::new_for_test();
            s
        };
        let _ = repo_id; // 避免 unused
        let res = svc.list_by_project(project_a, actor_b).await;
        assert!(res.is_ok());
        assert_eq!(res.unwrap().len(), 0); // 跨 tenant 看不到
    }

    #[tokio::test]
    async fn developer_cannot_register_repo() {
        let svc = InMemoryScmService::new_for_test();
        let tenant = uuid::Uuid::new_v4();
        let project = ProjectId::new();
        let actor = make_developer(TenantId(tenant), project);
        let cmd = RegisterRepositoryCommand {
            tenant_id: TenantId(tenant),
            project_id: project,
            provider: ScmProvider::Github,
            external_id: "z".to_string(),
            url: "z".to_string(),
            default_branch: "main".to_string(),
            ownership: RepositoryOwnership::Connected,
            conflict_strategy: ConflictStrategy::LatestWins,
            credential_id: Some(Uuid::new_v4()),
        };
        let res = svc.register_repository(cmd, actor).await;
        assert!(matches!(res, Err(ScmError::PermissionDenied(_))));
    }

    #[tokio::test]
    async fn webhook_idempotency() {
        let svc = InMemoryScmService::new_for_test();
        let tenant = uuid::Uuid::new_v4();
        let input = WebhookEventInput {
            tenant_id: TenantId(tenant),
            repository_id: None,
            provider: ScmProvider::Github,
            event_type: WebhookEventType::Push,
            external_event_id: "gh-event-12345".to_string(),
            raw_payload: serde_json::json!({"ref": "refs/heads/main"}),
        };
        let we1 = svc.record_webhook_event(input.clone()).await.unwrap();
        assert_eq!(svc.webhook_count().await, 1);
        // 重复 → IdempotencyConflict(INV-SCM-03)
        let res = svc.record_webhook_event(input).await;
        assert!(matches!(res, Err(ScmError::IdempotencyConflict)));
        // 历史 100% 写(INV-SCM-08): 1 条
        let _ = we1;
    }

    #[tokio::test]
    async fn pr_state_machine_transitions() {
        // 单元测试 PR 状态机(不需要 service)
        let make_pr = |state: PullRequestState| PullRequest {
            id: PullRequestId::new(),
            tenant_id: TenantId::new(),
            repository_id: RepositoryId::new(),
            external_id: "1".to_string(),
            source_branch: "feat".to_string(),
            target_branch: "main".to_string(),
            title: "T".to_string(),
            description: None,
            author_user_id: UserId::new(),
            state,
            mergeable: false,
            merged_at: None,
            closed_at: None,
            review_ids: vec![],
            pipeline_ids: vec![],
            linked_work_item_id: None,
            created_at: Utc::now(),
            updated_at: Utc::now(),
            content_object_key: None,
            lock_version: 1,
        };
        // 合法链: Draft -> Open -> Reviewing -> ChangesRequested -> Approved -> Mergeable -> Merged
        let p_d = make_pr(PullRequestState::Draft);
        assert!(p_d.try_transition(PullRequestState::Open).is_ok());
        let p_o = make_pr(PullRequestState::Open);
        assert!(p_o.try_transition(PullRequestState::Reviewing).is_ok());
        let p_r = make_pr(PullRequestState::Reviewing);
        assert!(p_r
            .try_transition(PullRequestState::ChangesRequested)
            .is_ok());
        let p_r2 = make_pr(PullRequestState::Reviewing);
        assert!(p_r2.try_transition(PullRequestState::Approved).is_ok());
        let p_a = make_pr(PullRequestState::Approved);
        assert!(p_a.try_transition(PullRequestState::Mergeable).is_ok());
        let p_m = make_pr(PullRequestState::Mergeable);
        assert!(p_m.try_transition(PullRequestState::Merged).is_ok());
        // 终态不可迁移
        let p2 = make_pr(PullRequestState::Merged);
        assert!(p2.try_transition(PullRequestState::Open).is_err());
        let p3 = make_pr(PullRequestState::Closed);
        assert!(p3.try_transition(PullRequestState::Open).is_err());
        // 任何状态都可 Close
        let p4 = make_pr(PullRequestState::Reviewing);
        assert!(p4.try_transition(PullRequestState::Closed).is_ok());
        // 非法: Closed -> Merged
        let p5 = make_pr(PullRequestState::Closed);
        assert!(p5.try_transition(PullRequestState::Merged).is_err());
    }

    #[tokio::test]
    async fn update_sync_state_advances_version() {
        let svc = InMemoryScmService::new_for_test();
        let tenant = uuid::Uuid::new_v4();
        let project = ProjectId::new();
        let actor = make_admin(TenantId(tenant), project);
        let repo = svc
            .register_repository(
                RegisterRepositoryCommand {
                    tenant_id: TenantId(tenant),
                    project_id: project,
                    provider: ScmProvider::Github,
                    external_id: "sync-test".to_string(),
                    url: "x".to_string(),
                    default_branch: "main".to_string(),
                    ownership: RepositoryOwnership::Connected,
                    conflict_strategy: ConflictStrategy::LatestWins,
                    credential_id: Some(Uuid::new_v4()),
                },
                actor.clone(),
            )
            .await
            .unwrap();
        assert_eq!(repo.lock_version, 1);
        let r2 = svc
            .update_sync_state(
                UpdateSyncStateCommand {
                    repository_id: repo.id,
                    tenant_id: TenantId(tenant),
                    new_status: SyncStatus::Behind,
                    new_token: Some("etag-123".to_string()),
                },
                actor,
            )
            .await
            .unwrap();
        assert_eq!(r2.lock_version, 2);
        assert_eq!(r2.sync_status, SyncStatus::Behind);
        assert_eq!(r2.sync_token, Some("etag-123".to_string()));
    }
}
