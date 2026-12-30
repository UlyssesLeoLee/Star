import crypto from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

const DEFAULT_UAT_MOCK_SECRET = "star-uat-mock-session-secret-v1-deterministic";

function mintJwt(): string {
  const secret = process.env.STAR_SESSION_SECRET?.trim() || DEFAULT_UAT_MOCK_SECRET;
  const now = Math.floor(Date.now() / 1000);
  const b64u = (obj: Record<string, unknown>) =>
    Buffer.from(JSON.stringify(obj)).toString("base64url");
  const h = b64u({ alg: "HS256", typ: "JWT" });
  const p = b64u({
    sub: "office-e2a-user",
    user_id: "office-e2a-user",
    tenant_id: "office-e2a-tenant",
    email: "office@star.local",
    role: "admin",
    roles: ["tenant_admin", "user"],
    iat: now,
    exp: now + 3600,
  });
  const sig = crypto.createHmac("sha256", secret).update(`${h}.${p}`).digest("base64url");
  return `${h}.${p}.${sig}`;
}

async function seedSession(page: Page, baseURL: string): Promise<void> {
  const jwt = mintJwt();
  const origin = new URL(baseURL);
  await page.context().addCookies([
    {
      name: "star_session",
      value: jwt,
      domain: origin.hostname,
      path: "/",
      httpOnly: true,
      secure: origin.protocol === "https:",
      sameSite: "Lax",
    },
    {
      name: "star_auth_exp",
      value: String(Date.now() + 7 * 24 * 60 * 60 * 1000),
      domain: origin.hostname,
      path: "/",
      httpOnly: false,
      secure: origin.protocol === "https:",
      sameSite: "Lax",
    },
  ]);
  await page.addInitScript((token: string) => {
    window.localStorage.setItem("star.access_token", token);
    window.localStorage.setItem(
      "star.auth.auto_login",
      JSON.stringify({ enabled: true, retentionDays: 7, expiresAtMs: Date.now() + 604_800_000 }),
    );
    window.sessionStorage.setItem("star.auth.tab_session", token);
    window.localStorage.setItem("star:onboarding-completed", "skipped");
  }, jwt);
}

test.describe("STAR A2A Office End-to-End Suite", () => {
  test("creates Writer, Calc (=SUM), Deck, and executes live A2A Agent-to-Agent collaboration", async ({
    page,
    baseURL,
  }) => {
    const resolvedBase = baseURL || "http://localhost:3119";
    await seedSession(page, resolvedBase);

    await page.goto("/office", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("office-page")).toBeVisible({ timeout: 15_000 });

    // 0. /.well-known/agent.json A2A discovery
    const cardRes = await page.request.get("/.well-known/agent.json");
    expect(cardRes.status()).toBe(200);
    const cardJson = (await cardRes.json()) as { name?: string };
    expect(cardJson.name).toBe("STAR A2A Office Agent");

    // 1. Writer + split preview
    await page.getByTestId("office-new-writer").click();
    await expect(page.getByTestId("office-writer-editor")).toBeVisible();
    await expect(page.getByTestId("office-writer-preview")).toBeVisible();

    // 2. Calc with live formula evaluation (=SUM(B2:B4) === 10)
    await page.getByTestId("office-new-calc").click();
    await expect(page.getByTestId("calc-cell-B5")).toHaveText("10");
    await page.getByTestId("calc-cell-B2").click();
    await page.getByTestId("office-calc-formula-bar").fill("5");
    await expect(page.getByTestId("calc-cell-B5")).toHaveText("12");

    // 3. Deck + Present mode
    await page.getByTestId("office-new-deck").click();
    await page.getByTestId("office-deck-present").click();
    await expect(page.getByTestId("office-deck-present")).toHaveText(/退出放映/);

    // 4. A2A Full Suite multi-agent orchestration (Writer + Calc + Deck) & Sync to STAR Task Card
    await page.getByTestId("a2a-prompt-input").fill("全套生成 A2A 智能办公软件");
    await page.getByTestId("a2a-full-suite-btn").click();
    await expect(page.getByText(/A2A 汇报/).first()).toBeVisible({ timeout: 12_000 });
    await page.getByTestId("office-sync-task-btn").click();
  });
});
