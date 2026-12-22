import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  LiveChatClientError,
  sendLiveAgentChat,
  streamLiveAgentChat,
  summarizeArchivedTurnsWithFastTier,
  type LiveChatRequest,
  type LiveChatResponse,
} from "../liveChatClient";
import type { ArchivedTurn } from "../transcriptArchive";
import * as auth from "@/lib/auth";

const BASE_PAYLOAD: LiveChatRequest = {
  provider: "google-ai",
  model: "gemini-2.5-flash",
  messages: [{ role: "user", content: "Hello" }],
};

const SAMPLE_RESPONSE: LiveChatResponse = {
  reply: "Hello world!",
  provider: "google-ai",
  model: "gemini-2.5-flash",
  usage: {
    promptTokens: 10,
    completionTokens: 5,
    totalTokens: 15,
  },
  harness: {
    stage: "implementation",
    activeToolCount: 4,
    savedSchemaTokens: 200,
    promptCachePrefixApplied: true,
  },
};

function makeSseStream(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });
}

describe("liveChatClient", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(auth, "getSession").mockReturnValue(null);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    fetchMock.mockReset();
  });

  it("parses multi-chunk SSE text/event-stream responses and invokes onDelta incrementally", async () => {
    const sseChunks = [
      'data: {"type":"delta","text":"Hello "}\n\n',
      'data: {"type":"delta","te',
      'xt":"world!"}\n\n',
      `data: ${JSON.stringify({ type: "done", ...SAMPLE_RESPONSE })}\n\n`,
      "data: [DONE]\n\n",
    ];

    fetchMock.mockResolvedValueOnce(
      new Response(makeSseStream(sseChunks), {
        status: 200,
        headers: { "Content-Type": "text/event-stream; charset=utf-8" },
      }),
    );

    const deltas: Array<[string, string]> = [];
    const onDone = vi.fn();

    const result = await streamLiveAgentChat(BASE_PAYLOAD, {
      onDelta: (delta, full) => deltas.push([delta, full]),
      onDone,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0];
    expect(init?.credentials).toBe("include");
    expect(JSON.parse(String(init?.body))).toEqual({
      ...BASE_PAYLOAD,
      stream: true,
    });

    expect(deltas).toEqual([
      ["Hello ", "Hello "],
      ["world!", "Hello world!"],
    ]);
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(onDone).toHaveBeenCalledWith(SAMPLE_RESPONSE);
    expect(result).toEqual(SAMPLE_RESPONSE);
  });

  it("falls back gracefully when response content-type is application/json", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify(SAMPLE_RESPONSE), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const onDelta = vi.fn();
    const onDone = vi.fn();

    const result = await streamLiveAgentChat(BASE_PAYLOAD, { onDelta, onDone });

    expect(onDelta).toHaveBeenCalledTimes(1);
    expect(onDelta).toHaveBeenCalledWith("Hello world!", "Hello world!");
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(onDone).toHaveBeenCalledWith(SAMPLE_RESPONSE);
    expect(result).toEqual(SAMPLE_RESPONSE);
  });

  it("throws LiveChatClientError on 401 unauthorized responses", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: "UNAUTHORIZED",
          message: "请先登录后再调用实时对话代理",
        }),
        {
          status: 401,
          headers: { "Content-Type": "application/json" },
        },
      ),
    );

    await expect(streamLiveAgentChat(BASE_PAYLOAD)).rejects.toMatchObject({
      name: "LiveChatClientError",
      status: 401,
      code: "UNAUTHORIZED",
      message: "请先登录后再调用实时对话代理",
    });

    fetchMock.mockResolvedValueOnce(
      new Response("Unauthorized", { status: 401 }),
    );

    await expect(streamLiveAgentChat(BASE_PAYLOAD)).rejects.toBeInstanceOf(
      LiveChatClientError,
    );
  });

  it("attaches Authorization Bearer token header in sendLiveAgentChat when session exists", async () => {
    vi.spyOn(auth, "getSession").mockReturnValue({
      token: "jwt-test-token-123",
      payload: {
        sub: "user-1",
        iss: "star",
        aud: "star",
        exp: 9999999999,
        iat: 1000000000,
        tenant_id: "t1",
        user_id: "u1",
        roles: ["user"],
        scope: "read write",
      },
      isAdmin: false,
    });

    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify(SAMPLE_RESPONSE), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const res = await sendLiveAgentChat(BASE_PAYLOAD);

    expect(res).toEqual(SAMPLE_RESPONSE);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/agent/chat");
    expect(init?.credentials).toBe("include");
    expect((init?.headers as Record<string, string>)?.Authorization).toBe(
      "Bearer jwt-test-token-123",
    );
  });

  describe("summarizeArchivedTurnsWithFastTier", () => {
    const sampleTurns: ArchivedTurn[] = [
      {
        id: "t-1",
        tenantId: "tenant-a",
        sessionId: "session-1",
        seq: 1,
        role: "tool",
        content: "error[E0308]: mismatched types at src/lib/agent/liveChatClient.ts:42",
        fileLineRefs: ["src/lib/agent/liveChatClient.ts:42"],
        errorRefs: ["error[E0308]: mismatched types at src/lib/agent/liveChatClient.ts:42"],
        archivedAtMs: 1_700_000_000_000,
      },
      {
        id: "t-2",
        tenantId: "tenant-a",
        sessionId: "session-1",
        seq: 2,
        role: "assistant",
        content: "Fixed request schema mismatch and verified unit tests.",
        fileLineRefs: [],
        errorRefs: [],
        archivedAtMs: 1_700_000_000_000,
      },
    ];

    const mockSession = () => {
      vi.spyOn(auth, "getSession").mockReturnValue({
        token: "jwt-summary-token",
        payload: {
          sub: "user-1",
          iss: "star",
          aud: "star",
          exp: 9999999999,
          iat: 1000000000,
          tenant_id: "t1",
          user_id: "u1",
          roles: ["user"],
          scope: "read write",
        },
        isAdmin: false,
      });
    };

    it("skips network calls and returns null when unauthenticated or turns are empty", async () => {
      vi.spyOn(auth, "getSession").mockReturnValue(null);
      expect(await summarizeArchivedTurnsWithFastTier(sampleTurns)).toBeNull();
      expect(fetchMock).not.toHaveBeenCalled();

      mockSession();
      expect(await summarizeArchivedTurnsWithFastTier([])).toBeNull();
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("parses JSON response and returns trimmed summary", async () => {
      mockSession();
      fetchMock.mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ...SAMPLE_RESPONSE,
            reply: "  - Fixed type mismatch at src/lib/agent/liveChatClient.ts:42  \n",
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json" },
          },
        ),
      );

      const summary = await summarizeArchivedTurnsWithFastTier(sampleTurns);

      expect(summary).toBe(
        "- Fixed type mismatch at src/lib/agent/liveChatClient.ts:42",
      );
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url, init] = fetchMock.mock.calls[0];
      expect(url).toBe("/api/agent/chat");
      expect(init?.signal).toBeInstanceOf(AbortSignal);
      expect((init?.headers as Record<string, string>)?.Authorization).toBe(
        "Bearer jwt-summary-token",
      );
      const parsedBody = JSON.parse(String(init?.body)) as LiveChatRequest;
      expect(parsedBody.messages.some((m) => m.content.includes("error[E0308]"))).toBe(
        true,
      );
    });

    it("parses SSE delta stream responses cleanly", async () => {
      mockSession();
      const sseChunks = [
        'data: {"type":"delta","text":"  Summary: "}\n\n',
        'data: {"type":"delta","text":"resolved src/lib/agent/liveChatClient.ts:42.  "}\n\n',
        "data: [DONE]\n\n",
      ];
      fetchMock.mockResolvedValueOnce(
        new Response(makeSseStream(sseChunks), {
          status: 200,
          headers: { "Content-Type": "text/event-stream; charset=utf-8" },
        }),
      );

      const summary = await summarizeArchivedTurnsWithFastTier(sampleTurns);
      expect(summary).toBe(
        "Summary: resolved src/lib/agent/liveChatClient.ts:42.",
      );
    });

    it("returns null cleanly without throwing on timeout, HTTP error, network failure, or blank reply", async () => {
      mockSession();

      // Bounded timeout via AbortController signal
      fetchMock.mockImplementationOnce(
        (_input, init) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener(
              "abort",
              () => reject(new DOMException("Aborted", "AbortError")),
              { once: true },
            );
          }),
      );
      const timedOut = await summarizeArchivedTurnsWithFastTier(sampleTurns, {
        timeoutMs: 15,
      });
      expect(timedOut).toBeNull();

      // HTTP 502 error
      fetchMock.mockResolvedValueOnce(
        new Response(JSON.stringify({ error: "UPSTREAM_ERROR" }), {
          status: 502,
          headers: { "Content-Type": "application/json" },
        }),
      );
      expect(await summarizeArchivedTurnsWithFastTier(sampleTurns)).toBeNull();

      // Network rejection
      fetchMock.mockRejectedValueOnce(new Error("socket hang up"));
      expect(await summarizeArchivedTurnsWithFastTier(sampleTurns)).toBeNull();

      // Whitespace-only reply
      fetchMock.mockResolvedValueOnce(
        new Response(JSON.stringify({ ...SAMPLE_RESPONSE, reply: "   \n  " }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
      expect(await summarizeArchivedTurnsWithFastTier(sampleTurns)).toBeNull();
    });
  });
});
