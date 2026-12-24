//! Swarm governance primitives: file-ownership lease locks, independent verifier verdicts,
//! and an oscillation/stall circuit breaker.

use std::collections::HashMap;
use std::sync::RwLock;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use thiserror::Error;
use uuid::Uuid;

/// Active file-ownership lease granted to a swarm worker within a tenant boundary.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct FileLease {
    /// Unique identifier for this lease instance.
    pub lease_id: Uuid,
    /// Tenant boundary that scopes this lease.
    pub tenant_id: Uuid,
    /// Identifier of the worker holding this lease.
    pub worker_id: String,
    /// Normalized path prefixes owned by the worker under this lease.
    pub path_prefixes: Vec<String>,
    /// Lease expiration timestamp in milliseconds since the Unix epoch.
    pub expires_at_ms: u64,
}

/// Error returned by [`SwarmFileLeaseRegistry`] operations.
#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum FileLeaseError {
    /// Requested path overlaps an active lease held by another worker in the same tenant.
    #[error("path '{path}' overlaps active lease held by worker '{conflicting_worker}'")]
    OverlapConflict {
        /// Identifier of the worker currently holding the conflicting lease.
        conflicting_worker: String,
        /// Requested path or prefix that caused the conflict.
        path: String,
    },
    /// Lease acquisition or access check was invoked with an empty path set or empty path.
    #[error("lease path prefixes must not be empty")]
    EmptyPaths,
    /// Worker attempted to write to a path it does not currently own a lease for.
    #[error("worker does not hold an active lease covering the target path")]
    NotOwner,
    /// Path contains `..` traversal segments or attempts to claim a root wildcard lease.
    #[error("invalid lease path (traversal or root wildcard rejected)")]
    InvalidPath,
}

/// Thread-safe registry managing tenant-isolated file-ownership leases for swarm workers.
#[derive(Debug, Default)]
pub struct SwarmFileLeaseRegistry {
    leases: RwLock<Vec<FileLease>>,
}

impl SwarmFileLeaseRegistry {
    /// Creates a new, empty [`SwarmFileLeaseRegistry`].
    pub fn new() -> Self {
        Self {
            leases: RwLock::new(Vec::new()),
        }
    }

    /// Acquires a file-ownership lease for `worker_id` within `tenant_id`.
    ///
    /// Rejects empty path lists with [`FileLeaseError::EmptyPaths`] and rejects any prefix
    /// overlapping an active lease held by a different worker in the same tenant with
    /// [`FileLeaseError::OverlapConflict`]. Identical or overlapping prefixes across
    /// different tenants are allowed.
    pub fn acquire_lease(
        &self,
        tenant_id: Uuid,
        worker_id: impl Into<String>,
        path_prefixes: Vec<String>,
        ttl_ms: u64,
    ) -> Result<FileLease, FileLeaseError> {
        let worker_id = worker_id.into();
        if path_prefixes.is_empty() {
            return Err(FileLeaseError::EmptyPaths);
        }

        let mut normalized_prefixes = Vec::with_capacity(path_prefixes.len());
        for raw in &path_prefixes {
            let trimmed = raw.trim();
            if trimmed.is_empty() {
                return Err(FileLeaseError::EmptyPaths);
            }
            normalized_prefixes.push(canonicalize_lease_path(trimmed)?);
        }

        let now_ms = current_epoch_ms();
        let mut guard = self
            .leases
            .write()
            .unwrap_or_else(|poisoned| poisoned.into_inner());

        // Purge expired leases before checking overlaps.
        guard.retain(|lease| lease.expires_at_ms > now_ms);

        for existing in guard.iter() {
            if existing.tenant_id != tenant_id || existing.worker_id == worker_id {
                continue;
            }
            for (raw_req, norm_req) in path_prefixes.iter().zip(normalized_prefixes.iter()) {
                if existing
                    .path_prefixes
                    .iter()
                    .any(|owned| prefixes_overlap(owned, norm_req))
                {
                    return Err(FileLeaseError::OverlapConflict {
                        conflicting_worker: existing.worker_id.clone(),
                        path: raw_req.clone(),
                    });
                }
            }
        }

        let lease = FileLease {
            lease_id: Uuid::new_v4(),
            tenant_id,
            worker_id,
            path_prefixes: normalized_prefixes,
            expires_at_ms: now_ms.saturating_add(ttl_ms),
        };
        guard.push(lease.clone());
        Ok(lease)
    }

    /// Checks whether `worker_id` holds an active lease in `tenant_id` covering `target_path`.
    ///
    /// Returns `Ok(())` if covered, [`FileLeaseError::EmptyPaths`] if `target_path` is blank,
    /// or [`FileLeaseError::NotOwner`] otherwise.
    pub fn check_write_access(
        &self,
        tenant_id: Uuid,
        worker_id: &str,
        target_path: &str,
    ) -> Result<(), FileLeaseError> {
        let trimmed = target_path.trim();
        if trimmed.is_empty() {
            return Err(FileLeaseError::EmptyPaths);
        }
        let normalized_target = canonicalize_lease_path(trimmed)?;
        let now_ms = current_epoch_ms();

        let guard = self
            .leases
            .read()
            .unwrap_or_else(|poisoned| poisoned.into_inner());

        let has_access = guard.iter().any(|lease| {
            lease.tenant_id == tenant_id
                && lease.worker_id == worker_id
                && lease.expires_at_ms > now_ms
                && lease
                    .path_prefixes
                    .iter()
                    .any(|prefix| prefix_covers(prefix, &normalized_target))
        });

        if has_access {
            Ok(())
        } else {
            Err(FileLeaseError::NotOwner)
        }
    }

    /// Releases all leases held by `worker_id` within `tenant_id`, returning the count released.
    pub fn release_worker_leases(&self, tenant_id: Uuid, worker_id: &str) -> usize {
        let mut guard = self
            .leases
            .write()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        let before = guard.len();
        guard.retain(|lease| !(lease.tenant_id == tenant_id && lease.worker_id == worker_id));
        before.saturating_sub(guard.len())
    }
}

/// `PolicyHook` adapter enforcing [`SwarmFileLeaseRegistry`] write ownership on mutating tools.
pub struct SwarmFileLeaseHook {
    registry: std::sync::Arc<SwarmFileLeaseRegistry>,
    worker_id: String,
}

impl SwarmFileLeaseHook {
    /// Creates a new [`SwarmFileLeaseHook`] bound to a shared lease registry and worker ID.
    pub fn new(
        registry: std::sync::Arc<SwarmFileLeaseRegistry>,
        worker_id: impl Into<String>,
    ) -> Self {
        Self {
            registry,
            worker_id: worker_id.into(),
        }
    }

    fn is_mutating_tool(tool: &str) -> bool {
        let lower = tool.trim().to_ascii_lowercase();
        crate::is_delete_tool_name(&lower)
            || matches!(
                lower.as_str(),
                "edit_file"
                    | "write_file"
                    | "patch"
                    | "apply_patch"
                    | "create_file"
                    | "rename_file"
            )
    }
}

impl crate::policy_hooks::PolicyHook for SwarmFileLeaseHook {
    fn name(&self) -> &str {
        "swarm_file_lease_hook"
    }

    fn before_tool_call(
        &self,
        ctx: &crate::policy_hooks::ToolCallHookContext,
    ) -> crate::policy_hooks::PolicyDecision {
        if !Self::is_mutating_tool(&ctx.tool) {
            return crate::policy_hooks::PolicyDecision::Allow;
        }
        match self
            .registry
            .check_write_access(ctx.actor.tenant_id, &self.worker_id, &ctx.path)
        {
            Ok(()) => crate::policy_hooks::PolicyDecision::Allow,
            Err(err) => crate::policy_hooks::PolicyDecision::Deny {
                reason: format!(
                    "swarm file lease violation for worker '{}': {err}",
                    self.worker_id
                ),
            },
        }
    }
}

/// Verdict produced by an independent verifier agent reviewing a worker's changes.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub enum VerifierVerdict {
    /// All checks passed and the worker's changes are approved.
    Approved,
    /// Specific issues must be addressed before approval.
    ChangesRequested {
        /// Concrete list of issues identified during verification.
        issues: Vec<String>,
    },
    /// Verification cannot proceed due to an external or structural blocker.
    Blocked {
        /// Explanation of the blocking condition.
        reason: String,
    },
}

/// Structured report emitted by an independent verifier agent.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct VerificationReport {
    /// Identifier of the independent verifier agent that produced this report.
    pub verifier_agent_id: String,
    /// Identifier of the worker whose output was verified.
    pub worker_id: String,
    /// List of files inspected during verification.
    pub checked_files: Vec<String>,
    /// Whether the required test suite passed.
    pub tests_passed: bool,
    /// Final verdict issued by the verifier.
    pub verdict: VerifierVerdict,
}

impl VerificationReport {
    /// Returns `true` if the verifier is distinct from the worker it verified.
    pub fn is_independent(&self) -> bool {
        !self.verifier_agent_id.trim().is_empty() && self.verifier_agent_id != self.worker_id
    }

    /// Returns `true` if verification is independent, tests passed, and the verdict is [`VerifierVerdict::Approved`].
    pub fn is_merge_ready(&self) -> bool {
        self.is_independent()
            && self.tests_passed
            && matches!(self.verdict, VerifierVerdict::Approved)
    }
}

/// Action recommended by [`OscillationCircuitBreaker`] after recording a step.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub enum CircuitBreakerAction {
    /// Execution is healthy and may continue normally.
    Continue,
    /// Execution is stalled or oscillating and must be escalated to the coordinator.
    EscalateToCoordinator {
        /// Human-readable reason explaining why escalation was triggered.
        reason: String,
    },
}

/// Circuit breaker that detects consecutive failures and repeated-state oscillation in agent loops.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct OscillationCircuitBreaker {
    /// Maximum allowed consecutive failed steps before escalating.
    pub max_consecutive_failures: u32,
    /// Maximum allowed occurrences of the same step fingerprint before escalating.
    pub max_repeated_fingerprints: u32,
    /// Current count of consecutive failed steps.
    pub consecutive_failures: u32,
    /// Occurrence counts keyed by step fingerprint.
    pub fingerprint_counts: HashMap<String, u32>,
}

impl OscillationCircuitBreaker {
    /// Creates a new [`OscillationCircuitBreaker`] with the given failure and repetition thresholds.
    pub fn new(max_consecutive_failures: u32, max_repeated_fingerprints: u32) -> Self {
        Self {
            max_consecutive_failures,
            max_repeated_fingerprints,
            consecutive_failures: 0,
            fingerprint_counts: HashMap::new(),
        }
    }

    /// Records the outcome of a single execution step and returns the next [`CircuitBreakerAction`].
    pub fn record_step(&mut self, fingerprint: &str, succeeded: bool) -> CircuitBreakerAction {
        if succeeded {
            self.consecutive_failures = 0;
        } else {
            self.consecutive_failures = self.consecutive_failures.saturating_add(1);
        }

        // Legitimate read-only probes (prefixed `readonly:`) do not indicate state oscillation.
        let repeated_count = if fingerprint.starts_with("readonly:") {
            0
        } else {
            let count_entry = self
                .fingerprint_counts
                .entry(fingerprint.to_string())
                .or_insert(0);
            *count_entry = count_entry.saturating_add(1);
            *count_entry
        };

        if self.max_consecutive_failures > 0
            && self.consecutive_failures >= self.max_consecutive_failures
        {
            return CircuitBreakerAction::EscalateToCoordinator {
                reason: format!(
                    "consecutive failures reached threshold ({}/{})",
                    self.consecutive_failures, self.max_consecutive_failures
                ),
            };
        }

        if self.max_repeated_fingerprints > 0 && repeated_count >= self.max_repeated_fingerprints {
            return CircuitBreakerAction::EscalateToCoordinator {
                reason: format!(
                    "oscillation detected: fingerprint '{}' repeated {} times (limit {})",
                    fingerprint, repeated_count, self.max_repeated_fingerprints
                ),
            };
        }

        CircuitBreakerAction::Continue
    }

    /// Resets the consecutive failure counter and clears all recorded fingerprint counts.
    pub fn reset(&mut self) {
        self.consecutive_failures = 0;
        self.fingerprint_counts.clear();
    }
}

fn current_epoch_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| u64::try_from(d.as_millis()).unwrap_or(u64::MAX))
        .unwrap_or(0)
}

fn canonicalize_lease_path(path: &str) -> Result<String, FileLeaseError> {
    let replaced = path.replace('\\', "/");
    let mut segments: Vec<&str> = Vec::new();
    for seg in replaced.split('/') {
        if seg.is_empty() || seg == "." {
            continue;
        }
        if seg == ".." {
            return Err(FileLeaseError::InvalidPath);
        }
        segments.push(seg);
    }
    if segments.is_empty() {
        return Err(FileLeaseError::InvalidPath);
    }
    Ok(segments.join("/"))
}

fn prefix_covers(prefix: &str, target: &str) -> bool {
    if prefix.is_empty() || target.is_empty() {
        return false;
    }
    if target == prefix {
        return true;
    }
    target
        .strip_prefix(prefix)
        .is_some_and(|rest| rest.starts_with('/'))
}

fn prefixes_overlap(a: &str, b: &str) -> bool {
    prefix_covers(a, b) || prefix_covers(b, a)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_overlapping_file_leases_within_same_tenant() {
        let registry = SwarmFileLeaseRegistry::new();
        let tenant = Uuid::new_v4();

        let lease = registry
            .acquire_lease(tenant, "worker-a", vec!["src/".to_string()], 60_000)
            .expect("worker-a should acquire src/");
        assert_eq!(lease.worker_id, "worker-a");
        assert_eq!(lease.tenant_id, tenant);

        let err = registry
            .acquire_lease(tenant, "worker-b", vec!["src/auth.rs".to_string()], 60_000)
            .expect_err("overlapping child path must be rejected");
        assert_eq!(
            err,
            FileLeaseError::OverlapConflict {
                conflicting_worker: "worker-a".to_string(),
                path: "src/auth.rs".to_string(),
            }
        );

        // Reverse direction: parent prefix requested when child is leased.
        registry
            .acquire_lease(
                tenant,
                "worker-a",
                vec!["crates/domain-agent/src/".to_string()],
                60_000,
            )
            .expect("worker-a should acquire child prefix");
        let err_parent = registry
            .acquire_lease(tenant, "worker-b", vec!["crates/".to_string()], 60_000)
            .expect_err("overlapping parent path must be rejected");
        assert!(matches!(
            err_parent,
            FileLeaseError::OverlapConflict {
                conflicting_worker,
                ..
            } if conflicting_worker == "worker-a"
        ));

        // Disjoint sibling path should succeed.
        registry
            .acquire_lease(tenant, "worker-b", vec!["tests/".to_string()], 60_000)
            .expect("disjoint prefix should be granted");
    }

    #[test]
    fn enforces_tenant_isolation_for_identical_prefixes() {
        let registry = SwarmFileLeaseRegistry::new();
        let tenant_a = Uuid::new_v4();
        let tenant_b = Uuid::new_v4();

        registry
            .acquire_lease(
                tenant_a,
                "worker-a",
                vec!["src/auth.rs".to_string()],
                60_000,
            )
            .expect("tenant A lease should succeed");

        registry
            .acquire_lease(
                tenant_b,
                "worker-b",
                vec!["src/auth.rs".to_string()],
                60_000,
            )
            .expect("tenant B lease for same prefix must succeed");

        assert!(registry
            .check_write_access(tenant_a, "worker-a", "src/auth.rs")
            .is_ok());
        assert!(registry
            .check_write_access(tenant_b, "worker-b", "src/auth.rs")
            .is_ok());
        assert_eq!(
            registry.check_write_access(tenant_a, "worker-b", "src/auth.rs"),
            Err(FileLeaseError::NotOwner)
        );
    }

    #[test]
    fn validates_write_access_and_lease_release() {
        let registry = SwarmFileLeaseRegistry::new();
        let tenant = Uuid::new_v4();

        assert_eq!(
            registry.acquire_lease(tenant, "worker-a", vec![], 60_000),
            Err(FileLeaseError::EmptyPaths)
        );

        registry
            .acquire_lease(
                tenant,
                "worker-a",
                vec!["crates/domain-agent/src/".to_string()],
                60_000,
            )
            .expect("lease should succeed");

        assert!(registry
            .check_write_access(
                tenant,
                "worker-a",
                "crates/domain-agent/src/swarm_governance.rs"
            )
            .is_ok());
        assert_eq!(
            registry.check_write_access(tenant, "worker-a", "crates/domain-agent/Cargo.toml"),
            Err(FileLeaseError::NotOwner)
        );
        assert_eq!(
            registry.check_write_access(
                tenant,
                "worker-b",
                "crates/domain-agent/src/swarm_governance.rs"
            ),
            Err(FileLeaseError::NotOwner)
        );

        let released = registry.release_worker_leases(tenant, "worker-a");
        assert_eq!(released, 1);

        assert_eq!(
            registry.check_write_access(
                tenant,
                "worker-a",
                "crates/domain-agent/src/swarm_governance.rs"
            ),
            Err(FileLeaseError::NotOwner)
        );

        // After release, another worker can acquire the prefix.
        registry
            .acquire_lease(
                tenant,
                "worker-b",
                vec!["crates/domain-agent/src/swarm_governance.rs".to_string()],
                60_000,
            )
            .expect("worker-b should acquire after worker-a released");
    }

    #[test]
    fn evaluates_independent_verifier_report() {
        let approved_report = VerificationReport {
            verifier_agent_id: "verifier-1".to_string(),
            worker_id: "worker-1".to_string(),
            checked_files: vec!["src/swarm_governance.rs".to_string()],
            tests_passed: true,
            verdict: VerifierVerdict::Approved,
        };
        assert!(approved_report.is_independent());
        assert!(approved_report.is_merge_ready());

        let self_verified = VerificationReport {
            verifier_agent_id: "worker-1".to_string(),
            worker_id: "worker-1".to_string(),
            checked_files: vec!["src/swarm_governance.rs".to_string()],
            tests_passed: true,
            verdict: VerifierVerdict::Approved,
        };
        assert!(!self_verified.is_independent());
        assert!(!self_verified.is_merge_ready());

        let changes_requested = VerificationReport {
            verifier_agent_id: "verifier-1".to_string(),
            worker_id: "worker-1".to_string(),
            checked_files: vec!["src/swarm_governance.rs".to_string()],
            tests_passed: false,
            verdict: VerifierVerdict::ChangesRequested {
                issues: vec!["missing unit test for tenant isolation".to_string()],
            },
        };
        assert!(changes_requested.is_independent());
        assert!(!changes_requested.is_merge_ready());

        let blocked = VerificationReport {
            verifier_agent_id: "verifier-1".to_string(),
            worker_id: "worker-1".to_string(),
            checked_files: vec![],
            tests_passed: false,
            verdict: VerifierVerdict::Blocked {
                reason: "fixture database unavailable".to_string(),
            },
        };
        assert!(!blocked.is_merge_ready());
    }

    #[test]
    fn escalates_on_consecutive_failures_and_oscillation() {
        let mut failure_breaker = OscillationCircuitBreaker::new(3, 5);
        assert_eq!(
            failure_breaker.record_step("step-1", false),
            CircuitBreakerAction::Continue
        );
        assert_eq!(
            failure_breaker.record_step("step-2", false),
            CircuitBreakerAction::Continue
        );
        // A success resets the consecutive failure counter.
        assert_eq!(
            failure_breaker.record_step("step-3", true),
            CircuitBreakerAction::Continue
        );
        assert_eq!(failure_breaker.consecutive_failures, 0);

        assert_eq!(
            failure_breaker.record_step("step-4", false),
            CircuitBreakerAction::Continue
        );
        assert_eq!(
            failure_breaker.record_step("step-5", false),
            CircuitBreakerAction::Continue
        );
        let action = failure_breaker.record_step("step-6", false);
        assert!(matches!(
            action,
            CircuitBreakerAction::EscalateToCoordinator { reason }
                if reason.contains("consecutive failures")
        ));

        let mut osc_breaker = OscillationCircuitBreaker::new(10, 3);
        assert_eq!(
            osc_breaker.record_step("diff-hash-abc", true),
            CircuitBreakerAction::Continue
        );
        assert_eq!(
            osc_breaker.record_step("diff-hash-xyz", true),
            CircuitBreakerAction::Continue
        );
        assert_eq!(
            osc_breaker.record_step("diff-hash-abc", true),
            CircuitBreakerAction::Continue
        );
        let osc_action = osc_breaker.record_step("diff-hash-abc", true);
        assert!(matches!(
            osc_action,
            CircuitBreakerAction::EscalateToCoordinator { reason }
                if reason.contains("oscillation detected") && reason.contains("diff-hash-abc")
        ));

        // Read-only probes must never trip oscillation circuit breaker
        let mut ro_breaker = OscillationCircuitBreaker::new(5, 2);
        for _ in 0..10 {
            assert_eq!(
                ro_breaker.record_step("readonly:read_file:src/lib.rs", true),
                CircuitBreakerAction::Continue
            );
        }
    }

    #[test]
    fn rejects_path_traversal_root_wildcards_and_enforces_lease_hook() {
        use crate::policy_hooks::{PolicyHook, ToolCallHookContext};
        let registry = std::sync::Arc::new(SwarmFileLeaseRegistry::new());
        let tenant = Uuid::new_v4();

        // Root wildcards "." and "/" must be rejected so one worker cannot lock the whole repo
        assert_eq!(
            registry.acquire_lease(tenant, "worker-a", vec![".".to_string()], 60_000),
            Err(FileLeaseError::InvalidPath)
        );
        assert_eq!(
            registry.acquire_lease(tenant, "worker-a", vec!["/".to_string()], 60_000),
            Err(FileLeaseError::InvalidPath)
        );

        registry
            .acquire_lease(tenant, "worker-a", vec!["src/a/".to_string()], 60_000)
            .expect("worker-a acquires src/a");

        // Traversal attempt "src/a/../b/secret.rs" must fail closed
        assert_eq!(
            registry.check_write_access(tenant, "worker-a", "src/a/../b/secret.rs"),
            Err(FileLeaseError::InvalidPath)
        );

        // SwarmFileLeaseHook blocks cross-worker edits and allows read_file
        let hook = SwarmFileLeaseHook::new(registry, "worker-a");
        let actor = star_context::ActorContext::new(Uuid::new_v4(), tenant);
        let mut edit_other = ToolCallHookContext::minimal(actor.clone(), "edit_file");
        edit_other.path = "src/b/other.rs".to_string();
        assert!(hook.before_tool_call(&edit_other).is_terminal());

        let mut edit_owned = ToolCallHookContext::minimal(actor.clone(), "edit_file");
        edit_owned.path = "src/a/mod.rs".to_string();
        assert_eq!(
            hook.before_tool_call(&edit_owned),
            crate::policy_hooks::PolicyDecision::Allow
        );

        let mut read_other = ToolCallHookContext::minimal(actor, "read_file");
        read_other.path = "src/b/other.rs".to_string();
        assert_eq!(
            hook.before_tool_call(&read_other),
            crate::policy_hooks::PolicyDecision::Allow
        );
    }
}
