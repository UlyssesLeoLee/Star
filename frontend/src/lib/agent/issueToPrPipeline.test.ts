// SPDX-License-Identifier: MIT OR Apache-2.0
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useStore } from "@/lib/store";
import { useLocalRuntimeAgentStore } from "@/lib/runtime/localRuntimeAgentStore";
import * as chatBridge from "@/lib/runtime/localRuntimeAgentChat";
import { dispatchIssueToPrAutonomous } from "./issueToPrPipeline";

describe("dispatchIssueToPrAutonomous (N25.1)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useStore.setState({
      projects: [
        {
          id: "prj-a2a",
          tenant_id: "ten-1",
          key: "A2A",
          name: "A2A办公软件",
          visibility: "private",
          owner_id: "usr-1",
          member_count: 1,
          created_at: "2026-12-26T00:00:00Z",
        },
      ],
      worktrees: [],
      workItems: [],
      canvases: [],
      canvasElements: [],
      canvasConnectors: [],
    });
    useLocalRuntimeAgentStore.setState({
      customBots: [
        {
          id: "bot-claude",
          name: "Claude Code Bot",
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
  });

  it("allocates isolated worktree/branch, invokes runtime agent, and halts at human review (no self-approval)", async () => {
    const wiId = useStore.getState().addWorkItem({
      tenant_id: "ten-1",
      project_id: "prj-a2a",
      title: "实现 A2A 握手协议",
      kind: "task",
      status: "todo",
      priority: "p1",
      reporter_id: "usr-1",
    });
    const wi = useStore.getState().workItems.find((w) => w.id === wiId)!;

    vi.spyOn(chatBridge, "sendLocalRuntimeAgentChat").mockResolvedValue({
      success: true,
      agentId: "claude-code",
      binary: "claude",
      exitCode: 0,
      reply: "Implemented handshake + 6 unit tests passing.",
      durationMs: 420,
    });

    const result = await dispatchIssueToPrAutonomous({
      workItem: wi,
      botId: "bot-claude",
    });

    expect(result.ok).toBe(true);
    expect(result.branchName).toBe("feat/a2a-1");
    expect(result.stages.at(-1)?.status).toBe("awaiting_human");
    // Must land in `review`, NEVER self-approved to `done`
    const updated = useStore.getState().workItems.find((w) => w.id === wiId)!;
    expect(updated.status).toBe("review");
    expect(updated.assignee_id).toBe("bot-claude");
    expect(updated.branch_name).toBe("feat/a2a-1");
  });

  it("blocks work item honestly when local runtime execution fails", async () => {
    const wiId = useStore.getState().addWorkItem({
      tenant_id: "ten-1",
      project_id: "prj-a2a",
      title: "修复超时问题",
      kind: "bug",
      status: "todo",
      priority: "p0",
      reporter_id: "usr-1",
    });
    const wi = useStore.getState().workItems.find((w) => w.id === wiId)!;

    vi.spyOn(chatBridge, "sendLocalRuntimeAgentChat").mockRejectedValue(
      new Error("runtime unreachable"),
    );

    const result = await dispatchIssueToPrAutonomous({
      workItem: wi,
      botId: "bot-claude",
    });

    expect(result.ok).toBe(false);
    expect(useStore.getState().workItems.find((w) => w.id === wiId)?.status).toBe("blocked");
  });
});
