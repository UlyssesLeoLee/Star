# @cypher schema=1 source_sha256=4ea4f6269a5c40c96604f8b7cde42f767ae93290eae2c6e762ec1be7ee86e936
# MERGE (self:File {path:"scripts/automation/ui_group_task_subwindow_layout.py"})
# MERGE (replaceOnce:Symbol {id:"scripts/automation/ui_group_task_subwindow_layout.py::replace_exactly_once",kind:"function"})
# MERGE (transformPage:Symbol {id:"scripts/automation/ui_group_task_subwindow_layout.py::transform_page",kind:"function"})
# MERGE (renderTest:Symbol {id:"scripts/automation/ui_group_task_subwindow_layout.py::render_layout_test",kind:"function"})
# MERGE (normalizeStamp:Symbol {id:"scripts/automation/ui_group_task_subwindow_layout.py::normalize_graph_stamp",kind:"function"})
# MERGE (applyChanges:Symbol {id:"scripts/automation/ui_group_task_subwindow_layout.py::apply_changes",kind:"function"})
# MERGE (checkChanges:Symbol {id:"scripts/automation/ui_group_task_subwindow_layout.py::check_changes",kind:"function"})
# MERGE (main:Symbol {id:"scripts/automation/ui_group_task_subwindow_layout.py::main",kind:"function"})
# MERGE (self)-[:DEFINES]->(replaceOnce)
# MERGE (self)-[:DEFINES]->(transformPage)
# MERGE (self)-[:DEFINES]->(renderTest)
# MERGE (self)-[:DEFINES]->(normalizeStamp)
# MERGE (self)-[:DEFINES]->(applyChanges)
# MERGE (self)-[:DEFINES]->(checkChanges)
# MERGE (self)-[:DEFINES]->(main)
# MERGE (transformPage)-[:CALLS]->(replaceOnce)
# MERGE (applyChanges)-[:CALLS]->(transformPage)
# MERGE (applyChanges)-[:CALLS]->(renderTest)
# MERGE (applyChanges)-[:CALLS]->(normalizeStamp)
# MERGE (checkChanges)-[:CALLS]->(transformPage)
# MERGE (checkChanges)-[:CALLS]->(renderTest)
# MERGE (checkChanges)-[:CALLS]->(normalizeStamp)
# MERGE (main)-[:CALLS]->(applyChanges)
# MERGE (main)-[:CALLS]->(checkChanges)
# @endcypher
"""Deterministic edits for the Worktree Group Task Card subwindow layout."""

from __future__ import annotations

import argparse
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PAGE_PATH = ROOT / "frontend/src/app/worktree/[id]/group/page.tsx"
TEST_PATH = ROOT / "frontend/src/app/worktree/[id]/group/page.cli-layout.test.tsx"

IMPORT_BEFORE = 'import { use as ReactUse, useCallback, useEffect, useRef, useState, type FormEvent } from "react";'
IMPORT_AFTER = f'{IMPORT_BEFORE}\nimport {{ createPortal }} from "react-dom";'

STATE_BEFORE = '''export default function GroupWorkspacePage({ params }: PageProps) {
  const { id: worktreeId } = ReactUse(params);
'''
STATE_AFTER = '''export default function GroupWorkspacePage({ params }: PageProps) {
  const { id: worktreeId } = ReactUse(params);
  const [taskSubwindowPortalTarget, setTaskSubwindowPortalTarget] =
    useState<HTMLElement | null | undefined>(undefined);
'''
PORTAL_EFFECT_LEGACY = '''  useEffect(() => {
    const appMain = document.querySelector<HTMLElement>('[data-testid="app-main"]');
    setTaskSubwindowPortalTarget(
      appMain
        ? appMain.querySelector<HTMLElement>('[data-testid="group-task-card-modal-host"]') ?? undefined
        : null,
    );
  }, []);
'''
WORKTREE_BINDING = '  const worktree = groupProjection.mode === "live" ? groupProjection.worktree : storeWorktree;\n'
PORTAL_EFFECT = '''  useEffect(() => {
    const appMain = document.querySelector<HTMLElement>('[data-testid="app-main"]');
    setTaskSubwindowPortalTarget(
      appMain
        ? appMain.querySelector<HTMLElement>('[data-testid="group-task-card-modal-host"]') ?? undefined
        : null,
    );
  }, [groupProjection.mode, worktree?.id]);
'''
PORTAL_EFFECT_AFTER = WORKTREE_BINDING + "\n" + PORTAL_EFFECT

GRAPH_BEFORE = 'MERGE (page)-[:CALLS]->(resolveTaskCliUiState)\nMERGE (page)-[:USES]->(legacyAppCanonicalization)\n'
GRAPH_LEGACY = '''MERGE (page)-[:CALLS]->(resolveTaskCliUiState)
MERGE (createPortal:Symbol {name:"react-dom.createPortal",kind:"function"})
MERGE (taskSubwindowPortalTarget:Symbol {id:"frontend/src/app/worktree/[id]/group/page.tsx::GroupWorkspacePage.taskSubwindowPortalTarget",kind:"state"})
MERGE (self)-[:IMPORTS]->(createPortal)
MERGE (page)-[:CALLS]->(createPortal)
MERGE (page)-[:USES]->(taskSubwindowPortalTarget)
MERGE (page)-[:USES]->(legacyAppCanonicalization)
'''
GRAPH_AFTER = '''MERGE (page)-[:CALLS]->(resolveTaskCliUiState)
MERGE (createPortal:Symbol {name:"react-dom.createPortal",kind:"function"})
MERGE (taskSubwindowPortalTarget:Symbol {id:"frontend/src/app/worktree/[id]/group/page.tsx::GroupWorkspacePage.taskSubwindowPortalTarget",kind:"state"})
MERGE (modalHost:Symbol {id:"frontend/src/app/worktree/[id]/group/page.tsx::GroupTaskCardModalHost",kind:"element"})
MERGE (groupProjectionHook:Symbol {id:"frontend/src/lib/group/groupProjection.tsx::useWorktreeGroupProjection",kind:"hook"})
MERGE (groupProjection:Symbol {id:"frontend/src/app/worktree/[id]/group/page.tsx::GroupWorkspacePage.groupProjection",kind:"variable"})
MERGE (self)-[:IMPORTS]->(createPortal)
MERGE (self)-[:IMPORTS]->(groupProjectionHook)
MERGE (page)-[:CALLS]->(createPortal)
MERGE (page)-[:CALLS]->(groupProjectionHook)
MERGE (page)-[:USES]->(taskSubwindowPortalTarget)
MERGE (page)-[:USES]->(groupProjection)
MERGE (page)-[:CONTAINS]->(modalHost)
MERGE (taskSubwindowPortalTarget)-[:USES]->(modalHost)
MERGE (page)-[:USES]->(legacyAppCanonicalization)
'''
GRAPH_PREVIOUS_CURRENT = '''MERGE (page)-[:CALLS]->(resolveTaskCliUiState)
MERGE (createPortal:Symbol {name:"react-dom.createPortal",kind:"function"})
MERGE (taskSubwindowPortalTarget:Symbol {id:"frontend/src/app/worktree/[id]/group/page.tsx::GroupWorkspacePage.taskSubwindowPortalTarget",kind:"state"})
MERGE (modalHost:Symbol {id:"frontend/src/app/worktree/[id]/group/page.tsx::GroupTaskCardModalHost",kind:"element"})
MERGE (self)-[:IMPORTS]->(createPortal)
MERGE (page)-[:CALLS]->(createPortal)
MERGE (page)-[:USES]->(taskSubwindowPortalTarget)
MERGE (page)-[:CONTAINS]->(modalHost)
MERGE (taskSubwindowPortalTarget)-[:USES]->(modalHost)
MERGE (page)-[:USES]->(legacyAppCanonicalization)
'''
GRAPH_PREVIOUS = GRAPH_PREVIOUS_CURRENT.replace(
    'name:"react-dom.createPortal"',
    'id:"react-dom::createPortal"',
)
GRAPH_LEGACY_PREVIOUS = GRAPH_LEGACY.replace(
    'name:"react-dom.createPortal"',
    'id:"react-dom::createPortal"',
)

MODAL_OPEN_BEFORE = '''          {selectedTask && currentWorkItemId && (
            <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/65 p-3 backdrop-blur-sm md:p-6" onMouseDown={(event) => { if (event.target === event.currentTarget) closeTaskCard(); }}>
'''
MODAL_OPEN_AFTER = '''          {selectedTask && currentWorkItemId && taskSubwindowPortalTarget !== undefined && (() => {
            const overlayClass = taskSubwindowPortalTarget
              ? "absolute inset-0 z-[70] flex bg-black/65 backdrop-blur-sm"
              : "fixed inset-0 z-[70] flex bg-black/65 backdrop-blur-sm";
            const overlay = (
              <div className={overlayClass} onMouseDown={(event) => { if (event.target === event.currentTarget) closeTaskCard(); }}>
'''
MODAL_OPEN_PREVIOUS = MODAL_OPEN_AFTER.replace(
    "flex bg-black/65",
    "flex items-stretch justify-stretch bg-black/65",
)

SURFACE_BEFORE = 'className="max-h-[92vh] w-full max-w-[1180px] overflow-y-auto rounded-xl border border-line bg-bg p-4 shadow-2xl md:p-5"'
SURFACE_AFTER = 'className="flex h-full w-full min-h-0 max-w-none flex-col overflow-y-auto rounded-xl border border-line bg-bg p-4 shadow-2xl md:p-5"'

MODAL_CLOSE_BEFORE = '''            </section>
            </div>
          )}

          {currentApp === "canvas" && (
'''
MODAL_CLOSE_AFTER = '''            </section>
            </div>
            );
            return taskSubwindowPortalTarget
              ? createPortal(overlay, taskSubwindowPortalTarget)
              : overlay;
          })()}

          {currentApp === "canvas" && (
'''

LAYOUT_TEST_GRAPH_HEADER = "\n".join(
    [
        "@" + "cypher schema=1 source_sha256=" + ("0" * 64),
        'MERGE (self:File {path:"frontend/src/app/worktree/[id]/group/page.cli-layout.test.tsx"})',
        'MERGE (suite:Symbol {id:"frontend/src/app/worktree/[id]/group/page.cli-layout.test.tsx::GroupTaskSubwindowSourceContract",kind:"suite"})',
        'MERGE (page:File {path:"frontend/src/app/worktree/[id]/group/page.tsx"})',
        'MERGE (projectNavigationStart:Symbol {id:"frontend/src/app/worktree/[id]/group/page.cli-layout.test.tsx::projectNavigationStart",kind:"variable"})',
        'MERGE (projectNavigationEnd:Symbol {id:"frontend/src/app/worktree/[id]/group/page.cli-layout.test.tsx::projectNavigationEnd",kind:"variable"})',
        'MERGE (modalHostStart:Symbol {id:"frontend/src/app/worktree/[id]/group/page.cli-layout.test.tsx::modalHostStart",kind:"variable"})',
        'MERGE (rightPanelStart:Symbol {id:"frontend/src/app/worktree/[id]/group/page.cli-layout.test.tsx::rightPanelStart",kind:"variable"})',
        'MERGE (projectionHookStart:Symbol {id:"frontend/src/app/worktree/[id]/group/page.cli-layout.test.tsx::projectionHookStart",kind:"variable"})',
        'MERGE (worktreeBindingStart:Symbol {id:"frontend/src/app/worktree/[id]/group/page.cli-layout.test.tsx::worktreeBindingStart",kind:"variable"})',
        'MERGE (portalTargetEffectStart:Symbol {id:"frontend/src/app/worktree/[id]/group/page.cli-layout.test.tsx::portalTargetEffectStart",kind:"variable"})',
        'MERGE (portalTargetEffectEnd:Symbol {id:"frontend/src/app/worktree/[id]/group/page.cli-layout.test.tsx::portalTargetEffectEnd",kind:"variable"})',
        "MERGE (self)-[:DEFINES]->(suite)",
        "MERGE (suite)-[:TESTS]->(page)",
        "MERGE (suite)-[:USES]->(projectNavigationStart)",
        "MERGE (suite)-[:USES]->(projectNavigationEnd)",
        "MERGE (suite)-[:USES]->(modalHostStart)",
        "MERGE (suite)-[:USES]->(rightPanelStart)",
        "MERGE (suite)-[:USES]->(projectionHookStart)",
        "MERGE (suite)-[:USES]->(worktreeBindingStart)",
        "MERGE (suite)-[:USES]->(portalTargetEffectStart)",
        "MERGE (suite)-[:USES]->(portalTargetEffectEnd)",
        "@" + "endcypher",
    ]
)

LAYOUT_TEST_SOURCE = r'''/*
__TEST_GRAPH__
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
'''.replace("__TEST_GRAPH__", LAYOUT_TEST_GRAPH_HEADER)


def replace_exactly_once(
    source: str,
    before: str,
    after: str,
    label: str,
    previous: tuple[str, ...] = (),
) -> str:
    if after in source:
        return source
    matching_anchors = [anchor for anchor in (before, *previous) if anchor in source]
    if len(matching_anchors) != 1:
        raise RuntimeError(f"{label}: expected one source anchor, found {len(matching_anchors)}")
    return source.replace(matching_anchors[0], after, 1)


def transform_page(source: str) -> str:
    source = replace_exactly_once(
        source,
        GRAPH_BEFORE,
        GRAPH_AFTER,
        "portal graph relationships",
        previous=(GRAPH_LEGACY, GRAPH_LEGACY_PREVIOUS, GRAPH_PREVIOUS_CURRENT, GRAPH_PREVIOUS),
    )
    source = replace_exactly_once(
        source,
        '        <div className="flex min-h-0 min-w-0 flex-col">\n          <nav aria-label="LANE 应用"',
        '        <div className="relative flex min-h-0 min-w-0 flex-col" data-testid="group-task-card-modal-host">\n          <nav aria-label="LANE 应用"',
        "central task-card modal host",
    )
    source = replace_exactly_once(source, IMPORT_BEFORE, IMPORT_AFTER, "React import")
    if PORTAL_EFFECT_LEGACY in source:
        if source.count(PORTAL_EFFECT_LEGACY) != 1:
            raise RuntimeError("legacy portal target effect: expected one source anchor")
        source = source.replace(PORTAL_EFFECT_LEGACY, "", 1)
    source = replace_exactly_once(source, STATE_BEFORE, STATE_AFTER, "portal target state")
    source = replace_exactly_once(
        source,
        WORKTREE_BINDING,
        PORTAL_EFFECT_AFTER,
        "projection-aware portal target effect",
    )
    source = replace_exactly_once(
        source,
        MODAL_OPEN_BEFORE,
        MODAL_OPEN_AFTER,
        "modal opening",
        previous=(MODAL_OPEN_PREVIOUS,),
    )
    source = replace_exactly_once(
        source,
        '<section role="dialog" aria-modal="true" aria-labelledby="task-subwindow-title"',
        '<section role="dialog" aria-modal="false" aria-labelledby="task-subwindow-title"',
        "non-modal dialog semantics",
    )
    source = replace_exactly_once(source, SURFACE_BEFORE, SURFACE_AFTER, "dialog surface")
    return replace_exactly_once(source, MODAL_CLOSE_BEFORE, MODAL_CLOSE_AFTER, "modal closing")


def render_layout_test() -> str:
    return LAYOUT_TEST_SOURCE


def normalize_graph_stamp(source: str) -> str:
    return re.sub(
        r"source_sha256=[0-9a-fA-F]{64}",
        "source_sha256=" + ("0" * 64),
        source,
        count=1,
    )


def apply_changes() -> None:
    page_source = PAGE_PATH.read_text(encoding="utf-8")
    updated_page = transform_page(page_source)
    if updated_page != page_source:
        PAGE_PATH.write_text(updated_page, encoding="utf-8")
        print(f"updated {PAGE_PATH.relative_to(ROOT).as_posix()}")
    else:
        print(f"unchanged {PAGE_PATH.relative_to(ROOT).as_posix()}")

    desired_test = render_layout_test()
    current_test = TEST_PATH.read_text(encoding="utf-8") if TEST_PATH.exists() else ""
    if normalize_graph_stamp(current_test) != desired_test:
        TEST_PATH.write_text(desired_test, encoding="utf-8")
        print(f"updated {TEST_PATH.relative_to(ROOT).as_posix()}")
    else:
        print(f"unchanged {TEST_PATH.relative_to(ROOT).as_posix()}")


def check_changes() -> None:
    page_source = PAGE_PATH.read_text(encoding="utf-8")
    if transform_page(page_source) != page_source:
        raise RuntimeError("Group Task Card layout edits are missing; run with --apply")
    current_test = TEST_PATH.read_text(encoding="utf-8") if TEST_PATH.exists() else ""
    if normalize_graph_stamp(current_test) != render_layout_test():
        raise RuntimeError("focused layout contract test is missing or out of sync; run with --apply")
    print("Group Task Card subwindow layout contract is current")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--apply", action="store_true", help="apply the scoped page and test edits")
    mode.add_argument("--check", action="store_true", help="verify the scoped page and test edits")
    args = parser.parse_args()
    if args.apply:
        apply_changes()
    else:
        check_changes()


if __name__ == "__main__":
    main()
