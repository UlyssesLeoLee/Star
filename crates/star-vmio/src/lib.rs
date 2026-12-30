// SPDX-License-Identifier: MIT OR Apache-2.0
//! Desktop control for Star's agent swarm through the local VMIO service.
//!
//! VMIO keeps the books on who works where; this crate gives every Star agent
//! an identity there and fails closed:
//!
//! - [`VmioClient`]: calls on behalf of one agent, `star/<tenant>/<worker>`.
//! - [`gate`]: allowlist and human approval, also for the steps inside
//!   `vmio_sequence` and `vmio_parallel`.
//! - [`KillSwitch`]: ends every Star action on the desktop, also one that is in
//!   the middle of a text, and lets nothing start until it is reset.
//! - [`DesktopAgent`]: runs `desktop_control` tasks of `star-dispatcher`.

mod desktop;

pub use desktop::{DesktopAgent, DesktopTask, DESKTOP_TASK_KIND};

use reqwest::Url;
use serde_json::{json, Value};
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::time::Duration;
use thiserror::Error;

/// Name above all agents of Star; releasing it ends all of them.
pub const ROOT_AGENT: &str = "star";

/// Where VMIO listens unless `STAR_VMIO_URL` says otherwise.
pub const DEFAULT_URL: &str = "http://127.0.0.1:8765";

/// Longest time one call may take: VMIO waits up to two minutes itself.
const CALL_TIMEOUT: Duration = Duration::from_secs(300);

/// Tools that change nothing on the desktop and need no approval.
pub const READ_ONLY_TOOLS: &[&str] = &[
    "vmio_screenshot",
    "vmio_ui_tree",
    "vmio_list_devices",
    "vmio_list_windows",
    "vmio_list_monitors",
    "vmio_status",
    "vmio_assert",
    "vmio_agents",
    "vmio_events",
    "vmio_release",
];

/// Tools that act, or keep others from acting.
pub const ACTION_TOOLS: &[&str] = &[
    "vmio_create_device",
    "vmio_create_set",
    "vmio_delete_device",
    "vmio_bind_window",
    "vmio_activate_window",
    "vmio_mouse_move",
    "vmio_mouse_click",
    "vmio_mouse_down",
    "vmio_mouse_up",
    "vmio_mouse_drag",
    "vmio_mouse_scroll",
    "vmio_key_press",
    "vmio_key_down",
    "vmio_key_up",
    "vmio_keyboard_type",
    "vmio_ui_action",
    "vmio_claim",
    "vmio_agent_release",
];

/// Tools whose arguments contain further tool calls, and where.
const NESTING_TOOLS: &[(&str, &str)] = &[("vmio_sequence", "steps"), ("vmio_parallel", "calls")];

/// Number of tools an agent of Star may use.
pub fn allowed_tool_count() -> usize {
    READ_ONLY_TOOLS.len() + ACTION_TOOLS.len() + NESTING_TOOLS.len()
}

/// Why a desktop action did not succeed.
#[derive(Debug, Clone, Error)]
pub enum VmioError {
    /// The service did not answer, so whether anything happened is unknown.
    #[error("the VMIO service cannot be reached: {0}")]
    Unreachable(String),
    /// VMIO refused or failed; `code` says why.
    #[error("{message}")]
    Refused {
        /// `claimed`, `changed`, `deadlock`, `busy`, `cancelled`, `not_owner`,
        /// `assertion_failed`, `step_failed`, `bad_request` or `error`.
        code: String,
        /// What happened, for a person or a model.
        message: String,
        /// Holder of the claim, actual values of a failed check, and so on.
        details: Value,
    },
    /// Star itself does not allow it.
    #[error("{0}")]
    Denied(String),
    /// The kill switch is on.
    #[error("desktop control was stopped by the kill switch; reset it first")]
    Stopped,
}

impl VmioError {
    /// The error code, also for errors that do not come from VMIO.
    pub fn code(&self) -> &str {
        match self {
            Self::Unreachable(_) => "unreachable",
            Self::Refused { code, .. } => code,
            Self::Denied(_) => "denied",
            Self::Stopped => "stopped",
        }
    }

    /// Another agent or the person at the computer is in the way: nothing was
    /// done, and trying again later may work.
    pub fn is_conflict(&self) -> bool {
        matches!(self.code(), "claimed" | "changed" | "deadlock" | "busy")
    }
}

/// Whether a tool call may run at all, and whether a person must approve it.
///
/// Returns `true` for a call that only reads.
pub fn gate(tool: &str, arguments: &Value, approved: bool) -> Result<bool, VmioError> {
    let nested = NESTING_TOOLS.iter().find(|(t, _)| *t == tool);
    let read_only = if let Some((_, key)) = nested {
        let calls = arguments
            .get(key)
            .and_then(Value::as_array)
            .ok_or_else(|| VmioError::Denied(format!("{tool} needs the list {key:?}")))?;
        // A claim keeps everybody else out, so it is not just reading.
        let mut all_read = arguments.get("claim").is_none_or(Value::is_null);
        for call in calls {
            let inner = ["tool", "name", "method"]
                .iter()
                .filter_map(|k| call.get(k).and_then(Value::as_str))
                .collect::<Vec<_>>();
            let [inner] = inner[..] else {
                return Err(VmioError::Denied(format!("each entry of {key:?} needs exactly one tool name")));
            };
            let inner_arguments = call.get("arguments").or_else(|| call.get("params")).unwrap_or(&Value::Null);
            all_read &= gate(&normalized(inner), inner_arguments, approved)?;
        }
        all_read
    } else if READ_ONLY_TOOLS.contains(&tool) {
        true
    } else if tool == "vmio_agent_release" && arguments.get("target").is_none_or(Value::is_null) {
        // Tidying up after oneself must always be possible.
        true
    } else if ACTION_TOOLS.contains(&tool) {
        // Reading a field's text through the action tool is still an action
        // here: what a tool may do should not depend on a free-text argument.
        false
    } else {
        return Err(VmioError::Denied(format!("disallowed computer-use tool: {tool}")));
    };
    if !read_only && !approved {
        return Err(VmioError::Denied(format!("{tool} acts on the desktop and requires explicit human approval")));
    }
    Ok(read_only)
}

/// Devices may only be made with the delivery mode a person has approved, also
/// by the steps inside a sequence. Fills it in where it is missing.
pub fn settle_mode(tool: &str, arguments: &mut Value, mode: &str) -> Result<(), VmioError> {
    if let Some((_, key)) = NESTING_TOOLS.iter().find(|(t, _)| *t == tool) {
        for call in arguments.get_mut(key).and_then(Value::as_array_mut).into_iter().flatten() {
            let inner = ["tool", "name", "method"].iter().find_map(|k| call.get(k).and_then(Value::as_str));
            let inner = normalized(inner.unwrap_or_default());
            let place = if call.get("params").is_some() { "params" } else { "arguments" };
            if call.is_object() {
                if call[place].is_null() {
                    call[place] = json!({});
                }
                settle_mode(&inner, &mut call[place], mode)?;
            }
        }
        return Ok(());
    }
    if tool == "vmio_claim" {
        return Ok(());
    }
    let creates = matches!(tool, "vmio_create_device" | "vmio_create_set");
    let given = arguments.get("mode").filter(|m| !m.is_null());
    match given {
        Some(m) if *m != json!(mode) => Err(VmioError::Denied(format!("{tool}: mode {m} differs from the approved mode {mode:?}"))),
        None if creates && arguments.is_object() => {
            arguments["mode"] = json!(mode);
            Ok(())
        }
        _ => Ok(()),
    }
}

/// VMIO also accepts names without the prefix.
fn normalized(tool: &str) -> String {
    if tool.starts_with("vmio_") { tool.to_string() } else { format!("vmio_{tool}") }
}

/// One part of an agent name, made from text that may contain anything.
pub fn name_part(raw: &str) -> String {
    let clean: String = raw
        .chars()
        .map(|c| if c == '/' || c.is_control() { '-' } else { c })
        .take(80)
        .collect();
    let clean = clean.trim();
    if clean.is_empty() { "unnamed".to_string() } else { clean.to_string() }
}

/// `star/<tenant>/<worker>`, so that a tenant only ever ends its own agents.
pub fn agent_name(tenant: &str, worker: &str) -> String {
    format!("{ROOT_AGENT}/{}/{}", name_part(tenant), name_part(worker))
}

/// Calls VMIO on behalf of one agent. Cheap to clone.
#[derive(Debug, Clone)]
pub struct VmioClient {
    http: reqwest::Client,
    url: Url,
    token: Option<String>,
    agent: String,
}

impl VmioClient {
    /// A client for the service at `url`, which must be on this computer:
    /// whoever answers there gets to see screenshots and typed text.
    pub fn new(url: &str, token: Option<String>, agent: impl Into<String>) -> Result<Self, VmioError> {
        let denied = |why: String| VmioError::Denied(format!("STAR_VMIO_URL {url:?} {why}"));
        let url = Url::parse(url.trim()).map_err(|e| denied(format!("is not a URL: {e}")))?;
        let local = matches!(url.host_str(), Some("127.0.0.1" | "localhost" | "[::1]"));
        if url.scheme() != "http" || !local {
            return Err(denied("must be http on this computer (127.0.0.1)".to_string()));
        }
        let http = reqwest::Client::builder()
            // A system proxy must never see desktop content.
            .no_proxy()
            .redirect(reqwest::redirect::Policy::none())
            .connect_timeout(Duration::from_secs(2))
            .timeout(CALL_TIMEOUT)
            .build()
            .map_err(|e| VmioError::Unreachable(e.to_string()))?;
        Ok(Self { http, url, token, agent: agent.into() })
    }

    /// As configured by `STAR_VMIO_URL` and `VMIO_TOKEN`.
    pub fn from_env(agent: impl Into<String>) -> Result<Self, VmioError> {
        let url = std::env::var("STAR_VMIO_URL").unwrap_or_else(|_| DEFAULT_URL.to_string());
        Self::new(&url, std::env::var("VMIO_TOKEN").ok().filter(|t| !t.is_empty()), agent)
    }

    /// The same service for another agent.
    pub fn as_agent(&self, agent: impl Into<String>) -> Self {
        Self { agent: agent.into(), ..self.clone() }
    }

    /// Who this client acts for.
    pub fn agent(&self) -> &str {
        &self.agent
    }

    /// Whether the service answers.
    pub async fn is_running(&self) -> bool {
        let Ok(url) = self.url.join("/health") else { return false };
        let answer = self.http.get(url).timeout(Duration::from_secs(2)).send().await;
        answer.is_ok_and(|r| r.status().is_success())
    }

    /// Run a tool. This does not check [`gate`].
    pub async fn call(&self, tool: &str, arguments: Value) -> Result<Value, VmioError> {
        let unreachable = |e: reqwest::Error| VmioError::Unreachable(e.without_url().to_string());
        let url = self.url.join("/call").map_err(|e| VmioError::Denied(e.to_string()))?;
        let mut request = self.http.post(url).header("x-vmio-agent", percent_encoded(&self.agent));
        if let Some(token) = &self.token {
            request = request.header("x-vmio-token", token);
        }
        let response = request.json(&json!({ "method": tool, "params": arguments })).send().await.map_err(unreachable)?;
        let status = response.status();
        let body: Value = response
            .json()
            .await
            .map_err(|e| VmioError::Unreachable(format!("HTTP {status}, unreadable answer: {}", e.without_url())))?;
        if body["ok"] == true {
            return Ok(body["result"].clone());
        }
        Err(VmioError::Refused {
            code: body["code"].as_str().unwrap_or("error").to_string(),
            message: body["error"].as_str().unwrap_or("VMIO gave no reason").to_string(),
            details: body["details"].clone(),
        })
    }

    /// End this agent and everything below it: actions, claims and devices.
    pub async fn end(&self) -> Result<Value, VmioError> {
        self.call("vmio_agent_release", json!({ "target": self.agent })).await
    }
}

fn percent_encoded(s: &str) -> String {
    s.bytes()
        .map(|b| if b.is_ascii_graphic() && b != b'%' { char::from(b).to_string() } else { format!("%{b:02X}") })
        .collect()
}

/// Stops all of Star's desktop control at once, and keeps it stopped.
#[derive(Debug, Default)]
pub struct KillSwitch {
    stopped: AtomicBool,
    under_way: AtomicUsize,
}

struct UnderWay<'a>(&'a AtomicUsize);

impl Drop for UnderWay<'_> {
    fn drop(&mut self) {
        self.0.fetch_sub(1, Ordering::SeqCst);
    }
}

impl KillSwitch {
    /// A switch that is off.
    pub const fn new() -> Self {
        Self { stopped: AtomicBool::new(false), under_way: AtomicUsize::new(0) }
    }

    /// Whether desktop actions are refused right now.
    pub fn is_stopped(&self) -> bool {
        self.stopped.load(Ordering::SeqCst)
    }

    /// Allow desktop actions again.
    pub fn reset(&self) {
        self.stopped.store(false, Ordering::SeqCst);
    }

    /// Check [`gate`] and the switch, then run the tool.
    pub async fn run(&self, client: &VmioClient, tool: &str, arguments: Value, approved: bool) -> Result<Value, VmioError> {
        let read_only = gate(tool, &arguments, approved)?;
        // Counted before looking, or `stop` could miss a call about to start.
        self.under_way.fetch_add(1, Ordering::SeqCst);
        let _under_way = UnderWay(&self.under_way);
        if !read_only && self.is_stopped() {
            return Err(VmioError::Stopped);
        }
        client.call(tool, arguments).await
    }

    /// Refuse new actions, then end the ones under way.
    pub async fn stop(&self, client: &VmioClient) -> Result<Value, VmioError> {
        self.stopped.store(true, Ordering::SeqCst);
        let root = client.as_agent(ROOT_AGENT);
        let mut ended = root.end().await?;
        // A call sent just before may have reached VMIO only after that.
        for _ in 0..20 {
            if self.under_way.load(Ordering::SeqCst) == 0 {
                break;
            }
            tokio::time::sleep(Duration::from_millis(50)).await;
            let more = root.end().await?;
            for key in ["released", "devices"] {
                if let (Some(all), Some(new)) = (ended[key].as_array_mut(), more[key].as_array()) {
                    for v in new {
                        if !all.contains(v) {
                            all.push(v.clone());
                        }
                    }
                }
            }
        }
        Ok(ended)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn approval_cannot_be_avoided_by_nesting() {
        assert!(gate("vmio_ui_tree", &Value::Null, false).unwrap());
        assert!(gate("vmio_keyboard_type", &Value::Null, false).is_err());
        assert!(!gate("vmio_keyboard_type", &Value::Null, true).unwrap());
        assert!(gate("vmio_agent_release", &json!({}), false).is_ok());
        assert!(gate("vmio_agent_release", &json!({ "target": "other" }), false).is_err());
        let look = json!({ "steps": [{ "tool": "vmio_ui_tree" }, { "tool": "assert" }] });
        assert!(gate("vmio_sequence", &look, false).unwrap());
        let mut claims = look.clone();
        claims["claim"] = json!([{ "foreground": true }]);
        assert!(gate("vmio_sequence", &claims, false).is_err());
        for steps in [
            json!([{ "tool": "mouse_click" }]),
            json!([{ "tool": "vmio_ui_tree", "name": "vmio_mouse_click" }]),
            json!([{ "method": "vmio_parallel", "params": { "calls": [{ "tool": "vmio_key_down" }] } }]),
            json!([{}]),
            json!("vmio_ui_tree"),
        ] {
            assert!(gate("vmio_sequence", &json!({ "steps": steps }), false).is_err(), "{steps}");
        }
        for tool in ["vmio_companion_start", "exec_shell", ""] {
            assert!(gate(tool, &Value::Null, true).is_err(), "{tool}");
        }
    }

    #[test]
    fn the_approved_mode_also_binds_nested_steps() {
        let nest = |mode: Value| json!({ "steps": [{ "tool": "create_set", "arguments": { "mode": mode } }] });
        assert!(settle_mode("vmio_sequence", &mut nest(json!("global")), "window").is_err());
        assert!(settle_mode("vmio_sequence", &mut nest(json!("window")), "window").is_ok());
        let mut deep = json!({ "steps": [{ "method": "vmio_parallel", "params": { "calls": [{ "tool": "vmio_create_device" }] } }] });
        settle_mode("vmio_sequence", &mut deep, "focus").unwrap();
        assert_eq!(deep["steps"][0]["params"]["calls"][0]["arguments"]["mode"], "focus");
        // Claims have a mode of their own, which is not about delivery.
        assert!(settle_mode("vmio_claim", &mut json!({ "mode": "read" }), "window").is_ok());
    }

    #[test]
    fn names_stay_inside_their_tenant() {
        assert_eq!(agent_name("t1", "coder"), "star/t1/coder");
        assert_eq!(agent_name("t1", "../t2/x\n"), "star/t1/..-t2-x-");
        assert_eq!(agent_name("t1", "  "), "star/t1/unnamed");
        assert_eq!(percent_encoded("star/运行 7%"), "star/%E8%BF%90%E8%A1%8C%207%25");
    }

    #[test]
    fn only_a_service_on_this_computer_is_accepted() {
        assert!(VmioClient::new(DEFAULT_URL, None, "a").is_ok());
        for url in ["http://192.168.1.5:8765", "https://127.0.0.1", "http://127.0.0.1.evil.test", "http://localhost@evil.test", "nonsense"] {
            assert!(VmioClient::new(url, None, "a").is_err(), "{url}");
        }
    }

    #[tokio::test]
    async fn a_silent_service_is_an_error_and_the_switch_holds_anyway() {
        let client = VmioClient::new("http://127.0.0.1:9", None, "a").unwrap();
        let switch = KillSwitch::new();
        assert!(!client.is_running().await);
        assert_eq!(switch.run(&client, "vmio_status", Value::Null, false).await.unwrap_err().code(), "unreachable");
        assert!(switch.stop(&client).await.is_err());
        assert_eq!(switch.run(&client, "vmio_key_press", json!({}), true).await.unwrap_err().code(), "stopped");
        switch.reset();
        assert_eq!(switch.run(&client, "vmio_key_press", json!({}), true).await.unwrap_err().code(), "unreachable");
    }
}
