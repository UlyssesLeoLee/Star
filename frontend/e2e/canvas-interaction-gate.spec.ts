// SPDX-License-Identifier: MIT OR Apache-2.0
// =====================================================================
// canvas-interaction-gate.spec.ts — Real-Browser Canvas Gesture &
// Pixel-Alignment E2E Release Gate
//
// Prevents the exact failure modes from the Infinite Canvas post-mortem:
//   GATE-1 (1280x800 3-panel containment): Floating toolbar wraps inside
//          canvas-container with zero horizontal clipping and zero occlusion.
//   GATE-2 (Real mouse multi-port flow drag-link): Two fresh unconnected
//          flow nodes expose opacity=1 & pointer-events=auto ports; real
//          mouse.down -> move -> up from if-else:false to merge:in-2 shows
//          preview wire and creates a live connector (+1).
//   GATE-3 (Letterbox text placement & pixel alignment): Clicking canvas
//          with Text tool opens inline editor immediately with <= 2px delta
//          against the rendered SVG box and commits cleanly on blur.
// =====================================================================

import crypto from "node:crypto";
import { test, expect, type Page } from "@playwright/test";
import { installUatApiMocks } from "./mocks/uatMockHarness";

const DEFAULT_UAT_MOCK_SECRET = "star-uat-mock-session-secret-v1-deterministic";

function resolveGateToken(): string | null {
  const explicit = process.env.UAT_JWT?.trim();
  if (explicit) return explicit;
  const secret =
    process.env.STAR_SESSION_SECRET?.trim() ||
    (process.env.UAT_MOCK === "1" ? DEFAULT_UAT_MOCK_SECRET : "");
  if (!secret) return null;

  const now = Math.floor(Date.now() / 1000);
  const b64u = (obj: Record<string, unknown>) =>
    Buffer.from(JSON.stringify(obj)).toString("base64url");
  const header = b64u({ alg: "HS256", typ: "JWT" });
  const payload = b64u({
    sub: "canvas-gate-user",
    user_id: "canvas-gate-user",
    tenant_id: "canvas-gate-tenant",
    email: "canvas-gate@star.local",
    role: "admin",
    roles: ["tenant_admin", "user"],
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

async function seedCanvasGateSession(page: Page, baseURL: string, token: string): Promise<void> {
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
    } catch {
      /* ignore */
    }
  }, token);
}

const GATE_TOKEN = resolveGateToken();

test.describe("Infinite Canvas Real-Browser Gesture & Pixel-Alignment Gate", () => {
  test.skip(!GATE_TOKEN, "Requires UAT_MOCK=1, STAR_SESSION_SECRET, or UAT_JWT");

  test("GATE-1..3: 3-panel toolbar containment, real mouse multi-port flow drag-link, and pixel-aligned text editing", async ({
    page,
    baseURL,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1280, height: 800 });
    await seedCanvasGateSession(page, baseURL || "http://localhost:3000", GATE_TOKEN!);

    await page.goto("/canvas/canvas-e2e-gate", { waitUntil: "domcontentloaded" });
    const createUnboundBtn = page.getByTestId("canvas-unbound-create");
    const svg = page.getByTestId("canvas-svg");
    await expect(svg.or(createUnboundBtn).first()).toBeVisible({ timeout: 20_000 });
    if (await createUnboundBtn.isVisible().catch(() => false)) {
      await createUnboundBtn.click();
    }
    await expect(svg).toBeVisible({ timeout: 15_000 });

    // Open both Palette and Inspector simultaneously at 1280x800 (worst-case narrow letterboxed canvas)
    const paletteToggle = page.getByTestId("unified-toggle-palette");
    const inspectorToggle = page.getByTestId("unified-toggle-inspector");
    if ((await paletteToggle.getAttribute("aria-pressed")) !== "true") {
      await paletteToggle.click();
    }
    if ((await inspectorToggle.getAttribute("aria-pressed")) !== "true") {
      await inspectorToggle.click();
    }
    await expect(page.getByTestId("unified-node-palette")).toBeVisible();
    await expect(page.getByTestId("unified-canvas-inspector")).toBeVisible();

    // ------------------------------------------------------------------
    // GATE-1: Floating toolbar stays strictly inside canvas-container
    //         and text tool button is directly clickable without occlusion
    // ------------------------------------------------------------------
    const containerBox = await page.getByTestId("canvas-container").boundingBox();
    const toolbarBox = await page.getByTestId("canvas-toolbar").boundingBox();
    expect(containerBox).not.toBeNull();
    expect(toolbarBox).not.toBeNull();
    expect(toolbarBox!.x).toBeGreaterThanOrEqual(containerBox!.x - 1);
    expect(toolbarBox!.x + toolbarBox!.width).toBeLessThanOrEqual(
      containerBox!.x + containerBox!.width + 1,
    );
    await page.getByTestId("canvas-tool-text").click();
    // Return to select tool via keyboard shortcut V
    await page.keyboard.press("v");

    // ------------------------------------------------------------------
    // GATE-2: Multi-port flow node drag-linking (if-else:false -> merge:in-2)
    // ------------------------------------------------------------------
    const initialConnectors = await page.locator('[data-testid^="canvas-connector-"]').count();
    const beforeEls = await page.locator('[data-testid^="canvas-element-"]').evaluateAll((els) =>
      els.map((el) => el.getAttribute("data-testid") || ""),
    );

    await page.getByTestId("palette-add-tpl-flow-ifelse").click();
    await expect(page.locator('[data-testid^="canvas-element-"]')).toHaveCount(beforeEls.length + 1);
    const afterFirst = await page.locator('[data-testid^="canvas-element-"]').evaluateAll((els) =>
      els.map((el) => el.getAttribute("data-testid") || ""),
    );
    const node1TestId = afterFirst.find((id) => !beforeEls.includes(id))!;
    const node1Id = node1TestId.replace("canvas-element-", "");

    await page.getByTestId("palette-add-tpl-flow-merge").click();
    await expect(page.locator('[data-testid^="canvas-element-"]')).toHaveCount(beforeEls.length + 2);
    const afterSecond = await page.locator('[data-testid^="canvas-element-"]').evaluateAll((els) =>
      els.map((el) => el.getAttribute("data-testid") || ""),
    );
    const node2TestId = afterSecond.find((id) => !afterFirst.includes(id))!;
    const node2Id = node2TestId.replace("canvas-element-", "");

    // Separate the two flow nodes side-by-side via real mouse drag on node2
    const node2Box0 = await page.getByTestId(node2TestId).boundingBox();
    expect(node2Box0).not.toBeNull();
    await page.mouse.move(node2Box0!.x + node2Box0!.width / 2, node2Box0!.y + node2Box0!.height / 2);
    await page.mouse.down();
    await page.mouse.move(
      node2Box0!.x + node2Box0!.width / 2 + 160,
      node2Box0!.y + node2Box0!.height / 2 + 40,
      { steps: 6 },
    );
    await page.mouse.up();

    // Verify BOTH unconnected flow nodes expose visible, interactive port groups in real DOM
    for (const id of [node1Id, node2Id]) {
      const style = await page.getByTestId(`canvas-ports-${id}`).evaluate((el) => {
        const cs = window.getComputedStyle(el);
        return { opacity: cs.opacity, pointerEvents: cs.pointerEvents };
      });
      expect(style.opacity).toBe("1");
      expect(style.pointerEvents).toBe("auto");
    }

    // Real mouse drag from if-else's "false" output port to merge's "in-2" input port
    const srcPortBox = await page.getByTestId(`canvas-port-${node1Id}-false`).boundingBox();
    const dstPortBox = await page.getByTestId(`canvas-port-${node2Id}-in-2`).boundingBox();
    expect(srcPortBox).not.toBeNull();
    expect(dstPortBox).not.toBeNull();

    const sx = srcPortBox!.x + srcPortBox!.width / 2;
    const sy = srcPortBox!.y + srcPortBox!.height / 2;
    const dx = dstPortBox!.x + dstPortBox!.width / 2;
    const dy = dstPortBox!.y + dstPortBox!.height / 2;

    await page.mouse.move(sx, sy);
    await page.mouse.down();
    await page.mouse.move((sx + dx) / 2, (sy + dy) / 2, { steps: 5 });
    await expect(page.getByTestId("canvas-port-drag-preview")).toHaveCount(1);
    await page.mouse.move(dx, dy, { steps: 5 });
    await page.mouse.up();

    await expect(page.locator('[data-testid^="canvas-connector-"]')).toHaveCount(
      initialConnectors + 1,
    );

    // ------------------------------------------------------------------
    // GATE-3: Text tool placement, pixel-exact overlay alignment, blur save
    // ------------------------------------------------------------------
    const elsBeforeText = await page.locator('[data-testid^="canvas-element-"]').evaluateAll((els) =>
      els.map((el) => el.getAttribute("data-testid") || ""),
    );
    await page.getByTestId("canvas-tool-text").click();

    const svgBox = await svg.boundingBox();
    const tbBoxNow = await page.getByTestId("canvas-toolbar").boundingBox();
    expect(svgBox).not.toBeNull();
    expect(tbBoxNow).not.toBeNull();
    const clickX = svgBox!.x + Math.min(80, svgBox!.width * 0.2);
    const clickY = tbBoxNow!.y + tbBoxNow!.height + 36;
    await page.mouse.click(clickX, clickY);

    const overlay = page.getByTestId("canvas-edit-overlay");
    await expect(overlay).toBeVisible();

    const elsAfterText = await page.locator('[data-testid^="canvas-element-"]').evaluateAll((els) =>
      els.map((el) => el.getAttribute("data-testid") || ""),
    );
    const textElTestId = elsAfterText.find((id) => !elsBeforeText.includes(id))!;
    expect(textElTestId).toBeTruthy();

    const overlayBox = await overlay.boundingBox();
    const svgTextRectBox = await page
      .getByTestId(textElTestId)
      .locator("rect")
      .first()
      .boundingBox();
    expect(overlayBox).not.toBeNull();
    expect(svgTextRectBox).not.toBeNull();

    // Strict pixel-alignment tolerances (previously drifted 150px+); overlay enforces 40x24 min editability floor on ultra-narrow viewports
    expect(Math.abs(overlayBox!.x - svgTextRectBox!.x)).toBeLessThanOrEqual(2);
    expect(Math.abs(overlayBox!.y - svgTextRectBox!.y)).toBeLessThanOrEqual(2);
    expect(Math.abs(overlayBox!.width - Math.max(40, svgTextRectBox!.width))).toBeLessThanOrEqual(2);
    expect(Math.abs(overlayBox!.height - Math.max(24, svgTextRectBox!.height))).toBeLessThanOrEqual(2);
    expect(Math.abs(overlayBox!.x - clickX)).toBeLessThanOrEqual(3);

    // Type text and click outside to commit via blur
    await page.getByTestId("canvas-edit-textarea").fill("门禁文字对齐校验");
    await page.mouse.click(svgBox!.x + svgBox!.width - 20, svgBox!.y + svgBox!.height - 60);
    await expect(overlay).toHaveCount(0);
    await expect(page.getByTestId(textElTestId)).toContainText("门禁文字对齐校验");
    expect(pageErrors).toEqual([]);
  });
});
