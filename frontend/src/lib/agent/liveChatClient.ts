import type { AgentExclusivePrompt } from "./settings";
import type { WorkflowStage } from "./toolGating";

export type LiveChatProvider = "doubao-work" | "workbuddy" | "google-ai";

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

  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = "LiveChatClientError";
    this.status = status;
    this.code = code;
  }
}

export async function sendLiveAgentChat(
  payload: LiveChatRequest,
  options?: { signal?: AbortSignal },
): Promise<LiveChatResponse> {
  const res = await fetch("/api/agent/chat", {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
    signal: options?.signal,
  });

  const data = (await res.json().catch(() => ({}))) as Partial<LiveChatResponse> & {
    error?: string;
    message?: string;
  };

  if (!res.ok) {
    throw new LiveChatClientError(
      data.message || data.error || `Live chat request failed (${res.status})`,
      res.status,
      data.error || "LIVE_CHAT_ERROR",
    );
  }

  return data as LiveChatResponse;
}
