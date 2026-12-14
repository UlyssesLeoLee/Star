/*
@cypher schema=1 source_sha256=bf8425f48b107130adea3a900f7a025729f60a1aaee1bde336445892eed3feca
MERGE (self:File {path:"frontend/e2e/local-backend.spec.ts"})
MERGE (suite:Symbol {id:"frontend/e2e/local-backend.spec.ts::localBackendE2E",kind:"suite"})
MERGE (self)-[:DEFINES]->(suite)
@endcypher
*/

import { expect, test } from "@playwright/test";

const FRONTEND_URL = process.env.STAR_E2E_FRONTEND_URL || "http://127.0.0.1:3100";
const BACKEND_URL = process.env.STAR_E2E_BACKEND_URL || "http://127.0.0.1:8081";

test.describe("Local backend & strict auth gate E2E", () => {
  test("blocks unauthenticated routes and redirects to /login with next param", async ({ page }) => {
    await page.goto(`${FRONTEND_URL}/inbox`);
    await expect(page).toHaveURL(/\/login\?next=%2Finbox/);
    await expect(page.getByTestId("login-page")).toBeVisible();
  });

  test("renders auto-login checkbox and retention selector on /login", async ({ page }) => {
    await page.goto(`${FRONTEND_URL}/login`);
    const checkbox = page.getByTestId("login-auto-login-checkbox");
    await expect(checkbox).not.toBeChecked();

    await checkbox.check();
    await expect(checkbox).toBeChecked();
    const select = page.getByTestId("login-retention-select");
    await expect(select).toBeVisible();
    await select.selectOption("30");
    await expect(select).toHaveValue("30");
  });

  test("proxies /api/v1/auth/me to local star-api-rest and passes CORS preflight", async ({ request }) => {
    const proxyRes = await request.get(`${FRONTEND_URL}/api/v1/auth/me`);
    expect(proxyRes.status()).toBe(401);
    const body = (await proxyRes.json()) as { error?: string };
    expect(body.error).toBe("BEARER_MISSING_HEADER");

    const corsRes = await request.fetch(`${BACKEND_URL}/api/v1/auth/me`, {
      method: "OPTIONS",
      headers: {
        Origin: "https://star-ca.vercel.app",
        "Access-Control-Request-Method": "GET",
      },
    });
    expect(corsRes.status()).toBe(204);
    expect(corsRes.headers()["access-control-allow-origin"]).toBe(
      "https://star-ca.vercel.app",
    );
  });
});
