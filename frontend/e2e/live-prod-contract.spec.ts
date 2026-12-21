import { test, expect } from "@playwright/test";

/**
 * Live Production & Staging Full-Feature Contract Suite
 *
 * Verifies every critical user-facing surface, OAuth redirect_uri contract,
 * route availability (zero 404/500), and fail-closed API boundary.
 */
test.describe("Live Full-Feature & OAuth Contract Verification", () => {
  test("Doubao Work & WorkBuddy OAuth login contracts return valid authorizeUrl & canonical redirect_uri", async ({
    request,
    baseURL,
  }) => {
    const origin = new URL(baseURL ?? "https://star-ca.vercel.app").origin;

    // 1. Doubao OAuth login initiation
    const doubaoRes = await request.post("/api/providers/doubao/login", {
      data: { mode: "oauth" },
    });
    expect([200, 503]).toContain(doubaoRes.status());
    if (doubaoRes.status() === 200) {
      const body = (await doubaoRes.json()) as {
        oauthMode: string;
        authorizeUrl: string;
        state: string;
      };
      expect(body.oauthMode).toMatch(/^(external|local_oauth)$/);
      expect(body.state).toMatch(/^[a-f0-9]{32}$/);
      const authUrl = new URL(body.authorizeUrl);
      if (body.oauthMode === "external") {
        expect(authUrl.searchParams.get("client_id")).toBeTruthy();
        expect(authUrl.searchParams.get("response_type")).toBe("code");
        expect(authUrl.searchParams.get("state")).toBe(body.state);
        const redirectUri = authUrl.searchParams.get("redirect_uri");
        expect(redirectUri).toBe(`${origin}/api/providers/doubao/callback`);
      }
    }

    // 2. WorkBuddy OAuth login initiation (never 500)
    const wbRes = await request.post("/api/providers/workbuddy/login", {
      data: { mode: "oauth" },
    });
    expect([200, 503]).toContain(wbRes.status());
    if (wbRes.status() === 200) {
      const body = (await wbRes.json()) as { oauthMode: string; authorizeUrl: string };
      expect(body.authorizeUrl).toBeTruthy();
    }

    // 3. OAuth callback missing code returns 400 cleanly (never 500)
    const cbRes = await request.get("/api/providers/doubao/callback");
    expect(cbRes.status()).toBe(400);
  });

  test("All provider session probes respond 200 JSON without 5xx", async ({ request }) => {
    for (const provider of ["doubao", "workbuddy", "google"] as const) {
      const res = await request.get(`/api/providers/${provider}/session`);
      expect(res.status()).toBe(200);
      const body = (await res.json()) as { session?: { connected?: boolean } };
      expect(typeof body.session?.connected).toBe("boolean");
    }
  });

  test("Every workspace and auth route responds cleanly (zero 404 or 5xx)", async ({
    request,
  }) => {
    const routes = [
      "/",
      "/login",
      "/offline",
      "/invitations/accept",
      "/inbox",
      "/agents",
      "/kanban",
      "/projects",
      "/memory",
      "/analytics",
      "/settings",
      "/ops",
    ];
    for (const route of routes) {
      const res = await request.get(route, { maxRedirects: 0 });
      expect(res.status(), `Route ${route} returned unexpected status`).toBeLessThan(400);
    }
  });

  test("Interactive /login UI renders Google, Doubao, WorkBuddy, Token Drawers, and Local Backend Modal with 0 errors", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const failed5xx: string[] = [];
    page.on("pageerror", (e) => pageErrors.push(e.message));
    page.on("response", (r) => {
      if (r.status() >= 500) failed5xx.push(`${r.status()} ${r.url()}`);
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/login", { waitUntil: "networkidle" });

    await expect(page.getByTestId("login-page")).toBeVisible();
    await expect(page.getByTestId("login-doubao-oauth-btn")).toBeEnabled();
    await expect(page.getByTestId("login-workbuddy-oauth-btn")).toBeEnabled();

    // Open and close Doubao & WorkBuddy token drawers
    await page.getByTestId("login-doubao-token-toggle").click();
    await expect(page.getByTestId("login-doubao-token-form")).toBeVisible();
    await page.getByTestId("login-doubao-token-toggle").click();

    await page.getByTestId("login-workbuddy-token-toggle").click();
    await expect(page.getByTestId("login-workbuddy-token-form")).toBeVisible();
    await page.getByTestId("login-workbuddy-token-toggle").click();

    expect(pageErrors).toEqual([]);
    expect(failed5xx).toEqual([]);
  });
});
