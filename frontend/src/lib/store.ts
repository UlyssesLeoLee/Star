/*
@cypher schema=1 source_sha256=deac2b996fc32d3e58f5ea4f0f85231e630dc036cf504715b6499fcd9e05a09c
MERGE (self:File {path:"frontend/src/lib/store.ts"})
MERGE (agentSettings:File {path:"frontend/src/lib/agent/settings.ts"})
MERGE (self)-[:IMPORTS]->(agentSettings)
@endcypher
*/

// =====================================================================
// 全局 in-memory store + 操作 API + persist
// =====================================================================
// 增强 (per docs/frontend/design/dynamic-interaction-design.md §8.3 / §9):
//   1. zustand/middleware persist 包装,localStorage 键 "star-store:v1"
//   2. SSR-safe storage (server 端 no-op)
//   3. partialize 排除 canvasElements (大字段,每次拖动会重写)
//   4. 新增 action: applyRemoteChange / transitionMilestone / transitionSprint
//   5. 保持向后兼容: useStore 导出形态不变,所有 useStore((s) => s.xxx) 零改动
// =====================================================================
"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import {
  createTenantScopedStorage,
  registerTenantScopedStore,
} from "@/lib/security/tenantScopedStorage";
import type {
  Worktree, WorktreeStatus,
  AgentSession, AgentStatus,
  Feedback, FeedbackStatus,
  PullRequest, PullRequestStatus,
  WorkItem, WorkItemStatus, WorkItemDocument,
  ChangeSet, ChangeSetStatus,
  Notification, NotificationStatus,
  Canvas, CanvasElement, CanvasConnector,
  Board,
  Project,
  RefactorRound, RefactorCard, RefactorColumn, RefactorBoardConfig, RefactorStatus,
  Uuid,
  // 原 seed 兜底字段的具体类型 (seed 不再进 store 初始值)
  Tenant, Identity, Workspace, Comment,
  PermissionScheme, PermissionRule, Workflow,
  ContextPacket, ContextDecision, ValidationCase,
  LocalRuntime, Repository, SearchHit, SavedSearch,
  Integration, PresenceCursor, Whiteboard,
  Sprint, Milestone, BurndownPoint,
  Lane, Relation, AuditEvent, AutomationRule,
} from "@/types/ids";
import type { AgentSettings } from "@/lib/agent/settings";
import { createInitialAgentSettings } from "@/lib/agent/settings";
import type { WorkflowNode, WorkflowWire } from "@/lib/agent-workflow/types";

/** 命名工作流草稿 (per WBS 8.6.2 工作流持久化) */
export interface SavedWorkflow {
  id: string;
  name: string;
  nodes: WorkflowNode[];
  wires: WorkflowWire[];
  savedAt: string;
}

import { TODO_FALLBACK_STATUS, isFallbackStatus } from "@/components/board/constants";
import {
  REFACTOR_DEFAULT_BATCH_SIZE,
  isRefactorFallbackStatus,
  makeDefaultRefactorColumns,
  sortRefactorColumns,
} from "./board-refactor-constants";
import { REFACTOR_FALLBACK_STATUS } from "@/types/ids";

// =====================================================================
// Board reconcile 工具 — 让 board.columns[].work_item_ids 始终是
//   workItems[].status 的派生视图 (per 2026-08-31 11:24 JST Ulysses 拍板)
// =====================================================================
// 规则:
//   1. 对每个 status, board.columns 里该 status 列的 work_item_ids 包含
//      且仅包含 workItems 里 status 等于它的 wi.id
//   2. 保留列在 board.columns 里的顺序 (不重排)
//   3. 不存在的 status (workItems 有但 board.columns 没有) — 不自动加列;
//      由 KanbanBoard 端"列 = 状态映射"的渲染决定是否显示游离 wi
//      (这里只保证 *已存在列* 的 work_item_ids 跟 workItems.status 一致)
//   4. 兜底列缺失时也不自动补 — 兜底列由 addBoardColumn 显式创建 (初始为空板)
// =====================================================================
const reconcileBoard = (
  workItems: WorkItem[],
  columns: Board["columns"],
): Board["columns"] =>
  columns.map((col) => {
    // 该列 status 期望的 wi 集合 (按 workItems 顺序稳定输出, 避免抖动)
    const expectedIds = workItems
      .filter((w) => w.status === col.status)
      .map((w) => w.id);
    // 现状: 列里有的 id, 但 workItems 已不匹配 status (漂移) — 移除
    const cleaned = col.work_item_ids.filter((id) => {
      const w = workItems.find((x) => x.id === id);
      return w?.status === col.status;
    });
    // 缺的: workItems 期望但列里没有 — 补回
    const haveSet = new Set(cleaned);
    for (const id of expectedIds) {
      if (!haveSet.has(id)) {
        cleaned.push(id);
        haveSet.add(id);
      }
    }
    return { ...col, work_item_ids: cleaned };
  });

// =====================================================================
// SSR-safe localStorage 包装
// =====================================================================
// Next.js App Router 在 server 端会先 import 这个模块生成静态 HTML。
// 期间 localStorage 不存在,需 no-op。客户端 hydration 后自动用真实 localStorage。
// =====================================================================
const ssrSafeStorage = createJSONStorage(() => ({
  getItem: (name: string): string | null => {
    if (typeof window === "undefined") return null;
    try {
      return window.localStorage.getItem(name);
    } catch {
      return null;
    }
  },
  setItem: (name: string, value: string): void => {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(name, value);
    } catch {
      // quota exceeded or private mode — silent
    }
  },
  removeItem: (name: string): void => {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.removeItem(name);
    } catch {
      // silent
    }
  },
}));

// =====================================================================
// Store 状态 + 变更 action
// =====================================================================
interface StoreState {
  // read accessors (immutable from outside)
  /** 当前 store 关联的 tenant id (per 2026-09-07 17:30 JST Mavis 临时代签, sprint 创建等需要 tenant 上下文时回退用) */
  tenantId?: string;
  tenants: Tenant[];
  projects: Project[];
  identities: Identity[];
  workspaces: Workspace[];
  workItems: WorkItem[];
  comments: Comment[];
  permissionSchemes: PermissionScheme[];
  permissionRules: PermissionRule[];
  workflows: Workflow[];
  changeSets: ChangeSet[];
  worktrees: Worktree[];
  agentSessions: AgentSession[];
  feedbacks: Feedback[];
  contextPackets: ContextPacket[];
  contextDecisions: ContextDecision[];
  validationCases: ValidationCase[];
  localRuntimes: LocalRuntime[];
  repositories: Repository[];
  pullRequests: PullRequest[];
  notifications: Notification[];
  searchHits: SearchHit[];
  savedSearches: SavedSearch[];
  integrations: Integration[];
  presenceCursors: PresenceCursor[];
  whiteboards: Whiteboard[];
  canvases: Canvas[];
  canvasElements: CanvasElement[];   // 故意大字段 — 不持久化
  canvasConnectors: CanvasConnector[];
  sprints: Sprint[];
  milestones: Milestone[];
  burndownSeries: BurndownPoint[];
  board: Board;
  lanes: Lane[];
  relations: Relation[];
  auditEvents: AuditEvent[];
  automationRules: AutomationRule[];

  // ── Refactor Sweep (per 2026-09-02 10:41 JST 拍板, docs/frontend/design/refactor-sweep-design.md) ──
  /** 全局所有 refactor rounds (active + 历史) */
  refactorRounds: RefactorRound[];
  /** per-project 重构看板配置 (列定义 + batch_size) */
  refactorBoardConfigs: Record<Uuid, RefactorBoardConfig>;

  // Per-agent settings draft; execution credentials are not stored here.
  agentSettings: Record<Uuid, AgentSettings>;

  // 工作流持久化 (per WBS 8.6.2, 2026-11-13): WorkflowBuilder 保存的命名工作流
  savedWorkflows: SavedWorkflow[];
  saveWorkflowDraft: (name: string, nodes: WorkflowNode[], wires: WorkflowWire[]) => string; // returns id
  deleteSavedWorkflow: (id: string) => void;

  // 5 状态机迁移 (保留 B.2.5 已实装的 6 个)
  transitionWorktree: (id: string, to: WorktreeStatus) => void;
  // per 2026-11-22: 在沙箱/左侧导航栏中创建 Worktree
  createWorktree: (input: { project_id: string; name: string; branch: string; base_branch?: string; lane_id?: string; tenant_id?: string; host_path?: string }) => string;
  updateWorktreeBranch: (worktreeId: string, branch: string, baseBranch?: string) => void;
  addLane: (input: { project_id: string; name: string; default_branch?: string; git_remote_url?: string }) => Lane;
  updateLane: (id: string, patch: { name?: string; default_branch?: string; git_remote_url?: string }) => void;
  updateProject: (id: string, patch: { name?: string; key?: string; visibility?: Project["visibility"] }) => void;
  transitionAgent:    (id: string, to: AgentStatus) => void;
  transitionFeedback: (id: string, to: FeedbackStatus) => void;
  transitionPR:       (id: string, to: PullRequestStatus) => void;
  transitionWorkItem: (id: string, to: WorkItemStatus) => void;
  transitionChangeSet:(id: string, to: ChangeSetStatus) => void;
  markNotificationRead: (id: string) => void;

  // 跨模块联动 (per §7.2 / §10) — W5 新增
  transitionMilestone: (id: string, newDueDate: string) => void;  // ISO8601
  transitionSprint:    (id: string, newStart: string, newEnd: string) => void;

  // Sprint 看板的 7 个生命周期动作
  // 状态机: planned → active → completed; cancelled 仅 planned 可达
  createSprint: (input: { name: string; goal: string; start_date: string; end_date: string; capacity_points: number; project_id?: string }) => string; // return id
  renameSprint: (id: string, name: string, goal: string) => void;
  startSprint: (id: string) => void;     // planned → active
  completeSprint: (id: string, move_uncompleted_to: 'backlog' | 'new_sprint', new_sprint?: { name: string; goal: string; start_date: string; end_date: string; capacity_points: number }) => void; // active → completed
  deleteSprint: (id: string) => void;     // 仅 planned/cancelled; cards 回 backlog
  addToSprint: (sprintId: string, workItemId: string) => void;       // backlog → sprint
  removeFromSprint: (workItemId: string) => void;                    // sprint → backlog (sprint_id = undefined)

  // Board 列编辑 (per 2026-08-29 18:52 JST 拍板: 列可改 + 增加减少; 2026-08-31 11:24 JST
  // 强化: workItems.status 为主源, board.columns[].work_item_ids 派生; todo 兜底不可删)
  addBoardColumn:    (status: WorkItemStatus) => void;     // 在末尾追加新列, 并回填 workItems.status 匹配的 wi
  removeBoardColumn: (status: WorkItemStatus) => void;     // 删列; 兜底列拒绝; 列里 wi 全部归 todo (兜底)
  renameBoardColumn: (status: WorkItemStatus, newName: string) => void;  // 改 name
  reorderBoardColumns: (fromIdx: number, toIdx: number) => void;  // 拖动列重排 (后续)

  // 多人协同 (per §8.3) — W5 新增
  // 接受 boardSync 推送的 partial snapshot,执行 last-write-wins 覆盖
  applyRemoteChange: (snapshot: Partial<Pick<StoreState,
    "board" | "workItems" | "milestones" | "sprints" | "notifications"
  >>) => void;

  // 新增 work-item (per 2026-08-31 11:56 JST Ulysses 拍板: Kanban 列内 + Add task 按钮)
  // 输入: 部分 WorkItem 字段 (id / key / created_at / updated_at 由 store 生成)
  //   - 必须带: tenant_id / project_id / title / status / reporter_id (board / project 上下文由调用方填)
  //   - 可选带: description / kind / priority / assignee_id / labels / story_points / worktree_id
  // 行为:
  //   1. push 到 workItems
  //   2. 把它加到 board.columns[status === status] 列的 work_item_ids 末尾
  //   3. status 不在列里 -> 自动 addBoardColumn 走兜底 (保证可见)
  // 新增项目 (per 2026-10-01 12:43 JST 用户发令: 醒目位置 + 初始值 + IPA V字模型默认)
  //   - 自动分配 id (crypto.randomUUID 或 SSR-safe fallback)
  //   - 自动派生 key (3 字母大写 + 可被改)
  //   - 默认 Kanban 类型 = "ipa-vmodel" (12 阶段 × 5 状态槽)
  //   - 自动创建配套 Board (12 列状态槽) + 默认 6 个 V字模型阶段 seed
  addProject: (input: {
    name: string;
    key?: string;
    visibility?: Project["visibility"];
    owner_id?: Uuid;
    member_count?: number;
    kanbanTemplate?: "ipa-vmodel" | "kanban-simplex" | "sprint-flat";
    initialPhaseCount?: number;
    defaultLocale?: "ja" | "zh-CN" | "en";
    description?: string;
    iconColor?: string;
  }) => Project;
  addWorkItem: (input: Omit<WorkItem, "id" | "key" | "created_at" | "updated_at" | "description" | "labels" | "worktree_id"> & {
    /** 可选注入 client id (回填后端响应); 不传由 store 生成 */
    id?: string;
    /** 可选注入 key (回填后端响应); 不传由 store 生成 (PHYSIS-N) */
    key?: string;
    /** description 可选, 缺省空串 */
    description?: string;
    /** labels 可选, 缺省空数组 */
    labels?: string[];
    /** worktree 关联 (per 2026-08-31 12:07 JST Kanban Drawer 拍板) */
    worktree_id?: string;
  }) => string; // 返回新生成的 work-item id

  // ===================================================================
  // createWorkItem — 任务卡创建入口 (per ADR-0049 + 2026-09-09 04:57 JST 拍板)
  //   核心功能: 检测 assignee 是 agent → 调 LangGraph M-N8 create_node
  //   自动建 worktree + 起 AgentSession + 任务卡 auto in_progress
  //
  // 调用方: frontend/src/app/(app)/sprint/page.tsx +New issue,
  //         frontend/src/app/board/page.tsx +Add task
  //
  // 行为:
  //   1. 若 assignee_id 是 human / 空 → 走 addWorkItem 普通流程
  //   2. 若 assignee_id 是有效 agent → 走 LangGraph M-N8 create_node
  //      - 异步 fire-and-forget (5s 内任务卡 in_progress, UI 不阻塞)
  //      - worktree_id + agent_session_id 回填到 workItem
  //   3. 返 work-item id (同 addWorkItem)
  //
  // 错误处理: TMO 调用失败 → fallback 走 addWorkItem 普通流程 (per 缺标比错标)
  // ===================================================================
  createWorkItem: (input: Parameters<StoreState["addWorkItem"]>[0]) => Promise<string>;
  // per 2026-11-11 用户发令: 每个任务卡关联多个文档, 可直接点开。
  addWorkItemDocument: (
    workItemId: Uuid,
    doc: { title: string; path: string; kind?: WorkItemDocument["kind"] },
  ) => string; // 返回新文档 id
  removeWorkItemDocument: (workItemId: Uuid, documentId: Uuid) => void;
  // per 2026-11-11 用户发令: 任务卡开子任务 / 关联 IPA 技能 / 文件即任务。
  // 子任务与父卡共用同一套 WorkItem 内容模型 (parent_id 表示层级)。
  addSubTask: (
    parentId: Uuid,
    input: { title: string; kind?: WorkItem["kind"]; priority?: WorkItem["priority"] },
  ) => string; // 返回子任务 id
  linkIpaSkill: (workItemId: Uuid, skillId: string) => void;
  unlinkIpaSkill: (workItemId: Uuid, skillId: string) => void;
  addFileSubTask: (
    parentId: Uuid,
    input: { title: string; path: string },
  ) => string; // 文件作为子任务 (file_path + documents 同步)

  // 原地更新 workItem 单字段 (per 2026-08-31 12:07 JST Kanban Drawer 拍板)
  //   - 只改指定字段, 其他字段不变
  //   - 改 status 走 reconcileBoard 同步 board.columns
  //   - updated_at 自动刷
  //   - 字段白名单: title / description / status / priority / kind / assignee_id / labels / worktree_id
  //     + branch_id / branch_name / lifecycle_version (per 2026-11-21 跨 branch handoff 本地缓存同步)
  updateWorkItemField: <K extends "title" | "description" | "status" | "priority" | "kind" | "assignee_id" | "labels" | "worktree_id" | "branch_id" | "branch_name" | "lifecycle_version">(
    id: string,
    field: K,
    value: WorkItem[K],
  ) => void;

  // 删除 work-item (per 2026-08-31 12:07 JST Kanban Drawer 拍板, Drawer 加删除按钮)
  removeWorkItem: (id: string) => void;

  // ── Refactor Sweep 9 个 action (per 2026-09-02 10:41 JST 拍板) ──
  // 跟 Kanban addBoardColumn/removeBoardColumn/renameBoardColumn/reorderBoardColumns 1:1 对齐
  // 命名沿用既有 verb+noun 风格 (add/remove/rename/reorder/move/...)
  // 行为约束:
  //   - 兜底 status ("todo") 不可删
  //   - 删非兜底列: 列里卡 refactor_status 归 fallback, 数据零丢失
  //   - close round 后只读, 不能改 cards
  //   - 列操作只动 refactorBoardConfigs, 不动 cards
  /** 给项目取/初始化 RefactorBoardConfig (没有则用默认 5 列 + batch_size=5) */
  ensureRefactorBoardConfig: (projectId: Uuid) => RefactorBoardConfig;
  /** 在末尾追加新列, status 不能跟现有重复 */
  addRefactorColumn: (projectId: Uuid, status: RefactorStatus, name?: string) => void;
  /** 删列; 兜底列拒绝; 列里卡全部归 fallback */
  removeRefactorColumn: (projectId: Uuid, status: RefactorStatus) => void;
  /** 改列名 (status 标识不变, 仅 name) */
  renameRefactorColumn: (projectId: Uuid, status: RefactorStatus, newName: string) => void;
  /** 拖动列重排 (fromIdx, toIdx) */
  reorderRefactorColumns: (projectId: Uuid, fromIdx: number, toIdx: number) => void;
  /** 重置为默认 5 列 + batch_size (用户主动 "重置" 按钮) */
  resetRefactorColumns: (projectId: Uuid) => void;
  /** 改 batch_size (UI 顶部设置) */
  setRefactorBatchSize: (projectId: Uuid, size: number) => void;
  /** 开启一轮新 round (默认 round_number = max+1, 卡初始化为 todo) */
  openRefactorRound: (projectId: Uuid, opts?: { notes?: string; includeWorkItemIds?: Uuid[] }) => Uuid;
  /** 关闭当前 round (closed_at = now, 只读) */
  closeRefactorRound: (roundId: Uuid) => void;
  /** 开启下一轮 (上一轮 done → round + 1, 全卡 reset todo, 上一轮 closed) */
  startNextRefactorRound: (projectId: Uuid) => Uuid | null;
  /** 移动单张卡到新 refactor_status (写 history, 跟 Kanban onTransition 行为一致) */
  moveRefactorCard: (roundId: Uuid, workItemId: Uuid, toStatus: RefactorStatus) => void;
  /** 加卡到当前 round (用于"添加任务"按钮) */
  addRefactorCard: (roundId: Uuid, workItemId: Uuid) => void;
  /** 从 round 移除卡 (用户撤回) */
  removeRefactorCard: (roundId: Uuid, workItemId: Uuid) => void;
  /**
   * Merge 单张卡 (per 2026-09-02 10:50 JST 拍板)
   *   - 校验: 仅 refactor_status === "done" 的卡可 merge
   *   - 已 merged (merged_at 存在) 直接幂等返回
   *   - 副作用:
   *       1. WorkItem.worktree_id 存在 -> 改 Worktree.status = "merged"
   *       2. Worktree.pr_id 存在 -> 改 PullRequest.status = "merged" + merged_at
   *       3. RefactorCard.merged_at / merged_worktree_id / merged_pr_id 写入
   *   - 历史 round 不允许 (closed round 的卡只读)
   */
  mergeRefactorCard: (roundId: Uuid, workItemId: Uuid) => "ok" | "not_found" | "not_done" | "already_merged" | "closed_round" | "worktree_terminal" | "pr_terminal";

  // Canvas mutations(无限画布,frontend-canvas-design.md §2)
  addCanvasElement: (element: CanvasElement) => void;
  moveCanvasElement: (id: string, x: number, y: number) => void;
  /** 双击编辑 text/sticky (per WBS-BACKEND-SUPPORT-001 W3.4) */
  replaceCanvasElementContent: (id: string, contentPatch: Partial<CanvasElement["content"]>) => void;
  replaceCanvasElements: (
    els: Array<
      Pick<CanvasElement, "id" | "canvas_id" | "kind" | "x" | "y" | "width" | "height" | "rotation" | "z_index" | "entity_ref" | "content" | "locked" | "hidden"> & { version?: number }
    >
  ) => void;
  deleteCanvasElement: (id: string) => void;
  addCanvasConnector: (connector: CanvasConnector) => void;
  deleteCanvasConnector: (id: string) => void;
  setCanvasViewport: (canvasId: string, x: number, y: number, zoom: number) => void;

  // Agent Settings (per 2026-09-05 23:00 JST 拍板, Agent 设置 tab)
  /** 初始化/重置 1 个 agent 的 settings (lazy, 首次访问时) */
  initAgentSettings: (agentId: Uuid) => void;
  /** 局部更新 settings (per field, 自动 updatedAt) */
  updateAgentSetting: <K extends keyof AgentSettings>(agentId: Uuid, field: K, value: AgentSettings[K]) => void;
  /** 完整替换 settings (per form 提交) */
  replaceAgentSettings: (agentId: Uuid, settings: AgentSettings) => void;
  /** 切换 enabled */
  toggleAgentEnabled: (agentId: Uuid) => void;
}

// =====================================================================
// 初始 state factory — 全部空初始值 (诚实空状态)
//   未授权 / 未接入 / 空数据一律以空数组/空对象呈现, 不再喂 seed 兜底;
//   真实数据由后端查询或用户显式操作注入, 页面层已有对应空状态渲染。
// =====================================================================
const initialState = (set: any, get?: any): StoreState => ({
  // 默认 tenant 上下文: 由后端 session 注入, 未注入时回退 "tenant-default"
  // (per 2026-09-07 17:30 JST Mavis 临时代签, 跟 5 域 Lead 默认 fallback 一致)
  tenantId: undefined,
  tenants: [],
  projects: [],
  identities: [],
  workspaces: [],
  workItems: [],
  comments: [],
  permissionSchemes: [],
  permissionRules: [],
  workflows: [],
  changeSets: [],
  worktrees: [],
  agentSessions: [],
  feedbacks: [],
  contextPackets: [],
  contextDecisions: [],
  validationCases: [],
  localRuntimes: [],
  repositories: [],
  pullRequests: [],
  notifications: [],
  searchHits: [],
  savedSearches: [],
  integrations: [],
  presenceCursors: [],
  whiteboards: [],
  canvases: [],
  canvasElements: [],
  canvasConnectors: [],
  sprints: [],
  milestones: [],
  burndownSeries: [],
  // 看板: 未接入/未选项目时为空板 (空 id + 空列); 列由 addBoardColumn/addWorkItem 按需创建
  board: {
    id: "", tenant_id: "", project_id: "", name: "",
    columns: [
      { status: "todo", wip_limit: 8, work_item_ids: [] },
      { status: "in_progress", wip_limit: 5, work_item_ids: [] },
      { status: "review", wip_limit: 3, work_item_ids: [] },
      { status: "blocked", wip_limit: 99, work_item_ids: [] },
      { status: "done", wip_limit: 99, work_item_ids: [] },
      { status: "wontfix", wip_limit: 99, work_item_ids: [] },
    ],
  },
  lanes: [],
  relations: [],
  auditEvents: [],
  automationRules: [],

  // Refactor Sweep (per 2026-09-02 10:41 JST 拍板)
  //   - 初始空数组, 由 ensureRefactorBoardConfig / openRefactorRound 首次调用时 lazy init
  //   - per-project RefactorBoardConfig 同样 lazy init (第一次访问项目时)
  refactorRounds: [] as RefactorRound[],
  refactorBoardConfigs: {} as Record<Uuid, RefactorBoardConfig>,

  // Agent Settings (per 2026-09-05 23:00 JST 拍板)
  //   - per-agent, 首次 initAgentSettings 时 lazy init
  agentSettings: {} as Record<Uuid, AgentSettings>,
  savedWorkflows: [],

  // 工作流持久化 (per WBS 8.6.2): 同名覆盖, 否则新增; 返回 id
  saveWorkflowDraft: (name, nodes, wires) => {
    const trimmed = name.trim();
    if (!trimmed) return "";
    const id = `wf-saved-${globalThis.crypto.randomUUID()}`;
    const draft: SavedWorkflow = { id, name: trimmed, nodes, wires, savedAt: new Date().toISOString() };
    set((s: StoreState) => ({
      savedWorkflows: [...s.savedWorkflows.filter((w) => w.name !== trimmed), draft],
    }));
    return id;
  },
  deleteSavedWorkflow: (id) =>
    set((s: StoreState) => ({
      savedWorkflows: s.savedWorkflows.filter((w) => w.id !== id),
    })),

  // 6 状态机 (B.2.5 已有)
  transitionWorktree: (id, to) =>
    set((s: StoreState) => ({
      worktrees: s.worktrees.map((w) => w.id === id ? { ...w, status: to, last_event_at: new Date().toISOString(), lock_version: w.lock_version + 1 } : w),
    })),
  // per 2026-11-22: 在沙箱/左侧导航栏中创建 Worktree
  //   - project_id 必填（所属 Project）
  //   - name 必填（Worktree 显示名）
  //   - branch 必填（本地分支名，用于 git checkout 隔离）
  //   - base_branch 可选（基准分支，缺省空）
  //   - lane_id 可选（归属 Lane，缺省 = 未归类）
  //   - tenant_id 可选（缺省 store.tenantId）
  //   创建后 status = "initializing"，供左侧 ProjectRunTree 树形导航直接渲染
  createWorktree: (input) => {
    const { project_id, name, branch, base_branch, lane_id, tenant_id, host_path } = input;
    if (!project_id || !name || !branch) {
      throw new Error("createWorktree 缺少必填项：project_id / name / branch");
    }
    const newId = `wt-${globalThis.crypto.randomUUID()}`;
    const nowIso = new Date().toISOString();
    const wt: Worktree = {
      id: newId,
      tenant_id: tenant_id ?? (get().tenantId ?? ""),
      project_id,
      lane_id: lane_id ?? undefined,
      name: name.trim(),
      branch: branch.trim(),
      base_branch: (base_branch ?? "").trim() || "",
      host_path: host_path?.trim() || undefined,
      status: "initializing",
      lock_version: 1,
      last_event_at: nowIso,
      created_at: nowIso,
    };
    set((s: StoreState) => ({
      worktrees: [...s.worktrees, wt],
    }));
    return newId;
  },
  updateWorktreeBranch: (worktreeId, branch, baseBranch) =>
    set((s: StoreState) => ({
      worktrees: s.worktrees.map((w) =>
        w.id === worktreeId
          ? {
              ...w,
              branch: branch.trim(),
              ...(baseBranch !== undefined ? { base_branch: baseBranch.trim() } : {}),
              last_event_at: new Date().toISOString(),
            }
          : w,
      ),
    })),
  addLane: (input) => {
    const s = useStore.getState();
    const proj = s.projects.find((p) => p.id === input.project_id);
    const lane: Lane = {
      id: typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? `lane-${crypto.randomUUID()}`
        : `lane-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      tenant_id: proj?.tenant_id ?? s.tenantId ?? "tenant-physis-corp",
      project_id: input.project_id,
      name: input.name.trim(),
      default_branch: input.default_branch?.trim() || undefined,
      git_remote_url: input.git_remote_url?.trim() || undefined,
      created_at: new Date().toISOString(),
    };
    set((cur: StoreState) => ({ lanes: [...cur.lanes, lane] }));
    return lane;
  },
  updateLane: (id, patch) =>
    set((s: StoreState) => ({
      lanes: s.lanes.map((l) =>
        l.id === id
          ? {
              ...l,
              ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
              ...(patch.default_branch !== undefined ? { default_branch: patch.default_branch.trim() || undefined } : {}),
              ...(patch.git_remote_url !== undefined ? { git_remote_url: patch.git_remote_url.trim() || undefined } : {}),
            }
          : l,
      ),
    })),
  updateProject: (id, patch) =>
    set((s: StoreState) => ({
      projects: s.projects.map((p) =>
        p.id === id
          ? {
              ...p,
              ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
              ...(patch.key !== undefined ? { key: patch.key.trim().toUpperCase() } : {}),
              ...(patch.visibility !== undefined ? { visibility: patch.visibility } : {}),
            }
          : p,
      ),
    })),
  transitionAgent: (id, to) =>
    set((s: StoreState) => ({
      agentSessions: s.agentSessions.map((a) => a.id === id ? { ...a, status: to, ended_at: ["completed","failed","cancelled"].includes(to) ? new Date().toISOString() : a.ended_at } : a),
    })),
  transitionFeedback: (id, to) =>
    set((s: StoreState) => ({
      feedbacks: s.feedbacks.map((f) => f.id === id ? { ...f, status: to, answered_at: to === "resolved" || to === "wontfix" ? new Date().toISOString() : f.answered_at } : f),
    })),
  transitionPR: (id, to) =>
    set((s: StoreState) => ({
      pullRequests: s.pullRequests.map((p) => p.id === id ? { ...p, status: to, merged_at: to === "merged" ? new Date().toISOString() : p.merged_at } : p),
    })),
  transitionWorkItem: (id, to) =>
    set((s: StoreState) => {
      const newWorkItems = s.workItems.map((w) =>
        w.id === id ? { ...w, status: to, updated_at: new Date().toISOString() } : w
      );
      // per 2026-08-31 11:24 JST Ulysses 拍板: workItems.status 是主源,
      // 改 status 后 board.columns[].work_item_ids 必须 reconcile 跟随,
      // 否则 board 视图会跟 workItems 漂移 (drop 到不存在的列会丢卡)
      return {
        workItems: newWorkItems,
        board: { ...s.board, columns: reconcileBoard(newWorkItems, s.board.columns) },
      };
    }),
  transitionChangeSet: (id, to) =>
    set((s: StoreState) => ({
      changeSets: s.changeSets.map((c) => c.id === id ? { ...c, status: to } : c),
    })),
  // 新增项目 (per 2026-10-01 12:43 JST 用户发令: 醒目位置 + 初始值 + IPA V字模型默认)
  addProject: (input) => {
    const s = useStore.getState();
    const tenantId = input.owner_id ? s.projects.find((p) => p.owner_id === input.owner_id)?.tenant_id ?? s.tenantId ?? "tenant-physis-corp" : (s.tenantId ?? "tenant-physis-corp");
    const ownerId = input.owner_id ?? s.identities[0]?.id ?? "usr-001";
    // id + key 双层
    const newId = (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function")
      ? crypto.randomUUID()
      : `prj-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    let newKey = (input.key ?? "").trim().toUpperCase();
    if (!newKey) {
      // 自动派生: 项目名首字母或累积递增
      const asciiOnly = (input.name ?? "").replace(/[^A-Za-z]/g, "").toUpperCase();
      newKey = (asciiOnly.slice(0, 3) || "NEW").padEnd(2, "X");
    }
    const sameKey = s.projects.filter((p) => p.key === newKey).length;
    if (sameKey > 0) newKey = `${newKey}${sameKey + 1}`;
    const nowIso = new Date().toISOString();
    const newProject: Project = {
      id: newId,
      tenant_id: tenantId,
      key: newKey,
      name: input.name || "Untitled Project",
      visibility: input.visibility ?? "private",
      owner_id: ownerId,
      member_count: input.member_count ?? 5,
      created_at: nowIso,
    };
    set((cur: StoreState) => ({ projects: [...cur.projects, newProject] }));
    return newProject;
  },

  // 新增 work-item (per 2026-08-31 11:56 JST Ulysses 拍板)
  // 上下文: 客户端 zustand store 还没接后端, key/id 由 store 本地生成.
  //   - id: crypto.randomUUID() 或时间戳 fallback (SSR-safe, 不再依赖 seed wi 计数)
  //   - key: PHYSIS-N+ (按当前项目现有 max N+1 推; 不同项目共用 store 暂按 tenant 简化 PHYSIS)
  addWorkItem: (input) => {
    const newId = input.id
      ?? (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `wi-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
    const nowIso = new Date().toISOString();
    // key 推断: 同 project / kind 默认 "PHYSIS-N" 格式; 已存在 +1
    let newKey = input.key;
    if (!newKey) {
      const targetProject = useStore.getState().projects.find((p) => p.id === input.project_id);
      const prefix = (targetProject?.key?.trim().toUpperCase() || "TASK").replace(/[^A-Z0-9_-]/g, "");
      const sameProject = useStore.getState().workItems.filter(
        (w) => w.project_id === input.project_id,
      );
      const maxN = sameProject.reduce((acc, w) => {
        const m = /-(\d+)$/.exec(w.key);
        return m ? Math.max(acc, Number(m[1])) : acc;
      }, 0);
      newKey = `${prefix || "TASK"}-${maxN + 1}`;
    }
    set((s: StoreState) => {
      const newWi: WorkItem = {
        id: newId,
        key: newKey!,
        tenant_id: input.tenant_id,
        project_id: input.project_id,
        title: input.title,
        description: input.description ?? "",
        kind: input.kind ?? "task",
        status: input.status,
        priority: input.priority ?? "p2",
        assignee_id: input.assignee_id,
        reporter_id: input.reporter_id,
        story_points: input.story_points,
        labels: input.labels ?? [],
        sprint_id: input.sprint_id,
        workflow_id: input.workflow_id ?? "wf-default",
        due_date: input.due_date,
        worktree_id: input.worktree_id,
        // per 2026-11-21: branch 级隔离字段透传 (缺省 null = 未绑定 branch)
        branch_id: input.branch_id ?? null,
        // per 2026-11-22: 分支名（本地创建按名绑定，branch_id 为 null 时用于可见集合分离）
        branch_name: input.branch_name ?? null,
        // P0: 本地任务标记，用于可见集合分离（未同步至服务端）
        localOnly: input.localOnly ?? false,
        // per 2026-11-21: 服务端 lifecycle 版本（跨 branch handoff 的 expected_version 乐观锁）
        lifecycle_version: input.lifecycle_version ?? undefined,
        documents: input.documents ?? [],
        parent_id: input.parent_id,
        ipa_skill_ids: input.ipa_skill_ids,
        file_path: input.file_path,
        created_at: nowIso,
        updated_at: nowIso,
      };
      const existingIdx = s.workItems.findIndex((w) => w.id === newWi.id);
      if (existingIdx !== -1) {
        const existing = s.workItems[existingIdx];
        const merged: WorkItem = {
          ...existing,
          ...newWi,
          created_at: existing.created_at,
          updated_at: nowIso,
        };
        const updatedItems = s.workItems.slice();
        updatedItems[existingIdx] = merged;
        const cleanedCols = s.board.columns.map((c) => ({
          ...c,
          work_item_ids: c.work_item_ids.filter((id) => id !== merged.id),
        }));
        const hasTargetCol = cleanedCols.some((c) => c.status === merged.status);
        const reconciledCols = hasTargetCol
          ? cleanedCols.map((c) =>
              c.status === merged.status
                ? { ...c, work_item_ids: [...c.work_item_ids, merged.id] }
                : c,
            )
          : [
              ...cleanedCols,
              { status: merged.status, work_item_ids: [merged.id] },
            ];
        return {
          workItems: updatedItems,
          board: { ...s.board, columns: reconciledCols },
        };
      }
      // status 列不在 board.columns -> 走 addBoardColumn 等价行为,
      // 兜底保底: 直接 reconcile 把它加到对应 status 列, 缺列就自动加
      const hasCol = s.board.columns.some((c) => c.status === newWi.status);
      const newColumns = hasCol
        ? s.board.columns.map((c) =>
            c.status === newWi.status
              ? { ...c, work_item_ids: [...c.work_item_ids, newWi.id] }
              : c,
          )
        : [
            ...s.board.columns,
            { status: newWi.status, work_item_ids: [newWi.id] },
          ];
      return {
        workItems: [...s.workItems, newWi],
        board: { ...s.board, columns: newColumns },
      };
    });
    return newId;
  },

  // per 2026-11-11 用户发令: 任务卡关联多个文档 (可直接点开)
  addWorkItemDocument: (workItemId, doc) => {
    const newDocId =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `doc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const nowIso = new Date().toISOString();
    set((s: StoreState) => ({
      workItems: s.workItems.map((w) =>
        w.id === workItemId
          ? {
              ...w,
              documents: [
                ...(w.documents ?? []),
                {
                  id: newDocId,
                  title: doc.title.trim() || doc.path,
                  path: doc.path.trim(),
                  kind: doc.kind ?? "document",
                  added_at: nowIso,
                },
              ],
            }
          : w,
      ),
    }));
    return newDocId;
  },

  removeWorkItemDocument: (workItemId, documentId) => {
    set((s: StoreState) => ({
      workItems: s.workItems.map((w) =>
        w.id === workItemId
          ? { ...w, documents: (w.documents ?? []).filter((d) => d.id !== documentId) }
          : w,
      ),
    }));
  },

  // per 2026-11-11 用户发令: 任务卡开子任务 (与父卡同一套 WorkItem 内容模型)
  addSubTask: (parentId, input) => {
    const parent = useStore.getState().workItems.find((w) => w.id === parentId);
    if (!parent) return "";
    const childId = useStore
      .getState()
      .addWorkItem({
        tenant_id: parent.tenant_id,
        project_id: parent.project_id,
        title: input.title,
        kind: input.kind ?? "task",
        status: "todo",
        priority: input.priority ?? parent.priority ?? "p2",
        reporter_id: parent.reporter_id,
        assignee_id: parent.assignee_id,
        parent_id: parentId,
        labels: [...parent.labels, "sub-task"],
        worktree_id: parent.worktree_id,
      });
    return childId;
  },

  linkIpaSkill: (workItemId, skillId) => {
    set((s: StoreState) => ({
      workItems: s.workItems.map((w) =>
        w.id === workItemId
          ? {
              ...w,
              ipa_skill_ids: w.ipa_skill_ids?.includes(skillId)
                ? w.ipa_skill_ids
                : [...(w.ipa_skill_ids ?? []), skillId],
            }
          : w,
      ),
    }));
  },

  unlinkIpaSkill: (workItemId, skillId) => {
    set((s: StoreState) => ({
      workItems: s.workItems.map((w) =>
        w.id === workItemId
          ? {
              ...w,
              ipa_skill_ids: (w.ipa_skill_ids ?? []).filter((id) => id !== skillId),
            }
          : w,
      ),
    }));
  },

  addFileSubTask: (parentId, input) => {
    const parent = useStore.getState().workItems.find((w) => w.id === parentId);
    if (!parent) return "";
    const nowIso = new Date().toISOString();
    const docId =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `doc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const childId = useStore.getState().addWorkItem({
      tenant_id: parent.tenant_id,
      project_id: parent.project_id,
      title: input.title,
      kind: "task",
      status: "todo",
      priority: parent.priority ?? "p2",
      reporter_id: parent.reporter_id,
      parent_id: parentId,
      labels: [...parent.labels, "file-as-task"],
      file_path: input.path,
      documents: [
        {
          id: docId,
          title: input.title,
          path: input.path,
          kind: "document",
          added_at: nowIso,
        },
      ],
    });
    return childId;
  },
  // ===================================================================
  // createWorkItem — 任务卡创建入口 (per ADR-0049 + 2026-09-09 04:57 JST 拍板)
  // 行为:
  //   1. 检测 assignee (isAgentAssignee) 是否为有效 agent
  //   2. agent → 走 LangGraph TMO M-N8 create_node (异步 fire-and-forget)
  //   3. human/空 → 走 addWorkItem 普通流程
  //   4. TMO 失败 → fallback addWorkItem (per 缺标比错标)
  //
  // 真实实现需要 console_server.py 8080 跑通 + TMO M-N8 已就绪
  // (per 守门 #19 v19 Python 化, 走 console_server.py subprocess 而非 RPC)
  // ===================================================================
  createWorkItem: async (input) => {
    const state = get();
    const assigneeId = input.assignee_id;

    // 1) 检测 assignee 是否为有效 agent
    const isAgent = isAgentAssignee(assigneeId, state.identities);
    if (!isAgent) {
      // human / 空 → 普通 addWorkItem
      return get().addWorkItem(input);
    }

    // 2) agent → 走 LangGraph TMO M-N8 create_node
    try {
      const tmoResp = await dispatchTmoCreate({
        title: input.title,
        kind: input.kind,
        priority: input.priority,
        sprint_id: input.sprint_id,
        project_id: input.project_id,
        tenant_id: input.tenant_id ?? "",
        workspace_ids: [input.tenant_id ?? ""], // PoC: 1 workspace per tenant
        assignee_id: assigneeId ?? "",
        assignee_type: "agent",
        sa_type: pickSaTypeForKind(input.kind), // per ADR-0046 §6.1
        actor_session_id: undefined, // TODO: 接入 L0 chat bar session
      });

      if (!tmoResp.ok) {
        // TMO 失败 → fallback 普通流程 (per 缺标比错标)
        console.warn(
          `[createWorkItem] TMO M-N8 failed, fallback to addWorkItem: ${tmoResp.error}`,
        );
        return get().addWorkItem(input);
      }

      // 3) TMO 成功 → 走 addWorkItem + 回填 worktree_id + agent_session_id + status=in_progress
      const r = tmoResp.result;
      return get().addWorkItem({
        ...input,
        status: (r.task_status ?? "in_progress") as WorkItemStatus,
        worktree_id: r.worktree_id,
        // agent_session_id 暂存 description 后段 (per W5 store 暂未加独立字段)
        description: [
          input.description ?? "",
          `\n\n> 🤖 Agent 接管 (TMO M-N8, ${new Date().toISOString()})`,
          `> worktree: ${r.worktree_id}`,
          `> agent_session: ${r.agent_session_id}`,
          `> worktree_status: ${r.worktree_status}`,
        ].filter(Boolean).join("\n"),
      });
    } catch (err) {
      // TMO RPC 失败 (console_server.py 8080 不可达) → fallback
      console.warn(`[createWorkItem] TMO RPC error, fallback:`, err);
      return get().addWorkItem(input);
    }
  },
  // 原地更新 workItem 单字段 (per 2026-08-31 12:07 JST Kanban Drawer 拍板)
  //   - title / description / priority / kind / assignee_id / labels / worktree_id: 直接 set
  //   - status: 走 reconcileBoard 同步 board.columns (跟 transitionWorkItem 一致)
  updateWorkItemField: (id, field, value) =>
    set((s: StoreState) => {
      const idx = s.workItems.findIndex((w) => w.id === id);
      if (idx === -1) return s;
      const nowIso = new Date().toISOString();
      const newWorkItems = [...s.workItems];
      newWorkItems[idx] = { ...newWorkItems[idx], [field]: value, updated_at: nowIso };
      if (field === "status") {
        // 走 reconcile 让 board.columns 跟 workItems.status 同步
        return {
          workItems: newWorkItems,
          board: { ...s.board, columns: reconcileBoard(newWorkItems, s.board.columns) },
        };
      }
      return { workItems: newWorkItems };
    }),
  // 删除 work-item (per 2026-08-31 12:07 JST Kanban Drawer 拍板, Drawer 加删除按钮)
  //   - 从 workItems 移除
  //   - 从 board.columns[].work_item_ids 全部列移除 (reconcileBoard 自然过滤)
  removeWorkItem: (id) =>
    set((s: StoreState) => {
      const newWorkItems = s.workItems.filter((w) => w.id !== id);
      if (newWorkItems.length === s.workItems.length) return s; // 不存在
      return {
        workItems: newWorkItems,
        board: { ...s.board, columns: reconcileBoard(newWorkItems, s.board.columns) },
      };
    }),
  markNotificationRead: (id) =>
    set((s: StoreState) => ({
      notifications: s.notifications.map((n) => n.id === id ? { ...n, status: "read" as NotificationStatus } : n),
    })),

  // W5 新增 — 跨模块联动
  transitionMilestone: (id, newDueDate) =>
    set((s: StoreState) => ({
      milestones: s.milestones.map((m) => m.id === id ? { ...m, due_date: newDueDate } : m),
    })),
  transitionSprint: (id, newStart, newEnd) =>
    set((s: StoreState) => ({
      sprints: s.sprints.map((sp) => sp.id === id ? { ...sp, start_date: newStart, end_date: newEnd } : sp),
    })),

  // ---- Sprint 看板的生命周期动作 ----
  // 状态机: planned → active → completed; cancelled 仅 planned 可达
  createSprint: (input) => {
    const id = `sprint-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const now = new Date().toISOString();
    set((s: StoreState) => ({
      sprints: [
        ...s.sprints,
        {
          id,
          tenant_id: s.tenantId ?? "tenant-default",
          project_id: input.project_id ?? s.projects[0]?.id ?? "project-default",
          name: input.name,
          goal: input.goal,
          status: "planned" as const,
          start_date: input.start_date,
          end_date: input.end_date,
          capacity_points: input.capacity_points,
          committed_points: 0,
          completed_points: 0,
        },
      ],
      notifications: [
        ...s.notifications,
        {
          id: `notif-${Date.now()}`,
          kind: "sprint" as const,
          title: `Sprint 创建: ${input.name}`,
          body: input.goal,
          at: now,
          read: false,
          links: [{ href: `/sprint`, label: "查看 Sprint" }],
        },
      ],
    }));
    return id;
  },
  renameSprint: (id, name, goal) =>
    set((s: StoreState) => ({
      sprints: s.sprints.map((sp) => sp.id === id ? { ...sp, name, goal } : sp),
    })),
  startSprint: (id) =>
    set((s: StoreState) => {
      // 状态机校验: planned 才能启动
      const target = s.sprints.find((sp) => sp.id === id);
      if (!target || target.status !== "planned") return s;
      // 自动将 committed_points 重算 (Sprint 关联 workItem 的 story_points 之和)
      const cards = s.workItems.filter((w) => w.sprint_id === id);
      const committed = cards.reduce((sum, w) => sum + (w.story_points ?? 0), 0);
      return {
        sprints: s.sprints.map((sp) => sp.id === id ? { ...sp, status: "active" as const, committed_points: committed } : sp),
        notifications: [
          ...s.notifications,
          {
            id: `notif-${Date.now()}`,
            kind: "sprint" as const,
            title: `Sprint 启动: ${target.name}`,
            body: `${cards.length} 张卡片, ${committed} story points`,
            at: new Date().toISOString(),
            read: false,
            links: [{ href: `/sprint`, label: "查看 Sprint" }],
          },
        ],
      };
    }),
  completeSprint: (id, move_uncompleted_to, new_sprint) =>
    set((s: StoreState) => {
      const target = s.sprints.find((sp) => sp.id === id);
      if (!target || target.status !== "active") return s;
      // 找到 Sprint 内未完成 cards (status !== done)
      const uncompleted = s.workItems.filter((w) => w.sprint_id === id && w.status !== "done");
      let newSprintId: string | undefined;
      let updatedSprints = s.sprints;
      if (move_uncompleted_to === "new_sprint" && new_sprint) {
        newSprintId = `sprint-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        updatedSprints = [
          ...updatedSprints,
          {
            id: newSprintId,
            tenant_id: target.tenant_id,
            project_id: target.project_id,
            name: new_sprint.name,
            goal: new_sprint.goal,
            status: "planned" as const,
            start_date: new_sprint.start_date,
            end_date: new_sprint.end_date,
            capacity_points: new_sprint.capacity_points,
            committed_points: 0,
            completed_points: 0,
          },
        ];
      }
      // completed_points 重算
      const completed = s.workItems.filter((w) => w.sprint_id === id && w.status === "done")
        .reduce((sum, w) => sum + (w.story_points ?? 0), 0);
      // 处理未完成 cards
      const updatedWorkItems = s.workItems.map((w) => {
        if (w.sprint_id !== id || w.status === "done") return w;
        if (move_uncompleted_to === "backlog") {
          return { ...w, sprint_id: undefined };
        }
        // new_sprint
        return { ...w, sprint_id: newSprintId };
      });
      return {
        sprints: updatedSprints.map((sp) => sp.id === id ? { ...sp, status: "completed" as const, completed_points: completed } : sp),
        workItems: updatedWorkItems,
        notifications: [
          ...s.notifications,
          {
            id: `notif-${Date.now()}`,
            kind: "sprint" as const,
            title: `Sprint 完成: ${target.name}`,
            body: `${completed} SP 完成${uncompleted.length > 0 ? `, ${uncompleted.length} 张未完成 → ${move_uncompleted_to === "backlog" ? "Backlog" : "新 Sprint"}` : ""}`,
            at: new Date().toISOString(),
            read: false,
            links: [{ href: `/sprint`, label: "查看 Sprint" }],
          },
        ],
      };
    }),
  deleteSprint: (id) =>
    set((s: StoreState) => {
      const target = s.sprints.find((sp) => sp.id === id);
      if (!target) return s;
      // 仅 planned/cancelled 可删; active 删会丢进行中数据
      if (target.status === "active" || target.status === "completed") return s;
      // 关联 cards 回 backlog
      const updatedWorkItems = s.workItems.map((w) =>
        w.sprint_id === id ? { ...w, sprint_id: undefined } : w
      );
      return {
        sprints: s.sprints.filter((sp) => sp.id !== id),
        workItems: updatedWorkItems,
      };
    }),
  addToSprint: (sprintId, workItemId) =>
    set((s: StoreState) => ({
      workItems: s.workItems.map((w) =>
        w.id === workItemId ? { ...w, sprint_id: sprintId } : w
      ),
    })),
  removeFromSprint: (workItemId) =>
    set((s: StoreState) => ({
      workItems: s.workItems.map((w) =>
        w.id === workItemId ? { ...w, sprint_id: undefined } : w
      ),
    })),

  // Board 列编辑 (per 2026-08-29 18:52 JST 拍板; 2026-08-31 11:24 JST 强化)
  addBoardColumn: (status) =>
    set((s: StoreState) => {
      // 防重: 已存在该 status 跳过
      if (s.board.columns.some((c) => c.status === status)) return s;
      // 回填: 把 workItems 里 status 匹配的 wi 拉进新列 (per 11:24 拍板: 双向回填)
      const newCol: Board["columns"][number] = {
        status,
        work_item_ids: s.workItems.filter((w) => w.status === status).map((w) => w.id),
      };
      return {
        board: {
          ...s.board,
          columns: [...s.board.columns, newCol],
        },
      };
    }),
  removeBoardColumn: (status) =>
    set((s: StoreState) => {
      const col = s.board.columns.find((c) => c.status === status);
      if (!col) return s;
      // 兜底列不可删 (per 11:24 拍板: todo 列是数据兜底, 不允许被删)
      if (isFallbackStatus(status)) {
        // eslint-disable-next-line no-console
        console.warn(`[store] removeBoardColumn: refused to delete fallback column "${status}"`);
        return s;
      }
      // 删非兜底列: 列里 wi 状态全部改回 todo (兜底), 让 reconcile 把它放回 todo 列
      const idsInCol = new Set(col.work_item_ids);
      const newWorkItems = s.workItems.map((w) =>
        idsInCol.has(w.id) ? { ...w, status: TODO_FALLBACK_STATUS } : w
      );
      // 删列后 reconcile 一次, 确保 todo 列的 work_item_ids 包含刚改回 todo 的 wi
      const newColumns = reconcileBoard(
        newWorkItems,
        s.board.columns.filter((c) => c.status !== status),
      );
      return {
        board: { ...s.board, columns: newColumns },
        workItems: newWorkItems,
      };
    }),
  renameBoardColumn: (status, newName) =>
    set((s: StoreState) => ({
      board: {
        ...s.board,
        columns: s.board.columns.map((c) =>
          c.status === status ? { ...c, name: newName } : c
        ),
      },
    })),
  reorderBoardColumns: (fromIdx, toIdx) =>
    set((s: StoreState) => {
      const cols = [...s.board.columns];
      if (fromIdx < 0 || fromIdx >= cols.length || toIdx < 0 || toIdx >= cols.length) return s;
      const [moved] = cols.splice(fromIdx, 1);
      cols.splice(toIdx, 0, moved);
      return { board: { ...s.board, columns: cols } };
    }),

  // W5 新增 — 多人协同: last-write-wins 覆盖本地
  applyRemoteChange: (snapshot) =>
    set((s: StoreState) => ({ ...s, ...snapshot })),

  // Canvas mutations
  addCanvasElement: (element) =>
    set((s: StoreState) => ({ canvasElements: [...s.canvasElements, element] })),
  moveCanvasElement: (id, x, y) =>
    set((s: StoreState) => ({
      canvasElements: s.canvasElements.map((e) => e.id === id ? { ...e, x, y, updated_at: new Date().toISOString() } : e),
    })),
  deleteCanvasElement: (id) =>
    set((s: StoreState) => ({
      canvasElements: s.canvasElements.filter((e) => e.id !== id),
      canvasConnectors: s.canvasConnectors.filter((c) => c.from_element_id !== id && c.to_element_id !== id),
    })),
  // 双击编辑 text/sticky (per WBS-BACKEND-SUPPORT-001 W3.4)
  replaceCanvasElementContent: (id, contentPatch) =>
    set((s: StoreState) => ({
      canvasElements: s.canvasElements.map((e) => e.id === id
        ? { ...e, content: { ...e.content, ...contentPatch }, updated_at: new Date().toISOString() }
        : e),
    })),
  replaceCanvasElements: (els) =>
    set((s: StoreState) => ({
      canvasElements: els.map((e) => {
        const existing = s.canvasElements.find((x) => x.id === e.id);
        // 撤销删除: 快照元素当前不存在 → 补齐元数据默认值恢复
        const defaults: Partial<CanvasElement> = {
          created_by: existing?.created_by ?? "usr-001",
          created_at: existing?.created_at ?? new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };
        return { ...defaults, ...existing, ...e } as CanvasElement;
      }),
    })),
  addCanvasConnector: (connector) =>
    set((s: StoreState) => ({ canvasConnectors: [...s.canvasConnectors, connector] })),
  deleteCanvasConnector: (id) =>
    set((s: StoreState) => ({
      canvasConnectors: s.canvasConnectors.filter((c) => c.id !== id),
    })),
  setCanvasViewport: (canvasId, x, y, zoom) =>
    set((s: StoreState) => ({
      canvases: s.canvases.map((c) => c.id === canvasId ? { ...c, viewport: { x, y, zoom } } : c),
    })),

  // ===================================================================
  // Agent Settings 4 个 action (per 2026-09-05 23:00 JST 拍板)
  //   - initAgentSettings: lazy init per agent
  //   - updateAgentSetting: 局部更新 (form 实时编辑)
  //   - replaceAgentSettings: 完整替换 (form 提交)
  //   - toggleAgentEnabled: 快速切换
  // ===================================================================

  initAgentSettings: (agentId) =>
    set((s: StoreState) => {
      if (s.agentSettings[agentId]) return s;  // 已 init
      const agent = s.agentSessions.find((a) => a.id === agentId);
      if (!agent) return s;
      return {
        agentSettings: {
          ...s.agentSettings,
          [agentId]: createInitialAgentSettings(agent),
        },
      };
    }),

  updateAgentSetting: (agentId, field, value) =>
    set((s: StoreState) => {
      const cur = s.agentSettings[agentId];
      if (!cur) return s;
      return {
        agentSettings: {
          ...s.agentSettings,
          [agentId]: { ...cur, [field]: value, updatedAt: new Date().toISOString() },
        },
      };
    }),

  replaceAgentSettings: (agentId, settings) =>
    set((s: StoreState) => ({
      agentSettings: { ...s.agentSettings, [agentId]: { ...settings, agentId, updatedAt: new Date().toISOString() } },
    })),

  toggleAgentEnabled: (agentId) =>
    set((s: StoreState) => {
      const cur = s.agentSettings[agentId];
      if (!cur) return s;
      return {
        agentSettings: {
          ...s.agentSettings,
          [agentId]: { ...cur, enabled: !cur.enabled, updatedAt: new Date().toISOString() },
        },
      };
    }),

  // ===================================================================
  // Refactor Sweep 9 个 action (per 2026-09-02 10:41 JST 拍板)
  //   跟 Kanban addBoardColumn/removeBoardColumn/renameBoardColumn/reorderBoardColumns 1:1 对齐
  //   兜底 status ("todo") 不可删, 删其他列时卡归 fallback, 数据零丢失
  // ===================================================================

  /** 给项目取/初始化 RefactorBoardConfig (没有则用默认 5 列 + batch_size=5) */
  ensureRefactorBoardConfig: (projectId) => {
    const existing = useStore.getState().refactorBoardConfigs[projectId];
    if (existing) return existing;
    const fresh: RefactorBoardConfig = {
      project_id: projectId,
      columns: makeDefaultRefactorColumns(),
      fallback_status: REFACTOR_FALLBACK_STATUS,
      batch_size: REFACTOR_DEFAULT_BATCH_SIZE,
      updated_at: new Date().toISOString(),
    };
    set((s: StoreState) => ({
      refactorBoardConfigs: { ...s.refactorBoardConfigs, [projectId]: fresh },
    }));
    return fresh;
  },

  /** 在末尾追加新列, status 不能跟现有重复 */
  addRefactorColumn: (projectId, status, name) =>
    set((s: StoreState) => {
      const cfg = s.refactorBoardConfigs[projectId] ?? {
        project_id: projectId,
        columns: makeDefaultRefactorColumns(),
        fallback_status: REFACTOR_FALLBACK_STATUS,
        batch_size: REFACTOR_DEFAULT_BATCH_SIZE,
        updated_at: new Date().toISOString(),
      };
      // 防重: 已存在该 status 跳过
      if (cfg.columns.some((c) => c.status === status)) return s;
      const newCol: RefactorColumn = {
        status,
        name,
        position: cfg.columns.length,
      };
      return {
        refactorBoardConfigs: {
          ...s.refactorBoardConfigs,
          [projectId]: {
            ...cfg,
            columns: sortRefactorColumns([...cfg.columns, newCol]),
            updated_at: new Date().toISOString(),
          },
        },
      };
    }),

  /** 删列; 兜底列拒绝; 列里卡全部归 fallback */
  removeRefactorColumn: (projectId, status) =>
    set((s: StoreState) => {
      const cfg = s.refactorBoardConfigs[projectId];
      if (!cfg) return s;
      if (isRefactorFallbackStatus(status)) {
        // eslint-disable-next-line no-console
        console.warn(`[store] removeRefactorColumn: refused to delete fallback status "${status}"`);
        return s;
      }
      if (!cfg.columns.some((c) => c.status === status)) return s;
      // 删列: 该 status 的卡 refactor_status 归 fallback, 历史 round 同样处理
      const fallback = REFACTOR_FALLBACK_STATUS;
      const newRounds = s.refactorRounds.map((r) => {
        if (r.project_id !== projectId) return r;
        if (r.closed_at) return r; // 已关闭 round 只读
        return {
          ...r,
          cards: r.cards.map((c) =>
            c.refactor_status === status
              ? {
                  ...c,
                  refactor_status: fallback,
                  moved_at: new Date().toISOString(),
                  history: [...c.history, { status: fallback, at: new Date().toISOString() }],
                }
              : c
          ),
        };
      });
      return {
        refactorBoardConfigs: {
          ...s.refactorBoardConfigs,
          [projectId]: {
            ...cfg,
            columns: sortRefactorColumns(cfg.columns.filter((c) => c.status !== status)),
            updated_at: new Date().toISOString(),
          },
        },
        refactorRounds: newRounds,
      };
    }),

  /** 改列名 (status 标识不变, 仅 name) */
  renameRefactorColumn: (projectId, status, newName) =>
    set((s: StoreState) => {
      const cfg = s.refactorBoardConfigs[projectId];
      if (!cfg) return s;
      return {
        refactorBoardConfigs: {
          ...s.refactorBoardConfigs,
          [projectId]: {
            ...cfg,
            columns: cfg.columns.map((c) =>
              c.status === status ? { ...c, name: newName.trim() || undefined } : c
            ),
            updated_at: new Date().toISOString(),
          },
        },
      };
    }),

  /** 拖动列重排 (fromIdx, toIdx) */
  reorderRefactorColumns: (projectId, fromIdx, toIdx) =>
    set((s: StoreState) => {
      const cfg = s.refactorBoardConfigs[projectId];
      if (!cfg) return s;
      const cols = sortRefactorColumns(cfg.columns);
      if (fromIdx < 0 || fromIdx >= cols.length || toIdx < 0 || toIdx >= cols.length) return s;
      const [moved] = cols.splice(fromIdx, 1);
      cols.splice(toIdx, 0, moved);
      return {
        refactorBoardConfigs: {
          ...s.refactorBoardConfigs,
          [projectId]: {
            ...cfg,
            columns: cols.map((c, i) => ({ ...c, position: i })),
            updated_at: new Date().toISOString(),
          },
        },
      };
    }),

  /** 重置为默认 5 列 + batch_size (用户主动 "重置" 按钮) */
  resetRefactorColumns: (projectId) =>
    set((s: StoreState) => {
      const cfg = s.refactorBoardConfigs[projectId];
      const baseColumns = makeDefaultRefactorColumns();
      // 重置时, 已存在 round 内卡 refactor_status 若引用了已删 status, 归 fallback
      const fallback = REFACTOR_FALLBACK_STATUS;
      const newStatuses = new Set(baseColumns.map((c) => c.status));
      const newRounds = s.refactorRounds.map((r) => {
        if (r.project_id !== projectId) return r;
        if (r.closed_at) return r;
        return {
          ...r,
          cards: r.cards.map((c) =>
            newStatuses.has(c.refactor_status)
              ? c
              : {
                  ...c,
                  refactor_status: fallback,
                  moved_at: new Date().toISOString(),
                  history: [...c.history, { status: fallback, at: new Date().toISOString() }],
                }
          ),
        };
      });
      return {
        refactorBoardConfigs: {
          ...s.refactorBoardConfigs,
          [projectId]: {
            project_id: projectId,
            columns: baseColumns,
            fallback_status: REFACTOR_FALLBACK_STATUS,
            batch_size: cfg?.batch_size ?? REFACTOR_DEFAULT_BATCH_SIZE,
            updated_at: new Date().toISOString(),
          },
        },
        refactorRounds: newRounds,
      };
    }),

  /** 改 batch_size (UI 顶部设置) */
  setRefactorBatchSize: (projectId, size) =>
    set((s: StoreState) => {
      const cfg = s.refactorBoardConfigs[projectId];
      const safeSize = Math.max(1, Math.min(50, Math.floor(size)));
      return {
        refactorBoardConfigs: {
          ...s.refactorBoardConfigs,
          [projectId]: {
            project_id: projectId,
            columns: cfg?.columns ?? makeDefaultRefactorColumns(),
            fallback_status: REFACTOR_FALLBACK_STATUS,
            batch_size: safeSize,
            updated_at: new Date().toISOString(),
          },
        },
      };
    }),

  /** 开启一轮新 round (默认 round_number = max+1, 卡初始化为 todo) */
  openRefactorRound: (projectId, opts) => {
    const now = new Date().toISOString();
    const tenantId = useStore.getState().tenants[0]?.id ?? "";
    const existingRounds = useStore.getState().refactorRounds.filter((r) => r.project_id === projectId);
    const maxRound = existingRounds.reduce((m, r) => Math.max(m, r.round_number), 0);
    const newRoundNumber = maxRound + 1;
    const newId = (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `rr-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);

    // 决定入选卡: 显式传 includeWorkItemIds 用之, 否则 = 当前 project 下 status=done 的 workItems
    let targetWIs: WorkItem[];
    if (opts?.includeWorkItemIds && opts.includeWorkItemIds.length > 0) {
      const idSet = new Set(opts.includeWorkItemIds);
      targetWIs = useStore.getState().workItems.filter((w) => idSet.has(w.id) && w.project_id === projectId);
    } else {
      targetWIs = useStore.getState().workItems.filter(
        (w) => w.project_id === projectId && w.status === "done"
      );
    }
    // 排除已在 active round 里的卡 (避免重复入 round)
    const activeRound = existingRounds.find((r) => !r.closed_at);
    const activeIds = new Set(activeRound?.cards.map((c) => c.work_item_id) ?? []);
    targetWIs = targetWIs.filter((w) => !activeIds.has(w.id));

    const cards: RefactorCard[] = targetWIs.map((w) => ({
      work_item_id: w.id,
      work_item_key: w.key,
      work_item_title: w.title,
      priority: w.priority,
      kind: w.kind,
      refactor_status: REFACTOR_FALLBACK_STATUS,
      entered_at: now,
      moved_at: now,
      history: [{ status: REFACTOR_FALLBACK_STATUS, at: now }],
      round_number: newRoundNumber,
    }));

    const newRound: RefactorRound = {
      id: newId,
      tenant_id: tenantId,
      project_id: projectId,
      round_number: newRoundNumber,
      notes: opts?.notes,
      started_at: now,
      cards,
    };

    set((s: StoreState) => ({ refactorRounds: [...s.refactorRounds, newRound] }));
    return newId;
  },

  /** 关闭当前 round (closed_at = now, 只读) */
  closeRefactorRound: (roundId) =>
    set((s: StoreState) => ({
      refactorRounds: s.refactorRounds.map((r) =>
        r.id === roundId && !r.closed_at
          ? { ...r, closed_at: new Date().toISOString() }
          : r
      ),
    })),

  /** 开启下一轮 (上一轮 active 全卡 done → round + 1, 全卡 reset todo, 上一轮 closed) */
  startNextRefactorRound: (projectId) => {
    const state = useStore.getState();
    const projectRounds = state.refactorRounds.filter((r) => r.project_id === projectId);
    const active = projectRounds.find((r) => !r.closed_at);
    if (!active) return null;
    // 校验: 所有卡都 done 才允许
    const allDone = active.cards.length === 0 || active.cards.every((c) => c.refactor_status === "done");
    if (!allDone) return null;
    // 关闭当前 round
    useStore.getState().closeRefactorRound(active.id);
    // 开新 round
    return useStore.getState().openRefactorRound(projectId);
  },

  /** 移动单张卡到新 refactor_status (写 history) */
  moveRefactorCard: (roundId, workItemId, toStatus) =>
    set((s: StoreState) => {
      const now = new Date().toISOString();
      return {
        refactorRounds: s.refactorRounds.map((r) => {
          if (r.id !== roundId || r.closed_at) return r;
          return {
            ...r,
            cards: r.cards.map((c) =>
              c.work_item_id === workItemId
                ? {
                    ...c,
                    refactor_status: toStatus,
                    moved_at: now,
                    history: [...c.history, { status: toStatus, at: now }],
                  }
                : c
            ),
          };
        }),
      };
    }),

  /** 加卡到当前 round (用于"添加任务"按钮) */
  addRefactorCard: (roundId, workItemId) =>
    set((s: StoreState) => {
      const round = s.refactorRounds.find((r) => r.id === roundId);
      if (!round || round.closed_at) return s;
      if (round.cards.some((c) => c.work_item_id === workItemId)) return s; // 防重
      const wi = s.workItems.find((w) => w.id === workItemId);
      if (!wi) return s;
      const now = new Date().toISOString();
      const newCard: RefactorCard = {
        work_item_id: wi.id,
        work_item_key: wi.key,
        work_item_title: wi.title,
        priority: wi.priority,
        kind: wi.kind,
        refactor_status: REFACTOR_FALLBACK_STATUS,
        entered_at: now,
        moved_at: now,
        history: [{ status: REFACTOR_FALLBACK_STATUS, at: now }],
        round_number: round.round_number,
      };
      return {
        refactorRounds: s.refactorRounds.map((r) =>
          r.id === roundId ? { ...r, cards: [...r.cards, newCard] } : r
        ),
      };
    }),

  /** 从 round 移除卡 (用户撤回) */
  removeRefactorCard: (roundId, workItemId) =>
    set((s: StoreState) => ({
      refactorRounds: s.refactorRounds.map((r) => {
        if (r.id !== roundId || r.closed_at) return r;
        return { ...r, cards: r.cards.filter((c) => c.work_item_id !== workItemId) };
      }),
    })),

  /**
   * Merge 单张卡 (per 2026-09-02 10:50 JST 拍板 + 10:56 JST 补缺口 #6 失败回滚)
   *   - 校验: 仅 refactor_status === "done" 的卡可 merge
   *   - 已 merged 幂等返回 "already_merged"
   *   - 副作用 (per 缺口 #6: 原子化, 全部或全不):
   *       1. WorkItem.worktree_id 存在 -> 改 Worktree.status = "merged"
   *          (校验 worktree 不在终态 merged/closed/abandoned/archived/reverted, 否则返回 "worktree_terminal")
   *       2. Worktree.pr_id 存在 -> 改 PullRequest.status = "merged" + merged_at
   *          (校验 pr 不在终态 merged/closed, 否则返回 "pr_terminal")
   *       3. RefactorCard.merged_at / merged_worktree_id / merged_pr_id 写入
   *   - 历史 round 不允许 (closed round 的卡只读)
   *   - 所有副作用在单个 set 块, zustand 保证原子性; 但 worktree/PR 终态校验在 set 前做,
   *     提前拒绝避免脏写
   *
   *   返回值: "ok" | "not_found" | "not_done" | "already_merged" | "closed_round"
   *           | "worktree_terminal" | "pr_terminal"
   */
  mergeRefactorCard: (roundId, workItemId) => {
    const state = useStore.getState();
    const round = state.refactorRounds.find((r) => r.id === roundId);
    if (!round) return "not_found";
    if (round.closed_at) return "closed_round";
    const card = round.cards.find((c) => c.work_item_id === workItemId);
    if (!card) return "not_found";
    if (card.refactor_status !== "done") return "not_done";
    if (card.merged_at) return "already_merged";

    // 终态校验 (per 缺口 #6: 提前拒绝, 避免脏写)
    const wi = state.workItems.find((w) => w.id === workItemId);
    const worktreeId = wi?.worktree_id;
    const worktree = worktreeId
      ? state.worktrees.find((wt) => wt.id === worktreeId)
      : undefined;
    const TERMINAL_WT: ReadonlyArray<WorktreeStatus> = ["merged", "closed", "abandoned", "archived", "reverted"];
    if (worktree && TERMINAL_WT.includes(worktree.status)) {
      return "worktree_terminal";
    }
    const prId = worktree?.pr_id;
    const pr = prId
      ? state.pullRequests.find((p) => p.id === prId)
      : undefined;
    const TERMINAL_PR: ReadonlyArray<PullRequestStatus> = ["merged", "closed"];
    if (pr && TERMINAL_PR.includes(pr.status)) {
      return "pr_terminal";
    }

    const now = new Date().toISOString();
    // 单 set 块原子写 (zustand 事务性, 任一字段错不会半写)
    set((s: StoreState) => {
      const newWorktrees = worktree
        ? s.worktrees.map((wt) =>
            wt.id === worktree.id
              ? { ...wt, status: "merged" as WorktreeStatus, last_event_at: now, lock_version: wt.lock_version + 1 }
              : wt
          )
        : s.worktrees;
      const newPRs = pr
        ? s.pullRequests.map((p) =>
            p.id === pr.id
              ? { ...p, status: "merged" as PullRequestStatus, merged_at: now }
              : p
          )
        : s.pullRequests;
      const newRounds = s.refactorRounds.map((r) => {
        if (r.id !== roundId) return r;
        return {
          ...r,
          cards: r.cards.map((c) =>
            c.work_item_id === workItemId
              ? {
                  ...c,
                  merged_at: now,
                  merged_worktree_id: worktree?.id,
                  merged_pr_id: pr?.id,
                }
              : c
          ),
        };
      });
      return {
        worktrees: newWorktrees,
        pullRequests: newPRs,
        refactorRounds: newRounds,
      };
    });
    return "ok";
  },
});

// =====================================================================
// M-N8 helper (per ADR-0049 + 2026-09-09 04:57 JST 拍板核心功能)
// isAgentAssignee / pickSaTypeForKind / dispatchTmoCreate
// 跟 store 自身一致保持模块作用域, 不外露
// =====================================================================

/**
 * 判断 assignee_id 是否为有效 agent (per ADR-0049 + IdentityType)
 *
 * 判定规则 (per 守门 #19 v19 + 拍板: '存在有效 agent'):
 *   1. identities 中存在该 id, 且 type === "agent" 且 status === "active"
 *   2. identities 中不存在但 id 形如 "agent-*" (mock 阶段, 真实接入 L0 agent registry)
 *
 * Returns: true if agent + active, false otherwise
 */
function isAgentAssignee(
  assigneeId: string | undefined,
  identities: ReadonlyArray<{ id: Uuid; type?: "human" | "agent"; status: string }>,
): boolean {
  if (!assigneeId) return false;
  // 1) 查 identities 注册表
  const found = identities.find((i) => i.id === assigneeId);
  if (found) {
    return found.type === "agent" && found.status === "active";
  }
  // 2) PoC mock: id 形如 "agent-*" 视为有效 agent
  // 真实接入 L0 agent registry 后, 这里改为 registry.has(assigneeId)
  return assigneeId.startsWith("agent-");
}

/**
 * 根据 task kind 选 SA-XX archetype (per ADR-0046 §6.1 + ADR-0049 v0.1)
 *
 * 映射:
 *   bug       → SA-04 (bug-fix)
 *   story     → SA-02 (story-implement)
 *   epic      → SA-03 (epic-decompose)
 *   task (default) → SA-01 (task-generic)
 */
function pickSaTypeForKind(kind: string | undefined): string {
  switch (kind) {
    case "bug":   return "SA-04";
    case "story": return "SA-02";
    case "epic":  return "SA-03";
    case "task":
    default:      return "SA-01";
  }
}

/**
 * 调用 LangGraph TMO M-N8 create_node (per ADR-0049)
 *
 * 走 console_server.py 8080 路径 (per 守门 #9 v3 subprocess + 守门 #19 v19 Python 化)
 * 真实端点: POST http://localhost:8080/api/tmo/create (per ADR-0046 §2.6 8 API 端点)
 *
 * PoC: 走 fetch + console_server.py 8080, 失败抛错由 caller fallback
 *
 * Returns: CreateTaskResponse-like dict
 */
async function dispatchTmoCreate(payload: {
  title: string;
  kind?: string;
  priority?: string;
  sprint_id?: string;
  project_id?: string;
  tenant_id: string;
  workspace_ids: string[];
  assignee_id: string;
  assignee_type: "agent";
  sa_type: string;
  actor_session_id?: string;
}): Promise<{ ok: true; result: {
  task_id: string;
  worktree_id: string;
  agent_session_id: string;
  task_status: string;
  worktree_status: string;
  checkpoint_id: string;
  created_at_ms: number;
  in_progress_at_ms: number;
  actor_session_id?: string;
} } | { ok: false; error: string }> {
  const endpoint =
    (typeof process !== "undefined" && process.env?.NEXT_PUBLIC_TMO_ENDPOINT) ||
    "http://localhost:8080/api/tmo/create";

  try {
    const resp = await fetch(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ operation: "create", ...payload }),
      // 5s timeout (per 拍板: 5s 内任务卡 in_progress)
      signal: AbortSignal.timeout(5_000),
    });
    if (!resp.ok) {
      return { ok: false, error: `TMO HTTP ${resp.status}: ${await resp.text().catch(() => "")}` };
    }
    const data = await resp.json();
    if (!data?.result) {
      return { ok: false, error: "TMO response missing 'result' field" };
    }
    return { ok: true, result: data.result };
  } catch (err) {
    return {
      ok: false,
      error: `TMO dispatch failed: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

// =====================================================================
// 创建带 persist 包装的 store
// =====================================================================
export const useStore = create<StoreState>()(
  persist(
    (set, get) => initialState(set, get),
    {
      name: "star-store:v1",
      storage: createTenantScopedStorage(),
      // Persist up to 500 canvasElements so user-created nodes & flow_config survive page reload (FR-BENCH-001/003)
      partialize: (state) => ({
        ...state,
        canvasElements: (state.canvasElements ?? []).slice(-500),
      }),
      // 清除历史 mock task 卡片与演示目录（Physis/StarGate 演示项目）及其本地 UI 引用。
      version: 3,
      migrate: (persistedState, version) => {
        if (persistedState == null || typeof persistedState !== "object") {
          return persistedState as StoreState;
        }

        const LEGACY_DEMO_PROJECT_IDS = new Set([
          "00000000-0000-4000-8000-0000000000d1",
          "00000000-0000-4000-8000-0000000000d2",
        ]);
        const LEGACY_DEMO_PROJECT_KEYS = new Set(["PHYSIS-DEMO", "STARGATE-DEMO"]);
        const LEGACY_DEMO_PROJECT_NAMES = new Set(["Physis 演示项目", "StarGate 演示项目"]);
        const LEGACY_DEMO_LANE_IDS = new Set([
          "00000000-0000-4000-8000-0000000000e1",
          "00000000-0000-4000-8000-0000000000e2",
          "00000000-0000-4000-8000-0000000000e3",
        ]);
        const LEGACY_DEMO_WORKTREE_IDS = new Set([
          "00000000-0000-4000-8000-0000000000f1",
          "00000000-0000-4000-8000-0000000000f2",
          "00000000-0000-4000-8000-0000000000f3",
        ]);

        const stripDemo = (base: Partial<StoreState>): Partial<StoreState> => {
          const isDemoProject = (p: Project) =>
            LEGACY_DEMO_PROJECT_IDS.has(p.id) ||
            LEGACY_DEMO_PROJECT_KEYS.has(p.key) ||
            LEGACY_DEMO_PROJECT_NAMES.has(p.name);
          const removedProjectIds = new Set(
            (base.projects ?? []).filter(isDemoProject).map((p) => p.id),
          );
          return {
            ...base,
            projects: (base.projects ?? []).filter((p) => !isDemoProject(p)),
            lanes: (base.lanes ?? []).filter(
              (l) => !LEGACY_DEMO_LANE_IDS.has(l.id) && !removedProjectIds.has(l.project_id),
            ),
            worktrees: (base.worktrees ?? []).filter(
              (w) =>
                !LEGACY_DEMO_WORKTREE_IDS.has(w.id) &&
                !LEGACY_DEMO_LANE_IDS.has(w.lane_id ?? "") &&
                !removedProjectIds.has(w.project_id),
            ),
          };
        };

        if (version >= 2) {
          return stripDemo(persistedState as Partial<StoreState>) as StoreState;
        }

        const stored = stripDemo(persistedState as Partial<StoreState>);
        const legacyTaskIds = new Set(
          Array.from({ length: 30 }, (_, index) => `wi-${String(index + 1).padStart(3, "0")}`),
        );
        const legacySprintIds = new Set(["spr-001", "spr-002", "spr-003", "spr-004"]);
        const legacyMilestoneIds = new Set(["ms-001", "ms-002", "ms-003", "ms-004"]);
        const legacyCanvasTaskNodeIds = new Set(["el-wi-001", "el-wi-002"]);
        const storedBurndown = stored.burndownSeries ?? [];
        const legacyBurndown =
          storedBurndown.length === 14 &&
          storedBurndown.every((point, index) => {
            const remaining = Math.max(0, Math.round(55 - index * 4 - (index > 5 ? 2 : 0) - (index > 9 ? 1 : 0)));
            return point.remaining_points === remaining && point.ideal_points === 55 - index * 4;
          });
        const withoutTask = <T extends { work_item_id?: string }>(items: T[] | undefined) =>
          (items ?? []).filter((item) => !item.work_item_id || !legacyTaskIds.has(item.work_item_id));

        return {
          ...stored,
          workItems: (stored.workItems ?? []).filter((item) => !legacyTaskIds.has(item.id)),
          comments: (stored.comments ?? []).filter(
            (comment) => comment.target_kind !== "work_item" || !legacyTaskIds.has(comment.target_id),
          ),
          changeSets: withoutTask(stored.changeSets),
          validationCases: withoutTask(stored.validationCases),
          searchHits: (stored.searchHits ?? []).filter(
            (hit) => hit.kind !== "work_item" || !legacyTaskIds.has(hit.id),
          ),
          canvases: (stored.canvases ?? []).map((canvas) => ({
            ...canvas,
            frames: canvas.frames.map((frame) => ({
              ...frame,
              element_ids: frame.element_ids.filter((id) => !legacyCanvasTaskNodeIds.has(id)),
            })),
          })),
          canvasConnectors: (stored.canvasConnectors ?? []).filter(
            (connector) =>
              !legacyCanvasTaskNodeIds.has(connector.from_element_id) &&
              !legacyCanvasTaskNodeIds.has(connector.to_element_id),
          ),
          milestones: (stored.milestones ?? []).map((milestone) => ({
            ...milestone,
            work_item_ids: milestone.work_item_ids.filter((id) => !legacyTaskIds.has(id)),
            progress: legacyMilestoneIds.has(milestone.id) ? 0 : milestone.progress,
          })),
          sprints: (stored.sprints ?? []).map((sprint) =>
            legacySprintIds.has(sprint.id)
              ? { ...sprint, committed_points: 0, completed_points: 0 }
              : sprint,
          ),
          burndownSeries: legacyBurndown ? [] : storedBurndown,
          board: stored.board
            ? {
                ...stored.board,
                columns: stored.board.columns.map((column) => ({
                  ...column,
                  work_item_ids: column.work_item_ids.filter((id) => !legacyTaskIds.has(id)),
                })),
              }
            : stored.board,
          relations: (stored.relations ?? []).filter(
            (relation) =>
              (relation.from_kind !== "work_item" || !legacyTaskIds.has(relation.from_id)) &&
              (relation.to_kind !== "work_item" || !legacyTaskIds.has(relation.to_id)),
          ),
          auditEvents: (stored.auditEvents ?? []).filter(
            (event) => event.target_kind !== "work_item" || !legacyTaskIds.has(event.target_id ?? ""),
          ),
        } as StoreState;
      },
      // hydrate 完成后跑一次 board reconcile (per 2026-08-31 11:24 JST 拍板):
      //   老 localStorage 数据 / seed 跟 workItems.status 错位 / 11:24 前删除列的脏数据
      //   都能在启动时一次性修复, 避免每个 action 各自去 catch 漂移
      onRehydrateStorage: () => (state) => {
        if (!state) return;
        const reconciledCols = reconcileBoard(state.workItems, state.board.columns);
        // 仅在确实漂移时才 set, 避免无谓的 persist write
        const drifted = reconciledCols.some((c, i) => {
          const orig = state.board.columns[i];
          if (!orig) return true;
          if (c.status !== orig.status) return true;
          if (c.work_item_ids.length !== orig.work_item_ids.length) return true;
          for (let k = 0; k < c.work_item_ids.length; k++) {
            if (c.work_item_ids[k] !== orig.work_item_ids[k]) return true;
          }
          return false;
        });
        if (drifted) {
          useStore.setState({ board: { ...state.board, columns: reconciledCols } });
        }
        // Refactor Sweep: 老 localStorage 数据可能没有 refactorRounds / refactorBoardConfigs,
        // 补默认 (lazy init, 仅当字段缺失时填)
        const cur = useStore.getState();
        if (!Array.isArray(cur.refactorRounds)) {
          useStore.setState({ refactorRounds: [] });
        }
        if (cur.refactorBoardConfigs == null || typeof cur.refactorBoardConfigs !== "object") {
          useStore.setState({ refactorBoardConfigs: {} });
        }
        // 清理老版本 localStorage 残留的 Physis / StarGate 演示项目及关联 Lane/Worktree
        const LEGACY_DEMO_PROJECT_IDS = new Set([
          "00000000-0000-4000-8000-0000000000d1",
          "00000000-0000-4000-8000-0000000000d2",
        ]);
        const LEGACY_DEMO_PROJECT_KEYS = new Set(["PHYSIS-DEMO", "STARGATE-DEMO"]);
        const LEGACY_DEMO_PROJECT_NAMES = new Set(["Physis 演示项目", "StarGate 演示项目"]);
        const LEGACY_DEMO_LANE_IDS = new Set([
          "00000000-0000-4000-8000-0000000000e1",
          "00000000-0000-4000-8000-0000000000e2",
          "00000000-0000-4000-8000-0000000000e3",
        ]);
        const LEGACY_DEMO_WORKTREE_IDS = new Set([
          "00000000-0000-4000-8000-0000000000f1",
          "00000000-0000-4000-8000-0000000000f2",
          "00000000-0000-4000-8000-0000000000f3",
        ]);
        const isDemoProject = (p: Project) =>
          LEGACY_DEMO_PROJECT_IDS.has(p.id) ||
          LEGACY_DEMO_PROJECT_KEYS.has(p.key) ||
          LEGACY_DEMO_PROJECT_NAMES.has(p.name);
        const removedProjectIds = new Set(cur.projects.filter(isDemoProject).map((p) => p.id));
        const hasLegacyDemo =
          removedProjectIds.size > 0 ||
          cur.lanes.some((l) => LEGACY_DEMO_LANE_IDS.has(l.id)) ||
          cur.worktrees.some((w) => LEGACY_DEMO_WORKTREE_IDS.has(w.id));
        if (hasLegacyDemo) {
          useStore.setState({
            projects: cur.projects.filter((p) => !isDemoProject(p)),
            lanes: cur.lanes.filter(
              (l) => !LEGACY_DEMO_LANE_IDS.has(l.id) && !removedProjectIds.has(l.project_id),
            ),
            worktrees: cur.worktrees.filter(
              (w) =>
                !LEGACY_DEMO_WORKTREE_IDS.has(w.id) &&
                !LEGACY_DEMO_LANE_IDS.has(w.lane_id ?? "") &&
                !removedProjectIds.has(w.project_id),
            ),
          });
        }
      },
    }
  )
);

// 显式暴露 persist 工具 (供 Provider / 测试用)
export const persistApi = typeof window !== "undefined" ? useStore.persist : null;

registerTenantScopedStore({
  resetToInitial: () => {
    useStore.setState(initialState(useStore.setState, useStore.getState));
  },
  rehydrate: () => useStore.persist.rehydrate(),
});
