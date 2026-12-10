// SPDX-License-Identifier: MIT OR Apache-2.0
// frontend/e2e/storage-location-settings.spec.ts
//
// 存储位置设置 (设置 -> 存储位置) 的 E2E。覆盖: 本机路径保存并刷新保留;
// Google 云端硬盘 / 百度网盘 位置只显示"未接入", 不执行授权, 不保存任何令牌。
// 本文件不做 OAuth 授权, 也不断言任何云端读写。
//
// 跑法 (playwright.config 的 webServer 会起 3000 端口的 dev server):
//   npx playwright test e2e/storage-location-settings.spec.ts --project=chromium

import { expect, test, type BrowserContext } from "@playwright/test";

test.use({ baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000" });
test.setTimeout(120_000);
// dev 模式下首次编译路由可能超过默认的 5 秒断言超时。
expect.configure({ timeout: 20_000 });

async function skipOnboarding(context: BrowserContext): Promise<void> {
  await context.addInitScript(() => {
    window.localStorage.setItem("star:onboarding-completed", "true");
  });
}

test("E2E-ST-01 存储位置: 本机路径保存并刷新保留; 云端位置显示未接入 (请求 D)", async ({ context, page }) => {
  await skipOnboarding(context);
  await page.goto("/settings?tab=storage");
  await expect(page.getByTestId("storage-panel")).toBeVisible();

  await page.getByTestId("storage-route-memory-mode").selectOption("location");
  await page.getByTestId("storage-route-memory-provider").selectOption("local");
  await page.getByTestId("storage-route-memory-path").fill("D:\\StarData\\memory");

  await page.getByTestId("storage-route-documents-mode").selectOption("location");
  await page.getByTestId("storage-route-documents-provider").selectOption("google_drive");
  await page.getByTestId("storage-route-documents-path").fill("/Star/docs");

  await page.getByTestId("storage-save").click();
  await expect(page.getByTestId("storage-notice")).toContainText("已保存");
  await expect(page.getByTestId("storage-connection-memory")).toContainText("已保存，读写尚未接入");
  await expect(page.getByTestId("storage-connection-documents")).toContainText("未接入：需要在该服务中完成授权");

  await page.reload();
  await expect(page.getByTestId("storage-status-memory")).toContainText("StarData");
  await expect(page.getByTestId("storage-connection-documents")).toContainText("未接入：需要在该服务中完成授权");
});
