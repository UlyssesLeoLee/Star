// =====================================================================
// toolGating.ts — Stage-Aware Dynamic Tool Gating & Deferred Loading
// Mirrors crates/domain-agent/src/tool_gating.rs
// =====================================================================

export type WorkflowStage =
  | "planning"
  | "discovery"
  | "implementation"
  | "verification"
  | "release";

export interface ToolDescriptor {
  name: string;
  summary: string;
  allowedStages: WorkflowStage[];
  schemaTokensEstimate: number;
  destructive: boolean;
}

export interface ToolGatingResult {
  activeTools: ToolDescriptor[];
  deferredIndex: string[];
  savedSchemaTokens: number;
}

export const DEFAULT_PM_TOOL_CATALOG: readonly ToolDescriptor[] = [
  {
    name: "update_wbs",
    summary: "Update work breakdown structure tasks and dependencies",
    allowedStages: ["planning", "implementation"],
    schemaTokensEstimate: 320,
    destructive: false,
  },
  {
    name: "create_work_item",
    summary: "Create a tracked work item with acceptance criteria",
    allowedStages: ["planning"],
    schemaTokensEstimate: 280,
    destructive: false,
  },
  {
    name: "dispatch_swarm",
    summary: "Dispatch scoped subtasks to parallel swarm workers",
    allowedStages: ["planning", "implementation"],
    schemaTokensEstimate: 410,
    destructive: false,
  },
  {
    name: "request_approval",
    summary: "Request explicit human approval before gated actions",
    allowedStages: ["planning", "release"],
    schemaTokensEstimate: 240,
    destructive: false,
  },
  {
    name: "read_file",
    summary: "Read file contents from the active workspace",
    allowedStages: ["planning", "discovery", "implementation", "verification"],
    schemaTokensEstimate: 190,
    destructive: false,
  },
  {
    name: "grep_search",
    summary: "Search workspace files by regex or literal pattern",
    allowedStages: ["planning", "discovery", "implementation", "verification"],
    schemaTokensEstimate: 230,
    destructive: false,
  },
  {
    name: "list_files",
    summary: "List directory entries and project file layout",
    allowedStages: ["discovery", "implementation"],
    schemaTokensEstimate: 160,
    destructive: false,
  },
  {
    name: "edit_file",
    summary: "Apply targeted edits to an existing workspace file",
    allowedStages: ["implementation"],
    schemaTokensEstimate: 380,
    destructive: false,
  },
  {
    name: "write_file",
    summary: "Create or overwrite a file in the workspace",
    allowedStages: ["implementation"],
    schemaTokensEstimate: 260,
    destructive: false,
  },
  {
    name: "delete_file",
    summary: "Delete a file from the active workspace",
    allowedStages: ["implementation"],
    schemaTokensEstimate: 180,
    destructive: true,
  },
  {
    name: "run_tests",
    summary: "Execute unit and integration test suites",
    allowedStages: ["implementation", "verification"],
    schemaTokensEstimate: 310,
    destructive: false,
  },
  {
    name: "run_linter",
    summary: "Run static analysis, formatting, and lint checks",
    allowedStages: ["verification"],
    schemaTokensEstimate: 220,
    destructive: false,
  },
  {
    name: "inspect_diff",
    summary: "Inspect staged and unstaged git diffs for review",
    allowedStages: ["verification", "release"],
    schemaTokensEstimate: 200,
    destructive: false,
  },
  {
    name: "create_release_tag",
    summary: "Create a signed release tag on the target commit",
    allowedStages: ["release"],
    schemaTokensEstimate: 270,
    destructive: true,
  },
  {
    name: "publish_changelog",
    summary: "Generate and publish release notes for the build",
    allowedStages: ["release"],
    schemaTokensEstimate: 250,
    destructive: false,
  },
  {
    name: "promote_deployment",
    summary: "Promote a verified artifact to production",
    allowedStages: ["release"],
    schemaTokensEstimate: 340,
    destructive: true,
  },
];

function isReadOnlyStage(stage: WorkflowStage): boolean {
  return stage === "planning" || stage === "discovery" || stage === "verification";
}

export function selectToolsForStage(
  stage: WorkflowStage,
  catalog: readonly ToolDescriptor[] = DEFAULT_PM_TOOL_CATALOG,
  expanded: readonly string[] = [],
): ToolGatingResult {
  const expandedSet = new Set(expanded);
  const activeTools: ToolDescriptor[] = [];
  const deferredIndex: string[] = [];
  let savedSchemaTokens = 0;

  for (const tool of catalog) {
    const canExpand = !(isReadOnlyStage(stage) && tool.destructive);
    const isActive =
      tool.allowedStages.includes(stage) ||
      (canExpand && expandedSet.has(tool.name));
    if (isActive) {
      activeTools.push(tool);
    } else {
      deferredIndex.push(`${tool.name}: ${tool.summary}`);
      savedSchemaTokens += tool.schemaTokensEstimate;
    }
  }

  return {
    activeTools,
    deferredIndex,
    savedSchemaTokens,
  };
}

export function isToolPermitted(
  stage: WorkflowStage,
  toolName: string,
  catalog: readonly ToolDescriptor[] = DEFAULT_PM_TOOL_CATALOG,
  expanded: readonly string[] = [],
): boolean {
  const tool = catalog.find((entry) => entry.name === toolName);
  if (!tool) {
    return false;
  }
  const canExpand = !(isReadOnlyStage(stage) && tool.destructive);
  return (
    tool.allowedStages.includes(stage) ||
    (canExpand && expanded.includes(toolName))
  );
}

export function renderDeferredToolsBlock(result: ToolGatingResult): string {
  if (result.deferredIndex.length === 0) {
    return "<deferred_tools></deferred_tools>";
  }
  const lines = result.deferredIndex.map((entry) => `- ${entry}`);
  return `<deferred_tools>\n${lines.join("\n")}\n</deferred_tools>`;
}
