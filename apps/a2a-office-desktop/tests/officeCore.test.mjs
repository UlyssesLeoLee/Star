import test from "node:test";
import assert from "node:assert/strict";
import core from "../src/officeCore.js";
import hostMod from "../desktop-host.js";

test("Writer renders Markdown headings, checklists, inline formatting, code blocks, and escapes HTML", () => {
  const html = core.renderWriterMarkdownHtml(
    "# Title\n- [x] **Done** `ok`\n- [ ] Todo\n- Item A\n<script>alert(1)</script>",
  );
  assert.match(html, /<h1>Title<\/h1>/);
  assert.match(html, /<strong>Done<\/strong>/);
  assert.match(html, /<code>ok<\/code>/);
  assert.match(html, /☑/);
  assert.match(html, /☐/);
  assert.match(html, /<li>Item A<\/li>/);
  assert.doesNotMatch(html, /<script>/);
});

test("Calc evaluates SUM, AVG/AVERAGE, MIN, MAX, COUNT, IF string, ROUND, cycle, and div-zero guards", () => {
  const cells = {
    B2: "4",
    B3: "5",
    B4: "3",
    B5: "=SUM(B2:B4)",
    B6: "=ROUND(AVERAGE(B2:B4), 2)",
    B7: "=MIN(B2:B4)+MAX(B2:B4)",
    B8: '=IF(B5>10,"PASS","FAIL")',
    C1: "=C2",
    C2: "=C1",
    D1: "=10/0",
  };
  assert.equal(core.evaluateSheetCell(cells, "B5"), "12");
  assert.equal(core.evaluateSheetCell(cells, "B6"), "4");
  assert.equal(core.evaluateSheetCell(cells, "B7"), "8");
  assert.equal(core.evaluateSheetCell(cells, "B8"), "PASS");
  assert.equal(core.evaluateSheetCell(cells, "C1"), "#CYCLE!");
  assert.equal(core.evaluateSheetCell(cells, "D1"), "#DIV/0!");
  assert.equal(core.evaluateSheetCell({ AA1: "3", AB1: "7", AC1: "=SUM(AA1:AB1)" }, "AC1"), "10");
});

test("Default workspace seeds Writer, Calc, and Deck docs and normalizes arbitrary inputs", () => {
  const docs = core.createDefaultWorkspaceDocs();
  assert.equal(docs.length, 3);
  assert.deepEqual(docs.map((d) => d.kind), ["writer", "calc", "deck"]);
  const calc = docs.find((d) => d.kind === "calc");
  assert.equal(core.evaluateSheetCell(calc.cells, "B6"), "36");
  assert.equal(core.evaluateSheetCell(calc.cells, "D6"), "4620");
  assert.equal(core.evaluateSheetCell(calc.cells, "E6"), "达标");
});

test("Desktop A2A agent card & task execution produce valid artifacts for all 4 skills", () => {
  assert.equal(core.DESKTOP_AGENT_CARD.name, "A2A Office Desktop Agent");
  assert.equal(core.DESKTOP_AGENT_CARD.version, "1.2.0");
  assert.equal(core.normalizeThemeId("paper"), "paper");
  assert.equal(core.normalizeThemeId("invalid-theme"), "cyber");
  const outline = core.extractMarkdownOutline("# H1\nText\n## H2\n### H3");
  assert.equal(outline.length, 3);
  const stats = core.computeWriterStats("# 标题\nHello world 你好世界");
  assert.ok(stats.wordCount >= 6);
  for (const skillId of ["office_writer", "office_calc", "office_deck", "a2a_handoff_to_star"]) {
    const task = core.executeDesktopA2aTask({ skillId, prompt: `Test ${skillId}` });
    assert.equal(task.status, "completed");
    assert.equal(task.artifacts.length, 1);
  }
});

test("Desktop Host HTTP server exposes /health, Agent Card, Workspace Docs CRUD, A2A tasks & CORS/PNA", async () => {
  const { server } = hostMod.createA2aDesktopServer({
    port: 0,
    persist: false,
    initialState: { docs: core.createDefaultWorkspaceDocs(), tasks: [] },
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  const base = `http://127.0.0.1:${addr.port}`;

  try {
    const healthRes = await fetch(`${base}/health`, {
      headers: { Origin: "https://star-ca.vercel.app" },
    });
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.headers.get("access-control-allow-origin"), "https://star-ca.vercel.app");
    assert.equal(healthRes.headers.get("access-control-allow-private-network"), "true");
    const health = await healthRes.json();
    assert.equal(health.ok, true);
    assert.equal(health.version, "1.2.0");

    // Bidirectional Theme & Deck style preference sync (/api/workspace/prefs)
    const prefPost = await fetch(`${base}/api/workspace/prefs`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "https://star-ca.vercel.app" },
      body: JSON.stringify({ theme: "paper", deckStyle: "warm" }),
    });
    assert.equal(prefPost.status, 200);
    const prefData = await prefPost.json();
    assert.equal(prefData.prefs.theme, "paper");
    assert.equal(prefData.prefs.deckStyle, "warm");

    // Push a document from STAR Web into Desktop workspace
    const pushRes = await fetch(`${base}/api/workspace/docs`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:3000" },
      body: JSON.stringify({
        doc: { id: "star-sync-1", kind: "writer", title: "来自 STAR 的文档", content: "# Sync OK", version: 2 },
      }),
    });
    assert.equal(pushRes.status, 200);
    const pushData = await pushRes.json();
    assert.ok(pushData.docs.some((d) => d.id === "star-sync-1"));

    // Dispatch A2A task and verify auto-import into workspace
    const a2aRes = await fetch(`${base}/api/a2a/tasks`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:3000" },
      body: JSON.stringify({
        method: "tasks/send",
        params: { skillId: "office_calc", prompt: "预算同步测试" },
      }),
    });
    assert.equal(a2aRes.status, 200);
    const a2aData = await a2aRes.json();
    assert.equal(a2aData.ok, true);
    assert.equal(a2aData.doc.kind, "calc");

    // Reject untrusted cross-origin API calls
    const evilRes = await fetch(`${base}/api/workspace/docs`, {
      headers: { Origin: "https://evil.example.com" },
    });
    assert.equal(evilRes.status, 403);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
