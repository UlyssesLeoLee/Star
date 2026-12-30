// SPDX-License-Identifier: MIT OR Apache-2.0
"use client";

import type { WorkItem } from "@/types/ids";
import { useLocalRuntimeAgentStore } from "@/lib/runtime/localRuntimeAgentStore";
import {
  buildWorkItemLangGraph,
  executeStarLangGraph,
} from "@/lib/langgraph/starLangGraphOrchestrator";

export interface IssueToPrStage {
  id: "contract" | "worktree" | "execute" | "review_gate";
  label: string;
  status: "passed" | "blocked" | "awaiting_human";
  detail: string;
}

export interface IssueToPrDispatchResult {
  ok: boolean;
  threadId: string;
  workItemId: string;
  botId: string;
  agentId: string;
  branchName: string;
  worktreeId: string;
  stages: IssueToPrStage[];
  replyPreview?: string;
  error?: string;
}

/**
 * End-to-end Issue-to-PR autonomous dispatch pipeline (N25.1),
 * powered by STAR's unified internal LangGraph StateGraph orchestrator:
 * 1. Compiles minimal governance contract & binds owner (`compile_contract`)
 * 2. Allocates isolated Worktree + branch (`feat/<key>`) & syncs Canvas (`prepare_worktree`)
 * 3. Executes via Local Runtime CLI Agent (`agent_execute` + `verify_gate` + `route_verify`)
 * 4. Interrupts at `human_approval` (`interrupt_before`) -> routes to `/inbox`, Task Detail & Swarm Cockpit
 *    (NEVER self-approves to `done`; resumes to `finalize_delivery` only after independent human approval)
 */
export async function dispatchIssueToPrAutonomous(params: {
  workItem: WorkItem;
  botId: string;
  timeoutMs?: number;
}): Promise<IssueToPrDispatchResult> {
  const { workItem, botId, timeoutMs = 45_000 } = params;
  const runtimeState = useLocalRuntimeAgentStore.getState();
  const bot = runtimeState.customBots.find((b) => b.id === botId);
  const agentId = bot?.agentId ?? runtimeState.defaultBridgedAgentId ?? "claude-code";
  const resolvedBotId = bot?.id ?? agentId;

  const graph = buildWorkItemLangGraph(workItem, {
    botId: resolvedBotId,
    agentId,
    botName: bot?.name ?? agentId,
    timeoutMs,
  });

  const thread = await executeStarLangGraph({
    graph,
    source: "work_item",
    projectId: workItem.project_id,
    worktreeId: workItem.worktree_id ?? undefined,
    branchName: workItem.branch_name ?? undefined,
    workItemId: workItem.id,
    workItemKey: workItem.key,
    executorActorId: resolvedBotId,
  });

  const findCkpt = (nodeId: string) =>
    thread.checkpoints.find((c) => c.activeNodeId === nodeId);

  const stages: IssueToPrStage[] = [];
  const contractCkpt = findCkpt("compile_contract");
  if (contractCkpt) {
    stages.push({
      id: "contract",
      label: "1. 契约编译与责任绑定",
      status: "passed",
      detail: contractCkpt.note,
    });
  }

  const wtCkpt = findCkpt("prepare_worktree");
  if (wtCkpt) {
    stages.push({
      id: "worktree",
      label: "2. 隔离 Worktree 与分支就绪",
      status: "passed",
      detail: wtCkpt.note,
    });
  }

  const execCkpt = findCkpt("agent_execute");
  if (execCkpt) {
    stages.push({
      id: "execute",
      label: "3. 本地 Runtime Agent 执行",
      status: execCkpt.status === "failed" ? "blocked" : "passed",
      detail: execCkpt.note,
    });
  }

  const gateCkpt = findCkpt("human_approval");
  if (gateCkpt) {
    stages.push({
      id: "review_gate",
      label: "4. 独立人工评审门禁 (LangGraph Interrupt)",
      status: gateCkpt.status === "interrupted" ? "awaiting_human" : "passed",
      detail: gateCkpt.note,
    });
  }

  const branchName = thread.branchName || String(thread.state.branch || "");
  const worktreeId = thread.worktreeId || String(thread.state.worktree_id || "");

  if (thread.status === "failed") {
    return {
      ok: false,
      threadId: thread.threadId,
      workItemId: workItem.id,
      botId: resolvedBotId,
      agentId,
      branchName,
      worktreeId,
      stages,
      error: thread.error ?? "本地 Runtime 执行失败",
    };
  }

  return {
    ok: true,
    threadId: thread.threadId,
    workItemId: workItem.id,
    botId: resolvedBotId,
    agentId,
    branchName,
    worktreeId,
    stages,
    replyPreview:
      typeof thread.state.agent_reply === "string"
        ? thread.state.agent_reply.slice(0, 400)
        : undefined,
  };
}
