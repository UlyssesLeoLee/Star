import crypto from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

function getStarSigningSecret(): string {
  const configured = process.env.STAR_SESSION_SECRET?.trim();
  if (configured) return configured;
  return crypto
    .createHash("sha256")
    .update("STAR:star-local-dev-session-secret")
    .digest("hex");
}

function signStarJwt(payload: Record<string, unknown>): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const headerB64 = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString(
    "base64url",
  );
  const payloadB64 = Buffer.from(
    JSON.stringify({
      sub: "e2e-actor",
      user_id: "e2e-actor",
      tenant_id: "e2e-tenant",
      iss: "https://api.star.local",
      aud: "star-web",
      iat: nowSec,
      exp: nowSec + 3600,
      roles: ["member"],
      scope: "read write",
      platform_operator: false,
      ...payload,
    }),
  ).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getStarSigningSecret())
    .update(`${headerB64}.${payloadB64}`)
    .digest("base64url");
  return `${headerB64}.${payloadB64}.${sig}`;
}

async function seedBrowserSession(page: Page, baseURL: string, token: string | null): Promise<void> {
  // Prevent any running local Rust :8081 backend from returning 401 on /api/v1/* and triggering clearSession().
  // /api/ops and /api/ops/super-admin remain 100% unmocked and hit the live Next.js route handlers.
  await page.route("**/api/v1/**", async (route) => {
    const url = route.request().url();
    if (url.includes("/api/v1/admin/status")) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          server_time: new Date().toISOString(),
          version: "e2e",
          admin: { is_platform_operator: false, google_client_configured: true },
          auth: { provider: "google", issuer: "https://api.star.local", audience: "star-web", token_ttl_seconds: 3600 },
        }),
      });
      return;
    }
    if (url.includes("/api/v1/auth/tenants")) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ items: [], team_creation_enabled: true }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: true, items: [], data: [] }),
    });
  });

  const origin = new URL(baseURL);
  const expMs = String(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const cookies = [
    {
      name: "star_auth_exp",
      value: expMs,
      domain: origin.hostname,
      path: "/",
      httpOnly: false,
      secure: origin.protocol === "https:",
      sameSite: "Lax" as const,
    },
  ];
  if (token) {
    cookies.push({
      name: "star_session",
      value: token,
      domain: origin.hostname,
      path: "/",
      httpOnly: true,
      secure: origin.protocol === "https:",
      sameSite: "Lax" as const,
    });
  }
  await page.context().addCookies(cookies);

  await page.addInitScript((jwt: string | null) => {
    try {
      window.localStorage.setItem("star:onboarding-completed", "skipped");
      window.localStorage.setItem("star_onboarding_dismissed", "1");
      if (!jwt) {
        window.localStorage.removeItem("star.access_token");
        window.localStorage.removeItem("star.auth.auto_login");
        window.sessionStorage.removeItem("star.auth.tab_session");
        return;
      }
      const expiresAtMs = Date.now() + 7 * 24 * 60 * 60 * 1000;
      window.localStorage.setItem("star.access_token", jwt);
      window.localStorage.setItem(
        "star.auth.auto_login",
        JSON.stringify({ enabled: true, retentionDays: 7, expiresAtMs }),
      );
      window.sessionStorage.setItem("star.auth.tab_session", "1");
    } catch {
      /* ignore */
    }
  }, token);
}

async function assertNoHorizontalOverflow(page: Page, label: string): Promise<void> {
  const metrics = await page.evaluate(() => ({
    docScrollWidth: document.documentElement.scrollWidth,
    bodyScrollWidth: document.body.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(
    metrics.docScrollWidth,
    `${label} docScrollWidth=${metrics.docScrollWidth} > innerWidth=${metrics.innerWidth}`,
  ).toBeLessThanOrEqual(metrics.innerWidth);
  expect(
    metrics.bodyScrollWidth,
    `${label} bodyScrollWidth=${metrics.bodyScrollWidth} > innerWidth=${metrics.innerWidth}`,
  ).toBeLessThanOrEqual(metrics.innerWidth);
}

test.describe.serial("WBS N21 — Super-Admin Operations Console E2E", () => {
  test("blocks unauthenticated requests on /ops and /api/ops/super-admin", async ({
    page,
    request,
    baseURL,
  }) => {
    const apiGetRes = await request.get("/api/ops/super-admin");
    expect(apiGetRes.status()).toBe(401);

    const apiPostRes = await request.post("/api/ops/super-admin", {
      data: { action: "update_platform_controls", maintenanceMode: true },
    });
    expect(apiPostRes.status()).toBe(401);

    // Without session cookies, proxy redirects /ops -> /login?next=%2Fops
    await page.goto("/ops", { waitUntil: "domcontentloaded" });
    await expect(page).toHaveURL(/\/login\?next=%2Fops/);

    // Even when edge cookie is present without a client JWT, AuthGate redirects /ops -> /login?next=%2Fops
    await seedBrowserSession(page, baseURL ?? "http://localhost:3121", null);
    await page.goto("/ops", { waitUntil: "domcontentloaded" });
    await expect(page).toHaveURL(/\/login\?next=%2Fops/);
    await expect(page.getByTestId("ops-tenants-table")).toHaveCount(0);
  });

  test("blocks tenant_admin, someone@gmail.com, and doubao-work spoof with 403 on /ops and /api/ops/super-admin", async ({
    page,
    request,
    baseURL,
  }) => {
    const nonSuperAdminCases = [
      {
        label: "tenant_admin",
        jwt: signStarJwt({
          sub: "usr-tenant-admin",
          user_id: "usr-tenant-admin",
          email: "owner@company.local",
          roles: ["tenant_admin", "owner"],
          auth_provider: "google",
        }),
      },
      {
        label: "someone@gmail.com",
        jwt: signStarJwt({
          sub: "usr-someone",
          user_id: "usr-someone",
          email: "someone@gmail.com",
          roles: ["tenant_admin", "user"],
          auth_provider: "google",
          email_verified: true,
        }),
      },
      {
        label: "doubao-work-spoof",
        jwt: signStarJwt({
          sub: "usr-spoof",
          user_id: "usr-spoof",
          email: "lidian727@gmail.com",
          iss: "star-web-oauth",
          auth_provider: "doubao-work",
          roles: ["tenant_admin", "user"],
          platform_operator: false,
        }),
      },
    ];

    for (const c of nonSuperAdminCases) {
      const apiGet = await request.get("/api/ops/super-admin", {
        headers: { Authorization: `Bearer ${c.jwt}` },
      });
      expect(apiGet.status(), `${c.label} GET /api/ops/super-admin`).toBe(403);
      expect((await apiGet.json()).error).toBe("FORBIDDEN_SUPER_ADMIN");

      const apiPost = await request.post("/api/ops/super-admin", {
        headers: { Authorization: `Bearer ${c.jwt}` },
        data: { action: "update_platform_controls", maintenanceMode: true },
      });
      expect(apiPost.status(), `${c.label} POST /api/ops/super-admin`).toBe(403);

      await page.context().clearCookies();
      await seedBrowserSession(page, baseURL ?? "http://localhost:3121", c.jwt);
      await page.goto("/ops", { waitUntil: "domcontentloaded" });
      await expect(page.getByTestId("ops-forbidden"), `${c.label} UI barrier`).toBeVisible();
      await expect(page.getByTestId("ops-tenants-table")).toHaveCount(0);
      await expect(page.getByTestId("ops-users-table")).toHaveCount(0);
    }
  });

  test("verified lidian727@gmail.com runs full governance workflow across desktop and mobile with zero overflow", async ({
    page,
    baseURL,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    let allowExpected409 = false;
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        const text = msg.text();
        if (allowExpected409 && text.includes("status of 409 (Conflict)")) {
          return;
        }
        consoleErrors.push(text);
      }
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });

    const lidianJwt = signStarJwt({
      sub: "usr-lidian",
      user_id: "usr-lidian",
      email: "lidian727@gmail.com",
      iss: "https://api.star.local",
      auth_provider: "google",
      email_verified: true,
      roles: ["tenant_admin", "user"],
      platform_operator: false,
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await seedBrowserSession(page, baseURL ?? "http://localhost:3121", lidianJwt);
    await page.goto("/ops", { waitUntil: "domcontentloaded" });

    await expect(page.getByTestId("ops-page")).toBeVisible();
    await expect(page.getByTestId("ops-superadmin-badge")).toContainText(
      "lidian727@gmail.com · SUPER ADMIN",
    );
    await expect(page.getByTestId("ops-link-qa")).toHaveAttribute("href", "/qa");
    await expect(page.getByTestId("ops-link-admin")).toHaveAttribute("href", "/admin");
    await expect(page.getByTestId("ops-edge-status")).toContainText("云端边缘: 健康");

    // Verify UserMenu shows real lidian727@gmail.com identity + SUPER ADMIN badge + /qa link
    await page.getByTestId("user-avatar").click();
    await expect(page.getByTestId("user-menu-email")).toHaveText("lidian727@gmail.com");
    await expect(page.getByTestId("user-menu-role-badge")).toHaveText("SUPER ADMIN");
    await expect(page.getByTestId("user-menu-ops")).toContainText("超级管理员后台 (Ops)");
    await expect(page.getByTestId("user-menu-qa")).toHaveAttribute("href", "/qa");
    await page.getByTestId("user-avatar").click();

    await assertNoHorizontalOverflow(page, "desktop-overview");

    // 1. Platform controls
    await page.getByTestId("control-maintenance-mode").check();
    await page.getByTestId("control-min-coverage").fill("96");
    await page.getByTestId("control-save-btn").click();
    await expect(page.getByTestId("ops-feedback-banner")).toContainText("平台运行控制配置已保存");

    // 2. App 集群: canary + rollback
    await page.getByTestId("ops-tab-App 集群").click();
    await expect(page.getByTestId("ops-app-cluster")).toBeVisible();
    await page.getByTestId("ops-app-star-api-rest").click();
    await page.getByTestId("ops-canary-step-30").click();
    await page.getByTestId("ops-trigger-canary-btn").click();
    await expect(page.getByTestId("ops-feedback-banner")).toContainText("30%");
    await expect(page.getByTestId("ops-app-star-api-rest")).toContainText("30%");

    await page.getByTestId("ops-rollback-reason-input").fill("e2e rollback test");
    await page.getByTestId("ops-rollback-btn").click();
    await expect(page.getByTestId("ops-feedback-banner")).toContainText("已执行立即回滚");
    await expect(page.getByTestId("ops-app-star-api-rest")).toContainText("已回滚");

    // 3. 租户: quota update
    await page.getByTestId("ops-tab-租户").click();
    await expect(page.getByTestId("ops-tenants-panel")).toBeVisible();
    await page.getByTestId("tenant-edit-quota-ten-physis").click();
    await page.getByTestId("tenant-quota-runs-input").fill("28");
    await page.getByTestId("tenant-quota-storage-input").fill("256");
    await page.getByTestId("tenant-quota-save-btn").click();
    await expect(page.getByTestId("ops-feedback-banner")).toContainText("租户配额已更新");
    await expect(page.getByTestId("ops-tenant-row-ten-physis")).toContainText("28 Run · 20 / 256 GB");

    // 4. 用户与权限: anti-lockout protection + grant/revoke
    await page.getByTestId("ops-tab-用户与权限").click();
    await expect(page.getByTestId("ops-superadmin-protection-banner")).toContainText(
      "lidian727@gmail.com",
    );
    allowExpected409 = true;
    await page.getByTestId("user-operator-btn-usr-superadmin-lidian727").click();
    await expect(page.getByTestId("ops-feedback-banner")).toContainText("LAST_OPERATOR_PROTECTED");

    await page.getByTestId("user-status-btn-usr-superadmin-lidian727").click();
    await expect(page.getByTestId("ops-feedback-banner")).toContainText(
      "PRIMARY_SUPER_ADMIN_PROTECTED",
    );
    allowExpected409 = false;

    await page.getByTestId("user-operator-btn-usr-ulysses").click();
    await expect(page.getByTestId("user-operator-confirm")).toBeVisible();
    await page.getByTestId("user-operator-confirm-btn").click();
    await expect(page.getByTestId("ops-user-row-usr-ulysses")).toContainText("platform_operator");

    await page.getByTestId("user-operator-btn-usr-ulysses").click();
    await page.getByTestId("user-operator-confirm-btn").click();
    await expect(page.getByTestId("ops-user-row-usr-ulysses")).toContainText("tenant_admin");

    // 5. 审计: verify immutable audit entries
    await page.getByTestId("ops-tab-审计").click();
    const auditTrail = page.getByTestId("ops-audit-trail");
    await expect(auditTrail).toContainText("lidian727@gmail.com");
    await expect(auditTrail).toContainText("update_platform_controls");
    await expect(auditTrail).toContainText("trigger_app_canary");
    await expect(auditTrail).toContainText("rollback_app_release");
    await expect(auditTrail).toContainText("update_tenant_quota");
    await expect(auditTrail).toContainText("grant_operator");
    await expect(auditTrail).toContainText("revoke_operator");

    // Mobile viewport check across all 5 tabs: zero horizontal overflow
    await page.setViewportSize({ width: 390, height: 844 });
    for (const tab of ["运营数据", "App 集群", "租户", "用户与权限", "审计"] as const) {
      await page.getByTestId(`ops-tab-${tab}`).click();
      await assertNoHorizontalOverflow(page, `mobile-${tab}`);
    }

    expect(pageErrors, `Uncaught page errors: ${pageErrors.join("; ")}`).toEqual([]);
    expect(consoleErrors, `Console errors: ${consoleErrors.join("; ")}`).toEqual([]);
  });
});
