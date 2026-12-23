import crypto from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import {
  DOUBAO_WORK_SPEC,
  GOOGLE_AI_SPEC,
  WORKBUDDY_SPEC,
  encodeAccountSessionCookie,
} from "@/app/api/providers/_shared/accountSession";
import { POST } from "../route";

const TEST_SECRET = "test-agent-chat-secret-minimum-32-chars!!";

function makeBearerJwt(actorId: string): string {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      sub: actorId,
      user_id: actorId,
      roles: ["member"],
      exp: Math.floor(Date.now() / 1000) + 3600,
    }),
  ).toString("base64url");
  const sig = crypto.createHmac("sha256", TEST_SECRET).update(`${header}.${payload}`).digest("base64url");
  return `${header}.${payload}.${sig}`;
}

function makeGoogleCookie(actorId: string, apiKey: string): string {
  return encodeAccountSessionCookie(
    {
      accountId: actorId,
      accountName: actorId,
      workspaceName: "WS",
      authMode: "token",
      ownerUserId: actorId,
      apiKey,
      baseUrl: GOOGLE_AI_SPEC.defaultBaseUrl,
      issuedAt: Date.now(),
      expiresAt: Date.now() + 60_000,
    },
    GOOGLE_AI_SPEC.envPrefix,
  );
}

function chatReq(body: string, options: { actorId?: string; googleApiKey?: string } = {}): NextRequest {
  const actorId = options.actorId ?? "chat-u1";
  const headers: Record<string, string> = {
    Authorization: `Bearer ${makeBearerJwt(actorId)}`,
    "Content-Type": "application/json",
  };
  if (options.googleApiKey !== undefined) {
    headers.Cookie = `${GOOGLE_AI_SPEC.sessionCookieName}=${makeGoogleCookie(actorId, options.googleApiKey)}`;
  }
  return new NextRequest("http://localhost:3000/api/agent/chat", {
    method: "POST",
    headers,
    body,
  });
}

describe("agent/chat route thorough provider & error coverage", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("STAR_SESSION_SECRET", TEST_SECRET);
    vi.stubEnv("OPENAI_API_KEY", "");
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    vi.stubEnv("ANTHROPIC_BASE_URL", "https://api.anthropic.com/v1");
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("validates malformed JSON, provider, messages, API keys, base URL SSRF, model, and exclusivePrompt", async () => {
    for (const [body, expectedError, opts] of [
      ["{bad", "INVALID_JSON", {}],
      [JSON.stringify({ provider: "bad-prov", messages: [{ role: "user", content: "hi" }] }), "INVALID_PROVIDER", {}],
      [JSON.stringify({ provider: "google-ai", messages: [] }), "INVALID_MESSAGES", {}],
      [JSON.stringify({ provider: "google-ai", messages: "bad" }), "INVALID_MESSAGES", {}],
      [JSON.stringify({ provider: "google-ai", messages: [null] }), "INVALID_MESSAGES", {}],
      [JSON.stringify({ provider: "google-ai", messages: [{ role: "tool", content: "hi" }] }), "INVALID_MESSAGES", {}],
      [
        JSON.stringify({ provider: "google-ai", messages: [{ role: "user", content: "hi" }] }),
        "MISSING_API_KEY",
        { googleApiKey: "" },
      ],
      [JSON.stringify({ provider: "codex", messages: [{ role: "user", content: "hi" }] }), "MISSING_API_KEY", {}],
      [JSON.stringify({ provider: "claude", messages: [{ role: "user", content: "hi" }] }), "MISSING_API_KEY", {}],
    ] as const) {
      const res = await POST(chatReq(body, opts));
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe(expectedError);
    }

    vi.stubEnv("OPENAI_API_KEY", "sk-openai-test-key");
    vi.stubEnv("OPENAI_BASE_URL", "https://127.0.0.1:8080/v1");
    const blockedBase = await POST(
      chatReq(JSON.stringify({ provider: "codex", messages: [{ role: "user", content: "hi" }] })),
    );
    expect(blockedBase.status).toBe(400);
    expect((await blockedBase.json()).error).toBe("BLOCKED_HOST");

    vi.stubEnv("OPENAI_BASE_URL", "https://api.openai.com/v1");
    const badModel = await POST(
      chatReq(
        JSON.stringify({
          provider: "codex",
          model: "bad..model!",
          messages: [{ role: "user", content: "hi" }],
        }),
      ),
    );
    expect(badModel.status).toBe(400);
    expect((await badModel.json()).error).toBe("INVALID_MODEL");

    const badExclusive = await POST(
      chatReq(
        JSON.stringify({
          provider: "codex",
          exclusivePrompt: ["not-an-object"],
          messages: [{ role: "user", content: "hi" }],
        }),
      ),
    );
    expect(badExclusive.status).toBe(400);
    expect((await badExclusive.json()).error).toBe("INVALID_EXCLUSIVE_PROMPT");
  });

  it("handles google-ai system-only fallback and upstream errors, codex/claude success, and secret redaction", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: { message: "quota exceeded" } }), { status: 429 }),
    );
    const gaiErr = await POST(
      chatReq(
        JSON.stringify({
          provider: "google-ai",
          model: "gemini-2.5-flash",
          messages: [{ role: "system", content: "You are concise." }],
        }),
        { googleApiKey: "gai-secret-xyz" },
      ),
    );
    expect(gaiErr.status).toBe(502);
    expect((await gaiErr.json()).error).toBe("UPSTREAM_ERROR");

    vi.stubEnv("OPENAI_API_KEY", "sk-codex-secret-123456");
    vi.stubEnv("OPENAI_BASE_URL", "https://api.openai.com/v1");
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          choices: [{ message: { content: "Codex reply" } }],
          usage: { prompt_tokens: 12, completion_tokens: 8, total_tokens: 20 },
        }),
        { status: 200 },
      ),
    );
    const codexOk = await POST(
      chatReq(
        JSON.stringify({
          provider: "codex",
          messages: [
            { role: "system", content: "Caller sys" },
            { role: "user", content: "Hello" },
          ],
          exclusivePrompt: { enabled: true, profileName: "Strict", directives: "Always verify" },
        }),
      ),
    );
    expect(codexOk.status).toBe(200);
    expect((await codexOk.json()).reply).toBe("Codex reply");

    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: { message: "bad model" } }), { status: 500 }),
    );
    const codexErr = await POST(
      chatReq(JSON.stringify({ provider: "codex", messages: [{ role: "user", content: "Hello" }] })),
    );
    expect(codexErr.status).toBe(502);
    expect((await codexErr.json()).error).toBe("UPSTREAM_ERROR");

    vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-very-secret-9999");
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          choices: [{ message: { content: "Claude reply" } }],
          content: [{ type: "text", text: "Claude reply" }],
          usage: { prompt_tokens: 10, completion_tokens: 5 },
        }),
        { status: 200 },
      ),
    );
    const claudeOk = await POST(
      chatReq(JSON.stringify({ provider: "claude", messages: [{ role: "user", content: "Hi" }] })),
    );
    expect(claudeOk.status).toBe(200);
    expect((await claudeOk.json()).reply).toBe("Claude reply");

    fetchMock.mockRejectedValueOnce(new Error("connect failed for key sk-ant-very-secret-9999"));
    const claudeNetErr = await POST(
      chatReq(JSON.stringify({ provider: "claude", messages: [{ role: "user", content: "Hi" }] })),
    );
    expect(claudeNetErr.status).toBe(502);
    const netBody = await claudeNetErr.json();
    expect(netBody.error).toBe("UPSTREAM_NETWORK_ERROR");
    expect(netBody.message).not.toContain("sk-ant-very-secret-9999");

    // SSE stream: true for both google-ai and doubao-work/workbuddy + custom maxTokens
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: "Gemini SSE" }] } }],
          usageMetadata: { promptTokenCount: 3, candidatesTokenCount: 4, totalTokenCount: 7 },
        }),
        { status: 200 },
      ),
    );
    const gaiStream = await POST(
      chatReq(
        JSON.stringify({
          provider: "google-ai",
          stream: true,
          maxTokens: 999999,
          messages: [
            { role: "system", content: "   " },
            { role: "user", content: "Hi" },
            { role: "assistant", content: "Hello" },
          ],
        }),
        { googleApiKey: "gai-stream-secret" },
      ),
    );
    expect(gaiStream.status).toBe(200);
    expect(gaiStream.headers.get("content-type")).toContain("text/event-stream");
    expect(await gaiStream.text()).toContain("Gemini SSE");

    const wbCookie = encodeAccountSessionCookie(
      {
        accountId: "chat-u1",
        accountName: "chat-u1",
        workspaceName: "WS",
        authMode: "token",
        ownerUserId: "chat-u1",
        apiKey: "wb-secret-key",
        baseUrl: WORKBUDDY_SPEC.defaultBaseUrl,
        issuedAt: Date.now(),
        expiresAt: Date.now() + 60_000,
      },
      WORKBUDDY_SPEC.envPrefix,
    );
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          choices: [{ message: { content: "WB SSE" } }],
          usage: { prompt_tokens: 4, completion_tokens: 2, total_tokens: 6 },
        }),
        { status: 200 },
      ),
    );
    const wbStream = await POST(
      new NextRequest("http://localhost:3000/api/agent/chat", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${makeBearerJwt("chat-u1")}`,
          Cookie: `${WORKBUDDY_SPEC.sessionCookieName}=${wbCookie}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          provider: "workbuddy",
          stream: true,
          messages: [{ role: "user", content: "Ping" }],
        }),
      }),
    );
    expect(wbStream.status).toBe(200);
    expect(await wbStream.text()).toContain("WB SSE");

    const dbCookie = encodeAccountSessionCookie(
      {
        accountId: "chat-u1",
        accountName: "chat-u1",
        workspaceName: "WS",
        authMode: "token",
        ownerUserId: "chat-u1",
        apiKey: "db-secret-key",
        baseUrl: DOUBAO_WORK_SPEC.defaultBaseUrl,
        issuedAt: Date.now(),
        expiresAt: Date.now() + 60_000,
      },
      DOUBAO_WORK_SPEC.envPrefix,
    );
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ choices: [] }), { status: 200 }),
    );
    const dbEmpty = await POST(
      new NextRequest("http://localhost:3000/api/agent/chat", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${makeBearerJwt("chat-u1")}`,
          Cookie: `${DOUBAO_WORK_SPEC.sessionCookieName}=${dbCookie}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          provider: "doubao-work",
          messages: [{ role: "user", content: "Ping" }],
        }),
      }),
    );
    // Default OPENAI_BASE_URL & ANTHROPIC_BASE_URL fallback + activeTodos + missing candidates fallback
    vi.stubEnv("OPENAI_BASE_URL", "");
    vi.stubEnv("ANTHROPIC_BASE_URL", "");
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ choices: [{ message: { content: "Default URLs" } }] }), { status: 200 }),
    );
    const defaultCodex = await POST(
      chatReq(
        JSON.stringify({
          provider: "codex",
          maxTokens: -5,
          activeTodos: ["  ", "Verify <xml> todos"],
          messages: [{ role: "user", content: "Go" }],
        }),
      ),
    );
    expect(defaultCodex.status).toBe(200);

    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ choices: [{ message: { content: "Default Claude" } }] }), { status: 200 }),
    );
    expect(
      (
        await POST(
          chatReq(JSON.stringify({ provider: "claude", maxTokens: "bad", messages: [{ role: "user", content: "Go" }] })),
        )
      ).status,
    ).toBe(200);

    // Non-empty usage + activeTodos whitespace-only on doubao-work
    const dbCookie2 = encodeAccountSessionCookie(
      {
        accountId: "chat-u1",
        accountName: "chat-u1",
        workspaceName: "WS",
        authMode: "token",
        ownerUserId: "chat-u1",
        apiKey: "db-secret-key",
        baseUrl: DOUBAO_WORK_SPEC.defaultBaseUrl,
        issuedAt: Date.now(),
        expiresAt: Date.now() + 60_000,
      },
      DOUBAO_WORK_SPEC.envPrefix,
    );
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ choices: [{ message: { content: "ok" } }], usage: { prompt_tokens: 2, completion_tokens: 3, total_tokens: 5 } }), { status: 200 }),
    );
    expect(
      (
        await POST(
          new NextRequest("http://localhost:3000/api/agent/chat", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${makeBearerJwt("chat-u1")}`,
              Cookie: `${DOUBAO_WORK_SPEC.sessionCookieName}=${dbCookie2}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              provider: "doubao-work",
              activeTodos: ["   "],
              messages: [{ role: "user", content: "Go" }],
            }),
          }),
        )
      ).status,
    ).toBe(200);

    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({}), { status: 200 }));
    const gaiEmpty = await POST(
      chatReq(
        JSON.stringify({ provider: "google-ai", messages: [{ role: "user", content: "Go" }] }),
        { googleApiKey: "gai-k" },
      ),
    );
    expect(gaiEmpty.status).toBe(200);
    expect((await gaiEmpty.json()).reply).toBe("");

    // Non-Error upstream rejection + doubao-work cookie using accessToken fallback without apiKey
    fetchMock.mockRejectedValueOnce("raw-upstream-fail");
    const nonErrCatch = await POST(
      chatReq(JSON.stringify({ provider: "codex", messages: [{ role: "user", content: "Go" }] })),
    );
    expect(nonErrCatch.status).toBe(502);

    const dbAccessTokCookie = encodeAccountSessionCookie(
      {
        accountId: "chat-u1",
        accountName: "chat-u1",
        workspaceName: "WS",
        authMode: "oauth",
        ownerUserId: "chat-u1",
        accessToken: "oauth-tok-only",
        baseUrl: DOUBAO_WORK_SPEC.defaultBaseUrl,
        issuedAt: Date.now(),
        expiresAt: Date.now() + 60_000,
      },
      DOUBAO_WORK_SPEC.envPrefix,
    );
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ choices: [{ message: { content: "oauth ok" } }] }), { status: 200 }),
    );
    expect(
      (
        await POST(
          new NextRequest("http://localhost:3000/api/agent/chat", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${makeBearerJwt("chat-u1")}`,
              Cookie: `${DOUBAO_WORK_SPEC.sessionCookieName}=${dbAccessTokCookie}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ provider: "doubao-work", messages: [{ role: "user", content: "Hi" }] }),
          }),
        )
      ).status,
    ).toBe(200);
  });
});
