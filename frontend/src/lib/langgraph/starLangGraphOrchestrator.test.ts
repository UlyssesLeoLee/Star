// SPDX-License-Identifier: MIT OR Apache-2.0
import { beforeEach, describe, expect, it } from "vitest";
import type { CanvasConnector, CanvasElement } from "@/types/ids";
import { useStore } from "@/lib/store";
import { useComputerUseStore } from "@/lib/agent/computerUse";
import { useLocalRuntimeAgentStore } from "@/lib/runtime/localRuntimeAgentStore";
import { buildWorkspaceInboxFeed } from "@/lib/notifications/workspaceInboxFeed";
import { executeUnifiedCanvasFlow } from "@/lib/canvas/unifiedFlowRunner";
import {
  buildWorkItemLangGraph,
  compileCanvasToLangGraph,
  executeStarLangGraph,
  resumeStarLangGraphThread,
  useLangGraphRuntimeStore,
} from "./starLangGraphOrchestrator";

describe("STAR Unified Internal LangGraph Orchestrator (Cross-Module Collaboration)", () => {
  beforeEach(() => {
    useLangGraphRuntimeStore.setState({ threads: {} });
    useStore.setState({
      projects: [
        {
          id: "prj-lg",
          tenant_id: "ten-1",
          key: "STAR",
          name: "STAR 协同验证项目",
          visibility: "private",
          owner_id: "usr-human",
          member_count: 2,
          created_at: "2026-12-26T00:00:00Z",
        },
      ],
      worktrees: [],
      workItems: [],
      canvases: [],
      canvasElements: [],
      canvasConnectors: [],
      notifications: [],
      auditEvents: [],
      pullRequests: [],
      comments: [],
    });
    useLocalRuntimeAgentStore.setState({
      customBots: [
        {
          id: "bot-coder",
          name: "Claude Coder Bot",
          agentId: "claude-code",
          agentName: "Claude Code",
          protocol: "stdio",
          commandOrUrl: "claude",
          role: "executor",
          status: "active",
          createdAt: "2026-12-26T00:00:00Z",
        },
      ],
    });
    useComputerUseStore.setState({
      policy: {
        enabled: false,
        mode: "window",
        targetTitle: "",
        requireApprovalForActions: true,
        maxActionsPerRun: 20,
      },
      history: [],
    });
  });

  it("orchestrates WorkItem -> Contract -> Worktree/Canvas -> Agent -> Human Gate -> Inbox -> No-Self-Approval -> Resume -> Done", async () => {
    const wiId = useStore.getState().addWorkItem({
      tenant_id: "ten-1",
      project_id: "prj-lg",
      title: "串联全平台 LangGraph 闭环",
      kind: "task",
      status: "todo",
      priority: "p0",
      reporter_id: "usr-human",
    });
    const wi = useStore.getState().workItems.find((w) => w.id === wiId)!;
    const graph = buildWorkItemLangGraph(wi, {
      botId: "bot-coder",
      agentId: "claude-code",
      botName: "Claude Coder Bot",
    });

    // 1. Execute up to human_approval interrupt_before
    const interrupted = await executeStarLangGraph({
      graph,
      source: "work_item",
      projectId: wi.project_id,
      workItemId: wi.id,
      workItemKey: wi.key,
      executorActorId: "bot-coder",
      adapters: {
        skipRemoteSync: true,
        agentExecutor: async () => ({
          ok: true,
          reply: "Implemented feature and ran unit tests cleanly.",
          durationMs: 280,
        }),
      },
    });

    expect(interrupted.status).toBe("interrupted");
    expect(interrupted.activeNodeId).toBe("human_approval");
    expect(interrupted.governanceProfile).toBe("enterprise"); // p0 -> high risk -> enterprise
    expect(interrupted.branchName).toBe("feat/star-1");

    // WorkItem must be in `review` (NEVER self-approved to `done`) and Canvas synced
    const storeMid = useStore.getState();
    const midWi = storeMid.workItems.find((w) => w.id === wiId)!;
    expect(midWi.status).toBe("review");
    expect(midWi.branch_name).toBe("feat/star-1");
    expect(storeMid.worktrees.some((wt) => wt.branch === "feat/star-1")).toBe(true);
    expect(storeMid.canvases.some((c) => c.ref_id === "prj-lg")).toBe(true);

    // 2. Actionable Inbox must expose the interrupted LangGraph thread cleanly
    const inboxEntries = buildWorkspaceInboxFeed({
      cloudItems: [],
      workItems: storeMid.workItems,
      pullRequests: storeMid.pullRequests,
      notifications: storeMid.notifications,
      auditEvents: storeMid.auditEvents,
      comments: storeMid.comments,
      localReadIds: new Set(),
      interruptedThreads: Object.values(useLangGraphRuntimeStore.getState().threads),
    });
    const lgInboxItem = inboxEntries.find((e) => e.langGraphThreadId === interrupted.threadId);
    expect(lgInboxItem).toBeDefined();
    expect(lgInboxItem?.category).toBe("review");

    // 3. Separation of Duties: executor bot attempting self-approval MUST be denied & audited
    const selfApprove = await resumeStarLangGraphThread(interrupted.threadId, {
      decision: "approve",
      approverId: "bot-coder",
      adapters: { skipRemoteSync: true },
    });
    expect(selfApprove.ok).toBe(false);
    expect(selfApprove.error).toContain("禁止自批");
    expect(
      useStore.getState().auditEvents.some((ev) => ev.action === "langgraph.self_approval_denied"),
    ).toBe(true);

    // 4. Independent human reviewer approves -> resumes from human_approval -> finalize_delivery -> done
    const resumed = await resumeStarLangGraphThread(interrupted.threadId, {
      decision: "approve",
      approverId: "usr-human",
      adapters: { skipRemoteSync: true },
    });
    expect(resumed.ok).toBe(true);
    expect(resumed.thread?.status).toBe("completed");
    expect(resumed.thread?.approvedBy).toBe("usr-human");
    // Original createdAt must be preserved across resume
    expect(resumed.thread?.createdAt).toBe(interrupted.createdAt);

    const finalWi = useStore.getState().workItems.find((w) => w.id === wiId)!;
    expect(finalWi.status).toBe("done");
    expect(
      useStore.getState().auditEvents.some((ev) => ev.action === "langgraph.delivery_completed"),
    ).toBe(true);
  });

  it("blocks WorkItem and records audit when human reviewer rejects interrupted thread", async () => {
    const wiId = useStore.getState().addWorkItem({
      tenant_id: "ten-1",
      project_id: "prj-lg",
      title: "验证驳回路径",
      kind: "bug",
      status: "todo",
      priority: "p1",
      reporter_id: "usr-human",
    });
    const wi = useStore.getState().workItems.find((w) => w.id === wiId)!;
    const graph = buildWorkItemLangGraph(wi, { botId: "bot-coder", agentId: "claude-code" });

    const interrupted = await executeStarLangGraph({
      graph,
      source: "work_item",
      projectId: wi.project_id,
      workItemId: wi.id,
      workItemKey: wi.key,
      executorActorId: "bot-coder",
      adapters: {
        skipRemoteSync: true,
        agentExecutor: async () => ({ ok: true, reply: "patch ready", durationMs: 50 }),
      },
    });
    expect(interrupted.status).toBe("interrupted");

    const rejected = await resumeStarLangGraphThread(interrupted.threadId, {
      decision: "reject",
      approverId: "usr-human",
      reason: "缺少边界测试用例",
      adapters: { skipRemoteSync: true },
    });
    expect(rejected.ok).toBe(true);
    expect(rejected.thread?.status).toBe("rejected");
    expect(useStore.getState().workItems.find((w) => w.id === wiId)?.status).toBe("blocked");
  });

  it("enforces fail-closed Computer Use gate inside LangGraph execution", async () => {
    const graph = compileCanvasToLangGraph(
      "c-cu",
      [
        {
          id: "n-cu",
          canvas_id: "c-cu",
          kind: "automation_node",
          x: 0,
          y: 0,
          width: 220,
          height: 82,
          rotation: 0,
          z_index: 1,
          content: {
            text: "桌面操作",
            flow_kind: "agent",
            flow_config: { computerUse: true, computerUseTool: "vmio_mouse_click" },
          },
          locked: false,
          hidden: false,
          created_by: "u-1",
          created_at: "2026-12-26T00:00:00Z",
          updated_at: "2026-12-26T00:00:00Z",
        },
      ],
      [],
    );

    const run = await executeStarLangGraph({
      graph,
      source: "canvas",
      canvasId: "c-cu",
      adapters: { skipRemoteSync: true },
    });
    expect(run.status).toBe("failed");
    expect(run.error).toContain("computer_use_disabled");
  });

  it("really runs an approved desktop action, once, and only with an approval of its own", async () => {
    useComputerUseStore.setState({
      policy: { enabled: true, mode: "window", targetTitle: "Editor", requireApprovalForActions: true, maxActionsPerRun: 5 },
    });
    const node = (config: Record<string, unknown>) =>
      compileCanvasToLangGraph(
        "c-live",
        [
          {
            id: "n-live", canvas_id: "c-live", kind: "automation_node", x: 0, y: 0, width: 220, height: 82, rotation: 0, z_index: 1,
            content: { text: "桌面操作", flow_kind: "agent", flow_config: { computerUse: true, ...config } },
            locked: false, hidden: false, created_by: "u-1",
            created_at: "2026-12-26T00:00:00Z", updated_at: "2026-12-26T00:00:00Z",
          },
        ],
        [],
      );
    const calls: Array<{ tool: string; arguments?: Record<string, unknown>; approvedByHuman?: boolean; workerId?: string }> = [];
    let answer: { ok: boolean; error?: string; code?: string } = { ok: true };
    const adapters = {
      skipRemoteSync: true,
      computerUseExecutor: async (p: (typeof calls)[number]) => {
        calls.push(p);
        return p.tool === "vmio_agent_release" ? { ok: true } : answer;
      },
    };
    const graph = node({ computerUseTool: "vmio_sequence", computerUseArguments: { steps: [] } });

    // Approved for something else: still asks.
    const waiting = await executeStarLangGraph({
      graph, source: "canvas", canvasId: "c-live", adapters, initialStateOverrides: { human_approved: true },
    });
    expect(waiting.status).toBe("interrupted");
    expect(calls).toHaveLength(0);

    const done = await resumeStarLangGraphThread(waiting.threadId, { decision: "approve", approverId: "usr-human", adapters });
    expect(done.thread?.status).toBe("completed");
    expect(calls.map((c) => c.tool)).toEqual(["vmio_sequence", "vmio_agent_release"]);
    expect(calls[0]).toMatchObject({ approvedByHuman: true, workerId: waiting.threadId });
    expect(calls[0].arguments?.idempotency_key).toContain(waiting.threadId);
    expect(done.thread?.state["computer_use_approved:n-live"]).toBe(false);
    expect(useComputerUseStore.getState().history[0]?.outcome).toBe("executed");

    // A failed assertion fails the node instead of passing silently.
    answer = { ok: false, code: "step_failed", error: "step 2 of 2 failed" };
    const again = await executeStarLangGraph({ graph, source: "canvas", canvasId: "c-live", adapters });
    const failed = await resumeStarLangGraphThread(again.threadId, { decision: "approve", approverId: "usr-human", adapters });
    expect(failed.thread?.status).toBe("failed");
    expect(failed.thread?.error).toContain("[step_failed]");
    expect(calls.at(-1)?.tool).toBe("vmio_agent_release");
  });

  it("connects Unified Canvas flow runner human_gate directly into LangGraph runtime store & Inbox", async () => {
    const elements: CanvasElement[] = [
      {
        id: "n-start",
        canvas_id: "c-flow",
        kind: "automation_node",
        x: 60,
        y: 100,
        width: 220,
        height: 82,
        rotation: 0,
        z_index: 1,
        content: { text: "触发器", flow_kind: "trigger" },
        locked: false,
        hidden: false,
        created_by: "u-1",
        created_at: "2026-12-26T00:00:00Z",
        updated_at: "2026-12-26T00:00:00Z",
      },
      {
        id: "n-gate",
        canvas_id: "c-flow",
        kind: "automation_node",
        x: 340,
        y: 100,
        width: 220,
        height: 82,
        rotation: 0,
        z_index: 1,
        content: { text: "上线人工审批门", flow_kind: "human_gate" },
        locked: false,
        hidden: false,
        created_by: "u-1",
        created_at: "2026-12-26T00:00:00Z",
        updated_at: "2026-12-26T00:00:00Z",
      },
      {
        id: "n-ship",
        canvas_id: "c-flow",
        kind: "automation_node",
        x: 620,
        y: 100,
        width: 220,
        height: 82,
        rotation: 0,
        z_index: 1,
        content: { text: "合并发布", flow_kind: "ship" },
        locked: false,
        hidden: false,
        created_by: "u-1",
        created_at: "2026-12-26T00:00:00Z",
        updated_at: "2026-12-26T00:00:00Z",
      },
    ];
    const connectors: CanvasConnector[] = [
      {
        id: "e1",
        canvas_id: "c-flow",
        kind: "dependency",
        from_element_id: "n-start",
        to_element_id: "n-gate",
        from_port: "output",
        to_port: "input",
        routing: "curved",
        arrow_start: false,
        arrow_end: true,
        color: "#a855f7",
        width: 2,
      },
      {
        id: "e2",
        canvas_id: "c-flow",
        kind: "dependency",
        from_element_id: "n-gate",
        to_element_id: "n-ship",
        from_port: "output",
        to_port: "input",
        routing: "curved",
        arrow_start: false,
        arrow_end: true,
        color: "#a855f7",
        width: 2,
      },
    ];

    const res = await executeUnifiedCanvasFlow(elements, connectors, {
      canvasId: "c-flow",
      projectId: "prj-lg",
    });
    expect(res.ok).toBe(true);
    expect(res.interrupted).toBe(true);
    expect(res.threadId).toBeTruthy();

    const storedThread = useLangGraphRuntimeStore.getState().threads[res.threadId!];
    expect(storedThread?.status).toBe("interrupted");
    expect(storedThread?.activeNodeId).toBe("n-gate");

    // Approving from Inbox / Swarm Cockpit completes the remaining canvas `ship` node
    const resumed = await resumeStarLangGraphThread(res.threadId!, {
      decision: "approve",
      approverId: "usr-human",
      adapters: { skipRemoteSync: true },
    });
    expect(resumed.ok).toBe(true);
    expect(resumed.thread?.status).toBe("completed");
    expect(resumed.thread?.checkpoints.some((c) => c.activeNodeId === "n-ship")).toBe(true);
  });

  it("compiles if-else canvas ports (output=true, false=false) and routes True/False accurately without inversion", async () => {
    const cond: CanvasElement = {
      id: "n-cond",
      canvas_id: "c-branch",
      kind: "automation_node",
      x: 0,
      y: 0,
      width: 220,
      height: 82,
      rotation: 0,
      z_index: 1,
      content: {
        text: "条件分支",
        flow_kind: "if-else",
        flow_config: { field: "status", operator: "equals", value: "ok" },
      },
      locked: false,
      hidden: false,
      created_by: "u-1",
      created_at: "2026-12-26T00:00:00Z",
      updated_at: "2026-12-26T00:00:00Z",
    };
    const yesNode: CanvasElement = { ...cond, id: "n-yes", content: { text: "真分支", flow_kind: "verify" } };
    const noNode: CanvasElement = { ...cond, id: "n-no", content: { text: "假分支", flow_kind: "verify" } };
    const edges: CanvasConnector[] = [
      {
        id: "e-true",
        canvas_id: "c-branch",
        kind: "dependency",
        from_element_id: "n-cond",
        to_element_id: "n-yes",
        from_port: "output",
        to_port: "input",
        routing: "curved",
        arrow_start: false,
        arrow_end: true,
        color: "#22c55e",
        width: 2,
      },
      {
        id: "e-false",
        canvas_id: "c-branch",
        kind: "dependency",
        from_element_id: "n-cond",
        to_element_id: "n-no",
        from_port: "false",
        to_port: "input",
        routing: "curved",
        arrow_start: false,
        arrow_end: true,
        color: "#ef4444",
        width: 2,
      },
    ];

    // 1. LangGraph compiled graph routes True -> n-yes (NEVER inverted to n-no)
    const graph = compileCanvasToLangGraph("c-branch", [cond, yesNode, noNode], edges);
    const runTrue = await executeStarLangGraph({
      graph,
      source: "canvas",
      canvasId: "c-branch",
      initialStateOverrides: { status: "ok" },
      adapters: { skipRemoteSync: true },
    });
    expect(runTrue.checkpoints.map((c) => c.activeNodeId)).toEqual(["n-cond", "n-yes"]);

    const runFalse = await executeStarLangGraph({
      graph,
      source: "canvas",
      canvasId: "c-branch",
      initialStateOverrides: { status: "fail" },
      adapters: { skipRemoteSync: true },
    });
    expect(runFalse.checkpoints.map((c) => c.activeNodeId)).toEqual(["n-cond", "n-no"]);

    // 2. Unified Canvas flow runner also skips untaken branch
    const flowTrue = await executeUnifiedCanvasFlow([cond, yesNode, noNode], edges, {
      initialPayload: { status: "ok" },
    });
    expect(flowTrue.steps.map((s) => s.elementId)).toEqual(["n-cond", "n-yes"]);

    const flowFalse = await executeUnifiedCanvasFlow([cond, yesNode, noNode], edges, {
      initialPayload: { status: "fail" },
    });
    expect(flowFalse.steps.map((s) => s.elementId)).toEqual(["n-cond", "n-no"]);
  });
});
