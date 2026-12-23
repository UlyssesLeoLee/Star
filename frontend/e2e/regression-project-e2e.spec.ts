// SPDX-License-Identifier: MIT OR Apache-2.0
// Playwright E2E Spec for Dedicated Isolated Regression Testing Project & /qa Portal (WBS N20).

import crypto from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { installUatApiMocks } from "./mocks/uatMockHarness";

function getSigningSecret(): string {
  const configured = process.env.STAR_SESSION_SECRET?.trim();
  if (configured) return configured;
  return crypto
    .createHash("sha256")
    .update("STAR:star-local-dev-session-secret")
    .digest("hex");
}

function mintTestJwt(userId = "e2e-qa-operator"): string {
  const b64u = (obj: Record<string, unknown>) =>
    Buffer.from(JSON.stringify(obj), "utf8").toString("base64url");
  const nowSec = Math.floor(Date.now() / 1000);
  const header = b64u({ alg: "HS256", typ: "JWT" });
  const payload = b64u({
    sub: userId,
    user_id: userId,
    tenant_id: "tenant-e2e-isolated",
    email: `${userId}@star.local`,
    roles: ["tenant_admin", "user"],
    scope: "worktree:read worktree:write",
    iat: nowSec,
    exp: nowSec + 3600,
  });
  const sig = crypto
    .createHmac("sha256", getSigningSecret())
    .update(`${header}.${payload}`)
    .digest("base64url");
  return `${header}.${payload}.${sig}`;
}

async function seedAuthSession(page: Page, baseURL: string, jwt: string): Promise<void> {
  // Mock /api/v1/* Rust backend routes so unrelated mount probes (e.g. UserMenu adminStatus)
  // never receive 401 and call clearSession(), while keeping /api/regression-project/* real.
  await installUatApiMocks(page);

  const origin = new URL(baseURL);
  const expMs = String(Date.now() + 7 * 24 * 60 * 60 * 1000);

  await page.context().addCookies([
    {
      name: "star_session",
      value: jwt,
      domain: origin.hostname,
      path: "/",
      httpOnly: true,
      secure: origin.protocol === "https:",
      sameSite: "Lax",
    },
    {
      name: "star_auth_exp",
      value: expMs,
      domain: origin.hostname,
      path: "/",
      httpOnly: false,
      secure: origin.protocol === "https:",
      sameSite: "Lax",
    },
  ]);

  await page.addInitScript((token: string) => {
    const expiresAtMs = Date.now() + 7 * 24 * 60 * 60 * 1000;
    window.localStorage.setItem("star.access_token", token);
    window.localStorage.setItem(
      "star.auth.auto_login",
      JSON.stringify({ enabled: true, retentionDays: 7, expiresAtMs }),
    );
    window.sessionStorage.setItem("star.auth.tab_session", "1");
    window.localStorage.setItem("star:onboarding-completed", "skipped");
    window.localStorage.setItem("star_onboarding_dismissed", "1");
  }, jwt);
}

async function assertNoHorizontalOverflow(page: Page) {
  const metrics = await page.evaluate(() => ({
    docScrollWidth: document.documentElement.scrollWidth,
    bodyScrollWidth: document.body.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(metrics.docScrollWidth).toBeLessThanOrEqual(metrics.innerWidth);
  expect(metrics.bodyScrollWidth).toBeLessThanOrEqual(metrics.innerWidth);
}

test.describe("WBS N20: Isolated Regression Testing Project & /qa Portal E2E", () => {
  test("enforces unauthenticated barriers at middleware, UI gate, and API routes", async ({
    page,
    request,
    baseURL,
  }) => {
    // 1. Fail-closed API routes reject unauthenticated requests with 401
    expect((await request.get("/api/regression-project")).status()).toBe(401);
    expect(
      (
        await request.post("/api/regression-project", {
          data: { action: "reset_fixtures" },
        })
      ).status(),
    ).toBe(401);
    expect(
      (
        await request.post("/api/regression-project/runs", {
          data: { layer: "FULL" },
        })
      ).status(),
    ).toBe(401);
    expect(
      (
        await request.patch("/api/regression-project/cases/reg-ut-coverage-95", {
          data: { status: "passing" },
        })
      ).status(),
    ).toBe(401);
    expect(
      (await request.delete("/api/regression-project/cases/reg-ut-coverage-95")).status(),
    ).toBe(401);

    // 2. Proxy redirects unauthenticated navigation to /login?next=%2Fqa
    await page.goto("/qa", { waitUntil: "domcontentloaded" });
    await expect(page).toHaveURL(/\/login\?next=%2Fqa/);

    // 3. With middleware cookie only (no client localStorage session), root AuthGate fails closed -> /login?next=%2Fqa
    const origin = new URL(baseURL ?? "http://localhost:3120");
    await page.context().addCookies([
      {
        name: "star_auth_exp",
        value: String(Date.now() + 3600_000),
        domain: origin.hostname,
        path: "/",
        httpOnly: false,
        sameSite: "Lax",
      },
    ]);
    await page.goto("/qa", { waitUntil: "domcontentloaded" });
    await expect(page).toHaveURL(/\/login\?next=%2Fqa/);
  });

  test("executes full 5-tab QA workflow on Desktop (1440x900) and Mobile (390x844) with zero console errors or overflow", async ({
    page,
    baseURL,
  }) => {
    test.setTimeout(60_000);
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    const jwt = mintTestJwt(`e2e-qa-${Date.now()}`);
    await seedAuthSession(page, baseURL ?? "http://localhost:3120", jwt);

    // Desktop 1440x900
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/qa", { waitUntil: "domcontentloaded" });

    await expect(page.getByTestId("qa-isolation-banner")).toBeVisible();
    await expect(page.getByTestId("qa-isolation-banner")).toContainText("prj-regression-qa");
    await expect(page.getByTestId("qa-isolation-banner")).toContainText("REGQA");
    await expect(page.getByTestId("qa-isolation-banner")).toContainText("ws-regression-qa");
    await expect(page.getByTestId("qa-isolation-banner")).toContainText("STRICT_ISOLATED");

    await expect(page.getByTestId("qa-kpi-strip")).toBeVisible();
    await expect(page.getByTestId("qa-kpi-gate")).toContainText("PASS >= 95%");
    await assertNoHorizontalOverflow(page);

    // Tab 1: Overview
    await expect(page.getByTestId("qa-vmodel-matrix")).toBeVisible();
    await expect(page.getByTestId("qa-cli-reference")).toContainText("npm run test:v-model:95");

    // Tab 2: Cases — create a new regression case
    await page.getByTestId("qa-tab-cases").click();
    await expect(page.getByTestId("qa-create-case-form")).toBeVisible();
    await page.getByTestId("qa-create-layer").selectOption("IT");
    await page.getByTestId("qa-create-priority").selectOption("P0");
    await page.getByTestId("qa-create-domain").fill("e2e-regression-isolation");
    await page
      .getByTestId("qa-create-target-path")
      .fill("frontend/e2e/regression-project-e2e.spec.ts");
    await page.getByTestId("qa-create-title").fill("E2E 回归项目隔离验证用例");
    await page
      .getByTestId("qa-create-invariant")
      .fill("严格隔离夹具重置绝不修改任何生产表数据");
    await page.getByTestId("qa-create-submit-btn").click();
    const customRow = page
      .locator('[data-testid^="qa-case-row-"]')
      .filter({ hasText: "E2E 回归项目隔离验证用例" });
    await expect(customRow).toBeVisible();

    // Tab 3: Runs — trigger FULL regression run & verify >=95% gate badge
    await page.getByTestId("qa-tab-runs").click();
    await page.getByTestId("qa-run-layer-select").selectOption("FULL");
    await page.getByTestId("qa-trigger-run-btn").click();
    await expect(page.getByTestId("qa-runs-table")).toBeVisible();
    await expect(page.getByTestId("qa-runs-table")).toContainText("FULL");
    await expect(page.getByTestId("qa-runs-table")).toContainText("PASS");
    await expect(page.getByTestId("qa-kpi-gate")).toContainText("PASS >= 95%");

    // Tab 4: Fixtures — reset isolated fixtures
    await page.getByTestId("qa-tab-fixtures").click();
    await expect(page.getByTestId("qa-fixtures-list")).toContainText("wt-reg-sandbox");
    await page.getByTestId("qa-reset-fixtures-btn").click();
    await expect(page.getByTestId("qa-reset-status")).toContainText("ws-regression-qa");

    // Tab 5: Anomalies — verify UAT-ANO-01..07 & FEISHU-20029
    await page.getByTestId("qa-tab-anomalies").click();
    await expect(page.getByTestId("qa-anomaly-UAT-ANO-01")).toBeVisible();
    await expect(page.getByTestId("qa-anomaly-UAT-ANO-07")).toBeVisible();
    await expect(page.getByTestId("qa-anomaly-FEISHU-20029")).toContainText("GUARDED");

    // Clean up custom case so workspace ends tidy
    await page.getByTestId("qa-tab-cases").click();
    await customRow.locator('[data-testid^="qa-case-delete-"]').click();
    await expect(customRow).toHaveCount(0);

    // Mobile 390x844
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/qa", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("qa-kpi-strip")).toBeVisible();
    await assertNoHorizontalOverflow(page);

    await page.getByTestId("qa-tab-runs").click();
    await assertNoHorizontalOverflow(page);

    await page.getByTestId("qa-tab-fixtures").click();
    await assertNoHorizontalOverflow(page);

    expect(pageErrors, `Page errors: ${pageErrors.join("; ")}`).toEqual([]);
    expect(consoleErrors, `Console errors: ${consoleErrors.join("; ")}`).toEqual([]);
  });
});
