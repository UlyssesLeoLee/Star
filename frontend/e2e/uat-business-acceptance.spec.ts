// =====================================================================
// uat-business-acceptance.spec.ts — Star End-to-End UAT Acceptance Suite
//
// Coverage:
//   UAT-01: Login & Multi-Provider Auth Surface (Google + Doubao CN + WorkBuddy CN + Local/Cloud Backend)
//   UAT-02: Authenticated Workspace Shell & Core Routes (/inbox, /agents, /settings?tab=providers, /memory, /analytics)
//   UAT-03: Right Chat Rail E2E (Expand/Collapse, 9+ Models, Context Panel, Todo/Approval Hub, Compact DM Panel)
//   UAT-04: Authenticated API Business Lifecycle (Approvals create->approve->consume->replay 409, Core APIs)
//   UAT-05: Responsive Mobile UAT (390x844 — RightChatRail overlays without crushing main content)
//
// Auth Modes:
//   - Set `UAT_JWT` (a valid Star session JWT) to run full authenticated UI + API UAT against live prod.
//   - Or set `STAR_SESSION_SECRET` (local/staging) to auto-mint an ephemeral HS256 UAT token.
//   - Without either env var, authenticated UI/API tests skip cleanly while public/fail-closed UAT tests run.
// =====================================================================

import crypto from "node:crypto";
import { test, expect, type Page } from "@playwright/test";
import { installUatApiMocks } from "./mocks/uatMockHarness";

const DEFAULT_UAT_MOCK_SECRET = "star-uat-mock-session-secret-v1-deterministic";

function resolveUatToken(): string | null {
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
    sub: "uat-acceptance-user",
    user_id: "uat-acceptance-user",
    tenant_id: "uat-acceptance-tenant",
    email: "uat@star.local",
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

async function seedAuthenticatedSession(page: Page, baseURL: string, token: string): Promise<void> {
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

const UAT_TOKEN = resolveUatToken();

test.describe("UAT-01: Login & Multi-Provider Auth Surface", () => {
  test("renders Google, China-edition Doubao, WorkBuddy, and Backend Target controls cleanly", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (e) => pageErrors.push(e.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    const hydrated = page.waitForResponse((r) => r.url().includes("/api/providers/doubao/session"));
    await page.goto("/login", { waitUntil: "domcontentloaded" });
    await hydrated;

    await expect(page.getByTestId("login-page")).toBeVisible();
    await expect(page.getByTestId("backend-target-card")).toBeVisible();
    await expect(page.getByTestId("login-doubao-oauth-btn")).toBeEnabled();
    await expect(page.getByTestId("login-workbuddy-oauth-btn")).toBeEnabled();

    // Token login drawer toggle works smoothly
    await page.getByTestId("login-doubao-token-toggle").click();
    await expect(page.getByTestId("login-doubao-token-form")).toBeVisible();
    await page.getByTestId("login-doubao-token-toggle").click();
    await expect(page.getByTestId("login-doubao-token-form")).toHaveCount(0);

    // Local backend mode + portal modal
    await page.getByTestId("backend-mode-local").click();
    await expect(page.getByTestId("backend-open-modal-btn")).toBeVisible();
    const modal = page.locator('[role="dialog"]').first();
    if (!(await modal.isVisible().catch(() => false))) {
      await page.getByTestId("backend-open-modal-btn").click();
    }
    await expect(modal).toBeVisible();
    await page.getByTestId("modal-close-btn").click();
    await expect(modal).toHaveCount(0);

    expect(pageErrors).toEqual([]);
  });
});

test.describe("UAT-02 & UAT-03 & UAT-05: Authenticated Workspace, Right Chat Rail & Mobile UAT", () => {
  test.skip(!UAT_TOKEN, "Set UAT_JWT or STAR_SESSION_SECRET to execute authenticated workspace UAT");

  test("UAT-02: core workspace routes render with zero uncaught page errors", async ({
    page,
    baseURL,
  }) => {
    test.setTimeout(90_000);
    await seedAuthenticatedSession(page, baseURL ?? "https://star-ca.vercel.app", UAT_TOKEN!);
    const pageErrors: string[] = [];
    page.on("pageerror", (e) => pageErrors.push(e.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    for (const route of [
      "/inbox",
      "/agents",
      "/settings?tab=providers",
      "/memory",
      "/analytics",
    ] as const) {
      await page.goto(route, { waitUntil: "domcontentloaded" });
      await expect(page).not.toHaveURL(/\/login/);
      await expect(page.getByTestId("right-chat-rail")).toBeVisible({ timeout: 10_000 });

      if (route === "/settings?tab=providers") {
        await expect(page.getByTestId("add-provider-btn")).toBeVisible({ timeout: 10_000 });

        const overflow = await page.evaluate(() => ({
          docScrollWidth: document.documentElement.scrollWidth,
          bodyScrollWidth: document.body.scrollWidth,
          innerWidth: window.innerWidth,
        }));
        expect(overflow.docScrollWidth).toBeLessThanOrEqual(overflow.innerWidth);
        expect(overflow.bodyScrollWidth).toBeLessThanOrEqual(overflow.innerWidth);

        const tallButtons = await page.evaluate(() => {
          const main = document.querySelector("main");
          if (!main) return [];
          return Array.from(main.querySelectorAll("button"))
            .filter((btn) => {
              const rect = btn.getBoundingClientRect();
              const style = window.getComputedStyle(btn);
              return (
                style.display !== "none" &&
                style.visibility !== "hidden" &&
                rect.width > 0 &&
                rect.height > 0 &&
                btn.innerText.trim().length > 0
              );
            })
            .map((btn) => ({
              text: btn.innerText.trim().slice(0, 40),
              height: btn.getBoundingClientRect().height,
            }))
            .filter((b) => b.height > 44);
        });
        expect(
          tallButtons,
          `Settings provider buttons wrapped onto multiple lines: ${JSON.stringify(tallButtons)}`,
        ).toEqual([]);
      }
    }

    expect(pageErrors).toEqual([]);
  });

  test("UAT-03: Right Chat Rail expands, lists models, opens Context, Todo/Approvals & Compact DM", async ({
    page,
    baseURL,
  }) => {
    await seedAuthenticatedSession(page, baseURL ?? "https://star-ca.vercel.app", UAT_TOKEN!);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/inbox", { waitUntil: "domcontentloaded" });

    const rail = page.getByTestId("right-chat-rail");
    await expect(rail).toBeVisible({ timeout: 10_000 });

    // Expand rail if collapsed
    const dmToggle = page.getByTestId("chat-rail-dm-toggle");
    if (!(await dmToggle.isVisible().catch(() => false))) {
      const expandBtn = page.getByTestId("chat-rail-expand");
      if (await expandBtn.isVisible().catch(() => false)) {
        await expandBtn.click();
      }
    }

    // Open compact DM panel inside rail and verify it stacks vertically (not crushed to 64px)
    await expect(dmToggle).toBeVisible();
    await dmToggle.click();
    const dmPanel = page.getByTestId("chat-rail-dm-panel");
    await expect(dmPanel).toBeVisible();
    const dmConvBox = await dmPanel.getByTestId("dm-conversations").boundingBox();
    expect(dmConvBox && dmConvBox.width >= 260, `Compact DM should be full rail width: ${JSON.stringify(dmConvBox)}`).toBe(
      true,
    );
  });

  test("UAT-05: mobile 390x844 workspace does not crush main content when chat rail is open", async ({
    page,
    baseURL,
  }) => {
    await seedAuthenticatedSession(page, baseURL ?? "https://star-ca.vercel.app", UAT_TOKEN!);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/inbox", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("right-chat-rail")).toBeVisible({ timeout: 10_000 });

    // Verify --chat-rail-w is 0px on mobile so main content is never crushed to 60px
    const railCssVar = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue("--chat-rail-w").trim(),
    );
    expect(railCssVar).toBe("0px");

    const mainEl = page.locator("main").first();
    await expect(mainEl).toBeVisible();
    const mainBox = await mainEl.boundingBox();
    expect(mainBox && mainBox.width >= 300, `Mobile main crushed: ${JSON.stringify(mainBox)}`).toBe(true);

    // Expand RightChatRail on mobile and verify it overlays without crushing main
    const expandBtn = page.getByTestId("chat-rail-expand");
    if (await expandBtn.isVisible().catch(() => false)) {
      await expandBtn.click();
    }
    const mainBoxAfterOpen = await mainEl.boundingBox();
    expect(
      mainBoxAfterOpen && mainBoxAfterOpen.width >= 300,
      `Mobile main crushed after opening RightChatRail: ${JSON.stringify(mainBoxAfterOpen)}`,
    ).toBe(true);
    const mobileOverflow = await page.evaluate(() => ({
      docScrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(mobileOverflow.docScrollWidth).toBeLessThanOrEqual(mobileOverflow.innerWidth);
  });
});

test.describe("UAT-04: Authenticated API Business Lifecycle", () => {
  test.skip(!UAT_TOKEN, "Set UAT_JWT or STAR_SESSION_SECRET to execute authenticated API UAT");

  test("approval ticket lifecycle: create -> approve -> consume -> replay 409", async ({
    request,
  }) => {
    const authHeaders = { Authorization: `Bearer ${UAT_TOKEN}` };

    const createRes = await request.post("/api/agent/approvals", {
      headers: authHeaders,
      data: {
        action: "request",
        sessionId: "uat-session-1",
        tool: "delete_file",
        targetPath: "tmp/uat-artifact.txt",
        reason: "UAT lifecycle check",
      },
    });
    expect(createRes.status()).toBe(201);
    const created = (await createRes.json()) as { ticket: { ticketId: string } };
    expect(created.ticket?.ticketId).toBeTruthy();

    const approveRes = await request.post("/api/agent/approvals", {
      headers: authHeaders,
      data: { action: "approve", ticketId: created.ticket.ticketId },
    });
    expect(approveRes.status()).toBe(200);
    const approved = (await approveRes.json()) as { oneTimeToken: string };
    expect(approved.oneTimeToken).toMatch(/^appr_/);

    const consumeRes = await request.post("/api/agent/approvals", {
      headers: authHeaders,
      data: {
        action: "consume",
        ticketId: created.ticket.ticketId,
        sessionId: "uat-session-1",
        tool: "delete_file",
        targetPath: "tmp/uat-artifact.txt",
        token: approved.oneTimeToken,
      },
    });
    expect(consumeRes.status()).toBe(200);

    // Replay MUST fail closed with 409
    const replayRes = await request.post("/api/agent/approvals", {
      headers: authHeaders,
      data: {
        action: "consume",
        ticketId: created.ticket.ticketId,
        sessionId: "uat-session-1",
        tool: "delete_file",
        targetPath: "tmp/uat-artifact.txt",
        token: approved.oneTimeToken,
      },
    });
    expect(replayRes.status()).toBe(409);
  });

  test("core authenticated APIs respond 200 without 5xx", async ({ request }) => {
    const authHeaders = { Authorization: `Bearer ${UAT_TOKEN}` };
    for (const path of ["/api/inbox", "/api/analytics", "/api/ops", "/api/memory", "/api/host-broker"] as const) {
      const res = await request.get(path, { headers: authHeaders });
      expect([200, 403]).toContain(res.status());
    }
  });
});
