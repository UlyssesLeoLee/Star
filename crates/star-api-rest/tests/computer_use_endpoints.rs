// SPDX-License-Identifier: MIT OR Apache-2.0
//! Computer Use endpoints against a stand-in for the VMIO service that records
//! what reaches it. One test, because the service address and the kill switch
//! belong to the whole process.

use axum::{
    body::{to_bytes, Body},
    http::{HeaderMap, Request, StatusCode},
    routing::{get, post},
    Json, Router,
};
use serde_json::{json, Value};
use std::sync::{Arc, Mutex};
use tower::ServiceExt;

const TENANT: &str = "11111111-1111-4111-8111-111111111111";

type Seen = Arc<Mutex<Vec<(String, Value)>>>;

async fn vmio(seen: Seen) -> String {
    let app = Router::new().route("/health", get(|| async { Json(json!({ "ok": true })) })).route(
        "/call",
        post(move |headers: HeaderMap, Json(body): Json<Value>| async move {
            let agent = headers["x-vmio-agent"].to_str().unwrap().to_string();
            seen.lock().unwrap().push((agent, body.clone()));
            Json(match body["method"].as_str().unwrap() {
                "vmio_mouse_click" => json!({ "ok": false, "code": "claimed", "error": "held by star/t/other", "details": { "claims": [1] } }),
                "vmio_assert" => json!({ "ok": false, "code": "assertion_failed", "error": "1 of 1 checks failed", "details": {} }),
                method => json!({ "ok": true, "result": { "did": method, "released": ["star/x"], "devices": [] } }),
            })
        }),
    );
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}", listener.local_addr().unwrap());
    tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });
    url
}

async fn ask(method: &str, path: &str, body: Value) -> (StatusCode, Value) {
    let app = Router::new().nest("/api/v1/runtime", star_api_rest::routes::runtime::router());
    let request = Request::builder()
        .method(method)
        .uri(format!("/api/v1/runtime/computer-use/{path}"))
        .header("content-type", "application/json")
        .header("x-star-tenant-id", TENANT)
        .body(if method == "GET" { Body::empty() } else { Body::from(body.to_string()) })
        .unwrap();
    let answer = app.oneshot(request).await.unwrap();
    let status = answer.status();
    let bytes = to_bytes(answer.into_body(), 1 << 20).await.unwrap();
    (status, serde_json::from_slice(&bytes).unwrap_or(Value::Null))
}

#[tokio::test]
async fn computer_use_really_reaches_vmio_and_can_be_stopped() {
    let seen = Seen::default();
    std::env::set_var("STAR_VMIO_URL", vmio(Arc::clone(&seen)).await);
    let last = || seen.lock().unwrap().last().cloned().unwrap();
    let count = || seen.lock().unwrap().len();

    let (_, status) = ask("GET", "status", Value::Null).await;
    assert_eq!((&status["service_running"], &status["stopped"]), (&json!(true), &json!(false)));

    // It arrives, under the tenant's own name, with the window filled in.
    let (code, body) = ask("POST", "action", json!({ "tool": "vmio_ui_tree", "target_title": "Editor", "worker_id": "coder/1" })).await;
    assert_eq!((code, &body["result"]["output"]["did"]), (StatusCode::OK, &json!("vmio_ui_tree")), "{body}");
    let (agent, call) = last();
    assert_eq!(agent, format!("star/{TENANT}/coder-1"));
    assert_eq!(call["params"], json!({ "target_title": "Editor" }));

    // Nothing gets through without approval, also not inside a sequence, nor
    // under another mode or name than the approved one.
    let before = count();
    let click = json!({ "tool": "vmio_key_press", "arguments": {} });
    for refused in [
        click.clone(),
        json!({ "tool": "vmio_sequence", "arguments": { "steps": [{ "tool": "vmio_ui_tree" }, click] } }),
        json!({ "tool": "vmio_sequence", "approved": true, "arguments": { "steps": [{ "tool": "vmio_exec_shell" }] } }),
        json!({ "tool": "vmio_exec_shell", "approved": true }),
        json!({ "tool": "vmio_create_set", "approved": true, "mode": "window", "arguments": { "mode": "global" } }),
        json!({ "tool": "vmio_sequence", "approved": true, "arguments": { "steps": [{ "tool": "vmio_create_set", "arguments": { "mode": "global" } }] } }),
        json!({ "tool": "vmio_ui_tree", "arguments": { "agent": "somebody" } }),
    ] {
        assert_eq!(ask("POST", "action", refused.clone()).await.0, StatusCode::BAD_REQUEST, "{refused}");
    }
    assert_eq!(count(), before, "a refused action reached the desktop");

    // Who is in the way, and what was wrong, comes back.
    let (code, body) = ask("POST", "action", json!({ "tool": "vmio_mouse_click", "approved": true })).await;
    assert_eq!((code, &body["error"]["source_kind"], &body["error"]["retriable"]), (StatusCode::CONFLICT, &json!("claimed"), &json!(true)));
    assert!(body["error"]["message"].as_str().unwrap().contains("star/t/other"));
    let (code, body) = ask("POST", "action", json!({ "tool": "vmio_assert", "arguments": { "checks": [] } })).await;
    assert_eq!((code, &body["error"]["source_kind"]), (StatusCode::UNPROCESSABLE_ENTITY, &json!("assertion_failed")));

    // Stopping ends what runs, and nothing starts until it is lifted.
    let (code, body) = ask("POST", "stop", json!({})).await;
    assert_eq!((code, &body["stopped"]), (StatusCode::OK, &json!(true)));
    let (agent, call) = last();
    assert_eq!((agent.as_str(), &call["method"], &call["params"]["target"]), ("star", &json!("vmio_agent_release"), &json!("star")));
    let before = count();
    assert_eq!(ask("POST", "action", json!({ "tool": "vmio_key_press", "approved": true })).await.0, StatusCode::CONFLICT);
    assert_eq!(count(), before);
    assert_eq!(ask("POST", "action", json!({ "tool": "vmio_screenshot" })).await.0, StatusCode::OK, "looking stays possible");
    let (_, swarm) = ask("GET", "swarm?since=5", Value::Null).await;
    assert_eq!(swarm["stopped"], true);
    assert_eq!(last().1["params"], json!({ "under": format!("star/{TENANT}"), "since": 5 }));
    ask("POST", "resume", json!({})).await;
    assert_eq!(ask("POST", "action", json!({ "tool": "vmio_key_press", "approved": true })).await.0, StatusCode::OK);

    // An unreachable service is an error, never a success.
    std::env::set_var("STAR_VMIO_URL", "http://127.0.0.1:9");
    assert_eq!(ask("POST", "action", json!({ "tool": "vmio_screenshot" })).await.0, StatusCode::SERVICE_UNAVAILABLE);
    assert_eq!(ask("POST", "stop", json!({})).await.0, StatusCode::SERVICE_UNAVAILABLE);
    std::env::set_var("STAR_VMIO_URL", "http://example.com");
    assert_eq!(ask("POST", "action", json!({ "tool": "vmio_screenshot" })).await.0, StatusCode::BAD_REQUEST);
}
