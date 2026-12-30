import test from "node:test";
import assert from "node:assert/strict";
import core from "../src/officeCore.js";

test("Writer renders Markdown headings and bullet lists to HTML", () => {
  const html = core.renderWriterMarkdownHtml("# Title\n- Item A\n- Item B");
  assert.match(html, /<h1>Title<\/h1>/);
  assert.match(html, /<ul>/);
  assert.match(html, /<li>Item A<\/li>/);
});

test("Calc evaluates SUM, ROUND, AVG, cycle, and div-zero guards", () => {
  const cells = {
    B2: "4",
    B3: "5",
    B4: "3",
    B5: "=SUM(B2:B4)",
    B6: "=ROUND(AVG(B2:B4), 2)",
    C1: "=C2",
    C2: "=C1",
    D1: "=10/0",
  };
  assert.equal(core.evaluateSheetCell(cells, "B5"), "12");
  assert.equal(core.evaluateSheetCell(cells, "B6"), "4");
  assert.equal(core.evaluateSheetCell(cells, "C1"), "#CYCLE!");
  assert.equal(core.evaluateSheetCell(cells, "D1"), "#DIV/0!");
  assert.equal(core.evaluateSheetCell({ AA1: "3", AB1: "7", AC1: "=SUM(AA1:AB1)" }, "AC1"), "10");
});

test("Desktop A2A agent card & task execution produce valid artifacts", () => {
  assert.equal(core.DESKTOP_AGENT_CARD.name, "A2A Office Desktop Agent");
  const task = core.executeDesktopA2aTask({
    skillId: "office_calc",
    prompt: "桌面版预算",
  });
  assert.equal(task.status, "completed");
  assert.equal(task.artifacts[0].parts[0].data.kind, "calc");
});
