import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { I18nProvider } from "@/lib/i18n";
import * as opsApi from "@/lib/ops-api";
import * as coreEdgeClients from "@/lib/agent/coreEdgeClients";
import * as authLib from "@/lib/auth";
import OpsLayout from "@/app/ops/layout";
import OpsPage from "@/app/ops/page";
import { ClusterTab } from "@/app/ops/components/ClusterTab";
import { DocsTab } from "@/app/ops/components/DocsTab";
import { LogAITab } from "@/app/ops/components/LogAITab";
import { MetricsTab } from "@/app/ops/components/MetricsTab";

vi.mock("@/components/AppShell", () => ({
  AppShell: ({ children, fullBleed }: { children: React.ReactNode; fullBleed?: boolean }) => (
    <div data-testid="mock-app-shell" data-fullbleed={String(Boolean(fullBleed))}>
      {children}
    </div>
  ),
}));

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  });
}

function renderWithProviders(ui: React.ReactElement) {
  const client = makeQueryClient();
  return render(
    <QueryClientProvider client={client}>
      <I18nProvider initialLanguage="zh-CN">{ui}</I18nProvider>
    </QueryClientProvider>,
  );
}

describe("/ops layout, page, and tabs coverage", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    cleanup();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("renders OpsLayout wrapped inside AppShell with fullBleed", () => {
    render(
      <OpsLayout>
        <span>ops-child</span>
      </OpsLayout>,
    );
    const shell = screen.getByTestId("mock-app-shell");
    expect(shell.getAttribute("data-fullbleed")).toBe("true");
    expect(shell.textContent).toContain("ops-child");
  });

  it("covers ClusterTab releases, canary, rollback, status, and error handling", async () => {
    fetchMock
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: [
              {
                name: "star-mcp",
                namespace: "star",
                chart: "star-mcp-0.2.0",
                revision: 3,
                status: "deployed",
                last_deployed_at: "2026-12-23T00:00:00Z",
                canary_weight: 20,
              },
            ],
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              release_name: "star-mcp",
              phase: "healthy",
              revision: 3,
              canary_weight: 20,
              mock: true,
            },
          }),
          { status: 200 },
        ),
      );

    renderWithProviders(<ClusterTab />);

    await waitFor(() => {
      expect(screen.getByText("rev 3 · deployed")).toBeTruthy();
    });
    expect(screen.getByText("20%")).toBeTruthy();
    expect(screen.getByText(/mock 路径/)).toBeTruthy();

    // Update slider and trigger canary
    const slider = screen.getByTestId("cluster-canary-slider") as HTMLInputElement;
    fireEvent.change(slider, { target: { value: "50" } });
    expect(screen.getByText("Canary weight: 50%")).toBeTruthy();

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: { action_id: "act-canary-1", status: "accepted", detail: "ok" },
        }),
        { status: 200 },
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: "Trigger Canary" }));
    await waitFor(() => {
      expect(screen.getByText(/Last action: act-canary-1/)).toBeTruthy();
    });

    // Update rollback revision and trigger rollback
    const rbInput = screen.getByTestId("cluster-rollback-input") as HTMLInputElement;
    fireEvent.change(rbInput, { target: { value: "1" } });
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: { action_id: "act-rb-1", status: "rolled_back", detail: "ok" },
        }),
        { status: 200 },
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: "Rollback" }));
    await waitFor(() => {
      expect(screen.getByText(/Last action: act-rb-1/)).toBeTruthy();
    });

    // Error paths on list, canary, rollback, and degraded status
    fetchMock.mockResolvedValueOnce(new Response("err", { status: 500 }));
    fireEvent.click(screen.getAllByRole("button", { name: "Refresh" })[0]);
    await waitFor(() => {
      expect(screen.getByText("List failed: HTTP 500")).toBeTruthy();
    });

    fetchMock.mockResolvedValueOnce(new Response("err", { status: 502 }));
    fireEvent.click(screen.getByRole("button", { name: "Trigger Canary" }));
    await waitFor(() => {
      expect(screen.getByText("Canary failed: HTTP 502")).toBeTruthy();
    });

    fetchMock.mockResolvedValueOnce(new Response("err", { status: 400 }));
    fireEvent.click(screen.getByRole("button", { name: "Rollback" }));
    await waitFor(() => {
      expect(screen.getByText("Rollback failed: HTTP 400")).toBeTruthy();
    });

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: {
            release_name: "star-mcp",
            phase: "degraded",
            revision: 2,
            canary_weight: 0,
            mock: false,
          },
        }),
        { status: 200 },
      ),
    );
    fireEvent.click(screen.getAllByRole("button", { name: "Refresh" })[1]);
    await waitFor(() => {
      expect(screen.getByText("degraded")).toBeTruthy();
    });

    // Status failure silently degrades
    fetchMock.mockRejectedValueOnce(new Error("offline"));
    fireEvent.click(screen.getAllByRole("button", { name: "Refresh" })[1]);

    // Status HTTP 500 + Releases HTTP 500 & empty data fallback
    fetchMock.mockResolvedValueOnce(new Response("err", { status: 500 }));
    fireEvent.click(screen.getAllByRole("button", { name: "Refresh" })[1]);
    fetchMock.mockResolvedValueOnce(new Response("err", { status: 500 }));
    fireEvent.click(screen.getAllByRole("button", { name: "Refresh" })[0]);
    await waitFor(() => {
      expect(screen.getByText("List failed: HTTP 500")).toBeTruthy();
    });

    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({}), { status: 200 }));
    fireEvent.click(screen.getAllByRole("button", { name: "Refresh" })[0]);

    // List fetch failure shows error banner
    fetchMock.mockRejectedValueOnce(new Error("releases offline"));
    fireEvent.click(screen.getAllByRole("button", { name: "Refresh" })[0]);
    await waitFor(() => {
      expect(screen.getByText("List failed: releases offline")).toBeTruthy();
    });
  });

  it("covers DocsTab categories, legacy wrapper, empty state, and error handling", async () => {
    const listDocsSpy = vi.spyOn(opsApi, "listDocs");
    listDocsSpy.mockResolvedValueOnce({
      data: [
        { path: "docs/SRS.md", title: "SRS Spec", category: "SRS", updated_at: "2026-12-20T10:00:00Z" },
        { path: "docs/BAS.md", title: "BAS Spec", category: "BAS", updated_at: "2026-12-20T10:00:00Z" },
        { path: "docs/DET.md", title: "DET Spec", category: "DET", updated_at: "2026-12-20T10:00:00Z" },
        { path: "docs/REP.md", title: "Report Doc", category: "Report", updated_at: "not-a-date" },
        { path: "docs/MISC.md", title: "Misc Doc", category: "UnknownCat", updated_at: "2026-12-20T10:00:00Z" },
      ] as unknown as opsApi.DocsList,
      meta: {
        stub: false,
        total: 5,
        hint: "walkdir 4 dirs",
        ai_channel: null,
        analysis_triggered: null,
        needs_review: null,
        entry_count: null,
        phase: null,
      },
    });

    renderWithProviders(<DocsTab />);
    await waitFor(() => {
      expect(screen.getByText("SRS Spec")).toBeTruthy();
    });
    expect(screen.getByText("BAS Spec")).toBeTruthy();
    expect(screen.getByText("DET Spec")).toBeTruthy();
    expect(screen.getByText("Report Doc")).toBeTruthy();
    expect(screen.getByText("Misc Doc")).toBeTruthy();
    expect(screen.getByText("walkdir 4 dirs")).toBeTruthy();
    expect(screen.getByText("not-a-date")).toBeTruthy();

    cleanup();
    // Legacy wrapped { data: DocRef[] }
    listDocsSpy.mockResolvedValueOnce({
      data: { data: [], meta: { stub: true, total: 0 } },
      meta: {
        stub: true,
        total: 0,
        hint: "empty",
        ai_channel: null,
        analysis_triggered: null,
        needs_review: null,
        entry_count: null,
        phase: null,
      },
    });
    renderWithProviders(<DocsTab />);
    await waitFor(() => {
      expect(screen.getByText("empty")).toBeTruthy();
    });

    cleanup();
    listDocsSpy.mockRejectedValueOnce(
      new opsApi.OpsApiError({
        code: "DOCS_ERR",
        message: "Docs unavailable",
        retriable: false,
        trace_id: "tr-1",
        status: 500,
      }),
    );
    renderWithProviders(<DocsTab />);
    await waitFor(() => {
      expect(screen.getByText("Docs unavailable")).toBeTruthy();
    });

    cleanup();
    // Retryable error executes retry path cleanly
    const qcRetryDocs = new QueryClient({
      defaultOptions: { queries: { retryDelay: 0 } },
    });
    listDocsSpy
      .mockRejectedValueOnce(
        new opsApi.OpsApiError({
          code: "TEMP_DOCS",
          message: "Retry me",
          retriable: true,
          trace_id: null,
          status: 503,
        }),
      )
      .mockResolvedValueOnce({
        data: [],
        meta: { stub: true, total: 0, hint: "recovered", ai_channel: null, analysis_triggered: null, needs_review: null, entry_count: null, phase: null },
      });
    render(
      <QueryClientProvider client={qcRetryDocs}>
        <I18nProvider initialLanguage="en">
          <DocsTab />
        </I18nProvider>
      </QueryClientProvider>,
    );
    await waitFor(() => {
      expect(screen.getByText("recovered")).toBeTruthy();
    });
  });

  it("covers LogAITab upload, level checkboxes, confidence review badge, and errors", async () => {
    const uploadSpy = vi.spyOn(opsApi, "uploadLog").mockResolvedValueOnce({
      data: { log_id: "log-12345678-abcd", entry_count: 2, analysis_triggered: true, trace_id: null },
      meta: {
        stub: true,
        total: null,
        hint: null,
        ai_channel: "mock",
        analysis_triggered: true,
        needs_review: true,
        entry_count: 2,
        phase: null,
      },
    });
    const analysisSpy = vi.spyOn(opsApi, "getAnalysis").mockResolvedValueOnce({
      data: {
        log_id: "log-12345678-abcd",
        summary: "Detected helm timeout",
        anomalies: [
          { type: "timeout", timestamp: "2026-12-23T00:00:00Z", level: "ERROR", message_excerpt: "timed out" },
        ],
        suggestions: [{ id: "s1", text: "Increase timeout", confidence: 0.42 }],
        confidence: 0.4,
        generated_by: "mock",
      },
      meta: {
        stub: true,
        total: null,
        hint: null,
        ai_channel: "mock",
        analysis_triggered: true,
        needs_review: true,
        entry_count: 2,
        phase: null,
      },
    });

    renderWithProviders(<LogAITab />);

    const sourceInput = screen.getByPlaceholderText("k8s-pod/star-mcp");
    fireEvent.change(sourceInput, { target: { value: "star-api-rest" } });

    const traceCheckbox = screen.getByLabelText("TRACE");
    fireEvent.click(traceCheckbox); // check
    const errorCheckbox = screen.getByLabelText("ERROR");
    fireEvent.click(errorCheckbox); // uncheck

    const textarea = screen.getByPlaceholderText(/ERROR helm release/);
    fireEvent.change(textarea, { target: { value: "2026-12-23 ERROR failed" } });

    fireEvent.click(screen.getByRole("button"));
    await waitFor(() => {
      expect(screen.getByText("Detected helm timeout")).toBeTruthy();
    });
    expect(uploadSpy).toHaveBeenCalledTimes(1);
    expect(analysisSpy).toHaveBeenCalledWith("log-12345678-abcd");
    expect(screen.getByText("0.40")).toBeTruthy();
    expect(screen.getByText("Increase timeout")).toBeTruthy();

    // High confidence & error paths
    cleanup();
    uploadSpy.mockResolvedValueOnce({
      data: { log_id: "log-99999999", entry_count: 1, analysis_triggered: true, trace_id: null },
      meta: {
        stub: false,
        total: null,
        hint: null,
        ai_channel: "openai",
        analysis_triggered: true,
        needs_review: false,
        entry_count: 1,
        phase: null,
      },
    });
    analysisSpy.mockResolvedValueOnce({
      data: {
        log_id: "log-99999999",
        summary: "Healthy trace",
        anomalies: [],
        suggestions: [],
        confidence: 0.92,
        generated_by: "openai",
      },
      meta: {
        stub: false,
        total: null,
        hint: null,
        ai_channel: "openai",
        analysis_triggered: true,
        needs_review: false,
        entry_count: 1,
        phase: null,
      },
    });
    renderWithProviders(<LogAITab />);
    fireEvent.change(screen.getByPlaceholderText(/ERROR helm release/), { target: { value: "INFO ok" } });
    fireEvent.click(screen.getByRole("button"));
    await waitFor(() => {
      expect(screen.getByText("confidence ≥ 0.5")).toBeTruthy();
    });

    cleanup();
    uploadSpy.mockRejectedValueOnce(new Error("upload rejected"));
    renderWithProviders(<LogAITab />);
    fireEvent.change(screen.getByPlaceholderText(/ERROR helm release/), { target: { value: "ERR" } });
    fireEvent.click(screen.getByRole("button"));
    await waitFor(() => {
      expect(screen.getByText(/upload rejected/)).toBeTruthy();
    });

    cleanup();
    // Retryable OpsApiError and generic Error in getAnalysis retry callback
    const qcRetryLog = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
    uploadSpy.mockResolvedValueOnce({
      data: { log_id: "log-retry-9", entry_count: 1, analysis_triggered: true, trace_id: null },
      meta: { stub: false, total: null, hint: null, ai_channel: "gemini", analysis_triggered: true, needs_review: false, entry_count: 1, phase: null },
    });
    analysisSpy
      .mockRejectedValueOnce(
        new opsApi.OpsApiError({ code: "RETRY_LOG", message: "temp", retriable: true, trace_id: null, status: 503 }),
      )
      .mockRejectedValueOnce(new Error("transient net"))
      .mockResolvedValueOnce({
        data: { log_id: "log-retry-9", summary: "Recovered LogAI", anomalies: [], suggestions: [], confidence: 0.9, generated_by: "gemini" },
        meta: { stub: false, total: null, hint: null, ai_channel: "gemini", analysis_triggered: true, needs_review: false, entry_count: 1, phase: null },
      });
    render(
      <QueryClientProvider client={qcRetryLog}>
        <I18nProvider initialLanguage="en">
          <LogAITab />
        </I18nProvider>
      </QueryClientProvider>,
    );
    fireEvent.change(screen.getByPlaceholderText(/ERROR helm release/), { target: { value: "ERROR retry" } });
    fireEvent.click(screen.getByRole("button"));
    await waitFor(() => {
      expect(screen.getByText("Recovered LogAI")).toBeTruthy();
    });

    cleanup();
    uploadSpy.mockResolvedValueOnce({
      data: { log_id: "log-err-1", entry_count: 1, analysis_triggered: true, trace_id: null },
      meta: {
        stub: false,
        total: null,
        hint: null,
        ai_channel: null,
        analysis_triggered: null,
        needs_review: null,
        entry_count: null,
        phase: null,
      },
    });
    analysisSpy.mockRejectedValueOnce(
      new opsApi.OpsApiError({
        code: "ANALYSIS_ERR",
        message: "Analysis unavailable",
        retriable: false,
        trace_id: null,
        status: 500,
      }),
    );
    renderWithProviders(<LogAITab />);
    fireEvent.change(screen.getByPlaceholderText(/ERROR helm release/), { target: { value: "ERR" } });
    fireEvent.click(screen.getByRole("button"));
    await waitFor(() => {
      expect(screen.getByText("Analysis unavailable")).toBeTruthy();
    });
  });

  it("covers MetricsTab KPI formatting (M, K, raw), trends, empty, and error states", async () => {
    const metricsSpy = vi.spyOn(opsApi, "metricsSummary");
    metricsSpy.mockResolvedValueOnce({
      data: [
        { name: "cpu_avg", value: 0.42, unit: "ratio", trend: "rising", last_updated: "2026-12-23T00:00:00Z" },
        { name: "mem_avg", value: 0.65, unit: "ratio", trend: "falling", last_updated: "2026-12-23T00:00:00Z" },
        { name: "active_tasks", value: 7, unit: "count", trend: "stable", last_updated: "2026-12-23T00:00:00Z" },
        { name: "mcp_qps", value: 12.5, unit: "qps", trend: "stable", last_updated: "2026-12-23T00:00:00Z" },
        { name: "llm_token_daily", value: 2_500_000, unit: "tokens", trend: "rising", last_updated: "2026-12-23T00:00:00Z" },
      ],
      meta: {
        stub: false,
        total: 5,
        hint: "metrics hint",
        ai_channel: null,
        analysis_triggered: null,
        needs_review: null,
        entry_count: null,
        phase: null,
      },
    });

    renderWithProviders(<MetricsTab />);
    await waitFor(() => {
      expect(screen.getByText("2.5M")).toBeTruthy();
    });
    expect(screen.getByText("42%")).toBeTruthy();
    expect(screen.getByText("65%")).toBeTruthy();
    expect(screen.getByText("12.5")).toBeTruthy();
    expect(screen.getByText("metrics hint")).toBeTruthy();

    cleanup();
    metricsSpy.mockResolvedValueOnce({
      data: [{ name: "llm_token_daily", value: 3_200, unit: "tokens", trend: "stable", last_updated: "" }],
      meta: {
        stub: false,
        total: 1,
        hint: null,
        ai_channel: null,
        analysis_triggered: null,
        needs_review: null,
        entry_count: null,
        phase: null,
      },
    });
    renderWithProviders(<MetricsTab />);
    await waitFor(() => {
      expect(screen.getByText("3.2K")).toBeTruthy();
    });

    cleanup();
    metricsSpy.mockResolvedValueOnce({
      data: [{ name: "llm_token_daily", value: 42, unit: "tokens", trend: "stable", last_updated: "" }],
      meta: {
        stub: false,
        total: 1,
        hint: null,
        ai_channel: null,
        analysis_triggered: null,
        needs_review: null,
        entry_count: null,
        phase: null,
      },
    });
    renderWithProviders(<MetricsTab />);
    await waitFor(() => {
      expect(screen.getByText("42")).toBeTruthy();
    });

    cleanup();
    metricsSpy.mockRejectedValueOnce(
      new opsApi.OpsApiError({
        code: "METRICS_ERR",
        message: "Metrics failed",
        retriable: false,
        trace_id: null,
        status: 500,
      }),
    );
    renderWithProviders(<MetricsTab />);
    await waitFor(() => {
      expect(screen.getByText("Metrics failed")).toBeTruthy();
    });

    cleanup();
    // Retryable error + missing metrics fallback (0 / stable)
    const qcRetryMetrics = new QueryClient({
      defaultOptions: { queries: { retryDelay: 0 } },
    });
    metricsSpy
      .mockRejectedValueOnce(
        new opsApi.OpsApiError({
          code: "TEMP_METRIC",
          message: "Retry metrics",
          retriable: true,
          trace_id: null,
          status: 503,
        }),
      )
      .mockResolvedValueOnce({
        data: [{ name: "active_tasks", value: 88, unit: "tasks", trend: "up", last_updated: "" }],
        meta: { stub: false, total: 1, hint: null, ai_channel: null, analysis_triggered: null, needs_review: null, entry_count: null, phase: null },
      });
    render(
      <QueryClientProvider client={qcRetryMetrics}>
        <I18nProvider initialLanguage="en">
          <MetricsTab />
        </I18nProvider>
      </QueryClientProvider>,
    );
    await waitFor(() => {
      expect(screen.getByText("88")).toBeTruthy();
    });
  });

  it("covers OpsPage fail-closed auth gates and authenticated super-admin edge transitions", async () => {
    const listeners = new Set<() => void>();
    let currentSession: authLib.StarSession | null = null;
    vi.spyOn(authLib, "getSession").mockImplementation(() => currentSession);
    vi.spyOn(authLib, "subscribeToAuthSessionChanges").mockImplementation((cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    });

    const overviewSpy = vi.spyOn(coreEdgeClients, "fetchOpsOverview").mockResolvedValue({
      health: {
        status: "healthy",
        checkedAt: "2026-12-23T00:00:00Z",
        services: [{ name: "api-gateway", status: "healthy", region: "local", uptimeSec: 10, activeWorkers: 2 }],
      },
      auditEvents: [],
    });
    vi.spyOn(opsApi, "listDocs").mockResolvedValue({
      data: { data: [], meta: { stub: true, total: 0 } },
      meta: { stub: true, total: 0, hint: null, ai_channel: null, analysis_triggered: null, needs_review: null, entry_count: null, phase: null },
    });
    vi.spyOn(opsApi, "metricsSummary").mockResolvedValue({
      data: [],
      meta: { stub: true, total: 0, hint: null, ai_channel: null, analysis_triggered: null, needs_review: null, entry_count: null, phase: null },
    });

    const superAdminSnapshot = {
      operator: {
        actorId: "usr-lidian",
        email: "lidian727@gmail.com",
        roles: ["tenant_admin", "platform_operator"],
        platformOperator: true,
        verificationSource: "verified_oidc_super_admin",
        isPrimarySuperAdmin: true,
      },
      summary: {
        totalTenants: 1,
        activeTenants: 1,
        suspendedTenants: 0,
        totalUsers: 1,
        activeUsers: 1,
        activeOperators: 1,
        canaryApps: 0,
        healthyApps: 2,
        auditCount: 0,
      },
      tenants: [
        {
          id: "ten-physis",
          name: "Physis 研发",
          memberCount: 12,
          projectCount: 3,
          concurrentRunLimit: 20,
          storageUsedGb: 20,
          storageLimitGb: 200,
          status: "active",
          updatedAt: "2026-12-23T00:00:00.000Z",
        },
      ],
      users: [
        {
          id: "usr-superadmin-lidian727",
          name: "Lidian",
          email: "lidian727@gmail.com",
          role: "platform_operator",
          baseRole: "tenant_admin",
          tenantName: "全部租户",
          tenantRole: "主超级管理员 · 不可降级",
          isPrimarySuperAdmin: true,
          status: "active",
          updatedAt: "2026-12-23T00:00:00.000Z",
        },
      ],
      apps: [
        {
          appName: "star-bff",
          kind: "服务 · 前端网关",
          currentVersion: "0.2.0",
          previousVersion: "0.1.9",
          targetVersion: null,
          canaryWeight: 0,
          status: "healthy",
          contract: "v3 兼容",
          contractTone: "ok",
          checks: [{ ok: true, text: "已最新" }],
          updatedAt: "2026-12-23T00:00:00.000Z",
        },
        {
          appName: "star-api-rest",
          kind: "服务 · 核心后端",
          currentVersion: "0.4.2",
          previousVersion: "0.4.1",
          targetVersion: "0.4.3",
          canaryWeight: 10,
          status: "canary",
          contract: "v3 兼容",
          contractTone: "ok",
          checks: [{ ok: true, text: "灰度健康" }],
          updatedAt: "2026-12-23T00:00:00.000Z",
        },
      ],
      platformControls: {
        maintenanceMode: false,
        teamCreationEnabled: true,
        hotUpdateChannel: "stable",
        regressionMinCoveragePct: 95,
        maxConcurrentRunsPerTenant: 20,
        updatedAt: "2026-12-23T00:00:00.000Z",
      },
      auditTrail: [],
    };
    fetchMock.mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("/api/ops/super-admin")) {
        return new Response(JSON.stringify(superAdminSnapshot), { status: 200 });
      }
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    });

    // 1. Unauthenticated -> fail-closed sign-in gate
    renderWithProviders(<OpsPage />);
    expect(screen.getByTestId("ops-unauthenticated")).toBeTruthy();

    // 2. Non-super-admin session -> 403 barrier
    currentSession = {
      token: "jwt-member",
      isAdmin: false,
      payload: {
        sub: "u-mem",
        iss: "https://api.star.local",
        aud: "star-web",
        exp: 9999999999,
        iat: 1,
        tenant_id: "t1",
        user_id: "u-mem",
        roles: ["tenant_admin"],
        email: "other@gmail.com",
        scope: "all",
      },
    };
    act(() => {
      for (const cb of listeners) cb();
    });
    expect(screen.getByTestId("ops-forbidden")).toBeTruthy();

    // 3. Verified super-admin lidian727@gmail.com -> full console & edge-status transitions
    currentSession = {
      token: "jwt-super",
      isAdmin: true,
      payload: {
        sub: "usr-lidian",
        iss: "https://api.star.local",
        aud: "star-web",
        exp: 9999999999,
        iat: 1,
        tenant_id: "ten-physis",
        user_id: "usr-lidian",
        email: "lidian727@gmail.com",
        auth_provider: "google",
        platform_operator: true,
        roles: ["platform_operator"],
        scope: "all",
      },
    };
    act(() => {
      for (const cb of listeners) cb();
    });

    await waitFor(() => {
      expect(screen.getByTestId("ops-edge-status").textContent).toContain("云端边缘: 健康");
    });

    fireEvent.change(screen.getByTestId("ops-env"), { target: { value: "prod" } });
    expect((screen.getByTestId("ops-env") as HTMLSelectElement).value).toBe("prod");

    fireEvent.click(screen.getByTestId("ops-tab-App 集群"));
    expect(screen.getByTestId("ops-app-cluster")).toBeTruthy();

    fireEvent.click(screen.getByTestId("ops-tab-租户"));
    expect(screen.getByTestId("ops-tenants-panel")).toBeTruthy();

    fireEvent.click(screen.getByTestId("ops-tab-用户与权限"));
    expect(screen.getByTestId("ops-users-panel")).toBeTruthy();

    fireEvent.click(screen.getByTestId("ops-tab-审计"));
    expect(screen.getByTestId("ops-audit-panel")).toBeTruthy();

    // Edge overview degraded and error states
    overviewSpy.mockResolvedValueOnce({
      health: { status: "degraded", checkedAt: "2026-12-23T00:00:00Z", services: [] },
      auditEvents: [],
    });
    act(() => {
      for (const cb of listeners) cb();
    });
    await waitFor(() => {
      expect(screen.getByTestId("ops-edge-status").textContent).toContain("降级");
    });

    overviewSpy.mockRejectedValueOnce(new coreEdgeClients.CoreEdgeClientError(403, "FORBIDDEN", "denied"));
    act(() => {
      for (const cb of listeners) cb();
    });
    await waitFor(() => {
      expect(screen.getByTestId("ops-edge-status").textContent).toContain("FORBIDDEN (403)");
    });

    overviewSpy.mockRejectedValueOnce(new Error("boom"));
    act(() => {
      for (const cb of listeners) cb();
    });
    await waitFor(() => {
      expect(screen.getByTestId("ops-edge-status").textContent).toContain("云端边缘: 不可用");
    });
    cleanup();
  });
});
