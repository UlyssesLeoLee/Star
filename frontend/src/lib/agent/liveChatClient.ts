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

/** Sends a live chat turn through the authenticated `/api/agent/chat` proxy. */
export async function sendLiveAgentChat(
  payload: LiveChatRequest,
  options?: { signal?: AbortSignal },
): Promise<LiveChatResponse> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const token = getSession()?.token;
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch("/api/agent/chat", {
    method: "POST",
    credentials: "include",
    headers,
    body: JSON.stringify(payload),
    signal: options?.signal,
  });

  const data = (await res.json().catch(() => null)) as
    | LiveChatResponse
    | { error?: string; message?: string }
    | null;

  if (!res.ok) {
    const errCode =
      data && "error" in data && typeof data.error === "string"
        ? data.error
        : "LIVE_CHAT_ERROR";
    const errMsg =
      data && "message" in data && typeof data.message === "string"
        ? data.message
        : `Chat request failed (${res.status})`;
    throw new LiveChatClientError(res.status, errCode, errMsg);
  }

  return data as LiveChatResponse;
}
