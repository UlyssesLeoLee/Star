/*
@cypher schema=1 source_sha256=3f4ac2f2084f40aded3919a124a43482d3455c1f19f8d4e7251c7c42db5f6d4f
MERGE (self:File {path:"crates/star-agent-runtime/src/scheduler.rs"})
MERGE (self)-[:IMPORTS]->(:File {path:"crates/star-agent-runtime/src/backpressure.rs"})
MERGE (self)-[:IMPORTS]->(:File {path:"crates/star-agent-runtime/src/components.rs"})
MERGE (self)-[:IMPORTS]->(:File {path:"crates/star-agent-runtime/src/config.rs"})
MERGE (self)-[:IMPORTS]->(:File {path:"crates/star-agent-runtime/src/id.rs"})
MERGE (scheduler:Symbol {id:"crates/star-agent-runtime/src/scheduler.rs::Scheduler", kind:"struct"})
MERGE (self)-[:DEFINES]->(scheduler)
MERGE (scheduler_error:Symbol {id:"crates/star-agent-runtime/src/scheduler.rs::SchedulerError", kind:"enum"})
MERGE (self)-[:DEFINES]->(scheduler_error)
MERGE (enqueue_outcome:Symbol {id:"crates/star-agent-runtime/src/scheduler.rs::EnqueueOutcome", kind:"enum"})
MERGE (self)-[:DEFINES]->(enqueue_outcome)
MERGE (scheduler)-[:USES_TYPE]->(:Symbol {id:"crates/star-agent-runtime/src/backpressure.rs::Backpressure", kind:"struct"})
MERGE (scheduler)-[:USES_TYPE]->(:Symbol {id:"crates/star-agent-runtime/src/backpressure.rs::BackpressureDecision", kind:"enum"})
MERGE (scheduler)-[:USES_TYPE]->(:Symbol {id:"crates/star-agent-runtime/src/backpressure.rs::OverflowPolicy", kind:"enum"})
MERGE (scheduler)-[:USES_TYPE]->(:Symbol {id:"crates/star-agent-runtime/src/config.rs::RuntimeConfig", kind:"struct"})
MERGE (scheduler)-[:USES_TYPE]->(enqueue_outcome)
MERGE (scheduler_error)-[:USES_TYPE]->(:Symbol {id:"crates/star-agent-runtime/src/config.rs::ConfigError", kind:"struct"})
MERGE (scheduler_error)-[:USES_TYPE]->(:Symbol {id:"crates/star-agent-runtime/src/backpressure.rs::BackpressureError", kind:"enum"})
MERGE (enqueue_outcome)-[:USES_TYPE]->(:Symbol {id:"crates/star-agent-runtime/src/backpressure.rs::BackpressureError", kind:"enum"})
MERGE (tests:Symbol {id:"crates/star-agent-runtime/src/scheduler.rs::tests", kind:"module"})
MERGE (self)-[:DEFINES]->(tests)
MERGE (tests)-[:TESTS]->(scheduler)
@endcypher
*/
//! Scheduler — Ready Queue + Priority + Fairness + HOT Slot (per SRS §42-§44
//! + 03-DD §6.1/§6.4)。
//!
//! 算法 (per 03-DD §6.1): Ready Queue 按 (priority ASC, seq ASC) 取;
//! Critical/High 立即调度, Normal/Low/Background per-tenant round-robin
//! fair share (per SRS §57, 防 Background 饿死 + 防单 tenant 占满);
//! HOT Slot (per 03-DD §6.4): hot_count < max_hot_agents, 否则排队等待。

use std::cmp::Ordering;
use std::collections::{BinaryHeap, HashMap, HashSet};
use std::fmt;
use std::time::Instant;

use crate::backpressure::{Backpressure, BackpressureDecision, BackpressureError, OverflowPolicy};
use crate::components::Priority;
use crate::config::{ConfigError, RuntimeConfig};
use crate::id::{AgentId, TaskId, TenantId};

/// Ready Queue 条目 (per 03-DD §6.1 fair_key)。
#[derive(Debug, Clone, PartialEq, Eq)]
struct ReadyEntry {
    priority: Priority,
    seq: u64,
    task_id: TaskId,
    tenant_id: TenantId,
}

impl Ord for ReadyEntry {
    /// max-heap: 更优先 (数值更小) 的排在前面。
    fn cmp(&self, other: &Self) -> Ordering {
        other
            .priority
            .cmp(&self.priority)
            .then(other.seq.cmp(&self.seq))
    }
}

impl PartialOrd for ReadyEntry {
    fn partial_cmp(&self, other: &Self) -> Option<Ordering> {
        Some(self.cmp(other))
    }
}

/// Scheduler 错误。
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum SchedulerError {
    /// max_hot_agents 必须 >= 1 (per SRS §30, 禁止无 HOT 上限)。
    ZeroHotLimit,
    /// 未知 task。
    UnknownTask(TaskId),
    /// RuntimeConfig 校验失败。
    InvalidRuntimeConfig(ConfigError),
    /// Backpressure 配置非法。
    InvalidBackpressureConfig(BackpressureError),
}

impl fmt::Display for SchedulerError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            SchedulerError::ZeroHotLimit => write!(f, "max_hot_agents 必须 >= 1"),
            SchedulerError::UnknownTask(id) => write!(f, "未知 task {id}"),
            SchedulerError::InvalidRuntimeConfig(error) => {
                write!(f, "RuntimeConfig 校验失败: {error}")
            }
            SchedulerError::InvalidBackpressureConfig(error) => {
                write!(f, "Backpressure 配置非法: {error}")
            }
        }
    }
}

impl std::error::Error for SchedulerError {}

/// Ready Queue 入队结果。
///
/// `Deferred` 和 `PersistRequired` 表示任务没有进入内存队列：调用方须按
/// 返回策略延迟重试或交给持久化/DLQ owner；Scheduler 不伪称已完成这些动作。
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum EnqueueOutcome {
    /// 任务已入队。
    Enqueued,
    /// 同一 task 已在 Ready Queue 中。
    AlreadyQueued,
    /// 同一 task 已处于 HOT。
    AlreadyHot,
    /// Backpressure 策略拒绝入队。
    Rejected(BackpressureError),
    /// 任务未入队；调用方在此时长后重试。
    Deferred(std::time::Duration),
    /// 任务未入队；调用方须先交由持久化/DLQ owner。
    PersistRequired,
    /// 低优先级队列项被移除后，新任务已入队。
    EnqueuedAfterDropping {
        /// 为新任务腾出空间而移除的 Ready Queue 任务。
        dropped_task_ids: Vec<TaskId>,
    },
    /// 新任务自身优先级不高于队列中将被驱逐的项，因此本次入队被丢弃。
    DroppedIncoming {
        /// 未入队的新任务。
        task_id: TaskId,
    },
}

/// 一轮调度结果 (per 03-DD §6.1)。
#[derive(Debug, Default, Clone)]
pub struct ScheduleOutcome {
    /// 本轮进入 HOT 的 task。
    pub scheduled: Vec<TaskId>,
    /// 停止原因 (HOT 满 / fair share 重排)。
    pub reason: Option<String>,
}

/// Agent Ready Queue + Priority + Fairness + HOT Slot (per SRS §42-§44)。
#[derive(Debug)]
pub struct Scheduler {
    max_hot_agents: usize,
    fair_share: usize,
    seq: u64,
    ready: BinaryHeap<ReadyEntry>,
    queued: HashSet<TaskId>,
    backpressure: Backpressure,
    hot: HashSet<TaskId>,
    hot_since: HashMap<TaskId, Instant>,
    tenant_turn: HashMap<TenantId, usize>,
}

impl Scheduler {
    /// 新建。保留旧构造签名，并采用 `RuntimeConfig::default()` 的队列上限和溢出策略。
    pub fn new(max_hot_agents: usize, fair_share: usize) -> Result<Self, SchedulerError> {
        let defaults = RuntimeConfig::default();
        Self::with_limits(
            max_hot_agents,
            fair_share,
            defaults.max_queue_size,
            defaults.overflow_policy,
        )
    }

    /// 从完整 RuntimeConfig 创建调度器；非法资源配置 fail-closed。
    pub fn from_runtime_config(
        config: &RuntimeConfig,
        fair_share: usize,
    ) -> Result<Self, SchedulerError> {
        config
            .validate()
            .map_err(SchedulerError::InvalidRuntimeConfig)?;
        Self::with_limits(
            config.max_hot_agents,
            fair_share,
            config.max_queue_size,
            config.overflow_policy,
        )
    }

    fn with_limits(
        max_hot_agents: usize,
        fair_share: usize,
        max_queue_size: usize,
        overflow_policy: OverflowPolicy,
    ) -> Result<Self, SchedulerError> {
        if max_hot_agents == 0 {
            return Err(SchedulerError::ZeroHotLimit);
        }
        let backpressure = Backpressure::with_policy(max_queue_size, overflow_policy)
            .map_err(SchedulerError::InvalidBackpressureConfig)?;
        Ok(Self {
            max_hot_agents,
            fair_share,
            seq: 0,
            ready: BinaryHeap::new(),
            queued: HashSet::new(),
            backpressure,
            hot: HashSet::new(),
            hot_since: HashMap::new(),
            tenant_turn: HashMap::new(),
        })
    }

    /// 默认 fair_share = 2。
    pub fn with_default_fair_share(max_hot_agents: usize) -> Result<Self, SchedulerError> {
        Self::new(max_hot_agents, 2)
    }

    /// Ready Queue 上限。
    pub fn max_queue_size(&self) -> usize {
        self.backpressure.max_size()
    }

    /// 任务入 Ready Queue。所有溢出策略都返回显式结果且不突破队列上限。
    pub fn enqueue_ready(
        &mut self,
        task_id: TaskId,
        tenant_id: TenantId,
        priority: Priority,
    ) -> EnqueueOutcome {
        if self.hot.contains(&task_id) {
            return EnqueueOutcome::AlreadyHot;
        }
        if self.queued.contains(&task_id) {
            return EnqueueOutcome::AlreadyQueued;
        }
        self.seq += 1;
        let entry = ReadyEntry {
            priority,
            seq: self.seq,
            task_id,
            tenant_id,
        };
        match self.backpressure.await_slot(self.ready.len()) {
            Ok(BackpressureDecision::Proceed) => {
                self.push_ready(entry);
                EnqueueOutcome::Enqueued
            }
            Ok(BackpressureDecision::Delay(delay)) => EnqueueOutcome::Deferred(delay),
            Ok(BackpressureDecision::Persist) => EnqueueOutcome::PersistRequired,
            Ok(BackpressureDecision::DropLow(count)) => self.enqueue_with_drop_low(entry, count),
            Err(error) => EnqueueOutcome::Rejected(error),
        }
    }

    fn push_ready(&mut self, entry: ReadyEntry) {
        self.queued.insert(entry.task_id);
        self.ready.push(entry);
    }

    fn enqueue_with_drop_low(&mut self, entry: ReadyEntry, count: usize) -> EnqueueOutcome {
        let mut lowest_first: Vec<ReadyEntry> = self.ready.iter().cloned().collect();
        lowest_first.sort_by(worst_first);
        let count = count.max(1).min(lowest_first.len());
        let lowest_to_drop = &lowest_first[..count];
        // Equal priority keeps the already queued task: the incoming task is later in FIFO order.
        if lowest_to_drop
            .last()
            .is_some_and(|lowest| entry.priority >= lowest.priority)
        {
            return EnqueueOutcome::DroppedIncoming {
                task_id: entry.task_id,
            };
        }

        let dropped_task_ids = self.drop_low_priority(count);
        self.push_ready(entry);
        EnqueueOutcome::EnqueuedAfterDropping { dropped_task_ids }
    }

    /// Ready Queue 深度 (per SRS §74 ready_queue_depth)。
    pub fn ready_queue_depth(&self) -> usize {
        self.ready.len()
    }

    /// HOT 槽位可用 (per 03-DD §6.4 check_hot_slot_available)。
    pub fn hot_slot_available(&self) -> bool {
        self.hot.len() < self.max_hot_agents
    }

    /// HOT 数量。
    pub fn hot_count(&self) -> usize {
        self.hot.len()
    }

    /// HOT 槽位使用率 0.0-1.0 (per SRS §74 hot_slot_usage)。
    pub fn hot_slot_usage(&self) -> f64 {
        self.hot.len() as f64 / self.max_hot_agents as f64
    }

    /// agent_wait_time (per SRS §74)。
    pub fn agent_wait_time(&self, task_id: TaskId) -> Option<std::time::Duration> {
        self.hot_since.get(&task_id).map(|since| since.elapsed())
    }

    /// 释放 HOT 槽位 (完成/失败时调用)。
    pub fn release_hot(&mut self, task_id: TaskId) {
        self.hot.remove(&task_id);
        self.hot_since.remove(&task_id);
    }

    /// 溢出策略 DropLow (per 03-DD §6.3): 丢最低优先级。
    pub fn drop_low_priority(&mut self, count: usize) -> Vec<TaskId> {
        // 重建堆：优先丢最低优先级；同优先级时优先丢较晚入队项。
        let mut all: Vec<ReadyEntry> = self.ready.drain().collect();
        all.sort_by(worst_first);
        let dropped: Vec<TaskId> = all.iter().take(count).map(|e| e.task_id).collect();
        let keep: Vec<ReadyEntry> = all.into_iter().skip(count).collect();
        for task_id in &dropped {
            self.queued.remove(task_id);
        }
        self.ready = keep.into();
        dropped
    }

    /// 清空 Ready Queue, 返回未调度 (deferred) task id。
    pub fn drain_deferred(&mut self) -> Vec<TaskId> {
        let out: Vec<TaskId> = self.ready.iter().map(|e| e.task_id).collect();
        self.ready.clear();
        self.queued.clear();
        out
    }

    fn fair_ok(&self, entry: &ReadyEntry) -> bool {
        if entry.priority <= Priority::High {
            return true; // Critical/High 立即调度 (per 03-DD §6.1)
        }
        self.tenant_turn.get(&entry.tenant_id).copied().unwrap_or(0) < self.fair_share
    }

    /// 执行一轮调度 (per 03-DD §6.1)。每轮 fair share 重置。
    pub fn schedule(&mut self) -> ScheduleOutcome {
        self.tenant_turn.clear();
        let mut outcome = ScheduleOutcome::default();
        let mut deferred_once: HashSet<TaskId> = HashSet::new();
        while let Some(entry) = self.ready.pop() {
            if !self.hot_slot_available() {
                outcome.reason = Some(format!(
                    "HotSlotFull ({}/{})",
                    self.hot.len(),
                    self.max_hot_agents
                ));
                self.ready.push(entry); // 放回, 等下轮
                break;
            }
            if !self.fair_ok(&entry) {
                // Re-enqueue at tail (per 03-DD §6.1), 二次碰到即停
                if !deferred_once.insert(entry.task_id) {
                    self.ready.push(entry);
                    break;
                }
                self.ready.push(entry);
                continue;
            }
            self.queued.remove(&entry.task_id);
            if entry.priority > Priority::High {
                // 只有 Normal/Low/Background 计入 fair 份额
                let turn = self.tenant_turn.entry(entry.tenant_id).or_insert(0);
                *turn += 1;
            }
            self.hot.insert(entry.task_id);
            self.hot_since.insert(entry.task_id, Instant::now());
            outcome.scheduled.push(entry.task_id);
        }
        outcome
    }

    /// Agent 语义别名: 用 AgentId 当 TaskId 调度 (L1 ECS 场景)。
    pub fn enqueue_agent(
        &mut self,
        agent_id: AgentId,
        tenant_id: TenantId,
        priority: Priority,
    ) -> EnqueueOutcome {
        self.enqueue_ready(TaskId(agent_id.0), tenant_id, priority)
    }

    /// Agent 语义别名: 释放 HOT (L1 场景)。
    pub fn release_agent(&mut self, agent_id: AgentId) {
        self.release_hot(TaskId(agent_id.0));
    }
}

/// 低优先级和较晚入队项排在前面，供 DropLow 淘汰。
fn worst_first(a: &ReadyEntry, b: &ReadyEntry) -> Ordering {
    b.priority.cmp(&a.priority).then_with(|| b.seq.cmp(&a.seq))
}

#[cfg(test)]
mod tests {
    use super::{EnqueueOutcome, Scheduler, SchedulerError};
    use crate::backpressure::{BackpressureError, OverflowPolicy};
    use crate::components::Priority;
    use crate::config::RuntimeConfig;
    use crate::id::{TaskId, TenantId};
    use std::time::Duration;

    fn configured_scheduler(max_queue_size: usize, policy: OverflowPolicy) -> Scheduler {
        let config = RuntimeConfig {
            max_hot_agents: 4,
            max_swarm_fanout: 4,
            max_queue_size,
            overflow_policy: policy,
            ..RuntimeConfig::default()
        };
        Scheduler::from_runtime_config(&config, 2).unwrap()
    }

    #[test]
    fn runtime_config_sets_queue_limit_and_reject_is_visible() {
        let config = RuntimeConfig {
            max_queue_size: 1,
            overflow_policy: OverflowPolicy::Reject,
            ..RuntimeConfig::default()
        };
        let mut scheduler = Scheduler::from_runtime_config(&config, 2).unwrap();
        let tenant = TenantId::new();
        let first = TaskId::new();
        let second = TaskId::new();

        assert_eq!(scheduler.max_queue_size(), 1);
        assert_eq!(
            scheduler.enqueue_ready(first, tenant, Priority::Normal),
            EnqueueOutcome::Enqueued
        );
        assert_eq!(
            scheduler.enqueue_ready(second, tenant, Priority::Normal),
            EnqueueOutcome::Rejected(BackpressureError::QueueFull { current: 1, max: 1 })
        );
        assert_eq!(scheduler.ready_queue_depth(), 1);
    }

    #[test]
    fn throttle_rejects_with_retry_after_and_queue_stays_bounded() {
        let mut scheduler = configured_scheduler(
            1,
            OverflowPolicy::Throttle {
                retry_after_secs: 7,
            },
        );
        let tenant = TenantId::new();
        scheduler.enqueue_ready(TaskId::new(), tenant, Priority::Normal);

        assert_eq!(
            scheduler.enqueue_ready(TaskId::new(), tenant, Priority::Normal),
            EnqueueOutcome::Rejected(BackpressureError::Throttled {
                retry_after: Duration::from_secs(7),
            })
        );
        assert_eq!(scheduler.ready_queue_depth(), 1);
    }

    #[test]
    fn delay_and_persist_return_handoffs_without_enqueueing() {
        let tenant = TenantId::new();
        let mut delayed = configured_scheduler(1, OverflowPolicy::Delay { ms: 25 });
        delayed.enqueue_ready(TaskId::new(), tenant, Priority::Normal);
        assert_eq!(
            delayed.enqueue_ready(TaskId::new(), tenant, Priority::High),
            EnqueueOutcome::Deferred(Duration::from_millis(25))
        );
        assert_eq!(delayed.ready_queue_depth(), 1);

        let mut persisted = configured_scheduler(1, OverflowPolicy::Persist);
        persisted.enqueue_ready(TaskId::new(), tenant, Priority::Normal);
        assert_eq!(
            persisted.enqueue_ready(TaskId::new(), tenant, Priority::Critical),
            EnqueueOutcome::PersistRequired
        );
        assert_eq!(persisted.ready_queue_depth(), 1);
    }

    #[test]
    fn drop_low_evicts_only_a_strictly_lower_priority_queued_task() {
        let mut scheduler = configured_scheduler(2, OverflowPolicy::DropLow);
        let tenant = TenantId::new();
        let critical = TaskId::new();
        let background = TaskId::new();
        let low = TaskId::new();
        scheduler.enqueue_ready(critical, tenant, Priority::Critical);
        scheduler.enqueue_ready(background, tenant, Priority::Background);

        assert_eq!(
            scheduler.enqueue_ready(low, tenant, Priority::Low),
            EnqueueOutcome::EnqueuedAfterDropping {
                dropped_task_ids: vec![background]
            }
        );
        assert_eq!(scheduler.ready_queue_depth(), 2);
        assert_eq!(scheduler.schedule().scheduled, vec![critical, low]);

        let evicted = TaskId::new();
        assert_eq!(
            scheduler.enqueue_ready(evicted, tenant, Priority::Background),
            EnqueueOutcome::Enqueued
        );
        assert_eq!(scheduler.ready_queue_depth(), 1);
    }

    #[test]
    fn drop_low_rejects_incoming_task_when_it_is_not_better() {
        let mut scheduler = configured_scheduler(2, OverflowPolicy::DropLow);
        let tenant = TenantId::new();
        scheduler.enqueue_ready(TaskId::new(), tenant, Priority::Critical);
        scheduler.enqueue_ready(TaskId::new(), tenant, Priority::Normal);
        let incoming = TaskId::new();

        assert_eq!(
            scheduler.enqueue_ready(incoming, tenant, Priority::Background),
            EnqueueOutcome::DroppedIncoming { task_id: incoming }
        );
        assert_eq!(scheduler.ready_queue_depth(), 2);
    }

    #[test]
    fn queued_and_hot_task_ids_are_idempotent() {
        let mut scheduler = configured_scheduler(2, OverflowPolicy::Reject);
        let task = TaskId::new();
        let tenant = TenantId::new();

        assert_eq!(
            scheduler.enqueue_ready(task, tenant, Priority::Normal),
            EnqueueOutcome::Enqueued
        );
        assert_eq!(
            scheduler.enqueue_ready(task, tenant, Priority::Critical),
            EnqueueOutcome::AlreadyQueued
        );
        assert_eq!(scheduler.schedule().scheduled, vec![task]);
        assert_eq!(
            scheduler.enqueue_ready(task, tenant, Priority::Critical),
            EnqueueOutcome::AlreadyHot
        );
    }

    #[test]
    fn invalid_runtime_queue_config_fails_closed() {
        let config = RuntimeConfig {
            max_queue_size: 0,
            ..RuntimeConfig::default()
        };

        assert!(matches!(
            Scheduler::from_runtime_config(&config, 2),
            Err(SchedulerError::InvalidRuntimeConfig(_))
        ));
    }
}
