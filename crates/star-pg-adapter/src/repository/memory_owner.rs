/*
@cypher schema=1 source_sha256=eca5d2e9676e44f4f06a339b4b32160954cae240a4dc1a08761669dd3c618a8c
MERGE (self:File {path:"crates/star-pg-adapter/src/repository/memory_owner.rs"})
MERGE (repository:Type {id:"crates/star-pg-adapter/src/repository/memory_owner.rs::PgMemoryOwnerRepository",kind:"struct"})
MERGE (authorization:Type {id:"crates/star-pg-adapter/src/repository/memory_owner.rs::VerifiedUserGlobalAuthorization",kind:"struct"})
MERGE (confirmation:Type {id:"crates/star-pg-adapter/src/repository/memory_owner.rs::VerifiedHumanPreferenceConfirmation",kind:"struct"})
MERGE (append:Symbol {id:"crates/star-pg-adapter/src/repository/memory_owner.rs::PgMemoryOwnerRepository.append_confirmed_preference",kind:"method"})
MERGE (validate:Symbol {id:"crates/star-pg-adapter/src/repository/memory_owner.rs::VerifiedUserGlobalAuthorization.validates_confirmation",kind:"method"})
MERGE (findReplay:Symbol {id:"crates/star-pg-adapter/src/repository/memory_owner.rs::find_replay",kind:"function"})
MERGE (setScope:Symbol {id:"crates/star-pg-adapter/src/repository/memory_owner.rs::set_memory_owner_scope",kind:"function"})
MERGE (userGlobalShape:Symbol {id:"crates/star-memory/src/contracts.rs::MemoryRevisionV1.validates_user_global_preference_shape",kind:"method"})
MERGE (rlsContext:Config {id:"postgres.app.actor_id/app.tenant_id",kind:"transaction_local_session_context"})
MERGE (self)-[:DEFINES]->(repository)
MERGE (self)-[:DEFINES]->(authorization)
MERGE (self)-[:DEFINES]->(confirmation)
MERGE (self)-[:DEFINES]->(append)
MERGE (self)-[:DEFINES]->(validate)
MERGE (self)-[:DEFINES]->(findReplay)
MERGE (self)-[:DEFINES]->(setScope)
MERGE (append)-[:READS]->(candidate:Table {id:"memory.user_global_candidate"})
MERGE (append)-[:READS]->(receipt:Table {id:"memory.user_global_operation_receipt"})
MERGE (append)-[:READS]->(revision:Table {id:"memory.user_global_preference_revision"})
MERGE (append)-[:WRITES]->(receipt)
MERGE (append)-[:WRITES]->(revision)
MERGE (append)-[:READS]->(kindCatalog:Table {id:"memory.lookup_memory_kind"})
MERGE (append)-[:READS]->(operationCatalog:Table {id:"memory.lookup_user_global_operation"})
MERGE (append)-[:CALLS]->(validate)
MERGE (append)-[:CALLS]->(findReplay)
MERGE (append)-[:CALLS]->(setScope)
MERGE (validate)-[:CALLS]->(userGlobalShape)
MERGE (findReplay)-[:READS]->(receipt)
MERGE (setScope)-[:WRITES]->(rlsContext)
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
use sqlx::{PgPool, Postgres, Row, Transaction, postgres::PgRow};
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
    valid_until_ms: Option<i64>,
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
            && self.issued_at_ms <= now_ms
            && self.valid_until_ms.is_none_or(|deadline| deadline > now_ms)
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

        if let Some(receipt) = find_replay(&mut transaction, authorization, revision).await? {
            transaction.commit().await?;
            return Ok(receipt);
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
            || candidate_expires_at_ms <= now_ms
            || candidate_created_by != authorization.actor_id
            || candidate_kind != USER_MEMORY_KIND_CODE
            || candidate_kind_version != memory_kind_version
            || candidate_kind_generation != memory_kind_generation
        {
            return Err(MemoryOwnerStorageError::CandidateUnavailable);
        }

        let memory_lock = format!(
            "memory-user-global-revision:{}:{}:{}",
            authorization.home_tenant_id, authorization.actor_id, revision.memory_id
        );
        sqlx::query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))")
            .bind(memory_lock)
            .execute(&mut *transaction)
            .await?;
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
