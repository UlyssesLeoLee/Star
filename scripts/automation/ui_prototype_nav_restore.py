#!/usr/bin/env python3
# @cypher schema=1 source_sha256=396f404738b59c8470436c930bdc0ac41acbf5f8d584feef856689ebdc58d212
# MERGE (self:File {path:"scripts/automation/ui_prototype_nav_restore.py"})
# MERGE (main:Symbol {id:"scripts/automation/ui_prototype_nav_restore.py::main",kind:"function"})
# MERGE (apply:Symbol {id:"scripts/automation/ui_prototype_nav_restore.py::apply_changes",kind:"function"})
# MERGE (verify:Symbol {id:"scripts/automation/ui_prototype_nav_restore.py::verify_changes",kind:"function"})
# MERGE (registry:File {path:"frontend/src/lib/nav/registry.ts"})
# MERGE (test:File {path:"frontend/src/lib/nav/registry.integrity.test.ts"})
# MERGE (english:File {path:"frontend/src/lib/i18n/en.ts"})
# MERGE (japanese:File {path:"frontend/src/lib/i18n/ja.ts"})
# MERGE (chinese:File {path:"frontend/src/lib/i18n/zh-CN.ts"})
# MERGE (self)-[:DEFINES]->(main)
# MERGE (self)-[:DEFINES]->(apply)
# MERGE (self)-[:DEFINES]->(verify)
# MERGE (main)-[:CALLS]->(apply)
# MERGE (main)-[:CALLS]->(verify)
# MERGE (apply)-[:WRITES]->(registry)
# MERGE (apply)-[:WRITES]->(test)
# MERGE (apply)-[:WRITES]->(english)
# MERGE (apply)-[:WRITES]->(japanese)
# MERGE (apply)-[:WRITES]->(chinese)
# MERGE (verify)-[:READS]->(registry)
# MERGE (verify)-[:READS]->(test)
# MERGE (verify)-[:READS]->(english)
# MERGE (verify)-[:READS]->(japanese)
# MERGE (verify)-[:READS]->(chinese)
# @endcypher
"""Apply and verify Prototype sidebar and localized matrix coverage."""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]

REPLACEMENTS: tuple[tuple[str, str, str], ...] = (
    (
        "frontend/src/lib/nav/registry.ts",
        'MERGE (matrixGroups:Symbol {id:"frontend/src/lib/nav/registry.ts::MODULE_GROUPS",kind:"constant"})\n',
        'MERGE (matrixGroups:Symbol {id:"frontend/src/lib/nav/registry.ts::MODULE_GROUPS",kind:"constant"})\n'
        'MERGE (navGroups:Symbol {id:"frontend/src/lib/nav/registry.ts::NAV_GROUPS",kind:"constant"})\n',
    ),
    (
        "frontend/src/lib/nav/registry.ts",
        'MERGE (self)-[:DEFINES]->(matrixGroups)\n',
        'MERGE (self)-[:DEFINES]->(matrixGroups)\n'
        'MERGE (self)-[:DEFINES]->(navGroups)\n',
    ),
    (
        "frontend/src/lib/nav/registry.ts",
        '  view: ["timeline", "backlog", "refactor"],',
        '  view: ["timeline", "backlog", "refactor", "prototype"],',
    ),
    (
        "frontend/src/lib/nav/registry.ts",
        '  "home-personal": ["inbox", "agents", "analytics"],',
        '  "home-personal": ["inbox", "agents", "analytics", "prototype"],',
    ),
    (
        "frontend/src/lib/i18n/en.ts",
        'canvas: { label: "Canvas & Files", description: "Canvas · File collaboration" },',
        'canvas: { label: "Canvas & Files", description: "Canvas · File collaboration · Prototype" },',
    ),
    (
        "frontend/src/lib/i18n/ja.ts",
        'canvas: { label: "キャンバスとファイル", description: "キャンバス · ファイル共同作業" },',
        'canvas: { label: "キャンバスとファイル", description: "キャンバス · ファイル共同作業 · プロトタイプ" },',
    ),
    (
        "frontend/src/lib/i18n/zh-CN.ts",
        'canvas: { label: "画布与文件", description: "画布 · 文件协作" },',
        'canvas: { label: "画布与文件", description: "画布 · 文件协作 · 原型" },',
    ),
    (
        "frontend/src/lib/nav/registry.integrity.test.ts",
        'MERGE (matrix:Symbol {id:"frontend/src/lib/nav/registry.integrity.test.ts::matrix_catalog_is_curated_and_preserves_legacy_entries",kind:"test"})\n',
        'MERGE (matrix:Symbol {id:"frontend/src/lib/nav/registry.integrity.test.ts::matrix_catalog_is_curated_and_preserves_legacy_entries",kind:"test"})\n'
        'MERGE (prototypeNavigation:Symbol {id:"frontend/src/lib/nav/registry.integrity.test.ts::prototype_has_sidebar_and_localized_matrix_coverage",kind:"test"})\n',
    ),
    (
        "frontend/src/lib/nav/registry.integrity.test.ts",
        'MERGE (registry:File {path:"frontend/src/lib/nav/registry.ts"})\n',
        'MERGE (registry:File {path:"frontend/src/lib/nav/registry.ts"})\n'
        'MERGE (english:File {path:"frontend/src/lib/i18n/en.ts"})\n'
        'MERGE (japanese:File {path:"frontend/src/lib/i18n/ja.ts"})\n'
        'MERGE (chinese:File {path:"frontend/src/lib/i18n/zh-CN.ts"})\n'
        'MERGE (navGroups:Symbol {id:"frontend/src/lib/nav/registry.ts::NAV_GROUPS",kind:"constant"})\n'
        'MERGE (matrixGroups:Symbol {id:"frontend/src/lib/nav/registry.ts::MODULE_GROUPS",kind:"constant"})\n',
    ),
    (
        "frontend/src/lib/nav/registry.integrity.test.ts",
        'MERGE (matrixGroups:Symbol {id:"frontend/src/lib/nav/registry.ts::MODULE_GROUPS",kind:"constant"})\n',
        'MERGE (matrixGroups:Symbol {id:"frontend/src/lib/nav/registry.ts::MODULE_GROUPS",kind:"constant"})\n'
        'MERGE (allModules:Symbol {id:"frontend/src/lib/nav/registry.ts::ALL_MODULES",kind:"constant"})\n'
        'MERGE (collectRoutes:Symbol {id:"frontend/src/lib/nav/registry.integrity.test.ts::collectRoutes",kind:"function"})\n'
        'MERGE (routeMatches:Symbol {id:"frontend/src/lib/nav/registry.integrity.test.ts::routeMatches",kind:"function"})\n',
    ),
    (
        "frontend/src/lib/nav/registry.integrity.test.ts",
        'MERGE (self)-[:DEFINES]->(hrefs)\n',
        'MERGE (self)-[:DEFINES]->(hrefs)\n'
        'MERGE (hrefs)-[:CALLS]->(collectRoutes)\n'
        'MERGE (hrefs)-[:CALLS]->(routeMatches)\n',
    ),
    (
        "frontend/src/lib/nav/registry.integrity.test.ts",
        'MERGE (self)-[:DEFINES]->(matrix)\n',
        'MERGE (self)-[:DEFINES]->(matrix)\n'
        'MERGE (self)-[:DEFINES]->(prototypeNavigation)\n'
        'MERGE (self)-[:DEFINES]->(collectRoutes)\n'
        'MERGE (self)-[:DEFINES]->(routeMatches)\n',
    ),
    (
        "frontend/src/lib/nav/registry.integrity.test.ts",
        'MERGE (self)-[:IMPORTS]->(registry)\n',
        'MERGE (self)-[:IMPORTS]->(registry)\n'
        'MERGE (self)-[:IMPORTS]->(english)\n'
        'MERGE (self)-[:IMPORTS]->(japanese)\n'
        'MERGE (self)-[:IMPORTS]->(chinese)\n',
    ),
    (
        "frontend/src/lib/nav/registry.integrity.test.ts",
        'MERGE (matrix)-[:TESTS]->(registry)\n',
        'MERGE (matrix)-[:TESTS]->(registry)\n'
        'MERGE (prototypeNavigation)-[:TESTS]->(registry)\n'
        'MERGE (prototypeNavigation)-[:TESTS]->(english)\n'
        'MERGE (prototypeNavigation)-[:TESTS]->(japanese)\n'
        'MERGE (prototypeNavigation)-[:TESTS]->(chinese)\n'
        'MERGE (prototypeNavigation)-[:TESTS]->(navGroups)\n'
        'MERGE (prototypeNavigation)-[:TESTS]->(matrixGroups)\n'
        'MERGE (prototypeNavigation)-[:TESTS]->(allModules)\n'
        'MERGE (prototypeNavigation)-[:CALLS]->(collectRoutes)\n'
        'MERGE (prototypeNavigation)-[:CALLS]->(routeMatches)\n',
    ),
    (
        "frontend/src/lib/nav/registry.integrity.test.ts",
        'import { describe, it, expect } from "vitest";\n',
        'import { en } from "../i18n/en";\n'
        'import { ja } from "../i18n/ja";\n'
        'import { zhCN } from "../i18n/zh-CN";\n'
        'import { describe, it, expect } from "vitest";\n',
    ),
    (
        "frontend/src/lib/nav/registry.integrity.test.ts",
        'import { ALL_MODULES, MATRIX_MODULES, MATRIX_SEARCH_ALIASES, MATRIX_SEARCH_KEYWORDS, MODULE_GROUPS, MODULE_MAP } from "./registry";',
        'import { ALL_MODULES, MATRIX_MODULES, MATRIX_SEARCH_ALIASES, MATRIX_SEARCH_KEYWORDS, MODULE_GROUPS, MODULE_MAP, NAV_GROUPS } from "./registry";',
    ),
    (
        "frontend/src/lib/nav/registry.integrity.test.ts",
        'describe("导航 registry 完整性 (per 2026-11-12 用户发令)", () => {',
        'describe("导航 registry 完整性 (per 2026-11-12 用户发令)", () => {\n'
        '  it("prototype has sidebar, route, and localized matrix coverage", () => {\n'
        '    const canvasGroup = MODULE_GROUPS.find((group) => group.id === "canvas");\n'
        '    const prototype = ALL_MODULES.find((module) => module.id === "prototype");\n'
        '    expect(canvasGroup?.tabs).toContain("prototype");\n'
        '    expect(NAV_GROUPS["home-personal"]).toContain("prototype");\n'
        '    expect(en.appMatrix.groups.canvas.description).toContain("Prototype");\n'
        '    expect(ja.appMatrix.groups.canvas.description).toContain("プロトタイプ");\n'
        '    expect(zhCN.appMatrix.groups.canvas.description).toContain("原型");\n'
        '    expect(prototype).toBeDefined();\n'
        '    if (!prototype) return;\n'
        '\n'
        '    expect(prototype.href).toBe("/prototype");\n'
        '    const routes = collectRoutes(join(process.cwd(), "src", "app"));\n'
        '    expect(routes.some((route) => routeMatches(route, prototype.href.split("?")[0]))).toBe(true);\n'
        '  });\n',
    ),
)


class RemediationError(Exception):
    """A source anchor changed or a scoped file is unavailable."""


def replace_once(source: str, old: str, new: str, label: str) -> str:
    old_count = source.count(old)
    new_count = source.count(new)
    if old_count == 1 and new_count == 0:
        return source.replace(old, new, 1)
    if new_count == 1 and old_count == new.count(old):
        return source
    raise RemediationError(
        f"anchor drift for {label}: expected exactly one old or new anchor "
        f"(old={old_count}, new={new_count})"
    )


def read_normalized(path: Path) -> tuple[str, str]:
    raw = path.read_bytes()
    newline = "\r\n" if b"\r\n" in raw else "\n"
    return raw.decode("utf-8").replace("\r\n", "\n"), newline


def transformed_contents() -> dict[str, tuple[str, str]]:
    contents: dict[str, tuple[str, str]] = {}
    for relative_path, old, new in REPLACEMENTS:
        target = (REPO / relative_path).resolve()
        try:
            target.relative_to(REPO.resolve())
        except ValueError as exc:
            raise RemediationError(f"refusing out-of-repository path: {relative_path}") from exc
        if not target.is_file():
            raise RemediationError(f"required scoped file is missing: {relative_path}")
        if relative_path not in contents:
            contents[relative_path] = read_normalized(target)
        source, newline = contents[relative_path]
        contents[relative_path] = (
            replace_once(source, old, new, relative_path),
            newline,
        )
    return contents


def apply_changes() -> None:
    contents = transformed_contents()
    for relative_path, (expected, newline) in contents.items():
        target = REPO / relative_path
        current, _ = read_normalized(target)
        if current == expected:
            print(f"already current {relative_path}")
            continue
        target.write_bytes(expected.replace("\n", newline).encode("utf-8"))
        print(f"updated {relative_path}")


def verify_changes() -> None:
    contents = transformed_contents()
    stale = [relative_path for relative_path, (expected, _) in contents.items()
             if read_normalized(REPO / relative_path)[0] != expected]
    if stale:
        raise RemediationError("Prototype navigation is not current: " + ", ".join(stale))
    print(f"PASS: Prototype sidebar, route, and localized matrix verified ({len(contents)} files)")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_mutually_exclusive_group(required=True)
    modes.add_argument("--apply", action="store_true", help="apply anchor-checked updates")
    modes.add_argument("--check", action="store_true", help="verify without writing")
    args = parser.parse_args()

    try:
        if args.apply:
            apply_changes()
        else:
            verify_changes()
    except (OSError, RemediationError) as exc:
        print(f"FAIL: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
