import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  LiveChatClientError,
  sendLiveAgentChat,
  streamLiveAgentChat,
  type LiveChatRequest,
  type LiveChatResponse,
} from "../liveChatClient";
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
});
