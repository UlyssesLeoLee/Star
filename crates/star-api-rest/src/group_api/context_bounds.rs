/*
@cypher schema=1 source_sha256=b7177978c38f760c940d1220dee196b5017f9ae6bb403578cf9802548d4e6fc6
MERGE (self:File {path:"crates/star-api-rest/src/group_api/context_bounds.rs"})
MERGE (kind:Symbol {id:"crates/star-api-rest/src/group_api/context_bounds.rs::ContextScopeKindV1",kind:"enum"})
MERGE (units:Symbol {id:"crates/star-api-rest/src/group_api/context_bounds.rs::ContextBudgetUnitsV1",kind:"struct"})
MERGE (scope_limit:Symbol {id:"crates/star-api-rest/src/group_api/context_bounds.rs::ContextScopeLimitV1",kind:"struct"})
MERGE (policy:Symbol {id:"crates/star-api-rest/src/group_api/context_bounds.rs::ContextBoundsPolicyV1",kind:"struct"})
MERGE (scope_budget:Symbol {id:"crates/star-api-rest/src/group_api/context_bounds.rs::ContextScopeBudgetV1",kind:"struct"})
MERGE (bounds:Symbol {id:"crates/star-api-rest/src/group_api/context_bounds.rs::ContextBoundsV1",kind:"struct"})
MERGE (error:Symbol {id:"crates/star-api-rest/src/group_api/context_bounds.rs::ContextBoundsError",kind:"enum"})
MERGE (index:Symbol {id:"crates/star-api-rest/src/group_api/context_bounds.rs::ContextScopeKindV1.index",kind:"method"})
MERGE (units_validate:Symbol {id:"crates/star-api-rest/src/group_api/context_bounds.rs::ContextBudgetUnitsV1.validate",kind:"method"})
MERGE (units_exceeds:Symbol {id:"crates/star-api-rest/src/group_api/context_bounds.rs::ContextBudgetUnitsV1.first_exceeded",kind:"method"})
MERGE (policy_validate:Symbol {id:"crates/star-api-rest/src/group_api/context_bounds.rs::ContextBoundsPolicyV1.validate",kind:"method"})
MERGE (bounds_validate:Symbol {id:"crates/star-api-rest/src/group_api/context_bounds.rs::ContextBoundsV1.validate_against",kind:"method"})
MERGE (valid_test:Symbol {id:"crates/star-api-rest/src/group_api/context_bounds.rs::tests.valid_finite_bounds_accept",kind:"test"})
MERGE (stale_test:Symbol {id:"crates/star-api-rest/src/group_api/context_bounds.rs::tests.stale_profile_is_rejected",kind:"test"})
MERGE (limit_test:Symbol {id:"crates/star-api-rest/src/group_api/context_bounds.rs::tests.profile_and_scope_limits_are_enforced",kind:"test"})
MERGE (scope_test:Symbol {id:"crates/star-api-rest/src/group_api/context_bounds.rs::tests.duplicate_scope_kinds_are_rejected",kind:"test"})
MERGE (identity_test:Symbol {id:"crates/star-api-rest/src/group_api/context_bounds.rs::tests.nil_or_stale_scope_identity_is_rejected",kind:"test"})
MERGE (self)-[:DEFINES]->(kind)
MERGE (self)-[:DEFINES]->(units)
MERGE (self)-[:DEFINES]->(scope_limit)
MERGE (self)-[:DEFINES]->(policy)
MERGE (self)-[:DEFINES]->(scope_budget)
MERGE (self)-[:DEFINES]->(bounds)
MERGE (self)-[:DEFINES]->(error)
MERGE (kind)-[:DEFINES]->(index)
MERGE (units)-[:DEFINES]->(units_validate)
MERGE (units)-[:DEFINES]->(units_exceeds)
MERGE (policy)-[:DEFINES]->(policy_validate)
MERGE (bounds)-[:DEFINES]->(bounds_validate)
MERGE (policy_validate)-[:CALLS]->(index)
MERGE (policy_validate)-[:CALLS]->(units_validate)
MERGE (bounds_validate)-[:CALLS]->(policy_validate)
MERGE (bounds_validate)-[:CALLS]->(index)
MERGE (bounds_validate)-[:CALLS]->(units_validate)
MERGE (bounds_validate)-[:CALLS]->(units_exceeds)
MERGE (valid_test)-[:CALLS]->(bounds_validate)
MERGE (stale_test)-[:CALLS]->(bounds_validate)
MERGE (limit_test)-[:CALLS]->(bounds_validate)
MERGE (scope_test)-[:CALLS]->(bounds_validate)
MERGE (identity_test)-[:CALLS]->(bounds_validate)
@endcypher
*/
use serde::{Deserialize, Serialize};
use thiserror::Error;
use uuid::Uuid;

const CONTEXT_BOUNDS_SCHEMA_VERSION: u16 = 1;

/// The bounded owner scopes whose identities and budgets must be fixed before assembly.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ContextScopeKindV1 {
    Project,
    Worktree,
    Run,
    Agent,
    Plugin,
}

impl ContextScopeKindV1 {
    const ALL: [Self; 5] = [
        Self::Project,
        Self::Worktree,
        Self::Run,
        Self::Agent,
        Self::Plugin,
    ];

    const fn index(self) -> usize {
        match self {
            Self::Project => 0,
            Self::Worktree => 1,
            Self::Run => 2,
            Self::Agent => 3,
            Self::Plugin => 4,
        }
    }
}

/// Finite request or scope resource limits.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ContextBudgetUnitsV1 {
    pub max_bytes: u32,
    pub max_tokens: u32,
    pub max_items: u16,
    pub max_parallelism: u16,
    pub deadline_ms: u32,
}

impl ContextBudgetUnitsV1 {
    fn validate(self, field: &'static str) -> Result<(), ContextBoundsError> {
        if self.max_bytes == 0
            || self.max_tokens == 0
            || self.max_items == 0
            || self.max_parallelism == 0
            || self.deadline_ms == 0
        {
            return Err(ContextBoundsError::ZeroLimit(field));
        }
        Ok(())
    }

    fn first_exceeded(self, maximum: Self) -> Option<&'static str> {
        if self.max_bytes > maximum.max_bytes {
            Some("max_bytes")
        } else if self.max_tokens > maximum.max_tokens {
            Some("max_tokens")
        } else if self.max_items > maximum.max_items {
            Some("max_items")
        } else if self.max_parallelism > maximum.max_parallelism {
            Some("max_parallelism")
        } else if self.deadline_ms > maximum.deadline_ms {
            Some("deadline_ms")
        } else {
            None
        }
    }
}

/// The maximum limits the current Profile Owner revision permits for one owner scope.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ContextScopeLimitV1 {
    pub scope_kind: ContextScopeKindV1,
    pub limits: ContextBudgetUnitsV1,
}

/// Trusted policy snapshot resolved from the current canonical Context Profile Owner.
///
/// Constructing this value does not prove authorization or currentness; callers must obtain it
/// from the Profile Owner for the authenticated actor and revalidate the owner receipt.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ContextBoundsPolicyV1 {
    pub profile_revision: u64,
    pub profile_digest: [u8; 32],
    pub max_source_count: u16,
    pub max_limits: ContextBudgetUnitsV1,
    pub max_ttl_ms: u32,
    pub max_cache_bytes: u32,
    pub scope_limits: [ContextScopeLimitV1; 5],
}

impl ContextBoundsPolicyV1 {
    fn validate(&self) -> Result<(), ContextBoundsError> {
        if self.profile_revision == 0 {
            return Err(ContextBoundsError::InvalidProfileRevision);
        }
        if self.max_source_count == 0 {
            return Err(ContextBoundsError::ZeroLimit("max_source_count"));
        }
        self.max_limits.validate("max_limits")?;
        if self.max_ttl_ms == 0 {
            return Err(ContextBoundsError::ZeroLimit("max_ttl_ms"));
        }
        if self.max_cache_bytes == 0 {
            return Err(ContextBoundsError::ZeroLimit("max_cache_bytes"));
        }

        let mut seen = [false; ContextScopeKindV1::ALL.len()];
        for scope in &self.scope_limits {
            let index = scope.scope_kind.index();
            if seen[index] {
                return Err(ContextBoundsError::DuplicateScopeKind(scope.scope_kind));
            }
            seen[index] = true;
            scope.limits.validate("scope_limits")?;
        }
        for kind in ContextScopeKindV1::ALL {
            if !seen[kind.index()] {
                return Err(ContextBoundsError::MissingScopeKind(kind));
            }
        }
        Ok(())
    }
}

/// A finite budget pinned to one canonical scope identity and generation.
///
/// Scope identities must come from their canonical owners. These references do not reserve
/// capacity; each owner must still perform its own reservation transaction.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ContextScopeBudgetV1 {
    pub scope_kind: ContextScopeKindV1,
    pub scope_id: Uuid,
    pub generation: u64,
    pub limits: ContextBudgetUnitsV1,
}

/// Versioned finite assembly limits fixed to an exact Context Profile revision.
///
/// V1 requires identities for all five owner scopes. It deliberately has no caller-selected
/// N/A state; that requires a separate current owner receipt before a later schema can omit a scope.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ContextBoundsV1 {
    pub schema_version: u16,
    pub profile_revision: u64,
    pub profile_digest: [u8; 32],
    pub max_source_count: u16,
    pub limits: ContextBudgetUnitsV1,
    pub ttl_ms: u32,
    pub cache_bytes: u32,
    pub scope_budgets: [ContextScopeBudgetV1; 5],
}

impl ContextBoundsV1 {
    /// Check that the bounds match one current policy snapshot and remain within every finite cap.
    pub fn validate_against(
        &self,
        policy: &ContextBoundsPolicyV1,
    ) -> Result<(), ContextBoundsError> {
        if self.schema_version != CONTEXT_BOUNDS_SCHEMA_VERSION {
            return Err(ContextBoundsError::UnsupportedSchemaVersion);
        }
        policy.validate()?;
        if self.profile_revision != policy.profile_revision
            || self.profile_digest != policy.profile_digest
        {
            return Err(ContextBoundsError::StaleProfile);
        }
        if self.max_source_count == 0 {
            return Err(ContextBoundsError::ZeroLimit("max_source_count"));
        }
        if self.max_source_count > policy.max_source_count {
            return Err(ContextBoundsError::LimitExceedsProfile("max_source_count"));
        }
        self.limits.validate("limits")?;
        if let Some(field) = self.limits.first_exceeded(policy.max_limits) {
            return Err(ContextBoundsError::LimitExceedsProfile(field));
        }
        if self.ttl_ms == 0 {
            return Err(ContextBoundsError::ZeroLimit("ttl_ms"));
        }
        if self.ttl_ms > policy.max_ttl_ms {
            return Err(ContextBoundsError::LimitExceedsProfile("ttl_ms"));
        }
        if self.cache_bytes == 0 {
            return Err(ContextBoundsError::ZeroLimit("cache_bytes"));
        }
        if self.cache_bytes > policy.max_cache_bytes {
            return Err(ContextBoundsError::LimitExceedsProfile("cache_bytes"));
        }

        let mut seen = [false; ContextScopeKindV1::ALL.len()];
        for scope in &self.scope_budgets {
            let index = scope.scope_kind.index();
            if seen[index] {
                return Err(ContextBoundsError::DuplicateScopeKind(scope.scope_kind));
            }
            seen[index] = true;
            if scope.scope_id.is_nil() || scope.generation == 0 {
                return Err(ContextBoundsError::InvalidScopeIdentity(scope.scope_kind));
            }
            scope.limits.validate("scope_budgets")?;
            if scope.limits.first_exceeded(self.limits).is_some() {
                return Err(ContextBoundsError::ScopeExceedsRequest(scope.scope_kind));
            }
            let profile_limit = policy
                .scope_limits
                .iter()
                .find(|limit| limit.scope_kind == scope.scope_kind)
                .ok_or(ContextBoundsError::MissingScopeKind(scope.scope_kind))?;
            if scope.limits.first_exceeded(profile_limit.limits).is_some() {
                return Err(ContextBoundsError::ScopeExceedsProfile(scope.scope_kind));
            }
        }
        for kind in ContextScopeKindV1::ALL {
            if !seen[kind.index()] {
                return Err(ContextBoundsError::MissingScopeKind(kind));
            }
        }
        Ok(())
    }
}

/// Validation errors intentionally identify only the violated contract field or scope.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Error)]
pub enum ContextBoundsError {
    #[error("unsupported ContextBounds schema version")]
    UnsupportedSchemaVersion,
    #[error("invalid Context Profile revision")]
    InvalidProfileRevision,
    #[error("ContextBounds do not match the current Profile revision and digest")]
    StaleProfile,
    #[error("zero or missing finite limit: {0}")]
    ZeroLimit(&'static str),
    #[error("limit exceeds the current Profile ceiling: {0}")]
    LimitExceedsProfile(&'static str),
    #[error("duplicate owner scope: {0:?}")]
    DuplicateScopeKind(ContextScopeKindV1),
    #[error("missing owner scope: {0:?}")]
    MissingScopeKind(ContextScopeKindV1),
    #[error("scope identity is nil or has no current generation: {0:?}")]
    InvalidScopeIdentity(ContextScopeKindV1),
    #[error("scope budget exceeds request budget: {0:?}")]
    ScopeExceedsRequest(ContextScopeKindV1),
    #[error("scope budget exceeds Profile ceiling: {0:?}")]
    ScopeExceedsProfile(ContextScopeKindV1),
}

#[cfg(test)]
mod tests {
    use super::*;

    fn units(max_bytes: u32) -> ContextBudgetUnitsV1 {
        ContextBudgetUnitsV1 {
            max_bytes,
            max_tokens: 1_000,
            max_items: 16,
            max_parallelism: 2,
            deadline_ms: 5_000,
        }
    }

    fn scope_limits() -> [ContextScopeLimitV1; 5] {
        ContextScopeKindV1::ALL.map(|scope_kind| ContextScopeLimitV1 {
            scope_kind,
            limits: units(8_192),
        })
    }

    fn policy() -> ContextBoundsPolicyV1 {
        ContextBoundsPolicyV1 {
            profile_revision: 7,
            profile_digest: [7; 32],
            max_source_count: 8,
            max_limits: units(8_192),
            max_ttl_ms: 60_000,
            max_cache_bytes: 32_768,
            scope_limits: scope_limits(),
        }
    }

    fn bounds() -> ContextBoundsV1 {
        ContextBoundsV1 {
            schema_version: CONTEXT_BOUNDS_SCHEMA_VERSION,
            profile_revision: 7,
            profile_digest: [7; 32],
            max_source_count: 4,
            limits: units(4_096),
            ttl_ms: 10_000,
            cache_bytes: 16_384,
            scope_budgets: ContextScopeKindV1::ALL.map(|scope_kind| ContextScopeBudgetV1 {
                scope_kind,
                scope_id: Uuid::from_u128(scope_kind.index() as u128 + 1),
                generation: 1,
                limits: units(2_048),
            }),
        }
    }

    #[test]
    fn valid_finite_bounds_accept() {
        assert!(bounds().validate_against(&policy()).is_ok());
    }

    #[test]
    fn stale_profile_is_rejected() {
        let mut value = bounds();
        value.profile_revision += 1;
        assert_eq!(
            value.validate_against(&policy()),
            Err(ContextBoundsError::StaleProfile)
        );
    }

    #[test]
    fn profile_and_scope_limits_are_enforced() {
        let mut value = bounds();
        value.max_source_count = 9;
        assert_eq!(
            value.validate_against(&policy()),
            Err(ContextBoundsError::LimitExceedsProfile("max_source_count"))
        );

        let mut value = bounds();
        value.scope_budgets[0].limits = units(8_193);
        assert_eq!(
            value.validate_against(&policy()),
            Err(ContextBoundsError::ScopeExceedsRequest(
                ContextScopeKindV1::Project
            ))
        );
    }

    #[test]
    fn duplicate_scope_kinds_are_rejected() {
        let mut value = bounds();
        value.scope_budgets[1].scope_kind = ContextScopeKindV1::Project;
        assert_eq!(
            value.validate_against(&policy()),
            Err(ContextBoundsError::DuplicateScopeKind(
                ContextScopeKindV1::Project
            ))
        );

        let mut value = bounds();
        value.scope_budgets[4].scope_kind = ContextScopeKindV1::Project;
        value.scope_budgets[0].scope_kind = ContextScopeKindV1::Worktree;
        assert_eq!(
            value.validate_against(&policy()),
            Err(ContextBoundsError::DuplicateScopeKind(
                ContextScopeKindV1::Worktree
            ))
        );
    }

    #[test]
    fn nil_or_stale_scope_identity_is_rejected() {
        let mut value = bounds();
        value.scope_budgets[0].scope_id = Uuid::nil();
        assert_eq!(
            value.validate_against(&policy()),
            Err(ContextBoundsError::InvalidScopeIdentity(
                ContextScopeKindV1::Project
            ))
        );

        let mut value = bounds();
        value.scope_budgets[0].generation = 0;
        assert_eq!(
            value.validate_against(&policy()),
            Err(ContextBoundsError::InvalidScopeIdentity(
                ContextScopeKindV1::Project
            ))
        );
    }
}
