/*
@cypher schema=1 source_sha256=984d6711becfbfe2e27a22dda1544d0427d4134a1846eff35994a0ecfbb41c29
MERGE (self:File {path:"frontend/src/app/worktree/[id]/group/page.cli-layout.test.tsx"})
MERGE (suite:Symbol {id:"frontend/src/app/worktree/[id]/group/page.cli-layout.test.tsx::GroupTaskSubwindowLayout",kind:"suite"})
MERGE (page:File {path:"frontend/src/app/worktree/[id]/group/page.tsx"})
MERGE (self)-[:DEFINES]->(suite)
MERGE (suite)-[:TESTS]->(page)
@endcypher
*/
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const pageSource = readFileSync(
  resolve(process.cwd(), "src/app/worktree/[id]/group/page.tsx"),
  "utf8",
);
const taskSubwindowStart = pageSource.indexOf(
  "          {selectedTask && currentWorkItemId && taskSubwindowPortalTarget !== undefined && (() => {",
);
const canvasSectionStart = pageSource.indexOf(
  '          {currentApp === "canvas" && (',
  taskSubwindowStart,
);
const taskSubwindow = pageSource.slice(taskSubwindowStart, canvasSectionStart);


describe("Group Task Card subwindow layout", () => {
  it("portals into AppShell main and limits the viewport fallback to shell-free routes", () => {
    expect(pageSource).toMatch(
      /document\.querySelector<HTMLElement>\('\[data-testid="app-main"\]'\)/,
    );
    expect(taskSubwindowStart).toBeGreaterThanOrEqual(0);
    expect(canvasSectionStart).toBeGreaterThan(taskSubwindowStart);
    expect(taskSubwindow).toMatch(/const overlayClass = taskSubwindowPortalTarget\s*\?/);
    expect(taskSubwindow).toMatch(/"absolute inset-0 z-\[70\]/);
    expect(taskSubwindow).toMatch(/:\s*"fixed inset-0 z-\[70\]/);
    expect(taskSubwindow).toMatch(/createPortal\(overlay,\s*taskSubwindowPortalTarget\)/);
    expect(taskSubwindow).toContain(
      "event.target === event.currentTarget) closeTaskCard();",
    );
  });

  it("fills the containing workspace and keeps scrolling inside the dialog", () => {
    const surfaceClass =
      taskSubwindow.match(/<section role="dialog"[^>]*className="([^"]+)"/)?.[1] ?? "";
    const classes = surfaceClass.split(/\s+/);

    expect(surfaceClass).not.toBe("");
    expect(classes).toEqual(
      expect.arrayContaining(["w-full", "max-w-none", "h-full", "min-h-0", "overflow-y-auto"]),
    );
    expect(surfaceClass).not.toMatch(/max-w-\[[^\]]+\]|max-h-\[[^\]]+\]/);
    expect(taskSubwindow).not.toContain("max-w-[1180px]");
    expect(taskSubwindow).not.toContain("max-h-[92vh]");
  });
});
