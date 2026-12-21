import { defineConfig, devices } from "@playwright/test";

const resolvedBaseURL = process.env.BASE_URL?.trim() || "http://localhost:3000";
const parsedBaseURL = new URL(resolvedBaseURL);
const resolvedPort = parsedBaseURL.port || (parsedBaseURL.protocol === "https:" ? "443" : "80");
const isRemoteTarget = /^https?:\/\/(?!localhost\b|127\.0\.0\.1\b)/i.test(resolvedBaseURL);
const skipWebServer = process.env.PLAYWRIGHT_SKIP_WEBSERVER === "1" || isRemoteTarget;
const chromiumChannel = process.env.PLAYWRIGHT_CHANNEL?.trim() || undefined;

export default defineConfig({
  testDir: "./e2e",
  // vitest test misplaced under e2e/, not a Playwright spec
  testIgnore: "**/redirects.spec.ts",
  fullyParallel: true,
  retries: 0,
  reporter: "list",
  use: {
    baseURL: resolvedBaseURL,
    trace: "on-first-retry",
  },
  // §4.1 跨浏览器覆盖 (per TEST-DESIGN-OPS-001 v0.2 §4.1 + 5-LEVEL-FULL brief §2.1)
  // 3 projects: chromium (默认) + firefox + webkit
  // 缺标: 跨浏览器 binary 下载 (per brief §6 缺口 #1 [M], CI 跑, 本地 MVP chromium-only)
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        ...(chromiumChannel ? { channel: chromiumChannel } : {}),
      },
    },
    { name: "firefox", use: { ...devices["Desktop Firefox"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
  ],
  webServer: skipWebServer
    ? undefined
    : {
        command:
          process.env.PLAYWRIGHT_PROD_SERVER === "1"
            ? `npx next start -p ${resolvedPort}`
            : `npx next dev -p ${resolvedPort}`,
        url: resolvedBaseURL,
        reuseExistingServer: !process.env.CI && process.env.UAT_MOCK !== "1",
        timeout: 120_000,
        env: {
          ...process.env,
          ...(process.env.UAT_MOCK === "1" && !process.env.STAR_SESSION_SECRET
            ? { STAR_SESSION_SECRET: "star-uat-mock-session-secret-v1-deterministic" }
            : {}),
        },
      },
});
