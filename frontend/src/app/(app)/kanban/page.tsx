/*
@cypher schema=1 source_sha256=fb3e47bbcd858fc8d23cd4bab1393c44a5d30ea1e1249858b509b0df4de16f00
MERGE (self:File {path:"frontend/src/app/(app)/kanban/page.tsx"})
MERGE (page:Symbol {id:"frontend/src/app/(app)/kanban/page.tsx::KanbanPage",kind:"component"})
MERGE (ideFileWorkspace:File {path:"frontend/src/components/ide/IdeFileWorkspace.tsx"})
MERGE (ideFileWorkspaceComponent:Symbol {id:"frontend/src/components/ide/IdeFileWorkspace.tsx::IdeFileWorkspace",kind:"component"})
MERGE (nema_store:File {path:"frontend/src/lib/nema/nemaStore.ts"})
MERGE (open_nema:Symbol {id:"frontend/src/lib/nema/nemaStore.ts::openNemaAsStarTask",kind:"function"})
MERGE (groupProjection:File {path:"frontend/src/lib/group/groupProjection.tsx"})
MERGE (groupApiHook:Symbol {id:"frontend/src/lib/group/groupProjection.tsx::useWorktreeGroupApi",kind:"function"})
MERGE (sessionStateHook:Symbol {id:"frontend/src/lib/group/groupProjection.tsx::useWorktreeGroupSessionState",kind:"function"})
MERGE (kanbanFilters:File {path:"frontend/src/components/board/KanbanFilters.tsx"})
MERGE (applyBoardFilters:Symbol {id:"frontend/src/components/board/KanbanFilters.tsx::applyBoardFilters",kind:"function"})
MERGE (self)-[:DEFINES]->(page)
MERGE (self)-[:IMPORTS]->(nema_store)
MERGE (self)-[:IMPORTS]->(groupProjection)
MERGE (self)-[:IMPORTS]->(kanbanFilters)
MERGE (self)-[:IMPORTS]->(ideFileWorkspace)
MERGE (page)-[:CALLS]->(open_nema)
MERGE (page)-[:CALLS]->(groupApiHook)
MERGE (page)-[:CALLS]->(sessionStateHook)
MERGE (page)-[:CALLS]->(applyBoardFilters)
MERGE (page)-[:CALLS]->(ideFileWorkspaceComponent)
MERGE (unified:File {path:"frontend/src/app/(app)/kanban/unifiedWorkItems.ts"})
MERGE (self)-[:IMPORTS]->(unified)
MERGE (listUnified:Symbol {id:"frontend/src/app/(app)/kanban/unifiedWorkItems.ts::listUnifiedWorkItems",kind:"function"})
MERGE (createUnified:Symbol {id:"frontend/src/app/(app)/kanban/unifiedWorkItems.ts::createUnifiedWorkItem",kind:"function"})
MERGE (moveUnified:Symbol {id:"frontend/src/app/(app)/kanban/unifiedWorkItems.ts::moveUnifiedWorkItem",kind:"function"})
MERGE (page)-[:CALLS]->(listUnified)
MERGE (page)-[:CALLS]->(createUnified)
MERGE (page)-[:CALLS]->(moveUnified)
MERGE (serverTransition:Symbol {id:"frontend/src/app/(app)/kanban/page.tsx::handleServerTransition",kind:"function"})
MERGE (serverTransition)-[:CALLS]->(moveUnified)
MERGE (page)-[:CALLS]->(serverTransition)
@endcypher
*/
// =====================================================================
// /kanban — 1b · 任务 · IPA 看板
// 布局 per 2026-11-14 参考 mockup (TasksIpa.dc.html):
//   面包屑 + 6 视图 tabs + 生命周期条 + 右侧 rail
// 内容 = 原有真实功能 (per 用户发令: 功能其实都是原来那些, 不摆静态 mock):
//   Sprint → SprintBoardView (真实 sprints/transition)
//   任务看板 → KanbanBoard (真实拖拽 + transitionWorkItem)
//   IPA 流程图 → IpaSkillWorkflowBoard (真实 IPA 技能工作流)
//   按文件开卡 → nema 文件即任务 (真实 nemaStore + openNemaAsStarTask)
//   时间线 → GanttView (甘特图, per 2026-11-22 从分析界面迁回看板)
//   日历 → CalendarView (点日期创建任务, 创建后看板可见)
//   燃尽图 → Chart01Burndown (per 2026-11-22 从分析界面迁回看板)
// per 2026-11-22 用户发令: 任务看板 = 唯一任务管理中心, 第一个标签页;
//   sprint 启动 / IPA 开卡 / 按文件开卡 / 时间线 / 日历创建的任务全部在本页可见。
// =====================================================================
"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "react-hot-toast";
import {
  ChevronDown,
  GitBranch,
  FileText,
  MessageSquare,
  Users,
  GitCommitHorizontal,
  CalendarDays,
  ArrowRight,
  FileCode2,
  PenTool,
  Plus,
  Bot,
} from "lucide-react";
import { clsx } from "clsx";
import { useStore } from "@/lib/store";
import { getSession } from "@/lib/auth";
import {
  acquireResourceLease,
  commitResourceVersion,
  releaseResourceLease,
} from "@/lib/security/leaseClient";
import { useNavStore } from "@/lib/nav/navStore";
import { ProjectSwitcher } from "@/components/nav/ProjectSwitcher";
import {
  triggerAgentOnStageMove,
  useStageTriggerStore,
} from "@/lib/agent/stageTriggerEngine";
import { resolveWorkItemVersionContext } from "@/lib/agent/versionProjectBridge";
import { starEventBus } from "@/lib/events/starEventBus";
import { ensureStarDomainSubscribers } from "@/lib/events/registerDefaultSubscribers";
import { executeConcurrentTaskCardsWithVmio } from "@/lib/agent/vmioTaskCardRunner";
import { useComputerUseStore } from "@/lib/agent/computerUse";
import { useLocalRuntimeAgentStore } from "@/lib/runtime/localRuntimeAgentStore";
import { KanbanBoard } from "@/components/board/KanbanBoard";
import { KanbanBulkToolbar } from "@/components/board/KanbanBulkToolbar";
import { KanbanSwimlaneView } from "@/components/board/KanbanSwimlaneView";
import { filterWorkItemsByStarQl } from "@/lib/search/starQl";
import { SprintBoardView } from "@/components/sprint/SprintBoardView";
import {
  KanbanFilters,
  applyBoardFilters,
  type KanbanFiltersValue,
} from "@/components/board/KanbanFilters";
import {
  WorkItemDetailDrawer,
  type WorkItemDrawerMode,
} from "@/components/board/WorkItemDetailDrawer";
import { IdeFileWorkspace } from "@/components/ide/IdeFileWorkspace";
import { SwarmOfficeCoEditPanel } from "@/components/office/SwarmOfficeCoEditPanel";
import { useOfficeStore } from "@/lib/office/officeEngine";
import { CalendarView } from "@/components/calendar/CalendarView";
import { localDateKey } from "@/components/calendar/events";
import { GanttView } from "@/components/gantt/GanttView";
import { ChartFrame } from "@/components/charts/shared/ChartFrame";
import { Chart01Burndown } from "@/components/charts/Chart01Burndown";
import { buildAnalyticsData } from "../analytics/chartData";
import { useTranslation } from "@/lib/i18n";
import { IpaSkillWorkflowBoard } from "@/components/ipa-skills/IpaSkillWorkflowBoard";
import { VIEW_TABS, parseViewTab, type ViewTab } from "./kanbanViews";
import { useNemaStore } from "@/lib/nema/nemaStore";
import { GuardedLink as Link } from "@/components/navigation/GuardedLink";
import {
  useWorktreeGroupApi,
  useWorktreeGroupSessionState,
} from "@/lib/group/groupProjection";
import { useRunDirectory } from "@/lib/run/runDirectorySession";
import type { Board, WorkItem } from "@/types/ids";
import {
  createUnifiedWorkItem,
  createUnifiedWorkItemFromDrawer,
  listUnifiedWorkItems,
  moveUnifiedWorkItem,
  toStorePriority,
  toUnifiedError,
  UNIFIED_COLUMN_LABELS,
  UNIFIED_COLUMN_STATUS,
  UNIFIED_KANBAN_COLUMNS,
  type UnifiedKanbanColumn,
  type UnifiedWorkItem,
} from "./unifiedWorkItems";
import { KANBAN_COLUMNS } from "@/mocks/data";

// per 2026-11-22 用户发令: 任务看板是第一个标签页; 甘特图(时间线)/燃尽图从分析界面迁入,
// 所有任务管理内容集中在看板。
// mockup 生命周期条 6 阶段 ← 真实 KANBAN_COLUMNS (todo/in_progress/review/blocked/done/wontfix)
const LIFECYCLE_LABEL: Record<string, string> = {
  todo: "Backlog",
  in_progress: "进行中",
  review: "评审",
  blocked: "阻塞",
  done: "完成",
  wontfix: "归档",
};

export default function KanbanPage() {
  const router = useRouter();
  // 新任务卡创建栏 (per 1b · 任务 · IPA 看板 mockup)
  const [draftTitle, setDraftTitle] = useState("");
  // per 1b mockup 默认值: IPA 默认第一个流程, 工作流默认标准研发, 估点默认 3 点
  const [draftIpaFlow, setDraftIpaFlow] = useState(
    "ipa-s05-002 ソースコード作成",
  );
  const [draftWorkflow, setDraftWorkflow] = useState("");
  const [draftFile, setDraftFile] = useState("");
  const [draftPoints, setDraftPoints] = useState("3");
  // per 2026-11-21 用户发令: 无法创建时屏幕顶端显示原因 + 完善建议链接
  const [createFailure, setCreateFailure] = useState<{
    reason: string;
    hint: string;
    link?: string;
  } | null>(null);
  const ipaFlows = useMemo(
    () => ["ipa-s05-002 ソースコード作成", "ipa-s06-ut-005 単体試験実施"],
    [],
  );
  // per 2026-11-21: 真实会话身份 (reporter/tenant), 不再伪造 usr-002 / 全零 tenant
  const { t, tx } = useTranslation();
  const session = getSession();
  const workflows = useStore((s) => s.workflows);
  const addWorkItem = useStore((s) => s.addWorkItem);

  // per 2026-11-22: 日历点击日期创建时预填 due_date (localDateKey)
  const [dueDateOverride, setDueDateOverride] = useState<string | null>(null);
  useEffect(() => {
    const handler = (e: CustomEvent<string>) => setDueDateOverride(e.detail);
    window.addEventListener("kanban:setDueDate", handler as EventListener);
    return () =>
      window.removeEventListener("kanban:setDueDate", handler as EventListener);
  }, []);

  // ---- 宿主数据通道信号 (per 2026-11-16 清 seed/mock 显示入口) ----
  // Group API 会话存在 = 宿主已接入; 网页预览模式为 null → 任务看板不渲染
  // 本地 seed 任务卡, 创建/移动等写操作禁用; 401 信号来自
  // useWorktreeGroupSessionState() (status === "invalidated")。
  const groupApi = useWorktreeGroupApi();
  const groupSession = useWorktreeGroupSessionState();
  const unauthorized = groupSession.status === "invalidated";
  const hostConnected = groupApi !== null;

  // ---- 服务端真源通道 (per P1: Backlog/Sprint/Kanban 共享同一任务 ID/状态规则/写入路径) ----
  // serverMode = 宿主会话 + 当前 Worktree 上下文 (navStore.selectedWorktreeId) 齐备;
  // 缺其一即退化为「本地模式」并明确标注, 不冒充服务端数据。
  const runDirectory = useRunDirectory();
  const selectedWorktreeId = useNavStore((s) => s.selectedWorktreeId);
  const selectedBranch = useNavStore((s) => s.selectedBranch);
  const [serverItems, setServerItems] = useState<UnifiedWorkItem[] | null>(
    null,
  );
  const [serverError, setServerError] = useState<string | null>(null);
  const [serverRefreshKey, setServerRefreshKey] = useState(0);
  const serverMode =
    hostConnected && runDirectory.client !== null && selectedWorktreeId !== "";
  const hasAuthenticatedSession = Boolean(getSession());
  const createDisabled = unauthorized || (!serverMode && !hasAuthenticatedSession);

  const newIdempotencyKey = () =>
    `kanban-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  // ---- Stable idempotency key per user action (P0: 统一幂等键) ----
  const [idempotencyKey, setIdempotencyKey] = useState<string>(newIdempotencyKey());
  const rotateIdempotencyKey = () => setIdempotencyKey(newIdempotencyKey());

  // 每次进入页面/上下文切换都重新 fetch 服务端真源 (不依赖 persist 旧数据, per P1 刷新一致)
  useEffect(() => {
    if (!serverMode || !groupApi) return;
    const controller = new AbortController();
    setServerError(null);
    listUnifiedWorkItems(groupApi, selectedWorktreeId, controller.signal)
      .then((items) => {
        setServerItems(items);
        syncStoreCache(items);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        const unified = toUnifiedError(error);
        setServerError(unified.message);
        setServerItems(null);
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverMode, groupApi, selectedWorktreeId, serverRefreshKey]);

  // store 只读缓存水合 (per P1 复用清单: WorkItemDetailDrawer 读 store.workItems, 不可改共享文件;
  // 此处用既有 addWorkItem/transitionWorkItem 幂等水合, 供详情抽屉展示服务端真源; 写操作一律不走 store)
  const syncStoreCache = (items: UnifiedWorkItem[]) => {
    for (const item of items) {
      const current = useStore
        .getState()
        .workItems.find((w) => w.id === item.id);
      if (!current) {
        addWorkItem(toStoreWorkItem(item));
      } else if (current.status !== item.column) {
        transitionWorkItem(item.id, item.column);
      }
    }
  };

  // 服务端真源 → store 形状 (仅缓存水合/看板渲染; 状态/版本仍以服务端为准)
  const toStoreWorkItem = (item: UnifiedWorkItem): WorkItem => {
    const tenantId = project?.tenant_id ?? session?.payload.tenant_id;
    const projectIdVal = projectId;
    const reporterId = item.reporterId ?? session?.payload.user_id;
    if (!tenantId || !projectIdVal || !reporterId) {
      throw new Error("缺少必要上下文: tenant_id/project_id/reporter_id");
    }
    return {
      id: item.id,
      tenant_id: tenantId,
      project_id: projectIdVal,
      key: item.id,
      title: item.title,
      description: item.description,
      kind: item.kind as WorkItem["kind"],
      status: item.column,
      priority: toStorePriority(item.priority),
      reporter_id: reporterId,
      labels: item.labels,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      worktree_id: item.worktreeId,
      // per 2026-11-21: 服务端 branch 真源透传 — id (UUID) 与 name (git 枚举名) 分开存
      branch_id: item.branchId,
      branch_name: item.branchName,
      lifecycle_version: item.lifecycleVersion,
    };
  };

  const handleCreateTaskCard = async () => {
    const title = draftTitle.trim();
    if (!title) {
      setCreateFailure({
        reason: "标题为空",
        hint: "请先填写任务卡标题再开卡。",
      });
      return;
    }
    // 未接入/未授权: 禁止写本地 seed (per 2026-11-16, 本地 seed 不冒充正式任务)
    if (createDisabled) {
      setCreateFailure({
        reason: unauthorized
          ? "当前会话未授权 (401)"
          : !hostConnected
            ? "宿主会话未接入"
            : runDirectory.client === null
              ? "目录会话不可用"
              : "未选择 Worktree 上下文",
        hint: unauthorized
          ? "会话已失效 — 重新登录后再创建任务卡。"
          : !hostConnected
            ? "需要宿主接入授权会话后才能创建服务端任务卡。"
            : "先在目录中选中 Worktree，再创建任务卡；本地草稿不会冒充正式任务。",
        link: "/settings",
      });
      return;
    }
    setCreateFailure(null);
    if (serverMode && runDirectory.client) {
      // 服务端真源写入: 创建挂当前 worktree (branch) — 与 Backlog/Sprint 入口同一写入路径
      try {
        const runContext =
          runDirectory.focus ??
          (await runDirectory.client.getWorktreeRunContext(selectedWorktreeId));
        await createUnifiedWorkItem(
          runDirectory.client,
          runContext,
          selectedWorktreeId,
          {
            title,
            description:
              draftFile && draftFile !== "无" ? `关联文件: ${draftFile}` : "",
            priority: "medium",
            idempotencyKey: idempotencyKey || newIdempotencyKey(),
          },
        );
        setDraftTitle("");
        setDraftIpaFlow("ipa-s05-002 ソースコード作成");
        setDraftWorkflow("");
        setDraftFile("");
        setDraftPoints("3");
        setServerRefreshKey((k) => k + 1);
        toast.success("任务卡已创建 (服务端真源)");
      } catch (error) {
        const unified = toUnifiedError(error);
        if (unified.isForbidden()) {
          setCreateFailure({
            reason: "越权写入被拒绝 — 当前会话没有创建任务卡的授权",
            hint: "检查当前 Project/Lane 的成员权限, 或切换到有写权限的会话。",
            link: "/settings",
          });
          toast.error("越权写入被拒绝 — 当前会话没有创建任务卡的授权");
        } else {
          setCreateFailure({
            reason: `创建失败: ${unified.message}`,
            hint: "检查服务端连接与 Worktree 上下文后重试; 持续失败请查看服务端日志。",
            link: "/worktree",
          });
          toast.error(`创建失败: ${unified.message}`);
        }
      }
      return;
    }
    const targetProjId = projectId || projects[0]?.id;
    if (!targetProjId) {
      setCreateFailure({
        reason: "未找到可用项目",
        hint: "请先在「项目」页创建一个项目后再开卡。",
        link: "/projects",
      });
      return;
    }
    const targetProj = projects.find((p) => p.id === targetProjId);
    const createdId = useStore.getState().addWorkItem({
      tenant_id: targetProj?.tenant_id ?? getSession()?.payload.tenant_id ?? "default",
      project_id: targetProjId,
      title,
      description: draftFile && draftFile !== "无" ? `关联文件: ${draftFile}` : "",
      kind: "task",
      status: "todo",
      priority: "p2",
      reporter_id: identities[0]?.id ?? "usr-001",
      worktree_id: selectedWorktreeId || undefined,
      branch_name: selectedBranch || undefined,
      ipa_skill_ids: draftIpaFlow ? [draftIpaFlow] : undefined,
      labels: draftIpaFlow ? ["ipa"] : [],
      localOnly: true,
    });
    const createdItem = createdId
      ? useStore.getState().workItems.find((w) => w.id === createdId)
      : undefined;
    if (createdItem) {
      ensureStarDomainSubscribers();
      starEventBus.emit("workItem.created", {
        workItem: createdItem,
        projectId: targetProjId,
      });
    }
    setDraftTitle("");
    setDraftIpaFlow("ipa-s05-002 ソースコード作成");
    setDraftWorkflow("");
    setDraftFile("");
    setDraftPoints("3");
    if (createdId) {
      toast.success("任务卡已创建并同步至无限画布");
    }
  };

  // 服务端移动 (kanban/sprint 同一 moveUnifiedWorkItem 写入路径; 乐观更新 + 失败回滚 + 冲突反馈)
  const handleServerTransition = async (
    workItemId: string,
    toStatus: WorkItem["status"],
  ): Promise<boolean> => {
    if (!groupApi || !serverMode || !serverItems) return false;
    if (!(UNIFIED_KANBAN_COLUMNS as readonly string[]).includes(toStatus)) {
      toast.error(
        "该列没有服务端状态语义 — 评审请走评审流程 (review 状态由服务端 review 流程驱动)",
      );
      return false;
    }
    const target = toStatus as UnifiedKanbanColumn;
    const item = serverItems.find((w) => w.id === workItemId);
    if (!item) return false;
    // 乐观更新
    setServerItems((cur) =>
      cur
        ? cur.map((w) =>
            w.id === workItemId
              ? {
                  ...w,
                  column: target,
                  lifecycleStatus: UNIFIED_COLUMN_STATUS[target],
                }
              : w,
          )
        : null,
    );
    try {
      const updated = await moveUnifiedWorkItem(
        groupApi,
        selectedWorktreeId,
        item,
        target,
        newIdempotencyKey(),
      );
      setServerItems((cur) =>
        cur ? cur.map((w) => (w.id === updated.id ? updated : w)) : null,
      );
      transitionWorkItem(updated.id, updated.column);
      return true;
    } catch (error) {
      const unified = toUnifiedError(error);
      if (unified.isConflict()) {
        toast.error("版本冲突, 已刷新最新状态");
      } else if (unified.isForbidden()) {
        toast.error("越权写入被拒绝 — 当前会话没有移动任务卡的授权");
      } else {
        toast.error(`移动失败: ${unified.message}`);
      }
      // 失败回滚: 重新拉取服务端真源 (乐观更新作废)
      setServerRefreshKey((k) => k + 1);
      return false;
    }
  };

  const autoTriggerEnabled = useStageTriggerStore((s) => s.autoTriggerEnabled);
  const setAutoTriggerEnabled = useStageTriggerStore((s) => s.setAutoTriggerEnabled);
  const stageTriggerRules = useStageTriggerStore((s) => s.rules);
  const toggleStageTriggerRule = useStageTriggerStore((s) => s.toggleRule);
  const recentStageTriggers = useStageTriggerStore((s) => s.recentTriggers);
  const [triggerMenuOpen, setTriggerMenuOpen] = useState(false);

  const handleStageTransition = async (id: string, toStatus: WorkItem["status"]) => {
    const sourceItems = serverMode ? (serverBoardItems ?? []) : workItems;
    const item = sourceItems.find((w) => w.id === id);
    const fromStatus = item?.status;

    const label = `任务卡 ${item?.key ?? id}`;
    const lease = await acquireResourceLease({
      resourceType: "work_item",
      resourceId: id,
      ttlMs: 15_000,
      source: "kanban",
      label,
    });
    if (!lease.ok) return;

    try {
      const commit = await commitResourceVersion({
        resourceType: "work_item",
        resourceId: id,
        expectedVersion: lease.version,
        source: "kanban",
        label,
      });
      if (!commit.ok) return;

      if (serverMode) {
        const ok = await handleServerTransition(id, toStatus);
        if (!ok) return;
      } else {
        transitionWorkItem(id, toStatus);
      }
    } finally {
      if (lease.acquired) {
        releaseResourceLease({ resourceType: "work_item", resourceId: id });
      }
    }

    if (item && fromStatus && fromStatus !== toStatus) {
      ensureStarDomainSubscribers();
      const versionCtx = resolveWorkItemVersionContext(item, {
        worktreeId: selectedWorktreeId,
        branchName: selectedBranch,
      });
      starEventBus.emit("workItem.moved", {
        workItem: item,
        fromStatus,
        toStatus,
        projectId: versionCtx.projectId,
        branchName: versionCtx.branchName,
        worktreeId: versionCtx.worktreeId,
      });
      const result = await triggerAgentOnStageMove({
        workItem: { ...item, status: toStatus },
        fromStatus,
        toStatus,
        worktreeId: versionCtx.worktreeId,
        branchName: versionCtx.branchName,
      });
      if (result.triggered && result.executor) {
        toast.success(
          `已自动触发 ${result.executor.name} 处理「${item.key || item.title}」`,
        );
      }
    }
  };

  // 列内创建 Drawer + 列操作 (per 2026-11-15 用户发令: 每列创建按钮/移动列/增减列 — 沿用原有 kanban 功能)
  const [drawerMode, setDrawerMode] = useState<WorkItemDrawerMode | null>(null);
  const addBoardColumn = useStore((s) => s.addBoardColumn);
  const removeBoardColumn = useStore((s) => s.removeBoardColumn);
  const renameBoardColumn = useStore((s) => s.renameBoardColumn);
  const reorderBoardColumns = useStore((s) => s.reorderBoardColumns);

  // per 2026-11-17 去重: Sprint 视图收敛到 /sprint (同一 SprintBoardView 不渲染两处),
  // 本页默认视图改为"任务看板"; Sprint tab 变为直达入口卡 (沿用"时间线→/analytics"入口卡模式)。
  const [activeView, setActiveView] = useState<ViewTab>("kanban");

  // 任务看板筛选 (per 2026-11-17 功能补齐: 复用 KanbanFilters 孤儿组件, kind/assignee/priority)
  const [boardFilter, setBoardFilter] = useState<KanbanFiltersValue>({
    kind: "all",
    assignee_id: "all",
    priority: "all",
  });
  const [starQlQuery, setStarQlQuery] = useState("");

  // 深链 ?view= + ?work_item= (client-only 解析; 不用 useSearchParams — dev 下与页面级
  // Suspense 组合会产生双份 DOM 渲染)
  // ?work_item=<id> = Lane 任务卡「打开详情」深链: 服务端真源水合 store 后开 Drawer;
  // 未水合 (本地模式/拉取失败/无此卡) 时不开空 Drawer, 诚实留痕。
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const v = params.get("view");
    const parsedView = parseViewTab(v);
    if (parsedView) setActiveView(parsedView);
    // per 2026-11-21: 目录树 branch 点选深链 ?lane_id=&worktree_id=&branch=
    // → 恢复四级树选择 (navStore 统一授权上下文), 横向导航随之过滤
    const laneParam = params.get("lane_id");
    const wtParam = params.get("worktree_id");
    const branchParam = params.get("branch");
    if (branchParam || wtParam || laneParam) {
      useNavStore
        .getState()
        .setLaneContext(laneParam ?? "", wtParam ?? "", branchParam ?? "");
    }
    const wi = params.get("work_item");
    if (wi && useStore.getState().workItems.some((w) => w.id === wi)) {
      setDrawerMode({ kind: "view", workItemId: wi });
    }
  }, [serverItems]);

  // ---- 真实数据源 (store) ----
  const workItems = useStore((s) => s.workItems);
  const sprints = useStore((s) => s.sprints);
  const milestones = useStore((s) => s.milestones);
  const identities = useStore((s) => s.identities);
  const board = useStore((s) => s.board);
  const transitionWorkItem = useStore((s) => s.transitionWorkItem);
  const updateWorkItemField = useStore((s) => s.updateWorkItemField);
  const projects = useStore((s) => s.projects);
  const selectedProjectId = useNavStore((s) => s.selectedProjectId);
  const projectId = selectedProjectId || projects[0]?.id || "";
  const project = projects.find((p) => p.id === projectId) ?? projects[0];

  // ---- 四级工作区树上下文 (per 2026-11-21 用户发令: Project → Lane → Worktree → Branch,
  //      选定后所有横向导航按该树形路径过滤) ----
  const selectedLaneId = useNavStore((s) => s.selectedLaneId);
  const setLaneContext = useNavStore((s) => s.setLaneContext);
  const lanes = useStore((s) => s.lanes);
  const worktrees = useStore((s) => s.worktrees);
  const projectLanes = useMemo(
    () => (projectId ? lanes.filter((l) => l.project_id === projectId) : lanes),
    [lanes, projectId],
  );
  const projectWorktrees = useMemo(
    () =>
      worktrees.filter((w) => {
        if (projectId && w.project_id !== projectId) return false;
        if (selectedLaneId && w.lane_id && w.lane_id !== selectedLaneId) return false;
        return true;
      }),
    [worktrees, projectId, selectedLaneId],
  );
  const [openBreadcrumbMenu, setOpenBreadcrumbMenu] = useState<"lane" | "worktree" | null>(null);
  const selectedLane = lanes.find((l) => l.id === selectedLaneId) ?? null;
  const selectedWorktree =
    worktrees.find((w) => w.id === selectedWorktreeId) ?? null;
  // Lane 过滤: 该 Lane 名下 worktree 的任务 (+ 未绑定 worktree 的任务保持可见)
  const laneWorktreeIds = useMemo(
    () =>
      new Set(
        worktrees.filter((w) => w.lane_id === selectedLaneId).map((w) => w.id),
      ),
    [worktrees, selectedLaneId],
  );

  // ---- 任务看板数据 (per 2026-11-17 去重合并): 从 /projects?tab=kanban 合并进来的
  //      project 范围语义 — 选中项目时按 project_id 过滤, 未选中时保持全局旧行为。
  //      per 2026-11-21: 叠加 Lane / Worktree / Branch 三级过滤 (branch 隔离:
  //      未绑定 branch 的任务全局可见, 绑定其他 branch 的任务在本 branch 不可见)。
  const boardWorkItems = useMemo(() => {
    let items = selectedProjectId
      ? workItems.filter((w) => w.project_id === selectedProjectId)
      : workItems;
    if (selectedLaneId) {
      items = items.filter(
        (w) => !w.worktree_id || laneWorktreeIds.has(w.worktree_id),
      );
    }
    if (selectedWorktreeId) {
      items = items.filter(
        (w) => !w.worktree_id || w.worktree_id === selectedWorktreeId,
      );
    }
    if (selectedBranch) {
      // selectedBranch 是 git 分支名; 匹配 branch_name 或 branch_id (本地创建按名绑定)
      items = items.filter(
        (w) =>
          !w.branch_id ||
          w.branch_name === selectedBranch ||
          w.branch_id === selectedBranch,
      );
    }
    return items;
  }, [
    workItems,
    selectedProjectId,
    selectedLaneId,
    selectedWorktreeId,
    selectedBranch,
    laneWorktreeIds,
  ]);
  const filteredBoardWorkItems = useMemo(
    () =>
      filterWorkItemsByStarQl(
        applyBoardFilters(boardWorkItems, boardFilter),
        starQlQuery,
        projects,
      ),
    [boardWorkItems, boardFilter, starQlQuery, projects],
  );

  // ---- nema 文件即任务 (真实 store) ----
  const nemaTasks = useNemaStore((s) => s.nemaTasks);
  const openNemaAsStarTask = useNemaStore((s) => s.openNemaAsStarTask);

  // ---- 统一可见任务集合 (P0: 单一口径, 本地/服务端分离, 授权过滤) ----
  const visibleWorkItems: WorkItem[] = useMemo(() => {
    const serverItemsFiltered = serverMode
      ? (serverItems ?? [])
          .filter(
            (w) =>
              !w.branchId ||
              w.branchName === selectedBranch ||
              w.branchId === selectedBranch,
          )
          .filter(
            (w) => !selectedWorktreeId || w.worktreeId === selectedWorktreeId,
          )
          .map((w) => toStoreWorkItem(w))
      : [];
    // 本地任务: 仅本 branch/worktree/project, 且标记为 localOnly
    const localItemsFiltered = boardWorkItems.filter(
      (w) =>
        w.branch_name === selectedBranch &&
        (!selectedWorktreeId || w.worktree_id === selectedWorktreeId) &&
        (w as WorkItem & { localOnly?: boolean }).localOnly === true,
    );
    return [...serverItemsFiltered, ...localItemsFiltered];
  }, [
    serverMode,
    serverItems,
    boardWorkItems,
    selectedBranch,
    selectedWorktreeId,
  ]);

  // 图表统计使用统一可见任务集合 (P0: 列表、计数、图表、搜索和详情共同使用一份经过授权的可见任务集合)
  const charts = useMemo(
    () =>
      buildAnalyticsData(
        sprints,
        visibleWorkItems,
      ),
    [serverMode, sprints, visibleWorkItems],
  );

  // ---- 列定义 (per P1): 服务端无 board 列配置, 列闭集来自统一域常量
  //      UNIFIED_KANBAN_COLUMNS (镜像 group_api `unified_column_status`, 与
  //      groupProjection 读侧映射互逆); 不再依赖 mocks/data/kanban。 ---
  // 本地模式: 使用完整的 KANBAN_COLUMNS (含 review, 支持自定义工作流)
  // 服务端模式: 使用 UNIFIED_KANBAN_COLUMNS (服务端闭集, 无 review 列)
  const lifecycleCols = serverMode
    ? UNIFIED_KANBAN_COLUMNS.map((id) => ({
        id,
        label: UNIFIED_COLUMN_LABELS[id]["zh-CN"],
      }))
    : board?.columns && board.columns.length > 0
      ? board.columns.map((c) => ({
          id: c.status,
          label: LIFECYCLE_LABEL[c.status] ?? c.name ?? c.status,
        }))
      : KANBAN_COLUMNS.map((id) => ({ id, label: LIFECYCLE_LABEL[id] ?? id }));

  // 服务端模式的看板投影 (列 = 统一闭集; work_item_ids 从服务端真源派生, 非本地事实)
  const unifiedBoard = useMemo<Board | null>(() => {
    if (!serverMode) return null;
    const tenantId = project?.tenant_id ?? session?.payload.tenant_id;
    const projectIdVal = projectId;
    if (!tenantId || !projectIdVal) {
      throw new Error("缺少必要上下文: tenant_id/project_id");
    }
    return {
      id: "00000000-0000-0000-0000-000000000000",
      tenant_id: tenantId,
      project_id: projectIdVal,
      name: "统一服务端看板 (worktree 真源)",
      columns: UNIFIED_KANBAN_COLUMNS.map((status) => ({
        status,
        name: UNIFIED_COLUMN_LABELS[status]["zh-CN"],
        work_item_ids: (serverItems ?? [])
          .filter((w) => w.column === status)
          .map((w) => w.id),
      })),
    };
  }, [serverMode, serverItems, projectId, project?.tenant_id]);

  // 服务端模式看板卡片 (WorkItem 形状仅用于 KanbanBoard 渲染/筛选; 状态以服务端为准)
  const serverBoardItems = useMemo(
    () =>
      serverMode
        ? (serverItems ?? []).map((item) => toStoreWorkItem(item))
        : [],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [serverMode, serverItems, projectId, project?.tenant_id],
  );
  // per 2026-11-21: 服务端投影同样按 Branch 隔离 (服务端 branch_id 尚未下发时
  // 全部视为未绑定 → 保持可见, 诚实不隐藏真源)
  const branchScopedServerItems = useMemo(
    () =>
      selectedBranch
        ? serverBoardItems.filter(
            (w) =>
              !w.branch_id ||
              w.branch_name === selectedBranch ||
              w.branch_id === selectedBranch,
          )
        : serverBoardItems,
    [serverBoardItems, selectedBranch],
  );
  const filteredServerBoardItems = useMemo(
    () =>
      filterWorkItemsByStarQl(
        applyBoardFilters(branchScopedServerItems, boardFilter),
        starQlQuery,
        projects,
      ),
    [branchScopedServerItems, boardFilter, starQlQuery, projects],
  );

  return (
    <div className="flex h-full bg-bg">
      {/* ============ 主区 ============ */}
      <main className="flex-1 min-w-0 overflow-y-auto p-4 space-y-4">
        {/* per 2026-11-21 用户发令: 无法创建 → 屏幕顶端失败原因 + 完善建议链接 */}
        {createFailure && (
          <div
            data-testid="kanban-create-failure-banner"
            className="flex items-start gap-2 rounded-lg border border-err/50 bg-err/10 px-3 py-2.5 text-xs text-err"
            role="alert"
          >
            <span className="mt-0.5 size-1.5 shrink-0 rounded-full bg-err" />
            <div className="min-w-0 flex-1">
              <div className="font-semibold">
                无法创建任务卡: {createFailure.reason}
              </div>
              <div className="mt-0.5 text-err/90">
                {createFailure.hint}
                {createFailure.link && (
                  <a
                    href={createFailure.link}
                    className="ml-1.5 font-semibold underline underline-offset-2"
                    data-testid="kanban-create-failure-link"
                  >
                    完善建议 →
                  </a>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setCreateFailure(null)}
              className="shrink-0 text-err/70 hover:text-err"
              aria-label="关闭失败提示"
            >
              ✕
            </button>
          </div>
        )}
        {/* 面包屑: Project → LANE → Worktree → Branch (真实可交互下拉选择器) */}
        <nav
          data-testid="kanban-breadcrumb"
          className="flex items-center gap-1.5 text-xs text-ink-dim flex-wrap"
        >
          <ProjectSwitcher compact testId="kanban-project-switcher" />
          <span className="text-ink-mute">▸</span>
          <div className="relative">
            <button
              type="button"
              data-testid="kanban-lane-switcher-trigger"
              onClick={() =>
                setOpenBreadcrumbMenu((prev) => (prev === "lane" ? null : "lane"))
              }
              className="flex items-center gap-1 rounded-md border border-line/70 bg-bg-card px-2 py-1 hover:border-accent hover:text-ink transition-colors cursor-pointer"
            >
              {selectedLane ? `LANE · ${selectedLane.name}` : "LANE · 全部"}{" "}
              <ChevronDown size={12} />
            </button>
            {openBreadcrumbMenu === "lane" && (
              <div
                data-testid="kanban-lane-switcher-menu"
                className="absolute left-0 z-40 mt-1 w-52 rounded-lg border border-line bg-bg-card p-1 shadow-xl space-y-0.5"
              >
                <button
                  type="button"
                  onClick={() => {
                    setLaneContext("", "", "");
                    setOpenBreadcrumbMenu(null);
                  }}
                  className={clsx(
                    "w-full rounded px-2 py-1.5 text-left text-xs cursor-pointer",
                    !selectedLaneId
                      ? "bg-accent/15 text-accent font-semibold"
                      : "text-ink-dim hover:bg-bg-soft hover:text-ink",
                  )}
                >
                  LANE · 全部
                </button>
                {projectLanes.map((lane) => (
                  <button
                    key={lane.id}
                    type="button"
                    onClick={() => {
                      setLaneContext(lane.id, "", "");
                      setOpenBreadcrumbMenu(null);
                    }}
                    className={clsx(
                      "w-full rounded px-2 py-1.5 text-left text-xs truncate cursor-pointer",
                      selectedLaneId === lane.id
                        ? "bg-accent/15 text-accent font-semibold"
                        : "text-ink hover:bg-bg-soft",
                    )}
                  >
                    {lane.name}
                  </button>
                ))}
              </div>
            )}
          </div>
          <span className="text-ink-mute">▸</span>
          <div className="relative">
            <button
              type="button"
              data-testid="kanban-worktree-switcher-trigger"
              onClick={() =>
                setOpenBreadcrumbMenu((prev) => (prev === "worktree" ? null : "worktree"))
              }
              className="flex items-center gap-1 rounded-md border border-line/70 bg-bg-card px-2 py-1 hover:border-accent hover:text-ink transition-colors cursor-pointer"
            >
              {selectedWorktree?.name ?? "Worktree · 全部"}{" "}
              <ChevronDown size={12} />
            </button>
            {openBreadcrumbMenu === "worktree" && (
              <div
                data-testid="kanban-worktree-switcher-menu"
                className="absolute left-0 z-40 mt-1 w-60 rounded-lg border border-line bg-bg-card p-1 shadow-xl space-y-0.5"
              >
                <button
                  type="button"
                  onClick={() => {
                    setLaneContext(selectedLaneId, "", "");
                    setOpenBreadcrumbMenu(null);
                  }}
                  className={clsx(
                    "w-full rounded px-2 py-1.5 text-left text-xs cursor-pointer",
                    !selectedWorktreeId
                      ? "bg-accent/15 text-accent font-semibold"
                      : "text-ink-dim hover:bg-bg-soft hover:text-ink",
                  )}
                >
                  Worktree · 全部
                </button>
                {projectWorktrees.map((wt) => (
                  <button
                    key={wt.id}
                    type="button"
                    onClick={() => {
                      setLaneContext(wt.lane_id ?? selectedLaneId, wt.id, wt.branch);
                      setOpenBreadcrumbMenu(null);
                    }}
                    className={clsx(
                      "flex w-full items-center justify-between gap-2 rounded px-2 py-1.5 text-left text-xs cursor-pointer",
                      selectedWorktreeId === wt.id
                        ? "bg-accent/15 text-accent font-semibold"
                        : "text-ink hover:bg-bg-soft",
                    )}
                  >
                    <span className="truncate">{wt.name}</span>
                    <span className="shrink-0 font-mono text-[10px] text-ink-mute">
                      {wt.branch}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
          {selectedBranch && (
            <span className="flex items-center gap-1 px-1.5 py-0.5 rounded border border-line bg-bg-card font-mono">
              <GitBranch size={11} /> {selectedBranch}
            </span>
          )}
        </nav>

        {/* 视图 tabs (?view= 深链) */}
        <div
          data-testid="kanban-view-tabs"
          className="flex items-center gap-1.5 py-1 border-b border-line"
        >
          {VIEW_TABS.map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveView(tab)}
              data-testid={`kanban-view-tab-${tab}`}
              data-active={activeView === tab ? "true" : "false"}
              className={clsx(
                "ui-3d-tab px-3 py-2 text-sm border-b-2 -mb-px transition-all",
                activeView === tab
                  ? "border-accent text-accent font-semibold"
                  : "border-transparent text-ink-dim hover:text-ink",
              )}
            >
              {t.kanban.views[tab]}
            </button>
          ))}
        </div>

        {/* Branch 上下文条 (per 2026-11-15 用户发令: 不放右侧栏位, 内容进中心区域) */}
        <div
          data-testid="kanban-branch-context"
          className="flex items-center justify-between gap-2 flex-wrap text-[11px]"
        >
          <div className="flex items-center gap-2 flex-wrap">
            {selectedBranch ? (
              <a
                href="/worktree"
                className="flex items-center gap-1.5 rounded-full border border-ok/40 bg-ok/10 px-2.5 py-1 font-semibold text-ok hover:bg-ok/20 transition-colors"
              >
                <GitBranch size={11} /> {selectedBranch}
                {selectedWorktree ? ` · ${selectedWorktree.name}` : ""}
              </a>
            ) : (
              <span className="flex items-center gap-1.5 rounded-full border border-line bg-bg-card px-2.5 py-1 text-ink-dim">
                <GitBranch size={11} /> 未选择 Branch — 在左侧目录树选择 Worktree
                → Branch 进入隔离视图
              </span>
            )}
            <Link
              href="/canvas"
              className="flex items-center gap-1.5 rounded-full border border-accent/40 bg-accent/10 px-2.5 py-1 font-semibold text-accent hover:bg-accent/20 transition-colors"
            >
              <PenTool size={11} /> 画布
            </Link>
            <span className="flex items-center gap-1 text-ink-mute">
              <Users size={11} />
              <span className="flex -space-x-1">
                {identities.slice(0, 4).map((who, i) => (
                  <span
                    key={who.id ?? i}
                    title={who.display_name}
                    className="size-5 rounded-full border border-line bg-accent/15 text-accent text-[10px] font-bold grid place-items-center"
                  >
                    {who.display_name?.slice(0, 1) ?? "?"}
                  </span>
                ))}
              </span>
              {identities.length} 在线
            </span>
          </div>
          <span className="pill font-mono text-[10px] font-bold text-[var(--cel-cyan,var(--accent-DEFAULT))] border border-[var(--cel-ink,var(--color-border))] bg-[var(--cel-surface-card,var(--color-surface-2))] shrink-0">
            {serverMode ? "SYNC: LIVE" : "MODE: LOCAL"}
          </span>
        </div>

        {/* 数据来源标识 (per P1: 服务端真源 / 本地模式 明确区分, 不冒充) */}
        <div
          data-testid="kanban-data-source"
          className={clsx(
            "flex items-center gap-2 rounded-lg border px-3 py-2 text-[11px]",
            serverMode
              ? "border-ok/40 bg-ok/10 text-ok"
              : "border-warn/40 bg-warn/10 text-warn",
          )}
        >
          <span
            className={clsx(
              "size-1.5 rounded-full",
              serverMode ? "bg-ok" : "bg-warn",
            )}
          />
          {serverMode ? (
            <span>
              服务端真源模式 — 任务卡来自授权服务端投影 (worktree{" "}
              {selectedWorktreeId}), 每次进入页面重新拉取; 创建/移动/状态转换与
              Backlog·Sprint 共享同一任务 ID 与写入路径。
            </span>
          ) : (
            <span>
              本地模式 — 当前看板展示本地状态, 非授权服务端任务事实; 宿主会话与
              Worktree 上下文接入后自动切换为服务端真源。
            </span>
          )}
        </div>
        {serverMode && serverError && (
          <div
            data-testid="kanban-server-error"
            className="flex items-center gap-2 rounded-lg border border-err/40 bg-err/10 px-3 py-2 text-[11px] text-err"
          >
            <span className="size-1.5 rounded-full bg-err" />
            服务端数据加载失败: {serverError}
          </div>
        )}

        {/* 新任务卡创建栏 (per 1b · 任务 · IPA 看板 mockup: 标题 + IPA 流程 + 工作流) */}
        <div
          data-testid="kanban-create-bar"
          className="card card-compact flex items-center gap-2 flex-wrap rounded-xl !p-3"
        >
          <input
            value={draftTitle}
            onChange={(e) => setDraftTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void handleCreateTaskCard();
            }}
            placeholder="新任务卡标题"
            aria-label="新任务卡标题"
            data-testid="kanban-create-title"
            disabled={createDisabled}
            className="h-8 flex-1 min-w-[180px] rounded-lg border border-line bg-bg-soft px-2.5 text-xs focus:border-accent focus:outline-none disabled:opacity-50"
          />
          <select
            value={draftIpaFlow}
            onChange={(e) => setDraftIpaFlow(e.target.value)}
            aria-label={t.kanban.waterfallAriaLabel}
            data-testid="kanban-create-ipa"
            disabled={createDisabled}
            className="h-8 rounded-lg border border-line bg-bg-soft px-2 text-xs disabled:opacity-50"
          >
            <option value="">{t.kanban.waterfallNoLinkOption}</option>
            {ipaFlows.map((f) => (
              <option key={f} value={f}>
                {tx(t.kanban.waterfallOptionPrefix, { phase: f })}
              </option>
            ))}
          </select>
          <select
            value={draftWorkflow}
            onChange={(e) => setDraftWorkflow(e.target.value)}
            aria-label="工作流"
            data-testid="kanban-create-workflow"
            disabled={createDisabled}
            className="h-8 rounded-lg border border-line bg-bg-soft px-2 text-xs disabled:opacity-50"
          >
            <option value="">不关联工作流</option>
            {workflows.map((wf) => (
              <option key={wf.id} value={wf.id}>
                工作流：{wf.name}
              </option>
            ))}
          </select>
          <select
            value={draftFile}
            onChange={(e) => setDraftFile(e.target.value)}
            aria-label="关联文件"
            data-testid="kanban-create-file"
            disabled={createDisabled}
            className="h-8 rounded-lg border border-line bg-bg-soft px-2 text-xs disabled:opacity-50"
          >
            <option value="">文件：无</option>
            {nemaTasks.slice(0, 6).map((nt) => (
              <option
                key={nt.id}
                value={nt.filePath.split("/").pop() ?? nt.filePath}
              >
                文件：{nt.filePath.split("/").pop() ?? nt.filePath}
              </option>
            ))}
            <option value="branch">从 Branch 选择…</option>
          </select>
          <select
            value={draftPoints}
            onChange={(e) => setDraftPoints(e.target.value)}
            aria-label="估点"
            data-testid="kanban-create-points"
            disabled={createDisabled}
            className="h-8 rounded-lg border border-line bg-bg-soft px-2 text-xs disabled:opacity-50"
          >
            {["1", "3", "5", "8"].map((p) => (
              <option key={p} value={p}>
                {p} 点
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => void handleCreateTaskCard()}
            disabled={createDisabled || !draftTitle.trim()}
            data-testid="kanban-create-submit"
            className="btn-primary cel-btn-3d h-8 px-4 rounded-lg text-xs font-semibold disabled:opacity-50 flex items-center gap-1"
          >
            开卡
          </button>
        </div>

        {/* 创建/移动禁用诚实说明 (per 2026-11-16 清 seed/mock: 无授权数据不写入本地 seed) */}
        {createDisabled && (
          <div
            data-testid="kanban-create-disabled-hint"
            className="flex items-center gap-1.5 text-[11px] text-warn"
          >
            <span className="size-1.5 rounded-full bg-warn" />
            缺少授权写入上下文 (宿主会话 / Worktree) — 创建与移动已禁用；
            本地 seed 与本地草稿不冒充正式任务。上下文齐备后自动恢复。
          </div>
        )}

        {/* 生命周期条 (真实 board.columns) */}
        <div
          data-testid="kanban-lifecycle"
          className="flex items-center gap-2 text-[11px] text-ink-dim flex-wrap"
        >
          {lifecycleCols.map((stage, i) => (
            <span key={stage.id} className="flex items-center gap-2">
              <span
                className={clsx(
                  "pill px-2 py-0.5 rounded-full border",
                  i === 1
                    ? "bg-accent/10 border-accent/50 text-accent font-semibold"
                    : "border-line bg-bg-card",
                )}
              >
                {stage.label}
              </span>
              {i < lifecycleCols.length - 1 && (
                <span className="text-ink-mute">→</span>
              )}
            </span>
          ))}

          {/* Multica-style 流程触发 Agent 自动处理开关与规则 */}
          <div className="relative ml-auto">
            <button
              type="button"
              data-testid="kanban-stage-trigger-toggle"
              onClick={() => setTriggerMenuOpen((v) => !v)}
              className={clsx(
                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors cursor-pointer",
                autoTriggerEnabled
                  ? "border-accent/50 bg-accent/10 text-accent"
                  : "border-line bg-bg-card text-ink-mute hover:text-ink",
              )}
              title="挪动任务卡到指定流程列时自动触发 Agent 处理"
            >
              <Bot size={12} />
              <span>Agent 自动流转: {autoTriggerEnabled ? "开" : "关"}</span>
              <ChevronDown size={11} />
            </button>
            {triggerMenuOpen && (
              <div
                data-testid="kanban-stage-trigger-popover"
                className="absolute right-0 top-full z-40 mt-1.5 w-80 rounded-xl border border-line bg-bg-card p-3 shadow-xl space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2 border-b border-line pb-2">
                  <div>
                    <div className="text-xs font-semibold text-ink">流程触发 Agent 自动化</div>
                    <div className="text-[10px] text-ink-mute">
                      挪动任务卡到目标列时自动启动 LangGraph 并派发 Agent
                    </div>
                  </div>
                  <button
                    type="button"
                    data-testid="kanban-stage-trigger-master-switch"
                    onClick={() => setAutoTriggerEnabled(!autoTriggerEnabled)}
                    className={clsx(
                      "rounded-md border px-2 py-0.5 text-[10px] font-semibold cursor-pointer",
                      autoTriggerEnabled
                        ? "border-ok/40 bg-ok/15 text-ok"
                        : "border-line bg-bg-soft text-ink-mute",
                    )}
                  >
                    {autoTriggerEnabled ? "已开启" : "已暂停"}
                  </button>
                </div>
                <div className="space-y-1.5">
                  {Object.values(stageTriggerRules).map((rule) => (
                    <label
                      key={rule.targetStatus}
                      className="flex items-start gap-2 rounded-lg border border-line/70 bg-bg-soft/40 px-2.5 py-1.5 cursor-pointer hover:border-accent/40"
                    >
                      <input
                        type="checkbox"
                        checked={rule.enabled}
                        disabled={!autoTriggerEnabled}
                        onChange={() => toggleStageTriggerRule(rule.targetStatus)}
                        className="mt-0.5 rounded border-line text-accent focus:ring-accent"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-[11px] font-medium text-ink">{rule.label}</div>
                        <div className="text-[10px] text-ink-mute leading-tight">{rule.description}</div>
                      </div>
                    </label>
                  ))}
                </div>
                {recentStageTriggers.length > 0 && (
                  <div className="border-t border-line pt-2 space-y-1">
                    <div className="text-[10px] font-mono uppercase tracking-wider text-ink-mute">
                      最近触发 ({recentStageTriggers.length})
                    </div>
                    <div className="max-h-28 overflow-y-auto space-y-1">
                      {recentStageTriggers.slice(0, 4).map((entry) => (
                        <div
                          key={entry.id}
                          className="flex items-center justify-between gap-2 text-[10px] text-ink-dim"
                        >
                          <span className="truncate">
                            {entry.workItemKey || entry.workItemTitle} → {entry.toStatus}
                          </span>
                          <span className="shrink-0 font-mono text-accent">{entry.agentName}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* ============ 视图内容 = 原有真实功能 ============ */}
        {activeView === "sprint" && (
          <section
            data-testid="kanban-sprint-view"
            className="flex min-h-[480px] flex-col bg-bg-card rounded-xl border border-line shadow-soft p-4"
          >
            {/* per 2026-11-21 用户发令: sprint 主面板合并进看板 sprint —
                直接内嵌 SprintBoardView (同一组件/数据/写入路径), 不再跳 /sprint;
                branch 隔离随四级树选择联动 */}
            <SprintBoardView
              onSelect={(id) => setDrawerMode({ kind: "view", workItemId: id })}
              onRequestNewBacklog={() =>
                setDrawerMode({ kind: "new", defaultStatus: "todo", targetLabel: "Backlog" })
              }
              projectId={selectedProjectId || undefined}
              worktreeId={selectedWorktreeId || undefined}
              branch={selectedBranch || undefined}
            />
          </section>
        )}

        {activeView === "kanban" && (
          <section
            data-testid="kanban-board-view"
            className="bg-bg-card rounded-xl border border-line shadow-soft p-4"
          >
            {/* 筛选 (per 2026-11-17 功能补齐: KanbanFilters 原为无接线孤儿组件, 此处接入) */}
            <KanbanFilters
              value={boardFilter}
              onChange={setBoardFilter}
              assignees={identities}
              total={
                serverMode ? serverBoardItems.length : boardWorkItems.length
              }
              shown={
                serverMode
                  ? filteredServerBoardItems.length
                  : filteredBoardWorkItems.length
              }
            />
            <KanbanBulkToolbar
              query={starQlQuery}
              onQueryChange={setStarQlQuery}
              visibleItems={
                serverMode ? filteredServerBoardItems : filteredBoardWorkItems
              }
              disabled={unauthorized}
              onBulkTransition={async (ids, nextStatus) => {
                for (const id of ids) {
                  await handleStageTransition(id, nextStatus);
                }
                toast.success(`已批量更新 ${ids.length} 张任务卡状态`);
              }}
              onBulkPriority={
                serverMode
                  ? undefined
                  : (ids, priority) => {
                      for (const id of ids) {
                        updateWorkItemField(id, "priority", priority);
                      }
                      toast.success(`已批量调整 ${ids.length} 张任务卡优先级`);
                    }
              }
              onBulkVmioConcurrent={async (items) => {
                const cuPolicy = useComputerUseStore.getState().policy;
                const endpointUrl =
                  useLocalRuntimeAgentStore.getState().config.endpointUrl ||
                  "http://127.0.0.1:8081";
                const report = await executeConcurrentTaskCardsWithVmio({
                  items,
                  mode: cuPolicy.mode,
                  targetTitle: cuPolicy.targetTitle || undefined,
                  endpointUrl,
                  onTaskTransition: async (id, toStatus) => {
                    await handleStageTransition(id, toStatus);
                  },
                });
                const okCount = report.results.filter(
                  (r) => r.langGraphStatus !== "failed",
                ).length;
                toast.success(
                  `VMIO 并发执行完成：${okCount}/${report.results.length} 张任务卡 · 通道 ${report.transport} · 批次数 ${report.batchCount}`,
                );
              }}
            />
            <KanbanBoard
              board={serverMode ? (unifiedBoard ?? board) : board}
              workItems={
                serverMode ? filteredServerBoardItems : filteredBoardWorkItems
              }
              identities={identities}
              onTransition={(id, to) => void handleStageTransition(id, to)}
              onWorkItemClick={(wi) =>
                setDrawerMode({ kind: "view", workItemId: wi.id })
              }
              // 服务端模式: 列编辑与列内新建是本地 board 语义 (服务端无列配置),
              // 不渲染以免产生与真源分裂的本地写 (诚实隐藏); 创建走顶部统一创建栏
              onRequestNewWorkItem={
                !serverMode || selectedWorktreeId
                  ? (status) =>
                      setDrawerMode({ kind: "new", defaultStatus: status, targetLabel: status.replace(/_/g, " ") })
                  : undefined
              }
              onAddColumn={serverMode ? undefined : addBoardColumn}
              onRemoveColumn={serverMode ? undefined : removeBoardColumn}
              onRenameColumn={serverMode ? undefined : renameBoardColumn}
              onReorderColumns={serverMode ? undefined : reorderBoardColumns}
              // 诚实态 (per 2026-11-16 清 seed/mock): 未授权/未接入时显示本地全局数据 (store.workItems)
              // 仅当服务端模式且服务端无数据、本地也无数据时才显示 empty
              unavailableState={
                serverMode && serverError
                  ? "empty"
                  : serverMode &&
                      (serverItems ?? []).length === 0 &&
                      boardWorkItems.length === 0
                    ? "empty"
                    : null
              }
            />
          </section>
        )}

        {activeView === "waterfall" && (
          <section
            data-testid="kanban-ipa-view"
            className="bg-bg-card rounded-xl border border-line shadow-soft p-4"
          >
            <IpaSkillWorkflowBoard
              projectId={projectId}
              tenantId={project?.tenant_id ?? session?.payload.tenant_id ?? ""}
              reporterId={project?.owner_id}
              selectedWorktreeId={selectedWorktreeId}
              selectedBranch={selectedBranch}
              projectName={project?.name}
              onCreateUnifiedTask={
                serverMode && groupApi && runDirectory.client
                  ? async (payload) => {
                      const runContext =
                        runDirectory.focus ??
                        (await runDirectory.client!.getWorktreeRunContext(
                          selectedWorktreeId,
                        ));
                      const created = await createUnifiedWorkItem(
                        runDirectory.client!,
                        runContext,
                        selectedWorktreeId,
                        {
                          title: payload.title,
                          description: payload.description,
                          priority: "medium",
                          idempotencyKey: `wf-${payload.skill.id}-${Date.now()}`,
                        },
                      );
                      setServerItems((prev) =>
                        prev ? [created, ...prev] : [created],
                      );
                      return created.id;
                    }
                  : undefined
              }
              onOpenTaskCard={(workItemId) =>
                setDrawerMode({ kind: "view", workItemId })
              }
            />
          </section>
        )}

        {activeView === "files" && (
          <section
            data-testid="kanban-file-cards"
            className="bg-bg-card rounded-xl border border-line shadow-soft p-4"
          >
            {/* IDE1.0 编辑内核工作区 (per 2026-11-15: 文件编辑相关页面体现 IDE1.0 功能) */}
            <div className="mb-4" data-testid="kanban-ide-workspace">
              <IdeFileWorkspace
                probeKernel
                files={[
                  ...nemaTasks.map((task) => ({
                    id: task.id,
                    filePath: task.filePath,
                    editors: task.editors,
                    workItemId: task.workItemId,
                  })),
                  ...useOfficeStore.getState().documents.map((doc) => ({
                    id: `office-${doc.id}`,
                    filePath: `office/${doc.title.replace(/[^\w\u4e00-\u9fa5-]+/g, "-")}.${doc.kind === "calc" ? "csv" : doc.kind === "deck" ? "deck.json" : "md"}`,
                    editors: ["writer-agent", "reviewer-agent"],
                    workItemId: doc.linkedWorkItemId,
                  })),
                ]}
              />
            </div>
            <div className="mb-4">
              <SwarmOfficeCoEditPanel compact />
            </div>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-bold text-ink">
                文件即任务 · .nema 侧车
              </h2>
              <Link
                href="/nema"
                className="text-xs text-accent hover:underline flex items-center gap-1"
              >
                协同页管理 <ArrowRight size={11} />
              </Link>
            </div>
            {nemaTasks.length === 0 ? (
              <p className="text-xs text-ink-dim">
                暂无 .nema 任务 — 在 /nema
                关联共享文件后会自动生成侧车文件，可在此直接开卡。
              </p>
            ) : (
              <ul className="space-y-1.5">
                {nemaTasks.map((task) => (
                  <li
                    key={task.id}
                    data-testid={`kanban-nema-${task.id}`}
                    className="flex items-center gap-3 px-3 py-2.5 rounded-lg border border-line text-xs"
                  >
                    <FileCode2 size={13} className="text-accent shrink-0" />
                    <span className="font-mono text-ink-dim flex-1 truncate">
                      {task.filePath}
                    </span>
                    <span className="text-[10px] text-ink-mute">
                      {task.editors.length} 人
                    </span>
                    {task.workItemId ? (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-ok/10 text-ok">
                        已开卡 {task.workItemId}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={async () => {
                          const wid = await openNemaAsStarTask(task.id);
                          if (wid)
                            setDrawerMode({ kind: "view", workItemId: wid });
                        }}
                        className="btn-primary cel-btn-3d !min-h-[28px] !px-2.5 !py-1 text-[11px] flex items-center gap-1"
                      >
                        <FileText size={11} /> 打开为任务
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {activeView === "timeline" && (
          <section
            data-testid="kanban-gantt-view"
            className="bg-bg-card rounded-xl border border-line shadow-soft p-4 h-full"
          >
            <GanttView
              board={board}
              // per P0: 图表/时间线/日历统一消费可见集合（已按 branch/worktree 过滤）
              workItems={visibleWorkItems}
              identities={identities}
            />
          </section>
        )}
        {activeView === "calendar" && (
          <section
            data-testid="kanban-calendar-view"
            className="bg-bg-card rounded-xl border border-line shadow-soft p-4 h-full overflow-auto"
          >
            {/* 老版本日历移植 (per 2026-11-14: 从 ProjectsClient 提取 CalendarView 合并复用)
                                        点击日期创建任务卡 → 打开 Drawer 并预填 due_date (localDateKey) */}
            <CalendarView
              sprints={sprints}
              milestones={milestones}
              // per P0: 图表/时间线/日历统一消费可见集合（已按 branch/worktree 过滤）
              workItems={visibleWorkItems}
              onDayClick={(dateKey) => {
                // dateKey 形如 "2026-11-22" (localDateKey)
                setDrawerMode({ kind: "new", defaultStatus: "todo" });
                // 将 due_date 存入 draft 供下一步创建用 (store.addWorkItem 接受 due_date)
                // 这里通过全局状态或在创建时直接传 due_date 到 store
                window.dispatchEvent(
                  new CustomEvent("kanban:setDueDate", { detail: dateKey }),
                );
              }}
            />
          </section>
        )}
        {activeView === "burndown" && (
          <section
            data-testid="kanban-burndown-view"
            className="bg-bg-card rounded-xl border border-line shadow-soft p-4 h-full"
          >
            <ChartFrame
              title="燃尽图"
              description="剩余故事点 vs 理想线"
              chartId="C01_BURNDOWN"
            >
              {charts.burndown ? (
                <Chart01Burndown data={charts.burndown} />
              ) : (
                <p className="flex h-full items-center justify-center text-ink-dim">
                  无冲刺数据 — 创建 Sprint 后自动生成
                </p>
              )}
            </ChartFrame>
          </section>
        )}
        {activeView === "swimlane" && (
          <section
            data-testid="kanban-swimlane-view"
            className="bg-bg-card rounded-xl border border-line shadow-soft p-4 space-y-3"
          >
            <KanbanFilters
              value={boardFilter}
              onChange={setBoardFilter}
              assignees={identities}
              total={
                serverMode ? serverBoardItems.length : boardWorkItems.length
              }
              shown={
                serverMode
                  ? filteredServerBoardItems.length
                  : filteredBoardWorkItems.length
              }
            />
            <KanbanSwimlaneView
              board={serverMode ? (unifiedBoard ?? board) : board}
              workItems={
                serverMode ? filteredServerBoardItems : filteredBoardWorkItems
              }
              identities={identities}
              onTransition={(id, to) => void handleStageTransition(id, to)}
              onWorkItemClick={(wi) =>
                setDrawerMode({ kind: "view", workItemId: wi.id })
              }
              onRequestNewWorkItem={
                !serverMode || selectedWorktreeId
                  ? (status) =>
                      setDrawerMode({
                        kind: "new",
                        defaultStatus: status,
                        targetLabel: status.replace(/_/g, " "),
                      })
                  : undefined
              }
            />
          </section>
        )}
      </main>

      {/* 列内创建 Drawer (per 2026-11-15: 每列 +Add task → Drawer 新建) */}
      <WorkItemDetailDrawer
        open={drawerMode}
        onClose={() => setDrawerMode(null)}
        projectId={projectId}
        tenantId={project?.tenant_id ?? session?.payload.tenant_id ?? ""}
        reporterId={project?.owner_id ?? session?.payload.user_id}
        onCreate={
          serverMode
            ? async (cmd) => {
                if (!runDirectory.client || !selectedWorktreeId) {
                  throw new Error("服务端模式下请先接入宿主会话并选择 Worktree 上下文。");
                }
                const created = await createUnifiedWorkItemFromDrawer(
                  runDirectory.client,
                  runDirectory.focus,
                  selectedWorktreeId,
                  cmd,
                  newIdempotencyKey(),
                );
                setServerRefreshKey((k) => k + 1);
                toast.success("任务卡已创建 (服务端真源)");
                return created.id;
              }
            : undefined
        }
        onUpdate={
          serverMode
            ? () => {
                setServerRefreshKey((k) => k + 1);
              }
            : undefined
        }
        onDelete={
          serverMode
            ? () => {
                setServerRefreshKey((k) => k + 1);
              }
            : undefined
        }
        onOpenChildTask={(childId) =>
          setDrawerMode({ kind: "view", workItemId: childId })
        }
      />
    </div>
  );
}
