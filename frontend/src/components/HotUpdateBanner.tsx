"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertCircle, DownloadCloud, Loader2, RefreshCw, ShieldCheck } from "lucide-react";

export interface HotUpdateBannerState {
  kind: "idle" | "staged_waiting_idle" | "ready_to_apply" | "applying" | "rolled_back" | "failed";
  version?: string;
  activeTasks?: number;
  message?: string;
}

export interface HotUpdateBannerProps {
  /** Optional status fetcher for unit tests or custom desktop IPC bridges. */
  statusFetcher?: () => Promise<HotUpdateBannerState | null>;
  /** Optional apply trigger for unit tests or custom desktop IPC bridges. */
  applyTrigger?: () => Promise<{ ok: boolean; message?: string }>;
  /** Poll interval in ms (defaults to 15s; 0 disables polling). */
  pollIntervalMs?: number;
}

async function defaultStatusFetcher(): Promise<HotUpdateBannerState | null> {
  if (typeof window === "undefined") return null;
  const host = window.location.hostname;
  if (host !== "localhost" && host !== "127.0.0.1") return null;

  const res = await fetch("/api/local-backend-admin", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "hot-update-check" }),
  }).catch(() => null);
  if (!res || !res.ok) return null;

  const json = (await res.json().catch(() => null)) as {
    activeTasks?: number;
    hotUpdate?: {
      state?: { kind?: string; version?: string; active_tasks?: number; message?: string };
    } | null;
  } | null;
  const huState = json?.hotUpdate?.state;
  if (!huState?.kind || huState.kind === "idle") return null;

  return {
    kind: huState.kind as HotUpdateBannerState["kind"],
    version: huState.version,
    activeTasks: huState.active_tasks ?? json?.activeTasks ?? 0,
    message: huState.message,
  };
}

async function defaultApplyTrigger(): Promise<{ ok: boolean; message?: string }> {
  try {
    const res = await fetch("/api/local-backend-admin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "hot-update-apply", force: false }),
    });
    const json = (await res.json().catch(() => null)) as { ok?: boolean; message?: string } | null;
    return { ok: Boolean(res.ok && json?.ok), message: json?.message };
  } catch {
    return { ok: false, message: "热更新请求发送失败，请稍后重试" };
  }
}

function formatHotUpdateNotice(status: HotUpdateBannerState): string {
  const versionSuffix = status.version ? ` ${status.version}` : "";
  const detailSuffix = status.message ? `：${status.message}` : "";
  switch (status.kind) {
    case "staged_waiting_idle":
      return `新版本${versionSuffix} 已暂存 — 当前有 ${status.activeTasks ?? 0} 个 Runtime 任务运行中，将在任务完成后自动热更新`;
    case "ready_to_apply":
      return `新版本${versionSuffix} 已就绪（无运行中任务），可立即无感热更新`;
    case "applying":
      return `正在热更新至版本${versionSuffix}，请稍候...`;
    case "rolled_back":
      return `版本${versionSuffix} 热更新已自动回滚${detailSuffix}`;
    case "failed":
      return `版本${versionSuffix} 热更新失败${detailSuffix}`;
    default:
      return "";
  }
}

export function HotUpdateBanner({
  statusFetcher = defaultStatusFetcher,
  applyTrigger = defaultApplyTrigger,
  pollIntervalMs = 15_000,
}: HotUpdateBannerProps) {
  const [status, setStatus] = useState<HotUpdateBannerState | null>(null);
  const [applying, setApplying] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const next = await statusFetcher();
      setStatus(next);
    } catch {
      /* ignore transient probe failures */
    }
  }, [statusFetcher]);

  useEffect(() => {
    void refresh();
    if (pollIntervalMs <= 0) return;
    const timer = window.setInterval(() => {
      void refresh();
    }, pollIntervalMs);
    return () => window.clearInterval(timer);
  }, [refresh, pollIntervalMs]);

  if (!status || status.kind === "idle") return null;

  const handleApply = async () => {
    setApplying(true);
    setApplyError(null);
    try {
      const res = await applyTrigger();
      if (res.ok) {
        setStatus(null);
      } else {
        setApplyError(res.message ?? "热更新触发失败，请稍后重试");
        await refresh();
      }
    } catch (err) {
      setApplyError(err instanceof Error ? err.message : "热更新触发失败，请稍后重试");
      await refresh();
    } finally {
      setApplying(false);
    }
  };

  const isErrorLike = status.kind === "rolled_back" || status.kind === "failed" || Boolean(applyError);
  const bannerNotice = formatHotUpdateNotice(status);

  return (
    <div
      data-testid="hot-update-banner"
      role="status"
      className={
        isErrorLike
          ? "flex items-center justify-between gap-3 border-b border-err/30 bg-err/10 px-4 py-1.5 text-xs text-ink"
          : "flex items-center justify-between gap-3 border-b border-accent/30 bg-accent/10 px-4 py-1.5 text-xs text-ink"
      }
    >
      <div className="flex items-center gap-2 min-w-0">
        {isErrorLike ? (
          <AlertCircle size={14} className="shrink-0 text-err" />
        ) : status.kind === "staged_waiting_idle" ? (
          <ShieldCheck size={14} className="shrink-0 text-warn" />
        ) : (
          <DownloadCloud size={14} className="shrink-0 text-accent" />
        )}
        <span className="truncate font-medium">
          {applyError ? `${bannerNotice}（${applyError}）` : bannerNotice}
        </span>
      </div>
      {status.kind === "ready_to_apply" && (
        <button
          type="button"
          data-testid="hot-update-apply-btn"
          disabled={applying}
          onClick={() => void handleApply()}
          className="inline-flex shrink-0 items-center gap-1 rounded-md bg-accent px-2.5 py-1 text-[11px] font-semibold text-bg hover:opacity-90 disabled:opacity-60"
        >
          {applying ? <Loader2 size={12} className="animate-spin" /> : <RefreshCw size={12} />}
          <span>{applying ? "正在热更新..." : "立即热更新"}</span>
        </button>
      )}
    </div>
  );
}
