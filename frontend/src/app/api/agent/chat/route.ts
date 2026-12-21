import { NextRequest, NextResponse } from "next/server";
import {
  DOUBAO_WORK_SPEC,
  GOOGLE_AI_SPEC,
  WORKBUDDY_SPEC,
  readAccountSessionFromRequest,
  type AccountProviderSpec,
} from "@/app/api/providers/_shared/accountSession";
import { validateOutboundHttpsUrl } from "@/app/api/providers/_shared/urlGuard";
import {
  compileExclusivePrompt,
  type AgentExclusivePrompt,
} from "@/lib/agent/settings";
import {
  renderDeferredToolsBlock,
  selectToolsForStage,
  type WorkflowStage,
} from "@/lib/agent/toolGating";

export type LiveChatProvider = "doubao-work" | "workbuddy" | "google-ai";

export interface LiveChatMessage {
  role: "user" | "assistant" | "system";
  content: string;
}

export interface LiveChatRequestBody {
  provider: LiveChatProvider;
  model?: string;
  messages: LiveChatMessage[];
  stage?: WorkflowStage;
  exclusivePrompt?: AgentExclusivePrompt;
  activeTodos?: string[];
  maxOutputTokens?: number;
}

export interface LiveChatUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export interface LiveChatHarnessMeta {
  stage: WorkflowStage;
  activeToolCount: number;
  savedSchemaTokens: number;
  promptCachePrefixApplied: true;
}

const PROVIDER_SPECS: Record<LiveChatProvider, AccountProviderSpec> = {
  "doubao-work": DOUBAO_WORK_SPEC,
  workbuddy: WORKBUDDY_SPEC,
  "google-ai": GOOGLE_AI_SPEC,
};

const VALID_STAGES = new Set<WorkflowStage>([
  "planning",
  "discovery",
  "implementation",
  "verification",
  "release",
]);

const DEFAULT_MAX_OUTPUT_TOKENS = 4096;
const HARD_MAX_OUTPUT_TOKENS = 8192;

function isLiveChatProvider(value: unknown): value is LiveChatProvider {
  return value === "doubao-work" || value === "workbuddy" || value === "google-ai";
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

function escapeXmlText(raw: string): string {
  return raw.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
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
  let body: Partial<LiveChatRequestBody>;
  try {
    body = (await req.json()) as Partial<LiveChatRequestBody>;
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
        message: "provider 必须是 doubao-work、workbuddy 或 google-ai",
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
  const record = readAccountSessionFromRequest(req, spec);
  if (!record) {
    return NextResponse.json(
      {
        error: "UNAUTHORIZED",
        message: `未检测到有效的 ${spec.displayName} 登录态或账号归属校验失败，请重新登录`,
      },
      { status: 401 },
    );
  }

  // Strictly extract per-user server-side encrypted credential; never accept or echo raw keys.
  const secret = record.apiKey?.trim() || record.accessToken?.trim();
  if (!secret) {
    return NextResponse.json(
      {
        error: "MISSING_API_KEY",
        message: `当前 ${spec.displayName} 会话未配置个人 API Key 或 Access Token`,
      },
      { status: 400 },
    );
  }

  const urlCheck = validateOutboundHttpsUrl(record.baseUrl || spec.defaultBaseUrl);
  if (!urlCheck.ok) {
    return NextResponse.json(
      { error: urlCheck.error, message: urlCheck.message },
      { status: 400 },
    );
  }
  const normalizedBaseUrl = urlCheck.url.toString().replace(/\/+$/, "");

  const model = body.model?.trim() || spec.defaultModels[0]?.id;
  if (!model) {
    return NextResponse.json(
      { error: "MISSING_MODEL", message: "未指定可用模型" },
      { status: 400 },
    );
  }

  // Apply Harness framing: static persona prefix + stage-gated deferred tools + XML-escaped todos
  const toolGating = selectToolsForStage(stage);
  const harnessBlocks: string[] = [];
  if (body.exclusivePrompt) {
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

  try {
    if (body.provider === "google-ai") {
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
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": secret,
        },
        body: JSON.stringify(geminiPayload),
      });

      if (!upstreamRes.ok) {
        return NextResponse.json(
          {
            error: "UPSTREAM_ERROR",
            message: `${spec.displayName} 上游请求失败 (${upstreamRes.status})`,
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

      return NextResponse.json({
        reply,
        provider: body.provider,
        model,
        usage: {
          promptTokens,
          completionTokens,
          totalTokens,
        } satisfies LiveChatUsage,
        harness,
      });
    }

    // OpenAI-compatible upstream for doubao-work and workbuddy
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
      return NextResponse.json(
        {
          error: "UPSTREAM_ERROR",
          message: `${spec.displayName} 上游请求失败 (${upstreamRes.status})`,
        },
        { status: 502 },
      );
    }

    const data = (await upstreamRes.json()) as OpenAiChatCompletionResponse;
    const reply = data.choices?.[0]?.message?.content ?? "";
    const promptTokens = data.usage?.prompt_tokens ?? 0;
    const completionTokens = data.usage?.completion_tokens ?? 0;
    const totalTokens = data.usage?.total_tokens ?? promptTokens + completionTokens;

    return NextResponse.json({
      reply,
      provider: body.provider,
      model,
      usage: {
        promptTokens,
        completionTokens,
        totalTokens,
      } satisfies LiveChatUsage,
      harness,
    });
  } catch (err) {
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
