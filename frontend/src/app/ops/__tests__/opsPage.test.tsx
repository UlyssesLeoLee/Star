import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearSession, setSessionToken } from "@/lib/auth";
import { I18nProvider } from "@/lib/i18n";
import OpsPage from "../page";

function makeClientJwt(payload: Record<string, unknown>): string {
  const hdr = btoa(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const now = Math.floor(Date.now() / 1000);
  const body = btoa(
    JSON.stringify({
      sub: "usr-test",
      user_id: "usr-test",
      iss: "https://api.star.local",
      aud: "star-web",
      iat: now,
      exp: now + 3600,
      tenant_id: "ten-1",
      roles: ["member"],
      scope: "read write",
      platform_operator: false,
      ...payload,
    }),
  );
  return `${hdr}.${body}.sig`;
}

function buildSnapshot(overrides: Record<string, unknown> = {}) {
  return {
    operator: {
      actorId: "usr-lidian",
      email: "lidian727@gmail.com",
      roles: ["tenant_admin"],
      platformOperator: false,
      verificationSource: "verified_oidc_super_admin",
      isPrimarySuperAdmin: true,
    },
    summary: {
      totalTenants: 2,
      activeTenants: 2,
      suspendedTenants: 0,
      totalUsers: 3,
      activeUsers: 3,
      activeOperators: 1,
      canaryApps: 1,
      healthyApps: 1,
      auditCount: 1,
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
      {
        id: "ten-stargate",
        name: "StarGate",
        memberCount: 4,
        projectCount: 1,
        concurrentRunLimit: 10,
        storageUsedGb: 5,
        storageLimitGb: 50,
        status: "suspended",
        updatedAt: "2026-12-23T00:00:00.000Z",
      },
    ],
    users: [
      {
        id: "usr-superadmin-lidian727",
        name: "Lidian (Primary Super Admin)",
        email: "lidian727@gmail.com",
        role: "platform_operator",
        baseRole: "tenant_admin",
        tenantName: "全部租户",
        tenantRole: "主超级管理员 · 不可降级",
        isPrimarySuperAdmin: true,
        status: "active",
        updatedAt: "2026-12-23T00:00:00.000Z",
      },
      {
        id: "usr-ulysses",
        name: "Ulysses",
        email: "ulysses@star.local",
        role: "tenant_admin",
        baseRole: "tenant_admin",
        tenantName: "Physis 研发",
        tenantRole: "Project 管理员",
        isPrimarySuperAdmin: false,
        status: "active",
        updatedAt: "2026-12-23T00:00:00.000Z",
      },
      {
        id: "usr-lin",
        name: "林",
        email: "lin@star.local",
        role: "platform_operator",
        baseRole: "member",
        tenantName: "Physis 研发",
        tenantRole: "开发者",
        isPrimarySuperAdmin: false,
        status: "suspended",
        updatedAt: "2026-12-23T00:00:00.000Z",
      },
    ],
    apps: [
      {
        appName: "domain-canvas",
        kind: "服务 · 画布业务域",
        currentVersion: "0.3.0",
        previousVersion: "0.2.9",
        targetVersion: "0.4.0",
        canaryWeight: 10,
        status: "canary",
        contract: "需迁移",
        contractTone: "warn",
        checks: [
          { ok: true, text: "镜像已签名" },
          { ok: false, text: "数据库含删列迁移" },
        ],
        updatedAt: "2026-12-23T00:00:00.000Z",
      },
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
    ],
    platformControls: {
      maintenanceMode: false,
      teamCreationEnabled: true,
      hotUpdateChannel: "stable",
      regressionMinCoveragePct: 95,
      maxConcurrentRunsPerTenant: 20,
      updatedAt: "2026-12-23T00:00:00.000Z",
    },
    auditTrail: [
      {
        id: "aud-1",
        actorId: "usr-lidian",
        actorEmail: "lidian727@gmail.com",
        verificationSource: "verified_oidc_super_admin",
        action: "update_platform_controls",
        target: "platform-controls",
        summary: "Seeded audit entry",
        reason: "initial check",
        createdAt: "2026-12-23T01:00:00.000Z",
      },
    ],
    ...overrides,
  };
}

function renderWithProviders() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <I18nProvider initialLanguage="zh-CN">
      <QueryClientProvider client={qc}>
        <OpsPage />
      </QueryClientProvider>
    </I18nProvider>,
  );
}

describe("/ops Super-Admin Console Page", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    clearSession();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("renders unauthenticated sign-in gate linking to /login?next=/ops when signed out", async () => {
    render(<OpsPage />);
    expect(await screen.findByTestId("ops-unauthenticated")).toBeInTheDocument();
    expect(screen.getByTestId("ops-login-link")).toHaveAttribute("href", "/login?next=/ops");
    expect(screen.queryByTestId("ops-tenants-table")).not.toBeInTheDocument();
  });

  it("blocks tenant_admin, random Google user, and doubao-work spoof with 403 gate", async () => {
    for (const payload of [
      { roles: ["tenant_admin", "owner"], email: "owner@tenant.local", auth_provider: "google" },
      { roles: ["user"], email: "other@gmail.com", auth_provider: "google", email_verified: true },
      {
        roles: ["tenant_admin"],
        email: "lidian727@gmail.com",
        iss: "star-web-oauth",
        auth_provider: "doubao-work",
      },
    ]) {
      setSessionToken(makeClientJwt(payload), { autoLogin: true });
      const { unmount } = render(<OpsPage />);
      expect(await screen.findByTestId("ops-forbidden")).toBeInTheDocument();
      expect(screen.queryByTestId("ops-tenants-table")).not.toBeInTheDocument();
      unmount();
      clearSession();
    }
  });

  it("fails closed on backend 403, 401, and network/500 errors with retry recovery", async () => {
    setSessionToken(
      makeClientJwt({ email: "lidian727@gmail.com", auth_provider: "google" }),
      { autoLogin: true },
    );

    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: "FORBIDDEN_SUPER_ADMIN", message: "denied" }), {
          status: 403,
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: "UNAUTHORIZED" }), { status: 401 }),
      )
      .mockResolvedValueOnce(new Response("bad gateway", { status: 502 }))
      .mockRejectedValueOnce("raw-network-failure")
      .mockResolvedValueOnce(new Response(JSON.stringify(buildSnapshot()), { status: 200 }))
      .mockRejectedValueOnce(new Error("edge offline"));

    const first = render(<OpsPage />);
    expect(await screen.findByTestId("ops-forbidden")).toBeInTheDocument();
    first.unmount();

    const second = render(<OpsPage />);
    expect(await screen.findByTestId("ops-unauthenticated")).toBeInTheDocument();
    second.unmount();

    setSessionToken(
      makeClientJwt({ email: "lidian727@gmail.com", auth_provider: "google" }),
      { autoLogin: true },
    );
    renderWithProviders();
    expect(await screen.findByTestId("ops-error-state")).toHaveTextContent("HTTP_502");
    fireEvent.click(screen.getByRole("button", { name: "重试" }));
    expect(await screen.findByTestId("ops-error-state")).toHaveTextContent("网络请求失败");
    fireEvent.click(screen.getByRole("button", { name: "重试" }));
    expect(await screen.findByTestId("ops-page")).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByTestId("ops-edge-status")).toHaveTextContent("云端边缘: 不可用"),
    );
    expect(fetchMock).toHaveBeenCalledTimes(6);
  });

  it("ignores AbortError on unmount during initial super-admin and edge fetches", async () => {
    setSessionToken(
      makeClientJwt({ email: "lidian727@gmail.com", auth_provider: "google" }),
      { autoLogin: true },
    );

    vi.spyOn(globalThis, "fetch")
      .mockRejectedValueOnce(new DOMException("aborted", "AbortError"))
      .mockResolvedValueOnce(new Response(JSON.stringify(buildSnapshot()), { status: 200 }))
      .mockRejectedValueOnce(new DOMException("aborted", "AbortError"));

    const first = renderWithProviders();
    first.unmount();

    const second = renderWithProviders();
    expect(await screen.findByTestId("ops-page")).toBeInTheDocument();
    second.unmount();
  });

  it("gracefully catches missing QueryClient/I18nProvider inside SidecarBoundary", async () => {
    setSessionToken(
      makeClientJwt({ email: "lidian727@gmail.com", auth_provider: "google" }),
      { autoLogin: true },
    );
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify(buildSnapshot()), { status: 200 }),
    );
    const consoleErr = vi.spyOn(console, "error").mockImplementation(() => undefined);

    render(<OpsPage />);
    expect(await screen.findByTestId("ops-page")).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByTestId("ops-edge-status")).toHaveTextContent("云端边缘:"),
    );
    fireEvent.click(screen.getByTestId("ops-toggle-sidecar-metrics"));
    expect(await screen.findByTestId("ops-sidecar-fallback")).toBeInTheDocument();
    consoleErr.mockRestore();
  });

  it("renders full 5-tab super-admin governance console for lidian727@gmail.com and executes live mutations", async () => {
    setSessionToken(
      makeClientJwt({
        sub: "usr-lidian",
        user_id: "usr-lidian",
        email: "lidian727@gmail.com",
        auth_provider: "google",
        roles: ["tenant_admin"],
      }),
      { autoLogin: true },
    );

    let currentSnapshot = buildSnapshot();
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.startsWith("/api/ops/super-admin")) {
        if (init?.method === "POST") {
          const body = JSON.parse(String(init.body)) as Record<string, unknown>;
          if (body.action === "revoke_operator" && body.userId === "usr-superadmin-lidian727") {
            return new Response(
              JSON.stringify({
                error: "LAST_OPERATOR_PROTECTED",
                message: "Primary super-admin lidian727@gmail.com cannot be revoked.",
              }),
              { status: 409 },
            );
          }
          if (body.action === "toggle_user_status" && body.userId === "usr-superadmin-lidian727") {
            return new Response(
              JSON.stringify({
                error: "PRIMARY_SUPER_ADMIN_PROTECTED",
                message: "Primary super-admin lidian727@gmail.com cannot be suspended.",
              }),
              { status: 409 },
            );
          }
          if (body.action === "update_platform_controls") {
            currentSnapshot = buildSnapshot({
              platformControls: {
                ...currentSnapshot.platformControls,
                maintenanceMode: Boolean(body.maintenanceMode),
                teamCreationEnabled: Boolean(body.teamCreationEnabled),
                hotUpdateChannel: String(body.hotUpdateChannel),
                regressionMinCoveragePct: Number(body.regressionMinCoveragePct),
                maxConcurrentRunsPerTenant: Number(body.maxConcurrentRunsPerTenant),
              },
            });
          }
          return new Response(JSON.stringify({ ok: true, ...currentSnapshot }), { status: 200 });
        }
        return new Response(JSON.stringify(currentSnapshot), { status: 200 });
      }
      if (url === "/api/ops") {
        return new Response(
          JSON.stringify({
            health: {
              status: "healthy",
              checkedAt: "2026-12-23T00:00:00.000Z",
              services: [
                {
                  name: "api-gateway",
                  status: "healthy",
                  region: "local",
                  uptimeSec: 120,
                  activeWorkers: 4,
                },
              ],
            },
            auditEvents: [
              {
                id: "edge-1",
                actorId: "usr-lidian",
                action: "restart_service",
                target: "agent-harness",
                reason: "smoke",
                status: "completed",
                roles: ["platform_operator"],
                platformOperator: true,
                createdAt: "2026-12-23T01:00:00.000Z",
                createdAtMs: 1,
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (url.includes("/api/ops/metrics/summary")) {
        return new Response(JSON.stringify({ data: [], meta: { stub: true, hint: "mock" } }), {
          status: 200,
        });
      }
      if (url.includes("/api/ops/docs")) {
        return new Response(JSON.stringify({ data: [], meta: { stub: true, hint: "walkdir" } }), {
          status: 200,
        });
      }
      if (url.includes("/api/ops/cluster/")) {
        return new Response(JSON.stringify({ data: [] }), { status: 200 });
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });

    renderWithProviders();
    expect(await screen.findByTestId("ops-page")).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByTestId("ops-edge-status")).toHaveTextContent("云端边缘: 健康"),
    );
    expect(screen.getByTestId("ops-superadmin-badge")).toHaveTextContent(
      "lidian727@gmail.com · SUPER ADMIN",
    );
    expect(screen.getByTestId("ops-link-qa")).toHaveAttribute("href", "/qa");
    expect(screen.getByTestId("ops-link-admin")).toHaveAttribute("href", "/admin");

    // 1. Overview tab: platform controls + sidecar toggle
    fireEvent.change(screen.getByTestId("ops-env"), { target: { value: "prod" } });
    fireEvent.click(screen.getByTestId("control-maintenance-mode"));
    fireEvent.click(screen.getByTestId("control-team-creation"));
    fireEvent.change(screen.getByTestId("control-hot-update-channel"), {
      target: { value: "canary" },
    });
    fireEvent.change(screen.getByTestId("control-min-coverage"), { target: { value: "97" } });
    fireEvent.change(screen.getByTestId("control-max-runs"), { target: { value: "35" } });
    fireEvent.click(screen.getByTestId("control-save-btn"));
    expect(await screen.findByTestId("ops-feedback-banner")).toHaveTextContent(
      "平台运行控制配置已保存",
    );
    fireEvent.click(screen.getByTestId("ops-toggle-sidecar-metrics"));
    expect(await screen.findByText("F-03")).toBeInTheDocument();

    // 2. App 集群 tab
    fireEvent.click(screen.getByTestId("ops-tab-App 集群"));
    expect(screen.getByTestId("ops-app-cluster")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("ops-app-star-bff"));
    fireEvent.click(screen.getAllByRole("button", { name: "管理" })[0]);
    fireEvent.change(screen.getByTestId("ops-canary-target-version"), {
      target: { value: "" },
    });
    fireEvent.change(screen.getByTestId("ops-rollback-reason-input"), {
      target: { value: "" },
    });
    fireEvent.click(screen.getByTestId("ops-trigger-canary-btn"));
    await waitFor(() =>
      expect(screen.getByTestId("ops-feedback-banner")).toHaveTextContent("灰度流量已更新为 10%"),
    );
    fireEvent.click(screen.getByTestId("ops-rollback-btn"));
    await waitFor(() =>
      expect(screen.getByTestId("ops-feedback-banner")).toHaveTextContent("已执行立即回滚"),
    );
    fireEvent.change(screen.getByTestId("ops-canary-target-version"), {
      target: { value: "0.4.1" },
    });
    fireEvent.click(screen.getByTestId("ops-canary-step-60"));
    fireEvent.change(screen.getByTestId("ops-canary-weight-slider"), {
      target: { value: "45" },
    });
    fireEvent.change(screen.getByTestId("ops-rollback-reason-input"), {
      target: { value: "canary test" },
    });
    fireEvent.click(screen.getByTestId("ops-trigger-canary-btn"));
    await waitFor(() =>
      expect(screen.getByTestId("ops-feedback-banner")).toHaveTextContent("灰度流量已更新为 45%"),
    );
    fireEvent.click(screen.getByTestId("ops-rollback-btn"));
    await waitFor(() =>
      expect(screen.getByTestId("ops-feedback-banner")).toHaveTextContent("已执行立即回滚"),
    );
    fireEvent.click(screen.getAllByRole("button", { name: "回滚" })[0]);
    await waitFor(() =>
      expect(screen.getByTestId("ops-feedback-banner")).toHaveTextContent("已回滚至"),
    );
    fireEvent.click(screen.getByTestId("ops-toggle-sidecar-cluster"));
    expect(screen.getByTestId("cluster-canary-slider")).toBeInTheDocument();

    // 3. 租户 tab
    fireEvent.click(screen.getByTestId("ops-tab-租户"));
    fireEvent.click(screen.getByTestId("tenant-edit-quota-ten-physis"));
    fireEvent.click(screen.getByRole("button", { name: "取消" }));
    expect(screen.queryByTestId("tenant-quota-editor")).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId("tenant-edit-quota-ten-physis"));
    fireEvent.change(screen.getByTestId("tenant-quota-runs-input"), { target: { value: "30" } });
    fireEvent.change(screen.getByTestId("tenant-quota-storage-input"), { target: { value: "300" } });
    fireEvent.click(screen.getByTestId("tenant-quota-save-btn"));
    await waitFor(() =>
      expect(screen.getByTestId("ops-feedback-banner")).toHaveTextContent("租户配额已更新"),
    );
    fireEvent.click(screen.getByTestId("tenant-toggle-status-ten-stargate"));
    await waitFor(() =>
      expect(screen.getByTestId("ops-feedback-banner")).toHaveTextContent("状态已切换"),
    );

    // 4. 用户与权限 tab
    fireEvent.click(screen.getByTestId("ops-tab-用户与权限"));
    expect(screen.getByTestId("ops-superadmin-protection-banner")).toHaveTextContent(
      "lidian727@gmail.com",
    );

    // Trigger 409 anti-lockout feedback on primary super-admin
    fireEvent.click(screen.getByTestId("user-operator-btn-usr-superadmin-lidian727"));
    await waitFor(() =>
      expect(screen.getByTestId("ops-feedback-banner")).toHaveTextContent("LAST_OPERATOR_PROTECTED"),
    );
    fireEvent.click(screen.getByTestId("user-status-btn-usr-superadmin-lidian727"));
    await waitFor(() =>
      expect(screen.getByTestId("ops-feedback-banner")).toHaveTextContent(
        "PRIMARY_SUPER_ADMIN_PROTECTED",
      ),
    );

    // Confirmation cancel + confirm for grant & revoke
    fireEvent.click(screen.getByTestId("user-operator-btn-usr-ulysses"));
    expect(screen.getByTestId("user-operator-confirm")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "取消" }));
    expect(screen.queryByTestId("user-operator-confirm")).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId("user-operator-btn-usr-ulysses"));
    fireEvent.click(screen.getByTestId("user-operator-confirm-btn"));
    await waitFor(() =>
      expect(screen.getByTestId("ops-feedback-banner")).toHaveTextContent("已授予"),
    );

    fireEvent.click(screen.getByTestId("user-operator-btn-usr-lin"));
    fireEvent.click(screen.getByTestId("user-operator-confirm-btn"));
    await waitFor(() =>
      expect(screen.getByTestId("ops-feedback-banner")).toHaveTextContent("已撤销"),
    );

    fireEvent.click(screen.getByTestId("user-status-btn-usr-lin"));
    await waitFor(() =>
      expect(screen.getByTestId("ops-feedback-banner")).toHaveTextContent("状态已更新"),
    );

    // 5. 审计 tab
    fireEvent.click(screen.getByTestId("ops-tab-审计"));
    expect(screen.getByTestId("ops-audit-trail")).toHaveTextContent("Seeded audit entry");
    expect(screen.getByTestId("ops-edge-audit-events")).toHaveTextContent("restart_service");
    fireEvent.click(screen.getByTestId("ops-toggle-sidecar-docs"));
    expect(await screen.findByText("F-04")).toBeInTheDocument();

    // Refresh works cleanly
    const callsBeforeRefresh = fetchMock.mock.calls.length;
    fireEvent.click(screen.getByTestId("ops-refresh-btn"));
    await waitFor(() => expect(fetchMock.mock.calls.length).toBeGreaterThan(callsBeforeRefresh));
    await waitFor(() =>
      expect(screen.getByTestId("ops-edge-status")).toHaveTextContent("云端边缘: 健康"),
    );
  });

  it("handles empty audit state, degraded edge health, mutation network/500 failure, and auth session revocation", async () => {
    setSessionToken(
      makeClientJwt({
        sub: "usr-op",
        user_id: "usr-op",
        roles: ["platform_operator"],
        platform_operator: true,
      }),
      { autoLogin: true },
    );

    const emptySnapshot = buildSnapshot({
      operator: {
        actorId: "usr-op",
        email: null,
        roles: ["platform_operator"],
        platformOperator: true,
        verificationSource: "platform_operator_grant",
        isPrimarySuperAdmin: false,
      },
      auditTrail: [],
    });

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.startsWith("/api/ops/super-admin")) {
        if (init?.method === "POST") {
          const body = JSON.parse(String(init.body)) as Record<string, unknown>;
          if (body.action === "update_platform_controls") {
            return new Response(JSON.stringify({ message: "server error" }), { status: 500 });
          }
          if (body.action === "toggle_tenant_status") {
            throw "non-error-failure";
          }
          throw new Error("socket closed");
        }
        return new Response(JSON.stringify(emptySnapshot), { status: 200 });
      }
      if (url === "/api/ops") {
        return new Response(JSON.stringify({ error: "FORBIDDEN" }), { status: 403 });
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });

    renderWithProviders();
    expect(await screen.findByTestId("ops-page")).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByTestId("ops-edge-status")).toHaveTextContent("云端边缘: FORBIDDEN (403)"),
    );

    // 500 mutation without error field
    fireEvent.click(screen.getByTestId("control-save-btn"));
    expect(await screen.findByTestId("ops-feedback-banner")).toHaveTextContent("HTTP_500");

    // Failed quota mutation keeps quota editor open (tests if (ok) false branch)
    fireEvent.click(screen.getByTestId("ops-tab-租户"));
    fireEvent.click(screen.getByTestId("tenant-edit-quota-ten-physis"));
    fireEvent.click(screen.getByTestId("tenant-quota-save-btn"));
    expect(await screen.findByTestId("ops-feedback-banner")).toHaveTextContent("socket closed");
    expect(screen.getByTestId("tenant-quota-editor")).toBeInTheDocument();

    // Empty audit state + missing edgeOverview
    fireEvent.click(screen.getByTestId("ops-tab-审计"));
    expect(screen.getByTestId("ops-audit-trail")).toHaveTextContent("暂无超级管理员变更记录");
    expect(screen.getByTestId("ops-edge-audit-events")).toHaveTextContent("暂无边缘运维动作事件");

    // Non-Error exception during mutation
    fireEvent.click(screen.getByTestId("ops-tab-租户"));
    fireEvent.click(screen.getByTestId("tenant-toggle-status-ten-physis"));
    expect(await screen.findByTestId("ops-feedback-banner")).toHaveTextContent("请求失败");

    // Clearing session transitions immediately via subscription to unauthenticated gate
    act(() => {
      clearSession();
    });
    expect(await screen.findByTestId("ops-unauthenticated")).toBeInTheDocument();
  });

  it("handles mutation click after session loss and non-reason audit entries", async () => {
    setSessionToken(
      makeClientJwt({ email: "lidian727@gmail.com", auth_provider: "google" }),
      { autoLogin: true },
    );

    const noReasonSnapshot = buildSnapshot({
      auditTrail: [
        {
          id: "aud-no-reason",
          actorId: "usr-op",
          actorEmail: null,
          verificationSource: "platform_operator_grant",
          action: "toggle_tenant_status",
          target: "ten-physis",
          summary: "Suspended tenant",
          createdAt: "2026-12-23T02:00:00.000Z",
        },
      ],
    });

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.startsWith("/api/ops/super-admin")) {
        return new Response(JSON.stringify(noReasonSnapshot), { status: 200 });
      }
      if (url === "/api/ops") {
        return new Response(
          JSON.stringify({
            health: {
              status: "degraded",
              checkedAt: "2026-12-23T00:00:00.000Z",
              services: [
                {
                  name: "agent-harness",
                  status: "degraded",
                  region: "local",
                  uptimeSec: 12,
                  activeWorkers: 0,
                },
              ],
            },
            auditEvents: [
              {
                id: "edge-no-reason",
                actorId: "usr-op",
                action: "drain_worker",
                target: "w-1",
                status: "completed",
                roles: ["platform_operator"],
                platformOperator: true,
                createdAt: "2026-12-23T01:00:00.000Z",
                createdAtMs: 1,
              },
            ],
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });

    renderWithProviders();
    expect(await screen.findByTestId("ops-page")).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByTestId("ops-edge-status")).toHaveTextContent("云端边缘: 降级"),
    );

    fireEvent.click(screen.getByTestId("ops-tab-审计"));
    expect(screen.getByTestId("ops-audit-trail")).toHaveTextContent("Suspended tenant");
    expect(screen.getByTestId("ops-edge-audit-events")).toHaveTextContent("drain_worker → w-1");

    // Simulate token removal without firing storage event, then trigger mutation
    window.localStorage.removeItem("star.access_token");
    fireEvent.click(screen.getByTestId("ops-tab-租户"));
    fireEvent.click(screen.getByTestId("tenant-toggle-status-ten-physis"));
    expect(await screen.findByTestId("ops-unauthenticated")).toBeInTheDocument();
  });
});
