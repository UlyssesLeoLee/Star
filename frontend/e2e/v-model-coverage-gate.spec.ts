import crypto from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { installUatApiMocks } from "./mocks/uatMockHarness";

const DEFAULT_UAT_MOCK_SECRET = "star-uat-mock-session-secret-v1-deterministic";

function mintUatSessionJwt(): string {
  const explicit = process.env.UAT_JWT?.trim();
  if (explicit) return explicit;
  const secret = process.env.STAR_SESSION_SECRET?.trim() || DEFAULT_UAT_MOCK_SECRET;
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

async function seedUatAuthSession(page: Page, baseURL: string): Promise<void> {
  const token = mintUatSessionJwt();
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

interface RouteCheck {
  path: string;
  anchorTestId: string;
  extraCheck?: (page: Page) => Promise<void>;
}

const AUTHENTICATED_ROUTES: RouteCheck[] = [
  {
    path: "/inbox",
    anchorTestId: "inbox-page",
    extraCheck: async (page) => {
      await expect(page.getByTestId("inbox-categories")).toBeVisible();
    },
  },
  {
    path: "/analytics",
    anchorTestId: "analytics-tabs",
    extraCheck: async (page) => {
      await expect(page.getByTestId("analytics-kpi-0")).toBeVisible();
    },
  },
  {
    path: "/projects",
    anchorTestId: "projects-page",
    extraCheck: async (page) => {
      await expect(page.getByTestId("open-create-project-button")).toBeVisible();
    },
  },
  {
    path: "/agents",
    anchorTestId: "agents-page",
  },
  {
    path: "/settings?tab=providers",
    anchorTestId: "settings-page",
    extraCheck: async (page) => {
      await expect(page.getByTestId("add-provider-btn")).toBeVisible();
    },
  },
  {
    path: "/team",
    anchorTestId: "team-page-root",
    extraCheck: async (page) => {
      await expect(page.getByTestId("team-kpi-strip")).toBeVisible();
    },
  },
];

async function attachErrorCollectors(page: Page) {
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(msg.text());
    }
  });
  return { pageErrors, consoleErrors };
}

test.describe("V-Model 95% Coverage Gate E2E", () => {
  test("login route renders OAuth and backend target controls cleanly on desktop & mobile", async ({
    page,
  }) => {
    await installUatApiMocks(page);
    const { pageErrors, consoleErrors } = await attachErrorCollectors(page);

    for (const viewport of [
      { width: 1440, height: 900 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(viewport);
      await page.goto("/login", { waitUntil: "domcontentloaded" });
      await expect(page.getByTestId("login-page")).toBeVisible({ timeout: 15_000 });
      await expect(page.getByTestId("login-doubao-oauth-btn")).toBeVisible();
      await expect(page.getByTestId("login-workbuddy-oauth-btn")).toBeVisible();
      await expect(page.getByTestId("backend-target-card")).toBeVisible();

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow).toBeLessThanOrEqual(1);
    }

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test("authenticated core routes render without console/page errors or overflow on desktop (1440x900)", async ({
    page,
    baseURL,
  }) => {
    const resolvedBase = baseURL || process.env.BASE_URL || "http://localhost:3119";
    await installUatApiMocks(page);
    await seedUatAuthSession(page, resolvedBase);
    const { pageErrors, consoleErrors } = await attachErrorCollectors(page);

    await page.setViewportSize({ width: 1440, height: 900 });

    for (const route of AUTHENTICATED_ROUTES) {
      await page.goto(route.path, { waitUntil: "domcontentloaded" });
      await expect(page.getByTestId(route.anchorTestId)).toBeVisible({ timeout: 15_000 });
      if (route.extraCheck) {
        await route.extraCheck(page);
      }
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow, `Desktop overflow on ${route.path}`).toBeLessThanOrEqual(1);
    }

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test("authenticated core routes pass mobile viewport geometry (390x844)", async ({
    page,
    baseURL,
  }) => {
    const resolvedBase = baseURL || process.env.BASE_URL || "http://localhost:3119";
    await installUatApiMocks(page);
    await seedUatAuthSession(page, resolvedBase);
    const { pageErrors, consoleErrors } = await attachErrorCollectors(page);

    await page.setViewportSize({ width: 390, height: 844 });

    for (const route of AUTHENTICATED_ROUTES) {
      await page.goto(route.path, { waitUntil: "domcontentloaded" });
      await expect(page.getByTestId(route.anchorTestId)).toBeVisible({ timeout: 15_000 });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow, `Mobile overflow on ${route.path}`).toBeLessThanOrEqual(1);
    }

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
