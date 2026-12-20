// In-memory LRU backend (per spec/cache/01 §5)
// Tokio RwLock + HashMap + TTL 过期。
// 注: 当前实现是基础 Map + TTL,LRU 淘汰 (max_size) 留待 Phase G+ 实装。
use super::*;
use std::collections::HashMap;
use std::sync::Arc;
use std::time::{SystemTime, UNIX_EPOCH};
use tokio::sync::RwLock;

struct Entry {
    value: Vec<u8>,
    /// Unix 时间戳 (秒) — 0 表示不过期
    expires_at: u64,
    /// 写入序号 (用于满容时淘汰最旧条目)
    inserted_seq: u64,
}

/// 进程内缓存后端 (per spec/cache/01 §5)
pub struct InMemoryBackend {
    inner: Arc<RwLock<HashMap<String, Entry>>>,
    /// 默认 TTL (秒)
    #[allow(dead_code)]
    default_ttl: u32,
    /// 最大缓存条目数 (防 OOM 无界增长)
    max_entries: usize,
    /// 单调写入序号
    seq: std::sync::atomic::AtomicU64,
}

impl InMemoryBackend {
    /// 默认最大条目数上限 (防止内存无界增长)
    pub const DEFAULT_MAX_ENTRIES: usize = 10_000;

    /// 创建新实例 (使用默认容量上限)
    pub fn new(default_ttl: u32) -> Self {
        Self::with_max_entries(default_ttl, Self::DEFAULT_MAX_ENTRIES)
    }

    /// 创建指定容量上限的实例
    pub fn with_max_entries(default_ttl: u32, max_entries: usize) -> Self {
        Self {
            inner: Arc::new(RwLock::new(HashMap::new())),
            default_ttl,
            max_entries: max_entries.max(1),
            seq: std::sync::atomic::AtomicU64::new(0),
        }
    }

    fn now() -> u64 {
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0)
    }
}

#[async_trait]
impl CacheBackend for InMemoryBackend {
    async fn get(&self, key: &str) -> Result<Option<Vec<u8>>, CacheError> {
        let g = self.inner.read().await;
        if let Some(e) = g.get(key) {
            if e.expires_at == 0 || e.expires_at > Self::now() {
                return Ok(Some(e.value.clone()));
            }
        }
        Ok(None)
    }

    async fn set(&self, key: &str, value: &[u8], ttl_sec: u32) -> Result<(), CacheError> {
        let now = Self::now();
        let mut g = self.inner.write().await;
        if !g.contains_key(key) && g.len() >= self.max_entries {
            // 先清理已过期键
            g.retain(|_, e| e.expires_at == 0 || e.expires_at > now);
            // 仍满容则淘汰最早写入的一条，保证有界内存
            if g.len() >= self.max_entries {
                if let Some(oldest_key) = g
                    .iter()
                    .min_by_key(|(_, e)| e.inserted_seq)
                    .map(|(k, _)| k.clone())
                {
                    g.remove(&oldest_key);
                }
            }
        }
        let expires_at = if ttl_sec == 0 {
            0
        } else {
            now + ttl_sec as u64
        };
        let inserted_seq = self
            .seq
            .fetch_add(1, std::sync::atomic::Ordering::Relaxed);
        g.insert(
            key.to_string(),
            Entry {
                value: value.to_vec(),
                expires_at,
                inserted_seq,
            },
        );
        Ok(())
    }

    async fn del(&self, key: &str) -> Result<(), CacheError> {
        let mut g = self.inner.write().await;
        g.remove(key);
        Ok(())
    }

    async fn exists(&self, key: &str) -> Result<bool, CacheError> {
        let g = self.inner.read().await;
        Ok(g.get(key)
            .is_some_and(|e| e.expires_at == 0 || e.expires_at > Self::now()))
    }

    async fn incr(&self, _key: &str, _delta: i64) -> Result<i64, CacheError> {
        // Phase G+ 实装 — 当前为 stub (per P4-WBS Phase G.4 拍板启动)
        // 注意: #[deprecated] 在 Rust stable 不能放在 trait impl 方法上
        // 改用结构化 CacheError::NotImplemented { feature, suggestion } 表达 deprecation
        Err(CacheError::NotImplemented {
            feature: "in_memory_incr".into(),
            suggestion: "use ValkeyBackend for atomic incr support, current_phase=P3, p4_phase=G.4"
                .into(),
        })
    }

    async fn expire(&self, _key: &str, _ttl_sec: u32) -> Result<(), CacheError> {
        // Phase G+ 实装 — 当前为 stub
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn set_get() {
        let c = InMemoryBackend::new(60);
        c.set("k", b"v", 60).await.unwrap();
        assert_eq!(c.get("k").await.unwrap(), Some(b"v".to_vec()));
    }

    #[tokio::test]
    async fn del_removes_key() {
        let c = InMemoryBackend::new(60);
        c.set("k", b"v", 60).await.unwrap();
        c.del("k").await.unwrap();
        assert_eq!(c.get("k").await.unwrap(), None);
    }

    #[tokio::test]
    async fn exists_after_set() {
        let c = InMemoryBackend::new(60);
        assert!(!c.exists("k").await.unwrap());
        c.set("k", b"v", 60).await.unwrap();
        assert!(c.exists("k").await.unwrap());
    }

    #[tokio::test]
    async fn ttl_zero_means_no_expire() {
        let c = InMemoryBackend::new(0);
        c.set("k", b"v", 0).await.unwrap();
        assert_eq!(c.get("k").await.unwrap(), Some(b"v".to_vec()));
    }

    #[tokio::test]
    async fn respects_max_entries_bound() {
        let c = InMemoryBackend::with_max_entries(60, 2);
        c.set("k1", b"v1", 60).await.unwrap();
        c.set("k2", b"v2", 60).await.unwrap();
        c.set("k3", b"v3", 60).await.unwrap();
        assert_eq!(c.get("k1").await.unwrap(), None);
        assert_eq!(c.get("k2").await.unwrap(), Some(b"v2".to_vec()));
        assert_eq!(c.get("k3").await.unwrap(), Some(b"v3".to_vec()));
    }
}
