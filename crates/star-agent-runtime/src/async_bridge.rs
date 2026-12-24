//! Thread-safe ECS-to-Async Runtime Coordinator Bridge (Lane N13.1).
//!
//! Wraps [`World`], [`InMemoryLifecycleManager`], [`Scheduler`], [`RuntimeModeManager`],
//! [`TenantRateLimiter`], [`InMemoryEventBus`], [`CheckpointStore`], and [`InMemoryObserver`]
//! behind `Arc<RwLock<...>>` so async/multi-threaded callers can drive ticks, admit agents,
//! enforce hybrid mode transitions, apply rate-limit/backpressure, and perform crash
//! checkpoint save/restore safely.

use std::collections::HashMap;
use std::fmt;
use std::sync::{Arc, RwLock};
use std::time::{Duration, Instant};

use crate::agent_state::{AgentState, AgentStateEnum};
use crate::agent_type::AgentType;
use crate::checkpoint::{CheckpointError, CheckpointStore, RuntimeCheckpoint};
use crate::components::Priority;
use crate::config::{ConfigError, RuntimeConfig};
use crate::ecs::World;
use crate::event::{AgentEvent, EventBus, EventType, InMemoryEventBus};
use crate::id::{AgentId, CheckpointId, TenantId};
use crate::identity::AgentIdentity;
use crate::lifecycle::{
    InMemoryLifecycleManager, LifecycleError, LifecycleState, LifecycleStateEnum,
};
use crate::metrics::{InMemoryObserver, Observer, RuntimeMetrics};
use crate::rate_limiter::{RateLimiterError, TenantRateLimiter};
use crate::runtime_mode::{RuntimeMode, RuntimeModeManager};
use crate::scheduler::{EnqueueOutcome, Scheduler, SchedulerError};

/// Configuration for [`RuntimeCoordinator`].
#[derive(Debug, Clone)]
pub struct CoordinatorConfig {
    /// Core runtime configuration (validated fail-closed on construction).
    pub runtime: RuntimeConfig,
    /// Per-round fair-share limit for Normal/Low/Background tasks.
    pub fair_share: usize,
    /// Per-tenant token bucket capacity.
    pub rate_limit_capacity: u32,
    /// Per-tenant token bucket refill rate (tokens per second).
    pub rate_limit_refill_per_sec: f64,
    /// Maximum number of checkpoints retained in [`CheckpointStore`].
    pub checkpoint_capacity: usize,
}

impl Default for CoordinatorConfig {
    fn default() -> Self {
        Self {
            runtime: RuntimeConfig::default(),
            fair_share: 2,
            rate_limit_capacity: 64,
            rate_limit_refill_per_sec: 32.0,
            checkpoint_capacity: 1024,
        }
    }
}

impl CoordinatorConfig {
    /// Builds a [`CoordinatorConfig`] from a [`RuntimeConfig`] using default bridge limits.
    pub fn from_runtime(runtime: RuntimeConfig) -> Self {
        Self {
            runtime,
            ..Self::default()
        }
    }
}

/// Errors returned by [`RuntimeCoordinator`].
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum CoordinatorError {
    /// Invalid [`RuntimeConfig`].
    InvalidConfig(ConfigError),
    /// Scheduler initialization failure.
    Scheduler(SchedulerError),
    /// Rate limiter initialization failure.
    RateLimiter(RateLimiterError),
    /// Checkpoint store failure.
    Checkpoint(CheckpointError),
    /// Lifecycle manager failure.
    Lifecycle(LifecycleError),
    /// Tenant exceeded its admission rate limit.
    RateLimited {
        /// Tenant that was rate-limited.
        tenant_id: TenantId,
    },
    /// Scheduler backpressure prevented admission.
    Backpressure(EnqueueOutcome),
    /// Target agent is not resident in [`World`].
    AgentNotFound(AgentId),
    /// Cross-tenant operation rejected.
    TenantMismatch {
        /// Tenant that requested the operation.
        expected: TenantId,
        /// Tenant that actually owns the agent/checkpoint.
        actual: TenantId,
    },
    /// Internal coordinator lock was poisoned.
    LockPoisoned,
}

impl fmt::Display for CoordinatorError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            CoordinatorError::InvalidConfig(e) => write!(f, "invalid runtime config: {e}"),
            CoordinatorError::Scheduler(e) => write!(f, "scheduler error: {e}"),
            CoordinatorError::RateLimiter(e) => write!(f, "rate limiter error: {e}"),
            CoordinatorError::Checkpoint(e) => write!(f, "checkpoint error: {e}"),
            CoordinatorError::Lifecycle(e) => write!(f, "lifecycle error: {e}"),
            CoordinatorError::RateLimited { tenant_id } => {
                write!(f, "tenant {tenant_id} rate limited")
            }
            CoordinatorError::Backpressure(outcome) => {
                write!(f, "admission rejected by backpressure: {outcome:?}")
            }
            CoordinatorError::AgentNotFound(id) => write!(f, "agent {id} not found"),
            CoordinatorError::TenantMismatch { expected, actual } => {
                write!(f, "tenant mismatch: caller {expected}, owner {actual}")
            }
            CoordinatorError::LockPoisoned => write!(f, "coordinator lock poisoned"),
        }
    }
}

impl std::error::Error for CoordinatorError {}

impl From<CheckpointError> for CoordinatorError {
    fn from(err: CheckpointError) -> Self {
        match err {
            CheckpointError::TenantMismatch { expected, actual } => {
                CoordinatorError::TenantMismatch { expected, actual }
            }
            other => CoordinatorError::Checkpoint(other),
        }
    }
}

/// Outcome of [`RuntimeCoordinator::spawn_and_admit`].
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AdmitOutcome {
    /// Admitted agent identifier.
    pub agent_id: AgentId,
    /// Scheduler enqueue result.
    pub enqueue_outcome: EnqueueOutcome,
    /// Current runtime mode after admission.
    pub mode: RuntimeMode,
}

/// Summary returned by [`RuntimeCoordinator::step_tick`].
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TickSummary {
    /// Monotonic tick number after this step.
    pub tick: u64,
    /// Number of agents dispatched into HOT during this tick.
    pub scheduled_count: usize,
    /// Current runtime mode after this tick.
    pub mode: RuntimeMode,
    /// Current HOT agent count.
    pub hot_count: usize,
    /// Current WARM agent count.
    pub warm_count: usize,
    /// Current COLD agent count.
    pub cold_count: usize,
    /// Optional stop reason from the scheduler (e.g., HOT slot full).
    pub stop_reason: Option<String>,
}

/// Lightweight per-agent summary returned by [`RuntimeCoordinator::list_agent_summaries`].
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AgentSummary {
    /// Agent identifier.
    pub agent_id: AgentId,
    /// Owning tenant identifier.
    pub tenant_id: TenantId,
    /// Agent SA type.
    pub agent_type: AgentType,
    /// Current lifecycle state.
    pub lifecycle_state: LifecycleStateEnum,
    /// Current execution state.
    pub agent_state: AgentStateEnum,
}

#[derive(Debug)]
struct CoordinatorInner {
    config: RuntimeConfig,
    world: World,
    lifecycle: InMemoryLifecycleManager,
    scheduler: Scheduler,
    mode_manager: RuntimeModeManager,
    rate_limiter: TenantRateLimiter,
    event_bus: InMemoryEventBus,
    checkpoints: CheckpointStore,
    observer: InMemoryObserver,
    base_instant: Instant,
    tick: u64,
    agent_types: HashMap<AgentId, AgentType>,
}

impl CoordinatorInner {
    fn instant_at(&self, now_ms: u64) -> Instant {
        self.base_instant + Duration::from_millis(now_ms)
    }

    fn sync_world_lifecycle(
        &mut self,
        agent_id: AgentId,
        new_state: LifecycleStateEnum,
        now: Instant,
    ) {
        if let Some(lc) = self.world.get_lifecycle_mut(agent_id) {
            lc.current = new_state;
            lc.last_active = now;
        }
    }
}

/// Thread-safe coordinator bridging ECS state, scheduling, mode switching, rate limiting,
/// event bus, metrics, and crash checkpoints.
#[derive(Debug, Clone)]
pub struct RuntimeCoordinator {
    inner: Arc<RwLock<CoordinatorInner>>,
}

impl RuntimeCoordinator {
    /// Creates a new [`RuntimeCoordinator`] after validating `config`.
    pub fn new(config: CoordinatorConfig) -> Result<Self, CoordinatorError> {
        config
            .runtime
            .validate()
            .map_err(CoordinatorError::InvalidConfig)?;

        let scheduler = Scheduler::from_runtime_config(&config.runtime, config.fair_share)
            .map_err(CoordinatorError::Scheduler)?;
        let mode_manager = RuntimeModeManager::new(config.runtime.runtime_mode.clone());
        let rate_limiter =
            TenantRateLimiter::new(config.rate_limit_capacity, config.rate_limit_refill_per_sec)
                .map_err(CoordinatorError::RateLimiter)?;
        let event_bus = InMemoryEventBus::new(config.runtime.mailbox_max_size);
        let checkpoints = CheckpointStore::new(config.checkpoint_capacity)?;

        let inner = CoordinatorInner {
            config: config.runtime,
            world: World::new(),
            lifecycle: InMemoryLifecycleManager::new(),
            scheduler,
            mode_manager,
            rate_limiter,
            event_bus,
            checkpoints,
            observer: InMemoryObserver::new(),
            base_instant: Instant::now(),
            tick: 0,
            agent_types: HashMap::new(),
        };

        Ok(Self {
            inner: Arc::new(RwLock::new(inner)),
        })
    }

    /// Admits a new agent into the runtime, enforcing per-tenant rate limits and scheduler
    /// backpressure before spawning into [`World`].
    pub fn spawn_and_admit(
        &self,
        identity: AgentIdentity,
        state: AgentState,
        now_ms: u64,
    ) -> Result<AdmitOutcome, CoordinatorError> {
        let mut inner = self
            .inner
            .write()
            .map_err(|_| CoordinatorError::LockPoisoned)?;
        let now = inner.instant_at(now_ms);
        let tenant_id = identity.tenant_id;
        let agent_id = identity.agent_id;

        if !inner.rate_limiter.acquire(tenant_id, 1, now) {
            inner.observer.inc_error();
            return Err(CoordinatorError::RateLimited { tenant_id });
        }

        let enqueue_outcome = inner
            .scheduler
            .enqueue_agent(agent_id, tenant_id, Priority::Normal);

        match &enqueue_outcome {
            EnqueueOutcome::Enqueued | EnqueueOutcome::EnqueuedAfterDropping { .. } => {}
            _ => {
                inner.observer.inc_error();
                return Err(CoordinatorError::Backpressure(enqueue_outcome));
            }
        }

        inner.agent_types.insert(agent_id, identity.agent_type);
        inner.world.spawn_agent(identity);
        inner.world.insert_component(agent_id, state);

        let mut lc = LifecycleState::with_timeouts(
            inner.config.hot_to_warm_timeout,
            inner.config.warm_to_cold_idle_timeout,
        );
        lc.restore(now);
        inner.world.insert_component(agent_id, lc.clone());
        inner.lifecycle.register(agent_id, lc);
        inner.event_bus.subscribe(agent_id);
        inner.event_bus.publish(AgentEvent::new(
            None,
            agent_id,
            tenant_id,
            EventType::SystemEvent,
        ));

        let resident = inner.world.resident_count();
        let mode = inner.mode_manager.decide(now, resident);

        Ok(AdmitOutcome {
            agent_id,
            enqueue_outcome,
            mode,
        })
    }

    /// Advances the runtime by one tick: schedules ready agents, sweeps idle lifecycles,
    /// and evaluates hybrid runtime mode transitions.
    pub fn step_tick(&self, now_ms: u64) -> Result<TickSummary, CoordinatorError> {
        let mut inner = self
            .inner
            .write()
            .map_err(|_| CoordinatorError::LockPoisoned)?;
        inner.tick += 1;
        let now = inner.instant_at(now_ms);

        let outcome = inner.scheduler.schedule();
        for task_id in &outcome.scheduled {
            let agent_id = AgentId(task_id.0);
            inner.observer.inc_dispatched();
            inner.observer.record_schedule_latency(0.0);

            if let Some(lc) = inner.world.get_lifecycle_mut(agent_id) {
                lc.activate(now);
            }
            if let Some(lc) = inner.lifecycle.get(agent_id).cloned() {
                let mut updated = lc;
                updated.activate(now);
                inner.lifecycle.register(agent_id, updated);
            }
            if let Some(st) = inner.world.get_state_mut(agent_id) {
                match st.current {
                    AgentStateEnum::Idle => {
                        st.transition(AgentStateEnum::Ready, now);
                        st.transition(AgentStateEnum::Scheduled, now);
                    }
                    AgentStateEnum::Ready => {
                        st.transition(AgentStateEnum::Scheduled, now);
                    }
                    AgentStateEnum::Suspended => {
                        st.resume(now);
                    }
                    _ => {}
                }
            }
        }

        let swept = inner.lifecycle.sweep_all(now);
        for (agent_id, new_state) in swept {
            if new_state != LifecycleStateEnum::Hot {
                inner.scheduler.release_agent(agent_id);
            }
            inner.sync_world_lifecycle(agent_id, new_state, now);
        }

        let resident = inner.world.resident_count();
        let mode = inner.mode_manager.decide(now, resident);
        let (hot_count, warm_count, cold_count) = inner.world.lifecycle_counts();

        Ok(TickSummary {
            tick: inner.tick,
            scheduled_count: outcome.scheduled.len(),
            mode,
            hot_count,
            warm_count,
            cold_count,
            stop_reason: outcome.reason,
        })
    }

    /// Drains an agent's active slot, transitions it to suspended/cold, and saves a
    /// tenant-isolated [`RuntimeCheckpoint`].
    pub fn drain_and_checkpoint(
        &self,
        tenant_id: TenantId,
        agent_id: AgentId,
        reason: impl Into<String>,
        now_ms: u64,
    ) -> Result<RuntimeCheckpoint, CoordinatorError> {
        let mut inner = self
            .inner
            .write()
            .map_err(|_| CoordinatorError::LockPoisoned)?;
        let now = inner.instant_at(now_ms);

        let owner = inner
            .world
            .get_identity(agent_id)
            .ok_or(CoordinatorError::AgentNotFound(agent_id))?
            .tenant_id;
        if owner != tenant_id {
            return Err(CoordinatorError::TenantMismatch {
                expected: tenant_id,
                actual: owner,
            });
        }

        let lifecycle_state = inner
            .world
            .get_lifecycle(agent_id)
            .map(|lc| lc.current)
            .unwrap_or(LifecycleStateEnum::Cold);
        let agent_state = inner
            .world
            .get_state(agent_id)
            .map(|st| st.current)
            .unwrap_or(AgentStateEnum::Idle);

        inner.scheduler.release_agent(agent_id);
        if let Some(st) = inner.world.get_state_mut(agent_id) {
            let _ = st.suspend(now);
        }
        inner.sync_world_lifecycle(agent_id, LifecycleStateEnum::Cold, now);

        let mut cold_lc = LifecycleState::with_timeouts(
            inner.config.hot_to_warm_timeout,
            inner.config.warm_to_cold_idle_timeout,
        );
        cold_lc.current = LifecycleStateEnum::Cold;
        cold_lc.last_active = now;
        inner.lifecycle.register(agent_id, cold_lc);

        let checkpoint = RuntimeCheckpoint {
            checkpoint_id: CheckpointId::new(),
            tenant_id,
            agent_id,
            lifecycle_state,
            agent_state,
            tick: inner.tick,
            created_ms: now_ms,
            reason: reason.into(),
        };
        inner.checkpoints.save(checkpoint.clone())?;
        Ok(checkpoint)
    }

    /// Restores an agent from a previously saved [`RuntimeCheckpoint`], enforcing strict
    /// `tenant_id` ownership.
    pub fn restore_from_checkpoint(
        &self,
        tenant_id: TenantId,
        checkpoint_id: CheckpointId,
    ) -> Result<RuntimeCheckpoint, CoordinatorError> {
        let mut inner = self
            .inner
            .write()
            .map_err(|_| CoordinatorError::LockPoisoned)?;
        let cp = inner.checkpoints.restore(tenant_id, checkpoint_id)?;
        let now = inner.instant_at(cp.created_ms);

        if inner.world.get_identity(cp.agent_id).is_none() {
            let agent_type = inner
                .agent_types
                .get(&cp.agent_id)
                .copied()
                .unwrap_or(AgentType::SA_N);
            let identity = AgentIdentity::with_id(cp.agent_id, cp.tenant_id, agent_type);
            inner.world.spawn_agent(identity);
        }

        let mut restored_state = AgentState::new();
        restored_state.current = cp.agent_state;
        restored_state.prev = cp.agent_state;
        restored_state.since = now;
        inner.world.insert_component(cp.agent_id, restored_state);

        let mut restored_lc = LifecycleState::with_timeouts(
            inner.config.hot_to_warm_timeout,
            inner.config.warm_to_cold_idle_timeout,
        );
        restored_lc.current = if cp.lifecycle_state == LifecycleStateEnum::Cold {
            LifecycleStateEnum::Warm
        } else {
            cp.lifecycle_state
        };
        restored_lc.last_active = now;
        inner
            .world
            .insert_component(cp.agent_id, restored_lc.clone());
        inner.lifecycle.register(cp.agent_id, restored_lc);
        inner.event_bus.subscribe(cp.agent_id);

        Ok(cp)
    }

    /// Returns a point-in-time [`RuntimeMetrics`] snapshot.
    pub fn snapshot_metrics(&self) -> Result<RuntimeMetrics, CoordinatorError> {
        let inner = self
            .inner
            .read()
            .map_err(|_| CoordinatorError::LockPoisoned)?;
        let mut metrics = RuntimeMetrics::default();
        let resident = inner.world.resident_count();
        let (hot, warm, cold) = inner.world.lifecycle_counts();

        metrics.logical_agent_count = resident;
        metrics.resident_agent_count = resident;
        metrics.hot_agent_count = hot;
        metrics.warm_agent_count = warm;
        metrics.cold_agent_count = cold;
        metrics.runtime_mode = match inner.mode_manager.get_mode() {
            RuntimeMode::Lightweight => "Lightweight",
            RuntimeMode::Ecs => "ECS",
        };
        metrics.ecs_switch_count = inner.mode_manager.switch_count();
        metrics.ready_queue_depth = inner.scheduler.ready_queue_depth();
        metrics.hot_slot_usage = inner.scheduler.hot_slot_usage();
        inner.observer.snapshot(&mut metrics);

        Ok(metrics)
    }

    /// Lists summaries for all resident agents owned by `tenant_id`.
    pub fn list_agent_summaries(
        &self,
        tenant_id: TenantId,
    ) -> Result<Vec<AgentSummary>, CoordinatorError> {
        let inner = self
            .inner
            .read()
            .map_err(|_| CoordinatorError::LockPoisoned)?;
        let mut out = Vec::new();
        for agent_id in inner.world.agent_ids() {
            let Some(identity) = inner.world.get_identity(agent_id) else {
                continue;
            };
            if identity.tenant_id != tenant_id {
                continue;
            }
            let lifecycle_state = inner
                .world
                .get_lifecycle(agent_id)
                .map(|lc| lc.current)
                .unwrap_or(LifecycleStateEnum::Cold);
            let agent_state = inner
                .world
                .get_state(agent_id)
                .map(|st| st.current)
                .unwrap_or(AgentStateEnum::Idle);
            out.push(AgentSummary {
                agent_id,
                tenant_id,
                agent_type: identity.agent_type,
                lifecycle_state,
                agent_state,
            });
        }
        Ok(out)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::backpressure::{BackpressureError, OverflowPolicy};
    use crate::runtime_mode::RuntimeModeConfig;

    #[test]
    fn hybrid_mode_switches_with_hysteresis_and_stable_duration() {
        let mut runtime = RuntimeConfig::default();
        runtime.runtime_mode = RuntimeModeConfig {
            ecs_enable_threshold: 12,
            ecs_disable_threshold: 8,
            ecs_enable_stable_duration: Duration::from_secs(30),
            ecs_disable_stable_duration: Duration::from_secs(300),
        };
        let coord = RuntimeCoordinator::new(CoordinatorConfig::from_runtime(runtime)).unwrap();
        let tenant = TenantId::new();

        // Admit 12 agents at t=0: enters stable window, still Lightweight.
        for _ in 0..12 {
            let outcome = coord
                .spawn_and_admit(
                    AgentIdentity::new(tenant, AgentType::SA01),
                    AgentState::new(),
                    0,
                )
                .unwrap();
            assert_eq!(outcome.mode, RuntimeMode::Lightweight);
        }

        // At t=29_000ms (< 30s), still Lightweight.
        let s1 = coord.step_tick(29_000).unwrap();
        assert_eq!(s1.mode, RuntimeMode::Lightweight);

        // At t=30_000ms (>= 30s), switches to ECS.
        let s2 = coord.step_tick(30_000).unwrap();
        assert_eq!(s2.mode, RuntimeMode::Ecs);

        let metrics = coord.snapshot_metrics().unwrap();
        assert_eq!(metrics.runtime_mode, "ECS");
        assert_eq!(metrics.ecs_switch_count, 1);
        assert_eq!(metrics.resident_agent_count, 12);
    }

    #[test]
    fn rate_limit_and_backpressure_reject_excess_admissions() {
        // 1) Rate limit test
        let cfg = CoordinatorConfig {
            rate_limit_capacity: 2,
            rate_limit_refill_per_sec: 0.0,
            ..CoordinatorConfig::default()
        };
        let coord = RuntimeCoordinator::new(cfg).unwrap();
        let tenant_a = TenantId::new();
        let tenant_b = TenantId::new();

        coord
            .spawn_and_admit(
                AgentIdentity::new(tenant_a, AgentType::SA02),
                AgentState::new(),
                10,
            )
            .unwrap();
        coord
            .spawn_and_admit(
                AgentIdentity::new(tenant_a, AgentType::SA02),
                AgentState::new(),
                10,
            )
            .unwrap();

        let err = coord
            .spawn_and_admit(
                AgentIdentity::new(tenant_a, AgentType::SA02),
                AgentState::new(),
                10,
            )
            .unwrap_err();
        assert_eq!(
            err,
            CoordinatorError::RateLimited {
                tenant_id: tenant_a
            }
        );

        // Tenant B has an independent bucket.
        coord
            .spawn_and_admit(
                AgentIdentity::new(tenant_b, AgentType::SA02),
                AgentState::new(),
                10,
            )
            .unwrap();

        // 2) Backpressure test (max_queue_size = 1, Reject policy)
        let mut bp_runtime = RuntimeConfig::default();
        bp_runtime.max_queue_size = 1;
        bp_runtime.overflow_policy = OverflowPolicy::Reject;
        let bp_coord =
            RuntimeCoordinator::new(CoordinatorConfig::from_runtime(bp_runtime)).unwrap();

        bp_coord
            .spawn_and_admit(
                AgentIdentity::new(tenant_a, AgentType::SA01),
                AgentState::new(),
                0,
            )
            .unwrap();
        let bp_err = bp_coord
            .spawn_and_admit(
                AgentIdentity::new(tenant_a, AgentType::SA01),
                AgentState::new(),
                0,
            )
            .unwrap_err();
        assert_eq!(
            bp_err,
            CoordinatorError::Backpressure(EnqueueOutcome::Rejected(
                BackpressureError::QueueFull { current: 1, max: 1 }
            ))
        );
    }

    #[test]
    fn drain_checkpoint_restore_and_cross_tenant_isolation() {
        let coord = RuntimeCoordinator::new(CoordinatorConfig::default()).unwrap();
        let tenant_a = TenantId::new();
        let tenant_b = TenantId::new();

        let admit = coord
            .spawn_and_admit(
                AgentIdentity::new(tenant_a, AgentType::SA06),
                AgentState::new(),
                0,
            )
            .unwrap();
        let tick_summary = coord.step_tick(100).unwrap();
        assert_eq!(tick_summary.scheduled_count, 1);
        assert_eq!(tick_summary.hot_count, 1);

        // Cross-tenant drain must be rejected.
        let cross_drain = coord
            .drain_and_checkpoint(tenant_b, admit.agent_id, "hijack", 200)
            .unwrap_err();
        assert_eq!(
            cross_drain,
            CoordinatorError::TenantMismatch {
                expected: tenant_b,
                actual: tenant_a,
            }
        );

        // Owner drain succeeds and records Hot/Scheduled snapshot.
        let cp = coord
            .drain_and_checkpoint(tenant_a, admit.agent_id, "crash_recovery", 200)
            .unwrap();
        assert_eq!(cp.lifecycle_state, LifecycleStateEnum::Hot);
        assert_eq!(cp.agent_state, AgentStateEnum::Scheduled);

        // Cross-tenant restore must fail.
        let cross_restore = coord
            .restore_from_checkpoint(tenant_b, cp.checkpoint_id)
            .unwrap_err();
        assert_eq!(
            cross_restore,
            CoordinatorError::TenantMismatch {
                expected: tenant_b,
                actual: tenant_a,
            }
        );

        // Owner restore succeeds and transitions Cold -> Warm.
        let restored = coord
            .restore_from_checkpoint(tenant_a, cp.checkpoint_id)
            .unwrap();
        assert_eq!(restored.checkpoint_id, cp.checkpoint_id);

        let a_summaries = coord.list_agent_summaries(tenant_a).unwrap();
        assert_eq!(a_summaries.len(), 1);
        assert_eq!(a_summaries[0].agent_state, AgentStateEnum::Scheduled);
        assert!(coord.list_agent_summaries(tenant_b).unwrap().is_empty());
    }

    #[test]
    fn coordinator_is_thread_safe_across_concurrent_threads() {
        let coord = RuntimeCoordinator::new(CoordinatorConfig::default()).unwrap();
        let mut handles = Vec::new();
        for i in 0..4u64 {
            let c = coord.clone();
            handles.push(std::thread::spawn(move || {
                let tenant = TenantId::new();
                let id = AgentIdentity::new(tenant, AgentType::SA09);
                c.spawn_and_admit(id, AgentState::new(), i * 10).unwrap();
            }));
        }
        for h in handles {
            h.join().unwrap();
        }
        let tick = coord.step_tick(100).unwrap();
        assert_eq!(tick.scheduled_count, 4);
        assert_eq!(coord.snapshot_metrics().unwrap().resident_agent_count, 4);
    }
}
