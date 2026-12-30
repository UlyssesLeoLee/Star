// SPDX-License-Identifier: MIT OR Apache-2.0

import type { CanvasConnector, CanvasElement } from "@/types/ids";
import { sendLocalRuntimeAgentChat } from "@/lib/runtime/localRuntimeAgentChat";
import {
  compileCanvasToLangGraph,
  useLangGraphRuntimeStore,
} from "@/lib/langgraph/starLangGraphOrchestrator";
import {
  evaluateConditionRule,
  runBoundedWait,
  validateControlledHttpUrl,
} from "@/lib/langgraph/nodeAdapters";
import { useStore } from "@/lib/store";

export type UnifiedFlowNodeStatus = "idle" | "running" | "passed" | "failed";

export interface UnifiedFlowIssue {
  level: "error" | "warning";
  elementId?: string;
  message: string;
}

export interface UnifiedFlowStepTrace {
  order: number;
  elementId: string;
  title: string;
  kind: CanvasElement["kind"];
  flowKind?: string;
  status: "passed" | "failed";
  mode: "dry_run" | "live";
  summary: string;
  outputPreview?: string;
  durationMs: number;
}

export interface UnifiedFlowRunResult {
  ok: boolean;
  mode: "dry_run" | "live";
  /** Linked internal LangGraph thread ID for cross-surface resume & audit. */
  threadId?: string;
  /** True when halted at a `human_gate` (`interrupt_before`) awaiting independent human approval. */
  interrupted?: boolean;
  issues: UnifiedFlowIssue[];
  steps: UnifiedFlowStepTrace[];
  nodeStatus: Record<string, UnifiedFlowNodeStatus>;
  executedAt: string;
}

export interface ExecuteUnifiedFlowOptions {
  /** Canvas ID for compiling & persisting the LangGraph execution thread. */
  canvasId?: string;
  /** Optional project/worktree context bound to the canvas. */
  projectId?: string;
  worktreeId?: string;
  /** Set true only when resuming after independent human approval. */
  humanApproved?: boolean;
  /** Resume execution starting from a specific node (checkpoint resume). */
  startFromElementId?: string;
  /** Optional local runtime endpoint for live agent node execution. */
  runtimeEndpointUrl?: string;
  /** Default bridged agent CLI id for live agent nodes (e.g. "claude-code"). */
  defaultAgentId?: string;
  /** Initial JSON payload injected into trigger/root nodes. */
  initialPayload?: Record<string, unknown>;
  /** Real-time progress callback for streaming UI highlight. */
  onNodeStatus?: (elementId: string, status: UnifiedFlowNodeStatus) => void;
  /** Optional custom live agent executor (for DI / deterministic tests). */
  liveAgentExecutor?: (params: {
    agentId: string;
    prompt: string;
    endpointUrl?: string;
  }) => Promise<{ ok: boolean; reply: string; error?: string }>;
}

const EXECUTABLE_KINDS = new Set<CanvasElement["kind"]>([
  "automation_node",
  "agent_cursor",
  "work_item_card",
  "worktree_node",
  "embed",
]);

function nodeLabel(el: CanvasElement): string {
  return (
    el.content.text?.split("\n")[0]?.trim() ||
    el.content.repo_full_name ||
    el.content.branch_name ||
    el.kind
  );
}

function resolveFlowTopology(elements: CanvasElement[], connectors: CanvasConnector[]) {
  const flowNodes = elements.filter((e) => !e.hidden && EXECUTABLE_KINDS.has(e.kind));
  const nodeMap = new Map(flowNodes.map((n) => [n.id, n]));
  const nodeStatus: Record<string, UnifiedFlowNodeStatus> = {};
  for (const n of flowNodes) nodeStatus[n.id] = "idle";

  const automationNodes = flowNodes.filter((n) => n.kind === "automation_node");
  const targetIds = new Set(
    (automationNodes.length > 0 ? automationNodes : flowNodes).map((n) => n.id),
  );

  // Order-independent fixed-point neighbor expansion
  let expanded = true;
  while (expanded) {
    expanded = false;
    for (const c of connectors) {
      if (!nodeMap.has(c.from_element_id) || !nodeMap.has(c.to_element_id)) continue;
      const fromIn = targetIds.has(c.from_element_id);
      const toIn = targetIds.has(c.to_element_id);
      if (fromIn !== toIn) {
        targetIds.add(c.from_element_id);
        targetIds.add(c.to_element_id);
        expanded = true;
      }
    }
  }

  const relevantEdges = connectors.filter(
    (c) => targetIds.has(c.from_element_id) && targetIds.has(c.to_element_id),
  );

  const adj = new Map<string, string[]>();
  const inDegree = new Map<string, number>();
  for (const id of targetIds) {
    adj.set(id, []);
    inDegree.set(id, 0);
  }
  for (const e of relevantEdges) {
    adj.get(e.from_element_id)?.push(e.to_element_id);
    inDegree.set(e.to_element_id, (inDegree.get(e.to_element_id) ?? 0) + 1);
  }

  const sortCandidates = (ids: string[]) =>
    ids.sort((a, b) => {
      const na = nodeMap.get(a)!;
      const nb = nodeMap.get(b)!;
      const aTrig = na.content.flow_kind === "trigger" ? 0 : 1;
      const bTrig = nb.content.flow_kind === "trigger" ? 0 : 1;
      if (aTrig !== bTrig) return aTrig - bTrig;
      if (na.x !== nb.x) return na.x - nb.x;
      return na.y - nb.y;
    });

  const queue = sortCandidates(
    Array.from(targetIds).filter((id) => (inDegree.get(id) ?? 0) === 0),
  );
  const ordered: string[] = [];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    ordered.push(cur);
    const nextReady: string[] = [];
    for (const nxt of adj.get(cur) ?? []) {
      const deg = (inDegree.get(nxt) ?? 1) - 1;
      inDegree.set(nxt, deg);
      if (deg === 0) nextReady.push(nxt);
    }
    if (nextReady.length > 0) {
      queue.push(...nextReady);
      sortCandidates(queue);
    }
  }

  const cycleIds = ordered.length < targetIds.size
    ? Array.from(targetIds).filter((id) => !ordered.includes(id))
    : [];

  return { flowNodes, nodeMap, nodeStatus, relevantEdges, ordered, cycleIds };
}

/**
 * Synchronous deterministic topology & contract dry-run check.
 * Explicitly labeled as `dry_run` so static checks are never conflated with real execution.
 */
export function runUnifiedCanvasFlow(
  elements: CanvasElement[],
  connectors: CanvasConnector[],
): UnifiedFlowRunResult {
  const { flowNodes, nodeMap, nodeStatus, relevantEdges, ordered, cycleIds } =
    resolveFlowTopology(elements, connectors);
  const issues: UnifiedFlowIssue[] = [];

  if (flowNodes.length === 0) {
    return {
      ok: false,
      mode: "dry_run",
      issues: [
        {
          level: "warning",
          message: "画布上暂无可执行节点，请先从左侧节点库添加流程/Agent/任务节点或点击「同步全景」。",
        },
      ],
      steps: [],
      nodeStatus,
      executedAt: new Date().toISOString(),
    };
  }

  if (cycleIds.length > 0) {
    for (const cid of cycleIds) {
      nodeStatus[cid] = "failed";
      issues.push({
        level: "error",
        elementId: cid,
        message: `检测到循环依赖：节点「${nodeLabel(nodeMap.get(cid)!)}」存在闭环连接，已阻止无限执行。`,
      });
    }
    return {
      ok: false,
      mode: "dry_run",
      issues,
      steps: [],
      nodeStatus,
      executedAt: new Date().toISOString(),
    };
  }

  const steps: UnifiedFlowStepTrace[] = ordered.map((id, idx) => {
    const el = nodeMap.get(id)!;
    const fk = el.content.flow_kind;
    let summary = "静态拓扑与契约预检通过（未触发外部调用）";
    if (fk === "trigger") summary = "触发器入口节点就绪（静态预检）";
    else if (fk === "agent" || el.kind === "agent_cursor") summary = "Agent 路由槽位可达（静态预检）";
    else if (fk === "if-else" || fk === "switch") summary = "分支路由结构无环（静态预检）";
    else if (fk === "wait") summary = "延迟等待节点配置就绪（静态预检）";
    else if (fk === "verify") summary = "验证门禁已接入链路（静态预检，真实门禁需执行测试）";
    else if (fk === "ship" || el.kind === "embed") summary = "Git / PR 交付出口已连接（静态预检）";
    else if (fk === "ipa-skill") summary = "IPA 交付物契约节点拓扑有效（静态预检）";
    else if (el.kind === "work_item_card") summary = "任务卡依赖连线有效（静态预检）";
    else if (el.kind === "worktree_node") summary = "Worktree 分支节点拓扑有效（静态预检）";

    nodeStatus[id] = "passed";
    return {
      order: idx + 1,
      elementId: id,
      title: nodeLabel(el),
      kind: el.kind,
      flowKind: fk,
      status: "passed",
      mode: "dry_run",
      summary,
      durationMs: 0,
    };
  });

  if (relevantEdges.length === 0 && ordered.length > 1) {
    issues.push({
      level: "warning",
      message: "检测到多个独立节点尚未连线：可悬停节点并从右侧输出端口拖拽到目标节点左侧输入端口。",
    });
  }

  return {
    ok: true,
    mode: "dry_run",
    issues,
    steps,
    nodeStatus,
    executedAt: new Date().toISOString(),
  };
}

/**
 * Async real execution engine for the unified Infinite Canvas (N23.2):
 * - Evaluates real `if-else` / `switch` conditions against live payload
 * - Executes bounded `wait` timers
 * - Invokes real local Runtime Agent bridge when `flow_config.liveExecute === true`
 * - Supports checkpoint resume via `startFromElementId`
 * - Fails honestly (never fabricates a pass when an agent/config fails)
 */
export async function executeUnifiedCanvasFlow(
  elements: CanvasElement[],
  connectors: CanvasConnector[],
  options: ExecuteUnifiedFlowOptions = {},
): Promise<UnifiedFlowRunResult> {
  const { flowNodes, nodeMap, nodeStatus, relevantEdges, ordered, cycleIds } =
    resolveFlowTopology(elements, connectors);
  const issues: UnifiedFlowIssue[] = [];

  if (flowNodes.length === 0 || cycleIds.length > 0) {
    return runUnifiedCanvasFlow(elements, connectors);
  }

  const startIdx = options.startFromElementId
    ? Math.max(0, ordered.indexOf(options.startFromElementId))
    : 0;
  const toRun = ordered.slice(startIdx);
  const payload: Record<string, unknown> = { status: "ok", ...(options.initialPayload ?? {}) };
  const steps: UnifiedFlowStepTrace[] = [];
  let hasLiveExecution = false;
  let allPassed = true;
  const skippedIds = new Set<string>();

  for (let i = 0; i < toRun.length; i += 1) {
    const id = toRun[i];
    if (skippedIds.has(id)) {
      continue;
    }
    const el = nodeMap.get(id)!;
    const fk = el.content.flow_kind;
    const cfg = el.content.flow_config;
    const t0 = Date.now();

    nodeStatus[id] = "running";
    options.onNodeStatus?.(id, "running");

    if (fk === "trigger" && typeof cfg?.payload === "string") {
      try {
        const parsed = JSON.parse(cfg.payload);
        if (parsed && typeof parsed === "object") Object.assign(payload, parsed);
      } catch {
        // Ignore malformed optional JSON payload, report warning
        issues.push({
          level: "warning",
          elementId: id,
          message: `触发器「${nodeLabel(el)}」的 JSON 载荷解析失败，使用默认上下文。`,
        });
      }
    }

    if (fk === "if-else") {
      const evalRes = evaluateConditionRule(cfg, payload, "status");
      payload.lastCondition = evalRes.matched;
      const outgoing = relevantEdges.filter((e) => e.from_element_id === id);
      const untakenSeeds = outgoing
        .filter((e) => {
          const port = (e.from_port ?? "output").toLowerCase();
          const isFalsePort = port === "false" || port === "retry";
          return evalRes.matched ? isFalsePort : !isFalsePort;
        })
        .map((e) => e.to_element_id);
      const takenTargets = new Set(
        outgoing
          .filter((e) => !untakenSeeds.includes(e.to_element_id))
          .map((e) => e.to_element_id),
      );
      const queue = untakenSeeds.filter((tid) => !takenTargets.has(tid));
      while (queue.length > 0) {
        const nextSkip = queue.shift()!;
        if (skippedIds.has(nextSkip)) continue;
        skippedIds.add(nextSkip);
        for (const e of relevantEdges) {
          if (e.from_element_id === nextSkip && !takenTargets.has(e.to_element_id)) {
            queue.push(e.to_element_id);
          }
        }
      }
      nodeStatus[id] = "passed";
      options.onNodeStatus?.(id, "passed");
      steps.push({
        order: i + 1,
        elementId: id,
        title: nodeLabel(el),
        kind: el.kind,
        flowKind: fk,
        status: "passed",
        mode: "live",
        summary: `条件求值：${evalRes.expression} → ${evalRes.matched ? "True 分支" : "False 分支"}`,
        durationMs: Date.now() - t0,
      });
      hasLiveExecution = true;
      continue;
    }

    if (fk === "wait") {
      const rawSec = Number(cfg?.seconds ?? 0.2);
      const boundedMs = await runBoundedWait(
        Number.isFinite(rawSec) ? rawSec * 1000 : 200,
        200,
      );
      nodeStatus[id] = "passed";
      options.onNodeStatus?.(id, "passed");
      steps.push({
        order: i + 1,
        elementId: id,
        title: nodeLabel(el),
        kind: el.kind,
        flowKind: fk,
        status: "passed",
        mode: "live",
        summary: `已等待 ${boundedMs}ms 后继续执行`,
        durationMs: Date.now() - t0,
      });
      hasLiveExecution = true;
      continue;
    }

    if (fk === "http" && cfg?.liveExecute === true) {
      hasLiveExecution = true;
      const check = validateControlledHttpUrl(cfg.url);
      if (!check.ok) {
        nodeStatus[id] = "failed";
        options.onNodeStatus?.(id, "failed");
        allPassed = false;
        issues.push({
          level: "error",
          elementId: id,
          message: `HTTP 节点「${nodeLabel(el)}」被安全门拦截：${check.error}`,
        });
        steps.push({
          order: i + 1,
          elementId: id,
          title: nodeLabel(el),
          kind: el.kind,
          flowKind: fk,
          status: "failed",
          mode: "live",
          summary: check.error,
          durationMs: Date.now() - t0,
        });
        break;
      }
      nodeStatus[id] = "passed";
      options.onNodeStatus?.(id, "passed");
      steps.push({
        order: i + 1,
        elementId: id,
        title: nodeLabel(el),
        kind: el.kind,
        flowKind: fk,
        status: "passed",
        mode: "live",
        summary: `受控 HTTPS 目标通过 SSRF 校验 (${check.url})`,
        durationMs: Date.now() - t0,
      });
      continue;
    }

    if (fk === "agent" && cfg?.liveExecute === true) {
      hasLiveExecution = true;
      const prompt = typeof cfg.prompt === "string" ? cfg.prompt.trim() : "";
      const agentId = (typeof cfg.botId === "string" && cfg.botId.trim()) || options.defaultAgentId || "claude-code";
      if ((!options.runtimeEndpointUrl && !options.liveAgentExecutor) || !prompt) {
        nodeStatus[id] = "failed";
        options.onNodeStatus?.(id, "failed");
        allPassed = false;
        const msg = !prompt ? "缺少执行提示词（flow_config.prompt）" : "未配置本地 Runtime 地址";
        issues.push({ level: "error", elementId: id, message: `AI 节点「${nodeLabel(el)}」执行失败：${msg}` });
        steps.push({
          order: i + 1,
          elementId: id,
          title: nodeLabel(el),
          kind: el.kind,
          flowKind: fk,
          status: "failed",
          mode: "live",
          summary: msg,
          durationMs: Date.now() - t0,
        });
        break;
      }

      let liveRes: { ok: boolean; reply: string; error?: string };
      if (options.liveAgentExecutor) {
        liveRes = await options.liveAgentExecutor({
          agentId,
          prompt,
          endpointUrl: options.runtimeEndpointUrl,
        });
      } else {
        try {
          const chatRes = await sendLocalRuntimeAgentChat({
            endpointUrl: options.runtimeEndpointUrl,
            agent: {
              agentId,
              displayName: agentId,
              source: "builtin",
              protocol: "stdio",
              commandOrUrl: agentId,
            },
            messages: [{ role: "user", content: prompt }],
            timeoutMs: 30_000,
          });
          liveRes = {
            ok: chatRes.success,
            reply: chatRes.reply ?? "",
            error: chatRes.success ? undefined : chatRes.reply || `退出码 ${chatRes.exitCode}`,
          };
        } catch (err) {
          liveRes = {
            ok: false,
            reply: "",
            error: err instanceof Error ? err.message : "Runtime 调用失败",
          };
        }
      }

      if (!liveRes.ok) {
        nodeStatus[id] = "failed";
        options.onNodeStatus?.(id, "failed");
        allPassed = false;
        issues.push({
          level: "error",
          elementId: id,
          message: `AI 节点「${nodeLabel(el)}」调用 ${agentId} 失败：${liveRes.error ?? "未知错误"}`,
        });
        steps.push({
          order: i + 1,
          elementId: id,
          title: nodeLabel(el),
          kind: el.kind,
          flowKind: fk,
          status: "failed",
          mode: "live",
          summary: liveRes.error ?? "Runtime 调用失败",
          durationMs: Date.now() - t0,
        });
        break;
      }
      payload.lastAgentReply = liveRes.reply;
      nodeStatus[id] = "passed";
      options.onNodeStatus?.(id, "passed");
      steps.push({
        order: i + 1,
        elementId: id,
        title: nodeLabel(el),
        kind: el.kind,
        flowKind: fk,
        status: "passed",
        mode: "live",
        summary: `已通过本地 Runtime (${agentId}) 完成执行`,
        outputPreview: liveRes.reply.slice(0, 180),
        durationMs: Date.now() - t0,
      });
      continue;
    }

    if (fk === "human_gate" && !options.humanApproved) {
      hasLiveExecution = true;
      nodeStatus[id] = "running";
      options.onNodeStatus?.(id, "running");
      const msg = `在「${nodeLabel(el)}」触发 LangGraph 人工审批闸门 (interrupt_before)，已同步至 /inbox 与蜂群指挥台等待批准`;
      issues.push({ level: "warning", elementId: id, message: msg });
      steps.push({
        order: i + 1,
        elementId: id,
        title: nodeLabel(el),
        kind: el.kind,
        flowKind: fk,
        status: "passed",
        mode: "live",
        summary: msg,
        durationMs: Date.now() - t0,
      });

      const canvasId = options.canvasId || el.canvas_id || "canvas";
      const compiledGraph = compileCanvasToLangGraph(canvasId, elements, connectors, {
        projectId: options.projectId,
        worktreeId: options.worktreeId,
      });
      const threadId = `thread-canvas-${canvasId}-${Date.now().toString(36)}`;
      const nowIso = new Date().toISOString();
      useLangGraphRuntimeStore.getState().upsertThread({
        threadId,
        graphId: compiledGraph.id,
        name: compiledGraph.name,
        source: "canvas",
        status: "interrupted",
        projectId: options.projectId,
        worktreeId: options.worktreeId,
        canvasId,
        executorActorId: options.defaultAgentId || "canvas-flow",
        governanceProfile: "professional",
        activeNodeId: id,
        interruptGateKey: "human_approved",
        interruptReason: msg,
        graph: compiledGraph,
        state: { ...compiledGraph.initialState, status: "interrupted", human_approved: false },
        checkpoints: steps.map((s, idx) => ({
          stepIndex: idx,
          checkpointId: `ckpt-${String(idx + 1).padStart(3, "0")}`,
          activeNodeId: s.elementId,
          takenEdgeId: null,
          status: s.elementId === id ? "interrupted" : "completed",
          stateBefore: { status: "running" },
          stateAfter: { status: s.elementId === id ? "interrupted" : "completed" },
          note: s.summary,
        })),
        revision: 1,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
      useStore.setState((s) => ({
        notifications: [
          {
            id: `notif-lg-${Date.now().toString(36)}`,
            tenant_id: "ten-local",
            recipient_id: "usr-owner",
            kind: "review_requested" as const,
            channel: "inbox" as const,
            status: "delivered" as const,
            subject: `[画布 LangGraph 审批] ${nodeLabel(el)}`,
            body: msg,
            ref_kind: "langgraph_thread",
            ref_id: threadId,
            created_at: nowIso,
          },
          ...s.notifications,
        ].slice(0, 200),
      }));

      return {
        ok: true,
        mode: "live",
        threadId,
        interrupted: true,
        issues,
        steps,
        nodeStatus,
        executedAt: nowIso,
      };
    }

    // Standard deterministic contract/topology step
    nodeStatus[id] = "passed";
    options.onNodeStatus?.(id, "passed");
    steps.push({
      order: i + 1,
      elementId: id,
      title: nodeLabel(el),
      kind: el.kind,
      flowKind: fk,
      status: "passed",
      mode: "dry_run",
      summary: `${fk ? fk.toUpperCase() : el.kind} 契约与依赖检查通过（静态预检）`,
      durationMs: Date.now() - t0,
    });
  }

  if (relevantEdges.length === 0 && toRun.length > 1) {
    issues.push({
      level: "warning",
      message: "检测到多个独立节点尚未连线：可悬停节点并从右侧输出端口拖拽到目标节点左侧输入端口。",
    });
  }

  // Record unified LangGraph thread trace for Canvas runs so Swarm Cockpit & audit stay in sync
  let threadId: string | undefined;
  const resolvedCanvasId = options.canvasId || (toRun[0] ? nodeMap.get(toRun[0])?.canvas_id : undefined);
  if (resolvedCanvasId) {
    const compiledGraph = compileCanvasToLangGraph(resolvedCanvasId, elements, connectors, {
      projectId: options.projectId,
      worktreeId: options.worktreeId,
    });
    threadId = `thread-canvas-${resolvedCanvasId}-${Date.now().toString(36)}`;
    const nowIso = new Date().toISOString();
    useLangGraphRuntimeStore.getState().upsertThread({
      threadId,
      graphId: compiledGraph.id,
      name: compiledGraph.name,
      source: "canvas",
      status: allPassed ? "completed" : "failed",
      projectId: options.projectId,
      worktreeId: options.worktreeId,
      canvasId: resolvedCanvasId,
      executorActorId: options.defaultAgentId || "canvas-flow",
      governanceProfile: "professional",
      activeNodeId: steps.at(-1)?.elementId ?? "",
      graph: compiledGraph,
      state: { ...compiledGraph.initialState, status: allPassed ? "completed" : "failed" },
      checkpoints: steps.map((s, idx) => ({
        stepIndex: idx,
        checkpointId: `ckpt-${String(idx + 1).padStart(3, "0")}`,
        activeNodeId: s.elementId,
        takenEdgeId: null,
        status: s.status === "passed" ? "completed" : "failed",
        stateBefore: { status: "running" },
        stateAfter: { status: s.status },
        note: s.summary,
      })),
      revision: 1,
      createdAt: nowIso,
      updatedAt: nowIso,
      error: allPassed ? undefined : issues.find((i) => i.level === "error")?.message,
    });
  }

  return {
    ok: allPassed,
    mode: hasLiveExecution ? "live" : "dry_run",
    threadId,
    interrupted: false,
    issues,
    steps,
    nodeStatus,
    executedAt: new Date().toISOString(),
  };
}
