// SPDX-License-Identifier: MIT OR Apache-2.0
/*
@cypher schema=1 source_sha256=dadd293ed1d7933685f53bb48932621a67fb0fa2216d4a72198aded0b59c6764
MERGE (self:File {path:"crates/star-pg-adapter/src/repository/project_owner.rs"})
MERGE (domain_owner:File {path:"crates/domain-project/src/project_owner.rs"})
MERGE (repo:Symbol {id:"crates/star-pg-adapter/src/repository/project_owner.rs::PgProjectOwnerRepository",kind:"struct"})
MERGE (constructor:Symbol {id:"crates/star-pg-adapter/src/repository/project_owner.rs::PgProjectOwnerRepository.new",kind:"method"})
MERGE (port:Symbol {id:"crates/domain-project/src/project_owner.rs::ProjectOwnerCurrentnessPort",kind:"trait"})
MERGE (authorize:Symbol {id:"crates/star-pg-adapter/src/repository/project_owner.rs::PgProjectOwnerRepository.authorize_current",kind:"method"})
MERGE (projects:Symbol {id:"crates/star-pg-adapter/src/repository/project_owner.rs::PgProjectOwnerRepository.list_authorized_projects",kind:"method"})
MERGE (members:Symbol {id:"crates/star-pg-adapter/src/repository/project_owner.rs::PgProjectOwnerRepository.list_project_members",kind:"method"})
MERGE (member_lookup:Symbol {id:"crates/star-pg-adapter/src/repository/project_owner.rs::PgProjectOwnerRepository.lookup_project_member",kind:"method"})
MERGE (scope:Symbol {id:"crates/star-pg-adapter/src/repository/project_owner.rs::set_project_owner_scope",kind:"function"})
MERGE (owner_tx:Symbol {id:"crates/star-pg-adapter/src/repository/project_owner.rs::authorize_in_transaction",kind:"function"})
MERGE (bootstrap_check:Symbol {id:"crates/star-pg-adapter/src/repository/project_owner.rs::ensure_bootstrap_ready",kind:"function"})
MERGE (bootstrap_status:Symbol {id:"crates/star-pg-adapter/src/repository/project_owner.rs::require_bootstrap_ready",kind:"function"})
MERGE (positive:Symbol {id:"crates/star-pg-adapter/src/repository/project_owner.rs::positive_u64",kind:"function"})
MERGE (cursor:Symbol {id:"crates/domain-project/src/project_owner.rs::ProjectOwnerMemberCursorV1",kind:"struct"})
MERGE (cursor_new:Symbol {id:"crates/domain-project/src/project_owner.rs::ProjectOwnerMemberCursorV1.new",kind:"method"})
MERGE (cursor_current:Symbol {id:"crates/domain-project/src/project_owner.rs::ProjectOwnerMemberCursorV1.matches_current",kind:"method"})
MERGE (bootstrap_event:Table {id:"project_owner.owner_bootstrap_event"})
MERGE (identity:Table {id:"project_owner.project_identity_revision"})
MERGE (authorization:Table {id:"project_owner.project_authorization_revision"})
MERGE (tests:Symbol {id:"crates/star-pg-adapter/src/repository/project_owner.rs::tests",kind:"module"})
MERGE (bootstrap_test:Symbol {id:"crates/star-pg-adapter/src/repository/project_owner.rs::tests.missing_or_pending_bootstrap_is_not_a_verified_empty_owner",kind:"function"})
MERGE (self)-[:DEFINES]->(repo)
MERGE (self)-[:IMPORTS]->(domain_owner)
MERGE (repo)-[:HAS_METHOD]->(constructor)
MERGE (repo)-[:HAS_METHOD]->(authorize)
MERGE (repo)-[:HAS_METHOD]->(projects)
MERGE (repo)-[:HAS_METHOD]->(members)
MERGE (repo)-[:HAS_METHOD]->(member_lookup)
MERGE (self)-[:DEFINES]->(authorize)
MERGE (self)-[:DEFINES]->(projects)
MERGE (self)-[:DEFINES]->(members)
MERGE (self)-[:DEFINES]->(member_lookup)
MERGE (self)-[:DEFINES]->(scope)
MERGE (self)-[:DEFINES]->(bootstrap_check)
MERGE (self)-[:DEFINES]->(bootstrap_status)
MERGE (self)-[:DEFINES]->(tests)
MERGE (tests)-[:DEFINES]->(bootstrap_test)
MERGE (repo)-[:IMPLEMENTS]->(port)
MERGE (authorize)-[:CALLS]->(scope)
MERGE (authorize)-[:CALLS]->(owner_tx)
MERGE (projects)-[:CALLS]->(scope)
MERGE (projects)-[:CALLS]->(positive)
MERGE (members)-[:CALLS]->(scope)
MERGE (members)-[:CALLS]->(owner_tx)
MERGE (member_lookup)-[:CALLS]->(scope)
MERGE (member_lookup)-[:CALLS]->(owner_tx)
MERGE (authorize)-[:CALLS]->(bootstrap_check)
MERGE (projects)-[:CALLS]->(bootstrap_check)
MERGE (members)-[:CALLS]->(bootstrap_check)
MERGE (member_lookup)-[:CALLS]->(bootstrap_check)
MERGE (bootstrap_check)-[:CALLS]->(bootstrap_status)
MERGE (bootstrap_check)-[:READS]->(bootstrap_event)
MERGE (members)-[:USES_TYPE]->(cursor)
MERGE (members)-[:CALLS]->(cursor_new)
MERGE (members)-[:CALLS]->(cursor_current)
MERGE (bootstrap_test)-[:TESTS]->(bootstrap_status)
MERGE (owner_tx)-[:CALLS]->(positive)
MERGE (owner_tx)-[:READS]->(identity)
MERGE (owner_tx)-[:READS]->(authorization)
MERGE (authorize)-[:READS]->(identity)
MERGE (authorize)-[:READS]->(authorization)
MERGE (projects)-[:READS]->(identity)
MERGE (projects)-[:READS]->(authorization)
MERGE (members)-[:READS]->(identity)
MERGE (members)-[:READS]->(authorization)
MERGE (member_lookup)-[:READS]->(authorization)
@endcypher
*/
//! PostgreSQL read adapter for canonical Project identity and current authorization.
//! No legacy permission table, tenant role, JWT Project claim, or caller receipt is
//! used as an authorization source.

use chrono::{DateTime, Utc};
use domain_project::project_owner::{
    ProjectOwnerAuthorizationQueryV1, ProjectOwnerCurrentnessPort,
    ProjectOwnerCurrentnessReceiptV1, ProjectOwnerMemberCursorV1, ProjectOwnerMemberListQueryV1,
    ProjectOwnerMemberLookupQueryV1, ProjectOwnerMemberLookupResultV1, ProjectOwnerMemberPageV1,
    ProjectOwnerMemberSummaryV1, ProjectOwnerPortError, ProjectOwnerProjectListQueryV1,
    ProjectOwnerProjectPageV1, ProjectOwnerProjectSummaryV1, ProjectOwnerRoleV1,
    PROJECT_OWNER_API_VERSION_V1,
};
use sqlx::{FromRow, PgPool, Postgres, Transaction};
use uuid::Uuid;

/// PostgreSQL adapter for Project Owner currentness reads.
#[derive(Clone)]
pub struct PgProjectOwnerRepository {
    pool: PgPool,
}

impl PgProjectOwnerRepository {
    /// Use the shared application pool; owner role/grants remain deployment configuration.
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }
}

#[derive(FromRow)]
struct ProjectIdentityRow {
    identity_revision: i64,
    status: String,
}

#[derive(FromRow)]
struct ProjectAuthorizationRow {
    authorization_generation: i64,
    status: String,
    role: String,
    capabilities: Vec<String>,
}

#[derive(FromRow)]
struct ProjectListRow {
    project_id: Uuid,
    identity_revision: i64,
    authorization_generation: i64,
    role: String,
}

#[derive(FromRow)]
struct MemberListRow {
    actor_id: Uuid,
    authorization_generation: i64,
    role: String,
}

#[async_trait::async_trait]
impl ProjectOwnerCurrentnessPort for PgProjectOwnerRepository {
    async fn authorize_current(
        &self,
        query: ProjectOwnerAuthorizationQueryV1,
    ) -> Result<ProjectOwnerCurrentnessReceiptV1, ProjectOwnerPortError> {
        let mut tx = self
            .pool
            .begin()
            .await
            .map_err(|_| ProjectOwnerPortError::Unavailable)?;
        set_project_owner_scope(&mut tx, query.tenant_id(), query.actor_id()).await?;
        ensure_bootstrap_ready(&mut tx).await?;
        let receipt = authorize_in_transaction(&mut tx, query).await?;
        tx.commit()
            .await
            .map_err(|_| ProjectOwnerPortError::Unavailable)?;
        Ok(receipt)
    }

    async fn list_authorized_projects(
        &self,
        query: ProjectOwnerProjectListQueryV1,
    ) -> Result<ProjectOwnerProjectPageV1, ProjectOwnerPortError> {
        let mut tx = self
            .pool
            .begin()
            .await
            .map_err(|_| ProjectOwnerPortError::Unavailable)?;
        set_project_owner_scope(&mut tx, query.tenant_id(), query.actor_id()).await?;
        ensure_bootstrap_ready(&mut tx).await?;
        let observed_at = sqlx::query_scalar::<_, DateTime<Utc>>("SELECT transaction_timestamp()")
            .fetch_one(&mut *tx)
            .await
            .map_err(|_| ProjectOwnerPortError::Unavailable)?;
        let mut rows = sqlx::query_as::<_, ProjectListRow>(
            r#"
            SELECT i.project_id, i.identity_revision, a.authorization_generation, a.role
            FROM project_owner.project_identity_revision AS i
            JOIN project_owner.project_authorization_revision AS a
              ON a.tenant_id = i.tenant_id AND a.project_id = i.project_id
             AND a.valid_to IS NULL AND a.status = 'active'
            WHERE i.tenant_id = $1 AND i.valid_to IS NULL AND i.status = 'active'
              AND a.actor_id = $2 AND a.capabilities @> ARRAY['project:read']::TEXT[]
              AND a.role IN ('viewer', 'developer', 'project_admin')
              AND i.identity_revision > 0 AND a.authorization_generation > 0
              AND ($3::UUID IS NULL OR i.project_id > $3)
            ORDER BY i.project_id
            LIMIT $4
            FOR SHARE OF i, a
            "#,
        )
        .bind(query.tenant_id())
        .bind(query.actor_id())
        .bind(query.after_project_id())
        .bind(i64::from(query.limit()) + 1)
        .fetch_all(&mut *tx)
        .await
        .map_err(|_| ProjectOwnerPortError::Unavailable)?;

        let has_more = rows.len() > usize::from(query.limit());
        if has_more {
            rows.pop();
        }
        let next_cursor = has_more
            .then(|| rows.last().map(|row| row.project_id))
            .flatten();
        let projects = rows
            .into_iter()
            .map(|row| {
                let project_revision = positive_u64(row.identity_revision)?;
                let authorization_generation = positive_u64(row.authorization_generation)?;
                let role = ProjectOwnerRoleV1::parse(&row.role)
                    .ok_or(ProjectOwnerPortError::InvalidOwnerResult)?;
                Ok(ProjectOwnerProjectSummaryV1 {
                    project_id: row.project_id,
                    project_revision,
                    authorization_generation,
                    role,
                })
            })
            .collect::<Result<Vec<_>, ProjectOwnerPortError>>()?;
        tx.commit()
            .await
            .map_err(|_| ProjectOwnerPortError::Unavailable)?;
        Ok(ProjectOwnerProjectPageV1 {
            owner_api_version: PROJECT_OWNER_API_VERSION_V1,
            observed_at,
            projects,
            next_cursor,
        })
    }

    async fn list_project_members(
        &self,
        query: ProjectOwnerMemberListQueryV1,
    ) -> Result<ProjectOwnerMemberPageV1, ProjectOwnerPortError> {
        let authorization = query.authorization();
        let mut tx = self
            .pool
            .begin()
            .await
            .map_err(|_| ProjectOwnerPortError::Unavailable)?;
        set_project_owner_scope(&mut tx, authorization.tenant_id(), authorization.actor_id())
            .await?;
        ensure_bootstrap_ready(&mut tx).await?;
        let receipt = authorize_in_transaction(&mut tx, authorization).await?;
        if !receipt.authorizes(&authorization) {
            tx.commit()
                .await
                .map_err(|_| ProjectOwnerPortError::Unavailable)?;
            return Ok(ProjectOwnerMemberPageV1 {
                receipt,
                members: Vec::new(),
                next_cursor: None,
            });
        }
        if query
            .cursor()
            .is_some_and(|cursor| !cursor.matches_current(&authorization, &receipt))
        {
            return Err(ProjectOwnerPortError::StaleCursor);
        }
        let mut rows = sqlx::query_as::<_, MemberListRow>(
            r#"
            SELECT actor_id, authorization_generation, role
            FROM project_owner.project_authorization_revision
            WHERE tenant_id = $1 AND project_id = $2 AND valid_to IS NULL
              AND status = 'active' AND authorization_generation > 0
              AND role IN ('viewer', 'developer', 'project_admin')
              AND ($3::UUID IS NULL OR actor_id > $3)
            ORDER BY actor_id
            LIMIT $4
            FOR SHARE
            "#,
        )
        .bind(authorization.tenant_id())
        .bind(authorization.project_id())
        .bind(query.after_actor_id())
        .bind(i64::from(query.limit()) + 1)
        .fetch_all(&mut *tx)
        .await
        .map_err(|_| ProjectOwnerPortError::Unavailable)?;
        let has_more = rows.len() > usize::from(query.limit());
        if has_more {
            rows.pop();
        }
        let next_cursor = if has_more {
            rows.last()
                .map(|row| {
                    ProjectOwnerMemberCursorV1::new(
                        authorization,
                        receipt
                            .project_revision()
                            .ok_or(ProjectOwnerPortError::InvalidOwnerResult)?,
                        receipt
                            .authorization_generation()
                            .ok_or(ProjectOwnerPortError::InvalidOwnerResult)?,
                        row.actor_id,
                    )
                })
                .transpose()?
        } else {
            None
        };
        let members = rows
            .into_iter()
            .map(|row| {
                Ok(ProjectOwnerMemberSummaryV1 {
                    actor_id: row.actor_id,
                    role: ProjectOwnerRoleV1::parse(&row.role)
                        .ok_or(ProjectOwnerPortError::InvalidOwnerResult)?,
                    authorization_generation: positive_u64(row.authorization_generation)?,
                })
            })
            .collect::<Result<Vec<_>, ProjectOwnerPortError>>()?;
        tx.commit()
            .await
            .map_err(|_| ProjectOwnerPortError::Unavailable)?;
        Ok(ProjectOwnerMemberPageV1 {
            receipt,
            members,
            next_cursor,
        })
    }

    async fn lookup_project_member(
        &self,
        query: ProjectOwnerMemberLookupQueryV1,
    ) -> Result<ProjectOwnerMemberLookupResultV1, ProjectOwnerPortError> {
        let authorization = query.authorization();
        let mut tx = self
            .pool
            .begin()
            .await
            .map_err(|_| ProjectOwnerPortError::Unavailable)?;
        set_project_owner_scope(&mut tx, authorization.tenant_id(), authorization.actor_id())
            .await?;
        ensure_bootstrap_ready(&mut tx).await?;
        let receipt = authorize_in_transaction(&mut tx, authorization).await?;
        if !receipt.authorizes(&authorization) {
            tx.commit()
                .await
                .map_err(|_| ProjectOwnerPortError::Unavailable)?;
            return Ok(ProjectOwnerMemberLookupResultV1 {
                receipt,
                target_actor_id: query.target_actor_id(),
                is_current_member: false,
            });
        }

        let target = sqlx::query_as::<_, MemberListRow>(
            r#"
            SELECT actor_id, authorization_generation, role
            FROM project_owner.project_authorization_revision
            WHERE tenant_id = $1 AND project_id = $2 AND actor_id = $3
              AND valid_to IS NULL AND status = 'active'
            FOR SHARE
            "#,
        )
        .bind(authorization.tenant_id())
        .bind(authorization.project_id())
        .bind(query.target_actor_id())
        .fetch_optional(&mut *tx)
        .await
        .map_err(|_| ProjectOwnerPortError::Unavailable)?;
        let is_current_member = match target {
            None => false,
            Some(row) => {
                if row.actor_id != query.target_actor_id() {
                    return Err(ProjectOwnerPortError::InvalidOwnerResult);
                }
                positive_u64(row.authorization_generation)?;
                ProjectOwnerRoleV1::parse(&row.role)
                    .ok_or(ProjectOwnerPortError::InvalidOwnerResult)?;
                true
            }
        };
        tx.commit()
            .await
            .map_err(|_| ProjectOwnerPortError::Unavailable)?;
        Ok(ProjectOwnerMemberLookupResultV1 {
            receipt,
            target_actor_id: query.target_actor_id(),
            is_current_member,
        })
    }
}

async fn authorize_in_transaction(
    tx: &mut Transaction<'_, Postgres>,
    query: ProjectOwnerAuthorizationQueryV1,
) -> Result<ProjectOwnerCurrentnessReceiptV1, ProjectOwnerPortError> {
    let identity = sqlx::query_as::<_, ProjectIdentityRow>(
        r#"
        SELECT identity_revision, status
        FROM project_owner.project_identity_revision
        WHERE tenant_id = $1 AND project_id = $2 AND valid_to IS NULL
        FOR SHARE
        "#,
    )
    .bind(query.tenant_id())
    .bind(query.project_id())
    .fetch_optional(&mut **tx)
    .await
    .map_err(|_| ProjectOwnerPortError::Unavailable)?;
    let authorization = if identity.is_some() {
        sqlx::query_as::<_, ProjectAuthorizationRow>(
            r#"
            SELECT authorization_generation, status, role, capabilities
            FROM project_owner.project_authorization_revision
            WHERE tenant_id = $1 AND project_id = $2 AND actor_id = $3 AND valid_to IS NULL
            FOR SHARE
            "#,
        )
        .bind(query.tenant_id())
        .bind(query.project_id())
        .bind(query.actor_id())
        .fetch_optional(&mut **tx)
        .await
        .map_err(|_| ProjectOwnerPortError::Unavailable)?
    } else {
        None
    };
    let observed_at = sqlx::query_scalar::<_, DateTime<Utc>>("SELECT clock_timestamp()")
        .fetch_one(&mut **tx)
        .await
        .map_err(|_| ProjectOwnerPortError::Unavailable)?;
    let project_revision = identity
        .as_ref()
        .map(|row| positive_u64(row.identity_revision))
        .transpose()?;
    let authorization_generation = authorization
        .as_ref()
        .map(|row| positive_u64(row.authorization_generation))
        .transpose()?;
    let role = authorization
        .as_ref()
        .and_then(|row| ProjectOwnerRoleV1::parse(&row.role));
    let allowed = identity.as_ref().is_some_and(|row| row.status == "active")
        && authorization.as_ref().is_some_and(|row| {
            row.status == "active"
                && row
                    .capabilities
                    .iter()
                    .any(|capability| capability == query.capability().as_str())
                && role.is_some()
        });
    if authorization
        .as_ref()
        .is_some_and(|row| row.status == "active")
        && role.is_none()
    {
        return Err(ProjectOwnerPortError::InvalidOwnerResult);
    }
    let receipt = ProjectOwnerCurrentnessReceiptV1::from_owner_result(
        PROJECT_OWNER_API_VERSION_V1,
        allowed,
        query.actor_id(),
        query.tenant_id(),
        query.project_id(),
        query.capability(),
        project_revision,
        authorization_generation,
        role,
        observed_at,
    );
    if allowed && !receipt.authorizes(&query) {
        return Err(ProjectOwnerPortError::InvalidOwnerResult);
    }
    Ok(receipt)
}

async fn ensure_bootstrap_ready(
    tx: &mut Transaction<'_, Postgres>,
) -> Result<(), ProjectOwnerPortError> {
    let status = sqlx::query_scalar::<_, String>(
        "SELECT status FROM project_owner.owner_bootstrap_event ORDER BY generation DESC LIMIT 1",
    )
    .fetch_optional(&mut **tx)
    .await
    .map_err(|_| ProjectOwnerPortError::Unavailable)?;
    require_bootstrap_ready(status.as_deref())
}

fn require_bootstrap_ready(status: Option<&str>) -> Result<(), ProjectOwnerPortError> {
    match status {
        Some("ready") => Ok(()),
        Some("bootstrap_required") | None => Err(ProjectOwnerPortError::BootstrapRequired),
        Some(_) => Err(ProjectOwnerPortError::InvalidOwnerResult),
    }
}

async fn set_project_owner_scope(
    tx: &mut Transaction<'_, Postgres>,
    tenant_id: Uuid,
    actor_id: Uuid,
) -> Result<(), ProjectOwnerPortError> {
    if tenant_id.is_nil() || actor_id.is_nil() {
        return Err(ProjectOwnerPortError::InvalidInput);
    }
    sqlx::query("SET LOCAL lock_timeout = '2s'")
        .execute(&mut **tx)
        .await
        .map_err(|_| ProjectOwnerPortError::Unavailable)?;
    sqlx::query("SET LOCAL statement_timeout = '5s'")
        .execute(&mut **tx)
        .await
        .map_err(|_| ProjectOwnerPortError::Unavailable)?;
    sqlx::query(
        "SELECT set_config('app.tenant_id', $1, true), set_config('app.actor_id', $2, true)",
    )
    .bind(tenant_id.to_string())
    .bind(actor_id.to_string())
    .execute(&mut **tx)
    .await
    .map_err(|_| ProjectOwnerPortError::Unavailable)?;
    Ok(())
}

fn positive_u64(value: i64) -> Result<u64, ProjectOwnerPortError> {
    u64::try_from(value)
        .ok()
        .filter(|value| *value > 0)
        .ok_or(ProjectOwnerPortError::InvalidOwnerResult)
}

#[cfg(test)]
mod tests {
    use super::{require_bootstrap_ready, ProjectOwnerPortError};

    #[test]
    fn missing_or_pending_bootstrap_is_not_a_verified_empty_owner() {
        assert_eq!(
            require_bootstrap_ready(None),
            Err(ProjectOwnerPortError::BootstrapRequired),
        );
        assert_eq!(
            require_bootstrap_ready(Some("bootstrap_required")),
            Err(ProjectOwnerPortError::BootstrapRequired),
        );
        assert_eq!(require_bootstrap_ready(Some("ready")), Ok(()));
        assert_eq!(
            require_bootstrap_ready(Some("unexpected")),
            Err(ProjectOwnerPortError::InvalidOwnerResult),
        );
    }
}
