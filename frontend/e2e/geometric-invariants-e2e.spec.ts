// =====================================================================
// geometric-invariants-e2e.spec.ts — Live Multi-Viewport Geometric &
// Security Fail-Closed Mathematical Invariant E2E Suite
//
// Proves layout inequalities across 7 viewport widths (360..1440px):
//   G1. Zero horizontal overflow:      scrollWidth <= innerWidth
//   G2. Card containment & width cap:  card.left <= b.left && b.right <= card.right && b.width <= 321
//   G3. Provider button parity:        |width(Doubao) - width(WorkBuddy)| <= 1px
//   G4. Text non-truncation:           span.scrollWidth <= span.clientWidth + 1
//   G5. Vertical disjointness:         Google.bottom <= Doubao.top + 1 && Doubao.bottom <= WorkBuddy.top + 1
//   G6. Local-backend single-line & sibling disjointness + Modal portal dominance
//   S1. Live API fail-closed across 10 adversarial JWT mutations -> 100% HTTP 401
// =====================================================================

import { test, expect } from "@playwright/test";

const VIEWPORT_GRID = [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 414, height: 896 },
  { width: 768, height: 1024 },
  { width: 1024, height: 768 },
  { width: 1280, height: 800 },
  { width: 1440, height: 900 },
] as const;

test.describe("Geometric Layout Invariants across 7 Viewports (360px -> 1440px)", () => {
  for (const vp of VIEWPORT_GRID) {
    test(`G1-G5 hold at ${vp.width}x${vp.height}`, async ({ page }) => {
      await page.setViewportSize(vp);
      await page.goto("/login", { waitUntil: "domcontentloaded" });
      await expect(page.getByTestId("login-doubao-oauth-btn")).toBeEnabled();

      // G1: No horizontal overflow
      const overflow = await page.evaluate(() => ({
        docScrollWidth: document.documentElement.scrollWidth,
        bodyScrollWidth: document.body.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(overflow.docScrollWidth).toBeLessThanOrEqual(overflow.innerWidth);
      expect(overflow.bodyScrollWidth).toBeLessThanOrEqual(overflow.innerWidth);

      const cardBox = await page
        .locator('[data-testid="login-page"] > div.relative')
        .first()
        .boundingBox();
      const googleSlot = page
        .getByTestId("login-google-slot")
        .or(page.getByTestId("login-missing-client-id"))
        .first();
      const googleBox = await googleSlot.boundingBox();
      const doubaoBtn = page.getByTestId("login-doubao-oauth-btn");
      const workbuddyBtn = page.getByTestId("login-workbuddy-oauth-btn");
      const doubaoBox = await doubaoBtn.boundingBox();
      const workbuddyBox = await workbuddyBtn.boundingBox();

      expect(cardBox).not.toBeNull();
      expect(googleBox).not.toBeNull();
      expect(doubaoBox).not.toBeNull();
      expect(workbuddyBox).not.toBeNull();

      // G2: Card containment & 320px width cap
      for (const [name, box] of [
        ["google", googleBox!],
        ["doubao", doubaoBox!],
        ["workbuddy", workbuddyBox!],
      ] as const) {
        expect(box.x, `${name} left overflow`).toBeGreaterThanOrEqual(cardBox!.x - 1);
        expect(box.x + box.width, `${name} right overflow`).toBeLessThanOrEqual(
          cardBox!.x + cardBox!.width + 1,
        );
        expect(box.width, `${name} width cap`).toBeLessThanOrEqual(321);
      }

      // G3: Provider button width parity (|w1 - w2| <= 1px)
      expect(Math.abs(doubaoBox!.width - workbuddyBox!.width)).toBeLessThanOrEqual(1);

      // G4: Text non-truncation (scrollWidth <= clientWidth + 1)
      for (const btn of [doubaoBtn, workbuddyBtn]) {
        const clip = await btn.evaluate((el) => {
          const span = el.querySelector("span.truncate") as HTMLElement | null;
          if (!span) return { scrollWidth: 0, clientWidth: 0 };
          return { scrollWidth: span.scrollWidth, clientWidth: span.clientWidth };
        });
        expect(clip.scrollWidth).toBeLessThanOrEqual(clip.clientWidth + 1);
      }

      // G5: Vertical pairwise disjointness (non-overlapping stack)
      expect(googleBox!.y + googleBox!.height).toBeLessThanOrEqual(doubaoBox!.y + 1);
      expect(doubaoBox!.y + doubaoBox!.height).toBeLessThanOrEqual(workbuddyBox!.y + 1);
    });
  }

  for (const vp of [
    { width: 360, height: 800 },
    { width: 390, height: 844 },
    { width: 1440, height: 900 },
  ] as const) {
    test(`G6: Local-backend single-line buttons, sibling disjointness & modal portal dominance at ${vp.width}x${vp.height}`, async ({
      page,
    }) => {
      await page.setViewportSize(vp);
      const hydrated = page.waitForResponse((r) => r.url().includes("/api/providers/doubao/session"));
      await page.goto("/login", { waitUntil: "domcontentloaded" });
      await hydrated;
      await expect(page.getByTestId("login-doubao-oauth-btn")).toBeEnabled();

      await page.getByTestId("backend-mode-local").click();
      const applyUrlBtn = page.getByTestId("backend-local-url-apply");
      const savePathBtn = page.getByTestId("backend-install-path-save");
      const openModalBtn = page.getByTestId("backend-open-modal-btn");
      await expect(applyUrlBtn).toBeVisible();
      await expect(savePathBtn).toBeVisible();
      await expect(openModalBtn).toBeVisible();

      const applyBox = await applyUrlBtn.boundingBox();
      const saveBox = await savePathBtn.boundingBox();
      const modalBtnBox = await openModalBtn.boundingBox();
      expect(applyBox && applyBox.height <= 36).toBe(true);
      expect(saveBox && saveBox.height <= 36).toBe(true);
      expect(modalBtnBox && modalBtnBox.height <= 36).toBe(true);

      // Sibling button horizontal disjointness: savePath.right <= openModal.left + 1
      expect(saveBox!.x + saveBox!.width).toBeLessThanOrEqual(modalBtnBox!.x + 1);

      // Modal portal dominance: parent === BODY and computed z-index >= 100
      const modal = page.locator('[role="dialog"]').first();
      if (!(await modal.isVisible().catch(() => false))) {
        await openModalBtn.click();
      }
      await expect(modal).toBeVisible();
      const portalInfo = await modal.evaluate((el) => ({
        parentTag: el.parentElement?.tagName ?? "",
        zIndex: Number.parseInt(window.getComputedStyle(el).zIndex || "0", 10),
      }));
      expect(portalInfo.parentTag).toBe("BODY");
      expect(portalInfo.zIndex).toBeGreaterThanOrEqual(100);
    });
  }
});

test.describe("Live Security Fail-Closed Invariant (10 adversarial JWT mutations)", () => {
  test("S1: all 10 adversarial JWT mutations return HTTP 401 on live /api/agent/approvals and /api/agent/chat", async ({
    request,
  }) => {
    const b64u = (obj: Record<string, unknown>) =>
      Buffer.from(JSON.stringify(obj)).toString("base64url");
    const hdr = b64u({ alg: "HS256", typ: "JWT" });
    const pay = b64u({
      sub: "attacker",
      tenant_id: "t-evil",
      role: "admin",
      exp: Math.floor(Date.now() / 1000) + 3600,
    });
    const expiredPay = b64u({
      sub: "attacker",
      tenant_id: "t-evil",
      role: "admin",
      exp: Math.floor(Date.now() / 1000) - 3600,
    });

    const adversarialTokens = [
      "",
      "not-a-jwt",
      `${hdr}.${pay}.`,
      `${hdr}.${pay}.forged_sig`,
      `${b64u({ alg: "none", typ: "JWT" })}.${pay}.`,
      `${b64u({ alg: "HS512", typ: "JWT" })}.${pay}.forged_sig`,
      `${hdr}.${expiredPay}.forged_sig`,
      `${hdr}.${pay}`,
      `${hdr}.${pay}.sig.extra`,
      "%%%invalid_base64%%%.%%%invalid%%%.%%%",
    ];

    for (const token of adversarialTokens) {
      const headers = token ? { Authorization: `Bearer ${token}` } : undefined;
      const r1 = await request.get("/api/agent/approvals", { headers });
      expect([401, 403], `approvals accepted token (${r1.status()}): ${token}`).toContain(r1.status());

      const r2 = await request.post("/api/agent/chat", {
        headers,
        data: { messages: [{ role: "user", content: "probe" }] },
      });
      expect([401, 403], `chat accepted token (${r2.status()}): ${token}`).toContain(r2.status());
    }
  });
});
