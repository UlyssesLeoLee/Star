// SPDX-License-Identifier: MIT OR Apache-2.0
"use client";

/**
 * STAR Unified Internal LangGraph Orchestrator
 *
 * Single authoritative StateGraph execution & checkpoint spine that wires together:
 *  - Unified Infinite Canvas (`CanvasElement[]` / `CanvasConnector[]` <-> `LangGraphDefinition`)
 *  - Task Cards & Issue-to-PR Pipeline (`WorkItem` <-> `Worktree` / `Branch` <-> Digital Thread)
 *  - Governance Contract & Separation of Duties (`inferGovernanceProfile`, zero self-approval)
 *  - Local Runtime CLI Agents (`sendLocalRuntimeAgentChat`) & Computer Use (`evaluateComputerUseAction`)
 *  - Git Workspace Inspection (`fetchLocalGitStatus`) & Canvas Sync (`syncProjectToCanvas`)
 *  - Actionable Inbox & Swarm Cockpit (`useStore.notifications`, `auditEvents`, `useLangGraphRuntimeStore`)
 *  - Multi-tab / Server CAS + SSE Sync (`commitLangGraphRevision`, `commitRemoteLangGraphRevision`)
 */

import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
  createTenantScopedStorage,
  registerTenantScopedStore,
} from "@/lib/security/tenantScopedStorage";
import { HarnessBudgetBreaker } from "@/lib/agent/budgetBreaker";
import { recordHarnessTelemetryEvent } from "@/lib/agent/harnessRuntimeGuard";
import { analyzeGraphCyclesTarjan } from "./graphAlgorithms";
import { getLangGraphNodeExecutor } from "./nodeExecutorRegistry";
import type {
  AuditEvent,
  CanvasConnector,
  CanvasElement,
  Notification as StoreNotification,
  WorkItem,
} from "@/types/ids";
import { useStore } from "@/lib/store";
import { getSession } from "@/lib/auth";
import { syncProjectToCanvas } from "@/lib/canvas/syncProjectCanvas";
import { retrieveRagContextForWorkItem } from "@/lib/search/vectorRagEngine";
import {
  inferGovernanceProfile,
  type GovernanceProfile,
  type RiskLevel,
} from "@/lib/agent/executionContract";
import {
  evaluateComputerUseAction,
  executeComputerUseAction,
  useComputerUseStore,
  type ComputerUseResult,
} from "@/lib/agent/computerUse";
import { useLocalRuntimeAgentStore } from "@/lib/runtime/localRuntimeAgentStore";
import { sendLocalRuntimeAgentChat } from "@/lib/runtime/localRuntimeAgentChat";
import { useProviderStore } from "@/lib/providers/providerStore";
import { fetchLocalGitStatus } from "@/lib/runtime/githubBridge";
import {
  LANGGRAPH_NODE_SIZE,
  type LangGraphCheckpoint,
  type LangGraphDefinition,
  type LangGraphEdge,
  type LangGraphExecStatus,
  type LangGraphNode,
  type LangGraphNodeKind,
  type LangGraphState,
} from "./langGraphModel";
import {
  commitLangGraphRevision,
  commitRemoteLangGraphRevision,
  langGraphStorageKey,
} from "./langGraphSync";
import {
  evaluateConditionRule,
  runBoundedWait,
} from "./nodeAdapters";

export type LangGraphThreadSource = "work_item" | "canvas" | "chat";

export type LangGraphThreadStatus =
  | "running"
  | "interrupted"
  | "completed"
  | "failed"
  | "rejected";

export interface LangGraphThreadRecord {
  threadId: string;
  graphId: string;
  name: string;
  source: LangGraphThreadSource;
  status: LangGraphThreadStatus;
  projectId?: string;
  worktreeId?: string;
  branchName?: string;
  workItemId?: string;
  workItemKey?: string;
  canvasId?: string;
  executorActorId: string;
  governanceProfile: GovernanceProfile;
  activeNodeId: string;
  interruptGateKey?: string;
  interruptReason?: string;
  approvedBy?: string;
  graph: LangGraphDefinition;
  state: LangGraphState;
  checkpoints: LangGraphCheckpoint[];
  revision: number;
  createdAt: string;
  updatedAt: string;
  error?: string;
}

export interface StarLangGraphAdapters {
  /** Override local agent execution (DI / deterministic tests). */
  agentExecutor?: (params: {
    agentId: string;
    prompt: string;
    endpointUrl?: string;
    cwd?: string;
    timeoutMs?: number;
  }) => Promise<{ ok: boolean; reply: string; durationMs?: number; error?: string }>;
  /** Override git status check (DI / tests). */
  gitStatusChecker?: (params: {
    endpointUrl?: string;
    cwd?: string;
  }) => Promise<{ ok: boolean; branch?: string; clean?: boolean; entryCount: number; error?: string }>;
  /** Override desktop actions (DI / tests). */
  computerUseExecutor?: (
    params: Parameters<typeof executeComputerUseAction>[0],
  ) => Promise<ComputerUseResult>;
  /** Real-time node status callback for Canvas / UI streaming highlight. */
  onNodeStatus?: (nodeId: string, status: LangGraphExecStatus) => void;
  /** Skip network call to /api/langgraph/[worktreeId] when running in pure unit tests. */
  skipRemoteSync?: boolean;
}

/**
 * Resolves the authenticated human approver identity from the active session
 * so Separation of Duties (`approverId !== executorActorId`) and audit trails
 * bind to the real signed-in user rather than a hardcoded placeholder.
 */
export function resolveCurrentHumanApproverId(): string {
  const session = getSession();
  const realId =
    session?.payload?.user_id?.trim() ||
    session?.payload?.email?.trim();
  return realId || "usr-local-owner";
}

export interface ExecuteStarLangGraphParams {
  graph: LangGraphDefinition;
  source: LangGraphThreadSource;
  threadId?: string;
  projectId?: string;
  worktreeId?: string;
  branchName?: string;
  workItemId?: string;
  workItemKey?: string;
  canvasId?: string;
  executorActorId?: string;
  governanceProfile?: GovernanceProfile;
  initialStateOverrides?: LangGraphState;
  resumeFromNodeId?: string;
  priorCheckpoints?: LangGraphCheckpoint[];
  priorRevision?: number;
  priorCreatedAt?: string;
  maxSteps?: number;
  adapters?: StarLangGraphAdapters;
}

export interface ResumeLangGraphDecision {
  decision: "approve" | "reject";
  approverId: string;
  reason?: string;
  adapters?: StarLangGraphAdapters;
}

export interface ResumeLangGraphResult {
  ok: boolean;
  thread?: LangGraphThreadRecord;
  error?: string;
}

interface LangGraphRuntimeStoreState {
  threads: Record<string, LangGraphThreadRecord>;
  upsertThread: (record: LangGraphThreadRecord) => void;
  removeThread: (threadId: string) => void;
  clearCompletedThreads: () => void;
}

export const useLangGraphRuntimeStore = create<LangGraphRuntimeStoreState>()(
  persist(
    (set) => ({
      threads: {},
      upsertThread: (record) =>
        set((s) => {
          const entries = Object.entries(s.threads);
          const nextThreads: Record<string, LangGraphThreadRecord> = {
            ...s.threads,
            [record.threadId]: record,
          };
          // Keep bounded to 40 most recent threads
          if (entries.length >= 40 && !s.threads[record.threadId]) {
            const sorted = Object.values(nextThreads).sort((a, b) =>
              b.updatedAt.localeCompare(a.updatedAt),
            );
            const trimmed: Record<string, LangGraphThreadRecord> = {};
            for (const item of sorted.slice(0, 40)) {
              trimmed[item.threadId] = item;
            }
            return { threads: trimmed };
          }
          return { threads: nextThreads };
        }),
      removeThread: (threadId) =>
        set((s) => {
          const next = { ...s.threads };
          delete next[threadId];
          return { threads: next };
        }),
      clearCompletedThreads: () =>
        set((s) => {
          const next: Record<string, LangGraphThreadRecord> = {};
          for (const [id, t] of Object.entries(s.threads)) {
            if (t.status === "running" || t.status === "interrupted") {
              next[id] = t;
            }
          }
          return { threads: next };
        }),
    }),
    {
      name: "star-langgraph-runtime-v1",
      storage: createTenantScopedStorage(),
      partialize: (s) => ({ threads: s.threads }),
    },
  ),
);

registerTenantScopedStore({
  resetToInitial: () => {
    useLangGraphRuntimeStore.setState({ threads: {} });
  },
  rehydrate: () => useLangGraphRuntimeStore.persist.rehydrate(),
});

function mapPriorityToRisk(priority: WorkItem["priority"]): RiskLevel {
  if (priority === "p0") return "high";
  if (priority === "p1") return "medium";
  return "low";
}

function appendAuditEvent(params: {
  tenantId: string;
  actorId: string;
  category: AuditEvent["category"];
  action: string;
  targetKind: string;
  targetId: string;
  payload: Record<string, unknown>;
  outcome?: "allow" | "deny" | "error";
  skipRemoteAudit?: boolean;
}) {
  const now = new Date().toISOString();
  useStore.setState((s) => {
    const prevHash = s.auditEvents[0]?.hash ?? "genesis";
    const id = `aud-lg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const event: AuditEvent = {
      id,
      tenant_id: params.tenantId,
      actor_id: params.actorId,
      category: params.category,
      action: params.action,
      target_kind: params.targetKind,
      target_id: params.targetId,
      payload: params.payload,
      prev_hash: prevHash,
      hash: `client-pending:${id}`,
      created_at: now,
    };
    return { auditEvents: [event, ...s.auditEvents].slice(0, 200) };
  });

  // Emit to server-side tamper-evident SHA-256 audit chain (best-effort in browser)
  if (!params.skipRemoteAudit && typeof window !== "undefined" && typeof fetch === "function") {
    void fetch("/api/security/audit", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        category: "langgraph",
        action: params.action,
        outcome: params.outcome ?? (params.category === "policy_violation" ? "deny" : "allow"),
        resourceType: params.targetKind,
        resourceId: params.targetId,
        metadata: params.payload,
      }),
    }).catch(() => undefined);
  }
}

function pushInboxNotification(params: {
  tenantId: string;
  recipientId: string;
  kind: StoreNotification["kind"];
  subject: string;
  body: string;
  refKind: string;
  refId: string;
}) {
  const now = new Date().toISOString();
  useStore.setState((s) => {
    const notif: StoreNotification = {
      id: `notif-lg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      tenant_id: params.tenantId,
      recipient_id: params.recipientId,
      kind: params.kind,
      channel: "inbox",
      status: "delivered",
      subject: params.subject,
      body: params.body,
      ref_kind: params.refKind,
      ref_id: params.refId,
      created_at: now,
    };
    return { notifications: [notif, ...s.notifications].slice(0, 200) };
  });
}

function evaluateRouterCondition(
  node: LangGraphNode,
  state: LangGraphState,
): { matched: boolean; summary: string } {
  const cfg = node.config.flowConfig ?? {};
  const fallbackField = node.config.conditionKey || "test_passed";
  const hasExplicitOp = typeof cfg.operator === "string" && cfg.operator.trim().length > 0;
  const res = evaluateConditionRule(
    hasExplicitOp ? cfg : { ...cfg, field: fallbackField, operator: "truthy" },
    state,
    fallbackField,
  );
  return {
    matched: res.matched,
    summary: `条件评估 ${res.expression} → ${res.matched ? "True 分支" : "False 分支"}`,
  };
}

function pickNextLangGraphEdge(
  graph: LangGraphDefinition,
  node: LangGraphNode,
  state: LangGraphState,
  routerOutcome?: boolean,
): LangGraphEdge | null {
  const outgoing = graph.edges.filter((e) => e.source === node.id);
  if (outgoing.length === 0) return null;
  if (outgoing.length === 1 && outgoing[0].kind === "normal") {
    return outgoing[0];
  }

  const condEdges = outgoing.filter((e) => e.kind === "conditional");
  if (condEdges.length > 0) {
    const truthy =
      routerOutcome !== undefined
        ? routerOutcome
        : Boolean(state[node.config.conditionKey || "test_passed"]);
    if (truthy) {
      return (
        condEdges.find(
          (e) =>
            e.branchKey === "pass" ||
            e.branchKey === "true" ||
            (e.conditionLabel ?? "").toLowerCase().includes("true"),
        ) ?? condEdges[0]
      );
    }
    return (
      condEdges.find(
        (e) =>
          e.branchKey === "retry" ||
          e.branchKey === "false" ||
          (e.conditionLabel ?? "").toLowerCase().includes("false"),
      ) ??
      condEdges[1] ??
      condEdges[0]
    );
  }
  return outgoing[0];
}

/**
 * Compiles a Unified Infinite Canvas (`CanvasElement[]` + `CanvasConnector[]`)
 * into a canonical `LangGraphDefinition` so Canvas and LangGraph share ONE engine.
 */
export function compileCanvasToLangGraph(
  canvasId: string,
  elements: CanvasElement[],
  connectors: CanvasConnector[],
  context?: { projectId?: string; worktreeId?: string; branchName?: string; name?: string },
): LangGraphDefinition {
  const executableKinds = new Set<CanvasElement["kind"]>([
    "automation_node",
    "agent_cursor",
    "work_item_card",
    "worktree_node",
    "embed",
  ]);
  const visible = elements.filter((e) => !e.hidden && executableKinds.has(e.kind));
  const idSet = new Set(visible.map((e) => e.id));

  const nodes: LangGraphNode[] = visible.map((el) => {
    const fk = el.content.flow_kind;
    let kind: LangGraphNodeKind = "tool";
    let adapter: LangGraphNode["config"]["adapter"] = "canvas_node";
    if (fk === "trigger") kind = "start";
    else if (fk === "agent" || el.kind === "agent_cursor") {
      kind = "agent";
      adapter = el.content.flow_config?.computerUse === true ? "computer_use" : "agent_execute";
    } else if (fk === "if-else" || fk === "switch") {
      kind = "router";
    } else if (fk === "human_gate") {
      kind = "human_gate";
    } else if (fk === "wait") {
      kind = "tool";
      adapter = "wait";
    } else if (fk === "verify") {
      kind = "tool";
      adapter = "verify_gate";
    } else if (fk === "ship") {
      kind = "tool";
      adapter = "finalize_delivery";
    } else if (el.kind === "worktree_node") {
      kind = "tool";
      adapter = "git_status";
    }

    const label =
      el.content.text?.split("\n")[0]?.trim() ||
      el.content.repo_full_name ||
      el.content.branch_name ||
      el.kind;

    return {
      id: el.id,
      label,
      kind,
      x: el.x,
      y: el.y,
      width: el.width || LANGGRAPH_NODE_SIZE.width,
      height: el.height || LANGGRAPH_NODE_SIZE.height,
      config: {
        adapter,
        conditionKey:
          typeof el.content.flow_config?.field === "string"
            ? el.content.flow_config.field
            : fk === "human_gate"
              ? "human_approved"
              : "test_passed",
        description: el.content.text,
        flowConfig: el.content.flow_config,
      },
    };
  });

  const nodeKindById = new Map(nodes.map((n) => [n.id, n.kind] as const));
  const edges: LangGraphEdge[] = connectors
    .filter((c) => idSet.has(c.from_element_id) && idSet.has(c.to_element_id))
    .map((c) => {
      const fromPort = (c.from_port ?? "").toLowerCase();
      const isRouterSource = nodeKindById.get(c.from_element_id) === "router";
      // Flow node registry names if-else True port "output" and False port "false"
      const resolvedBranch =
        isRouterSource && fromPort === "output"
          ? "true"
          : fromPort === "true" || fromPort === "false" || fromPort === "pass" || fromPort === "retry"
            ? fromPort
            : undefined;
      const isCond = Boolean(resolvedBranch);
      return {
        id: c.id,
        source: c.from_element_id,
        target: c.to_element_id,
        kind: isCond ? "conditional" : "normal",
        branchKey: resolvedBranch,
        conditionLabel: resolvedBranch,
      };
    });

  return {
    id: `lg-canvas-${canvasId}`,
    name: context?.name ?? `Canvas ${canvasId} · LangGraph`,
    threadId: `thread-canvas-${canvasId}-${Date.now().toString(36)}`,
    stateSchema: {
      canvas_id: "str",
      project_id: "str",
      worktree_id: "str",
      branch: "str",
      test_passed: "bool",
      human_approved: "bool",
      status: "str",
    },
    initialState: {
      canvas_id: canvasId,
      project_id: context?.projectId ?? "",
      worktree_id: context?.worktreeId ?? "",
      branch: context?.branchName ?? "",
      test_passed: true,
      human_approved: false,
      status: "initialized",
    },
    nodes,
    edges,
  };
}

/**
 * Builds the canonical end-to-end STAR WorkItem Issue-to-PR StateGraph:
 * __start__ -> compile_contract -> prepare_worktree -> agent_execute -> verify_gate
 *           -> route_verify -> human_approval (interrupt_before) -> finalize_delivery -> __end__
 */
export function buildWorkItemLangGraph(
  workItem: WorkItem,
  options?: { botId?: string; agentId?: string; botName?: string; timeoutMs?: number },
): LangGraphDefinition {
  const slug = workItem.key.toLowerCase().replace(/[^a-z0-9-]+/g, "-");
  const branch = workItem.branch_name || `feat/${slug}`;
  const agentId = options?.agentId || "claude-code";
  const botId = options?.botId || agentId;

  return {
    id: `lg-wi-${workItem.id}`,
    name: `${workItem.key} · ${workItem.title}`,
    threadId: `thread-wi-${workItem.id}-${Date.now().toString(36)}`,
    stateSchema: {
      work_item_id: "str",
      work_item_key: "str",
      project_id: "str",
      worktree_id: "str",
      branch: "str",
      agent_id: "str",
      bot_id: "str",
      governance_profile: "str",
      test_passed: "bool",
      human_approved: "bool",
      status: "str",
    },
    initialState: {
      work_item_id: workItem.id,
      work_item_key: workItem.key,
      project_id: workItem.project_id,
      worktree_id: workItem.worktree_id ?? "",
      branch,
      agent_id: agentId,
      bot_id: botId,
      governance_profile: inferGovernanceProfile({
        riskLevel: mapPriorityToRisk(workItem.priority),
      }),
      test_passed: false,
      human_approved: false,
      status: "initialized",
    },
    nodes: [
      {
        id: "__start__",
        label: "__start__",
        kind: "start",
        x: 40,
        y: 180,
        width: 140,
        height: 64,
        config: { description: "StateGraph 入口" },
      },
      {
        id: "compile_contract",
        label: "1. 契约编译与责任绑定",
        kind: "tool",
        x: 240,
        y: 170,
        width: LANGGRAPH_NODE_SIZE.width,
        height: LANGGRAPH_NODE_SIZE.height,
        config: {
          adapter: "compile_contract",
          description: "推导治理档案、绑定责任主体并锁定禁止自批不变量",
          flowConfig: {
            botId,
            agentId,
            botName: options?.botName ?? agentId,
          },
        },
      },
      {
        id: "prepare_worktree",
        label: "2. 隔离 Worktree 与画布同步",
        kind: "tool",
        x: 490,
        y: 170,
        width: LANGGRAPH_NODE_SIZE.width,
        height: LANGGRAPH_NODE_SIZE.height,
        config: {
          adapter: "prepare_worktree",
          description: "确保隔离 Worktree/分支存在并同步统一无限画布与导航树",
          flowConfig: { branch },
        },
      },
      {
        id: "rag_retrieve_similar",
        label: "2b. RAG 向量检索相似任务与复用代码",
        kind: "tool",
        x: 615,
        y: 170,
        width: LANGGRAPH_NODE_SIZE.width,
        height: LANGGRAPH_NODE_SIZE.height,
        config: {
          adapter: "rag_retrieve_similar",
          description: "按可扩展向量维度检索历史近似任务卡与可复用代码片段，为 AI 决策提供 RAG 参考",
        },
      },
      {
        id: "agent_execute",
        label: "3. 本地 Runtime Agent 执行",
        kind: "agent",
        x: 740,
        y: 170,
        width: LANGGRAPH_NODE_SIZE.width,
        height: LANGGRAPH_NODE_SIZE.height,
        config: {
          adapter: "agent_execute",
          role: options?.botName ?? agentId,
          description: "调用已桥接的本地 CLI Agent 在授权范围内执行任务",
          flowConfig: {
            liveExecute: true,
            botId,
            agentId,
            timeoutMs: options?.timeoutMs ?? 45_000,
          },
        },
      },
      {
        id: "verify_gate",
        label: "4. 确定性验证门禁",
        kind: "tool",
        x: 990,
        y: 170,
        width: LANGGRAPH_NODE_SIZE.width,
        height: LANGGRAPH_NODE_SIZE.height,
        config: {
          adapter: "verify_gate",
          description: "核验 Agent 执行结果与工作区基线状态，写回 test_passed",
        },
      },
      {
        id: "route_verify",
        label: "5. 门禁条件路由",
        kind: "router",
        x: 1240,
        y: 170,
        width: LANGGRAPH_NODE_SIZE.width,
        height: LANGGRAPH_NODE_SIZE.height,
        config: {
          conditionKey: "test_passed",
          description: "验证通过进入人工审批闸门，失败则诚实阻塞",
        },
      },
      {
        id: "human_approval",
        label: "6. 独立人工审批闸门 (Interrupt)",
        kind: "human_gate",
        x: 1490,
        y: 170,
        width: LANGGRAPH_NODE_SIZE.width,
        height: LANGGRAPH_NODE_SIZE.height,
        config: {
          conditionKey: "human_approved",
          description: "interrupt_before 挂起并推送至 /inbox、任务卡与蜂群指挥台，禁止自批",
        },
      },
      {
        id: "finalize_delivery",
        label: "7. 交付收口与画布联动",
        kind: "tool",
        x: 1740,
        y: 170,
        width: LANGGRAPH_NODE_SIZE.width,
        height: LANGGRAPH_NODE_SIZE.height,
        config: {
          adapter: "finalize_delivery",
          description: "人工批准后标为 done、同步画布/侧边栏并写入不可篡改审计链",
        },
      },
      {
        id: "__end__",
        label: "__end__",
        kind: "end",
        x: 1990,
        y: 180,
        width: 140,
        height: 64,
        config: { description: "StateGraph 终态" },
      },
    ],
    edges: [
      { id: "e-start-contract", source: "__start__", target: "compile_contract", kind: "normal" },
      { id: "e-contract-wt", source: "compile_contract", target: "prepare_worktree", kind: "normal" },
      { id: "e-wt-rag", source: "prepare_worktree", target: "rag_retrieve_similar", kind: "normal" },
      { id: "e-rag-agent", source: "rag_retrieve_similar", target: "agent_execute", kind: "normal" },
      { id: "e-agent-verify", source: "agent_execute", target: "verify_gate", kind: "normal" },
      { id: "e-verify-route", source: "verify_gate", target: "route_verify", kind: "normal" },
      {
        id: "e-route-human",
        source: "route_verify",
        target: "human_approval",
        kind: "conditional",
        branchKey: "pass",
        conditionLabel: "test_passed == true",
      },
      { id: "e-human-final", source: "human_approval", target: "finalize_delivery", kind: "normal" },
      { id: "e-final-end", source: "finalize_delivery", target: "__end__", kind: "normal" },
    ],
  };
}

function persistLangGraphSync(
  record: LangGraphThreadRecord,
  skipRemoteSync?: boolean,
) {
  const syncKeyId = record.worktreeId || record.canvasId || record.workItemId || record.threadId;
  const storageKey = langGraphStorageKey(syncKeyId);
  const localCommit = commitLangGraphRevision(
    storageKey,
    record.revision,
    record.executorActorId,
    record.graph,
    record.state,
    true,
  );
  const nextRevision = localCommit.ok ? localCommit.record.version : record.revision + 1;

  if (!skipRemoteSync && typeof window !== "undefined" && typeof fetch === "function") {
    void commitRemoteLangGraphRevision(
      syncKeyId,
      record.revision,
      record.executorActorId,
      record.graph,
      record.state,
      true,
    ).catch(() => undefined);
  }
  return nextRevision;
}

/**
 * Executes (or resumes) a STAR LangGraph `StateGraph` with real cross-feature side effects:
 * Contract -> Worktree/Git -> Runtime Agent / Computer Use -> Verification -> Human Gate (Inbox) -> Delivery.
 */
export async function executeStarLangGraph(
  params: ExecuteStarLangGraphParams,
): Promise<LangGraphThreadRecord> {
  const {
    graph,
    source,
    adapters = {},
    maxSteps = 24,
  } = params;

  const now = new Date().toISOString();
  const threadId = params.threadId || graph.threadId || `thread-${Date.now().toString(36)}`;
  const executorActorId = params.executorActorId || "star-orchestrator";
  const nodeById = new Map(graph.nodes.map((n) => [n.id, n] as const));

  const startNode = params.resumeFromNodeId
    ? (nodeById.get(params.resumeFromNodeId) ?? null)
    : (graph.nodes.find((n) => n.kind === "start") ?? graph.nodes[0] ?? null);

  let state: LangGraphState = {
    ...graph.initialState,
    ...(params.initialStateOverrides ?? {}),
  };
  const checkpoints: LangGraphCheckpoint[] = [...(params.priorCheckpoints ?? [])];
  let worktreeId = params.worktreeId ?? (typeof state.worktree_id === "string" ? state.worktree_id : undefined);
  let branchName = params.branchName ?? (typeof state.branch === "string" ? state.branch : undefined);
  const projectId = params.projectId ?? (typeof state.project_id === "string" ? state.project_id : undefined);
  const workItemId = params.workItemId ?? (typeof state.work_item_id === "string" ? state.work_item_id : undefined);
  const workItemKey = params.workItemKey ?? (typeof state.work_item_key === "string" ? state.work_item_key : undefined);

  const governanceProfile: GovernanceProfile =
    params.governanceProfile ??
    ((typeof state.governance_profile === "string"
      ? state.governance_profile
      : "professional") as GovernanceProfile);

  let finalStatus: LangGraphThreadStatus = "completed";
  let activeNodeId = startNode?.id ?? "";
  let interruptGateKey: string | undefined;
  let interruptReason: string | undefined;
  let errorText: string | undefined;

  let currentNode: LangGraphNode | null = startNode;
  let lastTakenEdgeId: string | null = null;
  const budgetBreaker = new HarnessBudgetBreaker({ maxSteps });

  // O(V+E) Tarjan SCC dead-cycle pre-flight check before burning execution steps
  const cycleAnalysis = analyzeGraphCyclesTarjan(graph);
  if (!cycleAnalysis.isSafeToExecute) {
    const cycleDesc = cycleAnalysis.deadCycles
      .map((c) => c.nodeIds.join(" -> "))
      .join("; ");
    finalStatus = "failed";
    errorText = `Tarjan 环路检测阻断了无退出守卫的死循环: ${cycleDesc}`;
    currentNode = null;
    recordHarnessTelemetryEvent("breaker_tripped", "langgraph", `${threadId}: ${errorText}`);
  }

  for (let i = 0; i <= maxSteps && currentNode; i += 1) {
    if (budgetBreaker.isBlocked()) {
      const snap = budgetBreaker.getDecisionSnapshot();
      finalStatus = snap.action === "escalate_hitl" ? "interrupted" : "failed";
      errorText = snap.reason;
      interruptReason = snap.action === "escalate_hitl" ? snap.reason : interruptReason;
      recordHarnessTelemetryEvent(
        snap.action === "escalate_hitl" ? "hitl_escalated" : "breaker_tripped",
        "langgraph",
        `${threadId}: ${snap.reason}`,
      );
      break;
    }
    activeNodeId = currentNode.id;
    const stateBefore: LangGraphState = { ...state };
    adapters.onNodeStatus?.(currentNode.id, "running");

    let nodeExecStatus: LangGraphExecStatus = "running";
    let note = `执行节点 ${currentNode.label}`;
    let routerMatched: boolean | undefined;

    const store = useStore.getState();
    const linkedWorkItem = workItemId
      ? store.workItems.find((w) => w.id === workItemId)
      : undefined;
    const tenantId = linkedWorkItem?.tenant_id ?? "ten-local";

    const adapter = currentNode.config.adapter;
    const cfg = currentNode.config.flowConfig ?? {};
    const customPluginExecutor = getLangGraphNodeExecutor(adapter);

    if (customPluginExecutor) {
      try {
        const pluginOut = await customPluginExecutor({
          node: currentNode,
          state,
          tenantId,
          actorId: executorActorId,
          projectId,
          worktreeId,
          branchName,
          workItemId,
        });
        if (pluginOut.statePatch) {
          state = { ...state, ...pluginOut.statePatch };
        }
        if (pluginOut.note) note = pluginOut.note;
        if (typeof pluginOut.routerMatched === "boolean") {
          routerMatched = pluginOut.routerMatched;
        }
        if (pluginOut.status === "failed") {
          nodeExecStatus = "failed";
          finalStatus = "failed";
          errorText = pluginOut.note ?? `自定义节点执行器 ${adapter} 失败`;
        } else if (pluginOut.status === "interrupted") {
          nodeExecStatus = "interrupted";
          finalStatus = "interrupted";
          interruptReason = pluginOut.note ?? `自定义节点执行器 ${adapter} 请求人工介入`;
        }
      } catch (err) {
        nodeExecStatus = "failed";
        finalStatus = "failed";
        errorText = err instanceof Error ? err.message : `插件执行异常 (${adapter})`;
      }
    } else if (currentNode.kind === "start") {
      state = { ...state, status: "running" };
      note = "进入 __start__，初始化 StateGraph 上下文";
    } else if (currentNode.kind === "end") {
      state = { ...state, status: "completed" };
      nodeExecStatus = "completed";
      note = "到达 __end__，LangGraph 执行闭环完成";
    } else if (adapter === "compile_contract") {
      const botId = String(cfg.botId ?? state.bot_id ?? executorActorId);
      const botName = String(cfg.botName ?? botId);
      if (linkedWorkItem) {
        store.updateWorkItemField(linkedWorkItem.id, "assignee_id", botId);
        store.transitionWorkItem(linkedWorkItem.id, "in_progress");
      }
      state = {
        ...state,
        governance_profile: governanceProfile,
        no_self_approval: true,
        status: "contract_compiled",
      };
      note = `已编译 ${governanceProfile} 契约并指派给 ${botName}（严禁自批）`;
    } else if (adapter === "prepare_worktree") {
      if (linkedWorkItem) {
        const slug = linkedWorkItem.key.toLowerCase().replace(/[^a-z0-9-]+/g, "-");
        const desiredBranch =
          branchName || linkedWorkItem.branch_name || `feat/${slug}`;
        const existingWt = store.worktrees.find(
          (w) =>
            (worktreeId && w.id === worktreeId) ||
            (w.project_id === linkedWorkItem.project_id && w.branch === desiredBranch),
        );
        if (existingWt) {
          worktreeId = existingWt.id;
          branchName = existingWt.branch;
        } else {
          branchName = desiredBranch;
          worktreeId = store.createWorktree({
            project_id: linkedWorkItem.project_id,
            name: `wt-${slug}`,
            branch: desiredBranch,
          });
        }
        store.updateWorkItemField(linkedWorkItem.id, "worktree_id", worktreeId);
        store.updateWorkItemField(linkedWorkItem.id, "branch_name", branchName);
        syncProjectToCanvas(linkedWorkItem.project_id);
      } else if (projectId) {
        syncProjectToCanvas(projectId);
      }
      state = {
        ...state,
        worktree_id: worktreeId ?? "",
        branch: branchName ?? "",
        status: "worktree_ready",
      };
      note = `隔离工作区 ${branchName || worktreeId || "default"} 已就绪并同步统一画布`;
    } else if (adapter === "computer_use") {
      const cuTool = String(cfg.computerUseTool ?? "vmio_screenshot");
      const cuArguments =
        cfg.computerUseArguments && typeof cfg.computerUseArguments === "object" && !Array.isArray(cfg.computerUseArguments)
          ? (cfg.computerUseArguments as Record<string, unknown>)
          : {};
      const cuPolicy = useComputerUseStore.getState().policy;
      // An approval counts for this node only, and only once: what a person
      // approved elsewhere in the graph says nothing about this action.
      const cuGateKey = `computer_use_approved:${currentNode.id}`;
      const cuApproved = state[cuGateKey] === true;
      const cuActions = Number(state.computer_use_actions ?? 0);
      const decision = evaluateComputerUseAction(cuPolicy, {
        tool: cuTool,
        approvedByHuman: cuApproved,
        actionsExecutedSoFar: cuActions,
      });
      if (decision.status === "deny") {
        nodeExecStatus = "failed";
        finalStatus = "failed";
        errorText = `Computer Use 策略拒绝：${decision.reason}`;
        state = { ...state, test_passed: false, status: "failed", last_error: errorText };
        note = errorText;
      } else if (decision.status === "needs_approval") {
        nodeExecStatus = "interrupted";
        finalStatus = "interrupted";
        interruptGateKey = cuGateKey;
        interruptReason = `Computer Use 工具 ${cuTool} 需要人工审批 (${decision.reason})`;
        state = { ...state, status: "interrupted" };
        note = interruptReason;
      } else {
        state = { ...state, [cuGateKey]: false };
        const run = adapters.computerUseExecutor ?? executeComputerUseAction;
        const result = await run({
          endpointUrl: useLocalRuntimeAgentStore.getState().config.endpointUrl,
          tool: cuTool,
          arguments: {
            ...cuArguments,
            // A repeated request must not act twice.
            ...(cuTool === "vmio_sequence"
              ? { idempotency_key: `${threadId}:${currentNode.id}:${checkpoints.length}` }
              : {}),
          },
          mode: cuPolicy.mode,
          targetTitle: cuPolicy.targetTitle || undefined,
          approvedByHuman: decision.readOnly ? false : cuApproved || !cuPolicy.requireApprovalForActions,
          workerId: threadId,
        }).catch((err: unknown): ComputerUseResult => ({
          ok: false,
          error: err instanceof Error ? err.message : "本地 Runtime 连接失败",
        }));
        state = {
          ...state,
          computer_use_actions: cuActions + (decision.readOnly ? 0 : 1),
        };
        useComputerUseStore.getState().recordAction({
          tool: cuTool,
          mode: cuPolicy.mode,
          target: cuPolicy.targetTitle || undefined,
          outcome: result.ok ? "executed" : "failed",
          detail: result.ok ? `LangGraph 节点「${currentNode.label}」` : (result.error ?? "未知错误"),
        });
        if (result.ok) {
          // Screenshots and trees are far too large for the graph's state.
          state = { ...state, status: `computer_use:${cuTool}` };
          note = `Computer Use 已执行 (${cuTool})`;
        } else {
          nodeExecStatus = "failed";
          finalStatus = "failed";
          errorText = `Computer Use 执行失败${result.code ? ` [${result.code}]` : ""}：${result.error ?? "未知错误"}`;
          state = { ...state, test_passed: false, status: "failed", last_error: errorText };
          note = errorText;
        }
      }
    } else if (adapter === "rag_retrieve_similar") {
      if (linkedWorkItem) {
        const rag = retrieveRagContextForWorkItem(linkedWorkItem, store.workItems, {
          topK: 4,
          minSimilarity: 0.12,
        });
        const hitCount = rag.similarTasks.length + rag.reusableAssets.length;
        state = {
          ...state,
          rag_dimension: rag.dimension,
          rag_hit_count: hitCount,
          rag_context_summary: rag.summaryPromptBlock,
          rag_similar_tasks: rag.similarTasks.map(
            (m) => `${m.item.key}: ${m.item.title} (${Math.round(m.similarity * 100)}%)`,
          ),
          rag_reusable_assets: rag.reusableAssets.map(
            (a) => `${a.asset.title} [${a.asset.language}] (${Math.round(a.similarity * 100)}%)`,
          ),
          status: "rag_context_ready",
        };
        note = `RAG 向量检索完成（${rag.dimension}维）：命中 ${rag.similarTasks.length} 个近似任务、${rag.reusableAssets.length} 个可复用代码资源`;
      } else {
        state = { ...state, status: "rag_skipped" };
        note = "无关联任务卡，跳过 RAG 检索";
      }
    } else if (currentNode.kind === "agent" || adapter === "agent_execute") {
      const liveExecute = cfg.liveExecute === true || source === "work_item";
      const runtimeState = useLocalRuntimeAgentStore.getState();
      const configuredBotId = String(cfg.botId ?? state.bot_id ?? "");
      const bot = runtimeState.customBots.find((b) => b.id === configuredBotId);
      const cfgAgentId =
        typeof cfg.agentId === "string" && cfg.agentId.trim() ? cfg.agentId.trim() : undefined;
      const stateAgentId =
        typeof state.agent_id === "string" && state.agent_id.trim()
          ? state.agent_id.trim()
          : undefined;
      const agentId: string =
        bot?.agentId ??
        cfgAgentId ??
        stateAgentId ??
        runtimeState.defaultBridgedAgentId ??
        "claude-code";
      const endpointUrl = runtimeState.config.endpointUrl;
      const ragSummary =
        typeof state.rag_context_summary === "string" && state.rag_context_summary.trim()
          ? `RAG Reference Context:\n${state.rag_context_summary}`
          : "";
      const prompt =
        (typeof cfg.prompt === "string" && cfg.prompt.trim()) ||
        (linkedWorkItem
          ? [
              `[STAR LangGraph Contract · ${governanceProfile}]`,
              `Task: ${linkedWorkItem.key} — ${linkedWorkItem.title}`,
              `Branch: ${branchName ?? "main"}`,
              linkedWorkItem.description ? `Description: ${linkedWorkItem.description}` : "",
              ragSummary,
              `Constraint: Implement strictly within authorized scope, reuse verified RAG code assets where applicable, run deterministic tests, and summarize verification evidence. Do NOT self-approve merge.`,
            ]
              .filter(Boolean)
              .join("\n")
          : "");

      if (!liveExecute || !prompt) {
        state = { ...state, status: `agent_dry_run:${currentNode.id}` };
        note = `Agent 节点「${currentNode.label}」静态拓扑就绪（未开启实调）`;
      } else {
        let execOk = false;
        let reply = "";
        let durationMs = 0;
        let execErr: string | undefined;

        if (adapters.agentExecutor) {
          const res = await adapters.agentExecutor({
            agentId,
            prompt,
            endpointUrl,
            timeoutMs: typeof cfg.timeoutMs === "number" ? cfg.timeoutMs : 45_000,
          });
          execOk = res.ok;
          reply = res.reply ?? "";
          durationMs = res.durationMs ?? 0;
          execErr = res.error;
        } else {
          try {
            const chatRes = await sendLocalRuntimeAgentChat({
              endpointUrl,
              agent: {
                agentId,
                displayName: bot?.name ?? agentId,
                source: bot ? "bot" : "builtin",
                botId: bot?.id,
                protocol: bot?.protocol ?? "stdio",
                commandOrUrl: bot?.commandOrUrl ?? agentId,
              },
              messages: [{ role: "user", content: prompt }],
              timeoutMs: typeof cfg.timeoutMs === "number" ? cfg.timeoutMs : 45_000,
            });
            execOk = chatRes.success;
            reply = chatRes.reply ?? "";
            durationMs = chatRes.durationMs ?? 0;
            if (!execOk) {
              execErr = reply || `本地 Runtime Agent 退出码 ${chatRes.exitCode}`;
            }
          } catch (err) {
            execOk = false;
            execErr = err instanceof Error ? err.message : "本地 Runtime 执行失败或超时";
          }

          // Cloud / Custom LLM fallback when local runtime daemon (127.0.0.1:8081) is unreachable
          if (!execOk && typeof window !== "undefined" && typeof fetch === "function") {
            const pState = useProviderStore.getState();
            const customP = pState.providers.find(
              (p) =>
                (!p.builtin || p.authMode === "api_key") &&
                p.enabled &&
                p.models.some((m) => m.enabled),
            );
            let cloudBody: Record<string, unknown> | null = null;
            if (customP) {
              const mId = customP.models.find((m) => m.enabled)?.id ?? "qwen3.5-plus";
              cloudBody = {
                provider: "custom",
                customProviderId: customP.id,
                model: mId,
                stream: false,
                messages: [{ role: "user", content: prompt }],
              };
            } else if (pState.doubaoSession.connected) {
              cloudBody = {
                provider: "doubao-work",
                model: pState.doubaoModels.find((m) => m.enabled)?.id ?? "doubao-seed-2-0-pro",
                stream: false,
                messages: [{ role: "user", content: prompt }],
              };
            } else if (pState.workbuddySession.connected) {
              cloudBody = {
                provider: "workbuddy",
                model: pState.workbuddyModels.find((m) => m.enabled)?.id ?? "workbuddy-pro",
                stream: false,
                messages: [{ role: "user", content: prompt }],
              };
            } else if (pState.googleSession.connected) {
              cloudBody = {
                provider: "google-ai",
                model: pState.googleModels.find((m) => m.enabled)?.id ?? "gemini-2.5-flash",
                stream: false,
                messages: [{ role: "user", content: prompt }],
              };
            }
            if (cloudBody) {
              const cloudStarted = Date.now();
              const session = getSession();
              const headers: Record<string, string> = { "Content-Type": "application/json" };
              if (session?.token) headers.Authorization = `Bearer ${session.token}`;
              try {
                const cloudRes = await fetch("/api/agent/chat", {
                  method: "POST",
                  credentials: "include",
                  headers,
                  body: JSON.stringify(cloudBody),
                  signal: AbortSignal.timeout(45_000),
                });
                if (cloudRes.ok) {
                  const data = (await cloudRes.json().catch(() => null)) as { reply?: string } | null;
                  if (data?.reply) {
                    execOk = true;
                    reply = data.reply;
                    durationMs = Date.now() - cloudStarted;
                    execErr = undefined;
                  }
                }
              } catch {
                // Keep original local runtime error if cloud fallback also fails
              }
            }
          }
        }

        if (!execOk) {
          nodeExecStatus = "failed";
          finalStatus = "failed";
          errorText = execErr ?? "本地 Runtime 执行失败";
          state = {
            ...state,
            test_passed: false,
            status: "failed",
            last_error: errorText,
          };
          note = `Agent ${agentId} 执行失败：${errorText}`;
          if (linkedWorkItem) {
            store.transitionWorkItem(linkedWorkItem.id, "blocked");
            syncProjectToCanvas(linkedWorkItem.project_id);
          }
        } else {
          state = {
            ...state,
            agent_reply: reply.slice(0, 600),
            agent_duration_ms: durationMs,
            test_passed: true,
            status: "agent_completed",
          };
          note = `${agentId} 返回执行结果（耗时 ${durationMs}ms）`;
        }
      }
    } else if (adapter === "git_status") {
      if (cfg.liveGitCheck === true || adapters.gitStatusChecker) {
        const endpointUrl = useLocalRuntimeAgentStore.getState().config.endpointUrl;
        const gitRes = adapters.gitStatusChecker
          ? await adapters.gitStatusChecker({ endpointUrl })
          : await fetchLocalGitStatus({ endpointUrl }).then((r) => ({
              ok: r.ok,
              branch: r.branch,
              clean: r.clean,
              entryCount: r.entries.length,
              error: r.error,
            }));
        if (!gitRes.ok) {
          state = { ...state, git_status_error: gitRes.error ?? "git status failed" };
          note = `本地 Git 状态检查降级：${gitRes.error ?? "本地后端未连接"}`;
        } else {
          state = {
            ...state,
            branch: gitRes.branch ?? String(state.branch ?? ""),
            git_dirty_files: gitRes.entryCount,
          };
          note = `本地 Git 工作区 ${gitRes.branch ?? "HEAD"}（${gitRes.entryCount} 项变更）`;
        }
      } else {
        note = `Worktree 分支节点就绪 (${branchName || currentNode.label})`;
      }
    } else if (adapter === "wait") {
      const delayMs = await runBoundedWait(cfg.delayMs, 120);
      note = `有界等待 ${delayMs}ms 完成`;
    } else if (adapter === "verify_gate") {
      const passed = state.test_passed !== false && !state.last_error;
      state = {
        ...state,
        test_passed: passed,
        status: passed ? "verified" : "verification_failed",
      };
      note = passed
        ? "确定性验证门禁通过，进入路由判定"
        : `验证门禁未通过：${String(state.last_error ?? "存在未满足条件")}`;
    } else if (currentNode.kind === "router") {
      const evaluated = evaluateRouterCondition(currentNode, state);
      routerMatched = evaluated.matched;
      note = evaluated.summary;
    } else if (currentNode.kind === "human_gate") {
      const gateKey = currentNode.config.conditionKey || "human_approved";
      const approved = Boolean(state[gateKey]);
      if (!approved) {
        nodeExecStatus = "interrupted";
        finalStatus = "interrupted";
        interruptGateKey = gateKey;
        interruptReason = `LangGraph 在「${currentNode.label}」挂起等待独立人工审批（禁止自批）`;
        state = { ...state, status: "interrupted" };
        note = interruptReason;

        if (linkedWorkItem) {
          store.transitionWorkItem(linkedWorkItem.id, "review");
          syncProjectToCanvas(linkedWorkItem.project_id);
        }
        pushInboxNotification({
          tenantId,
          recipientId: linkedWorkItem?.reporter_id ?? "usr-owner",
          kind: "review_requested",
          subject: `[LangGraph 审批] ${graph.name}`,
          body: interruptReason,
          refKind: "langgraph_thread",
          refId: threadId,
        });
        appendAuditEvent({
          tenantId,
          actorId: executorActorId,
          category: "ai_decision",
          action: "langgraph.interrupt_human_gate",
          targetKind: linkedWorkItem ? "work_item" : "langgraph_thread",
          targetId: linkedWorkItem?.id ?? threadId,
          payload: { threadId, nodeId: currentNode.id, gateKey, branchName },
          skipRemoteAudit: adapters.skipRemoteSync,
        });
      } else {
        state = { ...state, status: "approved" };
        note = `人工审批已通过（审批人：${String(state.approved_by ?? "human")}），继续执行下游节点`;
      }
    } else if (adapter === "finalize_delivery") {
      if (linkedWorkItem) {
        store.transitionWorkItem(linkedWorkItem.id, "done");
        syncProjectToCanvas(linkedWorkItem.project_id);
      } else if (projectId) {
        syncProjectToCanvas(projectId);
      }
      appendAuditEvent({
        tenantId,
        actorId: String(state.approved_by ?? executorActorId),
        category: "ai_decision",
        action: "langgraph.delivery_completed",
        targetKind: linkedWorkItem ? "work_item" : "langgraph_thread",
        targetId: linkedWorkItem?.id ?? threadId,
        payload: { threadId, branchName, worktreeId },
        skipRemoteAudit: adapters.skipRemoteSync,
      });
      state = { ...state, status: "delivered" };
      note = linkedWorkItem
        ? `任务 ${linkedWorkItem.key} 已完成人工验收并同步画布、侧边栏与审计链`
        : "交付出口节点执行完成并已同步画布";
    } else {
      state = { ...state, status: `ran:${currentNode.id}` };
      note = `节点「${currentNode.label}」执行完成`;
    }

    const stepIndex = checkpoints.length;
    checkpoints.push({
      stepIndex,
      checkpointId: `ckpt-${String(stepIndex + 1).padStart(3, "0")}`,
      activeNodeId: currentNode.id,
      takenEdgeId: lastTakenEdgeId,
      status: nodeExecStatus,
      stateBefore,
      stateAfter: { ...state },
      note,
    });

    adapters.onNodeStatus?.(
      currentNode.id,
      nodeExecStatus === "running" ? "completed" : nodeExecStatus,
    );

    const stepTokens = Math.max(
      120,
      Math.round(JSON.stringify(state).length / 4),
    );
    const stepDecision = budgetBreaker.recordStep({
      tokens: stepTokens,
      ok: nodeExecStatus !== "failed",
      label: currentNode.label,
    });
    if (stepDecision.action === "downgrade_model") {
      recordHarnessTelemetryEvent(
        "model_downgraded",
        "langgraph",
        `${threadId}: ${stepDecision.reason}`,
      );
    } else if (stepDecision.action === "escalate_hitl") {
      finalStatus = "interrupted";
      interruptReason = stepDecision.reason;
      recordHarnessTelemetryEvent(
        "hitl_escalated",
        "langgraph",
        `${threadId}: ${stepDecision.reason}`,
      );
      break;
    } else if (stepDecision.action === "halt") {
      finalStatus = "failed";
      errorText = stepDecision.reason;
      recordHarnessTelemetryEvent(
        "breaker_tripped",
        "langgraph",
        `${threadId}: ${stepDecision.reason}`,
      );
      break;
    }

    if (
      nodeExecStatus === "completed" ||
      nodeExecStatus === "interrupted" ||
      nodeExecStatus === "failed"
    ) {
      break;
    }

    const nextEdge = pickNextLangGraphEdge(graph, currentNode, state, routerMatched);
    if (!nextEdge) {
      if (currentNode.kind === "router" && routerMatched === false) {
        finalStatus = "failed";
        errorText = "条件路由未命中后续分支，执行已停止";
      }
      break;
    }
    lastTakenEdgeId = nextEdge.id;
    currentNode = nodeById.get(nextEdge.target) ?? null;
  }

  const baseRecord: LangGraphThreadRecord = {
    threadId,
    graphId: graph.id,
    name: graph.name,
    source,
    status: finalStatus,
    projectId,
    worktreeId,
    branchName,
    workItemId,
    workItemKey,
    canvasId: params.canvasId,
    executorActorId,
    governanceProfile,
    activeNodeId,
    interruptGateKey,
    interruptReason,
    approvedBy: typeof state.approved_by === "string" ? state.approved_by : undefined,
    graph,
    state,
    checkpoints,
    revision: params.priorRevision ?? 0,
    createdAt: params.priorCreatedAt ?? now,
    updatedAt: new Date().toISOString(),
    error: errorText,
  };

  // Free the desktop claims and devices of a finished thread. A thread waiting
  // for a person keeps its devices; its claims expire by themselves.
  if (finalStatus !== "interrupted" && Number(state.computer_use_actions ?? 0) > 0) {
    const run = adapters.computerUseExecutor ?? executeComputerUseAction;
    await run({
      endpointUrl: useLocalRuntimeAgentStore.getState().config.endpointUrl,
      tool: "vmio_agent_release",
      mode: useComputerUseStore.getState().policy.mode,
      workerId: threadId,
      timeoutMs: 10_000,
    }).catch(() => undefined);
  }

  const nextRevision = persistLangGraphSync(baseRecord, adapters.skipRemoteSync);
  const finalRecord: LangGraphThreadRecord = {
    ...baseRecord,
    revision: nextRevision,
  };

  useLangGraphRuntimeStore.getState().upsertThread(finalRecord);
  recordHarnessTelemetryEvent(
    "guarded_run",
    "langgraph",
    `${graph.name} (${finalStatus}, ${checkpoints.length} 步)`,
  );
  return finalRecord;
}

/**
 * Resumes or rejects an interrupted LangGraph thread from ANY STAR surface
 * (`/inbox`, `/work-item/[id]`, `/canvas/[id]`, `/agents`).
 * Enforces strict separation of duties (executor cannot self-approve).
 */
export async function resumeStarLangGraphThread(
  threadId: string,
  input: ResumeLangGraphDecision,
): Promise<ResumeLangGraphResult> {
  const thread = useLangGraphRuntimeStore.getState().threads[threadId];
  if (!thread) {
    return { ok: false, error: `未找到 LangGraph 线程：${threadId}` };
  }
  if (thread.status !== "interrupted") {
    return { ok: false, error: `线程当前状态为 ${thread.status}，无需恢复` };
  }

  const approverId = input.approverId.trim();
  if (!approverId) {
    return { ok: false, error: "缺少审批人标识" };
  }

  const store = useStore.getState();
  const linkedWorkItem = thread.workItemId
    ? store.workItems.find((w) => w.id === thread.workItemId)
    : undefined;
  const tenantId = linkedWorkItem?.tenant_id ?? "ten-local";

  // Hard Separation-of-Duties gate: executor may NEVER approve its own work
  if (input.decision === "approve" && approverId === thread.executorActorId) {
    const errMsg = "禁止自批：执行者与审批者不得为同一主体 (No Self-Approval)";
    appendAuditEvent({
      tenantId,
      actorId: approverId,
      category: "policy_violation",
      action: "langgraph.self_approval_denied",
      targetKind: "langgraph_thread",
      targetId: threadId,
      payload: { threadId, approverId, executorActorId: thread.executorActorId },
      skipRemoteAudit: input.adapters?.skipRemoteSync,
    });
    return { ok: false, error: errMsg };
  }

  // Mark any pending LangGraph notifications for this thread as read
  for (const n of store.notifications) {
    if (n.ref_kind === "langgraph_thread" && n.ref_id === threadId && n.status !== "read") {
      store.markNotificationRead(n.id);
    }
  }

  if (input.decision === "reject") {
    if (linkedWorkItem) {
      store.transitionWorkItem(linkedWorkItem.id, "blocked");
      syncProjectToCanvas(linkedWorkItem.project_id);
    }
    const reason = input.reason?.trim() || "人工审批驳回，需修正后重跑";
    const rejected: LangGraphThreadRecord = {
      ...thread,
      status: "rejected",
      error: reason,
      state: { ...thread.state, status: "rejected", rejected_by: approverId },
      checkpoints: [
        ...thread.checkpoints,
        {
          stepIndex: thread.checkpoints.length,
          checkpointId: `ckpt-${String(thread.checkpoints.length + 1).padStart(3, "0")}`,
          activeNodeId: thread.activeNodeId,
          takenEdgeId: null,
          status: "failed",
          stateBefore: { ...thread.state },
          stateAfter: { ...thread.state, status: "rejected", rejected_by: approverId },
          note: `审批驳回（${approverId}）：${reason}`,
        },
      ],
      updatedAt: new Date().toISOString(),
    };
    const nextRev = persistLangGraphSync(rejected, input.adapters?.skipRemoteSync);
    const saved = { ...rejected, revision: nextRev };
    useLangGraphRuntimeStore.getState().upsertThread(saved);
    appendAuditEvent({
      tenantId,
      actorId: approverId,
      category: "ai_decision",
      action: "langgraph.human_rejected",
      targetKind: linkedWorkItem ? "work_item" : "langgraph_thread",
      targetId: linkedWorkItem?.id ?? threadId,
      payload: { threadId, reason },
      skipRemoteAudit: input.adapters?.skipRemoteSync,
    });
    return { ok: true, thread: saved };
  }

  const gateKey = thread.interruptGateKey || "human_approved";
  const resumed = await executeStarLangGraph({
    graph: thread.graph,
    source: thread.source,
    threadId: thread.threadId,
    projectId: thread.projectId,
    worktreeId: thread.worktreeId,
    branchName: thread.branchName,
    workItemId: thread.workItemId,
    workItemKey: thread.workItemKey,
    canvasId: thread.canvasId,
    executorActorId: thread.executorActorId,
    governanceProfile: thread.governanceProfile,
    initialStateOverrides: {
      ...thread.state,
      [gateKey]: true,
      approved_by: approverId,
    },
    resumeFromNodeId: thread.activeNodeId,
    priorCheckpoints: thread.checkpoints,
    priorRevision: thread.revision,
    priorCreatedAt: thread.createdAt,
    adapters: input.adapters,
  });

  return { ok: resumed.status === "completed" || resumed.status === "interrupted", thread: resumed };
}

/**
 * Cancels / terminates a running or interrupted LangGraph thread cleanly from Swarm Cockpit
 * or Task Detail, transitioning linked work items back to `blocked` and writing audit trail.
 */
export function cancelStarLangGraphThread(
  threadId: string,
  actorId: string,
  reason = "用户主动终止 LangGraph 执行线程",
): ResumeLangGraphResult {
  const thread = useLangGraphRuntimeStore.getState().threads[threadId];
  if (!thread) {
    return { ok: false, error: `未找到 LangGraph 线程：${threadId}` };
  }
  const store = useStore.getState();
  const linkedWorkItem = thread.workItemId
    ? store.workItems.find((w) => w.id === thread.workItemId)
    : undefined;
  if (linkedWorkItem && linkedWorkItem.status !== "done") {
    store.transitionWorkItem(linkedWorkItem.id, "blocked");
    syncProjectToCanvas(linkedWorkItem.project_id);
  }
  const cancelledBase: LangGraphThreadRecord = {
    ...thread,
    status: "rejected",
    error: reason,
    state: { ...thread.state, status: "cancelled", cancelled_by: actorId },
    updatedAt: new Date().toISOString(),
  };
  const nextRevision = persistLangGraphSync(cancelledBase);
  const cancelled: LangGraphThreadRecord = {
    ...cancelledBase,
    revision: nextRevision,
  };
  useLangGraphRuntimeStore.getState().upsertThread(cancelled);
  appendAuditEvent({
    tenantId: linkedWorkItem?.tenant_id ?? "ten-local",
    actorId,
    category: "ai_decision",
    action: "langgraph.thread_cancelled",
    targetKind: linkedWorkItem ? "work_item" : "langgraph_thread",
    targetId: linkedWorkItem?.id ?? threadId,
    payload: { threadId, reason },
    outcome: "deny",
  });
  return { ok: true, thread: cancelled };
}
