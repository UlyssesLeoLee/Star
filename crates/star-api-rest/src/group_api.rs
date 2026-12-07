//! Cypher structural manifest.
//! CREATE
//!   (f:File {name:"group_api.rs",type:"file",language:"rust"}),(m:Module {name:"group_api",type:"module",language:"rust"}),
//!   (ga:Module {name:"group_apps",type:"module",language:"rust"}),(gp:Interface {name:"GroupAppRegistryProvider",type:"interface",language:"rust"}),
//!   (s:Class {name:"GroupApiState",type:"class"}),(r:Class {name:"GroupContextResolver",type:"class"}),(e:Class {name:"GroupApiError",type:"class"}),(cp:Module {name:"cli_sessions",type:"module",language:"rust"}),(tp:Interface {name:"TaskCliSessionProvisioner",type:"interface"}),(pe:Enum {name:"TaskCliSessionProvisionError",type:"enum"}),(cm:Class {name:"TaskCliSessionStartCommand",type:"class"}),(receipt:Class {name:"TaskCliSessionReceipt",type:"class"}),
//!   (b:Class {name:"ProjectBinding",type:"class"}),(w:Class {name:"WorktreeIndexRow",type:"class"}),
//!   (mi:Module {name:"work_items",type:"module",language:"rust"}),(mt:Module {name:"worktrees",type:"module",language:"rust"}),(ca:Module {name:"canvas",type:"module",language:"rust"}),
//!   (sn:Function {name:"GroupApiState::new",type:"function"}),(sp:Function {name:"GroupApiState::with_task_cli_session_provisioner",type:"function"}),(sf:Function {name:"GroupApiState::from_ref",type:"function"}),(rn:Function {name:"GroupContextResolver::new",type:"function"}),(rc:Function {name:"GroupContextResolver::resolve_worktree_context",type:"function"}),(fr:Function {name:"FromRef::from_ref",type:"function"}),(csr:Function {name:"cli_sessions::router",type:"function"}),
//!   (eb:Function {name:"GroupApiError::bad_request",type:"function"}),(eu:Function {name:"GroupApiError::unauthorized",type:"function"}),(ef:Function {name:"GroupApiError::forbidden",type:"function"}),(en:Function {name:"GroupApiError::not_found",type:"function"}),(ei:Function {name:"GroupApiError::internal",type:"function"}),(ec:Function {name:"GroupApiError::conflict",type:"function"}),(iv:Function {name:"GroupApiError::invalid_request",type:"function"}),(us:Function {name:"GroupApiError::service_unavailable",type:"function"}),(er:Function {name:"GroupApiError::into_response",type:"function"}),
//!   (st:Function {name:"set_tenant",type:"function"}),(ab:Function {name:"active_binding",type:"function"}),(va:Function {name:"validate_actor",type:"function"}),(rs:Function {name:"require_scope",type:"function"}),(re:Function {name:"resolve_worktree_context",type:"function"}),(bu:Function {name:"build_group_router",type:"function"}),(wp:Function {name:"worktree_projection",type:"function"}),
//!   (f)-[:CONTAINS]->(m),(m)-[:CONTAINS]->(s),(m)-[:CONTAINS]->(r),(m)-[:CONTAINS]->(e),(m)-[:CONTAINS]->(b),(m)-[:CONTAINS]->(w),(m)-[:CONTAINS]->(mi),(m)-[:CONTAINS]->(mt),(m)-[:CONTAINS]->(ca),(m)-[:CONTAINS]->(cp),(cp)-[:CONTAINS]->(tp),(cp)-[:CONTAINS]->(pe),(cp)-[:CONTAINS]->(cm),(cp)-[:CONTAINS]->(receipt),(cp)-[:CONTAINS]->(csr),
//!   (s)-[:HAS_METHOD]->(sn),(s)-[:HAS_METHOD]->(sp),(s)-[:HAS_METHOD]->(sf),(r)-[:HAS_METHOD]->(rn),(r)-[:HAS_METHOD]->(rc),(e)-[:HAS_METHOD]->(eb),(e)-[:HAS_METHOD]->(eu),(e)-[:HAS_METHOD]->(ef),(e)-[:HAS_METHOD]->(en),(e)-[:HAS_METHOD]->(ei),(e)-[:HAS_METHOD]->(ec),(e)-[:HAS_METHOD]->(iv),(e)-[:HAS_METHOD]->(us),(e)-[:HAS_METHOD]->(er),(m)-[:CONTAINS]->(fr),
//!   (m)-[:CONTAINS]->(st),(m)-[:CONTAINS]->(ab),(m)-[:CONTAINS]->(va),(m)-[:CONTAINS]->(rs),(m)-[:CONTAINS]->(re),(m)-[:CONTAINS]->(bu),(m)-[:CONTAINS]->(wp),
//!   (st)-[:CALLS]->(ei),(ab)-[:CALLS]->(ei),(ab)-[:CALLS]->(en),(va)-[:CALLS]->(eu),(rs)-[:CALLS]->(ef),(rc)-[:CALLS]->(st),(rc)-[:CALLS]->(ab),(rc)-[:CALLS]->(ei),(rc)-[:CALLS]->(en),(re)-[:CALLS]->(va),(re)-[:CALLS]->(rs),(re)-[:CALLS]->(eb),(re)-[:CALLS]->(rc),(rc)-[:CALLS]->(wp),(sn)-[:CALLS]->(rn),(bu)-[:CALLS]->(re),(bu)-[:CALLS]->(csr);

//! CYPHER STRUCTURAL MANIFEST ADDENDUM
//! MATCH (m:Module {name:"group_api",type:"module"}),(s:Class {name:"GroupApiState",type:"class"}),(e:Class {name:"GroupApiError",type:"class"}),(b:Function {name:"build_group_router",type:"function"}),(su:Function {name:"GroupApiError::service_unavailable",type:"function"});
//! CREATE (sc:Module {name:"scoped_chat",type:"module",language:"rust"}),(wf:Interface {name:"ScopedChatWorkflow",type:"interface",language:"rust"}),(sw:Function {name:"GroupApiState::with_scoped_chat_workflow",type:"function",language:"rust"}),(fu:Function {name:"GroupApiError::feature_unavailable",type:"function",language:"rust"}),(sr:Function {name:"scoped_chat::router",type:"function",language:"rust"});
//! MATCH (b:Function {name:"build_group_router",type:"function"}),(sw:Function {name:"GroupApiState::with_scoped_chat_workflow",type:"function"}),(s:Class {name:"GroupApiState",type:"class"}),(e:Class {name:"GroupApiError",type:"class"}),(fu:Function {name:"GroupApiError::feature_unavailable",type:"function"}),(sr:Function {name:"scoped_chat::router",type:"function"}),(sc:Module {name:"scoped_chat",type:"module"}),(wf:Interface {name:"ScopedChatWorkflow",type:"interface"});
//! CREATE (m)-[:CONTAINS]->(sc),(s)-[:USES]->(wf),(sw)-[:USES]->(wf),(e)-[:HAS_METHOD]->(fu),(b)-[:CALLS]->(sr),(sc)-[:CONTAINS]->(wf),(sr)-[:CALLS]->(sw),(fu)-[:CALLS]->(su);
//! CYPHER STRUCTURAL MANIFEST ADDENDUM
//! MATCH (m:Module {name:"group_api",type:"module"}),(s:Class {name:"GroupApiState",type:"class"}),(w:Interface {name:"ScopedChatWorkflow",type:"interface"});
//! CREATE (ss:Module {name:"scoped_chat_store",type:"module",language:"rust"}),(pg:Class {name:"PgScopedChatWorkflow",type:"class",language:"rust"}),(pgnew:Function {name:"PgScopedChatWorkflow::new",type:"function",language:"rust"});
//! CREATE (m)-[:CONTAINS]->(ss),(s)-[:USES]->(pg),(ss)-[:CONTAINS]->(pg),(pg)-[:USES]->(w),(pg)-[:HAS_METHOD]->(pgnew);
//! CYPHER STRUCTURAL MANIFEST ADDENDUM
//! MATCH (m:Module {name:"cli_sessions",type:"module"}),(s:Class {name:"GroupApiState",type:"class"});
//! CREATE (access:Class {name:"TaskCliSessionAccessCommand",type:"class",language:"rust"}),(status:Class {name:"TaskCliSessionStatus",type:"class",language:"rust"}),(state:Enum {name:"TaskCliSessionState",type:"enum",language:"rust"});
//! CREATE (m)-[:CONTAINS]->(access),(m)-[:CONTAINS]->(status),(m)-[:CONTAINS]->(state),(s)-[:USES]->(access);
//! CYPHER STRUCTURAL MANIFEST ADDENDUM
//! MATCH (m:Module {name:"cli_sessions",type:"module"});
//! CREATE (list:Class {name:"TaskCliSessionListCommand",type:"class",language:"rust"});
//! CREATE (m)-[:CONTAINS]->(list);
//! CYPHER STRUCTURAL MANIFEST ADDENDUM
//! MATCH (ss:Module {name:"scoped_chat_store",type:"module"});
//! CREATE (protector:Interface {name:"TranscriptBodyProtector",type:"interface",language:"rust"}),(context:Class {name:"TranscriptProtectionContext",type:"class",language:"rust"}),(body:Class {name:"ProtectedTranscriptBody",type:"class",language:"rust"});
//! CREATE (ss)-[:CONTAINS]->(protector),(ss)-[:CONTAINS]->(context),(ss)-[:CONTAINS]->(body);
//! CYPHER STRUCTURAL MANIFEST ADDENDUM
//! MATCH (m:Module {name:"group_api",type:"module"}),(ga:Module {name:"group_apps",type:"module"}),(s:Class {name:"GroupApiState",type:"class"}),(gp:Interface {name:"GroupAppRegistryProvider",type:"interface"});
//! CREATE (install:Function {name:"GroupApiState::with_group_app_registry",type:"function",language:"rust"}),(registryRouter:Function {name:"group_apps::router",type:"function",language:"rust"});
//! CREATE (m)-[:CONTAINS]->(ga),(ga)-[:CONTAINS]->(gp),(s)-[:HAS_METHOD]->(install),(install)-[:USES]->(gp),(registryRouter)-[:CALLS]->(ga);
//! CYPHER STRUCTURAL MANIFEST ADDENDUM
//! MATCH (m:Module {name:"group_api",type:"module"}),(s:Class {name:"GroupApiState",type:"class"});
//! CREATE (gls:Enum {name:"WorktreeGitLockState",type:"enum",language:"rust"}),(glo:Class {name:"WorktreeGitLockObservation",type:"class",language:"rust"}),(glq:Class {name:"WorktreeGitLockQuery",type:"class",language:"rust"}),(gle:Enum {name:"WorktreeGitLockObserverError",type:"enum",language:"rust"}),(gloi:Interface {name:"WorktreeGitLockObserver",type:"interface",language:"rust"}),(glb:Function {name:"GroupApiState::with_worktree_git_lock_observer",type:"function",language:"rust"}),(glunknown:Function {name:"WorktreeGitLockObservation::unknown",type:"function",language:"rust"}),(glnorm:Function {name:"WorktreeGitLockObservation::normalize",type:"function",language:"rust"}),(globserve:Function {name:"WorktreeGitLockObserver::observe",type:"function",language:"rust"});
//! CREATE (m)-[:CONTAINS]->(gls),(m)-[:CONTAINS]->(glo),(m)-[:CONTAINS]->(glq),(m)-[:CONTAINS]->(gle),(m)-[:CONTAINS]->(gloi),(s)-[:HAS_METHOD]->(glb),(glo)-[:HAS_METHOD]->(glunknown),(glo)-[:HAS_METHOD]->(glnorm),(gloi)-[:HAS_METHOD]->(globserve),(glb)-[:USES]->(gloi),(glnorm)-[:USES]->(gls);

//! CYPHER STRUCTURAL MANIFEST ADDENDUM
//! MATCH (m:Module {name:"group_api",type:"module"}),(s:Class {name:"GroupApiState",type:"class"}),(b:Function {name:"build_group_router",type:"function"});
//! CREATE (wl:Module {name:"worktree_lifecycle",type:"module",language:"rust"}),(wp:Interface {name:"RunWorktreeLifecycleProvider",type:"interface",language:"rust"}),(install:Function {name:"GroupApiState::with_run_worktree_lifecycle_provider",type:"function",language:"rust"}),(wlRouter:Function {name:"worktree_lifecycle::router",type:"function",language:"rust"});
//! CREATE (m)-[:CONTAINS]->(wl),(wl)-[:CONTAINS]->(wp),(s)-[:USES]->(wp),(s)-[:HAS_METHOD]->(install),(install)-[:USES]->(wp),(b)-[:CALLS]->(wlRouter);
//! CYPHER STRUCTURAL MANIFEST ADDENDUM
//! MATCH (m:Module {name:"group_api",type:"module"}),(b:Function {name:"build_group_router",type:"function"});
//! CREATE (trm:Module {name:"task_runs",type:"module",language:"rust"}),(trr:Function {name:"task_runs::router",type:"function",language:"rust"});
//! CREATE (m)-[:CONTAINS]->(trm),(b)-[:CALLS]->(trr);
//! CYPHER STRUCTURAL MANIFEST ADDENDUM
//! MATCH (m:Module {name:"group_api",type:"module"}),(b:Function {name:"build_group_router",type:"function"});
//! CREATE (hpm:Module {name:"hook_policies",type:"module",language:"rust"}),(hpr:Function {name:"hook_policies::router",type:"function",language:"rust"});
//! CREATE (m)-[:CONTAINS]->(hpm),(b)-[:CALLS]->(hpr);
//! CYPHER STRUCTURAL MANIFEST ADDENDUM
//! MATCH (m:Module {name:"group_api",type:"module"}),(s:Class {name:"GroupApiState",type:"class"});
//! CREATE (archiveQuery:Class {name:"WorktreeArchiveReadinessQuery",type:"class",language:"rust",visibility:"pub"}),(archiveReadiness:Class {name:"WorktreeArchiveReadiness",type:"class",language:"rust",visibility:"pub"}),(archiveError:Enum {name:"WorktreeArchiveReadinessError",type:"enum",language:"rust",visibility:"pub"}),(archiveObserver:Interface {name:"WorktreeArchiveReadinessObserver",type:"interface",language:"rust",visibility:"pub"}),(archiveInstall:Function {name:"GroupApiState::with_worktree_archive_readiness_observer",type:"function",language:"rust"}),(prepare:Function {name:"WorktreeArchiveReadinessObserver::prepare_and_observe",type:"function",language:"rust"});
//! CREATE (m)-[:CONTAINS]->(archiveQuery),(m)-[:CONTAINS]->(archiveReadiness),(m)-[:CONTAINS]->(archiveError),(m)-[:CONTAINS]->(archiveObserver),(s)-[:HAS_METHOD]->(archiveInstall),(archiveObserver)-[:HAS_METHOD]->(prepare),(archiveInstall)-[:USES]->(archiveObserver),(s)-[:USES]->(archiveObserver);
//! CYPHER STRUCTURE MANIFEST ADDENDUM
//! MATCH (s:Class {name:"GroupApiState",type:"class"}),(p:Interface {name:"TaskCliSessionProvisioner",type:"interface"});
//! CREATE (available:Function {name:"GroupApiState::run_admission_producer_available",type:"function",language:"rust"});
//! CREATE (s)-[:HAS_METHOD]->(available),(available)-[:CALLS]->(p);
//! CYPHER STRUCTURAL MANIFEST ADDENDUM
//! MATCH (s:Class {name:"GroupApiState",type:"class"}),(available:Function {name:"GroupApiState::run_admission_producer_available",type:"function"}),(p:Interface {name:"TaskCliSessionProvisioner",type:"interface"});
//! CREATE (profileCapability:Function {name:"TaskCliSessionProvisioner::supports_profile_bound_run_admission",type:"function",language:"rust"}),(p)-[:HAS_METHOD]->(profileCapability),(available)-[:CALLS]->(profileCapability);
//! CREATE (catalogCapability:Function {name:"TaskCliSessionProvisioner::supports_current_execution_catalogs",type:"function",language:"rust"}),(p)-[:HAS_METHOD]->(catalogCapability),(available)-[:CALLS]->(catalogCapability);
//! CYPHER STRUCTURAL MANIFEST ADDENDUM
//! MATCH (m:Module {name:"group_api",type:"module"}),(b:Function {name:"build_group_router",type:"function"});
//! CREATE (ep:Module {name:"execution_profiles",type:"module",language:"rust"}),(epr:Function {name:"execution_profiles::router",type:"function",language:"rust"});
//! CREATE (m)-[:CONTAINS]->(ep),(b)-[:CALLS]->(epr);
//! CYPHER STRUCTURAL MANIFEST ADDENDUM
//! MATCH (m:Module {name:"group_api",type:"module"}),(b:Function {name:"build_group_router",type:"function"});
//! CREATE (epa:Module {name:"execution_profile_admin",type:"module",language:"rust"}),(epar:Function {name:"execution_profile_admin::router",type:"function",language:"rust"});
//! CREATE (m)-[:CONTAINS]->(epa),(b)-[:CALLS]->(epar);
//! CREATE (ec:Module {name:"execution_catalogs",type:"module",language:"rust"}),(ecLoad:Function {name:"execution_catalogs::load_current_execution_admission_snapshot",type:"function",language:"rust"}),(ecRecheck:Function {name:"execution_catalogs::recheck_current_execution_admission_snapshot",type:"function",language:"rust"});
//! CREATE (m)-[:CONTAINS]->(ec),(ecLoad)-[:CALLS]->(ecRecheck);
//! CYPHER STRUCTURAL MANIFEST ADDENDUM
//! MATCH (m:Module {name:"group_api",type:"module"});
//! CREATE (xr:Module {name:"execution_resources",type:"module",language:"rust"});
//! CREATE (m)-[:CONTAINS]->(xr);
//! CYPHER STRUCTURAL MANIFEST ADDENDUM
//! MATCH (m:Module {name:"group_api",type:"module"}),(b:Function {name:"build_group_router",type:"function"})
//! CREATE (erun:Module {name:"engineering_runs",type:"module",language:"rust"}),(erouter:Function {name:"engineering_runs::router",type:"function",language:"rust"}),
//! (m)-[:CONTAINS]->(erun),(b)-[:CALLS]->(erouter);
//! CYPHER STRUCTURAL MANIFEST ADDENDUM
//! MATCH (m:Module {name:"group_api",type:"module"}),(s:Class {name:"GroupApiState",type:"class"}),(e:Class {name:"GroupApiError",type:"class"}),(sn:Function {name:"GroupApiState::new",type:"function"});
//! CREATE (tcp:Interface {name:"RunTaskCardCommandPort",type:"interface",language:"rust"}),(tpa:Class {name:"PgRunTaskCardAdapter",type:"class",language:"rust"}),(adapterNew:Function {name:"PgRunTaskCardAdapter::new",type:"function",language:"rust"}),(mapTaskError:Function {name:"GroupApiError::from_run_task_card",type:"function",language:"rust"}),(taskError:Enum {name:"RunTaskCardError",type:"enum",language:"rust"});
//! CREATE (m)-[:USES]->(tcp),(m)-[:USES]->(tpa),(s)-[:USES]->(tcp),(s)-[:USES]->(tpa),(sn)-[:CALLS]->(adapterNew),(e)-[:HAS_METHOD]->(mapTaskError),(mapTaskError)-[:USES]->(taskError);
//! CYPHER STRUCTURAL MANIFEST ADDENDUM
//! MATCH (m:Module {name:"group_api",type:"module"}),(s:Class {name:"GroupApiState",type:"class"}),(b:Function {name:"build_group_router",type:"function"}),(p:Interface {name:"TaskEventQueryPort",type:"interface"});
//! CREATE (ba:Module {name:"bi_analytics",type:"module",language:"rust"}),(install:Function {name:"GroupApiState::with_bi_task_event_query_port",type:"function",language:"rust"}),(ar:Function {name:"bi_analytics::router",type:"function",language:"rust"});
//! CREATE (m)-[:CONTAINS]->(ba),(s)-[:USES]->(p),(s)-[:HAS_METHOD]->(install),(install)-[:USES]->(p),(b)-[:CALLS]->(ar);
//! CYPHER STRUCTURAL MANIFEST ADDENDUM
//! MATCH (m:Module {name:"group_api",type:"module"});
//! CREATE (cb:Module {name:"context_bounds",type:"module",language:"rust"});
//! CREATE (m)-[:CONTAINS]->(cb);
use std::{sync::Arc, time::Duration};
pub use worktree_lifecycle::{
    ProjectWorktreeRepository, RunWorktreeCreateCommand, RunWorktreeImportCandidatesQuery,
    RunWorktreeImportCommand, RunWorktreeLifecycleProvider, RunWorktreeLifecycleReceipt,
    RunWorktreeLifecycleState, RunWorktreeRepositoryQuery, WorktreeImportCandidate,
    WorktreeLifecycleProviderError,
};

use async_trait::async_trait;
use axum::{
    extract::{FromRef, Path, State},
    http::StatusCode,
    response::{IntoResponse, Response},
    routing::get,
    Json, Router,
};
use bi_owner_runtime::TaskEventQueryPort;
use chrono::{DateTime, Utc};
use domain_work_item::run_task_card::RunTaskCardCommandPort;
use domain_work_item::run_task_card::RunTaskCardError;
use infrastructure::run_task_card_pg::PgRunTaskCardAdapter;
use serde::{Deserialize, Serialize};
use star_pg_adapter::repository::{DeviceBindingRepository, PgDeviceBindingRepository};
// @cypher schema=1 source_sha256=a96492f0327f86f1e67244cb7862e085c18fb3962a4ee73703f95f3e0d35905a
// MERGE (self:File {path:"crates/star-api-rest/src/group_api.rs"})
// MERGE (api:Symbol {id:"crates/star-api-rest/src/group_api.rs::module",kind:"module"})
// MERGE (build:Symbol {id:"crates/star-api-rest/src/group_api.rs::build_group_router",kind:"function"})
// MERGE (schedules:Symbol {id:"crates/star-api-rest/src/group_api/schedule_rules.rs::module",kind:"module"})
// MERGE (schedule_router:Symbol {id:"crates/star-api-rest/src/group_api/schedule_rules.rs::router",kind:"function"})
// MERGE (self)-[:DEFINES]->(api)
// MERGE (api)-[:DEFINES]->(build)
// MERGE (api)-[:DEFINES]->(schedules)
// MERGE (self)-[:CALLS]->(schedule_router)
// MERGE (build)-[:CALLS]->(schedule_router)
// MERGE (taskState:Type {id:"crates/star-api-rest/src/group_api.rs::GroupApiState",kind:"struct"})
// MERGE (taskPort:Symbol {id:"crates/domain-work-item/src/run_task_card.rs::RunTaskCardCommandPort",kind:"trait"})
// MERGE (taskAdapter:Type {id:"crates/infrastructure/src/run_task_card_pg.rs::PgRunTaskCardAdapter",kind:"struct"})
// MERGE (taskStateNew:Symbol {id:"crates/star-api-rest/src/group_api.rs::GroupApiState.new",kind:"method"})
// MERGE (taskAdapterNew:Symbol {id:"crates/infrastructure/src/run_task_card_pg.rs::PgRunTaskCardAdapter.new",kind:"method"})
// MERGE (api)-[:DEFINES]->(taskState)
// MERGE (taskState)-[:USES_TYPE]->(taskPort)
// MERGE (taskState)-[:USES_TYPE]->(taskAdapter)
// MERGE (taskState)-[:HAS_METHOD]->(taskStateNew)
// MERGE (taskStateNew)-[:CREATES]->(taskAdapter)
// MERGE (taskStateNew)-[:CALLS]->(taskAdapterNew)
// MERGE (taskStateNew)-[:USES_TYPE]->(taskPort)
// MERGE (biAnalytics:Symbol {id:"crates/star-api-rest/src/group_api/bi_analytics.rs::module",kind:"module"})
// MERGE (biAnalyticsRouter:Symbol {id:"crates/star-api-rest/src/group_api/bi_analytics.rs::router",kind:"function"})
// MERGE (biQueryPort:Type {id:"bi_owner_runtime::TaskEventQueryPort",kind:"trait"})
// MERGE (biQueryInstall:Symbol {id:"crates/star-api-rest/src/group_api.rs::GroupApiState.with_bi_task_event_query_port",kind:"method"})
// MERGE (runWorktreeBindings:Symbol {id:"crates/star-api-rest/src/group_api/run_worktree_bindings.rs::module",kind:"module"})
// MERGE (runWorktreeBindingsRouter:Symbol {id:"crates/star-api-rest/src/group_api/run_worktree_bindings.rs::router",kind:"function"})
// MERGE (worktreeLifecycle:Symbol {id:"crates/star-api-rest/src/group_api/worktree_lifecycle.rs::module",kind:"module"})
// MERGE (worktreeLifecycleRouter:Symbol {id:"crates/star-api-rest/src/group_api/worktree_lifecycle.rs::router",kind:"function"})
// MERGE (runLifecycleProvider:Type {id:"crates/star-api-rest/src/group_api/worktree_lifecycle.rs::RunWorktreeLifecycleProvider",kind:"trait"})
// MERGE (runLifecycleInstall:Symbol {id:"crates/star-api-rest/src/group_api.rs::GroupApiState.with_run_worktree_lifecycle_provider",kind:"method"})
// MERGE (runLifecycleField:Symbol {id:"crates/star-api-rest/src/group_api.rs::GroupApiState.run_worktree_lifecycle_provider",kind:"field"})
// MERGE (canvasWakeModule:Symbol {id:"crates/star-api-rest/src/group_api/canvas_event_stream.rs::module",kind:"module"})
// MERGE (canvasWakeHub:Type {id:"crates/star-api-rest/src/group_api/canvas_event_stream.rs::CanvasEventWakeHub",kind:"struct"})
// MERGE (canvasWakeRouter:Symbol {id:"crates/star-api-rest/src/group_api/canvas_event_stream.rs::router",kind:"function"})
// MERGE (canvasWakeStart:Symbol {id:"crates/star-api-rest/src/group_api/canvas_event_stream.rs::CanvasEventWakeHub.start",kind:"method"})
// MERGE (canvasWakeInstall:Symbol {id:"crates/star-api-rest/src/group_api.rs::GroupApiState.with_canvas_event_wake_hub",kind:"method"})
// MERGE (canvasWakeField:Symbol {id:"crates/star-api-rest/src/group_api.rs::GroupApiState.canvas_event_wake_hub",kind:"field"})
// MERGE (api)-[:DEFINES]->(biAnalytics)
// MERGE (api)-[:DEFINES]->(runWorktreeBindings)
// MERGE (api)-[:DEFINES]->(worktreeLifecycle)
// MERGE (self)-[:CALLS]->(biAnalyticsRouter)
// MERGE (build)-[:CALLS]->(biAnalyticsRouter)
// MERGE (self)-[:CALLS]->(runWorktreeBindingsRouter)
// MERGE (build)-[:CALLS]->(runWorktreeBindingsRouter)
// MERGE (self)-[:IMPORTS]->(runLifecycleProvider)
// MERGE (taskState)-[:USES_TYPE]->(runLifecycleProvider)
// MERGE (taskState)-[:DEFINES]->(runLifecycleField)
// MERGE (taskState)-[:HAS_METHOD]->(runLifecycleInstall)
// MERGE (taskStateNew)-[:WRITES]->(runLifecycleField)
// MERGE (runLifecycleInstall)-[:USES_TYPE]->(runLifecycleProvider)
// MERGE (runLifecycleInstall)-[:WRITES]->(runLifecycleField)
// MERGE (self)-[:CALLS]->(worktreeLifecycleRouter)
// MERGE (build)-[:CALLS]->(worktreeLifecycleRouter)
// MERGE (api)-[:DEFINES]->(canvasWakeModule)
// MERGE (canvasWakeModule)-[:DEFINES]->(canvasWakeHub)
// MERGE (canvasWakeModule)-[:DEFINES]->(canvasWakeRouter)
// MERGE (canvasWakeHub)-[:HAS_METHOD]->(canvasWakeStart)
// MERGE (self)-[:CALLS]->(canvasWakeRouter)
// MERGE (build)-[:CALLS]->(canvasWakeRouter)
// MERGE (taskState)-[:USES_TYPE]->(canvasWakeHub)
// MERGE (taskState)-[:HAS_METHOD]->(canvasWakeInstall)
// MERGE (canvasWakeInstall)-[:USES_TYPE]->(canvasWakeHub)
// MERGE (canvasWakeInstall)-[:WRITES]->(canvasWakeField)
// MERGE (taskState)-[:USES_TYPE]->(biQueryPort)
// MERGE (taskState)-[:HAS_METHOD]->(biQueryInstall)
// MERGE (biQueryInstall)-[:USES_TYPE]->(biQueryPort)
// MERGE (deviceRepo:Type {id:"star_pg_adapter::repository::DeviceBindingRepository",kind:"trait"})
// MERGE (testCtor:Symbol {id:"crates/star-api-rest/src/group_api.rs::GroupApiState.new_with_device_binding_repo",kind:"method"})
// MERGE (taskState)-[:USES_TYPE]->(deviceRepo)
// MERGE (taskState)-[:HAS_METHOD]->(testCtor)
// MERGE (testCtor)-[:USES_TYPE]->(deviceRepo)
// MERGE (testCtor)-[:CALLS]->(taskStateNew)
// @endcypher

use serde_json::{json, Value};
use sqlx::{FromRow, PgPool, Postgres, Transaction};
use uuid::Uuid;

use crate::auth::{
    oauth::{AuthenticatedDeviceContext, AuthenticatedUser},
    AuthUser, JwtConfig,
};

mod bi_analytics;
mod canvas;
mod canvas_event_stream;
mod cli_sessions;
pub mod context_bounds;
mod engineering_runs;
mod execution_catalogs;
mod execution_profile_admin;
mod execution_profiles;
mod execution_resources;
mod group_apps;
pub(super) mod hook_policies;
mod run_worktree_bindings;
mod schedule_rules;
mod scoped_chat;
mod scoped_chat_store;
mod task_runs;
mod work_items;
mod worktree_lifecycle;
mod worktrees;

pub use canvas_event_stream::CanvasEventWakeHub;
pub use cli_sessions::{
    TaskCliSessionAccessCommand, TaskCliSessionListCommand, TaskCliSessionProvisionError,
    TaskCliSessionProvisioner, TaskCliSessionReceipt, TaskCliSessionStartCommand,
    TaskCliSessionState, TaskCliSessionStatus,
};
pub use execution_catalogs::CurrentExecutionAdmissionSnapshot;
pub use group_apps::{
    GroupAppNavigationEntry, GroupAppRegistryError, GroupAppRegistryProvider,
    GroupAppRegistryQuery, GroupAppRegistrySnapshot, PgGroupAppRegistryProvider,
};
pub use scoped_chat::{
    AuthorizedChatTarget, ScopedChatCommand, ScopedChatEntityRef, ScopedChatReceipt,
    ScopedChatScope, ScopedChatWorkflow, ScopedChatWorkflowError,
};
pub use scoped_chat_store::{
    PgScopedChatWorkflow, ProtectedTranscriptBody, TranscriptBodyProtector,
    TranscriptProtectionContext,
};
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum WorktreeGitLockState {
    Locked,
    Unlocked,
    Unknown,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct WorktreeGitLockObservation {
    pub state: WorktreeGitLockState,
    pub observed_at: Option<DateTime<Utc>>,
}

impl WorktreeGitLockObservation {
    pub fn unknown() -> Self {
        Self {
            state: WorktreeGitLockState::Unknown,
            observed_at: None,
        }
    }

    fn normalize(self, now: DateTime<Utc>) -> Self {
        if self.state == WorktreeGitLockState::Unknown {
            return self;
        }
        match self.observed_at {
            Some(observed_at)
                if observed_at <= now
                    && now.signed_duration_since(observed_at) <= chrono::Duration::seconds(30) =>
            {
                self
            }
            observed_at => Self {
                state: WorktreeGitLockState::Unknown,
                observed_at,
            },
        }
    }
}

#[derive(Debug, Clone)]
pub struct WorktreeGitLockQuery {
    pub tenant_id: Uuid,
    pub project_id: Uuid,
    pub repository_id: Uuid,
    pub worktree_id: Uuid,
    pub runtime_id: Uuid,
}

#[derive(Debug, thiserror::Error)]
#[error("host runtime Git lock observation is unavailable")]
pub enum WorktreeGitLockObserverError {
    Unavailable,
}

#[async_trait]
pub trait WorktreeGitLockObserver: Send + Sync {
    async fn observe(
        &self,
        query: WorktreeGitLockQuery,
    ) -> Result<WorktreeGitLockObservation, WorktreeGitLockObserverError>;
}

/// Trusted host-runtime input for a destructive Worktree archive. The observer must request
/// bounded drain/cancel for this confirmed operation before returning a readiness snapshot.
/// It must fence new Worktree admissions until the returned fence expiry; repeated requests with
/// the same operation ID must be safe and must not start duplicate drain/cleanup work.
#[derive(Debug, Clone)]
pub struct WorktreeArchiveReadinessQuery {
    /// Stable identity of the confirmed management plan.
    pub operation_id: Uuid,
    pub tenant_id: Uuid,
    pub project_id: Uuid,
    pub repository_id: Uuid,
    pub worktree_id: Uuid,
    pub runtime_id: Uuid,
    pub actor_id: Uuid,
    pub expected_lifecycle_version: i32,
    pub correlation_id: Uuid,
    pub max_drain_wait: Duration,
}

/// Bounded host-runtime facts after the requested drain attempt.
#[derive(Debug, Clone)]
pub struct WorktreeArchiveReadiness {
    pub observed_at: DateTime<Utc>,
    /// The host admission fence remains active through this instant.
    pub admission_fence_expires_at: DateTime<Utc>,
    pub runtime_healthy: bool,
    pub drain_completed: bool,
    pub active_run_count: u32,
    pub active_agent_lease_count: u32,
    pub file_claim_count: u32,
    pub owned_process_count: u32,
}

#[derive(Debug, thiserror::Error)]
pub enum WorktreeArchiveReadinessError {
    #[error("host runtime archive readiness is unavailable")]
    Unavailable,
}

#[async_trait]
pub trait WorktreeArchiveReadinessObserver: Send + Sync {
    async fn prepare_and_observe(
        &self,
        query: WorktreeArchiveReadinessQuery,
    ) -> Result<WorktreeArchiveReadiness, WorktreeArchiveReadinessError>;
}

#[derive(Clone)]
pub struct GroupApiState {
    jwt: Arc<JwtConfig>,
    resolver: GroupContextResolver,
    device_binding_repo: Arc<dyn DeviceBindingRepository>,
    run_task_card_command_port: Arc<dyn RunTaskCardCommandPort>,
    run_task_card_pg_adapter: Arc<PgRunTaskCardAdapter>,
    task_cli_session_provisioner: Option<Arc<dyn TaskCliSessionProvisioner>>,
    scoped_chat_workflow: Option<Arc<dyn ScopedChatWorkflow>>,
    group_app_registry: Option<Arc<dyn GroupAppRegistryProvider>>,
    worktree_git_lock_observer: Option<Arc<dyn WorktreeGitLockObserver>>,
    worktree_archive_readiness_observer: Option<Arc<dyn WorktreeArchiveReadinessObserver>>,
    run_worktree_lifecycle_provider: Option<Arc<dyn RunWorktreeLifecycleProvider>>,
    bi_task_event_query_port: Option<Arc<dyn TaskEventQueryPort>>,
    canvas_event_wake_hub: Option<Arc<CanvasEventWakeHub>>,
}

impl GroupApiState {
    /// JWT 验签配置 (供 supplemental SCM 路由的 AuthenticatedUser extractor 复用)
    pub fn jwt_config(&self) -> Arc<JwtConfig> {
        self.jwt.clone()
    }

    /// 设备绑定仓储 (供 supplemental SCM 路由的 AuthenticatedUser extractor 复用)
    pub fn device_binding_repository(&self) -> Arc<dyn DeviceBindingRepository> {
        Arc::clone(&self.device_binding_repo)
    }

    pub fn new(jwt: Arc<JwtConfig>, pool: PgPool) -> Self {
        let run_task_card_pg_adapter = Arc::new(PgRunTaskCardAdapter::new(pool.clone()));
        let device_binding_repo: Arc<dyn DeviceBindingRepository> =
            Arc::new(PgDeviceBindingRepository::new(pool.clone()));
        let run_task_card_command_port: Arc<dyn RunTaskCardCommandPort> =
            run_task_card_pg_adapter.clone();
        Self {
            jwt,
            resolver: GroupContextResolver::new(pool),
            device_binding_repo,
            run_task_card_command_port,
            run_task_card_pg_adapter,
            task_cli_session_provisioner: None,
            scoped_chat_workflow: None,
            group_app_registry: None,
            worktree_git_lock_observer: None,
            worktree_archive_readiness_observer: None,
            run_worktree_lifecycle_provider: None,
            bi_task_event_query_port: None,
            canvas_event_wake_hub: None,
        }
    }

    /// Test seam: same as [`Self::new`] but with a stubbed device-binding repository,
    /// so route tests can exercise authenticated handlers without a live PostgreSQL
    /// device-binding table (per W16 device-identity hardening).
    #[cfg(test)]
    pub(crate) fn new_with_device_binding_repo(
        jwt: Arc<JwtConfig>,
        pool: PgPool,
        device_binding_repo: Arc<dyn DeviceBindingRepository>,
    ) -> Self {
        let mut state = Self::new(jwt, pool);
        state.device_binding_repo = device_binding_repo;
        state
    }

    /// Install the trusted Local Runtime session provisioner for Task Card CLI routes.
    pub fn with_task_cli_session_provisioner(
        mut self,
        provisioner: Arc<dyn TaskCliSessionProvisioner>,
    ) -> Self {
        self.task_cli_session_provisioner = Some(provisioner);
        self
    }

    /// Install the trusted scope-aware chat/L0 workflow adapter.
    pub fn with_scoped_chat_workflow(mut self, workflow: Arc<dyn ScopedChatWorkflow>) -> Self {
        self.scoped_chat_workflow = Some(workflow);
        self
    }

    /// Install a trusted provider for the current, authorized Group App navigation projection.
    pub fn with_group_app_registry(mut self, registry: Arc<dyn GroupAppRegistryProvider>) -> Self {
        self.group_app_registry = Some(registry);
        self
    }

    /// Install the trusted host-runtime observer for current Git worktree lock state.
    pub fn with_worktree_git_lock_observer(
        mut self,
        observer: Arc<dyn WorktreeGitLockObserver>,
    ) -> Self {
        self.worktree_git_lock_observer = Some(observer);
        self
    }

    /// Install the trusted Local Runtime drain/readiness observer for archive commands.
    pub fn with_worktree_archive_readiness_observer(
        mut self,
        observer: Arc<dyn WorktreeArchiveReadinessObserver>,
    ) -> Self {
        self.worktree_archive_readiness_observer = Some(observer);
        self
    }

    /// Install a trusted Run-scoped Git Worktree lifecycle adapter.
    pub fn with_run_worktree_lifecycle_provider(
        mut self,
        provider: Arc<dyn RunWorktreeLifecycleProvider>,
    ) -> Self {
        self.run_worktree_lifecycle_provider = Some(provider);
        self
    }

    /// Install the least-privilege BI owner reader for Run-scoped Task analytics.
    pub fn with_bi_task_event_query_port(
        mut self,
        query_port: Arc<dyn TaskEventQueryPort>,
    ) -> Self {
        self.bi_task_event_query_port = Some(query_port);
        self
    }

    /// Install the process-local fanout hub backed by transactional Canvas Outbox wakeups.
    pub fn with_canvas_event_wake_hub(mut self, hub: Arc<CanvasEventWakeHub>) -> Self {
        self.canvas_event_wake_hub = Some(hub);
        self
    }

    pub(super) fn run_admission_producer_available(&self) -> bool {
        self.task_cli_session_provisioner
            .as_ref()
            .is_some_and(|provisioner| {
                provisioner.supports_run_admission()
                    && provisioner.supports_current_execution_catalogs()
                    && provisioner.supports_profile_bound_run_admission()
            })
    }
}

impl FromRef<GroupApiState> for Arc<JwtConfig> {
    fn from_ref(state: &GroupApiState) -> Self {
        state.jwt.clone()
    }
}

impl FromRef<GroupApiState> for Arc<dyn DeviceBindingRepository> {
    fn from_ref(state: &GroupApiState) -> Self {
        Arc::clone(&state.device_binding_repo)
    }
}

#[derive(Clone)]
pub struct GroupContextResolver {
    pool: PgPool,
}

impl GroupContextResolver {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    async fn resolve_worktree_context(
        &self,
        actor: &AuthUser,
        worktree_id: Uuid,
    ) -> Result<Value, GroupApiError> {
        let mut tx = self
            .pool
            .begin()
            .await
            .map_err(|_| GroupApiError::internal())?;
        set_tenant(&mut tx, actor.tenant_id).await?;
        let worktree = sqlx::query_as::<_, WorktreeIndexRow>(
            r#"
            SELECT w.id, w.name, w.repo_id, w.workspace_id, p.project_id, w.parent_id,
                   w.owner_user_id, w.work_item_id, w.agent_id, w.agent_session_id, w.runtime_id,
                   w.branch, w.human_state, w.machine_state,
                   w.ahead, w.behind, w.dirty, w.health_score, w.last_activity, w.test_state,
                   w.risk_count, w.locked, w.archived, w.version, w.pull_request_url,
                   w.created_at, w.updated_at
            FROM worktree_canvas_worktree w
            JOIN multica.worktree_project_binding p
              ON p.tenant_id = w.tenant_id AND p.worktree_id = w.id
             AND p.project_id = w.project_id AND p.valid_to IS NULL
            WHERE w.id = $1 AND w.tenant_id = $2
            FOR SHARE OF w, p
            "#,
        )
        .bind(worktree_id)
        .bind(actor.tenant_id)
        .fetch_optional(&mut *tx)
        .await
        .map_err(|_| GroupApiError::internal())?
        .ok_or_else(GroupApiError::not_found)?;
        let binding = active_binding(&mut tx, actor, worktree.project_id).await?;
        tx.commit().await.map_err(|_| GroupApiError::internal())?;

        let granted_scopes: Vec<String> = actor
            .scope
            .split_ascii_whitespace()
            .map(str::to_owned)
            .collect();
        Ok(json!({
            "group_context": {
                "tenant_id": actor.tenant_id,
                "workspace_id": worktree.workspace_id,
                "project_id": worktree.project_id,
                "repository_id": worktree.repo_id,
                "worktree_id": worktree.id,
                "actor_id": actor.user_id,
                "actor_kind": "user",
                "actor_roles": [binding.role],
                "granted_scopes": granted_scopes,
                "context_version": binding.version,
                "resolved_at": chrono::Utc::now(),
                "permission_snapshot_ref": format!("{}:v{}", binding.id, binding.version),
                "correlation_id": Uuid::new_v4(),
            },
            "worktree": worktree_projection(worktree, WorktreeGitLockObservation::unknown()),
        }))
    }
}

#[derive(Debug)]
struct GroupApiError {
    status: StatusCode,
    code: &'static str,
}

impl GroupApiError {
    fn bad_request() -> Self {
        Self {
            status: StatusCode::BAD_REQUEST,
            code: "invalid_id",
        }
    }
    fn unauthorized() -> Self {
        Self {
            status: StatusCode::UNAUTHORIZED,
            code: "invalid_actor",
        }
    }
    fn forbidden() -> Self {
        Self {
            status: StatusCode::FORBIDDEN,
            code: "insufficient_scope",
        }
    }
    fn not_found() -> Self {
        Self {
            status: StatusCode::NOT_FOUND,
            code: "resource_not_found",
        }
    }
    fn internal() -> Self {
        Self {
            status: StatusCode::INTERNAL_SERVER_ERROR,
            code: "internal_error",
        }
    }

    fn service_unavailable() -> Self {
        Self {
            status: StatusCode::SERVICE_UNAVAILABLE,
            code: "task_cli_runtime_unavailable",
        }
    }

    fn feature_unavailable(code: &'static str) -> Self {
        Self {
            status: StatusCode::SERVICE_UNAVAILABLE,
            code,
        }
    }

    fn conflict(code: &'static str) -> Self {
        Self {
            status: StatusCode::CONFLICT,
            code,
        }
    }

    fn invalid_request(code: &'static str) -> Self {
        Self {
            status: StatusCode::UNPROCESSABLE_ENTITY,
            code,
        }
    }

    fn from_run_task_card(error: RunTaskCardError) -> Self {
        Self {
            status: StatusCode::from_u16(error.http_status())
                .unwrap_or(StatusCode::INTERNAL_SERVER_ERROR),
            code: error.code(),
        }
    }
}

impl IntoResponse for GroupApiError {
    fn into_response(self) -> Response {
        (self.status, Json(json!({ "error": { "code": self.code } }))).into_response()
    }
}

#[derive(Debug, FromRow)]
struct ProjectBinding {
    id: Uuid,
    role: String,
    version: i32,
}

#[derive(Debug, FromRow)]
struct WorktreeIndexRow {
    id: Uuid,
    name: String,
    repo_id: Uuid,
    workspace_id: Uuid,
    project_id: Uuid,
    parent_id: Option<Uuid>,
    owner_user_id: Option<Uuid>,
    work_item_id: Option<Uuid>,
    agent_id: Option<Uuid>,
    agent_session_id: Option<Uuid>,
    runtime_id: Option<Uuid>,
    branch: String,
    human_state: String,
    machine_state: String,
    ahead: i32,
    behind: i32,
    dirty: bool,
    health_score: i16,
    last_activity: chrono::DateTime<chrono::Utc>,
    test_state: String,
    risk_count: i32,
    locked: bool,
    archived: bool,
    version: i32,
    pull_request_url: Option<String>,
    created_at: chrono::DateTime<chrono::Utc>,
    updated_at: chrono::DateTime<chrono::Utc>,
}

fn worktree_projection(row: WorktreeIndexRow, git_lock: WorktreeGitLockObservation) -> Value {
    json!({
        "id": row.id,
        "name": row.name,
        "repository_id": row.repo_id,
        "workspace_id": row.workspace_id,
        "project_id": row.project_id,
        "parent_id": row.parent_id,
        "owner_user_id": row.owner_user_id,
        "work_item_id": row.work_item_id,
        "agent_id": row.agent_id,
        "agent_session_id": row.agent_session_id,
        "runtime_id": row.runtime_id,
        "branch": row.branch,
        "human_state": row.human_state,
        "machine_state": row.machine_state,
        "ahead": row.ahead,
        "behind": row.behind,
        "dirty": row.dirty,
        "health_score": row.health_score,
        "last_activity": row.last_activity,
        "test_state": row.test_state,
        "risk_count": row.risk_count,
        "locked": row.locked,
        "git_lock": {
            "state": git_lock.state,
            "source": if git_lock.observed_at.is_some() { "host_runtime" } else { "unavailable" },
            "observed_at": git_lock.observed_at,
        },
        "archived": row.archived,
        "version": row.version,
        "pull_request_url": row.pull_request_url,
        "created_at": row.created_at,
        "updated_at": row.updated_at,
    })
}

async fn set_tenant(
    tx: &mut Transaction<'_, Postgres>,
    tenant_id: Uuid,
) -> Result<(), GroupApiError> {
    sqlx::query("SELECT set_config('app.tenant_id', $1, true)")
        .bind(tenant_id.to_string())
        .execute(&mut **tx)
        .await
        .map_err(|_| GroupApiError::internal())?;
    Ok(())
}

async fn active_binding(
    tx: &mut Transaction<'_, Postgres>,
    actor: &AuthUser,
    project_id: Uuid,
) -> Result<ProjectBinding, GroupApiError> {
    sqlx::query_as::<_, ProjectBinding>(
        r#"
        SELECT id, role, version
        FROM permission.project_role_binding
        WHERE tenant_id = $1
          AND project_id = $2
          AND user_id = $3
          AND valid_from <= now()
          AND valid_to IS NULL
        FOR SHARE
        "#,
    )
    .bind(actor.tenant_id)
    .bind(project_id)
    .bind(actor.user_id)
    .fetch_optional(&mut **tx)
    .await
    .map_err(|_| GroupApiError::internal())?
    .ok_or_else(GroupApiError::not_found)
}

fn validate_actor(actor: &AuthUser) -> Result<(), GroupApiError> {
    if actor.user_id.is_nil() || actor.tenant_id.is_nil() {
        return Err(GroupApiError::unauthorized());
    }
    Ok(())
}

fn require_scope(actor: &AuthUser, required: &str) -> Result<(), GroupApiError> {
    if actor
        .scope
        .split_ascii_whitespace()
        .any(|scope| scope == required)
    {
        Ok(())
    } else {
        Err(GroupApiError::forbidden())
    }
}

async fn resolve_worktree_context(
    State(state): State<GroupApiState>,
    AuthenticatedUser(actor): AuthenticatedUser,
    Path(worktree_id): Path<String>,
) -> Result<Json<Value>, GroupApiError> {
    validate_actor(&actor)?;
    require_scope(&actor, "worktree:read")?;
    let worktree_id = Uuid::parse_str(&worktree_id).map_err(|_| GroupApiError::bad_request())?;
    let result = state
        .resolver
        .resolve_worktree_context(&actor, worktree_id)
        .await?;
    Ok(Json(result))
}

pub fn build_group_router(state: GroupApiState) -> Router {
    Router::new()
        .route(
            "/api/v1/worktrees/{worktree_id}/group-context",
            get(resolve_worktree_context),
        )
        .merge(worktrees::router())
        .merge(engineering_runs::router())
        .merge(bi_analytics::router())
        .merge(worktree_lifecycle::router())
        .merge(work_items::router())
        .merge(cli_sessions::router())
        .merge(execution_profiles::router())
        .merge(execution_profile_admin::router())
        .merge(task_runs::router())
        .merge(schedule_rules::router())
        .merge(run_worktree_bindings::router())
        .merge(scoped_chat::router())
        .merge(canvas::router())
        .merge(canvas_event_stream::router())
        .merge(group_apps::router())
        .merge(hook_policies::router())
        .with_state(state)
}
