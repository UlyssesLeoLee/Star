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
  { name: "mobile-390x844", width: 390, height: 844 },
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
      const consoleErrors: string[] = [];
      const pageErrors: string[] = [];
      page.on("console", (msg) => {
        if (msg.type() === "error") consoleErrors.push(msg.text());
      });
      page.on("pageerror", (err) => {
        pageErrors.push(err.message);
      });

      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto("/login", { waitUntil: "domcontentloaded" });
      await expect(page.getByTestId("login-doubao-oauth-btn")).toBeEnabled();

      await expect(page.getByTestId("login-page")).toBeVisible();

      // Google login control: either GSI slot when NEXT_PUBLIC_GOOGLE_CLIENT_ID is configured
      // or the explicit missing-client-id notice when running without Google OAuth env vars.
      const googleSlot = page
        .getByTestId("login-google-slot")
        .or(page.getByTestId("login-missing-client-id"))
        .or(page.locator('iframe[src*="accounts.google.com"]').first());
      await expect(googleSlot.first(), "Google login control slot should be visible").toBeVisible();

      // China-edition Doubao & WorkBuddy login controls
      await expect(page.getByTestId("china-provider-login-section")).toBeVisible();
      const doubaoBtn = page.getByTestId("login-doubao-oauth-btn");
      const workbuddyBtn = page.getByTestId("login-workbuddy-oauth-btn");
      await expect(doubaoBtn).toBeVisible();
      await expect(doubaoBtn).toContainText("豆包");
      await expect(workbuddyBtn).toBeVisible();
      await expect(workbuddyBtn).toContainText("WorkBuddy");

      // Ensure button labels do not clip/truncate horizontally
      for (const btn of [doubaoBtn, workbuddyBtn]) {
        const labelClip = await btn.evaluate((el) => {
          const span = el.querySelector("span.truncate") as HTMLElement | null;
          if (!span) return { clipped: false, scrollWidth: 0, clientWidth: 0 };
          return {
            clipped: span.scrollWidth > span.clientWidth + 1,
            scrollWidth: span.scrollWidth,
            clientWidth: span.clientWidth,
          };
        });
        expect(labelClip.clipped, `Button text clipped: ${JSON.stringify(labelClip)}`).toBe(false);
      }

      // Verify no horizontal overflow at this viewport
      const overflow = await page.evaluate(() => ({
        docScrollWidth: document.documentElement.scrollWidth,
        bodyScrollWidth: document.body.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(overflow.docScrollWidth).toBeLessThanOrEqual(overflow.innerWidth);
      expect(overflow.bodyScrollWidth).toBeLessThanOrEqual(overflow.innerWidth);
      expect(pageErrors, `Uncaught page errors: ${pageErrors.join("; ")}`).toEqual([]);
      expect(consoleErrors, `Console errors: ${consoleErrors.join("; ")}`).toEqual([]);
    });
  }

  test("mobile local-backend controls do not squish and modal portals cleanly to document.body", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const hydrated = page.waitForResponse((r) => r.url().includes("/api/providers/doubao/session"));
    await page.goto("/login", { waitUntil: "domcontentloaded" });
    await hydrated;
    await expect(page.getByTestId("backend-target-card")).toBeVisible();
    // Wait until client hydration finishes (session fetch completes and buttons are enabled)
    await expect(page.getByTestId("login-doubao-oauth-btn")).toBeEnabled();

    await page.getByTestId("backend-mode-local").click();
    const savePathBtn = page.getByTestId("backend-install-path-save");
    const openModalBtn = page.getByTestId("backend-open-modal-btn");
    await expect(savePathBtn).toBeVisible();
    await expect(openModalBtn).toBeVisible();

    // Ensure buttons stay single-line (height <= 36px) instead of collapsing vertically
    const saveBox = await savePathBtn.boundingBox();
    const modalBtnBox = await openModalBtn.boundingBox();
    expect(saveBox && saveBox.height <= 36, `savePathBtn squished: ${JSON.stringify(saveBox)}`).toBe(true);
    expect(modalBtnBox && modalBtnBox.height <= 36, `openModalBtn squished: ${JSON.stringify(modalBtnBox)}`).toBe(true);

    // Ensure no raw markdown backticks leaked into rendered UI copy
    const cardText = await page.getByTestId("backend-target-card").innerText();
    expect(cardText).not.toContain("`star-api-rest`");

    // If probe auto-opened the modal already, verify it; otherwise click openModalBtn
    const modal = page.locator('[role="dialog"]').first();
    if (!(await modal.isVisible().catch(() => false))) {
      await openModalBtn.click();
    }
    await expect(modal).toBeVisible();
    const parentTag = await modal.evaluate((el) => el.parentElement?.tagName);
    expect(parentTag).toBe("BODY");
  });

  test("protected routes redirect unauthenticated users to /login", async ({ page }) => {
    for (const route of ["/inbox", "/agents", "/settings"] as const) {
      await page.goto(route, { waitUntil: "domcontentloaded" });
      await expect(page).toHaveURL(/\/login/);
    }
  });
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
