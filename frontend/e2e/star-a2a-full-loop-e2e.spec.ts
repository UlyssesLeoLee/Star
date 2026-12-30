import crypto from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

const DEFAULT_UAT_MOCK_SECRET = "star-uat-mock-session-secret-v1-deterministic";

function mintLidianJwt(): string {
  const secret = process.env.STAR_SESSION_SECRET?.trim() || DEFAULT_UAT_MOCK_SECRET;
  const now = Math.floor(Date.now() / 1000);
  const b64u = (obj: Record<string, unknown>) =>
    Buffer.from(JSON.stringify(obj)).toString("base64url");
  const h = b64u({ alg: "HS256", typ: "JWT" });
  const p = b64u({
    sub: "usr-lidian727",
    user_id: "usr-lidian727",
    tenant_id: "tenant-lidian727",
    email: "lidian727@gmail.com",
    role: "super_admin",
    roles: ["super_admin", "tenant_admin", "user"],
    iat: now,
    exp: now + 3600,
  });
  const sig = crypto.createHmac("sha256", secret).update(`${h}.${p}`).digest("base64url");
  return `${h}.${p}.${sig}`;
}

async function seedLidianSession(page: Page, baseURL: string): Promise<void> {
  const jwt = mintLidianJwt();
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

test.describe("STAR Full Loop: Project -> Kanban -> Multica Agent -> Office A2A -> Canvas -> Git", () => {
  test("executes complete A2A Office software lifecycle inside STAR as lidian727@gmail.com", async ({
    page,
    baseURL,
  }) => {
    const resolvedBase = baseURL || "http://localhost:3119";
    await seedLidianSession(page, resolvedBase);

    // 1. Create A2A Office Project on /projects
    await page.goto("/projects", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("projects-page")).toBeVisible({ timeout: 15_000 });
    await page.getByTestId("open-create-project-button").click();
    await page.getByPlaceholder("My Awesome Project").fill("A2A办公软件开发项目");
    await page.getByTestId("create-project-submit").click();
    await expect(page.getByText("A2A办公软件开发项目").first()).toBeVisible({ timeout: 10_000 });

    // 2. Navigate to /kanban and create Doc, Dev, and Test Task Cards via top creation bar
    await page.goto("/kanban", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("kanban-create-title")).toBeEnabled({ timeout: 10_000 });

    for (const title of [
      "DOC-01 A2A办公软件要件与基本设计书",
      "DEV-01 A2A Office 核心引擎 (Writer/Calc/Deck + A2A协议)",
      "TEST-01 A2A Office 全链路自动化测试与验收",
    ]) {
      await page.getByTestId("kanban-create-title").fill(title);
      await page.getByTestId("kanban-create-submit").click();
      await expect(page.getByText(title).first()).toBeVisible({ timeout: 8_000 });
    }

    // Verify Multica stage-trigger switch is ON by default
    await expect(page.getByTestId("kanban-stage-trigger-toggle")).toContainText("开");

    // 3. Open /office, generate full A2A Office suite (Writer + Calc + Deck) and sync to Task Card + Branch
    await page.goto("/office", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("office-page")).toBeVisible({ timeout: 15_000 });
    await page.getByTestId("a2a-prompt-input").fill("A2A智能办公软件开发");
    await page.getByTestId("a2a-full-suite-btn").click();
    await expect(page.getByText(/A2A 汇报/).first()).toBeVisible({ timeout: 12_000 });
    await page.getByTestId("office-sync-task-btn").click();

    // 4. Open /canvas and verify it auto-resolves to the synced Project Infinite Canvas (no "画布未接入")
    await page.goto("/canvas", { waitUntil: "domcontentloaded" });
    await page.waitForURL(/\/canvas\/canvas-proj-/, { timeout: 15_000 });
    await expect(page.getByText("画布未接入")).toHaveCount(0);

    // 5. Open /git and verify Git repository management surface loads cleanly
    await page.goto("/git", { waitUntil: "domcontentloaded" });
    await expect(page.getByText(/A2A办公软件开发项目/).first()).toBeVisible({ timeout: 10_000 });
  });
});
