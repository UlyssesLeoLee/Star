// SPDX-License-Identifier: MIT OR Apache-2.0
// =====================================================================
// cross-module-collaboration-gate.spec.ts — Real-Browser Multi-Module
// Integration Test Gate (结合测试 E2E)
//
// Verifies end-to-end collaboration across 5 core STAR modules in one
// continuous Chromium session (real routes, real stores, real event bus):
//   CHAIN-1: ProjectSwitcher quick-create ("结合测试项目" / ITG) ->
//            /kanban create task card -> /canvas auto-synced node +
//            Canvas Inspector transition to "done" -> /delivery auto-scoped
//            to ITG with the completed task artifact already recorded!
//   CHAIN-2: /office create & edit Writer doc -> Sync to Task & Delivery ->
//            /kanban reflects new Office task card -> /delivery reflects
//            the Office delivery record -> Global ProjectSwitcher on /canvas
//            switches to a 2nd project ("切换验证项目" / SWP) and live-routes
//            the canvas URL & content!
// =====================================================================

import crypto from "node:crypto";
import { test, expect, type Page } from "@playwright/test";
import { installUatApiMocks } from "./mocks/uatMockHarness";

const DEFAULT_UAT_MOCK_SECRET = "star-uat-mock-session-secret-v1-deterministic";

function resolveGateToken(): string | null {
  const explicit = process.env.UAT_JWT?.trim();
  if (explicit) return explicit;
  const secret =
    process.env.STAR_SESSION_SECRET?.trim() ||
    (process.env.UAT_MOCK === "1" ? DEFAULT_UAT_MOCK_SECRET : "");
  if (!secret) return null;

  const now = Math.floor(Date.now() / 1000);
  const b64u = (obj: Record<string, unknown>) =>
    Buffer.from(JSON.stringify(obj)).toString("base64url");
  const header = b64u({ alg: "HS256", typ: "JWT" });
  const payload = b64u({
    sub: "cross-mod-user",
    user_id: "cross-mod-user",
    tenant_id: "cross-mod-tenant",
    email: "integration@star.local",
    role: "admin",
    roles: ["tenant_admin", "user"],
    auth_provider: "doubao-work",
    iat: now,
    exp: now + 3600,
  });
  const sig = crypto
    .createHmac("sha256", secret)
    .update(`${header}.${payload}`)
    .digest("base64url");
  return `${header}.${payload}.${sig}`;
}

async function seedIntegrationSession(page: Page, baseURL: string, token: string): Promise<void> {
  if (process.env.UAT_MOCK === "1") {
    await installUatApiMocks(page);
  }
  const origin = new URL(baseURL);
  const expMs = String(Date.now() + 7 * 24 * 60 * 60 * 1000);
  await page.context().addCookies([
    {
      name: "star_session",
      value: token,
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
  await page.addInitScript((jwt: string) => {
    try {
      const expiresAtMs = Date.now() + 7 * 24 * 60 * 60 * 1000;
      window.localStorage.setItem("star.access_token", jwt);
      window.localStorage.setItem(
        "star.auth.auto_login",
        JSON.stringify({ enabled: true, retentionDays: 7, expiresAtMs }),
      );
      window.sessionStorage.setItem("star.auth.tab_session", jwt);
      window.localStorage.setItem("star:onboarding-completed", "skipped");
      window.localStorage.setItem("star_onboarding_dismissed", "1");
    } catch {
      /* ignore */
    }
  }, token);
}

const GATE_TOKEN = resolveGateToken();

test.describe("STAR Cross-Module Collaboration Real-Browser Gate (结合测试)", () => {
  test.skip(!GATE_TOKEN, "Requires UAT_MOCK=1, STAR_SESSION_SECRET, or UAT_JWT");

  test("CHAIN-1 & CHAIN-2: ProjectSwitcher <-> Kanban <-> Canvas Inspector <-> Delivery <-> Office live end-to-end collaboration", async ({
    page,
    baseURL,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1366, height: 840 });
    await seedIntegrationSession(page, baseURL || "http://localhost:3000", GATE_TOKEN!);

    // ------------------------------------------------------------------
    // 1. /kanban -> Create project via global ProjectSwitcher & create task
    // ------------------------------------------------------------------
    await page.goto("/kanban", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("global-project-switcher-trigger")).toBeVisible({ timeout: 20_000 });

    await page.getByTestId("global-project-switcher-trigger").click();
    await page.getByTestId("global-project-switcher-quick-create-btn").click();
    await page.getByTestId("global-project-switcher-create-name").fill("结合测试项目");
    await page.getByTestId("global-project-switcher-create-key").fill("ITG");
    await page.getByTestId("global-project-switcher-create-submit").click();
    await expect(page.getByTestId("global-project-switcher-trigger")).toContainText("结合测试项目");

    await expect(page.getByTestId("kanban-create-title")).toBeVisible({ timeout: 10_000 });
    await page.getByTestId("kanban-create-title").fill("跨模块结合验收任务");
    await page.getByTestId("kanban-create-submit").click();
    await expect(page.getByText("跨模块结合验收任务").first()).toBeVisible({ timeout: 10_000 });

    // ------------------------------------------------------------------
    // 2. /canvas -> Auto-synced project & task node; complete task inside Inspector
    // ------------------------------------------------------------------
    await page.goto("/canvas", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("canvas-svg")).toBeVisible({ timeout: 20_000 });
    const taskNode = page
      .locator('[data-testid^="canvas-element-"]')
      .filter({ hasText: "跨模块结合验收任务" })
      .first();
    await expect(taskNode).toBeVisible({ timeout: 10_000 });
    const canvasUrlA = page.url();

    // Open Inspector, click task node, transition status directly to "done"
    const inspectorToggle = page.getByTestId("unified-toggle-inspector");
    if ((await inspectorToggle.getAttribute("aria-pressed")) !== "true") {
      await inspectorToggle.click();
    }
    await taskNode.click();
    const inspectorNode = page.getByTestId("inspector-selected-node");
    await expect(inspectorNode).toBeVisible({ timeout: 10_000 });
    await expect(inspectorNode).toContainText("跨模块结合验收任务");
    await inspectorNode.locator("select").first().selectOption("done");

    // ------------------------------------------------------------------
    // 3. /delivery -> Scoped to ITG & task auto-recorded via starEventBus!
    // ------------------------------------------------------------------
    await page.goto("/delivery", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("delivery-page")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("delivery-page")).toContainText("跨模块结合验收任务", {
      timeout: 10_000,
    });

    // ------------------------------------------------------------------
    // 4. /office -> Create Writer doc -> Sync to Task & Delivery -> Verify in Kanban
    // ------------------------------------------------------------------
    await page.goto("/office", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("office-page")).toBeVisible({ timeout: 15_000 });
    await page.getByTestId("office-new-writer").click();
    await page.getByTestId("office-doc-title").fill("结合测试规格书");
    await page.getByTestId("office-writer-editor").fill("# 结合测试规格书\n\n验证 Office -> Kanban -> Canvas -> Delivery 联动");
    await page.getByTestId("office-sync-task-btn").click();

    await page.goto("/kanban", { waitUntil: "domcontentloaded" });
    await expect(page.getByText("[Office · WRITER] 结合测试规格书").first()).toBeVisible({
      timeout: 15_000,
    });

    // ------------------------------------------------------------------
    // 5. /canvas -> Switch project via global ProjectSwitcher -> Live-routes canvas!
    // ------------------------------------------------------------------
    await page.goto(canvasUrlA, { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("canvas-svg")).toBeVisible({ timeout: 15_000 });

    await page.getByTestId("global-project-switcher-trigger").click();
    await page.getByTestId("global-project-switcher-quick-create-btn").click();
    await page.getByTestId("global-project-switcher-create-name").fill("切换目标项目");
    await page.getByTestId("global-project-switcher-create-key").fill("SWP");
    await page.getByTestId("global-project-switcher-create-submit").click();

    // URL and rendered canvas root node must switch live to SWP's canvas
    await expect(page).not.toHaveURL(canvasUrlA, { timeout: 10_000 });
    await expect(page.getByTestId("canvas-svg")).toContainText("切换目标项目 (SWP)", {
      timeout: 10_000,
    });

    // Switching back to ITG on /delivery reactively updates Delivery scope
    await page.goto("/delivery", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("delivery-page")).toBeVisible({ timeout: 15_000 });
    // Currently scoped to SWP (empty), switch to ITG -> ITG deliveries appear live!
    await page.getByTestId("global-project-switcher-trigger").click();
    await page
      .locator('[data-testid^="global-project-switcher-option-"]')
      .filter({ hasText: "结合测试项目" })
      .first()
      .click();
    await expect(page.getByTestId("delivery-page")).toContainText("跨模块结合验收任务", {
      timeout: 10_000,
    });
    await expect(page.getByTestId("delivery-page")).toContainText("结合测试规格书", {
      timeout: 10_000,
    });

    expect(pageErrors).toEqual([]);
  });
});
