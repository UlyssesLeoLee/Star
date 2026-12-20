"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  CheckCircle2,
  Download,
  KeyRound,
  LogIn,
  LogOut,
  RefreshCw,
  Sparkles,
} from "lucide-react";

import {
  DOUBAO_WORK_DEFAULT_BASE_URL,
  WORKBUDDY_DEFAULT_BASE_URL,
} from "@/app/api/providers/_shared/accountSession";
import { useProviderStore } from "@/lib/providers/providerStore";
import { useAvailableModels } from "@/lib/providers/useAvailableModels";

type ChinaProviderTab = "doubao" | "workbuddy";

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

export function ChinaProviderLoginSection() {
  const [activeTab, setActiveTab] = useState<ChinaProviderTab>("doubao");
  const [showTokenForm, setShowTokenForm] = useState(false);
  const [accountName, setAccountName] = useState("");
  const [accessToken, setAccessToken] = useState("");
  const [baseUrl, setBaseUrl] = useState(DOUBAO_WORK_DEFAULT_BASE_URL);
  const [importInput, setImportInput] = useState("");
  const [importNotice, setImportNotice] = useState<string | null>(null);

  // Activates session hydration + focus/visibility/interval auto-refresh
  useAvailableModels(true);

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
  const loginWorkbuddyOAuth = useProviderStore((s) => s.loginWorkbuddyOAuth);
  const loginWorkbuddyToken = useProviderStore((s) => s.loginWorkbuddyToken);
  const refreshWorkbuddyModels = useProviderStore((s) => s.refreshWorkbuddyModels);
  const logoutWorkbuddy = useProviderStore((s) => s.logoutWorkbuddy);
  const toggleWorkbuddyModel = useProviderStore((s) => s.toggleWorkbuddyModel);
  const importWorkbuddyModels = useProviderStore((s) => s.importWorkbuddyModels);
  const setWorkbuddyAutoRefresh = useProviderStore((s) => s.setWorkbuddyAutoRefresh);

  const isDoubao = activeTab === "doubao";
  const defaultUrl = isDoubao ? DOUBAO_WORK_DEFAULT_BASE_URL : WORKBUDDY_DEFAULT_BASE_URL;
  const label = isDoubao ? "豆包（中国版）" : "WorkBuddy（中国版）";
  const session = isDoubao ? doubaoSession : workbuddySession;
  const models = isDoubao ? doubaoModels : workbuddyModels;
  const lastSyncedAt = isDoubao ? doubaoLastSyncedAt : workbuddyLastSyncedAt;
  const autoRefresh = isDoubao ? doubaoAutoRefresh : workbuddyAutoRefresh;
  const loading = isDoubao ? doubaoLoading : workbuddyLoading;
  const error = isDoubao ? doubaoError : workbuddyError;

  useEffect(() => {
    setBaseUrl(defaultUrl);
    setAccessToken("");
    setImportNotice(null);
  }, [defaultUrl]);

  const handleOAuthLogin = async () => {
    setImportNotice(null);
    if (isDoubao) {
      await loginDoubaoOAuth({ accountName: accountName.trim() || undefined });
    } else {
      await loginWorkbuddyOAuth({ accountName: accountName.trim() || undefined });
    }
  };

  const handleTokenSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!accessToken.trim()) return;
    setImportNotice(null);
    const payload = {
      accountName: accountName.trim() || undefined,
      accessToken: accessToken.trim(),
      baseUrl: baseUrl.trim() || defaultUrl,
    };
    if (isDoubao) {
      await loginDoubaoToken(payload);
    } else {
      await loginWorkbuddyToken(payload);
    }
    setAccessToken("");
    setShowTokenForm(false);
  };

  const handleImportSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const parsed = parseModelIds(importInput);
    if (parsed.length === 0) return;
    const count = isDoubao ? importDoubaoModels(parsed) : importWorkbuddyModels(parsed);
    setImportInput("");
    setImportNotice(`已导入 ${count} 个${label}模型并同步至模型列表。`);
  };

  const handleRefresh = async () => {
    setImportNotice(null);
    if (isDoubao) {
      await refreshDoubaoModels();
    } else {
      await refreshWorkbuddyModels();
    }
  };

  const handleLogout = async () => {
    setImportNotice(null);
    if (isDoubao) {
      await logoutDoubaoWork();
    } else {
      await logoutWorkbuddy();
    }
  };

  return (
    <div
      data-testid="china-provider-login-section"
      className="rounded-xl border border-line bg-bg p-3.5 space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-ink">
          <Sparkles size={14} className="text-accent" />
          <span>中国版 AI 账号登录与模型导入</span>
        </div>
        <span className="rounded-full border border-accent/30 bg-accent/10 px-2 py-0.5 text-[10px] font-medium text-accent">
          自动刷新模型
        </span>
      </div>

      {/* 豆包（中国版） / WorkBuddy（中国版）切换标签 */}
      <div className="grid grid-cols-2 gap-1.5" role="tablist" aria-label="中国版 AI 服务选择">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "doubao"}
          data-testid="login-tab-doubao-cn"
          onClick={() => setActiveTab("doubao")}
          className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
            activeTab === "doubao"
              ? "border-accent bg-accent/15 text-accent"
              : "border-line bg-bg-card text-ink-dim hover:text-ink"
          }`}
        >
          <span>豆包（中国版）</span>
          {doubaoSession.connected && (
            <span className="text-[10px] text-ok font-mono">{doubaoModels.length}</span>
          )}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "workbuddy"}
          data-testid="login-tab-workbuddy-cn"
          onClick={() => setActiveTab("workbuddy")}
          className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
            activeTab === "workbuddy"
              ? "border-accent bg-accent/15 text-accent"
              : "border-line bg-bg-card text-ink-dim hover:text-ink"
          }`}
        >
          <span>WorkBuddy（中国版）</span>
          {workbuddySession.connected && (
            <span className="text-[10px] text-ok font-mono">{workbuddyModels.length}</span>
          )}
        </button>
      </div>

      {!session.connected ? (
        <div className="space-y-2.5">
          <p className="text-[11px] text-ink-dim">
            登录{label}后将自动导入可用大模型，并随本地客户端与服务端更新自动刷新模型列表。
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={loading}
              data-testid={`login-${activeTab}-oauth-btn`}
              onClick={() => void handleOAuthLogin()}
              className="btn-primary flex-1 inline-flex items-center justify-center gap-1.5 text-xs py-1.5"
            >
              <LogIn size={13} />
              {loading ? "连接中…" : `${label} OAuth 登录`}
            </button>
            <button
              type="button"
              data-testid={`login-${activeTab}-token-toggle`}
              onClick={() => setShowTokenForm((v) => !v)}
              className="btn-secondary inline-flex items-center justify-center gap-1 text-xs py-1.5 px-2.5"
            >
              <KeyRound size={12} />
              Token / API Key
            </button>
          </div>

          {showTokenForm && (
            <form
              onSubmit={(e) => void handleTokenSubmit(e)}
              data-testid={`login-${activeTab}-token-form`}
              className="space-y-2 rounded-lg border border-line bg-bg-card p-2.5"
            >
              <input
                type="text"
                value={accountName}
                onChange={(e) => setAccountName(e.target.value)}
                placeholder={`${label}账号名称（可选）`}
                aria-label={`${label}账号名称`}
                className="w-full rounded border border-line bg-bg px-2.5 py-1.5 text-xs text-ink"
              />
              <input
                type="password"
                required
                value={accessToken}
                onChange={(e) => setAccessToken(e.target.value)}
                placeholder={isDoubao ? "火山方舟 / 豆包中国版 API Key 或 Token" : "WorkBuddy 中国版 Access Token / API Key"}
                aria-label={`${label} Access Token`}
                data-testid={`login-${activeTab}-token-input`}
                className="w-full rounded border border-line bg-bg px-2.5 py-1.5 text-xs text-ink"
              />
              <input
                type="url"
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                placeholder={defaultUrl}
                aria-label={`${label} 接口地址`}
                className="w-full rounded border border-line bg-bg px-2.5 py-1.5 text-[11px] font-mono text-ink-dim"
              />
              <div className="flex justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowTokenForm(false)}
                  className="btn-secondary text-[11px] px-2.5 py-1"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={loading || !accessToken.trim()}
                  data-testid={`login-${activeTab}-token-submit`}
                  className="btn-primary text-[11px] px-3 py-1"
                >
                  登录并导入模型
                </button>
              </div>
            </form>
          )}
        </div>
      ) : (
        <div className="space-y-2.5" data-testid={`login-${activeTab}-connected`}>
          <div className="flex items-center justify-between gap-2 rounded-lg border border-ok/30 bg-ok/5 px-2.5 py-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-medium text-ink truncate">
                <CheckCircle2 size={13} className="text-ok shrink-0" />
                <span className="truncate">{session.accountName || label}</span>
                <span className="rounded bg-ok/15 px-1.5 py-0.5 text-[9px] text-ok shrink-0">中国版</span>
              </div>
              <div className="text-[10px] text-ink-mute mt-0.5">
                已导入 {models.filter((m) => m.enabled).length}/{models.length} 个模型 · 上次同步 {formatSyncTime(lastSyncedAt)}
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                disabled={loading}
                aria-label={`刷新${label}模型列表`}
                data-testid={`login-${activeTab}-refresh-btn`}
                onClick={() => void handleRefresh()}
                className="btn-secondary p-1.5"
                title="立即刷新模型列表"
              >
                <RefreshCw size={12} className={loading ? "animate-spin" : ""} />
              </button>
              <button
                type="button"
                disabled={loading}
                aria-label={`退出${label}`}
                onClick={() => void handleLogout()}
                className="btn-secondary p-1.5 text-ink-mute hover:text-err"
                title="退出登录"
              >
                <LogOut size={12} />
              </button>
            </div>
          </div>

          {/* 自动刷新开关 */}
          <label className="flex items-center justify-between gap-2 text-[11px] text-ink-dim cursor-pointer">
            <span>随本地{isDoubao ? "豆包" : "WorkBuddy"}更新自动刷新模型列表</span>
            <input
              type="checkbox"
              data-testid={`login-${activeTab}-autorefresh-toggle`}
              checked={autoRefresh}
              onChange={(e) =>
                isDoubao
                  ? setDoubaoAutoRefresh(e.target.checked)
                  : setWorkbuddyAutoRefresh(e.target.checked)
              }
              className="h-3.5 w-3.5 rounded border-line accent-accent"
            />
          </label>

          {/* 批量导入自定义模型 ID（如火山方舟接入点 ep-xxx 或 WorkBuddy 新增模型） */}
          <form onSubmit={handleImportSubmit} className="flex gap-1.5">
            <input
              type="text"
              value={importInput}
              onChange={(e) => setImportInput(e.target.value)}
              placeholder={isDoubao ? "导入模型/接入点 ID（逗号分隔，如 ep-2026...）" : "导入 WorkBuddy 模型 ID（逗号分隔）"}
              aria-label={`导入${label}模型`}
              data-testid={`login-${activeTab}-import-input`}
              className="min-w-0 flex-1 rounded border border-line bg-bg-card px-2 py-1 text-[11px] text-ink"
            />
            <button
              type="submit"
              disabled={!importInput.trim()}
              data-testid={`login-${activeTab}-import-btn`}
              className="btn-secondary inline-flex items-center gap-1 px-2 py-1 text-[11px] shrink-0"
            >
              <Download size={11} />
              导入
            </button>
          </form>

          {/* 已导入模型预览与启停 */}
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
      )}

      {importNotice && (
        <p role="status" className="text-[11px] text-ok">
          {importNotice}
        </p>
      )}
      {error && (
        <p role="alert" className="text-[11px] text-err">
          {error}
        </p>
      )}
    </div>
  );
}
