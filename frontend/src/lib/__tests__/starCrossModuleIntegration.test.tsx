// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * STAR Cross-Module Integration Test Suite (结合测试)
 *
 * Exercises REAL multi-module collaborations across actual Zustand stores,
 * `starEventBus` Pub/Sub subscribers, LangGraph orchestration, Vector RAG,
 * React UI components (`ProjectSwitcher`, `DeliveryPage`, `UnifiedCanvasInspector`),
 * and server-side API route handlers (`/api/concurrency/leases`) — with NO mocked
 * stores or synthetic shortcuts.
 *
 * Scenarios:
 *   IT-01: Global ProjectSwitcher <-> NavStore <-> Canvas routing & auto-sync
 *   IT-02: Global ProjectSwitcher <-> DeliveryPage reactive project scope sync
 *   IT-03: Kanban Create/Move <-> starEventBus <-> Canvas + Delivery + StageTrigger + Vector RAG
 *   IT-04: Canvas Inspector status change <-> starEventBus <-> Kanban board + Delivery auto-record
 *   IT-05: Canvas multi-port flow (`if-else` + `human_gate`) <-> LangGraph <-> Inbox SoD approval
 *   IT-06: Office document + Swarm 3-way co-edit <-> starEventBus <-> Kanban + Canvas + Delivery
 *   IT-07: Git repo/branch + Worktree rebinding <-> Canvas topology + stale connector pruning
 *   IT-08: Server API Concurrency Lease & Tenant Isolation (`/api/concurrency/leases` GET/POST)
 */

import crypto from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextRequest } from "next/server";

const navMocks = vi.hoisted(() => ({
  pathname: "/kanban",
  push: vi.fn(),
  replace: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => navMocks.pathname,
  useRouter: () => ({
    push: navMocks.push,
    replace: navMocks.replace,
  }),
  useSearchParams: () => new URLSearchParams(""),
}));

vi.mock("@vercel/functions", () => ({
  metric: vi.fn(),
}));

import { useStore } from "@/lib/store";
import { useNavStore } from "@/lib/nav/navStore";
import { useDeliveryStore } from "@/lib/delivery/deliveryStore";
import { useGitModuleStore } from "@/lib/runtime/gitModuleStore";
import { useOfficeStore } from "@/lib/office/officeEngine";
import {
  resumeStarLangGraphThread,
  useLangGraphRuntimeStore,
} from "@/lib/langgraph/starLangGraphOrchestrator";
import {
  triggerAgentOnStageMove,
  useStageTriggerStore,
} from "@/lib/agent/stageTriggerEngine";
import {
  retrieveRagContextForWorkItem,
  useVectorRagStore,
} from "@/lib/search/vectorRagEngine";
import { starEventBus } from "@/lib/events/starEventBus";
import {
  _resetDefaultSubscribersForTests,
  ensureStarDomainSubscribers,
} from "@/lib/events/registerDefaultSubscribers";
import { syncProjectToCanvas } from "@/lib/canvas/syncProjectCanvas";
import { executeUnifiedCanvasFlow } from "@/lib/canvas/unifiedFlowRunner";
import { mergeRecordThreeWay } from "@/lib/security/threeWayMerge";
import { ProjectSwitcher } from "@/components/nav/ProjectSwitcher";
import { UnifiedCanvasInspector } from "@/components/canvas/UnifiedCanvasStudioPanels";
import DeliveryPage from "@/app/(app)/delivery/page";
import {
  GET as getLeaseVersion,
  POST as postLeaseAction,
} from "@/app/api/concurrency/leases/route";
import type { CanvasConnector, CanvasElement } from "@/types/ids";

function mintTestJwt(claims: {
  sub: string;
  user_id: string;
  tenant_id: string;
  email: string;
  role: string;
}): string {
  const secret = process.env.STAR_SESSION_SECRET || "star-integration-test-secret";
  process.env.STAR_SESSION_SECRET = secret;
  const now = Math.floor(Date.now() / 1000);
  const b64u = (obj: Record<string, unknown>) =>
    Buffer.from(JSON.stringify(obj)).toString("base64url");
  const header = b64u({ alg: "HS256", typ: "JWT" });
  const payload = b64u({
    ...claims,
    roles: [claims.role],
    iat: now,
    exp: now + 3600,
  });
  const sig = crypto
    .createHmac("sha256", secret)
    .update(`${header}.${payload}`)
    .digest("base64url");
  return `${header}.${payload}.${sig}`;
}

describe("STAR Cross-Module Integration Suite (结合测试)", () => {
  beforeEach(() => {
    window.localStorage.clear();
    navMocks.pathname = "/kanban";
    navMocks.push.mockReset();
    navMocks.replace.mockReset();
    _resetDefaultSubscribersForTests();
    starEventBus._resetForTests();

    useStore.setState({
      projects: [],
      lanes: [],
      worktrees: [],
      workItems: [],
      canvases: [],
      canvasElements: [],
      canvasConnectors: [],
      notifications: [],
      auditEvents: [],
      board: {
        id: "board-it",
        project_id: "p-init",
        name: "Integration Board",
        columns: [
          { id: "col-todo", name: "Todo", status: "todo", work_item_ids: [] },
          { id: "col-prog", name: "In Progress", status: "in_progress", work_item_ids: [] },
          { id: "col-rev", name: "Review", status: "review", work_item_ids: [] },
          { id: "col-blk", name: "Blocked", status: "blocked", work_item_ids: [] },
          { id: "col-done", name: "Done", status: "done", work_item_ids: [] },
        ],
      },
    });
    useNavStore.setState({
      selectedProjectId: "",
      selectedLaneId: "",
      selectedWorktreeId: "",
      selectedBranch: "",
    });
    useDeliveryStore.setState({ records: [], selectedDeliveryId: null });
    useGitModuleStore.setState({ repos: [] });
    useOfficeStore.setState({ documents: [], activeDocId: null });
    useLangGraphRuntimeStore.setState({ threads: {} });
    useStageTriggerStore.setState({ recentTriggers: [], autoTriggerEnabled: true });
    useVectorRagStore.setState({ assets: [] });
  });

  it("IT-01: switching or creating a project in ProjectSwitcher while on /canvas/[id] navigates to the target project's canvas and syncs nodes", () => {
    const pA = useStore.getState().addProject({ name: "项目甲", key: "PRJA", visibility: "private" });
    const pB = useStore.getState().addProject({ name: "A2A办公软件", key: "A2AO", visibility: "private" });
    const syncedA = syncProjectToCanvas(pA.id);
    expect(syncedA.canvas).not.toBeNull();

    navMocks.pathname = `/canvas/${syncedA.canvas!.id}`;
    useNavStore.getState().setSelectedProjectId(pA.id);
    useNavStore.getState().setLaneContext("lane-a", "wt-a", "feat/a");

    render(<ProjectSwitcher />);
    fireEvent.click(screen.getByTestId("global-project-switcher-trigger"));
    fireEvent.click(screen.getByTestId(`global-project-switcher-option-${pB.id}`));

    expect(useNavStore.getState().selectedProjectId).toBe(pB.id);
    expect(useNavStore.getState().selectedWorktreeId).toBe("");
    const canvasB = useStore.getState().canvases.find((c) => c.ref_kind === "project" && c.ref_id === pB.id);
    expect(canvasB).toBeTruthy();
    expect(navMocks.push).toHaveBeenCalledWith(`/canvas/${canvasB!.id}`);

    // Quick-creating a 3rd project while on /canvas/... also navigates immediately to its canvas
    navMocks.push.mockReset();
    fireEvent.click(screen.getByTestId("global-project-switcher-trigger"));
    fireEvent.click(screen.getByTestId("global-project-switcher-quick-create-btn"));
    fireEvent.change(screen.getByTestId("global-project-switcher-create-name"), {
      target: { value: "项目丙" },
    });
    fireEvent.click(screen.getByTestId("global-project-switcher-create-submit"));

    const pC = useStore.getState().projects.find((p) => p.name === "项目丙");
    const canvasC = useStore.getState().canvases.find((c) => c.ref_kind === "project" && c.ref_id === pC?.id);
    expect(canvasC).toBeTruthy();
    expect(navMocks.push).toHaveBeenCalledWith(`/canvas/${canvasC!.id}`);
  });

  it("IT-02: switching global ProjectSwitcher reactively updates /delivery project filter scope without page reload", async () => {
    const pA = useStore.getState().addProject({ name: "核心引擎", key: "CORE", visibility: "private" });
    const pB = useStore.getState().addProject({ name: "A2A办公软件", key: "A2AO", visibility: "private" });
    useDeliveryStore.getState().recordDelivery({
      projectId: pA.id,
      workItemId: "wi-a",
      workItemKey: "CORE-1",
      title: "核心编译产物",
      compileStatus: "success",
      deployStatus: "live",
      deployEnvironment: "production",
    });
    useDeliveryStore.getState().recordDelivery({
      projectId: pB.id,
      workItemId: "wi-b",
      workItemKey: "A2AO-1",
      title: "A2A桌面安装包v1.2",
      compileStatus: "success",
      deployStatus: "live",
      deployEnvironment: "production",
    });
    useNavStore.getState().setSelectedProjectId(pA.id);

    render(<DeliveryPage />);
    expect(screen.getByTestId("delivery-card-CORE-1")).toBeTruthy();
    expect(screen.queryByTestId("delivery-card-A2AO-1")).toBeNull();

    // User switches global project via ProjectSwitcher (mutating useNavStore.selectedProjectId)
    useNavStore.getState().setSelectedProjectId(pB.id);

    await waitFor(() => {
      expect(screen.getByTestId("delivery-card-A2AO-1")).toBeTruthy();
    });
    expect(screen.queryByTestId("delivery-card-CORE-1")).toBeNull();
  });

  it("IT-03: Kanban create & move propagates via starEventBus into Canvas, Delivery, StageTrigger, and Vector RAG", async () => {
    ensureStarDomainSubscribers();
    const proj = useStore.getState().addProject({ name: "A2A办公软件", key: "A2AO", visibility: "private" });

    // Seed prior solved task & reusable code asset for Vector RAG retrieval
    useStore.getState().addWorkItem({
      tenant_id: proj.tenant_id,
      project_id: proj.id,
      title: "实现 Writer Markdown 实时分屏预览和样式主题",
      description: "支持 light / paper / contrast 主题切换与大纲跳转",
      kind: "feature",
      status: "done",
      priority: "p1",
      reporter_id: "usr-001",
      labels: ["office", "theme"],
    });
    useVectorRagStore.getState().addCodeAsset({
      title: "ThemeTokenEngine",
      snippet: "export function applyTheme(id: string) { return id; } // Office Writer/Calc/Deck 主题切换引擎",
      tags: ["office", "theme", "writer"],
      language: "typescript",
      filePath: "src/lib/office/themeEngine.ts",
    });

    const newWiId = useStore.getState().addWorkItem({
      tenant_id: proj.tenant_id,
      project_id: proj.id,
      title: "优化 Office Writer 主题切换与大纲预览联动",
      description: "结合 ThemeTokenEngine 优化 Writer 预览",
      kind: "task",
      status: "todo",
      priority: "p1",
      reporter_id: "usr-001",
      labels: ["office", "theme"],
    });
    const createdWi = useStore.getState().workItems.find((w) => w.id === newWiId)!;
    starEventBus.emit("workItem.created", { workItem: createdWi, projectId: proj.id });

    // Canvas automatically materialized the project root + new work_item_card
    const canvas = useStore.getState().canvases.find((c) => c.ref_id === proj.id);
    expect(canvas).toBeTruthy();
    const cardOnCanvas = useStore
      .getState()
      .canvasElements.find((e) => e.canvas_id === canvas!.id && e.content.work_item_id === newWiId);
    expect(cardOnCanvas).toBeTruthy();

    // Move todo -> in_progress -> trigger StageTrigger & Vector RAG
    useStore.getState().transitionWorkItem(newWiId, "in_progress");
    const inProgressWi = useStore.getState().workItems.find((w) => w.id === newWiId)!;
    starEventBus.emit("workItem.moved", {
      workItem: inProgressWi,
      fromStatus: "todo",
      toStatus: "in_progress",
      projectId: proj.id,
      branchName: "feat/office-theme",
    });
    const stageRes = await triggerAgentOnStageMove({
      workItem: inProgressWi,
      fromStatus: "todo",
      toStatus: "in_progress",
      branchName: "feat/office-theme",
    });
    expect(stageRes.triggered).toBe(true);
    expect(useStageTriggerStore.getState().recentTriggers.length).toBeGreaterThanOrEqual(1);

    // Vector RAG finds both similar work item and reusable code asset
    const rag = retrieveRagContextForWorkItem(
      inProgressWi,
      useStore.getState().workItems,
      useVectorRagStore.getState().assets,
    );
    expect(rag.similarTasks.length).toBeGreaterThanOrEqual(1);
    expect(rag.reusableAssets.some((a) => a.asset.title === "ThemeTokenEngine")).toBe(true);

    // Move in_progress -> done -> Delivery automatically records the finished task with branch
    useStore.getState().transitionWorkItem(newWiId, "done");
    const doneWi = useStore.getState().workItems.find((w) => w.id === newWiId)!;
    starEventBus.emit("workItem.moved", {
      workItem: doneWi,
      fromStatus: "in_progress",
      toStatus: "done",
      projectId: proj.id,
      branchName: "feat/office-theme",
    });

    const deliveryRec = useDeliveryStore
      .getState()
      .records.find((r) => r.workItemId === newWiId);
    expect(deliveryRec).toBeTruthy();
    expect(deliveryRec?.projectId).toBe(proj.id);
    expect(deliveryRec?.branch).toBe("feat/office-theme");
  });

  it("IT-04: changing a task status to done inside Canvas Inspector emits starEventBus workItem.moved, reconciles Kanban board, and auto-records Delivery", () => {
    ensureStarDomainSubscribers();
    const proj = useStore.getState().addProject({ name: "画布联动项目", key: "CVSL", visibility: "private" });
    const wiId = useStore.getState().addWorkItem({
      tenant_id: proj.tenant_id,
      project_id: proj.id,
      title: "从画布检查器直接完成的任务",
      kind: "task",
      status: "in_progress",
      priority: "p2",
      reporter_id: "usr-001",
      labels: ["canvas"],
    });
    const synced = syncProjectToCanvas(proj.id);
    const wiElement = useStore
      .getState()
      .canvasElements.find((e) => e.canvas_id === synced.canvas!.id && e.content.work_item_id === wiId)!;
    expect(wiElement).toBeTruthy();

    render(
      <UnifiedCanvasInspector
        selectedElement={wiElement}
        activeSection="flow"
        onChangeSection={() => {}}
        activeProjectId={proj.id}
        flowResult={null}
        onRunFlow={() => {}}
        onFocusElement={() => {}}
        onOpenWorkItem={() => {}}
        onClose={() => {}}
      />,
    );

    const statusSelect = screen.getByDisplayValue("in_progress");
    fireEvent.change(statusSelect, { target: { value: "done" } });

    // 1. Store work item & Kanban board columns reconciled to done
    expect(useStore.getState().workItems.find((w) => w.id === wiId)?.status).toBe("done");
    const doneCol = useStore.getState().board.columns.find((c) => c.status === "done");
    expect(doneCol?.work_item_ids).toContain(wiId);

    // 2. starEventBus received workItem.moved
    const movedEvt = starEventBus.getRecentEvents(10).find((e) => e.type === "workItem.moved");
    expect(movedEvt).toBeTruthy();

    // 3. Delivery store automatically recorded the artifact via Pub/Sub
    const delivery = useDeliveryStore.getState().records.find((r) => r.workItemId === wiId);
    expect(delivery).toBeTruthy();
    expect(delivery?.projectId).toBe(proj.id);
  });

  it("IT-05: Canvas multi-port flow (`if-else` + `human_gate`) interrupts into LangGraph & Inbox, enforces Separation-of-Duties, and completes upon independent approval", async () => {
    const elements: CanvasElement[] = [
      {
        id: "el-trig",
        canvas_id: "cvs-flow-it",
        kind: "automation_node",
        x: 60,
        y: 120,
        width: 220,
        height: 84,
        rotation: 0,
        z_index: 1,
        content: {
          text: "触发器",
          flow_kind: "trigger",
          flow_config: { payload: JSON.stringify({ status: "fail" }) },
        },
        locked: false,
        hidden: false,
        created_by: "usr-001",
        created_at: "2027-01-01T00:00:00Z",
        updated_at: "2027-01-01T00:00:00Z",
      },
      {
        id: "el-cond",
        canvas_id: "cvs-flow-it",
        kind: "automation_node",
        x: 340,
        y: 120,
        width: 220,
        height: 84,
        rotation: 0,
        z_index: 2,
        content: {
          text: "条件路由",
          flow_kind: "if-else",
          flow_config: { field: "status", operator: "equals", value: "ok" },
        },
        locked: false,
        hidden: false,
        created_by: "usr-001",
        created_at: "2027-01-01T00:00:00Z",
        updated_at: "2027-01-01T00:00:00Z",
      },
      {
        id: "el-true-skip",
        canvas_id: "cvs-flow-it",
        kind: "automation_node",
        x: 640,
        y: 40,
        width: 220,
        height: 84,
        rotation: 0,
        z_index: 3,
        content: { text: "True 路径(应跳过)", flow_kind: "verify" },
        locked: false,
        hidden: false,
        created_by: "usr-001",
        created_at: "2027-01-01T00:00:00Z",
        updated_at: "2027-01-01T00:00:00Z",
      },
      {
        id: "el-gate",
        canvas_id: "cvs-flow-it",
        kind: "automation_node",
        x: 640,
        y: 220,
        width: 220,
        height: 84,
        rotation: 0,
        z_index: 4,
        content: { text: "人工审批门", flow_kind: "human_gate" },
        locked: false,
        hidden: false,
        created_by: "usr-001",
        created_at: "2027-01-01T00:00:00Z",
        updated_at: "2027-01-01T00:00:00Z",
      },
      {
        id: "el-ship",
        canvas_id: "cvs-flow-it",
        kind: "automation_node",
        x: 920,
        y: 220,
        width: 220,
        height: 84,
        rotation: 0,
        z_index: 5,
        content: { text: "GitHub 交付", flow_kind: "ship" },
        locked: false,
        hidden: false,
        created_by: "usr-001",
        created_at: "2027-01-01T00:00:00Z",
        updated_at: "2027-01-01T00:00:00Z",
      },
    ];
    const connectors: CanvasConnector[] = [
      {
        id: "c1",
        canvas_id: "cvs-flow-it",
        kind: "dependency",
        from_element_id: "el-trig",
        to_element_id: "el-cond",
        from_port: "output",
        to_port: "input",
        routing: "curved",
        arrow_start: false,
        arrow_end: true,
        color: "#84cc16",
        width: 2,
      },
      {
        id: "c2",
        canvas_id: "cvs-flow-it",
        kind: "dependency",
        from_element_id: "el-cond",
        to_element_id: "el-true-skip",
        from_port: "output",
        to_port: "input",
        routing: "curved",
        arrow_start: false,
        arrow_end: true,
        color: "#22c55e",
        width: 2,
      },
      {
        id: "c3",
        canvas_id: "cvs-flow-it",
        kind: "dependency",
        from_element_id: "el-cond",
        to_element_id: "el-gate",
        from_port: "false",
        to_port: "input",
        routing: "curved",
        arrow_start: false,
        arrow_end: true,
        color: "#f59e0b",
        width: 2,
      },
      {
        id: "c4",
        canvas_id: "cvs-flow-it",
        kind: "dependency",
        from_element_id: "el-gate",
        to_element_id: "el-ship",
        from_port: "output",
        to_port: "input",
        routing: "curved",
        arrow_start: false,
        arrow_end: true,
        color: "#f97316",
        width: 2,
      },
    ];

    const runRes = await executeUnifiedCanvasFlow(elements, connectors, {
      canvasId: "cvs-flow-it",
      defaultAgentId: "agent-executor-01",
    });

    // False branch taken, True branch skipped, halted at human_gate
    expect(runRes.interrupted).toBe(true);
    expect(runRes.threadId).toBeTruthy();
    expect(runRes.steps.some((s) => s.elementId === "el-true-skip")).toBe(false);
    expect(runRes.steps.some((s) => s.elementId === "el-gate")).toBe(true);

    // Inbox received unread approval notification referencing the exact LangGraph thread
    const inboxNotif = useStore
      .getState()
      .notifications.find((n) => n.ref_kind === "langgraph_thread" && n.ref_id === runRes.threadId);
    expect(inboxNotif).toBeTruthy();
    expect(inboxNotif?.status).toBe("delivered");

    // Separation of Duties: executor CANNOT self-approve
    const selfApprove = await resumeStarLangGraphThread(runRes.threadId!, {
      decision: "approve",
      approverId: "agent-executor-01",
      adapters: { skipRemoteSync: true },
    });
    expect(selfApprove.ok).toBe(false);
    expect(selfApprove.error).toContain("禁止自批");

    // Independent human reviewer approves -> notification read, thread resumes to completed
    const approved = await resumeStarLangGraphThread(runRes.threadId!, {
      decision: "approve",
      approverId: "human-reviewer-02",
      adapters: { skipRemoteSync: true },
    });
    expect(approved.ok).toBe(true);
    expect(approved.thread?.status).toBe("completed");
    expect(
      useStore.getState().notifications.find((n) => n.id === inboxNotif!.id)?.status,
    ).toBe("read");
  });

  it("IT-06: Office document + Swarm 3-way co-edit syncs across Kanban, Canvas, and Delivery output summary", () => {
    ensureStarDomainSubscribers();
    const proj = useStore.getState().addProject({ name: "A2A办公软件", key: "A2AO", visibility: "private" });
    const doc = useOfficeStore.getState().createDocument("writer", "A2A 规格书");

    // Concurrent swarm edits on disjoint document fields cleanly merged via 3-way merge
    const baseRecord = {
      title: "A2A 规格书",
      content: "# 规格书\n- Writer",
      deliveryNote: "待打包",
    };
    const merged = mergeRecordThreeWay(
      baseRecord,
      { ...baseRecord, content: "# 规格书\n- Writer + 四主题" },
      { ...baseRecord, deliveryNote: "MSI v1.2.0 已验收" },
    );
    expect(merged.conflicts).toHaveLength(0);
    useOfficeStore.getState().updateDocument(doc.id, {
      content: `${merged.merged.content}\n${merged.merged.deliveryNote}`,
      projectId: proj.id,
      version: 2,
    });

    const wiId = useStore.getState().addWorkItem({
      tenant_id: proj.tenant_id,
      project_id: proj.id,
      title: `[Office · WRITER] ${doc.title}`,
      kind: "task",
      status: "todo",
      priority: "p2",
      reporter_id: "usr-001",
      labels: ["office"],
    });
    const wi = useStore.getState().workItems.find((w) => w.id === wiId)!;
    const dlv = useDeliveryStore.getState().recordDelivery({
      projectId: proj.id,
      workItemId: wiId,
      workItemKey: wi.key,
      title: doc.title,
      compileStatus: "pending",
      deployStatus: "not_deployed",
      deployEnvironment: "preview",
    });

    starEventBus.emit("workItem.created", { workItem: wi, projectId: proj.id });
    starEventBus.emit("officeDoc.updated", {
      docId: doc.id,
      title: doc.title,
      projectId: proj.id,
      version: 3,
      swarmActors: ["claude-code", "codex"],
    });

    // Canvas synced the Office-linked work item
    const canvas = useStore.getState().canvases.find((c) => c.ref_id === proj.id)!;
    expect(
      useStore.getState().canvasElements.some((e) => e.canvas_id === canvas.id && e.content.work_item_id === wiId),
    ).toBe(true);

    // Delivery record refreshed officeOutputSummary with latest version & swarm actor count
    const refreshedDlv = useDeliveryStore.getState().records.find((r) => r.id === dlv.id);
    expect(refreshedDlv?.officeOutputSummary).toContain("v3");
    expect(refreshedDlv?.officeOutputSummary).toContain("蜂群 2 成员");
  });

  it("IT-07: Git repo binding + Worktree rebinding updates Canvas topology and prunes stale connectors cleanly", () => {
    const proj = useStore.getState().addProject({ name: "Git联动项目", key: "GITL", visibility: "private" });
    useGitModuleStore.getState().upsertRepo({
      fullName: "UlyssesLeoLee/a2a-office",
      htmlUrl: "https://github.com/UlyssesLeoLee/a2a-office",
      visibility: "private",
      defaultBranch: "main",
      branches: ["main", "feat/ui-v2"],
      projectId: proj.id,
      projectName: proj.name,
    });
    useStore.setState((s) => ({
      worktrees: [
        ...s.worktrees,
        {
          id: "wt-1",
          tenant_id: proj.tenant_id,
          project_id: proj.id,
          lane_id: "lane-1",
          name: "wt-1",
          branch: "feat/ui-v1",
          base_branch: "main",
          status: "active",
          local_runtime_id: "lr-1",
          lock_version: 1,
          last_event_at: "2027-01-01T00:00:00Z",
          created_at: "2027-01-01T00:00:00Z",
        },
        {
          id: "wt-2",
          tenant_id: proj.tenant_id,
          project_id: proj.id,
          lane_id: "lane-1",
          name: "wt-2",
          branch: "feat/ui-v2",
          base_branch: "main",
          status: "active",
          local_runtime_id: "lr-1",
          lock_version: 1,
          last_event_at: "2027-01-01T00:00:00Z",
          created_at: "2027-01-01T00:00:00Z",
        },
      ],
    }));
    const wiId = useStore.getState().addWorkItem({
      tenant_id: proj.tenant_id,
      project_id: proj.id,
      title: "分支迁移任务",
      kind: "task",
      status: "in_progress",
      priority: "p1",
      reporter_id: "usr-001",
      labels: [],
      worktree_id: "wt-1",
    });

    const first = syncProjectToCanvas(proj.id);
    const canvasId = first.canvas!.id;
    expect(
      useStore.getState().canvasElements.some((e) => e.canvas_id === canvasId && e.kind === "embed" && e.content.repo_full_name === "UlyssesLeoLee/a2a-office"),
    ).toBe(true);
    expect(
      useStore.getState().canvasElements.filter((e) => e.canvas_id === canvasId && e.kind === "worktree_node").length,
    ).toBe(2);

    // Rebind task from wt-1 -> wt-2 and re-sync -> stale wt-1->task connector pruned, exactly 1 work_item_relation remains
    useStore.getState().updateWorkItemField(wiId, "worktree_id", "wt-2");
    syncProjectToCanvas(proj.id);
    const wiNode = useStore.getState().canvasElements.find((e) => e.canvas_id === canvasId && e.content.work_item_id === wiId)!;
    const wt2Node = useStore.getState().canvasElements.find((e) => e.canvas_id === canvasId && e.content.worktree_id === "wt-2")!;
    const relEdges = useStore
      .getState()
      .canvasConnectors.filter((c) => c.canvas_id === canvasId && c.to_element_id === wiNode.id && c.kind === "work_item_relation");
    expect(relEdges).toHaveLength(1);
    expect(relEdges[0].from_element_id).toBe(wt2Node.id);
  });

  it("IT-08: server-side /api/concurrency/leases enforces cross-actor exclusivity (409), monotonic CAS, and strict tenant isolation", async () => {
    const resourceId = `it-doc-${Date.now()}`;
    const tokenA1 = mintTestJwt({
      sub: "actor-a1",
      user_id: "actor-a1",
      tenant_id: "tenant-alpha",
      email: "a1@alpha.test",
      role: "developer",
    });
    const tokenA2 = mintTestJwt({
      sub: "actor-a2",
      user_id: "actor-a2",
      tenant_id: "tenant-alpha",
      email: "a2@alpha.test",
      role: "developer",
    });
    const tokenB1 = mintTestJwt({
      sub: "actor-b1",
      user_id: "actor-b1",
      tenant_id: "tenant-beta",
      email: "b1@beta.test",
      role: "developer",
    });

    const post = (token: string, body: Record<string, unknown>) =>
      postLeaseAction(
        new NextRequest("http://localhost:3000/api/concurrency/leases", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(body),
        }),
      );

    // 1. Actor A1 acquires exclusive lease
    const acqA1 = await post(tokenA1, { action: "acquire", resourceType: "canvas_node", resourceId, ttlMs: 30_000 });
    expect(acqA1.status).toBe(200);
    const initialVerAlpha = ((await acqA1.json()) as { lease: { version: number } }).lease.version;

    // 2. Actor A2 in SAME tenant gets 409 LEASE_CONFLICT
    const acqA2 = await post(tokenA2, { action: "acquire", resourceType: "canvas_node", resourceId, ttlMs: 30_000 });
    expect(acqA2.status).toBe(409);

    // 3. Actor B1 in DIFFERENT tenant is completely isolated -> acquires own tenant lease 200
    const acqB1 = await post(tokenB1, { action: "acquire", resourceType: "canvas_node", resourceId, ttlMs: 30_000 });
    expect(acqB1.status).toBe(200);
    const initialVerBeta = ((await acqB1.json()) as { lease: { version: number } }).lease.version;

    // 4. Actor A1 commits initialVer -> initialVer+1; stale expectedVersion fails 409 VERSION_CONFLICT
    const commit1 = await post(tokenA1, { action: "commit", resourceType: "canvas_node", resourceId, expectedVersion: initialVerAlpha });
    expect(commit1.status).toBe(200);
    const staleCommit = await post(tokenA1, { action: "commit", resourceType: "canvas_node", resourceId, expectedVersion: initialVerAlpha });
    expect(staleCommit.status).toBe(409);

    // 5. GET version reflects initialVer+1 for tenant-alpha and untouched initialVer for tenant-beta (strict isolation)
    const verAlpha = await getLeaseVersion(
      new NextRequest(`http://localhost:3000/api/concurrency/leases?resourceType=canvas_node&resourceId=${resourceId}`, {
        headers: { Authorization: `Bearer ${tokenA1}` },
      }),
    );
    expect(((await verAlpha.json()) as { version: number }).version).toBe(initialVerAlpha + 1);

    const verBeta = await getLeaseVersion(
      new NextRequest(`http://localhost:3000/api/concurrency/leases?resourceType=canvas_node&resourceId=${resourceId}`, {
        headers: { Authorization: `Bearer ${tokenB1}` },
      }),
    );
    expect(((await verBeta.json()) as { version: number }).version).toBe(initialVerBeta);

    // 6. Release by A1 allows A2 to acquire cleanly
    const relA1 = await post(tokenA1, { action: "release", resourceType: "canvas_node", resourceId });
    expect(relA1.status).toBe(200);
    const acqA2After = await post(tokenA2, { action: "acquire", resourceType: "canvas_node", resourceId, ttlMs: 30_000 });
    expect(acqA2After.status).toBe(200);
  });
});
