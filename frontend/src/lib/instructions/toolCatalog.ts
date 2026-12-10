// =====================================================================
// 内置工具目录 (函数调用配置的内置可选项, FR-IP-020)
// =====================================================================
// 静态快照: 工具名与 crates/star-mcp/src/tools 中的源文件一致。
// 尚未与运行时注册表对账 (见 SRS-INSTRUCTION-PROFILE-001 G-IP-3)。
// 本目录只声明"可选择的工具名", 不代表工具已接入执行。
// 用户添加的工具与执行记录汇总出的工具另存于配置库 (见 toolEntries.ts), 不写入本目录。
// =====================================================================

export interface RegisteredTool {
  /** 工具名, 与 crates/star-mcp/src/tools 中的源文件一致。 */
  name: string;
  /** 中文说明 (摘自工具源文件的模块文档)。 */
  description: string;
}

export const TOOL_CATALOG_SOURCE = "crates/star-mcp/src/tools (静态快照)";

export const REGISTERED_TOOLS: readonly RegisteredTool[] = [
  { name: "create_merge_request", description: "创建合并请求（title、base、head、repository_id）" },
  { name: "create_worktree", description: "为任务创建工作树（issue_id，可选分支名）" },
  { name: "find_references", description: "查找符号的引用位置" },
  { name: "get_code_context", description: "获取文件指定行附近的代码上下文" },
  { name: "get_context", description: "获取任务的关联上下文（文件、规范、合并请求）" },
  { name: "get_current_task", description: "获取当前进行中的任务" },
  { name: "get_issue", description: "按 UUID 获取任务详情" },
  { name: "get_pipeline_status", description: "按外部 ID 查询流水线状态" },
  { name: "get_symbol", description: "查询符号定义" },
  { name: "get_workspace", description: "按 UUID 获取工作区" },
  { name: "get_worktree", description: "按 UUID 获取工作树" },
  { name: "request_review", description: "为合并请求请求评审" },
  { name: "run_validation", description: "在工作树上运行校验（构建、lint、类型检查等）" },
  { name: "search_code", description: "搜索代码与资源" },
  { name: "search_issues", description: "按状态与项目搜索任务" },
  { name: "submit", description: "提交工作树变更并执行校验流程" },
];

/** 工具名格式: 小写字母开头, 仅含小写字母、数字、下划线, 最长 64。 */
export const TOOL_NAME_PATTERN = /^[a-z][a-z0-9_]{0,63}$/;

/** 内置工具名 (目录顺序)。 */
export const BUILTIN_TOOL_NAMES: readonly string[] = REGISTERED_TOOLS.map((tool) => tool.name);

const TOOL_INDEX: ReadonlyMap<string, number> = new Map(REGISTERED_TOOLS.map((tool, index) => [tool.name, index]));

export function isRegisteredTool(name: string): boolean {
  return TOOL_INDEX.has(name);
}

/** 目录中的位置; 不在目录中返回 -1。 */
export function toolCatalogIndex(name: string): number {
  return TOOL_INDEX.get(name) ?? -1;
}

/** 按内置目录顺序排列工具名, 并去掉不在目录中的名称 (确定性输出)。 */
export function orderTools(names: readonly string[]): string[] {
  return names
    .filter((name) => TOOL_INDEX.has(name))
    .slice()
    .sort((a, b) => toolCatalogIndex(a) - toolCatalogIndex(b));
}

/**
 * 可选工具名: 内置工具 (目录顺序) 在前, 其后是用户添加与执行记录汇总的工具 (按传入顺序), 去重。
 * 与内置同名的传入名称被忽略 (内置优先)。
 */
export function availableToolNames(extraNames: readonly string[] = []): string[] {
  const seen = new Set<string>(BUILTIN_TOOL_NAMES);
  const extra: string[] = [];
  for (const name of extraNames) {
    if (!seen.has(name)) {
      seen.add(name);
      extra.push(name);
    }
  }
  return [...BUILTIN_TOOL_NAMES, ...extra];
}

/** 按可选工具的顺序排列工具名, 并去掉不可选的名称 (确定性输出)。 */
export function orderAvailable(names: readonly string[], available: readonly string[]): string[] {
  const index = new Map<string, number>();
  available.forEach((name, position) => index.set(name, position));
  return names
    .filter((name) => index.has(name))
    .slice()
    .sort((a, b) => (index.get(a) ?? 0) - (index.get(b) ?? 0));
}
