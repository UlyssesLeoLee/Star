import { NextRequest, NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import {
  HarnessBudgetBreaker,
  type HarnessBudgetDecision,
} from "@/lib/agent/budgetBreaker";
import {
  DOUBAO_WORK_SPEC,
  GOOGLE_AI_SPEC,
  WORKBUDDY_SPEC,
  extractRequestActorId,
  readAccountSessionFromRequest,
  type AccountProviderSpec,
} from "@/app/api/providers/_shared/accountSession";
import {
  escapeXmlText,
  unauthorizedResponse,
} from "@/app/api/providers/_shared/apiHelpers";
import { validateOutboundHttpsUrl } from "@/app/api/providers/_shared/urlGuard";
import {
  isValidCustomProviderId,
  readCustomProviderVault,
  type CustomVaultProtocol,
} from "@/app/api/providers/_shared/customProviderVault";
import { compileExclusivePrompt } from "@/lib/agent/settings";
import {
  renderDeferredToolsBlock,
  selectToolsForStage,
  type WorkflowStage,
} from "@/lib/agent/toolGating";
import type {
  LiveChatHarnessMeta,
  LiveChatMessage,
  LiveChatProvider,
  LiveChatRequest,
  LiveChatUsage,
} from "@/lib/agent/liveChatClient";

const PROVIDER_SPECS: Partial<Record<LiveChatProvider, AccountProviderSpec>> = {
  "doubao-work": DOUBAO_WORK_SPEC,
  workbuddy: WORKBUDDY_SPEC,
  "google-ai": GOOGLE_AI_SPEC,
};

const VALID_PROVIDERS = new Set<LiveChatProvider>([
  "doubao-work",
  "workbuddy",
  "google-ai",
  "codex",
  "claude",
  "custom",
]);

const VALID_STAGES = new Set<WorkflowStage>([
  "planning",
  "discovery",
  "implementation",
  "verification",
  "release",
]);

const DEFAULT_MAX_OUTPUT_TOKENS = 4096;
const HARD_MAX_OUTPUT_TOKENS = 8192;
const SERVER_MAX_SESSION_TOKENS = 240_000;
const MAX_CHAT_BREAKERS = 500;
const serverChatBreakers = new Map<string, HarnessBudgetBreaker>();

/** Test-only helper to clear in-memory server chat budget breakers between tests. */
export function _resetServerChatBreakersForTests(): void {
  serverChatBreakers.clear();
}

function getOrCreateChatBreaker(
  key: string,
  requestedMaxTokens?: number,
): HarnessBudgetBreaker {
  let breaker = serverChatBreakers.get(key);
  if (!breaker) {
    if (serverChatBreakers.size >= MAX_CHAT_BREAKERS) {
      const oldest = serverChatBreakers.keys().next().value;
      if (oldest !== undefined) serverChatBreakers.delete(oldest);
    }
    // Client may tighten the session ceiling, never raise it above SERVER_MAX_SESSION_TOKENS
    const clampedMaxTokens =
      typeof requestedMaxTokens === "number" && Number.isFinite(requestedMaxTokens)
        ? Math.max(4_000, Math.min(SERVER_MAX_SESSION_TOKENS, Math.floor(requestedMaxTokens)))
        : SERVER_MAX_SESSION_TOKENS;
    breaker = new HarnessBudgetBreaker({
      maxSteps: 60,
      maxTokens: clampedMaxTokens,
      maxConsecutiveErrors: 3,
      downgradeAtRatio: 0.75,
    });
    serverChatBreakers.set(key, breaker);
  }
  return breaker;
}

function resolveAuthenticatedChatActor(req: NextRequest): string | null {
  const jwtActor = extractRequestActorId(req);
  if (jwtActor) return jwtActor;
  const sessions = [
    readAccountSessionFromRequest(req, DOUBAO_WORK_SPEC),
    readAccountSessionFromRequest(req, WORKBUDDY_SPEC),
    readAccountSessionFromRequest(req, GOOGLE_AI_SPEC),
  ];
  const matched = sessions.find((s) => Boolean(s && (s.ownerUserId || s.accountId)));
  if (!matched) return null;
  return matched.ownerUserId || `acct:${matched.accountId}`;
}

function isLiveChatProvider(value: unknown): value is LiveChatProvider {
  return typeof value === "string" && VALID_PROVIDERS.has(value as LiveChatProvider);
}

function hasAnyValidSession(req: NextRequest): boolean {
  if (extractRequestActorId(req)) return true;
  const sessions = [
    readAccountSessionFromRequest(req, DOUBAO_WORK_SPEC),
    readAccountSessionFromRequest(req, WORKBUDDY_SPEC),
    readAccountSessionFromRequest(req, GOOGLE_AI_SPEC),
  ];
  return sessions.some((s) => Boolean(s && s.ownerUserId));
}

function buildFinalResponse(
  stream: boolean,
  payload: {
    reply: string;
    provider: LiveChatProvider;
    model: string;
    usage: LiveChatUsage;
    harness: LiveChatHarnessMeta;
  },
): NextResponse {
  if (!stream) {
    return NextResponse.json(payload);
  }
  const encoder = new TextEncoder();
  const sse = new ReadableStream({
    start(controller) {
      controller.enqueue(
        encoder.encode(`data: ${JSON.stringify({ type: "delta", text: payload.reply })}\n\n`),
      );
      controller.enqueue(
        encoder.encode(`data: ${JSON.stringify({ type: "done", ...payload })}\n\n`),
      );
      controller.enqueue(encoder.encode("data: [DONE]\n\n"));
      controller.close();
    },
  });
  return new NextResponse(sse, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}

function isValidMessage(value: unknown): value is LiveChatMessage {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  const role = candidate.role;
  const content = candidate.content;
  return (
    (role === "user" || role === "assistant" || role === "system") &&
    typeof content === "string"
  );
}

function renderActiveTodosBlock(todos: readonly string[]): string {
  const lines = todos
    .map((item) => item.trim())
    .filter((item) => item.length > 0)
    .map((item) => `- ${escapeXmlText(item)}`);
  if (lines.length === 0) return "";
  return `<active_todos>\n${lines.join("\n")}\n</active_todos>`;
}

function clampMaxOutputTokens(raw: unknown): number {
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw <= 0) {
    return DEFAULT_MAX_OUTPUT_TOKENS;
  }
  return Math.min(Math.max(1, Math.floor(raw)), HARD_MAX_OUTPUT_TOKENS);
}

function redactSecret(text: string, secret: string): string {
  if (!secret) return text;
  return text.split(secret).join("[REDACTED]");
}

function resolveGeminiBaseUrl(baseUrl: string): string {
  return baseUrl.replace(/\/openai\/?$/i, "").replace(/\/+$/, "");
}

interface OpenAiChatCompletionResponse {
  choices?: Array<{
    message?: {
      content?: string | null;
    };
  }>;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
  };
}

interface GeminiGenerateContentResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
      }>;
    };
  }>;
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    totalTokenCount?: number;
  };
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  // Fail-closed: authenticate caller BEFORE parsing or validating body.
  if (!hasAnyValidSession(req)) {
    return unauthorizedResponse("请先登录后再调用实时对话代理");
  }

  let body: Partial<LiveChatRequest>;
  try {
    body = (await req.json()) as Partial<LiveChatRequest>;
  } catch {
    return NextResponse.json(
      { error: "INVALID_JSON", message: "请求体必须是合法的 JSON" },
      { status: 400 },
    );
  }

  if (!isLiveChatProvider(body.provider)) {
    return NextResponse.json(
      {
        error: "INVALID_PROVIDER",
        message: "provider 必须是 doubao-work、workbuddy、google-ai、codex、claude 或 custom",
      },
      { status: 400 },
    );
  }

  if (
    !Array.isArray(body.messages) ||
    body.messages.length === 0 ||
    !body.messages.every(isValidMessage)
  ) {
    return NextResponse.json(
      {
        error: "INVALID_MESSAGES",
        message: "messages 必须是非空数组且每条消息包含合法 role 与 content",
      },
      { status: 400 },
    );
  }

  const stage: WorkflowStage =
    body.stage && VALID_STAGES.has(body.stage) ? body.stage : "implementation";

  const spec = PROVIDER_SPECS[body.provider];
  let displayName = body.provider === "codex" ? "OpenAI Codex" : "Anthropic Claude";
  let secret = "";
  let rawBaseUrl = "";
  let defaultModel = "";
  let customProtocol: CustomVaultProtocol = "openai_compatible";

  if (body.provider === "custom") {
    if (!isValidCustomProviderId(body.customProviderId)) {
      return NextResponse.json(
        { error: "INVALID_PROVIDER_ID", message: "customProviderId 缺失或格式无效" },
        { status: 400 },
      );
    }
    const actorId = extractRequestActorId(req);
    const vault = readCustomProviderVault(req, actorId);
    const entry = vault?.entries[body.customProviderId];
    if (!entry || !entry.apiKey?.trim()) {
      return NextResponse.json(
        {
          error: "MISSING_API_KEY",
          message: "未找到该自定义提供商的已加密 API Key，请前往「设置 → 大模型提供商」重新填写并保存密钥",
        },
        { status: 400 },
      );
    }
    displayName = "自定义模型提供商";
    secret = entry.apiKey.trim();
    rawBaseUrl = entry.baseUrl;
    customProtocol = entry.protocol;
    defaultModel = "";
  } else if (spec) {
    displayName = spec.displayName;
    const record = readAccountSessionFromRequest(req, spec);
    if (!record) {
      return unauthorizedResponse(
        `未检测到有效的 ${spec.displayName} 登录态或账号归属校验失败，请重新登录`,
      );
    }
    secret = record.apiKey?.trim() || record.accessToken?.trim() || "";
    if (!secret) {
      return NextResponse.json(
        {
          error: "MISSING_API_KEY",
          message: `当前 ${spec.displayName} 会话未配置个人 API Key 或 Access Token`,
        },
        { status: 400 },
      );
    }
    rawBaseUrl = record.baseUrl || spec.defaultBaseUrl;
    defaultModel = spec.defaultModels[0]?.id ?? "";
  } else if (body.provider === "codex") {
    secret = process.env.OPENAI_API_KEY?.trim() || "";
    if (!secret) {
      return NextResponse.json(
        { error: "MISSING_API_KEY", message: "Codex 尚未配置服务端 OPENAI_API_KEY" },
        { status: 400 },
      );
    }
    rawBaseUrl = process.env.OPENAI_BASE_URL?.trim() || "https://api.openai.com/v1";
    defaultModel = "codex-1";
  } else {
    secret = process.env.ANTHROPIC_API_KEY?.trim() || "";
    if (!secret) {
      return NextResponse.json(
        { error: "MISSING_API_KEY", message: "Claude 尚未配置服务端 ANTHROPIC_API_KEY" },
        { status: 400 },
      );
    }
    rawBaseUrl = process.env.ANTHROPIC_BASE_URL?.trim() || "https://api.anthropic.com/v1";
    defaultModel = "claude-sonnet-4-5";
  }

  const urlCheck = validateOutboundHttpsUrl(rawBaseUrl);
  if (!urlCheck.ok) {
    return NextResponse.json(
      { error: urlCheck.error, message: urlCheck.message },
      { status: 400 },
    );
  }
  const normalizedBaseUrl = urlCheck.url.toString().replace(/\/+$/, "");

  const model = body.model?.trim() || defaultModel;
  if (!model) {
    return NextResponse.json(
      { error: "MISSING_MODEL", message: "未指定可用模型" },
      { status: 400 },
    );
  }

  if (!/^[a-zA-Z0-9._:/-]+$/.test(model) || model.includes("..")) {
    return NextResponse.json(
      { error: "INVALID_MODEL", message: "模型标识包含非法字符" },
      { status: 400 },
    );
  }

  // Apply Harness framing: static persona prefix + stage-gated deferred tools + XML-escaped todos
  const toolGating = selectToolsForStage(stage);
  const harnessBlocks: string[] = [];
  if (body.exclusivePrompt !== undefined) {
    if (
      !body.exclusivePrompt ||
      typeof body.exclusivePrompt !== "object" ||
      Array.isArray(body.exclusivePrompt)
    ) {
      return NextResponse.json(
        { error: "INVALID_EXCLUSIVE_PROMPT", message: "exclusivePrompt 必须为对象" },
        { status: 400 },
      );
    }
    harnessBlocks.push(compileExclusivePrompt(body.exclusivePrompt));
  }
  harnessBlocks.push(renderDeferredToolsBlock(toolGating));
  if (Array.isArray(body.activeTodos) && body.activeTodos.length > 0) {
    const todosBlock = renderActiveTodosBlock(
      body.activeTodos.filter((item): item is string => typeof item === "string"),
    );
    if (todosBlock) {
      harnessBlocks.push(todosBlock);
    }
  }

  const callerSystemParts = body.messages
    .filter((m) => m.role === "system" && m.content.trim().length > 0)
    .map((m) => m.content.trim());
  const combinedSystemPrompt = [...harnessBlocks, ...callerSystemParts].join("\n\n");
  const conversationMessages = body.messages.filter((m) => m.role !== "system");
  const maxTokens = clampMaxOutputTokens(body.maxOutputTokens);

  const harness: LiveChatHarnessMeta = {
    stage,
    activeToolCount: toolGating.activeTools.length,
    savedSchemaTokens: toolGating.savedSchemaTokens,
    promptCachePrefixApplied: true,
  };

  const startedAt = performance.now();
  const provider: LiveChatProvider = body.provider;
  const actorScope = resolveAuthenticatedChatActor(req);
  if (!actorScope) {
    return unauthorizedResponse("请先登录后再调用实时对话代理");
  }
  // Always enforce a per-actor (and optional per-session) budget breaker; never opt-outable by client
  const sessionSuffix =
    typeof body.sessionBudgetKey === "string" && body.sessionBudgetKey.trim()
      ? body.sessionBudgetKey.trim().slice(0, 96)
      : "default";
  const budgetKey = `${actorScope}::${sessionSuffix}`;
  const budgetBreaker = getOrCreateChatBreaker(budgetKey, body.maxSessionTokens);

  if (budgetBreaker.isBlocked()) {
    const snap = budgetBreaker.getDecisionSnapshot();
    const errCode =
      snap.action === "escalate_hitl"
        ? "BUDGET_BREAKER_ESCALATED"
        : "BUDGET_BREAKER_HALTED";
    metric("star.agent.chat", 1, { provider, outcome: snap.action });
    const blockedRes = NextResponse.json(
      {
        error: errCode,
        message: snap.reason,
        budget: snap,
      },
      { status: 429 },
    );
    blockedRes.headers.set("X-Star-Harness-Budget-Action", snap.action);
    blockedRes.headers.set("X-Star-Harness-Tokens-Used", String(snap.tokensUsed));
    return blockedRes;
  }

  const finalizeWithBudget = (
    reply: string,
    usage: LiveChatUsage,
  ): NextResponse => {
    const total = usage.totalTokens ?? 0;
    const decision = budgetBreaker.recordStep({ tokens: total, ok: true, label: model });
    const enrichedHarness: LiveChatHarnessMeta = {
      ...harness,
      budgetAction: decision.action,
      budgetTokensUsed: decision.tokensUsed,
      budgetReason: decision.reason,
    };
    metric("star.agent.chat", 1, {
      provider,
      outcome: decision.action === "halt" ? "budget_halted" : "success",
    });
    metric("star.agent.chat.duration_ms", performance.now() - startedAt, {
      provider,
    });
    if (total > 0) {
      metric("star.agent.chat.tokens", total, { provider });
    }
    const res = buildFinalResponse(body.stream === true, {
      reply,
      provider,
      model,
      usage,
      harness: enrichedHarness,
    });
    res.headers.set("X-Star-Harness-Budget-Action", decision.action);
    res.headers.set("X-Star-Harness-Tokens-Used", String(decision.tokensUsed));
    return res;
  };

  try {
    const useGeminiProtocol =
      body.provider === "google-ai" ||
      (body.provider === "custom" && customProtocol === "gemini");
    const useAnthropicProtocol =
      body.provider === "claude" ||
      (body.provider === "custom" && customProtocol === "anthropic");

    if (useGeminiProtocol) {
      const geminiBaseUrl = resolveGeminiBaseUrl(normalizedBaseUrl);
      const endpoint = `${geminiBaseUrl}/models/${encodeURIComponent(model)}:generateContent`;
      const geminiContents = conversationMessages.map((msg) => ({
        role: msg.role === "assistant" ? "model" : "user",
        parts: [{ text: msg.content }],
      }));
      const geminiPayload: Record<string, unknown> = {
        contents:
          geminiContents.length > 0
            ? geminiContents
            : [{ role: "user", parts: [{ text: "" }] }],
        generationConfig: {
          maxOutputTokens: maxTokens,
        },
      };
      if (combinedSystemPrompt) {
        geminiPayload.systemInstruction = {
          parts: [{ text: combinedSystemPrompt }],
        };
      }

      const upstreamRes = await fetch(endpoint, {
        method: "POST",
        redirect: "manual",
        signal: AbortSignal.timeout(30_000),
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": secret,
        },
        body: JSON.stringify(geminiPayload),
      });

      if (!upstreamRes.ok) {
        budgetBreaker?.recordStep({ tokens: 0, ok: false, label: `${model}:upstream_${upstreamRes.status}` });
        metric("star.agent.chat", 1, { provider: body.provider, outcome: "upstream_error" });
        return NextResponse.json(
          {
            error: "UPSTREAM_ERROR",
            message: `${displayName} 上游请求失败 (${upstreamRes.status})`,
          },
          { status: 502 },
        );
      }

      const data = (await upstreamRes.json()) as GeminiGenerateContentResponse;
      const reply =
        data.candidates?.[0]?.content?.parts
          ?.map((part) => (typeof part.text === "string" ? part.text : ""))
          .join("") ?? "";
      const promptTokens = data.usageMetadata?.promptTokenCount ?? 0;
      const completionTokens = data.usageMetadata?.candidatesTokenCount ?? 0;
      const totalTokens =
        data.usageMetadata?.totalTokenCount ?? promptTokens + completionTokens;

      return finalizeWithBudget(reply, {
        promptTokens,
        completionTokens,
        totalTokens,
      });
    }

    if (useAnthropicProtocol) {
      const anthropicBase = normalizedBaseUrl.replace(/\/v1\/?$/i, "").replace(/\/+$/, "");
      const endpoint = `${anthropicBase}/v1/messages`;
      const anthropicMessages = conversationMessages.map((msg) => ({
        role: msg.role === "assistant" ? "assistant" : "user",
        content: msg.content,
      }));
      const upstreamRes = await fetch(endpoint, {
        method: "POST",
        redirect: "manual",
        signal: AbortSignal.timeout(30_000),
        headers: {
          "Content-Type": "application/json",
          "x-api-key": secret,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model,
          ...(combinedSystemPrompt ? { system: combinedSystemPrompt } : {}),
          messages: anthropicMessages,
          max_tokens: maxTokens,
        }),
      });

      if (!upstreamRes.ok) {
        budgetBreaker?.recordStep({ tokens: 0, ok: false, label: `${model}:upstream_${upstreamRes.status}` });
        metric("star.agent.chat", 1, { provider: body.provider, outcome: "upstream_error" });
        const errJson = (await upstreamRes.json().catch(() => null)) as
          | { error?: { message?: string }; message?: string }
          | null;
        const detail = redactSecret(
          errJson?.error?.message || errJson?.message || "",
          secret,
        ).slice(0, 160);
        return NextResponse.json(
          {
            error: "UPSTREAM_ERROR",
            message: `${displayName} 上游请求失败 (${upstreamRes.status})${detail ? `: ${detail}` : ""}`,
          },
          { status: 502 },
        );
      }

      const data = (await upstreamRes.json()) as {
        content?: Array<{ type?: string; text?: string }>;
        usage?: { input_tokens?: number; output_tokens?: number };
      };
      const reply = (data.content ?? [])
        .filter((part) => part.type === "text" && typeof part.text === "string")
        .map((part) => part.text ?? "")
        .join("");
      const promptTokens = data.usage?.input_tokens ?? 0;
      const completionTokens = data.usage?.output_tokens ?? 0;
      return finalizeWithBudget(reply, {
        promptTokens,
        completionTokens,
        totalTokens: promptTokens + completionTokens,
      });
    }

    // OpenAI-compatible upstream for doubao-work, workbuddy, codex, claude gateway, and custom providers
    const endpoint = `${normalizedBaseUrl}/chat/completions`;
    const upstreamMessages: LiveChatMessage[] = [
      ...(combinedSystemPrompt
        ? [{ role: "system" as const, content: combinedSystemPrompt }]
        : []),
      ...conversationMessages,
    ];

    const upstreamRes = await fetch(endpoint, {
      method: "POST",
      redirect: "manual",
      signal: AbortSignal.timeout(30_000),
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${secret}`,
      },
      body: JSON.stringify({
        model,
        messages: upstreamMessages,
        max_tokens: maxTokens,
      }),
    });

    if (!upstreamRes.ok) {
      budgetBreaker?.recordStep({ tokens: 0, ok: false, label: `${model}:upstream_${upstreamRes.status}` });
      metric("star.agent.chat", 1, { provider: body.provider, outcome: "upstream_error" });
      const errJson = (await upstreamRes.json().catch(() => null)) as
        | { error?: { message?: string } | string; message?: string }
        | null;
      const rawDetail =
        (typeof errJson?.error === "string" ? errJson.error : errJson?.error?.message) ||
        errJson?.message ||
        "";
      const detail = redactSecret(rawDetail, secret).slice(0, 160);
      return NextResponse.json(
        {
          error: "UPSTREAM_ERROR",
          message: `${displayName} 上游请求失败 (${upstreamRes.status})${detail ? `: ${detail}` : ""}`,
        },
        { status: 502 },
      );
    }

    const data = (await upstreamRes.json()) as OpenAiChatCompletionResponse;
    const reply = data.choices?.[0]?.message?.content ?? "";
    const promptTokens = data.usage?.prompt_tokens ?? 0;
    const completionTokens = data.usage?.completion_tokens ?? 0;
    const totalTokens = data.usage?.total_tokens ?? promptTokens + completionTokens;

    return finalizeWithBudget(reply, {
      promptTokens,
      completionTokens,
      totalTokens,
    });
  } catch (err) {
    budgetBreaker?.recordStep({ tokens: 0, ok: false, label: `${model}:network_error` });
    metric("star.agent.chat", 1, { provider: body.provider, outcome: "network_error" });
    const rawMsg = err instanceof Error ? err.message : "上游调用异常";
    return NextResponse.json(
      {
        error: "UPSTREAM_NETWORK_ERROR",
        message: redactSecret(rawMsg, secret),
      },
      { status: 502 },
    );
  }
}
