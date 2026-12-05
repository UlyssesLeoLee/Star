// SPDX-License-Identifier: MIT OR Apache-2.0
/*
@cypher schema=1 source_sha256=9e37f409ad1834b997857fe1bcafbf89efd397bb7a4c0d4a85b46d1766857795
MERGE (self:File {path:"crates/star-memory/src/contracts.rs"})
MERGE (scope_kind:Type {id:"crates/star-memory/src/contracts.rs::MemoryScopeKind"})
MERGE (scope_kind_all:Variable {id:"crates/star-memory/src/contracts.rs::MemoryScopeKind::ALL"})
MERGE (scope:Type {id:"crates/star-memory/src/contracts.rs::PersistentMemoryScope"})
MERGE (home_tenant_anchor:Type {id:"crates/star-memory/src/contracts.rs::IdentityHomeTenantAnchorV1"})
MERGE (memory_kind:Type {id:"crates/star-memory/src/contracts.rs::MemoryKind"})
MERGE (owner_kind:Type {id:"crates/star-memory/src/contracts.rs::ResourceOwnerKind"})
MERGE (actor_kind:Type {id:"crates/star-memory/src/contracts.rs::MemoryActorKind"})
MERGE (capability:Type {id:"crates/star-memory/src/contracts.rs::OwnerCapability"})
MERGE (decision:Type {id:"crates/star-memory/src/contracts.rs::AuthorizationDecision"})
MERGE (auth_receipt:Type {id:"crates/star-memory/src/contracts.rs::OwnerAuthorizationReceiptV1"})
MERGE (source_ref:Type {id:"crates/star-memory/src/contracts.rs::MemorySourceRefV1"})
MERGE (memory_ref:Type {id:"crates/star-memory/src/contracts.rs::MemoryRefV1"})
MERGE (candidate_state:Type {id:"crates/star-memory/src/contracts.rs::MemoryCandidateState"})
MERGE (candidate:Type {id:"crates/star-memory/src/contracts.rs::MemoryCandidateV1"})
MERGE (record_state:Type {id:"crates/star-memory/src/contracts.rs::MemoryRecordState"})
MERGE (revision:Type {id:"crates/star-memory/src/contracts.rs::MemoryRevisionV1"})
MERGE (revision_shape:Symbol {id:"crates/star-memory/src/contracts.rs::MemoryRevisionV1.validates_user_global_preference_shape",kind:"method"})
MERGE (operation:Type {id:"crates/star-memory/src/contracts.rs::MemoryOperation"})
MERGE (operation_receipt:Type {id:"crates/star-memory/src/contracts.rs::MemoryOperationReceiptV1"})
MERGE (profile_pin:Type {id:"crates/star-memory/src/contracts.rs::ExecutionProfilePinV1"})
MERGE (bounds:Type {id:"crates/star-memory/src/contracts.rs::MemoryRetrievalBoundsV1"})
MERGE (snapshot_state:Type {id:"crates/star-memory/src/contracts.rs::RunMemorySnapshotState"})
MERGE (snapshot:Type {id:"crates/star-memory/src/contracts.rs::RunMemorySnapshotV1"})
MERGE (test_user_global_shape:Symbol {id:"crates/star-memory/src/contracts.rs::tests::user_global_preference_shape_is_actor_scoped_and_receipt_free",kind:"test"})
MERGE (self)-[:DEFINES]->(scope_kind)
MERGE (self)-[:DEFINES]->(scope)
MERGE (self)-[:DEFINES]->(home_tenant_anchor)
MERGE (self)-[:DEFINES]->(memory_kind)
MERGE (self)-[:DEFINES]->(owner_kind)
MERGE (self)-[:DEFINES]->(actor_kind)
MERGE (self)-[:DEFINES]->(capability)
MERGE (self)-[:DEFINES]->(decision)
MERGE (self)-[:DEFINES]->(auth_receipt)
MERGE (self)-[:DEFINES]->(source_ref)
MERGE (self)-[:DEFINES]->(memory_ref)
MERGE (self)-[:DEFINES]->(candidate_state)
MERGE (self)-[:DEFINES]->(candidate)
MERGE (self)-[:DEFINES]->(record_state)
MERGE (self)-[:DEFINES]->(revision)
MERGE (self)-[:DEFINES]->(revision_shape)
MERGE (self)-[:DEFINES]->(operation)
MERGE (self)-[:DEFINES]->(operation_receipt)
MERGE (self)-[:DEFINES]->(profile_pin)
MERGE (self)-[:DEFINES]->(bounds)
MERGE (self)-[:DEFINES]->(snapshot_state)
MERGE (self)-[:DEFINES]->(snapshot)
MERGE (revision_shape)-[:USES_TYPE]->(scope)
MERGE (revision_shape)-[:USES_TYPE]->(memory_kind)
MERGE (revision_shape)-[:USES_TYPE]->(record_state)
MERGE (test_user_global_shape)-[:TESTS]->(revision_shape)
MERGE (scope_kind)-[:CONTAINS]->(scope_kind_all)
MERGE (test_scope:Symbol {id:"crates/star-memory/src/contracts.rs::tests::persistent_scope_axis_has_exactly_six_values",kind:"test"})
MERGE (test_kind:Symbol {id:"crates/star-memory/src/contracts.rs::tests::memory_kind_uses_stable_snake_case",kind:"test"})
MERGE (test_task_card:Symbol {id:"crates/star-memory/src/contracts.rs::tests::task_card_scope_carries_the_required_product_parent_chain",kind:"test"})
MERGE (serde_to_string:Symbol {id:"crates/star-memory/src/contracts.rs::serde_json::to_string",kind:"function"})
MERGE (serde_to_value:Symbol {id:"crates/star-memory/src/contracts.rs::serde_json::to_value",kind:"function"})
MERGE (uuid_from_u128:Symbol {id:"crates/star-memory/src/contracts.rs::uuid::Uuid::from_u128",kind:"function"})
MERGE (result_unwrap:Symbol {id:"crates/star-memory/src/contracts.rs::std::result::Result::unwrap",kind:"method"})
MERGE (self)-[:DEFINES]->(test_scope)
MERGE (self)-[:DEFINES]->(test_kind)
MERGE (self)-[:DEFINES]->(test_task_card)
MERGE (test_scope)-[:TESTS]->(scope_kind)
MERGE (test_kind)-[:TESTS]->(memory_kind)
MERGE (test_kind)-[:CALLS]->(serde_to_string)
MERGE (test_kind)-[:CALLS]->(result_unwrap)
MERGE (test_task_card)-[:TESTS]->(scope)
MERGE (test_task_card)-[:CALLS]->(serde_to_value)
MERGE (test_task_card)-[:CALLS]->(uuid_from_u128)
MERGE (test_task_card)-[:CALLS]->(result_unwrap)
@endcypher
*/

use serde::{Deserialize, Serialize};
use uuid::Uuid;

/// Exactly the six persistent, independently authorized memory scopes.
#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum MemoryScopeKind {
    TaskCard,
    Canvas,
    Worktree,
    Lane,
    Project,
    UserGlobal,
}

impl MemoryScopeKind {
    pub const ALL: [Self; 6] = [
        Self::TaskCard,
        Self::Canvas,
        Self::Worktree,
        Self::Lane,
        Self::Project,
        Self::UserGlobal,
    ];
}

/// Canonical source-owner identity plus the parentage required by the product model.
/// Run snapshots deliberately have no variant here.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(tag = "scope_kind", rename_all = "snake_case")]
pub enum PersistentMemoryScope {
    TaskCard {
        task_card_id: Uuid,
        branch_id: Uuid,
        worktree_id: Uuid,
        lane_id: Uuid,
        project_id: Uuid,
    },
    Canvas {
        canvas_id: Uuid,
        lane_id: Uuid,
        worktree_id: Option<Uuid>,
    },
    Worktree {
        worktree_id: Uuid,
        lane_id: Uuid,
        checkout_generation: Uuid,
    },
    Lane {
        lane_id: Uuid,
        project_id: Uuid,
    },
    Project {
        project_id: Uuid,
    },
    UserGlobal {
        actor_id: Uuid,
    },
}

/// Identity-owner fact used only to anchor actor-global storage to the actor's
/// immutable personal tenant. It is not an authorization grant.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
pub struct IdentityHomeTenantAnchorV1 {
    pub contract_version: u16,
    pub actor_id: Uuid,
    pub home_tenant_id: Uuid,
    pub generation: u64,
}

impl IdentityHomeTenantAnchorV1 {
    /// Check that the anchor fields match the requested actor-global scope.
    ///
    /// This checks shape and actor equality only. It does not authenticate the
    /// anchor's source, prove current session identity, or grant authorization.
    pub fn validates_user_global_scope(
        &self,
        scope: &PersistentMemoryScope,
        actor_id: Uuid,
    ) -> bool {
        !actor_id.is_nil()
            && !self.home_tenant_id.is_nil()
            && self.contract_version == 1
            && self.generation > 0
            && self.actor_id == actor_id
            && matches!(scope, PersistentMemoryScope::UserGlobal { actor_id: scope_actor } if *scope_actor == actor_id)
    }
}

/// Memory semantics are independent from the owning scope and its ACL.
#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum MemoryKind {
    Semantic,
    Episodic,
    User,
    Workflow,
    KnowledgeReference,
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum ResourceOwnerKind {
    Project,
    TaskCard,
    Canvas,
    Worktree,
    Lane,
    Actor,
    Branch,
    Run,
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum MemoryActorKind {
    Human,
    Agent,
    Service,
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum OwnerCapability {
    Read,
    Propose,
    Write,
    Review,
    Forget,
    Consume,
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum AuthorizationDecision {
    Allow,
    Deny,
}

/// Data shape for a versioned owner-local authorization/currentness receipt.
///
/// Deserializing or matching these fields does not prove owner origin or
/// currentness. Consumers must verify the owner-provided receipt independently.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
pub struct OwnerAuthorizationReceiptV1 {
    pub contract_version: u16,
    pub receipt_id: Uuid,
    pub request_id: Uuid,
    pub owner_kind: ResourceOwnerKind,
    pub owner_id: Uuid,
    pub resource_id: Uuid,
    pub actor_id: Uuid,
    pub actor_kind: MemoryActorKind,
    pub capability: OwnerCapability,
    pub decision: AuthorizationDecision,
    pub resource_revision: u64,
    pub authorization_generation: u64,
    pub policy_version: Option<String>,
    pub issued_at_ms: i64,
    pub valid_until_ms: Option<i64>,
    pub revalidation_handle: Option<String>,
    pub integrity_reference: String,
}

/// Minimal source lineage; it stores no source body or copied ACL.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
pub struct MemorySourceRefV1 {
    pub owner_kind: ResourceOwnerKind,
    pub owner_id: Uuid,
    pub resource_id: Uuid,
    pub source_revision: u64,
    pub source_generation: u64,
    pub source_digest: [u8; 32],
    pub owner_receipt_id: Uuid,
}

/// Immutable reference used by a Run snapshot; content and ACL remain outside it.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
pub struct MemoryRefV1 {
    pub memory_id: Uuid,
    pub memory_revision: u64,
    pub content_digest: [u8; 32],
    pub scope: PersistentMemoryScope,
    pub kind: MemoryKind,
    pub lineage_digest: [u8; 32],
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum MemoryCandidateState {
    PendingReview,
    Approved,
    Rejected,
    Expired,
    Conflict,
}

/// Temporary proposal metadata. Candidate content is bounded Work data owned by Memory Owner.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
pub struct MemoryCandidateV1 {
    pub contract_version: u16,
    pub candidate_id: Uuid,
    pub proposer_id: Uuid,
    pub proposer_kind: MemoryActorKind,
    pub target_scope: PersistentMemoryScope,
    pub kind: MemoryKind,
    pub source_refs: Vec<MemorySourceRefV1>,
    /// Opaque encrypted payload reference managed by the Memory Owner.
    pub payload_reference: String,
    pub payload_bytes: u32,
    pub content_digest: [u8; 32],
    pub policy_version: String,
    pub expires_at_ms: i64,
    pub state: MemoryCandidateState,
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum MemoryRecordState {
    Active,
    Stale,
    Conflict,
    Forgotten,
}

/// Append-only accepted revision metadata; payload is held by the Memory Owner.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
pub struct MemoryRevisionV1 {
    pub contract_version: u16,
    pub memory_id: Uuid,
    pub revision: u64,
    pub scope: PersistentMemoryScope,
    pub kind: MemoryKind,
    pub state: MemoryRecordState,
    /// Opaque encrypted payload reference managed by the Memory Owner.
    pub payload_reference: String,
    pub content_digest: [u8; 32],
    pub source_refs: Vec<MemorySourceRefV1>,
    pub policy_version: String,
    pub expires_at_ms: Option<i64>,
    pub proposer_id: Uuid,
    pub approver_id: Uuid,
    pub owner_receipt_ids: Vec<Uuid>,
    pub created_at_ms: i64,
}

impl MemoryRevisionV1 {
    /// Check the shape of the first actor-global generic-preference slice.
    ///
    /// This does not prove human origin, Identity-owner provenance, or current
    /// authorization. Callers must obtain and verify those facts separately.
    pub fn validates_user_global_preference_shape(&self, actor_id: Uuid) -> bool {
        !actor_id.is_nil()
            && self.contract_version == 1
            && !self.memory_id.is_nil()
            && self.revision > 0
            && self.kind == MemoryKind::User
            && self.state == MemoryRecordState::Active
            && self.proposer_id == actor_id
            && self.approver_id == actor_id
            && self.source_refs.is_empty()
            && self.owner_receipt_ids.is_empty()
            && self.expires_at_ms.is_none()
            && !self.payload_reference.trim().is_empty()
            && !self.policy_version.trim().is_empty()
            && self.created_at_ms > 0
            && matches!(
                &self.scope,
                PersistentMemoryScope::UserGlobal { actor_id: scope_actor }
                    if *scope_actor == actor_id
            )
    }
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum MemoryOperation {
    Propose,
    ApprovePromote,
    Reject,
    Revise,
    Forget,
    ApplySourceEvent,
    Retrieve,
}

/// Stable owner-local command receipt identity for idempotent replay and reconciliation.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
pub struct MemoryOperationReceiptV1 {
    pub contract_version: u16,
    pub operation: MemoryOperation,
    pub request_id: Uuid,
    pub request_digest: [u8; 32],
    pub receipt_id: Uuid,
    pub owner_revision: u64,
    pub result_digest: [u8; 32],
    pub committed_at_ms: i64,
}

#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
pub struct ExecutionProfilePinV1 {
    pub profile_id: Uuid,
    pub profile_version: u64,
    pub profile_digest: [u8; 32],
}

/// Explicit resource ceilings; absent or zero ceilings cannot be treated as unlimited.
#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
pub struct MemoryRetrievalBoundsV1 {
    pub max_scopes: u32,
    pub max_hits: u32,
    pub max_item_bytes: u32,
    pub max_tokens: u32,
    pub max_context_bytes: u32,
    pub max_retrieval_concurrency: u32,
    pub max_queue_depth: u32,
    pub deadline_ms: u32,
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum RunMemorySnapshotState {
    Assembling,
    Pinned,
    Consuming,
    CancelRequested,
    Draining,
    Complete,
    Cancelled,
    Partial,
    Unknown,
}

/// Run-owned exact memory pin. It is not a persistent memory scope or an ACL grant.
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
pub struct RunMemorySnapshotV1 {
    pub contract_version: u16,
    pub snapshot_id: Uuid,
    pub run_id: Uuid,
    pub actor_id: Uuid,
    pub task_context_identity: Uuid,
    pub scope_allowlist: Vec<PersistentMemoryScope>,
    pub exact_memory_refs: Vec<MemoryRefV1>,
    pub owner_receipt_ids: Vec<Uuid>,
    pub profile: ExecutionProfilePinV1,
    pub retrieval_bounds: MemoryRetrievalBoundsV1,
    pub generation: u64,
    pub created_at_ms: i64,
    pub state: RunMemorySnapshotState,
    pub consumed_memory_ids: Vec<Uuid>,
    pub cancellation_receipt_id: Option<Uuid>,
}

#[cfg(test)]
mod tests {
    use super::{
        IdentityHomeTenantAnchorV1, MemoryKind, MemoryRecordState, MemoryRevisionV1,
        MemoryScopeKind, PersistentMemoryScope,
    };
    use uuid::Uuid;

    #[test]
    fn persistent_scope_axis_has_exactly_six_values() {
        assert_eq!(
            MemoryScopeKind::ALL,
            [
                MemoryScopeKind::TaskCard,
                MemoryScopeKind::Canvas,
                MemoryScopeKind::Worktree,
                MemoryScopeKind::Lane,
                MemoryScopeKind::Project,
                MemoryScopeKind::UserGlobal,
            ]
        );
    }

    #[test]
    fn memory_kind_uses_stable_snake_case() {
        assert_eq!(
            serde_json::to_string(&MemoryKind::KnowledgeReference).unwrap(),
            "\"knowledge_reference\""
        );
    }

    #[test]
    fn task_card_scope_carries_the_required_product_parent_chain() {
        let task_card_id = Uuid::from_u128(1);
        let branch_id = Uuid::from_u128(2);
        let worktree_id = Uuid::from_u128(3);
        let lane_id = Uuid::from_u128(4);
        let project_id = Uuid::from_u128(5);
        let scope = PersistentMemoryScope::TaskCard {
            task_card_id,
            branch_id,
            worktree_id,
            lane_id,
            project_id,
        };
        let value = serde_json::to_value(scope).unwrap();

        assert_eq!(value["scope_kind"], "task_card");
        assert_eq!(value["task_card_id"], task_card_id.to_string());
        assert_eq!(value["branch_id"], branch_id.to_string());
        assert_eq!(value["worktree_id"], worktree_id.to_string());
        assert_eq!(value["lane_id"], lane_id.to_string());
        assert_eq!(value["project_id"], project_id.to_string());
    }

    #[test]
    fn home_tenant_anchor_only_validates_its_own_user_global_actor() {
        let actor_id = Uuid::from_u128(9);
        let anchor = IdentityHomeTenantAnchorV1 {
            contract_version: 1,
            actor_id,
            home_tenant_id: Uuid::from_u128(10),
            generation: 1,
        };
        let own_scope = PersistentMemoryScope::UserGlobal { actor_id };
        let other_actor_scope = PersistentMemoryScope::UserGlobal {
            actor_id: Uuid::from_u128(11),
        };
        let shared_scope = PersistentMemoryScope::Project {
            project_id: Uuid::from_u128(12),
        };

        assert!(anchor.validates_user_global_scope(&own_scope, actor_id));
        assert!(!anchor.validates_user_global_scope(&other_actor_scope, actor_id));
        assert!(!anchor.validates_user_global_scope(&shared_scope, actor_id));
        assert!(!anchor.validates_user_global_scope(&own_scope, Uuid::nil()));
        assert!(
            !IdentityHomeTenantAnchorV1 {
                home_tenant_id: Uuid::nil(),
                ..anchor.clone()
            }
            .validates_user_global_scope(&own_scope, actor_id)
        );
        assert!(
            !IdentityHomeTenantAnchorV1 {
                generation: 0,
                ..anchor.clone()
            }
            .validates_user_global_scope(&own_scope, actor_id)
        );
        assert!(
            !IdentityHomeTenantAnchorV1 {
                contract_version: 2,
                ..anchor
            }
            .validates_user_global_scope(&own_scope, actor_id)
        );
    }

    fn user_global_preference_revision(actor_id: Uuid) -> MemoryRevisionV1 {
        MemoryRevisionV1 {
            contract_version: 1,
            memory_id: Uuid::from_u128(21),
            revision: 1,
            scope: PersistentMemoryScope::UserGlobal { actor_id },
            kind: MemoryKind::User,
            state: MemoryRecordState::Active,
            payload_reference: "opaque://memory-payload/1".to_string(),
            content_digest: [7; 32],
            source_refs: Vec::new(),
            policy_version: "user-global-v1".to_string(),
            expires_at_ms: None,
            proposer_id: actor_id,
            approver_id: actor_id,
            owner_receipt_ids: Vec::new(),
            created_at_ms: 1,
        }
    }

    #[test]
    fn user_global_preference_shape_is_actor_scoped_and_receipt_free() {
        let actor_id = Uuid::from_u128(22);
        let revision = user_global_preference_revision(actor_id);

        assert!(revision.validates_user_global_preference_shape(actor_id));
        assert!(!revision.validates_user_global_preference_shape(Uuid::from_u128(23)));
        assert!(!revision.validates_user_global_preference_shape(Uuid::nil()));

        let mut invalid = revision.clone();
        invalid.scope = PersistentMemoryScope::Project {
            project_id: Uuid::from_u128(24),
        };
        assert!(!invalid.validates_user_global_preference_shape(actor_id));

        let mut invalid = revision.clone();
        invalid.kind = MemoryKind::Semantic;
        assert!(!invalid.validates_user_global_preference_shape(actor_id));

        let mut invalid = revision.clone();
        invalid.proposer_id = Uuid::from_u128(25);
        assert!(!invalid.validates_user_global_preference_shape(actor_id));

        let mut invalid = revision.clone();
        invalid.expires_at_ms = Some(2);
        assert!(!invalid.validates_user_global_preference_shape(actor_id));

        let mut invalid = revision.clone();
        invalid.owner_receipt_ids.push(Uuid::from_u128(26));
        assert!(!invalid.validates_user_global_preference_shape(actor_id));

        let mut invalid = revision;
        invalid.source_refs.push(super::MemorySourceRefV1 {
            owner_kind: super::ResourceOwnerKind::Project,
            owner_id: Uuid::from_u128(27),
            resource_id: Uuid::from_u128(28),
            source_revision: 1,
            source_generation: 1,
            source_digest: [8; 32],
            owner_receipt_id: Uuid::from_u128(29),
        });
        assert!(!invalid.validates_user_global_preference_shape(actor_id));
    }
}
