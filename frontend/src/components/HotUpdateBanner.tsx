"use client";

import { useCallback, useEffect, useState } from "react";
import { DownloadCloud, Loader2, RefreshCw, ShieldCheck } from "lucide-react";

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
      state?: { kind?: string; version?: string; active_tasks?: number };
    } | null;
  } | null;
  const huState = json?.hotUpdate?.state;
  if (!huState?.kind || huState.kind === "idle") return null;

  return {
    kind: huState.kind as HotUpdateBannerState["kind"],
    version: huState.version,
    activeTasks: huState.active_tasks ?? json?.activeTasks ?? 0,
  };
}

async function defaultApplyTrigger(): Promise<{ ok: boolean; message?: string }> {
  const res = await fetch("/api/local-backend-admin", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "hot-update-apply", force: false }),
  });
  const json = (await res.json().catch(() => null)) as { ok?: boolean; message?: string } | null;
  return { ok: Boolean(res.ok && json?.ok), message: json?.message };
}

export function HotUpdateBanner({
  statusFetcher = defaultStatusFetcher,
  applyTrigger = defaultApplyTrigger,
  pollIntervalMs = 15_000,
}: HotUpdateBannerProps) {
  const [status, setStatus] = useState<HotUpdateBannerState | null>(null);
  const [applying, setApplying] = useState(false);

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
    try {
      const res = await applyTrigger();
      if (res.ok) {
        setStatus(null);
      } else {
        await refresh();
      }
    } finally {
      setApplying(false);
    }
  };

  return (
    <div
      data-testid="hot-update-banner"
      role="status"
      className="flex items-center justify-between gap-3 border-b border-accent/30 bg-accent/10 px-4 py-1.5 text-xs text-ink"
    >
      <div className="flex items-center gap-2 min-w-0">
        {status.kind === "staged_waiting_idle" ? (
          <ShieldCheck size={14} className="shrink-0 text-warn" />
        ) : (
          <DownloadCloud size={14} className="shrink-0 text-accent" />
        )}
        <span className="truncate font-medium">
          {status.kind === "staged_waiting_idle"
            ? `新版本 ${status.version ?? ""} 已暂存 — 当前有 ${status.activeTasks ?? 0} 个 Runtime 任务运行中，将在任务完成后自动热更新`
            : `新版本 ${status.version ?? ""} 已就绪（无运行中任务），可立即无感热更新`}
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
