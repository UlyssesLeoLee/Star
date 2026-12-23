import type { Page } from "@playwright/test";

/**
 * Deterministic Playwright Mock Harness for UAT (`UAT_MOCK=1`).
 *
 * Intercepts external provider, Rust backend (`/api/v1/*`), and streaming chat
 * routes so that UAT-01..UAT-05 run end-to-end with zero external network
 * dependencies and zero skipped test cases.
 */
export async function installUatApiMocks(page: Page): Promise<void> {
  // Catch-all for Rust backend proxy routes so local 8081 secret mismatches never 401 & clearSession()
  await page.route("**/api/v1/**", async (route) => {
    const url = route.request().url();
    if (url.includes("/auth/admin")) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          admin: {
            is_platform_operator: false,
            role: "admin",
          },
        }),
      });
      return;
    }
    if (url.includes("/auth/me")) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          user_id: "uat-acceptance-user",
          tenant_id: "uat-acceptance-tenant",
          email: "uat@star.local",
          role: "admin",
        }),
      });
      return;
    }
    if (url.includes("/tenants")) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          tenants: [{ id: "uat-acceptance-tenant", name: "UAT Workspace", role: "admin" }],
        }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ items: [], data: [], ok: true }),
    });
  });

  await page.route("**/api/providers/*/session", async (route) => {
    const url = route.request().url();
    const provider = url.includes("/workbuddy/")
      ? "workbuddy"
      : url.includes("/google/")
        ? "google-ai"
        : "doubao-work";
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ok: true,
        connected: true,
        provider,
        session: {
          connected: true,
          accountId: `uat-${provider}-acct`,
          accountName: `UAT ${provider} Account`,
          workspaceName: "UAT Workspace",
          authMode: "oauth",
          baseUrl: "https://example.invalid/v1",
          issuedAt: Date.now(),
          expiresAt: Date.now() + 86_400_000,
          hasToken: true,
          hasApiKey: false,
        },
        models: [
          {
            id: `${provider}-pro`,
            name: `${provider} Pro (Mock)`,
            provider,
            contextWindow: 128_000,
            capabilities: ["chat", "tools"],
          },
          {
            id: `${provider}-fast`,
            name: `${provider} Fast (Mock)`,
            provider,
            contextWindow: 128_000,
            capabilities: ["chat"],
          },
        ],
      }),
    });
  });

  await page.route("**/api/providers/*/models", async (route) => {
    const url = route.request().url();
    const provider = url.includes("/workbuddy/")
      ? "workbuddy"
      : url.includes("/google/")
        ? "google-ai"
        : "doubao-work";
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ok: true,
        provider,
        source: "uat_mock",
        syncedAt: Date.now(),
        session: {
          connected: true,
          accountId: `uat-${provider}-acct`,
          accountName: `UAT ${provider} Account`,
          workspaceName: "UAT Workspace",
          authMode: "oauth",
          baseUrl: "https://example.invalid/v1",
          issuedAt: Date.now(),
          expiresAt: Date.now() + 86_400_000,
          hasToken: true,
          hasApiKey: false,
        },
        models: [
          {
            id: `${provider}-pro`,
            name: `${provider} Pro (Mock)`,
            provider,
            contextWindow: 128_000,
            capabilities: ["chat", "tools"],
          },
          {
            id: `${provider}-fast`,
            name: `${provider} Fast (Mock)`,
            provider,
            contextWindow: 128_000,
            capabilities: ["chat"],
          },
        ],
      }),
    });
  });

  await page.route("**/api/v1/agents**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        items: [
          {
            id: "ag-uat-architect",
            name: "Architect",
            role: "Project Manager",
            status: "online",
            model: "doubao-pro",
          },
          {
            id: "ag-uat-verifier",
            name: "Verifier",
            role: "QA Engineer",
            status: "idle",
            model: "workbuddy-pro",
          },
        ],
      }),
    });
  });

  await page.route("**/api/v1/argo/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ nodes: [], status: "mocked" }),
    });
  });

  await page.route("**/api/agent/chat", async (route) => {
    if (route.request().method() !== "POST") {
      await route.continue();
      return;
    }
    const ssePayload = [
      `data: ${JSON.stringify({ type: "text-delta", delta: "[UAT Mock] " })}\n\n`,
      `data: ${JSON.stringify({ type: "text-delta", delta: "Workflow verified cleanly." })}\n\n`,
      `data: ${JSON.stringify({ type: "finish", finishReason: "stop" })}\n\n`,
    ].join("");
    await route.fulfill({
      status: 200,
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
      },
      body: ssePayload,
    });
  });
}
