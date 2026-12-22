import crypto from "node:crypto";
import { test, expect, type Page } from "@playwright/test";
import { installUatApiMocks } from "./mocks/uatMockHarness";

const DEFAULT_UAT_MOCK_SECRET = "star-uat-mock-session-secret-v1-deterministic";

function resolveE2eToken(): string {
  const explicit = process.env.UAT_JWT?.trim();
  if (explicit) return explicit;

  const secret = process.env.STAR_SESSION_SECRET?.trim() || DEFAULT_UAT_MOCK_SECRET;
  const now = Math.floor(Date.now() / 1000);
  const b64u = (obj: Record<string, unknown>) =>
    Buffer.from(JSON.stringify(obj)).toString("base64url");
  const header = b64u({ alg: "HS256", typ: "JWT" });
  const payload = b64u({
    sub: "e2e-team-user",
    user_id: "e2e-team-user",
    tenant_id: "ten-acme",
    email: "team-e2e@star.local",
    role: "admin",
    roles: ["tenant_admin", "admin", "user"],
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

const SEEDED_STORE_STATE = {
  version: 2,
  state: {
    tenantId: "ten-acme",
    tenants: [
      {
        id: "ten-acme",
        name: "ACME Studio",
        slug: "acme",
        plan: "enterprise",
        status: "active",
        created_at: "2026-10-01T00:00:00Z",
        seat_limit: 200,
      },
    ],
    identities: [
      {
        id: "usr-001",
        tenant_id: "ten-acme",
        email: "ulysses@acme.studio",
        display_name: "Ulysses",
        provider: "github",
        type: "human",
        status: "active",
        mfa_enabled: true,
      },
      {
        id: "usr-002",
        tenant_id: "ten-acme",
        email: "hera@acme.studio",
        display_name: "Hera",
        provider: "google",
        type: "human",
        status: "active",
        mfa_enabled: true,
      },
      {
        id: "agent-001",
        tenant_id: "ten-acme",
        email: "coding-agent@acme.studio",
        display_name: "Coding Agent",
        provider: "local-runtime-device",
        type: "agent",
        status: "active",
        mfa_enabled: true,
      },
      {
        id: "agent-002",
        tenant_id: "ten-acme",
        email: "verifier-agent@acme.studio",
        display_name: "Verifier Agent",
        provider: "local-runtime-device",
        type: "agent",
        status: "active",
        mfa_enabled: false,
      },
    ],
    agentSessions: [
      {
        id: "ag-001",
        name: "Coding Session",
        tenant_id: "ten-acme",
        project_id: "prj-physis",
        worktree_id: "wt-001",
        agent_kind: "claude-sonnet",
        status: "executing",
        current_step: "tool.call:edit_file",
        token_usage: { input: 24000, output: 8000, total: 32000 },
        cost_summary: { usd: 0.42, budget_usd: 5.0 },
        started_at: "2026-12-20T09:00:00Z",
      },
      {
        id: "ag-002",
        name: "Verify Session",
        tenant_id: "ten-acme",
        project_id: "prj-physis",
        worktree_id: "wt-002",
        agent_kind: "codex",
        status: "completed",
        current_step: "validation.pass",
        token_usage: { input: 12000, output: 3000, total: 15000 },
        cost_summary: { usd: 0.18, budget_usd: 3.0 },
        started_at: "2026-12-20T08:00:00Z",
        ended_at: "2026-12-20T08:15:00Z",
      },
    ],
    localRuntimes: [
      {
        id: "lr-001",
        tenant_id: "ten-acme",
        device_id: "dev-001",
        hostname: "Ulysses-MBP",
        status: "online",
        bound_user_id: "usr-001",
        bound_tenant_id: "ten-acme",
        mount_root: "/Users/ulysses/dev",
        last_heartbeat_at: "2026-12-20T10:00:00Z",
        policy_violations: 0,
      },
      {
        id: "lr-002",
        tenant_id: "ten-acme",
        device_id: "dev-002",
        hostname: "Ares-MacStudio",
        status: "offline",
        bound_user_id: "usr-002",
        bound_tenant_id: "ten-acme",
        mount_root: "/Users/ares/dev",
        last_heartbeat_at: "2026-12-20T07:00:00Z",
        policy_violations: 0,
      },
    ],
    workItems: [],
    board: {
      id: "board-001",
      tenant_id: "ten-acme",
      project_id: "prj-physis",
      name: "E2E Board",
      columns: [],
    },
    agentSettings: {},
    refactorRounds: [],
    refactorBoardConfigs: {},
  },
};

async function seedAuthenticatedSession(
  page: Page,
  baseURL: string,
  token: string,
): Promise<void> {
  if (!process.env.UAT_JWT?.trim() || process.env.UAT_MOCK === "1") {
    await installUatApiMocks(page);
    await page.route("**/api/v1/runtime", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          data: [
            {
              id: "rt-e2e-01",
              tenant_id: "ten-acme",
              device_id: "dev-e2e-01",
              hostname: "e2e-workstation-01",
              status: "online",
              bound_user_id: "usr-001",
              bound_tenant_id: "ten-acme",
              mount_root: "D:/Star",
              last_heartbeat_at: "2026-12-22T10:00:00Z",
              policy_violations: 0,
            },
            {
              id: "rt-e2e-02",
              tenant_id: "ten-acme",
              device_id: "dev-e2e-02",
              hostname: "e2e-runner-02",
              status: "offline",
              bound_user_id: "usr-002",
              bound_tenant_id: "ten-acme",
              mount_root: "/srv/runner",
              last_heartbeat_at: "2026-12-22T09:00:00Z",
              policy_violations: 0,
            },
          ],
        }),
      });
    });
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

  await page.addInitScript(
    ({ jwt, storeJson }) => {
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
        if (!window.localStorage.getItem("star-store:v1")) {
          window.localStorage.setItem("star-store:v1", storeJson);
        }
      } catch {
        /* ignore storage errors */
      }
    },
    { jwt: token, storeJson: JSON.stringify(SEEDED_STORE_STATE) },
  );
}

const VIEWPORTS = [
  { name: "desktop-1440", width: 1440, height: 900, isDesktop: true },
  { name: "mobile-390", width: 390, height: 844, isDesktop: false },
] as const;

test.describe("/team Responsive Command-Center E2E", () => {
  for (const vp of VIEWPORTS) {
    test(`renders KPI strip, directory/governance/squads & interactive filters cleanly at ${vp.name}`, async ({
      page,
      baseURL,
    }) => {
      const resolvedBase = baseURL ?? "http://localhost:3000";
      const token = resolveE2eToken();
      await seedAuthenticatedSession(page, resolvedBase, token);

      const pageErrors: string[] = [];
      page.on("pageerror", (err) => pageErrors.push(err.message));

      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto("/team", { waitUntil: "domcontentloaded" });

      await expect(page).not.toHaveURL(/\/login/);
      await expect(page.getByTestId("team-page-root")).toBeVisible({ timeout: 15_000 });

      // 1. KPI strip (4 cards) visible & reflecting seeded counts
      const kpiStrip = page.getByTestId("team-kpi-strip");
      await expect(kpiStrip).toBeVisible();
      await expect(page.getByTestId("team-kpi-total-members")).toContainText("4");
      await expect(page.getByTestId("team-kpi-human-agent")).toContainText("2");
      await expect(page.getByTestId("team-kpi-active-sessions")).toContainText("1");
      await expect(page.getByTestId("team-kpi-runtime-status")).toBeVisible();

      // 2. Directory, Governance, and TeamPanel squad regions visible
      const directoryPanel = page.getByTestId("team-directory-panel");
      const governancePanel = page.getByTestId("team-governance-panel");
      const squadsRegion = page.getByTestId("team-command-squads-region");
      const teamPanel = page.getByTestId("team-panel");

      await expect(directoryPanel).toBeVisible();
      await expect(governancePanel).toBeVisible();
      await expect(page.getByTestId("team-tenant-governance-card")).toBeVisible();
      await expect(page.getByTestId("team-provider-governance-card")).toBeVisible();
      await expect(page.getByTestId("team-squad-governance-card")).toBeVisible();
      await expect(squadsRegion).toBeVisible();
      await expect(teamPanel).toBeVisible();
      await expect(page.getByTestId("team-runtime-row-rt-e2e-01")).toBeVisible();
      await expect(page.getByTestId("team-squad-row-sq-001")).toBeVisible();

      // 3. Responsive 2-column desktop vs cleanly stacked mobile layout
      const dirBox = await directoryPanel.boundingBox();
      const govBox = await governancePanel.boundingBox();
      expect(dirBox).not.toBeNull();
      expect(govBox).not.toBeNull();

      if (vp.isDesktop) {
        expect(govBox!.x, "Governance panel should sit right of Directory panel on 1440px").toBeGreaterThanOrEqual(
          dirBox!.x + dirBox!.width - 2,
        );
        const rtSection = teamPanel.getByLabel("Runtime / Daemon 管理");
        const sqSection = teamPanel.getByLabel("Worker / Router 小队");
        const rtBox = await rtSection.boundingBox();
        const sqBox = await sqSection.boundingBox();
        expect(rtBox).not.toBeNull();
        expect(sqBox).not.toBeNull();
        expect(sqBox!.x, "TeamPanel squads should sit beside Runtime card on xl desktop").toBeGreaterThanOrEqual(
          rtBox!.x + rtBox!.width - 2,
        );
      } else {
        expect(govBox!.y, "Governance panel should stack below Directory panel on 390px").toBeGreaterThanOrEqual(
          dirBox!.y + dirBox!.height - 2,
        );
      }

      // 4. Interactive Human / Agent / All filter switching + keyword filter
      await expect(page.getByTestId("team-directory-humans")).toBeVisible();
      await expect(page.getByTestId("team-directory-agents")).toBeVisible();
      await expect(page.getByTestId("team-member-usr-001")).toBeVisible();
      await expect(page.getByTestId("team-member-agent-001")).toBeVisible();

      await page.getByTestId("team-filter-human").click();
      await expect(page.getByTestId("team-directory-humans")).toBeVisible();
      await expect(page.getByTestId("team-directory-agents")).toHaveCount(0);

      await page.getByTestId("team-filter-agent").click();
      await expect(page.getByTestId("team-directory-agents")).toBeVisible();
      await expect(page.getByTestId("team-directory-humans")).toHaveCount(0);

      await page.getByTestId("team-filter-all").click();
      await expect(page.getByTestId("team-directory-humans")).toBeVisible();
      await expect(page.getByTestId("team-directory-agents")).toBeVisible();

      const searchInput = page.getByTestId("team-member-search");
      await searchInput.fill("Coding");
      await expect(page.getByTestId("team-member-agent-001")).toBeVisible();
      await expect(page.getByTestId("team-member-usr-001")).toHaveCount(0);
      await expect(page.getByTestId("team-directory-humans-empty")).toBeVisible();
      await page.getByTestId("team-member-search-clear").click();
      await expect(page.getByTestId("team-member-usr-001")).toBeVisible();

      // 5. Action buttons inside TeamPanel never clip or wrap mid-word
      const panelButtonChecks = await teamPanel.evaluate((root) => {
        const vw = window.innerWidth;
        const buttons = Array.from(root.querySelectorAll("button"));
        return buttons
          .filter((btn) => {
            const rect = btn.getBoundingClientRect();
            const style = window.getComputedStyle(btn);
            return style.display !== "none" && style.visibility !== "hidden" && rect.width > 0 && rect.height > 0;
          })
          .map((btn) => {
            const rect = btn.getBoundingClientRect();
            return {
              text: btn.innerText.trim(),
              height: rect.height,
              right: rect.right,
              overflowsViewport: rect.right > vw + 1,
            };
          });
      });
      for (const b of panelButtonChecks) {
        expect(b.height, `TeamPanel button "${b.text}" wrapped onto multiple lines`).toBeLessThanOrEqual(42);
        expect(b.overflowsViewport, `TeamPanel button "${b.text}" clipped past viewport`).toBe(false);
      }

      // 6. Zero horizontal overflow across initial view and all secondary tabs
      for (const tabId of ["members", "runtime", "providers", "squads", "sessions"] as const) {
        await page.getByTestId(`team-tab-${tabId}`).click();
        await expect(page.getByTestId(`team-section-${tabId}`)).toBeVisible();
        const overflow = await page.evaluate(() => ({
          docScrollWidth: document.documentElement.scrollWidth,
          bodyScrollWidth: document.body.scrollWidth,
          innerWidth: window.innerWidth,
        }));
        expect(
          overflow.docScrollWidth,
          `doc horizontal overflow on tab ${tabId} at ${vp.name}`,
        ).toBeLessThanOrEqual(overflow.innerWidth + 1);
        expect(
          overflow.bodyScrollWidth,
          `body horizontal overflow on tab ${tabId} at ${vp.name}`,
        ).toBeLessThanOrEqual(overflow.innerWidth + 1);
      }

      expect(pageErrors, `Uncaught page errors at ${vp.name}`).toEqual([]);
    });
  }

  test("fail-closed: unauthenticated request to /team redirects to /login", async ({ page }) => {
    await page.goto("/team", { waitUntil: "domcontentloaded" });
    await expect(page).toHaveURL(/\/login/);
  });
});
