/*
@cypher schema=1 source_sha256=b5c600e56047d640a3a7e2c59faa33f8f650029c8f43a0caa61bafac3ac4350d
MERGE (self:File {path:"crates/star-agent-runtime/src/config.rs"})
@endcypher
*/
//! RuntimeConfig (per SRS §100-§101 + §7.4 + §30 + 03-DD §3.2)。
//!
//! 所有资源控制参数配置化 (per SRS §100), 默认值 Fail Safe (per SRS §101):
//! 配置非法 → `validate()` 拒绝, 绝不静默退化为 Unlimited Concurrency / Queue。
//! YAML/JSON 解析 (serde) 待 P3-B 注册进根 workspace 后接线 (骨架 std-only)。

use std::fmt;
use std::time::Duration;

use crate::backpressure::OverflowPolicy;
use crate::runtime_mode::RuntimeModeConfig;

/// 配置错误 (per SRS §101 Fail Safe)。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ConfigError {
    /// 全部问题列表。
    pub problems: Vec<String>,
}

impl fmt::Display for ConfigError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "配置非法: {}", self.problems.join("; "))
    }
}

impl std::error::Error for ConfigError {}

/// STAR Agent Runtime 资源控制参数 (per SRS §100)。
#[derive(Debug, Clone, PartialEq)]
pub struct RuntimeConfig {
    /// 模式阈值 (per SRS §7)。
    pub runtime_mode: RuntimeModeConfig,
    /// HOT 槽位上限 (per SRS §30, 默认 100)。
    pub max_hot_agents: usize,
    /// 各类外部并发上限 (per SRS §44, 禁止 unlimited spawn)。
    pub max_llm_requests: usize,
    /// Tool 并发上限。
    pub max_tool_requests: usize,
    /// MCP 并发上限。
    pub max_mcp_requests: usize,
    /// RAG 并发上限。
    pub max_rag_requests: usize,
    /// Context 装载并发上限。
    pub max_context_loads: usize,
    /// 队列上限 (per SRS §47, 禁止无界)。
    pub max_queue_size: usize,
    /// 溢出策略 (per SRS §47)。
    pub overflow_policy: OverflowPolicy,
    /// HOT → WARM 超时 (per 03-DD §3.2, 默认 60s)。
    pub hot_to_warm_timeout: Duration,
    /// WARM → COLD idle 超时 (默认 600s)。
    pub warm_to_cold_idle_timeout: Duration,
    /// COLD 恢复超时 (默认 30s, per 03-DD §3.2)。
    pub restore_timeout: Duration,
    /// 驱逐批大小 (默认 100, per 03-DD §3.2)。
    pub eviction_batch_size: usize,
    /// 最大重试 (per SRS §51, 禁止无限)。
    pub max_retry: u32,
    /// Mailbox 上限 (per SRS §19, 禁止无界)。
    pub mailbox_max_size: usize,
    /// WARM agent 内存预算 (per SRS §62, 默认 100 KB)。
    pub warm_agent_memory_budget_bytes: u64,
    /// Subagent 最大嵌套深度 (防止蜂群递归爆炸，默认 2：L0 总控 -> L1 执行子代理 -> L2 辅助子代理)。
    pub max_subagent_depth: u8,
    /// 单次蜂群最大并行扇出子代理数 (默认 8)。
    pub max_swarm_fanout: usize,
    /// 蜂群阶段汇聚/法定人数等待超时 (默认 120s)。
    pub swarm_quorum_timeout: Duration,
    /// 自动触发上下文压缩的 token 水位线百分比 (默认 75%)。
    pub auto_compact_threshold_pct: u8,
}

impl Default for RuntimeConfig {
    fn default() -> Self {
        Self {
            runtime_mode: RuntimeModeConfig::default(),
            max_hot_agents: 100,
            max_llm_requests: 16,
            max_tool_requests: 32,
            max_mcp_requests: 16,
            max_rag_requests: 8,
            max_context_loads: 8,
            max_queue_size: 10_000,
            overflow_policy: OverflowPolicy::default(),
            hot_to_warm_timeout: Duration::from_secs(60),
            warm_to_cold_idle_timeout: Duration::from_secs(600),
            restore_timeout: Duration::from_secs(30),
            eviction_batch_size: 100,
            max_retry: 3,
            mailbox_max_size: 256,
            warm_agent_memory_budget_bytes: 100 * 1024,
            max_subagent_depth: 2,
            max_swarm_fanout: 8,
            swarm_quorum_timeout: Duration::from_secs(120),
            auto_compact_threshold_pct: 75,
        }
    }
}

impl RuntimeConfig {
    /// 项目管理型 Agent + 蜂群编排调优预设：
    /// - 延长 HOT 驻留 (180s) 与 WARM 空闲保留 (1800s)，减少长周期项目管理评审时的冷启动抖动；
    /// - 严格限定 Subagent 嵌套深度 = 2、单波蜂群扇出 = 8、并发 LLM = 12、Context 装载 = 12；
    /// - 开启 75% 水位线自动压缩与 120s 蜂群汇聚超时。
    pub fn project_management_swarm() -> Self {
        Self {
            runtime_mode: RuntimeModeConfig::default(),
            max_hot_agents: 32,
            max_llm_requests: 12,
            max_tool_requests: 24,
            max_mcp_requests: 12,
            max_rag_requests: 8,
            max_context_loads: 12,
            max_queue_size: 2_048,
            overflow_policy: OverflowPolicy::default(),
            hot_to_warm_timeout: Duration::from_secs(180),
            warm_to_cold_idle_timeout: Duration::from_secs(1_800),
            restore_timeout: Duration::from_secs(20),
            eviction_batch_size: 32,
            max_retry: 3,
            mailbox_max_size: 512,
            warm_agent_memory_budget_bytes: 256 * 1024,
            max_subagent_depth: 2,
            max_swarm_fanout: 8,
            swarm_quorum_timeout: Duration::from_secs(120),
            auto_compact_threshold_pct: 75,
        }
    }
    /// Fail Safe 校验 (per SRS §101): 非法即拒 (ConfigError)。
    pub fn validate(&self) -> Result<(), ConfigError> {
        let mut problems = Vec::new();
        if let Err(e) = self.runtime_mode.validate() {
            problems.push(e.to_string());
        }
        for (name, value) in [
            ("max_hot_agents", self.max_hot_agents),
            ("max_llm_requests", self.max_llm_requests),
            ("max_tool_requests", self.max_tool_requests),
            ("max_mcp_requests", self.max_mcp_requests),
            ("max_rag_requests", self.max_rag_requests),
            ("max_context_loads", self.max_context_loads),
            ("max_queue_size", self.max_queue_size),
            ("eviction_batch_size", self.eviction_batch_size),
            ("mailbox_max_size", self.mailbox_max_size),
        ] {
            if value == 0 {
                problems.push(format!("{name} 必须 >= 1 (禁止无界, per SRS §44/§47)"));
            }
        }
        if self.hot_to_warm_timeout.is_zero() || self.warm_to_cold_idle_timeout.is_zero() {
            problems.push("lifecycle timeout 必须 > 0".to_string());
        }
        if self.max_subagent_depth == 0 || self.max_subagent_depth > 4 {
            problems.push("max_subagent_depth 必须在 1..=4 范围内 (防止递归爆炸)".to_string());
        }
        if self.max_swarm_fanout == 0 || self.max_swarm_fanout > self.max_hot_agents {
            problems.push("max_swarm_fanout 必须在 1..=max_hot_agents 范围内".to_string());
        }
        if self.swarm_quorum_timeout.is_zero() {
            problems.push("swarm_quorum_timeout 必须 > 0".to_string());
        }
        if !(30..=95).contains(&self.auto_compact_threshold_pct) {
            problems.push("auto_compact_threshold_pct 必须在 30..=95 范围内".to_string());
        }
        if problems.is_empty() {
            Ok(())
        } else {
            Err(ConfigError { problems })
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn project_management_swarm_preset_passes_validation() {
        let cfg = RuntimeConfig::project_management_swarm();
        assert!(cfg.validate().is_ok());
        assert_eq!(cfg.max_subagent_depth, 2);
        assert_eq!(cfg.max_swarm_fanout, 8);
        assert_eq!(cfg.auto_compact_threshold_pct, 75);
    }

    #[test]
    fn invalid_swarm_limits_fail_closed() {
        let mut cfg = RuntimeConfig::project_management_swarm();
        cfg.max_subagent_depth = 0;
        cfg.max_swarm_fanout = 999;
        cfg.auto_compact_threshold_pct = 99;
        let err = cfg
            .validate()
            .expect_err("must reject invalid swarm limits");
        assert!(err.problems.len() >= 3);
    }
}
