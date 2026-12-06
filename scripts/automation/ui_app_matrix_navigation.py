#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# @cypher schema=1 source_sha256=94ca8304341ac91a6b2a5803bd84cc0c63c73d0007c404bd742ea3f3a398d9c5
# MERGE (self:File {path:"scripts/automation/ui_app_matrix_navigation.py"})
# MERGE (apply:Symbol {id:"scripts/automation/ui_app_matrix_navigation.py::apply_matrix_navigation_patch",kind:"function"})
# MERGE (replace:Symbol {id:"scripts/automation/ui_app_matrix_navigation.py::replace_exactly_once",kind:"function"})
# MERGE (digest:Symbol {id:"scripts/automation/ui_app_matrix_navigation.py::semantic_digest",kind:"function"})
# MERGE (main:Symbol {id:"scripts/automation/ui_app_matrix_navigation.py::main",kind:"function"})
# MERGE (target:File {path:"frontend/src/components/nav/AppMatrixDrawer.tsx"})
# MERGE (self)-[:DEFINES]->(apply)
# MERGE (self)-[:DEFINES]->(replace)
# MERGE (self)-[:DEFINES]->(digest)
# MERGE (self)-[:DEFINES]->(main)
# MERGE (apply)-[:READS]->(target)
# MERGE (apply)-[:WRITES]->(target)
# MERGE (apply)-[:CALLS]->(replace)
# MERGE (apply)-[:CALLS]->(digest)
# MERGE (main)-[:CALLS]->(apply)
# @endcypher
"""Apply the reviewed App Matrix navigation and workspace sizing change.

This script is intentionally pinned to one exact lane-base source digest and
fails closed when the target file has drifted. It does not read a patch file or
touch any path other than AppMatrixDrawer.tsx under the selected repository.
"""

from __future__ import annotations

import argparse
import hashlib
import os
import re
import sys
import tempfile
from pathlib import Path


TARGET_RELATIVE = Path("frontend/src/components/nav/AppMatrixDrawer.tsx")
EXPECTED_BASE_SEMANTIC_SHA256 = "5cce3760006f548d166940bf02f2aefacde16b6e4342605bf197b27f83fab2ad"

PATCHES: tuple[tuple[str, str, str], ...] = (
    (
        "navigation store relationships",
        """MERGE (self)-[:IMPORTS]->(guardedLink)
MERGE (self)-[:IMPORTS]->(registry)
MERGE (matrix)-[:CALLS]->(guardedLink)
MERGE (matrix)-[:READS]->(catalog)""",
        """MERGE (self)-[:IMPORTS]->(guardedLink)
MERGE (self)-[:IMPORTS]->(navStore)
MERGE (self)-[:IMPORTS]->(registry)
MERGE (matrix)-[:CALLS]->(guardedLink)
MERGE (matrix)-[:CALLS]->(navStore)
MERGE (matrix)-[:CALLS]->(toggleSidebarItem)
MERGE (matrix)-[:CALLS]->(toggleHeaderTab)
MERGE (matrix)-[:READS]->(navStore)
MERGE (matrix)-[:READS]->(catalog)""",
    ),
    (
        "navigation store graph nodes",
        """MERGE (guardedLink:Symbol {id:"frontend/src/components/navigation/GuardedLink.tsx::GuardedLink",kind:"component"})
MERGE (registry:File {path:"frontend/src/lib/nav/registry.ts"})""",
        """MERGE (guardedLink:Symbol {id:"frontend/src/components/navigation/GuardedLink.tsx::GuardedLink",kind:"component"})
MERGE (navStore:Symbol {id:"frontend/src/lib/nav/navStore.ts::useNavStore",kind:"variable"})
MERGE (toggleSidebarItem:Symbol {id:"frontend/src/lib/nav/navStore.ts::toggleSidebarItem",kind:"function"})
MERGE (toggleHeaderTab:Symbol {id:"frontend/src/lib/nav/navStore.ts::toggleHeaderTab",kind:"function"})
MERGE (registry:File {path:"frontend/src/lib/nav/registry.ts"})""",
    ),
    (
        "sidebar fold state subscription",
        """  const toggleHeaderTab = useNavStore((s) => s.toggleHeaderTab);
  const resetToDefault = useNavStore((s) => s.resetToDefault);""",
        """  const toggleHeaderTab = useNavStore((s) => s.toggleHeaderTab);
  const sidebarFold = useNavStore((s) => s.sidebarFold);
  const resetToDefault = useNavStore((s) => s.resetToDefault);""",
    ),
    (
        "independent navigation availability",
        """  const addedModuleIds = useMemo(
    () => new Set([...sidebarItemIds, ...headerTabIds]),
    [sidebarItemIds, headerTabIds],
  );

  // 未添加的模块池: 已添加到快捷导航或顶栏的模块不再重复显示，从导航移除后自动回归
  const availableModules = useMemo(
    () => MATRIX_MODULES.filter((m) => !addedModuleIds.has(m.id)),
    [addedModuleIds],
  );""",
        """  // A module remains selectable until it is pinned in both independent navs.
  const availableModules = useMemo(
    () => MATRIX_MODULES.filter((m) => !sidebarItemIds.includes(m.id) || !headerTabIds.includes(m.id)),
    [sidebarItemIds, headerTabIds],
  );""",
    ),
    (
        "center-workspace modal bounds",
        '''      className="fixed inset-0 z-[10001] flex items-center justify-center p-4 md:p-6 bg-bg-soft/65 backdrop-blur-md animate-in fade-in duration-200"''',
        """      className={clsx(
        "fixed z-[10001] flex items-center justify-center bg-bg-soft/65 backdrop-blur-md animate-in fade-in duration-200",
        "inset-x-0 top-14 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] p-2 md:top-[76px] md:bottom-0 md:right-[var(--chat-rail-w,56px)] md:p-6",
        sidebarFold === "collapsed" ? "md:left-16" : "md:left-64",
      )}""",
    ),
    (
        "responsive modal dimensions",
        """        className="w-[min(94vw,1240px)] h-[min(88vh,880px)] border border-line bg-bg-card text-[var(--cel-text-primary, var(--color-text))] shadow-soft flex flex-col overflow-hidden backdrop-blur-2xl animate-in zoom-in-95 duration-200 relative""",
        """        className="w-full h-full min-h-0 border border-line bg-bg-card text-[var(--cel-text-primary, var(--color-text))] shadow-soft flex flex-col overflow-hidden backdrop-blur-2xl animate-in zoom-in-95 duration-200 relative""",
    ),
    (
        "group header destination state",
        """                const added = addedModuleIds.has(g.defaultTab);
                const groupCopy = t.appMatrix.groups[g.id];
                const tabs = g.tabs.flatMap((id) => {
                  if (addedModuleIds.has(id)) return [];""",
        """                const added = headerTabIds.includes(g.defaultTab);
                const groupCopy = t.appMatrix.groups[g.id];
                const tabs = g.tabs.flatMap((id) => {
                  if (sidebarItemIds.includes(id) && headerTabIds.includes(id)) return [];""",
    ),
)

APPLIED_MARKERS = (
    "const sidebarFold = useNavStore((s) => s.sidebarFold);",
    "() => MATRIX_MODULES.filter((m) => !sidebarItemIds.includes(m.id) || !headerTabIds.includes(m.id))",
    "md:right-[var(--chat-rail-w,56px)]",
    "className=\"w-full h-full min-h-0 border border-line",
    "const added = headerTabIds.includes(g.defaultTab);",
    "if (sidebarItemIds.includes(id) && headerTabIds.includes(id)) return [];",
)


def semantic_digest(text: str) -> str:
    normalized = text.replace("\r\n", "\n")
    header_start = "@" + "cypher schema=1 source_sha256="
    header_end = "@" + "endcypher"
    canonical, count = re.subn(
        re.escape(header_start) + r"[0-9a-f]{64}\n.*?\n" + re.escape(header_end),
        header_start + "<stamp>\n" + header_end,
        normalized,
        count=1,
        flags=re.DOTALL,
    )
    if count != 1:
        raise ValueError("expected exactly one valid graph header in AppMatrixDrawer.tsx")
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def replace_exactly_once(text: str, old: str, new: str, label: str) -> str:
    count = text.count(old)
    if count != 1:
        raise ValueError(f"anchor {label!r} matched {count} times; expected exactly once")
    return text.replace(old, new, 1)


def apply_matrix_navigation_patch(repo_root: Path) -> bool:
    root = repo_root.resolve()
    target = (root / TARGET_RELATIVE).resolve()
    if root not in target.parents:
        raise ValueError("resolved target escaped the selected repository root")
    if not target.is_file():
        raise ValueError(f"target file is missing: {target}")

    original_bytes = target.read_bytes()
    try:
        original_text = original_bytes.decode("utf-8")
    except UnicodeDecodeError as error:
        raise ValueError("target is not UTF-8; refusing to rewrite it") from error

    if all(original_text.count(marker) == 1 for marker in APPLIED_MARKERS):
        raise ValueError("App Matrix patch is already applied; refusing to reapply")

    current_digest = semantic_digest(original_text)
    if current_digest != EXPECTED_BASE_SEMANTIC_SHA256:
        raise ValueError(
            "target source does not match the recorded lane base; "
            f"expected {EXPECTED_BASE_SEMANTIC_SHA256}, got {current_digest}"
        )

    normalized = original_text.replace("\r\n", "\n")
    for label, old, _new in PATCHES:
        count = normalized.count(old)
        if count != 1:
            raise ValueError(f"base anchor {label!r} matched {count} times; expected exactly once")
    for marker in APPLIED_MARKERS:
        if marker in normalized:
            raise ValueError(f"unexpected partial patch marker: {marker!r}")

    updated = normalized
    for label, old, new in PATCHES:
        updated = replace_exactly_once(updated, old, new, label)
    if any(updated.count(marker) != 1 for marker in APPLIED_MARKERS):
        raise ValueError("post-apply verification failed: an expected patch marker is missing or duplicated")

    newline = "\r\n" if "\r\n" in original_text else "\n"
    output_bytes = updated.replace("\n", newline).encode("utf-8")
    file_descriptor, temporary_name = tempfile.mkstemp(prefix=".AppMatrixDrawer.", dir=target.parent)
    try:
        with os.fdopen(file_descriptor, "wb") as stream:
            stream.write(output_bytes)
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(temporary_name, target)
    except Exception:
        try:
            os.unlink(temporary_name)
        except OSError:
            pass
        raise
    return True


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--repo-root",
        type=Path,
        default=Path(__file__).resolve().parents[2],
        help="repository root (defaults to the root containing this script)",
    )
    args = parser.parse_args()
    try:
        apply_matrix_navigation_patch(args.repo_root)
    except (OSError, ValueError) as error:
        print(f"ui_app_matrix_navigation: refused: {error}", file=sys.stderr)
        return 2
    print(f"ui_app_matrix_navigation: updated {TARGET_RELATIVE.as_posix()}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
