// SPDX-License-Identifier: MIT OR Apache-2.0
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { server } from "@/mocks/server";
import { clearSession, setSessionToken } from "@/lib/auth";
import {
  _resetRegressionStoreForTests,
  createRegressionCase,
  deleteRegressionCase,
  getRegressionLedgerSnapshot,
  recordRegressionRun,
  resetIsolatedFixtures,
  updateRegressionCase,
} from "@/lib/regression/store";
import QaPage from "../page";

function makeClientTestJwt(actorId = "qa-tester-1"): string {
  const b64u = (obj: Record<string, unknown>) =>
    Buffer.from(JSON.stringify(obj), "utf8").toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const header = b64u({ alg: "HS256", typ: "JWT" });
  const payload = b64u({
    sub: actorId,
    user_id: actorId,
    tenant_id: "tenant-user-1",
    roles: ["member"],
    scope: "worktree:read worktree:write",
    email: `${actorId}@star.local`,
    iat: now,
    exp: now + 3600,
  });
  return `${header}.${payload}.client-test-sig`;
}

function installStatefulRegressionHandlers(actorId = "qa-tester-1") {
  server.use(
    http.get("/api/regression-project", () => {
      const snap = getRegressionLedgerSnapshot(actorId);
      return HttpResponse.json({
        project: snap.project,
        summary: snap.summary,
        coverageGate: snap.coverageGate,
        cases: snap.cases,
        runs: snap.runs,
        fixtures: snap.fixtures,
        anomalies: snap.anomalies,
      });
    }),
    http.post("/api/regression-project", async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>;
      if (body.action === "reset_fixtures") {
        const res = resetIsolatedFixtures(actorId);
        return HttpResponse.json({ ok: true, action: "reset_fixtures", ...res });
      }
      const created = createRegressionCase(actorId, {
        layer: body.layer as "UT" | "IT" | "ST" | "E2E",
        domain: String(body.domain ?? ""),
        title: String(body.title ?? ""),
        targetPath: String(body.targetPath ?? ""),
        expectedInvariant: String(body.expectedInvariant ?? ""),
        priority: (body.priority as "P0" | "P1" | "P2" | "P3") ?? "P1",
      });
      return HttpResponse.json(created, { status: 201 });
    }),
    http.post("/api/regression-project/runs", async ({ request }) => {
      const body = (await request.json()) as {
        layer?: "UT" | "IT" | "ST" | "E2E" | "FULL";
        simulateFailureCaseId?: string;
      };
      const result = recordRegressionRun(actorId, body);
      if (!result.ok) {
        return HttpResponse.json(
          { error: result.error, message: result.message },
          { status: 400 },
        );
      }
      return HttpResponse.json(
        {
          run: result.run,
          coverageGate: result.coverageGate,
          summary: result.summary,
        },
        { status: 201 },
      );
    }),
    http.patch("/api/regression-project/cases/:id", async ({ params, request }) => {
      const body = (await request.json()) as { status?: "passing" | "failing" | "flaky" | "quarantined" };
      const res = updateRegressionCase(actorId, String(params.id), {
        status: body.status,
      });
      if (!res.found) {
        return HttpResponse.json({ error: "NOT_FOUND" }, { status: 404 });
      }
      return HttpResponse.json({
        case: res.case,
        summary: res.summary,
        coverageGate: res.coverageGate,
      });
    }),
    http.delete("/api/regression-project/cases/:id", ({ params }) => {
      const res = deleteRegressionCase(actorId, String(params.id));
      if (res.status === "not_found") {
        return HttpResponse.json({ error: "NOT_FOUND" }, { status: 404 });
      }
      if (res.status === "baseline_protected") {
        return HttpResponse.json({ error: "BASELINE_PROTECTED" }, { status: 409 });
      }
      return HttpResponse.json({
        ok: true,
        deletedId: res.deletedId,
        summary: res.summary,
        coverageGate: res.coverageGate,
      });
    }),
  );
}

describe("/qa Dedicated Regression Testing Project UI", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    clearSession();
    _resetRegressionStoreForTests();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("shows fail-closed auth gate linking to /login?next=/qa when unauthenticated and reacts to login", async () => {
    installStatefulRegressionHandlers("qa-tester-1");
    render(<QaPage />);

    const unauth = await screen.findByTestId("qa-unauthenticated");
    expect(unauth).toBeInTheDocument();
    expect(screen.getByTestId("qa-isolation-banner")).toHaveTextContent("prj-regression-qa");
    expect(screen.getByTestId("qa-login-link")).toHaveAttribute("href", "/login?next=/qa");

    // Sign in -> reactive session listener fetches isolated snapshot
    act(() => {
      setSessionToken(makeClientTestJwt("qa-tester-1"));
    });

    expect(await screen.findByTestId("qa-kpi-strip")).toBeInTheDocument();
    expect(screen.getByTestId("qa-kpi-gate")).toHaveTextContent("PASS >= 95%");
  });

  it("handles API 401 and load errors with retry recovery", async () => {
    setSessionToken(makeClientTestJwt("qa-err"));

    // First: network error -> retry -> 500 JSON error -> retry -> 401 -> auth gate
    let attempt = 0;
    server.use(
      http.get("/api/regression-project", () => {
        attempt += 1;
        if (attempt === 1) return HttpResponse.error();
        if (attempt === 2) {
          return HttpResponse.json({ message: "ledger busy" }, { status: 500 });
        }
        if (attempt === 3) {
          return HttpResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
        }
        const snap = getRegressionLedgerSnapshot("qa-err");
        return HttpResponse.json(snap);
      }),
    );

    render(<QaPage />);
    expect(await screen.findByTestId("qa-load-error")).toHaveTextContent(
      "无法连接服务端",
    );

    fireEvent.click(screen.getByTestId("qa-retry-btn"));
    expect(await screen.findByTestId("qa-load-error")).toHaveTextContent("ledger busy");

    fireEvent.click(screen.getByTestId("qa-retry-btn"));
    expect(await screen.findByTestId("qa-unauthenticated")).toBeInTheDocument();
  });

  it("supports full 5-tab QA workflow: overview, cases CRUD/filters, runs, fixtures reset, and anomalies", async () => {
    setSessionToken(makeClientTestJwt("qa-tester-1"));
    installStatefulRegressionHandlers("qa-tester-1");

    render(<QaPage />);
    await screen.findByTestId("qa-kpi-strip");

    // 1. Overview tab: 4-layer V-Model matrix + CLI reference + quick run button
    expect(screen.getByTestId("qa-vmodel-matrix")).toBeInTheDocument();
    expect(screen.getByTestId("qa-layer-card-UT")).toHaveTextContent("PASS");
    expect(screen.getByTestId("qa-cli-reference")).toHaveTextContent("npm run test:coverage");
    expect(screen.getByTestId("qa-cli-reference")).toHaveTextContent("npm run test:st");
    expect(screen.getByTestId("qa-cli-reference")).toHaveTextContent("npm run test:v-model:95");
    expect(screen.getByTestId("qa-cli-reference")).toHaveTextContent("cargo llvm-cov");

    fireEvent.click(screen.getByTestId("qa-quick-full-run-btn"));
    expect(await screen.findByTestId("qa-action-feedback")).toHaveTextContent("门禁 PASS");

    fireEvent.click(screen.getByTestId("qa-refresh-btn"));
    await waitFor(() => expect(screen.getByTestId("qa-kpi-gate")).toHaveTextContent("PASS >= 95%"));

    // 2. Cases tab: filter, create, toggle status, delete custom case
    fireEvent.click(screen.getByTestId("qa-tab-cases"));
    expect(screen.getByTestId("qa-panel-cases")).toBeInTheDocument();
    expect(screen.queryByTestId("qa-case-delete-case-base-ut-reg")).toBeNull();

    // Filter by layer and empty search
    fireEvent.change(screen.getByTestId("qa-cases-layer-filter"), { target: { value: "UT" } });
    expect(screen.getByTestId("qa-case-row-case-base-ut-reg")).toBeInTheDocument();
    expect(screen.queryByTestId("qa-case-row-case-base-it-auth")).toBeNull();

    // Reset layer filter to ALL before searching FEISHU-20029 (IT case)
    fireEvent.change(screen.getByTestId("qa-cases-layer-filter"), { target: { value: "ALL" } });
    fireEvent.change(screen.getByTestId("qa-cases-search"), { target: { value: "FEISHU-20029" } });
    expect(screen.getByTestId("qa-case-row-case-base-it-feishu")).toBeInTheDocument();
    expect(screen.queryByTestId("qa-case-row-case-base-ut-reg")).toBeNull();

    fireEvent.change(screen.getByTestId("qa-cases-search"), { target: { value: "not-matching-anything" } });
    expect(screen.getByTestId("qa-cases-empty")).toBeInTheDocument();

    fireEvent.change(screen.getByTestId("qa-cases-search"), { target: { value: "" } });
    fireEvent.change(screen.getByTestId("qa-cases-status-filter"), { target: { value: "failing" } });
    expect(screen.getByTestId("qa-cases-empty")).toBeInTheDocument();
    fireEvent.change(screen.getByTestId("qa-cases-status-filter"), { target: { value: "ALL" } });

    // Create new regression case
    fireEvent.change(screen.getByTestId("qa-create-layer"), { target: { value: "IT" } });
    fireEvent.change(screen.getByTestId("qa-create-priority"), { target: { value: "P0" } });
    fireEvent.change(screen.getByTestId("qa-create-domain"), { target: { value: "qa-e2e-domain" } });
    fireEvent.change(screen.getByTestId("qa-create-target-path"), {
      target: { value: "frontend/src/lib/regression/__tests__/custom-ui.test.ts" },
    });
    fireEvent.change(screen.getByTestId("qa-create-title"), {
      target: { value: "UI 新建隔离测试用例" },
    });
    fireEvent.change(screen.getByTestId("qa-create-invariant"), {
      target: { value: "严禁污染生产数据" },
    });
    fireEvent.submit(screen.getByTestId("qa-create-case-form"));

    expect(await screen.findByText("UI 新建隔离测试用例")).toBeInTheDocument();
    const createdRow = screen.getByText("UI 新建隔离测试用例").closest("[data-testid^='qa-case-row-']");
    const createdId = createdRow!.getAttribute("data-testid")!.replace("qa-case-row-", "");

    // Toggle custom case to failing -> gate KPI shows BLOCKED < 95%
    fireEvent.change(screen.getByTestId(`qa-case-status-${createdId}`), {
      target: { value: "failing" },
    });
    await waitFor(() =>
      expect(screen.getByTestId("qa-kpi-gate")).toHaveTextContent("BLOCKED < 95%"),
    );

    // Toggle back to passing -> gate recovers
    fireEvent.change(screen.getByTestId(`qa-case-status-${createdId}`), {
      target: { value: "passing" },
    });
    await waitFor(() =>
      expect(screen.getByTestId("qa-kpi-gate")).toHaveTextContent("PASS >= 95%"),
    );

    // Delete custom case
    fireEvent.click(screen.getByTestId(`qa-case-delete-${createdId}`));
    await waitFor(() => expect(screen.queryByText("UI 新建隔离测试用例")).toBeNull());

    // 3. Runs tab: trigger simulated failure run & clean run
    fireEvent.click(screen.getByTestId("qa-tab-runs"));
    expect(screen.getByTestId("qa-runs-table")).toBeInTheDocument();

    fireEvent.change(screen.getByTestId("qa-run-layer-select"), { target: { value: "IT" } });
    fireEvent.change(screen.getByTestId("qa-run-sim-select"), {
      target: { value: "case-base-it-feishu" },
    });
    fireEvent.click(screen.getByTestId("qa-trigger-run-btn"));
    expect(await screen.findByTestId("qa-action-feedback")).toHaveTextContent("BLOCKED");
    expect(screen.getByTestId("qa-kpi-gate")).toHaveTextContent("BLOCKED < 95%");

    // Clean run clears simulated failure gate block
    fireEvent.change(screen.getByTestId("qa-run-layer-select"), { target: { value: "FULL" } });
    fireEvent.change(screen.getByTestId("qa-run-sim-select"), { target: { value: "" } });
    fireEvent.click(screen.getByTestId("qa-trigger-run-btn"));
    expect(await screen.findByTestId("qa-action-feedback")).toHaveTextContent("PASS");

    // 4. Fixtures tab: inspect & reset isolated fixtures
    fireEvent.click(screen.getByTestId("qa-tab-fixtures"));
    expect(screen.getByTestId("qa-isolation-checks")).toHaveTextContent("productionWriteBlocked=true");
    expect(screen.getByTestId("qa-fixtures-list")).toHaveTextContent("wt-reg-sandbox");

    fireEvent.click(screen.getByTestId("qa-reset-fixtures-btn"));
    expect(await screen.findByTestId("qa-reset-status")).toHaveTextContent("ws-regression-qa");
    expect(screen.getByTestId("qa-action-feedback")).toHaveTextContent("生产数据零变更");

    // 5. Anomalies tab: verify UAT-ANO-01..07 and FEISHU-20029
    fireEvent.click(screen.getByTestId("qa-tab-anomalies"));
    expect(screen.getByTestId("qa-anomaly-UAT-ANO-01")).toBeInTheDocument();
    expect(screen.getByTestId("qa-anomaly-UAT-ANO-07")).toBeInTheDocument();
    expect(screen.getByTestId("qa-anomaly-FEISHU-20029")).toHaveTextContent("GUARDED");

    // Flip FEISHU-20029 linked case to failing and verify anomaly status turns REGRESSION_DETECTED
    fireEvent.click(screen.getByTestId("qa-tab-cases"));
    fireEvent.change(screen.getByTestId("qa-case-status-case-base-it-feishu"), {
      target: { value: "failing" },
    });
    await waitFor(() =>
      expect(screen.getByTestId("qa-kpi-gate")).toHaveTextContent("BLOCKED < 95%"),
    );
    fireEvent.click(screen.getByTestId("qa-tab-anomalies"));
    expect(screen.getByTestId("qa-anomaly-FEISHU-20029")).toHaveTextContent("REGRESSION_DETECTED");
  });

  it("handles mutation error branches gracefully (400/500/network/401)", async () => {
    setSessionToken(makeClientTestJwt("qa-mut-err"));
    installStatefulRegressionHandlers("qa-mut-err");

    render(<QaPage />);
    await screen.findByTestId("qa-kpi-strip");

    // Override POST/PATCH/DELETE/runs to fail
    server.use(
      http.post("/api/regression-project", async ({ request }) => {
        const body = (await request.json()) as { action?: string };
        if (body.action === "reset_fixtures") {
          return HttpResponse.json({ message: "reset denied" }, { status: 500 });
        }
        return HttpResponse.json({ message: "unsafe domain rejected" }, { status: 400 });
      }),
      http.post("/api/regression-project/runs", () => HttpResponse.error()),
      http.patch("/api/regression-project/cases/:id", () =>
        HttpResponse.json({ message: "patch failed" }, { status: 500 }),
      ),
      http.delete("/api/regression-project/cases/:id", () => HttpResponse.error()),
    );

    // Run network error on overview
    fireEvent.click(screen.getByTestId("qa-quick-full-run-btn"));
    expect(await screen.findByTestId("qa-action-feedback")).toHaveTextContent("无法连接服务端");

    // Fixtures reset 500 error
    fireEvent.click(screen.getByTestId("qa-tab-fixtures"));
    fireEvent.click(screen.getByTestId("qa-reset-fixtures-btn"));
    expect(await screen.findByTestId("qa-action-feedback")).toHaveTextContent("reset denied");

    // Cases create 400 error + PATCH 500 error
    fireEvent.click(screen.getByTestId("qa-tab-cases"));
    fireEvent.change(screen.getByTestId("qa-create-domain"), { target: { value: "bad" } });
    fireEvent.change(screen.getByTestId("qa-create-target-path"), { target: { value: "a.ts" } });
    fireEvent.change(screen.getByTestId("qa-create-title"), { target: { value: "t" } });
    fireEvent.change(screen.getByTestId("qa-create-invariant"), { target: { value: "i" } });
    fireEvent.submit(screen.getByTestId("qa-create-case-form"));
    expect(await screen.findByTestId("qa-create-error")).toHaveTextContent("unsafe domain rejected");

    fireEvent.change(screen.getByTestId("qa-case-status-case-base-ut-reg"), {
      target: { value: "failing" },
    });
    expect(await screen.findByTestId("qa-action-feedback")).toHaveTextContent("patch failed");

    // Runs tab empty state when no runs yet
    fireEvent.click(screen.getByTestId("qa-tab-runs"));
    expect(screen.getByTestId("qa-runs-empty")).toBeInTheDocument();

    // 401 on run trigger transitions to auth gate
    server.use(
      http.post("/api/regression-project/runs", () =>
        HttpResponse.json({ error: "UNAUTHORIZED" }, { status: 401 }),
      ),
    );
    fireEvent.click(screen.getByTestId("qa-trigger-run-btn"));
    expect(await screen.findByTestId("qa-unauthenticated")).toBeInTheDocument();
  });

  it("handles 401 responses on create, patch, delete, and fixture reset mutations", async () => {
    setSessionToken(makeClientTestJwt("qa-401-mut"));
    // Seed one custom case so delete button is present
    const seeded = createRegressionCase("qa-401-mut", {
      layer: "UT",
      domain: "qa-del",
      title: "Custom Delete Target",
      targetPath: "frontend/src/lib/regression/__tests__/del.test.ts",
      expectedInvariant: "deletable custom case",
      priority: "P2",
    });
    installStatefulRegressionHandlers("qa-401-mut");

    const { unmount } = render(<QaPage />);
    await screen.findByTestId("qa-kpi-strip");

    // Delete failure (500) branch
    server.use(
      http.delete("/api/regression-project/cases/:id", () =>
        HttpResponse.json({ message: "delete blocked" }, { status: 500 }),
      ),
    );
    fireEvent.click(screen.getByTestId("qa-tab-cases"));
    fireEvent.click(screen.getByTestId(`qa-case-delete-${seeded.case.id}`));
    expect(await screen.findByTestId("qa-action-feedback")).toHaveTextContent("delete blocked");

    // 401 on delete -> auth gate
    server.use(
      http.delete("/api/regression-project/cases/:id", () =>
        HttpResponse.json({ error: "UNAUTHORIZED" }, { status: 401 }),
      ),
    );
    fireEvent.click(screen.getByTestId(`qa-case-delete-${seeded.case.id}`));
    expect(await screen.findByTestId("qa-unauthenticated")).toBeInTheDocument();
    unmount();

    // 401 on PATCH
    installStatefulRegressionHandlers("qa-401-mut");
    render(<QaPage />);
    await screen.findByTestId("qa-kpi-strip");
    server.use(
      http.patch("/api/regression-project/cases/:id", () =>
        HttpResponse.json({ error: "UNAUTHORIZED" }, { status: 401 }),
      ),
    );
    fireEvent.click(screen.getByTestId("qa-tab-cases"));
    fireEvent.change(screen.getByTestId("qa-case-status-case-base-ut-reg"), {
      target: { value: "failing" },
    });
    expect(await screen.findByTestId("qa-unauthenticated")).toBeInTheDocument();
    cleanup();

    // 401 on POST create and reset_fixtures
    installStatefulRegressionHandlers("qa-401-mut");
    render(<QaPage />);
    await screen.findByTestId("qa-kpi-strip");
    server.use(
      http.post("/api/regression-project", () =>
        HttpResponse.json({ error: "UNAUTHORIZED" }, { status: 401 }),
      ),
    );
    fireEvent.click(screen.getByTestId("qa-tab-cases"));
    fireEvent.change(screen.getByTestId("qa-create-domain"), { target: { value: "d" } });
    fireEvent.change(screen.getByTestId("qa-create-target-path"), { target: { value: "a.ts" } });
    fireEvent.change(screen.getByTestId("qa-create-title"), { target: { value: "t" } });
    fireEvent.change(screen.getByTestId("qa-create-invariant"), { target: { value: "i" } });
    fireEvent.submit(screen.getByTestId("qa-create-case-form"));
    expect(await screen.findByTestId("qa-unauthenticated")).toBeInTheDocument();
    cleanup();

    installStatefulRegressionHandlers("qa-401-mut");
    render(<QaPage />);
    await screen.findByTestId("qa-kpi-strip");
    server.use(
      http.post("/api/regression-project", () =>
        HttpResponse.json({ error: "UNAUTHORIZED" }, { status: 401 }),
      ),
    );
    fireEvent.click(screen.getByTestId("qa-tab-fixtures"));
    fireEvent.click(screen.getByTestId("qa-reset-fixtures-btn"));
    expect(await screen.findByTestId("qa-unauthenticated")).toBeInTheDocument();
  });
});
