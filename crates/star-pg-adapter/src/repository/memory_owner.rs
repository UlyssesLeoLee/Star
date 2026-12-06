/*
@cypher schema=1 source_sha256=b8a8d1d34a860643b159810f197fbab2e3b6d1c7f953553d4daacfb658a4bf93
MERGE (self:File {path:"crates/star-pg-adapter/src/repository/memory_owner.rs"})
MERGE (storageError:Type {id:"crates/star-pg-adapter/src/repository/memory_owner.rs::MemoryOwnerStorageError",kind:"enum"})
MERGE (repository:Type {id:"crates/star-pg-adapter/src/repository/memory_owner.rs::PgMemoryOwnerRepository",kind:"struct"})
MERGE (authorization:Type {id:"crates/star-pg-adapter/src/repository/memory_owner.rs::VerifiedUserGlobalAuthorization",kind:"struct"})
MERGE (confirmation:Type {id:"crates/star-pg-adapter/src/repository/memory_owner.rs::VerifiedHumanPreferenceConfirmation",kind:"struct"})
MERGE (newRepository:Symbol {id:"crates/star-pg-adapter/src/repository/memory_owner.rs::PgMemoryOwnerRepository.new",kind:"method"})
MERGE (append:Symbol {id:"crates/star-pg-adapter/src/repository/memory_owner.rs::PgMemoryOwnerRepository.append_confirmed_preference",kind:"method"})
MERGE (validate:Symbol {id:"crates/star-pg-adapter/src/repository/memory_owner.rs::VerifiedUserGlobalAuthorization.validates_confirmation",kind:"method"})
MERGE (validateBeforeCommit:Symbol {id:"crates/star-pg-adapter/src/repository/memory_owner.rs::validate_candidate_before_commit",kind:"function"})
MERGE (findReplay:Symbol {id:"crates/star-pg-adapter/src/repository/memory_owner.rs::find_replay",kind:"function"})
MERGE (findRejectedReplay:Symbol {id:"crates/star-pg-adapter/src/repository/memory_owner.rs::find_candidate_reuse_replay",kind:"function"})
MERGE (recordCandidateReuse:Symbol {id:"crates/star-pg-adapter/src/repository/memory_owner.rs::record_candidate_reuse",kind:"function"})
MERGE (digestColumn:Symbol {id:"crates/star-pg-adapter/src/repository/memory_owner.rs::digest_column",kind:"function"})
MERGE (setScope:Symbol {id:"crates/star-pg-adapter/src/repository/memory_owner.rs::set_memory_owner_scope",kind:"function"})
MERGE (tests:Symbol {id:"crates/star-pg-adapter/src/repository/memory_owner.rs::tests",kind:"module"})
MERGE (testCase:Type {id:"crates/star-pg-adapter/src/repository/memory_owner.rs::tests::TestCase",kind:"struct"})
MERGE (pgTestCase:Type {id:"crates/star-pg-adapter/src/repository/memory_owner.rs::tests::PgTestCase",kind:"struct"})
MERGE (testCaseBuilder:Symbol {id:"crates/star-pg-adapter/src/repository/memory_owner.rs::tests::test_case",kind:"function"})
MERGE (authorizationTest:Symbol {id:"crates/star-pg-adapter/src/repository/memory_owner.rs::tests::authorization_requires_a_finite_unexpired_deadline",kind:"test"})
MERGE (candidateExpiryTest:Symbol {id:"crates/star-pg-adapter/src/repository/memory_owner.rs::tests::candidate_expiry_is_rechecked_at_precommit_validation",kind:"test"})
MERGE (pgTestCaseBuilder:Symbol {id:"crates/star-pg-adapter/src/repository/memory_owner.rs::tests::pg_test_case",kind:"function"})
MERGE (newRequestCase:Symbol {id:"crates/star-pg-adapter/src/repository/memory_owner.rs::tests::new_request_case",kind:"function"})
MERGE (countReuseAudits:Symbol {id:"crates/star-pg-adapter/src/repository/memory_owner.rs::tests::count_candidate_reuse_audits",kind:"function"})
MERGE (promotionReplayTest:Symbol {id:"crates/star-pg-adapter/src/repository/memory_owner.rs::tests::promotion_replay_is_idempotent_and_reuse_is_audited_once",kind:"test"})
MERGE (concurrentPromotionTest:Symbol {id:"crates/star-pg-adapter/src/repository/memory_owner.rs::tests::concurrent_promotions_consume_a_candidate_once",kind:"test"})
MERGE (userGlobalShape:Symbol {id:"crates/star-memory/src/contracts.rs::MemoryRevisionV1.validates_user_global_preference_shape",kind:"method"})
MERGE (rlsContext:Config {id:"postgres.app.actor_id/app.tenant_id",kind:"transaction_local_session_context"})
MERGE (self)-[:DEFINES]->(storageError)
MERGE (self)-[:DEFINES]->(repository)
MERGE (self)-[:DEFINES]->(authorization)
MERGE (self)-[:DEFINES]->(confirmation)
MERGE (repository)-[:DEFINES]->(newRepository)
MERGE (repository)-[:DEFINES]->(append)
MERGE (authorization)-[:DEFINES]->(validate)
MERGE (self)-[:DEFINES]->(validateBeforeCommit)
MERGE (self)-[:DEFINES]->(findReplay)
MERGE (self)-[:DEFINES]->(findRejectedReplay)
MERGE (self)-[:DEFINES]->(recordCandidateReuse)
MERGE (self)-[:DEFINES]->(digestColumn)
MERGE (self)-[:DEFINES]->(setScope)
MERGE (self)-[:DEFINES]->(tests)
MERGE (tests)-[:DEFINES]->(testCase)
MERGE (tests)-[:DEFINES]->(pgTestCase)
MERGE (tests)-[:DEFINES]->(testCaseBuilder)
MERGE (tests)-[:DEFINES]->(authorizationTest)
MERGE (tests)-[:DEFINES]->(candidateExpiryTest)
MERGE (tests)-[:DEFINES]->(pgTestCaseBuilder)
MERGE (tests)-[:DEFINES]->(newRequestCase)
MERGE (tests)-[:DEFINES]->(countReuseAudits)
MERGE (tests)-[:DEFINES]->(promotionReplayTest)
MERGE (tests)-[:DEFINES]->(concurrentPromotionTest)
MERGE (append)-[:USES_TYPE]->(operationReceipt:Type {id:"crates/star-memory/src/contracts.rs::MemoryOperationReceiptV1",kind:"struct"})
MERGE (append)-[:READS]->(candidate:Table {id:"memory.user_global_candidate"})
MERGE (append)-[:READS]->(receipt:Table {id:"memory.user_global_operation_receipt"})
MERGE (append)-[:READS]->(revision:Table {id:"memory.user_global_preference_revision"})
MERGE (append)-[:WRITES]->(receipt)
MERGE (append)-[:WRITES]->(revision)
MERGE (append)-[:READS]->(kindCatalog:Table {id:"memory.lookup_memory_kind"})
MERGE (append)-[:READS]->(operationCatalog:Table {id:"memory.lookup_user_global_operation"})
MERGE (append)-[:READS]->(rejectionAudit:Table {id:"memory.user_global_operation_rejection_audit"})
MERGE (append)-[:WRITES]->(rejectionAudit)
MERGE (append)-[:CALLS]->(validate)
MERGE (append)-[:CALLS]->(validateBeforeCommit)
MERGE (append)-[:CALLS]->(findReplay)
MERGE (append)-[:CALLS]->(findRejectedReplay)
MERGE (append)-[:CALLS]->(recordCandidateReuse)
MERGE (append)-[:CALLS]->(setScope)
MERGE (validate)-[:CALLS]->(userGlobalShape)
MERGE (findReplay)-[:READS]->(receipt)
MERGE (findRejectedReplay)-[:READS]->(rejectionAudit)
MERGE (recordCandidateReuse)-[:WRITES]->(rejectionAudit)
MERGE (setScope)-[:WRITES]->(rlsContext)
MERGE (validateBeforeCommit)-[:CALLS]->(validate)
MERGE (findReplay)-[:CALLS]->(digestColumn)
MERGE (findRejectedReplay)-[:CALLS]->(digestColumn)
MERGE (authorizationTest)-[:CALLS]->(testCaseBuilder)
MERGE (authorizationTest)-[:CALLS]->(validate)
MERGE (candidateExpiryTest)-[:CALLS]->(testCaseBuilder)
MERGE (candidateExpiryTest)-[:CALLS]->(validateBeforeCommit)
MERGE (pgTestCaseBuilder)-[:CALLS]->(testCaseBuilder)
MERGE (pgTestCaseBuilder)-[:CALLS]->(newRepository)
MERGE (pgTestCaseBuilder)-[:CALLS]->(setScope)
MERGE (countReuseAudits)-[:CALLS]->(setScope)
MERGE (promotionReplayTest)-[:CALLS]->(pgTestCaseBuilder)
MERGE (promotionReplayTest)-[:CALLS]->(append)
MERGE (promotionReplayTest)-[:CALLS]->(newRequestCase)
MERGE (promotionReplayTest)-[:CALLS]->(countReuseAudits)
MERGE (concurrentPromotionTest)-[:CALLS]->(pgTestCaseBuilder)
MERGE (concurrentPromotionTest)-[:CALLS]->(append)
MERGE (concurrentPromotionTest)-[:CALLS]->(newRequestCase)
MERGE (concurrentPromotionTest)-[:CALLS]->(countReuseAudits)
MERGE (append)-[:USES_TYPE]->(memoryRevision:Type {id:"crates/star-memory/src/contracts.rs::MemoryRevisionV1",kind:"struct"})
MERGE (self)-[:IMPORTS]->(memoryContracts:File {path:"crates/star-memory/src/contracts.rs"})
MERGE (self)-[:IMPORTS]->(pgPool:ExternalService {id:"sqlx.PgPool",kind:"type"})
@endcypher
*/
// SPDX-License-Identifier: MIT OR Apache-2.0
//! Closed PostgreSQL storage seam for actor-global user preferences.
//!
//! This module is crate-private and has no authorization or human-confirmation
//! token constructor. Until trusted verifiers exist, no adapter or HTTP caller
//! can construct these opaque proofs and no operation is enabled. Public
//! star-memory receipt DTOs are deliberately not accepted as proof.

use chrono::Utc;
use sqlx::{postgres::PgRow, PgPool, Postgres, Row, Transaction};
use star_memory::contracts::{
    AuthorizationDecision, MemoryActorKind, MemoryOperation, MemoryOperationReceiptV1,
    MemoryRevisionV1, OwnerCapability, ResourceOwnerKind,
};
use thiserror::Error;
use uuid::Uuid;

const USER_MEMORY_KIND_CODE: &str = "user";
const APPROVE_PROMOTE_OPERATION_CODE: &str = "approve_promote";

#[derive(Debug, Error)]
pub(crate) enum MemoryOwnerStorageError {
    #[error("memory owner authorization is unavailable")]
    AuthorizationUnavailable,
    #[error("invalid user-global preference record")]
    InvalidPreference,
    #[error("user-global preference candidate is unavailable")]
    CandidateUnavailable,
    #[error("user-global preference candidate was already consumed")]
    CandidateAlreadyConsumed,
    #[error("user-global preference revision conflict")]
    RevisionConflict,
    #[error("memory owner stored receipt is invalid")]
    InvalidStoredReceipt,
    #[error("memory owner storage operation failed: {0}")]
    Storage(#[from] sqlx::Error),
}

/// Opaque result of a future trusted owner-verification step.
///
/// Fields stay private, this type is not deserializable, and this module has
/// no constructor. In particular, neither `IdentityHomeTenantAnchorV1` nor
/// `OwnerAuthorizationReceiptV1` supplied by a caller can create this token.
pub(crate) struct VerifiedUserGlobalAuthorization {
    actor_id: Uuid,
    home_tenant_id: Uuid,
    home_tenant_generation: u64,
    home_tenant_mapping_receipt_id: Uuid,
    home_tenant_mapping_digest: [u8; 32],
    authorization_receipt_id: Uuid,
    authorization_receipt_digest: [u8; 32],
    authorization_generation: u64,
    context_tenant_id: Option<Uuid>,
    request_id: Uuid,
    request_digest: [u8; 32],
    candidate_id: Uuid,
    candidate_digest: [u8; 32],
    expected_revision: u64,
    capability: OwnerCapability,
    decision: AuthorizationDecision,
    actor_kind: MemoryActorKind,
    owner_kind: ResourceOwnerKind,
    owner_id: Uuid,
    resource_id: Uuid,
    policy_version: String,
    policy_digest: [u8; 32],
    issued_at_ms: i64,
    valid_until_ms: i64,
}

/// Opaque proof that this actor explicitly reviewed this exact candidate.
///
/// It is intentionally not deserializable and this module has no constructor;
/// actor identity claims on `MemoryRevisionV1` are not confirmation evidence.
pub(crate) struct VerifiedHumanPreferenceConfirmation {
    actor_id: Uuid,
    candidate_id: Uuid,
    content_digest: [u8; 32],
    confirmed_at_ms: i64,
}

impl VerifiedUserGlobalAuthorization {
    fn validates_confirmation(
        &self,
        confirmation: &VerifiedHumanPreferenceConfirmation,
        revision: &MemoryRevisionV1,
        now_ms: i64,
    ) -> bool {
        !self.actor_id.is_nil()
            && !self.home_tenant_id.is_nil()
            && self.home_tenant_generation > 0
            && !self.home_tenant_mapping_receipt_id.is_nil()
            && !self.authorization_receipt_id.is_nil()
            && self.authorization_generation > 0
            && !self.request_id.is_nil()
            && !self.candidate_id.is_nil()
            && self.candidate_digest == revision.content_digest
            && confirmation.actor_id == self.actor_id
            && confirmation.candidate_id == self.candidate_id
            && confirmation.content_digest == self.candidate_digest
            && confirmation.confirmed_at_ms > 0
            && confirmation.confirmed_at_ms <= now_ms
            && self.expected_revision.checked_add(1) == Some(revision.revision)
            && self.capability == OwnerCapability::Review
            && self.decision == AuthorizationDecision::Allow
            && self.actor_kind == MemoryActorKind::Human
            && self.owner_kind == ResourceOwnerKind::Actor
            && self.owner_id == self.actor_id
            && self.resource_id == self.actor_id
            && self.policy_version == revision.policy_version
            && !self.policy_version.trim().is_empty()
            && self.issued_at_ms > 0
            && self.issued_at_ms <= now_ms
            && self.valid_until_ms > self.issued_at_ms
            && self.valid_until_ms > now_ms
            && revision.validates_user_global_preference_shape(self.actor_id)
    }
}

pub(crate) struct PgMemoryOwnerRepository {
    pool: PgPool,
}

impl PgMemoryOwnerRepository {
    pub(crate) fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    /// Append an actor-confirmed preference revision in the Memory Owner's
    /// local transaction. The method is not reachable from other crates, and
    /// cannot be called safely until a trusted verifier supplies its opaque
    /// authorization token. All tenant/actor fences come from that token.
    pub(crate) async fn append_confirmed_preference(
        &self,
        authorization: &VerifiedUserGlobalAuthorization,
        confirmation: &VerifiedHumanPreferenceConfirmation,
        revision: &MemoryRevisionV1,
    ) -> Result<MemoryOperationReceiptV1, MemoryOwnerStorageError> {
        let now_ms = Utc::now().timestamp_millis();
        if !authorization.validates_confirmation(confirmation, revision, now_ms) {
            return Err(MemoryOwnerStorageError::AuthorizationUnavailable);
        }
        let expected_revision = i64::try_from(authorization.expected_revision)
            .map_err(|_| MemoryOwnerStorageError::InvalidPreference)?;
        let revision_number = i64::try_from(revision.revision)
            .map_err(|_| MemoryOwnerStorageError::InvalidPreference)?;

        let mut transaction = self.pool.begin().await?;
        set_memory_owner_scope(&mut transaction, authorization).await?;

        let request_lock = format!(
            "memory-user-global-request:{}:{}",
            authorization.home_tenant_id, authorization.request_id
        );
        sqlx::query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))")
            .bind(request_lock)
            .execute(&mut *transaction)
            .await?;

        // Expiry is rechecked after waiting for the request lock. This does
        // not replace live owner-currentness verification; no trusted verifier
        // or public call path is connected to this storage seam yet.
        let locked_at_ms = Utc::now().timestamp_millis();
        if !authorization.validates_confirmation(confirmation, revision, locked_at_ms) {
            return Err(MemoryOwnerStorageError::AuthorizationUnavailable);
        }

        if let Some(receipt) = find_replay(&mut transaction, authorization, revision).await? {
            let commit_at_ms = Utc::now().timestamp_millis();
            if !authorization.validates_confirmation(confirmation, revision, commit_at_ms) {
                return Err(MemoryOwnerStorageError::AuthorizationUnavailable);
            }
            transaction.commit().await?;
            return Ok(receipt);
        }

        if find_candidate_reuse_replay(&mut transaction, authorization, confirmation).await? {
            let commit_at_ms = Utc::now().timestamp_millis();
            if !authorization.validates_confirmation(confirmation, revision, commit_at_ms) {
                return Err(MemoryOwnerStorageError::AuthorizationUnavailable);
            }
            transaction.commit().await?;
            return Err(MemoryOwnerStorageError::CandidateAlreadyConsumed);
        }

        let candidate = sqlx::query(
            "SELECT content_digest,payload_reference,payload_bytes,expires_at_ms,created_by, \
                    memory_kind_code,memory_kind_version,memory_kind_generation \
             FROM memory.user_global_candidate \
             WHERE tenant_id=$1 AND actor_id=$2 AND candidate_id=$3 \
             FOR UPDATE",
        )
        .bind(authorization.home_tenant_id)
        .bind(authorization.actor_id)
        .bind(authorization.candidate_id)
        .fetch_optional(&mut *transaction)
        .await?
        .ok_or(MemoryOwnerStorageError::CandidateUnavailable)?;
        let candidate_locked_at_ms = Utc::now().timestamp_millis();
        if !authorization.validates_confirmation(confirmation, revision, candidate_locked_at_ms) {
            return Err(MemoryOwnerStorageError::AuthorizationUnavailable);
        }
        // Check consumption before candidate expiry/catalog validation so a
        // later retry cannot hide an already-consumed candidate from audit.
        let consumed = sqlx::query(
            "SELECT revision.commit_request_id,receipt.confirmed_candidate_id, \
                    receipt.operation_version,receipt.operation_generation \
             FROM memory.user_global_preference_revision AS revision \
             JOIN memory.user_global_operation_receipt AS receipt \
               ON receipt.tenant_id=revision.tenant_id \
              AND receipt.actor_id=revision.actor_id \
              AND receipt.request_id=revision.commit_request_id \
             WHERE revision.tenant_id=$1 AND revision.actor_id=$2 \
               AND revision.source_candidate_id=$3 \
             FOR KEY SHARE OF revision,receipt",
        )
        .bind(authorization.home_tenant_id)
        .bind(authorization.actor_id)
        .bind(authorization.candidate_id)
        .fetch_optional(&mut *transaction)
        .await?;
        if let Some(consumed) = consumed {
            let consumed_request_id: Uuid = consumed.try_get("commit_request_id")?;
            let consumed_candidate_id: Uuid = consumed.try_get("confirmed_candidate_id")?;
            let consumed_operation_version: i64 = consumed.try_get("operation_version")?;
            let consumed_operation_generation: i64 = consumed.try_get("operation_generation")?;
            if consumed_request_id == authorization.request_id
                || consumed_candidate_id != authorization.candidate_id
            {
                return Err(MemoryOwnerStorageError::InvalidStoredReceipt);
            }
            let rejected_at_ms = Utc::now().timestamp_millis();
            if !authorization.validates_confirmation(confirmation, revision, rejected_at_ms) {
                return Err(MemoryOwnerStorageError::AuthorizationUnavailable);
            }
            record_candidate_reuse(
                &mut transaction,
                authorization,
                confirmation,
                consumed_request_id,
                consumed_operation_version,
                consumed_operation_generation,
                rejected_at_ms,
            )
            .await?;
            let commit_at_ms = Utc::now().timestamp_millis();
            if !authorization.validates_confirmation(confirmation, revision, commit_at_ms) {
                return Err(MemoryOwnerStorageError::AuthorizationUnavailable);
            }
            transaction.commit().await?;
            return Err(MemoryOwnerStorageError::CandidateAlreadyConsumed);
        }

        let candidate_digest: Vec<u8> = candidate.try_get("content_digest")?;
        let candidate_payload_reference: String = candidate.try_get("payload_reference")?;
        let candidate_payload_bytes: i32 = candidate.try_get("payload_bytes")?;
        let candidate_expires_at_ms: i64 = candidate.try_get("expires_at_ms")?;
        let candidate_created_by: Uuid = candidate.try_get("created_by")?;
        let candidate_kind: String = candidate.try_get("memory_kind_code")?;
        let candidate_kind_version: i64 = candidate.try_get("memory_kind_version")?;
        let candidate_kind_generation: i64 = candidate.try_get("memory_kind_generation")?;
        if candidate_digest.as_slice() != authorization.candidate_digest
            || candidate_payload_reference != revision.payload_reference
            || candidate_digest.as_slice() != revision.content_digest
            || candidate_payload_bytes <= 0
            || candidate_expires_at_ms <= candidate_locked_at_ms
            || candidate_created_by != authorization.actor_id
            || candidate_kind != USER_MEMORY_KIND_CODE
        {
            return Err(MemoryOwnerStorageError::CandidateUnavailable);
        }

        let kind_catalog = sqlx::query(
            "SELECT version,generation FROM memory.lookup_memory_kind \
             WHERE kind_code=$1 AND is_current",
        )
        .bind(USER_MEMORY_KIND_CODE)
        .fetch_optional(&mut *transaction)
        .await?
        .ok_or(MemoryOwnerStorageError::InvalidPreference)?;
        let memory_kind_version: i64 = kind_catalog.try_get("version")?;
        let memory_kind_generation: i64 = kind_catalog.try_get("generation")?;
        if candidate_kind_version != memory_kind_version
            || candidate_kind_generation != memory_kind_generation
        {
            return Err(MemoryOwnerStorageError::CandidateUnavailable);
        }

        let operation_catalog = sqlx::query(
            "SELECT version,generation FROM memory.lookup_user_global_operation \
             WHERE operation_code=$1 AND is_current",
        )
        .bind(APPROVE_PROMOTE_OPERATION_CODE)
        .fetch_optional(&mut *transaction)
        .await?
        .ok_or(MemoryOwnerStorageError::InvalidPreference)?;
        let operation_version: i64 = operation_catalog.try_get("version")?;
        let operation_generation: i64 = operation_catalog.try_get("generation")?;

        let memory_lock = format!(
            "memory-user-global-revision:{}:{}:{}",
            authorization.home_tenant_id, authorization.actor_id, revision.memory_id
        );
        sqlx::query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))")
            .bind(memory_lock)
            .execute(&mut *transaction)
            .await?;
        let revision_locked_at_ms = Utc::now().timestamp_millis();
        if !authorization.validates_confirmation(confirmation, revision, revision_locked_at_ms) {
            return Err(MemoryOwnerStorageError::AuthorizationUnavailable);
        }
        let current_revision: i64 = sqlx::query_scalar(
            "SELECT COALESCE(MAX(revision),0) \
             FROM memory.user_global_preference_revision \
             WHERE tenant_id=$1 AND actor_id=$2 AND memory_id=$3",
        )
        .bind(authorization.home_tenant_id)
        .bind(authorization.actor_id)
        .bind(revision.memory_id)
        .fetch_one(&mut *transaction)
        .await?;
        if current_revision != expected_revision || revision_number != expected_revision + 1 {
            return Err(MemoryOwnerStorageError::RevisionConflict);
        }

        let now_ms = Utc::now().timestamp_millis();
        if !authorization.validates_confirmation(confirmation, revision, now_ms) {
            return Err(MemoryOwnerStorageError::AuthorizationUnavailable);
        }

        let receipt_id = Uuid::new_v4();
        sqlx::query(
            "INSERT INTO memory.user_global_operation_receipt \
             (tenant_id,receipt_id,request_id,request_digest,operation_code,operation_version, \
              operation_generation,actor_id,expected_revision,result_revision,result_digest, \
              home_tenant_mapping_receipt_id, \
              home_tenant_mapping_digest,home_tenant_generation,actor_authorization_receipt_id, \
              actor_authorization_digest,actor_authorization_generation,context_tenant_id, \
              policy_version,policy_digest,confirmed_candidate_id,confirmed_content_digest, \
              confirmed_by_actor_id,confirmed_at_ms,created_at_ms) \
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17, \
                     $18,$19,$20,$21,$22,$23,$24,$25)",
        )
        .bind(authorization.home_tenant_id)
        .bind(receipt_id)
        .bind(authorization.request_id)
        .bind(authorization.request_digest.to_vec())
        .bind(APPROVE_PROMOTE_OPERATION_CODE)
        .bind(operation_version)
        .bind(operation_generation)
        .bind(authorization.actor_id)
        .bind(expected_revision)
        .bind(revision_number)
        .bind(revision.content_digest.to_vec())
        .bind(authorization.home_tenant_mapping_receipt_id)
        .bind(authorization.home_tenant_mapping_digest.to_vec())
        .bind(
            i64::try_from(authorization.home_tenant_generation)
                .map_err(|_| MemoryOwnerStorageError::InvalidPreference)?,
        )
        .bind(authorization.authorization_receipt_id)
        .bind(authorization.authorization_receipt_digest.to_vec())
        .bind(
            i64::try_from(authorization.authorization_generation)
                .map_err(|_| MemoryOwnerStorageError::InvalidPreference)?,
        )
        .bind(authorization.context_tenant_id)
        .bind(&authorization.policy_version)
        .bind(authorization.policy_digest.to_vec())
        .bind(confirmation.candidate_id)
        .bind(confirmation.content_digest.to_vec())
        .bind(confirmation.actor_id)
        .bind(confirmation.confirmed_at_ms)
        .bind(now_ms)
        .execute(&mut *transaction)
        .await?;

        sqlx::query(
            "INSERT INTO memory.user_global_preference_revision \
             (tenant_id,actor_id,memory_id,revision,memory_kind_code,memory_kind_version, \
              memory_kind_generation,payload_reference,content_digest,source_candidate_id, \
              policy_version,commit_request_id,created_by,created_at_ms) \
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$2,$13)",
        )
        .bind(authorization.home_tenant_id)
        .bind(authorization.actor_id)
        .bind(revision.memory_id)
        .bind(revision_number)
        .bind(USER_MEMORY_KIND_CODE)
        .bind(memory_kind_version)
        .bind(memory_kind_generation)
        .bind(&revision.payload_reference)
        .bind(revision.content_digest.to_vec())
        .bind(authorization.candidate_id)
        .bind(&authorization.policy_version)
        .bind(authorization.request_id)
        .bind(now_ms)
        .execute(&mut *transaction)
        .await?;

        // Final application-time expiry check immediately before COMMIT. This
        // bounds token lifetime but is not an atomic live-currentness fence.
        let commit_at_ms = Utc::now().timestamp_millis();
        validate_candidate_before_commit(
            candidate_expires_at_ms,
            authorization,
            confirmation,
            revision,
            commit_at_ms,
        )?;
        transaction.commit().await?;
        Ok(MemoryOperationReceiptV1 {
            contract_version: 1,
            operation: MemoryOperation::ApprovePromote,
            request_id: authorization.request_id,
            request_digest: authorization.request_digest,
            receipt_id,
            owner_revision: revision.revision,
            result_digest: revision.content_digest,
            committed_at_ms: now_ms,
        })
    }
}

fn validate_candidate_before_commit(
    candidate_expires_at_ms: i64,
    authorization: &VerifiedUserGlobalAuthorization,
    confirmation: &VerifiedHumanPreferenceConfirmation,
    revision: &MemoryRevisionV1,
    now_ms: i64,
) -> Result<(), MemoryOwnerStorageError> {
    if candidate_expires_at_ms <= now_ms {
        return Err(MemoryOwnerStorageError::CandidateUnavailable);
    }
    if !authorization.validates_confirmation(confirmation, revision, now_ms) {
        return Err(MemoryOwnerStorageError::AuthorizationUnavailable);
    }
    Ok(())
}

async fn find_candidate_reuse_replay(
    transaction: &mut Transaction<'_, Postgres>,
    authorization: &VerifiedUserGlobalAuthorization,
    confirmation: &VerifiedHumanPreferenceConfirmation,
) -> Result<bool, MemoryOwnerStorageError> {
    let row = sqlx::query(
        "SELECT request_digest,candidate_id,candidate_digest,consumed_request_id, \
                operation_code,actor_authorization_receipt_id,actor_authorization_digest, \
                actor_authorization_generation,home_tenant_mapping_receipt_id, \
                home_tenant_mapping_digest,home_tenant_generation,context_tenant_id, \
                policy_version,policy_digest,confirmed_by_actor_id,confirmed_at_ms, \
                rejection_code \
         FROM memory.user_global_operation_rejection_audit \
         WHERE tenant_id=$1 AND actor_id=$2 AND request_id=$3",
    )
    .bind(authorization.home_tenant_id)
    .bind(authorization.actor_id)
    .bind(authorization.request_id)
    .fetch_optional(&mut **transaction)
    .await?;
    let Some(row) = row else {
        return Ok(false);
    };
    let request_digest = digest_column(&row, "request_digest")?;
    let candidate_id: Uuid = row.try_get("candidate_id")?;
    let candidate_digest = digest_column(&row, "candidate_digest")?;
    let consumed_request_id: Uuid = row.try_get("consumed_request_id")?;
    let operation_code: String = row.try_get("operation_code")?;
    let authorization_receipt_id: Uuid = row.try_get("actor_authorization_receipt_id")?;
    let authorization_digest = digest_column(&row, "actor_authorization_digest")?;
    let authorization_generation: i64 = row.try_get("actor_authorization_generation")?;
    let home_receipt_id: Uuid = row.try_get("home_tenant_mapping_receipt_id")?;
    let home_digest = digest_column(&row, "home_tenant_mapping_digest")?;
    let home_generation: i64 = row.try_get("home_tenant_generation")?;
    let context_tenant_id: Option<Uuid> = row.try_get("context_tenant_id")?;
    let policy_version: String = row.try_get("policy_version")?;
    let policy_digest = digest_column(&row, "policy_digest")?;
    let confirmed_by_actor_id: Uuid = row.try_get("confirmed_by_actor_id")?;
    let confirmed_at_ms: i64 = row.try_get("confirmed_at_ms")?;
    let rejection_code: String = row.try_get("rejection_code")?;
    if request_digest != authorization.request_digest
        || candidate_id != authorization.candidate_id
        || candidate_digest != authorization.candidate_digest
        || consumed_request_id == authorization.request_id
        || operation_code != APPROVE_PROMOTE_OPERATION_CODE
        || authorization_receipt_id != authorization.authorization_receipt_id
        || authorization_digest != authorization.authorization_receipt_digest
        || authorization_generation
            != i64::try_from(authorization.authorization_generation)
                .map_err(|_| MemoryOwnerStorageError::InvalidStoredReceipt)?
        || home_receipt_id != authorization.home_tenant_mapping_receipt_id
        || home_digest != authorization.home_tenant_mapping_digest
        || home_generation
            != i64::try_from(authorization.home_tenant_generation)
                .map_err(|_| MemoryOwnerStorageError::InvalidStoredReceipt)?
        || context_tenant_id != authorization.context_tenant_id
        || policy_version != authorization.policy_version
        || policy_digest != authorization.policy_digest
        || confirmed_by_actor_id != confirmation.actor_id
        || confirmed_at_ms != confirmation.confirmed_at_ms
        || rejection_code != "candidate_already_consumed"
    {
        return Err(MemoryOwnerStorageError::RevisionConflict);
    }
    Ok(true)
}

async fn record_candidate_reuse(
    transaction: &mut Transaction<'_, Postgres>,
    authorization: &VerifiedUserGlobalAuthorization,
    confirmation: &VerifiedHumanPreferenceConfirmation,
    consumed_request_id: Uuid,
    operation_version: i64,
    operation_generation: i64,
    created_at_ms: i64,
) -> Result<(), MemoryOwnerStorageError> {
    sqlx::query(
        "INSERT INTO memory.user_global_operation_rejection_audit \
         (tenant_id,actor_id,request_id,request_digest,operation_code,operation_version, \
          operation_generation,candidate_id,candidate_digest,consumed_request_id, \
          home_tenant_mapping_receipt_id,home_tenant_mapping_digest,home_tenant_generation, \
          actor_authorization_receipt_id,actor_authorization_digest, \
          actor_authorization_generation,context_tenant_id,policy_version,policy_digest, \
          confirmed_by_actor_id,confirmed_at_ms,rejection_code,created_at_ms) \
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19, \
                 $20,$21,$22,$23)",
    )
    .bind(authorization.home_tenant_id)
    .bind(authorization.actor_id)
    .bind(authorization.request_id)
    .bind(authorization.request_digest.to_vec())
    .bind(APPROVE_PROMOTE_OPERATION_CODE)
    .bind(operation_version)
    .bind(operation_generation)
    .bind(authorization.candidate_id)
    .bind(authorization.candidate_digest.to_vec())
    .bind(consumed_request_id)
    .bind(authorization.home_tenant_mapping_receipt_id)
    .bind(authorization.home_tenant_mapping_digest.to_vec())
    .bind(
        i64::try_from(authorization.home_tenant_generation)
            .map_err(|_| MemoryOwnerStorageError::InvalidPreference)?,
    )
    .bind(authorization.authorization_receipt_id)
    .bind(authorization.authorization_receipt_digest.to_vec())
    .bind(
        i64::try_from(authorization.authorization_generation)
            .map_err(|_| MemoryOwnerStorageError::InvalidPreference)?,
    )
    .bind(authorization.context_tenant_id)
    .bind(&authorization.policy_version)
    .bind(authorization.policy_digest.to_vec())
    .bind(confirmation.actor_id)
    .bind(confirmation.confirmed_at_ms)
    .bind("candidate_already_consumed")
    .bind(created_at_ms)
    .execute(&mut **transaction)
    .await?;
    Ok(())
}

async fn find_replay(
    transaction: &mut Transaction<'_, Postgres>,
    authorization: &VerifiedUserGlobalAuthorization,
    revision: &MemoryRevisionV1,
) -> Result<Option<MemoryOperationReceiptV1>, MemoryOwnerStorageError> {
    let row = sqlx::query(
        "SELECT receipt_id,request_digest,operation_code,operation_version,operation_generation, \
                actor_id,expected_revision,result_revision,result_digest,confirmed_candidate_id, \
                confirmed_content_digest,created_at_ms \
         FROM memory.user_global_operation_receipt \
         WHERE tenant_id=$1 AND request_id=$2",
    )
    .bind(authorization.home_tenant_id)
    .bind(authorization.request_id)
    .fetch_optional(&mut **transaction)
    .await?;
    let Some(row) = row else {
        return Ok(None);
    };
    let request_digest = digest_column(&row, "request_digest")?;
    let operation_code: String = row.try_get("operation_code")?;
    let operation_version: i64 = row.try_get("operation_version")?;
    let operation_generation: i64 = row.try_get("operation_generation")?;
    let actor_id: Uuid = row.try_get("actor_id")?;
    let stored_expected_revision: i64 = row.try_get("expected_revision")?;
    let owner_revision: i64 = row.try_get("result_revision")?;
    let expected_revision = i64::try_from(authorization.expected_revision)
        .map_err(|_| MemoryOwnerStorageError::InvalidStoredReceipt)?;
    let expected_result_revision = authorization
        .expected_revision
        .checked_add(1)
        .ok_or(MemoryOwnerStorageError::InvalidStoredReceipt)?;
    let expected_result_revision_number = i64::try_from(expected_result_revision)
        .map_err(|_| MemoryOwnerStorageError::InvalidStoredReceipt)?;
    let stored_candidate_id: Uuid = row.try_get("confirmed_candidate_id")?;
    let stored_confirmation_digest = digest_column(&row, "confirmed_content_digest")?;
    let result_digest = digest_column(&row, "result_digest")?;
    if request_digest != authorization.request_digest
        || operation_code != APPROVE_PROMOTE_OPERATION_CODE
        || operation_version <= 0
        || operation_generation <= 0
        || actor_id != authorization.actor_id
        || stored_expected_revision != expected_revision
        || owner_revision != expected_result_revision_number
        || revision.revision != expected_result_revision
        || stored_candidate_id != authorization.candidate_id
        || stored_confirmation_digest != authorization.candidate_digest
        || result_digest != revision.content_digest
    {
        return Err(MemoryOwnerStorageError::RevisionConflict);
    }
    let owner_revision =
        u64::try_from(owner_revision).map_err(|_| MemoryOwnerStorageError::InvalidStoredReceipt)?;
    let receipt_id: Uuid = row.try_get("receipt_id")?;
    let committed_at_ms: i64 = row.try_get("created_at_ms")?;
    Ok(Some(MemoryOperationReceiptV1 {
        contract_version: 1,
        operation: MemoryOperation::ApprovePromote,
        request_id: authorization.request_id,
        request_digest,
        receipt_id,
        owner_revision,
        result_digest,
        committed_at_ms,
    }))
}

fn digest_column(row: &PgRow, column: &str) -> Result<[u8; 32], MemoryOwnerStorageError> {
    let digest: Vec<u8> = row.try_get(column)?;
    digest
        .try_into()
        .map_err(|_| MemoryOwnerStorageError::InvalidStoredReceipt)
}

async fn set_memory_owner_scope(
    transaction: &mut Transaction<'_, Postgres>,
    authorization: &VerifiedUserGlobalAuthorization,
) -> Result<(), MemoryOwnerStorageError> {
    sqlx::query("SELECT set_config('app.actor_id',$1,true),set_config('app.tenant_id',$2,true)")
        .bind(authorization.actor_id.to_string())
        .bind(authorization.home_tenant_id.to_string())
        .execute(&mut **transaction)
        .await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use sqlx::postgres::PgPoolOptions;
    use star_memory::contracts::{MemoryKind, MemoryRecordState, PersistentMemoryScope};

    struct TestCase {
        authorization: VerifiedUserGlobalAuthorization,
        confirmation: VerifiedHumanPreferenceConfirmation,
        revision: MemoryRevisionV1,
    }

    fn test_case(now_ms: i64) -> TestCase {
        let actor_id = Uuid::from_u128(1);
        let home_tenant_id = Uuid::from_u128(2);
        let candidate_id = Uuid::from_u128(3);
        let content_digest = [7; 32];
        TestCase {
            authorization: VerifiedUserGlobalAuthorization {
                actor_id,
                home_tenant_id,
                home_tenant_generation: 1,
                home_tenant_mapping_receipt_id: Uuid::from_u128(4),
                home_tenant_mapping_digest: [4; 32],
                authorization_receipt_id: Uuid::from_u128(5),
                authorization_receipt_digest: [5; 32],
                authorization_generation: 1,
                context_tenant_id: None,
                request_id: Uuid::from_u128(6),
                request_digest: [6; 32],
                candidate_id,
                candidate_digest: content_digest,
                expected_revision: 0,
                capability: OwnerCapability::Review,
                decision: AuthorizationDecision::Allow,
                actor_kind: MemoryActorKind::Human,
                owner_kind: ResourceOwnerKind::Actor,
                owner_id: actor_id,
                resource_id: actor_id,
                policy_version: "user-global-v1".to_string(),
                policy_digest: [8; 32],
                issued_at_ms: now_ms - 10,
                valid_until_ms: now_ms + 10_000,
            },
            confirmation: VerifiedHumanPreferenceConfirmation {
                actor_id,
                candidate_id,
                content_digest,
                confirmed_at_ms: now_ms - 5,
            },
            revision: MemoryRevisionV1 {
                contract_version: 1,
                memory_id: Uuid::from_u128(9),
                revision: 1,
                scope: PersistentMemoryScope::UserGlobal { actor_id },
                kind: MemoryKind::User,
                state: MemoryRecordState::Active,
                payload_reference: "opaque://memory-payload/test".to_string(),
                content_digest,
                source_refs: Vec::new(),
                policy_version: "user-global-v1".to_string(),
                expires_at_ms: None,
                proposer_id: actor_id,
                approver_id: actor_id,
                owner_receipt_ids: Vec::new(),
                created_at_ms: now_ms - 5,
            },
        }
    }

    #[test]
    fn authorization_requires_a_finite_unexpired_deadline() {
        let now_ms = 1_000;
        let mut case = test_case(now_ms);
        assert!(case.authorization.validates_confirmation(
            &case.confirmation,
            &case.revision,
            now_ms,
        ));

        // The sealed capability stores a mandatory integer deadline, so an
        // absent Option cannot be represented. Zero is an invalid/unset value.
        case.authorization.valid_until_ms = 0;
        assert!(!case.authorization.validates_confirmation(
            &case.confirmation,
            &case.revision,
            now_ms,
        ));

        case.authorization.valid_until_ms = now_ms;
        assert!(!case.authorization.validates_confirmation(
            &case.confirmation,
            &case.revision,
            now_ms,
        ));
        case.authorization.valid_until_ms = now_ms - 1;
        assert!(!case.authorization.validates_confirmation(
            &case.confirmation,
            &case.revision,
            now_ms,
        ));
    }

    #[test]
    fn candidate_expiry_is_rechecked_at_precommit_validation() {
        let now_ms = 1_000;
        let mut case = test_case(now_ms);
        for expires_at_ms in [now_ms - 1, now_ms] {
            assert!(matches!(
                validate_candidate_before_commit(
                    expires_at_ms,
                    &case.authorization,
                    &case.confirmation,
                    &case.revision,
                    now_ms,
                ),
                Err(MemoryOwnerStorageError::CandidateUnavailable)
            ));
        }
        assert!(validate_candidate_before_commit(
            now_ms + 1,
            &case.authorization,
            &case.confirmation,
            &case.revision,
            now_ms,
        )
        .is_ok());

        case.authorization.valid_until_ms = now_ms - 1;
        assert!(matches!(
            validate_candidate_before_commit(
                now_ms + 1,
                &case.authorization,
                &case.confirmation,
                &case.revision,
                now_ms,
            ),
            Err(MemoryOwnerStorageError::AuthorizationUnavailable)
        ));
    }

    struct PgTestCase {
        pool: PgPool,
        repository: PgMemoryOwnerRepository,
        case: TestCase,
    }

    async fn pg_test_case() -> PgTestCase {
        let database_url = std::env::var("STAR_MEMORY_OWNER_TEST_DATABASE_URL")
            .expect("isolated migrated Memory Owner test database is required");
        let pool = PgPoolOptions::new()
            .max_connections(4)
            .connect(&database_url)
            .await
            .unwrap_or_else(|_| panic!("isolated Memory Owner test database connection failed"));
        let repository = PgMemoryOwnerRepository::new(pool.clone());
        let now_ms = Utc::now().timestamp_millis();
        let actor_id = Uuid::new_v4();
        let home_tenant_id = Uuid::new_v4();
        let candidate_id = Uuid::new_v4();
        let request_id = Uuid::new_v4();
        let memory_id = Uuid::new_v4();
        let content_digest = [0x73; 32];
        let mut case = test_case(now_ms);
        case.authorization.actor_id = actor_id;
        case.authorization.home_tenant_id = home_tenant_id;
        case.authorization.home_tenant_mapping_receipt_id = Uuid::new_v4();
        case.authorization.authorization_receipt_id = Uuid::new_v4();
        case.authorization.owner_id = actor_id;
        case.authorization.resource_id = actor_id;
        case.authorization.request_id = request_id;
        case.authorization.candidate_id = candidate_id;
        case.authorization.candidate_digest = content_digest;
        case.authorization.request_digest = [0x61; 32];
        case.authorization.issued_at_ms = now_ms - 100;
        case.authorization.valid_until_ms = now_ms + 3_600_000;
        case.confirmation.actor_id = actor_id;
        case.confirmation.candidate_id = candidate_id;
        case.confirmation.content_digest = content_digest;
        case.confirmation.confirmed_at_ms = now_ms - 50;
        case.revision.memory_id = memory_id;
        case.revision.scope = PersistentMemoryScope::UserGlobal { actor_id };
        case.revision.content_digest = content_digest;
        case.revision.proposer_id = actor_id;
        case.revision.approver_id = actor_id;
        case.revision.created_at_ms = now_ms - 50;

        let mut transaction = pool
            .begin()
            .await
            .expect("isolated Memory Owner test transaction must begin");
        set_memory_owner_scope(&mut transaction, &case.authorization)
            .await
            .expect("test scope should be set");
        sqlx::query(
            "INSERT INTO memory.user_global_candidate \
             (tenant_id,actor_id,candidate_id,memory_kind_code,memory_kind_version, \
              memory_kind_generation,payload_reference,content_digest,payload_bytes, \
              retention_period_seconds,expires_at_ms,created_by,created_at_ms) \
             VALUES ($1,$2,$3,'user',1,1,$4,$5,1,3600,$6,$2,$7)",
        )
        .bind(home_tenant_id)
        .bind(actor_id)
        .bind(candidate_id)
        .bind(&case.revision.payload_reference)
        .bind(content_digest.to_vec())
        .bind(now_ms + 3_600_000)
        .bind(now_ms - 100)
        .execute(&mut *transaction)
        .await
        .expect("test candidate should be inserted");
        transaction
            .commit()
            .await
            .expect("test candidate transaction should commit");

        PgTestCase {
            pool,
            repository,
            case,
        }
    }

    fn new_request_case(
        template: &TestCase,
        request_digest: [u8; 32],
        authorization_digest: [u8; 32],
    ) -> TestCase {
        let now_ms = Utc::now().timestamp_millis();
        TestCase {
            authorization: VerifiedUserGlobalAuthorization {
                actor_id: template.authorization.actor_id,
                home_tenant_id: template.authorization.home_tenant_id,
                home_tenant_generation: template.authorization.home_tenant_generation,
                home_tenant_mapping_receipt_id: template
                    .authorization
                    .home_tenant_mapping_receipt_id,
                home_tenant_mapping_digest: template.authorization.home_tenant_mapping_digest,
                authorization_receipt_id: Uuid::new_v4(),
                authorization_receipt_digest: authorization_digest,
                authorization_generation: template.authorization.authorization_generation + 1,
                context_tenant_id: template.authorization.context_tenant_id,
                request_id: Uuid::new_v4(),
                request_digest,
                candidate_id: template.authorization.candidate_id,
                candidate_digest: template.authorization.candidate_digest,
                expected_revision: template.authorization.expected_revision,
                capability: template.authorization.capability,
                decision: template.authorization.decision,
                actor_kind: template.authorization.actor_kind,
                owner_kind: template.authorization.owner_kind,
                owner_id: template.authorization.owner_id,
                resource_id: template.authorization.resource_id,
                policy_version: template.authorization.policy_version.clone(),
                policy_digest: template.authorization.policy_digest,
                issued_at_ms: now_ms - 10,
                valid_until_ms: now_ms + 3_600_000,
            },
            confirmation: VerifiedHumanPreferenceConfirmation {
                actor_id: template.confirmation.actor_id,
                candidate_id: template.confirmation.candidate_id,
                content_digest: template.confirmation.content_digest,
                confirmed_at_ms: template.confirmation.confirmed_at_ms,
            },
            revision: template.revision.clone(),
        }
    }

    async fn count_candidate_reuse_audits(test: &PgTestCase) -> i64 {
        let mut transaction = test
            .pool
            .begin()
            .await
            .expect("audit count transaction should begin");
        set_memory_owner_scope(&mut transaction, &test.case.authorization)
            .await
            .expect("audit count scope should be set");
        let count = sqlx::query_scalar(
            "SELECT count(*) FROM memory.user_global_operation_rejection_audit \
             WHERE tenant_id=$1 AND actor_id=$2 AND candidate_id=$3",
        )
        .bind(test.case.authorization.home_tenant_id)
        .bind(test.case.authorization.actor_id)
        .bind(test.case.authorization.candidate_id)
        .fetch_one(&mut *transaction)
        .await
        .expect("candidate reuse audit count should be readable");
        transaction
            .commit()
            .await
            .expect("audit count transaction should commit");
        count
    }

    #[tokio::test]
    #[ignore = "requires an isolated migrated PostgreSQL database via STAR_MEMORY_OWNER_TEST_DATABASE_URL"]
    async fn promotion_replay_is_idempotent_and_reuse_is_audited_once() {
        let test = pg_test_case().await;
        let accepted = test
            .repository
            .append_confirmed_preference(
                &test.case.authorization,
                &test.case.confirmation,
                &test.case.revision,
            )
            .await
            .expect("first promotion should commit");
        let replay = test
            .repository
            .append_confirmed_preference(
                &test.case.authorization,
                &test.case.confirmation,
                &test.case.revision,
            )
            .await
            .expect("the original request should replay its receipt");
        assert_eq!(replay, accepted);

        let another = new_request_case(&test.case, [0x65; 32], [0x64; 32]);
        let rejected = test
            .repository
            .append_confirmed_preference(
                &another.authorization,
                &another.confirmation,
                &another.revision,
            )
            .await;
        assert!(matches!(
            rejected,
            Err(MemoryOwnerStorageError::CandidateAlreadyConsumed)
        ));
        let rejection_replay = test
            .repository
            .append_confirmed_preference(
                &another.authorization,
                &another.confirmation,
                &another.revision,
            )
            .await;
        assert!(matches!(
            rejection_replay,
            Err(MemoryOwnerStorageError::CandidateAlreadyConsumed)
        ));
        assert_eq!(count_candidate_reuse_audits(&test).await, 1);
    }

    #[tokio::test]
    #[ignore = "requires an isolated migrated PostgreSQL database via STAR_MEMORY_OWNER_TEST_DATABASE_URL"]
    async fn concurrent_promotions_consume_a_candidate_once() {
        let test = pg_test_case().await;
        let first = new_request_case(&test.case, [0x71; 32], [0x72; 32]);
        let second = new_request_case(&test.case, [0x73; 32], [0x74; 32]);

        let (first_result, second_result) = tokio::join!(
            test.repository.append_confirmed_preference(
                &first.authorization,
                &first.confirmation,
                &first.revision,
            ),
            test.repository.append_confirmed_preference(
                &second.authorization,
                &second.confirmation,
                &second.revision,
            ),
        );
        assert_ne!(first_result.is_ok(), second_result.is_ok());
        assert!(
            matches!(
                first_result,
                Err(MemoryOwnerStorageError::CandidateAlreadyConsumed)
            ) || matches!(
                second_result,
                Err(MemoryOwnerStorageError::CandidateAlreadyConsumed)
            )
        );
        assert_eq!(count_candidate_reuse_audits(&test).await, 1);
    }
}
