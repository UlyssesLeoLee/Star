import { expect, test } from "@playwright/test";
import {
  BACKEND_URL,
  CROSS_MODULE_CONTEXT,
  FRONTEND_URL,
  seedCrossModuleSession,
} from "./fixtures/crossModuleSeed";

test.describe("Cross-Module Integration E2E", () => {
  test("1. Auth, BackendTarget & Local star-api-rest contract interoperability", async ({ request }) => {
    const health = await request.get(`${BACKEND_URL}/api/v1/health`);
    expect(health.status()).toBe(200);
    const healthJson = (await health.json()) as { status: string; install_root?: string };
    expect(healthJson.status).toBe("ok");
    expect(healthJson.install_root).toBeTruthy();

    const pubCfg = await request.get(`${FRONTEND_URL}/api/auth/public-config`);
    expect(pubCfg.status()).toBe(200);

    const logoutRes = await request.post(`${BACKEND_URL}/api/v1/auth/logout`);
    expect(logoutRes.status()).toBe(204);
    const setCookies = logoutRes.headersArray().filter((h) => h.name.toLowerCase() === "set-cookie");
    expect(setCookies.some((h) => h.value.includes("star_session=") && h.value.includes("Max-Age=0"))).toBe(true);
  });

  test("2. Canvas LangGraph Subgraph + Server CAS/409 conflict interoperability", async ({ context, page, request }) => {
    await seedCrossModuleSession(context, FRONTEND_URL, { useLocalBackend: true });
    const wtId = `${CROSS_MODULE_CONTEXT.worktreeId}-${Date.now()}`;

    await page.goto(`${FRONTEND_URL}/canvas`);
    const openOrFirst = page.locator("a[href^='/canvas/']").first();
    if (await openOrFirst.count()) {
      await openOrFirst.click();
    }

    // Verify server LangGraph CAS endpoint round-trip & 409 conflict protection
    const initialPut = await request.put(`${FRONTEND_URL}/api/langgraph/${wtId}`, {
      data: {
        baseVersion: 0,
        actorId: "e2e-actor-1",
        graph: {
          id: `lg-${wtId}`,
          name: "Cross-Module Subgraph",
          threadId: `thread-${wtId}`,
          stateSchema: { status: "str", human_approved: "bool" },
          initialState: { status: "init", human_approved: false },
          nodes: [
            { id: "__start__", label: "__start__", kind: "start", x: 60, y: 120, width: 140, height: 64, config: {} },
            { id: "sub_1", label: "子图节点 1", kind: "subgraph", x: 260, y: 120, width: 200, height: 84, config: { subgraphId: "child-flow" } },
            { id: "__end__", label: "__end__", kind: "end", x: 520, y: 120, width: 140, height: 64, config: {} },
          ],
          edges: [
            { id: "e1", source: "__start__", target: "sub_1", kind: "normal" },
            { id: "e2", source: "sub_1", target: "__end__", kind: "normal" },
          ],
        },
        stateOverrides: { human_approved: true },
      },
    });
    expect(initialPut.status()).toBe(200);
    const putBody = (await initialPut.json()) as { record: { version: number } };
    expect(putBody.record.version).toBe(1);

    const getRes = await request.get(`${FRONTEND_URL}/api/langgraph/${wtId}`);
    expect(getRes.status()).toBe(200);
    const getBody = (await getRes.json()) as { record: { graph: { nodes: Array<{ kind: string }> } } };
    expect(getBody.record.graph.nodes.some((n) => n.kind === "subgraph")).toBe(true);

    // Stale baseVersion 0 must fail with 409 Conflict
    const stalePut = await request.put(`${FRONTEND_URL}/api/langgraph/${wtId}`, {
      data: {
        baseVersion: 0,
        actorId: "e2e-actor-2",
        graph: getBody.record.graph,
        stateOverrides: {},
      },
    });
    expect(stalePut.status()).toBe(409);
  });

  test("3. Team Runtime/Daemon, Worker/Router squads, and AppHeader adaptive nav integration", async ({ context, page }) => {
    await seedCrossModuleSession(context, FRONTEND_URL, { useLocalBackend: true });
    await page.setViewportSize({ width: 1366, height: 840 });
    await page.goto(`${FRONTEND_URL}/team`, { waitUntil: "domcontentloaded" });

    await expect(page.getByTestId("primary-tabs")).toBeVisible();
    await expect(page.getByTestId("team-page-root")).toBeVisible();

    await page.getByTestId("team-tab-runtime").click();
    await expect(page.getByTestId("team-runtime-daemon-panel")).toBeVisible();
    await expect(page.getByTestId("team-worker-router-panel")).toBeVisible();
    await expect(page.getByTestId("team-runtime-daemon-panel")).toContainText(/在线|127\.0\.0\.1:8081/);

    // Narrow viewport collapses AppHeader navigation cleanly without breaking /team
    await page.setViewportSize({ width: 620, height: 800 });
    await expect(page.getByTestId("app-header")).toHaveAttribute("data-nav-density", "collapsed", {
      timeout: 5_000,
    });
    await page.getByTestId("header-nav-collapse-btn").click();
    await expect(page.getByTestId("header-nav-collapse-menu")).toBeVisible();
  });

  test("4. Physis 3D HUD, AppShell floating window bar, and expand/split/universe transitions", async ({ context, page }) => {
    await seedCrossModuleSession(context, FRONTEND_URL, {
      useLocalBackend: true,
      theme: "physis",
    });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${FRONTEND_URL}/inbox`, { waitUntil: "domcontentloaded" });

    await expect(page.getByTestId("physis-hud")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId("app-shell")).toHaveAttribute("data-physis-mode", "universe");
    await expect(page.getByTestId("physis-universe-hint")).toBeVisible();

    await page.getByTestId("physis-help-toggle").click();
    await expect(page.getByTestId("physis-help-popover")).toBeVisible();

    await page.getByTestId("physis-view-stage").click();
    await expect(page.getByTestId("app-shell")).toHaveAttribute("data-physis-mode", "stage");

    await page.getByTestId("physis-window-expand").click();
    await expect(page.getByTestId("app-shell")).toHaveAttribute("data-physis-expanded", "true");

    await page.getByTestId("physis-window-toggle-layout").click();
    await expect(page.getByTestId("app-shell")).toHaveAttribute("data-physis-mode", "split");

    await page.getByTestId("physis-window-close").click();
    await expect(page.getByTestId("app-shell")).toHaveAttribute("data-physis-mode", "universe");
  });

  test("5. Kanban work item projects onto Canvas panel and pins as a work_item_card", async ({ context, page }) => {
    await seedCrossModuleSession(context, FRONTEND_URL, {
      useLocalBackend: true,
    });
    // Create a real work item via Sprint/Backlog unified drawer (same store as Kanban)
    await page.goto(`${FRONTEND_URL}/sprint`, { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("sprint-backlog-add-card")).toBeVisible({ timeout: 10_000 });
    await page.getByTestId("sprint-backlog-add-card").click();
    await expect(page.getByTestId("work-item-drawer-title")).toBeVisible();
    await page.getByTestId("work-item-drawer-title").fill("E2E 看板联动画布任务");
    await page.getByTestId("work-item-drawer-create").click();
    await expect(page.getByTestId("work-item-drawer-root")).toBeHidden({ timeout: 5_000 });

    await page.goto(`${FRONTEND_URL}/canvas/cvs-001`, { waitUntil: "domcontentloaded" });
    await expect(
      page.getByTestId("canvas-tool-kanban").or(page.getByTestId("canvas-unbound-create")),
    ).toBeVisible({ timeout: 10_000 });
    const unboundCreate = page.getByTestId("canvas-unbound-create");
    if (await unboundCreate.isVisible().catch(() => false)) {
      await unboundCreate.click();
    }
    await expect(page.getByTestId("canvas-tool-kanban")).toBeVisible({ timeout: 10_000 });
    await page.getByTestId("canvas-tool-kanban").click();
    await expect(page.getByTestId("canvas-kanban-panel")).toBeVisible();
    const kanbanItem = page
      .locator('[data-testid^="canvas-kanban-item-"]')
      .filter({ hasText: "E2E 看板联动画布任务" })
      .first();
    await expect(kanbanItem).toBeVisible();

    await kanbanItem.locator('[data-testid^="canvas-kanban-pin-"]').click();
    await expect(kanbanItem.locator('[data-testid^="canvas-kanban-focus-"]')).toBeVisible();
  });

  test("6. .nema file task promotes into /sprint Backlog and renders in BacklogDropZone", async ({ context, page }) => {
    await seedCrossModuleSession(context, FRONTEND_URL, {
      useLocalBackend: true,
    });
    await page.goto(`${FRONTEND_URL}/inbox`);
    await page.evaluate(() => {
      const nemaKey = "star-nema-files";
      const parsed = {
        state: {
          nemaTasks: [
            {
              id: "nema-e2e-backlog-1",
              filePath: "src/engine/sync.ts",
              nemaPath: "src/engine/sync.ts.nema",
              title: "E2E Nema 同步进 Backlog",
              editors: ["Alice", "Bob"],
              source: "@what E2E Nema 同步进 Backlog\n@why 跨模块验证\n@how 直接入 Backlog\n@where src/engine/sync.ts\n@who Alice, Bob",
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            },
          ],
        },
        version: 0,
      };
      window.localStorage.setItem(nemaKey, JSON.stringify(parsed));
    });

    await page.goto(`${FRONTEND_URL}/sprint`);
    await expect(page.getByTestId("sprint-backlog-nema-import")).toBeVisible({ timeout: 10_000 });
    await page.getByTestId("sprint-import-nema-nema-e2e-backlog-1").click();
    await expect(page.getByTestId("sprint-backlog")).toContainText("E2E Nema 同步进 Backlog");
  });

  test("7. Multi-agent exclusivity & parallel scheduling in /team Runtime tab", async ({ context, page }) => {
    await seedCrossModuleSession(context, FRONTEND_URL, { useLocalBackend: true });
    await page.goto(`${FRONTEND_URL}/team`, { waitUntil: "domcontentloaded" });

    await page.getByTestId("team-tab-runtime").click();
    await expect(page.getByTestId("team-agent-parallel-panel")).toBeVisible();
    await expect(page.getByTestId("team-human-exclusivity-panel")).toBeVisible();

    // 1. Dispatch Agent-1 writing wt-core-checkout / src/core/runtime.rs -> running
    await page.getByTestId("team-dispatch-agent-name").fill("Agent-Alpha");
    await page.getByTestId("team-dispatch-worktree").fill("wt-core-checkout");
    await page.getByTestId("team-dispatch-path").fill("src/core/runtime.rs");
    await page.getByTestId("team-dispatch-agent-btn").click();
    await expect(page.getByTestId("team-agent-running-list")).toContainText("Agent-Alpha");

    // 2. Dispatch Agent-2 writing disjoint path src/core/other.rs -> parallel running
    await page.getByTestId("team-dispatch-agent-name").fill("Agent-Beta");
    await page.getByTestId("team-dispatch-path").fill("src/core/other.rs");
    await page.getByTestId("team-dispatch-agent-btn").click();
    await expect(page.getByTestId("team-agent-running-list")).toContainText("Agent-Beta");

    // 3. Dispatch Agent-3 writing conflicting path src/core/runtime.rs -> queued!
    await page.getByTestId("team-dispatch-agent-name").fill("Agent-Gamma");
    await page.getByTestId("team-dispatch-path").fill("src/core/runtime.rs");
    await page.getByTestId("team-dispatch-agent-btn").click();
    await expect(page.getByTestId("team-agent-queued-list")).toContainText("Agent-Gamma");
    await expect(page.getByTestId("team-agent-queued-list")).toContainText("同 Worktree/路径写排他阻塞");

    // 4. Complete Agent-Alpha -> Agent-Gamma auto-drains into running!
    const alphaCompleteBtn = page
      .locator('[data-testid^="team-agent-slot-"]')
      .filter({ hasText: "Agent-Alpha" })
      .locator('[data-testid^="team-agent-complete-"]');
    await alphaCompleteBtn.click();
    await expect(page.getByTestId("team-agent-running-list")).toContainText("Agent-Gamma");
  });
});
