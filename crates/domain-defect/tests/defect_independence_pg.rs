//! Real PostgreSQL acceptance for defect verification independence (FR-DI-018 + D-DI-02).
//!
//! Run with a disposable database:
//!   STAR_DEFECT_TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5555/star_defect_indep_test \
//!   cargo test -p domain-defect --test defect_independence_pg -- --ignored --test-threads=1
//!
//! This file exists because the in-memory tests cannot prove owner-transaction
//! behavior (FOR UPDATE row locking, same-statement fixer write, audit payload).
/*
@cypher schema=1 source_sha256=3f4bad43e95004b16fae1f855175f6a3360bdad72beb3f7539e5b845d447490a
MERGE (self:File {path:"crates/domain-defect/tests/defect_independence_pg.rs"})
MERGE (test:Symbol {id:"crates/domain-defect/tests/defect_independence_pg.rs::independence_is_enforced_against_real_postgres",kind:"test"})
MERGE (self)-[:DEFINES]->(test)
MERGE (test)-[:TESTS]->(svc:Type {id:"crates/domain-defect/src/pg_service.rs::PgDefectService",kind:"struct"})
MERGE (test)-[:CALLS]->(indep:Symbol {id:"crates/domain-defect/src/lib.rs::check_defect_verify_capability"})
MERGE (test)-[:WRITES]->(w:Table {id:"defect.work_items"})
MERGE (test)-[:WRITES]->(v:Table {id:"defect.verifications"})
MERGE (test)-[:READS]->(a:Table {id:"defect.audit_events"})
@endcypher
*/

use domain_defect::{
    CreateDefectCommand, DefectCommandPort, DefectError, DefectStatus, PgDefectService,
    SubmitVerificationCommand, TransitionDefectCommand,
};
use sqlx::postgres::PgPoolOptions;
use sqlx::PgPool;
use star_context::ActorContext;
use uuid::Uuid;

fn actor(tenant: Uuid, user: Uuid, project: Uuid, role: &str) -> ActorContext {
    ActorContext::new(user, tenant)
        .with_role(role)
        .with_project(project)
}

fn create_cmd(tenant: Uuid, project: Uuid, reporter: Uuid) -> CreateDefectCommand {
    CreateDefectCommand {
        idempotency_key: None,
        tenant_id: tenant,
        project_id: project,
        lane_id: None,
        worktree_id: None,
        branch_id: None,
        branch_name: None,
        title: "login crash".to_string(),
        phenomenon: "click submit raises 500".to_string(),
        expected_result: Some("success".to_string()),
        actual_result: Some("500".to_string()),
        reproduction_steps: Some("open; click".to_string()),
        impact_scope: Some("auth".to_string()),
        discovery_stage: Some("implementation".to_string()),
        severity: Some("S2".to_string()),
        priority: Some("P2".to_string()),
        reporter_id: reporter,
        environment: Some("staging".to_string()),
        labels: vec!["bug".to_string()],
        discovery_version: Some("v1".to_string()),
    }
}

fn move_cmd(
    target: DefectStatus,
    fix_version: &str,
    fixer: Option<Uuid>,
) -> TransitionDefectCommand {
    TransitionDefectCommand {
        idempotency_key: None,
        target_status: target,
        expected_version: None,
        fix_version: Some(fix_version.to_string()),
        fixer_id: fixer,
    }
}

fn verify_cmd(fix_version: &str, reason: Option<&str>) -> SubmitVerificationCommand {
    SubmitVerificationCommand {
        idempotency_key: None,
        fix_version: fix_version.to_string(),
        verification_method: Some("manual replay".to_string()),
        result: true,
        evidence_id: None,
        exemption_reason: reason.map(|r| r.to_string()),
    }
}

async fn pool() -> Option<PgPool> {
    let url = std::env::var("STAR_DEFECT_TEST_DATABASE_URL").ok()?;
    let pool = PgPoolOptions::new()
        .max_connections(4)
        .connect(&url)
        .await
        .expect("connect to disposable PostgreSQL");
    sqlx::raw_sql(domain_defect::pg_schema::CREATE_ALL_TABLES)
        .execute(&pool)
        .await
        .expect("create defect schema");
    sqlx::raw_sql(
        "TRUNCATE defect.work_items, defect.verifications, defect.audit_events,
                  defect.outbox, defect.command_idempotency, defect.status_events
         RESTART IDENTITY CASCADE",
    )
    .execute(&pool)
    .await
    .ok();
    Some(pool)
}

async fn row(pool: &PgPool, id: Uuid) -> (String, Option<Uuid>, i32) {
    sqlx::query_as::<_, (String, Option<Uuid>, i32)>(
        "SELECT status, fixer_id, lifecycle_version FROM defect.work_items WHERE defect_id=$1",
    )
    .bind(id)
    .fetch_one(pool)
    .await
    .expect("defect row")
}

#[tokio::test]
#[ignore = "requires STAR_DEFECT_TEST_DATABASE_URL (disposable PostgreSQL)"]
async fn fixer_cannot_self_verify_but_peer_can() {
    let Some(pool) = pool().await else { return };
    let svc = PgDefectService::new(pool.clone());
    let tenant = Uuid::new_v4();
    let project = Uuid::new_v4();
    let reporter = Uuid::new_v4();
    let fixer = actor(tenant, Uuid::new_v4(), project, "developer");
    let verifier = actor(tenant, Uuid::new_v4(), project, "developer");
    let version = "v1.0.1-fix";

    let d = svc
        .create_defect(create_cmd(tenant, project, reporter), &fixer)
        .await
        .unwrap();
    let _ = svc
        .transition_status(
            d.id,
            move_cmd(DefectStatus::Confirmed, version, None),
            &fixer,
        )
        .await
        .unwrap();
    let _ = svc
        .transition_status(
            d.id,
            move_cmd(DefectStatus::InProgress, version, None),
            &fixer,
        )
        .await
        .unwrap();
    let _ = svc
        .transition_status(
            d.id,
            move_cmd(DefectStatus::PendingVerify, version, None),
            &fixer,
        )
        .await
        .unwrap();

    let (status, fixer_id, _) = row(&pool, d.id.as_uuid()).await;
    assert_eq!(status, "pending_verify");
    assert_eq!(fixer_id, Some(fixer.user_id));

    let err = svc
        .submit_verification(d.id, verify_cmd(version, None), &fixer)
        .await
        .expect_err("fixer must not verify own fix");
    assert!(matches!(err, DefectError::PermissionDenied(_)));

    let (_closed, v) = svc
        .submit_verification(d.id, verify_cmd(version, None), &verifier)
        .await
        .expect("independent peer verifies");
    assert_eq!(v.verifier_id, verifier.user_id);

    let (status, _, _) = row(&pool, d.id.as_uuid()).await;
    assert_eq!(status, "closed");
}

#[tokio::test]
#[ignore = "requires STAR_DEFECT_TEST_DATABASE_URL (disposable PostgreSQL)"]
async fn admin_exemption_requires_reason_and_is_audited() {
    let Some(pool) = pool().await else { return };
    let svc = PgDefectService::new(pool.clone());
    let tenant = Uuid::new_v4();
    let project = Uuid::new_v4();
    let admin = actor(tenant, Uuid::new_v4(), project, "tenant_admin");
    let version = "v2.0.0-fix";

    let d = svc
        .create_defect(create_cmd(tenant, project, Uuid::new_v4()), &admin)
        .await
        .unwrap();
    for target in [
        DefectStatus::Confirmed,
        DefectStatus::InProgress,
        DefectStatus::PendingVerify,
    ] {
        let _ = svc
            .transition_status(d.id, move_cmd(target, version, None), &admin)
            .await
            .unwrap();
    }

    let err = svc
        .submit_verification(d.id, verify_cmd(version, None), &admin)
        .await
        .expect_err("admin needs a reason");
    assert!(matches!(err, DefectError::PermissionDenied(_)));

    let err = svc
        .submit_verification(d.id, verify_cmd(version, Some("   ")), &admin)
        .await
        .expect_err("blank reason rejected");
    assert!(matches!(err, DefectError::PermissionDenied(_)));

    let (_c, v) = svc
        .submit_verification(d.id, verify_cmd(version, Some("on-call rotation")), &admin)
        .await
        .expect("admin with reason may verify");
    assert_eq!(v.verifier_id, admin.user_id);

    let reason: Option<String> = sqlx::query_scalar(
        "SELECT payload->>'exemption_reason' FROM defect.audit_events
         WHERE target_id=$1 AND event_type='defect.verification_passed'
         ORDER BY created_at DESC LIMIT 1",
    )
    .bind(d.id.as_uuid().to_string())
    .fetch_one(&pool)
    .await
    .expect("audit row");
    assert_eq!(reason.as_deref(), Some("on-call rotation"));
}

#[tokio::test]
#[ignore = "requires STAR_DEFECT_TEST_DATABASE_URL (disposable PostgreSQL)"]
async fn unknown_fixer_blocks_non_admin() {
    let Some(pool) = pool().await else { return };
    let svc = PgDefectService::new(pool.clone());
    let tenant = Uuid::new_v4();
    let project = Uuid::new_v4();
    let dev = actor(tenant, Uuid::new_v4(), project, "developer");
    let verifier = actor(tenant, Uuid::new_v4(), project, "developer");
    let admin = actor(tenant, Uuid::new_v4(), project, "tenant_admin");
    let version = "v3.0.0-fix";

    let d = svc
        .create_defect(create_cmd(tenant, project, Uuid::new_v4()), &dev)
        .await
        .unwrap();
    for target in [
        DefectStatus::Confirmed,
        DefectStatus::InProgress,
        DefectStatus::PendingVerify,
    ] {
        let _ = svc
            .transition_status(d.id, move_cmd(target, version, None), &dev)
            .await
            .unwrap();
    }
    sqlx::query("UPDATE defect.work_items SET fixer_id=NULL WHERE defect_id=$1")
        .bind(d.id.as_uuid())
        .execute(&pool)
        .await
        .unwrap();
    let (_, fixer_id, _) = row(&pool, d.id.as_uuid()).await;
    assert!(fixer_id.is_none());

    let err = svc
        .submit_verification(d.id, verify_cmd(version, None), &verifier)
        .await
        .expect_err("unknown fixer fails closed");
    assert!(matches!(err, DefectError::PermissionDenied(_)));

    let (_c, v) = svc
        .submit_verification(d.id, verify_cmd(version, Some("legacy row audit")), &admin)
        .await
        .expect("admin records the exception");
    assert_eq!(v.verifier_id, admin.user_id);
}

#[tokio::test]
#[ignore = "requires STAR_DEFECT_TEST_DATABASE_URL (disposable PostgreSQL)"]
async fn concurrent_verification_closes_once() {
    let Some(pool) = pool().await else { return };
    let svc = PgDefectService::new(pool.clone());
    let tenant = Uuid::new_v4();
    let project = Uuid::new_v4();
    let fixer = actor(tenant, Uuid::new_v4(), project, "developer");
    let v1 = actor(tenant, Uuid::new_v4(), project, "developer");
    let v2 = actor(tenant, Uuid::new_v4(), project, "developer");
    let version = "v4.0.0-fix";

    let d = svc
        .create_defect(create_cmd(tenant, project, Uuid::new_v4()), &fixer)
        .await
        .unwrap();
    for target in [
        DefectStatus::Confirmed,
        DefectStatus::InProgress,
        DefectStatus::PendingVerify,
    ] {
        let _ = svc
            .transition_status(d.id, move_cmd(target, version, None), &fixer)
            .await
            .unwrap();
    }
    let (_, _, before) = row(&pool, d.id.as_uuid()).await;

    let (r1, r2) = tokio::join!(
        svc.submit_verification(d.id, verify_cmd(version, None), &v1),
        svc.submit_verification(d.id, verify_cmd(version, None), &v2)
    );
    let ok = [r1.is_ok(), r2.is_ok()].into_iter().filter(|v| *v).count();
    assert_eq!(ok, 1, "exactly one verifier closes the defect");

    let (status, _, after) = row(&pool, d.id.as_uuid()).await;
    assert_eq!(status, "closed");
    assert_eq!(after, before + 1, "close increments lifecycle_version once");

    let count: i64 =
        sqlx::query_scalar("SELECT count(*) FROM defect.verifications WHERE defect_id=$1")
            .bind(d.id.as_uuid())
            .fetch_one(&pool)
            .await
            .unwrap();
    assert_eq!(count, 1);
}
