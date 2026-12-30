// SPDX-License-Identifier: MIT OR Apache-2.0
//! Against a real VMIO service. Needs `STAR_VMIO_TEST_URL`, and
//! `STAR_VMIO_TEST_WINDOW`: the title of a throwaway window with one text box.
//!
//! `cargo test -p star-vmio --test live -- --ignored --test-threads=1`

use serde_json::{json, Value};
use star_dispatcher::{AgentTask, AgentTaskExecutor, DispatchError, TaskState};
use star_vmio::{DesktopAgent, KillSwitch, VmioClient, DESKTOP_TASK_KIND};
use std::sync::Arc;
use std::time::{Duration, Instant};
use uuid::Uuid;

fn setup() -> (VmioClient, String) {
    let url = std::env::var("STAR_VMIO_TEST_URL").expect("STAR_VMIO_TEST_URL");
    let window = std::env::var("STAR_VMIO_TEST_WINDOW").expect("STAR_VMIO_TEST_WINDOW");
    (VmioClient::new(&url, None, "observer").unwrap(), window)
}

fn task(key: &str, payload: Value) -> AgentTask {
    AgentTask {
        task_id: Uuid::new_v4(),
        tenant_id: Uuid::from_u128(7),
        kind: DESKTOP_TASK_KIND.to_string(),
        payload,
        idempotency_key: key.to_string(),
        created_at_ms: 0,
        state: TaskState::Pending,
        state_history: vec![],
    }
}

async fn field(c: &VmioClient, window: &str) -> (Value, String) {
    let tree = c.call("vmio_ui_tree", json!({ "target_title": window })).await.unwrap();
    let edit = tree["elements"].as_array().unwrap().iter().find(|e| e["role"] == "edit").unwrap().clone();
    let text = c.call("vmio_ui_action", json!({ "ref": edit["ref"], "action": "get_text" })).await.unwrap();
    (edit["ref"].clone(), text["text"].as_str().unwrap().to_string())
}

fn write(reference: &Value, text: &str, check: &str, window: &str) -> Value {
    json!({
        "approved": true, "purpose": "live test", "wait_ms": 20_000, "claim": [{ "ref": reference }],
        "steps": [{ "tool": "vmio_ui_action", "arguments": { "ref": reference, "action": "set_text", "text": text } }],
        "checks": [{ "that": "element", "role": "edit", "value": check, "target_title": window }],
        "check_timeout_ms": 500,
    })
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "needs a real VMIO service and a test window"]
async fn tasks_exclude_each_other_and_prove_their_result() {
    let (c, window) = setup();
    let (reference, _) = field(&c, &window).await;
    let agent = Arc::new(DesktopAgent::new(c.clone(), Arc::new(KillSwitch::new())));
    // Eight at once on one field: each sees its own text at its own check.
    let run = Uuid::new_v4();
    let jobs: Vec<_> = (0..8)
        .map(|i| {
            let (agent, t) = (Arc::clone(&agent), task(&format!("{run}-{i}"), write(&reference, &format!("task {i}"), &format!("task {i}"), &window)));
            tokio::spawn(async move { agent.execute(&t).await })
        })
        .collect();
    for job in jobs {
        job.await.unwrap().unwrap();
    }
    // A result that does not come about is a failure, not a success.
    let failed = agent.execute(&task(&format!("{run}-bad"), write(&reference, "a", "b", &window))).await;
    assert!(matches!(&failed, Err(DispatchError::ExecutionFailed(_, why)) if why.contains("step_failed")), "{failed:?}");
    // The same task again does nothing again.
    let once = task(&format!("{run}-once"), write(&reference, "once", "once", &window));
    agent.execute(&once).await.unwrap();
    c.call("vmio_ui_action", json!({ "ref": reference, "action": "set_text", "text": "human" })).await.unwrap();
    agent.execute(&once).await.unwrap();
    assert_eq!(field(&c, &window).await.1, "human");
    let left = c.call("vmio_agents", json!({ "under": "star" })).await.unwrap();
    assert!(left["agents"].as_array().unwrap().iter().all(|a| a["claims"] == json!([]) && a["devices"] == json!([])), "{left}");
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "needs a real VMIO service and a test window"]
async fn the_kill_switch_and_dropping_a_task_stop_real_typing() {
    let (c, window) = setup();
    let (reference, _) = field(&c, &window).await;
    for by_switch in [true, false] {
        c.call("vmio_ui_action", json!({ "ref": reference, "action": "set_text", "text": "" })).await.unwrap();
        let switch = Arc::new(KillSwitch::new());
        let agent = DesktopAgent::new(c.clone(), Arc::clone(&switch));
        let mut t = task(&Uuid::new_v4().to_string(), write(&reference, "", "never", &window));
        let me = star_vmio::agent_name(&t.tenant_id.to_string(), &t.idempotency_key);
        let keyboard = c.as_agent(me).call("vmio_create_device", json!({ "kind": "keyboard", "mode": "window", "target_title": window })).await.unwrap();
        t.payload["steps"] = json!([{ "tool": "vmio_keyboard_type", "arguments": { "device": keyboard["id"], "ref": reference, "text": "x".repeat(600), "delay": 0.05 } }]);
        let job = tokio::spawn(async move { agent.execute(&t).await });
        tokio::time::sleep(Duration::from_millis(1000)).await;
        let start = Instant::now();
        if by_switch {
            switch.stop(&c).await.unwrap();
            let r = job.await.unwrap();
            assert!(r.is_err(), "{r:?}");
            assert!(start.elapsed() < Duration::from_secs(2), "{:?}", start.elapsed());
        } else {
            job.abort();
            tokio::time::sleep(Duration::from_millis(500)).await;
        }
        let typed = field(&c, &window).await.1.len();
        assert!((1..300).contains(&typed), "{typed} characters");
        tokio::time::sleep(Duration::from_millis(300)).await;
        assert_eq!(field(&c, &window).await.1.len(), typed, "still typing");
    }
}
