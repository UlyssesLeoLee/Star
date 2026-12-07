/*
@cypher schema=1 source_sha256=fa4205d42b0e26f01ab211bf1ff94324952602f3c8da60740f4b5ba5ce7e3c8e
MERGE (self:File {path:"crates/domain-project/src/project_owner.rs"})
MERGE (query:Symbol {id:"crates/domain-project/src/project_owner.rs::ProjectOwnerAuthorizationQueryV1",kind:"struct"})
MERGE (receipt:Symbol {id:"crates/domain-project/src/project_owner.rs::ProjectOwnerCurrentnessReceiptV1",kind:"struct"})
MERGE (capability:Symbol {id:"crates/domain-project/src/project_owner.rs::ProjectOwnerCapabilityV1",kind:"enum"})
MERGE (role:Symbol {id:"crates/domain-project/src/project_owner.rs::ProjectOwnerRoleV1",kind:"enum"})
MERGE (query_new:Symbol {id:"crates/domain-project/src/project_owner.rs::ProjectOwnerAuthorizationQueryV1.new",kind:"method"})
MERGE (receipt_authorizes:Symbol {id:"crates/domain-project/src/project_owner.rs::ProjectOwnerCurrentnessReceiptV1.authorizes",kind:"method"})
MERGE (list_query:Symbol {id:"crates/domain-project/src/project_owner.rs::ProjectOwnerProjectListQueryV1",kind:"struct"})
MERGE (members_query:Symbol {id:"crates/domain-project/src/project_owner.rs::ProjectOwnerMemberListQueryV1",kind:"struct"})
MERGE (member_lookup_query:Symbol {id:"crates/domain-project/src/project_owner.rs::ProjectOwnerMemberLookupQueryV1",kind:"struct"})
MERGE (member_lookup_result:Symbol {id:"crates/domain-project/src/project_owner.rs::ProjectOwnerMemberLookupResultV1",kind:"struct"})
MERGE (member_cursor:Symbol {id:"crates/domain-project/src/project_owner.rs::ProjectOwnerMemberCursorV1",kind:"struct"})
MERGE (member_cursor_new:Symbol {id:"crates/domain-project/src/project_owner.rs::ProjectOwnerMemberCursorV1.new",kind:"method"})
MERGE (member_cursor_current:Symbol {id:"crates/domain-project/src/project_owner.rs::ProjectOwnerMemberCursorV1.matches_current",kind:"method"})
MERGE (member_query_new:Symbol {id:"crates/domain-project/src/project_owner.rs::ProjectOwnerMemberListQueryV1.new",kind:"method"})
MERGE (member_lookup_query_new:Symbol {id:"crates/domain-project/src/project_owner.rs::ProjectOwnerMemberLookupQueryV1.new",kind:"method"})
MERGE (member_lookup_result_authorizes:Symbol {id:"crates/domain-project/src/project_owner.rs::ProjectOwnerMemberLookupResultV1.authorizes",kind:"method"})
MERGE (page:Symbol {id:"crates/domain-project/src/project_owner.rs::ProjectOwnerProjectPageV1",kind:"struct"})
MERGE (members_page:Symbol {id:"crates/domain-project/src/project_owner.rs::ProjectOwnerMemberPageV1",kind:"struct"})
MERGE (port:Symbol {id:"crates/domain-project/src/project_owner.rs::ProjectOwnerCurrentnessPort",kind:"trait"})
MERGE (port_member_lookup:Symbol {id:"crates/domain-project/src/project_owner.rs::ProjectOwnerCurrentnessPort.lookup_project_member",kind:"method"})
MERGE (tests:Symbol {id:"crates/domain-project/src/project_owner.rs::tests",kind:"module"})
MERGE (test_binding:Symbol {id:"crates/domain-project/src/project_owner.rs::tests.owner_receipt_is_actor_tenant_project_and_capability_bound",kind:"function"})
MERGE (test_incomplete:Symbol {id:"crates/domain-project/src/project_owner.rs::tests.owner_receipt_requires_identity_and_authorization_generation",kind:"function"})
MERGE (test_revoked:Symbol {id:"crates/domain-project/src/project_owner.rs::tests.revoked_or_future_owner_facts_do_not_authorize",kind:"function"})
MERGE (test_roles:Symbol {id:"crates/domain-project/src/project_owner.rs::tests.tenant_and_platform_roles_are_not_project_owner_roles",kind:"function"})
MERGE (test_query:Symbol {id:"crates/domain-project/src/project_owner.rs::tests.project_owner_query_rejects_nil_subjects_and_out_of_range_limit",kind:"function"})
MERGE (test_member_cursor:Symbol {id:"crates/domain-project/src/project_owner.rs::tests.member_cursor_is_bound_to_actor_tenant_project_and_owner_revisions",kind:"function"})
MERGE (test_member_list:Symbol {id:"crates/domain-project/src/project_owner.rs::tests.member_list_rejects_cross_scope_cursor_write_scope_and_unbounded_page",kind:"function"})
MERGE (test_member_lookup:Symbol {id:"crates/domain-project/src/project_owner.rs::tests.member_lookup_requires_project_write_and_a_non_nil_target",kind:"function"})
MERGE (test_member_lookup_binding:Symbol {id:"crates/domain-project/src/project_owner.rs::tests.member_lookup_result_is_bound_to_request_and_target",kind:"function"})
MERGE (self)-[:DEFINES]->(query)
MERGE (self)-[:DEFINES]->(receipt)
MERGE (self)-[:DEFINES]->(capability)
MERGE (self)-[:DEFINES]->(role)
MERGE (self)-[:DEFINES]->(list_query)
MERGE (self)-[:DEFINES]->(members_query)
MERGE (self)-[:DEFINES]->(member_lookup_query)
MERGE (self)-[:DEFINES]->(member_lookup_result)
MERGE (self)-[:DEFINES]->(member_cursor)
MERGE (self)-[:DEFINES]->(page)
MERGE (self)-[:DEFINES]->(members_page)
MERGE (self)-[:DEFINES]->(port)
MERGE (self)-[:DEFINES]->(tests)
MERGE (query)-[:HAS_METHOD]->(query_new)
MERGE (member_cursor)-[:HAS_METHOD]->(member_cursor_new)
MERGE (member_cursor)-[:HAS_METHOD]->(member_cursor_current)
MERGE (members_query)-[:HAS_METHOD]->(member_query_new)
MERGE (member_lookup_query)-[:HAS_METHOD]->(member_lookup_query_new)
MERGE (member_lookup_result)-[:HAS_METHOD]->(member_lookup_result_authorizes)
MERGE (port)-[:HAS_METHOD]->(port_member_lookup)
MERGE (port_member_lookup)-[:USES_TYPE]->(member_lookup_query)
MERGE (port_member_lookup)-[:USES_TYPE]->(member_lookup_result)
MERGE (members_query)-[:USES_TYPE]->(member_cursor)
MERGE (members_page)-[:USES_TYPE]->(member_cursor)
MERGE (receipt)-[:HAS_METHOD]->(receipt_authorizes)
MERGE (tests)-[:DEFINES]->(test_binding)
MERGE (tests)-[:DEFINES]->(test_incomplete)
MERGE (tests)-[:DEFINES]->(test_revoked)
MERGE (tests)-[:DEFINES]->(test_roles)
MERGE (tests)-[:DEFINES]->(test_query)
MERGE (tests)-[:DEFINES]->(test_member_cursor)
MERGE (tests)-[:DEFINES]->(test_member_list)
MERGE (tests)-[:DEFINES]->(test_member_lookup)
MERGE (tests)-[:DEFINES]->(test_member_lookup_binding)
MERGE (test_member_cursor)-[:TESTS]->(member_cursor_current)
MERGE (test_member_list)-[:TESTS]->(member_query_new)
MERGE (test_member_lookup)-[:TESTS]->(member_lookup_query_new)
MERGE (test_member_lookup_binding)-[:TESTS]->(member_lookup_result_authorizes)
@endcypher
*/
//! Project Owner currentness contracts. Receipts are ephemeral Rust results issued
//! by an owner query; request handlers must query this port for each Project action
//! and must not deserialize a caller-supplied receipt or rely on JWT Project claims.

use async_trait::async_trait;
use chrono::{DateTime, Utc};
use thiserror::Error;
use uuid::Uuid;

/// Current Project Owner API contract version.
pub const PROJECT_OWNER_API_VERSION_V1: u16 = 1;
/// Upper bound applied to owner-backed Project and member pages.
pub const PROJECT_OWNER_MAX_PAGE_SIZE_V1: u16 = 200;

/// Capabilities queried against current Project Owner facts.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ProjectOwnerCapabilityV1 {
    /// Read Project identity and authorized read projections.
    ProjectRead,
    /// Mutate Project-scoped data, subject to the target owner's additional checks.
    ProjectWrite,
}

impl ProjectOwnerCapabilityV1 {
    /// Stable wire/database capability name.
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::ProjectRead => "project:read",
            Self::ProjectWrite => "project:write",
        }
    }
}

/// Project-scoped role returned only as presentation metadata from current owner facts.
/// Tenant-wide and platform roles are intentionally absent.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ProjectOwnerRoleV1 {
    /// Read-only Project member.
    Viewer,
    /// Project developer.
    Developer,
    /// Project administrator.
    ProjectAdmin,
}

impl ProjectOwnerRoleV1 {
    /// Parse the stable persisted role vocabulary; unknown values fail closed.
    pub fn parse(value: &str) -> Option<Self> {
        match value {
            "viewer" => Some(Self::Viewer),
            "developer" => Some(Self::Developer),
            "project_admin" => Some(Self::ProjectAdmin),
            _ => None,
        }
    }

    /// Stable role name for projections.
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Viewer => "viewer",
            Self::Developer => "developer",
            Self::ProjectAdmin => "project_admin",
        }
    }
}

/// A single-request authorization query. It is not a bearer token and is not serializable.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ProjectOwnerAuthorizationQueryV1 {
    actor_id: Uuid,
    tenant_id: Uuid,
    project_id: Uuid,
    capability: ProjectOwnerCapabilityV1,
}

impl ProjectOwnerAuthorizationQueryV1 {
    /// Validate the complete subject and resource tuple before reaching an owner.
    pub fn new(
        actor_id: Uuid,
        tenant_id: Uuid,
        project_id: Uuid,
        capability: ProjectOwnerCapabilityV1,
    ) -> Result<Self, ProjectOwnerPortError> {
        if actor_id.is_nil() || tenant_id.is_nil() || project_id.is_nil() {
            return Err(ProjectOwnerPortError::InvalidInput);
        }
        Ok(Self {
            actor_id,
            tenant_id,
            project_id,
            capability,
        })
    }

    /// Actor whose authority is being queried.
    pub const fn actor_id(self) -> Uuid {
        self.actor_id
    }

    /// Tenant that scopes the query.
    pub const fn tenant_id(self) -> Uuid {
        self.tenant_id
    }

    /// Project identity being queried.
    pub const fn project_id(self) -> Uuid {
        self.project_id
    }

    /// Requested Project capability.
    pub const fn capability(self) -> ProjectOwnerCapabilityV1 {
        self.capability
    }
}

/// Ephemeral owner-issued receipt for one exact query. It deliberately has no serde
/// implementation: clients cannot persist it as an authorization snapshot.
/// `observed_at` records the owner read time; this receipt does not fence a later
/// write performed by another resource owner.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ProjectOwnerCurrentnessReceiptV1 {
    owner_api_version: u16,
    allowed: bool,
    actor_id: Uuid,
    tenant_id: Uuid,
    project_id: Uuid,
    capability: ProjectOwnerCapabilityV1,
    project_revision: Option<u64>,
    authorization_generation: Option<u64>,
    role: Option<ProjectOwnerRoleV1>,
    observed_at: DateTime<Utc>,
}

impl ProjectOwnerCurrentnessReceiptV1 {
    /// Construct from a row returned by the canonical owner transaction.
    ///
    /// This value is only useful in-process and must never be accepted from a request.
    #[allow(clippy::too_many_arguments)]
    pub fn from_owner_result(
        owner_api_version: u16,
        allowed: bool,
        actor_id: Uuid,
        tenant_id: Uuid,
        project_id: Uuid,
        capability: ProjectOwnerCapabilityV1,
        project_revision: Option<u64>,
        authorization_generation: Option<u64>,
        role: Option<ProjectOwnerRoleV1>,
        observed_at: DateTime<Utc>,
    ) -> Self {
        Self {
            owner_api_version,
            allowed,
            actor_id,
            tenant_id,
            project_id,
            capability,
            project_revision,
            authorization_generation,
            role,
            observed_at,
        }
    }

    /// Re-check the exact request binding and required currentness facts.
    pub fn authorizes(&self, query: &ProjectOwnerAuthorizationQueryV1) -> bool {
        self.owner_api_version == PROJECT_OWNER_API_VERSION_V1
            && self.allowed
            && self.actor_id == query.actor_id
            && self.tenant_id == query.tenant_id
            && self.project_id == query.project_id
            && self.capability == query.capability
            && self.project_revision.is_some_and(|value| value > 0)
            && self.authorization_generation.is_some_and(|value| value > 0)
            && self.role.is_some()
            && self.observed_at <= Utc::now()
    }

    /// Canonical identity revision observed by the owner.
    pub const fn project_revision(&self) -> Option<u64> {
        self.project_revision
    }

    /// Actor authorization generation observed by the owner.
    pub const fn authorization_generation(&self) -> Option<u64> {
        self.authorization_generation
    }

    /// Project-scoped role from the owner result, if one exists.
    pub const fn role(&self) -> Option<ProjectOwnerRoleV1> {
        self.role
    }

    /// Time at which the owner observed the authorization facts.
    pub fn observed_at(&self) -> &DateTime<Utc> {
        &self.observed_at
    }
}

/// A bounded query for Projects currently readable by an actor in one tenant.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ProjectOwnerProjectListQueryV1 {
    actor_id: Uuid,
    tenant_id: Uuid,
    after_project_id: Option<Uuid>,
    limit: u16,
}

impl ProjectOwnerProjectListQueryV1 {
    /// Build a bounded Project-list query for one actor and tenant.
    pub fn new(
        actor_id: Uuid,
        tenant_id: Uuid,
        after_project_id: Option<Uuid>,
        limit: u16,
    ) -> Result<Self, ProjectOwnerPortError> {
        if actor_id.is_nil()
            || tenant_id.is_nil()
            || after_project_id.is_some_and(|value| value.is_nil())
            || limit == 0
            || limit > PROJECT_OWNER_MAX_PAGE_SIZE_V1
        {
            return Err(ProjectOwnerPortError::InvalidInput);
        }
        Ok(Self {
            actor_id,
            tenant_id,
            after_project_id,
            limit,
        })
    }

    /// Actor whose currently readable Projects are listed.
    pub const fn actor_id(self) -> Uuid {
        self.actor_id
    }

    /// Tenant that scopes the Project list.
    pub const fn tenant_id(self) -> Uuid {
        self.tenant_id
    }

    /// Exclusive pagination cursor.
    pub const fn after_project_id(self) -> Option<Uuid> {
        self.after_project_id
    }

    /// Requested page size.
    pub const fn limit(self) -> u16 {
        self.limit
    }
}

/// A bounded query for the current Project member projection. The adapter must
/// reauthorize `authorization` in the same owner transaction as the member read.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ProjectOwnerMemberListQueryV1 {
    authorization: ProjectOwnerAuthorizationQueryV1,
    cursor: Option<ProjectOwnerMemberCursorV1>,
    limit: u16,
}

/// Bounded query for checking one target actor's current Project membership.
/// The requesting actor must hold `project:write`; the owner rechecks that
/// authority in the same transaction as the target membership read.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ProjectOwnerMemberLookupQueryV1 {
    authorization: ProjectOwnerAuthorizationQueryV1,
    target_actor_id: Uuid,
}

impl ProjectOwnerMemberLookupQueryV1 {
    /// Bind a single target membership lookup to the requester's Project-write query.
    pub fn new(
        authorization: ProjectOwnerAuthorizationQueryV1,
        target_actor_id: Uuid,
    ) -> Result<Self, ProjectOwnerPortError> {
        if authorization.capability() != ProjectOwnerCapabilityV1::ProjectWrite
            || target_actor_id.is_nil()
        {
            return Err(ProjectOwnerPortError::InvalidInput);
        }
        Ok(Self {
            authorization,
            target_actor_id,
        })
    }

    /// Authorization query that the owner must recheck in the membership transaction.
    pub const fn authorization(self) -> ProjectOwnerAuthorizationQueryV1 {
        self.authorization
    }

    /// Actor whose current membership is being checked.
    pub const fn target_actor_id(self) -> Uuid {
        self.target_actor_id
    }
}

/// Opaque-page binding for one Project member-list authorization generation.
/// A cursor is only a position hint; the owner must compare every binding with
/// current facts in the same transaction that reads the page.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ProjectOwnerMemberCursorV1 {
    actor_id: Uuid,
    tenant_id: Uuid,
    project_id: Uuid,
    project_revision: u64,
    authorization_generation: u64,
    after_actor_id: Uuid,
}

impl ProjectOwnerMemberCursorV1 {
    /// Construct a cursor bound to the exact Project-read query and owner revisions.
    pub fn new(
        authorization: ProjectOwnerAuthorizationQueryV1,
        project_revision: u64,
        authorization_generation: u64,
        after_actor_id: Uuid,
    ) -> Result<Self, ProjectOwnerPortError> {
        if authorization.capability() != ProjectOwnerCapabilityV1::ProjectRead
            || project_revision == 0
            || authorization_generation == 0
            || after_actor_id.is_nil()
        {
            return Err(ProjectOwnerPortError::InvalidInput);
        }
        Ok(Self {
            actor_id: authorization.actor_id(),
            tenant_id: authorization.tenant_id(),
            project_id: authorization.project_id(),
            project_revision,
            authorization_generation,
            after_actor_id,
        })
    }

    /// Actor bound to this page position.
    pub const fn actor_id(self) -> Uuid {
        self.actor_id
    }

    /// Tenant bound to this page position.
    pub const fn tenant_id(self) -> Uuid {
        self.tenant_id
    }

    /// Project bound to this page position.
    pub const fn project_id(self) -> Uuid {
        self.project_id
    }

    /// Project identity revision observed for this page position.
    pub const fn project_revision(self) -> u64 {
        self.project_revision
    }

    /// Actor authorization generation observed for this page position.
    pub const fn authorization_generation(self) -> u64 {
        self.authorization_generation
    }

    /// Last actor ID returned before this exclusive position.
    pub const fn after_actor_id(self) -> Uuid {
        self.after_actor_id
    }

    /// Whether this cursor is bound to the exact current read authorization.
    pub fn matches_current(
        self,
        authorization: &ProjectOwnerAuthorizationQueryV1,
        receipt: &ProjectOwnerCurrentnessReceiptV1,
    ) -> bool {
        authorization.capability() == ProjectOwnerCapabilityV1::ProjectRead
            && self.actor_id == authorization.actor_id()
            && self.tenant_id == authorization.tenant_id()
            && self.project_id == authorization.project_id()
            && receipt.authorizes(authorization)
            && receipt.project_revision() == Some(self.project_revision)
            && receipt.authorization_generation() == Some(self.authorization_generation)
    }

    fn matches_query(self, authorization: ProjectOwnerAuthorizationQueryV1) -> bool {
        self.actor_id == authorization.actor_id()
            && self.tenant_id == authorization.tenant_id()
            && self.project_id == authorization.project_id()
            && authorization.capability() == ProjectOwnerCapabilityV1::ProjectRead
    }
}

impl ProjectOwnerMemberListQueryV1 {
    /// Build a bounded member-list query bound to the caller's Project-read request.
    pub fn new(
        authorization: ProjectOwnerAuthorizationQueryV1,
        cursor: Option<ProjectOwnerMemberCursorV1>,
        limit: u16,
    ) -> Result<Self, ProjectOwnerPortError> {
        if authorization.capability() != ProjectOwnerCapabilityV1::ProjectRead
            || cursor.is_some_and(|value| !value.matches_query(authorization))
            || limit == 0
            || limit > PROJECT_OWNER_MAX_PAGE_SIZE_V1
        {
            return Err(
                if cursor.is_some_and(|value| !value.matches_query(authorization)) {
                    ProjectOwnerPortError::StaleCursor
                } else {
                    ProjectOwnerPortError::InvalidInput
                },
            );
        }
        Ok(Self {
            authorization,
            cursor,
            limit,
        })
    }

    /// Authorization query that must be rechecked in the member-list transaction.
    pub const fn authorization(self) -> ProjectOwnerAuthorizationQueryV1 {
        self.authorization
    }

    /// Exclusive actor pagination cursor.
    pub const fn after_actor_id(self) -> Option<Uuid> {
        match self.cursor {
            Some(cursor) => Some(cursor.after_actor_id()),
            None => None,
        }
    }

    /// Full authorization-bound cursor, when this is a continuation page.
    pub const fn cursor(self) -> Option<ProjectOwnerMemberCursorV1> {
        self.cursor
    }

    /// Requested page size.
    pub const fn limit(self) -> u16 {
        self.limit
    }
}

/// Current Project identity plus the requesting actor's current role and generation.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ProjectOwnerProjectSummaryV1 {
    /// Canonical Project ID.
    pub project_id: Uuid,
    /// Identity revision returned by the owner.
    pub project_revision: u64,
    /// Requesting actor's authorization generation.
    pub authorization_generation: u64,
    /// Project-scoped role returned for presentation.
    pub role: ProjectOwnerRoleV1,
}

/// A versioned, bounded Project list result.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ProjectOwnerProjectPageV1 {
    /// Version of the Project Owner API that produced the page.
    pub owner_api_version: u16,
    /// Owner read time for the returned facts.
    pub observed_at: DateTime<Utc>,
    /// Bounded current Project summaries.
    pub projects: Vec<ProjectOwnerProjectSummaryV1>,
    /// Exclusive cursor for the next page, when more results exist.
    pub next_cursor: Option<Uuid>,
}

/// Current Project member summary; roles never include tenant or platform roles.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ProjectOwnerMemberSummaryV1 {
    /// Actor with a current Project authorization row.
    pub actor_id: Uuid,
    /// Project-scoped role returned for presentation.
    pub role: ProjectOwnerRoleV1,
    /// Actor's current authorization generation.
    pub authorization_generation: u64,
}

/// Member page with the caller's exact owner authorization receipt.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ProjectOwnerMemberPageV1 {
    /// Fresh authorization result for the requesting actor.
    pub receipt: ProjectOwnerCurrentnessReceiptV1,
    /// Bounded current member summaries.
    pub members: Vec<ProjectOwnerMemberSummaryV1>,
    /// Exclusive cursor for the next page, when more results exist.
    pub next_cursor: Option<ProjectOwnerMemberCursorV1>,
}

/// One current Project membership lookup and the requester's exact owner receipt.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ProjectOwnerMemberLookupResultV1 {
    /// Fresh authorization result for the requesting actor.
    pub receipt: ProjectOwnerCurrentnessReceiptV1,
    /// Target actor bound to the membership result.
    pub target_actor_id: Uuid,
    /// Whether the target has a current active Project authorization row.
    pub is_current_member: bool,
}

impl ProjectOwnerMemberLookupResultV1 {
    /// Verify both the requester's exact current authorization and target binding.
    pub fn authorizes(&self, query: &ProjectOwnerMemberLookupQueryV1) -> bool {
        self.target_actor_id == query.target_actor_id()
            && self.receipt.authorizes(&query.authorization())
    }
}

/// Stable fail-closed errors from the Project Owner port.
#[derive(Clone, Copy, Debug, Error, PartialEq, Eq)]
pub enum ProjectOwnerPortError {
    #[error("invalid Project Owner query")]
    /// Query identifiers or page limits are invalid.
    InvalidInput,
    #[error("Project Owner currentness is unavailable")]
    /// The owner storage/read boundary could not return a result.
    Unavailable,
    #[error("Project Owner returned malformed currentness facts")]
    /// Owner data did not satisfy the versioned contract.
    InvalidOwnerResult,
    #[error("Project Owner bootstrap is required")]
    /// Canonical owner tables exist but have not been initialized from a trusted source.
    BootstrapRequired,
    #[error("Project member cursor is stale or bound to another authorization")]
    /// Cursor bindings do not match the requesting actor or current owner revisions.
    StaleCursor,
}

/// Versioned canonical Project Owner currentness API.
#[async_trait]
pub trait ProjectOwnerCurrentnessPort: Send + Sync {
    /// Query current Project authorization for exactly one actor/resource/capability tuple.
    async fn authorize_current(
        &self,
        query: ProjectOwnerAuthorizationQueryV1,
    ) -> Result<ProjectOwnerCurrentnessReceiptV1, ProjectOwnerPortError>;

    /// List only Projects for which the actor currently holds `project:read`.
    async fn list_authorized_projects(
        &self,
        query: ProjectOwnerProjectListQueryV1,
    ) -> Result<ProjectOwnerProjectPageV1, ProjectOwnerPortError>;

    /// Reauthorize the caller and list current members in the same owner transaction.
    async fn list_project_members(
        &self,
        query: ProjectOwnerMemberListQueryV1,
    ) -> Result<ProjectOwnerMemberPageV1, ProjectOwnerPortError>;

    /// Reauthorize a Project writer and check one target membership in the same owner transaction.
    async fn lookup_project_member(
        &self,
        query: ProjectOwnerMemberLookupQueryV1,
    ) -> Result<ProjectOwnerMemberLookupResultV1, ProjectOwnerPortError>;
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::Utc;
    use uuid::Uuid;

    fn query(
        actor_id: Uuid,
        tenant_id: Uuid,
        project_id: Uuid,
        capability: ProjectOwnerCapabilityV1,
    ) -> ProjectOwnerAuthorizationQueryV1 {
        ProjectOwnerAuthorizationQueryV1 {
            actor_id,
            tenant_id,
            project_id,
            capability,
        }
    }

    fn allowed_receipt(
        query: &ProjectOwnerAuthorizationQueryV1,
    ) -> ProjectOwnerCurrentnessReceiptV1 {
        ProjectOwnerCurrentnessReceiptV1 {
            owner_api_version: PROJECT_OWNER_API_VERSION_V1,
            allowed: true,
            actor_id: query.actor_id,
            tenant_id: query.tenant_id,
            project_id: query.project_id,
            capability: query.capability,
            project_revision: Some(4),
            authorization_generation: Some(7),
            role: Some(ProjectOwnerRoleV1::Viewer),
            observed_at: Utc::now(),
        }
    }

    #[test]
    fn owner_receipt_is_actor_tenant_project_and_capability_bound() {
        let actor_id = Uuid::new_v4();
        let tenant_id = Uuid::new_v4();
        let project_id = Uuid::new_v4();
        let read = query(
            actor_id,
            tenant_id,
            project_id,
            ProjectOwnerCapabilityV1::ProjectRead,
        );
        let receipt = allowed_receipt(&read);
        assert!(receipt.authorizes(&read));
        assert!(!receipt.authorizes(&query(
            Uuid::new_v4(),
            tenant_id,
            project_id,
            ProjectOwnerCapabilityV1::ProjectRead,
        )));
        assert!(!receipt.authorizes(&query(
            actor_id,
            Uuid::new_v4(),
            project_id,
            ProjectOwnerCapabilityV1::ProjectRead,
        )));
        assert!(!receipt.authorizes(&query(
            actor_id,
            tenant_id,
            Uuid::new_v4(),
            ProjectOwnerCapabilityV1::ProjectRead,
        )));
        assert!(!receipt.authorizes(&query(
            actor_id,
            tenant_id,
            project_id,
            ProjectOwnerCapabilityV1::ProjectWrite,
        )));
    }

    #[test]
    fn owner_receipt_requires_identity_and_authorization_generation() {
        let request = query(
            Uuid::new_v4(),
            Uuid::new_v4(),
            Uuid::new_v4(),
            ProjectOwnerCapabilityV1::ProjectRead,
        );
        let mut receipt = allowed_receipt(&request);
        receipt.project_revision = None;
        assert!(!receipt.authorizes(&request));
        receipt.project_revision = Some(4);
        receipt.authorization_generation = None;
        assert!(!receipt.authorizes(&request));
        receipt.authorization_generation = Some(0);
        assert!(!receipt.authorizes(&request));
        receipt.authorization_generation = Some(7);
        receipt.project_revision = Some(0);
        assert!(!receipt.authorizes(&request));
        receipt.project_revision = Some(4);
        receipt.role = None;
        assert!(!receipt.authorizes(&request));
        receipt.role = Some(ProjectOwnerRoleV1::Viewer);
        receipt.allowed = false;
        assert!(!receipt.authorizes(&request));
        receipt.allowed = true;
        receipt.owner_api_version = PROJECT_OWNER_API_VERSION_V1 + 1;
        assert!(!receipt.authorizes(&request));
    }

    #[test]
    fn revoked_or_future_owner_facts_do_not_authorize() {
        let request = query(
            Uuid::new_v4(),
            Uuid::new_v4(),
            Uuid::new_v4(),
            ProjectOwnerCapabilityV1::ProjectRead,
        );
        let mut receipt = allowed_receipt(&request);
        receipt.allowed = false;
        assert!(!receipt.authorizes(&request));
        receipt.allowed = true;
        receipt.observed_at = Utc::now() + chrono::Duration::seconds(1);
        assert!(!receipt.authorizes(&request));
    }

    #[test]
    fn tenant_and_platform_roles_are_not_project_owner_roles() {
        assert_eq!(
            ProjectOwnerRoleV1::parse("viewer"),
            Some(ProjectOwnerRoleV1::Viewer)
        );
        assert_eq!(ProjectOwnerRoleV1::parse("tenant_admin"), None);
        assert_eq!(ProjectOwnerRoleV1::parse("platform_admin"), None);
    }

    #[test]
    fn project_owner_query_rejects_nil_subjects_and_out_of_range_limit() {
        let tenant_id = Uuid::new_v4();
        let project_id = Uuid::new_v4();
        assert!(
            ProjectOwnerAuthorizationQueryV1::new(
                Uuid::nil(),
                tenant_id,
                project_id,
                ProjectOwnerCapabilityV1::ProjectRead,
            )
            .is_err()
        );
        assert!(ProjectOwnerProjectListQueryV1::new(Uuid::new_v4(), tenant_id, None, 0,).is_err());
        assert!(
            ProjectOwnerProjectListQueryV1::new(
                Uuid::new_v4(),
                tenant_id,
                None,
                PROJECT_OWNER_MAX_PAGE_SIZE_V1 + 1,
            )
            .is_err()
        );
    }

    #[test]
    fn member_cursor_is_bound_to_actor_tenant_project_and_owner_revisions() {
        let authorization = query(
            Uuid::new_v4(),
            Uuid::new_v4(),
            Uuid::new_v4(),
            ProjectOwnerCapabilityV1::ProjectRead,
        );
        let cursor = ProjectOwnerMemberCursorV1::new(authorization, 4, 7, Uuid::new_v4())
            .expect("valid cursor");
        let receipt = allowed_receipt(&authorization);

        assert!(cursor.matches_current(&authorization, &receipt));
        let mut stale_project = receipt.clone();
        stale_project.project_revision = Some(5);
        assert!(!cursor.matches_current(&authorization, &stale_project));
        let mut stale_authorization = receipt.clone();
        stale_authorization.authorization_generation = Some(8);
        assert!(!cursor.matches_current(&authorization, &stale_authorization));
        assert!(!cursor.matches_current(
            &query(
                Uuid::new_v4(),
                authorization.tenant_id(),
                authorization.project_id(),
                ProjectOwnerCapabilityV1::ProjectRead,
            ),
            &receipt,
        ));
        assert!(!cursor.matches_current(
            &query(
                authorization.actor_id(),
                Uuid::new_v4(),
                authorization.project_id(),
                ProjectOwnerCapabilityV1::ProjectRead,
            ),
            &receipt,
        ));
        assert!(!cursor.matches_current(
            &query(
                authorization.actor_id(),
                authorization.tenant_id(),
                Uuid::new_v4(),
                ProjectOwnerCapabilityV1::ProjectRead,
            ),
            &receipt,
        ));
    }

    #[test]
    fn member_list_rejects_cross_scope_cursor_write_scope_and_unbounded_page() {
        let authorization = query(
            Uuid::new_v4(),
            Uuid::new_v4(),
            Uuid::new_v4(),
            ProjectOwnerCapabilityV1::ProjectRead,
        );
        let cursor = ProjectOwnerMemberCursorV1::new(authorization, 1, 1, Uuid::new_v4())
            .expect("valid cursor");
        let cross_tenant = query(
            authorization.actor_id(),
            Uuid::new_v4(),
            authorization.project_id(),
            ProjectOwnerCapabilityV1::ProjectRead,
        );
        assert_eq!(
            ProjectOwnerMemberListQueryV1::new(cross_tenant, Some(cursor), 10),
            Err(ProjectOwnerPortError::StaleCursor),
        );
        assert!(
            ProjectOwnerMemberListQueryV1::new(
                query(
                    authorization.actor_id(),
                    authorization.tenant_id(),
                    authorization.project_id(),
                    ProjectOwnerCapabilityV1::ProjectWrite,
                ),
                None,
                10,
            )
            .is_err()
        );
        assert!(ProjectOwnerMemberListQueryV1::new(authorization, None, 0,).is_err());
        assert!(ProjectOwnerMemberListQueryV1::new(
            authorization,
            None,
            PROJECT_OWNER_MAX_PAGE_SIZE_V1,
        )
        .is_ok());
        assert!(
            ProjectOwnerMemberListQueryV1::new(
                authorization,
                None,
                PROJECT_OWNER_MAX_PAGE_SIZE_V1 + 1,
            )
            .is_err()
        );
    }

    #[test]
    fn member_lookup_requires_project_write_and_a_non_nil_target() {
        let read_authorization = query(
            Uuid::new_v4(),
            Uuid::new_v4(),
            Uuid::new_v4(),
            ProjectOwnerCapabilityV1::ProjectRead,
        );
        assert_eq!(
            ProjectOwnerMemberLookupQueryV1::new(read_authorization, Uuid::new_v4()),
            Err(ProjectOwnerPortError::InvalidInput),
        );

        let write_authorization = query(
            Uuid::new_v4(),
            Uuid::new_v4(),
            Uuid::new_v4(),
            ProjectOwnerCapabilityV1::ProjectWrite,
        );
        assert_eq!(
            ProjectOwnerMemberLookupQueryV1::new(write_authorization, Uuid::nil()),
            Err(ProjectOwnerPortError::InvalidInput),
        );
        assert!(ProjectOwnerMemberLookupQueryV1::new(write_authorization, Uuid::new_v4()).is_ok());
    }

    #[test]
    fn member_lookup_result_is_bound_to_request_and_target() {
        let authorization = query(
            Uuid::new_v4(),
            Uuid::new_v4(),
            Uuid::new_v4(),
            ProjectOwnerCapabilityV1::ProjectWrite,
        );
        let target_actor_id = Uuid::new_v4();
        let lookup = ProjectOwnerMemberLookupQueryV1::new(authorization, target_actor_id)
            .expect("valid lookup query");
        let result = ProjectOwnerMemberLookupResultV1 {
            receipt: allowed_receipt(&authorization),
            target_actor_id,
            is_current_member: true,
        };

        assert!(result.authorizes(&lookup));
        let wrong_target = ProjectOwnerMemberLookupQueryV1::new(authorization, Uuid::new_v4())
            .expect("valid lookup query");
        assert!(!result.authorizes(&wrong_target));
        let wrong_request = ProjectOwnerMemberLookupQueryV1::new(
            query(
                Uuid::new_v4(),
                authorization.tenant_id(),
                authorization.project_id(),
                ProjectOwnerCapabilityV1::ProjectWrite,
            ),
            target_actor_id,
        )
        .expect("valid lookup query");
        assert!(!result.authorizes(&wrong_request));
    }
}
