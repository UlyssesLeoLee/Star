// SPDX-License-Identifier: MIT OR Apache-2.0
"use client";

import { useEffect, useState, type FormEvent } from "react";
import { CheckCircle2, KeyRound, Laptop, Loader2, RefreshCw, X } from "lucide-react";
import { useProviderStore } from "@/lib/providers/providerStore";
import {
  getSavedWorkbuddyDesktopEndpoint,
  getSavedWorkbuddyDesktopToken,
  saveWorkbuddyDesktopEndpoint,
  saveWorkbuddyDesktopToken,
  WORKBUDDY_FALLBACK_MODELS,
  type WorkbuddyDesktopProbeResult,
} from "@/lib/providers/workbuddyDesktopBridge";
import { WORKBUDDY_DEFAULT_BASE_URL } from "@/app/api/providers/_shared/accountSession";

export interface WorkbuddyBindModalProps {
  open: boolean;
  onClose: () => void;
  onBound?: (preferredModelId?: string) => void;
}

export function WorkbuddyBindModal({ open, onClose, onBound }: WorkbuddyBindModalProps) {
  const workbuddySession = useProviderStore((s) => s.workbuddySession);
  const workbuddyModels = useProviderStore((s) => s.workbuddyModels);
  const workbuddyDesktopStatus = useProviderStore((s) => s.workbuddyDesktopStatus);
  const workbuddyLoading = useProviderStore((s) => s.workbuddyLoading);
  const workbuddyError = useProviderStore((s) => s.workbuddyError);
  const loginWorkbuddyOAuth = useProviderStore((s) => s.loginWorkbuddyOAuth);
  const loginWorkbuddyToken = useProviderStore((s) => s.loginWorkbuddyToken);
  const detectAndSyncWorkbuddyDesktop = useProviderStore(
    (s) => s.detectAndSyncWorkbuddyDesktop,
  );
  const importWorkbuddyModels = useProviderStore((s) => s.importWorkbuddyModels);

  const [endpointInput, setEndpointInput] = useState(
    () => getSavedWorkbuddyDesktopEndpoint() ?? "http://127.0.0.1:39099/v1",
  );
  const [tokenInput, setTokenInput] = useState(() => getSavedWorkbuddyDesktopToken() ?? "");
  const [probing, setProbing] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const formatProbeMessage = (res: WorkbuddyDesktopProbeResult): string | null => {
    if (res.detected && !res.authRequired) {
      return `已自动连接桌面端 ${res.endpoint}，同步 ${res.models.length} 个模型`;
    }
    if (res.detected && res.authRequired) {
      return `检测到桌面端 ${res.endpoint}（401 需完成登录或填写 Token 绑定）`;
    }
    return res.error ?? null;
  };

  const runProbe = async () => {
    setProbing(true);
    setStatusMessage(null);
    const res = await detectAndSyncWorkbuddyDesktop({
      customEndpoint: endpointInput || undefined,
      apiKey: tokenInput || undefined,
    });
    setProbing(false);
    if (res.endpoint) setEndpointInput(res.endpoint);
    const msg = formatProbeMessage(res);
    if (msg) setStatusMessage(msg);
  };

  useEffect(() => {
    if (!open) return;
    void runProbe();
    // Run once when modal opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  const handleReprobe = () => {
    void runProbe();
  };

  const handleBindSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanEndpoint = endpointInput.trim() || WORKBUDDY_DEFAULT_BASE_URL;
    const cleanToken = tokenInput.trim();
    saveWorkbuddyDesktopEndpoint(cleanEndpoint);
    saveWorkbuddyDesktopToken(cleanToken || null);

    setProbing(true);
    setStatusMessage(null);
    try {
      let tokenOk = true;
      const isLocalLoopback =
        cleanEndpoint.startsWith("http://127.0.0.1") ||
        cleanEndpoint.startsWith("http://localhost");
      if (cleanToken) {
        tokenOk = await loginWorkbuddyToken({
          accountName: "WorkBuddy Desktop",
          workspaceName: "本机 WorkBuddy",
          accessToken: cleanToken,
          // Server-side WorkBuddy route only accepts HTTPS; use canonical cloud URL when desktop endpoint is loopback
          baseUrl: isLocalLoopback ? WORKBUDDY_DEFAULT_BASE_URL : cleanEndpoint,
        });
      }
      const probe = await detectAndSyncWorkbuddyDesktop({
        customEndpoint: cleanEndpoint,
        apiKey: cleanToken || undefined,
      });
      if (!tokenOk || (!probe.detected && !cleanToken)) {
        setStatusMessage(
          probe.error ?? "绑定失败：未能通过 Token 登录且未探测到本机 WorkBuddy 桌面端",
        );
        return;
      }
      importWorkbuddyModels([...WORKBUDDY_FALLBACK_MODELS, ...probe.models]);
      const preferred =
        probe.models.find((m) => m.id.toLowerCase().includes("hy") || m.id.includes("4.1"))?.id ??
        "hy-4.1-flash";
      setStatusMessage(`绑定成功，已同步 hy-4.1-flash 等 ${Math.max(1, probe.models.length)} 个模型`);
      onBound?.(preferred);
      onClose();
    } finally {
      setProbing(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="WorkBuddy 登录与桌面端绑定"
      data-testid="workbuddy-bind-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-md rounded-xl border border-line bg-surface p-5 shadow-2xl space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-emerald-500/40 bg-emerald-500/15 text-emerald-300">
              <Laptop className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-ink">
                WorkBuddy 登录与桌面端绑定
              </h2>
              <p className="text-[11px] text-ink-mute">
                自动识别本机已启动的 WorkBuddy，对接 hy4.1 flash 等全部模型
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭绑定弹窗"
            className="rounded p-1 text-ink-mute hover:bg-bg hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Desktop detection banner */}
        <div className="rounded-lg border border-line bg-bg/80 p-3 text-xs space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 font-medium text-ink">
              {probing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" />
              ) : workbuddyDesktopStatus.detected ? (
                <CheckCircle2 className="h-3.5 w-3.5 text-ok" />
              ) : (
                <Laptop className="h-3.5 w-3.5 text-ink-mute" />
              )}
              {probing
                ? "正在探测本机 WorkBuddy 桌面端…"
                : workbuddyDesktopStatus.detected
                  ? workbuddyDesktopStatus.authRequired
                    ? "已检测到 WorkBuddy 桌面端（待认证绑定）"
                    : `已连接桌面端（${workbuddyModels.length} 个模型可用）`
                  : "未自动检测到开放端口（可手动指定本地地址）"}
            </span>
            <button
              type="button"
              onClick={() => void handleReprobe()}
              disabled={probing}
              className="inline-flex items-center gap-1 text-[11px] text-accent hover:underline"
            >
              <RefreshCw className={`h-3 w-3 ${probing ? "animate-spin" : ""}`} />
              重新探测
            </button>
          </div>
          {statusMessage && <p className="text-[11px] text-ink-dim">{statusMessage}</p>}
          {workbuddyError && <p className="text-[11px] text-err">{workbuddyError}</p>}
        </div>

        {/* OAuth Login */}
        <div className="space-y-2">
          <button
            type="button"
            data-testid="workbuddy-modal-oauth-btn"
            disabled={workbuddyLoading}
            onClick={() => void loginWorkbuddyOAuth()}
            className="flex h-9 w-full items-center justify-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 text-xs font-medium text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-60"
          >
            {workbuddySession.connected
              ? `已登录 WorkBuddy：${workbuddySession.accountName || "已连接"}（点击重新授权）`
              : "登录 WorkBuddy 账号（保留当前 STAR 谷歌会话）"}
          </button>
        </div>

        {/* Desktop Endpoint + Token Form */}
        <form onSubmit={(e) => void handleBindSubmit(e)} className="space-y-3 border-t border-line pt-3">
          <div>
            <label className="mb-1 block text-[11px] font-medium text-ink-dim">
              WorkBuddy 本地 / API 地址
            </label>
            <input
              type="text"
              value={endpointInput}
              onChange={(e) => setEndpointInput(e.target.value)}
              placeholder="http://127.0.0.1:39099/v1"
              className="w-full rounded-lg border border-line bg-bg px-2.5 py-1.5 font-mono text-xs text-ink focus:border-accent focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 flex items-center gap-1 text-[11px] font-medium text-ink-dim">
              <KeyRound className="h-3 w-3 text-accent" />
              WorkBuddy 访问 Token / API Key
            </label>
            <input
              type="password"
              data-testid="workbuddy-modal-token-input"
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              placeholder="粘贴 WorkBuddy Token / Key（仅保存在当前内存会话或加密 Cookie）"
              className="w-full rounded-lg border border-line bg-bg px-2.5 py-1.5 text-xs text-ink focus:border-accent focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-line px-3 py-1.5 text-xs text-ink-dim hover:bg-bg"
            >
              取消
            </button>
            <button
              type="submit"
              data-testid="workbuddy-modal-submit-btn"
              disabled={probing || workbuddyLoading}
              className="rounded-lg bg-accent px-3.5 py-1.5 text-xs font-medium text-white hover:opacity-90 disabled:opacity-60"
            >
              绑定并同步 hy4.1 flash 等模型
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
