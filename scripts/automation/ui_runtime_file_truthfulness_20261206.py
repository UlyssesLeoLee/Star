#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# @cypher schema=1 source_sha256=cc9ff900e8f1960e7acb58d4483793383264031ea27ac12e8fd67399acf638be
# MERGE (self:File {path:"scripts/automation/ui_runtime_file_truthfulness_20261206.py"})
# MERGE (automation:Symbol {id:"scripts/automation/ui_runtime_file_truthfulness_20261206.py::main",kind:"script"})
# MERGE (fileBrowser:File {path:"frontend/src/components/remote/FileBrowser.tsx"})
# MERGE (test:File {path:"frontend/src/components/remote/FileBrowser.test.tsx"})
# MERGE (self)-[:DEFINES]->(automation)
# MERGE (automation)-[:WRITES]->(fileBrowser)
# MERGE (automation)-[:WRITES]->(test)
# @endcypher
"""Apply and verify truthful unavailable states in remote file actions."""

from __future__ import annotations

import argparse
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]

PATCHES = (
    (
        Path("frontend/src/components/remote/FileBrowser.tsx"),
        "content: `Binary file: ${entry.name}\\n\\n不支持预览,请使用 download 按钮下载到本地。`,",
        "content: `文件类型暂不支持预览：${entry.name}\\n\\n远程下载功能尚未接入。`,",
    ),
    (
        Path("frontend/src/components/remote/FileBrowser.tsx"),
        '          data-testid="files-download"\n'
        '          className="flex-1 flex items-center justify-center gap-1.5 py-1.5 border-2 border-[var(--cel-ink)] text-[11px] font-mono text-ink-dim hover:text-ink cel-btn-3d shadow-[2px_2px_0px_0px_var(--cel-ink)]"',
        '          data-testid="files-download"\n'
        '          disabled\n'
        '          title="远程下载尚未接入"\n'
        '          className="flex-1 flex items-center justify-center gap-1.5 py-1.5 border-2 border-[var(--cel-ink)] text-[11px] font-mono text-ink-mute cursor-not-allowed opacity-60"',
    ),
    (
        Path("frontend/src/components/remote/FileBrowser.test.tsx"),
        '    expect(screen.getByTestId("files-runtime-mode")).not.toHaveTextContent("实时");\n'
        '    expect(socketUrls).toHaveLength(1);',
        '    expect(screen.getByTestId("files-runtime-mode")).not.toHaveTextContent("实时");\n'
        '    expect(screen.getByTestId("files-download")).toBeDisabled();\n'
        '    expect(socketUrls).toHaveLength(1);',
    ),
)


def apply_patch(path: Path, old: str, new: str) -> bool:
    file_path = ROOT / path
    content = file_path.read_text(encoding="utf-8")
    if new in content and old not in content:
        return False
    if content.count(old) != 1:
        raise RuntimeError(f"expected one source anchor in {path}; found {content.count(old)}")
    file_path.write_text(content.replace(old, new), encoding="utf-8")
    return True


def verify() -> None:
    for path, _old, new in PATCHES:
        content = (ROOT / path).read_text(encoding="utf-8")
        if new not in content:
            raise RuntimeError(f"expected contract missing in {path}")
    print("PASS: remote download and unsupported preview are explicitly unavailable")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true", help="apply the deterministic source update")
    parser.add_argument("--check", action="store_true", help="verify the source contract without writing")
    args = parser.parse_args()

    if args.apply:
        changed = [str(path) for path, old, new in PATCHES if apply_patch(path, old, new)]
        if changed:
            print("Updated: " + ", ".join(changed))
        else:
            print("Already current; no files changed")
    verify()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())