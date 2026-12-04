/* @cypher schema=1 source_sha256=df617a4f9dfff3eb839928260d64c14fc6b9da9fa534ffd852938083aba8e7b8
MERGE (self:File {path:"crates/domain-defect/src/pg_service.rs"})
MERGE (svc:Type {id:"crates/domain-defect/src/pg_service.rs::PgDefectService",kind:"struct"})
MERGE (self)-[:DEFINES]->(svc)
MERGE (svc)-[:CALLS]->(indep:Symbol {id:"crates/domain-defect/src/lib.rs::check_defect_verify_capability"})
MERGE (svc)-[:CALLS]->(fixer:Symbol {id:"crates/domain-defect/src/lib.rs::resolve_fixer_identity"})
MERGE (transition:Symbol {id:"crates/domain-defect/src/pg_service.rs::transition_status_on_connection",kind:"function"})
MERGE (create:Symbol {id:"crates/domain-defect/src/pg_service.rs::create_defect_on_connection",kind:"function"})
MERGE (submit_verification:Symbol {id:"crates/domain-defect/src/pg_service.rs::submit_verification_on_connection",kind:"function"})
MERGE (authorize_defect:Symbol {id:"crates/domain-defect/src/pg_service.rs::get_defect_on_connection",kind:"function"})
MERGE (require_version:Symbol {id:"crates/domain-defect/src/pg_service.rs::require_expected_lifecycle_version",kind:"function"})
MERGE (validate_version:Symbol {id:"crates/domain-defect/src/pg_service.rs::validate_expected_lifecycle_version",kind:"function"})
MERGE (lock_key:Symbol {id:"crates/domain-defect/src/pg_service.rs::lock_idempotency_key",kind:"function"})
MERGE (lookup_key:Symbol {id:"crates/domain-defect/src/pg_service.rs::lookup_idempotency",kind:"function"})
MERGE (save_receipt:Symbol {id:"crates/domain-defect/src/pg_service.rs::save_defect_idempotency",kind:"function"})
MERGE (request_digest:Symbol {id:"crates/domain-defect/src/pg_service.rs::request_digest_for_command",kind:"function"})
MERGE (decode_receipt:Symbol {id:"crates/domain-defect/src/pg_service.rs::decode_idempotency_replay",kind:"function"})
MERGE (idempotency_table:Table {id:"defect.command_idempotency"})
MERGE (missing_test:Symbol {id:"crates/domain-defect/src/pg_service.rs::tests::ut_ca_02_missing_expected_version_conflicts",kind:"test"})
MERGE (stale_test:Symbol {id:"crates/domain-defect/src/pg_service.rs::tests::ut_ca_02_stale_expected_version_conflicts",kind:"test"})
MERGE (current_test:Symbol {id:"crates/domain-defect/src/pg_service.rs::tests::ut_ca_02_current_expected_version_matches",kind:"test"})
MERGE (range_test:Symbol {id:"crates/domain-defect/src/pg_service.rs::tests::ut_ca_02_out_of_range_expected_version_conflicts",kind:"test"})
MERGE (digest_test:Symbol {id:"crates/domain-defect/src/pg_service.rs::tests::ut_ca_03_command_digest_binds_operation_target_and_request",kind:"test"})
MERGE (mismatch_test:Symbol {id:"crates/domain-defect/src/pg_service.rs::tests::ut_ca_03_replay_rejects_changed_request",kind:"test"})
MERGE (tuple_test:Symbol {id:"crates/domain-defect/src/pg_service.rs::tests::ut_ca_03_verification_receipt_roundtrips_exactly",kind:"test"})
MERGE (self)-[:DEFINES]->(transition)
MERGE (self)-[:DEFINES]->(create)
MERGE (self)-[:DEFINES]->(submit_verification)
MERGE (self)-[:DEFINES]->(authorize_defect)
MERGE (self)-[:DEFINES]->(require_version)
MERGE (self)-[:DEFINES]->(validate_version)
MERGE (self)-[:DEFINES]->(lock_key)
MERGE (self)-[:DEFINES]->(lookup_key)
MERGE (self)-[:DEFINES]->(save_receipt)
MERGE (self)-[:DEFINES]->(request_digest)
MERGE (self)-[:DEFINES]->(decode_receipt)
MERGE (self)-[:DEFINES]->(missing_test)
MERGE (self)-[:DEFINES]->(stale_test)
MERGE (self)-[:DEFINES]->(current_test)
MERGE (self)-[:DEFINES]->(range_test)
MERGE (self)-[:DEFINES]->(digest_test)
MERGE (self)-[:DEFINES]->(mismatch_test)
MERGE (self)-[:DEFINES]->(tuple_test)
MERGE (transition)-[:CALLS]->(require_version)
MERGE (transition)-[:CALLS]->(validate_version)
MERGE (create)-[:CALLS]->(lock_key)
MERGE (create)-[:CALLS]->(request_digest)
MERGE (create)-[:CALLS]->(lookup_key)
MERGE (create)-[:CALLS]->(save_receipt)
MERGE (transition)-[:CALLS]->(lock_key)
MERGE (transition)-[:CALLS]->(request_digest)
MERGE (transition)-[:CALLS]->(lookup_key)
MERGE (transition)-[:CALLS]->(save_receipt)
MERGE (transition)-[:CALLS]->(authorize_defect)
MERGE (submit_verification)-[:CALLS]->(lock_key)
MERGE (submit_verification)-[:CALLS]->(request_digest)
MERGE (submit_verification)-[:CALLS]->(lookup_key)
MERGE (submit_verification)-[:CALLS]->(save_receipt)
MERGE (submit_verification)-[:CALLS]->(authorize_defect)
MERGE (lookup_key)-[:CALLS]->(decode_receipt)
MERGE (lookup_key)-[:READS]->(idempotency_table)
MERGE (save_receipt)-[:WRITES]->(idempotency_table)
MERGE (missing_test)-[:CALLS]->(require_version)
MERGE (stale_test)-[:CALLS]->(validate_version)
MERGE (current_test)-[:CALLS]->(validate_version)
MERGE (range_test)-[:CALLS]->(validate_version)
MERGE (digest_test)-[:CALLS]->(request_digest)
MERGE (mismatch_test)-[:CALLS]->(decode_receipt)
MERGE (tuple_test)-[:CALLS]->(decode_receipt)
@endcypher */
//! 缺陷管理 PostgreSQL 持久化适配器（Phase A.2）
//!
//! 参考 `crates/infrastructure/src/run_task_card_pg.rs` 模式：
//! 每条命令在独立 owner 事务内执行：设 tenant/actor GUC → 校验归属与能力 →
//! 幂等锁 → 幂等查询（命中则返回缓存回执） → 写 defects/verifications +
//! audit + outbox → 保存幂等回执 → COMMIT。禁止跨 owner 直接写表。

use crate::{
    ActorContext, CreateDefectCommand, Defect, DefectCommandPort, DefectError, DefectId,
    DefectListItem, DefectQueryPort, DefectSeverity, DefectStatus, DefectVerification,
    IdempotencyKey, SubmitVerificationCommand, TransitionDefectCommand, VerificationId,
};
use serde::{de::DeserializeOwned, Serialize};
use sqlx::{PgConnection, PgPool};
use uuid::Uuid;

/// PostgreSQL 缺陷持久化适配器（owner 事务内写入，fail-closed）
#[derive(Debug, Clone)]
pub struct PgDefectService {
    pool: PgPool,
}

impl PgDefectService {
    /// 构造 PostgreSQL 缺陷持久化服务实例。
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    /// 按 SQL `LIMIT`/`OFFSET` 分页读取授权范围内的缺陷列表与总数。
    pub async fn list_defects_page(
        &self,
        project_id: Uuid,
        lane_id: Option<Uuid>,
        offset: usize,
        limit: usize,
        actor: &ActorContext,
    ) -> Result<(Vec<DefectListItem>, usize), DefectError> {
        crate::check_project_access(actor, project_id)?;
        let mut conn = self
            .pool
            .acquire()
            .await
            .map_err(|e| DefectError::Internal(e.to_string()))?;
        set_transaction_scope(&mut conn, actor).await?;
        list_defects_page_on_connection(&mut conn, project_id, lane_id, offset, limit, actor).await
    }
}

#[async_trait::async_trait]
impl DefectCommandPort for PgDefectService {
    async fn create_defect(
        &self,
        cmd: CreateDefectCommand,
        actor: &ActorContext,
    ) -> Result<Defect, DefectError> {
        crate::check_defect_write_capability(actor)?;
        if cmd.tenant_id != actor.tenant_id {
            return Err(DefectError::CrossTenantDenied(
                cmd.tenant_id,
                actor.tenant_id,
            ));
        }
        crate::check_project_access(actor, cmd.project_id)?;

        let mut tx = self
            .pool
            .begin()
            .await
            .map_err(|e| DefectError::Internal(e.to_string()))?;
        let defect = create_defect_on_connection(&mut tx, &cmd, actor).await?;
        tx.commit()
            .await
            .map_err(|e| DefectError::Internal(e.to_string()))?;
        Ok(defect)
    }

    async fn transition_status(
        &self,
        defect_id: DefectId,
        cmd: TransitionDefectCommand,
        actor: &ActorContext,
    ) -> Result<Defect, DefectError> {
        crate::check_defect_write_capability(actor)?;

        let mut tx = self
            .pool
            .begin()
            .await
            .map_err(|e| DefectError::Internal(e.to_string()))?;
        let defect = transition_status_on_connection(&mut tx, defect_id, &cmd, actor).await?;
        tx.commit()
            .await
            .map_err(|e| DefectError::Internal(e.to_string()))?;
        Ok(defect)
    }

    async fn submit_verification(
        &self,
        defect_id: DefectId,
        cmd: SubmitVerificationCommand,
        actor: &ActorContext,
    ) -> Result<(Defect, DefectVerification), DefectError> {
        let mut tx = self
            .pool
            .begin()
            .await
            .map_err(|e| DefectError::Internal(e.to_string()))?;
        let (defect, verification) =
            submit_verification_on_connection(&mut tx, defect_id, &cmd, actor).await?;
        tx.commit()
            .await
            .map_err(|e| DefectError::Internal(e.to_string()))?;
        Ok((defect, verification))
    }
}

#[async_trait::async_trait]
impl DefectQueryPort for PgDefectService {
    async fn get_defect(
        &self,
        defect_id: DefectId,
        actor: &ActorContext,
    ) -> Result<Defect, DefectError> {
        let mut conn = self
            .pool
            .acquire()
            .await
            .map_err(|e| DefectError::Internal(e.to_string()))?;
        set_transaction_scope(&mut conn, actor).await?;
        get_defect_on_connection(&mut conn, defect_id, actor).await
    }

    async fn list_defects(
        &self,
        project_id: Uuid,
        lane_id: Option<Uuid>,
        actor: &ActorContext,
    ) -> Result<Vec<DefectListItem>, DefectError> {
        crate::check_project_access(actor, project_id)?;
        let mut conn = self
            .pool
            .acquire()
            .await
            .map_err(|e| DefectError::Internal(e.to_string()))?;
        set_transaction_scope(&mut conn, actor).await?;
        list_defects_on_connection(&mut conn, project_id, lane_id, actor).await
    }

    async fn list_verifications(
        &self,
        defect_id: DefectId,
        actor: &ActorContext,
    ) -> Result<Vec<DefectVerification>, DefectError> {
        let mut conn = self
            .pool
            .acquire()
            .await
            .map_err(|e| DefectError::Internal(e.to_string()))?;
        set_transaction_scope(&mut conn, actor).await?;
        list_verifications_on_connection(&mut conn, defect_id, actor).await
    }
}

// =========================================================================
// 事务作用域与授权（参考 run_task_card_pg.rs）
// =========================================================================

async fn set_transaction_scope(
    connection: &mut PgConnection,
    actor: &ActorContext,
) -> Result<(), DefectError> {
    sqlx::query(
        "SELECT set_config('app.tenant_id', $1, true),
                set_config('app.actor_id', $2, true)",
    )
    .bind(actor.tenant_id.to_string())
    .bind(actor.user_id.to_string())
    .execute(&mut *connection)
    .await
    .map_err(|e| DefectError::Internal(e.to_string()))?;
    Ok(())
}

// =========================================================================
// create_defect（owner 事务）
// =========================================================================

async fn create_defect_on_connection(
    connection: &mut PgConnection,
    cmd: &CreateDefectCommand,
    actor: &ActorContext,
) -> Result<Defect, DefectError> {
    set_transaction_scope(connection, actor).await?;
    crate::check_project_access(actor, cmd.project_id)?;

    let request_hash = request_digest_for_command("create_defect", None, cmd)?;

    // 幂等锁：同一 key 的并发请求串行化
    lock_idempotency_key(connection, actor, &cmd.idempotency_key).await?;
    if let Some(existing) =
        lookup_idempotency(connection, actor, &cmd.idempotency_key, &request_hash).await?
    {
        return Ok(existing);
    }

    let now = chrono::Utc::now();
    let defect_id = DefectId::new();

    // 插入缺陷主表（业务事实禁止物理删除）
    sqlx::query(
        r#"INSERT INTO defect.work_items
             (defect_id, tenant_id, project_id, lane_id, worktree_id, branch_id, branch_name,
              title, phenomenon, expected_result, actual_result, reproduction_steps,
              impact_scope, discovery_stage, severity, priority, status, reporter_id,
              assignee_id, fixer_id, environment, labels, discovery_version, fix_version,
              lifecycle_version, created_at, updated_at, deleted_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,
                   $21,$22,$23,$24,$25,$26,$27,$28)"#,
    )
    .bind(defect_id.as_uuid())
    .bind(cmd.tenant_id)
    .bind(cmd.project_id)
    .bind(cmd.lane_id)
    .bind(cmd.worktree_id.map(|w| w.as_uuid()))
    .bind(cmd.branch_id)
    .bind(&cmd.branch_name)
    .bind(&cmd.title)
    .bind(&cmd.phenomenon)
    .bind(&cmd.expected_result)
    .bind(&cmd.actual_result)
    .bind(&cmd.reproduction_steps)
    .bind(&cmd.impact_scope)
    .bind(cmd.discovery_stage.as_deref())
    .bind(cmd.severity.as_deref().unwrap_or("unknown"))
    .bind(cmd.priority.as_deref().unwrap_or("unscheduled"))
    .bind("triage")
    .bind(cmd.reporter_id)
    .bind(Option::<Uuid>::None) // assignee_id
    .bind(Option::<Uuid>::None) // fixer_id — 实际修复者（进入修复态时由流转写入）
    .bind(&cmd.environment)
    .bind(&cmd.labels)
    .bind(&cmd.discovery_version)
    .bind(Option::<String>::None)
    .bind(1i32)
    .bind(now)
    .bind(now)
    .bind(Option::<chrono::DateTime<chrono::Utc>>::None)
    .execute(&mut *connection)
    .await
    .map_err(|e| DefectError::Internal(e.to_string()))?;

    // audit + outbox 在同一事务内
    let audit_payload = serde_json::json!({
        "title": &cmd.title,
        "severity": cmd.severity.as_deref().unwrap_or("unknown"),
        "priority": cmd.priority.as_deref().unwrap_or("unscheduled"),
    });
    insert_defect_audit(
        connection,
        actor,
        cmd.project_id,
        defect_id,
        "defect.created",
        audit_payload,
    )
    .await?;
    emit_defect_outbox(
        connection,
        "Defect",
        defect_id,
        "defect.created",
        serde_json::json!({
            "defect_id": defect_id.as_uuid(),
            "project_id": cmd.project_id,
            "tenant_id": cmd.tenant_id,
        }),
    )
    .await?;

    // 保存幂等回执（失败则命令重试时返回缓存）
    let created = build_defect_from_row(defect_id, cmd, now);
    // G-11 / N-03: 回执存完整缺陷 JSON，幂等命中可原样回放。
    save_defect_idempotency(
        connection,
        actor,
        &cmd.idempotency_key,
        &request_hash,
        &created,
    )
    .await?;

    Ok(created)
}

fn require_expected_lifecycle_version(expected: Option<u32>) -> Result<u32, DefectError> {
    expected.ok_or_else(|| {
        DefectError::Conflict("状态变更缺少 expected_version；请刷新缺陷后重试。".to_string())
    })
}

fn validate_expected_lifecycle_version(expected: u32, current: i32) -> Result<(), DefectError> {
    let expected_db = i32::try_from(expected).map_err(|_| {
        DefectError::Conflict(format!(
            "版本冲突：期望版本 {expected} 超出可用范围，当前版本 {current}，请刷新后重试。"
        ))
    })?;
    if current != expected_db {
        return Err(DefectError::Conflict(format!(
            "版本冲突：期望版本 {expected}，当前版本 {current}，请刷新后重试。"
        )));
    }
    Ok(())
}

// =========================================================================
// transition_status（owner 事务，版本乐观锁 + 受控状态机）
// =========================================================================

async fn transition_status_on_connection(
    connection: &mut PgConnection,
    defect_id: DefectId,
    cmd: &TransitionDefectCommand,
    actor: &ActorContext,
) -> Result<Defect, DefectError> {
    set_transaction_scope(connection, actor).await?;
    // 缺少版本必须在幂等查询前拒绝；请求摘要与回执绑定由 WBS-CA-03 处理。
    let expected_version = require_expected_lifecycle_version(cmd.expected_version)?;
    let request_hash =
        request_digest_for_command("transition_status", Some(defect_id.as_uuid()), cmd)?;

    lock_idempotency_key(connection, actor, &cmd.idempotency_key).await?;
    if let Some(existing) =
        lookup_idempotency(connection, actor, &cmd.idempotency_key, &request_hash).await?
    {
        // 缓存回执不是授权凭证；命中前仍须确认当前 actor 可读取现存缺陷。
        get_defect_on_connection(connection, defect_id, actor).await?;
        return Ok(existing);
    }

    // 读取当前状态与版本（FOR UPDATE 行锁，防止并发修改）
    let current: Option<(String, Uuid, Uuid, i32, Option<Uuid>)> = sqlx::query_as(
        r#"SELECT status, tenant_id, project_id, lifecycle_version, fixer_id
           FROM defect.work_items
           WHERE defect_id=$1 AND deleted_at IS NULL
           FOR UPDATE"#,
    )
    .bind(defect_id.as_uuid())
    .fetch_optional(&mut *connection)
    .await
    .map_err(|e| DefectError::Internal(e.to_string()))?;

    let (status_str, tenant_id, project_id, version, existing_fixer) =
        current.ok_or_else(|| DefectError::NotFound(defect_id.as_uuid().to_string()))?;

    if tenant_id != actor.tenant_id {
        return Err(DefectError::CrossTenantDenied(tenant_id, actor.tenant_id));
    }
    crate::check_project_access(actor, project_id)?;

    validate_expected_lifecycle_version(expected_version, version)?;

    let from_status = DefectStatus::from_pg_str(status_str.as_str())
        .map_err(|_| DefectError::Internal(format!("未知缺陷状态: {status_str}")))?;
    DefectStatus::can_transition(from_status, cmd.target_status).map_err(|reason| {
        DefectError::InvalidTransition {
            from: from_status.as_str().to_string(),
            to: cmd.target_status.as_str().to_string(),
            reason,
        }
    })?;

    // --- G-25: 关闭前置校验（INV-SM-03） ---
    // 进入 closed 必须存在**通过的**独立验证记录，且其 fix_version 与
    // 缺陷当前 fix_version 匹配。绕过 submit_verification 直接置 closed
    // 的路径在此被显式拒绝，并返回可理解的阻断原因。
    if cmd.target_status == DefectStatus::Closed {
        let current_fix: Option<String> =
            sqlx::query_scalar("SELECT fix_version FROM defect.work_items WHERE defect_id=$1")
                .bind(defect_id.as_uuid())
                .fetch_optional(&mut *connection)
                .await
                .map_err(|e| DefectError::Internal(e.to_string()))?;

        let passed_fix: Option<String> = sqlx::query_scalar(
            r#"SELECT fix_version FROM defect.verifications
               WHERE defect_id=$1 AND result='passed' AND deleted_at IS NULL
               ORDER BY created_at DESC
               LIMIT 1"#,
        )
        .bind(defect_id.as_uuid())
        .fetch_optional(&mut *connection)
        .await
        .map_err(|e| DefectError::Internal(e.to_string()))?;

        match (current_fix.as_deref(), passed_fix.as_deref()) {
            (None, _) => {
                return Err(DefectError::VerificationMismatch(
                    "缺陷尚未设定修复版本，无法关闭：请先提交修复并进入待验证。".into(),
                ));
            }
            (Some(_current), None) => {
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

    let new_version = version + 1;
    let now = chrono::Utc::now();

    // --- G-19: fix_version 与状态流转**同语句**原子写 ---
    // 原实现是两条独立 UPDATE（先状态、再 fix_version），中间存在状态已变
    // 而 fix_version 未落的窗口；现合并为单条 UPDATE。
    // fix_version 仅在进入 in_progress/pending_verify 且命令携带时写入；
    // 其余流转写 NULL（保持既有值由 COALESCE 保留）。
    let is_fix_transition = matches!(
        cmd.target_status,
        DefectStatus::InProgress | DefectStatus::PendingVerify
    );
    let fix_version_to_write: Option<&str> = if is_fix_transition {
        cmd.fix_version.as_deref()
    } else {
        None
    };
    // G-20 / FR-DI-018: 实际修复者 = 进入 in_progress 的会话所声明的执行者。
    // - in_progress: 可声明 fixer_id（缺省 = 经办人）；非管理员不得代他人声明。
    // - pending_verify: 修复者已冻结，不得在此改写（防"改身份放行验证"）。
    // 与状态、fix_version 同一语句写入（保持 G-19 的原子性）。
    let fixer_to_write = if is_fix_transition {
        match cmd.target_status {
            DefectStatus::InProgress => Some(crate::resolve_fixer_identity(actor, cmd.fixer_id)?),
            DefectStatus::PendingVerify => {
                if let Some(declared) = cmd.fixer_id {
                    if existing_fixer.is_some() && existing_fixer != Some(declared) {
                        return Err(DefectError::PermissionDenied(
                            "修复者已在进入 in_progress 时固定；如需变更请先 Reopened 再重新进入 InProgress"
                                .into(),
                        ));
                    }
                }
                if existing_fixer.is_none() {
                    Some(crate::resolve_fixer_identity(actor, cmd.fixer_id)?)
                } else {
                    None
                }
            }
            _ => None,
        }
    } else {
        None
    };

    sqlx::query(
        r#"UPDATE defect.work_items
           SET status=$2,
               lifecycle_version=$3,
               updated_at=$4,
               fix_version=COALESCE($6, fix_version),
               fixer_id=COALESCE($7, fixer_id)
           WHERE defect_id=$1 AND lifecycle_version=$5 AND deleted_at IS NULL"#,
    )
    .bind(defect_id.as_uuid())
    .bind(cmd.target_status.as_str())
    .bind(new_version)
    .bind(now)
    .bind(version)
    .bind(fix_version_to_write)
    .bind(fixer_to_write)
    .execute(&mut *connection)
    .await
    .map_err(|e| DefectError::Internal(e.to_string()))?;

    // audit
    let mut audit_payload = serde_json::json!({
        "from": from_status.as_str(),
        "to": cmd.target_status.as_str(),
        "version": new_version,
    });
    if let Some(fixer) = fixer_to_write {
        // 代记事实必须留痕（per D-DI-02 例外须显式记录）。
        audit_payload["fixer_id"] = serde_json::json!(fixer);
        audit_payload["fixer_declared_by_actor"] = serde_json::json!(cmd.fixer_id.is_some());
    }
    insert_defect_audit(
        connection,
        actor,
        project_id,
        defect_id,
        "defect.transitioned",
        audit_payload,
    )
    .await?;
    emit_defect_outbox(
        connection,
        "Defect",
        defect_id,
        "defect.transitioned",
        serde_json::json!({
            "defect_id": defect_id.as_uuid(),
            "from": from_status.as_str(),
            "to": cmd.target_status.as_str(),
        }),
    )
    .await?;

    // 幂等回执
    // G-11 / N-03: 回执与返回值都必须是完整权威事实（非 stub）。
    let transitioned = load_defect_row(connection, defect_id)
        .await?
        .ok_or_else(|| DefectError::NotFound(defect_id.as_uuid().to_string()))?;
    // 回执存完整缺陷 JSON。
    save_defect_idempotency(
        connection,
        actor,
        &cmd.idempotency_key,
        &request_hash,
        &transitioned,
    )
    .await?;

    Ok(transitioned)
}

// =========================================================================
// submit_verification（owner 事务，验证独立性 + fix_version 匹配）
// =========================================================================

async fn submit_verification_on_connection(
    connection: &mut PgConnection,
    defect_id: DefectId,
    cmd: &SubmitVerificationCommand,
    actor: &ActorContext,
) -> Result<(Defect, DefectVerification), DefectError> {
    set_transaction_scope(connection, actor).await?;
    let request_hash =
        request_digest_for_command("submit_verification", Some(defect_id.as_uuid()), cmd)?;

    lock_idempotency_key(connection, actor, &cmd.idempotency_key).await?;
    if let Some(existing) =
        lookup_idempotency(connection, actor, &cmd.idempotency_key, &request_hash).await?
    {
        // 缓存回执不是授权凭证；命中前仍须确认当前 actor 可读取现存缺陷。
        get_defect_on_connection(connection, defect_id, actor).await?;
        return Ok(existing);
    }

    // 读取当前缺陷（FOR UPDATE）
    let current: Option<(String, Uuid, Uuid, Option<String>, Uuid, Option<Uuid>, i32)> = sqlx::query_as(
        r#"SELECT status, tenant_id, project_id, fix_version, reporter_id, fixer_id, lifecycle_version
           FROM defect.work_items
           WHERE defect_id=$1 AND deleted_at IS NULL
           FOR UPDATE"#,
    )
    .bind(defect_id.as_uuid())
    .fetch_optional(&mut *connection)
    .await
    .map_err(|e| DefectError::Internal(e.to_string()))?;

    let (status_str, tenant_id, project_id, current_fix, reporter_id, fixer_id, version) =
        current.ok_or_else(|| DefectError::NotFound(defect_id.as_uuid().to_string()))?;

    if tenant_id != actor.tenant_id {
        return Err(DefectError::CrossTenantDenied(tenant_id, actor.tenant_id));
    }
    crate::check_project_access(actor, project_id)?;

    // 验证独立性（per FR-DI-018 + D-DI-02）：基准是**实际修复者**，
    // 不是报告人。修复者由进入 in_progress/pending_verify 的那次流转写入。
    crate::check_defect_verify_capability(
        actor,
        reporter_id,
        fixer_id,
        cmd.exemption_reason.as_deref(),
    )?;

    // fix_version 匹配
    if current_fix.is_none() {
        return Err(DefectError::VerificationMismatch(
            "缺陷尚未设定修复版本，无法提交验证".into(),
        ));
    }
    if current_fix.as_deref() != Some(cmd.fix_version.as_str()) {
        return Err(DefectError::VerificationMismatch(format!(
            "修复版本不匹配：缺陷当前 fix_version={:?}，提交的 fix_version={}",
            current_fix, cmd.fix_version
        )));
    }

    let from_status = DefectStatus::from_pg_str(status_str.as_str())
        .map_err(|_| DefectError::Internal(format!("未知缺陷状态: {status_str}")))?;
    let result = if cmd.result {
        crate::VerificationResult::Passed
    } else {
        crate::VerificationResult::Failed
    };
    let new_status = if cmd.result {
        DefectStatus::Closed
    } else {
        DefectStatus::Reopened
    };
    DefectStatus::can_transition(from_status, new_status).map_err(|reason| {
        DefectError::InvalidTransition {
            from: from_status.as_str().to_string(),
            to: new_status.as_str().to_string(),
            reason,
        }
    })?;

    let verification_id = VerificationId::new();
    let now = chrono::Utc::now();
    let new_version = version + 1;

    // 插入验证记录
    sqlx::query(
        r#"INSERT INTO defect.verifications
             (id, defect_id, verifier_id, fix_version, method, result, evidence_id, created_at, deleted_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)"#,
    )
    .bind(verification_id.as_uuid())
    .bind(defect_id.as_uuid())
    .bind(actor.user_id)
    .bind(&cmd.fix_version)
    .bind(&cmd.verification_method)
    .bind(result.as_str())
    .bind(cmd.evidence_id)
    .bind(now)
    .bind(Option::<chrono::DateTime<chrono::Utc>>::None)
    .execute(&mut *connection)
    .await
    .map_err(|e| DefectError::Internal(e.to_string()))?;

    // 更新缺陷状态 + fix_version
    sqlx::query(
        r#"UPDATE defect.work_items
           SET status=$2, fix_version=$3, lifecycle_version=$4, updated_at=$5
           WHERE defect_id=$1 AND deleted_at IS NULL"#,
    )
    .bind(defect_id.as_uuid())
    .bind(new_status.as_str())
    .bind(&cmd.fix_version)
    .bind(new_version)
    .bind(now)
    .execute(&mut *connection)
    .await
    .map_err(|e| DefectError::Internal(e.to_string()))?;

    // audit + outbox
    let event_type = if cmd.result {
        "defect.verification_passed"
    } else {
        "defect.verification_failed"
    };
    let mut audit_payload = serde_json::json!({
        "fix_version": cmd.fix_version,
        "result": result.as_str(),
        "verification_id": verification_id.as_uuid(),
    });
    if let Some(reason) = &cmd.exemption_reason {
        if !reason.trim().is_empty() {
            audit_payload["exemption_reason"] = serde_json::json!(reason);
        }
    }
    insert_defect_audit(
        connection,
        actor,
        project_id,
        defect_id,
        event_type,
        audit_payload,
    )
    .await?;
    emit_defect_outbox(
        connection,
        "Defect",
        defect_id,
        "defect.verification_submitted",
        serde_json::json!({
            "defect_id": defect_id.as_uuid(),
            "verification_id": verification_id.as_uuid(),
            "result": result.as_str(),
        }),
    )
    .await?;

    // 原样回放必须同时固定本次缺陷快照和新建的验证事实。
    let defect = load_defect_row(connection, defect_id)
        .await?
        .ok_or_else(|| DefectError::NotFound(defect_id.as_uuid().to_string()))?;
    let verification = DefectVerification {
        id: verification_id,
        defect_id,
        verifier_id: actor.user_id,
        fix_version: cmd.fix_version.clone(),
        method: cmd.verification_method.clone(),
        result,
        evidence_id: cmd.evidence_id,
        created_at: now,
        deleted_at: None,
    };

    let receipt = (defect, verification);
    save_defect_idempotency(
        connection,
        actor,
        &cmd.idempotency_key,
        &request_hash,
        &receipt,
    )
    .await?;

    Ok(receipt)
}

// =========================================================================
// 查询（非事务锁，仅读取并按租户/Project 过滤）
// =========================================================================

type DefectListRow = (
    Uuid,
    String,
    String,
    String,
    String,
    Uuid,
    Option<Uuid>,
    Option<Uuid>,
    Option<Uuid>,
    Option<String>,
    Option<String>,
    i32,
    chrono::DateTime<chrono::Utc>,
);

fn defect_list_row_to_item(row: DefectListRow) -> Result<DefectListItem, DefectError> {
    let (
        id,
        title,
        status_str,
        severity_str,
        priority_str,
        reporter_id,
        assignee_id,
        lane_id,
        worktree_id,
        branch_name,
        fix_version,
        lifecycle_version,
        updated_at,
    ) = row;
    Ok(DefectListItem {
        id: crate::WorkItemId(id),
        title,
        status: DefectStatus::from_pg_str(status_str.as_str())
            .map_err(|_| DefectError::Internal(format!("未知缺陷状态: {status_str}")))?,
        severity: DefectSeverity::from_pg_str(severity_str.as_str())?,
        priority: crate::DefectPriority::from_pg_str(priority_str.as_str())?,
        reporter_id,
        assignee_id,
        lane_id,
        worktree_id: worktree_id.map(crate::WorkItemId),
        branch_name,
        fix_version,
        lifecycle_version: lifecycle_version as u32,
        updated_at,
    })
}

async fn get_defect_on_connection(
    connection: &mut PgConnection,
    defect_id: DefectId,
    actor: &ActorContext,
) -> Result<Defect, DefectError> {
    let defect = load_defect_row(connection, defect_id)
        .await?
        .ok_or_else(|| DefectError::NotFound(defect_id.as_uuid().to_string()))?;

    if defect.tenant_id != actor.tenant_id {
        return Err(DefectError::CrossTenantDenied(
            defect.tenant_id,
            actor.tenant_id,
        ));
    }
    crate::check_project_access(actor, defect.project_id)?;

    Ok(defect)
}

async fn list_defects_on_connection(
    connection: &mut PgConnection,
    project_id: Uuid,
    lane_id: Option<Uuid>,
    actor: &ActorContext,
) -> Result<Vec<DefectListItem>, DefectError> {
    let rows: Vec<DefectListRow> = sqlx::query_as(
        r#"SELECT defect_id, title, status, severity, priority, reporter_id, assignee_id,
                  lane_id, worktree_id, branch_name, fix_version, lifecycle_version, updated_at
           FROM defect.work_items
           WHERE project_id=$1 AND tenant_id=$2 AND deleted_at IS NULL
             AND ($3::UUID IS NULL OR lane_id=$3)
           ORDER BY updated_at DESC"#,
    )
    .bind(project_id)
    .bind(actor.tenant_id)
    .bind(lane_id)
    .fetch_all(&mut *connection)
    .await
    .map_err(|e| DefectError::Internal(e.to_string()))?;

    // 枚举解析**不静默降级**（per CON-DI-05）：未知值 → Err。
    rows.into_iter().map(defect_list_row_to_item).collect()
}

async fn list_defects_page_on_connection(
    connection: &mut PgConnection,
    project_id: Uuid,
    lane_id: Option<Uuid>,
    offset: usize,
    limit: usize,
    actor: &ActorContext,
) -> Result<(Vec<DefectListItem>, usize), DefectError> {
    let total_i64: i64 = sqlx::query_scalar(
        r#"SELECT COUNT(*)
           FROM defect.work_items
           WHERE project_id=$1 AND tenant_id=$2 AND deleted_at IS NULL
             AND ($3::UUID IS NULL OR lane_id=$3)"#,
    )
    .bind(project_id)
    .bind(actor.tenant_id)
    .bind(lane_id)
    .fetch_one(&mut *connection)
    .await
    .map_err(|e| DefectError::Internal(e.to_string()))?;

    let rows: Vec<DefectListRow> = sqlx::query_as(
        r#"SELECT defect_id, title, status, severity, priority, reporter_id, assignee_id,
                  lane_id, worktree_id, branch_name, fix_version, lifecycle_version, updated_at
           FROM defect.work_items
           WHERE project_id=$1 AND tenant_id=$2 AND deleted_at IS NULL
             AND ($3::UUID IS NULL OR lane_id=$3)
           ORDER BY updated_at DESC
           LIMIT $4 OFFSET $5"#,
    )
    .bind(project_id)
    .bind(actor.tenant_id)
    .bind(lane_id)
    .bind(i64::try_from(limit).unwrap_or(i64::MAX))
    .bind(i64::try_from(offset).unwrap_or(i64::MAX))
    .fetch_all(&mut *connection)
    .await
    .map_err(|e| DefectError::Internal(e.to_string()))?;

    let items = rows
        .into_iter()
        .map(defect_list_row_to_item)
        .collect::<Result<Vec<_>, _>>()?;
    let total = usize::try_from(total_i64.max(0)).unwrap_or(usize::MAX);
    Ok((items, total))
}

async fn list_verifications_on_connection(
    connection: &mut PgConnection,
    defect_id: DefectId,
    actor: &ActorContext,
) -> Result<Vec<DefectVerification>, DefectError> {
    // 先校验缺陷归属（与查询端口一致）
    get_defect_on_connection(connection, defect_id, actor).await?;

    let rows: Vec<(
        Uuid,
        Uuid,
        String,
        Option<String>,
        String,
        Option<Uuid>,
        chrono::DateTime<chrono::Utc>,
        Option<chrono::DateTime<chrono::Utc>>,
    )> = sqlx::query_as(
        r#"SELECT id, verifier_id, fix_version, method, result, evidence_id, created_at, deleted_at
               FROM defect.verifications
               WHERE defect_id=$1 AND deleted_at IS NULL
               ORDER BY created_at DESC"#,
    )
    .bind(defect_id.as_uuid())
    .fetch_all(&mut *connection)
    .await
    .map_err(|e| DefectError::Internal(e.to_string()))?;

    Ok(rows
        .into_iter()
        .map(
            |(
                id,
                verifier_id,
                fix_version,
                method,
                result_str,
                evidence_id,
                created_at,
                deleted_at,
            )| {
                DefectVerification {
                    id: VerificationId(id),
                    defect_id,
                    verifier_id,
                    fix_version,
                    method,
                    result: if result_str == "passed" {
                        crate::VerificationResult::Passed
                    } else {
                        crate::VerificationResult::Failed
                    },
                    evidence_id,
                    created_at,
                    deleted_at,
                }
            },
        )
        .collect())
}

// =========================================================================
// 辅助：幂等、审计、Outbox
// =========================================================================

async fn lock_idempotency_key(
    connection: &mut PgConnection,
    actor: &ActorContext,
    key: &Option<IdempotencyKey>,
) -> Result<(), DefectError> {
    let Some(key) = key else { return Ok(()) };
    let lock_key = format!("{}:{}:{}", actor.tenant_id, actor.user_id, key.0);
    sqlx::query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))")
        .bind(lock_key)
        .execute(&mut *connection)
        .await
        .map_err(|e| DefectError::Internal(e.to_string()))?;
    Ok(())
}

async fn lookup_idempotency<T>(
    connection: &mut PgConnection,
    actor: &ActorContext,
    key: &Option<IdempotencyKey>,
    request_hash: &[u8],
) -> Result<Option<T>, DefectError>
where
    T: DeserializeOwned,
{
    let Some(key) = key else { return Ok(None) };
    let row: Option<(Vec<u8>, serde_json::Value)> = sqlx::query_as(
        r#"SELECT request_hash, response_body FROM defect.command_idempotency
           WHERE tenant_id=$1 AND actor_id=$2 AND idempotency_key=$3 AND expires_at>now()"#,
    )
    .bind(actor.tenant_id)
    .bind(actor.user_id)
    .bind(&key.0)
    .fetch_optional(&mut *connection)
    .await
    .map_err(|e| DefectError::Internal(e.to_string()))?;

    match row {
        Some((stored_hash, response_body)) => {
            decode_idempotency_replay(&stored_hash, request_hash, response_body).map(Some)
        }
        None => Ok(None),
    }
}

async fn save_defect_idempotency<T>(
    connection: &mut PgConnection,
    actor: &ActorContext,
    key: &Option<IdempotencyKey>,
    request_hash: &[u8],
    response: &T,
) -> Result<(), DefectError>
where
    T: Serialize + ?Sized,
{
    let Some(key) = key else { return Ok(()) };
    let body = serde_json::to_value(response).map_err(|e| DefectError::Internal(e.to_string()))?;
    let result = sqlx::query(
        r#"INSERT INTO defect.command_idempotency AS stored
             (tenant_id, actor_id, idempotency_key, request_hash, response_body, expires_at)
           VALUES ($1,$2,$3,$4,$5,$6)
           ON CONFLICT (tenant_id, actor_id, idempotency_key) DO UPDATE
           SET request_hash=EXCLUDED.request_hash,
               response_body=EXCLUDED.response_body,
               expires_at=EXCLUDED.expires_at
           WHERE stored.expires_at <= now()"#,
    )
    .bind(actor.tenant_id)
    .bind(actor.user_id)
    .bind(&key.0)
    .bind(request_hash)
    .bind(body)
    .bind(chrono::Utc::now() + chrono::Duration::hours(24))
    .execute(&mut *connection)
    .await
    .map_err(|e| DefectError::Internal(e.to_string()))?;

    if result.rows_affected() != 1 {
        return Err(DefectError::IdempotencyKeyUsed(
            "request hash does not match".to_string(),
        ));
    }
    Ok(())
}

/// 按操作、目标资源与完整命令计算稳定摘要，幂等键本身不参与摘要。
fn request_digest_for_command<T: Serialize>(
    operation: &str,
    defect_id: Option<Uuid>,
    command: &T,
) -> Result<Vec<u8>, DefectError> {
    use sha2::{Digest, Sha256};
    let mut command = serde_json::to_value(command)
        .map_err(|e| DefectError::Internal(format!("幂等请求序列化失败：{e}")))?;
    let command_fields = command
        .as_object_mut()
        .ok_or_else(|| DefectError::Internal("幂等命令必须序列化为 JSON 对象".to_string()))?;
    command_fields.remove("idempotency_key");

    let canonical = serde_json::json!({
        "schema": "defect-command-v1",
        "operation": operation,
        "defect_id": defect_id,
        "command": command,
    });
    let bytes = serde_json::to_vec(&canonical)
        .map_err(|e| DefectError::Internal(format!("幂等请求摘要序列化失败：{e}")))?;
    Ok(Sha256::digest(bytes).to_vec())
}

fn decode_idempotency_replay<T: DeserializeOwned>(
    stored_hash: &[u8],
    request_hash: &[u8],
    response_body: serde_json::Value,
) -> Result<T, DefectError> {
    if stored_hash != request_hash {
        return Err(DefectError::IdempotencyKeyUsed(
            "request hash does not match".to_string(),
        ));
    }
    serde_json::from_value(response_body)
        .map_err(|e| DefectError::Internal(format!("幂等回执反序列化失败：{e}")))
}

async fn insert_defect_audit(
    connection: &mut PgConnection,
    actor: &ActorContext,
    project_id: Uuid,
    defect_id: DefectId,
    event_type: &str,
    payload: serde_json::Value,
) -> Result<(), DefectError> {
    sqlx::query(
        r#"INSERT INTO defect.audit_events
             (event_type, actor_user_id, tenant_id, project_id, target_id, payload, created_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7)"#,
    )
    .bind(event_type)
    .bind(actor.user_id)
    .bind(actor.tenant_id)
    .bind(project_id)
    .bind(defect_id.as_uuid().to_string())
    .bind(payload)
    .bind(chrono::Utc::now())
    .execute(&mut *connection)
    .await
    .map_err(|e| DefectError::Internal(e.to_string()))?;
    Ok(())
}

/// 写 Outbox 事件（**envelope 全列**，per G-12）。
///
/// 物理表 `defect.outbox` 必须能承载 `defect_outbox::contract::Envelope`
/// 的全部字段，否则消费者无法消费生产事件（这是 G-12 的根因）。
/// 本函数写入：stream_id / source_sequence / event_id / schema_version /
/// producer_id / consumer_id / tenant_id / actor_id / correlation_id /
/// event_digest / payload / occurred_at。
///
/// `source_sequence` 在同 stream 内单调递增（`COALESCE(MAX(...),0)+1`），
/// `(stream_id, source_sequence)` 唯一约束保证 owner 单调重放顺序
/// （per DD §4.2「Outbox 序列分配」）。
async fn emit_defect_outbox(
    connection: &mut PgConnection,
    aggregate_type: &str,
    defect_id: DefectId,
    event_type: &str,
    payload: serde_json::Value,
) -> Result<(), DefectError> {
    use sha2::{Digest, Sha256};

    let tenant_id: Uuid =
        sqlx::query_scalar("SELECT tenant_id FROM defect.work_items WHERE defect_id=$1")
            .bind(defect_id.as_uuid())
            .fetch_optional(&mut *connection)
            .await
            .map_err(|e| DefectError::Internal(e.to_string()))?
            .unwrap_or_else(Uuid::nil);

    let producer_id = "defect.owner";
    let consumer_id = "notification.owner";
    // aggregate_type 记录在 payload 里（物理表无该列，避免信息丢失）
    let payload = serde_json::json!({
        "aggregate_type": aggregate_type,
        "aggregate_id": defect_id.as_uuid().to_string(),
        "event": payload,
    });
    // 单一 (producer_id, consumer_id) 有序流：与 notification_inbox(sequence PK) 与
    // notification_inbox_cursor(consumer_id, producer_id) 对齐，事务锁串行分配递增序号。
    let mut stream_hasher = Sha256::new();
    stream_hasher.update(format!("{producer_id}:{consumer_id}").as_bytes());
    let stream_hash = stream_hasher.finalize();
    let mut stream_bytes = [0u8; 16];
    stream_bytes.copy_from_slice(&stream_hash[..16]);
    stream_bytes[6] = (stream_bytes[6] & 0x0f) | 0x50;
    stream_bytes[8] = (stream_bytes[8] & 0x3f) | 0x80;
    let stream_id = Uuid::from_bytes(stream_bytes);
    let event_id = uuid::Uuid::new_v4();
    let correlation_id = uuid::Uuid::new_v4();

    sqlx::query("SELECT pg_advisory_xact_lock(hashtext($1))")
        .bind("defect.outbox.notification.owner")
        .execute(&mut *connection)
        .await
        .map_err(|e| DefectError::Internal(e.to_string()))?;

    // 同 stream 内分配单调序列
    let next_seq: i64 = sqlx::query_scalar(
        r#"SELECT COALESCE(MAX(source_sequence), 0) + 1
           FROM defect.outbox WHERE stream_id = $1"#,
    )
    .bind(stream_id)
    .fetch_one(&mut *connection)
    .await
    .map_err(|e| DefectError::Internal(e.to_string()))?;

    // event_digest = SHA-256(payload)（与 contract::event_digest 同一算法）
    let payload_bytes =
        serde_json::to_vec(&payload).map_err(|e| DefectError::Internal(e.to_string()))?;
    let mut hasher = Sha256::new();
    hasher.update(&payload_bytes);
    let digest: Vec<u8> = hasher.finalize().to_vec();

    sqlx::query(
        r#"INSERT INTO defect.outbox
             (stream_id, source_sequence, event_id, event_type, schema_version,
              producer_id, consumer_id, tenant_id, actor_id, correlation_id,
              event_digest, payload, occurred_at, status, created_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'pending',$13)"#,
    )
    .bind(stream_id)
    .bind(next_seq)
    .bind(event_id)
    .bind(event_type)
    .bind(1i32) // SCHEMA_VERSION
    .bind(producer_id)
    .bind(consumer_id)
    .bind(tenant_id)
    .bind(Option::<Uuid>::None) // actor_id
    .bind(correlation_id)
    .bind(digest)
    .bind(&payload)
    .bind(chrono::Utc::now())
    .execute(&mut *connection)
    .await
    .map_err(|e| DefectError::Internal(e.to_string()))?;
    Ok(())
}

// =========================================================================
// 构造帮助（从 DB 行构建 Defect / DefectListItem）
// =========================================================================

/// 从 DB 读取**完整**缺陷行（权威事实）。
///
/// 幂等回执与流转结果都必须是完整事实，不能用 stub（空标题/空现象/nil reporter）
/// ——那是 G-11 / N-03 的根因。
///
/// 用 `sqlx::Row::get` 而非 tuple：sqlx 的 tuple `FromRow` 上限是 16 元组，
/// 缺陷字段数超过该上限。
async fn load_defect_row(
    connection: &mut PgConnection,
    defect_id: DefectId,
) -> Result<Option<Defect>, DefectError> {
    use sqlx::Row;

    let row = sqlx::query(
        r#"SELECT defect_id, tenant_id, project_id, lane_id, worktree_id, branch_id, branch_name,
                  title, phenomenon, expected_result, actual_result, reproduction_steps,
                  impact_scope, discovery_stage, severity, priority, status, reporter_id,
                  assignee_id, fixer_id, environment, labels, discovery_version, fix_version,
                  lifecycle_version, created_at, updated_at
           FROM defect.work_items
           WHERE defect_id=$1 AND deleted_at IS NULL"#,
    )
    .bind(defect_id.as_uuid())
    .fetch_optional(&mut *connection)
    .await
    .map_err(|e| DefectError::Internal(e.to_string()))?;

    let Some(row) = row else { return Ok(None) };

    let severity_str: String = row.get("severity");
    let priority_str: String = row.get("priority");
    let status_str: String = row.get("status");
    let labels: Vec<String> = row.get("labels");

    Ok(Some(Defect {
        id: crate::WorkItemId(row.get::<Uuid, _>("defect_id")),
        tenant_id: row.get::<Uuid, _>("tenant_id"),
        project_id: row.get::<Uuid, _>("project_id"),
        lane_id: row.get::<Option<Uuid>, _>("lane_id"),
        worktree_id: row
            .get::<Option<Uuid>, _>("worktree_id")
            .map(crate::WorkItemId),
        branch_id: row.get::<Option<Uuid>, _>("branch_id"),
        branch_name: row.get::<Option<String>, _>("branch_name"),
        title: row.get::<String, _>("title"),
        phenomenon: row.get::<String, _>("phenomenon"),
        expected_result: row.get::<Option<String>, _>("expected_result"),
        actual_result: row.get::<Option<String>, _>("actual_result"),
        reproduction_steps: row.get::<Option<String>, _>("reproduction_steps"),
        impact_scope: row.get::<Option<String>, _>("impact_scope"),
        discovery_stage: row
            .get::<Option<String>, _>("discovery_stage")
            .as_deref()
            .map(crate::DiscoveryStage::from_pg_str)
            .transpose()?,
        severity: DefectSeverity::from_pg_str(severity_str.as_str())
            .map_err(|_| DefectError::Internal(format!("未知严重度: {severity_str}")))?,
        priority: crate::DefectPriority::from_pg_str(priority_str.as_str())
            .map_err(|_| DefectError::Internal(format!("未知优先级: {priority_str}")))?,
        status: DefectStatus::from_pg_str(status_str.as_str())
            .map_err(|_| DefectError::Internal(format!("未知缺陷状态: {status_str}")))?,
        reporter_id: row.get::<Uuid, _>("reporter_id"),
        assignee_id: row.get::<Option<Uuid>, _>("assignee_id"),
        fixer_id: row.get::<Option<Uuid>, _>("fixer_id"),
        environment: row.get::<Option<String>, _>("environment"),
        labels,
        discovery_version: row.get::<Option<String>, _>("discovery_version"),
        fix_version: row.get::<Option<String>, _>("fix_version"),
        lifecycle_version: row.get::<i32, _>("lifecycle_version") as u32,
        created_at: row.get::<chrono::DateTime<chrono::Utc>, _>("created_at"),
        updated_at: row.get::<chrono::DateTime<chrono::Utc>, _>("updated_at"),
        deleted_at: None,
    }))
}

fn build_defect_from_row(
    defect_id: DefectId,
    cmd: &CreateDefectCommand,
    now: chrono::DateTime<chrono::Utc>,
) -> Defect {
    Defect {
        id: defect_id,
        tenant_id: cmd.tenant_id,
        project_id: cmd.project_id,
        lane_id: cmd.lane_id,
        worktree_id: cmd.worktree_id,
        branch_id: cmd.branch_id,
        branch_name: cmd.branch_name.clone(),
        title: cmd.title.clone(),
        phenomenon: cmd.phenomenon.clone(),
        expected_result: cmd.expected_result.clone(),
        actual_result: cmd.actual_result.clone(),
        reproduction_steps: cmd.reproduction_steps.clone(),
        impact_scope: cmd.impact_scope.clone(),
        discovery_stage: cmd.discovery_stage.as_deref().and_then(|s| match s {
            "requirements" => Some(crate::DiscoveryStage::Requirements),
            "design" => Some(crate::DiscoveryStage::Design),
            "implementation" => Some(crate::DiscoveryStage::Implementation),
            "unit_test" => Some(crate::DiscoveryStage::UnitTest),
            "integration_test" => Some(crate::DiscoveryStage::IntegrationTest),
            "system_test" => Some(crate::DiscoveryStage::SystemTest),
            "release_post" => Some(crate::DiscoveryStage::ReleasePost),
            _ => Some(crate::DiscoveryStage::Unknown),
        }),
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
                "P0" => crate::DefectPriority::P0,
                "P1" => crate::DefectPriority::P1,
                "P2" => crate::DefectPriority::P2,
                "P3" => crate::DefectPriority::P3,
                _ => crate::DefectPriority::Unscheduled,
            })
            .unwrap_or(crate::DefectPriority::Unscheduled),
        status: DefectStatus::Triage,
        reporter_id: cmd.reporter_id,
        assignee_id: None,
        // 新建时无修复者；进入修复态的流转会写入（per G-20）。
        fixer_id: None,
        environment: cmd.environment.clone(),
        labels: cmd.labels.clone(),
        discovery_version: cmd.discovery_version.clone(),
        fix_version: None,
        lifecycle_version: 1,
        created_at: now,
        updated_at: now,
        deleted_at: None,
    }
}

// =========================================================================
// 类型转换辅助（字符串 → 枚举）
// =========================================================================

impl DefectStatus {
    /// 从数据库字符串解析缺陷状态（未知值 → Internal 错误，不静默降级）
    pub(crate) fn from_pg_str(s: &str) -> Result<Self, DefectError> {
        match s {
            "triage" => Ok(Self::Triage),
            "confirmed" => Ok(Self::Confirmed),
            "in_progress" => Ok(Self::InProgress),
            "pending_verify" => Ok(Self::PendingVerify),
            "closed" => Ok(Self::Closed),
            "pending_info" => Ok(Self::PendingInfo),
            "duplicate" => Ok(Self::Duplicate),
            "no_action" => Ok(Self::NoAction),
            "reopened" => Ok(Self::Reopened),
            _ => Err(DefectError::Internal(format!("未知缺陷状态: {s}"))),
        }
    }
}

impl DefectSeverity {
    /// 从数据库字符串解析严重度（**未知值报错，不静默降级**）。
    ///
    /// `"unknown"` 是合法取值（SRS §2.1「信息不足以判断；保留该状态」），
    /// 但其他非法值必须报错 —— 否则迁移 CHECK 已拒绝写入，读侧却报
    /// "unknown"，属证据不诚实（per CON-DI-05 / DD §4.2 枚举 CHECK 说明）。
    pub(crate) fn from_pg_str(s: &str) -> Result<Self, DefectError> {
        match s {
            "S1" => Ok(Self::S1),
            "S2" => Ok(Self::S2),
            "S3" => Ok(Self::S3),
            "S4" => Ok(Self::S4),
            "unknown" => Ok(Self::Unknown),
            _ => Err(DefectError::Internal(format!("未知严重度: {s}"))),
        }
    }
}

impl crate::DefectPriority {
    /// 从数据库字符串解析优先级（**未知值报错，不静默降级**）。
    ///
    /// `"unscheduled"` 是合法取值；其他非法值必须报错（per CON-DI-05）。
    pub(crate) fn from_pg_str(s: &str) -> Result<Self, DefectError> {
        match s {
            "P0" => Ok(Self::P0),
            "P1" => Ok(Self::P1),
            "P2" => Ok(Self::P2),
            "P3" => Ok(Self::P3),
            "unscheduled" => Ok(Self::Unscheduled),
            _ => Err(DefectError::Internal(format!("未知优先级: {s}"))),
        }
    }
}

impl crate::DiscoveryStage {
    /// 从数据库字符串解析发现阶段（**未知值报错，不静默降级**）。
    ///
    /// `"unknown"` 是合法取值（SRS §2.1 保留未知）；其他非法值必须报错
    /// （per CON-DI-05）。
    pub(crate) fn from_pg_str(s: &str) -> Result<Self, DefectError> {
        match s {
            "requirements" => Ok(Self::Requirements),
            "design" => Ok(Self::Design),
            "implementation" => Ok(Self::Implementation),
            "unit_test" => Ok(Self::UnitTest),
            "integration_test" => Ok(Self::IntegrationTest),
            "system_test" => Ok(Self::SystemTest),
            "release_post" => Ok(Self::ReleasePost),
            "unknown" => Ok(Self::Unknown),
            _ => Err(DefectError::Internal(format!("未知发现阶段: {s}"))),
        }
    }
}

#[cfg(test)]
mod tests {
    //! 单元测试（per DD §6.3 UT 阶梯）
    //!
    //! - UT-DI-03: 枚举 ↔ PG 字符串双向映射（`from_pg_str`）——
    //!   关闭 G-26 的"映射测试缺失"部分。
    //!   关键性质：**未知值不静默降级**（返回 Err），否则 PG 写入被 CHECK
    //!   拒绝而读侧误报 unknown。

    use super::*;

    #[test]
    fn ut_ca_02_missing_expected_version_conflicts() {
        let error = require_expected_lifecycle_version(None).unwrap_err();
        assert!(matches!(error, DefectError::Conflict(_)));
        assert!(error.to_string().contains("expected_version"));
        assert!(error.to_string().contains("刷新"));
    }

    #[test]
    fn ut_ca_02_stale_expected_version_conflicts() {
        let error = validate_expected_lifecycle_version(4, 5).unwrap_err();
        assert!(matches!(error, DefectError::Conflict(_)));
        assert!(error.to_string().contains("期望版本 4"));
        assert!(error.to_string().contains("当前版本 5"));
    }

    #[test]
    fn ut_ca_02_current_expected_version_matches() {
        assert!(validate_expected_lifecycle_version(5, 5).is_ok());
    }

    #[test]
    fn ut_ca_02_out_of_range_expected_version_conflicts() {
        let error = validate_expected_lifecycle_version(u32::MAX, 5).unwrap_err();
        assert!(matches!(error, DefectError::Conflict(_)));
        assert!(error.to_string().contains("超出可用范围"));
    }

    #[test]
    fn ut_di_03_status_roundtrip_all_nine_values() {
        // 迁移 CHECK 约束里的 9 个状态取值必须与代码枚举逐值一致
        for (s, expected) in [
            ("triage", DefectStatus::Triage),
            ("confirmed", DefectStatus::Confirmed),
            ("in_progress", DefectStatus::InProgress),
            ("pending_verify", DefectStatus::PendingVerify),
            ("closed", DefectStatus::Closed),
            ("pending_info", DefectStatus::PendingInfo),
            ("duplicate", DefectStatus::Duplicate),
            ("no_action", DefectStatus::NoAction),
            ("reopened", DefectStatus::Reopened),
        ] {
            assert_eq!(s, expected.as_str(), "as_str 与迁移 CHECK 列表不一致");
            let parsed = DefectStatus::from_pg_str(s)
                .unwrap_or_else(|e| panic!("合法状态 {s} 解析失败: {e}"));
            assert_eq!(parsed, expected);
        }
    }

    #[test]
    fn ut_di_03_unknown_status_is_error_not_silent_downgrade() {
        for bad in ["", "Triage", "unknown_status", "closed ", "archived"] {
            let res = DefectStatus::from_pg_str(bad);
            assert!(
                res.is_err(),
                "未知状态 {bad:?} 必须报错而非静默降级（per §2.1.1）"
            );
        }
    }

    #[test]
    fn ut_di_03_severity_roundtrip_all_five_values() {
        for (s, expected) in [
            ("S1", DefectSeverity::S1),
            ("S2", DefectSeverity::S2),
            ("S3", DefectSeverity::S3),
            ("S4", DefectSeverity::S4),
            ("unknown", DefectSeverity::Unknown),
        ] {
            assert_eq!(s, expected.as_str());
            assert_eq!(DefectSeverity::from_pg_str(s).unwrap(), expected);
        }
        assert!(DefectSeverity::from_pg_str("S5").is_err());
        assert!(DefectSeverity::from_pg_str("s1").is_err());
    }

    #[test]
    fn ut_di_03_priority_roundtrip_all_five_values() {
        for (s, expected) in [
            ("P0", crate::DefectPriority::P0),
            ("P1", crate::DefectPriority::P1),
            ("P2", crate::DefectPriority::P2),
            ("P3", crate::DefectPriority::P3),
            ("unscheduled", crate::DefectPriority::Unscheduled),
        ] {
            assert_eq!(s, expected.as_str());
            assert_eq!(crate::DefectPriority::from_pg_str(s).unwrap(), expected);
        }
        assert!(crate::DefectPriority::from_pg_str("P4").is_err());
    }

    #[test]
    fn ut_di_03_discovery_stage_roundtrip() {
        for (s, expected) in [
            ("requirements", crate::DiscoveryStage::Requirements),
            ("design", crate::DiscoveryStage::Design),
            ("implementation", crate::DiscoveryStage::Implementation),
            ("unit_test", crate::DiscoveryStage::UnitTest),
            ("integration_test", crate::DiscoveryStage::IntegrationTest),
            ("system_test", crate::DiscoveryStage::SystemTest),
            ("release_post", crate::DiscoveryStage::ReleasePost),
            ("unknown", crate::DiscoveryStage::Unknown),
        ] {
            assert_eq!(s, expected.as_str());
            assert_eq!(crate::DiscoveryStage::from_pg_str(s).unwrap(), expected);
        }
        assert!(crate::DiscoveryStage::from_pg_str("nope").is_err());
    }

    #[test]
    fn ut_ca_03_command_digest_binds_operation_target_and_request() {
        fn create_command(key: &str, title: &str) -> CreateDefectCommand {
            CreateDefectCommand {
                idempotency_key: Some(IdempotencyKey(key.to_string())),
                tenant_id: Uuid::from_u128(1),
                project_id: Uuid::from_u128(2),
                lane_id: Some(Uuid::from_u128(3)),
                worktree_id: Some(crate::WorkItemId(Uuid::from_u128(4))),
                branch_id: Some(Uuid::from_u128(5)),
                branch_name: Some("feature/test".to_string()),
                title: title.to_string(),
                phenomenon: "observed".to_string(),
                expected_result: Some("expected".to_string()),
                actual_result: Some("actual".to_string()),
                reproduction_steps: Some("step 1".to_string()),
                impact_scope: Some("project".to_string()),
                discovery_stage: Some("implementation".to_string()),
                severity: Some("S2".to_string()),
                priority: Some("P1".to_string()),
                reporter_id: Uuid::from_u128(6),
                environment: Some("test".to_string()),
                labels: vec!["backend".to_string()],
                discovery_version: Some("1.0".to_string()),
            }
        }

        let original = create_command("key-one", "title");
        let retry = create_command("key-two", "title");
        let changed = create_command("key-one", "changed title");
        let original_hash = request_digest_for_command("create_defect", None, &original).unwrap();
        let retry_hash = request_digest_for_command("create_defect", None, &retry).unwrap();
        let changed_hash = request_digest_for_command("create_defect", None, &changed).unwrap();
        let other_operation_hash =
            request_digest_for_command("other_operation", None, &original).unwrap();

        assert_eq!(original_hash, retry_hash, "幂等键本身不参与请求摘要");
        assert_ne!(original_hash, changed_hash, "不同命令字段必须产生不同摘要");
        assert_ne!(original_hash, other_operation_hash, "摘要必须绑定操作类型");
        assert_eq!(original_hash.len(), 32, "SHA-256 摘要长度应为 32 字节");

        let transition = TransitionDefectCommand {
            idempotency_key: Some(IdempotencyKey("key".to_string())),
            target_status: DefectStatus::InProgress,
            expected_version: Some(1),
            fix_version: Some("1.0".to_string()),
            fixer_id: None,
        };
        let target_one =
            request_digest_for_command("transition_status", Some(Uuid::from_u128(10)), &transition)
                .unwrap();
        let target_two =
            request_digest_for_command("transition_status", Some(Uuid::from_u128(11)), &transition)
                .unwrap();
        assert_ne!(target_one, target_two, "摘要必须绑定目标缺陷 ID");
    }

    #[test]
    fn ut_ca_03_replay_rejects_changed_request() {
        let stored_hash = [7; 32];
        let response = serde_json::json!({"receipt": "original"});
        let replayed: serde_json::Value =
            decode_idempotency_replay(&stored_hash, &stored_hash, response.clone()).unwrap();
        assert_eq!(replayed, response);

        let changed_hash = [8; 32];
        let error = decode_idempotency_replay::<serde_json::Value>(
            &stored_hash,
            &changed_hash,
            serde_json::json!({"receipt": "must not replay"}),
        )
        .unwrap_err();
        assert!(matches!(error, DefectError::IdempotencyKeyUsed(_)));
    }

    #[test]
    fn ut_ca_03_verification_receipt_roundtrips_exactly() {
        let defect = Defect::new(
            crate::WorkItemId(Uuid::from_u128(20)),
            Uuid::from_u128(21),
            Uuid::from_u128(22),
            Uuid::from_u128(23),
            "title".to_string(),
            "phenomenon".to_string(),
        );
        let verification = DefectVerification::new(
            VerificationId::new(),
            defect.id,
            Uuid::from_u128(24),
            "1.0".to_string(),
            Some("independent check".to_string()),
            crate::VerificationResult::Passed,
            Some(Uuid::from_u128(25)),
        );
        let receipt = (defect, verification);
        let body = serde_json::to_value(&receipt).unwrap();
        let hash = [9; 32];
        let replayed: (Defect, DefectVerification) =
            decode_idempotency_replay(&hash, &hash, body.clone()).unwrap();

        assert_eq!(serde_json::to_value(replayed).unwrap(), body);
    }
}
