"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  KeyRound,
  LogOut,
  RefreshCw,
} from "lucide-react";

import {
  DOUBAO_WORK_DEFAULT_BASE_URL,
  WORKBUDDY_DEFAULT_BASE_URL,
} from "@/app/api/providers/_shared/accountSession";
import { useProviderStore } from "@/lib/providers/providerStore";
import { useAvailableModels } from "@/lib/providers/useAvailableModels";

type ChinaProviderId = "doubao" | "workbuddy";

function DoubaoBrandIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" className="shrink-0">
      <circle cx="12" cy="12" r="10" fill="#2563EB" />
      <path
        d="M8.5 11.2c0-1.9 1.6-3.4 3.5-3.4s3.5 1.5 3.5 3.4c0 1.4-.8 2.6-2 3.1v1.4c0 .4-.3.8-.8.8h-1.4c-.4 0-.8-.3-.8-.8v-1.4c-1.2-.5-2-1.7-2-3.1Z"
        fill="#FFFFFF"
      />
      <circle cx="10.6" cy="11" r="1" fill="#2563EB" />
      <circle cx="13.4" cy="11" r="1" fill="#2563EB" />
    </svg>
  );
}

function WorkbuddyBrandIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" className="shrink-0">
      <rect x="2" y="2" width="20" height="20" rx="5" fill="#0F766E" />
      <path
        d="M6.5 8.5 8.8 16h1.6L12 11.2 13.6 16h1.6l2.3-7.5h-1.9l-1.2 4.6L12.9 8.5h-1.8l-1.5 4.6-1.2-4.6H6.5Z"
        fill="#FFFFFF"
      />
    </svg>
  );
}

function formatSyncTime(ts: number | null): string {
  if (!ts) return "尚未同步";
  try {
    return new Date(ts).toLocaleTimeString("zh-CN", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  } catch {
    return "已同步";
  }
}

function parseModelIds(raw: string): Array<{ id: string; name?: string }> {
  return raw
    .split(/[\n,，;；]+/)
    .map((part) => part.trim())
    .filter((id) => id.length > 0)
    .map((id) => ({ id, name: id }));
}

const GOOGLE_MATCHED_BTN_CLASS =
  "relative flex h-10 w-full max-w-[320px] items-center justify-center rounded-[4px] border border-[#dadce0] bg-white px-3 text-[12.5px] sm:text-[13px] font-medium tracking-[0.01em] text-[#3c4043] transition-colors hover:border-[#d2e3fc] hover:bg-[#f8faff] active:bg-[#e8f0fe] disabled:cursor-not-allowed disabled:opacity-60";

export function ChinaProviderLoginSection() {
  const [tokenProvider, setTokenProvider] = useState<ChinaProviderId | null>(null);
  const [expandedProvider, setExpandedProvider] = useState<ChinaProviderId | null>(null);
  const [accountName, setAccountName] = useState("");
  const [accessToken, setAccessToken] = useState("");
  const [baseUrl, setBaseUrl] = useState(DOUBAO_WORK_DEFAULT_BASE_URL);
  const [importInputs, setImportInputs] = useState<Record<ChinaProviderId, string>>({
    doubao: "",
    workbuddy: "",
  });
  const [importNotice, setImportNotice] = useState<string | null>(null);

  // Activates session hydration + focus/visibility/interval auto-refresh
  useAvailableModels(true);

  useEffect(() => {
    void useProviderStore.getState().detectAndSyncWorkbuddyDesktop();
  }, []);

  const doubaoSession = useProviderStore((s) => s.doubaoSession);
  const doubaoModels = useProviderStore((s) => s.doubaoModels);
  const doubaoLastSyncedAt = useProviderStore((s) => s.doubaoLastSyncedAt);
  const doubaoAutoRefresh = useProviderStore((s) => s.doubaoAutoRefresh);
  const doubaoLoading = useProviderStore((s) => s.doubaoLoading);
  const doubaoError = useProviderStore((s) => s.doubaoError);
  const loginDoubaoOAuth = useProviderStore((s) => s.loginDoubaoOAuth);
  const loginDoubaoToken = useProviderStore((s) => s.loginDoubaoToken);
  const refreshDoubaoModels = useProviderStore((s) => s.refreshDoubaoModels);
  const logoutDoubaoWork = useProviderStore((s) => s.logoutDoubaoWork);
  const toggleDoubaoModel = useProviderStore((s) => s.toggleDoubaoModel);
  const importDoubaoModels = useProviderStore((s) => s.importDoubaoModels);
  const setDoubaoAutoRefresh = useProviderStore((s) => s.setDoubaoAutoRefresh);

  const workbuddySession = useProviderStore((s) => s.workbuddySession);
  const workbuddyModels = useProviderStore((s) => s.workbuddyModels);
  const workbuddyLastSyncedAt = useProviderStore((s) => s.workbuddyLastSyncedAt);
  const workbuddyAutoRefresh = useProviderStore((s) => s.workbuddyAutoRefresh);
  const workbuddyLoading = useProviderStore((s) => s.workbuddyLoading);
  const workbuddyError = useProviderStore((s) => s.workbuddyError);
  const workbuddyDesktopStatus = useProviderStore((s) => s.workbuddyDesktopStatus);
  const detectAndSyncWorkbuddyDesktop = useProviderStore(
    (s) => s.detectAndSyncWorkbuddyDesktop,
  );
  const loginWorkbuddyOAuth = useProviderStore((s) => s.loginWorkbuddyOAuth);
  const loginWorkbuddyToken = useProviderStore((s) => s.loginWorkbuddyToken);
  const refreshWorkbuddyModels = useProviderStore((s) => s.refreshWorkbuddyModels);
  const logoutWorkbuddy = useProviderStore((s) => s.logoutWorkbuddy);
  const toggleWorkbuddyModel = useProviderStore((s) => s.toggleWorkbuddyModel);
  const importWorkbuddyModels = useProviderStore((s) => s.importWorkbuddyModels);
  const setWorkbuddyAutoRefresh = useProviderStore((s) => s.setWorkbuddyAutoRefresh);

  const openTokenFormFor = (provider: ChinaProviderId) => {
    setTokenProvider(provider);
    setBaseUrl(
      provider === "doubao" ? DOUBAO_WORK_DEFAULT_BASE_URL : WORKBUDDY_DEFAULT_BASE_URL,
    );
    setAccessToken("");
    setImportNotice(null);
  };

  const handlePrimaryClick = async (provider: ChinaProviderId) => {
    setImportNotice(null);
    const isConnected =
      provider === "doubao" ? doubaoSession.connected : workbuddySession.connected;
    if (isConnected) {
      setExpandedProvider((prev) => (prev === provider ? null : provider));
      return;
    }
    if (provider === "doubao") {
      await loginDoubaoOAuth();
      if (!useProviderStore.getState().doubaoSession.connected) {
        openTokenFormFor("doubao");
      }
    } else {
      await loginWorkbuddyOAuth();
      if (!useProviderStore.getState().workbuddySession.connected) {
        openTokenFormFor("workbuddy");
      }
    }
  };

  const handleTokenSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!tokenProvider || !accessToken.trim()) return;
    setImportNotice(null);
    const defaultUrl =
      tokenProvider === "doubao" ? DOUBAO_WORK_DEFAULT_BASE_URL : WORKBUDDY_DEFAULT_BASE_URL;
    const payload = {
      accountName: accountName.trim() || undefined,
      accessToken: accessToken.trim(),
      baseUrl: baseUrl.trim() || defaultUrl,
    };
    if (tokenProvider === "doubao") {
      await loginDoubaoToken(payload);
      if (useProviderStore.getState().doubaoSession.connected) {
        setExpandedProvider("doubao");
        setTokenProvider(null);
      }
    } else {
      await loginWorkbuddyToken(payload);
      if (useProviderStore.getState().workbuddySession.connected) {
        setExpandedProvider("workbuddy");
        setTokenProvider(null);
      }
    }
    setAccessToken("");
  };

  const handleImportSubmit = (provider: ChinaProviderId, event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const parsed = parseModelIds(importInputs[provider]);
    if (parsed.length === 0) return;
    const count =
      provider === "doubao" ? importDoubaoModels(parsed) : importWorkbuddyModels(parsed);
    const label = provider === "doubao" ? "豆包（中国版）" : "WorkBuddy（中国版）";
    setImportInputs((prev) => ({ ...prev, [provider]: "" }));
    setImportNotice(`已导入 ${count} 个${label}模型并同步至模型列表。`);
  };

  const renderConnectedDrawer = (provider: ChinaProviderId) => {
    const isDoubao = provider === "doubao";
    const label = isDoubao ? "豆包（中国版）" : "WorkBuddy（中国版）";
    const session = isDoubao ? doubaoSession : workbuddySession;
    const models = isDoubao ? doubaoModels : workbuddyModels;
    const lastSyncedAt = isDoubao ? doubaoLastSyncedAt : workbuddyLastSyncedAt;
    const autoRefresh = isDoubao ? doubaoAutoRefresh : workbuddyAutoRefresh;
    const loading = isDoubao ? doubaoLoading : workbuddyLoading;

    if (!session.connected || expandedProvider !== provider) return null;

    return (
      <div
        data-testid={`login-${provider}-connected`}
        className="w-full max-w-[320px] rounded-lg border border-line bg-bg p-3 space-y-2.5 text-left"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-medium text-ink truncate">
              <CheckCircle2 size={13} className="text-ok shrink-0" />
              <span className="truncate">{session.accountName || label}</span>
            </div>
            <div className="text-[10px] text-ink-mute mt-0.5">
              已导入 {models.filter((m) => m.enabled).length}/{models.length} 个模型 · 同步于 {formatSyncTime(lastSyncedAt)}
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              disabled={loading}
              aria-label={`刷新${label}模型列表`}
              data-testid={`login-${provider}-refresh-btn`}
              onClick={() => void (isDoubao ? refreshDoubaoModels() : refreshWorkbuddyModels())}
              className="btn-secondary p-1.5"
              title="立即刷新模型列表"
            >
              <RefreshCw size={12} className={loading ? "animate-spin" : ""} />
            </button>
            <button
              type="button"
              disabled={loading}
              aria-label={`退出${label}`}
              onClick={() => {
                setExpandedProvider(null);
                void (isDoubao ? logoutDoubaoWork() : logoutWorkbuddy());
              }}
              className="btn-secondary p-1.5 text-ink-mute hover:text-err"
              title="退出登录"
            >
              <LogOut size={12} />
            </button>
          </div>
        </div>

        <label className="flex items-center justify-between gap-2 text-[11px] text-ink-dim cursor-pointer">
          <span>随本地{isDoubao ? "豆包" : "WorkBuddy"}更新自动刷新模型</span>
          <input
            type="checkbox"
            data-testid={`login-${provider}-autorefresh-toggle`}
            checked={autoRefresh}
            onChange={(e) =>
              isDoubao
                ? setDoubaoAutoRefresh(e.target.checked)
                : setWorkbuddyAutoRefresh(e.target.checked)
            }
            className="h-3.5 w-3.5 rounded border-line accent-accent"
          />
        </label>

        {!isDoubao && (
          <div className="rounded border border-line/80 bg-surface/60 px-2 py-1.5 text-[10px] space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-ink-dim">
                {workbuddyDesktopStatus.detected
                  ? `已自动对接桌面端 (${workbuddyDesktopStatus.modelCount} 个模型)`
                  : "桌面端 WorkBuddy 自动识别"}
              </span>
              <button
                type="button"
                data-testid="login-workbuddy-desktop-probe-btn"
                onClick={() => void detectAndSyncWorkbuddyDesktop()}
                className="text-accent hover:underline shrink-0"
              >
                重新探测
              </button>
            </div>
            {workbuddyDesktopStatus.endpoint && (
              <div className="font-mono text-[9px] text-ink-mute truncate">
                {workbuddyDesktopStatus.endpoint}
              </div>
            )}
          </div>
        )}

        <form onSubmit={(e) => handleImportSubmit(provider, e)} className="flex gap-1.5">
          <input
            type="text"
            value={importInputs[provider]}
            onChange={(e) =>
              setImportInputs((prev) => ({ ...prev, [provider]: e.target.value }))
            }
            placeholder={
              isDoubao ? "导入模型/接入点 ID（逗号分隔）" : "导入 WorkBuddy 模型 ID（逗号分隔）"
            }
            aria-label={`导入${label}模型`}
            data-testid={`login-${provider}-import-input`}
            className="min-w-0 flex-1 rounded border border-line bg-bg-card px-2 py-1 text-[11px] text-ink"
          />
          <button
            type="submit"
            disabled={!importInputs[provider].trim()}
            data-testid={`login-${provider}-import-btn`}
            className="btn-secondary inline-flex items-center gap-1 px-2 py-1 text-[11px] shrink-0"
          >
            <Download size={11} />
            导入
          </button>
        </form>

        <div className="max-h-28 overflow-y-auto rounded-lg border border-line bg-bg-card divide-y divide-line/60">
          {models.map((m) => (
            <label
              key={m.id}
              className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-[11px] cursor-pointer hover:bg-bg-soft/50"
            >
              <span className="truncate text-ink">{m.name}</span>
              <input
                type="checkbox"
                checked={m.enabled}
                onChange={() =>
                  isDoubao ? toggleDoubaoModel(m.id) : toggleWorkbuddyModel(m.id)
                }
                className="h-3.5 w-3.5 rounded border-line accent-accent shrink-0"
              />
            </label>
          ))}
        </div>
      </div>
    );
  };

  return (
    <div
      data-testid="china-provider-login-section"
      className="flex flex-col items-center gap-2.5"
    >
      {/* 豆包（中国版）登录按钮 — 与 Google outline large (320px × 40px) 保持一致 */}
      <button
        type="button"
        disabled={doubaoLoading}
        data-testid="login-doubao-oauth-btn"
        onClick={() => void handlePrimaryClick("doubao")}
        className={GOOGLE_MATCHED_BTN_CLASS}
      >
        <span className="absolute left-3 flex items-center">
          <DoubaoBrandIcon />
        </span>
        <span className={doubaoSession.connected ? "truncate pl-6 pr-6" : "truncate pl-6 pr-1"}>
          {doubaoSession.connected
            ? `豆包（中国版）已连接 · ${doubaoModels.length} 模型`
            : "使用 豆包（中国版）账号继续"}
        </span>
        {doubaoSession.connected && (
          <span className="absolute right-3 flex items-center text-[#5f6368]">
            {expandedProvider === "doubao" ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </span>
        )}
      </button>
      {renderConnectedDrawer("doubao")}

      {/* WorkBuddy（中国版）登录按钮 — 与 Google outline large (320px × 40px) 保持一致 */}
      <button
        type="button"
        disabled={workbuddyLoading}
        data-testid="login-workbuddy-oauth-btn"
        onClick={() => void handlePrimaryClick("workbuddy")}
        className={GOOGLE_MATCHED_BTN_CLASS}
      >
        <span className="absolute left-3 flex items-center">
          <WorkbuddyBrandIcon />
        </span>
        <span className={workbuddySession.connected ? "truncate pl-6 pr-6" : "truncate pl-6 pr-1"}>
          {workbuddySession.connected
            ? `WorkBuddy（中国版）已连接 · ${workbuddyModels.length} 模型`
            : "使用 WorkBuddy（中国版）账号继续"}
        </span>
        {workbuddySession.connected && (
          <span className="absolute right-3 flex items-center text-[#5f6368]">
            {expandedProvider === "workbuddy" ? (
              <ChevronUp size={15} />
            ) : (
              <ChevronDown size={15} />
            )}
          </span>
        )}
      </button>
      {renderConnectedDrawer("workbuddy")}

      {/* Token / API Key 快捷入口（折叠不破坏主按钮整齐感） */}
      <div className="flex w-full max-w-[320px] items-center justify-between pt-0.5 text-[11px] text-ink-mute">
        <button
          type="button"
          data-testid="login-doubao-token-toggle"
          onClick={() =>
            tokenProvider === "doubao" ? setTokenProvider(null) : openTokenFormFor("doubao")
          }
          className="inline-flex items-center gap-1 hover:text-ink transition-colors"
        >
          <KeyRound size={11} />
          豆包 Token 登录
        </button>
        <button
          type="button"
          data-testid="login-workbuddy-token-toggle"
          onClick={() =>
            tokenProvider === "workbuddy"
              ? setTokenProvider(null)
              : openTokenFormFor("workbuddy")
          }
          className="inline-flex items-center gap-1 hover:text-ink transition-colors"
        >
          <KeyRound size={11} />
          WorkBuddy Token 登录
        </button>
      </div>

      {tokenProvider && (
        <form
          onSubmit={(e) => void handleTokenSubmit(e)}
          data-testid={`login-${tokenProvider}-token-form`}
          className="w-full max-w-[320px] space-y-2 rounded-lg border border-line bg-bg p-3 text-left"
        >
          <div className="text-xs font-medium text-ink">
            {tokenProvider === "doubao" ? "豆包（中国版）" : "WorkBuddy（中国版）"} Token / API Key 登录
          </div>
          <input
            type="text"
            value={accountName}
            onChange={(e) => setAccountName(e.target.value)}
            placeholder="账号名称（可选）"
            aria-label="账号名称"
            className="w-full rounded border border-line bg-bg-card px-2.5 py-1.5 text-xs text-ink"
          />
          <input
            type="password"
            required
            value={accessToken}
            onChange={(e) => setAccessToken(e.target.value)}
            placeholder={
              tokenProvider === "doubao"
                ? "火山方舟 / 豆包中国版 API Key 或 Token"
                : "WorkBuddy 中国版 Access Token / API Key"
            }
            aria-label="Access Token"
            data-testid={`login-${tokenProvider}-token-input`}
            className="w-full rounded border border-line bg-bg-card px-2.5 py-1.5 text-xs text-ink"
          />
          <input
            type="url"
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
            aria-label="中国版接口地址"
            className="w-full rounded border border-line bg-bg-card px-2.5 py-1.5 text-[11px] font-mono text-ink-dim"
          />
          <div className="flex justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setTokenProvider(null)}
              className="btn-secondary text-[11px] px-2.5 py-1"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={(tokenProvider === "doubao" ? doubaoLoading : workbuddyLoading) || !accessToken.trim()}
              data-testid={`login-${tokenProvider}-token-submit`}
              className="btn-primary text-[11px] px-3 py-1"
            >
              登录并导入模型
            </button>
          </div>
        </form>
      )}

      {importNotice && (
        <p role="status" className="text-[11px] text-center text-ok">
          {importNotice}
        </p>
      )}
      {(doubaoError || workbuddyError) && (
        <p role="alert" className="text-[11px] text-center text-err">
          {doubaoError || workbuddyError}
        </p>
      )}
    </div>
  );
}
