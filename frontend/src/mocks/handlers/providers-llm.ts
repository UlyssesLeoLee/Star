// =====================================================================
// MSW handlers for 4 必备 LLM provider 试端点 (per ADR-0044 §3)
// =====================================================================
// 全 mock (per 2026-09-02 09:35 JST 拍板, 不接真 backend)
// 4 必备 LLM provider 试试端点 + 3 状态 (200 / 401 / 10s timeout)
//
// 守门 (per AGENTS.md §0/§1.2):
//   - 不引新依赖 (复用 msw http / HttpResponse)
//   - 3 状态 试响应 走 MSW stateful 切换 (per global counter 切 200/401/timeout)
//   - 守门 #5: Mavis 接手 不读 secret, mock 返 model list 而非 真凭证
// =====================================================================

import { http, HttpResponse } from "msw";

/** Provider 试响应 状态 (3 状態, per ADR-0044 §3)
 * 0 = 200 success, 1 = 401 unauthorized, 2 = timeout
 * 每次 request 切下一个 状态, 走 5 retry 周期
 */
let _stateCounter = 0;
function nextState(): "success" | "unauthorized" | "timeout" {
  const r = _stateCounter % 3;
  _stateCounter += 1;
  if (r === 0) return "success";
  if (r === 1) return "unauthorized";
  return "timeout";
}

/** 4 必备 LLM provider (per 2026-09-02 02:49 JST 拍板) */
type LlmProvider = "openai" | "claude" | "gemini" | "minimax";

interface TestResponse {
  provider: LlmProvider;
  status: "success" | "unauthorized" | "timeout";
  /** response body (per state) */
  body: unknown;
  /** 模拟 latency (ms) */
  delayMs: number;
}

function buildResponse(provider: LlmProvider, state: "success" | "unauthorized" | "timeout"): TestResponse {
  switch (state) {
    case "success":
      // 各 provider 试着 (5 节点 fixture 保持 真实 schema)
      switch (provider) {
        case "openai":
          return {
            provider, status: "success",
            body: { object: "list", data: [{ id: "gpt-4o" }, { id: "gpt-4o-mini" }] },
            delayMs: 200,
          };
        case "claude":
          return {
            provider, status: "success",
            body: { id: "msg_mock", type: "message", content: [{ type: "text", text: "OK" }] },
            delayMs: 200,
          };
        case "gemini":
          return {
            provider, status: "success",
            body: { models: [{ name: "gemini-2.0-flash" }, { name: "gemini-2.0-pro" }] },
            delayMs: 200,
          };
        case "minimax":
          return {
            provider, status: "success",
            body: { object: "list", data: [{ id: "m2.7-large" }, { id: "m-large" }] },
            delayMs: 200,
          };
      }
      // exhaustiveness
      throw new Error(`unreachable: ${provider}`);
    case "unauthorized":
      return {
        provider, status: "unauthorized",
        body: {
          error: "invalid_api_key",
          message: "Incorrect API key provided. (mock 401 for retry test)",
        },
        delayMs: 100,
      };
    case "timeout":
      return {
        provider, status: "timeout",
        body: { error: "timeout", message: "AbortError: 10s timeout (mock)" },
        delayMs: 11_000,  // 超过 10s timeout, AbortController 触发
      };
  }
}

export const providersLlmHandlers = [
  // OpenAI
  http.get("https://api.openai.com/v1/models", async ({ request }) => {
    const state = nextState();
    const r = buildResponse("openai", state);
    await new Promise((resolve) => setTimeout(resolve, r.delayMs));
    if (state === "unauthorized") {
      return HttpResponse.json(r.body as any, { status: 401 });
    }
    return HttpResponse.json(r.body as any, { status: 200 });
  }),

  // Anthropic Claude
  http.post("https://api.anthropic.com/v1/messages", async ({ request }) => {
    const state = nextState();
    const r = buildResponse("claude", state);
    await new Promise((resolve) => setTimeout(resolve, r.delayMs));
    if (state === "unauthorized") {
      return HttpResponse.json(r.body as any, { status: 401 });
    }
    return HttpResponse.json(r.body as any, { status: 200 });
  }),

  // Google Gemini
  http.get("https://generativelanguage.googleapis.com/v1beta/models", async ({ request }) => {
    const state = nextState();
    const r = buildResponse("gemini", state);
    await new Promise((resolve) => setTimeout(resolve, r.delayMs));
    if (state === "unauthorized") {
      return HttpResponse.json(r.body as any, { status: 401 });
    }
    return HttpResponse.json(r.body as any, { status: 200 });
  }),

  // minimax
  http.get("https://api.minimax.chat/v1/models", async ({ request }) => {
    const state = nextState();
    const r = buildResponse("minimax", state);
    await new Promise((resolve) => setTimeout(resolve, r.delayMs));
    if (state === "unauthorized") {
      return HttpResponse.json(r.body as any, { status: 401 });
    }
    return HttpResponse.json(r.body as any, { status: 200 });
  }),
];

/** 测试 helper: 重置 state counter (用于 vitest 隔离) */
export function __resetLlmMockState() {
  _stateCounter = 0;
  _mockDoubaoConnected = false;
  _mockWorkbuddyConnected = false;
  _mockGoogleConnected = false;
  _mockCustomVault.clear();
}

let _mockDoubaoConnected = false;
let _mockWorkbuddyConnected = false;
let _mockGoogleConnected = false;
const _mockCustomVault = new Map<string, { preview: string; baseUrl: string; protocol: string }>();

interface MockAccountConfig {
  prefix: "doubao" | "workbuddy";
  accountId: string;
  defaultAccountName: string;
  defaultWorkspace: string;
  baseUrl: string;
  isConnected: () => boolean;
  setConnected: (v: boolean) => void;
  models: Array<{
    id: string;
    name: string;
    provider: string;
    contextWindow: number;
    capabilities: string[];
  }>;
}

function createAccountMockHandlers(cfg: MockAccountConfig) {
  const disconnected = {
    connected: false,
    accountId: null,
    accountName: null,
    workspaceName: null,
    authMode: null,
    baseUrl: null,
    issuedAt: null,
    expiresAt: null,
    hasToken: false,
  };
  const makeSession = (accountName?: string, workspaceName?: string) => ({
    connected: true,
    accountId: cfg.accountId,
    accountName: accountName || cfg.defaultAccountName,
    workspaceName: workspaceName || cfg.defaultWorkspace,
    authMode: "token",
    baseUrl: cfg.baseUrl,
    issuedAt: Date.now(),
    expiresAt: Date.now() + 86_400_000,
    hasToken: true,
  });

  return [
    http.get(`/api/providers/${cfg.prefix}/session`, () =>
      HttpResponse.json({ session: cfg.isConnected() ? makeSession() : disconnected }),
    ),
    http.post(`/api/providers/${cfg.prefix}/login`, async ({ request }) => {
      const body = (await request.json().catch(() => ({}))) as {
        mode?: string;
        accountName?: string;
        workspaceName?: string;
        accessToken?: string;
      };
      if (body.mode === "token") {
        if (!body.accessToken) {
          return HttpResponse.json({ error: "MISSING_ACCESS_TOKEN" }, { status: 400 });
        }
        cfg.setConnected(true);
        return HttpResponse.json({
          session: makeSession(body.accountName, body.workspaceName),
          models: cfg.models,
        });
      }
      cfg.setConnected(true);
      return HttpResponse.json({
        oauthMode: "local_oauth",
        authorizeUrl: `/api/providers/${cfg.prefix}/callback?code=mock&state=mock`,
        state: "mock",
      });
    }),
    http.get(`/api/providers/${cfg.prefix}/callback`, () => {
      cfg.setConnected(true);
      return HttpResponse.json({ ok: true });
    }),
    http.get(`/api/providers/${cfg.prefix}/models`, () => {
      if (!cfg.isConnected()) {
        return HttpResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
      }
      return HttpResponse.json({
        session: makeSession(),
        models: cfg.models,
      });
    }),
    http.delete(`/api/providers/${cfg.prefix}/session`, () => {
      cfg.setConnected(false);
      return HttpResponse.json({ session: disconnected });
    }),
  ];
}

export const doubaoWorkMockHandlers = [
  ...createAccountMockHandlers({
    prefix: "doubao",
    accountId: "dbw_mock_01",
    defaultAccountName: "豆包工作测试账号",
    defaultWorkspace: "默认工作空间",
    baseUrl: "https://ark.cn-beijing.volces.com/api/v3",
    isConnected: () => _mockDoubaoConnected,
    setConnected: (v) => {
      _mockDoubaoConnected = v;
    },
    models: [
      {
        id: "doubao-seed-1.6",
        name: "Doubao Seed 1.6",
        provider: "doubao-work",
        contextWindow: 256_000,
        capabilities: ["chat", "vision", "tools"],
      },
      {
        id: "doubao-1.5-pro-32k",
        name: "Doubao 1.5 Pro 32K",
        provider: "doubao-work",
        contextWindow: 32_768,
        capabilities: ["chat", "tools"],
      },
    ],
  }),
  ...createAccountMockHandlers({
    prefix: "workbuddy",
    accountId: "wb_mock_01",
    defaultAccountName: "WorkBuddy 测试账号",
    defaultWorkspace: "WorkBuddy 工作空间",
    baseUrl: "https://api.workbuddy.ai/v1",
    isConnected: () => _mockWorkbuddyConnected,
    setConnected: (v) => {
      _mockWorkbuddyConnected = v;
    },
    models: [
      {
        id: "workbuddy-pro",
        name: "WorkBuddy Pro",
        provider: "workbuddy",
        contextWindow: 200_000,
        capabilities: ["chat", "thinking", "tools"],
      },
      {
        id: "workbuddy-coder",
        name: "WorkBuddy Coder",
        provider: "workbuddy",
        contextWindow: 200_000,
        capabilities: ["chat", "tools"],
      },
    ],
  }),
  http.post("/api/providers/test", () => {
    return HttpResponse.json({
      ok: true,
      status: 200,
      latencyMs: 42,
      message: "连接成功 (200, 42ms)",
    });
  }),
  http.get("/api/providers/google/session", () =>
    HttpResponse.json({
      session: {
        connected: _mockGoogleConnected,
        accountId: _mockGoogleConnected ? "google_mock_01" : null,
        accountName: _mockGoogleConnected ? "Google AI 测试账号" : null,
        workspaceName: _mockGoogleConnected ? "Google AI Studio" : null,
        authMode: _mockGoogleConnected ? "token" : null,
        baseUrl: _mockGoogleConnected ? "https://generativelanguage.googleapis.com/v1beta" : null,
        issuedAt: _mockGoogleConnected ? Date.now() : null,
        expiresAt: _mockGoogleConnected ? Date.now() + 86_400_000 : null,
        hasToken: _mockGoogleConnected,
      },
    }),
  ),
  http.get("/api/providers/custom/key", () => {
    const providers: Record<string, { hasKey: boolean; preview: string; baseUrl: string; protocol: string }> = {};
    for (const [id, entry] of _mockCustomVault.entries()) {
      providers[id] = { hasKey: true, ...entry };
    }
    return HttpResponse.json({ providers });
  }),
  http.post("/api/providers/custom/key", async ({ request }) => {
    const body = (await request.json().catch(() => ({}))) as {
      providerId?: string;
      baseUrl?: string;
      protocol?: string;
      apiKey?: string;
    };
    if (!body.providerId || !body.baseUrl || !body.apiKey) {
      return HttpResponse.json({ error: "INVALID_BODY" }, { status: 400 });
    }
    const trimmed = body.apiKey.trim();
    const preview = trimmed.length <= 6 ? "***" : `${trimmed.slice(0, 3)}***${trimmed.slice(-3)}`;
    _mockCustomVault.set(body.providerId, {
      preview,
      baseUrl: body.baseUrl.replace(/\/+$/, ""),
      protocol: body.protocol || "openai_compatible",
    });
    return HttpResponse.json({ ok: true, providerId: body.providerId, preview });
  }),
  http.delete("/api/providers/custom/key", ({ request }) => {
    const url = new URL(request.url);
    const providerId = url.searchParams.get("providerId");
    if (providerId) _mockCustomVault.delete(providerId);
    return HttpResponse.json({ ok: true, providerId });
  }),
];
