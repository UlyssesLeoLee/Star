"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
  createTenantScopedStorage,
  registerTenantScopedStore,
} from "@/lib/security/tenantScopedStorage";
import type { WorkItem, WorkItemStatus } from "@/types/ids";
import {
  buildWorkItemLangGraph,
  executeStarLangGraph,
  useLangGraphRuntimeStore,
} from "@/lib/langgraph/starLangGraphOrchestrator";
import {
  MAINSTREAM_LOCAL_AGENTS,
  useLocalRuntimeAgentStore,
} from "@/lib/runtime/localRuntimeAgentStore";
import { useProviderStore } from "@/lib/providers/providerStore";

export type StageTriggerMode = "execute" | "review" | "verify";

export interface StageTriggerRule {
  targetStatus: WorkItemStatus;
  enabled: boolean;
  mode: StageTriggerMode;
  label: string;
  description: string;
}

export interface StageTriggerExecutor {
  id: string;
  name: string;
  source: "custom_bot" | "runtime_bridge" | "llm_provider" | "langgraph_builtin";
}

export interface StageTriggerLogEntry {
  id: string;
  workItemId: string;
  workItemKey: string;
  workItemTitle: string;
  fromStatus: WorkItemStatus;
  toStatus: WorkItemStatus;
  agentId: string;
  agentName: string;
  agentSource: StageTriggerExecutor["source"];
  threadId?: string;
  threadStatus?: string;
  status: "triggered" | "skipped" | "error";
  reason?: string;
  triggeredAt: string;
}

export const DEFAULT_STAGE_TRIGGER_RULES: Record<string, StageTriggerRule> = {
  in_progress: {
    targetStatus: "in_progress",
    enabled: true,
    mode: "execute",
    label: "移入「进行中」自动派发 Agent",
    description: "任务卡进入进行中时，自动启动 LangGraph 编排并指派可用 Agent 执行。",
  },
  review: {
    targetStatus: "review",
    enabled: true,
    mode: "review",
    label: "移入「评审中」自动触发审查",
    description: "任务卡进入评审中时，自动触发独立审查与质量门禁校验。",
  },
  done: {
    targetStatus: "done",
    enabled: false,
    mode: "verify",
    label: "移入「已完成」自动核验归档",
    description: "可选：完成前自动核验交付证据与追溯关联。",
  },
};

export interface StageTriggerStoreState {
  autoTriggerEnabled: boolean;
  rules: Record<string, StageTriggerRule>;
  recentTriggers: StageTriggerLogEntry[];
  setAutoTriggerEnabled: (enabled: boolean) => void;
  toggleRule: (targetStatus: string) => void;
  recordTrigger: (entry: StageTriggerLogEntry) => void;
  clearTriggers: () => void;
}

const MAX_TRIGGER_LOGS = 20;

export const useStageTriggerStore = create<StageTriggerStoreState>()(
  persist(
    (set) => ({
      autoTriggerEnabled: true,
      rules: DEFAULT_STAGE_TRIGGER_RULES,
      recentTriggers: [],
      setAutoTriggerEnabled: (enabled) => set({ autoTriggerEnabled: enabled }),
      toggleRule: (targetStatus) =>
        set((s) => {
          const existing = s.rules[targetStatus];
          if (!existing) return s;
          return {
            rules: {
              ...s.rules,
              [targetStatus]: { ...existing, enabled: !existing.enabled },
            },
          };
        }),
      recordTrigger: (entry) =>
        set((s) => ({
          recentTriggers: [entry, ...s.recentTriggers].slice(0, MAX_TRIGGER_LOGS),
        })),
      clearTriggers: () => set({ recentTriggers: [] }),
    }),
    {
      name: "star.stage_triggers.v1",
      storage: createTenantScopedStorage(),
      partialize: (s) => ({
        autoTriggerEnabled: s.autoTriggerEnabled,
        rules: s.rules,
        recentTriggers: s.recentTriggers,
      }),
    },
  ),
);

registerTenantScopedStore({
  resetToInitial: () => {
    useStageTriggerStore.setState({
      autoTriggerEnabled: true,
      rules: DEFAULT_STAGE_TRIGGER_RULES,
      recentTriggers: [],
    });
  },
  rehydrate: () => useStageTriggerStore.persist.rehydrate(),
});

/**
 * Resolves the best available Agent executor for a work item stage transition
 * without requiring manual configuration from the user.
 */
export function resolveStageExecutorAgent(workItem: WorkItem): StageTriggerExecutor {
  const runtimeState = useLocalRuntimeAgentStore.getState();
  const activeBots = runtimeState.customBots.filter((b) => b.status === "active");

  if (workItem.assignee_id) {
    const assignedBot = activeBots.find(
      (b) => b.id === workItem.assignee_id || b.agentId === workItem.assignee_id,
    );
    if (assignedBot) {
      return { id: assignedBot.id, name: assignedBot.name, source: "custom_bot" };
    }
  }

  if (activeBots[0]) {
    return { id: activeBots[0].id, name: activeBots[0].name, source: "custom_bot" };
  }

  if (runtimeState.defaultBridgedAgentId) {
    const customMatch = runtimeState.customAgents.find(
      (a) => a.id === runtimeState.defaultBridgedAgentId && a.bridged,
    );
    if (customMatch) {
      return { id: customMatch.id, name: customMatch.name, source: "runtime_bridge" };
    }
    const builtinMatch = MAINSTREAM_LOCAL_AGENTS.find(
      (a) => a.id === runtimeState.defaultBridgedAgentId,
    );
    if (builtinMatch) {
      return { id: builtinMatch.id, name: builtinMatch.name, source: "runtime_bridge" };
    }
  }

  const bridgedCustom = runtimeState.customAgents.find((a) => a.bridged);
  if (bridgedCustom) {
    return { id: bridgedCustom.id, name: bridgedCustom.name, source: "runtime_bridge" };
  }

  const providerState = useProviderStore.getState();
  if (providerState.doubaoSession.connected) {
    return { id: "doubao-work", name: "豆包 Agent", source: "llm_provider" };
  }
  if (providerState.workbuddySession.connected) {
    return { id: "workbuddy", name: "WorkBuddy Agent", source: "llm_provider" };
  }
  if (providerState.googleSession.connected) {
    return { id: "google-ai", name: "Gemini Agent", source: "llm_provider" };
  }
  const activeCustomProvider = providerState.providers.find(
    (p) => (!p.builtin || p.authMode === "api_key") && p.enabled && p.models.some((m) => m.enabled),
  );
  if (activeCustomProvider) {
    return {
      id: activeCustomProvider.id,
      name: `${activeCustomProvider.name} Agent`,
      source: "llm_provider",
    };
  }

  return {
    id: "star-langgraph-executor",
    name: "STAR LangGraph Agent",
    source: "langgraph_builtin",
  };
}

export interface TriggerStageMoveParams {
  workItem: WorkItem;
  fromStatus: WorkItemStatus;
  toStatus: WorkItemStatus;
  worktreeId?: string;
  branchName?: string;
}

export interface TriggerStageMoveResult {
  triggered: boolean;
  reason?: string;
  executor?: StageTriggerExecutor;
  threadId?: string;
  threadStatus?: string;
}

/**
 * Multica-style stage transition trigger: moving a work item into a governed
 * workflow column (e.g. in_progress, review) automatically dispatches an
 * Agent via the unified LangGraph orchestrator.
 */
export async function triggerAgentOnStageMove(
  params: TriggerStageMoveParams,
): Promise<TriggerStageMoveResult> {
  const { workItem, fromStatus, toStatus, worktreeId, branchName } = params;
  if (fromStatus === toStatus) {
    return { triggered: false, reason: "same_status" };
  }

  const store = useStageTriggerStore.getState();
  if (!store.autoTriggerEnabled) {
    return { triggered: false, reason: "auto_trigger_disabled" };
  }

  const rule = store.rules[toStatus];
  if (!rule || !rule.enabled) {
    return { triggered: false, reason: "no_enabled_rule_for_stage" };
  }

  // Prevent duplicate concurrent LangGraph executions on the same card
  const existingThreads = Object.values(useLangGraphRuntimeStore.getState().threads);
  const alreadyRunning = existingThreads.find(
    (t) => t.workItemId === workItem.id && t.status === "running",
  );
  if (alreadyRunning) {
    return {
      triggered: false,
      reason: "already_running",
      threadId: alreadyRunning.threadId,
      threadStatus: alreadyRunning.status,
    };
  }

  const executor = resolveStageExecutorAgent(workItem);
  const now = new Date().toISOString();

  try {
    const graph = buildWorkItemLangGraph(workItem, {
      agentId: executor.id,
      botId: executor.id,
      botName: executor.name,
    });
    const thread = await executeStarLangGraph({
      graph,
      source: "work_item",
      projectId: workItem.project_id,
      worktreeId,
      branchName,
      workItemId: workItem.id,
      workItemKey: workItem.key,
      executorActorId: executor.id,
    });

    store.recordTrigger({
      id: `stg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      workItemId: workItem.id,
      workItemKey: workItem.key,
      workItemTitle: workItem.title,
      fromStatus,
      toStatus,
      agentId: executor.id,
      agentName: executor.name,
      agentSource: executor.source,
      threadId: thread.threadId,
      threadStatus: thread.status,
      status: "triggered",
      triggeredAt: now,
    });

    return {
      triggered: true,
      executor,
      threadId: thread.threadId,
      threadStatus: thread.status,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    store.recordTrigger({
      id: `stg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      workItemId: workItem.id,
      workItemKey: workItem.key,
      workItemTitle: workItem.title,
      fromStatus,
      toStatus,
      agentId: executor.id,
      agentName: executor.name,
      agentSource: executor.source,
      status: "error",
      reason: message,
      triggeredAt: now,
    });
    return { triggered: false, reason: message, executor };
  }
}
