"use client";

import { useEffect, useState } from "react";
import {
  Bot,
  CheckCircle2,
  Cpu,
  KeyRound,
  LogIn,
  LogOut,
  Plus,
  RefreshCw,
  Server,
  Sparkles,
  Trash2,
  Wifi,
  AlertCircle,
} from "lucide-react";
import { clsx } from "clsx";
import { getSession, subscribeToAuthSessionChanges } from "@/lib/auth";
import {
  useProviderStore,
  selectAvailableModels,
  type ProviderModelEntry,
  type ProviderProtocol,
} from "@/lib/providers/providerStore";
import { useChatStore } from "@/lib/chat/chatStore";
import {
  GOOGLE_AI_DEFAULT_BASE_URL,
  WORKBUDDY_DEFAULT_BASE_URL,
  type AccountPublicSession,
} from "@/app/api/providers/_shared/accountSession";

const PROTOCOL_LABELS: Record<ProviderProtocol, string> = {
  openai_compatible: "OpenAI 兼容",
  anthropic: "Anthropic",
  gemini: "Google Gemini",
  custom: "自定义协议",
};

interface TestResultState {
  ok: boolean;
  message: string;
}

interface AccountProviderCardProps {
  testIdPrefix: string;
  title: string;
  disconnectedDesc: string;
  accountPlaceholder: string;
  workspacePlaceholder: string;
  tokenPlaceholder: string;
  defaultBaseUrl: string;
  modelsListTitle: string;
  loginLabel: string;
  primaryOpensTokenForm?: boolean;
  disconnectedStatusLabel?: string;
  session: AccountPublicSession;
  models: ProviderModelEntry[];
  loading: boolean;
  error: string | null;
  activeChatModel: string;
  onLoginOAuth: () => Promise<void>;
  onLoginToken: (opts: {
    accountName?: string;
    workspaceName?: string;
    accessToken: string;
    baseUrl?: string;
  }) => Promise<boolean | void>;
  onRefreshModels: () => Promise<void>;
  onLogout: () => Promise<void>;
  onToggleModel: (modelId: string) => void;
  onSelectChatModel: (modelId: string) => void;
  onSaveApiKey?: (opts: { apiKey: string; baseUrl?: string }) => Promise<boolean>;
  onClearApiKey?: () => Promise<void>;
}

function AccountProviderCard({
  testIdPrefix,
  title,
  disconnectedDesc,
  accountPlaceholder,
  workspacePlaceholder,
  tokenPlaceholder,
  defaultBaseUrl,
  modelsListTitle,
  loginLabel,
  primaryOpensTokenForm = false,
  disconnectedStatusLabel,
  session,
  models,
  loading,
  error,
  activeChatModel,
  onLoginOAuth,
  onLoginToken,
  onRefreshModels,
  onLogout,
  onToggleModel,
  onSelectChatModel,
  onSaveApiKey,
  onClearApiKey,
}: AccountProviderCardProps) {
  const [showTokenLogin, setShowTokenLogin] = useState(false);
  const [personalApiKey, setPersonalApiKey] = useState("");
  const [personalBaseUrl, setPersonalBaseUrl] = useState(session.baseUrl || defaultBaseUrl);
  const [apiKeySavedMsg, setApiKeySavedMsg] = useState<string | null>(null);
  const [form, setForm] = useState({
    accountName: "",
    workspaceName: "",
    accessToken: "",
    baseUrl: defaultBaseUrl,
  });

  useEffect(() => {
    setPersonalBaseUrl(session.baseUrl || defaultBaseUrl);
  }, [session.baseUrl, defaultBaseUrl]);

  const handleSavePersonalApiKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveApiKey || !personalApiKey.trim()) return;
    setApiKeySavedMsg(null);
    const ok = await onSaveApiKey({
      apiKey: personalApiKey.trim(),
      baseUrl: personalBaseUrl.trim() || defaultBaseUrl,
    });
    if (ok) {
      setPersonalApiKey("");
      setApiKeySavedMsg("已使用 AES-256-GCM 加密保存（仅当前用户可见可用），并已刷新模型列表。");
    }
  };

  const handleTokenLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.accessToken.trim()) return;
    const ok = await onLoginToken({
      accountName: form.accountName.trim() || undefined,
      workspaceName: form.workspaceName.trim() || undefined,
      accessToken: form.accessToken.trim(),
      baseUrl: form.baseUrl.trim() || undefined,
    });
    if (ok !== false) {
      setShowTokenLogin(false);
      setForm((prev) => ({ ...prev, accessToken: "" }));
    }
  };

  return (
    <section
      data-testid={`${testIdPrefix}-login-card`}
      className="rounded-xl border border-line bg-bg-card p-4 space-y-3"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="mt-0.5 grid h-8 w-8 place-items-center rounded-lg bg-accent/10 text-accent">
            <Sparkles size={16} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-ink">{title}</h3>
              {session.connected ? (
                <span
                  data-testid={`${testIdPrefix}-status-badge`}
                  className="inline-flex items-center gap-1 rounded-full border border-ok/40 bg-ok/10 px-2 py-0.5 text-[10px] font-semibold text-ok"
                >
                  <CheckCircle2 size={10} />
                  已登录 · {models.filter((m) => m.enabled).length} 个模型可用
                </span>
              ) : (
                <span
                  data-testid={`${testIdPrefix}-status-badge`}
                  className="inline-flex items-center gap-1 rounded-full border border-line bg-bg-soft px-2 py-0.5 text-[10px] text-ink-mute"
                >
                  {disconnectedStatusLabel ?? "未登录"}
                </span>
              )}
            </div>
            <p className="text-xs text-ink-dim mt-0.5">
              {session.connected
                ? `账号：${session.accountName} · 工作空间：${session.workspaceName} (${session.authMode})`
                : disconnectedDesc}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {session.connected ? (
            <>
              <button
                type="button"
                onClick={() => void onRefreshModels()}
                disabled={loading}
                data-testid={`${testIdPrefix}-refresh-models-btn`}
                className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-line bg-bg-soft px-2.5 py-1.5 text-xs text-ink hover:border-accent disabled:opacity-50"
              >
                <RefreshCw size={12} className={loading ? "animate-spin" : ""} />
                刷新模型
              </button>
              <button
                type="button"
                onClick={() => void onLogout()}
                disabled={loading}
                data-testid={`${testIdPrefix}-logout-btn`}
                className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-err/40 bg-err/10 px-2.5 py-1.5 text-xs text-err hover:bg-err/15 disabled:opacity-50"
              >
                <LogOut size={12} />
                退出登录
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() =>
                  primaryOpensTokenForm ? setShowTokenLogin((v) => !v) : void onLoginOAuth()
                }
                disabled={loading && !primaryOpensTokenForm}
                data-testid={`${testIdPrefix}-oauth-login-btn`}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-[#111827] hover:bg-accent-soft disabled:opacity-50"
              >
                <LogIn size={12} />
                {!primaryOpensTokenForm && loading ? "登录中…" : loginLabel}
              </button>
              <button
                type="button"
                onClick={() => setShowTokenLogin((v) => !v)}
                data-testid={`${testIdPrefix}-token-toggle-btn`}
                className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-line bg-bg-soft px-2.5 py-1.5 text-xs text-ink-dim hover:text-ink"
              >
                <KeyRound size={12} />
                Token / 凭据登录
              </button>
            </>
          )}
        </div>
      </div>

      {error && (
        <div
          data-testid={`${testIdPrefix}-error-banner`}
          className="flex items-center gap-2 rounded-lg border border-err/40 bg-err/10 px-3 py-2 text-xs text-err"
        >
          <AlertCircle size={13} />
          {error}
        </div>
      )}

      {!session.connected && showTokenLogin && (
        <form
          onSubmit={handleTokenLogin}
          data-testid={`${testIdPrefix}-token-login-form`}
          className="rounded-lg border border-line bg-bg-soft/60 p-3 space-y-2.5"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[10px] text-ink-mute mb-1">账号名称</label>
              <input
                type="text"
                value={form.accountName}
                onChange={(e) => setForm((f) => ({ ...f, accountName: e.target.value }))}
                placeholder={accountPlaceholder}
                className="w-full rounded-lg border border-line bg-bg px-2.5 py-1.5 text-xs text-ink focus:border-accent focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[10px] text-ink-mute mb-1">工作空间</label>
              <input
                type="text"
                value={form.workspaceName}
                onChange={(e) => setForm((f) => ({ ...f, workspaceName: e.target.value }))}
                placeholder={workspacePlaceholder}
                className="w-full rounded-lg border border-line bg-bg px-2.5 py-1.5 text-xs text-ink focus:border-accent focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[10px] text-ink-mute mb-1">Access Token / API Key *</label>
              <input
                type="password"
                value={form.accessToken}
                onChange={(e) => setForm((f) => ({ ...f, accessToken: e.target.value }))}
                placeholder={tokenPlaceholder}
                data-testid={`${testIdPrefix}-token-input`}
                className="w-full rounded-lg border border-line bg-bg px-2.5 py-1.5 text-xs font-mono text-ink focus:border-accent focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[10px] text-ink-mute mb-1">接口地址 (Base URL)</label>
              <input
                type="text"
                value={form.baseUrl}
                onChange={(e) => setForm((f) => ({ ...f, baseUrl: e.target.value }))}
                className="w-full rounded-lg border border-line bg-bg px-2.5 py-1.5 text-xs font-mono text-ink focus:border-accent focus:outline-none"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowTokenLogin(false)}
              className="rounded-lg border border-line px-3 py-1 text-xs text-ink-dim hover:text-ink"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={!form.accessToken.trim() || loading}
              data-testid={`${testIdPrefix}-token-submit-btn`}
              className="whitespace-nowrap rounded-lg bg-accent px-3 py-1 text-xs font-semibold text-[#111827] hover:bg-accent-soft disabled:opacity-50"
            >
              连接并同步模型
            </button>
          </div>
        </form>
      )}

      {session.connected && (
        <div data-testid={`${testIdPrefix}-models-list`} className="pt-1 space-y-3">
          {onSaveApiKey && (
            <form
              onSubmit={(e) => void handleSavePersonalApiKey(e)}
              data-testid={`${testIdPrefix}-personal-apikey-form`}
              className="rounded-lg border border-line bg-bg-soft/50 p-3 space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                  <KeyRound size={12} className="text-accent" />
                  <span>个人 API Key（AES-256-GCM 加密隔离存储）</span>
                </div>
                <span
                  data-testid={`${testIdPrefix}-apikey-status`}
                  className="text-[10px] font-mono text-ink-mute"
                >
                  {session.hasApiKey
                    ? `已加密保存 (${session.apiKeyPreview ?? "***"}) · 仅当前账号可用`
                    : "未配置个人 API Key"}
                </span>
              </div>
              <p className="text-[10px] text-ink-dim">
                此密钥使用服务端 AES-256-GCM 加密存入当前用户的 HttpOnly 会话并绑定账号 ID，绝不写入 localStorage，其他用户无法查看或使用。
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                <input
                  type="password"
                  value={personalApiKey}
                  onChange={(e) => setPersonalApiKey(e.target.value)}
                  placeholder={tokenPlaceholder}
                  aria-label={`${title} 个人 API Key`}
                  data-testid={`${testIdPrefix}-personal-apikey-input`}
                  className="w-full rounded-lg border border-line bg-bg px-2.5 py-1.5 text-xs font-mono text-ink focus:border-accent focus:outline-none"
                />
                <input
                  type="url"
                  value={personalBaseUrl}
                  onChange={(e) => setPersonalBaseUrl(e.target.value)}
                  placeholder={defaultBaseUrl}
                  aria-label={`${title} 接口地址`}
                  className="w-full rounded-lg border border-line bg-bg px-2.5 py-1.5 text-xs font-mono text-ink-dim focus:border-accent focus:outline-none"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[10px] text-ok">{apiKeySavedMsg ?? ""}</span>
                <div className="flex items-center gap-2">
                  {session.hasApiKey && onClearApiKey && (
                    <button
                      type="button"
                      disabled={loading}
                      data-testid={`${testIdPrefix}-clear-apikey-btn`}
                      onClick={() => {
                        setApiKeySavedMsg(null);
                        void onClearApiKey();
                      }}
                      className="rounded-lg border border-err/40 bg-err/10 px-2.5 py-1 text-[11px] text-err hover:bg-err/15 disabled:opacity-50"
                    >
                      清除个人 Key
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={loading || !personalApiKey.trim()}
                    data-testid={`${testIdPrefix}-save-apikey-btn`}
                    className="whitespace-nowrap rounded-lg bg-accent px-3 py-1 text-[11px] font-semibold text-[#111827] hover:bg-accent-soft disabled:opacity-50"
                  >
                    加密保存并刷新模型
                  </button>
                </div>
              </div>
            </form>
          )}
          <div className="text-[11px] font-semibold text-ink-dim">{modelsListTitle}</div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {models.map((m) => (
              <div
                key={m.id}
                data-testid={`${testIdPrefix}-model-${m.id}`}
                className="flex items-center justify-between gap-2 rounded-lg border border-line bg-bg-soft/50 px-3 py-2"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <Bot size={12} className="text-accent shrink-0" />
                    <span className="text-xs font-semibold text-ink truncate">{m.name}</span>
                  </div>
                  <div className="text-[10px] font-mono text-ink-mute truncate">{m.id}</div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onSelectChatModel(m.id)}
                    className={clsx(
                      "rounded px-2 py-0.5 text-[10px] border transition-colors",
                      activeChatModel === m.id
                        ? "border-accent bg-accent/15 text-accent font-semibold"
                        : "border-line text-ink-dim hover:text-ink",
                    )}
                  >
                    {activeChatModel === m.id ? "当前使用" : "设为对话模型"}
                  </button>
                  <input
                    type="checkbox"
                    checked={m.enabled}
                    onChange={() => onToggleModel(m.id)}
                    aria-label={`启用 ${m.name}`}
                    className="rounded border-line text-accent focus:ring-accent"
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

export function ProvidersSettingsPanel() {
  const doubaoSession = useProviderStore((s) => s.doubaoSession);
  const doubaoModels = useProviderStore((s) => s.doubaoModels);
  const doubaoLoading = useProviderStore((s) => s.doubaoLoading);
  const doubaoError = useProviderStore((s) => s.doubaoError);

  const workbuddySession = useProviderStore((s) => s.workbuddySession);
  const workbuddyModels = useProviderStore((s) => s.workbuddyModels);
  const workbuddyLoading = useProviderStore((s) => s.workbuddyLoading);
  const workbuddyError = useProviderStore((s) => s.workbuddyError);

  const googleSession = useProviderStore((s) => s.googleSession);
  const googleModels = useProviderStore((s) => s.googleModels);
  const googleLoading = useProviderStore((s) => s.googleLoading);
  const googleError = useProviderStore((s) => s.googleError);

  const providers = useProviderStore((s) => s.providers);

  const syncDoubaoSession = useProviderStore((s) => s.syncDoubaoSession);
  const refreshDoubaoModels = useProviderStore((s) => s.refreshDoubaoModels);
  const loginDoubaoOAuth = useProviderStore((s) => s.loginDoubaoOAuth);
  const loginDoubaoToken = useProviderStore((s) => s.loginDoubaoToken);
  const logoutDoubaoWork = useProviderStore((s) => s.logoutDoubaoWork);
  const toggleDoubaoModel = useProviderStore((s) => s.toggleDoubaoModel);
  const saveDoubaoApiKey = useProviderStore((s) => s.saveDoubaoApiKey);
  const clearDoubaoApiKey = useProviderStore((s) => s.clearDoubaoApiKey);

  const syncWorkbuddySession = useProviderStore((s) => s.syncWorkbuddySession);
  const refreshWorkbuddyModels = useProviderStore((s) => s.refreshWorkbuddyModels);
  const loginWorkbuddyOAuth = useProviderStore((s) => s.loginWorkbuddyOAuth);
  const loginWorkbuddyToken = useProviderStore((s) => s.loginWorkbuddyToken);
  const logoutWorkbuddy = useProviderStore((s) => s.logoutWorkbuddy);
  const toggleWorkbuddyModel = useProviderStore((s) => s.toggleWorkbuddyModel);
  const saveWorkbuddyApiKey = useProviderStore((s) => s.saveWorkbuddyApiKey);
  const clearWorkbuddyApiKey = useProviderStore((s) => s.clearWorkbuddyApiKey);

  const syncGoogleSession = useProviderStore((s) => s.syncGoogleSession);
  const refreshGoogleModels = useProviderStore((s) => s.refreshGoogleModels);
  const logoutGoogleAi = useProviderStore((s) => s.logoutGoogleAi);
  const toggleGoogleModel = useProviderStore((s) => s.toggleGoogleModel);
  const saveGoogleApiKey = useProviderStore((s) => s.saveGoogleApiKey);
  const clearGoogleApiKey = useProviderStore((s) => s.clearGoogleApiKey);

  const addProvider = useProviderStore((s) => s.addProvider);
  const updateCustomProviderVault = useProviderStore((s) => s.updateCustomProviderVault);
  const refreshCustomProviderModels = useProviderStore((s) => s.refreshCustomProviderModels);
  const removeProvider = useProviderStore((s) => s.removeProvider);
  const toggleProviderEnabled = useProviderStore((s) => s.toggleProviderEnabled);
  const addModelToProvider = useProviderStore((s) => s.addModelToProvider);
  const removeModelFromProvider = useProviderStore((s) => s.removeModelFromProvider);
  const toggleModelEnabled = useProviderStore((s) => s.toggleModelEnabled);

  const activeChatModel = useChatStore((s) => s.agentSettings.model);
  const setChatAgentSettings = useChatStore((s) => s.setAgentSettings);

  const availableModels = selectAvailableModels({
    doubaoSession,
    doubaoModels,
    workbuddySession,
    workbuddyModels,
    googleSession,
    googleModels,
    providers,
  });

  // 添加其他大模型供应商表单
  const [addingProvider, setAddingProvider] = useState(false);
  const [newProvider, setNewProvider] = useState({
    name: "",
    protocol: "openai_compatible" as ProviderProtocol,
    baseUrl: "https://api.deepseek.com/v1",
    authMode: "api_key" as "api_key" | "env_var" | "none",
    apiKey: "",
    envVarName: "",
    modelsText: "",
  });
  const [testingNew, setTestingNew] = useState(false);
  const [newTestResult, setNewTestResult] = useState<TestResultState | null>(null);

  // 为已有供应商追加单个模型
  const [newModelByProvider, setNewModelByProvider] = useState<Record<string, string>>({});

  // 测试已有供应商连接状态
  const [providerTestResults, setProviderTestResults] = useState<Record<string, TestResultState>>({});
  const [testingProviderId, setTestingProviderId] = useState<string | null>(null);
  const [refreshingProviderId, setRefreshingProviderId] = useState<string | null>(null);

  // 自定义供应商服务端加密密钥状态 & 就地更新
  const [vaultStatus, setVaultStatus] = useState<Record<string, { hasKey: boolean; preview: string; baseUrl: string }>>({});
  const [editingVaultId, setEditingVaultId] = useState<string | null>(null);
  const [editVaultBaseUrl, setEditVaultBaseUrl] = useState("");
  const [editVaultApiKey, setEditVaultApiKey] = useState("");
  const [editVaultSaving, setEditVaultSaving] = useState(false);
  const [editVaultMsg, setEditVaultMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const [starGoogleSignedIn, setStarGoogleSignedIn] = useState(false);

  const refreshCustomVaultStatus = async () => {
    try {
      const session = getSession();
      const headers: Record<string, string> = {};
      if (session?.token) headers.Authorization = `Bearer ${session.token}`;
      const res = await fetch("/api/providers/custom/key", {
        credentials: "include",
        headers,
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        providers?: Record<string, { hasKey: boolean; preview: string; baseUrl: string }>;
      };
      if (data.providers) {
        setVaultStatus(data.providers);
      }
    } catch {
      // Ignore transient network errors when checking vault status
    }
  };

  useEffect(() => {
    const syncAuth = () => {
      setStarGoogleSignedIn(Boolean(getSession()?.payload));
    };
    syncAuth();
    return subscribeToAuthSessionChanges(syncAuth);
  }, []);

  useEffect(() => {
    void syncDoubaoSession();
    void syncWorkbuddySession();
    void syncGoogleSession();
    void refreshCustomVaultStatus();
  }, [syncDoubaoSession, syncWorkbuddySession, syncGoogleSession]);

  const handleTestNewProvider = async () => {
    setTestingNew(true);
    setNewTestResult(null);
    try {
      const firstModel = newProvider.modelsText
        .split(/[,，\n]/)
        .map((s) => s.trim())
        .find(Boolean);
      const res = await fetch("/api/providers/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          protocol: newProvider.protocol,
          baseUrl: newProvider.baseUrl,
          apiKey: newProvider.authMode === "api_key" ? newProvider.apiKey : undefined,
          model: firstModel,
        }),
      });
      const data = (await res.json()) as { ok: boolean; message: string };
      setNewTestResult({ ok: Boolean(data.ok), message: data.message });
    } catch {
      setNewTestResult({ ok: false, message: "连接测试请求失败" });
    } finally {
      setTestingNew(false);
    }
  };

  const handleSaveNewProvider = async (e: React.FormEvent) => {
    e.preventDefault();
    const modelIds = newProvider.modelsText
      .split(/[,，\n]/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (!newProvider.name.trim() || !newProvider.baseUrl.trim()) {
      return;
    }
    if (modelIds.length === 0 && !(newProvider.authMode === "api_key" && newProvider.apiKey.trim())) {
      return;
    }
    const created = addProvider({
      name: newProvider.name,
      protocol: newProvider.protocol,
      baseUrl: newProvider.baseUrl,
      authMode: newProvider.authMode,
      apiKey: newProvider.apiKey,
      envVarName: newProvider.envVarName,
      models: modelIds.map((id) => ({ id, name: id })),
    });
    if (newProvider.authMode === "api_key" && newProvider.apiKey.trim()) {
      const savedBaseUrl = newProvider.baseUrl.trim();
      const savedProtocol = newProvider.protocol;
      const savedKey = newProvider.apiKey.trim();
      const res = await updateCustomProviderVault(created.id, {
        baseUrl: savedBaseUrl,
        protocol: savedProtocol,
        apiKey: savedKey,
      });
      if (res.ok) {
        void refreshCustomVaultStatus();
      }
    }
    setAddingProvider(false);
    setNewTestResult(null);
    setNewProvider({
      name: "",
      protocol: "openai_compatible",
      baseUrl: "",
      authMode: "api_key",
      apiKey: "",
      envVarName: "",
      modelsText: "",
    });
  };

  const handleSaveVaultEdit = async (providerId: string, protocol: ProviderProtocol) => {
    setEditVaultSaving(true);
    setEditVaultMsg(null);
    const result = await updateCustomProviderVault(providerId, {
      baseUrl: editVaultBaseUrl,
      protocol,
      apiKey: editVaultApiKey,
    });
    setEditVaultSaving(false);
    if (result.ok) {
      setEditVaultMsg({ ok: true, text: "已加密保存并更新" });
      setEditVaultApiKey("");
      await refreshCustomVaultStatus();
      setEditingVaultId(null);
    } else {
      setEditVaultMsg({ ok: false, text: result.message ?? "保存失败" });
    }
  };

  const handleTestExistingProvider = async (
    providerId: string,
    baseUrl: string,
    protocol: ProviderProtocol,
  ) => {
    setTestingProviderId(providerId);
    try {
      const session = getSession();
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (session?.token) headers.Authorization = `Bearer ${session.token}`;
      const res = await fetch("/api/providers/test", {
        method: "POST",
        credentials: "include",
        headers,
        body: JSON.stringify({
          providerId,
          protocol,
          baseUrl,
        }),
      });
      const data = (await res.json()) as { ok: boolean; message: string };
      setProviderTestResults((prev) => ({
        ...prev,
        [providerId]: { ok: Boolean(data.ok), message: data.message },
      }));
    } catch {
      setProviderTestResults((prev) => ({
        ...prev,
        [providerId]: { ok: false, message: "连接测试失败" },
      }));
    } finally {
      setTestingProviderId(null);
    }
  };

  const handleAddInlineModel = (providerId: string) => {
    const raw = (newModelByProvider[providerId] ?? "").trim();
    if (!raw) return;
    addModelToProvider(providerId, { id: raw, name: raw });
    setNewModelByProvider((prev) => ({ ...prev, [providerId]: "" }));
  };

  return (
    <div data-testid="settings-providers-panel" className="space-y-5">
      {/* 顶部概览 */}
      <div className="rounded-xl border border-line bg-bg-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-ink flex items-center gap-2">
            <Cpu size={15} className="text-accent" />
            大模型供应商与账号接入
          </h2>
          <p className="text-xs text-ink-dim mt-0.5">
            登录豆包工作或 WorkBuddy 后将自动同步账号内可用模型；也可在此添加其他大模型与自定义供应商。
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <span className="rounded-full border border-line bg-bg-soft px-2.5 py-1 text-ink-dim">
            当前可用模型：<strong className="text-ink">{availableModels.length}</strong>
          </span>
          <span className="rounded-full border border-accent/30 bg-accent/10 px-2.5 py-1 text-accent">
            当前对话模型：<strong>{activeChatModel}</strong>
          </span>
        </div>
      </div>

      {/* 1. 豆包工作登录卡片 */}
      <AccountProviderCard
        testIdPrefix="doubao"
        title="豆包工作 (Doubao Work)"
        disconnectedDesc="登录豆包工作账号后，自动同步并启用账号内的 Doubao Seed / Pro / Thinking 等模型。"
        accountPlaceholder="例如：研发团队豆包工作账号"
        workspacePlaceholder="默认工作空间"
        tokenPlaceholder="输入豆包工作 / 火山方舟 Token"
        defaultBaseUrl="https://ark.cn-beijing.volces.com/api/v3"
        modelsListTitle="已同步的豆包工作账号模型（登录后自动可用）"
        loginLabel="登录豆包工作"
        session={doubaoSession}
        models={doubaoModels}
        loading={doubaoLoading}
        error={doubaoError}
        activeChatModel={activeChatModel}
        onLoginOAuth={loginDoubaoOAuth}
        onLoginToken={loginDoubaoToken}
        onRefreshModels={refreshDoubaoModels}
        onLogout={logoutDoubaoWork}
        onToggleModel={toggleDoubaoModel}
        onSelectChatModel={(model) => setChatAgentSettings({ model })}
        onSaveApiKey={saveDoubaoApiKey}
        onClearApiKey={clearDoubaoApiKey}
      />

      {/* 2. WorkBuddy 登录卡片 */}
      <AccountProviderCard
        testIdPrefix="workbuddy"
        title="WorkBuddy（中国版）"
        disconnectedDesc="登录 WorkBuddy（中国版）账号后，自动同步并启用账号内的 WorkBuddy Pro / Coder / Fast 等模型。"
        accountPlaceholder="例如：研发团队 WorkBuddy 账号"
        workspacePlaceholder="WorkBuddy 工作空间"
        tokenPlaceholder="输入 WorkBuddy 个人 API Key / Token"
        defaultBaseUrl={WORKBUDDY_DEFAULT_BASE_URL}
        modelsListTitle="已同步的 WorkBuddy 账号模型（登录后自动可用）"
        loginLabel="登录 WorkBuddy（中国版）"
        session={workbuddySession}
        models={workbuddyModels}
        loading={workbuddyLoading}
        error={workbuddyError}
        activeChatModel={activeChatModel}
        onLoginOAuth={loginWorkbuddyOAuth}
        onLoginToken={loginWorkbuddyToken}
        onRefreshModels={refreshWorkbuddyModels}
        onLogout={logoutWorkbuddy}
        onToggleModel={toggleWorkbuddyModel}
        onSelectChatModel={(model) => setChatAgentSettings({ model })}
        onSaveApiKey={saveWorkbuddyApiKey}
        onClearApiKey={clearWorkbuddyApiKey}
      />

      {/* 3. Google Gemini 个人加密 API Key 卡片 */}
      <AccountProviderCard
        testIdPrefix="google"
        title="Google Gemini（个人加密密钥）"
        disconnectedStatusLabel={
          starGoogleSignedIn
            ? "Google 账号已登录 · 个人 Gemini Key 未配置（可选）"
            : undefined
        }
        disconnectedDesc={
          starGoogleSignedIn
            ? "你已通过 Google 账号登录 Star；如需使用个人配额，可在此保存个人 Gemini API Key（AES-256-GCM 加密并绑定当前用户 ID，与其他用户严格隔离）。"
            : "已使用 Google 身份登录后，在此保存你个人的 Gemini API Key（AES-256-GCM 加密并绑定当前用户 ID，与其他用户严格隔离）。"
        }
        accountPlaceholder="例如：我的 Google AI 个人密钥"
        workspacePlaceholder="Google 个人工作空间"
        tokenPlaceholder="输入你的个人 Gemini API Key (AIza...)"
        defaultBaseUrl={GOOGLE_AI_DEFAULT_BASE_URL}
        modelsListTitle="已同步的 Google Gemini 个人模型（仅当前用户可用）"
        loginLabel="配置个人 Gemini Key"
        primaryOpensTokenForm
        session={googleSession}
        models={googleModels}
        loading={googleLoading}
        error={googleError}
        activeChatModel={activeChatModel}
        onLoginOAuth={async () => {
          await syncGoogleSession();
        }}
        onLoginToken={({ accessToken, baseUrl }) =>
          saveGoogleApiKey({ apiKey: accessToken, baseUrl })
        }
        onRefreshModels={refreshGoogleModels}
        onLogout={logoutGoogleAi}
        onToggleModel={toggleGoogleModel}
        onSelectChatModel={(model) => setChatAgentSettings({ model })}
        onSaveApiKey={saveGoogleApiKey}
        onClearApiKey={clearGoogleApiKey}
      />

      {/* 4. 其他大模型供应商与自定义模型 */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-ink">其他大模型与供应商</h3>
            <p className="text-xs text-ink-dim">
              管理内置供应商或添加新的大模型（OpenAI 兼容网关、DeepSeek、通义千问、Ollama 本地模型等）。
            </p>
          </div>
          <button
            type="button"
            onClick={() => setAddingProvider((v) => !v)}
            data-testid="add-provider-btn"
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-[#111827] hover:bg-accent-soft"
          >
            <Plus size={13} />
            添加大模型 / 供应商
          </button>
        </div>

        {/* 添加供应商 / 大模型表单 */}
        {addingProvider && (
          <form
            onSubmit={handleSaveNewProvider}
            data-testid="add-provider-form"
            className="rounded-xl border-2 border-accent/40 bg-bg-card p-4 space-y-3"
          >
            <div className="text-xs font-bold text-ink">新增大模型供应商</div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-[10px] text-ink-mute mb-1">供应商名称 *</label>
                <input
                  type="text"
                  required
                  value={newProvider.name}
                  onChange={(e) => setNewProvider((p) => ({ ...p, name: e.target.value }))}
                  placeholder="例如：通义千问 / 智谱 GLM / Ollama"
                  data-testid="new-provider-name"
                  className="w-full rounded-lg border border-line bg-bg px-2.5 py-1.5 text-xs text-ink focus:border-accent focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] text-ink-mute mb-1">协议类型</label>
                <select
                  value={newProvider.protocol}
                  onChange={(e) =>
                    setNewProvider((p) => ({ ...p, protocol: e.target.value as ProviderProtocol }))
                  }
                  data-testid="new-provider-protocol"
                  className="w-full rounded-lg border border-line bg-bg px-2.5 py-1.5 text-xs text-ink focus:border-accent focus:outline-none"
                >
                  <option value="openai_compatible">OpenAI 兼容 (/v1)</option>
                  <option value="anthropic">Anthropic Messages</option>
                  <option value="gemini">Google Gemini</option>
                  <option value="custom">自定义协议</option>
                </select>
              </div>
              <div className="md:col-span-2">
                <label className="block text-[10px] text-ink-mute mb-1">Base URL *</label>
                <input
                  type="url"
                  required
                  value={newProvider.baseUrl}
                  onChange={(e) => setNewProvider((p) => ({ ...p, baseUrl: e.target.value }))}
                  placeholder="https://dashscope.aliyuncs.com/compatible-mode/v1"
                  data-testid="new-provider-baseurl"
                  className="w-full rounded-lg border border-line bg-bg px-2.5 py-1.5 text-xs font-mono text-ink focus:border-accent focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[10px] text-ink-mute mb-1">认证方式</label>
                <select
                  value={newProvider.authMode}
                  onChange={(e) =>
                    setNewProvider((p) => ({
                      ...p,
                      authMode: e.target.value as "api_key" | "env_var" | "none",
                    }))
                  }
                  className="w-full rounded-lg border border-line bg-bg px-2.5 py-1.5 text-xs text-ink focus:border-accent focus:outline-none"
                >
                  <option value="api_key">API Key</option>
                  <option value="env_var">环境变量</option>
                  <option value="none">无认证（本地模型）</option>
                </select>
              </div>
              {newProvider.authMode === "api_key" && (
                <div>
                  <label className="block text-[10px] text-ink-mute mb-1">API Key（仅存脱敏预览）</label>
                  <input
                    type="password"
                    value={newProvider.apiKey}
                    onChange={(e) => setNewProvider((p) => ({ ...p, apiKey: e.target.value }))}
                    placeholder="sk-..."
                    data-testid="new-provider-apikey"
                    className="w-full rounded-lg border border-line bg-bg px-2.5 py-1.5 text-xs font-mono text-ink focus:border-accent focus:outline-none"
                  />
                </div>
              )}
              {newProvider.authMode === "env_var" && (
                <div>
                  <label className="block text-[10px] text-ink-mute mb-1">环境变量名</label>
                  <input
                    type="text"
                    value={newProvider.envVarName}
                    onChange={(e) => setNewProvider((p) => ({ ...p, envVarName: e.target.value }))}
                    placeholder="QWEN_API_KEY"
                    className="w-full rounded-lg border border-line bg-bg px-2.5 py-1.5 text-xs font-mono text-ink focus:border-accent focus:outline-none"
                  />
                </div>
              )}
              <div className="md:col-span-2">
                <label className="block text-[10px] text-ink-mute mb-1">模型 ID 列表 *（逗号或换行分隔）</label>
                <textarea
                  rows={2}
                  required
                  value={newProvider.modelsText}
                  onChange={(e) => setNewProvider((p) => ({ ...p, modelsText: e.target.value }))}
                  placeholder="qwen-max, qwen-plus, qwen-coder-plus"
                  data-testid="new-provider-models"
                  className="w-full rounded-lg border border-line bg-bg px-2.5 py-1.5 text-xs font-mono text-ink focus:border-accent focus:outline-none"
                />
              </div>
            </div>

            {newTestResult && (
              <div
                data-testid="new-provider-test-result"
                className={clsx(
                  "rounded-lg border px-3 py-1.5 text-xs",
                  newTestResult.ok
                    ? "border-ok/40 bg-ok/10 text-ok"
                    : "border-warn/40 bg-warn/10 text-warn",
                )}
              >
                {newTestResult.message}
              </div>
            )}

            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => void handleTestNewProvider()}
                disabled={testingNew || !newProvider.baseUrl.trim()}
                data-testid="test-provider-btn"
                className="inline-flex items-center gap-1 rounded-lg border border-line px-3 py-1.5 text-xs text-ink-dim hover:text-ink disabled:opacity-50"
              >
                <Wifi size={12} />
                {testingNew ? "测试中…" : "测试连接"}
              </button>
              <button
                type="button"
                onClick={() => setAddingProvider(false)}
                className="rounded-lg border border-line px-3 py-1.5 text-xs text-ink-dim hover:text-ink"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={
                  !newProvider.name.trim() ||
                  !newProvider.baseUrl.trim() ||
                  !newProvider.modelsText.trim()
                }
                data-testid="save-provider-btn"
                className="whitespace-nowrap rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-[#111827] hover:bg-accent-soft disabled:opacity-50"
              >
                保存供应商
              </button>
            </div>
          </form>
        )}

        {/* 供应商列表 */}
        <div className="space-y-3">
          {providers.map((p) => {
            const testResult = providerTestResults[p.id];
            return (
              <div
                key={p.id}
                data-testid={`provider-card-${p.id}`}
                className="rounded-xl border border-line bg-bg-card p-3.5 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Server size={13} className="text-ink-mute" />
                      <span className="text-xs font-bold text-ink">{p.name}</span>
                      <span className="rounded bg-bg-soft px-1.5 py-0.5 text-[10px] text-ink-dim">
                        {PROTOCOL_LABELS[p.protocol]}
                      </span>
                      <span className="rounded bg-bg-soft px-1.5 py-0.5 text-[10px] font-mono text-ink-mute">
                        {p.builtin ? "内置" : "自定义"}
                      </span>
                      {p.keyPreview && (
                        <span className="rounded bg-bg-soft px-1.5 py-0.5 text-[10px] font-mono text-ink-mute">
                          {p.keyPreview}
                        </span>
                      )}
                      {p.envVarName && (
                        <span className="rounded bg-bg-soft px-1.5 py-0.5 text-[10px] font-mono text-ink-mute">
                          env:{p.envVarName}
                        </span>
                      )}
                      {(vaultStatus[p.id]?.hasKey || (!p.builtin && p.authMode === "api_key")) && (
                        vaultStatus[p.id]?.hasKey ? (
                          <span
                            data-testid={`provider-vault-ok-${p.id}`}
                            className="rounded border border-ok/30 bg-ok/10 px-1.5 py-0.5 text-[10px] font-semibold text-ok"
                          >
                            ✓ 密钥已加密
                          </span>
                        ) : (
                          <span
                            data-testid={`provider-vault-missing-${p.id}`}
                            className="rounded border border-warn/40 bg-warn/10 px-1.5 py-0.5 text-[10px] font-semibold text-warn"
                          >
                            ⚠ 未保存密钥
                          </span>
                        )
                      )}
                    </div>
                    <div className="text-[10px] font-mono text-ink-mute mt-0.5 truncate">
                      {p.baseUrl}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      data-testid={`edit-provider-vault-${p.id}`}
                      onClick={() => {
                        if (editingVaultId === p.id) {
                          setEditingVaultId(null);
                          setEditVaultMsg(null);
                        } else {
                          setEditingVaultId(p.id);
                          setEditVaultBaseUrl(p.baseUrl);
                          setEditVaultApiKey("");
                          setEditVaultMsg(null);
                        }
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-line px-2 py-1 text-[10px] text-ink-dim hover:border-accent hover:text-ink cursor-pointer"
                    >
                      <KeyRound size={10} />
                      {editingVaultId === p.id ? "收起" : vaultStatus[p.id]?.hasKey ? "更新密钥" : "配置密钥"}
                    </button>
                    {vaultStatus[p.id]?.hasKey && (
                      <button
                        type="button"
                        data-testid={`refresh-provider-models-${p.id}`}
                        disabled={refreshingProviderId === p.id}
                        onClick={async () => {
                          setRefreshingProviderId(p.id);
                          const res = await refreshCustomProviderModels(p.id);
                          setProviderTestResults((prev) => ({
                            ...prev,
                            [p.id]: {
                              ok: res.ok,
                              message: res.ok
                                ? res.count > 0
                                  ? `已同步 ${res.count} 个最新在线模型`
                                  : "接口未返回额外模型，已保留现有模型"
                                : res.message ?? "刷新模型列表失败",
                            },
                          }));
                          setRefreshingProviderId(null);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-line px-2 py-1 text-[10px] text-ink-dim hover:border-accent hover:text-ink disabled:opacity-50 cursor-pointer"
                      >
                        <RefreshCw size={10} className={refreshingProviderId === p.id ? "animate-spin" : ""} />
                        {refreshingProviderId === p.id ? "同步中" : "刷新模型"}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        void handleTestExistingProvider(p.id, p.baseUrl, p.protocol)
                      }
                      disabled={testingProviderId === p.id}
                      className="inline-flex items-center gap-1 rounded-lg border border-line px-2 py-1 text-[10px] text-ink-dim hover:text-ink"
                    >
                      <Wifi size={10} />
                      {testingProviderId === p.id ? "测试中" : "测试"}
                    </button>
                    <label className="inline-flex items-center gap-1 text-[11px] text-ink-dim cursor-pointer">
                      <input
                        type="checkbox"
                        checked={p.enabled}
                        onChange={() => toggleProviderEnabled(p.id)}
                        className="rounded border-line text-accent focus:ring-accent"
                      />
                      启用
                    </label>
                    {!p.builtin && (
                      <button
                        type="button"
                        onClick={() => {
                          removeProvider(p.id);
                          setVaultStatus((prev) => {
                            const next = { ...prev };
                            delete next[p.id];
                            return next;
                          });
                          setProviderTestResults((prev) => {
                            const next = { ...prev };
                            delete next[p.id];
                            return next;
                          });
                          if (editingVaultId === p.id) {
                            setEditingVaultId(null);
                            setEditVaultMsg(null);
                          }
                        }}
                        aria-label={`删除供应商 ${p.name}`}
                        data-testid={`remove-provider-${p.id}`}
                        className="rounded p-1 text-ink-mute hover:text-err"
                      >
                        <Trash2 size={12} />
                      </button>
                    )}
                  </div>
                </div>

                {editingVaultId === p.id && (
                  <div
                    data-testid={`provider-vault-editor-${p.id}`}
                    className="rounded-lg border border-line bg-bg-soft/70 p-2.5 space-y-2"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={editVaultBaseUrl}
                        onChange={(e) => setEditVaultBaseUrl(e.target.value)}
                        placeholder="Base URL（如 https://coding.dashscope.aliyuncs.com/v1）"
                        data-testid={`provider-vault-url-${p.id}`}
                        className="rounded-lg border border-line bg-bg px-2.5 py-1 text-xs font-mono text-ink focus:border-accent focus:outline-none"
                      />
                      <input
                        type="password"
                        value={editVaultApiKey}
                        onChange={(e) => setEditVaultApiKey(e.target.value)}
                        placeholder="输入新的 API Key（如 sk-sp-...）"
                        data-testid={`provider-vault-key-${p.id}`}
                        className="rounded-lg border border-line bg-bg px-2.5 py-1 text-xs font-mono text-ink focus:border-accent focus:outline-none"
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={clsx(
                          "text-[10px]",
                          editVaultMsg?.ok ? "text-ok" : "text-warn",
                        )}
                      >
                        {editVaultMsg?.text ?? "密钥仅加密保存于当前用户的 HttpOnly 安全 Cookie"}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingVaultId(null);
                            setEditVaultMsg(null);
                          }}
                          className="rounded border border-line px-2 py-1 text-[10px] text-ink-dim hover:text-ink cursor-pointer"
                        >
                          取消
                        </button>
                        <button
                          type="button"
                          disabled={editVaultSaving || !editVaultBaseUrl.trim() || !editVaultApiKey.trim()}
                          data-testid={`provider-vault-save-${p.id}`}
                          onClick={() => void handleSaveVaultEdit(p.id, p.protocol)}
                          className="rounded bg-accent px-2.5 py-1 text-[10px] font-semibold text-[#111827] hover:bg-accent-soft disabled:opacity-50 cursor-pointer"
                        >
                          {editVaultSaving ? "保存中…" : "加密保存"}
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {testResult && (
                  <div
                    className={clsx(
                      "rounded px-2.5 py-1 text-[10px]",
                      testResult.ok ? "bg-ok/10 text-ok" : "bg-warn/10 text-warn",
                    )}
                  >
                    {testResult.message}
                  </div>
                )}

                {/* 模型列表 */}
                <div className="flex flex-wrap gap-1.5">
                  {p.models.map((m) => (
                    <div
                      key={m.id}
                      className={clsx(
                        "inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px]",
                        m.enabled && p.enabled
                          ? "border-line bg-bg-soft text-ink"
                          : "border-line/50 bg-bg-soft/40 text-ink-mute",
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={m.enabled}
                        onChange={() => toggleModelEnabled(p.id, m.id)}
                        aria-label={`启用模型 ${m.id}`}
                        className="rounded border-line text-accent focus:ring-accent"
                      />
                      <span className="font-mono">{m.id}</span>
                      <button
                        type="button"
                        onClick={() => setChatAgentSettings({ model: m.id })}
                        className={clsx(
                          "text-[9px] px-1 rounded",
                          activeChatModel === m.id
                            ? "bg-accent/15 text-accent font-semibold"
                            : "text-ink-mute hover:text-accent",
                        )}
                      >
                        {activeChatModel === m.id ? "使用中" : "选用"}
                      </button>
                      <button
                        type="button"
                        onClick={() => removeModelFromProvider(p.id, m.id)}
                        aria-label={`移除模型 ${m.id}`}
                        className="text-ink-mute hover:text-err"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>

                {/* 行内新增大模型 */}
                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="text"
                    value={newModelByProvider[p.id] ?? ""}
                    onChange={(e) =>
                      setNewModelByProvider((prev) => ({ ...prev, [p.id]: e.target.value }))
                    }
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleAddInlineModel(p.id);
                      }
                    }}
                    placeholder={`向 ${p.name} 添加新模型 ID (如 ${p.id}-latest)`}
                    data-testid={`provider-add-model-input-${p.id}`}
                    className="flex-1 rounded-lg border border-line bg-bg px-2.5 py-1 text-xs font-mono text-ink focus:border-accent focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => handleAddInlineModel(p.id)}
                    data-testid={`provider-add-model-btn-${p.id}`}
                    className="inline-flex items-center gap-1 rounded-lg border border-line bg-bg-soft px-2.5 py-1 text-xs text-ink hover:border-accent"
                  >
                    <Plus size={11} />
                    添加模型
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
