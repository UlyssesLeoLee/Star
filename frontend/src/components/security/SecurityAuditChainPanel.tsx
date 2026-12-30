// SPDX-License-Identifier: MIT OR Apache-2.0
"use client";

import { useCallback, useEffect, useState } from "react";
import { Download, RefreshCw, ShieldAlert, ShieldCheck } from "lucide-react";
import { clsx } from "clsx";
import { getSession } from "@/lib/auth";

interface SecurityAuditEventView {
  seq: number;
  eventId: string;
  tenantId: string;
  actorId: string;
  category: string;
  action: string;
  outcome: "allow" | "deny" | "error";
  resourceType: string;
  resourceId: string;
  occurredAt: string;
  prevHash: string;
  hash: string;
}

interface SecurityAuditApiPayload {
  tenantId: string;
  scope: "tenant" | "self";
  storageMode?: "postgres" | "memory";
  events: SecurityAuditEventView[];
  chainVerification: {
    valid: boolean;
    checkedCount: number;
    headHash: string;
    brokenAtSeq?: number;
    reason?: string;
  };
}

/**
 * Progressive-disclosure Level 3 Auditor Panel:
 * Displays tenant-isolated SHA-256 tamper-evident security audit chain,
 * cryptographic integrity verification status, and verifiable JSON export.
 */
export function SecurityAuditChainPanel() {
  const [data, setData] = useState<SecurityAuditApiPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const session = getSession();
      const headers: Record<string, string> = { Accept: "application/json" };
      if (session?.token) headers.Authorization = `Bearer ${session.token}`;
      const res = await fetch("/api/security/audit?limit=40", {
        method: "GET",
        credentials: "include",
        headers,
      });
      if (!res.ok) {
        setError(`无法加载安全审计链 (HTTP ${res.status})`);
        setData(null);
        return;
      }
      const json = (await res.json().catch(() => null)) as Partial<SecurityAuditApiPayload> | null;
      if (
        !json ||
        !Array.isArray(json.events) ||
        !json.chainVerification ||
        typeof json.chainVerification.valid !== "boolean"
      ) {
        setError("安全审计链返回结构不完整");
        setData(null);
        return;
      }
      setData(json as SecurityAuditApiPayload);
    } catch (err) {
      setError(err instanceof Error ? err.message : "加载安全审计链失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleExport = () => {
    if (!data) return;
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `star-security-audit-${data.tenantId}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const valid = data?.chainVerification?.valid ?? true;

  return (
    <section
      data-testid="security-audit-chain-panel"
      className="rounded-xl border border-line bg-bg-card p-4 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {valid ? (
            <ShieldCheck size={16} className="text-ok" />
          ) : (
            <ShieldAlert size={16} className="text-err" />
          )}
          <div>
            <h2 className="text-sm font-bold text-ink">
              安全审计与 SHA-256 哈希链验真
            </h2>
            <p className="text-[11px] text-ink-mute">
              {data
                ? `租户 ${data.tenantId} · 视图范围: ${data.scope} · 存储模式: ${data.storageMode ?? "memory"} · 已验链 ${data.chainVerification.checkedCount} 条 · 链头 ${data.chainVerification.headHash.slice(0, 12)}…`
                : "租户隔离、密钥自动脱敏的防篡改安全审计链"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {data && (
            <span
              data-testid="security-audit-chain-status"
              className={clsx(
                "rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold",
                valid
                  ? "border-ok/40 bg-ok/10 text-ok"
                  : "border-err/40 bg-err/10 text-err",
              )}
            >
              {valid
                ? "SHA-256 链完整"
                : `检测到篡改 @seq ${data.chainVerification.brokenAtSeq ?? "?"}`}
            </span>
          )}
          <button
            type="button"
            disabled={!data}
            onClick={handleExport}
            className="cursor-pointer inline-flex items-center gap-1 rounded-lg border border-line bg-bg-soft px-2.5 py-1 text-xs text-ink-dim hover:border-accent hover:text-ink disabled:opacity-40"
          >
            <Download size={12} /> 导出证据包
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => void load()}
            className="cursor-pointer inline-flex items-center gap-1 rounded-lg border border-line bg-bg-soft px-2.5 py-1 text-xs text-ink-dim hover:border-accent hover:text-ink disabled:opacity-50"
          >
            <RefreshCw size={12} className={loading ? "animate-spin" : ""} />
            {loading ? "验链中…" : "重新验链"}
          </button>
        </div>
      </div>

      {error && (
        <p className="rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-xs text-warn">
          {error}
        </p>
      )}

      {data && data.events.length === 0 ? (
        <p className="text-xs text-ink-mute">当前租户暂无安全审计记录。</p>
      ) : data ? (
        <ul className="max-h-60 overflow-y-auto divide-y divide-line/60 font-mono text-[11px]">
          {data.events.map((ev) => (
            <li key={ev.eventId} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
              <div className="min-w-0 flex items-center gap-2">
                <span className="text-ink-mute">#{ev.seq}</span>
                <span
                  className={clsx(
                    "rounded px-1.5 py-0.5 text-[9px] uppercase font-semibold",
                    ev.outcome === "deny" || ev.outcome === "error"
                      ? "bg-err/15 text-err"
                      : "bg-ok/15 text-ok",
                  )}
                >
                  {ev.outcome}
                </span>
                <span className="font-semibold text-ink">{ev.action}</span>
                <span className="text-ink-dim truncate">
                  [{ev.category}] {ev.resourceType}/{ev.resourceId}
                </span>
              </div>
              <span className="text-[10px] text-ink-mute shrink-0">
                {ev.actorId} · {ev.hash.slice(0, 10)}…
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
