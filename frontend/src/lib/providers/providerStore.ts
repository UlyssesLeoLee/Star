"use client";

import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import {
  GOOGLE_AI_DEFAULT_BASE_URL,
  WORKBUDDY_DEFAULT_BASE_URL,
  type AccountProviderModel,
  type AccountPublicSession,
} from "@/app/api/providers/_shared/accountSession";
import { getSession } from "@/lib/auth";

function getActiveStarUserId(): string | null {
  return typeof window !== "undefined" ? (getSession()?.payload.user_id ?? null) : null;
}

function userScopedStorageKey(baseName: string): string {
  const userId = getActiveStarUserId();
  return userId ? `${baseName}.user.${userId}` : `${baseName}.anon`;
}

function createUserScopedStorage() {
  return {
    getItem: (name: string) => {
      if (typeof window === "undefined") return null;
      return window.localStorage.getItem(userScopedStorageKey(name));
    },
    setItem: (name: string, value: string) => {
      if (typeof window === "undefined") return;
      window.localStorage.setItem(userScopedStorageKey(name), value);
    },
    removeItem: (name: string) => {
      if (typeof window === "undefined") return;
      window.localStorage.removeItem(userScopedStorageKey(name));
    },
  };
}

function buildProviderAuthHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { ...(extra ?? {}) };
  const starSession = typeof window !== "undefined" ? getSession() : null;
  if (starSession?.token) {
    headers.Authorization = `Bearer ${starSession.token}`;
  }
  return headers;
}

type DoubaoWorkModel = AccountProviderModel;
type DoubaoWorkPublicSession = AccountPublicSession;

export type ProviderProtocol = "openai_compatible" | "anthropic" | "gemini" | "custom";

export interface ProviderModelEntry {
  id: string;
  name: string;
  enabled: boolean;
  contextWindow?: number;
  capabilities?: ("chat" | "thinking" | "vision" | "tools")[];
  description?: string;
}

export interface LlmProviderConfig {
  id: string;
  name: string;
  protocol: ProviderProtocol;
  baseUrl: string;
  authMode: "api_key" | "env_var" | "none";
  /** Masked preview only — never store or expose raw secret in persisted state */
  keyPreview?: string;
  envVarName?: string;
  enabled: boolean;
  builtin: boolean;
  models: ProviderModelEntry[];
  createdAt: string;
}

export interface AvailableModelOption {
  id: string;
  name: string;
  providerId: string;
  providerName: string;
  baseUrl: string;
  source: "doubao_work" | "workbuddy" | "google_ai" | "builtin" | "custom";
  capabilities?: ("chat" | "thinking" | "vision" | "tools")[];
}

export interface AddProviderInput {
  name: string;
  protocol: ProviderProtocol;
  baseUrl: string;
  authMode: "api_key" | "env_var" | "none";
  apiKey?: string;
  envVarName?: string;
  models: Array<{ id: string; name?: string; contextWindow?: number }>;
}

const EMPTY_ACCOUNT_SESSION: AccountPublicSession = {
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

export const BUILTIN_PROVIDERS: LlmProviderConfig[] = [
  {
    id: "openai",
    name: "OpenAI",
    protocol: "openai_compatible",
    baseUrl: "https://api.openai.com/v1",
    authMode: "env_var",
    envVarName: "OPENAI_API_KEY",
    enabled: true,
    builtin: true,
    createdAt: "2026-01-01",
    models: [
      { id: "gpt-4o", name: "GPT-4o", enabled: true, contextWindow: 128_000, capabilities: ["chat", "vision", "tools"] },
      { id: "gpt-4o-mini", name: "GPT-4o mini", enabled: true, contextWindow: 128_000, capabilities: ["chat", "tools"] },
    ],
  },
  {
    id: "anthropic",
    name: "Anthropic Claude",
    protocol: "anthropic",
    baseUrl: "https://api.anthropic.com/v1",
    authMode: "env_var",
    envVarName: "ANTHROPIC_API_KEY",
    enabled: true,
    builtin: true,
    createdAt: "2026-01-01",
    models: [
      { id: "claude-sonnet-4", name: "Claude Sonnet 4", enabled: true, contextWindow: 200_000, capabilities: ["chat", "thinking", "tools"] },
      { id: "claude-sonnet-4.5", name: "Claude Sonnet 4.5", enabled: true, contextWindow: 200_000, capabilities: ["chat", "thinking", "tools"] },
    ],
  },
  {
    id: "deepseek",
    name: "DeepSeek",
    protocol: "openai_compatible",
    baseUrl: "https://api.deepseek.com/v1",
    authMode: "env_var",
    envVarName: "DEEPSEEK_API_KEY",
    enabled: true,
    builtin: true,
    createdAt: "2026-01-01",
    models: [
      { id: "deepseek-v4-pro", name: "DeepSeek V4 Pro", enabled: true, contextWindow: 128_000, capabilities: ["chat", "thinking", "tools"] },
      { id: "deepseek-reasoner", name: "DeepSeek Reasoner", enabled: true, contextWindow: 128_000, capabilities: ["chat", "thinking"] },
    ],
  },
  {
    id: "minimax",
    name: "MiniMax",
    protocol: "openai_compatible",
    baseUrl: "https://api.minimax.chat/v1",
    authMode: "env_var",
    envVarName: "MINIMAX_API_KEY",
    enabled: true,
    builtin: true,
    createdAt: "2026-01-01",
    models: [
      { id: "MiniMax-M3", name: "MiniMax M3", enabled: true, contextWindow: 128_000, capabilities: ["chat", "tools"] },
    ],
  },
  {
    id: "gemini",
    name: "Google Gemini",
    protocol: "gemini",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
    authMode: "env_var",
    envVarName: "GOOGLE_API_KEY",
    enabled: true,
    builtin: true,
    createdAt: "2026-01-01",
    models: [
      { id: "gemini-2.5-pro", name: "Gemini 2.5 Pro", enabled: true, contextWindow: 1_000_000, capabilities: ["chat", "thinking", "vision", "tools"] },
      { id: "gemini-2.5-flash", name: "Gemini 2.5 Flash", enabled: true, contextWindow: 1_000_000, capabilities: ["chat", "vision", "tools"] },
    ],
  },
];

function maskSecret(secret?: string): string | undefined {
  const trimmed = secret?.trim();
  if (!trimmed) return undefined;
  if (trimmed.length <= 6) return "***";
  return `${trimmed.slice(0, 3)}***${trimmed.slice(-3)}`;
}

function mapAccountModels(
  models: Array<DoubaoWorkModel | AccountProviderModel>,
): ProviderModelEntry[] {
  return models.map((m) => ({
    id: m.id,
    name: m.name,
    enabled: true,
    contextWindow: m.contextWindow,
    capabilities: m.capabilities,
    description: m.description,
  }));
}

type AccountPrefix = "doubao" | "workbuddy" | "google";

interface AccountDescriptor {
  prefix: AccountPrefix;
  apiBase: string;
  label: string;
  sessionKey: "doubaoSession" | "workbuddySession" | "googleSession";
  modelsKey: "doubaoModels" | "workbuddyModels" | "googleModels";
  importedModelsKey: "doubaoImportedModels" | "workbuddyImportedModels" | "googleImportedModels";
  lastSyncedKey: "doubaoLastSyncedAt" | "workbuddyLastSyncedAt" | "googleLastSyncedAt";
  syncSourceKey: "doubaoSyncSource" | "workbuddySyncSource" | "googleSyncSource";
  autoRefreshKey: "doubaoAutoRefresh" | "workbuddyAutoRefresh" | "googleAutoRefresh";
  loadingKey: "doubaoLoading" | "workbuddyLoading" | "googleLoading";
  errorKey: "doubaoError" | "workbuddyError" | "googleError";
}

const GOOGLE_DESC: AccountDescriptor = {
  prefix: "google",
  apiBase: "/api/providers/google",
  label: "Google Gemini",
  sessionKey: "googleSession",
  modelsKey: "googleModels",
  importedModelsKey: "googleImportedModels",
  lastSyncedKey: "googleLastSyncedAt",
  syncSourceKey: "googleSyncSource",
  autoRefreshKey: "googleAutoRefresh",
  loadingKey: "googleLoading",
  errorKey: "googleError",
};

const DOUBAO_DESC: AccountDescriptor = {
  prefix: "doubao",
  apiBase: "/api/providers/doubao",
  label: "豆包（中国版）",
  sessionKey: "doubaoSession",
  modelsKey: "doubaoModels",
  importedModelsKey: "doubaoImportedModels",
  lastSyncedKey: "doubaoLastSyncedAt",
  syncSourceKey: "doubaoSyncSource",
  autoRefreshKey: "doubaoAutoRefresh",
  loadingKey: "doubaoLoading",
  errorKey: "doubaoError",
};

const WORKBUDDY_DESC: AccountDescriptor = {
  prefix: "workbuddy",
  apiBase: "/api/providers/workbuddy",
  label: "WorkBuddy（中国版）",
  sessionKey: "workbuddySession",
  modelsKey: "workbuddyModels",
  importedModelsKey: "workbuddyImportedModels",
  lastSyncedKey: "workbuddyLastSyncedAt",
  syncSourceKey: "workbuddySyncSource",
  autoRefreshKey: "workbuddyAutoRefresh",
  loadingKey: "workbuddyLoading",
  errorKey: "workbuddyError",
};

export interface ProviderStoreState {
  doubaoSession: DoubaoWorkPublicSession;
  doubaoModels: ProviderModelEntry[];
  doubaoImportedModels: ProviderModelEntry[];
  doubaoLastSyncedAt: number | null;
  doubaoSyncSource: string | null;
  doubaoAutoRefresh: boolean;
  doubaoLoading: boolean;
  doubaoError: string | null;

  workbuddySession: AccountPublicSession;
  workbuddyModels: ProviderModelEntry[];
  workbuddyImportedModels: ProviderModelEntry[];
  workbuddyLastSyncedAt: number | null;
  workbuddySyncSource: string | null;
  workbuddyAutoRefresh: boolean;
  workbuddyLoading: boolean;
  workbuddyError: string | null;

  googleSession: AccountPublicSession;
  googleModels: ProviderModelEntry[];
  googleImportedModels: ProviderModelEntry[];
  googleLastSyncedAt: number | null;
  googleSyncSource: string | null;
  googleAutoRefresh: boolean;
  googleLoading: boolean;
  googleError: string | null;

  activeOwnerUserId: string | null;
  sessionsHydrated: boolean;
  providers: LlmProviderConfig[];

  ensureAccountSessionsHydrated: () => Promise<void>;
  refreshConnectedProviders: (opts?: { silent?: boolean }) => Promise<void>;
  resetForUserSwitch: (nextUserId: string | null) => void;

  syncDoubaoSession: () => Promise<void>;
  refreshDoubaoModels: (opts?: { silent?: boolean }) => Promise<void>;
  loginDoubaoOAuth: (opts?: { accountName?: string; workspaceName?: string }) => Promise<void>;
  loginDoubaoToken: (opts: {
    accountName?: string;
    workspaceName?: string;
    accessToken: string;
    baseUrl?: string;
  }) => Promise<boolean>;
  logoutDoubaoWork: () => Promise<void>;
  toggleDoubaoModel: (modelId: string) => void;
  importDoubaoModels: (models: Array<{ id: string; name?: string; contextWindow?: number }>) => number;
  setDoubaoAutoRefresh: (enabled: boolean) => void;
  saveDoubaoApiKey: (opts: { apiKey: string; baseUrl?: string }) => Promise<boolean>;
  clearDoubaoApiKey: () => Promise<void>;

  syncWorkbuddySession: () => Promise<void>;
  refreshWorkbuddyModels: (opts?: { silent?: boolean }) => Promise<void>;
  loginWorkbuddyOAuth: (opts?: { accountName?: string; workspaceName?: string }) => Promise<void>;
  loginWorkbuddyToken: (opts: {
    accountName?: string;
    workspaceName?: string;
    accessToken: string;
    baseUrl?: string;
  }) => Promise<boolean>;
  logoutWorkbuddy: () => Promise<void>;
  toggleWorkbuddyModel: (modelId: string) => void;
  importWorkbuddyModels: (models: Array<{ id: string; name?: string; contextWindow?: number }>) => number;
  setWorkbuddyAutoRefresh: (enabled: boolean) => void;
  saveWorkbuddyApiKey: (opts: { apiKey: string; baseUrl?: string }) => Promise<boolean>;
  clearWorkbuddyApiKey: () => Promise<void>;

  syncGoogleSession: () => Promise<void>;
  refreshGoogleModels: (opts?: { silent?: boolean }) => Promise<void>;
  logoutGoogleAi: () => Promise<void>;
  toggleGoogleModel: (modelId: string) => void;
  importGoogleModels: (models: Array<{ id: string; name?: string; contextWindow?: number }>) => number;
  setGoogleAutoRefresh: (enabled: boolean) => void;
  saveGoogleApiKey: (opts: { apiKey: string; baseUrl?: string }) => Promise<boolean>;
  clearGoogleApiKey: () => Promise<void>;

  addProvider: (input: AddProviderInput) => LlmProviderConfig;
  removeProvider: (providerId: string) => void;
  toggleProviderEnabled: (providerId: string) => void;
  addModelToProvider: (
    providerId: string,
    model: { id: string; name?: string; contextWindow?: number },
  ) => void;
  removeModelFromProvider: (providerId: string, modelId: string) => void;
  toggleModelEnabled: (providerId: string, modelId: string) => void;
}

export function selectAvailableModels(
  state: Pick<
    ProviderStoreState,
    "doubaoSession" | "doubaoModels" | "providers"
  > &
    Partial<
      Pick<
        ProviderStoreState,
        "workbuddySession" | "workbuddyModels" | "googleSession" | "googleModels"
      >
    >,
): AvailableModelOption[] {
  const options: AvailableModelOption[] = [];

  if (state.doubaoSession.connected) {
    const baseUrl =
      state.doubaoSession.baseUrl ?? "https://ark.cn-beijing.volces.com/api/v3";
    for (const m of state.doubaoModels) {
      if (!m.enabled) continue;
      options.push({
        id: m.id,
        name: m.name,
        providerId: "doubao-work",
        providerName: "豆包工作",
        baseUrl,
        source: "doubao_work",
        capabilities: m.capabilities,
      });
    }
  }

  if (state.workbuddySession?.connected) {
    const baseUrl = state.workbuddySession.baseUrl ?? WORKBUDDY_DEFAULT_BASE_URL;
    for (const m of state.workbuddyModels ?? []) {
      if (!m.enabled) continue;
      options.push({
        id: m.id,
        name: m.name,
        providerId: "workbuddy",
        providerName: "WorkBuddy（中国版）",
        baseUrl,
        source: "workbuddy",
        capabilities: m.capabilities,
      });
    }
  }

  if (state.googleSession?.connected) {
    const baseUrl = state.googleSession.baseUrl ?? GOOGLE_AI_DEFAULT_BASE_URL;
    for (const m of state.googleModels ?? []) {
      if (!m.enabled) continue;
      options.push({
        id: m.id,
        name: m.name,
        providerId: "google-ai",
        providerName: "Google Gemini",
        baseUrl,
        source: "google_ai",
        capabilities: m.capabilities,
      });
    }
  }

  for (const p of state.providers) {
    if (!p.enabled) continue;
    for (const m of p.models) {
      if (!m.enabled) continue;
      options.push({
        id: m.id,
        name: m.name,
        providerId: p.id,
        providerName: p.name,
        baseUrl: p.baseUrl,
        source: p.builtin ? "builtin" : "custom",
        capabilities: m.capabilities,
      });
    }
  }

  return options;
}

type SetFn = (
  partial:
    | Partial<ProviderStoreState>
    | ((state: ProviderStoreState) => Partial<ProviderStoreState>),
) => void;
type GetFn = () => ProviderStoreState;

function mergeWithImportedModels(
  discovered: ProviderModelEntry[],
  imported: ProviderModelEntry[],
  prevModels: ProviderModelEntry[],
): ProviderModelEntry[] {
  const prevEnabled = new Map(prevModels.map((m) => [m.id, m.enabled]));
  const byId = new Map<string, ProviderModelEntry>();
  for (const m of discovered) {
    byId.set(m.id, {
      ...m,
      enabled: prevEnabled.has(m.id) ? Boolean(prevEnabled.get(m.id)) : true,
    });
  }
  for (const m of imported) {
    if (!byId.has(m.id)) {
      byId.set(m.id, {
        ...m,
        enabled: prevEnabled.has(m.id) ? Boolean(prevEnabled.get(m.id)) : m.enabled,
      });
    }
  }
  return Array.from(byId.values());
}

async function refreshAccountModelsImpl(
  desc: AccountDescriptor,
  set: SetFn,
  get: GetFn,
  opts?: { silent?: boolean },
) {
  if (!opts?.silent) {
    set({ [desc.loadingKey]: true, [desc.errorKey]: null } as Partial<ProviderStoreState>);
  }
  try {
    const res = await fetch(`${desc.apiBase}/models`, {
      cache: "no-store",
      headers: buildProviderAuthHeaders(),
    });
    if (res.status === 401) {
      set({
        [desc.sessionKey]: EMPTY_ACCOUNT_SESSION,
        [desc.modelsKey]: [],
        [desc.loadingKey]: false,
      } as Partial<ProviderStoreState>);
      return;
    }
    if (!res.ok) {
      throw new Error(`获取${desc.label}模型失败 (${res.status})`);
    }
    const data = (await res.json()) as {
      session: AccountPublicSession;
      models: AccountProviderModel[];
      source?: string;
      syncedAt?: number;
    };
    const state = get();
    const merged = mergeWithImportedModels(
      mapAccountModels(data.models),
      state[desc.importedModelsKey],
      state[desc.modelsKey],
    );
    set({
      [desc.sessionKey]: data.session,
      [desc.modelsKey]: merged,
      [desc.lastSyncedKey]: data.syncedAt ?? Date.now(),
      [desc.syncSourceKey]: data.source ?? "account_catalog",
      [desc.loadingKey]: false,
    } as Partial<ProviderStoreState>);
  } catch (err) {
    set({
      [desc.loadingKey]: false,
      ...(opts?.silent
        ? {}
        : {
            [desc.errorKey]: err instanceof Error ? err.message : `加载${desc.label}模型失败`,
          }),
    } as Partial<ProviderStoreState>);
  }
}

async function syncAccountSessionImpl(
  desc: AccountDescriptor,
  set: SetFn,
  get: GetFn,
) {
  set({ [desc.loadingKey]: true, [desc.errorKey]: null } as Partial<ProviderStoreState>);
  try {
    const res = await fetch(`${desc.apiBase}/session`, {
      cache: "no-store",
      headers: buildProviderAuthHeaders(),
    });
    if (!res.ok) {
      throw new Error(`获取${desc.label}登录状态失败 (${res.status})`);
    }
    const data = (await res.json()) as { session: AccountPublicSession };
    if (!data.session.connected) {
      set({
        [desc.sessionKey]: EMPTY_ACCOUNT_SESSION,
        [desc.modelsKey]: [],
        [desc.loadingKey]: false,
      } as Partial<ProviderStoreState>);
      return;
    }
    set({ [desc.sessionKey]: data.session } as Partial<ProviderStoreState>);
    await refreshAccountModelsImpl(desc, set, get);
  } catch (err) {
    set({
      [desc.loadingKey]: false,
      [desc.errorKey]: err instanceof Error ? err.message : `同步${desc.label}状态失败`,
    } as Partial<ProviderStoreState>);
  }
}

async function loginAccountOAuthImpl(
  desc: AccountDescriptor,
  set: SetFn,
  get: GetFn,
  opts?: { accountName?: string; workspaceName?: string },
) {
  set({ [desc.loadingKey]: true, [desc.errorKey]: null } as Partial<ProviderStoreState>);
  try {
    const res = await fetch(`${desc.apiBase}/login`, {
      method: "POST",
      headers: buildProviderAuthHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        mode: "oauth",
        accountName: opts?.accountName,
        workspaceName: opts?.workspaceName,
      }),
    });
    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { message?: string };
      throw new Error(errBody.message || `${desc.label}登录失败 (${res.status})`);
    }
    const data = (await res.json()) as {
      oauthMode: "external" | "local_oauth";
      authorizeUrl: string;
    };
    if (data.oauthMode === "external" && typeof window !== "undefined") {
      window.location.assign(data.authorizeUrl);
      return;
    }
    const cbRes = await fetch(data.authorizeUrl, {
      headers: { Accept: "application/json" },
    });
    if (!cbRes.ok) {
      const errBody = (await cbRes.json().catch(() => ({}))) as { message?: string };
      throw new Error(errBody.message || `${desc.label}授权回调失败 (${cbRes.status})`);
    }
    await syncAccountSessionImpl(desc, set, get);
  } catch (err) {
    set({
      [desc.loadingKey]: false,
      [desc.errorKey]: err instanceof Error ? err.message : `${desc.label}登录失败`,
    } as Partial<ProviderStoreState>);
  }
}

async function loginAccountTokenImpl(
  desc: AccountDescriptor,
  set: SetFn,
  get: GetFn,
  opts: {
    accountName?: string;
    workspaceName?: string;
    accessToken: string;
    baseUrl?: string;
  },
): Promise<boolean> {
  set({ [desc.loadingKey]: true, [desc.errorKey]: null } as Partial<ProviderStoreState>);
  try {
    const res = await fetch(`${desc.apiBase}/login`, {
      method: "POST",
      headers: buildProviderAuthHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        mode: "token",
        accountName: opts.accountName,
        workspaceName: opts.workspaceName,
        accessToken: opts.accessToken,
        baseUrl: opts.baseUrl,
      }),
    });
    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { message?: string };
      throw new Error(errBody.message || `${desc.label} Token 登录失败 (${res.status})`);
    }
    const data = (await res.json()) as {
      session: AccountPublicSession;
      models: AccountProviderModel[];
    };
    const state = get();
    const merged = mergeWithImportedModels(
      mapAccountModels(data.models),
      state[desc.importedModelsKey],
      state[desc.modelsKey],
    );
    set({
      [desc.sessionKey]: data.session,
      [desc.modelsKey]: merged,
      [desc.lastSyncedKey]: Date.now(),
      [desc.syncSourceKey]: "account_catalog",
      [desc.loadingKey]: false,
    } as Partial<ProviderStoreState>);
    // Immediately probe live upstream /models in background so newly released models appear right away
    void refreshAccountModelsImpl(desc, set, get, { silent: true });
    return true;
  } catch (err) {
    set({
      [desc.loadingKey]: false,
      [desc.errorKey]: err instanceof Error ? err.message : `${desc.label}登录失败`,
    } as Partial<ProviderStoreState>);
    return false;
  }
}

function importAccountModelsImpl(
  desc: AccountDescriptor,
  set: SetFn,
  get: GetFn,
  incoming: Array<{ id: string; name?: string; contextWindow?: number }>,
): number {
  const normalized: ProviderModelEntry[] = [];
  const seen = new Set<string>();
  for (const item of incoming) {
    const id = item.id.trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    normalized.push({
      id,
      name: (item.name || id).trim(),
      enabled: true,
      contextWindow: item.contextWindow ?? 128_000,
      capabilities: id.includes("thinking")
        ? ["chat", "thinking", "tools"]
        : id.includes("vision")
          ? ["chat", "vision"]
          : ["chat", "tools"],
      description: `已导入的${desc.label}模型`,
    });
  }
  if (normalized.length === 0) return 0;

  const state = get();
  const nextImportedById = new Map(state[desc.importedModelsKey].map((m) => [m.id, m]));
  let added = 0;
  for (const entry of normalized) {
    if (!nextImportedById.has(entry.id)) added += 1;
    nextImportedById.set(entry.id, entry);
  }
  const nextImported = Array.from(nextImportedById.values());
  const merged = mergeWithImportedModels(state[desc.modelsKey], nextImported, state[desc.modelsKey]);
  set({
    [desc.importedModelsKey]: nextImported,
    [desc.modelsKey]: merged,
    [desc.lastSyncedKey]: Date.now(),
  } as Partial<ProviderStoreState>);
  return added > 0 ? added : normalized.length;
}

async function saveAccountApiKeyImpl(
  desc: AccountDescriptor,
  set: SetFn,
  get: GetFn,
  opts: { apiKey?: string; clearApiKey?: boolean; baseUrl?: string },
): Promise<boolean> {
  set({ [desc.loadingKey]: true, [desc.errorKey]: null } as Partial<ProviderStoreState>);
  try {
    const res = await fetch(`${desc.apiBase}/session`, {
      method: "PATCH",
      headers: buildProviderAuthHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify(opts),
    });
    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { message?: string };
      throw new Error(errBody.message || `更新${desc.label}个人 API Key 失败 (${res.status})`);
    }
    const data = (await res.json()) as {
      session: AccountPublicSession;
      models: AccountProviderModel[];
      source?: string;
      syncedAt?: number;
    };
    const state = get();
    const merged = mergeWithImportedModels(
      mapAccountModels(data.models),
      state[desc.importedModelsKey],
      state[desc.modelsKey],
    );
    set({
      [desc.sessionKey]: data.session,
      [desc.modelsKey]: merged,
      [desc.lastSyncedKey]: data.syncedAt ?? Date.now(),
      [desc.syncSourceKey]: data.source ?? "account_catalog",
      [desc.loadingKey]: false,
    } as Partial<ProviderStoreState>);
    return true;
  } catch (err) {
    set({
      [desc.loadingKey]: false,
      [desc.errorKey]: err instanceof Error ? err.message : `更新${desc.label}个人 API Key 失败`,
    } as Partial<ProviderStoreState>);
    return false;
  }
}

async function logoutAccountImpl(desc: AccountDescriptor, set: SetFn) {
  set({ [desc.loadingKey]: true, [desc.errorKey]: null } as Partial<ProviderStoreState>);
  try {
    await fetch(`${desc.apiBase}/session`, { method: "DELETE" });
  } finally {
    set({
      [desc.sessionKey]: EMPTY_ACCOUNT_SESSION,
      [desc.modelsKey]: [],
      [desc.loadingKey]: false,
    } as Partial<ProviderStoreState>);
  }
}

let accountSessionsHydrationInFlight: Promise<void> | null = null;

export const useProviderStore = create<ProviderStoreState>()(
  persist(
    (set, get) => ({
      doubaoSession: EMPTY_ACCOUNT_SESSION,
      doubaoModels: [],
      doubaoImportedModels: [],
      doubaoLastSyncedAt: null,
      doubaoSyncSource: null,
      doubaoAutoRefresh: true,
      doubaoLoading: false,
      doubaoError: null,

      workbuddySession: EMPTY_ACCOUNT_SESSION,
      workbuddyModels: [],
      workbuddyImportedModels: [],
      workbuddyLastSyncedAt: null,
      workbuddySyncSource: null,
      workbuddyAutoRefresh: true,
      workbuddyLoading: false,
      workbuddyError: null,

      googleSession: EMPTY_ACCOUNT_SESSION,
      googleModels: [],
      googleImportedModels: [],
      googleLastSyncedAt: null,
      googleSyncSource: null,
      googleAutoRefresh: true,
      googleLoading: false,
      googleError: null,

      activeOwnerUserId: getActiveStarUserId(),
      sessionsHydrated: false,
      providers: BUILTIN_PROVIDERS,

      resetForUserSwitch: (nextUserId) => {
        set({
          activeOwnerUserId: nextUserId,
          sessionsHydrated: false,
          doubaoSession: EMPTY_ACCOUNT_SESSION,
          doubaoModels: [],
          doubaoImportedModels: [],
          doubaoLastSyncedAt: null,
          doubaoSyncSource: null,
          doubaoError: null,
          workbuddySession: EMPTY_ACCOUNT_SESSION,
          workbuddyModels: [],
          workbuddyImportedModels: [],
          workbuddyLastSyncedAt: null,
          workbuddySyncSource: null,
          workbuddyError: null,
          googleSession: EMPTY_ACCOUNT_SESSION,
          googleModels: [],
          googleImportedModels: [],
          googleLastSyncedAt: null,
          googleSyncSource: null,
          googleError: null,
          providers: BUILTIN_PROVIDERS,
        });
      },

      ensureAccountSessionsHydrated: async () => {
        const currentUid = getActiveStarUserId();
        if (get().activeOwnerUserId !== currentUid) {
          get().resetForUserSwitch(currentUid);
        }
        if (get().sessionsHydrated) return;
        if (accountSessionsHydrationInFlight) return accountSessionsHydrationInFlight;
        accountSessionsHydrationInFlight = (async () => {
          try {
            await Promise.all([
              syncAccountSessionImpl(DOUBAO_DESC, set, get),
              syncAccountSessionImpl(WORKBUDDY_DESC, set, get),
              syncAccountSessionImpl(GOOGLE_DESC, set, get),
            ]);
            if (!get().doubaoError && !get().workbuddyError && !get().googleError) {
              set({ sessionsHydrated: true });
            }
          } finally {
            accountSessionsHydrationInFlight = null;
          }
        })();
        return accountSessionsHydrationInFlight;
      },

      refreshConnectedProviders: async (opts) => {
        const state = get();
        const tasks: Promise<void>[] = [];
        if (state.doubaoSession.connected && state.doubaoAutoRefresh) {
          tasks.push(refreshAccountModelsImpl(DOUBAO_DESC, set, get, opts));
        }
        if (state.workbuddySession.connected && state.workbuddyAutoRefresh) {
          tasks.push(refreshAccountModelsImpl(WORKBUDDY_DESC, set, get, opts));
        }
        if (state.googleSession.connected && state.googleAutoRefresh) {
          tasks.push(refreshAccountModelsImpl(GOOGLE_DESC, set, get, opts));
        }
        if (tasks.length > 0) {
          await Promise.all(tasks);
        }
      },

      syncDoubaoSession: () => syncAccountSessionImpl(DOUBAO_DESC, set, get),
      refreshDoubaoModels: (opts) => refreshAccountModelsImpl(DOUBAO_DESC, set, get, opts),
      loginDoubaoOAuth: (opts) => loginAccountOAuthImpl(DOUBAO_DESC, set, get, opts),
      loginDoubaoToken: (opts) => loginAccountTokenImpl(DOUBAO_DESC, set, get, opts),
      logoutDoubaoWork: () => logoutAccountImpl(DOUBAO_DESC, set),
      toggleDoubaoModel: (modelId) => {
        set((s) => ({
          doubaoModels: s.doubaoModels.map((m) =>
            m.id === modelId ? { ...m, enabled: !m.enabled } : m,
          ),
        }));
      },
      importDoubaoModels: (models) => importAccountModelsImpl(DOUBAO_DESC, set, get, models),
      setDoubaoAutoRefresh: (enabled) => set({ doubaoAutoRefresh: enabled }),
      saveDoubaoApiKey: (opts) => saveAccountApiKeyImpl(DOUBAO_DESC, set, get, opts),
      clearDoubaoApiKey: async () => {
        await saveAccountApiKeyImpl(DOUBAO_DESC, set, get, { clearApiKey: true });
      },

      syncWorkbuddySession: () => syncAccountSessionImpl(WORKBUDDY_DESC, set, get),
      refreshWorkbuddyModels: (opts) => refreshAccountModelsImpl(WORKBUDDY_DESC, set, get, opts),
      loginWorkbuddyOAuth: (opts) => loginAccountOAuthImpl(WORKBUDDY_DESC, set, get, opts),
      loginWorkbuddyToken: (opts) => loginAccountTokenImpl(WORKBUDDY_DESC, set, get, opts),
      logoutWorkbuddy: () => logoutAccountImpl(WORKBUDDY_DESC, set),
      toggleWorkbuddyModel: (modelId) => {
        set((s) => ({
          workbuddyModels: s.workbuddyModels.map((m) =>
            m.id === modelId ? { ...m, enabled: !m.enabled } : m,
          ),
        }));
      },
      importWorkbuddyModels: (models) => importAccountModelsImpl(WORKBUDDY_DESC, set, get, models),
      setWorkbuddyAutoRefresh: (enabled) => set({ workbuddyAutoRefresh: enabled }),
      saveWorkbuddyApiKey: (opts) => saveAccountApiKeyImpl(WORKBUDDY_DESC, set, get, opts),
      clearWorkbuddyApiKey: async () => {
        await saveAccountApiKeyImpl(WORKBUDDY_DESC, set, get, { clearApiKey: true });
      },

      syncGoogleSession: () => syncAccountSessionImpl(GOOGLE_DESC, set, get),
      refreshGoogleModels: (opts) => refreshAccountModelsImpl(GOOGLE_DESC, set, get, opts),
      logoutGoogleAi: () => logoutAccountImpl(GOOGLE_DESC, set),
      toggleGoogleModel: (modelId) => {
        set((s) => ({
          googleModels: s.googleModels.map((m) =>
            m.id === modelId ? { ...m, enabled: !m.enabled } : m,
          ),
        }));
      },
      importGoogleModels: (models) => importAccountModelsImpl(GOOGLE_DESC, set, get, models),
      setGoogleAutoRefresh: (enabled) => set({ googleAutoRefresh: enabled }),
      saveGoogleApiKey: (opts) => saveAccountApiKeyImpl(GOOGLE_DESC, set, get, opts),
      clearGoogleApiKey: async () => {
        await saveAccountApiKeyImpl(GOOGLE_DESC, set, get, { clearApiKey: true });
      },

      addProvider: (input) => {
        const id = `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
        const created: LlmProviderConfig = {
          id,
          name: input.name.trim(),
          protocol: input.protocol,
          baseUrl: input.baseUrl.trim(),
          authMode: input.authMode,
          keyPreview: input.authMode === "api_key" ? maskSecret(input.apiKey) : undefined,
          envVarName: input.authMode === "env_var" ? input.envVarName?.trim() : undefined,
          enabled: true,
          builtin: false,
          createdAt: new Date().toISOString().slice(0, 10),
          models: input.models
            .map((m) => ({
              id: m.id.trim(),
              name: (m.name || m.id).trim(),
              enabled: true,
              contextWindow: m.contextWindow,
              capabilities: ["chat"] as ("chat" | "thinking" | "vision" | "tools")[],
            }))
            .filter((m) => m.id.length > 0),
        };
        set((s) => ({ providers: [...s.providers, created] }));
        return created;
      },

      removeProvider: (providerId) => {
        set((s) => ({
          providers: s.providers.filter((p) => p.builtin || p.id !== providerId),
        }));
      },

      toggleProviderEnabled: (providerId) => {
        set((s) => ({
          providers: s.providers.map((p) =>
            p.id === providerId ? { ...p, enabled: !p.enabled } : p,
          ),
        }));
      },

      addModelToProvider: (providerId, model) => {
        const id = model.id.trim();
        if (!id) return;
        set((s) => ({
          providers: s.providers.map((p) => {
            if (p.id !== providerId) return p;
            if (p.models.some((m) => m.id === id)) return p;
            return {
              ...p,
              models: [
                ...p.models,
                {
                  id,
                  name: (model.name || id).trim(),
                  enabled: true,
                  contextWindow: model.contextWindow,
                  capabilities: ["chat"],
                },
              ],
            };
          }),
        }));
      },

      removeModelFromProvider: (providerId, modelId) => {
        set((s) => ({
          providers: s.providers.map((p) =>
            p.id === providerId
              ? { ...p, models: p.models.filter((m) => m.id !== modelId) }
              : p,
          ),
        }));
      },

      toggleModelEnabled: (providerId, modelId) => {
        set((s) => ({
          providers: s.providers.map((p) =>
            p.id === providerId
              ? {
                  ...p,
                  models: p.models.map((m) =>
                    m.id === modelId ? { ...m, enabled: !m.enabled } : m,
                  ),
                }
              : p,
          ),
        }));
      },
    }),
    {
      name: "star.providers.v1",
      storage: createJSONStorage(() => createUserScopedStorage()),
      partialize: (s) => ({
        providers: s.providers,
        doubaoImportedModels: s.doubaoImportedModels,
        doubaoAutoRefresh: s.doubaoAutoRefresh,
        workbuddyImportedModels: s.workbuddyImportedModels,
        workbuddyAutoRefresh: s.workbuddyAutoRefresh,
        googleImportedModels: s.googleImportedModels,
        googleAutoRefresh: s.googleAutoRefresh,
      }),
    },
  ),
);
