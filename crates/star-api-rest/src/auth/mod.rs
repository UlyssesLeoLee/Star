// SPDX-License-Identifier: MIT OR Apache-2.0
/*
@cypher schema=1 source_sha256=7443dfe05d13baa3cbd5d733bdfb477721beb6c5d83c8f0f59aa0982ea86bf49
MERGE (self:File {path:"crates/star-api-rest/src/auth/mod.rs"})
MERGE (claims:Type {id:"crates/star-api-rest/src/auth/mod.rs::Claims",kind:"struct"})
MERGE (device:Type {id:"crates/star-api-rest/src/auth/mod.rs::DeviceTokenContext",kind:"struct"})
MERGE (issue:Symbol {id:"crates/star-api-rest/src/auth/mod.rs::issue_token_with_device_context",kind:"function"})
MERGE (context:Symbol {id:"crates/star-api-rest/src/auth/mod.rs::Claims.device_context",kind:"method"})
MERGE (self)-[:DEFINES]->(claims)
MERGE (self)-[:DEFINES]->(device)
MERGE (self)-[:DEFINES]->(issue)
MERGE (self)-[:DEFINES]->(context)
MERGE (issue)-[:USES_TYPE]->(claims)
MERGE (issue)-[:USES_TYPE]->(device)
MERGE (context)-[:RETURNS_TYPE]->(device)
MERGE (issueProjects:Symbol {id:"crates/star-api-rest/src/auth/mod.rs::issue_token_with_project_memberships",kind:"function"})
MERGE (self)-[:DEFINES]->(issueProjects)
MERGE (issueProjects)-[:USES_TYPE]->(claims)
@endcypher
*/
//! `star-api-rest::auth` — OAuth2 + JWT 鉴权 middleware (per §14.12 IV)
//!
//! v0.41 端到端实装 (per 2026-09-09 19:20 JST 用户拍板"OAuth2 + JWT (推荐)"):
//! - RS256 签名 (per OAuth2 + JWT 主流选型, 跟 ADR-0030 Lease + Heartbeat 互补)
//! - Claims 12 字段 (sub / iss / aud / exp / iat / nbf + tenant_id / user_id / roles / scope / jti)
//! - 守门 #5 v2: PRIVATE_KEY / PUBLIC_KEY 走 env var, 不入 log / println
//! - 守门 #6 v2: TokenExpired 视为 retriable (refresh 流程)
//! - Axum middleware 走 `Authorization: Bearer <jwt>` 解析, 注入 `AuthUser` 到 request extension
//!
//! 跨 session 续: OAuth2 Authorization Code Flow + PKCE + refresh token rotation
//! 估 3-4M tokens, 1-2 session 续

use chrono::{DateTime, Duration, Utc};
use jsonwebtoken::{decode, encode, DecodingKey, EncodingKey, Header, Validation};
use serde::{Deserialize, Serialize};
use thiserror::Error;
use uuid::Uuid;

// v0.43 §14.12 IV OAuth2 server (per 2026-09-09 20:20 JST 用户拍板 both flows)
pub mod oauth;
// 2026-11-11 Google OIDC 登录 + 管理员后台 (per 用户发令)
pub mod google;

/// JWT 错误 (4-variant, 跟 v0.30 6-field 错误模型一致)
#[derive(Debug, Error)]
pub enum JwtError {
    #[error("missing JWT env config: {0}")]
    Config(String),
    #[error("token expired")]
    Expired,
    #[error("invalid token: {0}")]
    Invalid(String),
    #[error("missing Authorization header")]
    Missing,
}

impl JwtError {
    pub fn code(&self) -> &'static str {
        match self {
            JwtError::Config(_) => "JWT_CONFIG_MISSING",
            JwtError::Expired => "JWT_TOKEN_EXPIRED",
            JwtError::Invalid(_) => "JWT_TOKEN_INVALID",
            JwtError::Missing => "JWT_HEADER_MISSING",
        }
    }

    /// 守门 #6 v2: Expired 视为 retriable (refresh 流程)
    pub fn is_retriable(&self) -> bool {
        matches!(self, JwtError::Expired)
    }
}

/// JWT Claims 12 字段 (per OAuth2 JWT standard + §13 multi-tenant)
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Claims {
    /// subject (用户 ID, UUID)
    pub sub: Uuid,
    /// issuer (per OAuth2 standard, e.g. "https://api.star.local")
    pub iss: String,
    /// audience (per OAuth2 standard, e.g. "star-api-rest")
    pub aud: String,
    /// expiration (Unix timestamp, per OAuth2 standard)
    pub exp: i64,
    /// issued at
    pub iat: i64,
    /// not before
    pub nbf: i64,
    /// JWT ID (unique per token, 用于黑名单 / 撤销)
    pub jti: Uuid,
    /// 租户 ID (per §13 multi-tenant, RLS 13 類必携)
    pub tenant_id: Uuid,
    /// 用户 ID (跟 sub 重复但显式, 方便 axum Extractor 解析)
    pub user_id: Uuid,
    /// 角色 (per 守门 #3 + ADR-0030)
    pub roles: Vec<String>,
    /// OAuth2 scope (e.g. "work-items:read work-items:write")
    pub scope: String,
    /// Server-verified device identity; absent for legacy and unbound sessions.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub device_id: Option<Uuid>,
    /// Monotonic device generation issued by the identity owner.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub device_generation: Option<i64>,
    /// Verified login email from the identity provider (e.g. Google login);
    /// absent for legacy tokens issued before provider-email was carried.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub email: Option<String>,
    /// Authentication provider whose account and active tenant membership were verified.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub auth_provider: Option<String>,
    /// Tenant membership pinned when an interactive Google session was issued.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tenant_membership_id: Option<Uuid>,
    /// Revocation generation pinned with the membership identifier.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tenant_membership_generation: Option<i64>,
    /// Informational platform operator snapshot; privileged handlers re-check the grant live.
    #[serde(default)]
    pub platform_operator: bool,
    /// Project memberships verified by the issuer (2026-11-19 SCM 真实化批次 B).
    /// Absent for legacy tokens; domain 层按空集拒绝越权, 不做兜底放大。
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub projects: Vec<Uuid>,
}

/// Device identity copied only from a successfully verified issuer token.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct DeviceTokenContext {
    pub device_id: Uuid,
    pub generation: i64,
}

/// JWT Config (RS256 keys 走 env var, 守门 #5 v2)
#[derive(Debug, Clone)]
pub struct JwtConfig {
    /// 私钥 (PEM format, 仅 issuer 持有, 守门 #5 v2 不入 log)
    pub private_key_pem: String,
    /// 公钥 (PEM format, 给 verifier 用)
    pub public_key_pem: String,
    /// issuer URL (e.g. "https://api.star.local")
    pub issuer: String,
    /// audience (e.g. "star-api-rest")
    pub audience: String,
    /// token 有效期 (默认 1 hour = 3600s)
    pub ttl_seconds: i64,
}

fn normalize_pem(raw: String) -> String {
    raw.replace("\\n", "\n").trim().to_string()
}

impl JwtConfig {
    /// 从 env var 构造 (守门 #5 v2: 不打印 key 内容)
    pub fn from_env() -> Result<Self, JwtError> {
        let private_key_pem =
            normalize_pem(std::env::var("JWT_PRIVATE_KEY_PEM").map_err(|_| {
                JwtError::Config("JWT_PRIVATE_KEY_PEM env var not set".to_string())
            })?);
        let public_key_pem = normalize_pem(
            std::env::var("JWT_PUBLIC_KEY_PEM")
                .map_err(|_| JwtError::Config("JWT_PUBLIC_KEY_PEM env var not set".to_string()))?,
        );
        let issuer =
            std::env::var("JWT_ISSUER").unwrap_or_else(|_| "https://api.star.local".to_string());
        let audience =
            std::env::var("JWT_AUDIENCE").unwrap_or_else(|_| "star-api-rest".to_string());
        Ok(Self {
            private_key_pem,
            public_key_pem,
            issuer,
            audience,
            ttl_seconds: 3600,
        })
    }
}

impl JwtConfig {
    /// 从服务端 verifier 环境变量构造，不要求 REST API 持有 JWT 私钥。
    pub fn verifier_from_env() -> Result<Self, JwtError> {
        let public_key_pem = normalize_pem(
            std::env::var("JWT_PUBLIC_KEY_PEM")
                .map_err(|_| JwtError::Config("JWT_PUBLIC_KEY_PEM env var not set".to_string()))?,
        );
        let issuer =
            std::env::var("JWT_ISSUER").unwrap_or_else(|_| "https://api.star.local".to_string());
        let audience =
            std::env::var("JWT_AUDIENCE").unwrap_or_else(|_| "star-api-rest".to_string());
        Ok(Self {
            private_key_pem: String::new(),
            public_key_pem,
            issuer,
            audience,
            ttl_seconds: 3600,
        })
    }
}
/// 颁发 JWT (用私钥签)
pub fn issue_token(
    config: &JwtConfig,
    sub: Uuid,
    tenant_id: Uuid,
    roles: Vec<String>,
    scope: String,
) -> Result<(String, Claims), JwtError> {
    issue_token_with_device_context(config, sub, tenant_id, roles, scope, None)
}

/// Issue a JWT optionally bound to a device generation from the identity owner.
pub fn issue_token_with_device_context(
    config: &JwtConfig,
    sub: Uuid,
    tenant_id: Uuid,
    roles: Vec<String>,
    scope: String,
    device_context: Option<DeviceTokenContext>,
) -> Result<(String, Claims), JwtError> {
    issue_token_with_project_memberships(
        config,
        sub,
        tenant_id,
        roles,
        scope,
        device_context,
        Vec::new(),
    )
}

/// Issue a JWT carrying issuer-verified project memberships (2026-11-19 SCM 真实化批次 B).
///
/// `projects` 是签发方核实过的项目成员资格; domain 层据此做 project-scoped
/// 权限裁决 (INV-SCM-04)。空集 = 无项目成员资格, 不做兜底放大。
pub fn issue_token_with_project_memberships(
    config: &JwtConfig,
    sub: Uuid,
    tenant_id: Uuid,
    roles: Vec<String>,
    scope: String,
    device_context: Option<DeviceTokenContext>,
    projects: Vec<Uuid>,
) -> Result<(String, Claims), JwtError> {
    let now = Utc::now();
    let exp = now + Duration::seconds(config.ttl_seconds);
    let claims = Claims {
        sub,
        iss: config.issuer.clone(),
        aud: config.audience.clone(),
        exp: exp.timestamp(),
        iat: now.timestamp(),
        nbf: now.timestamp(),
        jti: Uuid::new_v4(),
        tenant_id,
        user_id: sub,
        roles,
        scope,
        device_id: device_context.map(|context| context.device_id),
        device_generation: device_context.map(|context| context.generation),
        email: None,
        auth_provider: None,
        tenant_membership_id: None,
        tenant_membership_generation: None,
        platform_operator: false,
        projects,
    };
    let header = Header::new(jsonwebtoken::Algorithm::RS256);
    let encoding_key = EncodingKey::from_rsa_pem(config.private_key_pem.as_bytes())
        .map_err(|e| JwtError::Config(format!("private key parse: {}", e)))?;
    let token = encode(&header, &claims, &encoding_key)
        .map_err(|e| JwtError::Invalid(format!("encode: {}", e)))?;
    Ok((token, claims))
}

/// 验证 JWT (用公钥验签)
pub fn verify_token(config: &JwtConfig, token: &str) -> Result<Claims, JwtError> {
    let decoding_key = DecodingKey::from_rsa_pem(config.public_key_pem.as_bytes())
        .map_err(|e| JwtError::Config(format!("public key parse: {}", e)))?;
    let mut validation = Validation::new(jsonwebtoken::Algorithm::RS256);
    validation.set_issuer(&[config.issuer.clone()]);
    validation.set_audience(&[config.audience.clone()]);
    let token_data =
        decode::<Claims>(token, &decoding_key, &validation).map_err(|e| match e.kind() {
            jsonwebtoken::errors::ErrorKind::ExpiredSignature => JwtError::Expired,
            _ => JwtError::Invalid(format!("decode: {}", e)),
        })?;
    Ok(token_data.claims)
}

/// Issue a JWT carrying the provider-verified login email (e.g. Google login).
pub fn issue_provider_token(
    config: &JwtConfig,
    sub: Uuid,
    tenant_id: Uuid,
    roles: Vec<String>,
    scope: String,
    email: String,
) -> Result<(String, Claims), JwtError> {
    let (_, mut claims) =
        issue_token_with_device_context(config, sub, tenant_id, roles, scope, None)?;
    claims.email = Some(email);
    let token = sign_claims(config, &claims)?;
    Ok((token, claims))
}

/// Issue a Google session pinned to the selected active tenant membership.
pub fn issue_google_membership_token(
    config: &JwtConfig,
    user_id: Uuid,
    tenant_id: Uuid,
    membership_id: Uuid,
    membership_generation: i64,
    platform_operator: bool,
    roles: Vec<String>,
    scope: String,
    verified_email: String,
) -> Result<(String, Claims), JwtError> {
    let (_, mut claims) =
        issue_token_with_device_context(config, user_id, tenant_id, roles, scope, None)?;
    claims.email = Some(verified_email);
    claims.auth_provider = Some("google".to_string());
    claims.tenant_membership_id = Some(membership_id);
    claims.tenant_membership_generation = Some(membership_generation);
    claims.platform_operator = platform_operator;
    let token = sign_claims(config, &claims)?;
    Ok((token, claims))
}

fn sign_claims(config: &JwtConfig, claims: &Claims) -> Result<String, JwtError> {
    let header = Header::new(jsonwebtoken::Algorithm::RS256);
    let encoding_key = EncodingKey::from_rsa_pem(config.private_key_pem.as_bytes())
        .map_err(|e| JwtError::Config(format!("private key parse: {}", e)))?;
    encode(&header, claims, &encoding_key).map_err(|e| JwtError::Invalid(format!("encode: {}", e)))
}

/// Authenticated user (从 JWT claims 提取, 注入 axum request)
#[derive(Debug, Clone)]
pub struct AuthUser {
    pub user_id: Uuid,
    pub tenant_id: Uuid,
    pub roles: Vec<String>,
    pub scope: String,
    /// Provider-verified login email; absent for legacy tokens.
    pub email: Option<String>,
    /// Issuer-verified project memberships (2026-11-19 SCM 真实化批次 B).
    /// Empty for legacy tokens; domain 层按空集拒绝 project-scoped 越权。
    pub projects: Vec<Uuid>,
}

impl From<Claims> for AuthUser {
    fn from(c: Claims) -> Self {
        Self {
            user_id: c.user_id,
            tenant_id: c.tenant_id,
            roles: c.roles,
            scope: c.scope,
            email: c.email,
            projects: c.projects,
        }
    }
}

impl Claims {
    /// 转换为 AuthUser (给 axum Extractor 用)
    pub fn to_auth_user(&self) -> AuthUser {
        AuthUser {
            user_id: self.user_id,
            tenant_id: self.tenant_id,
            roles: self.roles.clone(),
            scope: self.scope.clone(),
            email: self.email.clone(),
            projects: self.projects.clone(),
        }
    }

    /// Return a well-formed device identity only when both signed claims exist.
    pub fn device_context(&self) -> Option<DeviceTokenContext> {
        match (self.device_id, self.device_generation) {
            (Some(device_id), Some(generation)) if !device_id.is_nil() && generation > 0 => {
                Some(DeviceTokenContext {
                    device_id,
                    generation,
                })
            }
            _ => None,
        }
    }

    /// 过期时间 (human-readable)
    pub fn expires_at(&self) -> DateTime<Utc> {
        DateTime::from_timestamp(self.exp, 0).unwrap_or_else(Utc::now)
    }
}
