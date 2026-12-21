import { getSession } from "@/lib/auth";
import type { AgentExclusivePrompt } from "./settings";
import type { WorkflowStage } from "./toolGating";

export type LiveChatProvider =
  | "doubao-work"
  | "workbuddy"
  | "google-ai"
  | "codex"
  | "claude";

export interface LiveChatMessage {
  role: "user" | "assistant" | "system";
  content: string;
}

export interface LiveChatRequest {
  provider: LiveChatProvider;
  model?: string;
  messages: LiveChatMessage[];
  stage?: WorkflowStage;
  exclusivePrompt?: AgentExclusivePrompt;
  activeTodos?: string[];
  maxOutputTokens?: number;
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
        reply: typeof parsed.reply === "string" ? parsed.reply : fallback.reply,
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
