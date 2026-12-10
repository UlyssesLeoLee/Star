// SPDX-License-Identifier: MIT OR Apache-2.0
// frontend/e2e/memory-module.spec.ts
//
// 记忆模块 (docs/requirements/SRS-MEMORY-MODULE-001.md) 的 E2E, 覆盖 E2E-MU-01..06,
// 对应验收 AC-MU-01..09。数据只存在于本浏览器 localStorage; 压缩为确定性截断, 不调用模型;
// 生效预览只是预览, 未注入任何 Agent (AC-MU-07/08)。
//
// 跑法 (playwright.config 的 webServer 会起 3000 端口的 dev server):
//   npx playwright test e2e/memory-module.spec.ts --project=chromium

import { expect, test, type BrowserContext } from "@playwright/test";

test.use({ baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000" });
test.setTimeout(120_000);
// dev 模式下首次编译路由可能超过默认的 5 秒断言超时。
expect.configure({ timeout: 20_000 });

/** 挡掉首启引导遮罩, 对 context 内所有页面生效。 */
async function skipOnboarding(context: BrowserContext): Promise<void> {
  await context.addInitScript(() => {
    window.localStorage.setItem("star:onboarding-completed", "true");
  });
}

test("E2E-MU-01 记忆模块可进入, 四个页签可切换 (AC-MU-01)", async ({ context, page }) => {
  await skipOnboarding(context);
  await page.goto("/memory");
  await expect(page.getByTestId("memory-module")).toBeVisible();
  await expect(page.getByTestId("memory-tabs").getByRole("tab")).toHaveCount(4);

  await page.getByTestId("memory-tab-notebook").click();
  await expect(page.getByTestId("memory-notebook-panel")).toBeVisible();
  await page.getByTestId("memory-tab-policy").click();
  await expect(page.getByTestId("memory-policy-panel")).toBeVisible();
  await page.getByTestId("memory-tab-journal").click();
  await expect(page.getByTestId("memory-journal-panel")).toBeVisible();
  await page.getByTestId("memory-tab-project").click();
  await expect(page.getByTestId("memory-tab-project")).toHaveAttribute("aria-selected", "true");
});

test("E2E-MU-02 备忘记事本: 必填校验, 保存后可见; 同一条目的修订冲突被拒绝并可重新载入 (AC-MU-02, AC-MU-03)", async ({
  context,
  page,
}) => {
  await skipOnboarding(context);
  await page.goto("/memory");
  await page.getByTestId("memory-tab-notebook").click();

  // 标题为空时不保存
  await page.getByTestId("memory-notebook-new").click();
  await expect(page.getByTestId("memory-entry-editor")).toBeVisible();
  await page.getByTestId("memory-save").click();
  await expect(page.getByTestId("memory-entry-editor")).toBeVisible();
  await expect(page.getByTestId("memory-notebook-list")).not.toContainText("E2E 备忘");

  await page.getByTestId("memory-title").fill("E2E 备忘");
  await page.getByTestId("memory-content").fill("记得复核压缩口径");
  await page.getByTestId("memory-save").click();
  await expect(page.getByTestId("memory-notebook-list")).toContainText("E2E 备忘");

  // 页面 B 打开同一条目, 页面 A 先保存修改
  const pageB = await context.newPage();
  await pageB.goto("/memory");
  await pageB.getByTestId("memory-tab-notebook").click();
  await pageB.getByTestId("memory-notebook-list").getByText("E2E 备忘", { exact: true }).click();
  await expect(pageB.getByTestId("memory-title")).toHaveValue("E2E 备忘");

  await page.getByTestId("memory-notebook-list").getByText("E2E 备忘", { exact: true }).click();
  await page.getByTestId("memory-content").fill("A 修改");
  await page.getByTestId("memory-save").click();

  // 页面 B 以旧修订保存, 被拒绝并显示冲突提示; 重新载入后显示最新内容
  await pageB.getByTestId("memory-content").fill("B 修改");
  await pageB.getByTestId("memory-save").click();
  await expect(pageB.getByTestId("memory-conflict")).toBeVisible();
  await pageB.getByTestId("memory-reload").click();
  await expect(pageB.getByTestId("memory-content")).toHaveValue("A 修改");
});

test("E2E-MU-03 压缩策略: 占用计划可见, 说明压缩不调用模型, 上限设置刷新后保留 (AC-MU-04, AC-MU-08)", async ({
  context,
  page,
}) => {
  await skipOnboarding(context);
  await page.goto("/memory");
  await page.getByTestId("memory-tab-policy").click();
  await expect(page.getByTestId("memory-policy-panel")).toBeVisible();
  await expect(page.getByTestId("memory-plan-status")).toBeVisible();
  // 占用为 0 时进度条宽度为 0, Playwright 视其为不可见; 这里断言元素存在, 占用数值由 memory-plan-status 给出。
  await expect(page.getByTestId("memory-footprint-bar")).toBeAttached();
  await expect(page.getByTestId("memory-mechanisms")).toContainText("不调用模型");

  await page.getByTestId("memory-cap-percent").fill("80");
  await page.getByTestId("memory-policy-save").click();
  await expect(page.getByTestId("memory-policy-notice")).toBeVisible();
  await page.reload();
  await page.getByTestId("memory-tab-policy").click();
  await expect(page.getByTestId("memory-cap-percent")).toHaveValue("80");
});

test("E2E-MU-04 备忘日历: 切换月份不改变数据, 可回到今天 (AC-MU-05)", async ({ context, page }) => {
  await skipOnboarding(context);
  await page.goto("/memory");
  await page.getByTestId("memory-tab-notebook").click();
  const title = page.getByTestId("memory-calendar-title");
  await expect(title).toBeVisible();
  const initial = ((await title.textContent()) ?? "").trim();

  await page.getByTestId("memory-calendar-next").click();
  await expect(title).not.toHaveText(initial);
  await page.getByTestId("memory-calendar-today").click();
  await expect(title).toHaveText(initial);
});

test("E2E-MU-05 生效预览标注为预览, 未注入任何 Agent (AC-MU-06, AC-MU-07)", async ({ context, page }) => {
  await skipOnboarding(context);
  await page.goto("/memory");
  await page.getByTestId("memory-tab-journal").click();
  await expect(page.getByTestId("memory-journal-panel")).toBeVisible();
  await expect(page.getByTestId("memory-journal-panel")).toContainText("未注入任何 Agent");
  await expect(page.getByTestId("memory-effect")).toContainText("生效预览（预览，未注入）");
});

test("E2E-MU-06 要件定义导入: 逐条 FR/NFR 锚点, 重复编号跳过, 重复导入被拒绝 (AC-MU-09)", async ({
  context,
  page,
}) => {
  await skipOnboarding(context);
  await page.goto("/memory");
  await page.getByTestId("memory-tab-journal").click();
  await page.getByTestId("memory-requirement-import").locator("summary").click();

  const definition = [
    "| 编号 | 名称 |",
    "| FR-MU-020 | 压缩口径 |",
    "| NFR-MU-01 | 导入上限 |",
    "| FR-MU-020 | 重复编号 |",
  ].join("\n");
  await page.getByTestId("memory-requirement-text").fill(definition);
  await expect(page.getByTestId("memory-requirement-summary")).toContainText("识别 2 条");
  await expect(page.getByTestId("memory-requirement-summary")).toContainText("跳过 1 条");
  await expect(page.getByTestId("memory-requirement-preview-FR-MU-020")).toBeVisible();
  await page.getByTestId("memory-requirement-scope-ref").fill("e2e-scope");

  await page.getByTestId("memory-requirement-import-run").click();
  await expect(page.getByTestId("memory-requirement-report")).toContainText("已导入 2 条要件锚点");
  await expect(page.getByTestId("memory-requirement-report")).toContainText("跳过 1 条");

  // 相同编号再次导入: 作用域内唯一, 全部失败
  await page.getByTestId("memory-requirement-text").fill(definition.replace("| FR-MU-020 | 重复编号 |\n", ""));
  await page.getByTestId("memory-requirement-import-run").click();
  await expect(page.getByTestId("memory-requirement-report")).toContainText("失败 2 条");
});
