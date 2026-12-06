/*
@cypher schema=1 source_sha256=d93823df73235cf39ad794a3ce701cdc13d20bab0e3932a1fa2fb4f3065c6f4e
MERGE (self:File {path:"frontend/src/app/worktree/[id]/group/page.cli-layout.test.tsx"})
MERGE (suite:Symbol {id:"frontend/src/app/worktree/[id]/group/page.cli-layout.test.tsx::GroupTaskSubwindowSourceContract",kind:"suite"})
MERGE (page:File {path:"frontend/src/app/worktree/[id]/group/page.tsx"})
MERGE (projectNavigationStart:Symbol {id:"frontend/src/app/worktree/[id]/group/page.cli-layout.test.tsx::projectNavigationStart",kind:"variable"})
MERGE (projectNavigationEnd:Symbol {id:"frontend/src/app/worktree/[id]/group/page.cli-layout.test.tsx::projectNavigationEnd",kind:"variable"})
MERGE (modalHostStart:Symbol {id:"frontend/src/app/worktree/[id]/group/page.cli-layout.test.tsx::modalHostStart",kind:"variable"})
MERGE (rightPanelStart:Symbol {id:"frontend/src/app/worktree/[id]/group/page.cli-layout.test.tsx::rightPanelStart",kind:"variable"})
MERGE (projectionHookStart:Symbol {id:"frontend/src/app/worktree/[id]/group/page.cli-layout.test.tsx::projectionHookStart",kind:"variable"})
MERGE (worktreeBindingStart:Symbol {id:"frontend/src/app/worktree/[id]/group/page.cli-layout.test.tsx::worktreeBindingStart",kind:"variable"})
MERGE (portalTargetEffectStart:Symbol {id:"frontend/src/app/worktree/[id]/group/page.cli-layout.test.tsx::portalTargetEffectStart",kind:"variable"})
MERGE (portalTargetEffectEnd:Symbol {id:"frontend/src/app/worktree/[id]/group/page.cli-layout.test.tsx::portalTargetEffectEnd",kind:"variable"})
MERGE (self)-[:DEFINES]->(suite)
MERGE (suite)-[:TESTS]->(page)
MERGE (suite)-[:USES]->(projectNavigationStart)
MERGE (suite)-[:USES]->(projectNavigationEnd)
MERGE (suite)-[:USES]->(modalHostStart)
MERGE (suite)-[:USES]->(rightPanelStart)
MERGE (suite)-[:USES]->(projectionHookStart)
MERGE (suite)-[:USES]->(worktreeBindingStart)
MERGE (suite)-[:USES]->(portalTargetEffectStart)
MERGE (suite)-[:USES]->(portalTargetEffectEnd)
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
const projectNavigationStart = pageSource.indexOf("          <ProjectNavigation");
const projectNavigationEnd = pageSource.indexOf("\n          />", projectNavigationStart);
const modalHostStart = pageSource.indexOf(
  '<div className="relative flex min-h-0 min-w-0 flex-col" data-testid="group-task-card-modal-host">',
);
const rightPanelStart = pageSource.indexOf('aria-label="聊天、Worktree 与团队面板"');
const projectionHookStart = pageSource.indexOf(
  "  const groupProjection = useWorktreeGroupProjection(",
);
const worktreeBindingStart = pageSource.indexOf(
  "  const worktree = groupProjection.mode === \"live\" ? groupProjection.worktree : storeWorktree;",
  projectionHookStart,
);
const portalTargetEffectEndMarker = "  }, [groupProjection.mode, worktree?.id]);";
const portalTargetEffectEnd = pageSource.indexOf(
  portalTargetEffectEndMarker,
);
const portalTargetEffectStart = pageSource.lastIndexOf(
  "  useEffect(() => {",
  portalTargetEffectEnd,
);
const portalTargetEffect =
  portalTargetEffectEnd < 0
    ? ""
    : pageSource.slice(
        portalTargetEffectStart,
        portalTargetEffectEnd + portalTargetEffectEndMarker.length,
      );


// Static source-contract assertions only; this suite does not render the route or exercise DOM lifecycle.
describe("Group Task Card static source contract", () => {
  it("declares a bounded central host and keeps surrounding navigation outside", () => {
    expect(pageSource).toMatch(
      /const appMain = document\.querySelector<HTMLElement>\('\[data-testid="app-main"\]'\)/,
    );
    expect(pageSource.match(/const \[taskSubwindowPortalTarget,/g) ?? []).toHaveLength(1);
    expect(pageSource).toMatch(
      /appMain\s*\?\s*appMain\.querySelector<HTMLElement>\('\[data-testid="group-task-card-modal-host"\]'\)\s*\?\?\s*undefined\s*:\s*null/,
    );
    expect(pageSource).toMatch(
      /<div className="relative flex min-h-0 min-w-0 flex-col" data-testid="group-task-card-modal-host">/,
    );
    expect(projectNavigationStart).toBeGreaterThanOrEqual(0);
    expect(projectNavigationEnd).toBeGreaterThan(projectNavigationStart);
    expect(modalHostStart).toBeGreaterThan(projectNavigationEnd);
    expect(rightPanelStart).toBeGreaterThan(modalHostStart);
    expect(taskSubwindowStart).toBeGreaterThanOrEqual(0);
    expect(canvasSectionStart).toBeGreaterThan(taskSubwindowStart);
    expect(taskSubwindow).toMatch(/const overlayClass = taskSubwindowPortalTarget\s*\?/);
    expect(taskSubwindow).toMatch(/"absolute inset-0 z-\[70\]/);
    expect(taskSubwindow).toMatch(/:\s*"fixed inset-0 z-\[70\]/);
    expect(taskSubwindow).toMatch(/createPortal\(overlay,\s*taskSubwindowPortalTarget\)/);
    expect(taskSubwindow).toContain('aria-modal="false"');
    expect(taskSubwindow).toContain(
      "event.target === event.currentTarget) closeTaskCard();",
    );
  });

  it("declares projection-aware target re-resolution and stale-target clearing", () => {
    expect(projectionHookStart).toBeGreaterThanOrEqual(0);
    expect(worktreeBindingStart).toBeGreaterThan(projectionHookStart);
    expect(portalTargetEffectStart).toBeGreaterThan(worktreeBindingStart);
    expect(portalTargetEffectEnd).toBeGreaterThan(portalTargetEffectStart);
    expect(portalTargetEffect).toContain("groupProjection.mode, worktree?.id");
    expect(portalTargetEffect).toMatch(
      /setTaskSubwindowPortalTarget\(\s*appMain\s*\?\s*appMain\.querySelector<HTMLElement>\('\[data-testid="group-task-card-modal-host"\]'\)\s*\?\?\s*undefined\s*:\s*null\s*,\s*\)/,
    );
  });

  it("declares full-size workspace layout and contained scrolling", () => {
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
