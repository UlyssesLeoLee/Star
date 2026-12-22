import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { RightChatRail } from "../RightChatRail";
import { I18nProvider } from "@/lib/i18n";
import { useChatStore, type ChatMessage, type ChatTopic } from "@/lib/chat/chatStore";
import { BUILTIN_PROVIDERS, useProviderStore } from "@/lib/providers/providerStore";
import * as auth from "@/lib/auth";

function makeTopic(id: string, title: string, messageCount: number): ChatTopic {
  const messages: ChatMessage[] = Array.from({ length: messageCount }, (_, idx) => {
    const seq = idx + 1;
    let text = `Turn ${seq}: working through implementation details.`;
    if (seq === 1) {
      text = "Task Contract & WBS: preserve PM anchors across async compaction.";
    } else if (seq === 2) {
      text = "error[E0308]: mismatched types at src/worker.rs:88 while running check";
    } else if (seq === 3) {
      text = "Gateway returned HTTP 503 during health check at src/gateway.ts:14";
    }
    return {
      id: `${id}-msg-${seq}`,
      author: seq === 1 ? "Ulysses" : "Agent",
      authorKind: seq % 2 === 1 ? "human" : "agent",
      text,
      at: new Date(2026, 11, 22, 10, seq).toISOString(),
      sequence: seq,
      state: "read",
    };
  });

  return {
    id,
    scope: "task",
    refId: `T-${id}`,
    title,
    kind: "channel",
    members: [{ userId: "usr-arch", role: "owner", joinedAt: "2026-12-22T10:00:00.000Z" }],
    messages,
    createdAt: "2026-12-22T10:00:00.000Z",
  };
}

function mockAuthenticatedSession(): void {
  vi.spyOn(auth, "getSession").mockReturnValue({
    token: "jwt-rail-test",
    payload: {
      sub: "user-1",
      iss: "star",
      aud: "star",
      exp: 9_999_999_999,
      iat: 1_000_000_000,
      tenant_id: "tenant-rail",
      user_id: "user-1",
      roles: ["user"],
      scope: "read write",
    },
    isAdmin: false,
  });
}

describe("RightChatRail async context compaction", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    Element.prototype.scrollTo = vi.fn();
    localStorage.setItem("star-chat-rail-open", "1");
    vi.stubGlobal("fetch", fetchMock);
    useProviderStore.setState({
      sessionsHydrated: true,
      providers: BUILTIN_PROVIDERS,
    });
  });

  afterEach(() => {
    cleanup();
    useChatStore.setState({ topics: [], activeTopicId: null });
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    fetchMock.mockReset();
  });

  it("awaits async fast-tier compaction and updates the ContextPanel summary cleanly", async () => {
    mockAuthenticatedSession();
    const topicA = makeTopic("topic-a", "Async Compact Topic", 14);
    useChatStore.setState({
      topics: [topicA],
      activeTopicId: topicA.id,
    });

    let resolveChat!: (res: Response) => void;
    fetchMock.mockImplementation((input) => {
      if (String(input) === "/api/agent/chat") {
        return new Promise<Response>((resolve) => {
          resolveChat = resolve;
        });
      }
      return Promise.resolve(
        new Response(JSON.stringify({}), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    });

    render(
      <I18nProvider>
        <RightChatRail />
      </I18nProvider>,
    );

    fireEvent.click(screen.getByTestId("chat-rail-context-toggle"));
    expect(screen.getByTestId("ctx-panel")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("ctx-compact"));
    expect(screen.getByTestId("ctx-compact-state")).toHaveTextContent(
      "压缩中 — 请稍候",
    );

    await waitFor(() => {
      const chatCalls = fetchMock.mock.calls.filter(
        ([url]) => String(url) === "/api/agent/chat",
      );
      expect(chatCalls).toHaveLength(1);
    });

    await act(async () => {
      resolveChat(
        new Response(
          JSON.stringify({
            reply: "Compacted earlier build diagnostics and gateway checks.",
            provider: "google-ai",
            model: "gemini-2.5-flash",
            usage: { promptTokens: 40, completionTokens: 12, totalTokens: 52 },
            harness: {
              stage: "implementation",
              activeToolCount: 0,
              savedSchemaTokens: 0,
              promptCachePrefixApplied: true,
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );
    });

    await waitFor(() => {
      const status = screen.getByTestId("ctx-compact-state").textContent ?? "";
      expect(status).toContain("已归档折叠 3 条");
      expect(status).toContain("tokens");
      expect(status).toContain("保留");
    });

    const updated = useChatStore
      .getState()
      .topics.find((tp) => tp.id === topicA.id);
    expect(updated).toBeDefined();
    expect(updated!.messages.length).toBeLessThan(14);
    expect(
      updated!.messages.some((m) => m.text.includes("Task Contract & WBS")),
    ).toBe(true);
  });

  it("ignores stale compaction results if activeTopicId changes mid-flight", async () => {
    mockAuthenticatedSession();
    const topicA = makeTopic("topic-stale-a", "Topic A", 14);
    const topicB = makeTopic("topic-stale-b", "Topic B", 3);
    useChatStore.setState({
      topics: [topicA, topicB],
      activeTopicId: topicA.id,
    });

    let resolveChat!: (res: Response) => void;
    fetchMock.mockImplementation((input) => {
      if (String(input) === "/api/agent/chat") {
        return new Promise<Response>((resolve) => {
          resolveChat = resolve;
        });
      }
      return Promise.resolve(
        new Response(JSON.stringify({}), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    });

    render(
      <I18nProvider>
        <RightChatRail />
      </I18nProvider>,
    );

    fireEvent.click(screen.getByTestId("chat-rail-context-toggle"));
    fireEvent.click(screen.getByTestId("ctx-compact"));

    await waitFor(() => {
      const chatCalls = fetchMock.mock.calls.filter(
        ([url]) => String(url) === "/api/agent/chat",
      );
      expect(chatCalls).toHaveLength(1);
    });

    // Switch active topic before the async LLM summary resolves.
    act(() => {
      useChatStore.setState({ activeTopicId: topicB.id });
    });

    await act(async () => {
      resolveChat(
        new Response(
          JSON.stringify({
            reply: "Late summary for topic A",
            provider: "google-ai",
            model: "gemini-2.5-flash",
            usage: { promptTokens: 20, completionTokens: 6, totalTokens: 26 },
            harness: {
              stage: "implementation",
              activeToolCount: 0,
              savedSchemaTokens: 0,
              promptCachePrefixApplied: true,
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );
    });

    await waitFor(() => {
      expect(screen.getByTestId("ctx-compact-state")).toHaveTextContent("压缩完成");
      expect(screen.getByTestId("ctx-compact-state")).not.toHaveTextContent("已归档折叠");
    });

    // Topic A must remain untouched because activeTopicId changed before completion.
    const unchangedA = useChatStore
      .getState()
      .topics.find((tp) => tp.id === topicA.id);
    expect(unchangedA?.messages).toHaveLength(14);
  });

  it("falls back cleanly without calling /api/agent/chat when unauthenticated", async () => {
    vi.spyOn(auth, "getSession").mockReturnValue(null);
    const topic = makeTopic("topic-unauth", "Unauth Topic", 13);
    useChatStore.setState({
      topics: [topic],
      activeTopicId: topic.id,
    });

    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({}), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    render(
      <I18nProvider>
        <RightChatRail />
      </I18nProvider>,
    );

    fireEvent.click(screen.getByTestId("chat-rail-context-toggle"));
    fireEvent.click(screen.getByTestId("ctx-compact"));

    await waitFor(() => {
      const status = screen.getByTestId("ctx-compact-state").textContent ?? "";
      expect(status).toContain("已归档折叠");
    });

    const chatCalls = fetchMock.mock.calls.filter(
      ([url]) => String(url) === "/api/agent/chat",
    );
    expect(chatCalls).toHaveLength(0);
  });
});
