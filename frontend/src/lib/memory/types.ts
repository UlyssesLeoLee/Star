// =====================================================================
// 记忆模块 — 类型、枚举与标签 (本地草稿)
// =====================================================================
// 本地草稿只保存在本浏览器 (localStorage star-memory:v1)。
// 未接入 Memory Owner, 不参与任何 Agent / Run 注入 (SRS-MEMORY-MODULE-001 C-MU-2)。
// 作用域与类型取值与 SRS-MEMORY-MANAGEMENT-001 §1 保持一致。
// =====================================================================

/** 作用域 (SRS-MEMORY-MANAGEMENT-001 §1.1)。 */
export const MEMORY_SCOPES = ["task_card", "canvas", "worktree", "lane", "project", "user_global"] as const;
export type MemoryScope = (typeof MEMORY_SCOPES)[number];

/** 类型 (SRS-MEMORY-MANAGEMENT-001 §1.2)。 */
export const MEMORY_KINDS = ["semantic", "episodic", "user", "workflow", "knowledge_reference"] as const;
export type MemoryKind = (typeof MEMORY_KINDS)[number];

/** 本地状态: 草稿 / 生效 / 归档。只表示本浏览器内的使用意图。 */
export const MEMORY_STATES = ["draft", "active", "archived"] as const;
export type MemoryState = (typeof MEMORY_STATES)[number];

/** IPA 流程内的生效时间点: 前处理 / 主处理 / 后处理 (FR-MU-041)。 */
export const MEMORY_TIMINGS = ["pre", "main", "post"] as const;
export type MemoryTiming = (typeof MEMORY_TIMINGS)[number];

/** 有界性约束 (NFR-MU-01 / FR-MU-010 / FR-MU-020 / FR-MU-024)。 */
export const MEMORY_LIMITS = {
  titleMax: 80,
  contentMax: 4000,
  scopeRefMax: 120,
  importanceMin: 1,
  importanceMax: 5,
  historyMax: 5,
  entriesMax: 500,
  contextWindowMin: 1000,
  contextWindowMax: 2000000,
  capPercentMin: 1,
  capPercentMax: 100,
  summaryCharsMin: 20,
  summaryCharsMax: 400,
  requirementImportMax: 100,
} as const;

/** 截断摘要追加的标记 (本模块不调用模型, 只做确定性截断)。 */
export const MEMORY_SUMMARY_MARK = "…[已压缩]";

/**
 * 要件锚点编号 (FR-MU-023): 功能需求 FR-XX-000 或非功能需求 NFR-XX-00。
 * 种类由前缀推导, 不单独存储。编号即书签, 保存后不可修改。
 */
export const REQUIREMENT_CODE_PATTERN = /^(FR|NFR)-[A-Z]{2,4}-\d{2,4}$/;

export type MemoryRequirementKind = "functional" | "non_functional";

export const MEMORY_REQUIREMENT_KIND_LABEL: Record<MemoryRequirementKind, string> = {
  functional: "功能需求 (FR)",
  non_functional: "非功能需求 (NFR)",
};

export const MEMORY_SCOPE_LABEL: Record<MemoryScope, string> = {
  task_card: "任务卡",
  canvas: "画布",
  worktree: "工作树",
  lane: "Lane",
  project: "项目",
  user_global: "用户全局",
};

export const MEMORY_KIND_LABEL: Record<MemoryKind, string> = {
  semantic: "语义",
  episodic: "情景",
  user: "用户",
  workflow: "工作流",
  knowledge_reference: "知识引用",
};

export const MEMORY_STATE_LABEL: Record<MemoryState, string> = {
  draft: "草稿",
  active: "生效",
  archived: "归档",
};

export const MEMORY_TIMING_LABEL: Record<MemoryTiming, string> = {
  pre: "前处理",
  main: "主处理",
  post: "后处理",
};

export const MEMORY_TIMING_HINT: Record<MemoryTiming, string> = {
  pre: "流程开始前纳入上下文",
  main: "流程执行过程中纳入上下文",
  post: "流程结束后纳入上下文（复盘与沉淀）",
};

/**
 * 压缩口径 (FR-MU-022): 全局 (未绑定流程的条目) 或某个 IPA 流程的某个生效时间点。
 * 占用与压缩计划只针对该口径下的生效集合, 与生效预览 (FR-MU-042) 一致。
 */
export type MemoryContext =
  | { kind: "global" }
  | { kind: "process"; ipaSkillId: string; timing: MemoryTiming };

export const GLOBAL_MEMORY_CONTEXT: MemoryContext = { kind: "global" };

export interface MemoryHistoryItem {
  /** 被替换的那一版的 revision。 */
  revision: number;
  content: string;
  savedAt: string;
}

export interface MemoryEntry {
  id: string;
  title: string;
  content: string;
  scope: MemoryScope;
  /** 资源身份的文本标签 (G-MU-6: 尚未校验)。可为空字符串。 */
  scopeRef: string;
  kind: MemoryKind;
  state: MemoryState;
  pinned: boolean;
  /** 1–5, 数值越小越先被压缩 (同一层级内)。 */
  importance: number;
  /** 人类用于区分记忆的日历日期 (YYYY-MM-DD)。 */
  calendarDate: string;
  expiresOn: string | null;
  /** 绑定的 IPA 流程 id (目录内); null 表示未绑定 (全局)。 */
  ipaSkillId: string | null;
  /** 仅在绑定流程时非空。 */
  timing: MemoryTiming | null;
  /** 要件锚点编号; null 表示普通条目。保存后不可修改 (FR-MU-023)。 */
  requirementCode: string | null;
  /** 正文是否已被截断摘要替换。 */
  compressed: boolean;
  /** 修订历史, 最多 MEMORY_LIMITS.historyMax 条 (FR-MU-011)。 */
  history: MemoryHistoryItem[];
  revision: number;
  createdAt: string;
  updatedAt: string;
}

export interface MemoryEntryInput {
  title: string;
  content: string;
  scope: MemoryScope;
  scopeRef: string;
  kind: MemoryKind;
  state: MemoryState;
  pinned: boolean;
  importance: number;
  calendarDate: string;
  expiresOn: string | null;
  ipaSkillId: string | null;
  timing: MemoryTiming | null;
  /** 可选; 缺省或空白表示普通条目。 */
  requirementCode?: string | null;
}

export interface MemoryPolicy {
  /** 上下文窗口 (估算 token 预算)。 */
  contextWindowTokens: number;
  /** 压缩上限百分比 (1–100)。占用超过 窗口 × 百分比 ÷ 100 时触发压缩 (FR-MU-020)。 */
  compressionCapPercent: number;
  /** 截断摘要保留的字符数。 */
  summaryChars: number;
  revision: number;
  updatedAt: string;
}

export interface MemoryPolicyInput {
  contextWindowTokens: number;
  compressionCapPercent: number;
  summaryChars: number;
}

export const DEFAULT_MEMORY_POLICY_INPUT: MemoryPolicyInput = {
  contextWindowTokens: 128000,
  compressionCapPercent: 70,
  summaryChars: 120,
};

export const DEFAULT_IMPORTANCE = 3;
