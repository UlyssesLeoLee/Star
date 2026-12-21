import crypto from "node:crypto";
import { test, expect, type Page } from "@playwright/test";
import { installUatApiMocks } from "./mocks/uatMockHarness";

const DEFAULT_UAT_MOCK_SECRET = "star-uat-mock-session-secret-v1-deterministic";

function mintMockJwt(secret: string): string {
  const now = Math.floor(Date.now() / 1000);
  const b64u = (obj: Record<string, unknown>) =>
    Buffer.from(JSON.stringify(obj)).toString("base64url");
  const header = b64u({ alg: "HS256", typ: "JWT" });
  const payload = b64u({
    sub: "st-topology-user",
    user_id: "st-topology-user",
    tenant_id: "st-topology-tenant",
    email: "st@star.local",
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

const ROUTES = ["/inbox", "/agents", "/settings?tab=providers", "/analytics"] as const;
const VIEWPORTS = [
  { name: "desktop-1440", width: 1440, height: 900 },
  { name: "mobile-390", width: 390, height: 844 },
] as const;

const TOKEN =
  process.env.UAT_JWT?.trim() ||
  (process.env.STAR_SESSION_SECRET?.trim() || process.env.UAT_MOCK === "1"
    ? mintMockJwt(process.env.STAR_SESSION_SECRET?.trim() || DEFAULT_UAT_MOCK_SECRET)
    : null);

test.describe("ST Global Workspace Geometric Topology Invariants", () => {
  test.skip(!TOKEN, "Run with UAT_MOCK=1 or STAR_SESSION_SECRET");

  for (const vp of VIEWPORTS) {
    test(`G1/G7/G8/G9 hold across 4 core routes at ${vp.name}`, async ({ page, baseURL }) => {
      test.setTimeout(60_000);
      await seedMockSession(page, baseURL ?? "http://localhost:3105", TOKEN!);
      const pageErrors: string[] = [];
      page.on("pageerror", (e) => pageErrors.push(e.message));
      await page.setViewportSize({ width: vp.width, height: vp.height });

      for (const route of ROUTES) {
        await page.goto(route, { waitUntil: "domcontentloaded" });
        await expect(page).not.toHaveURL(/\/login/);
        const mainEl = page.locator("main").first();
        await expect(mainEl).toBeVisible({ timeout: 10_000 });

        // G1: Zero horizontal overflow
        const overflow = await page.evaluate(() => ({
          scrollW: document.documentElement.scrollWidth,
          innerW: window.innerWidth,
        }));
        expect(overflow.scrollW, `${route}@${vp.name} overflow`).toBeLessThanOrEqual(overflow.innerW);

        // G7: Main content never crushed below 300px
        const mainBox = await mainEl.boundingBox();
        expect(mainBox && mainBox.width >= 300, `${route}@${vp.name} main crushed`).toBe(true);

        // G8: Top header direct action buttons are pairwise disjoint (Area(A ∩ B) == 0)
        const overlaps = await page.evaluate(() => {
          const header = document.querySelector("header");
          if (!header) return [];
          const rects = Array.from(header.querySelectorAll("button, a"))
            .map((el) => {
              const r = el.getBoundingClientRect();
              const s = getComputedStyle(el);
              return s.display !== "none" && s.visibility !== "hidden" && r.width > 1 && r.height > 1
                ? { text: (el.textContent || "").trim().slice(0, 20), r }
                : null;
            })
            .filter((x): x is NonNullable<typeof x> => x !== null);
          const hits: string[] = [];
          for (let i = 0; i < rects.length; i++) {
            for (let j = i + 1; j < rects.length; j++) {
              const a = rects[i].r;
              const b = rects[j].r;
              const ix = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
              const iy = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
              if (ix > 1 && iy > 1) {
                hits.push(`${rects[i].text} vs ${rects[j].text}`);
              }
            }
          }
          return hits;
        });
        expect(overlaps, `${route}@${vp.name} header overlap`).toEqual([]);
      }

      // G9: Zero uncaught page errors
      expect(pageErrors).toEqual([]);
    });
  }
});
