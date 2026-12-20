import { beforeEach, describe, expect, it } from "vitest";
import { useChatStore } from "./chatStore";

describe("chatStore — Todo/Reconnect, PM Compaction, and Cross-Session Exchange", () => {
  beforeEach(() => {
    useChatStore.setState({
      topics: [],
      activeTopicId: null,
      todosByTopic: {},
      sharedFacts: [],
      crossSessionMessages: [],
    });
  });

  it("preserves unfinished todos and injects <active_todos> checkpoint on reconnect/reopen", () => {
    const store = useChatStore.getState();
    const topicId = store.openTopicForTask("T-501", "PM Harness");
    const t1 = useChatStore.getState().addTodo(topicId, "Verify auth tokens", "PM-L0");
    const t2 = useChatStore.getState().addTodo(topicId, "Deploy to Vercel", "PM-L0");
    // Mark t1 done (pending -> in_progress -> done)
    useChatStore.getState().toggleTodoStatus(topicId, t1);
    useChatStore.getState().toggleTodoStatus(topicId, t1);
    expect(t2).toBeTruthy();

    const res = useChatStore.getState().reopenOrReconnectTopic(topicId, "network_reconnect");
    expect(res.reconnectCount).toBe(1);
    expect(res.pendingTodos).toBe(1);

    const topic = useChatStore.getState().topics.find((t) => t.id === topicId)!;
    const lastMsg = topic.messages[topic.messages.length - 1];
    expect(lastMsg.text).toContain("<active_todos>");
    expect(lastMsg.text).toContain("Deploy to Vercel");
    expect(lastMsg.text).not.toContain("Verify auth tokens");
  });

  it("supports cross-session fact publishing, querying, pulling, and direct agent messaging", () => {
    const s = useChatStore.getState();
    const tA = s.openTopicForTask("T-A", "Auth Session");
    const tB = s.openTopicForTask("T-B", "Deploy Session");

    const factId = useChatStore
      .getState()
      .publishSharedFact(tA, "PM-L0", "Feishu OIDC bridged to RS256", ["feishu", "auth"]);
    const queried = useChatStore.getState().querySharedFacts("feishu", tB);
    expect(queried).toHaveLength(1);
    expect(queried[0].id).toBe(factId);

    expect(useChatStore.getState().pullSharedFactIntoTopic(tB, factId)).toBe(true);
    useChatStore
      .getState()
      .sendCrossSessionMessage(tA, tB, "PM-L0", "handoff", "Ready for production deploy");

    const topicB = useChatStore.getState().topics.find((t) => t.id === tB)!;
    expect(topicB.messages.some((m) => m.text.includes("<cross_session_facts>"))).toBe(true);
    expect(topicB.messages.some((m) => m.text.includes("Ready for production deploy"))).toBe(true);
  });

  it("compacts old messages while preserving PM anchor messages", () => {
    const tId = useChatStore.getState().openTopicForTask("T-COMP", "Long Session");
    useChatStore.getState().reply(tId, "Ulysses", "human", "任务契约 & WBS: 保持鉴权零回归");
    for (let i = 0; i < 15; i++) {
      useChatStore.getState().reply(tId, "Agent", "agent", `verbose step ${i} ${"x".repeat(120)}`);
    }
    const report = useChatStore.getState().compressContext(tId, 4);
    expect(report.foldedCount).toBe(11);
    expect(report.savedTokens).toBeGreaterThan(0);

    const topic = useChatStore.getState().topics.find((t) => t.id === tId)!;
    expect(topic.messages.some((m) => m.text.includes("任务契约"))).toBe(true);
    expect(topic.messages.some((m) => m.text.includes("[Compacted PM Context Summary]"))).toBe(true);
  });
});
