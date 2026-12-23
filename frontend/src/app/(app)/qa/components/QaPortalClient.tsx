// SPDX-License-Identifier: MIT OR Apache-2.0
"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { clsx } from "clsx";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  FlaskConical,
  Lock,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Trash2,
  XCircle,
} from "lucide-react";
import { getSession, subscribeToAuthSessionChanges, type StarSession } from "@/lib/auth";
import { REGRESSION_PROJECT_SPEC } from "@/lib/regression/fixtureProject";
import type {
  AnomalyBaseline,
  CoverageGateResult,
  FixtureResetEvent,
  RegressionCase,
  RegressionCasePriority,
  RegressionCaseStatus,
  RegressionFixtureResource,
  RegressionLedgerSnapshot,
  RegressionLedgerSummary,
  RegressionRunLayer,
  RegressionRunRecord,
  TestLayer,
} from "@/lib/regression/types";

type QaTabId = "overview" | "cases" | "runs" | "fixtures" | "anomalies";

const QA_TABS: ReadonlyArray<{ id: QaTabId; label: string }> = [
  { id: "overview", label: "门禁总览 (overview)" },
  { id: "cases", label: "回归用例库 (cases)" },
  { id: "runs", label: "执行与报告 (runs)" },
  { id: "fixtures", label: "隔离夹具工作区 (fixtures)" },
  { id: "anomalies", label: "历史异常基线 (anomalies)" },
];

const LAYER_LABELS: Record<TestLayer, string> = {
  UT: "UT 单元测试",
  IT: "IT 集成测试",
  ST: "ST 系统测试",
  E2E: "E2E 端到端测试",
};

const CLI_COMMAND_REFERENCE: ReadonlyArray<{ layer: string; cmd: string; purpose: string }> = [
  {
    layer: "UT + IT V8",
    cmd: "npm run test:coverage",
    purpose: "运行前端 UT/IT 并校验 V8 Statements/Branches/Functions/Lines >= 95%",
  },
  {
    layer: "ST 系统测试",
    cmd: "npm run test:st",
    purpose: "执行几何不变式、安全 fail-closed 与线上契约 Playwright 系统套件",
  },
  {
    layer: "V-Model 全门禁",
    cmd: "npm run test:v-model:95",
    purpose: "串联 Typecheck → UT → IT → ST → UAT Mock 的 95% 发布门禁流水线",
  },
  {
    layer: "Rust 覆盖率",
    cmd: "cargo llvm-cov",
    purpose: "统计后端 Rust crates/star-* 工作区行覆盖率与分支覆盖率",
  },
];

const STATUS_BADGE_CLASS: Record<RegressionCaseStatus, string> = {
  passing: "border-ok/40 bg-ok/10 text-ok",
  failing: "border-err/40 bg-err/10 text-err",
  flaky: "border-warn/40 bg-warn/10 text-warn",
  quarantined: "border-line bg-bg-soft text-ink-dim",
};

function buildRequestHeaders(hasBody: boolean): Record<string, string> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (hasBody) {
    headers["Content-Type"] = "application/json";
  }
  const token = getSession()?.token;
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

type QaApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; unauthorized: true }
  | { ok: false; unauthorized: false; message: string };

async function requestQaApi<T>(
  url: string,
  init: { method: "GET" | "POST" | "PATCH" | "DELETE"; body?: unknown },
  fallbackError: string,
): Promise<QaApiResult<T>> {
  try {
    const res = await fetch(url, {
      method: init.method,
      headers: buildRequestHeaders(init.body !== undefined),
      credentials: "include",
      cache: "no-store",
      ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
    });
    if (res.status === 401) {
      return { ok: false, unauthorized: true };
    }
    const data = (await res.json().catch(() => null)) as
      | (T & { message?: string })
      | null;
    if (!res.ok || !data) {
      return {
        ok: false,
        unauthorized: false,
        message: data?.message ?? `${fallbackError} (HTTP ${res.status})`,
      };
    }
    return { ok: true, data };
  } catch {
    return {
      ok: false,
      unauthorized: false,
      message: `${fallbackError}：无法连接服务端，请检查网络后重试。`,
    };
  }
}

function syncAnomalyStates(
  anomalies: readonly AnomalyBaseline[],
  cases: readonly RegressionCase[],
  latestRun?: RegressionRunRecord,
): AnomalyBaseline[] {
  const caseById = new Map(cases.map((c) => [c.id, c]));
  return anomalies.map((item) => {
    const linked = caseById.get(item.linkedCaseId);
    const detected =
      linked?.status === "failing" ||
      latestRun?.simulatedFailureCaseId === item.linkedCaseId;
    return {
      ...item,
      status: detected ? "regression_detected" : "guarded",
    };
  });
}

export function QaPortalClient() {
  const [authChecked, setAuthChecked] = useState(false);
  const [session, setSession] = useState<StarSession | null>(null);
  const [authDenied, setAuthDenied] = useState(false);

  const [snapshot, setSnapshot] = useState<RegressionLedgerSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<QaTabId>("overview");
  const [actionBanner, setActionBanner] = useState<{
    tone: "ok" | "warn" | "err";
    text: string;
  } | null>(null);

  // Cases filters & inline create form
  const [layerFilter, setLayerFilter] = useState<"ALL" | TestLayer>("ALL");
  const [statusFilter, setStatusFilter] = useState<"ALL" | RegressionCaseStatus>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [newLayer, setNewLayer] = useState<TestLayer>("IT");
  const [newPriority, setNewPriority] = useState<RegressionCasePriority>("P1");
  const [newDomain, setNewDomain] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const [newTargetPath, setNewTargetPath] = useState("");
  const [newInvariant, setNewInvariant] = useState("");
  const [createBusy, setCreateBusy] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [mutatingCaseId, setMutatingCaseId] = useState<string | null>(null);

  // Runs controls
  const [runLayer, setRunLayer] = useState<RegressionRunLayer>("FULL");
  const [simulateCaseId, setSimulateCaseId] = useState<string>("");
  const [runBusy, setRunBusy] = useState(false);

  // Fixtures reset state
  const [resetBusy, setResetBusy] = useState(false);
  const [lastResetEvent, setLastResetEvent] = useState<FixtureResetEvent | null>(null);

  const fetchSnapshot = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    const result = await requestQaApi<RegressionLedgerSnapshot>(
      "/api/regression-project",
      { method: "GET" },
      "加载回归测试账本失败",
    );
    setLoading(false);
    if (!result.ok) {
      if (result.unauthorized) {
        setAuthDenied(true);
        setSnapshot(null);
      } else {
        setLoadError(result.message);
      }
      return;
    }
    setAuthDenied(false);
    setSnapshot(result.data);
  }, []);

  useEffect(() => {
    const syncAuth = () => {
      const current = getSession();
      setSession(current);
      setAuthChecked(true);
      if (current) {
        setAuthDenied(false);
        void fetchSnapshot();
      } else {
        setSnapshot(null);
      }
    };

    syncAuth();
    return subscribeToAuthSessionChanges(syncAuth);
  }, [fetchSnapshot]);

  const filteredCases = useMemo(() => {
    if (!snapshot) return [];
    const q = searchQuery.trim().toLowerCase();
    return snapshot.cases.filter((item) => {
      if (layerFilter !== "ALL" && item.layer !== layerFilter) return false;
      if (statusFilter !== "ALL" && item.status !== statusFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.domain.toLowerCase().includes(q) ||
        item.targetPath.toLowerCase().includes(q) ||
        item.expectedInvariant.toLowerCase().includes(q) ||
        (item.linkedAnomalyId?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [snapshot, layerFilter, statusFilter, searchQuery]);

  async function handleTriggerRun(requestedLayer: RegressionRunLayer, simId?: string) {
    setRunBusy(true);
    setActionBanner(null);
    const result = await requestQaApi<{
      run: RegressionRunRecord;
      coverageGate: CoverageGateResult;
      summary: RegressionLedgerSummary;
    }>(
      "/api/regression-project/runs",
      {
        method: "POST",
        body: {
          layer: requestedLayer,
          ...(simId ? { simulateFailureCaseId: simId } : {}),
        },
      },
      "触发回归执行失败",
    );
    setRunBusy(false);

    if (!result.ok) {
      if (result.unauthorized) setAuthDenied(true);
      else setActionBanner({ tone: "err", text: result.message });
      return;
    }

    const { run: nextRun, coverageGate: nextGate, summary: nextSummary } = result.data;
    setSnapshot((prev) =>
      prev && {
        ...prev,
        runs: [nextRun, ...prev.runs],
        coverageGate: nextGate,
        summary: nextSummary,
        anomalies: syncAnomalyStates(prev.anomalies, prev.cases, nextRun),
      },
    );
    setActionBanner({
      tone: nextRun.gatePassed ? "ok" : "err",
      text: nextRun.gatePassed
        ? `${nextRun.layer} 回归执行完成：${nextRun.passedCases}/${nextRun.totalCases} 通过，门禁 PASS (>=95%)`
        : `${nextRun.layer} 回归执行阻断：${nextRun.failedCases} 失败，门禁 BLOCKED (<95%)`,
    });
  }

  async function handleCreateCase(e: FormEvent) {
    e.preventDefault();
    setCreateError(null);
    setActionBanner(null);
    setCreateBusy(true);
    const result = await requestQaApi<{
      case: RegressionCase;
      summary: RegressionLedgerSummary;
      coverageGate: CoverageGateResult;
    }>(
      "/api/regression-project",
      {
        method: "POST",
        body: {
          layer: newLayer,
          priority: newPriority,
          domain: newDomain.trim(),
          title: newTitle.trim(),
          targetPath: newTargetPath.trim(),
          expectedInvariant: newInvariant.trim(),
        },
      },
      "新建回归用例失败",
    );
    setCreateBusy(false);

    if (!result.ok) {
      if (result.unauthorized) setAuthDenied(true);
      else setCreateError(result.message);
      return;
    }

    const { case: createdCase, summary: nextSummary, coverageGate: nextGate } = result.data;
    setSnapshot((prev) =>
      prev && {
        ...prev,
        cases: [createdCase, ...prev.cases],
        summary: nextSummary,
        coverageGate: nextGate,
      },
    );
    setNewDomain("");
    setNewTitle("");
    setNewTargetPath("");
    setNewInvariant("");
    setActionBanner({
      tone: "ok",
      text: `已新增隔离回归用例「${createdCase.title}」(${createdCase.layer})`,
    });
  }

  async function handleStatusChange(caseId: string, nextStatus: RegressionCaseStatus) {
    setMutatingCaseId(caseId);
    setActionBanner(null);
    const result = await requestQaApi<{
      case: RegressionCase;
      summary: RegressionLedgerSummary;
      coverageGate: CoverageGateResult;
    }>(
      `/api/regression-project/cases/${encodeURIComponent(caseId)}`,
      { method: "PATCH", body: { status: nextStatus } },
      "更新用例状态失败",
    );
    setMutatingCaseId(null);

    if (!result.ok) {
      if (result.unauthorized) setAuthDenied(true);
      else setActionBanner({ tone: "err", text: result.message });
      return;
    }

    const { case: updated, summary: nextSummary, coverageGate: nextGate } = result.data;
    setSnapshot((prev) => {
      if (!prev) return null;
      const nextCases = prev.cases.map((c) => (c.id === updated.id ? updated : c));
      return {
        ...prev,
        cases: nextCases,
        summary: nextSummary,
        coverageGate: nextGate,
        anomalies: syncAnomalyStates(prev.anomalies, nextCases, prev.runs[0]),
      };
    });
  }

  async function handleDeleteCase(caseId: string) {
    setMutatingCaseId(caseId);
    setActionBanner(null);
    const result = await requestQaApi<{
      deletedId: string;
      summary: RegressionLedgerSummary;
      coverageGate: CoverageGateResult;
    }>(
      `/api/regression-project/cases/${encodeURIComponent(caseId)}`,
      { method: "DELETE" },
      "删除用例失败",
    );
    setMutatingCaseId(null);

    if (!result.ok) {
      if (result.unauthorized) setAuthDenied(true);
      else setActionBanner({ tone: "err", text: result.message });
      return;
    }

    const { summary: nextSummary, coverageGate: nextGate } = result.data;
    setSnapshot((prev) =>
      prev && {
        ...prev,
        cases: prev.cases.filter((c) => c.id !== caseId),
        summary: nextSummary,
        coverageGate: nextGate,
      },
    );
    setActionBanner({ tone: "ok", text: `已移除自定义回归用例 ${caseId}` });
  }

  async function handleResetFixtures() {
    setResetBusy(true);
    setActionBanner(null);
    const result = await requestQaApi<{
      fixtures: RegressionFixtureResource[];
      resetEvent: FixtureResetEvent;
      summary: RegressionLedgerSummary;
      coverageGate: CoverageGateResult;
    }>(
      "/api/regression-project",
      { method: "POST", body: { action: "reset_fixtures" } },
      "重置隔离测试夹具失败",
    );
    setResetBusy(false);

    if (!result.ok) {
      if (result.unauthorized) setAuthDenied(true);
      else setActionBanner({ tone: "err", text: result.message });
      return;
    }

    const {
      fixtures: nextFixtures,
      resetEvent,
      summary: nextSummary,
      coverageGate: nextGate,
    } = result.data;
    setLastResetEvent(resetEvent);
    setSnapshot((prev) =>
      prev && {
        ...prev,
        fixtures: nextFixtures,
        summary: nextSummary,
        coverageGate: nextGate,
      },
    );
    setActionBanner({
      tone: "ok",
      text: `已安全重置 ${nextFixtures.length} 项隔离测试夹具 (${resetEvent.workspaceId})，生产数据零变更。`,
    });
  }

  if (!authChecked) {
    return (
      <div data-testid="qa-loading" className="w-full min-w-0 py-12 text-center text-sm text-ink-dim">
        正在核验隔离回归测试工作台会话…
      </div>
    );
  }

  if (!session || authDenied) {
    return (
      <div data-testid="qa-page" className="w-full min-w-0 max-w-3xl mx-auto space-y-4">
        <section
          data-testid="qa-isolation-banner"
          className="rounded-xl border border-accent/40 bg-bg-card p-4"
        >
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
            <span className="rounded border border-accent/40 bg-accent/10 px-2 py-0.5 font-semibold text-accent">
              {REGRESSION_PROJECT_SPEC.key} · {REGRESSION_PROJECT_SPEC.id}
            </span>
            <span className="rounded border border-ok/40 bg-ok/10 px-2 py-0.5 text-ok">
              STRICT_ISOLATED (仅操作合成测试夹具，严禁写入生产数据)
            </span>
          </div>
          <h1 className="mt-2 text-lg font-bold text-ink">{REGRESSION_PROJECT_SPEC.name}</h1>
        </section>

        <section
          data-testid="qa-unauthenticated"
          className="rounded-xl border border-warn/40 bg-bg-card p-6 text-center space-y-3"
        >
          <Lock size={28} className="mx-auto text-warn" />
          <h2 className="text-base font-bold text-ink">需要登录后访问回归测试专用项目</h2>
          <p className="text-xs text-ink-dim">
            所有回归测试账本、覆盖率门禁执行与夹具重置操作均受 fail-closed 鉴权保护，且按当前登录账号严格隔离。
          </p>
          <Link
            href="/login?next=/qa"
            data-testid="qa-login-link"
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-white hover:opacity-90"
          >
            前往登录 (/login?next=/qa)
          </Link>
        </section>
      </div>
    );
  }

  const project = snapshot?.project ?? REGRESSION_PROJECT_SPEC;
  const summary = snapshot?.summary;
  const coverageGate = snapshot?.coverageGate;

  return (
    <div data-testid="qa-page" className="w-full min-w-0 space-y-5">
      {/* Strict Isolation Banner */}
      <section
        data-testid="qa-isolation-banner"
        className="rounded-xl border border-accent/40 bg-bg-card p-4 space-y-2"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
              <span className="inline-flex items-center gap-1 rounded border border-accent/40 bg-accent/10 px-2 py-0.5 font-semibold text-accent">
                <FlaskConical size={12} />
                {project.key} · {project.id}
              </span>
              <span className="rounded border border-line bg-bg-soft px-2 py-0.5 text-ink-dim">
                Workspace: {project.workspaceId}
              </span>
              <span className="rounded border border-ok/40 bg-ok/10 px-2 py-0.5 font-semibold text-ok">
                STRICT_ISOLATED (仅操作合成测试夹具，严禁写入生产数据)
              </span>
            </div>
            <h1 className="text-xl font-bold text-ink">{project.name}</h1>
            <p className="text-xs text-ink-dim">{project.description}</p>
          </div>
          <button
            type="button"
            data-testid="qa-refresh-btn"
            onClick={() => void fetchSnapshot()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-bg-soft px-3 py-1.5 text-xs font-medium text-ink-dim hover:border-accent/60 hover:text-ink disabled:opacity-50 shrink-0"
          >
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
            刷新状态
          </button>
        </div>
      </section>

      {loadError && (
        <div
          role="alert"
          data-testid="qa-load-error"
          className="rounded-xl border border-err/40 bg-err/10 p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-err"
        >
          <span>{loadError}</span>
          <button
            type="button"
            data-testid="qa-retry-btn"
            onClick={() => void fetchSnapshot()}
            className="rounded-lg border border-err/50 bg-bg-card px-3 py-1.5 font-semibold text-err hover:bg-err/10"
          >
            重试加载
          </button>
        </div>
      )}

      {actionBanner && (
        <div
          role="status"
          data-testid="qa-action-feedback"
          className={clsx(
            "rounded-xl border px-4 py-2.5 text-xs font-medium flex items-center gap-2",
            actionBanner.tone === "ok"
              ? "border-ok/40 bg-ok/10 text-ok"
              : actionBanner.tone === "warn"
                ? "border-warn/40 bg-warn/10 text-warn"
                : "border-err/40 bg-err/10 text-err",
          )}
        >
          {actionBanner.tone === "ok" ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
          <span>{actionBanner.text}</span>
        </div>
      )}

      {/* 5 KPI Cards */}
      {summary && coverageGate && (
        <section
          data-testid="qa-kpi-strip"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3"
        >
          <div data-testid="qa-kpi-ut" className="rounded-xl border border-line bg-bg-card p-3.5 min-w-0">
            <div className="text-[11px] font-mono text-ink-mute">UT 单元测试覆盖率</div>
            <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-ink">
              {summary.utCoveragePct.toFixed(1)}%
            </div>
            <div className="mt-0.5 text-[11px] text-ink-dim">阈值 &ge; {summary.thresholdPct}%</div>
          </div>

          <div data-testid="qa-kpi-it" className="rounded-xl border border-line bg-bg-card p-3.5 min-w-0">
            <div className="text-[11px] font-mono text-ink-mute">IT 集成测试覆盖率</div>
            <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-ink">
              {summary.itCoveragePct.toFixed(1)}%
            </div>
            <div className="mt-0.5 text-[11px] text-ink-dim">阈值 &ge; {summary.thresholdPct}%</div>
          </div>

          <div data-testid="qa-kpi-ste2e" className="rounded-xl border border-line bg-bg-card p-3.5 min-w-0">
            <div className="text-[11px] font-mono text-ink-mute">ST / E2E 通过率</div>
            <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-ink">
              {summary.stE2ePassRatePct.toFixed(1)}%
            </div>
            <div className="mt-0.5 text-[11px] text-ink-dim">
              ST {summary.byLayer.ST.passing}/{summary.byLayer.ST.total} · E2E {summary.byLayer.E2E.passing}/{summary.byLayer.E2E.total}
            </div>
          </div>

          <div data-testid="qa-kpi-cases" className="rounded-xl border border-line bg-bg-card p-3.5 min-w-0">
            <div className="text-[11px] font-mono text-ink-mute">回归用例总数</div>
            <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-ink">
              {summary.passingCases}/{summary.totalCases}
            </div>
            <div className="mt-0.5 text-[11px] text-ink-dim">
              失败 {summary.failingCases} · 不稳 {summary.flakyCases} · 隔离 {summary.quarantinedCases}
            </div>
          </div>

          <div
            data-testid="qa-kpi-gate"
            className={clsx(
              "rounded-xl border p-3.5 min-w-0",
              coverageGate.passed
                ? "border-ok/40 bg-ok/10"
                : "border-err/40 bg-err/10",
            )}
          >
            <div className="text-[11px] font-mono text-ink-mute">发布门禁状态</div>
            <div
              className={clsx(
                "mt-1 text-xl font-bold font-mono",
                coverageGate.passed ? "text-ok" : "text-err",
              )}
            >
              {coverageGate.passed ? "PASS >= 95%" : "BLOCKED < 95%"}
            </div>
            <div className="mt-0.5 text-[11px] text-ink-dim truncate" title={coverageGate.reason}>
              最低维 {coverageGate.minMetricPct.toFixed(1)}% · 运行 {summary.totalRuns} 次
            </div>
          </div>
        </section>
      )}

      {/* 5 Interactive Management Tabs */}
      <div
        role="tablist"
        aria-label="回归测试管理页签"
        data-testid="qa-tabs"
        className="flex flex-wrap items-center gap-1.5 border-b border-line pb-1"
      >
        {QA_TABS.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              data-testid={`qa-tab-${tab.id}`}
              onClick={() => setActiveTab(tab.id)}
              className={clsx(
                "rounded-t-lg border-b-2 px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap",
                active
                  ? "border-accent bg-bg-card text-accent font-semibold"
                  : "border-transparent text-ink-dim hover:text-ink",
              )}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab 1: Overview */}
      {activeTab === "overview" && snapshot && (
        <section data-testid="qa-panel-overview" className="space-y-4">
          <div className="rounded-xl border border-line bg-bg-card p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-ink flex items-center gap-2">
                  <ShieldCheck size={15} className="text-accent" />
                  V-Model 四层质量门禁矩阵 (阈值 &ge; {snapshot.project.minCoverageThresholdPct}%)
                </h2>
                <p className="text-xs text-ink-dim mt-0.5">
                  仅统计隔离回归账本内的合成夹具与自动化规约，Statements / Branches / Functions / Lines 全维度达标方可放行。
                </p>
              </div>
              <button
                type="button"
                data-testid="qa-quick-full-run-btn"
                onClick={() => void handleTriggerRun("FULL")}
                disabled={runBusy}
                className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3.5 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
              >
                <Play size={13} />
                {runBusy ? "执行中…" : "一键触发全量 V-Model 回归"}
              </button>
            </div>

            <div data-testid="qa-vmodel-matrix" className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {(["UT", "IT", "ST", "E2E"] as const).map((layer) => {
                const stats = snapshot.summary.byLayer[layer];
                const barWidth = Math.min(100, Math.max(0, stats.avgCoveragePct));
                return (
                  <div
                    key={layer}
                    data-testid={`qa-layer-card-${layer}`}
                    className="rounded-lg border border-line bg-bg-soft p-3.5 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-ink">{LAYER_LABELS[layer]}</span>
                      <span
                        className={clsx(
                          "rounded border px-1.5 py-0.5 text-[10px] font-mono font-semibold",
                          stats.meetsThreshold
                            ? "border-ok/40 bg-ok/10 text-ok"
                            : "border-err/40 bg-err/10 text-err",
                        )}
                      >
                        {stats.meetsThreshold ? "PASS" : "BLOCKED"}
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-bg overflow-hidden border border-line/60">
                      <div
                        className={clsx(
                          "h-full transition-all",
                          stats.meetsThreshold ? "bg-ok" : "bg-err",
                        )}
                        style={{ width: `${barWidth}%` }}
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-ink-dim">
                      <span>覆盖率: {stats.avgCoveragePct.toFixed(1)}%</span>
                      <span>
                        通过 {stats.passing}/{stats.total} ({stats.passRatePct.toFixed(0)}%)
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-xs font-mono">
              {(["statements", "branches", "functions", "lines"] as const).map((metric) => {
                const val = snapshot.coverageGate.metrics[metric];
                const ok = val >= snapshot.coverageGate.thresholdPct;
                return (
                  <div key={metric} className="rounded-lg border border-line bg-bg px-3 py-2">
                    <div className="text-[10px] uppercase text-ink-mute">{metric}</div>
                    <div className={clsx("text-sm font-bold", ok ? "text-ok" : "text-err")}>
                      {val.toFixed(2)}%
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div
            data-testid="qa-cli-reference"
            className="rounded-xl border border-line bg-bg-card p-4 space-y-3"
          >
            <h3 className="text-sm font-bold text-ink flex items-center gap-2">
              <Terminal size={15} className="text-accent" />
              本地与 CI 标准命令参考
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {CLI_COMMAND_REFERENCE.map((item) => (
                <div key={item.cmd} className="rounded-lg border border-line bg-bg-soft p-3 space-y-1">
                  <div className="text-[11px] font-semibold text-accent">{item.layer}</div>
                  <code className="block rounded bg-bg px-2 py-1 text-xs font-mono text-ink break-all border border-line/60">
                    {item.cmd}
                  </code>
                  <p className="text-[11px] text-ink-dim">{item.purpose}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Tab 2: Cases */}
      {activeTab === "cases" && snapshot && (
        <section data-testid="qa-panel-cases" className="space-y-4">
          <form
            data-testid="qa-create-case-form"
            onSubmit={(e) => void handleCreateCase(e)}
            className="rounded-xl border border-line bg-bg-card p-4 space-y-3"
          >
            <h2 className="text-sm font-bold text-ink flex items-center gap-2">
              <Plus size={14} className="text-accent" />
              新建回归用例 (仅写入隔离账本)
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <label className="block text-xs space-y-1">
                <span className="text-ink-dim">测试层级</span>
                <select
                  data-testid="qa-create-layer"
                  value={newLayer}
                  onChange={(e) => setNewLayer(e.target.value as TestLayer)}
                  className="w-full rounded-lg border border-line bg-bg-soft px-2.5 py-1.5 text-xs text-ink"
                >
                  <option value="UT">UT</option>
                  <option value="IT">IT</option>
                  <option value="ST">ST</option>
                  <option value="E2E">E2E</option>
                </select>
              </label>

              <label className="block text-xs space-y-1">
                <span className="text-ink-dim">优先级</span>
                <select
                  data-testid="qa-create-priority"
                  value={newPriority}
                  onChange={(e) => setNewPriority(e.target.value as RegressionCasePriority)}
                  className="w-full rounded-lg border border-line bg-bg-soft px-2.5 py-1.5 text-xs text-ink"
                >
                  <option value="P0">P0</option>
                  <option value="P1">P1</option>
                  <option value="P2">P2</option>
                  <option value="P3">P3</option>
                </select>
              </label>

              <label className="block text-xs space-y-1">
                <span className="text-ink-dim">业务域</span>
                <input
                  data-testid="qa-create-domain"
                  value={newDomain}
                  onChange={(e) => setNewDomain(e.target.value)}
                  placeholder="例如：qa-isolation"
                  required
                  className="w-full rounded-lg border border-line bg-bg-soft px-2.5 py-1.5 text-xs text-ink"
                />
              </label>

              <label className="block text-xs space-y-1">
                <span className="text-ink-dim">测试路径 (相对路径)</span>
                <input
                  data-testid="qa-create-target-path"
                  value={newTargetPath}
                  onChange={(e) => setNewTargetPath(e.target.value)}
                  placeholder="frontend/src/lib/regression/__tests__/custom.test.ts"
                  required
                  className="w-full rounded-lg border border-line bg-bg-soft px-2.5 py-1.5 text-xs text-ink font-mono"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              <label className="block text-xs space-y-1">
                <span className="text-ink-dim">用例标题</span>
                <input
                  data-testid="qa-create-title"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="例如：验证回归测试工作区隔离守卫"
                  required
                  className="w-full rounded-lg border border-line bg-bg-soft px-2.5 py-1.5 text-xs text-ink"
                />
              </label>

              <label className="block text-xs space-y-1">
                <span className="text-ink-dim">预期不变式</span>
                <input
                  data-testid="qa-create-invariant"
                  value={newInvariant}
                  onChange={(e) => setNewInvariant(e.target.value)}
                  placeholder="例如：拒绝任何写入生产租户或生产工作区的请求"
                  required
                  className="w-full rounded-lg border border-line bg-bg-soft px-2.5 py-1.5 text-xs text-ink"
                />
              </label>
            </div>

            {createError && (
              <p role="alert" data-testid="qa-create-error" className="text-xs text-err">
                {createError}
              </p>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                data-testid="qa-create-submit-btn"
                disabled={createBusy}
                className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3.5 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
              >
                <Plus size={13} />
                {createBusy ? "提交中…" : "添加到回归用例库"}
              </button>
            </div>
          </form>

          {/* Filters */}
          <div className="rounded-xl border border-line bg-bg-card p-3.5 flex flex-wrap items-center gap-2.5">
            <label className="relative flex-1 min-w-[200px]">
              <Search size={13} className="absolute left-2.5 top-2.5 text-ink-mute" />
              <input
                data-testid="qa-cases-search"
                aria-label="搜索回归用例"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="搜索标题、域、路径或异常编号…"
                className="w-full rounded-lg border border-line bg-bg-soft pl-8 pr-3 py-1.5 text-xs text-ink"
              />
            </label>
            <select
              data-testid="qa-cases-layer-filter"
              aria-label="按层级过滤"
              value={layerFilter}
              onChange={(e) => setLayerFilter(e.target.value as "ALL" | TestLayer)}
              className="rounded-lg border border-line bg-bg-soft px-2.5 py-1.5 text-xs text-ink"
            >
              <option value="ALL">全部层级 (ALL)</option>
              <option value="UT">UT</option>
              <option value="IT">IT</option>
              <option value="ST">ST</option>
              <option value="E2E">E2E</option>
            </select>
            <select
              data-testid="qa-cases-status-filter"
              aria-label="按状态过滤"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as "ALL" | RegressionCaseStatus)}
              className="rounded-lg border border-line bg-bg-soft px-2.5 py-1.5 text-xs text-ink"
            >
              <option value="ALL">全部状态 (ALL)</option>
              <option value="passing">passing</option>
              <option value="failing">failing</option>
              <option value="flaky">flaky</option>
              <option value="quarantined">quarantined</option>
            </select>
          </div>

          <div data-testid="qa-cases-list" className="space-y-2.5">
            {filteredCases.length === 0 ? (
              <div
                data-testid="qa-cases-empty"
                className="rounded-xl border border-line bg-bg-card p-6 text-center text-xs text-ink-dim"
              >
                没有匹配当前筛选条件的回归用例。
              </div>
            ) : (
              filteredCases.map((item) => (
                <div
                  key={item.id}
                  data-testid={`qa-case-row-${item.id}`}
                  className="rounded-xl border border-line bg-bg-card p-3.5 flex flex-col gap-2 md:flex-row md:items-center md:justify-between"
                >
                  <div className="min-w-0 space-y-1 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono">
                      <span className="rounded border border-accent/40 bg-accent/10 px-1.5 py-0.5 font-semibold text-accent">
                        {item.layer}
                      </span>
                      <span className="rounded border border-line bg-bg-soft px-1.5 py-0.5 text-ink-dim">
                        {item.priority}
                      </span>
                      <span
                        className={clsx(
                          "rounded border px-1.5 py-0.5 font-semibold",
                          STATUS_BADGE_CLASS[item.status],
                        )}
                      >
                        {item.status}
                      </span>
                      {item.isBaseline ? (
                        <span className="rounded border border-ok/30 bg-ok/10 px-1.5 py-0.5 text-ok">
                          核心基线
                        </span>
                      ) : (
                        <span className="rounded border border-line bg-bg-soft px-1.5 py-0.5 text-ink-mute">
                          自定义
                        </span>
                      )}
                      {item.linkedAnomalyId && (
                        <span className="rounded border border-warn/40 bg-warn/10 px-1.5 py-0.5 text-warn">
                          {item.linkedAnomalyId}
                        </span>
                      )}
                      <span className="text-ink-mute">{item.lastCoveragePct.toFixed(1)}%</span>
                    </div>
                    <div className="text-sm font-semibold text-ink">{item.title}</div>
                    <div className="text-[11px] font-mono text-ink-mute break-all">
                      [{item.domain}] {item.targetPath}
                    </div>
                    <div className="text-xs text-ink-dim">{item.expectedInvariant}</div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <select
                      aria-label={`变更 ${item.title} 状态`}
                      data-testid={`qa-case-status-${item.id}`}
                      value={item.status}
                      disabled={mutatingCaseId === item.id}
                      onChange={(e) =>
                        void handleStatusChange(item.id, e.target.value as RegressionCaseStatus)
                      }
                      className="rounded-lg border border-line bg-bg-soft px-2 py-1 text-xs font-mono text-ink"
                    >
                      <option value="passing">passing</option>
                      <option value="failing">failing</option>
                      <option value="flaky">flaky</option>
                      <option value="quarantined">quarantined</option>
                    </select>

                    {!item.isBaseline && (
                      <button
                        type="button"
                        data-testid={`qa-case-delete-${item.id}`}
                        disabled={mutatingCaseId === item.id}
                        onClick={() => void handleDeleteCase(item.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-err/40 bg-err/10 px-2.5 py-1 text-xs text-err hover:bg-err/20 disabled:opacity-50"
                      >
                        <Trash2 size={12} />
                        删除
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      )}

      {/* Tab 3: Runs */}
      {activeTab === "runs" && snapshot && (
        <section data-testid="qa-panel-runs" className="space-y-4">
          <div className="rounded-xl border border-line bg-bg-card p-4 flex flex-wrap items-end gap-3">
            <label className="block text-xs space-y-1 min-w-[150px]">
              <span className="text-ink-dim">选择回归执行层级</span>
              <select
                data-testid="qa-run-layer-select"
                value={runLayer}
                onChange={(e) => setRunLayer(e.target.value as RegressionRunLayer)}
                className="w-full rounded-lg border border-line bg-bg-soft px-2.5 py-1.5 text-xs text-ink font-mono"
              >
                <option value="FULL">FULL (全量 V-Model)</option>
                <option value="UT">UT</option>
                <option value="IT">IT</option>
                <option value="ST">ST</option>
                <option value="E2E">E2E</option>
              </select>
            </label>

            <label className="block text-xs space-y-1 flex-1 min-w-[200px]">
              <span className="text-ink-dim">故障演练注入（可选）</span>
              <select
                data-testid="qa-run-sim-select"
                value={simulateCaseId}
                onChange={(e) => setSimulateCaseId(e.target.value)}
                className="w-full rounded-lg border border-line bg-bg-soft px-2.5 py-1.5 text-xs text-ink"
              >
                <option value="">无（正常执行全部用例）</option>
                {snapshot.cases.map((c) => (
                  <option key={c.id} value={c.id}>
                    模拟失败：{c.layer} · {c.title}
                  </option>
                ))}
              </select>
            </label>

            <button
              type="button"
              data-testid="qa-trigger-run-btn"
              disabled={runBusy}
              onClick={() => void handleTriggerRun(runLayer, simulateCaseId || undefined)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
            >
              <Activity size={13} />
              {runBusy ? "执行评估中…" : "触发记录化回归执行"}
            </button>
          </div>

          <div className="rounded-xl border border-line bg-bg-card overflow-x-auto">
            {snapshot.runs.length === 0 ? (
              <div
                data-testid="qa-runs-empty"
                className="p-6 text-center text-xs text-ink-dim"
              >
                暂无回归执行记录，请点击上方按钮触发首次 V-Model 门禁评估。
              </div>
            ) : (
              <table data-testid="qa-runs-table" className="w-full text-xs">
                <thead>
                  <tr className="border-b border-line bg-bg-soft text-left text-ink-mute">
                    <th className="py-2.5 px-3 font-medium">时间</th>
                    <th className="py-2.5 px-3 font-medium">层级</th>
                    <th className="py-2.5 px-3 font-medium">通过/失败</th>
                    <th className="py-2.5 px-3 font-medium">Stmt</th>
                    <th className="py-2.5 px-3 font-medium">Branch</th>
                    <th className="py-2.5 px-3 font-medium">Func</th>
                    <th className="py-2.5 px-3 font-medium">Lines</th>
                    <th className="py-2.5 px-3 font-medium">门禁</th>
                  </tr>
                </thead>
                <tbody>
                  {snapshot.runs.map((run) => (
                    <tr
                      key={run.id}
                      data-testid={`qa-run-row-${run.id}`}
                      className="border-b border-line/60"
                    >
                      <td className="py-2 px-3 font-mono text-ink-dim whitespace-nowrap">
                        {new Date(run.executedAt).toLocaleString()}
                      </td>
                      <td className="py-2 px-3 font-mono font-semibold text-ink">{run.layer}</td>
                      <td className="py-2 px-3 font-mono">
                        <span className="text-ok">{run.passedCases}</span> /{" "}
                        <span className={run.failedCases > 0 ? "text-err font-bold" : "text-ink-dim"}>
                          {run.failedCases} 失败
                        </span>
                      </td>
                      <td className="py-2 px-3 font-mono">{run.coverage.statements.toFixed(1)}%</td>
                      <td className="py-2 px-3 font-mono">{run.coverage.branches.toFixed(1)}%</td>
                      <td className="py-2 px-3 font-mono">{run.coverage.functions.toFixed(1)}%</td>
                      <td className="py-2 px-3 font-mono">{run.coverage.lines.toFixed(1)}%</td>
                      <td className="py-2 px-3">
                        <span
                          className={clsx(
                            "rounded border px-1.5 py-0.5 text-[10px] font-mono font-semibold",
                            run.gatePassed
                              ? "border-ok/40 bg-ok/10 text-ok"
                              : "border-err/40 bg-err/10 text-err",
                          )}
                        >
                          {run.gatePassed ? "PASS" : "BLOCKED"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>
      )}

      {/* Tab 4: Fixtures */}
      {activeTab === "fixtures" && snapshot && (
        <section data-testid="qa-panel-fixtures" className="space-y-4">
          <div
            data-testid="qa-isolation-checks"
            className="rounded-xl border border-ok/40 bg-bg-card p-4 flex flex-wrap items-center justify-between gap-3"
          >
            <div className="space-y-1">
              <h2 className="text-sm font-bold text-ink flex items-center gap-2">
                <ShieldCheck size={15} className="text-ok" />
                隔离验证与零生产变更核查
              </h2>
              <p className="text-xs text-ink-dim font-mono">
                project={snapshot.project.id} · workspace={snapshot.project.workspaceId} ·
                tenant={snapshot.project.tenantId} · productionWriteBlocked=
                {String(snapshot.project.productionWriteBlocked)}
              </p>
              {lastResetEvent && (
                <p data-testid="qa-reset-status" className="text-xs text-ok font-mono">
                  最近重置事件 {lastResetEvent.id} · {lastResetEvent.workspaceId} · 已重置 {lastResetEvent.resetFixtureCount} 项夹具 ({lastResetEvent.resetAt})
                </p>
              )}
            </div>
            <button
              type="button"
              data-testid="qa-reset-fixtures-btn"
              disabled={resetBusy}
              onClick={() => void handleResetFixtures()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-accent/50 bg-accent/10 px-3.5 py-2 text-xs font-semibold text-accent hover:bg-accent/20 disabled:opacity-50"
            >
              <RotateCcw size={13} className={resetBusy ? "animate-spin" : ""} />
              {resetBusy ? "正在重置…" : "重置回归测试夹具"}
            </button>
          </div>

          <div data-testid="qa-fixtures-list" className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {snapshot.fixtures.map((fixture) => (
              <div
                key={fixture.id}
                data-testid={`qa-fixture-${fixture.id}`}
                className="rounded-xl border border-line bg-bg-card p-3.5 space-y-1.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-bold text-ink">{fixture.name}</span>
                  <span className="rounded border border-ok/40 bg-ok/10 px-1.5 py-0.5 text-[10px] font-mono text-ok">
                    isolated={String(fixture.isolated)} · resetSafe={String(fixture.canResetSafely)}
                  </span>
                </div>
                <div className="text-xs font-mono text-accent break-all">{fixture.identifier}</div>
                <p className="text-xs text-ink-dim">{fixture.description}</p>
                <div className="text-[10px] font-mono text-ink-mute">
                  productionTarget: {fixture.productionTarget} · lastResetAt: {fixture.lastResetAt}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Tab 5: Anomalies */}
      {activeTab === "anomalies" && snapshot && (
        <section data-testid="qa-panel-anomalies" className="space-y-3">
          {snapshot.anomalies.map((anomaly) => {
            const detected = anomaly.status === "regression_detected";
            return (
              <div
                key={anomaly.id}
                data-testid={`qa-anomaly-${anomaly.code}`}
                className={clsx(
                  "rounded-xl border bg-bg-card p-4 space-y-1.5",
                  detected ? "border-err/50" : "border-line",
                )}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                    <span className="rounded border border-warn/40 bg-warn/10 px-2 py-0.5 font-bold text-warn">
                      {anomaly.code}
                    </span>
                    <span className="rounded border border-accent/40 bg-accent/10 px-1.5 py-0.5 text-accent">
                      {anomaly.layer}
                    </span>
                    <span className="text-ink-mute">{anomaly.domain}</span>
                  </div>
                  <span
                    className={clsx(
                      "inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-mono font-semibold",
                      detected
                        ? "border-err/40 bg-err/10 text-err"
                        : "border-ok/40 bg-ok/10 text-ok",
                    )}
                  >
                    {detected ? <XCircle size={11} /> : <ShieldAlert size={11} />}
                    {detected ? "REGRESSION_DETECTED" : "GUARDED"}
                  </span>
                </div>
                <h3 className="text-sm font-bold text-ink">{anomaly.title}</h3>
                <p className="text-xs text-ink-dim">症状：{anomaly.symptom}</p>
                <p className="text-xs text-ink-dim">根因：{anomaly.rootCause}</p>
                <div className="text-[11px] font-mono text-accent break-all">
                  防回归用例：{anomaly.preventionSpecPath} (linked: {anomaly.linkedCaseId})
                </div>
              </div>
            );
          })}
        </section>
      )}
    </div>
  );
}
