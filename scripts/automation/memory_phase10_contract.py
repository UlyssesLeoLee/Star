#!/usr/bin/env python3
# SPDX-License-Identifier: MIT OR Apache-2.0
# @cypher schema=1 source_sha256=a87973e757dc53466e8139fc816670638a9f876c669afaec6bbf56b6b12b3da7
# MERGE (self:File {path:"scripts/automation/memory_phase10_contract.py"})
# MERGE (apply:Symbol {id:"scripts/automation/memory_phase10_contract.py::apply_contract",kind:"function"})
# MERGE (main:Symbol {id:"scripts/automation/memory_phase10_contract.py::main",kind:"function"})
# MERGE (source:Config {id:"scripts/automation/memory_phase10_contract.py::CONTRACT_SOURCE",kind:"template"})
# MERGE (path:Type {id:"pathlib.Path"})
# MERGE (parser:Type {id:"argparse.ArgumentParser"})
# MERGE (resolve:Symbol {id:"scripts/automation/memory_phase10_contract.py::Path.resolve",kind:"method"})
# MERGE (is_file:Symbol {id:"scripts/automation/memory_phase10_contract.py::Path.is_file",kind:"method"})
# MERGE (exists:Symbol {id:"scripts/automation/memory_phase10_contract.py::Path.exists",kind:"method"})
# MERGE (read_text:Symbol {id:"scripts/automation/memory_phase10_contract.py::Path.read_text",kind:"method"})
# MERGE (write_text:Symbol {id:"scripts/automation/memory_phase10_contract.py::Path.write_text",kind:"method"})
# MERGE (count:Symbol {id:"scripts/automation/memory_phase10_contract.py::str.count",kind:"method"})
# MERGE (replace:Symbol {id:"scripts/automation/memory_phase10_contract.py::str.replace",kind:"method"})
# MERGE (print:Symbol {id:"scripts/automation/memory_phase10_contract.py::print",kind:"function"})
# MERGE (parser_constructor:Symbol {id:"scripts/automation/memory_phase10_contract.py::ArgumentParser",kind:"constructor"})
# MERGE (add_argument:Symbol {id:"scripts/automation/memory_phase10_contract.py::ArgumentParser.add_argument",kind:"method"})
# MERGE (parse_args:Symbol {id:"scripts/automation/memory_phase10_contract.py::ArgumentParser.parse_args",kind:"method"})
# MERGE (system_exit:Type {id:"builtins.SystemExit"})
# MERGE (self)-[:DEFINES]->(apply)
# MERGE (self)-[:DEFINES]->(main)
# MERGE (self)-[:DEFINES]->(source)
# MERGE (main)-[:CALLS]->(apply)
# MERGE (main)-[:CALLS]->(parser_constructor)
# MERGE (main)-[:CALLS]->(add_argument)
# MERGE (main)-[:CALLS]->(parse_args)
# MERGE (main)-[:CALLS]->(system_exit)
# MERGE (apply)-[:CALLS]->(resolve)
# MERGE (apply)-[:CALLS]->(is_file)
# MERGE (apply)-[:CALLS]->(exists)
# MERGE (apply)-[:CALLS]->(read_text)
# MERGE (apply)-[:CALLS]->(write_text)
# MERGE (apply)-[:CALLS]->(count)
# MERGE (apply)-[:CALLS]->(replace)
# MERGE (apply)-[:CALLS]->(print)
# MERGE (apply)-[:USES]->(source)
# MERGE (main)-[:USES_TYPE]->(path)
# MERGE (apply)-[:USES_TYPE]->(path)
# MERGE (main)-[:USES_TYPE]->(parser)
# @endcypher
"""Generate the first versioned Memory Phase 10 Rust contract slice."""

from __future__ import annotations

import argparse
from pathlib import Path


CONTRACT_SOURCE = r'''// SPDX-License-Identifier: MIT OR Apache-2.0
/*
__CGG_CYPHER_START__ schema=1
MERGE (self:File {path:"crates/star-memory/src/contracts.rs"})
MERGE (scope_kind:Type {id:"crates/star-memory/src/contracts.rs::MemoryScopeKind"})
MERGE (scope_kind_all:Variable {id:"crates/star-memory/src/contracts.rs::MemoryScopeKind::ALL"})
MERGE (scope:Type {id:"crates/star-memory/src/contracts.rs::PersistentMemoryScope"})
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
MERGE (operation:Type {id:"crates/star-memory/src/contracts.rs::MemoryOperation"})
MERGE (operation_receipt:Type {id:"crates/star-memory/src/contracts.rs::MemoryOperationReceiptV1"})
MERGE (profile_pin:Type {id:"crates/star-memory/src/contracts.rs::ExecutionProfilePinV1"})
MERGE (bounds:Type {id:"crates/star-memory/src/contracts.rs::MemoryRetrievalBoundsV1"})
MERGE (snapshot_state:Type {id:"crates/star-memory/src/contracts.rs::RunMemorySnapshotState"})
MERGE (snapshot:Type {id:"crates/star-memory/src/contracts.rs::RunMemorySnapshotV1"})
MERGE (self)-[:DEFINES]->(scope_kind)
MERGE (self)-[:DEFINES]->(scope)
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
MERGE (self)-[:DEFINES]->(operation)
MERGE (self)-[:DEFINES]->(operation_receipt)
MERGE (self)-[:DEFINES]->(profile_pin)
MERGE (self)-[:DEFINES]->(bounds)
MERGE (self)-[:DEFINES]->(snapshot_state)
MERGE (self)-[:DEFINES]->(snapshot)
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
__CGG_CYPHER_END__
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

/// Versioned reference to an owner-local authorization and currentness decision.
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
    use super::{MemoryKind, MemoryScopeKind, PersistentMemoryScope};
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
}
'''


def apply_contract(root: Path) -> None:
    root = root.resolve()
    library_path = root / "crates" / "star-memory" / "src" / "lib.rs"
    contract_path = root / "crates" / "star-memory" / "src" / "contracts.rs"
    if not library_path.is_file():
        raise FileNotFoundError(f"expected existing crate file: {library_path}")
    if contract_path.exists():
        raise FileExistsError(f"refusing to overwrite existing contract file: {contract_path}")

    library = library_path.read_text(encoding="utf-8")
    module_anchor = "mod long_term;\n"
    if library.count(module_anchor) != 1 or "pub mod contracts;" in library:
        raise RuntimeError("star-memory module declarations changed; inspect before applying")
    spdx_anchor = "// SPDX-License-Identifier: MIT OR Apache-2.0\n"
    if library.count(spdx_anchor) != 1 or "@" + "cypher schema=1" in library:
        raise RuntimeError("star-memory library header changed; inspect before applying")

    contract_source = CONTRACT_SOURCE.replace("__CGG_CYPHER_START__", chr(64) + "cypher").replace(
        "__CGG_CYPHER_END__", chr(64) + "endcypher"
    )
    contract_path.write_text(contract_source, encoding="utf-8", newline="\n")
    library = library.replace(
        spdx_anchor,
        spdx_anchor
        + "/*\n"
        + chr(64)
        + "cypher schema=1\n"
        + 'MERGE (self:File {path:"crates/star-memory/src/lib.rs"})\n'
        + 'MERGE (contracts:Module {name:"contracts",type:"module",language:"rust"})\n'
        + "MERGE (self)-[:CONTAINS]->(contracts)\n"
        + chr(64)
        + "endcypher\n"
        + "*/\n",
        1,
    )
    library = library.replace(module_anchor, "pub mod contracts;\n" + module_anchor, 1)
    library_path.write_text(library, encoding="utf-8", newline="\n")
    print("generated crates/star-memory/src/contracts.rs")
    print("exported star_memory::contracts")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path.cwd(), help="isolated repository worktree")
    args = parser.parse_args()
    apply_contract(args.root)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
