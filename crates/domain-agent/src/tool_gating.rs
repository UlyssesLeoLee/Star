//! Stage-aware dynamic tool gating and deferred tool loading.
//!
//! Reduces prompt schema bloat by exposing full tool definitions only for tools
//! permitted in the active [`WorkflowStage`] (or explicitly expanded on demand),
//! while rendering all remaining tools as a compact `<deferred_tools>` index.

use serde::{Deserialize, Serialize};

/// Lifecycle stage of an agent workflow used to gate tool visibility.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum WorkflowStage {
    /// Task decomposition, WBS planning, and orchestration setup.
    Planning,
    /// Read-only codebase exploration, search, and requirement discovery.
    Discovery,
    /// Active file editing, code generation, and local workspace mutation.
    Implementation,
    /// Automated test execution, linting, and diff inspection.
    Verification,
    /// Release tagging, changelog publishing, and deployment promotion.
    Release,
}

impl WorkflowStage {
    /// Returns the canonical snake_case identifier for this workflow stage.
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Planning => "planning",
            Self::Discovery => "discovery",
            Self::Implementation => "implementation",
            Self::Verification => "verification",
            Self::Release => "release",
        }
    }

    /// Returns `true` for read-only stages where destructive tools must never be expanded.
    pub fn is_read_only(&self) -> bool {
        matches!(self, Self::Planning | Self::Discovery | Self::Verification)
    }
}

/// Metadata describing an agent tool and its stage-gating constraints.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ToolDescriptor {
    /// Unique tool name invoked by the model.
    pub name: String,
    /// Concise single-line summary used in the deferred tool index.
    pub summary: String,
    /// Workflow stages in which this tool's full schema is loaded by default.
    pub allowed_stages: Vec<WorkflowStage>,
    /// Estimated prompt token cost of the tool's full JSON schema.
    pub schema_tokens_estimate: u32,
    /// Whether the tool performs destructive or irreversible actions.
    pub destructive: bool,
}

/// Output of stage-aware tool selection and deferred index generation.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ToolGatingResult {
    /// Tools whose full schemas are active for the current stage.
    pub active_tools: Vec<ToolDescriptor>,
    /// Compact `"<name>: <summary>"` entries for deferred tools.
    pub deferred_index: Vec<String>,
    /// Total estimated schema tokens saved by deferring inactive tools.
    pub saved_schema_tokens: u32,
}

/// Gate that partitions a tool catalog into active schemas and a deferred index
/// according to the current [`WorkflowStage`] and any explicitly expanded tools.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct StageToolGate {
    /// Full catalog of known tools managed by this gate.
    pub catalog: Vec<ToolDescriptor>,
}

impl Default for StageToolGate {
    fn default() -> Self {
        Self::with_default_pm_catalog()
    }
}

impl StageToolGate {
    /// Creates a new [`StageToolGate`] backed by the provided tool catalog.
    pub fn new(catalog: Vec<ToolDescriptor>) -> Self {
        Self { catalog }
    }

    /// Creates a new [`StageToolGate`] initialized with [`Self::default_pm_catalog`].
    pub fn with_default_pm_catalog() -> Self {
        Self {
            catalog: Self::default_pm_catalog(),
        }
    }

    /// Returns a slice of all tools registered in this gate's catalog.
    pub fn catalog(&self) -> &[ToolDescriptor] {
        &self.catalog
    }

    /// Builds the default project-management and engineering tool catalog
    /// spanning planning, discovery, implementation, verification, and release.
    pub fn default_pm_catalog() -> Vec<ToolDescriptor> {
        vec![
            ToolDescriptor {
                name: "update_wbs".to_string(),
                summary: "Update work breakdown structure tasks and dependencies".to_string(),
                allowed_stages: vec![WorkflowStage::Planning, WorkflowStage::Implementation],
                schema_tokens_estimate: 320,
                destructive: false,
            },
            ToolDescriptor {
                name: "create_work_item".to_string(),
                summary: "Create a tracked work item with acceptance criteria".to_string(),
                allowed_stages: vec![WorkflowStage::Planning],
                schema_tokens_estimate: 280,
                destructive: false,
            },
            ToolDescriptor {
                name: "dispatch_swarm".to_string(),
                summary: "Dispatch scoped subtasks to parallel swarm workers".to_string(),
                allowed_stages: vec![WorkflowStage::Planning, WorkflowStage::Implementation],
                schema_tokens_estimate: 410,
                destructive: false,
            },
            ToolDescriptor {
                name: "request_approval".to_string(),
                summary: "Request explicit human approval before gated actions".to_string(),
                allowed_stages: vec![WorkflowStage::Planning, WorkflowStage::Release],
                schema_tokens_estimate: 240,
                destructive: false,
            },
            ToolDescriptor {
                name: "read_file".to_string(),
                summary: "Read file contents from the active workspace".to_string(),
                allowed_stages: vec![
                    WorkflowStage::Planning,
                    WorkflowStage::Discovery,
                    WorkflowStage::Implementation,
                    WorkflowStage::Verification,
                ],
                schema_tokens_estimate: 190,
                destructive: false,
            },
            ToolDescriptor {
                name: "grep_search".to_string(),
                summary: "Search workspace files by regex or literal pattern".to_string(),
                allowed_stages: vec![
                    WorkflowStage::Planning,
                    WorkflowStage::Discovery,
                    WorkflowStage::Implementation,
                    WorkflowStage::Verification,
                ],
                schema_tokens_estimate: 230,
                destructive: false,
            },
            ToolDescriptor {
                name: "list_files".to_string(),
                summary: "List directory entries and project file layout".to_string(),
                allowed_stages: vec![WorkflowStage::Discovery, WorkflowStage::Implementation],
                schema_tokens_estimate: 160,
                destructive: false,
            },
            ToolDescriptor {
                name: "edit_file".to_string(),
                summary: "Apply targeted edits to an existing workspace file".to_string(),
                allowed_stages: vec![WorkflowStage::Implementation],
                schema_tokens_estimate: 380,
                destructive: false,
            },
            ToolDescriptor {
                name: "write_file".to_string(),
                summary: "Create or overwrite a file in the workspace".to_string(),
                allowed_stages: vec![WorkflowStage::Implementation],
                schema_tokens_estimate: 260,
                destructive: false,
            },
            ToolDescriptor {
                name: "delete_file".to_string(),
                summary: "Delete a file from the active workspace".to_string(),
                allowed_stages: vec![WorkflowStage::Implementation],
                schema_tokens_estimate: 180,
                destructive: true,
            },
            ToolDescriptor {
                name: "run_tests".to_string(),
                summary: "Execute unit and integration test suites".to_string(),
                allowed_stages: vec![WorkflowStage::Implementation, WorkflowStage::Verification],
                schema_tokens_estimate: 310,
                destructive: false,
            },
            ToolDescriptor {
                name: "run_linter".to_string(),
                summary: "Run static analysis, formatting, and lint checks".to_string(),
                allowed_stages: vec![WorkflowStage::Verification],
                schema_tokens_estimate: 220,
                destructive: false,
            },
            ToolDescriptor {
                name: "inspect_diff".to_string(),
                summary: "Inspect staged and unstaged git diffs for review".to_string(),
                allowed_stages: vec![WorkflowStage::Verification, WorkflowStage::Release],
                schema_tokens_estimate: 200,
                destructive: false,
            },
            ToolDescriptor {
                name: "create_release_tag".to_string(),
                summary: "Create a signed release tag on the target commit".to_string(),
                allowed_stages: vec![WorkflowStage::Release],
                schema_tokens_estimate: 270,
                destructive: true,
            },
            ToolDescriptor {
                name: "publish_changelog".to_string(),
                summary: "Generate and publish release notes for the build".to_string(),
                allowed_stages: vec![WorkflowStage::Release],
                schema_tokens_estimate: 250,
                destructive: false,
            },
            ToolDescriptor {
                name: "promote_deployment".to_string(),
                summary: "Promote a verified artifact to production".to_string(),
                allowed_stages: vec![WorkflowStage::Release],
                schema_tokens_estimate: 340,
                destructive: true,
            },
        ]
    }

    /// Partitions the catalog for `stage`, returning full descriptors for tools
    /// allowed in `stage` or listed in `explicitly_expanded`, and placing all
    /// remaining tools into `deferred_index` as `"<name>: <summary>"`.
    pub fn select_for_stage(
        &self,
        stage: WorkflowStage,
        explicitly_expanded: &[String],
    ) -> ToolGatingResult {
        let mut active_tools = Vec::new();
        let mut deferred_index = Vec::new();
        let mut saved_schema_tokens: u32 = 0;

        for tool in &self.catalog {
            let can_expand = !(stage.is_read_only() && tool.destructive);
            let is_active = tool.allowed_stages.contains(&stage)
                || (can_expand && explicitly_expanded.iter().any(|name| name == &tool.name));
            if is_active {
                active_tools.push(tool.clone());
            } else {
                deferred_index.push(format!("{}: {}", tool.name, tool.summary));
                saved_schema_tokens =
                    saved_schema_tokens.saturating_add(tool.schema_tokens_estimate);
            }
        }

        ToolGatingResult {
            active_tools,
            deferred_index,
            saved_schema_tokens,
        }
    }

    /// Returns `true` if `tool_name` exists in the catalog and is either allowed
    /// in `stage` or present in `explicitly_expanded`.
    pub fn is_tool_permitted(
        &self,
        stage: WorkflowStage,
        tool_name: &str,
        explicitly_expanded: &[String],
    ) -> bool {
        self.catalog
            .iter()
            .find(|t| t.name == tool_name)
            .is_some_and(|tool| {
                let can_expand = !(stage.is_read_only() && tool.destructive);
                tool.allowed_stages.contains(&stage)
                    || (can_expand && explicitly_expanded.iter().any(|name| name == tool_name))
            })
    }

    /// Renders the deferred tool index as a `<deferred_tools>...</deferred_tools>`
    /// XML block suitable for injection into the system prompt.
    pub fn render_deferred_index_block(&self, result: &ToolGatingResult) -> String {
        if result.deferred_index.is_empty() {
            return "<deferred_tools></deferred_tools>".to_string();
        }
        let mut out = String::from("<deferred_tools>\n");
        for entry in &result.deferred_index {
            out.push_str("- ");
            out.push_str(entry);
            out.push('\n');
        }
        out.push_str("</deferred_tools>");
        out
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn stage_filtering_isolates_tools_by_workflow_stage() {
        let gate = StageToolGate::with_default_pm_catalog();

        let discovery = gate.select_for_stage(WorkflowStage::Discovery, &[]);
        let discovery_names: Vec<&str> = discovery
            .active_tools
            .iter()
            .map(|t| t.name.as_str())
            .collect();
        assert_eq!(
            discovery_names,
            vec!["read_file", "grep_search", "list_files"]
        );
        assert!(discovery.active_tools.iter().all(|t| !t.destructive));
        assert!(!gate.is_tool_permitted(WorkflowStage::Discovery, "edit_file", &[]));
        assert!(!gate.is_tool_permitted(WorkflowStage::Discovery, "promote_deployment", &[]));

        // Adversarial check: destructive tools MUST NOT be expandable in read-only stages
        let malicious_expand = vec!["delete_file".to_string(), "promote_deployment".to_string()];
        assert!(!gate.is_tool_permitted(
            WorkflowStage::Discovery,
            "delete_file",
            &malicious_expand
        ));
        assert!(!gate.is_tool_permitted(
            WorkflowStage::Planning,
            "promote_deployment",
            &malicious_expand
        ));
        let guarded = gate.select_for_stage(WorkflowStage::Discovery, &malicious_expand);
        assert!(guarded.active_tools.iter().all(|t| !t.destructive));

        let release = gate.select_for_stage(WorkflowStage::Release, &[]);
        let release_names: Vec<&str> = release
            .active_tools
            .iter()
            .map(|t| t.name.as_str())
            .collect();
        assert!(release_names.contains(&"create_release_tag"));
        assert!(release_names.contains(&"publish_changelog"));
        assert!(release_names.contains(&"promote_deployment"));
        assert!(!release_names.contains(&"edit_file"));
    }

    #[test]
    fn deferred_schema_token_savings_match_catalog_partition() {
        let gate = StageToolGate::with_default_pm_catalog();
        let total_tokens: u32 = gate
            .catalog()
            .iter()
            .map(|t| t.schema_tokens_estimate)
            .sum();

        for stage in [
            WorkflowStage::Planning,
            WorkflowStage::Discovery,
            WorkflowStage::Implementation,
            WorkflowStage::Verification,
            WorkflowStage::Release,
        ] {
            let result = gate.select_for_stage(stage, &[]);
            let active_tokens: u32 = result
                .active_tools
                .iter()
                .map(|t| t.schema_tokens_estimate)
                .sum();
            assert_eq!(
                active_tokens + result.saved_schema_tokens,
                total_tokens,
                "token accounting mismatch in stage {}",
                stage.as_str()
            );
            assert!(
                result.saved_schema_tokens > 0,
                "expected positive schema token savings in stage {}",
                stage.as_str()
            );
            assert_eq!(
                result.active_tools.len() + result.deferred_index.len(),
                gate.catalog().len()
            );
        }
    }

    #[test]
    fn explicit_deferred_expansion_activates_tool_and_updates_savings() {
        let gate = StageToolGate::with_default_pm_catalog();
        let baseline = gate.select_for_stage(WorkflowStage::Discovery, &[]);
        let expanded_list = vec!["edit_file".to_string(), "run_tests".to_string()];
        let expanded = gate.select_for_stage(WorkflowStage::Discovery, &expanded_list);

        assert!(gate.is_tool_permitted(WorkflowStage::Discovery, "edit_file", &expanded_list));
        assert!(gate.is_tool_permitted(WorkflowStage::Discovery, "run_tests", &expanded_list));
        assert!(!gate.is_tool_permitted(
            WorkflowStage::Discovery,
            "nonexistent_tool",
            &expanded_list
        ));

        let expected_delta = 380 + 310;
        assert_eq!(
            baseline.saved_schema_tokens - expanded.saved_schema_tokens,
            expected_delta
        );
        assert!(expanded.active_tools.iter().any(|t| t.name == "edit_file"));
        assert!(expanded.active_tools.iter().any(|t| t.name == "run_tests"));
        assert!(!expanded
            .deferred_index
            .iter()
            .any(|entry| entry.starts_with("edit_file:")));
    }

    #[test]
    fn render_deferred_index_block_formats_xml_for_non_empty_and_empty_results() {
        let gate = StageToolGate::with_default_pm_catalog();
        let discovery = gate.select_for_stage(WorkflowStage::Discovery, &[]);
        let xml = gate.render_deferred_index_block(&discovery);

        assert!(xml.starts_with("<deferred_tools>\n"));
        assert!(xml.ends_with("\n</deferred_tools>"));
        assert!(xml.contains("- edit_file: Apply targeted edits to an existing workspace file"));
        assert!(xml.contains("- promote_deployment: Promote a verified artifact to production"));

        let all_names: Vec<String> = gate.catalog().iter().map(|t| t.name.clone()).collect();
        let none_deferred = gate.select_for_stage(WorkflowStage::Implementation, &all_names);
        assert!(none_deferred.deferred_index.is_empty());
        assert_eq!(none_deferred.saved_schema_tokens, 0);
        assert_eq!(
            gate.render_deferred_index_block(&none_deferred),
            "<deferred_tools></deferred_tools>"
        );
    }
}
