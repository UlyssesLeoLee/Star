/*
@cypher schema=1 source_sha256=6db8ab17e6e5c5f901e5500b74b73cf7438512efb2c8bfa52c626862c2894cc8
MERGE (self:File {path:"frontend/src/app/ops/page.tsx"})
MERGE (page:Symbol {id:"frontend/src/app/ops/page.tsx::OpsPage",kind:"component"})
MERGE (self)-[:DEFINES]->(page)
@endcypher
*/
"use client";

/**
 * /ops — Fail-closed Super-Admin Operations Console (`lidian727@gmail.com` / `platform_operator`).
 */

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, RefreshCw, ShieldAlert, ShieldCheck } from "lucide-react";
import { clsx } from "clsx";
import {
  getSession,
  isSuperAdminSession,
  subscribeToAuthSessionChanges,
} from "@/lib/auth";
import type { SuperAdminSnapshot } from "@/app/api/ops/super-admin/_store";
import {
  CoreEdgeClientError,
  fetchOpsOverview,
  type OpsOverviewResponse,
} from "@/lib/agent/coreEdgeClients";
import {
  OPS_TABS,
  SuperAdminGovernance,
  type OpsTab,
} from "./components/SuperAdminGovernance";
import { SecurityAuditChainPanel } from "@/components/security/SecurityAuditChainPanel";

type GatePhase = "unauthenticated" | "forbidden" | "loading" | "ready" | "error";

interface OpsFeedback {
  tone: "ok" | "err";
  text: string;
}

export default function OpsPage() {
  const [activeTab, setActiveTab] = useState<OpsTab>("运营数据");
  const [envName, setEnvName] = useState<"dev" | "staging" | "prod">("staging");
  const [phase, setPhase] = useState<GatePhase>("loading");
  const [actorLabel, setActorLabel] = useState<string>("");
  const [snapshot, setSnapshot] = useState<SuperAdminSnapshot | null>(null);
  const [gateError, setGateError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<OpsFeedback | null>(null);
  const [mutating, setMutating] = useState(false);
  const [edgeState, setEdgeState] = useState<{
    status: "loading" | "ready" | "error";
    overview?: OpsOverviewResponse;
    errorText?: string;
  }>({ status: "loading" });

  const loadConsole = useCallback(async (signal?: AbortSignal) => {
    const session = getSession();
    if (!session?.token) {
      setPhase("unauthenticated");
      setSnapshot(null);
      setActorLabel("");
      return;
    }

    const identity = session.payload.email?.trim() || session.payload.user_id || session.payload.sub;
    setActorLabel(identity);

    if (!isSuperAdminSession(session)) {
      setPhase("forbidden");
      setSnapshot(null);
      return;
    }

    setPhase("loading");
    setGateError(null);

    try {
      const res = await fetch("/api/ops/super-admin", {
        method: "GET",
        credentials: "include",
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${session.token}`,
        },
        signal,
      });

      const data = (await res.json().catch(() => null)) as
        | (SuperAdminSnapshot & { error?: string; message?: string })
        | null;

      if (res.status === 401) {
        setPhase("unauthenticated");
        setSnapshot(null);
        return;
      }
      if (res.status === 403) {
        setPhase("forbidden");
        setGateError(data?.message ?? "Super-admin authorization required.");
        setSnapshot(null);
        return;
      }
      if (!res.ok || !data) {
        setPhase("error");
        setGateError(data?.message ?? `HTTP_${res.status}`);
        return;
      }

      setSnapshot(data);
      setPhase("ready");
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      setPhase("error");
      setGateError(err instanceof Error ? err.message : "网络请求失败");
      return;
    }

    setEdgeState({ status: "loading" });
    void fetchOpsOverview({ signal })
      .then((overview) => {
        setEdgeState({ status: "ready", overview });
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        const detail =
          err instanceof CoreEdgeClientError ? `${err.code} (${err.status})` : "不可用";
        setEdgeState({ status: "error", errorText: detail });
      });
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadConsole(controller.signal);
    const unsubscribe = subscribeToAuthSessionChanges(() => {
      void loadConsole();
    });
    return () => {
      controller.abort();
      unsubscribe();
    };
  }, [loadConsole]);

  const handleMutate = useCallback(
    async (payload: Record<string, unknown>, successText: string): Promise<boolean> => {
      const session = getSession();
      if (!session?.token) {
        setPhase("unauthenticated");
        return false;
      }
      setMutating(true);
      setFeedback(null);
      try {
        const res = await fetch("/api/ops/super-admin", {
          method: "POST",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
            Authorization: `Bearer ${session.token}`,
          },
          body: JSON.stringify(payload),
        });
        const data = (await res.json().catch(() => null)) as
          | (SuperAdminSnapshot & { error?: string; message?: string })
          | null;

        if (!res.ok || !data) {
          setFeedback({
            tone: "err",
            text: data?.error
              ? `${data.error}: ${data.message ?? "操作被拒绝"}`
              : `HTTP_${res.status}`,
          });
          return false;
        }

        setSnapshot(data);
        setFeedback({ tone: "ok", text: successText });
        return true;
      } catch (err: unknown) {
        setFeedback({
          tone: "err",
          text: err instanceof Error ? err.message : "请求失败",
        });
        return false;
      } finally {
        setMutating(false);
      }
    },
    [],
  );

  if (phase === "unauthenticated") {
    return (
      <div className="min-h-full bg-bg flex items-center justify-center p-4">
        <div
          data-testid="ops-unauthenticated"
          className="max-w-md w-full rounded-2xl border border-line bg-bg-card p-6 text-center space-y-3 shadow-soft"
        >
          <ShieldAlert size={32} className="text-warn mx-auto" />
          <h1 className="text-base font-bold text-ink">请先登录超级管理员账号</h1>
          <p className="text-xs text-ink-dim leading-relaxed">
            /ops 运营控制台采用 fail-closed 鉴权，仅对已核验的超级管理员{" "}
            <span className="font-mono text-ink">lidian727@gmail.com</span> 或{" "}
            <span className="font-mono text-ink">platform_operator</span> 开放。
          </p>
          <div className="pt-1">
            <Link
              href="/login?next=/ops"
              data-testid="ops-login-link"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-accent text-white text-xs font-semibold hover:opacity-90"
            >
              <ArrowLeft size={13} /> 前往登录 (/login?next=/ops)
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (phase === "forbidden") {
    return (
      <div className="min-h-full bg-bg flex items-center justify-center p-4">
        <div
          data-testid="ops-forbidden"
          className="max-w-lg w-full rounded-2xl border border-err/40 bg-bg-card p-6 text-center space-y-3 shadow-soft"
        >
          <ShieldAlert size={32} className="text-err mx-auto" />
          <h1 className="text-base font-bold text-ink">403 无权访问运营后台</h1>
          <div className="text-xs font-mono text-ink-mute">{actorLabel}</div>
          <p className="text-xs text-ink-dim leading-relaxed">
            当前账号不具备超级管理员权限。仅已核验的超级管理员{" "}
            <span className="font-mono text-ink">lidian727@gmail.com</span> 或平台授予的{" "}
            <span className="font-mono text-ink">platform_operator</span> 可访问此控制台；普通成员、
            <span className="font-mono">tenant_admin</span> 或未验证邮箱的第三方登录均被拒绝。
          </p>
          {gateError && <p className="text-[11px] font-mono text-err">{gateError}</p>}
          <div className="flex items-center justify-center gap-2 pt-1 flex-wrap">
            <Link
              href="/inbox"
              className="px-3 py-1.5 rounded-lg border border-line text-xs text-ink hover:bg-bg-soft"
            >
              返回工作区
            </Link>
            <Link
              href="/login?next=/ops"
              className="px-3 py-1.5 rounded-lg bg-accent text-white text-xs font-semibold hover:opacity-90"
            >
              切换超管账号
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (phase === "loading" || !snapshot) {
    return (
      <div className="min-h-full bg-bg flex items-center justify-center p-4">
        <div
          data-testid={phase === "error" ? "ops-error-state" : "ops-loading-state"}
          className="max-w-md w-full rounded-2xl border border-line bg-bg-card p-6 text-center space-y-3"
        >
          <div className="text-sm font-semibold text-ink">
            {phase === "error" ? "无法加载超级管理员控制台" : "正在核验超级管理员会话…"}
          </div>
          {gateError && <div className="text-xs font-mono text-err">{gateError}</div>}
          {phase === "error" && (
            <button
              type="button"
              onClick={() => void loadConsole()}
              className="px-3 py-1.5 rounded-lg bg-accent text-white text-xs font-semibold"
            >
              重试
            </button>
          )}
        </div>
      </div>
    );
  }

  const operatorEmail = snapshot.operator.email ?? actorLabel;

  return (
    <div data-testid="ops-page" className="flex flex-col h-full bg-bg overflow-x-hidden pr-14 md:pr-0">
      <header className="bg-bg-card border-b border-line px-4 py-3 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="size-8 rounded-lg bg-accent/15 grid place-items-center text-accent shrink-0">
            <ShieldCheck size={16} />
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-sm font-bold text-ink">Star 运营控制台</h1>
            <span
              data-testid="ops-superadmin-badge"
              className="rounded bg-err px-2 py-0.5 text-[10px] font-mono font-semibold text-white"
            >
              {operatorEmail} · SUPER ADMIN
            </span>
            <Link
              href="/local-backend-admin"
              className="rounded border border-line bg-bg-soft px-2 py-0.5 text-[10px] text-ink-dim hover:border-accent hover:text-ink"
            >
              本地后端管理 →
            </Link>
          </div>
        </div>

        <nav aria-label="运维页签" className="flex flex-wrap items-center gap-1.5 max-w-full">
          {OPS_TABS.map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              data-testid={`ops-tab-${tab}`}
              className={clsx(
                "px-3 py-1.5 text-sm rounded-t-lg border-b-2 transition-colors whitespace-nowrap",
                activeTab === tab
                  ? "border-accent text-accent font-semibold"
                  : "border-transparent text-ink-dim hover:text-ink",
              )}
            >
              {tab}
            </button>
          ))}
        </nav>

        <div className="flex-1" />

        <div className="flex items-center gap-2 flex-wrap">
          <Link
            href="/qa"
            data-testid="ops-link-qa"
            className="rounded-lg border border-line bg-bg-soft px-2.5 py-1 text-xs text-ink hover:border-accent"
          >
            回归测试项目 (/qa)
          </Link>
          <Link
            href="/admin"
            data-testid="ops-link-admin"
            className="rounded-lg border border-line bg-bg-soft px-2.5 py-1 text-xs text-ink hover:border-accent"
          >
            认证诊断 (/admin)
          </Link>

          <label className="flex items-center gap-1.5 text-xs text-ink-dim">
            <span>环境</span>
            <select
              value={envName}
              onChange={(e) => setEnvName(e.target.value as "dev" | "staging" | "prod")}
              data-testid="ops-env"
              aria-label="目标环境"
              className="rounded-lg border border-line bg-bg-soft px-2 py-1 font-mono text-xs text-ink"
            >
              <option value="dev">dev</option>
              <option value="staging">staging</option>
              <option value="prod">prod</option>
            </select>
          </label>

          <button
            type="button"
            onClick={() => void loadConsole()}
            data-testid="ops-refresh-btn"
            aria-label="刷新控制台"
            className="inline-flex items-center gap-1 rounded-lg border border-line bg-bg-soft px-2.5 py-1 text-xs text-ink hover:bg-bg"
          >
            <RefreshCw size={12} /> 刷新
          </button>

          <div
            data-testid="ops-edge-status"
            className={clsx(
              "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px]",
              edgeState.status === "ready"
                ? "border-ok/30 bg-ok/10 text-ok"
                : edgeState.status === "error"
                  ? "border-warn/30 bg-warn/10 text-warn"
                  : "border-line bg-bg-soft text-ink-dim",
            )}
          >
            <span>
              {edgeState.status === "loading"
                ? "云端边缘: 同步中…"
                : edgeState.status === "error"
                  ? `云端边缘: ${edgeState.errorText ?? "不可用"}`
                  : `云端边缘: ${edgeState.overview?.health.status === "healthy" ? "健康" : "降级"} (${edgeState.overview?.health.services.length ?? 0} 服务)`}
            </span>
            <span className="font-mono text-[10px] opacity-85">
              · {snapshot.operator.verificationSource}
            </span>
          </div>
        </div>
      </header>

      <main className="flex-1 overflow-y-auto p-4 space-y-4">
        {feedback && (
          <div
            role="status"
            data-testid="ops-feedback-banner"
            className={clsx(
              "rounded-xl border px-4 py-2.5 text-xs font-medium",
              feedback.tone === "ok"
                ? "border-ok/40 bg-ok/10 text-ok"
                : "border-err/40 bg-err/10 text-err",
            )}
          >
            {feedback.text}
          </div>
        )}

        <SuperAdminGovernance
          activeTab={activeTab}
          envName={envName}
          snapshot={snapshot}
          edgeOverview={edgeState.overview}
          mutating={mutating}
          onMutate={handleMutate}
        />

        {activeTab === "审计" && <SecurityAuditChainPanel />}
      </main>
    </div>
  );
}
