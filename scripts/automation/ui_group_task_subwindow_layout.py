# @cypher schema=1 source_sha256=587e557b8b60cc29c54925015d2f6fc936fe8cab0d34515c2e69d9910716d0d8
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
  useEffect(() => {
    setTaskSubwindowPortalTarget(
      document.querySelector<HTMLElement>('[data-testid="app-main"]'),
    );
  }, []);
'''

GRAPH_BEFORE = 'MERGE (page)-[:CALLS]->(resolveTaskCliUiState)\nMERGE (page)-[:USES]->(legacyAppCanonicalization)\n'
GRAPH_AFTER = '''MERGE (page)-[:CALLS]->(resolveTaskCliUiState)
MERGE (createPortal:Symbol {name:"react-dom.createPortal",kind:"function"})
MERGE (taskSubwindowPortalTarget:Symbol {id:"frontend/src/app/worktree/[id]/group/page.tsx::GroupWorkspacePage.taskSubwindowPortalTarget",kind:"state"})
MERGE (self)-[:IMPORTS]->(createPortal)
MERGE (page)-[:CALLS]->(createPortal)
MERGE (page)-[:USES]->(taskSubwindowPortalTarget)
MERGE (page)-[:USES]->(legacyAppCanonicalization)
'''
GRAPH_PREVIOUS = GRAPH_AFTER.replace(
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
        'MERGE (suite:Symbol {id:"frontend/src/app/worktree/[id]/group/page.cli-layout.test.tsx::GroupTaskSubwindowLayout",kind:"suite"})',
        'MERGE (page:File {path:"frontend/src/app/worktree/[id]/group/page.tsx"})',
        "MERGE (self)-[:DEFINES]->(suite)",
        "MERGE (suite)-[:TESTS]->(page)",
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
        previous=(GRAPH_PREVIOUS,),
    )
    source = replace_exactly_once(source, IMPORT_BEFORE, IMPORT_AFTER, "React import")
    source = replace_exactly_once(source, STATE_BEFORE, STATE_AFTER, "portal target state")
    source = replace_exactly_once(
        source,
        MODAL_OPEN_BEFORE,
        MODAL_OPEN_AFTER,
        "modal opening",
        previous=(MODAL_OPEN_PREVIOUS,),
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
