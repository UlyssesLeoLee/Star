// harness-security-e2e.spec.ts — N11.3 Multi-Viewport Login Smoke & Live API Fail-Closed Security E2E
//
// Coverage:
//   1. Multi-viewport smoke check on /login (Desktop 1440x900 + Compact 768x1024):
//      - Verifies Google, China-edition Doubao, and WorkBuddy login controls render visibly
//      - Verifies no horizontal overflow (scrollWidth <= innerWidth)
//   2. Live API security assertions via Playwright request fixture:
//      - GET  /api/agent/approvals with forged JWT -> 401
//      - POST /api/agent/chat unauthenticated -> 401
//      - GET  /api/inbox, /api/analytics, /api/ops unauthenticated -> 401
//      - GET  /api/memory, POST /api/context unauthenticated -> 401
//      - GET  /api/host-broker unauthenticated -> 401

import { test, expect } from "@playwright/test";

const VIEWPORTS = [
  { name: "desktop-1440x900", width: 1440, height: 900 },
  { name: "compact-768x1024", width: 768, height: 1024 },
] as const;

function buildForgedJwt(): string {
  const encode = (obj: Record<string, unknown>): string =>
    Buffer.from(JSON.stringify(obj))
      .toString("base64")
      .replace(/=/g, "")
      .replace(/\+/g, "-")
      .replace(/\//g, "_");

  const header = encode({ alg: "HS256", typ: "JWT" });
  const payload = encode({
    sub: "forged-attacker-user",
    tenant_id: "forged-tenant",
    role: "admin",
    exp: Math.floor(Date.now() / 1000) + 3600,
  });
  return `${header}.${payload}.forged_invalid_signature_segment`;
}

test.describe("N11.3 Multi-viewport /login smoke check", () => {
  for (const vp of VIEWPORTS) {
    test(`renders Google, China-edition Doubao, and WorkBuddy login controls without horizontal overflow (${vp.name})`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto("/login", { waitUntil: "domcontentloaded" });

      await expect(page.getByTestId("login-page")).toBeVisible();

      // Google login control: either GSI button/iframe when NEXT_PUBLIC_GOOGLE_CLIENT_ID is configured
      // or the explicit missing-client-id notice when running without Google OAuth env vars.
      const googleMissingNotice = page.getByTestId("login-missing-client-id");
      const googleGsiFrame = page.locator('iframe[src*="accounts.google.com"]').first();
      const googleSlotVisible =
        (await googleMissingNotice.isVisible().catch(() => false)) ||
        (await googleGsiFrame.isVisible().catch(() => false)) ||
        (await page.locator('[data-testid="login-page"] .min-h-10').first().isVisible().catch(() => false));
      expect(googleSlotVisible, "Google login control slot should be visible").toBe(true);

      // China-edition Doubao & WorkBuddy login controls
      await expect(page.getByTestId("china-provider-login-section")).toBeVisible();
      const doubaoBtn = page.getByTestId("login-doubao-oauth-btn");
      const workbuddyBtn = page.getByTestId("login-workbuddy-oauth-btn");
      await expect(doubaoBtn).toBeVisible();
      await expect(doubaoBtn).toContainText("豆包");
      await expect(workbuddyBtn).toBeVisible();
      await expect(workbuddyBtn).toContainText("WorkBuddy");

      // Verify no horizontal overflow at this viewport
      const overflow = await page.evaluate(() => ({
        docScrollWidth: document.documentElement.scrollWidth,
        bodyScrollWidth: document.body.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(overflow.docScrollWidth).toBeLessThanOrEqual(overflow.innerWidth);
      expect(overflow.bodyScrollWidth).toBeLessThanOrEqual(overflow.innerWidth);
    });
  }
});

test.describe("N11.3 Live API fail-closed security assertions", () => {
  test("GET /api/agent/approvals rejects forged JWT with 401", async ({ request }) => {
    const forgedJwt = buildForgedJwt();
    const res = await request.get("/api/agent/approvals", {
      headers: {
        Authorization: `Bearer ${forgedJwt}`,
      },
    });
    expect(res.status()).toBe(401);
  });

  test("POST /api/agent/chat rejects unauthenticated requests with 401", async ({ request }) => {
    const res = await request.post("/api/agent/chat", {
      data: {
        messages: [{ role: "user", content: "security-probe" }],
      },
    });
    expect(res.status()).toBe(401);
  });

  for (const path of ["/api/inbox", "/api/analytics", "/api/ops"] as const) {
    test(`GET ${path} rejects unauthenticated requests with 401`, async ({ request }) => {
      const res = await request.get(path);
      expect(res.status()).toBe(401);
    });
  }

  test("GET /api/memory rejects unauthenticated requests with 401", async ({ request }) => {
    const res = await request.get("/api/memory");
    expect(res.status()).toBe(401);
  });

  test("POST /api/context rejects unauthenticated requests with 401", async ({ request }) => {
    const res = await request.post("/api/context", {
      data: {
        query: "security-probe",
      },
    });
    expect(res.status()).toBe(401);
  });

  test("GET /api/host-broker rejects unauthenticated requests with 401", async ({ request }) => {
    const res = await request.get("/api/host-broker");
    expect(res.status()).toBe(401);
  });
});
