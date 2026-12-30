// SPDX-License-Identifier: MIT OR Apache-2.0
"use client";

export interface WorkbuddyDesktopModel {
  id: string;
  name: string;
  contextWindow?: number;
}

export interface WorkbuddyDesktopProbeResult {
  detected: boolean;
  authRequired?: boolean;
  endpoint: string | null;
  source: "desktop_http" | "local_runtime" | "none";
  latencyMs?: number;
  models: WorkbuddyDesktopModel[];
  checkedEndpoints: string[];
  error?: string;
}

export const WORKBUDDY_DESKTOP_STORAGE_KEY = "star.workbuddy.desktop.endpoint.v1";
export const DEFAULT_LOCAL_RUNTIME_URL = "http://127.0.0.1:8081";

export const WORKBUDDY_FALLBACK_MODELS: readonly WorkbuddyDesktopModel[] = [
  { id: "hy-4.1-flash", name: "Hunyuan 4.1 Flash (hy4.1 flash)", contextWindow: 256_000 },
  { id: "workbuddy-pro", name: "WorkBuddy Pro", contextWindow: 200_000 },
  { id: "workbuddy-coder", name: "WorkBuddy Coder", contextWindow: 200_000 },
  { id: "workbuddy-fast", name: "WorkBuddy Fast", contextWindow: 128_000 },
];

export const WORKBUDDY_DESKTOP_CANDIDATE_ENDPOINTS: readonly string[] = [
  "http://127.0.0.1:39099/v1", // WorkBuddy Desktop 5.x local API server (primary)
  "http://127.0.0.1:39140/v1", // WorkBuddy Desktop 5.x auxiliary API port
  "http://127.0.0.1:18488/v1", // WorkBuddy Desktop local IPC bridge
  "http://127.0.0.1:18080/v1", // WorkBuddy / OpenAI-compatible local gateway
  "http://127.0.0.1:11435/v1", // Local LLM daemon port
  "http://127.0.0.1:39090/v1", // WorkBuddy legacy port
  "http://127.0.0.1:28080/v1", // Local agent proxy port
  "http://localhost:18080/v1", // Localhost alias for 18080
];

// Session-only in-memory token store (never persisted in plaintext localStorage)
let inMemoryWorkbuddyDesktopToken: string | null = null;

function normalizeEndpoint(raw: string): string {
  return raw.trim().replace(/\/+$/, "");
}

function isAllowedWorkbuddyEndpoint(raw: string): boolean {
  try {
    const u = new URL(normalizeEndpoint(raw));
    if (u.protocol === "https:") return true;
    return u.protocol === "http:" && (u.hostname === "127.0.0.1" || u.hostname === "localhost");
  } catch {
    return false;
  }
}

export function getSavedWorkbuddyDesktopEndpoint(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(WORKBUDDY_DESKTOP_STORAGE_KEY);
    return raw && raw.trim().length > 0 ? normalizeEndpoint(raw) : null;
  } catch {
    return null;
  }
}

export function saveWorkbuddyDesktopEndpoint(endpoint: string | null): void {
  if (typeof window === "undefined") return;
  try {
    if (!endpoint || !endpoint.trim()) {
      window.localStorage.removeItem(WORKBUDDY_DESKTOP_STORAGE_KEY);
    } else {
      window.localStorage.setItem(WORKBUDDY_DESKTOP_STORAGE_KEY, normalizeEndpoint(endpoint));
    }
  } catch {
    // Ignore storage failures in restricted contexts
  }
}

export function getSavedWorkbuddyDesktopToken(): string | null {
  return inMemoryWorkbuddyDesktopToken;
}

export function saveWorkbuddyDesktopToken(token: string | null): void {
  inMemoryWorkbuddyDesktopToken = token && token.trim() ? token.trim() : null;
}

function parseModelsPayload(payload: unknown): WorkbuddyDesktopModel[] {
  if (!payload || typeof payload !== "object") return [];
  const obj = payload as Record<string, unknown>;
  const rawList = Array.isArray(obj.data)
    ? obj.data
    : Array.isArray(obj.models)
      ? obj.models
      : [];

  const seen = new Set<string>();
  const out: WorkbuddyDesktopModel[] = [];
  for (const item of rawList) {
    if (typeof item === "string") {
      const id = item.trim();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      out.push({ id, name: id });
      continue;
    }
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const id = String(rec.id ?? rec.model ?? rec.name ?? "").trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const name = String(rec.name ?? rec.display_name ?? id).trim() || id;
    const cwRaw = Number(rec.context_window ?? rec.contextWindow ?? rec.max_tokens);
    out.push({
      id,
      name,
      ...(Number.isFinite(cwRaw) && cwRaw > 0 ? { contextWindow: cwRaw } : {}),
    });
  }
  return out;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    return await fetch(url, {
      ...init,
      ...(controller ? { signal: controller.signal } : {}),
    });
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function probeSingleHttpEndpoint(
  endpoint: string,
  timeoutMs: number,
  apiKey?: string | null,
): Promise<{
  ok: boolean;
  authRequired?: boolean;
  endpoint: string;
  latencyMs: number;
  models: WorkbuddyDesktopModel[];
}> {
  const base = normalizeEndpoint(endpoint);
  const modelsUrl = base.endsWith("/v1") ? `${base}/models` : `${base}/v1/models`;
  const start = Date.now();
  try {
    const headers: Record<string, string> = { Accept: "application/json" };
    if (apiKey?.trim()) {
      headers.Authorization = `Bearer ${apiKey.trim()}`;
    }
    const res = await fetchWithTimeout(modelsUrl, { method: "GET", headers }, timeoutMs);
    if (res.status === 401 || res.status === 403) {
      return {
        ok: false,
        authRequired: true,
        endpoint: base,
        latencyMs: Math.max(1, Date.now() - start),
        models: [],
      };
    }
    if (!res.ok) {
      return { ok: false, endpoint: base, latencyMs: Date.now() - start, models: [] };
    }
    const json = (await res.json().catch(() => null)) as unknown;
    const models = parseModelsPayload(json);
    if (models.length === 0) {
      return { ok: false, endpoint: base, latencyMs: Date.now() - start, models: [] };
    }
    return {
      ok: true,
      endpoint: base,
      latencyMs: Math.max(1, Date.now() - start),
      models,
    };
  } catch {
    return { ok: false, endpoint: base, latencyMs: Date.now() - start, models: [] };
  }
}

async function probeViaLocalRuntime(
  runtimeEndpointUrl: string,
  timeoutMs: number,
): Promise<boolean> {
  const base = normalizeEndpoint(runtimeEndpointUrl);
  try {
    const res = await fetchWithTimeout(
      `${base}/api/v1/runtime/agents`,
      { method: "GET", headers: { Accept: "application/json" } },
      timeoutMs,
    );
    if (!res.ok) return false;
    const data = (await res.json().catch(() => null)) as {
      agents?: Array<{ id?: string; status?: string }>;
    } | null;
    return Boolean(
      data?.agents?.some(
        (a) =>
          a.id === "workbuddy" &&
          (a.status === "detected" || a.status === "connected"),
      ),
    );
  } catch {
    return false;
  }
}

export async function probeWorkbuddyDesktop(options?: {
  customEndpoint?: string;
  apiKey?: string | null;
  runtimeEndpointUrl?: string;
  timeoutMs?: number;
}): Promise<WorkbuddyDesktopProbeResult> {
  const timeoutMs = options?.timeoutMs ?? 900;
  const saved = getSavedWorkbuddyDesktopEndpoint();
  const token = options?.apiKey !== undefined ? options.apiKey : getSavedWorkbuddyDesktopToken();
  const candidates = Array.from(
    new Set(
      [
        options?.customEndpoint ? normalizeEndpoint(options.customEndpoint) : null,
        saved,
        ...WORKBUDDY_DESKTOP_CANDIDATE_ENDPOINTS,
      ].filter((v): v is string => Boolean(v && isAllowedWorkbuddyEndpoint(v))),
    ),
  );
  const explicitTarget = options?.customEndpoint ? normalizeEndpoint(options.customEndpoint) : saved;

  // Never spray Bearer token across arbitrary candidate ports during discovery;
  // only attach token to an explicitly confirmed/saved endpoint.
  const probeResults = await Promise.all(
    candidates.map((ep) =>
      probeSingleHttpEndpoint(ep, timeoutMs, ep === explicitTarget ? token : null),
    ),
  );
  const hit = probeResults.find((r) => r.ok);
  if (hit) {
    saveWorkbuddyDesktopEndpoint(hit.endpoint);
    if (token) saveWorkbuddyDesktopToken(token);
    return {
      detected: true,
      authRequired: false,
      endpoint: hit.endpoint,
      source: "desktop_http",
      latencyMs: hit.latencyMs,
      models: hit.models,
      checkedEndpoints: candidates,
    };
  }

  const authHit = probeResults.find((r) => r.authRequired);
  if (authHit) {
    saveWorkbuddyDesktopEndpoint(authHit.endpoint);
    return {
      detected: true,
      authRequired: true,
      endpoint: authHit.endpoint,
      source: "desktop_http",
      latencyMs: authHit.latencyMs,
      models: [...WORKBUDDY_FALLBACK_MODELS],
      checkedEndpoints: candidates,
      error: "已检测到桌面端 WorkBuddy 本地服务（401 需登录或绑定 Token）",
    };
  }

  const runtimeUrl = options?.runtimeEndpointUrl ?? DEFAULT_LOCAL_RUNTIME_URL;
  const runtimeFound = await probeViaLocalRuntime(runtimeUrl, timeoutMs);
  if (runtimeFound) {
    return {
      detected: true,
      authRequired: false,
      endpoint: runtimeUrl,
      source: "local_runtime",
      models: [...WORKBUDDY_FALLBACK_MODELS],
      checkedEndpoints: candidates,
    };
  }

  return {
    detected: false,
    authRequired: false,
    endpoint: null,
    source: "none",
    models: [],
    checkedEndpoints: candidates,
    error: "未在本地常用端口探测到运行中的 WorkBuddy 桌面端",
  };
}

export async function chatWithWorkbuddyDesktop(params: {
  endpoint: string;
  apiKey?: string | null;
  model: string;
  messages: Array<{ role: "user" | "assistant" | "system"; content: string }>;
  signal?: AbortSignal;
}): Promise<{ reply: string; model: string }> {
  const base = normalizeEndpoint(params.endpoint);
  const url = base.endsWith("/v1") ? `${base}/chat/completions` : `${base}/v1/chat/completions`;
  const token = params.apiKey !== undefined ? params.apiKey : getSavedWorkbuddyDesktopToken();
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token?.trim()) {
    headers.Authorization = `Bearer ${token.trim()}`;
  }
  const res = await fetch(url, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model: params.model,
      messages: params.messages,
      stream: false,
    }),
    signal: params.signal,
  });
  if (!res.ok) {
    throw new Error(`WorkBuddy_DESKTOP_HTTP_${res.status}`);
  }
  const data = (await res.json().catch(() => null)) as {
    model?: string;
    choices?: Array<{ message?: { content?: string } }>;
    reply?: string;
  } | null;
  const reply =
    data?.choices?.[0]?.message?.content?.trim() ??
    data?.reply?.trim() ??
    "";
  if (!reply) {
    throw new Error("WorkBuddy_DESKTOP_EMPTY_REPLY");
  }
  return {
    reply,
    model: data?.model ?? params.model,
  };
}
