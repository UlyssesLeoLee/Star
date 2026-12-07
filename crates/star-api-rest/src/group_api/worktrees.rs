//! @cypher schema=1 source_sha256=51cd1543deb3578355e0487f01d92a43b1f65522bd7d9b213bfe9833938759d6
//! Cypher structural manifest.
//! MERGE (self:File {path:"crates/star-api-rest/src/group_api/worktrees.rs"});
//! CREATE
//!   (m:Module {name:"worktrees",type:"module",language:"rust"}),
//!   (q:Class {name:"IndexQuery",type:"class"}),(c:Class {name:"IndexCursor",type:"class"}),(p:Class {name:"ManagementPlanBody",type:"class"}),(w:Class {name:"ManageWorktreeRow",type:"class"}),(i:Class {name:"PlanIdempotency",type:"class"}),(mp:Class {name:"ManagementPlanRow",type:"class"}),
//!   (rt:Function {name:"router",type:"function"}),(li:Function {name:"list_project_worktrees",type:"function"}),(lm:Function {name:"list_project_members",type:"function"}),(pl:Function {name:"create_management_plan",type:"function"}),(co:Function {name:"confirm_management_plan",type:"function"}),(au:Function {name:"authorize_worktree",type:"function"}),(cu:Function {name:"decode_cursor",type:"function"}),(ec:Function {name:"encode_cursor",type:"function"}),(rh:Function {name:"request_hash",type:"function"}),(val:Function {name:"validate_plan",type:"function"}),(rm:Function {name:"require_manager_role",type:"function"}),
//!   (self)-[:CONTAINS]->(m),(m)-[:CONTAINS]->(q),(m)-[:CONTAINS]->(c),(m)-[:CONTAINS]->(p),(m)-[:CONTAINS]->(w),(m)-[:CONTAINS]->(i),(m)-[:CONTAINS]->(mp),(m)-[:CONTAINS]->(rt),(m)-[:CONTAINS]->(li),(m)-[:CONTAINS]->(lm),(m)-[:CONTAINS]->(pl),(m)-[:CONTAINS]->(co),(m)-[:CONTAINS]->(au),(m)-[:CONTAINS]->(cu),(m)-[:CONTAINS]->(ec),(m)-[:CONTAINS]->(rh),(m)-[:CONTAINS]->(val),(m)-[:CONTAINS]->(rm),
//!   (rt)-[:CALLS]->(li),(rt)-[:CALLS]->(lm),(rt)-[:CALLS]->(pl),(rt)-[:CALLS]->(co),(li)-[:CALLS]->(cu),(li)-[:CALLS]->(ec),(pl)-[:CALLS]->(au),(pl)-[:CALLS]->(val),(pl)-[:CALLS]->(rh),(pl)-[:CALLS]->(rm),(co)-[:CALLS]->(au),(co)-[:CALLS]->(rm);
//! MATCH (lm:Function {name:"list_project_members"})
//! CREATE (va:Function {name:"validate_actor",type:"function"}),(rs:Function {name:"require_scope",type:"function"}),(st:Function {name:"set_tenant",type:"function"}),(ab:Function {name:"active_binding",type:"function"}),
//!        (lm)-[:CALLS]->(va);
//! CYPHER STRUCTURE MANIFEST ADDENDUM
//! MATCH (m:Module {name:"worktrees",type:"module"}),(rt:Function {name:"router",type:"function"});
//! CREATE (projects:Function {name:"list_authorized_projects",type:"function",language:"rust",visibility:"private",complexity:"moderate"}),(projectsQuery:Class {name:"AuthorizedProjectsQuery",type:"class",language:"rust"});
//! CREATE (m)-[:CONTAINS]->(projects),(m)-[:CONTAINS]->(projectsQuery),(rt)-[:CALLS]->(projects),(projects)-[:CALLS]->(validate_actor);
//! CYPHER STRUCTURAL MANIFEST ADDENDUM
//! MATCH (m:Module {name:"worktrees",type:"module"}),(li:Function {name:"list_project_worktrees",type:"function"}),(wp:Function {name:"worktree_projection",type:"function"}),(observerTrait:Interface {name:"WorktreeGitLockObserver",type:"interface"});
//! CREATE (observations:Function {name:"observe_git_locks",type:"function",language:"rust",visibility:"private",complexity:"moderate"}),(observe:Function {name:"observe_git_lock",type:"function",language:"rust",visibility:"private",complexity:"simple"}),(bounded:Function {name:"observe_git_lock_with_timeout",type:"function",language:"rust",visibility:"private",complexity:"moderate"}),(testModule:Module {name:"git_lock_observation_tests",type:"module",language:"rust"}),(test:Class {name:"TestGitLockObserver",type:"class",language:"rust"}),(testObserve:Function {name:"TestGitLockObserver::observe",type:"function",language:"rust"}),(query:Function {name:"query",type:"function",language:"rust",visibility:"private"}),(missing:Function {name:"missing_provider_or_runtime_returns_unknown",type:"function",language:"rust",visibility:"private"}),(unavailable:Function {name:"unavailable_provider_returns_unknown",type:"function",language:"rust",visibility:"private"}),(stale:Function {name:"stale_or_unstamped_provider_result_is_unknown",type:"function",language:"rust",visibility:"private"}),(fresh:Function {name:"fresh_provider_result_preserves_git_lock_state",type:"function",language:"rust",visibility:"private"}),(timeoutTest:Function {name:"slow_provider_times_out_to_unknown",type:"function",language:"rust",visibility:"private"}),(batchTest:Function {name:"batch_observations_preserve_order_and_unknown_missing_runtime",type:"function",language:"rust",visibility:"private"});
//! CREATE (m)-[:CONTAINS]->(observations),(m)-[:CONTAINS]->(observe),(m)-[:CONTAINS]->(bounded),(m)-[:CONTAINS]->(testModule),(testModule)-[:CONTAINS]->(test),(testModule)-[:CONTAINS]->(query),(testModule)-[:CONTAINS]->(missing),(testModule)-[:CONTAINS]->(unavailable),(testModule)-[:CONTAINS]->(stale),(testModule)-[:CONTAINS]->(fresh),(testModule)-[:CONTAINS]->(timeoutTest),(testModule)-[:CONTAINS]->(batchTest),(test)-[:HAS_METHOD]->(testObserve),(test)-[:IMPLEMENTS]->(observerTrait),(li)-[:CALLS]->(observations),(observations)-[:CALLS]->(observe),(observe)-[:CALLS]->(bounded),(bounded)-[:CALLS]->(observerTrait),(observations)-[:CALLS]->(wp),(missing)-[:CALLS]->(observe),(missing)-[:CALLS]->(observations),(unavailable)-[:CALLS]->(observe),(stale)-[:CALLS]->(observe),(fresh)-[:CALLS]->(observe),(timeoutTest)-[:CALLS]->(bounded),(batchTest)-[:CALLS]->(observations);
//! CYPHER STRUCTURE MANIFEST ADDENDUM
//! MATCH (m:Module {name:"worktrees",type:"module"});
//! CREATE (projectQueryTests:Module {name:"authorized_projects_query_tests",type:"module",language:"rust"}),(rejectsUnknown:Function {name:"rejects_unknown_project_query_fields",type:"function",language:"rust",visibility:"private",complexity:"simple"});
//! CREATE (m)-[:CONTAINS]->(projectQueryTests),(projectQueryTests)-[:CONTAINS]->(rejectsUnknown);
//! CYPHER STRUCTURAL MANIFEST ADDENDUM
//! MATCH (m:Module {name:"worktrees",type:"module"}),(co:Function {name:"confirm_management_plan",type:"function"});
//! CREATE (archiveOutcome:Class {name:"ArchiveHookOutcome",type:"class",language:"rust"}),(archiveFacts:Class {name:"ArchiveGateFacts",type:"class",language:"rust"}),(confirmContext:Class {name:"ManagementConfirmationContext",type:"class",language:"rust"}),(confirmState:Enum {name:"ManagementConfirmationState",type:"enum",language:"rust"}),(lockContext:Function {name:"lock_management_confirmation_context",type:"function",language:"rust",visibility:"private",complexity:"complex"}),(prepare:Function {name:"prepare_archive_gate_facts",type:"function",language:"rust",visibility:"private",complexity:"complex"}),(archiveGate:Function {name:"evaluate_archive_gate",type:"function",language:"rust",visibility:"private",complexity:"moderate"}),(lockState:Function {name:"hook_retention_lock_state",type:"function",language:"rust",visibility:"private",complexity:"simple"}),(fresh:Function {name:"archive_readiness_is_fresh",type:"function",language:"rust",visibility:"private",complexity:"simple"}),(factsFresh:Function {name:"archive_gate_facts_are_fresh",type:"function",language:"rust",visibility:"private",complexity:"simple"}),(projection:Function {name:"archive_hook_projection",type:"function",language:"rust",visibility:"private",complexity:"simple"}),(archiveTests:Module {name:"archive_gate_tests",type:"module",language:"rust"}),(load:Function {name:"load_verified_effective_snapshot",type:"function",language:"rust",visibility:"pub(super)"}),(archiveObserver:Interface {name:"WorktreeArchiveReadinessObserver",type:"interface",language:"rust"}),(gitLockTimeout:Function {name:"observe_git_lock_with_timeout",type:"function",language:"rust",visibility:"private"});
//! CREATE (m)-[:CONTAINS]->(archiveOutcome),(m)-[:CONTAINS]->(archiveFacts),(m)-[:CONTAINS]->(confirmContext),(m)-[:CONTAINS]->(confirmState),(m)-[:CONTAINS]->(lockContext),(m)-[:CONTAINS]->(prepare),(m)-[:CONTAINS]->(archiveGate),(m)-[:CONTAINS]->(lockState),(m)-[:CONTAINS]->(fresh),(m)-[:CONTAINS]->(factsFresh),(m)-[:CONTAINS]->(projection),(m)-[:CONTAINS]->(archiveTests),(co)-[:CALLS]->(lockContext),(co)-[:CALLS]->(prepare),(co)-[:CALLS]->(archiveGate),(co)-[:CALLS]->(projection),(co)-[:CALLS]->(factsFresh),(prepare)-[:CALLS]->(archiveObserver),(prepare)-[:CALLS]->(gitLockTimeout),(archiveGate)-[:CALLS]->(load),(archiveOutcome)-[:USES]->(projection),(archiveFacts)-[:USES]->(lockState),(factsFresh)-[:CALLS]->(fresh);
//! CYPHER STRUCTURAL MANIFEST ADDENDUM
//! MATCH (m:Module {name:"worktrees",type:"module"}),(co:Function {name:"confirm_management_plan",type:"function"}),(archiveTests:Module {name:"archive_gate_tests",type:"module"});
//! CREATE (appendEvent:Function {name:"append_archive_hook_event",type:"function",language:"rust",visibility:"private",complexity:"moderate"}),(decisionName:Function {name:"hook_decision_name",type:"function",language:"rust",visibility:"private",complexity:"simple"}),(reasonName:Function {name:"hook_reason_name",type:"function",language:"rust",visibility:"private",complexity:"simple"}),(eventTest:Function {name:"archive_hook_event_names_are_stable",type:"function",language:"rust",visibility:"private",complexity:"simple"});
//! CREATE (m)-[:CONTAINS]->(appendEvent),(m)-[:CONTAINS]->(decisionName),(m)-[:CONTAINS]->(reasonName),(archiveTests)-[:CONTAINS]->(eventTest),(co)-[:CALLS]->(appendEvent),(appendEvent)-[:CALLS]->(decisionName),(appendEvent)-[:CALLS]->(reasonName),(eventTest)-[:CALLS]->(decisionName),(eventTest)-[:CALLS]->(reasonName);
//! CYPHER STRUCTURAL MANIFEST ADDENDUM
//! MATCH (archiveTests:Module {name:"archive_gate_tests",type:"module"}),(lockState:Function {name:"hook_retention_lock_state",type:"function"}),(fresh:Function {name:"archive_readiness_is_fresh",type:"function"});
//! CREATE (lockTest:Function {name:"lock_facts_fail_closed",type:"function",language:"rust",visibility:"private",complexity:"simple"}),(freshTest:Function {name:"readiness_rejects_stale_and_future_observations",type:"function",language:"rust",visibility:"private",complexity:"simple"}),(gateFreshTest:Function {name:"archive_gate_facts_require_fresh_observations",type:"function",language:"rust",visibility:"private",complexity:"simple"});
//! CREATE (archiveTests)-[:CONTAINS]->(lockTest),(archiveTests)-[:CONTAINS]->(freshTest),(archiveTests)-[:CONTAINS]->(gateFreshTest),(lockTest)-[:CALLS]->(lockState),(freshTest)-[:CALLS]->(fresh),(gateFreshTest)-[:CALLS]->(factsFresh);
//! CYPHER STRUCTURAL MANIFEST ADDENDUM
//! MATCH (m:Module {name:"worktrees",type:"module"}),(factsFresh:Function {name:"archive_gate_facts_are_fresh"}),(archiveTests:Module {name:"archive_gate_tests"});
//! CREATE (fenceMargin:Function {name:"archive_fence_has_commit_margin",type:"function",language:"rust",visibility:"private",complexity:"simple"});
//! CREATE (fenceTest:Function {name:"admission_fence_requires_commit_margin",type:"function",language:"rust",visibility:"private",complexity:"simple"});
//! CREATE (m)-[:CONTAINS]->(fenceMargin),(factsFresh)-[:CALLS]->(fenceMargin),(archiveTests)-[:CONTAINS]->(fenceTest),(fenceTest)-[:CALLS]->(fenceMargin);
//! CYPHER STRUCTURAL MANIFEST ADDENDUM
//! MATCH (m:Module {name:"worktrees",type:"module"}),(co:Function {name:"confirm_management_plan",type:"function"}),(archiveTests:Module {name:"archive_gate_tests",type:"module"});
//! CREATE (outboxFact:Class {name:"WorktreeManagementOutboxFact",type:"class",language:"rust"}),(buildOutboxFact:Function {name:"worktree_management_outbox_fact",type:"function",language:"rust",visibility:"private",complexity:"simple"}),(shouldMutate:Function {name:"management_plan_changes_worktree",type:"function",language:"rust",visibility:"private",complexity:"simple"}),(requiresArchiveGate:Function {name:"management_plan_requires_archive_gate",type:"function",language:"rust",visibility:"private",complexity:"simple"}),(schemaVersion:Variable {name:"WORKTREE_MANAGEMENT_OUTBOX_SCHEMA_VERSION",type:"variable",language:"rust"}),(outboxTest:Function {name:"management_outbox_fact_is_versioned_and_minimal",type:"function",language:"rust",visibility:"private",complexity:"simple"}),(requestHashTest:Function {name:"management_request_hash_is_stable_and_detects_changed_requests",type:"function",language:"rust",visibility:"private",complexity:"simple"}),(ownerAssignmentTest:Function {name:"owner_assignment_does_not_emit_archive_outbox_fact",type:"function",language:"rust",visibility:"private",complexity:"simple"}),(noopTest:Function {name:"unchanged_archive_plan_preserves_worktree_version",type:"function",language:"rust",visibility:"private",complexity:"simple"}),(outboxTable:Class {name:"multica.worktree_management_outbox",type:"class",language:"sql"});
//! CREATE (m)-[:CONTAINS]->(outboxFact),(m)-[:CONTAINS]->(buildOutboxFact),(m)-[:CONTAINS]->(shouldMutate),(m)-[:CONTAINS]->(requiresArchiveGate),(m)-[:CONTAINS]->(schemaVersion),(archiveTests)-[:CONTAINS]->(outboxTest),(archiveTests)-[:CONTAINS]->(requestHashTest),(archiveTests)-[:CONTAINS]->(ownerAssignmentTest),(archiveTests)-[:CONTAINS]->(noopTest),(co)-[:CALLS]->(buildOutboxFact),(co)-[:CALLS]->(shouldMutate),(co)-[:CALLS]->(requiresArchiveGate),(buildOutboxFact)-[:USES]->(schemaVersion),(outboxTest)-[:CALLS]->(buildOutboxFact),(outboxTest)-[:USES]->(schemaVersion),(ownerAssignmentTest)-[:CALLS]->(buildOutboxFact),(requestHashTest)-[:CALLS]->(request_hash),(noopTest)-[:CALLS]->(shouldMutate),(noopTest)-[:CALLS]->(requiresArchiveGate),(co)-[:WRITES]->(outboxTable);
//! CYPHER STRUCTURAL MANIFEST ADDENDUM (P0-lane 2026-11-20: Lane 正式数据端点)
//! MATCH (m:Module {name:"worktrees",type:"module"}),(rt:Function {name:"router",type:"function"});
//! CREATE (createLane:Function {name:"create_lane",type:"function",language:"rust",visibility:"private",complexity:"moderate"}),(listLanes:Function {name:"list_project_lanes",type:"function",language:"rust",visibility:"private",complexity:"moderate"}),(getLane:Function {name:"get_lane",type:"function",language:"rust",visibility:"private",complexity:"simple"}),(updateLane:Function {name:"update_lane",type:"function",language:"rust",visibility:"private",complexity:"moderate"}),(deleteLane:Function {name:"delete_lane",type:"function",language:"rust",visibility:"private",complexity:"simple"}),(attachWt:Function {name:"attach_worktree_to_lane",type:"function",language:"rust",visibility:"private",complexity:"moderate"}),(listLaneWt:Function {name:"list_lane_worktrees",type:"function",language:"rust",visibility:"private",complexity:"moderate"}),(authorizeLane:Function {name:"authorize_lane_project",type:"function",language:"rust",visibility:"private",complexity:"moderate"}),(laneProjection:Function {name:"lane_projection",type:"function",language:"rust",visibility:"private",complexity:"simple"}),(laneWtProjection:Function {name:"lane_worktree_projection",type:"function",language:"rust",visibility:"private",complexity:"simple"}),(laneRow:Class {name:"LaneRow",type:"class",language:"rust"}),(laneWtRow:Class {name:"LaneWorktreeRow",type:"class",language:"rust"}),(laneCursor:Class {name:"LaneCursor",type:"class",language:"rust"}),(createLaneBody:Class {name:"CreateLaneBody",type:"class",language:"rust"}),(updateLaneBody:Class {name:"UpdateLaneBody",type:"class",language:"rust"}),(attachBody:Class {name:"AttachLaneWorktreeBody",type:"class",language:"rust"}),(laneTable:Class {name:"lane",type:"class",language:"sql"}),(bindingTable:Class {name:"multica.worktree_lane_binding",type:"class",language:"sql"});
//! CREATE (m)-[:CONTAINS]->(createLane),(m)-[:CONTAINS]->(listLanes),(m)-[:CONTAINS]->(getLane),(m)-[:CONTAINS]->(updateLane),(m)-[:CONTAINS]->(deleteLane),(m)-[:CONTAINS]->(attachWt),(m)-[:CONTAINS]->(listLaneWt),(m)-[:CONTAINS]->(authorizeLane),(m)-[:CONTAINS]->(laneProjection),(m)-[:CONTAINS]->(laneWtProjection),(m)-[:CONTAINS]->(laneRow),(m)-[:CONTAINS]->(laneWtRow),(m)-[:CONTAINS]->(laneCursor),(m)-[:CONTAINS]->(createLaneBody),(m)-[:CONTAINS]->(updateLaneBody),(m)-[:CONTAINS]->(attachBody);
//! CREATE (rt)-[:CALLS]->(createLane),(rt)-[:CALLS]->(listLanes),(rt)-[:CALLS]->(getLane),(rt)-[:CALLS]->(updateLane),(rt)-[:CALLS]->(deleteLane),(rt)-[:CALLS]->(attachWt),(rt)-[:CALLS]->(listLaneWt);
//! CREATE (createLane)-[:CALLS]->(authorizeLane),(listLanes)-[:CALLS]->(authorizeLane),(getLane)-[:CALLS]->(authorizeLane),(updateLane)-[:CALLS]->(authorizeLane),(deleteLane)-[:CALLS]->(authorizeLane),(attachWt)-[:CALLS]->(authorizeLane),(listLaneWt)-[:CALLS]->(authorizeLane),(authorizeLane)-[:CALLS]->(set_tenant);
//! CREATE (createLane)-[:CALLS]->(laneProjection),(listLanes)-[:CALLS]->(laneProjection),(getLane)-[:CALLS]->(laneProjection),(updateLane)-[:CALLS]->(laneProjection),(listLaneWt)-[:CALLS]->(laneWtProjection);
//! CREATE (createLane)-[:WRITES]->(laneTable),(updateLane)-[:WRITES]->(laneTable),(deleteLane)-[:WRITES]->(laneTable),(attachWt)-[:WRITES]->(bindingTable),(attachWt)-[:WRITES]->(laneTable),(listLaneWt)-[:READS]->(bindingTable),(listLanes)-[:READS]->(laneTable);
//! CYPHER STRUCTURAL MANIFEST ADDENDUM (Project Owner currentness)
//! MATCH (m:Module {name:"worktrees",type:"module"}),(li:Function {name:"list_project_worktrees",type:"function"}),(lm:Function {name:"list_project_members",type:"function"}),(projects:Function {name:"list_authorized_projects",type:"function"}),(pl:Function {name:"create_management_plan",type:"function"}),(co:Function {name:"confirm_management_plan",type:"function"}),(authorizeLane:Function {name:"authorize_lane_project",type:"function"});
//! CREATE (ownerCurrent:Function {name:"authorize_project_current",type:"function",language:"rust",visibility:"private"}),(ownerMemberLookup:Function {name:"lookup_current_project_member",type:"function",language:"rust",visibility:"private"}),(ownerError:Function {name:"map_project_owner_error",type:"function",language:"rust",visibility:"private"}),(validateCurrent:Function {name:"validate_project_currentness_receipt",type:"function",language:"rust",visibility:"private"}),(ownerRepo:Class {name:"PgProjectOwnerRepository",type:"struct",language:"rust"}),(ownerRepoAuth:Function {name:"PgProjectOwnerRepository.authorize_current",type:"function",language:"rust"}),(ownerRepoProjects:Function {name:"PgProjectOwnerRepository.list_authorized_projects",type:"function",language:"rust"}),(ownerRepoMembers:Function {name:"PgProjectOwnerRepository.list_project_members",type:"function",language:"rust"}),(ownerRepoMemberLookup:Function {name:"PgProjectOwnerRepository.lookup_project_member",type:"function",language:"rust"}),(ownerPort:Interface {name:"ProjectOwnerCurrentnessPort",type:"interface",language:"rust"}),(domainOwner:File {path:"crates/domain-project/src/project_owner.rs"}),(pgOwner:File {path:"crates/star-pg-adapter/src/repository/project_owner.rs"});
//! CREATE (m)-[:CONTAINS]->(ownerCurrent),(m)-[:CONTAINS]->(ownerMemberLookup),(m)-[:CONTAINS]->(ownerError),(self)-[:IMPORTS]->(domainOwner),(self)-[:IMPORTS]->(pgOwner),(li)-[:CALLS]->(ownerCurrent),(pl)-[:CALLS]->(ownerCurrent),(pl)-[:CALLS]->(ownerMemberLookup),(co)-[:CALLS]->(ownerCurrent),(co)-[:CALLS]->(ownerMemberLookup),(ownerCurrent)-[:CALLS]->(validateCurrent),(ownerCurrent)-[:CALLS]->(ownerRepoAuth),(ownerCurrent)-[:CALLS]->(ownerError),(ownerMemberLookup)-[:CALLS]->(ownerRepoMemberLookup),(ownerMemberLookup)-[:CALLS]->(ownerError),(projects)-[:CALLS]->(ownerRepoProjects),(projects)-[:CALLS]->(ownerError),(lm)-[:CALLS]->(ownerRepoMembers),(lm)-[:CALLS]->(ownerError),(lm)-[:CALLS]->(rm),(authorizeLane)-[:CALLS]->(ownerCurrent),(ownerRepo)-[:IMPLEMENTS]->(ownerPort);
//! CYPHER STRUCTURAL MANIFEST ADDENDUM
//! MATCH (m:Module {name:"worktrees",type:"module"}),(lm:Function {name:"list_project_members",type:"function"}),(ownerCurrent:Function {name:"authorize_project_current",type:"function"}),(ownerError:Function {name:"map_project_owner_error",type:"function"}),(rm:Function {name:"require_manager_role",type:"function"}),(validateCurrent:Function {name:"validate_project_currentness_receipt",type:"function"});
//! CREATE (membersQuery:Class {name:"ProjectMembersQuery",type:"class",language:"rust"}),(memberCursorWire:Class {name:"ProjectMemberCursorWireV1",type:"class",language:"rust"}),(decodeMemberCursor:Function {name:"decode_project_member_cursor",type:"function",language:"rust",visibility:"private"}),(encodeMemberCursor:Function {name:"encode_project_member_cursor",type:"function",language:"rust",visibility:"private"}),(writeFence:Function {name:"project_owner_write_fence_unavailable",type:"function",language:"rust",visibility:"private"}),(memberCursorTests:Module {name:"project_member_cursor_tests",type:"module",language:"rust"}),(cursorRoundTrip:Function {name:"member_cursor_round_trips_and_is_bound_to_request_scope",type:"function",language:"rust",visibility:"private"}),(cursorRejects:Function {name:"member_cursor_rejects_wrong_version_oversized_and_malformed_values",type:"function",language:"rust",visibility:"private"}),(writeFenceTest:Function {name:"project_writes_are_unavailable_without_a_resource_owner_fence",type:"function",language:"rust",visibility:"private"}),(cursorErrorsTest:Function {name:"bootstrap_and_stale_cursor_errors_are_distinct",type:"function",language:"rust",visibility:"private"}),(memberDisclosure:Function {name:"project_member_disclosure_requires_project_admin",type:"function",language:"rust",visibility:"private"}),(domainCursor:Class {name:"ProjectOwnerMemberCursorV1",type:"class",language:"rust"}),(ownerPortError:Class {name:"ProjectOwnerPortError",type:"enum",language:"rust"}),(writeFenceOrderTests:Module {name:"project_owner_write_fence_tests",type:"module",language:"rust"}),(writeFenceOrder:Function {name:"denied_owner_write_is_forbidden_before_fence_unavailable",type:"function",language:"rust",visibility:"private"});
//! CREATE (m)-[:CONTAINS]->(membersQuery),(m)-[:CONTAINS]->(memberCursorWire),(m)-[:CONTAINS]->(decodeMemberCursor),(m)-[:CONTAINS]->(encodeMemberCursor),(m)-[:CONTAINS]->(writeFence),(m)-[:CONTAINS]->(memberCursorTests),(memberCursorTests)-[:CONTAINS]->(cursorRoundTrip),(memberCursorTests)-[:CONTAINS]->(cursorRejects),(memberCursorTests)-[:CONTAINS]->(writeFenceTest),(memberCursorTests)-[:CONTAINS]->(cursorErrorsTest),(lm)-[:USES_TYPE]->(membersQuery),(lm)-[:CALLS]->(decodeMemberCursor),(lm)-[:CALLS]->(encodeMemberCursor),(decodeMemberCursor)-[:USES_TYPE]->(memberCursorWire),(decodeMemberCursor)-[:USES_TYPE]->(domainCursor),(encodeMemberCursor)-[:USES_TYPE]->(domainCursor),(ownerCurrent)-[:CALLS]->(writeFence),(ownerError)-[:HANDLES]->(ownerPortError),(cursorRoundTrip)-[:TESTS]->(decodeMemberCursor),(cursorRoundTrip)-[:TESTS]->(encodeMemberCursor),(cursorRejects)-[:TESTS]->(decodeMemberCursor),(writeFenceTest)-[:TESTS]->(writeFence),(cursorErrorsTest)-[:TESTS]->(ownerError),(memberCursorTests)-[:CONTAINS]->(memberDisclosure),(memberDisclosure)-[:TESTS]->(rm),(m)-[:CONTAINS]->(writeFenceOrderTests),(writeFenceOrderTests)-[:CONTAINS]->(writeFenceOrder),(writeFenceOrder)-[:TESTS]->(validateCurrent);
//! CYPHER STRUCTURAL MANIFEST ADDENDUM
//! MATCH (memberCursorTests:Module {name:"project_member_cursor_tests",type:"module"});
//! CREATE (pageDefault:Function {name:"member_page_default_preserves_the_bounded_historical_limit",type:"function",language:"rust",visibility:"private"});
//! CREATE (memberCursorTests)-[:CONTAINS]->(pageDefault);
//! CYPHER STRUCTURAL MANIFEST ADDENDUM
//! MATCH (m:Module {name:"worktrees",type:"module"}),(ownerMemberLookup:Function {name:"lookup_current_project_member"}),(pl:Function {name:"create_management_plan"}),(co:Function {name:"confirm_management_plan"});
//! CREATE (memberLookupQuery:Class {name:"ProjectOwnerMemberLookupQueryV1",type:"class",language:"rust"}),(memberLookupResult:Class {name:"ProjectOwnerMemberLookupResultV1",type:"class",language:"rust"});
//! CREATE (m)-[:CONTAINS]->(memberLookupQuery),(m)-[:CONTAINS]->(memberLookupResult),(ownerMemberLookup)-[:USES_TYPE]->(memberLookupQuery),(ownerMemberLookup)-[:USES_TYPE]->(memberLookupResult);
//! @endcypher

use axum::{
    Json, Router,
    extract::{Path, Query, State},
    http::{
        HeaderMap, StatusCode,
        header::{CACHE_CONTROL, VARY},
    },
    routing::{get, post},
};
use base64::{Engine as _, engine::general_purpose::URL_SAFE_NO_PAD};
use chrono::{DateTime, Utc};
use domain_hook::{
    EVENT_SCHEMA_VERSION, HookDecision, HookEventEnvelope, HookPhase, HookScope,
    RetentionLockState, evaluate as evaluate_hook,
};
use domain_project::project_owner::{
    PROJECT_OWNER_MAX_PAGE_SIZE_V1, ProjectOwnerAuthorizationQueryV1, ProjectOwnerCapabilityV1,
    ProjectOwnerCurrentnessPort, ProjectOwnerCurrentnessReceiptV1, ProjectOwnerMemberCursorV1,
    ProjectOwnerMemberListQueryV1, ProjectOwnerMemberLookupQueryV1, ProjectOwnerPortError,
    ProjectOwnerProjectListQueryV1,
};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use sqlx::{FromRow, PgPool, Transaction};
use std::{
    sync::Arc,
    time::{Duration, Instant},
};
use uuid::Uuid;

use super::{
    AuthenticatedUser, GroupApiError, GroupApiState, WorktreeArchiveReadiness,
    WorktreeArchiveReadinessQuery, WorktreeGitLockObservation, WorktreeGitLockObserver,
    WorktreeGitLockObserverError, WorktreeGitLockQuery, WorktreeIndexRow, active_binding,
    require_scope, set_tenant, validate_actor, worktree_projection,
};
use star_git_core::{checkout_branch, create_branch, list_branches, validate_branch_name};
use star_pg_adapter::repository::project_owner::PgProjectOwnerRepository;
use std::path::Path as StdPath;

#[derive(Debug, Deserialize)]
struct IndexQuery {
    limit: Option<i64>,
    cursor: Option<String>,
    owner_user_id: Option<String>,
    human_state: Option<String>,
    include_archived: Option<bool>,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct AuthorizedProjectsQuery {
    limit: Option<i64>,
    cursor: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct ProjectMembersQuery {
    limit: Option<u16>,
    cursor: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct ProjectMemberCursorWireV1 {
    version: u8,
    actor_id: Uuid,
    tenant_id: Uuid,
    project_id: Uuid,
    project_revision: u64,
    authorization_generation: u64,
    after_actor_id: Uuid,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct IndexCursor {
    project_id: Uuid,
    updated_at: DateTime<Utc>,
    worktree_id: Uuid,
    owner_user_id: Option<Uuid>,
    human_state: Option<String>,
    include_archived: bool,
}

#[derive(Debug, Deserialize, Serialize)]
struct ManagementPlanBody {
    operation: String,
    owner_user_id: Option<Uuid>,
    archived: Option<bool>,
    expected_version: i32,
    correlation_id: Option<Uuid>,
}

#[derive(Debug, Clone, FromRow)]
struct ManageWorktreeRow {
    project_id: Uuid,
    repository_id: Uuid,
    owner_user_id: Option<Uuid>,
    runtime_id: Option<Uuid>,
    archived: bool,
    version: i32,
}

struct ArchiveHookOutcome {
    event_id: Uuid,
    evaluation: domain_hook::HookEvaluation,
    duration_ms: i64,
    readiness_observed_at: DateTime<Utc>,
    admission_fence_expires_at: DateTime<Utc>,
    git_lock_observed_at: Option<DateTime<Utc>>,
}

struct ArchiveGateFacts {
    event_id: Uuid,
    event: HookEventEnvelope,
    readiness_observed_at: DateTime<Utc>,
    admission_fence_expires_at: DateTime<Utc>,
    git_lock_observed_at: Option<DateTime<Utc>>,
}

#[derive(Debug, FromRow)]
struct PlanIdempotency {
    request_hash: Vec<u8>,
    plan_response: Value,
}

#[derive(Debug)]
struct WorktreeManagementOutboxFact {
    event_type: &'static str,
    schema_version: i32,
    payload: Value,
}

const WORKTREE_MANAGEMENT_OUTBOX_SCHEMA_VERSION: i32 = 1;

fn worktree_management_outbox_fact(
    operation: &str,
    target_archived: Option<bool>,
    worktree_id: Uuid,
    plan_id: Uuid,
    before: &ManageWorktreeRow,
    after: &ManageWorktreeRow,
) -> Option<WorktreeManagementOutboxFact> {
    let (event_type, transition) =
        match (operation, target_archived, before.archived, after.archived) {
            ("set_archived", Some(true), false, true) => ("worktree.archived", "archive"),
            ("set_archived", Some(false), true, false) => ("worktree.restored", "restore"),
            _ => return None,
        };

    Some(WorktreeManagementOutboxFact {
        event_type,
        schema_version: WORKTREE_MANAGEMENT_OUTBOX_SCHEMA_VERSION,
        payload: json!({
            "worktree_id": worktree_id,
            "plan_id": plan_id,
            "transition": transition,
            "before": {
                "archived": before.archived,
                "version": before.version,
            },
            "after": {
                "archived": after.archived,
                "version": after.version,
            },
        }),
    })
}

fn management_plan_changes_worktree(
    operation: &str,
    target_owner_user_id: Option<Uuid>,
    target_archived: Option<bool>,
    current: &ManageWorktreeRow,
) -> bool {
    target_owner_user_id.is_some_and(|owner| current.owner_user_id != Some(owner))
        || (operation == "set_archived"
            && target_archived.is_some_and(|archived| current.archived != archived))
        || (operation == "assign_owner" && target_owner_user_id.is_some())
}

fn management_plan_requires_archive_gate(
    operation: &str,
    target_archived: Option<bool>,
    current: &ManageWorktreeRow,
) -> bool {
    operation == "set_archived" && target_archived == Some(true) && !current.archived
}

pub(super) fn router() -> Router<GroupApiState> {
    Router::new()
        .route("/api/v1/projects", get(list_authorized_projects))
        .route(
            "/api/v1/projects/{project_id}/worktrees",
            get(list_project_worktrees),
        )
        .route(
            "/api/v1/projects/{project_id}/members",
            get(list_project_members),
        )
        .route(
            "/api/v1/worktrees/{worktree_id}/management-plans",
            post(create_management_plan),
        )
        .route(
            "/api/v1/worktrees/{worktree_id}/management-plans/{plan_id}/confirm",
            post(confirm_management_plan),
        )
        // ── P0-lane: Lane 正式数据端点 (Project → Lane → Worktree → Branch) ──
        .route(
            "/api/v1/projects/{project_id}/lanes",
            get(list_project_lanes).post(create_lane),
        )
        .route(
            "/api/v1/projects/{project_id}/lanes/{lane_id}",
            get(get_lane).patch(update_lane).delete(delete_lane),
        )
        .route(
            "/api/v1/projects/{project_id}/lanes/{lane_id}/worktrees",
            get(list_lane_worktrees).post(attach_worktree_to_lane),
        )
        .route(
            "/api/v1/worktrees/{worktree_id}/branches",
            get(list_worktree_branches).post(create_worktree_branch),
        )
}

async fn list_authorized_projects(
    State(state): State<GroupApiState>,
    AuthenticatedUser(actor): AuthenticatedUser,
    Query(query): Query<AuthorizedProjectsQuery>,
) -> Result<impl axum::response::IntoResponse, GroupApiError> {
    validate_actor(&actor)?;
    let limit = query.limit.unwrap_or(100).clamp(1, 200);
    let cursor = query
        .cursor
        .as_deref()
        .map(Uuid::parse_str)
        .transpose()
        .map_err(|_| GroupApiError::invalid_request("invalid_project_cursor"))?;
    let owner = PgProjectOwnerRepository::new(state.resolver.pool.clone());
    let owner_query = ProjectOwnerProjectListQueryV1::new(
        actor.user_id,
        actor.tenant_id,
        cursor,
        u16::try_from(limit).map_err(|_| GroupApiError::bad_request())?,
    )
    .map_err(map_project_owner_error)?;
    let page = owner
        .list_authorized_projects(owner_query)
        .await
        .map_err(map_project_owner_error)?;
    Ok((
        [(CACHE_CONTROL, "no-store"), (VARY, "Authorization")],
        Json(json!({
            "owner_api_version": page.owner_api_version,
            "observed_at": page.observed_at,
            "projects": page.projects.into_iter().map(|project| json!({
                "project_id": project.project_id,
                "role": project.role.as_str(),
                "project_revision": project.project_revision,
                "authorization_generation": project.authorization_generation,
            })).collect::<Vec<_>>(),
            "limit": limit,
            "next_cursor": page.next_cursor.map(|id| id.to_string()),
        })),
    ))
}

async fn list_project_worktrees(
    State(state): State<GroupApiState>,
    AuthenticatedUser(actor): AuthenticatedUser,
    Path(project_id): Path<String>,
    Query(query): Query<IndexQuery>,
) -> Result<Json<Value>, GroupApiError> {
    validate_actor(&actor)?;
    let project_id = Uuid::parse_str(&project_id).map_err(|_| GroupApiError::bad_request())?;
    let limit = query.limit.unwrap_or(50).clamp(1, 100);
    let cursor = query.cursor.as_deref().map(decode_cursor).transpose()?;
    let owner_user_id = query
        .owner_user_id
        .as_deref()
        .map(Uuid::parse_str)
        .transpose()
        .map_err(|_| GroupApiError::invalid_request("invalid_owner_filter"))?;
    let include_archived = query.include_archived.unwrap_or(false);
    if cursor.as_ref().is_some_and(|value| {
        value.project_id != project_id
            || value.owner_user_id != owner_user_id
            || value.human_state.as_deref() != query.human_state.as_deref()
            || value.include_archived != include_archived
    }) {
        return Err(GroupApiError::invalid_request("cursor_filter_mismatch"));
    }

    let receipt = authorize_project_current(
        &state.resolver.pool,
        &actor,
        project_id,
        ProjectOwnerCapabilityV1::ProjectRead,
    )
    .await?;
    let role = receipt.role().ok_or_else(GroupApiError::forbidden)?;

    let mut tx = state
        .resolver
        .pool
        .begin()
        .await
        .map_err(|_| GroupApiError::internal())?;
    set_tenant(&mut tx, actor.tenant_id).await?;
    let mut rows = sqlx::query_as::<_, WorktreeIndexRow>(
        r#"
        SELECT w.id, w.name, w.repo_id, w.workspace_id, p.project_id, w.parent_id,
               w.owner_user_id, w.work_item_id, w.agent_id, w.agent_session_id, w.runtime_id,
               w.branch, w.human_state, w.machine_state, w.ahead, w.behind, w.dirty, w.health_score,
               w.last_activity, w.test_state, w.risk_count, w.locked, w.archived, w.version,
               w.pull_request_url, w.created_at, w.updated_at
        FROM worktree_canvas_worktree w
        JOIN multica.worktree_project_binding p
          ON p.tenant_id = w.tenant_id AND p.worktree_id = w.id
         AND p.project_id = w.project_id AND p.valid_to IS NULL
        WHERE w.tenant_id = $1 AND p.project_id = $2
          AND ($3::TIMESTAMPTZ IS NULL OR (w.updated_at, w.id) < ($3, $4))
          AND ($5::UUID IS NULL OR w.owner_user_id = $5)
          AND ($6::TEXT IS NULL OR w.human_state = $6)
          AND ($7::BOOLEAN OR w.archived = FALSE)
        ORDER BY w.updated_at DESC, w.id DESC
        LIMIT $8
        "#,
    )
    .bind(actor.tenant_id)
    .bind(project_id)
    .bind(cursor.as_ref().map(|value| value.updated_at))
    .bind(cursor.as_ref().map(|value| value.worktree_id))
    .bind(owner_user_id)
    .bind(query.human_state.as_deref())
    .bind(include_archived)
    .bind(limit + 1)
    .fetch_all(&mut *tx)
    .await
    .map_err(|_| GroupApiError::internal())?;
    tx.commit().await.map_err(|_| GroupApiError::internal())?;

    let has_more = rows.len() as i64 > limit;
    rows.truncate(limit as usize);
    let next_cursor = if has_more {
        let row = rows.last().ok_or_else(GroupApiError::internal)?;
        Some(encode_cursor(&IndexCursor {
            project_id,
            updated_at: row.updated_at,
            worktree_id: row.id,
            owner_user_id,
            human_state: query.human_state.clone(),
            include_archived,
        })?)
    } else {
        None
    };
    let queries = rows
        .iter()
        .map(|row| {
            row.runtime_id.map(|runtime_id| WorktreeGitLockQuery {
                tenant_id: actor.tenant_id,
                project_id: row.project_id,
                repository_id: row.repo_id,
                worktree_id: row.id,
                runtime_id,
            })
        })
        .collect();
    let observations = observe_git_locks(state.worktree_git_lock_observer.clone(), queries).await;
    let worktrees = rows
        .into_iter()
        .zip(observations)
        .map(|(row, observation)| worktree_projection(row, observation))
        .collect::<Vec<_>>();
    Ok(Json(json!({
        "project_id": project_id,
        "role": role.as_str(),
        "owner_api_version": 1,
        "project_revision": receipt.project_revision(),
        "authorization_generation": receipt.authorization_generation(),
        "authorization_observed_at": receipt.observed_at(),
        "limit": limit,
        "next_cursor": next_cursor,
        "worktrees": worktrees,
    })))
}

async fn list_project_members(
    State(state): State<GroupApiState>,
    AuthenticatedUser(actor): AuthenticatedUser,
    Path(project_id): Path<String>,
    Query(page_query): Query<ProjectMembersQuery>,
) -> Result<Json<Value>, GroupApiError> {
    validate_actor(&actor)?;
    let project_id = Uuid::parse_str(&project_id).map_err(|_| GroupApiError::bad_request())?;
    let authorization = ProjectOwnerAuthorizationQueryV1::new(
        actor.user_id,
        actor.tenant_id,
        project_id,
        ProjectOwnerCapabilityV1::ProjectRead,
    )
    .map_err(map_project_owner_error)?;
    let limit = page_query.limit.unwrap_or(PROJECT_OWNER_MAX_PAGE_SIZE_V1);
    let cursor = page_query
        .cursor
        .as_deref()
        .map(|value| decode_project_member_cursor(value, authorization))
        .transpose()?;
    let member_query = ProjectOwnerMemberListQueryV1::new(authorization, cursor, limit)
        .map_err(map_project_owner_error)?;
    let owner = PgProjectOwnerRepository::new(state.resolver.pool.clone());
    let page = owner
        .list_project_members(member_query)
        .await
        .map_err(map_project_owner_error)?;
    if !page.receipt.authorizes(&authorization) {
        return Err(GroupApiError::forbidden());
    }
    let role = page.receipt.role().ok_or_else(GroupApiError::forbidden)?;
    require_manager_role(role.as_str())?;
    let next_cursor = page
        .next_cursor
        .map(encode_project_member_cursor)
        .transpose()?;

    Ok(Json(json!({
        "project_id": project_id,
        "role": page.receipt.role().map(|role| role.as_str()),
        "owner_api_version": 1,
        "project_revision": page.receipt.project_revision(),
        "authorization_generation": page.receipt.authorization_generation(),
        "authorization_observed_at": page.receipt.observed_at(),
        "limit": limit,
        "members": page.members.into_iter().map(|member| json!({
            "user_id": member.actor_id,
            "role": member.role.as_str(),
            "authorization_generation": member.authorization_generation,
        })).collect::<Vec<_>>(),
        "next_cursor": next_cursor,
    })))
}

fn decode_project_member_cursor(
    value: &str,
    authorization: ProjectOwnerAuthorizationQueryV1,
) -> Result<ProjectOwnerMemberCursorV1, GroupApiError> {
    if value.len() > 1024 {
        return Err(GroupApiError::invalid_request(
            "invalid_project_member_cursor",
        ));
    }
    let bytes = URL_SAFE_NO_PAD
        .decode(value)
        .map_err(|_| GroupApiError::invalid_request("invalid_project_member_cursor"))?;
    let wire: ProjectMemberCursorWireV1 = serde_json::from_slice(&bytes)
        .map_err(|_| GroupApiError::invalid_request("invalid_project_member_cursor"))?;
    if wire.version != 1
        || wire.actor_id != authorization.actor_id()
        || wire.tenant_id != authorization.tenant_id()
        || wire.project_id != authorization.project_id()
    {
        return Err(GroupApiError::invalid_request(
            "invalid_project_member_cursor",
        ));
    }
    ProjectOwnerMemberCursorV1::new(
        authorization,
        wire.project_revision,
        wire.authorization_generation,
        wire.after_actor_id,
    )
    .map_err(map_project_owner_error)
}

fn encode_project_member_cursor(
    cursor: ProjectOwnerMemberCursorV1,
) -> Result<String, GroupApiError> {
    let wire = ProjectMemberCursorWireV1 {
        version: 1,
        actor_id: cursor.actor_id(),
        tenant_id: cursor.tenant_id(),
        project_id: cursor.project_id(),
        project_revision: cursor.project_revision(),
        authorization_generation: cursor.authorization_generation(),
        after_actor_id: cursor.after_actor_id(),
    };
    let bytes = serde_json::to_vec(&wire).map_err(|_| GroupApiError::internal())?;
    Ok(URL_SAFE_NO_PAD.encode(bytes))
}

async fn authorize_project_current(
    pool: &PgPool,
    actor: &super::AuthUser,
    project_id: Uuid,
    capability: ProjectOwnerCapabilityV1,
) -> Result<ProjectOwnerCurrentnessReceiptV1, GroupApiError> {
    let query = ProjectOwnerAuthorizationQueryV1::new(
        actor.user_id,
        actor.tenant_id,
        project_id,
        capability,
    )
    .map_err(map_project_owner_error)?;
    let owner = PgProjectOwnerRepository::new(pool.clone());
    let receipt = owner
        .authorize_current(query)
        .await
        .map_err(map_project_owner_error)?;
    validate_project_currentness_receipt(receipt, &query)
}

fn validate_project_currentness_receipt(
    receipt: ProjectOwnerCurrentnessReceiptV1,
    query: &ProjectOwnerAuthorizationQueryV1,
) -> Result<ProjectOwnerCurrentnessReceiptV1, GroupApiError> {
    if !receipt.authorizes(query) {
        return Err(GroupApiError::forbidden());
    }
    if query.capability() == ProjectOwnerCapabilityV1::ProjectWrite {
        return Err(project_owner_write_fence_unavailable());
    }
    Ok(receipt)
}

/// Check a target member through the canonical Project Owner transaction.
/// Callers must already hold the current Project resource fence; this lookup
/// does not authorize a Worktree or make a Project write safe on its own.
async fn lookup_current_project_member(
    pool: &PgPool,
    actor: &super::AuthUser,
    project_id: Uuid,
    target_actor_id: Uuid,
) -> Result<bool, GroupApiError> {
    let authorization = ProjectOwnerAuthorizationQueryV1::new(
        actor.user_id,
        actor.tenant_id,
        project_id,
        ProjectOwnerCapabilityV1::ProjectWrite,
    )
    .map_err(map_project_owner_error)?;
    let query = ProjectOwnerMemberLookupQueryV1::new(authorization, target_actor_id)
        .map_err(map_project_owner_error)?;
    let owner = PgProjectOwnerRepository::new(pool.clone());
    let result = owner
        .lookup_project_member(query)
        .await
        .map_err(map_project_owner_error)?;
    if !result.authorizes(&query) {
        return Err(GroupApiError::forbidden());
    }
    Ok(result.is_current_member)
}

fn project_owner_write_fence_unavailable() -> GroupApiError {
    GroupApiError::feature_unavailable("project_owner_currentness_fence_unavailable")
}

fn map_project_owner_error(error: ProjectOwnerPortError) -> GroupApiError {
    match error {
        ProjectOwnerPortError::InvalidInput => {
            GroupApiError::invalid_request("invalid_project_owner_query")
        }
        ProjectOwnerPortError::Unavailable | ProjectOwnerPortError::InvalidOwnerResult => {
            GroupApiError::feature_unavailable("project_owner_currentness_unavailable")
        }
        ProjectOwnerPortError::BootstrapRequired => {
            GroupApiError::feature_unavailable("project_owner_bootstrap_required")
        }
        ProjectOwnerPortError::StaleCursor => {
            GroupApiError::invalid_request("stale_project_member_cursor")
        }
    }
}

async fn create_management_plan(
    State(state): State<GroupApiState>,
    AuthenticatedUser(actor): AuthenticatedUser,
    Path(worktree_id): Path<String>,
    headers: HeaderMap,
    Json(body): Json<ManagementPlanBody>,
) -> Result<Json<Value>, GroupApiError> {
    validate_actor(&actor)?;
    require_scope(&actor, "worktree:manage")?;
    validate_plan(&body)?;
    let worktree_id = Uuid::parse_str(&worktree_id).map_err(|_| GroupApiError::bad_request())?;
    let key = headers
        .get("Idempotency-Key")
        .and_then(|value| value.to_str().ok())
        .filter(|value| !value.trim().is_empty() && value.len() <= 128)
        .ok_or_else(|| GroupApiError::invalid_request("idempotency_key_required"))?
        .to_owned();
    let hash = request_hash(worktree_id, &body)?;

    let mut tx = state
        .resolver
        .pool
        .begin()
        .await
        .map_err(|_| GroupApiError::internal())?;
    let worktree = authorize_worktree(&mut tx, &actor, worktree_id, &state.resolver.pool).await?;
    authorize_project_current(
        &state.resolver.pool,
        &actor,
        worktree.project_id,
        ProjectOwnerCapabilityV1::ProjectWrite,
    )
    .await?;
    let binding = active_binding(&mut tx, &actor, worktree.project_id).await?;
    require_manager_role(&binding.role)?;
    // Serialize requests sharing this actor-scoped key before lookup. A hash collision only
    // causes extra serialization; the persisted key and request hash remain authoritative.
    let advisory_key = format!(
        "worktree-management-plan:{}:{}:{}",
        actor.tenant_id, actor.user_id, key
    );
    sqlx::query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))")
        .bind(advisory_key)
        .execute(&mut *tx)
        .await
        .map_err(|_| GroupApiError::internal())?;
    if let Some(existing) = sqlx::query_as::<_, PlanIdempotency>(
        r#"
        SELECT request_hash, plan_response
        FROM multica.worktree_management_plan
        WHERE tenant_id = $1 AND requester_id = $2 AND idempotency_key = $3
        "#,
    )
    .bind(actor.tenant_id)
    .bind(actor.user_id)
    .bind(&key)
    .fetch_optional(&mut *tx)
    .await
    .map_err(|_| GroupApiError::internal())?
    {
        if existing.request_hash.as_slice() != hash.as_slice() {
            return Err(GroupApiError::conflict("idempotency_key_reused"));
        }
        tx.commit().await.map_err(|_| GroupApiError::internal())?;
        return Ok(Json(existing.plan_response));
    }

    let current = sqlx::query_as::<_, ManageWorktreeRow>(
        r#"
        SELECT w.project_id, w.repo_id AS repository_id, w.owner_user_id, w.runtime_id, w.archived, w.version
        FROM worktree_canvas_worktree w
        JOIN multica.worktree_project_binding p
          ON p.tenant_id = w.tenant_id AND p.worktree_id = w.id
         AND p.project_id = w.project_id AND p.valid_to IS NULL
        WHERE w.id = $1 AND w.tenant_id = $2 AND p.project_id = $3
        FOR UPDATE OF w
        "#,
    )
    .bind(worktree_id)
    .bind(actor.tenant_id)
    .bind(worktree.project_id)
    .fetch_optional(&mut *tx)
    .await
    .map_err(|_| GroupApiError::internal())?
    .ok_or_else(GroupApiError::not_found)?;
    if current.version != body.expected_version {
        return Err(GroupApiError::conflict("version_conflict"));
    }
    if let Some(target_owner) = body.owner_user_id {
        let has_membership = lookup_current_project_member(
            &state.resolver.pool,
            &actor,
            worktree.project_id,
            target_owner,
        )
        .await?;
        if !has_membership {
            return Err(GroupApiError::invalid_request(
                "owner_must_be_project_member",
            ));
        }
    }

    let confirm_by = sqlx::query_scalar::<_, DateTime<Utc>>("SELECT now() + INTERVAL '5 minutes'")
        .fetch_one(&mut *tx)
        .await
        .map_err(|_| GroupApiError::internal())?;
    let plan_id = Uuid::new_v4();
    let correlation_id = body.correlation_id.unwrap_or_else(Uuid::new_v4);
    let plan_response = json!({
        "plan_id": plan_id,
        "worktree_id": worktree_id,
        "operation": body.operation,
        "expected_version": body.expected_version,
        "expires_at": confirm_by,
        "status": "pending",
        "correlation_id": correlation_id,
    });
    sqlx::query(
        r#"
        INSERT INTO multica.worktree_management_plan
            (plan_id, tenant_id, project_id, worktree_id, requester_id, operation,
             target_owner_user_id, target_archived, expected_version, idempotency_key,
             request_hash, correlation_id, plan_response, confirm_by)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
        "#,
    )
    .bind(plan_id)
    .bind(actor.tenant_id)
    .bind(worktree.project_id)
    .bind(worktree_id)
    .bind(actor.user_id)
    .bind(&body.operation)
    .bind(body.owner_user_id)
    .bind(body.archived)
    .bind(body.expected_version)
    .bind(&key)
    .bind(&hash)
    .bind(correlation_id)
    .bind(&plan_response)
    .bind(confirm_by)
    .execute(&mut *tx)
    .await
    .map_err(|_| GroupApiError::internal())?;
    tx.commit().await.map_err(|_| GroupApiError::internal())?;
    Ok(Json(plan_response))
}

async fn confirm_management_plan(
    State(state): State<GroupApiState>,
    AuthenticatedUser(actor): AuthenticatedUser,
    Path((worktree_id, plan_id)): Path<(String, String)>,
) -> Result<Json<Value>, GroupApiError> {
    validate_actor(&actor)?;
    require_scope(&actor, "worktree:manage")?;
    let worktree_id = Uuid::parse_str(&worktree_id).map_err(|_| GroupApiError::bad_request())?;
    let plan_id = Uuid::parse_str(&plan_id).map_err(|_| GroupApiError::bad_request())?;
    let mut tx = state
        .resolver
        .pool
        .begin()
        .await
        .map_err(|_| GroupApiError::internal())?;
    let mut context = match lock_management_confirmation_context(
        &mut tx,
        &actor,
        worktree_id,
        plan_id,
        &state.resolver.pool,
    )
    .await?
    {
        ManagementConfirmationState::Confirmed(result) => {
            tx.commit().await.map_err(|_| GroupApiError::internal())?;
            return Ok(Json(result));
        }
        ManagementConfirmationState::Expired => {
            tx.commit().await.map_err(|_| GroupApiError::internal())?;
            return Err(GroupApiError::conflict("management_plan_expired"));
        }
        ManagementConfirmationState::Pending(context) => *context,
    };

    // Host Runtime calls can take up to two seconds. Release the Worktree and plan row locks
    // before asking the host to drain, then reacquire and reauthorize before applying anything.
    let archive_facts = if management_plan_requires_archive_gate(
        &context.plan.operation,
        context.plan.target_archived,
        &context.current,
    ) {
        let expected_project_id = context.current.project_id;
        let expected_repository_id = context.current.repository_id;
        let expected_runtime_id = context.current.runtime_id;
        let expected_version = context.plan.expected_version;
        let correlation_id = context.plan.correlation_id;
        tx.rollback().await.map_err(|_| GroupApiError::internal())?;
        let facts = prepare_archive_gate_facts(
            &state,
            &actor,
            worktree_id,
            plan_id,
            &context.current,
            expected_version,
            correlation_id,
        )
        .await?;

        tx = state
            .resolver
            .pool
            .begin()
            .await
            .map_err(|_| GroupApiError::internal())?;
        context = match lock_management_confirmation_context(
            &mut tx,
            &actor,
            worktree_id,
            plan_id,
            &state.resolver.pool,
        )
        .await?
        {
            ManagementConfirmationState::Confirmed(result) => {
                tx.commit().await.map_err(|_| GroupApiError::internal())?;
                return Ok(Json(result));
            }
            ManagementConfirmationState::Expired => {
                tx.commit().await.map_err(|_| GroupApiError::internal())?;
                return Err(GroupApiError::conflict("management_plan_expired"));
            }
            ManagementConfirmationState::Pending(context) => *context,
        };
        if context.plan.target_archived != Some(true)
            || context.plan.correlation_id != correlation_id
            || context.plan.expected_version != expected_version
            || context.current.project_id != expected_project_id
            || context.current.repository_id != expected_repository_id
            || context.current.runtime_id != expected_runtime_id
            || context.current.version != expected_version
        {
            return Err(GroupApiError::conflict("version_conflict"));
        }
        Some(facts)
    } else {
        None
    };

    let worktree = context.worktree;
    let current = context.current;
    let plan = context.plan;
    let archive_hook = if let Some(facts) = archive_facts.as_ref() {
        let outcome = evaluate_archive_gate(&actor, &mut tx, worktree_id, &current, facts).await?;
        if outcome.evaluation.decision != HookDecision::Allow {
            append_archive_hook_event(
                &mut tx,
                &actor,
                worktree.project_id,
                worktree_id,
                plan.correlation_id,
                &outcome,
            )
            .await?;
            let before = json!({
                "owner_user_id": current.owner_user_id,
                "archived": current.archived,
                "version": current.version,
            });
            let after = json!({
                "owner_user_id": current.owner_user_id,
                "archived": current.archived,
                "version": current.version,
                "execution_applied": false,
                "hook_evaluation": archive_hook_projection(&outcome),
            });
            sqlx::query(
                r#"INSERT INTO multica.worktree_management_audit
                   (tenant_id, project_id, worktree_id, plan_id, actor_id, idempotency_key,
                    correlation_id, operation, before_state, after_state)
                   VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)"#,
            )
            .bind(actor.tenant_id)
            .bind(worktree.project_id)
            .bind(worktree_id)
            .bind(plan_id)
            .bind(actor.user_id)
            .bind(&plan.idempotency_key)
            .bind(plan.correlation_id)
            .bind(&plan.operation)
            .bind(before)
            .bind(after)
            .execute(&mut *tx)
            .await
            .map_err(|_| GroupApiError::internal())?;
            if outcome.evaluation.decision == HookDecision::Deny {
                sqlx::query(
                    "UPDATE multica.worktree_management_plan SET status = 'cancelled' WHERE plan_id = $1 AND tenant_id = $2",
                )
                .bind(plan_id)
                .bind(actor.tenant_id)
                .execute(&mut *tx)
                .await
                .map_err(|_| GroupApiError::internal())?;
            }
            tx.commit().await.map_err(|_| GroupApiError::internal())?;
            let code = match outcome.evaluation.decision {
                HookDecision::Deny => "worktree_archive_hook_denied",
                HookDecision::RequireHuman => "worktree_archive_requires_human_approval",
                HookDecision::Defer => "worktree_archive_gate_deferred",
                HookDecision::Allow => unreachable!("allowed evaluation was checked above"),
            };
            return Err(GroupApiError::conflict(code));
        }
        Some(outcome)
    } else {
        None
    };
    if let Some(target_owner) = plan.target_owner_user_id {
        let has_membership = lookup_current_project_member(
            &state.resolver.pool,
            &actor,
            worktree.project_id,
            target_owner,
        )
        .await?;
        if !has_membership {
            return Err(GroupApiError::invalid_request("owner_membership_revoked"));
        }
        let previous_version = sqlx::query_scalar::<_, i32>(
            r#"
            UPDATE multica.worktree_owner_assignment
            SET valid_to = now()
            WHERE tenant_id = $1 AND worktree_id = $2 AND valid_to IS NULL
            RETURNING version
            "#,
        )
        .bind(actor.tenant_id)
        .bind(worktree_id)
        .fetch_optional(&mut *tx)
        .await
        .map_err(|_| GroupApiError::internal())?
        .unwrap_or(0);
        sqlx::query(
            r#"
            INSERT INTO multica.worktree_owner_assignment
                (tenant_id, project_id, worktree_id, owner_user_id, assigned_by, version)
            VALUES ($1, $2, $3, $4, $5, $6)
            "#,
        )
        .bind(actor.tenant_id)
        .bind(worktree.project_id)
        .bind(worktree_id)
        .bind(target_owner)
        .bind(actor.user_id)
        .bind(previous_version + 1)
        .execute(&mut *tx)
        .await
        .map_err(|_| GroupApiError::internal())?;
    }

    if let Some(outcome) = archive_hook.as_ref() {
        let rechecked =
            authorize_worktree(&mut tx, &actor, worktree_id, &state.resolver.pool).await?;
        authorize_project_current(
            &state.resolver.pool,
            &actor,
            rechecked.project_id,
            ProjectOwnerCapabilityV1::ProjectWrite,
        )
        .await?;
        let rechecked_binding = active_binding(&mut tx, &actor, rechecked.project_id).await?;
        require_manager_role(&rechecked_binding.role)?;
        if rechecked.project_id != worktree.project_id
            || rechecked.version != plan.expected_version
            || rechecked.version != current.version
            || rechecked.archived != current.archived
        {
            return Err(GroupApiError::conflict("version_conflict"));
        }
        if !archive_gate_facts_are_fresh(outcome) {
            return Err(GroupApiError::conflict(
                "worktree_archive_observation_stale",
            ));
        }
        append_archive_hook_event(
            &mut tx,
            &actor,
            worktree.project_id,
            worktree_id,
            plan.correlation_id,
            outcome,
        )
        .await?;
    }

    let before = json!({
        "owner_user_id": current.owner_user_id,
        "archived": current.archived,
        "version": current.version,
    });
    let should_update_worktree = management_plan_changes_worktree(
        &plan.operation,
        plan.target_owner_user_id,
        plan.target_archived,
        &current,
    );
    let updated_rows = if should_update_worktree {
        Some(
            sqlx::query(
                r#"
        UPDATE worktree_canvas_worktree
        SET owner_user_id = COALESCE($4, owner_user_id),
            archived = COALESCE($5, archived),
            expires_at = CASE WHEN $5 IS TRUE THEN now() + retention_period
                              WHEN $5 IS FALSE THEN NULL
                              ELSE expires_at END,
            version = version + 1,
            updated_at = now()
        WHERE id = $1 AND tenant_id = $2 AND project_id = $3 AND version = $6
        "#,
            )
            .bind(worktree_id)
            .bind(actor.tenant_id)
            .bind(worktree.project_id)
            .bind(plan.target_owner_user_id)
            .bind(plan.target_archived)
            .bind(current.version)
            .execute(&mut *tx)
            .await
            .map_err(|_| GroupApiError::internal())?,
        )
    } else {
        None
    };
    if updated_rows.is_some_and(|rows| rows.rows_affected() != 1) {
        return Err(GroupApiError::conflict("version_conflict"));
    }
    let updated = if should_update_worktree {
        sqlx::query_as::<_, ManageWorktreeRow>(
        r#"
        SELECT w.project_id, w.repo_id AS repository_id, w.owner_user_id, w.runtime_id, w.archived, w.version
        FROM worktree_canvas_worktree w WHERE w.id = $1 AND w.tenant_id = $2
        "#,
    )
    .bind(worktree_id)
    .bind(actor.tenant_id)
        .fetch_one(&mut *tx)
        .await
        .map_err(|_| GroupApiError::internal())?
    } else {
        current.clone()
    };
    let after = json!({
        "owner_user_id": updated.owner_user_id,
        "archived": updated.archived,
        "version": updated.version,
        "hook_evaluation": archive_hook.as_ref().map(archive_hook_projection),
    });
    let result = json!({
        "worktree_id": worktree_id,
        "plan_id": plan_id,
        "status": "confirmed",
        "before": before,
        "after": after,
        "correlation_id": plan.correlation_id,
    });
    sqlx::query(
        r#"
        INSERT INTO multica.worktree_management_audit
            (tenant_id, project_id, worktree_id, plan_id, actor_id, idempotency_key,
             correlation_id, operation, before_state, after_state)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
        "#,
    )
    .bind(actor.tenant_id)
    .bind(worktree.project_id)
    .bind(worktree_id)
    .bind(plan_id)
    .bind(actor.user_id)
    .bind(&plan.idempotency_key)
    .bind(plan.correlation_id)
    .bind(&plan.operation)
    .bind(before)
    .bind(after)
    .execute(&mut *tx)
    .await
    .map_err(|_| GroupApiError::internal())?;
    if let Some(fact) = worktree_management_outbox_fact(
        &plan.operation,
        plan.target_archived,
        worktree_id,
        plan_id,
        &current,
        &updated,
    ) {
        sqlx::query(
            r#"
            INSERT INTO multica.worktree_management_outbox
                (tenant_id, project_id, worktree_id, worktree_version, plan_id,
                 event_type, schema_version, actor_id, correlation_id, payload)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
            "#,
        )
        .bind(actor.tenant_id)
        .bind(worktree.project_id)
        .bind(worktree_id)
        .bind(updated.version)
        .bind(plan_id)
        .bind(fact.event_type)
        .bind(fact.schema_version)
        .bind(actor.user_id)
        .bind(plan.correlation_id)
        .bind(fact.payload)
        .execute(&mut *tx)
        .await
        .map_err(|_| GroupApiError::internal())?;
    }
    sqlx::query(
        r#"
        UPDATE multica.worktree_management_plan
        SET status = 'confirmed', result_body = $2, confirmed_at = now()
        WHERE plan_id = $1 AND tenant_id = $3
        "#,
    )
    .bind(plan_id)
    .bind(&result)
    .bind(actor.tenant_id)
    .execute(&mut *tx)
    .await
    .map_err(|_| GroupApiError::internal())?;
    tx.commit().await.map_err(|_| GroupApiError::internal())?;
    Ok(Json(result))
}

#[derive(Debug, FromRow)]
struct ManagementPlanRow {
    requester_id: Uuid,
    operation: String,
    target_owner_user_id: Option<Uuid>,
    target_archived: Option<bool>,
    expected_version: i32,
    status: String,
    expired: bool,
    idempotency_key: String,
    correlation_id: Uuid,
    result_body: Option<Value>,
}

struct ManagementConfirmationContext {
    worktree: ManageWorktreeRow,
    current: ManageWorktreeRow,
    plan: ManagementPlanRow,
}

enum ManagementConfirmationState {
    Confirmed(Value),
    Expired,
    Pending(Box<ManagementConfirmationContext>),
}

async fn lock_management_confirmation_context(
    tx: &mut Transaction<'_, sqlx::Postgres>,
    actor: &super::AuthUser,
    worktree_id: Uuid,
    plan_id: Uuid,
    pool: &PgPool,
) -> Result<ManagementConfirmationState, GroupApiError> {
    let worktree = authorize_worktree(tx, actor, worktree_id, pool).await?;
    authorize_project_current(
        pool,
        actor,
        worktree.project_id,
        ProjectOwnerCapabilityV1::ProjectWrite,
    )
    .await?;
    let binding = active_binding(tx, actor, worktree.project_id).await?;
    require_manager_role(&binding.role)?;
    let current = sqlx::query_as::<_, ManageWorktreeRow>(
        r#"
        SELECT w.project_id, w.repo_id AS repository_id, w.owner_user_id, w.runtime_id, w.archived, w.version
        FROM worktree_canvas_worktree w
        JOIN multica.worktree_project_binding p
          ON p.tenant_id = w.tenant_id AND p.worktree_id = w.id
         AND p.project_id = w.project_id AND p.valid_to IS NULL
        WHERE w.id = $1 AND w.tenant_id = $2 AND p.project_id = $3
        FOR UPDATE OF w
        "#,
    )
    .bind(worktree_id)
    .bind(actor.tenant_id)
    .bind(worktree.project_id)
    .fetch_optional(&mut **tx)
    .await
    .map_err(|_| GroupApiError::internal())?
    .ok_or_else(GroupApiError::not_found)?;

    let plan = sqlx::query_as::<_, ManagementPlanRow>(
        r#"
        SELECT requester_id, operation, target_owner_user_id, target_archived,
               expected_version, status, confirm_by <= now() AS expired,
               idempotency_key, correlation_id, result_body
        FROM multica.worktree_management_plan
        WHERE plan_id = $1 AND tenant_id = $2 AND project_id = $3 AND worktree_id = $4
        FOR UPDATE
        "#,
    )
    .bind(plan_id)
    .bind(actor.tenant_id)
    .bind(worktree.project_id)
    .bind(worktree_id)
    .fetch_optional(&mut **tx)
    .await
    .map_err(|_| GroupApiError::internal())?
    .ok_or_else(GroupApiError::not_found)?;
    if plan.requester_id != actor.user_id {
        return Err(GroupApiError::not_found());
    }
    if plan.status == "confirmed" {
        return Ok(ManagementConfirmationState::Confirmed(
            plan.result_body.ok_or_else(GroupApiError::internal)?,
        ));
    }
    if plan.status != "pending" {
        return Err(GroupApiError::conflict("management_plan_expired"));
    }
    if plan.expired {
        sqlx::query(
            "UPDATE multica.worktree_management_plan SET status = 'expired' WHERE plan_id = $1 AND tenant_id = $2",
        )
        .bind(plan_id)
        .bind(actor.tenant_id)
        .execute(&mut **tx)
        .await
        .map_err(|_| GroupApiError::internal())?;
        return Ok(ManagementConfirmationState::Expired);
    }
    if plan.expected_version != current.version {
        return Err(GroupApiError::conflict("version_conflict"));
    }
    Ok(ManagementConfirmationState::Pending(Box::new(
        ManagementConfirmationContext {
            worktree,
            current,
            plan,
        },
    )))
}

async fn prepare_archive_gate_facts(
    state: &GroupApiState,
    actor: &super::AuthUser,
    worktree_id: Uuid,
    operation_id: Uuid,
    worktree: &ManageWorktreeRow,
    expected_version: i32,
    correlation_id: Uuid,
) -> Result<ArchiveGateFacts, GroupApiError> {
    let runtime_id = worktree.runtime_id.ok_or_else(|| {
        GroupApiError::feature_unavailable("worktree_archive_runtime_unavailable")
    })?;
    let readiness_observer = state
        .worktree_archive_readiness_observer
        .as_ref()
        .ok_or_else(|| {
            GroupApiError::feature_unavailable("worktree_archive_readiness_unavailable")
        })?;
    let readiness_query = WorktreeArchiveReadinessQuery {
        operation_id,
        tenant_id: actor.tenant_id,
        project_id: worktree.project_id,
        repository_id: worktree.repository_id,
        worktree_id,
        runtime_id,
        actor_id: actor.user_id,
        expected_lifecycle_version: expected_version,
        correlation_id,
        max_drain_wait: Duration::from_secs(2),
    };
    let lock_query = WorktreeGitLockQuery {
        tenant_id: actor.tenant_id,
        project_id: worktree.project_id,
        repository_id: worktree.repository_id,
        worktree_id,
        runtime_id,
    };
    let git_lock = observe_git_lock_with_timeout(
        state.worktree_git_lock_observer.as_deref(),
        Some(lock_query),
        Duration::from_secs(2),
    )
    .await;
    match git_lock.state {
        super::WorktreeGitLockState::Unlocked => {}
        super::WorktreeGitLockState::Locked => {
            return Err(GroupApiError::conflict(
                "worktree_archive_git_lock_conflict",
            ));
        }
        super::WorktreeGitLockState::Unknown => {
            return Err(GroupApiError::feature_unavailable(
                "worktree_archive_git_lock_unavailable",
            ));
        }
    }

    let readiness = tokio::time::timeout(
        Duration::from_secs(2),
        readiness_observer.prepare_and_observe(readiness_query),
    )
    .await;
    let readiness: WorktreeArchiveReadiness = match readiness {
        Ok(Ok(snapshot)) => snapshot,
        Ok(Err(_)) | Err(_) => {
            return Err(GroupApiError::feature_unavailable(
                "worktree_archive_readiness_unavailable",
            ));
        }
    };
    if !readiness.drain_completed {
        return Err(GroupApiError::conflict("worktree_archive_drain_incomplete"));
    }
    if !archive_readiness_is_fresh(readiness.observed_at) {
        return Err(GroupApiError::feature_unavailable(
            "worktree_archive_readiness_stale",
        ));
    }
    if !archive_fence_has_commit_margin(readiness.admission_fence_expires_at) {
        return Err(GroupApiError::feature_unavailable(
            "worktree_archive_admission_fence_too_short",
        ));
    }

    let event_id = Uuid::new_v4();
    let event = HookEventEnvelope {
        event_id: event_id.into_bytes(),
        event_schema_version: EVENT_SCHEMA_VERSION,
        phase: HookPhase::BeforeWorktreeArchiveCleanup,
        scope: HookScope {
            tenant_id: actor.tenant_id.into_bytes(),
            project_id: worktree.project_id.into_bytes(),
            worktree_id: worktree_id.into_bytes(),
            actor_id: actor.user_id.into_bytes(),
            correlation_id: correlation_id.into_bytes(),
        },
        actor_authorized: true,
        lifecycle_version_matches: worktree.version == expected_version,
        runtime_healthy: Some(readiness.runtime_healthy),
        retention_lock: hook_retention_lock_state(&git_lock),
        active_run_count: readiness.active_run_count,
        active_agent_lease_count: readiness.active_agent_lease_count,
        file_claim_count: readiness.file_claim_count,
        owned_process_count: readiness.owned_process_count,
    };
    Ok(ArchiveGateFacts {
        event_id,
        event,
        readiness_observed_at: readiness.observed_at,
        admission_fence_expires_at: readiness.admission_fence_expires_at,
        git_lock_observed_at: git_lock.observed_at,
    })
}

async fn evaluate_archive_gate(
    actor: &super::AuthUser,
    tx: &mut Transaction<'_, sqlx::Postgres>,
    worktree_id: Uuid,
    worktree: &ManageWorktreeRow,
    facts: &ArchiveGateFacts,
) -> Result<ArchiveHookOutcome, GroupApiError> {
    let snapshot = super::hook_policies::load_verified_effective_snapshot(
        tx,
        actor.tenant_id,
        worktree.project_id,
        worktree_id,
    )
    .await?;
    let evaluation_started = Instant::now();
    let evaluation = evaluate_hook(&facts.event, snapshot.as_ref());
    let duration_ms = i64::try_from(evaluation_started.elapsed().as_millis()).unwrap_or(i64::MAX);
    Ok(ArchiveHookOutcome {
        event_id: facts.event_id,
        evaluation,
        duration_ms,
        readiness_observed_at: facts.readiness_observed_at,
        admission_fence_expires_at: facts.admission_fence_expires_at,
        git_lock_observed_at: facts.git_lock_observed_at,
    })
}

async fn append_archive_hook_event(
    tx: &mut Transaction<'_, sqlx::Postgres>,
    actor: &super::AuthUser,
    project_id: Uuid,
    worktree_id: Uuid,
    correlation_id: Uuid,
    outcome: &ArchiveHookOutcome,
) -> Result<(), GroupApiError> {
    let evaluation = &outcome.evaluation;
    let evaluator_api_version =
        i16::try_from(evaluation.evaluator_api_version).map_err(|_| GroupApiError::internal())?;
    let project_policy_version = evaluation
        .project_version
        .map(i64::try_from)
        .transpose()
        .map_err(|_| GroupApiError::internal())?;
    let worktree_policy_version = evaluation
        .worktree_version
        .map(i64::try_from)
        .transpose()
        .map_err(|_| GroupApiError::internal())?;
    let details = json!({
        "readiness_observed_at": outcome.readiness_observed_at,
        "admission_fence_expires_at": outcome.admission_fence_expires_at,
        "git_lock_observed_at": outcome.git_lock_observed_at,
    });

    sqlx::query(
        r#"INSERT INTO multica.hook_execution_event
           (event_id, tenant_id, project_id, worktree_id, work_item_id, run_id,
            actor_id, correlation_id, source_kind, hook_phase, hook_decision,
            hook_reason_code, matched_rule_id, project_policy_version,
            worktree_policy_version, evaluator_api_version, policy_digest,
            evaluated_condition_count, duration_ms, timed_out, details)
           VALUES ($1, $2, $3, $4, NULL, NULL, $5, $6, 'worktree_lifecycle',
                   'worktree_archive', $7, $8, $9, $10, $11, $12, $13, $14, $15, false, $16)"#,
    )
    .bind(outcome.event_id)
    .bind(actor.tenant_id)
    .bind(project_id)
    .bind(worktree_id)
    .bind(actor.user_id)
    .bind(correlation_id)
    .bind(hook_decision_name(evaluation.decision))
    .bind(hook_reason_name(evaluation.reason_code))
    .bind(evaluation.matched_rule_id.map(Uuid::from_bytes))
    .bind(project_policy_version)
    .bind(worktree_policy_version)
    .bind(evaluator_api_version)
    .bind(evaluation.policy_digest.map(hex::encode))
    .bind(i32::from(evaluation.evaluated_condition_count))
    .bind(outcome.duration_ms)
    .bind(details)
    .execute(&mut **tx)
    .await
    .map_err(|_| GroupApiError::internal())?;
    Ok(())
}

fn hook_decision_name(decision: HookDecision) -> &'static str {
    match decision {
        HookDecision::Allow => "allow",
        HookDecision::Deny => "deny",
        HookDecision::RequireHuman => "require_human",
        HookDecision::Defer => "defer",
    }
}

fn hook_reason_name(reason: domain_hook::HookReasonCode) -> &'static str {
    use domain_hook::HookReasonCode;

    match reason {
        HookReasonCode::AllowedByBuiltinBaseline => "allowed_by_builtin_baseline",
        HookReasonCode::IncompleteScope => "incomplete_scope",
        HookReasonCode::EventSchemaUnsupported => "event_schema_unsupported",
        HookReasonCode::ActorNotAuthorized => "actor_not_authorized",
        HookReasonCode::LifecycleVersionStale => "lifecycle_version_stale",
        HookReasonCode::RuntimeUnhealthyOrUnknown => "runtime_unhealthy_or_unknown",
        HookReasonCode::RetentionLockUnusable => "retention_lock_unusable",
        HookReasonCode::ExecutionNotDrained => "execution_not_drained",
        HookReasonCode::PolicyUnavailable => "policy_unavailable",
        HookReasonCode::PolicyInvalid => "policy_invalid",
        HookReasonCode::RuleDenied => "rule_denied",
        HookReasonCode::HumanApprovalRequired => "human_approval_required",
        HookReasonCode::ExternalConditionPending => "external_condition_pending",
    }
}

fn archive_readiness_is_fresh(observed_at: DateTime<Utc>) -> bool {
    let now = Utc::now();
    observed_at <= now && now.signed_duration_since(observed_at) <= chrono::Duration::seconds(5)
}

fn archive_fence_has_commit_margin(expires_at: DateTime<Utc>) -> bool {
    expires_at > Utc::now() + chrono::Duration::seconds(5)
}

fn archive_gate_facts_are_fresh(outcome: &ArchiveHookOutcome) -> bool {
    let now = Utc::now();
    let git_lock_is_fresh = outcome.git_lock_observed_at.is_some_and(|observed_at| {
        observed_at <= now
            && now.signed_duration_since(observed_at) <= chrono::Duration::seconds(30)
    });
    archive_readiness_is_fresh(outcome.readiness_observed_at)
        && archive_fence_has_commit_margin(outcome.admission_fence_expires_at)
        && git_lock_is_fresh
}

fn hook_retention_lock_state(observation: &WorktreeGitLockObservation) -> RetentionLockState {
    match observation.state {
        super::WorktreeGitLockState::Unlocked => RetentionLockState::Fresh,
        super::WorktreeGitLockState::Locked => RetentionLockState::Conflict,
        super::WorktreeGitLockState::Unknown => RetentionLockState::Unknown,
    }
}

fn archive_hook_projection(outcome: &ArchiveHookOutcome) -> Value {
    json!({
        "event_id": outcome.event_id,
        "decision": outcome.evaluation.decision,
        "reason_code": outcome.evaluation.reason_code,
        "matched_rule_id": outcome.evaluation.matched_rule_id.map(hex::encode),
        "evaluator_api_version": outcome.evaluation.evaluator_api_version,
        "project_policy_version": outcome.evaluation.project_version,
        "worktree_policy_version": outcome.evaluation.worktree_version,
        "policy_digest": outcome.evaluation.policy_digest.map(hex::encode),
        "duration_ms": outcome.duration_ms,
        "timed_out": false,
        "readiness_observed_at": outcome.readiness_observed_at,
        "admission_fence_expires_at": outcome.admission_fence_expires_at,
        "git_lock_observed_at": outcome.git_lock_observed_at,
    })
}

// =====================================================================
// P0-lane: Lane 正式数据端点 (Project → Lane → Worktree → Branch)
// 授权模式照 list_project_worktrees: validate_actor → require_scope →
// authorize_lane_project (项目成员可读, 非成员 fail-closed 403) →
// 写操作 require_manager_role。无远端仓库/分支关联也能创建 Lane。
// =====================================================================

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct CreateLaneBody {
    name: String,
    description: Option<String>,
    correlation_id: Option<Uuid>,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct UpdateLaneBody {
    name: Option<String>,
    description: Option<String>,
    expected_version: i32,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct AttachLaneWorktreeBody {
    worktree_id: Uuid,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct LaneListQueryParams {
    limit: Option<i64>,
    cursor: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct LaneCursor {
    project_id: Uuid,
    created_at: DateTime<Utc>,
    id: Uuid,
}

#[derive(Debug, FromRow)]
struct LaneRow {
    id: Uuid,
    tenant_id: Uuid,
    project_id: Uuid,
    name: String,
    description: Option<String>,
    created_by: Uuid,
    lock_version: i32,
    created_at: DateTime<Utc>,
    updated_at: DateTime<Utc>,
}

#[derive(Debug, FromRow)]
struct LaneWorktreeRow {
    id: Uuid,
    lane_id: Uuid,
    project_id: Uuid,
    repo_id: Uuid,
    name: String,
    branch: String,
    human_state: String,
    machine_state: String,
    runtime_id: Option<Uuid>,
    agent_id: Option<Uuid>,
    agent_session_id: Option<Uuid>,
    archived: bool,
    version: i32,
    binding_id: Uuid,
    binding_version: i32,
    engineering_run_id: Option<Uuid>,
}

fn lane_projection(row: &LaneRow) -> Value {
    json!({
        "lane_id": row.id,
        "project_id": row.project_id,
        "name": row.name,
        "description": row.description,
        "created_by": row.created_by,
        "lock_version": row.lock_version,
        "created_at": row.created_at,
        "updated_at": row.updated_at,
        // P0: lane 表无远端列 — 诚实标注未绑定, 不伪造仓库/分支关联
        "repository_binding": null,
        "branch_binding": null,
    })
}

fn lane_worktree_projection(row: &LaneWorktreeRow) -> Value {
    json!({
        "worktree_id": row.id,
        "lane_id": row.lane_id,
        "project_id": row.project_id,
        "repository_id": row.repo_id,
        "name": row.name,
        "branch": row.branch,
        "human_state": row.human_state,
        "machine_state": row.machine_state,
        "runtime_id": row.runtime_id,
        "agent_id": row.agent_id,
        "agent_session_id": row.agent_session_id,
        "archived": row.archived,
        "version": row.version,
        "binding_id": row.binding_id,
        "binding_version": row.binding_version,
        "engineering_run_id": row.engineering_run_id,
    })
}

fn validate_lane_name(value: &str) -> Result<String, GroupApiError> {
    let trimmed = value.trim();
    if trimmed.is_empty()
        || trimmed.len() > 128
        || trimmed.chars().any(char::is_control)
        || trimmed.contains("://")
    {
        return Err(GroupApiError::invalid_request("invalid_lane_name"));
    }
    Ok(trimmed.to_string())
}

fn validate_lane_description(value: &Option<String>) -> Result<(), GroupApiError> {
    match value {
        None => Ok(()),
        Some(text) if text.len() <= 2000 && !text.chars().any(char::is_control) => Ok(()),
        Some(_) => Err(GroupApiError::invalid_request("invalid_lane_description")),
    }
}

/// Lane 授权通过 canonical Project Owner 校验对应 capability；tenant membership
/// 仅设置目标事务上下文，不授予 Project 能力。
async fn authorize_lane_project(
    tx: &mut Transaction<'_, sqlx::Postgres>,
    actor: &super::AuthUser,
    project_id: Uuid,
    capability: ProjectOwnerCapabilityV1,
    pool: &PgPool,
) -> Result<String, GroupApiError> {
    let receipt = authorize_project_current(pool, actor, project_id, capability).await?;
    set_tenant(tx, actor.tenant_id).await?;
    receipt
        .role()
        .map(|role| role.as_str().to_owned())
        .ok_or_else(GroupApiError::forbidden)
}

fn decode_lane_cursor(value: &str) -> Result<LaneCursor, GroupApiError> {
    let bytes = URL_SAFE_NO_PAD
        .decode(value)
        .map_err(|_| GroupApiError::invalid_request("invalid_cursor"))?;
    serde_json::from_slice(&bytes).map_err(|_| GroupApiError::invalid_request("invalid_cursor"))
}

fn encode_lane_cursor(value: &LaneCursor) -> Result<String, GroupApiError> {
    let bytes = serde_json::to_vec(value).map_err(|_| GroupApiError::internal())?;
    Ok(URL_SAFE_NO_PAD.encode(bytes))
}

async fn create_lane(
    State(state): State<GroupApiState>,
    AuthenticatedUser(actor): AuthenticatedUser,
    Path(project_id): Path<String>,
    Json(body): Json<CreateLaneBody>,
) -> Result<impl axum::response::IntoResponse, GroupApiError> {
    validate_actor(&actor)?;
    let project_id = Uuid::parse_str(&project_id).map_err(|_| GroupApiError::bad_request())?;
    let name = validate_lane_name(&body.name)?;
    validate_lane_description(&body.description)?;
    let mut tx = state
        .resolver
        .pool
        .begin()
        .await
        .map_err(|_| GroupApiError::internal())?;
    let role = authorize_lane_project(
        &mut tx,
        &actor,
        project_id,
        ProjectOwnerCapabilityV1::ProjectWrite,
        &state.resolver.pool,
    )
    .await?;
    require_manager_role(&role)?;
    let lane_id = Uuid::new_v4();
    // P0 验收第一条: 无远端仓库/分支关联也能创建 (lane 表根本没有远端列)。
    sqlx::query(
        r#"
        INSERT INTO lane (id, tenant_id, project_id, name, description, created_by)
        VALUES ($1, $2, $3, $4, $5, $6)
        "#,
    )
    .bind(lane_id)
    .bind(actor.tenant_id)
    .bind(project_id)
    .bind(&name)
    .bind(body.description.as_deref())
    .bind(actor.user_id)
    .execute(&mut *tx)
    .await
    .map_err(|_| GroupApiError::internal())?;
    let row = sqlx::query_as::<_, LaneRow>(
        r#"
        SELECT id, tenant_id, project_id, name, description, created_by,
               lock_version, created_at, updated_at
        FROM lane
        WHERE tenant_id = $1 AND id = $2
        "#,
    )
    .bind(actor.tenant_id)
    .bind(lane_id)
    .fetch_one(&mut *tx)
    .await
    .map_err(|_| GroupApiError::internal())?;
    tx.commit().await.map_err(|_| GroupApiError::internal())?;
    Ok((
        [(CACHE_CONTROL, "no-store"), (VARY, "Authorization")],
        Json(json!({ "project_id": project_id, "lane": lane_projection(&row) })),
    ))
}

async fn list_project_lanes(
    State(state): State<GroupApiState>,
    AuthenticatedUser(actor): AuthenticatedUser,
    Path(project_id): Path<String>,
    Query(query): Query<LaneListQueryParams>,
) -> Result<impl axum::response::IntoResponse, GroupApiError> {
    validate_actor(&actor)?;
    let project_id = Uuid::parse_str(&project_id).map_err(|_| GroupApiError::bad_request())?;
    let limit = query.limit.unwrap_or(50).clamp(1, 100);
    let cursor = query
        .cursor
        .as_deref()
        .map(decode_lane_cursor)
        .transpose()?;
    if cursor
        .as_ref()
        .is_some_and(|value| value.project_id != project_id)
    {
        return Err(GroupApiError::invalid_request("cursor_filter_mismatch"));
    }
    let mut tx = state
        .resolver
        .pool
        .begin()
        .await
        .map_err(|_| GroupApiError::internal())?;
    authorize_lane_project(
        &mut tx,
        &actor,
        project_id,
        ProjectOwnerCapabilityV1::ProjectRead,
        &state.resolver.pool,
    )
    .await?;
    let mut rows = sqlx::query_as::<_, LaneRow>(
        r#"
        SELECT id, tenant_id, project_id, name, description, created_by,
               lock_version, created_at, updated_at
        FROM lane
        WHERE tenant_id = $1 AND project_id = $2
          AND ($3::TIMESTAMPTZ IS NULL OR (created_at, id) < ($3, $4))
        ORDER BY created_at DESC, id DESC
        LIMIT $5
        "#,
    )
    .bind(actor.tenant_id)
    .bind(project_id)
    .bind(cursor.as_ref().map(|value| value.created_at))
    .bind(cursor.as_ref().map(|value| value.id))
    .bind(limit + 1)
    .fetch_all(&mut *tx)
    .await
    .map_err(|_| GroupApiError::internal())?;
    tx.commit().await.map_err(|_| GroupApiError::internal())?;
    let has_more = rows.len() as i64 > limit;
    rows.truncate(limit as usize);
    let next_cursor = if has_more {
        let row = rows.last().ok_or_else(GroupApiError::internal)?;
        Some(encode_lane_cursor(&LaneCursor {
            project_id,
            created_at: row.created_at,
            id: row.id,
        })?)
    } else {
        None
    };
    Ok((
        [(CACHE_CONTROL, "no-store"), (VARY, "Authorization")],
        Json(json!({
            "project_id": project_id,
            "lanes": rows.iter().map(lane_projection).collect::<Vec<_>>(),
            "limit": limit,
            "next_cursor": next_cursor,
        })),
    ))
}

async fn get_lane(
    State(state): State<GroupApiState>,
    AuthenticatedUser(actor): AuthenticatedUser,
    Path((project_id, lane_id)): Path<(String, String)>,
) -> Result<Json<Value>, GroupApiError> {
    validate_actor(&actor)?;
    let project_id = Uuid::parse_str(&project_id).map_err(|_| GroupApiError::bad_request())?;
    let lane_id = Uuid::parse_str(&lane_id).map_err(|_| GroupApiError::bad_request())?;
    let mut tx = state
        .resolver
        .pool
        .begin()
        .await
        .map_err(|_| GroupApiError::internal())?;
    authorize_lane_project(
        &mut tx,
        &actor,
        project_id,
        ProjectOwnerCapabilityV1::ProjectRead,
        &state.resolver.pool,
    )
    .await?;
    let row = sqlx::query_as::<_, LaneRow>(
        r#"
        SELECT id, tenant_id, project_id, name, description, created_by,
               lock_version, created_at, updated_at
        FROM lane
        WHERE tenant_id = $1 AND project_id = $2 AND id = $3
        "#,
    )
    .bind(actor.tenant_id)
    .bind(project_id)
    .bind(lane_id)
    .fetch_optional(&mut *tx)
    .await
    .map_err(|_| GroupApiError::internal())?
    .ok_or_else(GroupApiError::not_found)?;
    tx.commit().await.map_err(|_| GroupApiError::internal())?;
    Ok(Json(
        json!({ "project_id": project_id, "lane": lane_projection(&row) }),
    ))
}

async fn update_lane(
    State(state): State<GroupApiState>,
    AuthenticatedUser(actor): AuthenticatedUser,
    Path((project_id, lane_id)): Path<(String, String)>,
    Json(body): Json<UpdateLaneBody>,
) -> Result<Json<Value>, GroupApiError> {
    validate_actor(&actor)?;
    let project_id = Uuid::parse_str(&project_id).map_err(|_| GroupApiError::bad_request())?;
    let lane_id = Uuid::parse_str(&lane_id).map_err(|_| GroupApiError::bad_request())?;
    let name = body.name.as_deref().map(validate_lane_name).transpose()?;
    validate_lane_description(&body.description)?;
    if body.expected_version < 1 {
        return Err(GroupApiError::invalid_request("invalid_expected_version"));
    }
    let mut tx = state
        .resolver
        .pool
        .begin()
        .await
        .map_err(|_| GroupApiError::internal())?;
    let role = authorize_lane_project(
        &mut tx,
        &actor,
        project_id,
        ProjectOwnerCapabilityV1::ProjectWrite,
        &state.resolver.pool,
    )
    .await?;
    require_manager_role(&role)?;
    // 名称未传时保留现值 (乐观锁更新, 版本不匹配 → 409)
    let updated = sqlx::query_as::<_, LaneRow>(
        r#"
        UPDATE lane
        SET name = COALESCE($4, name),
            description = CASE WHEN $5::BOOLEAN THEN $6 ELSE description END,
            lock_version = lock_version + 1,
            updated_at = now()
        WHERE tenant_id = $1 AND project_id = $2 AND id = $3 AND lock_version = $7
        RETURNING id, tenant_id, project_id, name, description, created_by,
                  lock_version, created_at, updated_at
        "#,
    )
    .bind(actor.tenant_id)
    .bind(project_id)
    .bind(lane_id)
    .bind(name.as_deref())
    .bind(body.description.is_some())
    .bind(body.description.as_deref())
    .bind(body.expected_version)
    .fetch_optional(&mut *tx)
    .await
    .map_err(|_| GroupApiError::internal())?;
    let row = match updated {
        Some(row) => row,
        None => {
            // 区分「不存在」与「版本冲突」— 前者 404, 后者 409
            let exists: Option<Uuid> = sqlx::query_scalar(
                "SELECT id FROM lane WHERE tenant_id = $1 AND project_id = $2 AND id = $3",
            )
            .bind(actor.tenant_id)
            .bind(project_id)
            .bind(lane_id)
            .fetch_optional(&mut *tx)
            .await
            .map_err(|_| GroupApiError::internal())?;
            tx.commit().await.map_err(|_| GroupApiError::internal())?;
            return if exists.is_some() {
                Err(GroupApiError::conflict("lane_version_conflict"))
            } else {
                Err(GroupApiError::not_found())
            };
        }
    };
    tx.commit().await.map_err(|_| GroupApiError::internal())?;
    Ok(Json(
        json!({ "project_id": project_id, "lane": lane_projection(&row) }),
    ))
}

async fn delete_lane(
    State(state): State<GroupApiState>,
    AuthenticatedUser(actor): AuthenticatedUser,
    Path((project_id, lane_id)): Path<(String, String)>,
) -> Result<Json<Value>, GroupApiError> {
    validate_actor(&actor)?;
    let project_id = Uuid::parse_str(&project_id).map_err(|_| GroupApiError::bad_request())?;
    let lane_id = Uuid::parse_str(&lane_id).map_err(|_| GroupApiError::bad_request())?;
    let mut tx = state
        .resolver
        .pool
        .begin()
        .await
        .map_err(|_| GroupApiError::internal())?;
    let role = authorize_lane_project(
        &mut tx,
        &actor,
        project_id,
        ProjectOwnerCapabilityV1::ProjectWrite,
        &state.resolver.pool,
    )
    .await?;
    require_manager_role(&role)?;
    // 绑定行经 FK ON DELETE CASCADE 级联清理 (worktree_lane_binding → lane)
    let deleted: Option<Uuid> = sqlx::query_scalar(
        "DELETE FROM lane WHERE tenant_id = $1 AND project_id = $2 AND id = $3 RETURNING id",
    )
    .bind(actor.tenant_id)
    .bind(project_id)
    .bind(lane_id)
    .fetch_optional(&mut *tx)
    .await
    .map_err(|_| GroupApiError::internal())?;
    tx.commit().await.map_err(|_| GroupApiError::internal())?;
    deleted
        .map(|id| Json(json!({ "project_id": project_id, "lane_id": id, "deleted": true })))
        .ok_or_else(GroupApiError::not_found)
}

async fn attach_worktree_to_lane(
    State(state): State<GroupApiState>,
    AuthenticatedUser(actor): AuthenticatedUser,
    Path((project_id, lane_id)): Path<(String, String)>,
    Json(body): Json<AttachLaneWorktreeBody>,
) -> Result<Json<Value>, GroupApiError> {
    validate_actor(&actor)?;
    let project_id = Uuid::parse_str(&project_id).map_err(|_| GroupApiError::bad_request())?;
    let lane_id = Uuid::parse_str(&lane_id).map_err(|_| GroupApiError::bad_request())?;
    if body.worktree_id.is_nil() {
        return Err(GroupApiError::bad_request());
    }
    let mut tx = state
        .resolver
        .pool
        .begin()
        .await
        .map_err(|_| GroupApiError::internal())?;
    let role = authorize_lane_project(
        &mut tx,
        &actor,
        project_id,
        ProjectOwnerCapabilityV1::ProjectWrite,
        &state.resolver.pool,
    )
    .await?;
    require_manager_role(&role)?;
    // Lane 必须存在于该项目
    let lane_exists: Option<Uuid> = sqlx::query_scalar(
        "SELECT id FROM lane WHERE tenant_id = $1 AND project_id = $2 AND id = $3",
    )
    .bind(actor.tenant_id)
    .bind(project_id)
    .bind(lane_id)
    .fetch_optional(&mut *tx)
    .await
    .map_err(|_| GroupApiError::internal())?;
    if lane_exists.is_none() {
        tx.commit().await.map_err(|_| GroupApiError::internal())?;
        return Err(GroupApiError::not_found());
    }
    // Worktree 必须已挂在同 project (active project binding)
    let worktree_owned: Option<Uuid> = sqlx::query_scalar(
        r#"
        SELECT p.worktree_id
        FROM multica.worktree_project_binding p
        WHERE p.tenant_id = $1 AND p.project_id = $2 AND p.worktree_id = $3
          AND p.valid_to IS NULL
        LIMIT 1
        "#,
    )
    .bind(actor.tenant_id)
    .bind(project_id)
    .bind(body.worktree_id)
    .fetch_optional(&mut *tx)
    .await
    .map_err(|_| GroupApiError::internal())?;
    if worktree_owned.is_none() {
        tx.commit().await.map_err(|_| GroupApiError::internal())?;
        return Err(GroupApiError::not_found());
    }
    // 双时态绑定: 关闭该 worktree 的旧 active 绑定, 插入新绑定
    sqlx::query(
        r#"
        UPDATE multica.worktree_lane_binding
        SET valid_to = now()
        WHERE tenant_id = $1 AND worktree_id = $2 AND valid_to IS NULL
        "#,
    )
    .bind(actor.tenant_id)
    .bind(body.worktree_id)
    .execute(&mut *tx)
    .await
    .map_err(|_| GroupApiError::internal())?;
    let binding_id = Uuid::new_v4();
    sqlx::query(
        r#"
        INSERT INTO multica.worktree_lane_binding
            (binding_id, tenant_id, project_id, lane_id, worktree_id, assigned_by, version)
        VALUES ($1, $2, $3, $4, $5, $6, 1)
        "#,
    )
    .bind(binding_id)
    .bind(actor.tenant_id)
    .bind(project_id)
    .bind(lane_id)
    .bind(body.worktree_id)
    .bind(actor.user_id)
    .execute(&mut *tx)
    .await
    .map_err(|_| GroupApiError::internal())?;
    tx.commit().await.map_err(|_| GroupApiError::internal())?;
    Ok(Json(json!({
        "project_id": project_id,
        "lane_id": lane_id,
        "worktree_id": body.worktree_id,
        "binding_id": binding_id,
    })))
}

async fn list_lane_worktrees(
    State(state): State<GroupApiState>,
    AuthenticatedUser(actor): AuthenticatedUser,
    Path((project_id, lane_id)): Path<(String, String)>,
    Query(query): Query<LaneListQueryParams>,
) -> Result<Json<Value>, GroupApiError> {
    validate_actor(&actor)?;
    let project_id = Uuid::parse_str(&project_id).map_err(|_| GroupApiError::bad_request())?;
    let lane_id = Uuid::parse_str(&lane_id).map_err(|_| GroupApiError::bad_request())?;
    let limit = query.limit.unwrap_or(50).clamp(1, 100);
    let mut tx = state
        .resolver
        .pool
        .begin()
        .await
        .map_err(|_| GroupApiError::internal())?;
    authorize_lane_project(
        &mut tx,
        &actor,
        project_id,
        ProjectOwnerCapabilityV1::ProjectRead,
        &state.resolver.pool,
    )
    .await?;
    let lane_exists: Option<Uuid> = sqlx::query_scalar(
        "SELECT id FROM lane WHERE tenant_id = $1 AND project_id = $2 AND id = $3",
    )
    .bind(actor.tenant_id)
    .bind(project_id)
    .bind(lane_id)
    .fetch_optional(&mut *tx)
    .await
    .map_err(|_| GroupApiError::internal())?;
    if lane_exists.is_none() {
        tx.commit().await.map_err(|_| GroupApiError::internal())?;
        return Err(GroupApiError::not_found());
    }
    let rows = sqlx::query_as::<_, LaneWorktreeRow>(
        r#"
        SELECT w.id, b.lane_id, w.project_id, w.repo_id, w.name, w.branch,
               w.human_state, w.machine_state, w.runtime_id, w.agent_id,
               w.agent_session_id, w.archived, w.version,
               b.binding_id, b.version AS binding_version,
               erb.engineering_run_id
        FROM multica.worktree_lane_binding b
        JOIN worktree_canvas_worktree w
          ON w.tenant_id = b.tenant_id AND w.id = b.worktree_id
        LEFT JOIN multica.engineering_run_worktree_binding erb
          ON erb.tenant_id = b.tenant_id AND erb.worktree_id = b.worktree_id
         AND erb.valid_to IS NULL
        WHERE b.tenant_id = $1 AND b.lane_id = $2 AND b.valid_to IS NULL
        ORDER BY w.created_at DESC, w.id DESC
        LIMIT $3
        "#,
    )
    .bind(actor.tenant_id)
    .bind(lane_id)
    .bind(limit)
    .fetch_all(&mut *tx)
    .await
    .map_err(|_| GroupApiError::internal())?;
    tx.commit().await.map_err(|_| GroupApiError::internal())?;
    Ok(Json(json!({
        "project_id": project_id,
        "lane_id": lane_id,
        "worktrees": rows.iter().map(lane_worktree_projection).collect::<Vec<_>>(),
        "limit": limit,
        "next_cursor": null,
    })))
}

/// GET /api/v1/worktrees/{worktree_id}/branches
/// Enumerate branches from the worktree's local git checkout.
async fn list_worktree_branches(
    State(state): State<GroupApiState>,
    AuthenticatedUser(actor): AuthenticatedUser,
    Path(worktree_id): Path<String>,
) -> Result<Json<Value>, GroupApiError> {
    validate_actor(&actor)?;
    let worktree_id = Uuid::parse_str(&worktree_id).map_err(|_| GroupApiError::bad_request())?;

    let mut tx = state
        .resolver
        .pool
        .begin()
        .await
        .map_err(|_| GroupApiError::internal())?;
    let _scope = authorize_worktree(&mut tx, &actor, worktree_id, &state.resolver.pool).await?;
    tx.commit().await.map_err(|_| GroupApiError::internal())?;

    // Get the worktree's local path from the canvas worktree table
    let worktree_path = sqlx::query_scalar::<_, String>(
        "SELECT path FROM worktree_canvas_worktree WHERE id = $1 AND tenant_id = $2",
    )
    .bind(worktree_id)
    .bind(actor.tenant_id)
    .fetch_optional(&state.resolver.pool)
    .await
    .map_err(|_| GroupApiError::internal())?
    .ok_or_else(GroupApiError::not_found)?;

    let path = StdPath::new(&worktree_path);
    let branches = list_branches(path).map_err(|e| {
        tracing::error!("list_branches failed for worktree {}: {}", worktree_id, e);
        GroupApiError::feature_unavailable("branch_enumeration_unavailable")
    })?;

    Ok(Json(json!({
        "worktree_id": worktree_id,
        "branches": branches,
    })))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct CreateWorktreeBranchBody {
    branch: String,
    #[serde(default)]
    base_branch: Option<String>,
    #[serde(default)]
    checkout: Option<bool>,
}

async fn create_worktree_branch(
    State(state): State<GroupApiState>,
    AuthenticatedUser(actor): AuthenticatedUser,
    Path(worktree_id): Path<String>,
    Json(body): Json<CreateWorktreeBranchBody>,
) -> Result<(StatusCode, Json<Value>), GroupApiError> {
    validate_actor(&actor)?;
    let worktree_id = Uuid::parse_str(&worktree_id).map_err(|_| GroupApiError::bad_request())?;
    let branch_name = validate_branch_name(&body.branch)
        .map_err(|_| GroupApiError::bad_request())?
        .to_string();
    let base_branch = match body.base_branch.as_deref() {
        Some(b) if !b.trim().is_empty() => Some(
            validate_branch_name(b)
                .map_err(|_| GroupApiError::bad_request())?
                .to_string(),
        ),
        _ => None,
    };

    let mut tx = state
        .resolver
        .pool
        .begin()
        .await
        .map_err(|_| GroupApiError::internal())?;
    let _scope = authorize_worktree(&mut tx, &actor, worktree_id, &state.resolver.pool).await?;
    authorize_project_current(
        &state.resolver.pool,
        &actor,
        _scope.project_id,
        ProjectOwnerCapabilityV1::ProjectWrite,
    )
    .await?;
    tx.commit().await.map_err(|_| GroupApiError::internal())?;

    let worktree_path = sqlx::query_scalar::<_, String>(
        "SELECT path FROM worktree_canvas_worktree WHERE id = $1 AND tenant_id = $2",
    )
    .bind(worktree_id)
    .bind(actor.tenant_id)
    .fetch_optional(&state.resolver.pool)
    .await
    .map_err(|_| GroupApiError::internal())?
    .ok_or_else(GroupApiError::not_found)?;

    let path_buf = std::path::PathBuf::from(&worktree_path);
    let branch_for_create = branch_name.clone();
    let base_for_create = base_branch.clone();
    let should_checkout = body.checkout.unwrap_or(false);

    let created = tokio::task::spawn_blocking(move || -> Result<String, GroupApiError> {
        let created = create_branch(&path_buf, &branch_for_create, base_for_create.as_deref())
            .map_err(|e| {
                tracing::error!("create_branch failed for worktree {}: {}", worktree_id, e);
                GroupApiError::feature_unavailable("branch_creation_unavailable")
            })?;
        if should_checkout {
            checkout_branch(&path_buf, &created, false).map_err(|e| {
                tracing::error!("checkout_branch failed for worktree {}: {}", worktree_id, e);
                GroupApiError::feature_unavailable("branch_checkout_unavailable")
            })?;
        }
        Ok(created)
    })
    .await
    .map_err(|_| GroupApiError::internal())??;

    if should_checkout {
        sqlx::query(
            "UPDATE worktree_canvas_worktree SET branch = $1 WHERE id = $2 AND tenant_id = $3",
        )
        .bind(&created)
        .bind(worktree_id)
        .bind(actor.tenant_id)
        .execute(&state.resolver.pool)
        .await
        .map_err(|_| GroupApiError::internal())?;
    }

    Ok((
        StatusCode::CREATED,
        Json(json!({
            "worktree_id": worktree_id,
            "branch": created,
            "base_branch": base_branch,
            "checked_out": should_checkout,
        })),
    ))
}

async fn authorize_worktree(
    tx: &mut Transaction<'_, sqlx::Postgres>,
    actor: &super::AuthUser,
    worktree_id: Uuid,
    pool: &PgPool,
) -> Result<ManageWorktreeRow, GroupApiError> {
    set_tenant(tx, actor.tenant_id).await?;
    let worktree = sqlx::query_as::<_, ManageWorktreeRow>(
        r#"
        SELECT w.project_id, w.repo_id AS repository_id, w.owner_user_id, w.runtime_id, w.archived, w.version
        FROM worktree_canvas_worktree w
        JOIN multica.worktree_project_binding p
          ON p.tenant_id = w.tenant_id AND p.worktree_id = w.id
         AND p.project_id = w.project_id AND p.valid_to IS NULL
        WHERE w.id = $1 AND w.tenant_id = $2
        "#,
    )
    .bind(worktree_id)
    .bind(actor.tenant_id)
    .fetch_optional(&mut **tx)
    .await
    .map_err(|_| GroupApiError::internal())?
    .ok_or_else(GroupApiError::not_found)?;
    authorize_project_current(
        pool,
        actor,
        worktree.project_id,
        ProjectOwnerCapabilityV1::ProjectRead,
    )
    .await?;
    Ok(worktree)
}

fn decode_cursor(value: &str) -> Result<IndexCursor, GroupApiError> {
    let bytes = URL_SAFE_NO_PAD
        .decode(value)
        .map_err(|_| GroupApiError::invalid_request("invalid_cursor"))?;
    serde_json::from_slice(&bytes).map_err(|_| GroupApiError::invalid_request("invalid_cursor"))
}

fn encode_cursor(value: &IndexCursor) -> Result<String, GroupApiError> {
    let bytes = serde_json::to_vec(value).map_err(|_| GroupApiError::internal())?;
    Ok(URL_SAFE_NO_PAD.encode(bytes))
}

fn request_hash(worktree_id: Uuid, body: &ManagementPlanBody) -> Result<Vec<u8>, GroupApiError> {
    let bytes = serde_json::to_vec(&(worktree_id, body)).map_err(|_| GroupApiError::internal())?;
    Ok(Sha256::digest(bytes).to_vec())
}

fn validate_plan(body: &ManagementPlanBody) -> Result<(), GroupApiError> {
    let valid = match body.operation.as_str() {
        "assign_owner" => body.owner_user_id.is_some() && body.archived.is_none(),
        "set_archived" => body.archived.is_some() && body.owner_user_id.is_none(),
        _ => false,
    };
    if !valid || body.expected_version < 1 {
        return Err(GroupApiError::invalid_request("invalid_management_plan"));
    }
    Ok(())
}

fn require_manager_role(role: &str) -> Result<(), GroupApiError> {
    match role {
        "tenant_admin" | "project_admin" => Ok(()),
        _ => Err(GroupApiError::forbidden()),
    }
}

async fn observe_git_lock(
    observer: Option<&dyn WorktreeGitLockObserver>,
    query: Option<WorktreeGitLockQuery>,
) -> WorktreeGitLockObservation {
    observe_git_lock_with_timeout(observer, query, Duration::from_secs(2)).await
}

async fn observe_git_lock_with_timeout(
    observer: Option<&dyn WorktreeGitLockObserver>,
    query: Option<WorktreeGitLockQuery>,
    timeout: Duration,
) -> WorktreeGitLockObservation {
    let (Some(observer), Some(query)) = (observer, query) else {
        return WorktreeGitLockObservation::unknown();
    };
    match tokio::time::timeout(timeout, observer.observe(query)).await {
        Ok(Ok(observation)) => observation.normalize(Utc::now()),
        Ok(Err(WorktreeGitLockObserverError::Unavailable)) | Err(_) => {
            WorktreeGitLockObservation::unknown()
        }
    }
}

async fn observe_git_locks(
    observer: Option<Arc<dyn WorktreeGitLockObserver>>,
    queries: Vec<Option<WorktreeGitLockQuery>>,
) -> Vec<WorktreeGitLockObservation> {
    let Some(observer) = observer else {
        return vec![WorktreeGitLockObservation::unknown(); queries.len()];
    };

    let results = Arc::new(tokio::sync::Mutex::new(vec![
        WorktreeGitLockObservation::unknown();
        queries.len()
    ]));
    let concurrency = Arc::new(tokio::sync::Semaphore::new(8));
    let mut tasks = tokio::task::JoinSet::new();

    for (index, query) in queries.into_iter().enumerate() {
        let Some(query) = query else {
            continue;
        };
        let observer = observer.clone();
        let results = results.clone();
        let concurrency = concurrency.clone();
        tasks.spawn(async move {
            let Ok(_permit) = concurrency.acquire_owned().await else {
                return;
            };
            let observation = observe_git_lock(Some(observer.as_ref()), Some(query)).await;
            results.lock().await[index] = observation;
        });
    }

    let deadline = tokio::time::Instant::now() + Duration::from_secs(3);
    while !tasks.is_empty() {
        match tokio::time::timeout_at(deadline, tasks.join_next()).await {
            Ok(Some(_)) => {}
            Ok(None) => break,
            Err(_) => {
                tasks.abort_all();
                break;
            }
        }
    }
    while tasks.join_next().await.is_some() {}

    let observations = results.lock().await.clone();
    observations
}

#[cfg(test)]
mod git_lock_observation_tests {
    use super::super::WorktreeGitLockState;
    use super::*;

    struct TestGitLockObserver {
        observation: WorktreeGitLockObservation,
        unavailable: bool,
        delay: Duration,
    }

    #[async_trait::async_trait]
    impl WorktreeGitLockObserver for TestGitLockObserver {
        async fn observe(
            &self,
            _query: WorktreeGitLockQuery,
        ) -> Result<WorktreeGitLockObservation, WorktreeGitLockObserverError> {
            tokio::time::sleep(self.delay).await;
            if self.unavailable {
                Err(WorktreeGitLockObserverError::Unavailable)
            } else {
                Ok(self.observation.clone())
            }
        }
    }

    fn query() -> WorktreeGitLockQuery {
        WorktreeGitLockQuery {
            tenant_id: Uuid::new_v4(),
            project_id: Uuid::new_v4(),
            repository_id: Uuid::new_v4(),
            worktree_id: Uuid::new_v4(),
            runtime_id: Uuid::new_v4(),
        }
    }

    #[tokio::test]
    async fn missing_provider_or_runtime_returns_unknown() {
        let missing_provider = observe_git_lock(None, Some(query())).await;
        let missing_runtime = observe_git_lock(None, None).await;
        assert_eq!(missing_provider.state, WorktreeGitLockState::Unknown);
        assert_eq!(missing_runtime.state, WorktreeGitLockState::Unknown);
    }

    #[tokio::test]
    async fn unavailable_provider_returns_unknown() {
        let observer = TestGitLockObserver {
            observation: WorktreeGitLockObservation {
                state: WorktreeGitLockState::Locked,
                observed_at: Some(Utc::now()),
            },
            unavailable: true,
            delay: Duration::ZERO,
        };
        let result = observe_git_lock(Some(&observer), Some(query())).await;
        assert_eq!(result.state, WorktreeGitLockState::Unknown);
        assert!(result.observed_at.is_none());
    }

    #[tokio::test]
    async fn stale_or_unstamped_provider_result_is_unknown() {
        for observed_at in [
            None,
            Some(Utc::now() - chrono::Duration::seconds(31)),
            Some(Utc::now() + chrono::Duration::seconds(1)),
        ] {
            let observer = TestGitLockObserver {
                observation: WorktreeGitLockObservation {
                    state: WorktreeGitLockState::Unlocked,
                    observed_at,
                },
                unavailable: false,
                delay: Duration::ZERO,
            };
            let result = observe_git_lock(Some(&observer), Some(query())).await;
            assert_eq!(result.state, WorktreeGitLockState::Unknown);
        }
    }

    #[tokio::test]
    async fn fresh_provider_result_preserves_git_lock_state() {
        let observer = TestGitLockObserver {
            observation: WorktreeGitLockObservation {
                state: WorktreeGitLockState::Locked,
                observed_at: Some(Utc::now()),
            },
            unavailable: false,
            delay: Duration::ZERO,
        };
        let result = observe_git_lock(Some(&observer), Some(query())).await;
        assert_eq!(result.state, WorktreeGitLockState::Locked);
        assert!(result.observed_at.is_some());
    }

    #[tokio::test]
    async fn slow_provider_times_out_to_unknown() {
        let observer = TestGitLockObserver {
            observation: WorktreeGitLockObservation {
                state: WorktreeGitLockState::Unlocked,
                observed_at: Some(Utc::now()),
            },
            unavailable: false,
            delay: Duration::from_millis(50),
        };
        let result =
            observe_git_lock_with_timeout(Some(&observer), Some(query()), Duration::from_millis(5))
                .await;
        assert_eq!(result.state, WorktreeGitLockState::Unknown);
        assert!(result.observed_at.is_none());
    }

    #[tokio::test]
    async fn batch_observations_preserve_order_and_unknown_missing_runtime() {
        let observer = Arc::new(TestGitLockObserver {
            observation: WorktreeGitLockObservation {
                state: WorktreeGitLockState::Unlocked,
                observed_at: Some(Utc::now()),
            },
            unavailable: false,
            delay: Duration::ZERO,
        });
        let results =
            observe_git_locks(Some(observer), vec![Some(query()), None, Some(query())]).await;
        assert_eq!(results.len(), 3);
        assert_eq!(results[0].state, WorktreeGitLockState::Unlocked);
        assert_eq!(results[1].state, WorktreeGitLockState::Unknown);
        assert_eq!(results[2].state, WorktreeGitLockState::Unlocked);
    }
}

#[cfg(test)]
mod authorized_projects_query_tests {
    use super::*;

    #[test]
    fn rejects_unknown_project_query_fields() {
        let valid: AuthorizedProjectsQuery =
            serde_json::from_value(json!({ "limit": 50, "cursor": Uuid::new_v4() })).unwrap();
        assert_eq!(valid.limit, Some(50));
        assert!(valid.cursor.is_some());

        let invalid = serde_json::from_value::<AuthorizedProjectsQuery>(json!({
            "limit": 50,
            "local_seed": true
        }));
        assert!(invalid.is_err());
    }
}

#[cfg(test)]
mod project_owner_write_fence_tests {
    use super::*;

    fn write_query() -> ProjectOwnerAuthorizationQueryV1 {
        ProjectOwnerAuthorizationQueryV1::new(
            Uuid::from_u128(1),
            Uuid::from_u128(2),
            Uuid::from_u128(3),
            ProjectOwnerCapabilityV1::ProjectWrite,
        )
        .expect("valid ProjectWrite query")
    }

    fn write_receipt(
        query: ProjectOwnerAuthorizationQueryV1,
        allowed: bool,
    ) -> ProjectOwnerCurrentnessReceiptV1 {
        ProjectOwnerCurrentnessReceiptV1::from_owner_result(
            1,
            allowed,
            query.actor_id(),
            query.tenant_id(),
            query.project_id(),
            query.capability(),
            Some(4),
            Some(7),
            Some(domain_project::project_owner::ProjectOwnerRoleV1::ProjectAdmin),
            Utc::now(),
        )
    }

    #[test]
    fn denied_owner_write_is_forbidden_before_fence_unavailable() {
        let query = write_query();
        let denied = validate_project_currentness_receipt(write_receipt(query, false), &query)
            .expect_err("a denied current ProjectWrite must be forbidden");
        assert_eq!(denied.status, StatusCode::FORBIDDEN);

        let allowed = validate_project_currentness_receipt(write_receipt(query, true), &query)
            .expect_err("an authorized write still needs the resource-owner fence");
        assert_eq!(allowed.status, StatusCode::SERVICE_UNAVAILABLE);
    }
}

#[cfg(test)]
mod project_member_cursor_tests {
    use super::*;

    fn authorization() -> ProjectOwnerAuthorizationQueryV1 {
        ProjectOwnerAuthorizationQueryV1::new(
            Uuid::from_u128(1),
            Uuid::from_u128(2),
            Uuid::from_u128(3),
            ProjectOwnerCapabilityV1::ProjectRead,
        )
        .expect("valid authorization")
    }

    fn cursor_wire() -> ProjectMemberCursorWireV1 {
        ProjectMemberCursorWireV1 {
            version: 1,
            actor_id: Uuid::from_u128(1),
            tenant_id: Uuid::from_u128(2),
            project_id: Uuid::from_u128(3),
            project_revision: 4,
            authorization_generation: 7,
            after_actor_id: Uuid::from_u128(8),
        }
    }

    #[test]
    fn member_cursor_round_trips_and_is_bound_to_request_scope() {
        let authorization = authorization();
        let cursor = ProjectOwnerMemberCursorV1::new(authorization, 4, 7, Uuid::from_u128(8))
            .expect("valid cursor");
        let encoded = encode_project_member_cursor(cursor).expect("encoded cursor");
        let decoded = decode_project_member_cursor(&encoded, authorization).expect("decoded");
        assert_eq!(decoded, cursor);

        let other_actor = ProjectOwnerAuthorizationQueryV1::new(
            Uuid::from_u128(9),
            Uuid::from_u128(2),
            Uuid::from_u128(3),
            ProjectOwnerCapabilityV1::ProjectRead,
        )
        .expect("valid other actor");
        assert!(decode_project_member_cursor(&encoded, other_actor).is_err());

        let other_tenant = ProjectOwnerAuthorizationQueryV1::new(
            Uuid::from_u128(1),
            Uuid::from_u128(9),
            Uuid::from_u128(3),
            ProjectOwnerCapabilityV1::ProjectRead,
        )
        .expect("valid other tenant");
        assert!(decode_project_member_cursor(&encoded, other_tenant).is_err());

        let other_project = ProjectOwnerAuthorizationQueryV1::new(
            Uuid::from_u128(1),
            Uuid::from_u128(2),
            Uuid::from_u128(9),
            ProjectOwnerCapabilityV1::ProjectRead,
        )
        .expect("valid other Project");
        assert!(decode_project_member_cursor(&encoded, other_project).is_err());
    }

    #[test]
    fn member_cursor_rejects_wrong_version_oversized_and_malformed_values() {
        let mut wire = cursor_wire();
        wire.version = 2;
        let encoded = URL_SAFE_NO_PAD.encode(serde_json::to_vec(&wire).unwrap());
        assert!(decode_project_member_cursor(&encoded, authorization()).is_err());
        assert!(decode_project_member_cursor(&"x".repeat(1025), authorization()).is_err());
        assert!(decode_project_member_cursor("not-base64-json", authorization()).is_err());
    }

    #[test]
    fn member_page_default_preserves_the_bounded_historical_limit() {
        let query: ProjectMembersQuery = serde_json::from_value(json!({})).unwrap();
        assert_eq!(
            query.limit.unwrap_or(PROJECT_OWNER_MAX_PAGE_SIZE_V1),
            PROJECT_OWNER_MAX_PAGE_SIZE_V1,
        );
    }

    #[test]
    fn project_writes_are_unavailable_without_a_resource_owner_fence() {
        let error = project_owner_write_fence_unavailable();
        assert_eq!(error.status, StatusCode::SERVICE_UNAVAILABLE);
        assert_eq!(error.code, "project_owner_currentness_fence_unavailable");
    }

    #[test]
    fn project_member_disclosure_requires_project_admin() {
        assert!(require_manager_role("project_admin").is_ok());
        for role in ["developer", "viewer"] {
            assert_eq!(
                require_manager_role(role)
                    .expect_err("non-admin role must not read Project membership")
                    .status,
                StatusCode::FORBIDDEN
            );
        }
    }

    #[test]
    fn bootstrap_and_stale_cursor_errors_are_distinct() {
        let bootstrap = map_project_owner_error(ProjectOwnerPortError::BootstrapRequired);
        let stale_cursor = map_project_owner_error(ProjectOwnerPortError::StaleCursor);
        assert_eq!(bootstrap.code, "project_owner_bootstrap_required");
        assert_eq!(stale_cursor.code, "stale_project_member_cursor");
        assert_eq!(bootstrap.status, StatusCode::SERVICE_UNAVAILABLE);
        assert_eq!(stale_cursor.status, StatusCode::UNPROCESSABLE_ENTITY);
    }
}

#[cfg(test)]
mod archive_gate_tests {
    use super::*;

    #[test]
    fn lock_facts_fail_closed() {
        assert_eq!(
            hook_retention_lock_state(&WorktreeGitLockObservation {
                state: super::super::WorktreeGitLockState::Unlocked,
                observed_at: Some(Utc::now()),
            }),
            RetentionLockState::Fresh
        );
        assert_eq!(
            hook_retention_lock_state(&WorktreeGitLockObservation {
                state: super::super::WorktreeGitLockState::Locked,
                observed_at: Some(Utc::now()),
            }),
            RetentionLockState::Conflict
        );
        assert_eq!(
            hook_retention_lock_state(&WorktreeGitLockObservation::unknown()),
            RetentionLockState::Unknown
        );
    }

    #[test]
    fn readiness_rejects_stale_and_future_observations() {
        assert!(archive_readiness_is_fresh(Utc::now()));
        assert!(!archive_readiness_is_fresh(
            Utc::now() - chrono::Duration::seconds(6)
        ));
        assert!(!archive_readiness_is_fresh(
            Utc::now() + chrono::Duration::seconds(1)
        ));
    }

    #[test]
    fn archive_gate_facts_require_fresh_observations() {
        let now = Utc::now();
        let evaluation = domain_hook::HookEvaluation {
            phase: HookPhase::BeforeWorktreeArchiveCleanup,
            decision: HookDecision::Allow,
            reason_code: domain_hook::HookReasonCode::AllowedByBuiltinBaseline,
            matched_rule_id: None,
            evaluator_api_version: domain_hook::EVALUATOR_API_VERSION,
            project_version: Some(1),
            worktree_version: None,
            policy_digest: Some([1; 32]),
            evaluated_condition_count: 0,
        };
        let fresh = ArchiveHookOutcome {
            event_id: Uuid::new_v4(),
            evaluation,
            duration_ms: 1,
            readiness_observed_at: now,
            admission_fence_expires_at: now + chrono::Duration::seconds(10),
            git_lock_observed_at: Some(now),
        };
        assert!(archive_gate_facts_are_fresh(&fresh));

        let stale_lock = ArchiveHookOutcome {
            git_lock_observed_at: Some(now - chrono::Duration::seconds(31)),
            ..fresh
        };
        assert!(!archive_gate_facts_are_fresh(&stale_lock));
    }

    #[test]
    fn admission_fence_requires_commit_margin() {
        let now = Utc::now();
        assert!(archive_fence_has_commit_margin(
            now + chrono::Duration::seconds(10)
        ));
        assert!(!archive_fence_has_commit_margin(
            now + chrono::Duration::seconds(4)
        ));
        assert!(!archive_fence_has_commit_margin(now));
    }

    #[test]
    fn archive_hook_event_names_are_stable() {
        assert_eq!(
            hook_decision_name(HookDecision::RequireHuman),
            "require_human"
        );
        assert_eq!(
            hook_reason_name(domain_hook::HookReasonCode::ExternalConditionPending),
            "external_condition_pending"
        );
    }

    #[test]
    fn management_outbox_fact_is_versioned_and_minimal() {
        let before = ManageWorktreeRow {
            project_id: Uuid::from_u128(1),
            repository_id: Uuid::from_u128(2),
            owner_user_id: Some(Uuid::from_u128(3)),
            runtime_id: Some(Uuid::from_u128(4)),
            archived: false,
            version: 7,
        };
        let archived = ManageWorktreeRow {
            project_id: before.project_id,
            repository_id: before.repository_id,
            owner_user_id: before.owner_user_id,
            runtime_id: before.runtime_id,
            archived: true,
            version: 8,
        };
        let worktree_id = Uuid::from_u128(5);
        let plan_id = Uuid::from_u128(6);

        let fact = worktree_management_outbox_fact(
            "set_archived",
            Some(true),
            worktree_id,
            plan_id,
            &before,
            &archived,
        )
        .expect("archive transition emits an owner-local fact");
        assert_eq!(fact.event_type, "worktree.archived");
        assert_eq!(
            fact.schema_version,
            WORKTREE_MANAGEMENT_OUTBOX_SCHEMA_VERSION
        );
        assert_eq!(fact.payload["worktree_id"], json!(worktree_id));
        assert_eq!(fact.payload["plan_id"], json!(plan_id));
        assert_eq!(fact.payload["transition"], "archive");
        assert_eq!(fact.payload["before"]["version"], 7);
        assert_eq!(fact.payload["after"]["version"], 8);
        assert!(fact.payload["after"]["archived"].as_bool().unwrap_or(false));
        for forbidden in [
            "owner_user_id",
            "runtime_id",
            "host_path",
            "prompt",
            "raw_logs",
        ] {
            assert!(fact.payload.get(forbidden).is_none());
        }
        assert!(
            worktree_management_outbox_fact(
                "set_archived",
                Some(true),
                worktree_id,
                plan_id,
                &before,
                &before,
            )
            .is_none()
        );

        let restored = worktree_management_outbox_fact(
            "set_archived",
            Some(false),
            worktree_id,
            Uuid::from_u128(7),
            &archived,
            &ManageWorktreeRow {
                project_id: archived.project_id,
                repository_id: archived.repository_id,
                owner_user_id: archived.owner_user_id,
                runtime_id: archived.runtime_id,
                archived: false,
                version: 9,
            },
        )
        .expect("restore transition emits an owner-local fact");
        assert_eq!(restored.event_type, "worktree.restored");
        assert_eq!(restored.payload["transition"], "restore");
        assert!(
            !restored.payload["after"]["archived"]
                .as_bool()
                .unwrap_or(true)
        );
    }

    #[test]
    fn management_request_hash_is_stable_and_detects_changed_requests() {
        let worktree_id = Uuid::from_u128(11);
        let request = ManagementPlanBody {
            operation: "set_archived".to_owned(),
            owner_user_id: None,
            archived: Some(true),
            expected_version: 4,
            correlation_id: Some(Uuid::from_u128(12)),
        };
        let replay = ManagementPlanBody {
            operation: request.operation.clone(),
            owner_user_id: request.owner_user_id,
            archived: request.archived,
            expected_version: request.expected_version,
            correlation_id: request.correlation_id,
        };
        let changed = ManagementPlanBody {
            archived: Some(false),
            ..replay
        };

        let original_hash = request_hash(worktree_id, &request).expect("hash original request");
        let replay_hash = request_hash(
            worktree_id,
            &ManagementPlanBody {
                operation: request.operation.clone(),
                owner_user_id: request.owner_user_id,
                archived: request.archived,
                expected_version: request.expected_version,
                correlation_id: request.correlation_id,
            },
        )
        .expect("hash exact replay");
        let changed_hash = request_hash(worktree_id, &changed).expect("hash changed request");

        assert_eq!(original_hash, replay_hash);
        assert_ne!(original_hash, changed_hash);
    }

    #[test]
    fn owner_assignment_does_not_emit_archive_outbox_fact() {
        let current = ManageWorktreeRow {
            project_id: Uuid::from_u128(1),
            repository_id: Uuid::from_u128(2),
            owner_user_id: Some(Uuid::from_u128(3)),
            runtime_id: None,
            archived: false,
            version: 1,
        };
        assert!(
            worktree_management_outbox_fact(
                "assign_owner",
                None,
                Uuid::from_u128(4),
                Uuid::from_u128(5),
                &current,
                &current,
            )
            .is_none()
        );
    }

    #[test]
    fn unchanged_archive_plan_preserves_worktree_version() {
        let current = ManageWorktreeRow {
            project_id: Uuid::from_u128(1),
            repository_id: Uuid::from_u128(2),
            owner_user_id: Some(Uuid::from_u128(3)),
            runtime_id: None,
            archived: true,
            version: 8,
        };
        assert!(!management_plan_changes_worktree(
            "set_archived",
            None,
            Some(true),
            &current,
        ));
        assert!(!management_plan_requires_archive_gate(
            "set_archived",
            Some(true),
            &current,
        ));
        assert!(
            worktree_management_outbox_fact(
                "set_archived",
                Some(true),
                Uuid::from_u128(4),
                Uuid::from_u128(5),
                &current,
                &current,
            )
            .is_none()
        );
    }
}
