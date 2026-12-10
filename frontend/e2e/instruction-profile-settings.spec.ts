// SPDX-License-Identifier: MIT OR Apache-2.0
// frontend/e2e/instruction-profile-settings.spec.ts
//
// 指令配置 (docs/requirements/SRS-INSTRUCTION-PROFILE-001.md) 的 E2E, 覆盖 E2E-IP-01..07,
// 对应验收 AC-IP-01..09。数据只存在于本浏览器 localStorage; 执行适配器未接入,
// 因此本文件不断言任何模型调用或工具执行 (AC-IP-11: 执行未接入需显示)。
//
// 跑法 (playwright.config 的 webServer 会起 3000 端口的 dev server):
//   npx playwright test e2e/instruction-profile-settings.spec.ts --project=chromium

import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test";

test.use({ baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000" });
test.setTimeout(120_000);
// dev 模式下首次编译路由可能超过默认的 5 秒断言超时。
expect.configure({ timeout: 20_000 });

/** 挡掉首启引导遮罩 (与 diff-annotation.spec.ts 相同做法), 对 context 内所有页面生效。 */
async function skipOnboarding(context: BrowserContext): Promise<void> {
  await context.addInitScript(() => {
    window.localStorage.setItem("star:onboarding-completed", "true");
  });
}

function systemPromptItem(page: Page, name: string): Locator {
  return page.getByTestId(/^system-prompt-item-/).filter({ hasText: name });
}

async function createSystemPrompt(page: Page, name: string, content: string): Promise<void> {
  await page.getByTestId("system-prompt-new").click();
  await page.getByTestId("system-prompt-name").fill(name);
  await page.getByTestId("system-prompt-content").fill(content);
  await page.getByTestId("system-prompt-save").click();
  await expect(page.getByTestId("system-prompt-notice")).toContainText("已新建");
}

/** 若任务卡抽屉仍打开则关闭, 并确认其已卸载。 */
async function closeDrawerIfOpen(page: Page): Promise<void> {
  const close = page.getByTestId("work-item-drawer-close");
  if ((await close.count()) > 0) await close.first().click();
  await expect(page.getByTestId("work-item-drawer-root")).toHaveCount(0);
}

/**
 * 在看板"待办"列新建一张任务卡 (本地模式下的列内新建入口)。
 * 看板按所选 Branch 隔离: 未选分支时新建的卡不归属任何分支, 在看板中不可见。
 * 因此先在目录树选中演示分支 feat/core-demo (所选分支会持久化), 再新建。
 */
async function createCardInTodo(page: Page, title: string): Promise<void> {
  await page.goto("/kanban");
  await page.getByRole("treeitem", { name: "feat/core-demo", exact: true }).click();
  await page.goto("/kanban");
  const board = page.getByTestId("kanban-board-view");
  await expect(board).toBeVisible();
  await page.getByTestId("kanban-column-add-card-todo").click();
  await page.getByTestId("work-item-drawer-title").fill(title);
  await page.getByTestId("work-item-drawer-create").click();
  // 创建被拒绝时抽屉顶部会给出原因 (如缺少租户或报告人上下文); 先读出原因再关闭抽屉, 避免把它吞掉。
  const failure = page.getByTestId("work-item-drawer-create-failure");
  const rejected = await failure.waitFor({ state: "visible", timeout: 3_000 }).then(
    () => true,
    () => false,
  );
  if (rejected) {
    throw new Error(`任务卡未能创建: ${(await failure.innerText()).replace(/\s+/g, " ").trim()}`);
  }
  await closeDrawerIfOpen(page);
  const shown = await board
    .getByText(title, { exact: true })
    .waitFor({ state: "visible", timeout: 5_000 })
    .then(
      () => true,
      () => false,
    );
  if (!shown) {
    // 已知缺口 G-IP-12 (看板既有行为, 非指令配置模块): 本地模式下看板列只显示 localOnly 为 true 的任务,
    // 而抽屉的本地创建未设置该标记, 新卡不会出现在列中。修复前此处失败是预期结果。
    throw new Error(
      "任务卡已提交但未在所选 Branch 的看板列中出现 (已知缺口 G-IP-12: 本地创建的任务卡 localOnly 为 false, 看板列只显示 localOnly 任务)",
    );
  }
}

/** 打开任务卡详情抽屉 (默认"详情"页签), 并确认绑定区可见。 */
async function openCard(page: Page, title: string): Promise<void> {
  await page.getByTestId("kanban-board-view").getByText(title, { exact: true }).click();
  await expect(page.getByTestId("work-item-drawer-root")).toBeVisible();
  await expect(page.getByTestId("task-binding-section")).toBeVisible();
}

async function selectSystemPromptBinding(page: Page, name: string): Promise<void> {
  await page.getByTestId("task-binding-select-system-prompt").selectOption({ label: name });
}

test("E2E-IP-01 指令配置三个子页面可进入, 未知子路由不渲染面板 (AC-IP-01)", async ({ context, page }) => {
  await skipOnboarding(context);
  await page.goto("/settings/instructions/system-prompts");
  await expect(page.getByTestId("instruction-settings-tabs")).toBeVisible();
  await expect(page.getByTestId("instruction-settings-tab-system-prompts")).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("system-prompt-panel")).toBeVisible();

  await page.getByTestId("instruction-settings-tab-function-calling").click();
  await expect(page).toHaveURL(/\/settings\/instructions\/function-calling$/);
  await expect(page.getByTestId("function-calling-panel")).toBeVisible();

  await page.getByTestId("instruction-settings-tab-turn-guidance").click();
  await expect(page).toHaveURL(/\/settings\/instructions\/turn-guidance$/);
  await expect(page.getByTestId("turn-guidance-panel")).toBeVisible();

  await page.goto("/settings/instructions/not-a-tab");
  await expect(page.getByTestId("system-prompt-panel")).toHaveCount(0);
  await expect(page.getByTestId("function-calling-panel")).toHaveCount(0);
  await expect(page.getByTestId("turn-guidance-panel")).toHaveCount(0);
  await expect(page.getByText(/404|could not be found/i).first()).toBeVisible();
});

test("E2E-IP-02 系统提示词: 必填与重名校验, 保存后刷新仍保留, 标注执行未接入 (AC-IP-02, AC-IP-11)", async ({
  context,
  page,
}) => {
  await skipOnboarding(context);
  await page.goto("/settings/instructions/system-prompts");
  await expect(page.getByTestId("system-prompt-panel")).toContainText("执行状态：未接入");
  await expect(page.getByTestId("system-prompt-panel")).toContainText("只保存在本浏览器");
  await expect(page.getByTestId("system-prompt-panel")).toContainText("服务端同步未接入");

  // 空名称与空正文被拒绝, 列表不新增
  await page.getByTestId("system-prompt-new").click();
  await page.getByTestId("system-prompt-save").click();
  await expect(page.getByTestId("system-prompt-editor-notice")).toContainText("请先修正上方的问题");
  await expect(page.getByTestId(/^system-prompt-item-/)).toHaveCount(0);

  await page.getByTestId("system-prompt-name").fill("E2E 默认规范");
  await page.getByTestId("system-prompt-content").fill("你是严谨的助手。");
  await expect(page.getByTestId("system-prompt-content-count")).toContainText("/ 20000");
  await page.getByTestId("system-prompt-save").click();
  await expect(page.getByTestId("system-prompt-notice")).toContainText("已新建");
  await expect(systemPromptItem(page, "E2E 默认规范")).toHaveCount(1);

  // 同类重名被拒绝: 列表仍只有一条, 编辑器显示原因
  await page.getByTestId("system-prompt-new").click();
  await page.getByTestId("system-prompt-name").fill("E2E 默认规范");
  await page.getByTestId("system-prompt-content").fill("另一段正文");
  await page.getByTestId("system-prompt-save").click();
  await expect(page.getByTestId("system-prompt-editor-notice")).not.toBeEmpty();
  await expect(page.getByTestId(/^system-prompt-item-/)).toHaveCount(1);

  await page.reload();
  await expect(systemPromptItem(page, "E2E 默认规范")).toHaveCount(1);
});

test("E2E-IP-03 修订号冲突: 另一标签页已改写时保存被拒绝, 原数据不变, 可重新载入 (AC-IP-03, AC-IP-09)", async ({
  context,
  page,
}) => {
  await skipOnboarding(context);
  await page.goto("/settings/instructions/system-prompts");
  await createSystemPrompt(page, "冲突配置", "A 版本");

  const pageB = await context.newPage();
  await pageB.goto("/settings/instructions/system-prompts");
  await systemPromptItem(pageB, "冲突配置").click();
  await expect(pageB.getByTestId("system-prompt-content")).toHaveValue("A 版本");

  // 页面 A 保存修改: 版本 1 -> 2
  await systemPromptItem(page, "冲突配置").click();
  await page.getByTestId("system-prompt-content").fill("A 修改");
  await page.getByTestId("system-prompt-save").click();
  await expect(page.getByTestId("system-prompt-editor-notice")).toContainText("已保存（版本 2）");

  // 页面 B 通过跨标签页同步收到外部变更提示
  await expect(pageB.getByText("该配置已被其他窗口修改")).toBeVisible();

  // 页面 B 仍携带旧版本写入, 被拒绝
  await pageB.getByTestId("system-prompt-content").fill("B 修改");
  await pageB.getByTestId("system-prompt-save").click();
  await expect(pageB.getByTestId("system-prompt-editor-notice")).toContainText("保存被拒绝");

  // 原数据不变: 页面 A 刷新后仍是 A 修改
  await page.reload();
  await systemPromptItem(page, "冲突配置").click();
  await expect(page.getByTestId("system-prompt-content")).toHaveValue("A 修改");

  // 页面 B 重新载入后显示最新版本
  await pageB.getByRole("button", { name: "重新载入" }).click();
  await expect(pageB.getByTestId("system-prompt-content")).toHaveValue("A 修改");
});

test("E2E-IP-04 函数调用: 只能选目录内工具, 导入执行记录汇总, 被引用的工具删除被拒绝 (AC-IP-05)", async ({
  context,
  page,
}) => {
  await skipOnboarding(context);
  await page.goto("/settings/instructions/function-calling");

  // 内置工具只读: 行内没有编辑或删除按钮
  await expect(page.getByTestId("fc-catalog")).toBeVisible();
  await expect(page.getByTestId("fc-builtin-get_context")).toBeVisible();
  await expect(page.getByTestId("fc-builtin-get_context").getByRole("button")).toHaveCount(0);
  await expect(page.getByTestId("fc-catalog")).toContainText("自动采集模型执行任务时产生的工具调用未接入");

  // 导入一条执行记录, 汇总为一个用户可编辑的工具
  await page.getByTestId("fc-import-text").fill('[{"type":"tool_use","name":"lookup_doc","input":{}}]');
  await page.getByTestId("fc-import-run").click();
  await expect(page.getByTestId("fc-import-summary")).toContainText("新增工具 1 个");

  // 新建配置: 只能选择目录内工具; 确认名单只能来自已选工具
  await page.getByTestId("function-calling-new").click();
  await page.getByTestId("function-calling-name").fill("E2E 调用策略");
  await page.getByTestId("fc-tool-get_context").click();
  await page.getByTestId("fc-tool-lookup_doc").click();
  await page.getByTestId("fc-confirm-lookup_doc").check();
  await expect(page.getByTestId("fc-confirm-get_context")).toBeVisible();
  await page.getByTestId("function-calling-tool-choice").selectOption("required");
  await page.getByTestId("function-calling-save").click();
  await expect(page.getByTestId("function-calling-notice")).toContainText("已新建");

  // 被函数调用配置选用的工具不能删除, 工具保留
  const row = page.getByTestId(/^fc-tool-row-/).filter({ hasText: "lookup_doc" });
  const remove = row.getByTestId(/^fc-tool-delete-/);
  await remove.click();
  await remove.click();
  await expect(row).toContainText("正被 1 个函数调用配置选用");
  await expect(page.getByTestId(/^fc-tool-row-/).filter({ hasText: "lookup_doc" })).toHaveCount(1);
});

test("E2E-IP-05 每轮引导: 字数预算跳过超出的规则, 触发条件在模拟预览中生效 (AC-IP-06)", async ({
  context,
  page,
}) => {
  await skipOnboarding(context);
  await page.goto("/settings/instructions/turn-guidance");
  await page.getByTestId("turn-guidance-new").click();
  await page.getByTestId("turn-guidance-name").fill("E2E 每轮引导");
  await page.getByTestId("turn-guidance-budget").fill("200");

  await page.getByTestId("turn-guidance-add-rule").click();
  await page.getByTestId("turn-guidance-rule-0").locator("textarea").fill("甲".repeat(150));
  await page.getByTestId("turn-guidance-add-rule").click();
  await page.getByTestId("turn-guidance-rule-1").locator("textarea").fill("乙".repeat(150));

  // 两条都是每轮触发, 第二条超出 200 字预算, 被跳过; 预览明确标注未注入
  const preview = page.getByTestId("turn-guidance-preview");
  await expect(preview).toContainText("模拟预览（未执行，未注入任何真实轮次）");
  await expect(preview).toContainText("因超出字数预算被跳过 1 条规则");
  await expect(page.getByTestId("turn-guidance-preview-budget")).toContainText("已用 150 / 200 字");

  // 第二条改为"上一轮工具调用失败后"触发: 预算不再超出, 仅失败后出现
  await page.getByTestId("turn-guidance-rule-1").locator("select").first().selectOption("after_tool_error");
  await page.getByTestId("turn-guidance-rule-1").locator("textarea").fill("工具失败时重试一次。");
  await expect(preview).not.toContainText("工具失败时重试一次");
  await preview.getByRole("checkbox").check();
  await expect(preview).toContainText("工具失败时重试一次");
  await expect(preview).not.toContainText("因超出字数预算");

  await page.getByTestId("turn-guidance-save").click();
  await expect(page.getByTestId("turn-guidance-notice")).toContainText("已新建");
  await expect(page.getByTestId(/^turn-guidance-item-/).filter({ hasText: "E2E 每轮引导" })).toContainText("2 条规则");
});

test("E2E-IP-06 任务卡绑定: 指定配置生效, 停用时阻止且不回退, 重新启用后恢复 (AC-IP-07, AC-IP-08, AC-IP-09)", async ({
  context,
  page,
}) => {
  const title = `E2E 绑定任务 ${Date.now()}`;
  await skipOnboarding(context);
  await page.goto("/settings/instructions/system-prompts");
  await createSystemPrompt(page, "E2E 绑定提示词", "任务层约束：先读后写。");

  await createCardInTodo(page, title);
  await openCard(page, title);
  await selectSystemPromptBinding(page, "E2E 绑定提示词");
  await page.getByTestId("task-binding-save").click();
  await expect(page.getByTestId("task-binding-notice")).toContainText("已保存绑定（版本 1）");
  await expect(page.getByTestId("task-binding-resolution-system-prompt")).toContainText("指定：E2E 绑定提示词");
  await expect(page.getByTestId("task-binding-layer-task_system_prompt")).toContainText("已包含");
  await expect(page.getByTestId("task-binding-execution")).toContainText("执行适配器未接入");

  // 停用被绑定的配置: 任务卡被阻止, 不回退到默认
  await page.goto("/settings/instructions/system-prompts");
  await systemPromptItem(page, "E2E 绑定提示词").click();
  await page.getByTestId("system-prompt-enabled").uncheck();
  await page.getByTestId("system-prompt-save").click();
  await expect(page.getByTestId("system-prompt-editor-notice")).toContainText("已保存（版本 2）");

  await page.goto("/kanban");
  await openCard(page, title);
  await expect(page.getByTestId("task-binding-validity")).toContainText("已阻止");
  await expect(page.getByTestId("task-binding-resolution-system-prompt")).toContainText("已阻止");
  await expect(page.getByTestId("task-binding-section")).toContainText("指定的配置已停用");

  // 重新启用后恢复; 刷新后绑定仍保留
  await page.goto("/settings/instructions/system-prompts");
  await systemPromptItem(page, "E2E 绑定提示词").click();
  await page.getByTestId("system-prompt-enabled").check();
  await page.getByTestId("system-prompt-save").click();
  await expect(page.getByTestId("system-prompt-editor-notice")).toContainText("已保存（版本 3）");

  await page.goto("/kanban");
  await openCard(page, title);
  await expect(page.getByTestId("task-binding-validity")).toContainText("校验通过");
  await expect(page.getByTestId("task-binding-resolution-system-prompt")).toContainText("指定：E2E 绑定提示词");
});

test("E2E-IP-07 被任务卡绑定的配置不可删除, 删除被拒绝并显示引用数量 (AC-IP-04)", async ({ context, page }) => {
  const title = `E2E 删除保护 ${Date.now()}`;
  await skipOnboarding(context);
  await page.goto("/settings/instructions/system-prompts");
  await createSystemPrompt(page, "E2E 被引用提示词", "被引用的正文");

  await createCardInTodo(page, title);
  await openCard(page, title);
  await selectSystemPromptBinding(page, "E2E 被引用提示词");
  await page.getByTestId("task-binding-save").click();
  await expect(page.getByTestId("task-binding-notice")).toContainText("已保存绑定");

  await page.goto("/settings/instructions/system-prompts");
  await systemPromptItem(page, "E2E 被引用提示词").click();
  await expect(page.getByTestId("system-prompt-reference-count")).toContainText("被 1 个任务卡选用");
  await page.getByTestId("system-prompt-delete").click();
  await page.getByTestId("system-prompt-delete").click();
  await expect(page.getByTestId("system-prompt-editor-notice")).toContainText("正被 1 个任务卡绑定");
  await expect(systemPromptItem(page, "E2E 被引用提示词")).toHaveCount(1);
});
