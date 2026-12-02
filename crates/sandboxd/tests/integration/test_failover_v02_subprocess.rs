/*
@cypher schema=1 source_sha256=74691f97428d66c994875c12866c51e13d09451e066c89715a8b656de23f00d7
MERGE (self:File {path:"crates/sandboxd/tests/integration/test_failover_v02_subprocess.rs"})
@endcypher
*/
//! tests/integration/test_failover_v02_subprocess.rs — SANDBOX-001 v0.2 降级路径 (per DD §5.2: 4 TC)
//!
//! FR-7.1: sandboxd 不可用 → 走 SANDBOX-001 v0.2 subprocess 降级 (仅 resource 维隔离)。

use sandboxd::backend::CommandSpec;
use sandboxd::client::{FallbackSpec, SandboxdClient};

/// 拿一个必然无监听的端口
fn dead_addr() -> String {
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let addr = listener.local_addr().unwrap().to_string();
    drop(listener); // 端口释放, 无监听 → 连接拒绝
    addr
}

/// 平台 fallback: 直接跑 echo (fake 降级脚本, 替代 sandbox.py)
fn fallback_spec() -> FallbackSpec {
    #[cfg(windows)]
    {
        FallbackSpec {
            program: "cmd".to_string(),
            args_prefix: vec!["/C".to_string()],
        }
    }
    #[cfg(not(windows))]
    {
        FallbackSpec {
            program: "sh".to_string(),
            args_prefix: vec!["-c".to_string()],
        }
    }
}

#[tokio::test]
async fn unavailable_daemon_detected() {
    let client = SandboxdClient::new(dead_addr());
    // FR-7.1 触发条件 1: gRPC 连接失败 → is_available = false
    assert!(!client.is_available().await);
}

#[tokio::test]
async fn failover_is_blocked_fail_closed() {
    let client = SandboxdClient::new(dead_addr());
    let cmd = CommandSpec::new(
        vec!["echo".to_string(), "fallback-ok".to_string()],
        vec![],
        String::new(),
        true,
    );
    let run = client.run_with_failover(&cmd, &fallback_spec(), 30).await;
    assert!(
        !run.degraded,
        "fail-closed contract must never enter degraded fallback"
    );
    assert!(
        run.result.is_none(),
        "blocked run must produce no execution result"
    );
    assert!(
        !run.reason.is_empty(),
        "blocked run must record explicit reason"
    );
}

#[tokio::test]
async fn fallback_disabled_remains_blocked_without_result() {
    let client = SandboxdClient::new(dead_addr());
    let cmd = CommandSpec::new(
        vec!["echo".to_string(), "x".to_string()],
        vec![],
        String::new(),
        true,
    );
    let run = client
        .run_with_failover(&cmd, &FallbackSpec::disabled(), 30)
        .await;
    assert!(!run.degraded);
    assert!(run.result.is_none());
    assert!(!run.reason.is_empty());
}

#[tokio::test]
async fn unreachable_daemon_does_not_spawn_fallback_subprocess() {
    let client = SandboxdClient::new(dead_addr());
    #[cfg(windows)]
    let cmd = CommandSpec::new(
        vec![
            "ping".to_string(),
            "-n".to_string(),
            "30".to_string(),
            "127.0.0.1".to_string(),
        ],
        vec![],
        String::new(),
        true,
    );
    #[cfg(not(windows))]
    let cmd = CommandSpec::new(
        vec!["sleep".to_string(), "30".to_string()],
        vec![],
        String::new(),
        true,
    );
    let run = client.run_with_failover(&cmd, &fallback_spec(), 1).await;
    assert!(!run.degraded);
    assert!(run.result.is_none());
    assert!(!run.reason.is_empty());
}
