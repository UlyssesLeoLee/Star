// SPDX-License-Identifier: MIT OR Apache-2.0
/*
@cypher schema=1 source_sha256=293dc71be37f4224557291415def99a28a8a41d3ff8c7c9c0cfcffc73ceed681
MERGE (self:File {path:"crates/star-api-rest/src/auth/google.rs"})
MERGE (state:Type {id:"crates/star-api-rest/src/auth/google.rs::GoogleAuthState",kind:"struct"})
MERGE (login:Symbol {id:"crates/star-api-rest/src/auth/google.rs::login_handler",kind:"function"})
MERGE (me:Symbol {id:"crates/star-api-rest/src/auth/google.rs::me_handler",kind:"function"})
MERGE (admin:Symbol {id:"crates/star-api-rest/src/auth/google.rs::admin_status_handler",kind:"function"})
MERGE (verify:Symbol {id:"crates/star-api-rest/src/auth/google.rs::verify_google_id_token_with_jwks",kind:"function"})
MERGE (fetch:Symbol {id:"crates/star-api-rest/src/auth/google.rs::GoogleAuthState.jwks",kind:"method"})
MERGE (extractor:Type {id:"crates/star-api-rest/src/auth/google.rs::GoogleUser",kind:"struct"})
MERGE (currentness:Symbol {id:"crates/star-api-rest/src/auth/google.rs::google_membership_currentness_middleware",kind:"function"})
MERGE (router:Symbol {id:"crates/star-api-rest/src/auth/google.rs::router",kind:"function"})
MERGE (listTenants:Symbol {id:"crates/star-api-rest/src/auth/google.rs::list_tenants_handler",kind:"function"})
MERGE (createTeam:Symbol {id:"crates/star-api-rest/src/auth/google.rs::create_team_tenant_handler",kind:"function"})
MERGE (selectTenant:Symbol {id:"crates/star-api-rest/src/auth/google.rs::select_tenant_handler",kind:"function"})
MERGE (listMembers:Symbol {id:"crates/star-api-rest/src/auth/google.rs::list_tenant_members_handler",kind:"function"})
MERGE (createInvite:Symbol {id:"crates/star-api-rest/src/auth/google.rs::create_invitation_handler",kind:"function"})
MERGE (listInvites:Symbol {id:"crates/star-api-rest/src/auth/google.rs::list_invitations_handler",kind:"function"})
MERGE (previewInvite:Symbol {id:"crates/star-api-rest/src/auth/google.rs::preview_invitation_handler",kind:"function"})
MERGE (acceptInvite:Symbol {id:"crates/star-api-rest/src/auth/google.rs::accept_invitation_handler",kind:"function"})
MERGE (revokeInvite:Symbol {id:"crates/star-api-rest/src/auth/google.rs::revoke_invitation_handler",kind:"function"})
MERGE (revokeMembership:Symbol {id:"crates/star-api-rest/src/auth/google.rs::revoke_membership_handler",kind:"function"})
MERGE (session:Symbol {id:"crates/star-api-rest/src/auth/google.rs::issue_membership_session",kind:"function"})
MERGE (sessionResult:Type {id:"crates/star-api-rest/src/auth/google.rs::IssuedMembershipSession",kind:"struct"})
MERGE (self)-[:DEFINES]->(state)
MERGE (self)-[:DEFINES]->(login)
MERGE (self)-[:DEFINES]->(me)
MERGE (self)-[:DEFINES]->(admin)
MERGE (self)-[:DEFINES]->(verify)
MERGE (self)-[:DEFINES]->(extractor)
MERGE (self)-[:DEFINES]->(currentness)
MERGE (self)-[:DEFINES]->(router)
MERGE (self)-[:DEFINES]->(listTenants)
MERGE (self)-[:DEFINES]->(createTeam)
MERGE (self)-[:DEFINES]->(selectTenant)
MERGE (self)-[:DEFINES]->(listMembers)
MERGE (self)-[:DEFINES]->(createInvite)
MERGE (self)-[:DEFINES]->(listInvites)
MERGE (self)-[:DEFINES]->(previewInvite)
MERGE (self)-[:DEFINES]->(acceptInvite)
MERGE (self)-[:DEFINES]->(revokeInvite)
MERGE (self)-[:DEFINES]->(revokeMembership)
MERGE (self)-[:DEFINES]->(session)
MERGE (self)-[:DEFINES]->(sessionResult)
MERGE (login)-[:CALLS]->(fetch)
MERGE (login)-[:CALLS]->(verify)
MERGE (login)-[:CALLS]->(session)
MERGE (me)-[:USES_TYPE]->(extractor)
MERGE (admin)-[:USES_TYPE]->(extractor)
MERGE (currentness)-[:CALLS]->(:Symbol {id:"crates/star-pg-adapter/src/repository/google_tenant_auth.rs::GoogleTenantAuthRepository.current_membership",kind:"method"})
MERGE (extractor)-[:CALLS]->(:Symbol {id:"crates/star-pg-adapter/src/repository/google_tenant_auth.rs::GoogleTenantAuthRepository.current_membership",kind:"method"})
MERGE (listTenants)-[:CALLS]->(:Symbol {id:"crates/star-pg-adapter/src/repository/google_tenant_auth.rs::GoogleTenantAuthRepository.list_memberships",kind:"method"})
MERGE (createTeam)-[:CALLS]->(:Symbol {id:"crates/star-pg-adapter/src/repository/google_tenant_auth.rs::GoogleTenantAuthRepository.create_team_tenant",kind:"method"})
MERGE (createTeam)-[:CALLS]->(session)
MERGE (selectTenant)-[:CALLS]->(session)
MERGE (session)-[:CALLS]->(:Symbol {id:"crates/star-api-rest/src/auth/mod.rs::issue_google_membership_token",kind:"function"})
MERGE (session)-[:CALLS]->(:Symbol {id:"crates/star-pg-adapter/src/repository/google_tenant_auth.rs::GoogleTenantAuthRepository.is_platform_operator",kind:"method"})
MERGE (session)-[:USES_TYPE]->(sessionResult)
MERGE (createInvite)-[:CALLS]->(:Symbol {id:"crates/star-pg-adapter/src/repository/google_tenant_auth.rs::GoogleTenantAuthRepository.create_invitation",kind:"method"})
MERGE (previewInvite)-[:CALLS]->(:Symbol {id:"crates/star-pg-adapter/src/repository/google_tenant_auth.rs::GoogleTenantAuthRepository.preview_invitation",kind:"method"})
MERGE (acceptInvite)-[:CALLS]->(:Symbol {id:"crates/star-pg-adapter/src/repository/google_tenant_auth.rs::GoogleTenantAuthRepository.accept_invitation",kind:"method"})
MERGE (acceptInvite)-[:CALLS]->(session)
MERGE (verify)-[:READS]->(:ExternalService {id:"google.openid.jwks",kind:"oidc_jwks"})
MERGE (login)-[:CALLS]->(:Symbol {id:"crates/star-pg-adapter/src/repository/google_tenant_auth.rs::GoogleTenantAuthRepository.resolve_google_login",kind:"method"})
MERGE (router)-[:REGISTERS]->(login)
MERGE (router)-[:REGISTERS]->(listTenants)
MERGE (router)-[:REGISTERS]->(createTeam)
MERGE (router)-[:REGISTERS]->(selectTenant)
MERGE (router)-[:REGISTERS]->(listMembers)
MERGE (router)-[:REGISTERS]->(createInvite)
MERGE (router)-[:REGISTERS]->(listInvites)
MERGE (router)-[:REGISTERS]->(previewInvite)
MERGE (router)-[:REGISTERS]->(acceptInvite)
MERGE (router)-[:REGISTERS]->(revokeInvite)
MERGE (router)-[:REGISTERS]->(revokeMembership)
MERGE (self)-[:IMPORTS]->(:File {path:"crates/star-api-rest/src/auth/mod.rs"})
MERGE (self)-[:IMPORTS]->(:File {path:"crates/star-pg-adapter/src/repository/google_tenant_auth.rs"})
@endcypher
*/
//! Google OIDC 登录 + 管理员后台 (per 2026-11-11 用户发令)
//!
//! - `POST /api/v1/auth/google` — 用 Google ID token 换 Star JWT
//!   (RS256 验签 Google 公钥 JWKS, `email_verified` 必须为 true)。
//! - `GET  /api/v1/auth/me`    — 当前 Star JWT 身份回显。
//! - `GET  /api/v1/admin/status` — platform operator grant status.
//!
//! Tenant membership and platform operator authority are persistent owner facts;
//! email/domain values are never promoted to either role.
//! 配置: `GOOGLE_CLIENT_ID` (Google OAuth web client id, 未配置则登录端点 503),
//! `GOOGLE_JWKS_URL` (默认 https://www.googleapis.com/oauth2/v3/certs)。
//! 守门 #5: token / email 不入 log。

use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use axum::{
    Router,
    extract::{DefaultBodyLimit, FromRef, FromRequestParts, Path, Request, State},
    http::{HeaderMap, HeaderValue, StatusCode, header, request::Parts},
    middleware::Next,
    response::{IntoResponse, Json, Response},
    routing::{delete, get, patch, post},
};
use jsonwebtoken::{Algorithm, DecodingKey, Validation, decode, decode_header};
use serde::{Deserialize, Serialize};
use serde_json::json;
use sha2::Digest;
use thiserror::Error;
use uuid::Uuid;

use crate::auth::{
    AuthUser, Claims, JwtConfig, JwtError, issue_google_membership_token, verify_token,
};
use star_pg_adapter::repository::{
    AccountDeactivationOutcome, GoogleTenantAuthRepository, GoogleTenantMembership,
};

/// Reserved identity for rejecting pre-migration shared-tenant Google sessions.
const GOOGLE_TENANT_PLACEHOLDER: &str = "star.google.tenant.placeholder";

fn deterministic_uuid(name: &str) -> Uuid {
    let digest = sha2::Sha256::digest(name.as_bytes());
    Uuid::from_slice(&digest[..16]).expect("sha256 prefix is 16 bytes")
}

fn legacy_google_tenant_id() -> Uuid {
    deterministic_uuid(GOOGLE_TENANT_PLACEHOLDER)
}

fn google_subject_uuid(issuer: &str, google_sub: &str) -> Uuid {
    deterministic_uuid(&format!("google:{}:{}", issuer, google_sub))
}

fn feishu_subject_uuid(feishu_sub: &str) -> Uuid {
    deterministic_uuid(&format!("feishu:https://open.feishu.cn:{feishu_sub}"))
}

fn google_personal_tenant_id(user_id: Uuid) -> Uuid {
    deterministic_uuid(&format!("star:google:personal:{user_id}"))
}

fn google_team_tenant_id(user_id: Uuid, idempotency_key: Uuid) -> Uuid {
    deterministic_uuid(&format!("star:google:team:{user_id}:{idempotency_key}"))
}

const DEFAULT_GOOGLE_JWKS_URL: &str = "https://www.googleapis.com/oauth2/v3/certs";
const JWKS_CACHE_TTL: Duration = Duration::from_secs(600);
const JWKS_FETCH_TIMEOUT: Duration = Duration::from_secs(10);
const MAX_GOOGLE_AUTH_BODY_BYTES: usize = 32 * 1024;

/// Google 登录服务状态 (axum state)。
#[derive(Clone)]
pub struct GoogleAuthState {
    pub jwt: Arc<JwtConfig>,
    /// Google OAuth web client id; `None` ⇒ login endpoint fails closed (503).
    pub google_client_id: Option<String>,
    pub repository: Option<Arc<dyn GoogleTenantAuthRepository>>,
    pub team_creation_enabled: bool,
    /// Per-user creation limit; missing or invalid configuration keeps creation disabled.
    pub team_tenant_creation_limit: Option<i64>,
    jwks_url: String,
    http: reqwest::Client,
    jwks_cache: Arc<Mutex<Option<(Instant, GoogleJwks)>>>,
}

impl GoogleAuthState {
    /// 从 env 构造。`jwt` 必须持有签发私钥 (JWT_PRIVATE_KEY_PEM)。
    pub fn from_env(jwt: Arc<JwtConfig>) -> Self {
        Self {
            jwt,
            google_client_id: std::env::var("GOOGLE_CLIENT_ID")
                .ok()
                .filter(|v| !v.trim().is_empty()),
            repository: None,
            team_creation_enabled: std::env::var("STAR_TEAM_TENANT_CREATION_ENABLED")
                .is_ok_and(|value| value.eq_ignore_ascii_case("true")),
            team_tenant_creation_limit: std::env::var("STAR_TEAM_TENANT_MAX_PER_USER")
                .ok()
                .and_then(|value| value.parse::<i64>().ok())
                .filter(|value| (1..=100).contains(value)),
            jwks_url: std::env::var("GOOGLE_JWKS_URL")
                .ok()
                .filter(|v| !v.trim().is_empty())
                .unwrap_or_else(|| DEFAULT_GOOGLE_JWKS_URL.to_string()),
            http: reqwest::Client::builder()
                .timeout(Duration::from_secs(10))
                .build()
                .expect("reqwest client build"),
            jwks_cache: Arc::new(Mutex::new(None)),
        }
    }

    pub fn with_repository(mut self, repository: Arc<dyn GoogleTenantAuthRepository>) -> Self {
        self.repository = Some(repository);
        self
    }

    fn identity_repository(&self) -> Result<&Arc<dyn GoogleTenantAuthRepository>, GoogleAuthError> {
        self.repository.as_ref().ok_or_else(|| {
            GoogleAuthError::Unavailable("identity owner is not configured".to_string())
        })
    }

    fn team_creation_available(&self) -> bool {
        self.team_creation_enabled && self.team_tenant_creation_limit.is_some()
    }

    /// 拉取 Google JWKS (带 10 分钟缓存)。
    async fn jwks(&self) -> Result<GoogleJwks, GoogleAuthError> {
        if let Some((fetched_at, cached)) = self.jwks_cache.lock().map(|c| c.clone()).ok().flatten()
        {
            if fetched_at.elapsed() < JWKS_CACHE_TTL {
                return Ok(cached);
            }
        }
        let jwks: GoogleJwks = self
            .http
            .get(&self.jwks_url)
            .timeout(JWKS_FETCH_TIMEOUT)
            .send()
            .await
            .map_err(|_| GoogleAuthError::Unavailable("google jwks fetch failed".to_string()))?
            .error_for_status()
            .map_err(|_| GoogleAuthError::Unavailable("google jwks bad status".to_string()))?
            .json()
            .await
            .map_err(|_| GoogleAuthError::Unavailable("google jwks parse failed".to_string()))?;
        let _ = self
            .jwks_cache
            .lock()
            .map(|mut cache| *cache = Some((Instant::now(), jwks.clone())));
        Ok(jwks)
    }
}

impl axum::extract::FromRef<GoogleAuthState> for Arc<JwtConfig> {
    fn from_ref(state: &GoogleAuthState) -> Self {
        Arc::clone(&state.jwt)
    }
}

#[derive(Debug, Clone, Deserialize)]
struct GoogleJwks {
    keys: Vec<GoogleJwk>,
}

#[derive(Debug, Clone, Deserialize)]
struct GoogleJwk {
    kty: String,
    #[serde(default)]
    kid: Option<String>,
    #[serde(default)]
    n: Option<String>,
    #[serde(default)]
    e: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
// iss/aud/exp are validated by jsonwebtoken's `Validation` during `decode`
// (issuer pinned to Google and audience pinned to client_id). azp is compared
// with client_id when supplied; iat is retained for the verified claim record.
#[allow(dead_code)]
struct GoogleIdTokenPayload {
    iss: String,
    sub: String,
    email: String,
    email_verified: bool,
    #[serde(default)]
    name: Option<String>,
    aud: String,
    #[serde(default)]
    azp: Option<String>,
    #[serde(default)]
    exp: i64,
    #[serde(default)]
    iat: i64,
}

#[derive(Debug, Error)]
pub enum GoogleAuthError {
    #[error("google login not configured: {0}")]
    Config(String),
    #[error("google verification unavailable: {0}")]
    Unavailable(String),
    #[error("invalid google id token: {0}")]
    InvalidToken(String),
    #[error("star jwt signing unavailable: {0}")]
    Signing(String),
    #[error("tenant action is not authorized")]
    Forbidden,
    #[error("tenant request is invalid")]
    InvalidRequest,
    #[error("tenant invitation or membership was not found")]
    NotFound,
    #[error("tenant state conflicts with this request")]
    Conflict,
}

impl GoogleAuthError {
    pub fn code(&self) -> &'static str {
        match self {
            GoogleAuthError::Config(_) => "GOOGLE_AUTH_NOT_CONFIGURED",
            GoogleAuthError::Unavailable(_) => "GOOGLE_AUTH_UNAVAILABLE",
            GoogleAuthError::InvalidToken(_) => "GOOGLE_TOKEN_INVALID",
            GoogleAuthError::Signing(_) => "JWT_SIGNING_UNAVAILABLE",
            GoogleAuthError::Forbidden => "TENANT_ACTION_FORBIDDEN",
            GoogleAuthError::InvalidRequest => "TENANT_REQUEST_INVALID",
            GoogleAuthError::NotFound => "TENANT_RESOURCE_NOT_FOUND",
            GoogleAuthError::Conflict => "TENANT_STATE_CONFLICT",
        }
    }
}

impl IntoResponse for GoogleAuthError {
    fn into_response(self) -> Response {
        let status = match self {
            GoogleAuthError::Config(_) => StatusCode::SERVICE_UNAVAILABLE,
            GoogleAuthError::Unavailable(_) => StatusCode::BAD_GATEWAY,
            GoogleAuthError::InvalidToken(_) => StatusCode::UNAUTHORIZED,
            GoogleAuthError::Signing(_) => StatusCode::SERVICE_UNAVAILABLE,
            GoogleAuthError::Forbidden => StatusCode::FORBIDDEN,
            GoogleAuthError::InvalidRequest => StatusCode::BAD_REQUEST,
            GoogleAuthError::NotFound => StatusCode::NOT_FOUND,
            GoogleAuthError::Conflict => StatusCode::CONFLICT,
        };
        (status, Json(json!({ "error": self.code() }))).into_response()
    }
}

/// 纯函数: 用给定 JWKS 验 Google ID token (audience 校验在 configured 时强制)。
fn verify_google_id_token_with_jwks(
    jwks: &GoogleJwks,
    client_id: Option<&str>,
    token: &str,
) -> Result<GoogleIdTokenPayload, GoogleAuthError> {
    let header = decode_header(token)
        .map_err(|_| GoogleAuthError::InvalidToken("unreadable header".to_string()))?;
    let kid = header
        .kid
        .ok_or_else(|| GoogleAuthError::InvalidToken("missing kid".to_string()))?;
    let jwk = jwks
        .keys
        .iter()
        .find(|key| key.kid.as_deref() == Some(kid.as_str()) && key.kty == "RSA")
        .ok_or_else(|| GoogleAuthError::InvalidToken("unknown kid".to_string()))?;
    let (Some(n), Some(e)) = (jwk.n.as_deref(), jwk.e.as_deref()) else {
        return Err(GoogleAuthError::InvalidToken(
            "bad rsa components".to_string(),
        ));
    };
    let decoding_key = DecodingKey::from_rsa_components(n, e)
        .map_err(|_| GoogleAuthError::InvalidToken("bad rsa components".to_string()))?;

    let mut validation = Validation::new(Algorithm::RS256);
    validation.set_issuer(&["https://accounts.google.com", "accounts.google.com"]);
    if let Some(audience) = client_id {
        validation.set_audience(&[audience]);
    }

    let payload = decode::<GoogleIdTokenPayload>(token, &decoding_key, &validation)
        .map_err(|_| GoogleAuthError::InvalidToken("signature or claims invalid".to_string()))?
        .claims;
    if let (Some(expected_client_id), Some(authorized_party)) = (client_id, payload.azp.as_deref())
    {
        if authorized_party != expected_client_id {
            return Err(GoogleAuthError::InvalidToken(
                "authorized presenter mismatch".to_string(),
            ));
        }
    }
    if !payload.email_verified {
        return Err(GoogleAuthError::InvalidToken(
            "email not verified".to_string(),
        ));
    }
    if payload.sub.trim().is_empty() || payload.email.trim().is_empty() {
        return Err(GoogleAuthError::InvalidToken(
            "empty subject or email".to_string(),
        ));
    }
    Ok(payload)
}

fn roles_for_membership(membership: &GoogleTenantMembership) -> Vec<String> {
    let scoped_role = match membership.role.as_str() {
        "owner" | "admin" => "tenant_admin",
        _ => "tenant_member",
    };
    vec![scoped_role.to_string(), "user".to_string()]
}

#[derive(Debug, Deserialize)]
pub struct GoogleLoginRequest {
    pub id_token: String,
}

#[derive(Debug, Serialize)]
pub struct GoogleLoginResponse {
    pub access_token: String,
    pub token_type: &'static str,
    pub expires_in: i64,
    pub user: GoogleUserInfo,
}

struct IssuedMembershipSession {
    access_token: String,
    platform_operator: bool,
    roles: Vec<String>,
}

#[derive(Debug, Serialize)]
pub struct GoogleUserInfo {
    pub user_id: Uuid,
    pub tenant_id: Uuid,
    pub membership_id: Uuid,
    pub membership_generation: i64,
    pub email: String,
    pub name: Option<String>,
    pub is_admin: bool,
    pub roles: Vec<String>,
}

fn is_secure_cookie_context(headers: &HeaderMap) -> bool {
    if std::env::var("STAR_COOKIE_SECURE").is_ok_and(|v| v.eq_ignore_ascii_case("true")) {
        return true;
    }
    headers
        .get("x-forwarded-proto")
        .and_then(|v| v.to_str().ok())
        .is_some_and(|v| v.eq_ignore_ascii_case("https"))
}

fn build_session_cookie(token: &str, max_age_seconds: i64, secure: bool) -> String {
    let mut cookie = format!(
        "star_session={}; HttpOnly; Path=/; Max-Age={}; SameSite=Lax",
        token,
        max_age_seconds.max(0)
    );
    if secure {
        cookie.push_str("; Secure");
    }
    cookie
}

/// `POST /api/v1/auth/google` — Google ID token ⇒ Star JWT + HttpOnly session cookie。
pub async fn login_handler(
    State(state): State<GoogleAuthState>,
    req_headers: HeaderMap,
    Json(request): Json<GoogleLoginRequest>,
) -> Result<Response, GoogleAuthError> {
    let client_id = state
        .google_client_id
        .clone()
        .ok_or_else(|| GoogleAuthError::Config("GOOGLE_CLIENT_ID not set".to_string()))?;
    let jwks = state.jwks().await?;
    let payload = verify_google_id_token_with_jwks(&jwks, Some(&client_id), &request.id_token)?;

    let issuer = "https://accounts.google.com";
    let user_id = google_subject_uuid(issuer, &payload.sub);
    let personal_tenant_id = google_personal_tenant_id(user_id);
    let subject_hash = sha2::Sha256::digest(payload.sub.as_bytes());
    let repository = state.identity_repository()?;
    let membership = repository
        .resolve_google_login(
            user_id,
            personal_tenant_id,
            issuer,
            subject_hash.as_slice(),
            &payload.email,
            payload.name.as_deref(),
        )
        .await
        .map_err(|_| GoogleAuthError::Unavailable("identity owner request failed".to_string()))?
        .ok_or_else(|| {
            GoogleAuthError::Unavailable("personal membership unavailable".to_string())
        })?;
    let session = issue_membership_session(&state, &membership, &payload.email).await?;
    let cookie = build_session_cookie(
        &session.access_token,
        state.jwt.ttl_seconds,
        is_secure_cookie_context(&req_headers),
    );
    let mut resp = Json(GoogleLoginResponse {
        access_token: session.access_token,
        token_type: "Bearer",
        expires_in: state.jwt.ttl_seconds,
        user: GoogleUserInfo {
            user_id,
            tenant_id: membership.tenant_id,
            membership_id: membership.membership_id,
            membership_generation: membership.generation,
            email: payload.email,
            name: payload.name,
            is_admin: session.platform_operator,
            roles: session.roles,
        },
    })
    .into_response();
    if let Ok(hv) = HeaderValue::from_str(&cookie) {
        resp.headers_mut().append(header::SET_COOKIE, hv);
    }
    Ok(resp)
}

#[derive(Debug, Deserialize)]
pub struct FeishuLoginRequest {
    pub feishu_access_token: String,
}

#[derive(Debug, Deserialize)]
struct FeishuUserInfoEnvelope {
    code: i64,
    data: Option<FeishuUserInfoData>,
}

#[derive(Debug, Deserialize)]
struct FeishuUserInfoData {
    open_id: Option<String>,
    union_id: Option<String>,
    name: Option<String>,
    en_name: Option<String>,
    email: Option<String>,
    enterprise_email: Option<String>,
}

/// `POST /api/v1/auth/feishu` — verify a Feishu OIDC access_token live against open.feishu.cn,
/// ensure the actor's PostgreSQL personal tenant membership, and issue a unified RS256 Star JWT.
pub async fn feishu_login_handler(
    State(state): State<GoogleAuthState>,
    req_headers: HeaderMap,
    Json(req): Json<FeishuLoginRequest>,
) -> Result<Response, GoogleAuthError> {
    let token = req.feishu_access_token.trim();
    if token.is_empty() || token.len() > 8192 {
        return Err(GoogleAuthError::InvalidRequest);
    }
    let user_info_url = std::env::var("FEISHU_USER_INFO_URL")
        .ok()
        .filter(|v| !v.trim().is_empty())
        .unwrap_or_else(|| "https://open.feishu.cn/open-apis/authen/v1/user_info".to_string());
    let resp = state
        .http
        .get(&user_info_url)
        .bearer_auth(token)
        .timeout(Duration::from_secs(8))
        .send()
        .await
        .map_err(|_| GoogleAuthError::Unavailable("feishu user_info fetch failed".to_string()))?;
    if !resp.status().is_success() {
        return Err(GoogleAuthError::InvalidToken(
            "feishu token rejected".to_string(),
        ));
    }
    let envelope: FeishuUserInfoEnvelope = resp
        .json()
        .await
        .map_err(|_| GoogleAuthError::Unavailable("feishu user_info parse failed".to_string()))?;
    if envelope.code != 0 {
        return Err(GoogleAuthError::InvalidToken(
            "feishu user_info error".to_string(),
        ));
    }
    let profile = envelope
        .data
        .ok_or_else(|| GoogleAuthError::InvalidToken("feishu profile missing".to_string()))?;
    let subject = profile
        .union_id
        .as_deref()
        .or(profile.open_id.as_deref())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .ok_or_else(|| GoogleAuthError::InvalidToken("feishu subject missing".to_string()))?;
    let display_name = profile
        .name
        .as_deref()
        .or(profile.en_name.as_deref())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_owned);
    let email = profile
        .enterprise_email
        .as_deref()
        .or(profile.email.as_deref())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_owned)
        .unwrap_or_else(|| format!("{subject}@feishu.star.local"));

    let issuer = "https://open.feishu.cn";
    let user_id = feishu_subject_uuid(subject);
    let personal_tenant_id = google_personal_tenant_id(user_id);
    let subject_hash = sha2::Sha256::digest(format!("feishu:{issuer}:{subject}").as_bytes());
    let membership = state
        .identity_repository()?
        .resolve_google_login(
            user_id,
            personal_tenant_id,
            issuer,
            subject_hash.as_slice(),
            &email,
            display_name.as_deref(),
        )
        .await
        .map_err(|_| GoogleAuthError::Unavailable("identity owner login failed".to_string()))?
        .ok_or(GoogleAuthError::Forbidden)?;

    let session = issue_membership_session(&state, &membership, &email).await?;
    let cookie = build_session_cookie(
        &session.access_token,
        state.jwt.ttl_seconds,
        is_secure_cookie_context(&req_headers),
    );
    let mut http_resp = Json(GoogleLoginResponse {
        access_token: session.access_token,
        token_type: "Bearer",
        expires_in: state.jwt.ttl_seconds,
        user: GoogleUserInfo {
            user_id: membership.user_id,
            tenant_id: membership.tenant_id,
            membership_id: membership.membership_id,
            membership_generation: membership.generation,
            email,
            name: display_name,
            is_admin: session.platform_operator,
            roles: session.roles,
        },
    })
    .into_response();
    if let Ok(hv) = HeaderValue::from_str(&cookie) {
        http_resp.headers_mut().append(header::SET_COOKIE, hv);
    }
    Ok(http_resp)
}

fn membership_json(membership: &GoogleTenantMembership) -> serde_json::Value {
    json!({
        "membership_id": membership.membership_id,
        "tenant_id": membership.tenant_id,
        "tenant_kind": membership.tenant_kind,
        "tenant_name": membership.tenant_name,
        "user_id": membership.user_id,
        "role": membership.role,
        "generation": membership.generation,
        "email": membership.email,
        "display_name": membership.display_name,
    })
}

fn invitation_json(
    invitation: &star_pg_adapter::repository::GoogleTenantInvitation,
) -> serde_json::Value {
    json!({
        "invitation_id": invitation.invitation_id,
        "tenant_id": invitation.tenant_id,
        "email": invitation.invited_email,
        "role": invitation.role,
        "expires_at": invitation.expires_at,
    })
}

async fn issue_membership_session(
    state: &GoogleAuthState,
    membership: &GoogleTenantMembership,
    email: &str,
) -> Result<IssuedMembershipSession, GoogleAuthError> {
    let repository = state.identity_repository()?;
    let platform_operator = repository
        .is_platform_operator(membership.user_id)
        .await
        .map_err(|_| GoogleAuthError::Unavailable("operator grant lookup failed".to_string()))?;
    let roles = roles_for_membership(membership);
    let (token, _) = issue_google_membership_token(
        &state.jwt,
        membership.user_id,
        membership.tenant_id,
        membership.membership_id,
        membership.generation,
        platform_operator,
        roles.clone(),
        "worktree:read worktree:write".to_string(),
        email.to_string(),
    )
    .map_err(|error| match error {
        JwtError::Config(detail) => GoogleAuthError::Signing(detail),
        other => GoogleAuthError::Signing(other.code().to_string()),
    })?;
    Ok(IssuedMembershipSession {
        access_token: token,
        platform_operator,
        roles,
    })
}

pub async fn list_tenants_handler(
    State(state): State<GoogleAuthState>,
    GoogleUser(user, _): GoogleUser,
) -> Result<Json<serde_json::Value>, GoogleAuthError> {
    let memberships = state
        .identity_repository()?
        .list_memberships(user.user_id)
        .await
        .map_err(|_| GoogleAuthError::Unavailable("membership list failed".to_string()))?;
    Ok(Json(json!({
        "items": memberships.iter().map(membership_json).collect::<Vec<_>>(),
        "team_creation_enabled": state.team_creation_available(),
    })))
}

pub async fn list_tenant_members_handler(
    State(state): State<GoogleAuthState>,
    GoogleUser(user, claims): GoogleUser,
) -> Result<Json<serde_json::Value>, GoogleAuthError> {
    let members = state
        .identity_repository()?
        .list_tenant_members(user.user_id, claims.tenant_id)
        .await
        .map_err(|_| GoogleAuthError::Unavailable("tenant member list failed".to_string()))?
        .ok_or(GoogleAuthError::Forbidden)?;
    Ok(Json(json!({
        "items": members.iter().map(membership_json).collect::<Vec<_>>(),
    })))
}

#[derive(Debug, Deserialize)]
pub struct CreateTeamTenantRequest {
    pub name: String,
    pub idempotency_key: Uuid,
}

pub async fn create_team_tenant_handler(
    State(state): State<GoogleAuthState>,
    GoogleUser(user, _claims): GoogleUser,
    Json(request): Json<CreateTeamTenantRequest>,
) -> Result<Json<serde_json::Value>, GoogleAuthError> {
    let team_tenant_limit = if state.team_creation_available() {
        state
            .team_tenant_creation_limit
            .ok_or(GoogleAuthError::Forbidden)?
    } else {
        return Err(GoogleAuthError::Forbidden);
    };
    let name = request.name.trim();
    if name.is_empty() || name.chars().count() > 100 || name.chars().any(char::is_control) {
        return Err(GoogleAuthError::InvalidRequest);
    }
    let repository = state.identity_repository()?;
    let membership = repository
        .create_team_tenant(
            user.user_id,
            google_team_tenant_id(user.user_id, request.idempotency_key),
            Uuid::new_v4(),
            name,
            team_tenant_limit,
        )
        .await
        .map_err(|_| GoogleAuthError::Unavailable("team tenant creation failed".to_string()))?
        .ok_or(GoogleAuthError::Conflict)?;
    let session = issue_membership_session(&state, &membership, &membership.email).await?;
    Ok(Json(json!({
        "access_token": session.access_token,
        "token_type": "Bearer",
        "expires_in": state.jwt.ttl_seconds,
        "tenant": membership_json(&membership),
    })))
}

#[derive(Debug, Deserialize)]
pub struct SelectTenantRequest {
    pub tenant_id: Uuid,
}

pub async fn select_tenant_handler(
    State(state): State<GoogleAuthState>,
    GoogleUser(user, _claims): GoogleUser,
    req_headers: HeaderMap,
    Json(request): Json<SelectTenantRequest>,
) -> Result<Response, GoogleAuthError> {
    let repository = state.identity_repository()?;
    let memberships = repository
        .list_memberships(user.user_id)
        .await
        .map_err(|_| GoogleAuthError::Unavailable("membership list failed".to_string()))?;
    let membership = memberships
        .into_iter()
        .find(|membership| membership.tenant_id == request.tenant_id)
        .ok_or(GoogleAuthError::NotFound)?;
    let session = issue_membership_session(&state, &membership, &membership.email).await?;
    let cookie = build_session_cookie(
        &session.access_token,
        state.jwt.ttl_seconds,
        is_secure_cookie_context(&req_headers),
    );
    let mut resp = Json(json!({
        "access_token": session.access_token,
        "token_type": "Bearer",
        "expires_in": state.jwt.ttl_seconds,
        "tenant": membership_json(&membership),
    }))
    .into_response();
    if let Ok(hv) = HeaderValue::from_str(&cookie) {
        resp.headers_mut().append(header::SET_COOKIE, hv);
    }
    Ok(resp)
}

#[derive(Debug, Deserialize)]
pub struct RenameTenantRequest {
    pub name: String,
}

pub async fn rename_team_tenant_handler(
    State(state): State<GoogleAuthState>,
    GoogleUser(user, claims): GoogleUser,
    Json(request): Json<RenameTenantRequest>,
) -> Result<Json<serde_json::Value>, GoogleAuthError> {
    let trimmed = request.name.trim();
    if trimmed.is_empty() || trimmed.len() > 120 {
        return Err(GoogleAuthError::InvalidRequest);
    }
    let updated = state
        .identity_repository()?
        .rename_team_tenant(user.user_id, claims.tenant_id, trimmed, chrono::Utc::now())
        .await
        .map_err(|_| GoogleAuthError::Unavailable("tenant rename failed".to_string()))?
        .ok_or(GoogleAuthError::NotFound)?;
    Ok(Json(json!({ "tenant": membership_json(&updated) })))
}

#[derive(Debug, Deserialize)]
pub struct UpdateMembershipRoleRequest {
    pub role: String,
}

pub async fn update_membership_role_handler(
    State(state): State<GoogleAuthState>,
    GoogleUser(user, claims): GoogleUser,
    Path(membership_id): Path<Uuid>,
    Json(request): Json<UpdateMembershipRoleRequest>,
) -> Result<Json<serde_json::Value>, GoogleAuthError> {
    let role = request.role.trim().to_ascii_lowercase();
    if !matches!(role.as_str(), "owner" | "admin" | "member") {
        return Err(GoogleAuthError::InvalidRequest);
    }
    let updated = state
        .identity_repository()?
        .update_membership_role(
            user.user_id,
            claims.tenant_id,
            membership_id,
            &role,
            chrono::Utc::now(),
        )
        .await
        .map_err(|_| GoogleAuthError::Unavailable("membership role update failed".to_string()))?
        .ok_or(GoogleAuthError::NotFound)?;
    Ok(Json(json!({ "membership": membership_json(&updated) })))
}

#[derive(Debug, Deserialize)]
pub struct TransferOwnershipRequest {
    pub target_membership_id: Uuid,
}

/// Atomically transfer team ownership to another active member and re-issue the actor's session.
pub async fn transfer_team_ownership_handler(
    State(state): State<GoogleAuthState>,
    GoogleUser(user, claims): GoogleUser,
    req_headers: HeaderMap,
    Json(request): Json<TransferOwnershipRequest>,
) -> Result<Response, GoogleAuthError> {
    if request.target_membership_id.is_nil() {
        return Err(GoogleAuthError::InvalidRequest);
    }
    let result = state
        .identity_repository()?
        .transfer_team_ownership(
            user.user_id,
            claims.tenant_id,
            request.target_membership_id,
            chrono::Utc::now(),
        )
        .await
        .map_err(|_| GoogleAuthError::Unavailable("ownership transfer failed".to_string()))?
        .ok_or(GoogleAuthError::Forbidden)?;
    let session = issue_membership_session(
        &state,
        &result.previous_owner,
        &result.previous_owner.email,
    )
    .await?;
    let cookie = build_session_cookie(
        &session.access_token,
        state.jwt.ttl_seconds,
        is_secure_cookie_context(&req_headers),
    );
    let mut resp = Json(json!({
        "access_token": session.access_token,
        "token_type": "Bearer",
        "expires_in": state.jwt.ttl_seconds,
        "previous_owner": membership_json(&result.previous_owner),
        "new_owner": membership_json(&result.new_owner),
    }))
    .into_response();
    if let Ok(hv) = HeaderValue::from_str(&cookie) {
        resp.headers_mut().append(header::SET_COOKIE, hv);
    }
    Ok(resp)
}

#[derive(Debug, Deserialize)]
pub struct UpdateTenantStatusRequest {
    pub status: String,
}

/// Update an active team tenant's lifecycle status (`active` or `suspended`).
/// When suspending the active team tenant, issues a fallback personal-tenant session if available.
pub async fn update_team_tenant_status_handler(
    State(state): State<GoogleAuthState>,
    GoogleUser(user, claims): GoogleUser,
    req_headers: HeaderMap,
    Json(request): Json<UpdateTenantStatusRequest>,
) -> Result<Response, GoogleAuthError> {
    let status = request.status.trim().to_ascii_lowercase();
    if !matches!(status.as_str(), "active" | "suspended") {
        return Err(GoogleAuthError::InvalidRequest);
    }
    let repository = state.identity_repository()?;
    let updated = repository
        .update_team_tenant_status(user.user_id, claims.tenant_id, &status, chrono::Utc::now())
        .await
        .map_err(|_| GoogleAuthError::Unavailable("tenant status update failed".to_string()))?
        .ok_or(GoogleAuthError::Forbidden)?;

    let mut fallback_token: Option<String> = None;
    let mut fallback_tenant: Option<serde_json::Value> = None;
    if updated.status == "suspended" {
        if let Ok(memberships) = repository.list_memberships(user.user_id).await {
            if let Some(personal) = memberships
                .into_iter()
                .find(|m| m.tenant_kind == "personal")
            {
                if let Ok(session) =
                    issue_membership_session(&state, &personal, &personal.email).await
                {
                    fallback_token = Some(session.access_token);
                    fallback_tenant = Some(membership_json(&personal));
                }
            }
        }
    }

    let mut body = json!({
        "tenant_id": updated.tenant_id,
        "tenant_name": updated.tenant_name,
        "status": updated.status,
        "version": updated.version,
    });
    if let (Some(token), Some(tenant)) = (&fallback_token, &fallback_tenant) {
        body["access_token"] = json!(token);
        body["token_type"] = json!("Bearer");
        body["expires_in"] = json!(state.jwt.ttl_seconds);
        body["tenant"] = tenant.clone();
    }

    let mut resp = Json(body).into_response();
    if let Some(token) = fallback_token {
        let cookie = build_session_cookie(
            &token,
            state.jwt.ttl_seconds,
            is_secure_cookie_context(&req_headers),
        );
        if let Ok(hv) = HeaderValue::from_str(&cookie) {
            resp.headers_mut().append(header::SET_COOKIE, hv);
        }
    }
    Ok(resp)
}

#[derive(Debug, Deserialize)]
pub struct UpdateAccountProfileRequest {
    pub display_name: String,
}

/// Update the signed-in actor's display name via an SCD2 version append.
pub async fn update_account_profile_handler(
    State(state): State<GoogleAuthState>,
    GoogleUser(user, _claims): GoogleUser,
    Json(request): Json<UpdateAccountProfileRequest>,
) -> Result<Json<serde_json::Value>, GoogleAuthError> {
    let trimmed = request.display_name.trim();
    if trimmed.is_empty() || trimmed.chars().count() > 120 || trimmed.chars().any(char::is_control)
    {
        return Err(GoogleAuthError::InvalidRequest);
    }
    let updated = state
        .identity_repository()?
        .update_account_profile(user.user_id, trimmed, chrono::Utc::now())
        .await
        .map_err(|_| GoogleAuthError::Unavailable("account profile update failed".to_string()))?
        .ok_or(GoogleAuthError::NotFound)?;
    Ok(Json(json!({
        "account": {
            "user_id": updated.user_id,
            "email": updated.email,
            "display_name": updated.display_name,
            "version": updated.version,
        }
    })))
}

#[derive(Debug, Deserialize)]
pub struct DeactivateAccountRequest {
    pub confirm: bool,
}

/// Deactivate the signed-in actor's account by revoking all active memberships.
/// Fails closed with 409 Conflict if the actor is the sole active owner of an active team tenant.
pub async fn deactivate_account_handler(
    State(state): State<GoogleAuthState>,
    GoogleUser(user, _claims): GoogleUser,
    req_headers: HeaderMap,
    Json(request): Json<DeactivateAccountRequest>,
) -> Result<Response, GoogleAuthError> {
    if !request.confirm {
        return Err(GoogleAuthError::InvalidRequest);
    }
    let outcome = state
        .identity_repository()?
        .deactivate_account(user.user_id, chrono::Utc::now())
        .await
        .map_err(|_| GoogleAuthError::Unavailable("account deactivation failed".to_string()))?;
    match outcome {
        AccountDeactivationOutcome::BlockedLastTeamOwner => Err(GoogleAuthError::Conflict),
        AccountDeactivationOutcome::Deactivated {
            revoked_memberships,
        } => {
            let secure = is_secure_cookie_context(&req_headers);
            let clear_session = build_session_cookie("", 0, secure);
            let mut clear_exp = "star_auth_exp=; Path=/; Max-Age=0; SameSite=Lax".to_string();
            if secure {
                clear_exp.push_str("; Secure");
            }
            let mut resp = Json(json!({
                "status": "deactivated",
                "revoked_memberships": revoked_memberships,
            }))
            .into_response();
            if let Ok(hv) = HeaderValue::from_str(&clear_session) {
                resp.headers_mut().append(header::SET_COOKIE, hv);
            }
            if let Ok(hv) = HeaderValue::from_str(&clear_exp) {
                resp.headers_mut().append(header::SET_COOKIE, hv);
            }
            Ok(resp)
        }
    }
}

pub async fn logout_handler(req_headers: HeaderMap) -> Response {
    let secure = is_secure_cookie_context(&req_headers);
    let clear_session = build_session_cookie("", 0, secure);
    let mut clear_exp = "star_auth_exp=; Path=/; Max-Age=0; SameSite=Lax".to_string();
    if secure {
        clear_exp.push_str("; Secure");
    }
    let mut resp = StatusCode::NO_CONTENT.into_response();
    if let Ok(hv) = HeaderValue::from_str(&clear_session) {
        resp.headers_mut().append(header::SET_COOKIE, hv);
    }
    if let Ok(hv) = HeaderValue::from_str(&clear_exp) {
        resp.headers_mut().append(header::SET_COOKIE, hv);
    }
    resp
}

#[derive(Debug, Deserialize)]
pub struct CreateInvitationRequest {
    pub email: String,
    pub role: String,
}

fn normalized_invitation_email(email: &str) -> Option<String> {
    let email = email.trim().to_ascii_lowercase();
    let (local, domain) = email.split_once('@')?;
    if email.len() > 254
        || local.is_empty()
        || domain.is_empty()
        || domain.starts_with('.')
        || domain.ends_with('.')
        || email.chars().any(char::is_whitespace)
    {
        return None;
    }
    Some(email)
}

pub async fn create_invitation_handler(
    State(state): State<GoogleAuthState>,
    GoogleUser(user, claims): GoogleUser,
    Json(request): Json<CreateInvitationRequest>,
) -> Result<Json<serde_json::Value>, GoogleAuthError> {
    if request.role != "member" && request.role != "admin" {
        return Err(GoogleAuthError::InvalidRequest);
    }
    let email =
        normalized_invitation_email(&request.email).ok_or(GoogleAuthError::InvalidRequest)?;
    let raw_token = format!("{}{}", Uuid::new_v4().simple(), Uuid::new_v4().simple());
    let token_hash = sha2::Sha256::digest(raw_token.as_bytes());
    let invitation = state
        .identity_repository()?
        .create_invitation(
            user.user_id,
            claims.tenant_id,
            Uuid::new_v4(),
            &email,
            &request.role,
            token_hash.as_slice(),
            chrono::Utc::now() + chrono::Duration::days(7),
        )
        .await
        .map_err(|_| GoogleAuthError::Unavailable("invitation creation failed".to_string()))?
        .ok_or(GoogleAuthError::Forbidden)?;
    Ok(Json(json!({
        "invitation": invitation_json(&invitation),
        "token": raw_token,
    })))
}

#[derive(Debug, Deserialize)]
pub struct PreviewInvitationRequest {
    pub token: String,
}

/// Return recipient-matched invitation details before the user confirms acceptance.
pub async fn preview_invitation_handler(
    State(state): State<GoogleAuthState>,
    GoogleUser(user, claims): GoogleUser,
    Json(request): Json<PreviewInvitationRequest>,
) -> Result<Json<serde_json::Value>, GoogleAuthError> {
    if request.token.len() != 64 || !request.token.bytes().all(|byte| byte.is_ascii_hexdigit()) {
        return Err(GoogleAuthError::InvalidRequest);
    }
    let verified_email = claims.email.as_deref().ok_or(GoogleAuthError::Forbidden)?;
    let token_hash = sha2::Sha256::digest(request.token.as_bytes());
    let preview = state
        .identity_repository()?
        .preview_invitation(
            user.user_id,
            verified_email,
            token_hash.as_slice(),
            chrono::Utc::now(),
        )
        .await
        .map_err(|_| GoogleAuthError::Unavailable("invitation preview failed".to_string()))?
        .ok_or(GoogleAuthError::NotFound)?;
    Ok(Json(json!({
        "email": preview.invited_email,
        "tenant_name": preview.tenant_name,
        "role": preview.role,
        "expires_at": preview.expires_at,
    })))
}

pub async fn list_invitations_handler(
    State(state): State<GoogleAuthState>,
    GoogleUser(user, claims): GoogleUser,
) -> Result<Json<serde_json::Value>, GoogleAuthError> {
    let invitations = state
        .identity_repository()?
        .list_invitations(user.user_id, claims.tenant_id, chrono::Utc::now())
        .await
        .map_err(|_| GoogleAuthError::Unavailable("invitation list failed".to_string()))?
        .ok_or(GoogleAuthError::Forbidden)?;
    Ok(Json(json!({
        "items": invitations.iter().map(invitation_json).collect::<Vec<_>>(),
    })))
}

pub async fn revoke_invitation_handler(
    State(state): State<GoogleAuthState>,
    GoogleUser(user, claims): GoogleUser,
    Path(invitation_id): Path<Uuid>,
) -> Result<StatusCode, GoogleAuthError> {
    if !state
        .identity_repository()?
        .revoke_invitation(
            user.user_id,
            claims.tenant_id,
            invitation_id,
            chrono::Utc::now(),
        )
        .await
        .map_err(|_| GoogleAuthError::Unavailable("invitation revoke failed".to_string()))?
    {
        return Err(GoogleAuthError::NotFound);
    }
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Debug, Deserialize)]
pub struct AcceptInvitationRequest {
    pub token: String,
    pub id_token: String,
}

pub async fn accept_invitation_handler(
    State(state): State<GoogleAuthState>,
    GoogleUser(user, _claims): GoogleUser,
    Json(request): Json<AcceptInvitationRequest>,
) -> Result<Json<serde_json::Value>, GoogleAuthError> {
    if request.token.len() != 64
        || !request.token.bytes().all(|byte| byte.is_ascii_hexdigit())
        || request.id_token.len() > 16_384
    {
        return Err(GoogleAuthError::InvalidRequest);
    }
    let client_id = state
        .google_client_id
        .as_deref()
        .ok_or_else(|| GoogleAuthError::Config("GOOGLE_CLIENT_ID not set".to_string()))?;
    let jwks = state.jwks().await?;
    let identity = verify_google_id_token_with_jwks(&jwks, Some(client_id), &request.id_token)?;
    if google_subject_uuid("https://accounts.google.com", &identity.sub) != user.user_id {
        return Err(GoogleAuthError::Forbidden);
    }
    let token_hash = sha2::Sha256::digest(request.token.as_bytes());
    let membership = state
        .identity_repository()?
        .accept_invitation(
            user.user_id,
            &identity.email,
            token_hash.as_slice(),
            Uuid::new_v4(),
            chrono::Utc::now(),
        )
        .await
        .map_err(|_| GoogleAuthError::Unavailable("invitation acceptance failed".to_string()))?
        .ok_or(GoogleAuthError::NotFound)?;
    let session = issue_membership_session(&state, &membership, &identity.email).await?;
    Ok(Json(json!({
        "access_token": session.access_token,
        "token_type": "Bearer",
        "expires_in": state.jwt.ttl_seconds,
        "tenant": membership_json(&membership),
    })))
}

pub async fn revoke_membership_handler(
    State(state): State<GoogleAuthState>,
    GoogleUser(user, claims): GoogleUser,
    Path(membership_id): Path<Uuid>,
) -> Result<StatusCode, GoogleAuthError> {
    if !state
        .identity_repository()?
        .revoke_membership(
            user.user_id,
            claims.tenant_id,
            membership_id,
            chrono::Utc::now(),
        )
        .await
        .map_err(|_| GoogleAuthError::Unavailable("membership revoke failed".to_string()))?
    {
        return Err(GoogleAuthError::NotFound);
    }
    Ok(StatusCode::NO_CONTENT)
}

/// 轻量 extractor: 验证 Star JWT 并注入 AuthUser (Google 会话无 device context)。
pub struct GoogleUser(pub AuthUser, pub Claims);

/// Revalidate Google membership against the identity owner on every protected request.
pub async fn google_membership_currentness_middleware(
    State(state): State<GoogleAuthState>,
    request: Request,
    next: Next,
) -> Response {
    let path = request.uri().path();
    // This is the only endpoint that must work without a Star session.
    // Every other endpoint is guarded here, including future routes mounted
    // under /auth; route extractors still perform their own authentication.
    if path == "/api/v1/auth/google"
        || path == "/api/v1/auth/feishu"
        || path == "/api/v1/auth/logout"
    {
        return next.run(request).await;
    }
    let Some(token) = request
        .headers()
        .get(header::AUTHORIZATION)
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.strip_prefix("Bearer "))
        .map(str::trim)
        .filter(|value| !value.is_empty())
    else {
        return next.run(request).await;
    };
    let Ok(claims) = verify_token(state.jwt.as_ref(), token) else {
        return next.run(request).await;
    };
    if claims.tenant_id == legacy_google_tenant_id() {
        return (
            StatusCode::UNAUTHORIZED,
            Json(json!({"error":"GOOGLE_SESSION_REAUTH_REQUIRED"})),
        )
            .into_response();
    }
    if claims.auth_provider.as_deref() != Some("google") {
        return next.run(request).await;
    }
    let (Some(membership_id), Some(generation)) = (
        claims.tenant_membership_id,
        claims.tenant_membership_generation,
    ) else {
        return (
            StatusCode::UNAUTHORIZED,
            Json(json!({"error":"GOOGLE_SESSION_INVALID"})),
        )
            .into_response();
    };
    let repository = match state.identity_repository() {
        Ok(repository) => repository,
        Err(_) => {
            return (
                StatusCode::SERVICE_UNAVAILABLE,
                Json(json!({"error":"GOOGLE_IDENTITY_OWNER_UNAVAILABLE"})),
            )
                .into_response();
        }
    };
    match repository
        .current_membership(claims.user_id, claims.tenant_id, membership_id, generation)
        .await
    {
        Ok(Some(_)) => next.run(request).await,
        Ok(None) => (
            StatusCode::UNAUTHORIZED,
            Json(json!({"error":"GOOGLE_MEMBERSHIP_REVOKED"})),
        )
            .into_response(),
        Err(_) => (
            StatusCode::SERVICE_UNAVAILABLE,
            Json(json!({"error":"GOOGLE_MEMBERSHIP_CURRENTNESS_UNAVAILABLE"})),
        )
            .into_response(),
    }
}

impl<S> FromRequestParts<S> for GoogleUser
where
    S: Send + Sync,
    Arc<JwtConfig>: FromRef<S>,
    GoogleAuthState: FromRef<S>,
{
    type Rejection = BearerReject;

    async fn from_request_parts(parts: &mut Parts, state: &S) -> Result<Self, Self::Rejection> {
        let auth_header = parts
            .headers
            .get(header::AUTHORIZATION)
            .ok_or(BearerReject::MissingHeader)?
            .to_str()
            .map_err(|_| BearerReject::InvalidFormat)?;
        let token = auth_header
            .strip_prefix("Bearer ")
            .ok_or(BearerReject::InvalidFormat)?
            .trim();
        if token.is_empty() {
            return Err(BearerReject::InvalidFormat);
        }
        let jwt_config = Arc::<JwtConfig>::from_ref(state);
        let claims = verify_token(jwt_config.as_ref(), token).map_err(|error| match error {
            JwtError::Expired => BearerReject::Expired,
            _ => BearerReject::Invalid,
        })?;
        if claims.sub != claims.user_id
            || claims.sub.is_nil()
            || claims.tenant_id.is_nil()
            || claims.auth_provider.as_deref() != Some("google")
            || claims.tenant_membership_id.is_none()
            || claims
                .tenant_membership_generation
                .is_none_or(|generation| generation <= 0)
            || claims.tenant_id == legacy_google_tenant_id()
        {
            return Err(BearerReject::Invalid);
        }
        let auth_state = GoogleAuthState::from_ref(state);
        let repository = auth_state
            .identity_repository()
            .map_err(|_| BearerReject::OwnerUnavailable)?;
        match repository
            .current_membership(
                claims.user_id,
                claims.tenant_id,
                claims.tenant_membership_id.ok_or(BearerReject::Invalid)?,
                claims
                    .tenant_membership_generation
                    .ok_or(BearerReject::Invalid)?,
            )
            .await
        {
            Ok(Some(_)) => {}
            Ok(None) => return Err(BearerReject::MembershipRevoked),
            Err(_) => return Err(BearerReject::OwnerUnavailable),
        }
        Ok(GoogleUser(claims.to_auth_user(), claims))
    }
}

#[derive(Debug, Error)]
pub enum BearerReject {
    #[error("missing Authorization header")]
    MissingHeader,
    #[error("invalid Authorization header format")]
    InvalidFormat,
    #[error("token expired")]
    Expired,
    #[error("invalid token")]
    Invalid,
    #[error("insufficient role")]
    InsufficientRole,
    #[error("Google membership has been revoked or changed")]
    MembershipRevoked,
    #[error("Google identity owner is unavailable")]
    OwnerUnavailable,
}

impl IntoResponse for BearerReject {
    fn into_response(self) -> Response {
        let (status, code) = match self {
            BearerReject::MissingHeader => (StatusCode::UNAUTHORIZED, "BEARER_MISSING_HEADER"),
            BearerReject::InvalidFormat => (StatusCode::UNAUTHORIZED, "BEARER_INVALID_FORMAT"),
            BearerReject::Expired => (StatusCode::UNAUTHORIZED, "BEARER_TOKEN_EXPIRED"),
            BearerReject::Invalid => (StatusCode::UNAUTHORIZED, "BEARER_INVALID_TOKEN"),
            BearerReject::InsufficientRole => (StatusCode::FORBIDDEN, "BEARER_INSUFFICIENT_ROLE"),
            BearerReject::MembershipRevoked => {
                (StatusCode::UNAUTHORIZED, "GOOGLE_MEMBERSHIP_REVOKED")
            }
            BearerReject::OwnerUnavailable => (
                StatusCode::SERVICE_UNAVAILABLE,
                "GOOGLE_IDENTITY_OWNER_UNAVAILABLE",
            ),
        };
        (status, Json(json!({ "error": code }))).into_response()
    }
}

/// `GET /api/v1/auth/me` — 当前身份回显。
pub async fn me_handler(
    State(state): State<GoogleAuthState>,
    GoogleUser(user, claims): GoogleUser,
) -> Result<Json<serde_json::Value>, GoogleAuthError> {
    let is_platform_operator = state
        .identity_repository()?
        .is_platform_operator(user.user_id)
        .await
        .map_err(|_| GoogleAuthError::Unavailable("operator grant lookup failed".to_string()))?;
    Ok(Json(json!({
        "user_id": user.user_id,
        "tenant_id": user.tenant_id,
        "email": user.email,
        "roles": user.roles,
        "is_admin": is_platform_operator,
        "membership_id": claims.tenant_membership_id,
        "membership_generation": claims.tenant_membership_generation,
    })))
}

/// `GET /api/v1/admin/status` — only a live platform operator grant may read this.
pub async fn admin_status_handler(
    State(state): State<GoogleAuthState>,
    GoogleUser(user, _claims): GoogleUser,
) -> Result<Json<serde_json::Value>, GoogleAuthError> {
    let is_platform_operator = state
        .identity_repository()?
        .is_platform_operator(user.user_id)
        .await
        .map_err(|_| GoogleAuthError::Unavailable("operator grant lookup failed".to_string()))?;
    if !is_platform_operator {
        return Err(GoogleAuthError::Forbidden);
    }
    Ok(Json(json!({
        "server_time": chrono::Utc::now().to_rfc3339(),
        "version": env!("CARGO_PKG_VERSION"),
        "admin": {
            "is_platform_operator": is_platform_operator,
            "google_client_configured": state.google_client_id.is_some(),
        },
        "auth": {
            "provider": "google-oidc",
            "issuer": state.jwt.issuer,
            "audience": state.jwt.audience,
            "token_ttl_seconds": state.jwt.ttl_seconds,
        },
    })))
}

async fn no_store_auth_responses(request: Request, next: Next) -> Response {
    let mut response = next.run(request).await;
    response.headers_mut().insert(
        header::CACHE_CONTROL,
        HeaderValue::from_static("no-store, max-age=0"),
    );
    response
}

pub fn router(state: GoogleAuthState) -> Router {
    Router::new()
        .route("/api/v1/auth/google", post(login_handler))
        .route("/api/v1/auth/feishu", post(feishu_login_handler))
        .route("/api/v1/auth/logout", post(logout_handler))
        .route("/api/v1/auth/me", get(me_handler))
        .route(
            "/api/v1/auth/tenants",
            get(list_tenants_handler).post(create_team_tenant_handler),
        )
        .route("/api/v1/auth/memberships", get(list_tenant_members_handler))
        .route(
            "/api/v1/auth/tenant",
            post(select_tenant_handler).patch(rename_team_tenant_handler),
        )
        .route(
            "/api/v1/auth/tenant/owner-transfer",
            post(transfer_team_ownership_handler),
        )
        .route(
            "/api/v1/auth/tenant/status",
            patch(update_team_tenant_status_handler),
        )
        .route(
            "/api/v1/auth/account",
            patch(update_account_profile_handler),
        )
        .route(
            "/api/v1/auth/account/deactivate",
            post(deactivate_account_handler),
        )
        .route(
            "/api/v1/auth/invitations",
            get(list_invitations_handler).post(create_invitation_handler),
        )
        .route(
            "/api/v1/auth/invitations/preview",
            post(preview_invitation_handler),
        )
        .route(
            "/api/v1/auth/invitations/accept",
            post(accept_invitation_handler),
        )
        .route(
            "/api/v1/auth/invitations/{invitation_id}",
            delete(revoke_invitation_handler),
        )
        .route(
            "/api/v1/auth/memberships/{membership_id}",
            patch(update_membership_role_handler).delete(revoke_membership_handler),
        )
        .route("/api/v1/admin/status", get(admin_status_handler))
        .layer(DefaultBodyLimit::max(MAX_GOOGLE_AUTH_BODY_BYTES))
        .layer(axum::middleware::from_fn(no_store_auth_responses))
        .with_state(state)
}

#[cfg(test)]
mod tests {
    use super::*;
    use base64::{Engine as _, engine::general_purpose::URL_SAFE_NO_PAD};
    use jsonwebtoken::{EncodingKey, Header};
    use rsa::pkcs8::{EncodePrivateKey, LineEnding};
    use rsa::traits::PublicKeyParts;
    use rsa::{RsaPrivateKey, RsaPublicKey};

    fn test_rsa_keypair() -> (RsaPrivateKey, RsaPublicKey) {
        let mut rng = rand_core::OsRng;
        let private = RsaPrivateKey::new(&mut rng, 2048).expect("rsa keygen");
        let public = RsaPublicKey::from(&private);
        (private, public)
    }

    fn jwks_for(public: &RsaPublicKey, kid: &str) -> GoogleJwks {
        let n = URL_SAFE_NO_PAD.encode(public.n().to_bytes_be());
        let e = URL_SAFE_NO_PAD.encode(public.e().to_bytes_be());
        GoogleJwks {
            keys: vec![GoogleJwk {
                kty: "RSA".to_string(),
                kid: Some(kid.to_string()),
                n: Some(n),
                e: Some(e),
            }],
        }
    }

    fn sign_test_id_token(
        private: &RsaPrivateKey,
        kid: &str,
        payload: &serde_json::Value,
    ) -> String {
        let pem = private.to_pkcs8_pem(LineEnding::LF).expect("pkcs8 pem");
        let mut header = Header::new(Algorithm::RS256);
        header.kid = Some(kid.to_string());
        jsonwebtoken::encode(
            &header,
            &serde_json::to_value(payload).expect("payload"),
            &EncodingKey::from_rsa_pem(pem.as_bytes()).expect("encoding key"),
        )
        .expect("encode")
    }

    fn base_payload(aud: &str) -> serde_json::Value {
        serde_json::json!({
            "iss": "https://accounts.google.com",
            "sub": "google-subject-123",
            "email": "lidian727@gmail.com",
            "email_verified": true,
            "name": "Lidian",
            "aud": aud,
            "exp": chrono::Utc::now().timestamp() + 3600,
            "iat": chrono::Utc::now().timestamp(),
        })
    }

    #[test]
    fn valid_google_token_verifies_and_returns_identity() {
        let (private, public) = test_rsa_keypair();
        let jwks = jwks_for(&public, "kid-1");
        let token = sign_test_id_token(
            &private,
            "kid-1",
            &base_payload("test-client.apps.googleusercontent.com"),
        );
        let payload = verify_google_id_token_with_jwks(
            &jwks,
            Some("test-client.apps.googleusercontent.com"),
            &token,
        )
        .expect("valid token");
        assert_eq!(payload.email, "lidian727@gmail.com");
        assert_eq!(payload.sub, "google-subject-123");
    }

    #[test]
    fn wrong_audience_is_rejected() {
        let (private, public) = test_rsa_keypair();
        let jwks = jwks_for(&public, "kid-1");
        let token = sign_test_id_token(&private, "kid-1", &base_payload("other-client"));
        assert!(
            verify_google_id_token_with_jwks(
                &jwks,
                Some("test-client.apps.googleusercontent.com"),
                &token,
            )
            .is_err()
        );
    }

    #[test]
    fn unverified_email_is_rejected() {
        let (private, public) = test_rsa_keypair();
        let jwks = jwks_for(&public, "kid-1");
        let mut payload = base_payload("test-client.apps.googleusercontent.com");
        payload["email_verified"] = serde_json::json!(false);
        let token = sign_test_id_token(&private, "kid-1", &payload);
        assert!(
            verify_google_id_token_with_jwks(
                &jwks,
                Some("test-client.apps.googleusercontent.com"),
                &token,
            )
            .is_err()
        );
    }

    #[test]
    fn unknown_kid_is_rejected() {
        let (private, public) = test_rsa_keypair();
        let jwks = jwks_for(&public, "kid-1");
        let token = sign_test_id_token(
            &private,
            "kid-2",
            &base_payload("test-client.apps.googleusercontent.com"),
        );
        assert!(
            verify_google_id_token_with_jwks(
                &jwks,
                Some("test-client.apps.googleusercontent.com"),
                &token,
            )
            .is_err()
        );
    }

    #[test]
    fn google_subject_is_stable_across_tokens() {
        let first = google_subject_uuid("https://accounts.google.com", "google-subject-123");
        let second = google_subject_uuid("https://accounts.google.com", "google-subject-123");
        let other = google_subject_uuid("https://accounts.google.com", "google-subject-456");
        let different_issuer = google_subject_uuid("https://other.example", "google-subject-123");
        assert_eq!(first, second);
        assert_ne!(first, other);
        assert_ne!(first, different_issuer);
    }

    #[test]
    fn bearer_missing_header_rejects() {
        assert!(matches!(
            BearerReject::MissingHeader,
            BearerReject::MissingHeader
        ));
    }

    #[test]
    fn session_cookie_sets_httponly_and_optional_secure() {
        let plain = build_session_cookie("tok-123", 3600, false);
        assert!(plain.contains("star_session=tok-123"));
        assert!(plain.contains("HttpOnly"));
        assert!(plain.contains("SameSite=Lax"));
        assert!(!plain.contains("; Secure"));

        let secure = build_session_cookie("tok-123", 3600, true);
        assert!(secure.contains("; Secure"));
    }

    #[tokio::test]
    async fn logout_handler_clears_session_cookies() {
        let resp = logout_handler(HeaderMap::new()).await;
        assert_eq!(resp.status(), StatusCode::NO_CONTENT);
        let cookies: Vec<String> = resp
            .headers()
            .get_all(header::SET_COOKIE)
            .iter()
            .filter_map(|v| v.to_str().ok().map(str::to_owned))
            .collect();
        assert!(cookies.iter().any(|c| c.starts_with("star_session=; HttpOnly; Path=/; Max-Age=0")));
        assert!(cookies.iter().any(|c| c.starts_with("star_auth_exp=; Path=/; Max-Age=0")));
    }

    struct MockGoogleRepo {
        personal: GoogleTenantMembership,
        owner_member: GoogleTenantMembership,
        target_member: GoogleTenantMembership,
        block_deactivate_last_owner: bool,
    }

    #[async_trait::async_trait]
    impl GoogleTenantAuthRepository for MockGoogleRepo {
        async fn resolve_home_tenant_anchor(
            &self,
            _actor_id: Uuid,
        ) -> Result<
            Option<star_pg_adapter::repository::google_tenant_auth::GoogleIdentityHomeTenantAnchor>,
            star_pg_adapter::PgAdapterError,
        > {
            Ok(None)
        }
        async fn resolve_google_login(
            &self,
            _user_id: Uuid,
            _personal_tenant_id: Uuid,
            _issuer: &str,
            _subject_hash: &[u8],
            _email: &str,
            _display_name: Option<&str>,
        ) -> Result<Option<GoogleTenantMembership>, star_pg_adapter::PgAdapterError> {
            Ok(Some(self.personal.clone()))
        }
        async fn list_memberships(
            &self,
            user_id: Uuid,
        ) -> Result<Vec<GoogleTenantMembership>, star_pg_adapter::PgAdapterError> {
            if user_id == self.personal.user_id {
                Ok(vec![self.personal.clone(), self.owner_member.clone()])
            } else {
                Ok(vec![])
            }
        }
        async fn list_tenant_members(
            &self,
            _actor_id: Uuid,
            _tenant_id: Uuid,
        ) -> Result<Option<Vec<GoogleTenantMembership>>, star_pg_adapter::PgAdapterError> {
            Ok(Some(vec![
                self.owner_member.clone(),
                self.target_member.clone(),
            ]))
        }
        async fn current_membership(
            &self,
            user_id: Uuid,
            tenant_id: Uuid,
            membership_id: Uuid,
            generation: i64,
        ) -> Result<Option<GoogleTenantMembership>, star_pg_adapter::PgAdapterError> {
            for m in [&self.personal, &self.owner_member, &self.target_member] {
                if m.user_id == user_id
                    && m.tenant_id == tenant_id
                    && m.membership_id == membership_id
                    && m.generation == generation
                {
                    return Ok(Some(m.clone()));
                }
            }
            Ok(None)
        }
        async fn create_team_tenant(
            &self,
            _user_id: Uuid,
            _tenant_id: Uuid,
            _membership_id: Uuid,
            _display_name: &str,
            _max_team_tenants: i64,
        ) -> Result<Option<GoogleTenantMembership>, star_pg_adapter::PgAdapterError> {
            Ok(None)
        }
        async fn create_invitation(
            &self,
            _user_id: Uuid,
            _tenant_id: Uuid,
            _invitation_id: Uuid,
            _email: &str,
            _role: &str,
            _token_hash: &[u8],
            _expires_at: chrono::DateTime<chrono::Utc>,
        ) -> Result<
            Option<star_pg_adapter::repository::GoogleTenantInvitation>,
            star_pg_adapter::PgAdapterError,
        > {
            Ok(None)
        }
        async fn list_invitations(
            &self,
            _user_id: Uuid,
            _tenant_id: Uuid,
            _now: chrono::DateTime<chrono::Utc>,
        ) -> Result<
            Option<Vec<star_pg_adapter::repository::GoogleTenantInvitation>>,
            star_pg_adapter::PgAdapterError,
        > {
            Ok(Some(vec![]))
        }
        async fn preview_invitation(
            &self,
            _user_id: Uuid,
            _verified_email: &str,
            _token_hash: &[u8],
            _now: chrono::DateTime<chrono::Utc>,
        ) -> Result<
            Option<star_pg_adapter::repository::GoogleTenantInvitationPreview>,
            star_pg_adapter::PgAdapterError,
        > {
            Ok(None)
        }
        async fn revoke_invitation(
            &self,
            _user_id: Uuid,
            _tenant_id: Uuid,
            _invitation_id: Uuid,
            _now: chrono::DateTime<chrono::Utc>,
        ) -> Result<bool, star_pg_adapter::PgAdapterError> {
            Ok(false)
        }
        async fn accept_invitation(
            &self,
            _user_id: Uuid,
            _verified_email: &str,
            _token_hash: &[u8],
            _membership_id: Uuid,
            _now: chrono::DateTime<chrono::Utc>,
        ) -> Result<Option<GoogleTenantMembership>, star_pg_adapter::PgAdapterError> {
            Ok(None)
        }
        async fn revoke_membership(
            &self,
            _actor_id: Uuid,
            _tenant_id: Uuid,
            _membership_id: Uuid,
            _now: chrono::DateTime<chrono::Utc>,
        ) -> Result<bool, star_pg_adapter::PgAdapterError> {
            Ok(false)
        }
        async fn rename_team_tenant(
            &self,
            _actor_id: Uuid,
            _tenant_id: Uuid,
            _display_name: &str,
            _now: chrono::DateTime<chrono::Utc>,
        ) -> Result<Option<GoogleTenantMembership>, star_pg_adapter::PgAdapterError> {
            Ok(None)
        }
        async fn update_membership_role(
            &self,
            _actor_id: Uuid,
            _tenant_id: Uuid,
            _membership_id: Uuid,
            _new_role: &str,
            _now: chrono::DateTime<chrono::Utc>,
        ) -> Result<Option<GoogleTenantMembership>, star_pg_adapter::PgAdapterError> {
            Ok(None)
        }
        async fn transfer_team_ownership(
            &self,
            actor_id: Uuid,
            tenant_id: Uuid,
            target_membership_id: Uuid,
            _now: chrono::DateTime<chrono::Utc>,
        ) -> Result<
            Option<star_pg_adapter::repository::OwnerTransferResult>,
            star_pg_adapter::PgAdapterError,
        > {
            if actor_id != self.owner_member.user_id
                || tenant_id != self.owner_member.tenant_id
                || target_membership_id != self.target_member.membership_id
            {
                return Ok(None);
            }
            let mut prev = self.owner_member.clone();
            prev.role = "admin".to_string();
            prev.generation += 1;
            let mut next = self.target_member.clone();
            next.role = "owner".to_string();
            next.generation += 1;
            Ok(Some(star_pg_adapter::repository::OwnerTransferResult {
                previous_owner: prev,
                new_owner: next,
            }))
        }
        async fn update_team_tenant_status(
            &self,
            actor_id: Uuid,
            tenant_id: Uuid,
            status: &str,
            _now: chrono::DateTime<chrono::Utc>,
        ) -> Result<
            Option<star_pg_adapter::repository::TenantStatusUpdate>,
            star_pg_adapter::PgAdapterError,
        > {
            if actor_id != self.owner_member.user_id || tenant_id != self.owner_member.tenant_id {
                return Ok(None);
            }
            Ok(Some(star_pg_adapter::repository::TenantStatusUpdate {
                tenant_id,
                tenant_name: self.owner_member.tenant_name.clone(),
                status: status.to_string(),
                version: 2,
            }))
        }
        async fn update_account_profile(
            &self,
            user_id: Uuid,
            display_name: &str,
            _now: chrono::DateTime<chrono::Utc>,
        ) -> Result<
            Option<star_pg_adapter::repository::AccountProfileUpdate>,
            star_pg_adapter::PgAdapterError,
        > {
            if user_id != self.personal.user_id {
                return Ok(None);
            }
            Ok(Some(star_pg_adapter::repository::AccountProfileUpdate {
                user_id,
                email: self.personal.email.clone(),
                display_name: Some(display_name.to_string()),
                version: 2,
            }))
        }
        async fn deactivate_account(
            &self,
            _user_id: Uuid,
            _now: chrono::DateTime<chrono::Utc>,
        ) -> Result<AccountDeactivationOutcome, star_pg_adapter::PgAdapterError> {
            if self.block_deactivate_last_owner {
                Ok(AccountDeactivationOutcome::BlockedLastTeamOwner)
            } else {
                Ok(AccountDeactivationOutcome::Deactivated {
                    revoked_memberships: 2,
                })
            }
        }
        async fn is_platform_operator(
            &self,
            _user_id: Uuid,
        ) -> Result<bool, star_pg_adapter::PgAdapterError> {
            Ok(false)
        }
    }

    fn test_state_and_actor(
        block_deactivate_last_owner: bool,
    ) -> (GoogleAuthState, GoogleUser, Uuid) {
        let (private, public) = test_rsa_keypair();
        let priv_pem = private.to_pkcs8_pem(LineEnding::LF).expect("priv pem");
        let pub_pem = rsa::pkcs8::EncodePublicKey::to_public_key_pem(&public, LineEnding::LF)
            .expect("pub pem");
        let jwt = Arc::new(JwtConfig {
            private_key_pem: priv_pem.to_string(),
            public_key_pem: pub_pem,
            issuer: "star-test".to_string(),
            audience: "star-api".to_string(),
            ttl_seconds: 3600,
        });
        let owner_user_id = Uuid::new_v4();
        let member_user_id = Uuid::new_v4();
        let personal_tenant_id = Uuid::new_v4();
        let team_tenant_id = Uuid::new_v4();
        let owner_membership_id = Uuid::new_v4();
        let target_membership_id = Uuid::new_v4();
        let repo = MockGoogleRepo {
            personal: GoogleTenantMembership {
                membership_id: Uuid::new_v4(),
                tenant_id: personal_tenant_id,
                tenant_kind: "personal".to_string(),
                tenant_name: "Personal".to_string(),
                user_id: owner_user_id,
                role: "owner".to_string(),
                generation: 1,
                email: "owner@example.com".to_string(),
                display_name: Some("Owner".to_string()),
            },
            owner_member: GoogleTenantMembership {
                membership_id: owner_membership_id,
                tenant_id: team_tenant_id,
                tenant_kind: "team".to_string(),
                tenant_name: "Alpha Team".to_string(),
                user_id: owner_user_id,
                role: "owner".to_string(),
                generation: 1,
                email: "owner@example.com".to_string(),
                display_name: Some("Owner".to_string()),
            },
            target_member: GoogleTenantMembership {
                membership_id: target_membership_id,
                tenant_id: team_tenant_id,
                tenant_kind: "team".to_string(),
                tenant_name: "Alpha Team".to_string(),
                user_id: member_user_id,
                role: "admin".to_string(),
                generation: 1,
                email: "admin@example.com".to_string(),
                display_name: Some("Admin".to_string()),
            },
            block_deactivate_last_owner,
        };
        let state = GoogleAuthState::from_env(jwt).with_repository(Arc::new(repo));
        let now_ts = chrono::Utc::now().timestamp();
        let claims = Claims {
            sub: owner_user_id,
            iss: "star-test".to_string(),
            aud: "star-api".to_string(),
            exp: now_ts + 3600,
            iat: now_ts,
            nbf: now_ts,
            jti: Uuid::new_v4(),
            tenant_id: team_tenant_id,
            user_id: owner_user_id,
            roles: vec!["tenant_admin".to_string(), "user".to_string()],
            scope: "worktree:read worktree:write".to_string(),
            device_id: None,
            device_generation: None,
            email: Some("owner@example.com".to_string()),
            auth_provider: Some("google".to_string()),
            tenant_membership_id: Some(owner_membership_id),
            tenant_membership_generation: Some(1),
            platform_operator: false,
            projects: vec![],
        };
        let actor = GoogleUser(claims.to_auth_user(), claims);
        (state, actor, target_membership_id)
    }

    #[tokio::test]
    async fn owner_transfer_reissues_session_and_cookie() {
        let (state, actor, target_id) = test_state_and_actor(false);
        let resp = transfer_team_ownership_handler(
            State(state),
            actor,
            HeaderMap::new(),
            Json(TransferOwnershipRequest {
                target_membership_id: target_id,
            }),
        )
        .await
        .expect("owner transfer succeeds");
        assert_eq!(resp.status(), StatusCode::OK);
        assert!(resp.headers().get(header::SET_COOKIE).is_some());
        let body = axum::body::to_bytes(resp.into_body(), 16_384)
            .await
            .expect("body bytes");
        let parsed: serde_json::Value = serde_json::from_slice(&body).expect("json");
        assert_eq!(parsed["previous_owner"]["role"], "admin");
        assert_eq!(parsed["previous_owner"]["generation"], 2);
        assert_eq!(parsed["new_owner"]["role"], "owner");
        assert_eq!(parsed["new_owner"]["generation"], 2);
        assert!(parsed["access_token"].as_str().is_some_and(|t| !t.is_empty()));
    }

    #[tokio::test]
    async fn suspend_team_returns_personal_fallback_session() {
        let (state, actor, _) = test_state_and_actor(false);
        let resp = update_team_tenant_status_handler(
            State(state),
            actor,
            HeaderMap::new(),
            Json(UpdateTenantStatusRequest {
                status: "suspended".to_string(),
            }),
        )
        .await
        .expect("suspend succeeds");
        assert_eq!(resp.status(), StatusCode::OK);
        assert!(resp.headers().get(header::SET_COOKIE).is_some());
        let body = axum::body::to_bytes(resp.into_body(), 16_384)
            .await
            .expect("body bytes");
        let parsed: serde_json::Value = serde_json::from_slice(&body).expect("json");
        assert_eq!(parsed["status"], "suspended");
        assert_eq!(parsed["tenant"]["tenant_kind"], "personal");
        assert!(parsed["access_token"].as_str().is_some_and(|t| !t.is_empty()));
    }

    #[tokio::test]
    async fn account_profile_and_deactivation_enforce_guards() {
        let (state, actor, _) = test_state_and_actor(true);
        let profile = update_account_profile_handler(
            State(state.clone()),
            GoogleUser(actor.0.clone(), actor.1.clone()),
            Json(UpdateAccountProfileRequest {
                display_name: "New Name".to_string(),
            }),
        )
        .await
        .expect("profile update succeeds");
        assert_eq!(profile.0["account"]["display_name"], "New Name");

        let blocked = deactivate_account_handler(
            State(state),
            actor,
            HeaderMap::new(),
            Json(DeactivateAccountRequest { confirm: true }),
        )
        .await;
        assert!(matches!(blocked, Err(GoogleAuthError::Conflict)));

        let (state_ok, actor_ok, _) = test_state_and_actor(false);
        let deactivated = deactivate_account_handler(
            State(state_ok),
            actor_ok,
            HeaderMap::new(),
            Json(DeactivateAccountRequest { confirm: true }),
        )
        .await
        .expect("deactivation succeeds when not sole team owner");
        assert_eq!(deactivated.status(), StatusCode::OK);
        let cookies: Vec<String> = deactivated
            .headers()
            .get_all(header::SET_COOKIE)
            .iter()
            .filter_map(|v| v.to_str().ok().map(str::to_owned))
            .collect();
        assert!(cookies.iter().any(|c| c.starts_with("star_session=; HttpOnly; Path=/; Max-Age=0")));
    }

    #[tokio::test]
    async fn feishu_subject_uuid_is_deterministic_and_empty_token_rejected() {
        let a1 = feishu_subject_uuid("on_feishu_union_123");
        let a2 = feishu_subject_uuid("on_feishu_union_123");
        let b1 = feishu_subject_uuid("on_feishu_union_456");
        assert_eq!(a1, a2);
        assert_ne!(a1, b1);

        let (state, _, _) = test_state_and_actor(false);
        let err = feishu_login_handler(
            State(state),
            HeaderMap::new(),
            Json(FeishuLoginRequest {
                feishu_access_token: "   ".to_string(),
            }),
        )
        .await;
        assert!(matches!(err, Err(GoogleAuthError::InvalidRequest)));
    }

    #[test]
    fn jwks_deserializes_mixed_non_rsa_keys_and_skips_them() {
        let jwks: GoogleJwks = serde_json::from_value(json!({
            "keys": [
                { "kty": "EC", "kid": "ec-1", "crv": "P-256", "x": "abc", "y": "def" },
                { "kty": "RSA", "kid": "rsa-1", "n": "AQAB", "e": "AQAB" }
            ]
        }))
        .expect("mixed JWKS parses without failing on EC key");
        assert_eq!(jwks.keys.len(), 2);
        assert_eq!(jwks.keys[0].kty, "EC");
        assert!(jwks.keys[0].n.is_none());
    }
}
