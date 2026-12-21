//! Bounded, tenant-isolated checkpoint store for crash recovery (P3-D).
//!
//! Enforces:
//! - Bounded capacity (`max_entries >= 1`) with LRU/FIFO eviction when full.
//! - Strict `tenant_id` isolation on `save`, `latest_for_agent`, `list_for_tenant`, and `restore`.

use std::collections::{HashMap, VecDeque};
use std::fmt;

use crate::agent_state::AgentStateEnum;
use crate::id::{AgentId, CheckpointId, TenantId};
use crate::lifecycle::LifecycleStateEnum;

/// Errors returned by [`CheckpointStore`].
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum CheckpointError {
    /// `max_entries` must be >= 1 (bounded everything, no unbounded growth).
    ZeroCapacity,
    /// Requested checkpoint does not exist (or was evicted).
    NotFound(CheckpointId),
    /// Cross-tenant access is forbidden.
    TenantMismatch {
        /// Tenant that requested the operation.
        expected: TenantId,
        /// Tenant that actually owns the checkpoint.
        actual: TenantId,
    },
}

impl fmt::Display for CheckpointError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            CheckpointError::ZeroCapacity => {
                write!(f, "checkpoint store capacity must be >= 1")
            }
            CheckpointError::NotFound(id) => write!(f, "checkpoint {id} not found"),
            CheckpointError::TenantMismatch { expected, actual } => write!(
                f,
                "tenant mismatch: caller {expected} cannot access checkpoint owned by {actual}"
            ),
        }
    }
}

impl std::error::Error for CheckpointError {}

/// Serializable runtime snapshot for a single agent at a specific tick.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RuntimeCheckpoint {
    /// Unique checkpoint identifier.
    pub checkpoint_id: CheckpointId,
    /// Owning tenant identifier.
    pub tenant_id: TenantId,
    /// Agent identifier.
    pub agent_id: AgentId,
    /// Lifecycle state at the time of checkpointing.
    pub lifecycle_state: LifecycleStateEnum,
    /// Agent execution state at the time of checkpointing.
    pub agent_state: AgentStateEnum,
    /// Runtime tick counter when the checkpoint was taken.
    pub tick: u64,
    /// Creation timestamp in milliseconds since coordinator epoch/epoch.
    pub created_ms: u64,
    /// Human-readable reason for the checkpoint (e.g., `"drain"`, `"crash_recovery"`).
    pub reason: String,
}

/// Bounded, tenant-isolated in-memory checkpoint store with LRU eviction.
#[derive(Debug)]
pub struct CheckpointStore {
    max_entries: usize,
    entries: HashMap<CheckpointId, RuntimeCheckpoint>,
    order: VecDeque<CheckpointId>,
}

impl CheckpointStore {
    /// Creates a new bounded [`CheckpointStore`] with capacity `max_entries`.
    pub fn new(max_entries: usize) -> Result<Self, CheckpointError> {
        if max_entries == 0 {
            return Err(CheckpointError::ZeroCapacity);
        }
        Ok(Self {
            max_entries,
            entries: HashMap::with_capacity(max_entries),
            order: VecDeque::with_capacity(max_entries),
        })
    }

    /// Maximum number of checkpoints retained before LRU eviction.
    pub fn capacity(&self) -> usize {
        self.max_entries
    }

    /// Current number of stored checkpoints.
    pub fn len(&self) -> usize {
        self.entries.len()
    }

    /// Returns `true` if the store contains no checkpoints.
    pub fn is_empty(&self) -> bool {
        self.entries.is_empty()
    }

    fn touch(&mut self, id: CheckpointId) {
        if let Some(pos) = self.order.iter().position(|existing| *existing == id) {
            self.order.remove(pos);
        }
        self.order.push_back(id);
    }

    /// Saves a [`RuntimeCheckpoint`], evicting the least-recently-used entry if full.
    ///
    /// Returns `Err(CheckpointError::TenantMismatch)` if a checkpoint with the same
    /// [`CheckpointId`] already exists under a different `tenant_id`.
    pub fn save(&mut self, checkpoint: RuntimeCheckpoint) -> Result<CheckpointId, CheckpointError> {
        let id = checkpoint.checkpoint_id;
        if let Some(existing) = self.entries.get(&id) {
            if existing.tenant_id != checkpoint.tenant_id {
                return Err(CheckpointError::TenantMismatch {
                    expected: checkpoint.tenant_id,
                    actual: existing.tenant_id,
                });
            }
            self.entries.insert(id, checkpoint);
            self.touch(id);
            return Ok(id);
        }

        if self.entries.len() >= self.max_entries {
            if let Some(evict_id) = self.order.pop_front() {
                self.entries.remove(&evict_id);
            }
        }

        self.entries.insert(id, checkpoint);
        self.order.push_back(id);
        Ok(id)
    }

    /// Returns the most recent checkpoint for `(tenant_id, agent_id)`, if any.
    ///
    /// Strictly isolated to `tenant_id`; checkpoints belonging to other tenants are invisible.
    pub fn latest_for_agent(
        &self,
        tenant_id: TenantId,
        agent_id: AgentId,
    ) -> Option<&RuntimeCheckpoint> {
        self.order
            .iter()
            .rev()
            .filter_map(|id| self.entries.get(id))
            .find(|cp| cp.tenant_id == tenant_id && cp.agent_id == agent_id)
    }

    /// Lists all checkpoints owned by `tenant_id` in recency order (oldest to newest).
    pub fn list_for_tenant(&self, tenant_id: TenantId) -> Vec<&RuntimeCheckpoint> {
        self.order
            .iter()
            .filter_map(|id| self.entries.get(id))
            .filter(|cp| cp.tenant_id == tenant_id)
            .collect()
    }

    /// Restores a checkpoint by ID, enforcing strict `tenant_id` ownership.
    ///
    /// Updates LRU recency on success.
    pub fn restore(
        &mut self,
        tenant_id: TenantId,
        checkpoint_id: CheckpointId,
    ) -> Result<RuntimeCheckpoint, CheckpointError> {
        let cp = self
            .entries
            .get(&checkpoint_id)
            .ok_or(CheckpointError::NotFound(checkpoint_id))?;
        if cp.tenant_id != tenant_id {
            return Err(CheckpointError::TenantMismatch {
                expected: tenant_id,
                actual: cp.tenant_id,
            });
        }
        let cloned = cp.clone();
        self.touch(checkpoint_id);
        Ok(cloned)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn make_checkpoint(
        tenant_id: TenantId,
        agent_id: AgentId,
        tick: u64,
        reason: &str,
    ) -> RuntimeCheckpoint {
        RuntimeCheckpoint {
            checkpoint_id: CheckpointId::new(),
            tenant_id,
            agent_id,
            lifecycle_state: LifecycleStateEnum::Warm,
            agent_state: AgentStateEnum::Suspended,
            tick,
            created_ms: tick * 100,
            reason: reason.to_string(),
        }
    }

    #[test]
    fn zero_capacity_is_rejected() {
        assert_eq!(
            CheckpointStore::new(0).unwrap_err(),
            CheckpointError::ZeroCapacity
        );
    }

    #[test]
    fn bounded_eviction_evicts_oldest_and_respects_lru_touch() {
        let mut store = CheckpointStore::new(2).unwrap();
        let tenant = TenantId::new();
        let agent = AgentId::new();

        let cp1 = make_checkpoint(tenant, agent, 1, "first");
        let cp2 = make_checkpoint(tenant, agent, 2, "second");
        let cp3 = make_checkpoint(tenant, agent, 3, "third");

        let id1 = store.save(cp1).unwrap();
        let id2 = store.save(cp2).unwrap();

        // Touch id1 via restore so id2 becomes least-recently-used.
        assert_eq!(store.restore(tenant, id1).unwrap().tick, 1);

        let id3 = store.save(cp3).unwrap();
        assert_eq!(store.len(), 2);

        // id2 should have been evicted; id1 and id3 remain.
        assert_eq!(
            store.restore(tenant, id2).unwrap_err(),
            CheckpointError::NotFound(id2)
        );
        assert_eq!(store.restore(tenant, id1).unwrap().tick, 1);
        assert_eq!(store.restore(tenant, id3).unwrap().tick, 3);
    }

    #[test]
    fn cross_tenant_isolation_is_enforced_on_all_operations() {
        let mut store = CheckpointStore::new(4).unwrap();
        let tenant_a = TenantId::new();
        let tenant_b = TenantId::new();
        let shared_agent = AgentId::new();

        let cp_a = make_checkpoint(tenant_a, shared_agent, 10, "a-drain");
        let cp_a_id = store.save(cp_a.clone()).unwrap();

        // Cross-tenant restore must fail with TenantMismatch.
        assert_eq!(
            store.restore(tenant_b, cp_a_id).unwrap_err(),
            CheckpointError::TenantMismatch {
                expected: tenant_b,
                actual: tenant_a,
            }
        );

        // Cross-tenant overwrite with same CheckpointId must fail with TenantMismatch.
        let mut spoofed = make_checkpoint(tenant_b, shared_agent, 20, "spoof");
        spoofed.checkpoint_id = cp_a_id;
        assert_eq!(
            store.save(spoofed).unwrap_err(),
            CheckpointError::TenantMismatch {
                expected: tenant_b,
                actual: tenant_a,
            }
        );

        // latest_for_agent and list_for_tenant are strictly scoped to caller tenant.
        assert!(store.latest_for_agent(tenant_b, shared_agent).is_none());
        assert!(store.list_for_tenant(tenant_b).is_empty());
        assert_eq!(
            store
                .latest_for_agent(tenant_a, shared_agent)
                .unwrap()
                .checkpoint_id,
            cp_a_id
        );
        assert_eq!(store.list_for_tenant(tenant_a).len(), 1);
    }
}
