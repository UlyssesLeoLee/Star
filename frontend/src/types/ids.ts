// =====================================================================
// Star Platform — Shared Type Definitions
// =====================================================================
/*
@cypher schema=1 source_sha256=3632be88af9a11edb541f7bf302bc1ebd8e6eebdb0fb45225bcf0461f9308156
MERGE (self:File {path:"frontend/src/types/ids.ts"})
MERGE (workItem:Type {id:"frontend/src/types/ids.ts::WorkItem",kind:"interface"})
MERGE (workItemDoc:Type {id:"frontend/src/types/ids.ts::WorkItemDocument",kind:"interface"})
MERGE (self)-[:DEFINES]->(workItem)
MERGE (self)-[:DEFINES]->(workItemDoc)
@endcypher
*/
// 来源: docs/api-design.md §2.1 (25 Module Resource Model) +
//       docs/specs/* (25 个 domain spec) + docs/basic-design.md §7
//       (5 状态机: Worktree 17 / WorkItem 3-5 / Feedback 6 / Agent 14 / PR 7)
//
// 本文件不复制 backend Rust 类型,而是按 UI 渲染需要做的"投影层"。
// 严格保留 backend INV 命名(Worktree INV-WT-NN / Agent INV-AGT-NN ...)
// =====================================================================

export type Uuid = string;
export type Iso8601 = string; // "2026-08-26T11:30:00Z"

// =====================================================================
// 26. IncidentRecord (per REQ-OPS-001/002/003, test-design §6.3.4)
// =====================================================================
// IncidentRecord 是"事件发生 → ChangeSet → 修复 WorkItem → 验证证据"链路的
// 追溯锚点 (REQ-OPS-001),且必须能标注"哪些 AC 证据不充分"
// (REQ-OPS-002,不得重写历史 ValidationResult / Acceptance Coverage 判定)。
//
// 边界 (per REQ-OPS-003 / requirements.md §30.6):
//   系统**不得**主动探查生产 / 处理告警 / 自动回滚/自动修复;
//   IncidentRecord 只能通过 source = "human_entry" | "integration_webhook"
//   登记 (集成 webhook 经 §18 Integration Webhook 转登)。
//
// 设计依据:
//   - docs/test-design.md §6.3.4 (V1 Should-Have Test T3, TBD)
//   - docs/requirements.md §29.1 + §30.6
//   - 守门 (per AGENTS.md §1.2 #3 缺标比错标):
//     Schema 只覆盖允许字段, 3 项非能力端点的具体错误文案
//     ("REQ-OPS-003 boundary" 占位) 等 basic-design §30.6 跟进后回填
// =====================================================================

/** IncidentRecord 来源: 只能人工录入 或经 §18 Integration Webhook 转登 */
export type IncidentSource = "human_entry" | "integration_webhook";

/** IncidentRecord 主体 */
export interface IncidentRecord {
  id: Uuid;
  title: string;
  source: IncidentSource;
  /** REQ-OPS-001: 关联 0..N 个 WorkItem (可空, 0..N 范围) */
  linked_work_item_ids: Uuid[];
  /** REQ-OPS-002: 标注证据不充分的 AC (只能标注, 不得改写历史 ValidationResult) */
  affected_ac_ids: Uuid[];
  /** 事件发生时间 (ISO 8601) */
  occurred_at: Iso8601;
  /** 录入时间 (ISO 8601) */
  recorded_at: Iso8601;
  /** 录入者 (human user id, per REQ-OPS-003 限制) */
  recorded_by: Uuid;
  /** 自由文本备注; 不得含 auto_rollback / auto_remediation / alert_handler 关键词 */
  notes: string;
}

// ----- 通用 -----
export interface ActorContext {
  user_id: Uuid;
  tenant_id: Uuid;
  device_id?: Uuid;
  project_ids: Uuid[];
  roles: Array<"tenant_admin" | "project_admin" | "developer" | "viewer">;
}

// ----- 13 类 tenant_id 必带对象(§6.1 REQ-SEC-001) -----
export type TenantScopedKind =
  | "tenant" | "project" | "workspace" | "identity" | "permission"
  | "work_item" | "comment" | "worktree" | "agent_session"
  | "audit_event" | "automation_rule" | "scm_repository" | "notification";

// ----- 模块(MRU 上 25 个) -----
export type ModuleName =
  // Track B/C
  | "worktree" | "feedback" | "validation" | "integration" | "scm"
  | "agent" | "context" | "notification" | "search"
  // Track D
  | "tenant" | "project" | "identity" | "work-item" | "comment"
  | "permission" | "workflow" | "development"
  // Track E
  | "collaboration" | "planning" | "board" | "local-runtime" | "relation"
  | "workspace" | "audit" | "automation";

// ----- Test Level 维度 (per REQ-TST-001, docs/test-design.md §6.2.1) -----
// 已知缺口 (per 缺标比错标安全, 8/26 JST):
//   1. basic-design §4.5.6 字段细节 TBD (e.g. 是否携带 fixture_path / duration_ms),
//      现阶段按 UI 投影层最小集 5 字段 (id / work_item_id / kind / status / level / evidence_ref / linked_ac_ids / created_at).
//   2. ValidationResult 6 状态机与 §27.1 spec 对齐: running/passed/failed/errored/skipped/superseded
//      (per §A.5 supersede 由 P2 ValidationPolicy 引入, 此处先列).
//   3. **命名冲突**: 现有 §14 ValidationResult 是字符串联合 ("pass" | "fail" | "skipped" | "feedback_required"),
//      充当 ValidationCase.result 的 outcome 状态 (per seed.ts + app/validation/page.tsx 已用).
//      按 spec §27.1 真正的"聚合根"应该叫 ValidationResult (本应承担 evidence_ref / level 等).
//      改名需重写 §14 既有 2 个 consumer (scope 限定不碰), 故本节先以 ValidationResultRecord
//      落地 REQ-TST-001/002 字段集合, basic-design §4.5.6 拍板时一并把 §14 字符串联合迁成
//      ValidationOutcome, 把 ValidationResultRecord 改名回 ValidationResult (per 守门 #12 docs 同步).
export type TestLevel = "unit" | "integration" | "system" | "acceptance";
export const TEST_LEVELS: readonly TestLevel[] = [
  "unit",
  "integration",
  "system",
  "acceptance",
] as const;

export type ValidationResultKind =
  | "build" | "test" | "lint" | "contract" | "security";
export type ValidationResultStatus =
  | "running" | "passed" | "failed" | "errored" | "skipped" | "superseded";

export interface ValidationResultRecord {
  id: Uuid;
  work_item_id: Uuid;
  kind: ValidationResultKind;
  status: ValidationResultStatus;
  level: TestLevel; // 必填,per REQ-TST-001
  evidence_ref: string; // INV-VL-04 必填 (basic-design §4.5.5)
  linked_ac_ids: Uuid[]; // 关联 AcceptanceCriteria (per §27.2)
  created_at: Iso8601;
}

export interface AcceptanceCoverageReport {
  work_item_id: Uuid;
  total_count: number;
  covered_count: number;
  by_level: Record<TestLevel, number>; // per Level 覆盖数
  uncovered_by_level: Record<TestLevel, Uuid[]>; // per Level 缺哪些 AC, per REQ-TST-002
}

// =====================================================================
// 1. tenant
// =====================================================================
export interface Tenant {
  id: Uuid;
  name: string;
  slug: string;
  plan: "free" | "team" | "enterprise";
  status: "active" | "suspended" | "archived";
  created_at: Iso8601;
  seat_limit: number;
}

// =====================================================================
// 2. project
// =====================================================================
export interface Project {
  id: Uuid;
  tenant_id: Uuid;
  key: string;            // e.g. "PHYSIS"
  name: string;
  visibility: "private" | "internal" | "public";
  owner_id: Uuid;
  member_count: number;
  created_at: Iso8601;
}

// =====================================================================
// 3. identity
// =====================================================================
export type IdentityProvider =
  | "password" | "github" | "gitlab" | "google" | "saml-sso" | "local-runtime-device";

// =====================================================================
// Identity Type (per ADR-0049 + 2026-09-09 04:57 JST 用户拍板)
// human = 真人用户; agent = LangGraph / Runtime / TMO 自动化代理
// store.createWorkItem 检测到 assignee 是 agent 时, 走 M-N8 自动 worktree
// =====================================================================
export type IdentityType = "human" | "agent";

export interface Identity {
  id: Uuid;
  tenant_id: Uuid;
  email: string;
  display_name: string;
  provider: IdentityProvider;
  /** 身份类型 (per ADR-0049): human = 真人, agent = 自动化代理 */
  type?: IdentityType;
  status: "active" | "invited" | "disabled";
  mfa_enabled: boolean;
  last_login_at?: Iso8601;
}

// =====================================================================
// 4. workspace
// =====================================================================
export interface Workspace {
  id: Uuid;
  tenant_id: Uuid;
  project_id: Uuid;
  name: string;
  kind: "scratch" | "shared" | "archived";
  member_ids: Uuid[];
  default_branch_policy: "fast-forward-only" | "allow-non-ff";
}

// =====================================================================
// 5. work-item  (work_item)
// =====================================================================
// §7.2 default 3 态,可扩展 workflow 驱动多态
export type WorkItemStatus =
  | "todo" | "in_progress" | "review" | "blocked" | "done" | "wontfix";
export type WorkItemKind = "story" | "task" | "bug" | "spike" | "epic";
export type WorkItemPriority = "p0" | "p1" | "p2" | "p3";

// =====================================================================
// §W-T-M 三類横展開 (per docs/kanban-vmodel-jp/W-T-M-VERIFICATION-REPORT.md
//   + docs/data-design/ipa-detail/00-CLASSIFICATION-W-T-M.md v0.1
//   + AGENTS.md §4 #13 DB 三類横展開守门)
// W = Work (work_items 主表 / workflow_definition 状态机)
// T = Transaction (workflow_transition / workflow_state / automation_rule / comment)
// M = Master (workflow_definition_template / identity / tenant)
// Kind → W/T/M 映射 (per docs/kanban-vmodel-jp/SPRINT-VIEW-P1-REPORT.md):
//   - story / epic → W (大粒度 业务功能, 通常跨多次 sprint)
//   - task / bug   → T (具体执行/缺陷修复, 一次性 Transaction)
//   - spike        → M (探索/调研, Master data 后沉淀为知识库)
// "未分类" (uncategorized) 兜底 — kanban 渲染时合并到 M swimlane 底部
// =====================================================================
export type WtmCategory = "W" | "T" | "M" | "uncategorized";
export const WT_M_FROM_KIND: Record<WorkItemKind, WtmCategory> = {
  story: "W",
  epic: "W",
  task: "T",
  bug: "T",
  spike: "M",
};
export const WT_M_ORDER: ReadonlyArray<WtmCategory> = ["W", "T", "M"];
export const WT_M_LABELS: Record<WtmCategory, { ja: string; en: string; zh: string; desc: string }> = {
  W: { ja: "W (Work)", en: "W (Work)", zh: "W (业务)", desc: "work_items 主表 / workflow_definition 状态机" },
  T: { ja: "T (Transaction)", en: "T (Transaction)", zh: "T (执行)", desc: "workflow_transition / automation_rule / comment" },
  M: { ja: "M (Master)", en: "M (Master)", zh: "M (主数据)", desc: "workflow_definition_template / identity / tenant" },
  uncategorized: { ja: "未分類", en: "uncategorized", zh: "未分类", desc: "kind 不明, 兜底 swimlane" },
};

export interface WorkItem {
  id: Uuid;
  tenant_id: Uuid;
  project_id: Uuid;
  key: string;            // e.g. "PHYSIS-123"
  title: string;
  description: string;
  kind: WorkItemKind;
  status: WorkItemStatus;
  priority: WorkItemPriority;
  assignee_id?: Uuid;
  reporter_id: Uuid;
  story_points?: number;
  labels: string[];
  sprint_id?: Uuid;
  workflow_id?: Uuid;
  // W3 Calendar: optional due_date for calendar月/周视图 drag-to-reschedule
  // 由 W3 worker 2026-08-28 加入 (per dynamic-interaction-design.md §5)
  due_date?: Iso8601;
  // per 2026-08-31 12:07 JST Ulysses 拍板 (Kanban 卡 Drawer):
  //   WorkItem 跟 Worktree 是 N:1 (一个 task 可关联到一个执行 worktree, AI 创作场景)
  //   Worktree → AgentSession (1:1) → WorkItem (N:1) 三层关联
  //   关联 wt 后可在 Drawer 展示 17 状态机 + 跳 wt 详情 (Phase 2+)
  worktree_id?: Uuid;
  // per 2026-11-21 用户发令: branch 级数据隔离 — 每个 branch 独立一套数据,
  // 不传时各自独立; 跨 branch 互传走显式交接。null/缺省 = 未绑定 branch (全局可见)。
  branch_id?: string | null;
  // 分支名 (git 枚举名, 与目录树 selectedBranch 匹配); null/缺省 = 未绑定
  branch_name?: string | null;
    // P0: 本地任务标记 (未同步至服务端, 用于可见集合分离)
    localOnly?: boolean;
    // per 2026-11-21: 服务端 lifecycle 版本 (跨 branch handoff 的 expected_version 乐观锁);
  // 本地卡缺省 = 无服务端版本, handoff 不可用。
  lifecycle_version?: number;
  // W/T/M 横展開分類 (per AGENTS.md §4 #13 + docs/kanban-vmodel-jp/W-T-M-VERIFICATION-REPORT.md)
  // 缺省: kind → WT_M_FROM_KIND 派生. 但允许 WorkItem 显式 override (例如 promotion: spike → M 后被改派为 task → T)
  w_t_m?: WtmCategory;
  // per 2026-11-11 用户发令: 每个任务卡可关联多个文档, 点击直接打开。
  // 文档 path 支持仓库路径 (docs/…, 打开到 GitHub dev blob) 或完整 http(s) URL。
  documents?: WorkItemDocument[];
  // per 2026-11-11 用户发令: 任务卡可开子任务 (parent_id 指向父任务卡);
  // 文件与 IPA 技能内容都可以作为子任务/关联内容 (同一套 WorkItem 内容模型)。
  parent_id?: Uuid;
  // 关联的 IPA 技能 id (catalog.ts skill id, e.g. "ipa-s01-001")
  ipa_skill_ids?: string[];
  // 文件即任务: 该任务卡代表一个文件 (path 为仓库路径或 URL)
  file_path?: string;
  created_at: Iso8601;
  updated_at: Iso8601;
  }

/** 任务卡关联文档 (per 2026-11-11 用户发令: 一卡多文档, 可直接点开) */
export interface WorkItemDocument {
  id: Uuid;
  title: string;
  /** 仓库内路径 (docs/s01/ipa-s01-001.md) 或 http(s) 完整 URL */
  path: string;
  /** 文档类型徽标 (document / review / approval / evidence / link) */
  kind: "document" | "review" | "approval" | "evidence" | "link";
  added_at: Iso8601;
}

// =====================================================================
// 5b. design-artifact (per test-design.md §6.3.3 V1 Should-Have Test)
// =====================================================================
// 来源 (per 2026-08-31 wt-test-t2-dsg / AGENTS.md §0/§1.2):
//   - docs/test-design.md §6.3.3   REQ-DSG-001/002 (V1 Should-Have Test)
//   - docs/requirements.md §8.3   DesignArtifact 字段 + ReviewRecord 互斥 Target
//   - docs/requirements.md §27.4  ReviewRecord Target 字段
//                                  "ChangeSet | DesignArtifact" 二选一
//   - docs/specs/domain-work-item-spec.md  WorkItem 6 状态
//                                          (todo/in_progress/review/blocked/done/wontfix)
//
// 5 状态机:
//   draft      — 初稿,未送审
//   in_review  — 送审中,等待 reviewer 决策
//   approved   — 通过审批 (WorkItem Guard 视为"已批准")
//   rejected   — 被拒绝,需返回 draft 修订
//   superseded — 已被新版本取代 (历史版本, 视为"已批准" 不阻塞 Guard)
//
// ReviewRecord 互斥 Target (per requirements.md §27.4):
//   - 此处 review_record_id 在 DesignArtifact target 时存值
//   - ChangeSet target 时存 ChangeSet.id (互斥, 不同时存)
//   - **TBD**: basic-design §27.4 字段精确化后, 补 discriminated union 形态
//     (现以 nullable Uuid 表达, 守门 缺标比错标 安全)
export type DesignArtifactStatus =
  | "draft" | "in_review" | "approved" | "rejected" | "superseded";

export const DESIGN_ARTIFACT_STATUSES: DesignArtifactStatus[] = [
  "draft",
  "in_review",
  "approved",
  "rejected",
  "superseded",
];

export interface DesignArtifact {
  id: Uuid;
  work_item_id: Uuid;
  title: string;
  status: DesignArtifactStatus;
  version: number; // 单调递增, per REQ-DSG-001 "Version 历史" (>= 1)
  author_id: Uuid;
  created_at: Iso8601;
  updated_at: Iso8601;
  review_record_id: Uuid | null; // §27.4 Target 互斥, 此处 DesignArtifact target 时存
}

// =====================================================================
// 6. comment
// =====================================================================
export interface Comment {
  id: Uuid;
  tenant_id: Uuid;
  target_kind: "work_item" | "pr" | "context_packet" | "agent_session";
  target_id: Uuid;
  author_id: Uuid;
  body: string;
  thread_root_id?: Uuid;
  mentions: Uuid[];
  created_at: Iso8601;
  edited_at?: Iso8601;
}

// =====================================================================
// 7. permission (PermissionScheme + rules)
// =====================================================================
export type ResourceKind =
  | "project" | "work_item" | "worktree" | "agent_session" | "scm_repository" | "automation_rule";

export interface PermissionRule {
  id: Uuid;
  tenant_id: Uuid;
  scheme_id: Uuid;
  resource_kind: ResourceKind;
  action: "read" | "write" | "admin" | "delete";
  role: "tenant_admin" | "project_admin" | "developer" | "viewer" | "custom";
  effect: "allow" | "deny";
  condition?: string;     // CEL-like expr
}

export interface PermissionScheme {
  id: Uuid;
  tenant_id: Uuid;
  project_id?: Uuid;
  name: string;
  is_default: boolean;
  rule_count: number;
}

// =====================================================================
// 8. workflow
// =====================================================================
export type WorkflowStateKind = "initial" | "intermediate" | "final";

export interface WorkflowState {
  id: Uuid;
  workflow_id: Uuid;
  name: string;
  kind: WorkflowStateKind;
  category: WorkItemStatus;
  position: number;
}

export interface WorkflowTransition {
  from_state_id: Uuid;
  to_state_id: Uuid;
  trigger: string;        // "manual" | "ci_pass" | "review_approved" | ...
  guard?: string;         // CEL expression
}

export interface Workflow {
  id: Uuid;
  tenant_id: Uuid;
  project_id: Uuid;
  name: string;
  states: WorkflowState[];
  transitions: WorkflowTransition[];
  is_default: boolean;
}

// =====================================================================
// 9. development (ChangeSet 5 状态机 + INV-DEV-01~05)
// =====================================================================
export type ChangeSetStatus =
  | "draft" | "applied" | "merged" | "abandoned" | "reverted";

export interface ChangeSet {
  id: Uuid;
  tenant_id: Uuid;
  project_id: Uuid;
  work_item_id: Uuid;
  author_id: Uuid;
  worktree_id: Uuid;
  title: string;
  diff_summary: string;   // +/-/files
  status: ChangeSetStatus;
  symbol_index: { added: number; modified: number; removed: number };
  created_at: Iso8601;
}

// =====================================================================
// 10. lane ★ Lane 管理层级 (per 2026-11-15 用户发令: Project → Lane → Worktree → Branch)
//   Lane 是当前产品使用的管理层级 (对外不再用 Engineering Run)
//   无远端身份时依然可创建/授权/列出/管理; 远端关联是可选元数据
// =====================================================================
export interface Lane {
  id: Uuid;
  tenant_id: Uuid;
  project_id: Uuid;
  name: string;
  /** 远端可选元数据 (缺失 = 无绑定, UI 显式展示"未绑定") */
  git_remote_url?: string;
  git_provider?: "github" | "gitlab" | "gitee";
  default_branch?: string;
  created_at: Iso8601;
}

// =====================================================================
// 10. worktree  ★ 17 状态机(§7.1)
// =====================================================================
export type WorktreeStatus =
  // 创建期
  | "initializing" | "cloning" | "syncing"
  // 工作期
  | "active" | "dirty" | "behind" | "diverged" | "conflict"
  // 提交期
  | "committing" | "pushing" | "ci_running" | "review_requested"
  // 完成期
  | "merged" | "closed" | "abandoned" | "archived" | "reverted";

export interface Worktree {
  id: Uuid;
  tenant_id: Uuid;
  project_id: Uuid;
  /** Lane 管理的本地 checkout (per 2026-11-15; 可选 = 历史数据未归类) */
  lane_id?: Uuid;
  name: string;
  branch: string;
  base_branch: string;
  /** 沙箱隔离：用户指定的本地路径，Podman 容器会把它挂载为 /src (per 2026-11-22) */
  host_path?: string;
  status: WorktreeStatus;
  local_runtime_id?: Uuid;
  agent_session_id?: Uuid;
  pr_id?: Uuid;
  lock_version: number;
  last_event_at: Iso8601;
  created_at: Iso8601;
}

// =====================================================================
// 11. agent  ★ 14 状态机(§7.4)
// =====================================================================
export type AgentStatus =
  | "queued" | "spawning" | "initializing"
  | "compiling_context" | "planning" | "executing"
  | "awaiting_feedback" | "awaiting_human" | "awaiting_tool"
  | "validating" | "paused" | "completed"
  | "failed" | "cancelled";

export interface AgentSession {
  id: Uuid;
  /** human-readable agent name (per 2026-09-07 17:30 JST Mavis 临时代签, 5 域 Lead 默认 fallback) */
  name: string;
  tenant_id: Uuid;
  project_id: Uuid;
  worktree_id: Uuid;
  agent_kind: "claude-sonnet" | "gpt-4o" | "codex" | "internal-vibe-coder";
  status: AgentStatus;
  current_step: string;
  token_usage: { input: number; output: number; total: number };
  cost_summary: { usd: number; budget_usd: number };
  started_at: Iso8601;
  ended_at?: Iso8601;
  /**
   * Agent 退出(clean or crash)后置 true, UI 据此渲染 Restart chip (per FR-ORCA-014,
   * ULYS-197 v1 → v2 字段增量)。
   *
   * 渲染开关: 本字段为 true 或后端推 `AgentEvent::RestartAvailable` 时,
   * `RestartChip` 才显示; 点 Restart 后由调用方重置回 false 并 emit
   * `AgentEvent::RestartConsumed`。
   */
  restart_available?: boolean;
  /**
   * 关联 terminal pane UUID (per FR-ORCA-012 Agent Session 单一概念模型,
   * 三元组 = CLI agent × terminal × worktree)。ULYS-197 v1 → v2 新增, UI
   * 用此 ID 决策在重启时回到哪个 terminal pane / 跳终端详情。Optional —
   * terminal pane 创建后才由后端 set_terminal_id 写入, 默认 None。
   *
   * 类型仅为字段镜像: 本期(`ULYS-214`)前端 REST 路径尚不读取,
   * 仅对齐 `crates/agent-bridge::AgentSession.terminal_id`。
   */
  terminal_id?: Uuid;
}

// =====================================================================
// 12. feedback  ★ 6 状态机(§7.3)
// =====================================================================
export type FeedbackStatus =
  | "open" | "acknowledged" | "in_progress" | "resolved" | "wontfix" | "reopened";

export type FeedbackSeverity = "info" | "minor" | "major" | "critical";
export type FeedbackCategory =
  | "spec_clarification" | "implementation_bug" | "test_failure"
  | "ux_issue" | "performance" | "policy_violation";

export interface Feedback {
  id: Uuid;
  tenant_id: Uuid;
  agent_session_id: Uuid;
  worktree_id: Uuid;
  status: FeedbackStatus;
  severity: FeedbackSeverity;
  category: FeedbackCategory;
  question: string;
  answer?: string;
  asked_by: Uuid;
  answered_by?: Uuid;
  asked_at: Iso8601;
  answered_at?: Iso8601;
}

// =====================================================================
// 13. context  (ContextPacket 5 字段 + Provenance + Decision 3 状态)
// =====================================================================
export type ContextPriority = "p0" | "p1" | "p2" | "p3";
export type ContextProvenance =
  | "spec_excerpt" | "user_input" | "tool_output" | "previous_decision" | "agent_inference";
export type DecisionStatus = "pending" | "approved" | "rejected";

export interface ContextPacket {
  id: Uuid;
  tenant_id: Uuid;
  agent_session_id: Uuid;
  priority: ContextPriority;
  kind: "spec" | "code" | "history" | "tool" | "decision";
  payload_ref: string;    // URI to backend storage
  token_estimate: number;
  provenance: ContextProvenance;
  decision_id?: Uuid;
  created_at: Iso8601;
}

export interface ContextDecision {
  id: Uuid;
  agent_session_id: Uuid;
  status: DecisionStatus;
  prompt: string;
  chosen_option?: string;
  decided_by?: Uuid;
  decided_at?: Iso8601;
}

// =====================================================================
// 14. validation
// =====================================================================
export type ValidationResult = "pass" | "fail" | "skipped" | "feedback_required";

export interface ValidationCase {
  id: Uuid;
  tenant_id: Uuid;
  project_id: Uuid;
  work_item_id?: Uuid;
  changeset_id?: Uuid;
  name: string;
  kind: "unit" | "integration" | "contract" | "e2e" | "policy" | "security";
  result: ValidationResult;
  coverage: number;       // 0-1
  feedback_id?: Uuid;     // when result == feedback_required
  executed_at: Iso8601;
}

// =====================================================================
// 15. local-runtime
// =====================================================================
export type RuntimeStatus =
  | "registered" | "online" | "offline" | "compromised" | "revoked";

export interface LocalRuntime {
  id: Uuid;
  tenant_id: Uuid;
  device_id: Uuid;
  hostname: string;
  status: RuntimeStatus;
  bound_user_id: Uuid;
  bound_tenant_id: Uuid;
  mount_root: string;
  last_heartbeat_at: Iso8601;
  policy_violations: number;
}

// =====================================================================
// 16. scm  ★ PR 7 状态机(§7.5) + Webhook Idempotency
// =====================================================================
export type PullRequestStatus =
  | "draft" | "open" | "ci_failed" | "review_required"
  | "approved" | "merged" | "closed";

export interface Repository {
  id: Uuid;
  tenant_id: Uuid;
  project_id: Uuid;
  provider: "github" | "gitlab" | "gitea" | "self-host";
  full_name: string;
  default_branch: string;
  webhook_idempotency_key?: string;
  last_event_at?: Iso8601;
}

export interface PullRequest {
  id: Uuid;
  tenant_id: Uuid;
  repository_id: Uuid;
  number: number;
  title: string;
  author_id: Uuid;
  source_branch: string;
  target_branch: string;
  status: PullRequestStatus;
  review_state: "none" | "changes_requested" | "approved";
  ci_state: "none" | "pending" | "passing" | "failing";
  created_at: Iso8601;
  merged_at?: Iso8601;
}

// =====================================================================
// 17. notification (INV-N-07 抑制)
// =====================================================================
export type NotificationKind =
  | "agent_decision_required" | "feedback_question"
  | "ci_failed" | "review_requested" | "merge_conflict"
  | "budget_alert" | "policy_violation";
export type NotificationChannel = "inbox" | "email" | "im" | "suppressed";
export type NotificationStatus = "pending" | "delivered" | "suppressed" | "read";

export interface Notification {
  id: Uuid;
  tenant_id: Uuid;
  recipient_id: Uuid;
  kind: NotificationKind;
  channel: NotificationChannel;
  status: NotificationStatus;
  subject: string;
  body: string;
  ref_kind?: string;
  ref_id?: Uuid;
  suppression_reason?: string;   // INV-N-07
  created_at: Iso8601;
}

// =====================================================================
// 18. search (Projection + tenant 隔离)
// =====================================================================
export interface SearchHit {
  id: Uuid;
  kind: TenantScopedKind;
  tenant_id: Uuid;
  title: string;
  snippet: string;
  score: number;
}

export interface SavedSearch {
  id: Uuid;
  tenant_id: Uuid;
  name: string;
  query: string;
  filters: Record<string, unknown>;
  created_by: Uuid;
}

// =====================================================================
// 19. integration (Loop 防护)
// =====================================================================
export type IntegrationKind =
  | "github" | "gitlab" | "jira" | "slack" | "lark" | "linear" | "webhook";

export interface Integration {
  id: Uuid;
  tenant_id: Uuid;
  kind: IntegrationKind;
  display_name: string;
  status: "active" | "paused" | "error" | "circuit_open";
  config_masked: string;        // 显示脱敏后的配置
  loop_protection_key?: string; // 用于去重,避免 webhook 风暴
  last_sync_at?: Iso8601;
  error_count_24h: number;
}

// =====================================================================
// 20. collaboration (Presence + Whiteboard)
// =====================================================================
export interface PresenceCursor {
  user_id: Uuid;
  workspace_id: Uuid;
  x: number;
  y: number;
  selection?: string;
  updated_at: Iso8601;
}

export interface Whiteboard {
  id: Uuid;
  tenant_id: Uuid;
  workspace_id: Uuid;
  title: string;
  collaborator_ids: Uuid[];
  snapshot_url: string;
  updated_at: Iso8601;
}

// =====================================================================
// Canvas(无限画布)— 来自 frontend-canvas-design.md v0.1
// 替代 Whiteboard 作为 collaboration 域主入口
// 保留 Whiteboard 实体(向后兼容),新增 Canvas / CanvasElement / CanvasConnector
// =====================================================================

/** Canvas 视口状态 */
export interface CanvasViewport {
  x: number;
  y: number;
  zoom: number; // 0.1 ~ 4
}

/** Canvas Frame(画布分区,可作 slide) */
export interface CanvasFrame {
  id: Uuid;
  canvas_id: Uuid;
  title: string;
  x: number;
  y: number;
  width: number;
  height: number;
  element_ids: Uuid[];
  is_slide: boolean;
  order: number;
}

/** Canvas 主体 */
export interface Canvas {
  id: Uuid;
  tenant_id: Uuid;
  workspace_id: Uuid;
  title: string;
  ref_kind?: "work_item" | "worktree" | "project" | "free";
  ref_id?: Uuid;
  viewport: CanvasViewport;
  frames: CanvasFrame[];
  creator_id: Uuid;
  collaborator_ids: Uuid[];
  created_at: Iso8601;
  updated_at: Iso8601;
  snapshot_url?: string;
}

/** Canvas 元素类型 */
export type CanvasElementKind =
  | "sticky_note"
  | "text"
  | "shape"
  | "image"
  | "embed"
  | "work_item_card"
  | "worktree_node"
  | "agent_cursor"
  | "automation_node"
  | "comment_pin"
  | "path";

/** Worktree Group Canvas reference to an entity owned by another domain. */
export interface CanvasEntityRef {
  ref_type: "work_item" | "worktree" | "agent_session" | "automation" | "pull_request" | "comment";
  ref_id: Uuid;
  worktree_id: Uuid;
}

/** Canvas 元素 */
export interface CanvasElement {
  id: Uuid;
  canvas_id: Uuid;
  kind: CanvasElementKind;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  z_index: number;
  /** Typed Group reference; legacy project canvases may still use content IDs below. */
  entity_ref?: CanvasEntityRef;
  content: {
    text?: string;
    color?: string;
    image_url?: string;
    embed_url?: string;
    work_item_id?: Uuid;
    worktree_id?: Uuid;
    agent_session_id?: Uuid;
    automation_id?: Uuid;
    comment_id?: Uuid;
    /** Freehand path element (kind=path) - SVG path d attribute (rel coords in element bbox space). */
    path_data?: string;
    /** Brush stroke width in px. */
    brush_size?: number;
    /** Stroke colour (hex or rgba). */
    brush_color?: string;
    /** Shape sub-kind (per WBS-BACKEND-SUPPORT-001 W3.1 Miro 形状库): rect/rounded/circle/diamond/triangle */
    shape_kind?: "rect" | "rounded" | "circle" | "diamond" | "triangle";
    /** Comment sticky marker (per W3.1 注释工具) */
    is_comment?: boolean;
    /** Unified canvas metadata: ComfyUI/n8n flow node role, config, and live status */
    flow_kind?:
      | "trigger"
      | "agent"
      | "if-else"
      | "switch"
      | "for-loop"
      | "merge"
      | "code"
      | "http"
      | "wait"
      | "verify"
      | "human_gate"
      | "ship"
      | "ipa-skill";
    flow_config?: Record<string, unknown>;
    flow_status?: "idle" | "running" | "passed" | "failed";
    subtitle?: string;
    /** Unified canvas metadata: linked local runtime bot / GitHub repo / branch */
    bot_id?: string;
    repo_full_name?: string;
    branch_name?: string;
  };
  locked: boolean;
  hidden: boolean;
  created_by: Uuid;
  created_at: Iso8601;
  updated_at: Iso8601;
}

/** Canvas 连接线 */
export type CanvasConnectorKind =
  | "work_item_relation"
  | "agent_handoff"
  | "free"
  | "dependency";

export interface CanvasConnector {
  id: Uuid;
  canvas_id: Uuid;
  kind: CanvasConnectorKind;
  from_element_id: Uuid;
  to_element_id: Uuid;
  /**
   * 输入/输出端点 (per WBS §23.35 + N23.1 多端口低代码流)。
   * from_port 默认 "output" (也支持多输出端口如 "false"/"case-2"/"default"/"done"/"error"/"fail"/"reject"),
   * to_port 默认 "input" (也支持多输入端口如 "in-2");
   * null = 兼容旧数据, 端点回落元素中心点。
   */
  from_port?: "input" | "output" | (string & {}) | null;
  to_port?: "input" | "output" | (string & {}) | null;
  routing: "straight" | "curved" | "orthogonal";
  arrow_start: boolean;
  arrow_end: boolean;
  color: string;
  width: number;
  label?: string;
  relation_id?: Uuid;
}

/** Canvas 实时视口(每用户) */
export interface CanvasViewportState {
  canvas_id: Uuid;
  user_id: Uuid;
  x: number;
  y: number;
  zoom: number;
  selected_element_ids: Uuid[];
  updated_at: Iso8601;
}

// =====================================================================
// 21. planning (Sprint + Milestone + Burndown)
// =====================================================================
export type SprintStatus = "planned" | "active" | "completed" | "cancelled";

export interface Sprint {
  id: Uuid;
  tenant_id: Uuid;
  project_id: Uuid;
  name: string;
  goal: string;
  status: SprintStatus;
  start_date: Iso8601;
  end_date: Iso8601;
  capacity_points: number;
  committed_points: number;
  completed_points: number;
}

export interface Milestone {
  id: Uuid;
  tenant_id: Uuid;
  project_id: Uuid;
  name: string;
  due_date: Iso8601;
  work_item_ids: Uuid[];
  progress: number;     // 0-1
}

export interface BurndownPoint {
  date: Iso8601;
  remaining_points: number;
  ideal_points: number;
}

// =====================================================================
// 22. board (Kanban + WIP limit)
// =====================================================================
export interface Board {
  id: Uuid;
  tenant_id: Uuid;
  project_id: Uuid;
  name: string;
  columns: Array<{
    status: WorkItemStatus;
    /** 自定义列名 (per 2026-08-29 18:52 JST 拍板); undefined 时回退到 status */
    name?: string;
    work_item_ids: Uuid[];
    wip_limit?: number;
  }>;
}

// =====================================================================
// 23. relation (graph + BFS)
// =====================================================================
export type RelationKind =
  | "blocks" | "duplicates" | "relates_to" | "parent_of" | "cloned_from";

export interface Relation {
  id: Uuid;
  tenant_id: Uuid;
  from_kind: "work_item" | "worktree" | "agent_session" | "changeset";
  from_id: Uuid;
  to_kind: "work_item" | "worktree" | "agent_session" | "changeset";
  to_id: Uuid;
  kind: RelationKind;
  created_at: Iso8601;
}

// =====================================================================
// 24. audit (Append-only + 9 AI Q + cross-tenant 100%)
// =====================================================================
export type AuditCategory =
  | "auth" | "permission" | "data_access" | "config_change"
  | "ai_decision" | "policy_violation" | "integration" | "system" | "billing";

export interface AuditEvent {
  id: Uuid;
  tenant_id: Uuid;
  actor_id: Uuid;
  category: AuditCategory;
  action: string;          // "workitem.create" / "agent.start" ...
  target_kind?: string;
  target_id?: Uuid;
  payload: Record<string, unknown>;
  ai_metadata?: {          // 9 AI 问题的元数据
    agent_session_id?: Uuid;
    prompt_hash?: string;
    decision_id?: Uuid;
    confidence?: number;
  };
  prev_hash: string;       // append-only 链
  hash: string;
  created_at: Iso8601;
}

// =====================================================================
// 25. automation (Rule + Trigger + Condition + Action + 6 INV)
// =====================================================================
export type AutomationTriggerKind =
  | "workitem_status_changed" | "pr_status_changed"
  | "agent_session_completed" | "schedule_cron"
  | "feedback_received" | "audit_event";

export type AutomationActionKind =
  | "assign_user" | "set_label" | "send_notification"
  | "create_worktree" | "call_webhook" | "dispatch_agent";

export interface AutomationRule {
  id: Uuid;
  tenant_id: Uuid;
  project_id: Uuid;
  name: string;
  enabled: boolean;
  trigger_kind: AutomationTriggerKind;
  trigger_filter: Record<string, unknown>;
  condition_expr?: string;     // CEL
  actions: Array<{
    kind: AutomationActionKind;
    config: Record<string, unknown>;
  }>;
  execution_count_24h: number;
  last_fired_at?: Iso8601;
}

// =====================================================================
// 状态机迁移规则(用于状态机可视化页)
// =====================================================================
export interface StateMachineTransition {
  from: string;
  to: string;
  trigger: string;
  guard?: string;
}

export interface StateMachine {
  name: string;
  states: string[];
  initial: string;
  transitions: StateMachineTransition[];
  invariant_ids: string[];    // 相关 INV
}

export const WORKTREE_SM: StateMachine = {
  // 17 状态 (per crates/domain-worktree/src/lib.rs:56-91 WorktreeStatus enum)
  // 真实状态名 = PascalCase 后端 enum variant; 前端展示用 snake_case
  name: "Worktree 17 状态机",
  states: [
    "created", "initializing", "ready", "assigned", "agent_running",
    "committing", "completed", "ready_for_review", "reviewing",
    "changes_requested", "fixing", "merged", "archived",
    "abandoned", "blocked", "conflicted", "stale",
  ],
  initial: "created",
  invariant_ids: ["INV-WT-01", "INV-WT-02", "INV-WT-03", "INV-WT-04"],
  // transitions 按后端状态机 + 7 项 Completion Gate 业务流推断, 真实 can_transition_to 在 backend
  transitions: [
    { from: "created",          to: "initializing",    trigger: "runtime.register" },
    { from: "initializing",     to: "ready",           trigger: "runtime.confirmed" },
    { from: "ready",            to: "assigned",        trigger: "agent.dispatch" },
    { from: "assigned",         to: "agent_running",   trigger: "agent.started" },
    { from: "agent_running",    to: "committing",      trigger: "user.commit" },
    { from: "committing",       to: "completed",       trigger: "commit.done" },
    { from: "completed",        to: "ready_for_review",trigger: "validation.7gate.pass" },
    { from: "ready_for_review", to: "reviewing",       trigger: "human.review.start" },
    { from: "reviewing",        to: "changes_requested",trigger: "review.changes" },
    { from: "reviewing",        to: "merged",          trigger: "review.approved.merge" },
    { from: "changes_requested",to: "fixing",          trigger: "agent.repick" },
    { from: "fixing",           to: "ready_for_review",trigger: "fix.submitted" },
    { from: "merged",           to: "archived",        trigger: "user.archive" },
    { from: "merged",           to: "abandoned",       trigger: "user.abandon" },
    { from: "assigned",         to: "blocked",         trigger: "dependency.block" },
    { from: "blocked",          to: "assigned",        trigger: "dependency.clear" },
    { from: "assigned",         to: "conflicted",      trigger: "wt22.conflict" },
    { from: "conflicted",       to: "assigned",        trigger: "wt22.resolved" },
    { from: "agent_running",    to: "stale",           trigger: "observed.lost>300s" },
    { from: "stale",            to: "assigned",        trigger: "observed.reconnect" },
  ],
};

export const AGENT_SM: StateMachine = {
  // 14 状态 (per crates/domain-agent/src/lib.rs:64-93 AgentSessionStatus enum)
  // 真实状态名 = PascalCase 后端 enum variant; 前端展示用 snake_case
  name: "AgentSession 14 状态机",
  states: [
    "created", "starting", "running",
    "waiting_tool", "tool_running", "tool_completed",
    "waiting_feedback", "feedback_received", "validating",
    "completed", "failed", "aborted", "crashed", "timeout",
  ],
  initial: "created",
  invariant_ids: ["INV-AGT-N01", "INV-AGT-N02", "INV-AGT-N07", "INV-AGT-N14"],
  transitions: [
    { from: "created",            to: "starting",          trigger: "runtime.dispatch" },
    { from: "starting",           to: "running",           trigger: "runtime.spawn.ok" },
    { from: "running",            to: "waiting_tool",      trigger: "tool.call" },
    { from: "waiting_tool",       to: "tool_running",      trigger: "tool.start" },
    { from: "tool_running",       to: "tool_completed",    trigger: "tool.return" },
    { from: "tool_completed",     to: "running",           trigger: "llm.resume" },
    { from: "running",            to: "waiting_feedback",  trigger: "feedback.request" },
    { from: "waiting_feedback",   to: "feedback_received", trigger: "feedback.received" },
    { from: "feedback_received",  to: "running",           trigger: "llm.resume" },
    { from: "running",            to: "validating",        trigger: "agent.done" },
    { from: "validating",         to: "completed",         trigger: "validation.pass" },
    { from: "validating",         to: "failed",            trigger: "validation.fail" },
    { from: "running",            to: "aborted",           trigger: "user.abort" },
    { from: "running",            to: "crashed",           trigger: "runtime.crash" },
    { from: "running",            to: "timeout",           trigger: "watchdog.expire" },
  ],
};

export const FEEDBACK_SM: StateMachine = {
  // 6 状态 (per crates/domain-feedback/src/value_object.rs:65-78 FeedbackStatus enum)
  // can_transition_to 限制: Open→Acknowledged; Acknowledged→Applied; Applied→Verified;
  //   {Open|Acknowledged|Applied}→Rejected; {Open|Acknowledged|Applied|Verified}→Superseded
  name: "Feedback 6 状态机",
  states: ["open", "acknowledged", "applied", "verified", "rejected", "superseded"],
  initial: "open",
  invariant_ids: ["INV-FB-01", "INV-FB-02", "INV-FB-04"],
  transitions: [
    { from: "open",         to: "acknowledged", trigger: "agent.pull" },
    { from: "acknowledged", to: "applied",      trigger: "changeset.submitted" },
    { from: "applied",      to: "verified",     trigger: "validation.pass" },
    { from: "open",         to: "rejected",     trigger: "user.reject" },
    { from: "acknowledged", to: "rejected",     trigger: "user.reject" },
    { from: "applied",      to: "rejected",     trigger: "user.reject" },
    { from: "open",         to: "superseded",   trigger: "newer.feedback" },
    { from: "acknowledged", to: "superseded",   trigger: "newer.feedback" },
    { from: "applied",      to: "superseded",   trigger: "newer.feedback" },
    { from: "verified",     to: "superseded",   trigger: "newer.feedback" },
  ],
};

export const PR_SM: StateMachine = {
  name: "PR 8 状态机",
  states: [
    "draft", "open", "reviewing", "changes_requested",
    "approved", "mergeable", "merged", "closed",
  ],
  initial: "draft",
  invariant_ids: ["INV-SCM-05", "INV-SCM-06", "INV-SCM-07", "INV-SCM-08"],
  transitions: [
    { from: "draft",            to: "open",              trigger: "ready_for_review" },
    { from: "open",             to: "reviewing",         trigger: "review.started" },
    { from: "reviewing",        to: "changes_requested", trigger: "review.changes_requested" },
    { from: "reviewing",        to: "approved",          trigger: "review.approved" },
    { from: "changes_requested", to: "reviewing",        trigger: "fix.pushed" },
    { from: "approved",         to: "mergeable",         trigger: "ci.gate.pass" },
    { from: "mergeable",        to: "merged",            trigger: "user.merge" },
    { from: "open",             to: "closed",            trigger: "user.close" },
    { from: "reviewing",        to: "closed",            trigger: "user.close" },
  ],
};

export const WORKITEM_SM: StateMachine = {
  // 3 状态 (per crates/domain-work-item/src/lib.rs:188-195 WorkItemStatus enum, §7.2 默认三态)
  // "review/blocked/wontfix" 属工作流扩展, 不在默认三态内, 通过 Workflow 引擎独立状态机表达
  name: "WorkItem 3 状态机 (默认三态,§7.2)",
  states: ["todo", "in_progress", "done"],
  initial: "todo",
  invariant_ids: ["INV-WI-01", "INV-WI-02", "INV-WI-03"],
  transitions: [
    { from: "todo",        to: "in_progress", trigger: "user.start" },
    { from: "in_progress", to: "done",        trigger: "user.complete" },
  ],
};

export const CHANGESET_SM: StateMachine = {
  // 5 状态 (per crates/domain-development/src/lib.rs:179-... ChangeSetStatus enum)
  // 真实状态名 = PascalCase 后端 enum variant; 前端展示用 snake_case
  // Approved/Rejected/Merged 为终态 (per is_terminal)
  name: "ChangeSet 5 状态机 (INV-DEV-01~05)",
  states: ["draft", "ready_for_review", "approved", "rejected", "merged"],
  initial: "draft",
  invariant_ids: ["INV-DEV-01", "INV-DEV-02", "INV-DEV-03", "INV-DEV-04", "INV-DEV-05"],
  transitions: [
    { from: "draft",            to: "ready_for_review", trigger: "user.submit" },
    { from: "ready_for_review", to: "approved",         trigger: "review.approved" },
    { from: "ready_for_review", to: "rejected",         trigger: "review.rejected" },
    { from: "approved",         to: "merged",           trigger: "pr.merged" },
  ],
};

export const DECISION_SM: StateMachine = {
  // 3 状态 (per crates/domain-context/src/lib.rs:313-320 DecisionStatus enum, §A.7 §10#9)
  // 终态 = Superseded / Invalidated; Active 为唯一活跃态
  name: "Decision 3 状态机 (§A.7,§10#9)",
  states: ["active", "superseded", "invalidated"],
  initial: "active",
  invariant_ids: ["INV-DC-N01", "INV-DC-N02"],
  transitions: [
    { from: "active",     to: "superseded",  trigger: "newer.decision.applied" },
    { from: "active",     to: "invalidated", trigger: "constraint.broken" },
    { from: "active",     to: "invalidated", trigger: "user.invalidate" },
  ],
};

// =====================================================================
// 28. refactor-sweep (per 2026-09-02 10:41 JST 拍板, docs/frontend/design/refactor-sweep-design.md)
// =====================================================================
// 重构专项页状态机与配置 — 跟 workItem 6 态独立, 不污染 workItem.status
//
// 设计动机 (per 拍板):
//   1. workItem.status 已经有 6 态 (todo/in_progress/review/done/blocked/wontfix)
//      强塞"重构中 done"会破坏主状态机语义
//   2. 重构流程: 已 done 任务 → 进入 todo 队列 → 分批 → 走完 → 回到 todo (round + 1)
//   3. 每张卡有独立 refactor_status, 不影响 workItem.status
//   4. 列可自定义 (增/删/改/重排), 跟 KanbanBoard 行为 1:1 对齐
//
// 5 状态 (default, per 2026-09-02 10:41 JST 拍板: doing 和 review 中间加 testing):
//   todo     — 待重构 (fallback 兜底列, 不可删, 删其他列时卡回到此)
//   doing    — 重构中
//   testing  — 测试中 (新增, 验证重构后回归测试)
//   review   — 评审中
//   done     — 本轮重构完成
//
// 兜底列保护 (per 2026-08-31 11:24 JST Ulysses Kanban 拍板, refactor 沿用):
//   - todo 列不可删, ✕ 按钮置灰 + tooltip
//   - store removeRefactorColumn 二次拒绝 fallback status
//   - 删其他列时, 列里卡 refactor_status 全部归 todo, 保证数据零丢失
//
// 5 状态机 + 自定义列:
//   - RefactorStatus 用 string 联合, 允许用户新增自定义列 (e.g. "spike" / "blocked")
//   - 默认 5 个内置 status 写死, 防止用户删完兜底
// =====================================================================

/**
 * RefactorStatus 5 状态 (默认)
 *  - "todo"     兜底, 不可删
 *  - "doing"    重构中
 *  - "testing"  新增 (per 2026-09-02 10:41 JST 拍板)
 *  - "review"   评审
 *  - "done"     本轮完成
 *  自定义列可加 string, 例如 "spike" / "blocked"
 */
export type RefactorStatus =
  | "todo" | "doing" | "testing" | "review" | "done" | string;

/** RefactorStatus 5 内置 status 集合 (用于 UI 默认渲染, 自定义列不在这) */
export const REFACTOR_DEFAULT_STATUSES: readonly RefactorStatus[] = [
  "todo", "doing", "testing", "review", "done",
] as const;

/** 兜底 status — 列不可删, 删其他列时卡回到此 */
export const REFACTOR_FALLBACK_STATUS = "todo" as const satisfies RefactorStatus;

/**
 * RefactorColumn — 项目级重构看板列定义
 *  - 跟 KanbanBoard 现有 `Board.columns` 形态 1:1 (status + name? + position)
 *  - 但 position 显式存, 不依赖 store 数组顺序 (便于持久化稳定排序)
 *  - 配 refactorBoardConfigs[project_id].columns 持久化
 */
export interface RefactorColumn {
  /** 唯一标识 (status 字符串, default 5 态 + 用户自定义 string) */
  status: RefactorStatus;
  /** 用户改的显示名 (缺省 = useStatusLabel 翻译) */
  name?: string;
  /** 0-indexed 排序, 拖动重排时改此 */
  position: number;
  /** WIP 上限 (optional, 超过显示 warn) */
  wip_limit?: number;
}

/**
 * RefactorCard — round 内单卡状态
 *  - work_item_id 关联到 store.workItems
 *  - work_item_key / work_item_title 在入 round 时 snapshot, 任务被删/改名也不影响
 *  - history 记录每次 refactor_status 变化, 审计用
 *  - 当前 round_number 冗余存 (便于 UI 展示 "第 N 次重构")
 *  - merged_at: 在 done 列点击 Merge 按钮后填, 标识 worktree/PR 已合入 main
 *              UI 区分 "done (待 merge)" vs "done (已 merge)" 两种状态
 *              (per 2026-09-02 10:50 JST Ulysses 拍板: done 列加 Merge 按钮)
 */
export interface RefactorCard {
  work_item_id: Uuid;
  work_item_key: string;
  work_item_title: string;
  /** 冗余存 workItem.priority, UI 直接用 */
  priority?: WorkItemPriority;
  /** 冗余存 workItem.kind, UI 直接用 */
  kind?: WorkItemKind;
  /** 当前 refactor 状态 */
  refactor_status: RefactorStatus;
  /** 当前 round 入 round 时间 */
  entered_at: Iso8601;
  /** 最近一次 refactor_status 迁移时间 */
  moved_at: Iso8601;
  /** 历史轨迹: [{status, at}, ...] (per 2026-08-26 §0 Audit 风格) */
  history: Array<{ status: RefactorStatus; at: Iso8601 }>;
  /** refactor round 编号 (每轮 +1) */
  round_number: number;
  /** Merge 触发时间 (done 列点 Merge 按钮后填, 标识 worktree→merged + PR→merged) */
  merged_at?: Iso8601;
  /** Merge 时的来源 worktree_id 快照 (per 2026-09-02 10:50 JST 拍板) */
  merged_worktree_id?: Uuid;
  /** Merge 时的 PR id 快照 (per 2026-09-02 10:50 JST 拍板) */
  merged_pr_id?: Uuid;
}

/**
 * RefactorRound — 一轮重构
 *  - per project 1 个 active round
 *  - closed_at 填了表示历史 round, 不可再改
 *  - cards 包含本轮所有卡, 状态由 refactor_status 字段决定
 */
export interface RefactorRound {
  id: Uuid;
  tenant_id: Uuid;
  project_id: Uuid;
  /** 1-indexed 轮次编号 */
  round_number: number;
  /** 备注 (per round 可填上下文) */
  notes?: string;
  started_at: Iso8601;
  closed_at?: Iso8601;
  cards: RefactorCard[];
}

/**
 * RefactorBoardConfig — 项目级重构看板配置
 *  - 跟 KanbanBoard 形态 1:1, 但每个项目独立
 *  - fallback_status 跟 REFACTOR_FALLBACK_STATUS 强一致 (不可改)
 *  - batch_size UI 默认 5
 */
export interface RefactorBoardConfig {
  project_id: Uuid;
  columns: RefactorColumn[];
  /** 兜底 status, 写死 "todo" 不可改 */
  fallback_status: "todo";
  /** 批次大小 (Pull next batch 取多少张) */
  batch_size: number;
  updated_at: Iso8601;
}
