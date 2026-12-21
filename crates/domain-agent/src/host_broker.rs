//! Trusted Star Host Broker pairing and single-use `RuntimeOperationGrantV1` anti-replay registry.
//!
//! Provides tenant-isolated host pairing, generation-based host revocation,
//! strict allowlist-only runtime operation grant issuance, and single-use
//! nonce anti-replay verification.

use std::collections::HashMap;
use std::fmt::Write as _;
use std::sync::RwLock;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use uuid::Uuid;

/// Maximum number of paired hosts retained in a [`HostBrokerRegistry`].
pub const MAX_HOSTS: usize = 256;

/// Maximum number of operation grants retained in a [`HostBrokerRegistry`].
pub const MAX_GRANTS: usize = 4_096;

/// Strict allowlist of runtime operations permitted for host broker grants.
pub const ALLOWED_HOST_OPERATIONS: &[&str] = &[
    "probe_capabilities",
    "start_sandbox",
    "stop_sandbox",
    "sync_prototype",
    "sync_nema_presence",
];

/// Returns `true` if `operation` is in [`ALLOWED_HOST_OPERATIONS`].
///
/// Any operation outside the allowlist (such as arbitrary shell execution) is
/// rejected fail-closed.
/// Strongly-typed allowlisted host broker operations (eliminates primitive obsession).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum HostOperation {
    /// Probe host runtime capabilities (e.g. Windows Sandbox / Multipass / Docker availability).
    ProbeCapabilities,
    /// Start a managed isolated sandbox instance.
    StartSandbox,
    /// Stop a managed isolated sandbox instance.
    StopSandbox,
    /// Synchronize authorized prototype artifacts.
    SyncPrototype,
    /// Synchronize Nema multi-agent presence state.
    SyncNemaPresence,
}

impl HostOperation {
    /// Parses a wire operation string into a strongly-typed [`HostOperation`].
    pub fn parse(raw: &str) -> Result<Self, HostBrokerError> {
        match raw.trim() {
            "probe_capabilities" => Ok(Self::ProbeCapabilities),
            "start_sandbox" => Ok(Self::StartSandbox),
            "stop_sandbox" => Ok(Self::StopSandbox),
            "sync_prototype" => Ok(Self::SyncPrototype),
            "sync_nema_presence" => Ok(Self::SyncNemaPresence),
            other => Err(HostBrokerError::OperationNotAllowed(other.to_string())),
        }
    }

    /// Returns the canonical snake_case wire name.
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::ProbeCapabilities => "probe_capabilities",
            Self::StartSandbox => "start_sandbox",
            Self::StopSandbox => "stop_sandbox",
            Self::SyncPrototype => "sync_prototype",
            Self::SyncNemaPresence => "sync_nema_presence",
        }
    }
}

/// Structured error type for [`HostBrokerRegistry`] operations.
#[derive(Debug, Clone, PartialEq, Eq, thiserror::Error)]
pub enum HostBrokerError {
    /// Requested operation is not on the host broker allowlist.
    #[error("operation '{0}' is not allowed by host broker allowlist")]
    OperationNotAllowed(String),
    /// Target paired host was not found.
    #[error("paired host not found: {0}")]
    HostNotFound(Uuid),
    /// Target grant was not found.
    #[error("operation grant not found: {0}")]
    GrantNotFound(Uuid),
    /// Caller tenant does not own the host or grant.
    #[error("tenant mismatch")]
    TenantMismatch,
    /// Host pairing has been revoked.
    #[error("paired host has been revoked")]
    HostRevoked,
    /// Grant generation does not match current host generation.
    #[error("grant generation mismatch (host revoked or re-paired)")]
    GenerationMismatch,
    /// Grant has already been consumed (replay rejected).
    #[error("operation grant already consumed (replay rejected)")]
    GrantReplay,
    /// Grant has expired.
    #[error("operation grant expired")]
    GrantExpired,
    /// Nonce did not match.
    #[error("operation grant nonce mismatch")]
    NonceMismatch,
}

/// Returns `true` if `operation` is in [`ALLOWED_HOST_OPERATIONS`].
pub fn is_allowed_host_operation(operation: &str) -> bool {
    HostOperation::parse(operation).is_ok()
}

/// Supported execution runtime kind for a paired Star host.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum HostRuntimeKind {
    /// Windows Sandbox isolated runtime.
    WindowsSandbox,
    /// Canonical Multipass lightweight VM runtime.
    Multipass,
    /// Docker container runtime.
    Docker,
    /// Locally paired trusted host runtime.
    LocalPaired,
}

/// Identity and lifecycle metadata for a paired Star host.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PairedHostIdentity {
    /// Unique identifier of the paired host.
    pub host_id: Uuid,
    /// Tenant owning this paired host (enforces strict tenant isolation).
    pub tenant_id: Uuid,
    /// Human-readable label identifying the host.
    pub label: String,
    /// Runtime environment kind hosted on this machine.
    pub runtime_kind: HostRuntimeKind,
    /// Monotonically increasing host generation; incremented on revocation to invalidate old grants.
    pub generation: u64,
    /// Whether this host pairing has been revoked.
    pub revoked: bool,
    /// Pairing timestamp in Unix epoch milliseconds.
    pub paired_at_ms: u64,
}

/// Single-use, generation-bound runtime operation grant with anti-replay nonce.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RuntimeOperationGrantV1 {
    /// Unique identifier of this grant.
    pub grant_id: Uuid,
    /// Tenant owning both the target host and this grant.
    pub tenant_id: Uuid,
    /// Target paired host authorized to execute the operation.
    pub host_id: Uuid,
    /// Host generation captured at issuance; must match the host's current generation.
    pub host_generation: u64,
    /// Allowlisted operation name authorized by this grant.
    pub operation: String,
    /// Single-use anti-replay nonce that must be presented on consumption.
    pub nonce: String,
    /// Expiration timestamp in Unix epoch milliseconds.
    pub expires_at_ms: u64,
    /// Whether this grant has already been consumed.
    pub consumed: bool,
}

#[derive(Debug, Default)]
struct RegistryState {
    hosts: HashMap<Uuid, PairedHostIdentity>,
    grants: HashMap<Uuid, RuntimeOperationGrantV1>,
}

impl RegistryState {
    fn prune_hosts_if_needed(&mut self) {
        if self.hosts.len() < MAX_HOSTS {
            return;
        }
        let revoked_ids: Vec<Uuid> = self
            .hosts
            .iter()
            .filter(|(_, h)| h.revoked)
            .map(|(id, _)| *id)
            .collect();
        for id in revoked_ids {
            self.hosts.remove(&id);
            if self.hosts.len() < MAX_HOSTS {
                return;
            }
        }
        while self.hosts.len() >= MAX_HOSTS {
            if let Some((&oldest_id, _)) = self.hosts.iter().min_by_key(|(_, h)| h.paired_at_ms) {
                self.hosts.remove(&oldest_id);
            } else {
                break;
            }
        }
    }

    fn prune_grants_if_needed(&mut self, now_ms: u64) {
        if self.grants.len() < MAX_GRANTS {
            return;
        }
        let stale_ids: Vec<Uuid> = self
            .grants
            .iter()
            .filter(|(_, g)| g.consumed || g.expires_at_ms <= now_ms)
            .map(|(id, _)| *id)
            .collect();
        for id in stale_ids {
            self.grants.remove(&id);
            if self.grants.len() < MAX_GRANTS {
                return;
            }
        }
        while self.grants.len() >= MAX_GRANTS {
            if let Some((&oldest_id, _)) = self.grants.iter().min_by_key(|(_, g)| g.expires_at_ms) {
                self.grants.remove(&oldest_id);
            } else {
                break;
            }
        }
    }
}

/// Thread-safe, bounded registry managing paired Star hosts and single-use
/// [`RuntimeOperationGrantV1`] anti-replay verification.
#[derive(Debug, Default)]
pub struct HostBrokerRegistry {
    state: RwLock<RegistryState>,
}

impl HostBrokerRegistry {
    /// Creates a new empty [`HostBrokerRegistry`].
    pub fn new() -> Self {
        Self::default()
    }

    /// Pairs a new host under `tenant_id` with initial `generation = 1` and `revoked = false`.
    pub fn pair_host(
        &self,
        tenant_id: Uuid,
        label: impl Into<String>,
        runtime_kind: HostRuntimeKind,
    ) -> PairedHostIdentity {
        let now_ms = current_time_ms();
        let host = PairedHostIdentity {
            host_id: Uuid::new_v4(),
            tenant_id,
            label: label.into(),
            runtime_kind,
            generation: 1,
            revoked: false,
            paired_at_ms: now_ms,
        };
        let mut guard = self
            .state
            .write()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        guard.prune_hosts_if_needed();
        guard.hosts.insert(host.host_id, host.clone());
        host
    }

    /// Revokes a paired host owned by `tenant_id`, incrementing its `generation`
    /// and setting `revoked = true` so all previously issued grants are invalidated.
    pub fn revoke_host(
        &self,
        tenant_id: Uuid,
        host_id: Uuid,
    ) -> Result<PairedHostIdentity, String> {
        let mut guard = self
            .state
            .write()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        let host = guard
            .hosts
            .get_mut(&host_id)
            .ok_or_else(|| format!("paired host not found: {host_id}"))?;
        if host.tenant_id != tenant_id {
            return Err("cross-tenant host revocation is forbidden".to_string());
        }
        host.generation = host.generation.saturating_add(1);
        host.revoked = true;
        Ok(host.clone())
    }

    /// Issues a single-use [`RuntimeOperationGrantV1`] bound to `tenant_id`, `host_id`,
    /// and the host's current `generation`.
    ///
    /// Only operations in [`ALLOWED_HOST_OPERATIONS`] are accepted; any other
    /// operation (such as `"shell_exec"` or `"arbitrary_cmd"`) is rejected fail-closed.
    pub fn issue_operation_grant(
        &self,
        tenant_id: Uuid,
        host_id: Uuid,
        operation: &str,
        ttl_ms: u64,
    ) -> Result<RuntimeOperationGrantV1, String> {
        if !is_allowed_host_operation(operation) {
            return Err(format!(
                "operation '{operation}' is not permitted by host broker allowlist"
            ));
        }

        let now_ms = current_time_ms();
        let mut guard = self
            .state
            .write()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        let host = guard
            .hosts
            .get(&host_id)
            .ok_or_else(|| format!("paired host not found: {host_id}"))?;
        if host.tenant_id != tenant_id {
            return Err("cross-tenant grant issuance is forbidden".to_string());
        }
        if host.revoked {
            return Err("cannot issue grant for a revoked host".to_string());
        }

        let host_generation = host.generation;
        let grant_id = Uuid::new_v4();
        let nonce = derive_grant_nonce(tenant_id, host_id, grant_id, host_generation, now_ms);
        let grant = RuntimeOperationGrantV1 {
            grant_id,
            tenant_id,
            host_id,
            host_generation,
            operation: operation.to_string(),
            nonce,
            expires_at_ms: now_ms.saturating_add(ttl_ms),
            consumed: false,
        };

        guard.prune_grants_if_needed(now_ms);
        guard.grants.insert(grant.grant_id, grant.clone());
        Ok(grant)
    }

    /// Atomically verifies and consumes a [`RuntimeOperationGrantV1`].
    ///
    /// Enforces tenant ownership, host binding, non-revoked host state, current
    /// host generation match, expiration check, constant-time nonce match, and
    /// single-use anti-replay rejection.
    pub fn verify_and_consume_grant(
        &self,
        tenant_id: Uuid,
        host_id: Uuid,
        grant_id: Uuid,
        nonce: &str,
    ) -> Result<(), String> {
        let now_ms = current_time_ms();
        let mut guard = self
            .state
            .write()
            .unwrap_or_else(|poisoned| poisoned.into_inner());

        let (host_tenant_id, host_revoked, current_generation) = {
            let host = guard
                .hosts
                .get(&host_id)
                .ok_or_else(|| format!("paired host not found: {host_id}"))?;
            (host.tenant_id, host.revoked, host.generation)
        };

        let grant = guard
            .grants
            .get_mut(&grant_id)
            .ok_or_else(|| format!("operation grant not found: {grant_id}"))?;

        if grant.tenant_id != tenant_id || host_tenant_id != tenant_id {
            return Err("cross-tenant grant consumption is forbidden".to_string());
        }
        if grant.host_id != host_id {
            return Err("grant host_id mismatch".to_string());
        }
        if host_revoked {
            return Err("host has been revoked; grant is invalid".to_string());
        }
        if grant.host_generation != current_generation {
            return Err("host generation mismatch; grant has been invalidated".to_string());
        }
        if grant.consumed {
            return Err("grant has already been consumed (replay rejected)".to_string());
        }
        if now_ms >= grant.expires_at_ms {
            return Err("grant has expired".to_string());
        }
        if !constant_time_eq(grant.nonce.as_bytes(), nonce.as_bytes()) {
            return Err("invalid grant nonce".to_string());
        }

        grant.consumed = true;
        Ok(())
    }

    /// Lists all paired hosts belonging to `tenant_id`.
    pub fn list_hosts(&self, tenant_id: Uuid) -> Vec<PairedHostIdentity> {
        let guard = self
            .state
            .read()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        guard
            .hosts
            .values()
            .filter(|h| h.tenant_id == tenant_id)
            .cloned()
            .collect()
    }

    /// Retrieves a single paired host owned by `tenant_id`, if present.
    pub fn get_host(&self, tenant_id: Uuid, host_id: Uuid) -> Option<PairedHostIdentity> {
        let guard = self
            .state
            .read()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        guard
            .hosts
            .get(&host_id)
            .filter(|h| h.tenant_id == tenant_id)
            .cloned()
    }
}

fn current_time_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn derive_grant_nonce(
    tenant_id: Uuid,
    host_id: Uuid,
    grant_id: Uuid,
    host_generation: u64,
    now_ms: u64,
) -> String {
    let mut hasher = Sha256::new();
    hasher.update(b"star-host-broker-grant-v1:");
    hasher.update(tenant_id.as_bytes());
    hasher.update(host_id.as_bytes());
    hasher.update(grant_id.as_bytes());
    hasher.update(host_generation.to_le_bytes());
    hasher.update(now_ms.to_le_bytes());
    hasher.update(Uuid::new_v4().as_bytes());
    let digest = hasher.finalize();
    let mut out = String::with_capacity(4 + digest.len() * 2);
    out.push_str("hbn_");
    for byte in digest {
        let _ = write!(&mut out, "{byte:02x}");
    }
    out
}

fn constant_time_eq(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    let mut diff: u8 = 0;
    for (&x, &y) in a.iter().zip(b.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pair_host_initializes_generation_and_active_state() {
        let registry = HostBrokerRegistry::new();
        let tenant = Uuid::new_v4();

        let host = registry.pair_host(tenant, "dev-workstation", HostRuntimeKind::WindowsSandbox);
        assert_eq!(host.tenant_id, tenant);
        assert_eq!(host.label, "dev-workstation");
        assert_eq!(host.runtime_kind, HostRuntimeKind::WindowsSandbox);
        assert_eq!(host.generation, 1);
        assert!(!host.revoked);
        assert!(host.paired_at_ms > 0);

        let fetched = registry.get_host(tenant, host.host_id);
        assert_eq!(fetched, Some(host));
    }

    #[test]
    fn allows_whitelisted_operations_and_rejects_arbitrary_shell_fail_closed() {
        let registry = HostBrokerRegistry::new();
        let tenant = Uuid::new_v4();
        let host = registry.pair_host(tenant, "sandbox-node", HostRuntimeKind::Docker);

        for op in ALLOWED_HOST_OPERATIONS {
            let grant = registry
                .issue_operation_grant(tenant, host.host_id, op, 60_000)
                .expect("allowlisted operation should be granted");
            assert_eq!(grant.operation, *op);
            assert_eq!(grant.host_generation, 1);
            assert!(!grant.consumed);
            assert!(grant.nonce.starts_with("hbn_"));
        }

        for disallowed in ["shell_exec", "arbitrary_cmd", "rm -rf /", "", "exec"] {
            let err = registry
                .issue_operation_grant(tenant, host.host_id, disallowed, 60_000)
                .expect_err("disallowed operation must be rejected fail-closed");
            assert!(
                err.contains("not permitted"),
                "unexpected error for {disallowed}: {err}"
            );
        }
    }

    #[test]
    fn verify_and_consume_grant_enforces_single_use_and_nonce_match() {
        let registry = HostBrokerRegistry::new();
        let tenant = Uuid::new_v4();
        let host = registry.pair_host(tenant, "multipass-vm", HostRuntimeKind::Multipass);

        let grant = registry
            .issue_operation_grant(tenant, host.host_id, "start_sandbox", 60_000)
            .expect("grant should be issued");

        // Wrong nonce fails without consuming the grant.
        let wrong_err = registry
            .verify_and_consume_grant(tenant, host.host_id, grant.grant_id, "hbn_wrong_nonce")
            .expect_err("wrong nonce must fail");
        assert!(wrong_err.contains("invalid grant nonce"));

        // Valid nonce succeeds once.
        registry
            .verify_and_consume_grant(tenant, host.host_id, grant.grant_id, &grant.nonce)
            .expect("first valid consumption should succeed");

        // Replaying the same grant + nonce must be rejected.
        let replay_err = registry
            .verify_and_consume_grant(tenant, host.host_id, grant.grant_id, &grant.nonce)
            .expect_err("replay must be rejected");
        assert!(replay_err.contains("replay"));
    }

    #[test]
    fn expired_grant_is_rejected() {
        let registry = HostBrokerRegistry::new();
        let tenant = Uuid::new_v4();
        let host = registry.pair_host(tenant, "local-dev", HostRuntimeKind::LocalPaired);

        let grant = registry
            .issue_operation_grant(tenant, host.host_id, "probe_capabilities", 0)
            .expect("zero-ttl grant should be issued");

        let err = registry
            .verify_and_consume_grant(tenant, host.host_id, grant.grant_id, &grant.nonce)
            .expect_err("expired grant must be rejected");
        assert!(err.contains("expired"));
    }

    #[test]
    fn revoke_host_increments_generation_and_invalidates_existing_grants() {
        let registry = HostBrokerRegistry::new();
        let tenant = Uuid::new_v4();
        let host = registry.pair_host(tenant, "paired-host", HostRuntimeKind::LocalPaired);

        let grant = registry
            .issue_operation_grant(tenant, host.host_id, "sync_prototype", 60_000)
            .expect("grant should be issued before revocation");

        let revoked = registry
            .revoke_host(tenant, host.host_id)
            .expect("revocation should succeed");
        assert!(revoked.revoked);
        assert_eq!(revoked.generation, host.generation + 1);

        // Existing grant issued under generation 1 must fail.
        let consume_err = registry
            .verify_and_consume_grant(tenant, host.host_id, grant.grant_id, &grant.nonce)
            .expect_err("grant from revoked host must be rejected");
        assert!(consume_err.contains("revoked"));

        // Issuing new grants on a revoked host must also fail.
        let issue_err = registry
            .issue_operation_grant(tenant, host.host_id, "sync_nema_presence", 60_000)
            .expect_err("issuing grant for revoked host must fail");
        assert!(issue_err.contains("revoked"));
    }

    #[test]
    fn enforces_strict_cross_tenant_isolation() {
        let registry = HostBrokerRegistry::new();
        let tenant_a = Uuid::new_v4();
        let tenant_b = Uuid::new_v4();

        let host_a = registry.pair_host(tenant_a, "tenant-a-host", HostRuntimeKind::Docker);
        let grant_a = registry
            .issue_operation_grant(tenant_a, host_a.host_id, "stop_sandbox", 60_000)
            .expect("tenant A should be able to issue grant");

        // Tenant B cannot see, revoke, issue, or consume on Tenant A's host.
        assert!(registry.list_hosts(tenant_b).is_empty());
        assert!(registry.get_host(tenant_b, host_a.host_id).is_none());

        let revoke_err = registry
            .revoke_host(tenant_b, host_a.host_id)
            .expect_err("tenant B must not revoke tenant A host");
        assert!(revoke_err.contains("cross-tenant"));

        let issue_err = registry
            .issue_operation_grant(tenant_b, host_a.host_id, "probe_capabilities", 60_000)
            .expect_err("tenant B must not issue grant on tenant A host");
        assert!(issue_err.contains("cross-tenant"));

        let consume_err = registry
            .verify_and_consume_grant(tenant_b, host_a.host_id, grant_a.grant_id, &grant_a.nonce)
            .expect_err("tenant B must not consume tenant A grant");
        assert!(consume_err.contains("cross-tenant"));

        // Tenant A can still consume its own grant cleanly.
        registry
            .verify_and_consume_grant(tenant_a, host_a.host_id, grant_a.grant_id, &grant_a.nonce)
            .expect("tenant A should still consume its valid grant");
    }
}
