import { beforeEach, describe, expect, it } from "vitest";
import type { WorkItem } from "@/types/ids";
import {
  triggerAgentOnStageMove,
  useStageTriggerStore,
} from "./stageTriggerEngine";
import { useLangGraphRuntimeStore } from "@/lib/langgraph/starLangGraphOrchestrator";
import { useLocalRuntimeAgentStore } from "@/lib/runtime/localRuntimeAgentStore";

function makeWorkItem(overrides: Partial<WorkItem> = {}): WorkItem {
  return {
    id: "wi-multica-1",
    project_id: "prj-1",
    key: "STAR-101",
    title: "Implement OAuth callback validation",
    description: "Verify state and nonce",
    kind: "task",
    status: "in_progress",
    priority: "high",
    reporter_id: "usr-1",
    created_at: "2026-12-27T00:00:00Z",
    updated_at: "2026-12-27T00:00:00Z",
    labels: [],
    ...overrides,
  };
}

describe("stageTriggerEngine (Multica-style Kanban -> Agent dispatch)", () => {
  beforeEach(() => {
    useStageTriggerStore.setState({
      autoTriggerEnabled: true,
      recentTriggers: [],
    });
    useLangGraphRuntimeStore.setState({ threads: {} });
    useLocalRuntimeAgentStore.setState({
      customBots: [],
      customAgents: [],
      defaultBridgedAgentId: null,
    });
  });

  it("triggers LangGraph execution and resolves active custom bot when moved to in_progress", async () => {
    useLocalRuntimeAgentStore.setState({
      customBots: [
        {
          id: "bot-codex-1",
          name: "Codex Builder Bot",
          agentId: "codex",
          agentName: "Codex CLI",
          role: "executor",
          status: "active",
          systemPrompt: "Execute authorized task",
          createdAt: "2026-12-27T00:00:00Z",
        },
      ],
    });

    const result = await triggerAgentOnStageMove({
      workItem: makeWorkItem(),
      fromStatus: "todo",
      toStatus: "in_progress",
      worktreeId: "wt-1",
      branchName: "feat/auth",
    });

    expect(result.triggered).toBe(true);
    expect(result.executor?.id).toBe("bot-codex-1");
    expect(result.executor?.name).toBe("Codex Builder Bot");
    expect(result.threadId).toBeTruthy();

    const logs = useStageTriggerStore.getState().recentTriggers;
    expect(logs).toHaveLength(1);
    expect(logs[0]?.status).toBe("triggered");
    expect(logs[0]?.workItemKey).toBe("STAR-101");
  });

  it("skips disabled target stage, same-status moves, and when master switch is off", async () => {
    const same = await triggerAgentOnStageMove({
      workItem: makeWorkItem(),
      fromStatus: "in_progress",
      toStatus: "in_progress",
    });
    expect(same).toEqual({ triggered: false, reason: "same_status" });

    const disabledStage = await triggerAgentOnStageMove({
      workItem: makeWorkItem({ status: "done" }),
      fromStatus: "review",
      toStatus: "done",
    });
    expect(disabledStage).toEqual({ triggered: false, reason: "no_enabled_rule_for_stage" });

    useStageTriggerStore.getState().setAutoTriggerEnabled(false);
    const masterOff = await triggerAgentOnStageMove({
      workItem: makeWorkItem(),
      fromStatus: "todo",
      toStatus: "in_progress",
    });
    expect(masterOff).toEqual({ triggered: false, reason: "auto_trigger_disabled" });
  });

  it("prevents duplicate concurrent triggers when a running LangGraph thread already exists", async () => {
    useLangGraphRuntimeStore.setState({
      threads: {
        "th-active": {
          threadId: "th-active",
          graphId: "g-1",
          source: "work_item",
          workItemId: "wi-multica-1",
          status: "running",
          revision: 1,
          createdAt: "2026-12-27T00:00:00Z",
          updatedAt: "2026-12-27T00:00:00Z",
          state: {
            graphId: "g-1",
            threadId: "th-active",
            currentNodeId: "n-exec",
            visitedNodeIds: [],
            status: "running",
            artifacts: [],
            approvals: [],
            errorCount: 0,
            variables: {},
          },
          checkpoints: [],
          nodes: [],
        },
      },
    });

    const res = await triggerAgentOnStageMove({
      workItem: makeWorkItem(),
      fromStatus: "todo",
      toStatus: "in_progress",
    });
    expect(res.triggered).toBe(false);
    expect(res.reason).toBe("already_running");
  });
});
