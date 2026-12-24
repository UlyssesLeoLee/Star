// SPDX-License-Identifier: MIT OR Apache-2.0
/*
@cypher schema=1 source_sha256=15dc09c6216e6b5f6ebe0357f4ebbb3bdabdcb8115a3f2a7df17fe0549e7cfad
MERGE (self:File {path:"crates/star-pg-adapter/src/repository/google_tenant_auth.rs"})
MERGE (repository:Type {id:"crates/star-pg-adapter/src/repository/google_tenant_auth.rs::PgGoogleTenantAuthRepository",kind:"struct"})
MERGE (contract:Type {id:"crates/star-pg-adapter/src/repository/google_tenant_auth.rs::GoogleTenantAuthRepository",kind:"trait"})
MERGE (homeAnchor:Type {id:"crates/star-pg-adapter/src/repository/google_tenant_auth.rs::GoogleIdentityHomeTenantAnchor",kind:"struct"})
MERGE (homeAnchorRow:Type {id:"crates/star-pg-adapter/src/repository/google_tenant_auth.rs::HomeTenantAnchorRow",kind:"type_alias"})
MERGE (resolveHome:Symbol {id:"crates/star-pg-adapter/src/repository/google_tenant_auth.rs::GoogleTenantAuthRepository.resolve_home_tenant_anchor",kind:"method"})
MERGE (resolveHomePg:Symbol {id:"crates/star-pg-adapter/src/repository/google_tenant_auth.rs::PgGoogleTenantAuthRepository.resolve_home_tenant_anchor",kind:"method"})
MERGE (validateHome:Symbol {id:"crates/star-pg-adapter/src/repository/google_tenant_auth.rs::home_tenant_anchor_from_row",kind:"function"})
MERGE (homeAnchorTests:Symbol {id:"crates/star-pg-adapter/src/repository/google_tenant_auth.rs::home_tenant_anchor_tests",kind:"module"})
MERGE (testValidAnchor:Symbol {id:"crates/star-pg-adapter/src/repository/google_tenant_auth.rs::home_tenant_anchor_tests.returns_anchor_for_actor_owned_personal_catalog_row",kind:"test"})
MERGE (testMissingIdentity:Symbol {id:"crates/star-pg-adapter/src/repository/google_tenant_auth.rs::home_tenant_anchor_tests.returns_none_when_identity_row_is_absent",kind:"test"})
MERGE (testMissingCatalog:Symbol {id:"crates/star-pg-adapter/src/repository/google_tenant_auth.rs::home_tenant_anchor_tests.rejects_missing_catalog_row",kind:"test"})
MERGE (testWrongOwner:Symbol {id:"crates/star-pg-adapter/src/repository/google_tenant_auth.rs::home_tenant_anchor_tests.rejects_catalog_row_owned_by_another_actor",kind:"test"})
MERGE (testTeamCatalog:Symbol {id:"crates/star-pg-adapter/src/repository/google_tenant_auth.rs::home_tenant_anchor_tests.rejects_team_catalog_row_as_home_tenant",kind:"test"})
MERGE (testInvalidGeneration:Symbol {id:"crates/star-pg-adapter/src/repository/google_tenant_auth.rs::home_tenant_anchor_tests.rejects_non_positive_generation",kind:"test"})
MERGE (testNilActor:Symbol {id:"crates/star-pg-adapter/src/repository/google_tenant_auth.rs::home_tenant_anchor_tests.nil_actor_does_not_resolve_an_anchor",kind:"test"})
MERGE (setScope:Symbol {id:"crates/star-pg-adapter/src/repository/google_tenant_auth.rs::set_scope",kind:"function"})
MERGE (self)-[:DEFINES]->(repository)
MERGE (self)-[:DEFINES]->(contract)
MERGE (self)-[:DEFINES]->(homeAnchor)
MERGE (self)-[:DEFINES]->(homeAnchorRow)
MERGE (self)-[:DEFINES]->(resolveHome)
MERGE (self)-[:DEFINES]->(resolveHomePg)
MERGE (self)-[:DEFINES]->(validateHome)
MERGE (self)-[:DEFINES]->(homeAnchorTests)
MERGE (homeAnchorTests)-[:DEFINES]->(testValidAnchor)
MERGE (homeAnchorTests)-[:DEFINES]->(testMissingIdentity)
MERGE (homeAnchorTests)-[:DEFINES]->(testMissingCatalog)
MERGE (homeAnchorTests)-[:DEFINES]->(testWrongOwner)
MERGE (homeAnchorTests)-[:DEFINES]->(testTeamCatalog)
MERGE (homeAnchorTests)-[:DEFINES]->(testInvalidGeneration)
MERGE (homeAnchorTests)-[:DEFINES]->(testNilActor)
MERGE (self)-[:DEFINES]->(setScope)
MERGE (repository)-[:IMPLEMENTS]->(contract)
MERGE (resolveHomePg)-[:IMPLEMENTS]->(resolveHome)
MERGE (resolveHomePg)-[:CALLS]->(setScope)
MERGE (resolveHomePg)-[:CALLS]->(validateHome)
MERGE (resolveHomePg)-[:READS]->(:Table {id:"star_identity.identity_people"})
MERGE (resolveHomePg)-[:READS]->(:Table {id:"star_identity.tenant_catalog"})
MERGE (resolveHomePg)-[:USES_TYPE]->(homeAnchor)
MERGE (resolveHomePg)-[:USES_TYPE]->(homeAnchorRow)
MERGE (validateHome)-[:USES_TYPE]->(homeAnchor)
MERGE (validateHome)-[:USES_TYPE]->(homeAnchorRow)
MERGE (testValidAnchor)-[:TESTS]->(validateHome)
MERGE (testMissingIdentity)-[:TESTS]->(validateHome)
MERGE (testMissingCatalog)-[:TESTS]->(validateHome)
MERGE (testWrongOwner)-[:TESTS]->(validateHome)
MERGE (testTeamCatalog)-[:TESTS]->(validateHome)
MERGE (testInvalidGeneration)-[:TESTS]->(validateHome)
MERGE (testNilActor)-[:TESTS]->(validateHome)
@endcypher
*/
//! PostgreSQL owner for Google identities, personal/team tenants and invitations.

use async_trait::async_trait;
use chrono::{DateTime, Utc};
use sqlx::{PgPool, Postgres, Transaction};
use uuid::Uuid;

use crate::PgAdapterError;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
/// Stable user-global home-tenant mapping; this is not an authorization receipt.
pub struct GoogleIdentityHomeTenantAnchor {
    /// Version of the mapping shape returned by the identity owner.
    pub contract_version: u16,
    /// Star actor whose immutable home-tenant anchor was resolved.
    pub actor_id: Uuid,
    /// Immutable personal/home tenant recorded by the identity owner.
    pub home_tenant_id: Uuid,
    /// Positive immutable generation for this anchor mapping.
    pub generation: u64,
}

/// Identity-person mapping plus the catalog facts required for a personal home anchor.
type HomeTenantAnchorRow = (Uuid, i64, Option<String>, Option<Uuid>);

#[derive(Debug, Clone, sqlx::FromRow)]
/// Active tenant membership returned by the Google identity owner.
pub struct GoogleTenantMembership {
    /// Stable identity for this membership lifecycle.
    pub membership_id: Uuid,
    /// Tenant that owns the membership.
    pub tenant_id: Uuid,
    /// Whether this is a personal or team tenant.
    pub tenant_kind: String,
    /// Current tenant display name.
    pub tenant_name: String,
    /// Stable Star user identity.
    pub user_id: Uuid,
    /// Tenant-scoped role (`owner`, `admin`, or `member`).
    pub role: String,
    /// Monotonic generation used to invalidate sessions after membership changes.
    pub generation: i64,
    /// Latest verified email profile value.
    pub email: String,
    /// Latest available display name.
    pub display_name: Option<String>,
}

#[derive(Debug, Clone, sqlx::FromRow)]
/// Invitation metadata returned to authorized team managers.
pub struct GoogleTenantInvitation {
    /// Stable invitation identity.
    pub invitation_id: Uuid,
    /// Team tenant receiving the invitation.
    pub tenant_id: Uuid,
    /// Canonical email address the invitee must verify with Google.
    pub invited_email: String,
    /// Role granted if the invitation is accepted.
    pub role: String,
    /// Invitation expiry instant.
    pub expires_at: DateTime<Utc>,
}

/// Recipient-scoped invitation details shown before accepting a team invitation.
#[derive(Debug, Clone, sqlx::FromRow)]
pub struct GoogleTenantInvitationPreview {
    /// Email address that must match the signed-in Google identity.
    pub invited_email: String,
    /// Team display name associated with the invitation.
    pub tenant_name: String,
    /// Tenant-local role that will be granted.
    pub role: String,
    /// Invitation expiry instant.
    pub expires_at: DateTime<Utc>,
}

/// Updated memberships returned after an atomic team ownership transfer.
#[derive(Debug, Clone)]
pub struct OwnerTransferResult {
    /// Former owner's updated membership (demoted to `admin` with bumped generation).
    pub previous_owner: GoogleTenantMembership,
    /// New owner's updated membership (promoted to `owner` with bumped generation).
    pub new_owner: GoogleTenantMembership,
}

/// Current version metadata returned after updating a team tenant's lifecycle status.
#[derive(Debug, Clone)]
pub struct TenantStatusUpdate {
    /// Team tenant identifier.
    pub tenant_id: Uuid,
    /// Current display name of the team tenant.
    pub tenant_name: String,
    /// New lifecycle status (`active` or `suspended`).
    pub status: String,
    /// Resulting SCD2 version number.
    pub version: i64,
}

/// Current profile version returned after updating an account's display name.
#[derive(Debug, Clone)]
pub struct AccountProfileUpdate {
    /// Stable Star user identity.
    pub user_id: Uuid,
    /// Verified email preserved from the Google identity.
    pub email: String,
    /// Updated display name.
    pub display_name: Option<String>,
    /// Resulting SCD2 version number.
    pub version: i64,
}

/// Outcome of an account deactivation request.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum AccountDeactivationOutcome {
    /// Account memberships were revoked without deleting retained audit facts.
    Deactivated {
        /// Number of active memberships revoked across personal and team tenants.
        revoked_memberships: usize,
    },
    /// Rejected because the user is still the sole active owner of an active team tenant.
    BlockedLastTeamOwner,
}

#[async_trait]
/// Persistence contract for Google identities and tenant membership lifecycle.
pub trait GoogleTenantAuthRepository: Send + Sync {
    /// Resolve the actor's stable home-tenant mapping without granting Memory access.
    async fn resolve_home_tenant_anchor(
        &self,
        actor_id: Uuid,
    ) -> Result<Option<GoogleIdentityHomeTenantAnchor>, PgAdapterError>;

    /// Resolve a verified Google identity and atomically ensure its personal tenant membership.
    async fn resolve_google_login(
        &self,
        user_id: Uuid,
        personal_tenant_id: Uuid,
        issuer: &str,
        subject_hash: &[u8],
        email: &str,
        display_name: Option<&str>,
    ) -> Result<Option<GoogleTenantMembership>, PgAdapterError>;

    /// List all active memberships owned by a user.
    async fn list_memberships(
        &self,
        user_id: Uuid,
    ) -> Result<Vec<GoogleTenantMembership>, PgAdapterError>;

    /// List tenant members when the actor is authorized to manage a team tenant.
    async fn list_tenant_members(
        &self,
        actor_id: Uuid,
        tenant_id: Uuid,
    ) -> Result<Option<Vec<GoogleTenantMembership>>, PgAdapterError>;

    /// Return the exact active membership generation pinned by a session.
    async fn current_membership(
        &self,
        user_id: Uuid,
        tenant_id: Uuid,
        membership_id: Uuid,
        generation: i64,
    ) -> Result<Option<GoogleTenantMembership>, PgAdapterError>;

    /// Create a team tenant and its owner membership in one transaction.
    async fn create_team_tenant(
        &self,
        user_id: Uuid,
        tenant_id: Uuid,
        membership_id: Uuid,
        display_name: &str,
        max_team_tenants: i64,
    ) -> Result<Option<GoogleTenantMembership>, PgAdapterError>;

    /// Create a hashed, expiring invitation if the actor manages the team tenant.
    async fn create_invitation(
        &self,
        user_id: Uuid,
        tenant_id: Uuid,
        invitation_id: Uuid,
        email: &str,
        role: &str,
        token_hash: &[u8],
        expires_at: DateTime<Utc>,
    ) -> Result<Option<GoogleTenantInvitation>, PgAdapterError>;

    /// List unexpired pending invitations visible to an authorized manager.
    async fn list_invitations(
        &self,
        user_id: Uuid,
        tenant_id: Uuid,
        now: DateTime<Utc>,
    ) -> Result<Option<Vec<GoogleTenantInvitation>>, PgAdapterError>;

    /// Return pending invitation details only when the verified recipient email matches.
    async fn preview_invitation(
        &self,
        user_id: Uuid,
        verified_email: &str,
        token_hash: &[u8],
        now: DateTime<Utc>,
    ) -> Result<Option<GoogleTenantInvitationPreview>, PgAdapterError>;

    /// Revoke a pending invitation in the actor's team tenant.
    async fn revoke_invitation(
        &self,
        user_id: Uuid,
        tenant_id: Uuid,
        invitation_id: Uuid,
        now: DateTime<Utc>,
    ) -> Result<bool, PgAdapterError>;

    /// Accept an invitation for a freshly verified matching Google email.
    async fn accept_invitation(
        &self,
        user_id: Uuid,
        verified_email: &str,
        token_hash: &[u8],
        membership_id: Uuid,
        now: DateTime<Utc>,
    ) -> Result<Option<GoogleTenantMembership>, PgAdapterError>;

    /// Revoke a member while preserving the final active team owner.
    async fn revoke_membership(
        &self,
        actor_id: Uuid,
        tenant_id: Uuid,
        membership_id: Uuid,
        now: DateTime<Utc>,
    ) -> Result<bool, PgAdapterError>;

    /// Rename an active team tenant when actor is owner or admin.
    async fn rename_team_tenant(
        &self,
        actor_id: Uuid,
        tenant_id: Uuid,
        display_name: &str,
        now: DateTime<Utc>,
    ) -> Result<Option<GoogleTenantMembership>, PgAdapterError>;

    /// Update an active team member's role (`owner`, `admin`, or `member`), preserving last-owner invariants.
    async fn update_membership_role(
        &self,
        actor_id: Uuid,
        tenant_id: Uuid,
        membership_id: Uuid,
        new_role: &str,
        now: DateTime<Utc>,
    ) -> Result<Option<GoogleTenantMembership>, PgAdapterError>;

    /// Atomically transfer team ownership from the active owner to another active member.
    async fn transfer_team_ownership(
        &self,
        actor_id: Uuid,
        tenant_id: Uuid,
        target_membership_id: Uuid,
        now: DateTime<Utc>,
    ) -> Result<Option<OwnerTransferResult>, PgAdapterError>;

    /// Transition a team tenant's SCD2 lifecycle status (`active` or `suspended`).
    async fn update_team_tenant_status(
        &self,
        actor_id: Uuid,
        tenant_id: Uuid,
        status: &str,
        now: DateTime<Utc>,
    ) -> Result<Option<TenantStatusUpdate>, PgAdapterError>;

    /// Append a new SCD2 user profile version updating the actor's display name.
    async fn update_account_profile(
        &self,
        user_id: Uuid,
        display_name: &str,
        now: DateTime<Utc>,
    ) -> Result<Option<AccountProfileUpdate>, PgAdapterError>;

    /// Revoke all active memberships for an actor unless they are the sole owner of an active team.
    async fn deactivate_account(
        &self,
        user_id: Uuid,
        now: DateTime<Utc>,
    ) -> Result<AccountDeactivationOutcome, PgAdapterError>;

    /// Read the live platform operator grant for a user.
    async fn is_platform_operator(&self, user_id: Uuid) -> Result<bool, PgAdapterError>;
}

/// PostgreSQL-backed Google identity and tenant lifecycle owner.
pub struct PgGoogleTenantAuthRepository {
    pool: PgPool,
}

impl PgGoogleTenantAuthRepository {
    /// Construct the repository over the application's PostgreSQL pool.
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }
}

#[async_trait]
impl GoogleTenantAuthRepository for PgGoogleTenantAuthRepository {
    async fn resolve_home_tenant_anchor(
        &self,
        actor_id: Uuid,
    ) -> Result<Option<GoogleIdentityHomeTenantAnchor>, PgAdapterError> {
        if actor_id.is_nil() {
            return home_tenant_anchor_from_row(actor_id, None);
        }

        let mut tx = self
            .pool
            .begin()
            .await
            .map_err(query_error("begin home-tenant anchor lookup"))?;
        set_scope(&mut tx, actor_id, None, None, false).await?;
        let row: Option<HomeTenantAnchorRow> = sqlx::query_as(
            "SELECT person.home_tenant_id,person.home_tenant_generation, \
                    catalog.tenant_kind,catalog.owner_user_id \
             FROM star_identity.identity_people person \
             LEFT JOIN star_identity.tenant_catalog catalog \
               ON catalog.tenant_id=person.home_tenant_id \
             WHERE person.user_id=$1",
        )
        .bind(actor_id)
        .fetch_optional(&mut *tx)
        .await
        .map_err(query_error("read identity home-tenant anchor"))?;
        let anchor = home_tenant_anchor_from_row(actor_id, row)?;
        tx.commit()
            .await
            .map_err(query_error("commit home-tenant anchor lookup"))?;
        Ok(anchor)
    }

    async fn resolve_google_login(
        &self,
        user_id: Uuid,
        personal_tenant_id: Uuid,
        issuer: &str,
        subject_hash: &[u8],
        email: &str,
        display_name: Option<&str>,
    ) -> Result<Option<GoogleTenantMembership>, PgAdapterError> {
        let mut tx = self
            .pool
            .begin()
            .await
            .map_err(query_error("begin Google login"))?;
        set_scope(&mut tx, user_id, Some(personal_tenant_id), None, false).await?;
        let lock_key = format!("google:{issuer}:{}", hex::encode(subject_hash));
        sqlx::query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))")
            .bind(lock_key)
            .execute(&mut *tx)
            .await
            .map_err(query_error("lock Google identity"))?;

        sqlx::query(
            "INSERT INTO star_identity.identity_people(user_id, home_tenant_id, created_by) \
             VALUES ($1,$2,$1) ON CONFLICT (user_id) DO NOTHING",
        )
        .bind(user_id)
        .bind(personal_tenant_id)
        .execute(&mut *tx)
        .await
        .map_err(query_error("create Google identity"))?;
        let home_tenant: Option<Uuid> = sqlx::query_scalar(
            "SELECT home_tenant_id FROM star_identity.identity_people WHERE user_id=$1",
        )
        .bind(user_id)
        .fetch_optional(&mut *tx)
        .await
        .map_err(query_error("read Google identity"))?;
        if home_tenant != Some(personal_tenant_id) {
            return Err(PgAdapterError::Query(
                "Google identity binding conflict".to_string(),
            ));
        }

        sqlx::query(
            "INSERT INTO star_identity.external_identities(provider, issuer, subject_hash, user_id) \
             VALUES ('google',$1,$2,$3) ON CONFLICT (provider,issuer,subject_hash) DO NOTHING",
        )
        .bind(issuer)
        .bind(subject_hash)
        .bind(user_id)
        .execute(&mut *tx)
        .await
        .map_err(query_error("bind Google subject"))?;
        let bound_user: Option<Uuid> = sqlx::query_scalar(
            "SELECT user_id FROM star_identity.external_identities \
             WHERE provider='google' AND issuer=$1 AND subject_hash=$2",
        )
        .bind(issuer)
        .bind(subject_hash)
        .fetch_optional(&mut *tx)
        .await
        .map_err(query_error("verify Google subject binding"))?;
        if bound_user != Some(user_id) {
            return Err(PgAdapterError::Query(
                "Google subject is bound to another identity".to_string(),
            ));
        }

        let current_user: Option<(i64, String, Option<String>)> = sqlx::query_as(
            "SELECT version,email,display_name FROM star_identity.identity_user_versions \
             WHERE user_id=$1 AND is_current FOR UPDATE",
        )
        .bind(user_id)
        .fetch_optional(&mut *tx)
        .await
        .map_err(query_error("read Google profile version"))?;
        match current_user {
            None => {
                sqlx::query(
                    "INSERT INTO star_identity.identity_user_versions \
                     (user_id,version,email,display_name,is_current,valid_from,updated_by) \
                     VALUES ($1,1,$2,$3,TRUE,NOW(),$1)",
                )
                .bind(user_id)
                .bind(email)
                .bind(display_name)
                .execute(&mut *tx)
                .await
                .map_err(query_error("create Google profile"))?;
            }
            Some((version, old_email, old_name))
                if old_email != email || old_name.as_deref() != display_name =>
            {
                sqlx::query(
                    "UPDATE star_identity.identity_user_versions SET is_current=FALSE,valid_to=NOW(),updated_by=$3 \
                     WHERE user_id=$1 AND version=$2 AND is_current",
                )
                .bind(user_id)
                .bind(version)
                .bind(user_id)
                .execute(&mut *tx)
                .await
                .map_err(query_error("close Google profile version"))?;
                sqlx::query(
                    "INSERT INTO star_identity.identity_user_versions \
                     (user_id,version,email,display_name,is_current,valid_from,updated_by) \
                     VALUES ($1,$2,$3,$4,TRUE,NOW(),$1)",
                )
                .bind(user_id)
                .bind(version + 1)
                .bind(email)
                .bind(display_name)
                .execute(&mut *tx)
                .await
                .map_err(query_error("advance Google profile version"))?;
            }
            Some(_) => {}
        }

        sqlx::query(
            "INSERT INTO star_identity.tenant_catalog(tenant_id,tenant_kind,owner_user_id,created_by) \
             VALUES ($1,'personal',$2,$2) ON CONFLICT (tenant_id) DO NOTHING",
        )
        .bind(personal_tenant_id)
        .bind(user_id)
        .execute(&mut *tx)
        .await
        .map_err(query_error("create personal tenant"))?;
        let personal_owner: Option<(String, Uuid)> = sqlx::query_as(
            "SELECT tenant_kind,owner_user_id FROM star_identity.tenant_catalog WHERE tenant_id=$1",
        )
        .bind(personal_tenant_id)
        .fetch_optional(&mut *tx)
        .await
        .map_err(query_error("verify personal tenant"))?;
        if personal_owner != Some(("personal".to_string(), user_id)) {
            return Err(PgAdapterError::Query(
                "personal tenant binding conflict".to_string(),
            ));
        }
        sqlx::query(
            "INSERT INTO star_identity.tenant_versions \
             (tenant_id,version,display_name,status,is_current,valid_from,updated_by) \
             VALUES ($1,1,'Personal','active',TRUE,NOW(),$2) ON CONFLICT DO NOTHING",
        )
        .bind(personal_tenant_id)
        .bind(user_id)
        .execute(&mut *tx)
        .await
        .map_err(query_error("create personal tenant profile"))?;
        sqlx::query(
            "INSERT INTO star_identity.tenant_memberships \
             (membership_id,tenant_id,user_id,role,status,generation,created_by,updated_by) \
             VALUES ($1,$2,$3,'owner','active',1,$3,$3) \
             ON CONFLICT (tenant_id,user_id) WHERE status='active' DO NOTHING",
        )
        .bind(Uuid::new_v4())
        .bind(personal_tenant_id)
        .bind(user_id)
        .execute(&mut *tx)
        .await
        .map_err(query_error("create personal owner membership"))?;

        let membership = find_membership(&mut tx, user_id, personal_tenant_id, None).await?;
        tx.commit()
            .await
            .map_err(query_error("commit Google login"))?;
        Ok(membership)
    }

    async fn list_memberships(
        &self,
        user_id: Uuid,
    ) -> Result<Vec<GoogleTenantMembership>, PgAdapterError> {
        let mut tx = self
            .pool
            .begin()
            .await
            .map_err(query_error("begin membership list"))?;
        set_scope(&mut tx, user_id, None, None, false).await?;
        let rows = sqlx::query_as::<_, GoogleTenantMembership>(
            "SELECT m.membership_id,m.tenant_id,c.tenant_kind,v.display_name AS tenant_name, \
                    m.user_id,m.role,m.generation,u.email,u.display_name \
             FROM star_identity.tenant_memberships m \
             JOIN star_identity.tenant_catalog c ON c.tenant_id=m.tenant_id \
             JOIN star_identity.tenant_versions v ON v.tenant_id=m.tenant_id AND v.is_current \
             JOIN star_identity.identity_user_versions u ON u.user_id=m.user_id AND u.is_current \
             WHERE m.user_id=$1 AND m.status='active' AND v.status='active' \
             ORDER BY (c.tenant_kind='personal') DESC, lower(v.display_name),m.tenant_id",
        )
        .bind(user_id)
        .fetch_all(&mut *tx)
        .await
        .map_err(query_error("list active memberships"))?;
        tx.commit()
            .await
            .map_err(query_error("commit membership list"))?;
        Ok(rows)
    }

    async fn list_tenant_members(
        &self,
        actor_id: Uuid,
        tenant_id: Uuid,
    ) -> Result<Option<Vec<GoogleTenantMembership>>, PgAdapterError> {
        let mut tx = self
            .pool
            .begin()
            .await
            .map_err(query_error("begin tenant member list"))?;
        set_scope(&mut tx, actor_id, Some(tenant_id), None, false).await?;
        if !can_manage_tenant(&mut tx, actor_id, tenant_id).await? {
            tx.rollback()
                .await
                .map_err(query_error("rollback unauthorized tenant member list"))?;
            return Ok(None);
        }
        let rows = sqlx::query_as::<_, GoogleTenantMembership>(
            "SELECT m.membership_id,m.tenant_id,c.tenant_kind,v.display_name AS tenant_name, \
                    m.user_id,m.role,m.generation,u.email,u.display_name \
             FROM star_identity.tenant_memberships m \
             JOIN star_identity.tenant_catalog c ON c.tenant_id=m.tenant_id \
             JOIN star_identity.tenant_versions v ON v.tenant_id=m.tenant_id AND v.is_current \
             JOIN star_identity.identity_user_versions u ON u.user_id=m.user_id AND u.is_current \
             WHERE m.tenant_id=$1 AND m.status='active' AND v.status='active' \
             ORDER BY CASE m.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END,lower(u.email)",
        )
        .bind(tenant_id)
        .fetch_all(&mut *tx)
        .await
        .map_err(query_error("list active tenant members"))?;
        tx.commit()
            .await
            .map_err(query_error("commit tenant member list"))?;
        Ok(Some(rows))
    }

    async fn current_membership(
        &self,
        user_id: Uuid,
        tenant_id: Uuid,
        membership_id: Uuid,
        generation: i64,
    ) -> Result<Option<GoogleTenantMembership>, PgAdapterError> {
        let mut tx = self
            .pool
            .begin()
            .await
            .map_err(query_error("begin membership currentness"))?;
        set_scope(&mut tx, user_id, Some(tenant_id), None, false).await?;
        let membership = find_membership(
            &mut tx,
            user_id,
            tenant_id,
            Some((membership_id, generation)),
        )
        .await?;
        tx.commit()
            .await
            .map_err(query_error("commit membership currentness"))?;
        Ok(membership)
    }

    async fn create_team_tenant(
        &self,
        user_id: Uuid,
        tenant_id: Uuid,
        membership_id: Uuid,
        display_name: &str,
        max_team_tenants: i64,
    ) -> Result<Option<GoogleTenantMembership>, PgAdapterError> {
        let mut tx = self
            .pool
            .begin()
            .await
            .map_err(query_error("begin team tenant creation"))?;
        set_scope(&mut tx, user_id, Some(tenant_id), None, false).await?;
        sqlx::query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))")
            .bind(format!("team-tenant-limit:{user_id}"))
            .execute(&mut *tx)
            .await
            .map_err(query_error("serialize team tenant quota"))?;
        let retry_exists: bool = sqlx::query_scalar(
            "SELECT EXISTS(SELECT 1 FROM star_identity.tenant_catalog \
             WHERE tenant_id=$1 AND owner_user_id=$2 AND tenant_kind='team')",
        )
        .bind(tenant_id)
        .bind(user_id)
        .fetch_one(&mut *tx)
        .await
        .map_err(query_error("check team tenant idempotent retry"))?;
        if !retry_exists {
            let existing_count: i64 = sqlx::query_scalar(
                "SELECT COUNT(*) FROM star_identity.tenant_catalog \
                 WHERE owner_user_id=$1 AND tenant_kind='team'",
            )
            .bind(user_id)
            .fetch_one(&mut *tx)
            .await
            .map_err(query_error("count team tenant creation quota"))?;
            if existing_count >= max_team_tenants {
                tx.rollback()
                    .await
                    .map_err(query_error("rollback team tenant quota"))?;
                return Ok(None);
            }
        }
        sqlx::query(
            "INSERT INTO star_identity.tenant_catalog(tenant_id,tenant_kind,owner_user_id,created_by) \
             VALUES ($1,'team',$2,$2) ON CONFLICT (tenant_id) DO NOTHING",
        )
        .bind(tenant_id)
        .bind(user_id)
        .execute(&mut *tx)
        .await
        .map_err(query_error("create team tenant"))?;
        let tenant_owner: Option<(String, Uuid)> = sqlx::query_as(
            "SELECT tenant_kind,owner_user_id FROM star_identity.tenant_catalog WHERE tenant_id=$1",
        )
        .bind(tenant_id)
        .fetch_optional(&mut *tx)
        .await
        .map_err(query_error("verify idempotent team tenant"))?;
        if tenant_owner != Some(("team".to_string(), user_id)) {
            return Err(PgAdapterError::Query(
                "team tenant idempotency binding conflict".to_string(),
            ));
        }
        sqlx::query(
            "INSERT INTO star_identity.tenant_versions \
             (tenant_id,version,display_name,status,is_current,valid_from,updated_by) \
             VALUES ($1,1,$2,'active',TRUE,NOW(),$3) ON CONFLICT (tenant_id,version) DO NOTHING",
        )
        .bind(tenant_id)
        .bind(display_name)
        .bind(user_id)
        .execute(&mut *tx)
        .await
        .map_err(query_error("create team tenant profile"))?;
        let tenant_name: Option<String> = sqlx::query_scalar(
            "SELECT display_name FROM star_identity.tenant_versions \
             WHERE tenant_id=$1 AND is_current AND status='active'",
        )
        .bind(tenant_id)
        .fetch_optional(&mut *tx)
        .await
        .map_err(query_error("verify idempotent team tenant profile"))?;
        if tenant_name.as_deref() != Some(display_name) {
            return Err(PgAdapterError::Query(
                "team tenant idempotency payload conflict".to_string(),
            ));
        }
        sqlx::query(
            "INSERT INTO star_identity.tenant_memberships \
             (membership_id,tenant_id,user_id,role,status,generation,created_by,updated_by) \
             VALUES ($1,$2,$3,'owner','active',1,$3,$3) \
             ON CONFLICT (tenant_id,user_id) WHERE status='active' DO NOTHING",
        )
        .bind(membership_id)
        .bind(tenant_id)
        .bind(user_id)
        .execute(&mut *tx)
        .await
        .map_err(query_error("create team owner membership"))?;
        let membership = find_membership(&mut tx, user_id, tenant_id, None).await?;
        if membership
            .as_ref()
            .is_none_or(|value| value.role != "owner")
        {
            return Err(PgAdapterError::Query(
                "team tenant owner membership is unavailable".to_string(),
            ));
        }
        tx.commit()
            .await
            .map_err(query_error("commit team tenant creation"))?;
        Ok(membership)
    }

    async fn create_invitation(
        &self,
        user_id: Uuid,
        tenant_id: Uuid,
        invitation_id: Uuid,
        email: &str,
        role: &str,
        token_hash: &[u8],
        expires_at: DateTime<Utc>,
    ) -> Result<Option<GoogleTenantInvitation>, PgAdapterError> {
        let mut tx = self
            .pool
            .begin()
            .await
            .map_err(query_error("begin invitation creation"))?;
        set_scope(&mut tx, user_id, Some(tenant_id), None, false).await?;
        if !lock_team_tenant(&mut tx, tenant_id).await? {
            tx.rollback()
                .await
                .map_err(query_error("rollback missing invitation tenant"))?;
            return Ok(None);
        }
        if !can_manage_tenant(&mut tx, user_id, tenant_id).await? {
            tx.rollback()
                .await
                .map_err(query_error("rollback unauthorized invitation"))?;
            return Ok(None);
        }
        set_scope(&mut tx, user_id, Some(tenant_id), None, true).await?;
        sqlx::query(
            "UPDATE star_identity.tenant_invitations SET status='expired' \
             WHERE tenant_id=$1 AND status='pending' AND expires_at<=NOW()",
        )
        .bind(tenant_id)
        .execute(&mut *tx)
        .await
        .map_err(query_error("expire stale tenant invitations"))?;
        let invitation = sqlx::query_as::<_, GoogleTenantInvitation>(
            "INSERT INTO star_identity.tenant_invitations \
             (invitation_id,tenant_id,invited_email,role,token_hash,status,expires_at,created_by) \
             VALUES ($1,$2,$3,$4,$5,'pending',$6,$7) \
             RETURNING invitation_id,tenant_id,invited_email,role,expires_at",
        )
        .bind(invitation_id)
        .bind(tenant_id)
        .bind(email)
        .bind(role)
        .bind(token_hash)
        .bind(expires_at)
        .bind(user_id)
        .fetch_optional(&mut *tx)
        .await
        .map_err(query_error("persist tenant invitation"))?;
        tx.commit()
            .await
            .map_err(query_error("commit invitation creation"))?;
        Ok(invitation)
    }

    async fn list_invitations(
        &self,
        user_id: Uuid,
        tenant_id: Uuid,
        now: DateTime<Utc>,
    ) -> Result<Option<Vec<GoogleTenantInvitation>>, PgAdapterError> {
        let mut tx = self
            .pool
            .begin()
            .await
            .map_err(query_error("begin invitation list"))?;
        set_scope(&mut tx, user_id, Some(tenant_id), None, false).await?;
        if !can_manage_tenant(&mut tx, user_id, tenant_id).await? {
            tx.rollback()
                .await
                .map_err(query_error("rollback unauthorized invitation list"))?;
            return Ok(None);
        }
        let rows = sqlx::query_as::<_, GoogleTenantInvitation>(
            "SELECT invitation_id,tenant_id,invited_email,role,expires_at \
             FROM star_identity.tenant_invitations \
             WHERE tenant_id=$1 AND status='pending' AND expires_at>$2 ORDER BY created_at DESC",
        )
        .bind(tenant_id)
        .bind(now)
        .fetch_all(&mut *tx)
        .await
        .map_err(query_error("list pending invitations"))?;
        tx.commit()
            .await
            .map_err(query_error("commit invitation list"))?;
        Ok(Some(rows))
    }

    async fn preview_invitation(
        &self,
        user_id: Uuid,
        verified_email: &str,
        token_hash: &[u8],
        now: DateTime<Utc>,
    ) -> Result<Option<GoogleTenantInvitationPreview>, PgAdapterError> {
        let mut tx = self
            .pool
            .begin()
            .await
            .map_err(query_error("begin invitation preview"))?;
        set_scope(&mut tx, user_id, None, Some(token_hash), false).await?;
        let tenant_id: Option<Uuid> = sqlx::query_scalar(
            "SELECT tenant_id FROM star_identity.tenant_invitations \
             WHERE token_hash=$1 AND status='pending' AND expires_at>$2",
        )
        .bind(token_hash)
        .bind(now)
        .fetch_optional(&mut *tx)
        .await
        .map_err(query_error("locate invitation for preview"))?;
        let Some(tenant_id) = tenant_id else {
            tx.rollback()
                .await
                .map_err(query_error("rollback unavailable invitation preview"))?;
            return Ok(None);
        };
        set_scope(&mut tx, user_id, Some(tenant_id), Some(token_hash), false).await?;
        let preview = sqlx::query_as::<_, GoogleTenantInvitationPreview>(
            "SELECT i.invited_email,v.display_name AS tenant_name,i.role,i.expires_at \
             FROM star_identity.tenant_invitations i \
             JOIN star_identity.tenant_versions v ON v.tenant_id=i.tenant_id AND v.is_current \
             WHERE i.token_hash=$1 AND i.tenant_id=$2 AND i.status='pending' \
               AND i.expires_at>$3 AND v.status='active' AND lower(i.invited_email)=lower($4)",
        )
        .bind(token_hash)
        .bind(tenant_id)
        .bind(now)
        .bind(verified_email)
        .fetch_optional(&mut *tx)
        .await
        .map_err(query_error("read recipient-scoped invitation preview"))?;
        tx.commit()
            .await
            .map_err(query_error("commit invitation preview"))?;
        Ok(preview)
    }

    async fn revoke_invitation(
        &self,
        user_id: Uuid,
        tenant_id: Uuid,
        invitation_id: Uuid,
        now: DateTime<Utc>,
    ) -> Result<bool, PgAdapterError> {
        let mut tx = self
            .pool
            .begin()
            .await
            .map_err(query_error("begin invitation revoke"))?;
        set_scope(&mut tx, user_id, Some(tenant_id), None, false).await?;
        if !lock_team_tenant(&mut tx, tenant_id).await? {
            tx.rollback()
                .await
                .map_err(query_error("rollback missing invitation tenant revoke"))?;
            return Ok(false);
        }
        if !can_manage_tenant(&mut tx, user_id, tenant_id).await? {
            tx.rollback()
                .await
                .map_err(query_error("rollback unauthorized invitation revoke"))?;
            return Ok(false);
        }
        set_scope(&mut tx, user_id, Some(tenant_id), None, true).await?;
        let result = sqlx::query(
            "UPDATE star_identity.tenant_invitations SET status='revoked',revoked_at=$3 \
             WHERE tenant_id=$1 AND invitation_id=$2 AND status='pending' AND expires_at>$3",
        )
        .bind(tenant_id)
        .bind(invitation_id)
        .bind(now)
        .execute(&mut *tx)
        .await
        .map_err(query_error("revoke tenant invitation"))?;
        tx.commit()
            .await
            .map_err(query_error("commit invitation revoke"))?;
        Ok(result.rows_affected() == 1)
    }

    async fn accept_invitation(
        &self,
        user_id: Uuid,
        verified_email: &str,
        token_hash: &[u8],
        membership_id: Uuid,
        now: DateTime<Utc>,
    ) -> Result<Option<GoogleTenantMembership>, PgAdapterError> {
        let mut tx = self
            .pool
            .begin()
            .await
            .map_err(query_error("begin invitation acceptance"))?;
        set_scope(&mut tx, user_id, None, Some(token_hash), false).await?;
        let invitation: Option<(Uuid, String, String, String, Option<Uuid>, Option<Uuid>)> = sqlx::query_as(
            "SELECT tenant_id,invited_email,role,status,accepted_by_user_id,accepted_membership_id \
             FROM star_identity.tenant_invitations \
             WHERE token_hash=$1 AND ((status='pending' AND expires_at>$2) OR status='accepted') \
             FOR UPDATE",
        )
        .bind(token_hash)
        .bind(now)
        .fetch_optional(&mut *tx)
        .await
        .map_err(query_error("find pending invitation"))?;
        let Some((
            tenant_id,
            invited_email,
            role,
            status,
            accepted_by_user_id,
            accepted_membership_id,
        )) = invitation
        else {
            tx.rollback()
                .await
                .map_err(query_error("rollback missing invitation"))?;
            return Ok(None);
        };
        if !invited_email.eq_ignore_ascii_case(verified_email) {
            tx.rollback()
                .await
                .map_err(query_error("rollback invitation email mismatch"))?;
            return Ok(None);
        }
        set_scope(&mut tx, user_id, Some(tenant_id), Some(token_hash), false).await?;
        if status == "accepted" {
            if accepted_by_user_id != Some(user_id) || accepted_membership_id.is_none() {
                tx.rollback().await.map_err(query_error(
                    "rollback accepted invitation replay identity mismatch",
                ))?;
                return Ok(None);
            }
            let membership = find_membership(&mut tx, user_id, tenant_id, None).await?;
            if membership.as_ref().map(|value| value.membership_id) != accepted_membership_id {
                tx.rollback()
                    .await
                    .map_err(query_error("rollback changed invitation membership"))?;
                return Ok(None);
            }
            tx.commit()
                .await
                .map_err(query_error("commit idempotent invitation acceptance"))?;
            return Ok(membership);
        }
        let revoked_membership: Option<(Uuid, i64)> = sqlx::query_as(
            "SELECT membership_id,generation FROM star_identity.tenant_memberships \
             WHERE tenant_id=$1 AND user_id=$2 AND status='revoked' \
             ORDER BY generation DESC LIMIT 1 FOR UPDATE",
        )
        .bind(tenant_id)
        .bind(user_id)
        .fetch_optional(&mut *tx)
        .await
        .map_err(query_error("find revoked tenant membership"))?;
        let accepted_membership_id = if let Some((previous_id, generation)) = revoked_membership {
            let next_generation = generation.checked_add(1).ok_or_else(|| {
                PgAdapterError::Query("membership generation exhausted".to_string())
            })?;
            let restored = sqlx::query(
                "UPDATE star_identity.tenant_memberships \
                 SET role=$3,status='active',generation=$4,revoked_at=NULL,updated_at=$5,updated_by=$6 \
                 WHERE membership_id=$1 AND tenant_id=$2 AND status='revoked'",
            )
            .bind(previous_id)
            .bind(tenant_id)
            .bind(&role)
            .bind(next_generation)
            .bind(now)
            .bind(user_id)
            .execute(&mut *tx)
            .await
            .map_err(query_error("restore invited tenant membership"))?;
            if restored.rows_affected() != 1 {
                tx.rollback()
                    .await
                    .map_err(query_error("rollback lost membership restore"))?;
                return Ok(None);
            }
            previous_id
        } else {
            let joined = sqlx::query(
                "INSERT INTO star_identity.tenant_memberships \
                 (membership_id,tenant_id,user_id,role,status,generation,created_by,updated_by) \
                 VALUES ($1,$2,$3,$4,'active',1,$3,$3) \
                 ON CONFLICT (tenant_id,user_id) WHERE status='active' DO NOTHING",
            )
            .bind(membership_id)
            .bind(tenant_id)
            .bind(user_id)
            .bind(&role)
            .execute(&mut *tx)
            .await
            .map_err(query_error("join invited tenant"))?;
            if joined.rows_affected() != 1 {
                tx.rollback()
                    .await
                    .map_err(query_error("rollback duplicate tenant membership"))?;
                return Ok(None);
            }
            membership_id
        };
        let consumed = sqlx::query(
            "UPDATE star_identity.tenant_invitations \
             SET status='accepted',consumed_at=$3,accepted_by_user_id=$4,accepted_membership_id=$5 \
             WHERE token_hash=$1 AND tenant_id=$2 AND status='pending' AND expires_at>$3",
        )
        .bind(token_hash)
        .bind(tenant_id)
        .bind(now)
        .bind(user_id)
        .bind(accepted_membership_id)
        .execute(&mut *tx)
        .await
        .map_err(query_error("consume tenant invitation"))?;
        if consumed.rows_affected() != 1 {
            tx.rollback()
                .await
                .map_err(query_error("rollback lost invitation race"))?;
            return Ok(None);
        }
        let membership = find_membership(&mut tx, user_id, tenant_id, None).await?;
        if membership.as_ref().map(|value| value.membership_id) != Some(accepted_membership_id) {
            tx.rollback()
                .await
                .map_err(query_error("rollback unexpected accepted membership"))?;
            return Ok(None);
        }
        tx.commit()
            .await
            .map_err(query_error("commit invitation acceptance"))?;
        Ok(membership)
    }

    async fn revoke_membership(
        &self,
        actor_id: Uuid,
        tenant_id: Uuid,
        membership_id: Uuid,
        now: DateTime<Utc>,
    ) -> Result<bool, PgAdapterError> {
        let mut tx = self
            .pool
            .begin()
            .await
            .map_err(query_error("begin membership revoke"))?;
        set_scope(&mut tx, actor_id, Some(tenant_id), None, false).await?;
        if !lock_team_tenant(&mut tx, tenant_id).await? {
            tx.rollback()
                .await
                .map_err(query_error("rollback missing membership tenant"))?;
            return Ok(false);
        }
        if !can_manage_tenant(&mut tx, actor_id, tenant_id).await? {
            tx.rollback()
                .await
                .map_err(query_error("rollback unauthorized membership revoke"))?;
            return Ok(false);
        }
        let target: Option<(Uuid, String)> = sqlx::query_as(
            "SELECT user_id,role FROM star_identity.tenant_memberships \
             WHERE tenant_id=$1 AND membership_id=$2 AND status='active' FOR UPDATE",
        )
        .bind(tenant_id)
        .bind(membership_id)
        .fetch_optional(&mut *tx)
        .await
        .map_err(query_error("read membership for revoke"))?;
        let Some((target_user, target_role)) = target else {
            tx.rollback()
                .await
                .map_err(query_error("rollback missing membership"))?;
            return Ok(false);
        };
        if target_role == "owner" {
            let actor_is_owner: bool = sqlx::query_scalar(
                "SELECT EXISTS(SELECT 1 FROM star_identity.tenant_memberships \
                 WHERE tenant_id=$1 AND user_id=$2 AND status='active' AND role='owner')",
            )
            .bind(tenant_id)
            .bind(actor_id)
            .fetch_one(&mut *tx)
            .await
            .map_err(query_error("verify tenant owner authority"))?;
            let owners: i64 = sqlx::query_scalar(
                "SELECT COUNT(*) FROM star_identity.tenant_memberships \
                 WHERE tenant_id=$1 AND status='active' AND role='owner'",
            )
            .bind(tenant_id)
            .fetch_one(&mut *tx)
            .await
            .map_err(query_error("count active tenant owners"))?;
            if !actor_is_owner || owners <= 1 || target_user == actor_id {
                tx.rollback()
                    .await
                    .map_err(query_error("rollback last owner revoke"))?;
                return Ok(false);
            }
        }
        set_scope(&mut tx, actor_id, Some(tenant_id), None, true).await?;
        let result = sqlx::query(
            "UPDATE star_identity.tenant_memberships \
             SET status='revoked',generation=generation+1,revoked_at=$3,updated_at=$3,updated_by=$4 \
             WHERE tenant_id=$1 AND membership_id=$2 AND status='active'",
        )
        .bind(tenant_id)
        .bind(membership_id)
        .bind(now)
        .bind(actor_id)
        .execute(&mut *tx)
        .await
        .map_err(query_error("revoke tenant membership"))?;
        tx.commit()
            .await
            .map_err(query_error("commit membership revoke"))?;
        Ok(result.rows_affected() == 1)
    }

    async fn rename_team_tenant(
        &self,
        actor_id: Uuid,
        tenant_id: Uuid,
        display_name: &str,
        now: DateTime<Utc>,
    ) -> Result<Option<GoogleTenantMembership>, PgAdapterError> {
        let mut tx = self
            .pool
            .begin()
            .await
            .map_err(query_error("begin team tenant rename"))?;
        set_scope(&mut tx, actor_id, Some(tenant_id), None, false).await?;
        if !lock_team_tenant(&mut tx, tenant_id).await? {
            tx.rollback()
                .await
                .map_err(query_error("rollback missing rename tenant"))?;
            return Ok(None);
        }
        if !can_manage_tenant(&mut tx, actor_id, tenant_id).await? {
            tx.rollback()
                .await
                .map_err(query_error("rollback unauthorized tenant rename"))?;
            return Ok(None);
        }
        set_scope(&mut tx, actor_id, Some(tenant_id), None, true).await?;
        let current_ver: Option<i64> = sqlx::query_scalar(
            "SELECT version FROM star_identity.tenant_versions \
             WHERE tenant_id=$1 AND is_current AND status='active' FOR UPDATE",
        )
        .bind(tenant_id)
        .fetch_optional(&mut *tx)
        .await
        .map_err(query_error("read current tenant version"))?;
        let Some(ver) = current_ver else {
            tx.rollback()
                .await
                .map_err(query_error("rollback inactive tenant rename"))?;
            return Ok(None);
        };
        sqlx::query(
            "UPDATE star_identity.tenant_versions \
             SET is_current=FALSE,valid_to=$2 \
             WHERE tenant_id=$1 AND is_current",
        )
        .bind(tenant_id)
        .bind(now)
        .execute(&mut *tx)
        .await
        .map_err(query_error("close previous tenant version"))?;
        sqlx::query(
            "INSERT INTO star_identity.tenant_versions \
             (tenant_id,version,display_name,status,is_current,valid_from,updated_by) \
             VALUES ($1,$2,$3,'active',TRUE,$4,$5)",
        )
        .bind(tenant_id)
        .bind(ver + 1)
        .bind(display_name)
        .bind(now)
        .bind(actor_id)
        .execute(&mut *tx)
        .await
        .map_err(query_error("insert renamed tenant version"))?;
        let membership = find_membership(&mut tx, actor_id, tenant_id, None).await?;
        tx.commit()
            .await
            .map_err(query_error("commit team tenant rename"))?;
        Ok(membership)
    }

    async fn update_membership_role(
        &self,
        actor_id: Uuid,
        tenant_id: Uuid,
        membership_id: Uuid,
        new_role: &str,
        now: DateTime<Utc>,
    ) -> Result<Option<GoogleTenantMembership>, PgAdapterError> {
        if !matches!(new_role, "owner" | "admin" | "member") {
            return Ok(None);
        }
        let mut tx = self
            .pool
            .begin()
            .await
            .map_err(query_error("begin membership role update"))?;
        set_scope(&mut tx, actor_id, Some(tenant_id), None, false).await?;
        if !lock_team_tenant(&mut tx, tenant_id).await? {
            tx.rollback()
                .await
                .map_err(query_error("rollback missing role tenant"))?;
            return Ok(None);
        }
        let actor_role: Option<String> = sqlx::query_scalar(
            "SELECT role FROM star_identity.tenant_memberships \
             WHERE tenant_id=$1 AND user_id=$2 AND status='active'",
        )
        .bind(tenant_id)
        .bind(actor_id)
        .fetch_optional(&mut *tx)
        .await
        .map_err(query_error("read actor role"))?;
        let target: Option<(Uuid, String)> = sqlx::query_as(
            "SELECT user_id,role FROM star_identity.tenant_memberships \
             WHERE tenant_id=$1 AND membership_id=$2 AND status='active' FOR UPDATE",
        )
        .bind(tenant_id)
        .bind(membership_id)
        .fetch_optional(&mut *tx)
        .await
        .map_err(query_error("read target membership for role update"))?;
        let Some((target_user, current_role)) = target else {
            tx.rollback()
                .await
                .map_err(query_error("rollback missing target membership"))?;
            return Ok(None);
        };
        let is_owner = actor_role.as_deref() == Some("owner");
        let is_admin = actor_role.as_deref() == Some("admin");
        if (!is_owner && !is_admin)
            || ((current_role == "owner" || new_role == "owner") && !is_owner)
        {
            tx.rollback()
                .await
                .map_err(query_error("rollback unauthorized role update"))?;
            return Ok(None);
        }
        if current_role == "owner" && new_role != "owner" {
            let owners: i64 = sqlx::query_scalar(
                "SELECT COUNT(*) FROM star_identity.tenant_memberships \
                 WHERE tenant_id=$1 AND status='active' AND role='owner'",
            )
            .bind(tenant_id)
            .fetch_one(&mut *tx)
            .await
            .map_err(query_error("count owners before role change"))?;
            if owners <= 1 {
                tx.rollback()
                    .await
                    .map_err(query_error("rollback last owner demote"))?;
                return Ok(None);
            }
        }
        set_scope(&mut tx, actor_id, Some(tenant_id), None, true).await?;
        sqlx::query(
            "UPDATE star_identity.tenant_memberships \
             SET role=$3,generation=generation+1,updated_at=$4,updated_by=$5 \
             WHERE tenant_id=$1 AND membership_id=$2 AND status='active'",
        )
        .bind(tenant_id)
        .bind(membership_id)
        .bind(new_role)
        .bind(now)
        .bind(actor_id)
        .execute(&mut *tx)
        .await
        .map_err(query_error("update tenant membership role"))?;
        let updated = find_membership(&mut tx, target_user, tenant_id, Some((membership_id, 0)))
            .await
            .ok()
            .flatten();
        // If generation changed, fetch by user_id + tenant_id without pinning old generation
        let updated = match updated {
            Some(m) => Some(m),
            None => find_membership(&mut tx, target_user, tenant_id, None).await?,
        };
        tx.commit()
            .await
            .map_err(query_error("commit membership role update"))?;
        Ok(updated)
    }

    async fn transfer_team_ownership(
        &self,
        actor_id: Uuid,
        tenant_id: Uuid,
        target_membership_id: Uuid,
        now: DateTime<Utc>,
    ) -> Result<Option<OwnerTransferResult>, PgAdapterError> {
        let mut tx = self
            .pool
            .begin()
            .await
            .map_err(query_error("begin team ownership transfer"))?;
        set_scope(&mut tx, actor_id, Some(tenant_id), None, false).await?;
        if !lock_team_tenant(&mut tx, tenant_id).await? {
            tx.rollback()
                .await
                .map_err(query_error("rollback missing owner-transfer tenant"))?;
            return Ok(None);
        }
        let actor_membership: Option<Uuid> = sqlx::query_scalar(
            "SELECT membership_id FROM star_identity.tenant_memberships \
             WHERE tenant_id=$1 AND user_id=$2 AND status='active' AND role='owner' FOR UPDATE",
        )
        .bind(tenant_id)
        .bind(actor_id)
        .fetch_optional(&mut *tx)
        .await
        .map_err(query_error("read actor owner membership"))?;
        let Some(actor_membership_id) = actor_membership else {
            tx.rollback()
                .await
                .map_err(query_error("rollback non-owner transfer attempt"))?;
            return Ok(None);
        };
        let target_user: Option<Uuid> = sqlx::query_scalar(
            "SELECT user_id FROM star_identity.tenant_memberships \
             WHERE tenant_id=$1 AND membership_id=$2 AND status='active' FOR UPDATE",
        )
        .bind(tenant_id)
        .bind(target_membership_id)
        .fetch_optional(&mut *tx)
        .await
        .map_err(query_error("read target membership for owner transfer"))?;
        let Some(target_user_id) = target_user else {
            tx.rollback()
                .await
                .map_err(query_error("rollback missing owner-transfer target"))?;
            return Ok(None);
        };
        if target_user_id == actor_id {
            tx.rollback()
                .await
                .map_err(query_error("rollback self owner transfer"))?;
            return Ok(None);
        }
        set_scope(&mut tx, actor_id, Some(tenant_id), None, true).await?;
        sqlx::query(
            "UPDATE star_identity.tenant_memberships \
             SET role='owner',updated_at=$3,updated_by=$4 \
             WHERE tenant_id=$1 AND membership_id=$2 AND status='active'",
        )
        .bind(tenant_id)
        .bind(target_membership_id)
        .bind(now)
        .bind(actor_id)
        .execute(&mut *tx)
        .await
        .map_err(query_error("promote new team owner"))?;
        sqlx::query(
            "UPDATE star_identity.tenant_memberships \
             SET role='admin',updated_at=$3,updated_by=$4 \
             WHERE tenant_id=$1 AND membership_id=$2 AND status='active'",
        )
        .bind(tenant_id)
        .bind(actor_membership_id)
        .bind(now)
        .bind(actor_id)
        .execute(&mut *tx)
        .await
        .map_err(query_error("demote previous team owner"))?;
        let previous_owner = find_membership(&mut tx, actor_id, tenant_id, None).await?;
        let new_owner = find_membership(&mut tx, target_user_id, tenant_id, None).await?;
        let (Some(previous_owner), Some(new_owner)) = (previous_owner, new_owner) else {
            tx.rollback()
                .await
                .map_err(query_error("rollback incomplete owner transfer"))?;
            return Ok(None);
        };
        tx.commit()
            .await
            .map_err(query_error("commit team ownership transfer"))?;
        Ok(Some(OwnerTransferResult {
            previous_owner,
            new_owner,
        }))
    }

    async fn update_team_tenant_status(
        &self,
        actor_id: Uuid,
        tenant_id: Uuid,
        status: &str,
        now: DateTime<Utc>,
    ) -> Result<Option<TenantStatusUpdate>, PgAdapterError> {
        if !matches!(status, "active" | "suspended") {
            return Ok(None);
        }
        let mut tx = self
            .pool
            .begin()
            .await
            .map_err(query_error("begin team tenant status update"))?;
        set_scope(&mut tx, actor_id, Some(tenant_id), None, false).await?;
        if !lock_team_tenant(&mut tx, tenant_id).await? {
            tx.rollback()
                .await
                .map_err(query_error("rollback missing status tenant"))?;
            return Ok(None);
        }
        let is_owner: bool = sqlx::query_scalar(
            "SELECT EXISTS(SELECT 1 FROM star_identity.tenant_memberships \
             WHERE tenant_id=$1 AND user_id=$2 AND status='active' AND role='owner')",
        )
        .bind(tenant_id)
        .bind(actor_id)
        .fetch_one(&mut *tx)
        .await
        .map_err(query_error("check owner for tenant status update"))?;
        if !is_owner {
            tx.rollback()
                .await
                .map_err(query_error("rollback non-owner tenant status update"))?;
            return Ok(None);
        }
        let current: Option<(i64, String, String)> = sqlx::query_as(
            "SELECT version,display_name,status FROM star_identity.tenant_versions \
             WHERE tenant_id=$1 AND is_current FOR UPDATE",
        )
        .bind(tenant_id)
        .fetch_optional(&mut *tx)
        .await
        .map_err(query_error("read current tenant status version"))?;
        let Some((ver, display_name, current_status)) = current else {
            tx.rollback()
                .await
                .map_err(query_error("rollback missing tenant version"))?;
            return Ok(None);
        };
        if current_status == status {
            tx.commit()
                .await
                .map_err(query_error("commit idempotent tenant status"))?;
            return Ok(Some(TenantStatusUpdate {
                tenant_id,
                tenant_name: display_name,
                status: current_status,
                version: ver,
            }));
        }
        sqlx::query(
            "UPDATE star_identity.tenant_versions \
             SET is_current=FALSE,valid_to=$2 \
             WHERE tenant_id=$1 AND is_current",
        )
        .bind(tenant_id)
        .bind(now)
        .execute(&mut *tx)
        .await
        .map_err(query_error("close previous tenant status version"))?;
        let next_ver = ver + 1;
        sqlx::query(
            "INSERT INTO star_identity.tenant_versions \
             (tenant_id,version,display_name,status,is_current,valid_from,updated_by) \
             VALUES ($1,$2,$3,$4,TRUE,$5,$6)",
        )
        .bind(tenant_id)
        .bind(next_ver)
        .bind(&display_name)
        .bind(status)
        .bind(now)
        .bind(actor_id)
        .execute(&mut *tx)
        .await
        .map_err(query_error("insert updated tenant status version"))?;
        tx.commit()
            .await
            .map_err(query_error("commit team tenant status update"))?;
        Ok(Some(TenantStatusUpdate {
            tenant_id,
            tenant_name: display_name,
            status: status.to_string(),
            version: next_ver,
        }))
    }

    async fn update_account_profile(
        &self,
        user_id: Uuid,
        display_name: &str,
        now: DateTime<Utc>,
    ) -> Result<Option<AccountProfileUpdate>, PgAdapterError> {
        let mut tx = self
            .pool
            .begin()
            .await
            .map_err(query_error("begin account profile update"))?;
        set_scope(&mut tx, user_id, None, None, false).await?;
        let current: Option<(i64, String)> = sqlx::query_as(
            "SELECT version,email FROM star_identity.identity_user_versions \
             WHERE user_id=$1 AND is_current FOR UPDATE",
        )
        .bind(user_id)
        .fetch_optional(&mut *tx)
        .await
        .map_err(query_error("read current user profile version"))?;
        let Some((ver, email)) = current else {
            tx.rollback()
                .await
                .map_err(query_error("rollback missing user profile"))?;
            return Ok(None);
        };
        sqlx::query(
            "UPDATE star_identity.identity_user_versions \
             SET is_current=FALSE,valid_to=$2 \
             WHERE user_id=$1 AND is_current",
        )
        .bind(user_id)
        .bind(now)
        .execute(&mut *tx)
        .await
        .map_err(query_error("close previous user profile version"))?;
        let next_ver = ver + 1;
        sqlx::query(
            "INSERT INTO star_identity.identity_user_versions \
             (user_id,version,email,display_name,is_current,valid_from,updated_by) \
             VALUES ($1,$2,$3,$4,TRUE,$5,$6)",
        )
        .bind(user_id)
        .bind(next_ver)
        .bind(&email)
        .bind(display_name)
        .bind(now)
        .bind(user_id)
        .execute(&mut *tx)
        .await
        .map_err(query_error("insert updated user profile version"))?;
        tx.commit()
            .await
            .map_err(query_error("commit account profile update"))?;
        Ok(Some(AccountProfileUpdate {
            user_id,
            email,
            display_name: Some(display_name.to_string()),
            version: next_ver,
        }))
    }

    async fn deactivate_account(
        &self,
        user_id: Uuid,
        now: DateTime<Utc>,
    ) -> Result<AccountDeactivationOutcome, PgAdapterError> {
        let mut tx = self
            .pool
            .begin()
            .await
            .map_err(query_error("begin account deactivation"))?;
        set_scope(&mut tx, user_id, None, None, false).await?;
        let active_memberships: Vec<(Uuid, Uuid, String, String)> = sqlx::query_as(
            "SELECT m.membership_id,m.tenant_id,c.tenant_kind,m.role \
             FROM star_identity.tenant_memberships m \
             JOIN star_identity.tenant_catalog c ON c.tenant_id=m.tenant_id \
             JOIN star_identity.tenant_versions v ON v.tenant_id=m.tenant_id AND v.is_current \
             WHERE m.user_id=$1 AND m.status='active' AND v.status='active'",
        )
        .bind(user_id)
        .fetch_all(&mut *tx)
        .await
        .map_err(query_error("list active memberships for deactivation"))?;
        for (_, tenant_id, tenant_kind, role) in &active_memberships {
            if tenant_kind == "team" && role == "owner" {
                set_scope(&mut tx, user_id, Some(*tenant_id), None, false).await?;
                if lock_team_tenant(&mut tx, *tenant_id).await? {
                    let owners: i64 = sqlx::query_scalar(
                        "SELECT COUNT(*) FROM star_identity.tenant_memberships \
                         WHERE tenant_id=$1 AND status='active' AND role='owner'",
                    )
                    .bind(tenant_id)
                    .fetch_one(&mut *tx)
                    .await
                    .map_err(query_error("count team owners during account deactivation"))?;
                    if owners <= 1 {
                        tx.rollback()
                            .await
                            .map_err(query_error("rollback last-owner account deactivation"))?;
                        return Ok(AccountDeactivationOutcome::BlockedLastTeamOwner);
                    }
                }
            }
        }
        let mut revoked_memberships = 0usize;
        for (membership_id, tenant_id, _, _) in &active_memberships {
            set_scope(&mut tx, user_id, Some(*tenant_id), None, false).await?;
            let result = sqlx::query(
                "UPDATE star_identity.tenant_memberships \
                 SET status='revoked',revoked_at=$3,updated_at=$3,updated_by=$4 \
                 WHERE tenant_id=$1 AND membership_id=$2 AND user_id=$4 AND status='active'",
            )
            .bind(tenant_id)
            .bind(membership_id)
            .bind(now)
            .bind(user_id)
            .execute(&mut *tx)
            .await
            .map_err(query_error("revoke membership during account deactivation"))?;
            if result.rows_affected() > 0 {
                revoked_memberships += 1;
            }
        }
        tx.commit()
            .await
            .map_err(query_error("commit account deactivation"))?;
        Ok(AccountDeactivationOutcome::Deactivated {
            revoked_memberships,
        })
    }

    async fn is_platform_operator(&self, user_id: Uuid) -> Result<bool, PgAdapterError> {
        let mut tx = self
            .pool
            .begin()
            .await
            .map_err(query_error("begin platform operator lookup"))?;
        set_scope(&mut tx, user_id, None, None, false).await?;
        let active: bool = sqlx::query_scalar(
            "SELECT EXISTS(SELECT 1 FROM star_identity.platform_operator_grants \
             WHERE user_id=$1 AND status='active')",
        )
        .bind(user_id)
        .fetch_one(&mut *tx)
        .await
        .map_err(query_error("read platform operator grant"))?;
        tx.commit()
            .await
            .map_err(query_error("commit platform operator lookup"))?;
        Ok(active)
    }
}

async fn set_scope(
    tx: &mut Transaction<'_, Postgres>,
    actor_id: Uuid,
    tenant_id: Option<Uuid>,
    invite_hash: Option<&[u8]>,
    can_manage: bool,
) -> Result<(), PgAdapterError> {
    sqlx::query(
        "SELECT set_config('app.current_actor_id',$1,true), \
                set_config('app.current_tenant_id',$2,true), \
                set_config('app.google_invite_hash',$3,true), \
                set_config('app.current_tenant_manage',$4,true)",
    )
    .bind(actor_id.to_string())
    .bind(tenant_id.map(|value| value.to_string()).unwrap_or_default())
    .bind(invite_hash.map(hex::encode).unwrap_or_default())
    .bind(if can_manage { "true" } else { "false" })
    .execute(&mut **tx)
    .await
    .map_err(query_error("set Google identity owner scope"))?;
    Ok(())
}

async fn can_manage_tenant(
    tx: &mut Transaction<'_, Postgres>,
    actor_id: Uuid,
    tenant_id: Uuid,
) -> Result<bool, PgAdapterError> {
    let membership_id: Option<Uuid> = sqlx::query_scalar(
        "SELECT member.membership_id FROM star_identity.tenant_memberships member \
         JOIN star_identity.tenant_catalog tenant ON tenant.tenant_id=member.tenant_id \
         WHERE member.tenant_id=$1 AND member.user_id=$2 AND member.status='active' \
           AND member.role IN ('owner','admin') AND tenant.tenant_kind='team' \
         FOR UPDATE OF member",
    )
    .bind(tenant_id)
    .bind(actor_id)
    .fetch_optional(&mut **tx)
    .await
    .map_err(query_error("authorize tenant manager"))?;
    Ok(membership_id.is_some())
}

async fn lock_team_tenant(
    tx: &mut Transaction<'_, Postgres>,
    tenant_id: Uuid,
) -> Result<bool, PgAdapterError> {
    let row: Option<Uuid> = sqlx::query_scalar(
        "SELECT tenant_id FROM star_identity.tenant_catalog \
         WHERE tenant_id=$1 AND tenant_kind='team' FOR UPDATE",
    )
    .bind(tenant_id)
    .fetch_optional(&mut **tx)
    .await
    .map_err(query_error("lock team tenant lifecycle"))?;
    Ok(row.is_some())
}

async fn find_membership(
    tx: &mut Transaction<'_, Postgres>,
    user_id: Uuid,
    tenant_id: Uuid,
    pinned: Option<(Uuid, i64)>,
) -> Result<Option<GoogleTenantMembership>, PgAdapterError> {
    let row = sqlx::query_as::<_, GoogleTenantMembership>(
        "SELECT m.membership_id,m.tenant_id,c.tenant_kind,v.display_name AS tenant_name, \
                m.user_id,m.role,m.generation,u.email,u.display_name \
         FROM star_identity.tenant_memberships m \
         JOIN star_identity.tenant_catalog c ON c.tenant_id=m.tenant_id \
         JOIN star_identity.tenant_versions v ON v.tenant_id=m.tenant_id AND v.is_current \
         JOIN star_identity.identity_user_versions u ON u.user_id=m.user_id AND u.is_current \
         WHERE m.user_id=$1 AND m.tenant_id=$2 AND m.status='active' AND v.status='active' \
           AND ($3::UUID IS NULL OR m.membership_id=$3) AND ($4::BIGINT IS NULL OR m.generation=$4)",
    )
    .bind(user_id)
    .bind(tenant_id)
    .bind(pinned.map(|value| value.0))
    .bind(pinned.map(|value| value.1))
    .fetch_optional(&mut **tx)
    .await
    .map_err(query_error("read active tenant membership"))?;
    Ok(row)
}

fn query_error(operation: &'static str) -> impl FnOnce(sqlx::Error) -> PgAdapterError {
    move |error| PgAdapterError::Query(format!("{operation}: {error}"))
}

fn home_tenant_anchor_from_row(
    actor_id: Uuid,
    row: Option<HomeTenantAnchorRow>,
) -> Result<Option<GoogleIdentityHomeTenantAnchor>, PgAdapterError> {
    if actor_id.is_nil() {
        return Ok(None);
    }

    let Some((home_tenant_id, generation, tenant_kind, owner_user_id)) = row else {
        return Ok(None);
    };
    if home_tenant_id.is_nil()
        || generation <= 0
        || tenant_kind.as_deref() != Some("personal")
        || owner_user_id != Some(actor_id)
    {
        return Err(PgAdapterError::Query(
            "invalid identity home-tenant anchor".to_string(),
        ));
    }

    let generation = u64::try_from(generation)
        .map_err(|_| PgAdapterError::Query("invalid identity home-tenant anchor".to_string()))?;
    Ok(Some(GoogleIdentityHomeTenantAnchor {
        contract_version: 1,
        actor_id,
        home_tenant_id,
        generation,
    }))
}

#[cfg(test)]
mod home_tenant_anchor_tests {
    use super::{home_tenant_anchor_from_row, GoogleIdentityHomeTenantAnchor};
    use uuid::Uuid;

    fn valid_row(actor_id: Uuid) -> (Uuid, i64, Option<String>, Option<Uuid>) {
        (
            Uuid::from_u128(2),
            1,
            Some("personal".to_string()),
            Some(actor_id),
        )
    }

    #[test]
    fn returns_anchor_for_actor_owned_personal_catalog_row() {
        let actor_id = Uuid::from_u128(1);
        let row = valid_row(actor_id);

        let anchor = home_tenant_anchor_from_row(actor_id, Some(row))
            .expect("valid identity mapping must resolve")
            .expect("present identity must return an anchor");

        assert_eq!(
            anchor,
            GoogleIdentityHomeTenantAnchor {
                contract_version: 1,
                actor_id,
                home_tenant_id: Uuid::from_u128(2),
                generation: 1,
            }
        );
    }

    #[test]
    fn returns_none_when_identity_row_is_absent() {
        assert_eq!(
            home_tenant_anchor_from_row(Uuid::from_u128(1), None)
                .expect("absent identity is not an inconsistent mapping"),
            None
        );
    }

    #[test]
    fn rejects_missing_catalog_row() {
        let actor_id = Uuid::from_u128(1);
        let row = (Uuid::from_u128(2), 1, None, None);

        let error = home_tenant_anchor_from_row(actor_id, Some(row))
            .expect_err("missing catalog row must fail closed");

        assert!(matches!(
            error,
            crate::PgAdapterError::Query(message)
                if message == "invalid identity home-tenant anchor"
        ));
    }

    #[test]
    fn rejects_catalog_row_owned_by_another_actor() {
        let actor_id = Uuid::from_u128(1);
        let row = (
            Uuid::from_u128(2),
            1,
            Some("personal".to_string()),
            Some(Uuid::from_u128(3)),
        );

        assert!(home_tenant_anchor_from_row(actor_id, Some(row)).is_err());
    }

    #[test]
    fn rejects_team_catalog_row_as_home_tenant() {
        let actor_id = Uuid::from_u128(1);
        let row = (
            Uuid::from_u128(2),
            1,
            Some("team".to_string()),
            Some(actor_id),
        );

        assert!(home_tenant_anchor_from_row(actor_id, Some(row)).is_err());
    }

    #[test]
    fn rejects_non_positive_generation() {
        let actor_id = Uuid::from_u128(1);

        for generation in [0, -1] {
            let mut row = valid_row(actor_id);
            row.1 = generation;
            assert!(home_tenant_anchor_from_row(actor_id, Some(row)).is_err());
        }
    }

    #[test]
    fn nil_actor_does_not_resolve_an_anchor() {
        assert_eq!(
            home_tenant_anchor_from_row(Uuid::nil(), None).expect("nil actor is an empty lookup"),
            None
        );
    }
}
