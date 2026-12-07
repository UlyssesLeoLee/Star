# @cypher schema=1 source_sha256=269f1757e7ca64a430cbbed3015c1ffb985a8c4d7a1d9aceb752f28d33083297
# MERGE (self:File {path:"scripts/automation/context_bounds_contract.py"})
# MERGE (main:Symbol {id:"scripts/automation/context_bounds_contract.py::main",kind:"function"})
# MERGE (run:Symbol {id:"scripts/automation/context_bounds_contract.py::run_checked",kind:"function"})
# MERGE (apply:Symbol {id:"scripts/automation/context_bounds_contract.py::apply_changes",kind:"function"})
# MERGE (verify:Symbol {id:"scripts/automation/context_bounds_contract.py::verify_changes",kind:"function"})
# MERGE (context:File {path:"crates/star-api-rest/src/group_api/context_bounds.rs"})
# MERGE (group:File {path:"crates/star-api-rest/src/group_api.rs"})
# MERGE (self)-[:DEFINES]->(main)
# MERGE (self)-[:DEFINES]->(run)
# MERGE (self)-[:DEFINES]->(apply)
# MERGE (self)-[:DEFINES]->(verify)
# MERGE (main)-[:CALLS]->(run)
# MERGE (main)-[:CALLS]->(apply)
# MERGE (main)-[:CALLS]->(verify)
# MERGE (run)-[:CALLS]->(subprocess:ExternalService {name:"python.subprocess.run",type:"external_service"})
# MERGE (apply)-[:WRITES]->(context)
# MERGE (apply)-[:WRITES]->(group)
# MERGE (verify)-[:CALLS]->(run)
# @endcypher
from __future__ import annotations

import argparse
import subprocess
from pathlib import Path


RUST_SOURCE = r"""/*
__CONTEXT_BOUNDS_GRAPH_HEADER__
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
MERGE (duplicate_test:Symbol {id:"crates/star-api-rest/src/group_api/context_bounds.rs::tests.duplicate_scope_kinds_are_rejected",kind:"test"})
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
MERGE (duplicate_test)-[:CALLS]->(bounds_validate)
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
"""
RUST_SOURCE = RUST_SOURCE.replace(
    "__CONTEXT_BOUNDS_GRAPH_HEADER__",
    "@" + "cypher schema=1 source_sha256=" + "0" * 64,
)


def run_checked(root: Path, command: list[str]) -> None:
    print("Running:", " ".join(command))
    subprocess.run(command, cwd=root, check=True)


def apply_changes(root: Path) -> None:
    group_path = root / "crates/star-api-rest/src/group_api.rs"
    context_path = root / "crates/star-api-rest/src/group_api/context_bounds.rs"
    group = group_path.read_bytes()
    newline = b"\r\n" if b"\r\n" in group else b"\n"
    graph_anchor = newline + b"use std::"
    module_anchor = b"mod cli_sessions;" + newline
    module_declaration = b"pub mod context_bounds;" + newline
    if group.count(module_anchor) != 1 or group.count(graph_anchor) != 1:
        raise RuntimeError("Expected unique group_api module and graph-header anchors.")
    declaration_lines = [
        line for line in group.splitlines(keepends=True) if b"pub mod context_bounds;" in line
    ]
    if len(declaration_lines) > 1:
        raise RuntimeError("Multiple Context Bounds declarations found; refusing to guess.")
    if declaration_lines:
        group = group.replace(declaration_lines[0], b"", 1)
    group = group.replace(module_anchor, module_anchor + module_declaration, 1)
    graph_addendum = newline.join(
        [
            b"//! CYPHER STRUCTURAL MANIFEST ADDENDUM",
            b'//! MATCH (m:Module {name:"group_api",type:"module"});',
            b'//! CREATE (cb:Module {name:"context_bounds",type:"module",language:"rust"});',
            b"//! CREATE (m)-[:CONTAINS]->(cb);",
        ]
    )
    if b'name:"context_bounds"' not in group:
        group = group.replace(graph_anchor, newline + graph_addendum + graph_anchor, 1)
    if not context_path.exists():
        rust_text = RUST_SOURCE.replace("\n", newline.decode("ascii"))
        context_path.write_bytes(rust_text.encode("utf-8"))
    else:
        context = context_path.read_bytes()
        old_scope_fixture = b"        value.scope_budgets.remove(2);"
        new_scope_fixture = newline.join(
            [
                b"        value.scope_budgets[4].scope_kind = ContextScopeKindV1::Project;",
                b"        value.scope_budgets[0].scope_kind = ContextScopeKindV1::Worktree;",
            ]
        )
        old_count = context.count(old_scope_fixture)
        if old_count == 1:
            context = context.replace(old_scope_fixture, new_scope_fixture, 1)
        elif old_count != 0 or new_scope_fixture not in context:
            raise RuntimeError("Expected one known scope-duplicate test fixture; refusing to guess.")
        old_missing_error = newline.join(
            [
                b"            Err(ContextBoundsError::MissingScopeKind(",
                b"                ContextScopeKindV1::Run",
                b"            ))",
            ]
        )
        new_duplicate_error = newline.join(
            [
                b"            Err(ContextBoundsError::DuplicateScopeKind(",
                b"                ContextScopeKindV1::Worktree",
                b"            ))",
            ]
        )
        error_count = context.count(old_missing_error)
        if error_count == 1:
            context = context.replace(old_missing_error, new_duplicate_error, 1)
        elif error_count != 0 or new_duplicate_error not in context:
            raise RuntimeError("Expected one known duplicate-scope assertion; refusing to guess.")
        old_test_name = b"duplicate_or_missing_scopes_are_rejected"
        new_test_name = b"duplicate_scope_kinds_are_rejected"
        test_name_count = context.count(old_test_name)
        if test_name_count == 2:
            context = context.replace(old_test_name, new_test_name)
        elif test_name_count != 0 or context.count(new_test_name) != 2:
            raise RuntimeError("Expected one known scope-test function; refusing to guess.")
        context_path.write_bytes(context)
    group_path.write_bytes(group)


def verify_changes(root: Path) -> None:
    changed = [
        "crates/star-api-rest/src/group_api.rs",
        "crates/star-api-rest/src/group_api/context_bounds.rs",
        "scripts/automation/context_bounds_contract.py",
    ]
    run_checked(
        root,
        [
            "rustfmt",
            "--edition",
            "2021",
            "--config",
            "skip_children=true",
            "--check",
            "crates/star-api-rest/src/group_api.rs",
            "crates/star-api-rest/src/group_api/context_bounds.rs",
        ],
    )
    run_checked(
        root,
        [
            "cargo",
            "test",
            "--locked",
            "-p",
            "star-api-rest",
            "--lib",
            "context_bounds",
            "-j",
            "4",
        ],
    )
    run_checked(root, ["git", "add", "--", *changed])
    local_guard = root / ".agents/skills/cypher-graph-guardian/scripts/cgg_guard.py"
    if not local_guard.is_file():
        local_guard = (
            Path.home()
            / ".codex/skills/CypherGraph-Guardian/skill/cypher-graph-guardian/scripts/cgg_guard.py"
        )
    if not local_guard.is_file():
        raise RuntimeError("CypherGraph Guardian script is unavailable.")
    run_checked(root, ["py", "-3", str(local_guard), "--changed", "--stamp"])
    run_checked(root, ["git", "add", "--", *changed])
    run_checked(root, ["git", "diff", "--cached", "--check"])


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("phase", choices=("baseline", "apply", "verify"))
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[2]
    if not (root / "Cargo.toml").is_file():
        raise RuntimeError("Run this script from its repository checkout.")
    if args.phase == "baseline":
        run_checked(root, ["cargo", "check", "--workspace", "--lib", "--locked", "-j", "4"])
    elif args.phase == "apply":
        apply_changes(root)
    else:
        verify_changes(root)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
