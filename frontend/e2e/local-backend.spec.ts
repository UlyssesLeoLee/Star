/*
@cypher schema=1 source_sha256=a2e6294845f9152401207ed2058bb40b8aefce0f4252e19b5c2c4ea6bd42ff88
MERGE (self:File {path:"frontend/e2e/local-backend.spec.ts"})
MERGE (suite:Symbol {id:"frontend/e2e/local-backend.spec.ts::localBackendE2E",kind:"suite"})
MERGE (self)-[:DEFINES]->(suite)
@endcypher
*/

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

const FRONTEND_URL = process.env.STAR_E2E_FRONTEND_URL || "http://127.0.0.1:3001";
const BACKEND_URL = process.env.STAR_E2E_BACKEND_URL || "http://127.0.0.1:8081";

function findDevPrivateKeyPem(): string | null {
  const candidates = [
    process.env.STAR_E2E_JWT_PRIVATE_KEY_PATH,
    "D:\\StarBackend\\.star-local\\jwt\\private.pem",
    path.resolve(process.cwd(), "..", ".star-local", "jwt", "private.pem"),
  ].filter((p): p is string => Boolean(p));
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      return fs.readFileSync(p, "utf-8");
    }
  }
  return null;
}

async function seedAuthenticatedSession(
  context: import("@playwright/test").BrowserContext,
  frontendUrl: string,
  options?: { useLocalBackend?: boolean },
) {
  const futureMs = Date.now() + 24 * 60 * 60 * 1000;
  const nowSec = Math.floor(Date.now() / 1000);
  const expSec = Math.floor(futureMs / 1000);
  const b64 = (obj: unknown) =>
    Buffer.from(JSON.stringify(obj), "utf-8").toString("base64url");
  const headerB64 = b64({ alg: "RS256", typ: "JWT" });
  const payloadB64 = b64({
    sub: "00000000-0000-0000-0000-000000000001",
    iss: "https://api.star.local",
    aud: "star-api-rest",
    exp: expSec,
    iat: nowSec,
    nbf: nowSec,
    tenant_id: "00000000-0000-0000-0000-000000000010",
    user_id: "00000000-0000-0000-0000-000000000001",
    roles: ["platform_operator"],
    scope: "read write",
    jti: crypto.randomUUID(),
    email: "e2e@star.local",
    platform_operator: true,
  });
  const signingInput = `${headerB64}.${payloadB64}`;
  const pem = findDevPrivateKeyPem();
  const sigB64 = pem
    ? crypto.createSign("RSA-SHA256").update(signingInput).sign(pem).toString("base64url")
    : "e2e_sig";
  const token = `${signingInput}.${sigB64}`;

  const parsed = new URL(frontendUrl);
  await context.addCookies([
    {
      name: "star_auth_exp",
      value: String(futureMs),
      domain: parsed.hostname,
      path: "/",
    },
  ]);

  await context.addInitScript(
    ({ jwt, expMs, localOrigin }) => {
      window.localStorage.setItem("star:onboarding-completed", "true");
      window.localStorage.setItem("star.access_token", jwt);
      window.localStorage.setItem(
        "star.auth.auto_login",
        JSON.stringify({ enabled: true, retentionDays: 7, expiresAtMs: expMs }),
      );
      if (localOrigin) {
        window.localStorage.setItem(
          "star.backend.target.v1",
          JSON.stringify({ mode: "local", localOrigin }),
        );
      }
    },
    {
      jwt: token,
      expMs: futureMs,
      localOrigin: options?.useLocalBackend ? BACKEND_URL : null,
    },
  );

  // Local star-api-rest /api/v1/auth/me remains 100% live for BackendTargetCard probe;
  // only stub /api/v1/admin/status so unseeded E2E user is not logged out by UserMenu badge check.
  await context.route("**/api/v1/admin/status", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        server_time: new Date().toISOString(),
        version: "0.1.0-e2e",
        admin: {
          is_platform_operator: true,
          google_client_configured: true,
        },
        auth: {
          provider: "google",
          issuer: "https://api.star.local",
          audience: "star-api-rest",
          token_ttl_seconds: 3600,
        },
      }),
    }),
  );
}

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

  test("redirects expired session to /login with reason=expired and shows notice", async ({ context, page }) => {
    const parsed = new URL(FRONTEND_URL);
    await context.addCookies([
      {
        name: "star_auth_exp",
        value: String(Date.now() - 60_000),
        domain: parsed.hostname,
        path: "/",
      },
    ]);
    await page.goto(`${FRONTEND_URL}/inbox`);
    await expect(page).toHaveURL(/\/login\?next=%2Finbox&reason=expired/);
    await expect(page.getByTestId("login-expired-notice")).toBeVisible();
  });

  test("switches to local backend in /settings?tab=backend and probes live star-api-rest", async ({ context, page }) => {
    await seedAuthenticatedSession(context, FRONTEND_URL, { useLocalBackend: true });

    await page.goto(`${FRONTEND_URL}/settings?tab=backend`);
    await expect(page.getByTestId("backend-target-card")).toBeVisible();
    await page.getByTestId("backend-mode-cloud").click();
    await page.getByTestId("backend-mode-local").click();
    await expect(page.getByTestId("backend-release-latest-link")).toBeVisible();
    await expect(page.getByTestId("backend-copy-remote-win")).toBeVisible();
    await expect(page.getByTestId("backend-copy-win")).toBeVisible();

    const urlInput = page.getByTestId("backend-local-url-input");
    await urlInput.fill(BACKEND_URL);
    await page.getByTestId("backend-local-url-apply").click();

    await page.getByTestId("backend-probe-btn").click();
    const probeResult = page.getByTestId("backend-probe-result");
    await expect(probeResult).toBeVisible({ timeout: 10_000 });
    await expect(probeResult).toContainText(/已连接|reachable|401|200/i);
  });

  test("keeps authenticated core routes accessible without login redirect", async ({ context, page }) => {
    await seedAuthenticatedSession(context, FRONTEND_URL, { useLocalBackend: true });

    for (const route of [
      "/inbox",
      "/projects",
      "/canvas",
      "/workflow",
      "/remote",
      "/local-runtime",
      "/automation",
      "/admin",
      "/refactor",
      "/analytics",
    ]) {
      await page.goto(`${FRONTEND_URL}${route}`);
      await expect(page).not.toHaveURL(/\/login/);
      await expect(page.getByTestId("primary-tabs")).toBeVisible();
      await expect(page.locator("body")).toBeVisible();
    }
  });

  test("/login exposes backend switcher and local backend accepts Vercel PNA + Google auth", async ({ page, request }) => {
    await page.goto(`${FRONTEND_URL}/login`);
    await expect(page.getByTestId("backend-target-card")).toBeVisible();
    await page.getByTestId("backend-mode-local").click();
    await page.getByTestId("backend-probe-btn").click();
    await expect(page.getByTestId("backend-probe-result")).toContainText(/可达|401|200/i, {
      timeout: 10_000,
    });

    const pnaPreflight = await request.fetch(`${BACKEND_URL}/api/v1/auth/google`, {
      method: "OPTIONS",
      headers: {
        Origin: "https://star-ca.vercel.app",
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Private-Network": "true",
      },
    });
    expect(pnaPreflight.status()).toBe(204);
    expect(pnaPreflight.headers()["access-control-allow-origin"]).toBe("https://star-ca.vercel.app");
    expect(pnaPreflight.headers()["access-control-allow-private-network"]).toBe("true");

    const googleRes = await request.post(`${BACKEND_URL}/api/v1/auth/google`, {
      data: { id_token: "invalid.dummy.token" },
    });
    expect(googleRes.status()).toBe(401);
  });

  test("auto-opens install/launch modals when local backend is down and persists installPath", async ({ page }) => {
    await page.addInitScript(() => {
      if (!window.localStorage.getItem("star.backend.target.v1")) {
        window.localStorage.setItem(
          "star.backend.target.v1",
          JSON.stringify({ mode: "local", localOrigin: "http://127.0.0.1:18999" }),
        );
      }
    });

    await page.goto(`${FRONTEND_URL}/login`);
    await expect(page.getByTestId("local-backend-install-modal")).toBeVisible({ timeout: 10_000 });
    await page.getByTestId("modal-drive-E").click();
    await page.getByTestId("modal-save-install-path").click();

    await expect(page.getByTestId("local-backend-launch-modal")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId("local-backend-launch-modal")).toContainText("E:\\StarBackend");
    await expect(page.getByTestId("modal-wake-local-btn")).toBeVisible();

    await page.reload();
    await expect(page.getByTestId("local-backend-launch-modal")).toBeVisible({ timeout: 10_000 });

    await page.getByTestId("modal-switch-cloud").click();
    await expect(page.getByTestId("local-backend-launch-modal")).toBeHidden();
    const saved = await page.evaluate(() =>
      JSON.parse(window.localStorage.getItem("star.backend.target.v1") ?? "{}"),
    );
    expect(saved.mode).toBe("cloud");
    expect(saved.installPath).toBe("E:\\StarBackend");
  });

  test("adapts AppHeader navigation from expanded/shortened to collapsed single button on resize", async ({ context, page }) => {
    await seedAuthenticatedSession(context, FRONTEND_URL, { useLocalBackend: true });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${FRONTEND_URL}/inbox`);

    const header = page.getByTestId("app-header");
    await expect(header).toHaveAttribute("data-nav-density", /^(full|compact|icons)$/);

    await page.setViewportSize({ width: 640, height: 800 });
    await expect(header).toHaveAttribute("data-nav-density", "collapsed", { timeout: 5_000 });
    await expect(page.getByTestId("header-nav-collapse-btn")).toBeVisible();

    await page.getByTestId("header-nav-collapse-btn").click();
    await expect(page.getByTestId("header-nav-collapse-menu")).toBeVisible();

    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(header).toHaveAttribute("data-nav-density", /^(full|compact|icons)$/, { timeout: 5_000 });
  });
});
