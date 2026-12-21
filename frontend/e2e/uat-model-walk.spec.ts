import crypto from "node:crypto";
import { test, expect, type Page } from "@playwright/test";
import { installUatApiMocks } from "./mocks/uatMockHarness";

const DEFAULT_UAT_MOCK_SECRET = "star-uat-mock-session-secret-v1-deterministic";

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function mintMockJwt(secret: string): string {
  const now = Math.floor(Date.now() / 1000);
  const b64u = (obj: Record<string, unknown>) =>
    Buffer.from(JSON.stringify(obj)).toString("base64url");
  const header = b64u({ alg: "HS256", typ: "JWT" });
  const payload = b64u({
    sub: "uat-mbt-user",
    user_id: "uat-mbt-user",
    tenant_id: "uat-mbt-tenant",
    email: "mbt@star.local",
    role: "admin",
    roles: ["tenant_admin", "user"],
    auth_provider: "doubao-work",
    iat: now,
    exp: now + 3600,
  });
  const sig = crypto.createHmac("sha256", secret).update(`${header}.${payload}`).digest("base64url");
  return `${header}.${payload}.${sig}`;
}

async function seedMockSession(page: Page, baseURL: string, token: string): Promise<void> {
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
    window.localStorage.setItem("star.access_token", jwt);
    window.localStorage.setItem(
      "star.auth.auto_login",
      JSON.stringify({ enabled: true, retentionDays: 7, expiresAtMs: Date.now() + 604_800_000 }),
    );
    window.sessionStorage.setItem("star.auth.tab_session", jwt);
    window.localStorage.setItem("star:onboarding-completed", "skipped");
  }, token);
}

const TOKEN =
  process.env.UAT_JWT?.trim() ||
  (process.env.STAR_SESSION_SECRET?.trim() || process.env.UAT_MOCK === "1"
    ? mintMockJwt(process.env.STAR_SESSION_SECRET?.trim() || DEFAULT_UAT_MOCK_SECRET)
    : null);

test.describe("UAT Model-Based Finite-State Random Walk (10 deterministic steps)", () => {
  test.skip(!TOKEN, "Run with UAT_MOCK=1 or STAR_SESSION_SECRET");

  test("preserves layout, auth, and error-free invariants across every transition", async ({
    page,
    baseURL,
  }) => {
    test.setTimeout(60_000);
    await seedMockSession(page, baseURL ?? "http://localhost:3105", TOKEN!);
    const pageErrors: string[] = [];
    page.on("pageerror", (e) => pageErrors.push(e.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/inbox", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("right-chat-rail")).toBeVisible({ timeout: 10_000 });

    const rng = mulberry32(20261221);
    const routes = ["/inbox", "/agents", "/analytics", "/settings?tab=providers"] as const;

    for (let step = 0; step < 10; step++) {
      const action = Math.floor(rng() * 6);
      if (action < 4) {
        await page.goto(routes[action], { waitUntil: "domcontentloaded" });
      } else if (action === 4) {
        const expandBtn = page.getByTestId("chat-rail-expand");
        if (await expandBtn.isVisible().catch(() => false)) {
          await expandBtn.click();
        }
      } else {
        const dmToggle = page.getByTestId("chat-rail-dm-toggle");
        if (await dmToggle.isVisible().catch(() => false)) {
          await dmToggle.click();
        }
      }

      await expect(page).not.toHaveURL(/\/login/);
      const mainBox = await page.locator("main").first().boundingBox();
      expect(mainBox && mainBox.width >= 300, `step ${step} crushed main`).toBe(true);
      const overflow = await page.evaluate(() => ({
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth,
      }));
      expect(overflow.scrollW, `step ${step} overflow`).toBeLessThanOrEqual(overflow.innerW);
    }

    expect(pageErrors).toEqual([]);
  });
});
