import { getSession } from "@/lib/auth";
import type { AgentExclusivePrompt } from "./settings";
import type { WorkflowStage } from "./toolGating";
import type { ArchivedTurn } from "./transcriptArchive";

export type LiveChatProvider =
  | "doubao-work"
  | "workbuddy"
  | "google-ai"
  | "codex"
  | "claude"
  | "custom";

export interface LiveChatMessage {
  role: "user" | "assistant" | "system";
  content: string;
}

export interface LiveChatRequest {
  provider: LiveChatProvider;
  /** Required when provider === "custom"; selects the key from the user's encrypted vault cookie. */
  customProviderId?: string;
  model?: string;
  messages: LiveChatMessage[];
  stage?: WorkflowStage;
  exclusivePrompt?: AgentExclusivePrompt;
  activeTodos?: string[];
  maxOutputTokens?: number;
  /** Optional server-side budget session key & token ceiling for HarnessBudgetBreaker */
  sessionBudgetKey?: string;
  maxSessionTokens?: number;
  /** When true, server returns `text/event-stream` SSE chunks. */
  stream?: boolean;
}

export interface LiveChatUsage {
  promptTokens: number | null;
  completionTokens: number | null;
  totalTokens: number | null;
}

export interface LiveChatHarnessMeta {
  stage: WorkflowStage;
  activeToolCount: number;
  savedSchemaTokens: number;
  promptCachePrefixApplied: boolean;
  budgetAction?: "continue" | "downgrade_model" | "escalate_hitl" | "halt";
  budgetTokensUsed?: number;
  budgetReason?: string;
}

export interface LiveChatResponse {
  reply: string;
  provider: LiveChatProvider;
  model: string;
  usage: LiveChatUsage;
  harness: LiveChatHarnessMeta;
}

export class LiveChatClientError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "LiveChatClientError";
    this.status = status;
    this.code = code;
  }
}

export interface StreamLiveChatOptions {
  onDelta?: (deltaText: string, fullTextSoFar: string) => void;
  onDone?: (response: LiveChatResponse) => void;
  signal?: AbortSignal;
}

function buildAuthHeaders(): Record<string, string> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const token = getSession()?.token;
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

async function throwLiveChatError(res: Response): Promise<never> {
  const data = (await res.json().catch(() => null)) as
    | { error?: string; message?: string }
    | null;
  const errCode =
    data && typeof data.error === "string" ? data.error : "LIVE_CHAT_ERROR";
  const errMsg =
    data && typeof data.message === "string"
      ? data.message
      : `Chat request failed (${res.status})`;
  throw new LiveChatClientError(res.status, errCode, errMsg);
}

/** Sends a live chat turn through the authenticated `/api/agent/chat` proxy. */
export async function sendLiveAgentChat(
  payload: LiveChatRequest,
  options?: { signal?: AbortSignal },
): Promise<LiveChatResponse> {
  const res = await fetch("/api/agent/chat", {
    method: "POST",
    credentials: "include",
    headers: buildAuthHeaders(),
    body: JSON.stringify(payload),
    signal: options?.signal,
  });

  if (!res.ok) {
    await throwLiveChatError(res);
  }

  return (await res.json()) as LiveChatResponse;
}

function buildFallbackResponse(
  payload: LiveChatRequest,
  reply: string,
): LiveChatResponse {
  return {
    reply,
    provider: payload.provider,
    model: payload.model ?? "",
    usage: {
      promptTokens: null,
      completionTokens: null,
      totalTokens: null,
    },
    harness: {
      stage: payload.stage ?? "implementation",
      activeToolCount: 0,
      savedSchemaTokens: 0,
      promptCachePrefixApplied: false,
    },
  };
}

async function readLiveChatResponse(
  res: Response,
  payload: LiveChatRequest,
  options?: StreamLiveChatOptions,
): Promise<LiveChatResponse> {
  const contentType = (res.headers.get("content-type") ?? "").toLowerCase();
  if (!contentType.includes("text/event-stream") || !res.body) {
    const data = (await res.json()) as LiveChatResponse;
    if (data.reply) {
      options?.onDelta?.(data.reply, data.reply);
    }
    options?.onDone?.(data);
    return data;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  let fullText = "";
  let finalResponse: LiveChatResponse | null = null;

  const processLine = (rawLine: string): boolean => {
    const line = rawLine.replace(/\r$/, "").trim();
    if (!line.startsWith("data:")) return false;

    const rawData = line.slice(5).trim();
    if (!rawData) return false;
    if (rawData === "[DONE]") return true;

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(rawData) as Record<string, unknown>;
    } catch {
      return false;
    }

    if (parsed.type === "delta" && typeof parsed.text === "string") {
      fullText += parsed.text;
      options?.onDelta?.(parsed.text, fullText);
    } else if (parsed.type === "done") {
      const fallback = buildFallbackResponse(payload, fullText);
      finalResponse = {
        reply:
          typeof parsed.reply === "string" && parsed.reply.length > 0
            ? parsed.reply
            : fallback.reply,
        provider:
          typeof parsed.provider === "string"
            ? (parsed.provider as LiveChatProvider)
            : fallback.provider,
        model: typeof parsed.model === "string" ? parsed.model : fallback.model,
        usage:
          parsed.usage && typeof parsed.usage === "object"
            ? (parsed.usage as LiveChatUsage)
            : fallback.usage,
        harness:
          parsed.harness && typeof parsed.harness === "object"
            ? (parsed.harness as LiveChatHarnessMeta)
            : fallback.harness,
      };
    } else if (parsed.type === "error") {
      const code =
        typeof parsed.error === "string" ? parsed.error : "LIVE_CHAT_STREAM_ERROR";
      const message =
        typeof parsed.message === "string"
          ? parsed.message
          : "Streaming chat request failed";
      throw new LiveChatClientError(res.status, code, message);
    }

    return false;
  };

  while (true) {
    const { value, done } = await reader.read();
    if (value) {
      buffer += decoder.decode(value, { stream: !done });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      let streamDone = false;
      for (const line of lines) {
        if (processLine(line)) {
          streamDone = true;
          break;
        }
      }
      if (streamDone) break;
    }
    if (done) {
      const tail = decoder.decode();
      if (tail) buffer += tail;
      if (buffer.trim()) {
        processLine(buffer);
      }
      break;
    }
  }

  const result = finalResponse ?? buildFallbackResponse(payload, fullText);
  options?.onDone?.(result);
  return result;
}

/**
 * Streams a live chat turn through `/api/agent/chat` with `stream: true`.
 * Supports `text/event-stream` SSE incremental deltas as well as `application/json` fallback.
 */
export async function streamLiveAgentChat(
  payload: LiveChatRequest,
  options?: StreamLiveChatOptions,
): Promise<LiveChatResponse> {
  const res = await fetch("/api/agent/chat", {
    method: "POST",
    credentials: "include",
    headers: buildAuthHeaders(),
    body: JSON.stringify({ ...payload, stream: true }),
    signal: options?.signal,
  });

  if (!res.ok) {
    await throwLiveChatError(res);
  }

  return readLiveChatResponse(res, payload, options);
}

const DEFAULT_FAST_SUMMARY_TIMEOUT_MS = 4_500;
const DEFAULT_FAST_SUMMARY_PROVIDER: LiveChatProvider = "google-ai";
const DEFAULT_FAST_SUMMARY_MODEL = "gemini-2.5-flash";
const MAX_SUMMARY_PROMPT_TURN_CHARS = 360;
const MAX_SUMMARY_PROMPT_TOTAL_CHARS = 6_000;

export interface SummarizeArchivedTurnsOptions {
  provider?: LiveChatProvider;
  model?: string;
  timeoutMs?: number;
  maxOutputTokens?: number;
  signal?: AbortSignal;
}

function buildCompactSummaryPrompt(
  turns: readonly ArchivedTurn[],
): LiveChatMessage[] {
  const lines: string[] = [];
  let usedChars = 0;
  let includedCount = 0;

  for (const turn of turns) {
    const compact = turn.content.replace(/\s+/g, " ").trim();
    const snippet =
      compact.length > MAX_SUMMARY_PROMPT_TURN_CHARS
        ? `${compact.slice(0, MAX_SUMMARY_PROMPT_TURN_CHARS)}…`
        : compact;
    const refSuffixParts: string[] = [];
    if (turn.fileLineRefs.length > 0) {
      refSuffixParts.push(`files=[${turn.fileLineRefs.slice(0, 6).join(", ")}]`);
    }
    if (turn.errorRefs.length > 0) {
      refSuffixParts.push(`errors=[${turn.errorRefs.slice(0, 3).join(" | ")}]`);
    }
    const refSuffix =
      refSuffixParts.length > 0 ? ` (${refSuffixParts.join("; ")})` : "";
    const line = `- [seq=${turn.seq} ${turn.role}] ${snippet}${refSuffix}`;

    if (
      usedChars + line.length + 1 > MAX_SUMMARY_PROMPT_TOTAL_CHARS &&
      lines.length > 0
    ) {
      break;
    }
    lines.push(line);
    usedChars += line.length + 1;
    includedCount += 1;
  }

  if (includedCount < turns.length) {
    lines.push(
      `- ... (${turns.length - includedCount} more turns omitted for fast-tier budget)`,
    );
  }

  return [
    {
      role: "system",
      content:
        "You are a fast-tier context compaction summarizer. Summarize archived conversation turns into concise factual bullet points, preserving decisions, pending work, file:line locations, and error signatures verbatim.",
    },
    {
      role: "user",
      content: `Summarize these ${turns.length} archived turns concisely:\n${lines.join("\n")}`,
    },
  ];
}

/**
 * Calls `/api/agent/chat` with a bounded timeout to produce a fast-tier LLM
 * summary of archived turns. Skips network calls when unauthenticated and
 * returns `null` cleanly on empty output, HTTP error, abort, or timeout.
 */
export async function summarizeArchivedTurnsWithFastTier(
  turns: readonly ArchivedTurn[],
  options?: SummarizeArchivedTurnsOptions,
): Promise<string | null> {
  if (turns.length === 0) {
    return null;
  }
  const session = getSession();
  if (!session?.token) {
    return null;
  }
  if (options?.signal?.aborted) {
    return null;
  }

  const provider: LiveChatProvider =
    options?.provider ?? DEFAULT_FAST_SUMMARY_PROVIDER;
  const model =
    options?.model ??
    (provider === "google-ai" ? DEFAULT_FAST_SUMMARY_MODEL : undefined);
  const timeoutMs =
    typeof options?.timeoutMs === "number" &&
    Number.isFinite(options.timeoutMs) &&
    options.timeoutMs > 0
      ? options.timeoutMs
      : DEFAULT_FAST_SUMMARY_TIMEOUT_MS;

  const payload: LiveChatRequest = {
    provider,
    ...(model ? { model } : {}),
    messages: buildCompactSummaryPrompt(turns),
    stage: "implementation",
    maxOutputTokens: options?.maxOutputTokens ?? 512,
    stream: false,
  };

  const controller = new AbortController();
  const externalSignal = options?.signal;
  const onExternalAbort = () => controller.abort();
  externalSignal?.addEventListener("abort", onExternalAbort, { once: true });

  let timer: ReturnType<typeof setTimeout> | undefined;
  let onAbortReject: (() => void) | undefined;

  try {
    const abortPromise = new Promise<never>((_, reject) => {
      onAbortReject = () => reject(new Error("Fast-tier summary timed out"));
      if (controller.signal.aborted) {
        onAbortReject();
        return;
      }
      controller.signal.addEventListener("abort", onAbortReject, {
        once: true,
      });
    });
    timer = setTimeout(() => controller.abort(), timeoutMs);

    const responsePromise = (async () => {
      const res = await fetch("/api/agent/chat", {
        method: "POST",
        credentials: "include",
        headers: buildAuthHeaders(),
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      if (!res.ok) {
        return null;
      }
      const data = await readLiveChatResponse(res, payload);
      const trimmed = typeof data?.reply === "string" ? data.reply.trim() : "";
      return trimmed.length > 0 ? trimmed : null;
    })();
    void responsePromise.catch(() => undefined);

    return await Promise.race([responsePromise, abortPromise]);
  } catch {
    return null;
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
    externalSignal?.removeEventListener("abort", onExternalAbort);
    if (onAbortReject) {
      controller.signal.removeEventListener("abort", onAbortReject);
    }
  }
}
