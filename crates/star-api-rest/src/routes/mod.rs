/*
@cypher schema=1 source_sha256=b27ee5085ef1b588e0f0de7c3e807dc4662be24ae1d0a3780963dec33e66c03c
MERGE (self:File {path:"crates/star-api-rest/src/routes/mod.rs"})
MERGE (integrations:File {path:"crates/star-api-rest/src/routes/integrations.rs"})
MERGE (memory:File {path:"crates/star-api-rest/src/routes/memory.rs"})
MERGE (agents:File {path:"crates/star-api-rest/src/routes/agents.rs"})
MERGE (self)-[:DECLARES]->(integrations)
MERGE (self)-[:DECLARES]->(memory)
MERGE (self)-[:DECLARES]->(agents)
@endcypher
*/
// SPDX-License-Identifier: MIT OR Apache-2.0
//! 27 业务路由 (per Phase I 全部完成, per WBS §14.12.1 + 独立 WBS §1.1) + 8 §14.9 Star-EI 路由 (per brief v0.53)
//!
//! 拆分:
//! - `work_items` (5) + `workspaces` (1) + `worktrees` (2) = Batch 1 (8) — 调 InMemory*Service
//! - `code` (4) + `context` (1) + `merge_requests` (1) + `reviews` (1) + `validations` (1) + `submissions` (1) + `pipelines` (1) = Batch 2 (10)
//! - `webhooks` (9) = Batch 3 (端点本地 + 复用 star-webhook::DeliveryStore)
//! - `ex_01..ex_08` (8) = §14.9 Star-EI 8 子项 stub 路由 (per brief v0.53, 跨 session 续, 5 域 Lead 拍板 临时代签 per 守门 #3 v2 + #14 v3)
//! - `memory` (4) + `agents` (1) = Agent 记忆 + Agent 列表 (2026-11-15, star-memory / agent-domain 内存态)
//!
//! 已知简化 (per 独立 WBS §3):
//! - `code::get_symbol` / `code::find_references` 占位 (P0 helper 缺, 真实实现留 Phase II 持久化时)
//! - `submissions::submit` 走 `list_results` 真实 service 路径 (per 独立 WBS §3 #2 上游 MCP `submit.rs` 自身 step 6-12 简化 mock)
//! - `webhooks::list_deliveries` 显示 total 计数 (DeliveryStore 缺 list_all 公开 API, 真实 list 留 Phase II)
//! - `webhooks::replay_delivery` 仅标记新状态, 真实 retry 调度留 Phase II
//! - `ex_01..ex_08` 全部 501 not_implemented 跨 session 占位 (跟 OAuth2 introspect handler 同模式, per brief v0.53 §3)

pub mod defects;
pub mod agents;
pub mod code;
pub mod context;
pub mod ex_01;
pub mod ex_02;
pub mod ex_03;
pub mod ex_04;
pub mod ex_05;
pub mod ex_06;
pub mod ex_07;
pub mod ex_08;
pub mod ide;
pub mod im;
pub mod integrations;
pub mod memory;
pub mod merge_requests;
pub mod notifications;
pub mod pipelines;
pub mod reviews;
pub mod runtime;
pub mod runtime_host_bridge;
pub mod scm_state;
pub mod submissions;
pub mod terminal;
pub mod user_settings;
pub mod validations;
pub mod webhooks;
pub mod work_items;
pub mod workspaces;
pub mod worktree_external;
pub mod worktree_picker;
pub mod worktrees;

use axum::Json;
use serde_json::{json, Value};

/// 健康检查端点 (per spec §2.4: 标准端点, 不计入 27 业务路由)
pub async fn health() -> Json<Value> {
    let install_root = std::env::var("STAR_LOCAL_INSTALL_ROOT")
        .ok()
        .map(|v| v.trim().to_string())
        .filter(|v| !v.is_empty());
    Json(json!({
        "status": "ok",
        "service": "star-api-rest",
        "version": crate::VERSION,
        "install_root": install_root,
    }))
}
