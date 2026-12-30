// SPDX-License-Identifier: MIT OR Apache-2.0
//! Desktop work as a task of `star-dispatcher`.

use crate::{agent_name, gate, KillSwitch, VmioClient, VmioError};
use async_trait::async_trait;
use serde::Deserialize;
use serde_json::{json, Value};
use star_dispatcher::{AgentTask, AgentTaskExecutor, DispatchError, SubAgent, SubAgentArchetype};
use std::sync::Arc;

/// `AgentTask::kind` of the tasks that [`DesktopAgent`] takes on.
pub const DESKTOP_TASK_KIND: &str = "desktop_control";

/// `AgentTask::payload` of a desktop task.
#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct DesktopTask {
    /// What the task is for; shown to agents that have to wait for it.
    #[serde(default)]
    pub purpose: String,
    /// What nobody else may touch meanwhile, as in `vmio_claim`.
    #[serde(default)]
    pub claim: Vec<Value>,
    /// How long to wait for that.
    #[serde(default)]
    pub wait_ms: u64,
    /// `{tool, arguments}` in order; the first failure ends the task.
    pub steps: Vec<Value>,
    /// What must be true at the end, as in `vmio_assert`.
    pub checks: Vec<Value>,
    /// How long that may take to become true.
    #[serde(default = "five_seconds")]
    pub check_timeout_ms: u64,
    /// A person has approved the steps.
    #[serde(default)]
    pub approved: bool,
}

fn five_seconds() -> u64 {
    5_000
}

/// Runs desktop tasks, each as an agent of its own: it claims what it needs,
/// works, proves the result and leaves nothing behind, also when it fails or
/// the dispatcher drops it.
pub struct DesktopAgent {
    client: VmioClient,
    switch: Arc<KillSwitch>,
    archetype: SubAgentArchetype,
    others: Option<Arc<dyn AgentTaskExecutor>>,
}

impl DesktopAgent {
    /// An agent working through `client`'s service and obeying `switch`.
    pub fn new(client: VmioClient, switch: Arc<KillSwitch>) -> Self {
        Self { client, switch, archetype: SubAgentArchetype::FreeForm, others: None }
    }

    /// The slot it takes in the `SubAgentRegistry`.
    pub fn with_archetype(mut self, archetype: SubAgentArchetype) -> Self {
        self.archetype = archetype;
        self
    }

    /// Who takes the tasks that are not desktop work.
    pub fn with_others(mut self, others: Arc<dyn AgentTaskExecutor>) -> Self {
        self.others = Some(others);
        self
    }

    async fn work(&self, task: &AgentTask) -> Result<Value, VmioError> {
        let plan: DesktopTask = serde_json::from_value(task.payload.clone())
            .map_err(|e| VmioError::Denied(format!("bad {DESKTOP_TASK_KIND} payload: {e}")))?;
        if plan.steps.is_empty() || plan.checks.is_empty() {
            return Err(VmioError::Denied("a desktop task needs steps, and checks that prove its result".to_string()));
        }
        let mut steps = plan.steps;
        steps.push(json!({
            "tool": "vmio_assert",
            "arguments": { "checks": plan.checks, "timeout_ms": plan.check_timeout_ms },
        }));
        // A repeated task is the same agent, so VMIO recognises the repetition.
        let id = task.task_id.to_string();
        let key = if task.idempotency_key.is_empty() { &id } else { &task.idempotency_key };
        let client = self.client.as_agent(agent_name(&task.tenant_id.to_string(), key));
        let mut arguments = json!({
            "steps": steps, "wait_ms": plan.wait_ms, "purpose": plan.purpose, "idempotency_key": key,
        });
        if !plan.claim.is_empty() {
            arguments["claim"] = json!(plan.claim);
        }
        gate("vmio_sequence", &arguments, plan.approved)?;
        let mut cleanup = Cleanup(Some(client.clone()));
        let result = self.switch.run(&client, "vmio_sequence", arguments, plan.approved).await;
        if let Some(client) = cleanup.0.take() {
            // Whoever ran it first may still be at it under the same name.
            let repeated = result.as_ref().is_ok_and(|r| r["replayed"] == true);
            if !repeated {
                let _ = client.end().await;
            }
        }
        result
    }
}

/// Ends the agent if the task is dropped halfway.
struct Cleanup(Option<VmioClient>);

impl Drop for Cleanup {
    fn drop(&mut self) {
        if let (Some(client), Ok(runtime)) = (self.0.take(), tokio::runtime::Handle::try_current()) {
            runtime.spawn(async move {
                let _ = client.end().await;
            });
        }
    }
}

#[async_trait]
impl AgentTaskExecutor for DesktopAgent {
    async fn execute(&self, task: &AgentTask) -> Result<(), DispatchError> {
        if task.kind != DESKTOP_TASK_KIND {
            return match &self.others {
                Some(others) => others.execute(task).await,
                None => Err(DispatchError::ExecutionFailed(task.task_id, format!("nobody here handles tasks of kind {:?}", task.kind))),
            };
        }
        match self.work(task).await {
            Ok(_) => Ok(()),
            Err(e) => {
                let cancelled = matches!(&e, VmioError::Stopped)
                    || e.code() == "cancelled"
                    || matches!(&e, VmioError::Refused { details, .. } if details["cause"] == "cancelled");
                let why = format!("[{}] {e}", e.code());
                Err(if cancelled {
                    DispatchError::Aborted(task.task_id, why)
                } else {
                    DispatchError::ExecutionFailed(task.task_id, why)
                })
            }
        }
    }
}

#[async_trait]
impl SubAgent for DesktopAgent {
    fn archetype(&self) -> SubAgentArchetype {
        self.archetype
    }

    async fn run(&self, task: &AgentTask) -> Result<(), DispatchError> {
        self.execute(task).await
    }
}
