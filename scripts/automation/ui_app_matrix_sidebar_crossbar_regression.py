#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# @cypher schema=1 source_sha256=d7c0186d28a1f9e4b7f7a75a3385524b0d4ab8d9957f1851d2b4203983198bce
# MERGE (self:File {path:"scripts/automation/ui_app_matrix_sidebar_crossbar_regression.py"})
# MERGE (target:File {path:"frontend/src/components/__tests__/Sidebar.test.tsx"})
# MERGE (patch:Symbol {id:"scripts/automation/ui_app_matrix_sidebar_crossbar_regression.py::patch_source",kind:"function"})
# MERGE (staleAssertion:Symbol {id:"scripts/automation/ui_app_matrix_sidebar_crossbar_regression.py::has_stale_sidebar_absence_assertion",kind:"function"})
# MERGE (main:Symbol {id:"scripts/automation/ui_app_matrix_sidebar_crossbar_regression.py::main",kind:"function"})
# MERGE (self)-[:DEFINES]->(patch)
# MERGE (self)-[:DEFINES]->(staleAssertion)
# MERGE (self)-[:DEFINES]->(main)
# MERGE (main)-[:CALLS]->(patch)
# MERGE (main)-[:CALLS]->(staleAssertion)
# MERGE (main)-[:READS]->(target)
# MERGE (main)-[:WRITES]->(target)
# @endcypher
"""Apply the reviewed App Matrix cross-bar regression assertions."""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

TARGET_RELATIVE = Path("frontend/src/components/__tests__/Sidebar.test.tsx")
STALE_SIDEBAR_ABSENCE_ASSERTION = (
    'expect(screen.queryByTestId("sidebar-item-prototype")).toBeNull();'
)
PATCHES = (
    (
        "pins a module from the shared picker, hides it from matrix, and restores it when removed",
        "keeps a module available until both navigation destinations are pinned",
    ),
    (
        "pins a module from the shared picker and removes it from the shortcut list",
        "keeps a module available until both navigation destinations are pinned",
    ),
    (
        "toggles the group default without confusing another pinned item",
        "reports a partial group state and pins only missing header tabs",
    ),
    (
        "    // 已添加的模块不再显示在 Matrix 中\n"
        "    expect(within(dialog).queryByTestId(\"pin-sidebar-prototype\")).toBeNull();\n",
        "    // 两个导航目的地分别管理；只在两处都固定后，模块卡片才从 Matrix 消失。\n"
        "    expect(within(dialog).getByTestId(\"matrix-card-prototype\")).toBeVisible();\n"
        "    expect(within(dialog).getByTestId(\"pin-header-prototype\")).toBeVisible();\n"
        "    fireEvent.click(within(dialog).getByTestId(\"pin-header-prototype\"));\n"
        "    expect(useNavStore.getState().headerTabIds).toContain(\"prototype\");\n"
        "    expect(within(dialog).queryByTestId(\"matrix-card-prototype\")).toBeNull();\n",
    ),
    (
        "    fireEvent.click(screen.getByTestId(\"sidebar-remove-prototype\"));\n"
        "    expect(screen.queryByTestId(\"sidebar-item-prototype\")).toBeNull();\n"
        "    expect(useNavStore.getState().sidebarItemIds).not.toContain(\"prototype\");\n"
        "    expect(useNavStore.getState().headerTabIds).toContain(\"prototype\");\n",
        "    fireEvent.click(screen.getByTestId(\"sidebar-remove-prototype\"));\n"
        "    expect(useNavStore.getState().sidebarItemIds).not.toContain(\"prototype\");\n"
        "    expect(useNavStore.getState().headerTabIds).toContain(\"prototype\");\n"
    ),
    (
        "    expect(button).toHaveAttribute(\"aria-pressed\", \"false\");\n"
        "    fireEvent.click(button);\n"
        "    expect(useNavStore.getState().headerTabIds).toEqual([\"team\", \"agents\"]);\n",
        "    expect(button).toHaveAttribute(\"aria-pressed\", \"mixed\");\n"
        "    const sidebarPinsBefore = [...useNavStore.getState().sidebarItemIds];\n"
        "    fireEvent.click(button);\n"
        "    expect(useNavStore.getState().headerTabIds).toEqual([\"team\", \"agents\", \"inbox\"]);\n"
        "    expect(useNavStore.getState().sidebarItemIds).toEqual(sidebarPinsBefore);\n",
    ),
    (
        "MERGE (pin:Symbol {id:\"frontend/src/components/__tests__/Sidebar.test.tsx::pins a module from the shared picker and removes it from the shortcut list\",kind:\"test\"})",
        "MERGE (pin:Symbol {id:\"frontend/src/components/__tests__/Sidebar.test.tsx::keeps a module available until both navigation destinations are pinned\",kind:\"test\"})",
    ),
    (
        "MERGE (groupPin:Symbol {id:\"frontend/src/components/__tests__/Sidebar.test.tsx::toggles the group default without confusing another pinned item\",kind:\"test\"})",
        "MERGE (groupPin:Symbol {id:\"frontend/src/components/__tests__/Sidebar.test.tsx::reports a partial group state and pins only missing header tabs\",kind:\"test\"})",
    ),
)


def patch_source(source: str) -> str:
    newline = "\r\n" if "\r\n" in source else "\n"
    for old, new in PATCHES:
        old_text = old.replace("\n", newline)
        new_text = new.replace("\n", newline)
        if old_text in source:
            source = source.replace(old_text, new_text, 1)
        elif new_text not in source:
            raise ValueError(f"Expected source pattern is missing: {old[:90]!r}")
    return source


def has_stale_sidebar_absence_assertion(source: str) -> bool:
    return STALE_SIDEBAR_ABSENCE_ASSERTION in source


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--apply", action="store_true", help="apply the exact test-only patch")
    mode.add_argument("--check", action="store_true", help="verify the test-only patch is already applied")
    args = parser.parse_args()

    root = Path(__file__).resolve().parents[2]
    target = root / TARGET_RELATIVE
    if not target.is_file():
        print(f"Sidebar test file is missing: {target}", file=sys.stderr)
        return 2

    try:
        original_bytes = target.read_bytes()
        original = original_bytes.decode("utf-8")
        updated = patch_source(original)
    except (UnicodeDecodeError, ValueError) as error:
        print(str(error), file=sys.stderr)
        return 2

    if args.check:
        if has_stale_sidebar_absence_assertion(original):
            print(
                "Obsolete whole-Sidebar absence assertion remains in the Sidebar test.",
                file=sys.stderr,
            )
            return 1
        if updated != original:
            print("Sidebar cross-bar regression assertions need the recorded patch.", file=sys.stderr)
            return 1
        print("Sidebar cross-bar regression assertions are current.")
        return 0

    if has_stale_sidebar_absence_assertion(updated):
        print(
            "Automation could not remove the obsolete whole-Sidebar absence assertion.",
            file=sys.stderr,
        )
        return 2

    if updated == original:
        print("Sidebar cross-bar regression assertions were already current.")
        return 0

    target.write_bytes(updated.encode("utf-8"))
    print(f"Updated focused assertions in {TARGET_RELATIVE.as_posix()}.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
