// SPDX-License-Identifier: MIT OR Apache-2.0
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildRuntimeChatPrompt,
  parseStarActions,
  resolveActiveLocalRuntimeAgent,
  sendLocalRuntimeAgentChat,
} from "./localRuntimeAgentChat";
import { useLocalRuntimeAgentStore } from "./localRuntimeAgentStore";

describe("localRuntimeAgentChat", () => {
  beforeEach(() => {
    useLocalRuntimeAgentStore.setState({
      defaultBridgedAgentId: null,
      discovered: {},
      customAgents: [],
      customBots: [],
      logs: [],
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("prioritizes active customBot over defaultBridgedAgentId and bridged builtins", () => {
    useLocalRuntimeAgentStore.getState().setDiscoveredState("codex-cli", {
      status: "detected",
      bridged: true,
    });
    useLocalRuntimeAgentStore.getState().setDefaultBridgedAgent("codex-cli");
    expect(resolveActiveLocalRuntimeAgent()?.agentId).toBe("codex-cli");

    useLocalRuntimeAgentStore.getState().addCustomBot({
      name: "Claude Architect",
      role: "架构设计",
      agentId: "claude-code",
      agentName: "Claude Code",
      protocol: "stdio",
      commandOrUrl: "claude",
    });
    const resolved = resolveActiveLocalRuntimeAgent();
    expect(resolved?.source).toBe("bot");
    expect(resolved?.agentId).toBe("claude-code");
    expect(resolved?.displayName).toBe("Claude Architect");
  });

  it("parses valid star-action create_project and create_task blocks and ignores malformed ones", () => {
    const reply = [
      "好的，我为你规划并创建 A2A 办公软件开发项目及 IPA 文档任务卡。",
      "```star-action",
      '{"type":"create_project","name":"A2A办公软件开发项目","key":"A2A","visibility":"private"}',
      "```",
      "```star-action",
      '{"type":"create_task","projectKey":"A2A","title":"要件定义书（A2A办公软件）","description":"定义核心目标、范围与约束","kind":"task","labels":["ipa","doc"]}',
      "```",
      "```star-action",
      "{invalid json}",
      "```",
    ].join("\n");

    const actions = parseStarActions(reply);
    expect(actions).toEqual([
      {
        type: "create_project",
        name: "A2A办公软件开发项目",
        key: "A2A",
        visibility: "private",
      },
      {
        type: "create_task",
        projectKey: "A2A",
        projectName: undefined,
        title: "要件定义书（A2A办公软件）",
        description: "定义核心目标、范围与约束",
        kind: "task",
        labels: ["ipa", "doc"],
        ipaSkillIds: undefined,
      },
    ]);
  });

  it("builds bounded prompt and calls POST /api/v1/runtime/agents/chat", async () => {
    const prompt = buildRuntimeChatPrompt([
      { role: "user", content: "请创建一个A2A办公软件项目" },
    ]);
    expect(prompt).toContain("star-action");
    expect(prompt).toContain("请创建一个A2A办公软件项目");

    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          agent_id: "claude-code",
          binary: "claude",
          reply:
            '已准备创建。\n```star-action\n{"type":"create_project","name":"A2A办公软件项目","key":"A2A"}\n```',
          duration_ms: 420,
          exit_code: 0,
          success: true,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const res = await sendLocalRuntimeAgentChat({
      agent: {
        agentId: "claude-code",
        displayName: "Claude Architect",
        source: "bot",
        protocol: "stdio",
        commandOrUrl: "claude",
      },
      messages: [{ role: "user", content: "请创建一个A2A办公软件项目" }],
      endpointUrl: "http://127.0.0.1:8081",
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://127.0.0.1:8081/api/v1/runtime/agents/chat");
    expect(init?.method).toBe("POST");
    expect(res.success).toBe(true);
    expect(parseStarActions(res.reply)[0]?.name).toBe("A2A办公软件项目");
  });
});
