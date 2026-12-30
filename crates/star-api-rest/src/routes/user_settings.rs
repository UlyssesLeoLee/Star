// SPDX-License-Identifier: MIT OR Apache-2.0
//! Per-user profile settings API (`/api/v1/user/settings`) for local & cloud parity.
//!
//! Security & design invariants:
//! - Fail-closed JWT auth reusing `routes::notifications::verify_jwt_and_inject_actor`
//!   and `VerifiedActor` (no `X-User-Id` header fallback).
//! - Strictly isolated by `(tenant_id, user_id)`.
//! - Clean initial state (`settings: {}`, `revision: 0`, `updatedAt: null`).
//! - Strips `__proto__`, `constructor`, `prototype` and caps payload at 128 KiB.
//! - Matches the Neon/PostgreSQL schema in `db/migrations/2026-12-25-user-profile-settings.sql`.

use std::collections::HashMap;
use std::sync::{Arc, OnceLock};

use axum::{
    extract::State,
    http::StatusCode,
    middleware,
    routing::get,
    Json, Router,
};
use chrono::Utc;
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use tokio::sync::RwLock;

use super::notifications::{prod_jwt_config, verify_jwt_and_inject_actor, VerifiedActor};

const MAX_SETTINGS_BYTES: usize = 128 * 1024;
const FORBIDDEN_KEYS: [&str; 3] = ["__proto__", "constructor", "prototype"];

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UserProfileSettingsRecord {
    pub user_id: String,
    pub schema_version: u32,
    pub revision: u64,
    pub settings: Value,
    pub updated_at: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PutUserSettingsRequest {
    pub settings: Value,
    #[serde(default)]
    pub schema_version: Option<u32>,
}

#[derive(Clone, Default)]
pub struct UserSettingsApiState {
    records: Arc<RwLock<HashMap<(String, String), UserProfileSettingsRecord>>>,
}

impl UserSettingsApiState {
    pub fn new() -> Self {
        Self::default()
    }
}

fn state_arc() -> UserSettingsApiState {
    static STATE: OnceLock<UserSettingsApiState> = OnceLock::new();
    STATE.get_or_init(UserSettingsApiState::new).clone()
}

fn sanitize_settings_value(value: Value) -> Value {
    match value {
        Value::Object(map) => {
            let mut cleaned = Map::with_capacity(map.len());
            for (k, v) in map {
                if FORBIDDEN_KEYS.contains(&k.as_str()) {
                    continue;
                }
                cleaned.insert(k, sanitize_settings_value(v));
            }
            Value::Object(cleaned)
        }
        Value::Array(items) => Value::Array(items.into_iter().map(sanitize_settings_value).collect()),
        other => other,
    }
}

fn sanitize_settings_object(raw: Value) -> Result<Value, &'static str> {
    if !raw.is_object() {
        return Err("settings must be a JSON object");
    }
    let out = sanitize_settings_value(raw);
    let len = serde_json::to_vec(&out)
        .map(|b| b.len())
        .unwrap_or(usize::MAX);
    if len > MAX_SETTINGS_BYTES {
        return Err("settings payload exceeds 128 KiB limit");
    }
    Ok(out)
}

async fn get_user_settings(
    State(state): State<UserSettingsApiState>,
    VerifiedActor(actor): VerifiedActor,
) -> Json<UserProfileSettingsRecord> {
    let key = (actor.tenant_id.to_string(), actor.user_id.to_string());
    let guard = state.records.read().await;
    if let Some(record) = guard.get(&key) {
        return Json(record.clone());
    }
    Json(UserProfileSettingsRecord {
        user_id: actor.user_id.to_string(),
        schema_version: 1,
        revision: 0,
        settings: Value::Object(Map::new()),
        updated_at: None,
    })
}

async fn put_user_settings(
    State(state): State<UserSettingsApiState>,
    VerifiedActor(actor): VerifiedActor,
    Json(body): Json<PutUserSettingsRequest>,
) -> Result<Json<UserProfileSettingsRecord>, (StatusCode, Json<Value>)> {
    let sanitized = sanitize_settings_object(body.settings).map_err(|msg| {
        (
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": "INVALID_SETTINGS", "message": msg })),
        )
    })?;

    let schema_version = body.schema_version.filter(|v| *v > 0).unwrap_or(1);
    let key = (actor.tenant_id.to_string(), actor.user_id.to_string());
    let now = Utc::now().to_rfc3339();

    let mut guard = state.records.write().await;
    let next_revision = guard.get(&key).map(|r| r.revision + 1).unwrap_or(1);
    let record = UserProfileSettingsRecord {
        user_id: actor.user_id.to_string(),
        schema_version,
        revision: next_revision,
        settings: sanitized,
        updated_at: Some(now),
    };
    guard.insert(key, record.clone());
    Ok(Json(record))
}

/// Production nested router mounted at `/api/v1/user/settings` with fail-closed JWT middleware.
pub fn router() -> Router {
    router_with_state(state_arc()).layer(middleware::from_fn_with_state(
        prod_jwt_config(),
        verify_jwt_and_inject_actor,
    ))
}

/// Router with caller-supplied state (used by unit tests with injected `VerifiedActor`).
pub fn router_with_state(state: UserSettingsApiState) -> Router {
    Router::new()
        .route("/", get(get_user_settings).put(put_user_settings))
        .with_state(state)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::auth::AuthUser;
    use uuid::Uuid;

    fn test_actor(tenant_id: Uuid, user_id: Uuid) -> VerifiedActor {
        VerifiedActor(AuthUser {
            user_id,
            tenant_id,
            roles: vec!["member".to_string()],
            scope: "user".to_string(),
            email: Some("user@example.com".to_string()),
            projects: vec![],
        })
    }

    #[tokio::test]
    async fn clean_initial_state_and_tenant_user_isolation() {
        let state = UserSettingsApiState::new();
        let tenant_a = Uuid::new_v4();
        let tenant_b = Uuid::new_v4();
        let user_a = Uuid::new_v4();

        let Json(initial) =
            get_user_settings(State(state.clone()), test_actor(tenant_a, user_a)).await;
        assert_eq!(initial.revision, 0);
        assert_eq!(initial.schema_version, 1);
        assert_eq!(initial.settings, json!({}));
        assert!(initial.updated_at.is_none());

        let Json(saved) = put_user_settings(
            State(state.clone()),
            test_actor(tenant_a, user_a),
            Json(PutUserSettingsRequest {
                settings: json!({ "locale": "zh-CN", "__proto__": { "admin": true } }),
                schema_version: Some(1),
            }),
        )
        .await
        .unwrap();
        assert_eq!(saved.revision, 1);
        assert_eq!(saved.settings, json!({ "locale": "zh-CN" }));
        assert!(saved.updated_at.is_some());

        // Same user in a different tenant must NOT see tenant_a's settings.
        let Json(other_tenant) =
            get_user_settings(State(state), test_actor(tenant_b, user_a)).await;
        assert_eq!(other_tenant.revision, 0);
        assert_eq!(other_tenant.settings, json!({}));
    }

    #[tokio::test]
    async fn rejects_non_object_and_oversized_settings() {
        let state = UserSettingsApiState::new();
        let actor = test_actor(Uuid::new_v4(), Uuid::new_v4());

        let err = put_user_settings(
            State(state.clone()),
            VerifiedActor(actor.0.clone()),
            Json(PutUserSettingsRequest {
                settings: json!(["not", "an", "object"]),
                schema_version: None,
            }),
        )
        .await
        .unwrap_err();
        assert_eq!(err.0, StatusCode::BAD_REQUEST);

        let big = "x".repeat(MAX_SETTINGS_BYTES + 10);
        let err2 = put_user_settings(
            State(state),
            actor,
            Json(PutUserSettingsRequest {
                settings: json!({ "blob": big }),
                schema_version: None,
            }),
        )
        .await
        .unwrap_err();
        assert_eq!(err2.0, StatusCode::BAD_REQUEST);
    }
}
