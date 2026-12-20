// SPDX-License-Identifier: MIT OR Apache-2.0
//! EventRouter — SSE 事件路由 (per spec/services/02 §3)
//!
//! 维护 in-memory 事件存储 + monotonic id 分配 + Last-Event-ID 重连支持。
//! Phase F+ 切换到 redis pub/sub 时保持 API 兼容。

use super::{Event, EventType, SseError};
use std::collections::VecDeque;
use std::sync::Arc;
use tokio::sync::RwLock;

/// 默认最大保留事件数 (防长跑 OOM)
pub const DEFAULT_MAX_EVENTS: usize = 10_000;

/// 路由器内部状态
struct RouterInner {
    /// 有界有序事件环形队列 ((seq, Event), 按 seq 严格单调递增)
    events: VecDeque<(u64, Event)>,
    /// 最大事件保留上限
    max_events: usize,
    /// monotonic 计数器 (分配 evt-N)
    last_id: u64,
}

/// SSE 事件路由器
#[derive(Clone)]
pub struct EventRouter {
    inner: Arc<RwLock<RouterInner>>,
}

impl EventRouter {
    /// 创建新路由器 (使用默认容量上限 `DEFAULT_MAX_EVENTS`)
    pub fn new() -> Self {
        Self::with_capacity(DEFAULT_MAX_EVENTS)
    }

    /// 创建指定最大保留容量的路由器
    pub fn with_capacity(max_events: usize) -> Self {
        let cap = max_events.max(1);
        Self {
            inner: Arc::new(RwLock::new(RouterInner {
                events: VecDeque::new(),
                max_events: cap,
                last_id: 0,
            })),
        }
    }

    /// 解析 `evt-<u64>` 格式的数值序号
    fn parse_event_seq(id: &str) -> Option<u64> {
        id.strip_prefix("evt-")?.parse::<u64>().ok()
    }

    /// 发布事件,返回分配的事件 id
    ///
    /// 自动分配 `evt-<n>` 格式 id 并存入有界有序队列；超出容量时淘汰最旧事件。
    pub async fn publish(&self, mut event: Event) -> Result<String, SseError> {
        let mut g = self.inner.write().await;
        g.last_id += 1;
        let seq = g.last_id;
        let id = format!("evt-{seq}");
        // 覆盖调用方传入的 id,确保 monotonic
        event.id = id.clone();
        if g.events.len() >= g.max_events {
            g.events.pop_front();
        }
        g.events.push_back((seq, event));
        Ok(id)
    }

    /// 查询指定 Last-Event-ID 之后的所有事件 (per spec/services/02 §3 重连协议)
    ///
    /// 使用数值序号二分定位 (`partition_point`), O(log N) 定位起始点并返回按序号升序排列的事件,
    /// 避免字符串字典序 `"evt-10" < "evt-2"` 导致的漏推与乱序。
    pub async fn since(&self, last_event_id: &str) -> Result<Vec<Event>, SseError> {
        let g = self.inner.read().await;
        if let Some(last_seq) = Self::parse_event_seq(last_event_id) {
            let start = g.events.partition_point(|(seq, _)| *seq <= last_seq);
            let out = g
                .events
                .range(start..)
                .map(|(_, e)| e.clone())
                .collect();
            return Ok(out);
        }
        let out: Vec<Event> = g
            .events
            .iter()
            .filter(|(_, e)| e.id.as_str() > last_event_id)
            .map(|(_, e)| e.clone())
            .collect();
        Ok(out)
    }

    /// 订阅指定事件类型 (Phase F stub — Phase F+ 接 redis pub/sub channel)
    ///
    /// 当前实现仅返回 Ok 保留 API 形状,不实际维护订阅者集合。
    pub async fn subscribe(&self, _topics: Vec<EventType>) -> Result<(), SseError> {
        Ok(())
    }

    /// 当前事件总数 (测试用)
    pub async fn len(&self) -> usize {
        self.inner.read().await.events.len()
    }

    /// 是否为空 (clippy `len_without_is_empty`)
    pub async fn is_empty(&self) -> bool {
        self.inner.read().await.events.is_empty()
    }
}

impl Default for EventRouter {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mk_event(name: &str) -> Event {
        Event {
            id: String::new(),
            event_type: EventType::Pipeline,
            source: name.into(),
            timestamp: 0,
            data: serde_json::json!({"k": name}),
        }
    }

    #[tokio::test]
    async fn pub_assigns_monotonic_id() {
        let r = EventRouter::new();
        let id1 = r.publish(mk_event("a")).await.unwrap();
        let id2 = r.publish(mk_event("b")).await.unwrap();
        assert_eq!(id1, "evt-1");
        assert_eq!(id2, "evt-2");
    }

    #[tokio::test]
    async fn since_filters_and_sorts() {
        let r = EventRouter::new();
        r.publish(mk_event("a")).await.unwrap();
        r.publish(mk_event("b")).await.unwrap();
        r.publish(mk_event("c")).await.unwrap();
        let after = r.since("evt-1").await.unwrap();
        assert_eq!(after.len(), 2);
        assert_eq!(after[0].id, "evt-2");
        assert_eq!(after[1].id, "evt-3");
    }

    #[tokio::test]
    async fn since_empty_when_caught_up() {
        let r = EventRouter::new();
        r.publish(mk_event("a")).await.unwrap();
        let after = r.since("evt-1").await.unwrap();
        assert!(after.is_empty());
    }

    #[tokio::test]
    async fn subscribe_stub_ok() {
        let r = EventRouter::new();
        assert!(r
            .subscribe(vec![EventType::Pipeline, EventType::MergeRequest])
            .await
            .is_ok());
    }

    #[tokio::test]
    async fn len_tracks_publishes() {
        let r = EventRouter::new();
        assert_eq!(r.len().await, 0);
        r.publish(mk_event("a")).await.unwrap();
        r.publish(mk_event("b")).await.unwrap();
        assert_eq!(r.len().await, 2);
    }

    #[tokio::test]
    async fn since_orders_numerically_past_ten() {
        let r = EventRouter::new();
        for i in 1..=12 {
            r.publish(mk_event(&format!("e{i}"))).await.unwrap();
        }
        let after = r.since("evt-2").await.unwrap();
        assert_eq!(after.len(), 10);
        assert_eq!(after.first().unwrap().id, "evt-3");
        assert_eq!(after.last().unwrap().id, "evt-12");
    }

    #[tokio::test]
    async fn publish_evicts_oldest_when_at_capacity() {
        let r = EventRouter::with_capacity(3);
        for i in 1..=5 {
            r.publish(mk_event(&format!("e{i}"))).await.unwrap();
        }
        assert_eq!(r.len().await, 3);
        let after = r.since("evt-0").await.unwrap();
        let ids: Vec<&str> = after.iter().map(|e| e.id.as_str()).collect();
        assert_eq!(ids, vec!["evt-3", "evt-4", "evt-5"]);
    }
}
