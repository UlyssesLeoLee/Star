#!/usr/bin/env python3
# @cypher schema=1 source_sha256=b58ccea81ffbe11b5e36ebe5daaae5e98fc326ba5acc42c5b0674c14c968543a
# MERGE (self:File {path:"scripts/automation/ui_ide_context_remediation.py"})
# MERGE (main:Symbol {id:"scripts/automation/ui_ide_context_remediation.py::main",kind:"function"})
# MERGE (runGit:Symbol {id:"scripts/automation/ui_ide_context_remediation.py::run_git",kind:"function"})
# MERGE (transformWorktree:Symbol {id:"scripts/automation/ui_ide_context_remediation.py::transform_worktree",kind:"function"})
# MERGE (transformRemote:Symbol {id:"scripts/automation/ui_ide_context_remediation.py::transform_remote_files",kind:"function"})
# MERGE (transformSource:Symbol {id:"scripts/automation/ui_ide_context_remediation.py::transform_source",kind:"function"})
# MERGE (readBaseline:Symbol {id:"scripts/automation/ui_ide_context_remediation.py::read_baseline",kind:"function"})
# MERGE (renderedOutputs:Symbol {id:"scripts/automation/ui_ide_context_remediation.py::rendered_outputs",kind:"function"})
# MERGE (applyFiles:Symbol {id:"scripts/automation/ui_ide_context_remediation.py::apply_to_files",kind:"function"})
# MERGE (verifyReplay:Symbol {id:"scripts/automation/ui_ide_context_remediation.py::verify_replay",kind:"function"})
# MERGE (worktreeFile:File {path:"frontend/src/app/worktree/page.tsx"})
# MERGE (remoteFile:File {path:"frontend/src/app/remote/files/[id]/page.tsx"})
# MERGE (self)-[:DEFINES]->(main)
# MERGE (self)-[:DEFINES]->(runGit)
# MERGE (self)-[:DEFINES]->(transformWorktree)
# MERGE (self)-[:DEFINES]->(transformRemote)
# MERGE (self)-[:DEFINES]->(transformSource)
# MERGE (self)-[:DEFINES]->(readBaseline)
# MERGE (self)-[:DEFINES]->(renderedOutputs)
# MERGE (self)-[:DEFINES]->(applyFiles)
# MERGE (self)-[:DEFINES]->(verifyReplay)
# MERGE (main)-[:CALLS]->(applyFiles)
# MERGE (main)-[:CALLS]->(verifyReplay)
# MERGE (main)-[:CALLS]->(runGit)
# MERGE (applyFiles)-[:CALLS]->(renderedOutputs)
# MERGE (verifyReplay)-[:CALLS]->(renderedOutputs)
# MERGE (renderedOutputs)-[:CALLS]->(readBaseline)
# MERGE (renderedOutputs)-[:CALLS]->(transformSource)
# MERGE (readBaseline)-[:CALLS]->(runGit)
# MERGE (transformSource)-[:CALLS]->(transformWorktree)
# MERGE (transformSource)-[:CALLS]->(transformRemote)
# MERGE (applyFiles)-[:WRITES]->(worktreeFile)
# MERGE (applyFiles)-[:WRITES]->(remoteFile)
# MERGE (verifyReplay)-[:READS]->(worktreeFile)
# MERGE (verifyReplay)-[:READS]->(remoteFile)
# @endcypher
"""Deterministically replay the UI file-context corrections from their lane base."""

from __future__ import annotations

import argparse
import difflib
import hashlib
import re
import subprocess
import sys
import tempfile
from pathlib import Path


DEFAULT_BASE = "4c9f3d1dee5e86b572b6eeeb6947074d2c629cb7"
WORKTREE_PAGE = "frontend/src/app/worktree/page.tsx"
REMOTE_FILES_PAGE = "frontend/src/app/remote/files/[id]/page.tsx"
OWNED_PATHS = (WORKTREE_PAGE, REMOTE_FILES_PAGE)

WORKTREE_IDE_START = '                            {/* 文件打开 / IDE 1.0 工作区 + Monaco 预览 */}'
WORKTREE_IDE_END = '                            {/* ULYS-98-W1.1 — Monaco editor preview.'


class RemediationError(RuntimeError):
    """Raised when a source anchor no longer matches the recorded baseline."""


def run_git(root: Path, *args: str) -> str:
    result = subprocess.run(
        ["git", "-C", str(root), *args],
        check=False,
        capture_output=True,
        text=True,
        encoding="utf-8",
    )
    if result.returncode != 0:
        detail = result.stderr.strip() or result.stdout.strip()
        raise RemediationError(f"git {' '.join(args)} failed: {detail}")
    return result.stdout


def normalized(text: str) -> str:
    return text.replace("\r\n", "\n").replace("\r", "\n")


def without_cypher_block(text: str) -> str:
    """Ignore only graph metadata while comparing source transformations."""
    marker = chr(64)
    block = re.compile(r"/\*\s*" + marker + r"cypher\b.*?" + marker + r"endcypher\s*\*/\n?", re.DOTALL)
    return normalized(block.sub("", text))


def replace_once(text: str, old: str, new: str, label: str) -> str:
    count = text.count(old)
    if count != 1:
        raise RemediationError(f"expected exactly one {label} anchor, found {count}")
    return text.replace(old, new, 1)


def remove_between_once(text: str, start: str, end: str, label: str) -> str:
    if text.count(start) != 1:
        raise RemediationError(f"expected exactly one {label} start anchor, found {text.count(start)}")
    start_at = text.index(start)
    end_at = text.find(end, start_at + len(start))
    if end_at < 0 or text.count(end) != 1:
        raise RemediationError(f"expected exactly one {label} end anchor after its start")
    return text[:start_at] + text[end_at:]


def transform_worktree(text: str) -> str:
    text = replace_once(
        text,
        'import { IdeFileWorkspace } from "@/components/ide/IdeFileWorkspace";\n',
        "",
        "Worktree IDE import",
    )
    text = replace_once(
        text,
        'import { useNemaStore } from "@/lib/nema/nemaStore";\n',
        "",
        "Worktree Nema store import",
    )
    text = remove_between_once(
        text,
        WORKTREE_IDE_START,
        WORKTREE_IDE_END,
        "Worktree IDE workspace block",
    )
    if "IdeFileWorkspace" in text or "useNemaStore" in text:
        raise RemediationError("Worktree source still references the global Nema IDE workspace")
    return text


def transform_remote_files(text: str) -> str:
    text = replace_once(
        text,
        'import { ArrowLeft, FolderOpen, FileCode2 } from "lucide-react";',
        'import { ArrowLeft } from "lucide-react";',
        "Remote Files icon import",
    )
    for import_line, label in (
        ('import { IdeFileWorkspace } from "@/components/ide/IdeFileWorkspace";\n', "IDE import"),
        ('import { useNemaStore } from "@/lib/nema/nemaStore";\n', "Nema store import"),
        ('import { AppShell } from "@/components/AppShell";\n', "AppShell import"),
    ):
        text = replace_once(text, import_line, "", f"Remote Files {label}")
    text = replace_once(
        text,
        '  const nemaTasks = useNemaStore((s) => s.nemaTasks);\n'
        '  const [viewMode, setViewMode] = React.useState<"ide" | "browser">("ide");\n',
        "",
        "Remote Files global Nema state",
    )
    text = replace_once(
        text,
        '      <AppShell fullBleed>\n'
        '      <div className="p-6 text-center text-ink-dim">',
        '      <div className="p-6 text-center text-ink-dim">',
        "Remote Files not-found AppShell wrapper",
    )
    text = replace_once(
        text,
        '        </Link>\n'
        '      </div>\n'
        '      </AppShell>\n'
        '    );',
        '        </Link>\n'
        '      </div>\n'
        '    );',
        "Remote Files not-found AppShell close",
    )
    text = replace_once(
        text,
        '    <AppShell fullBleed>\n'
        '    <div className="h-[calc(100vh-76px)] flex flex-col">',
        '    <div className="flex min-h-0 flex-1 flex-col">',
        "Remote Files AppShell and fixed-height wrapper",
    )
    text = remove_between_once(
        text,
        '        <div className="flex items-center gap-1 rounded-lg border border-line bg-bg-card p-0.5">',
        '      </div>\n      <div className="flex-1 min-h-0 overflow-hidden">',
        "Remote Files IDE/browser mode controls",
    )
    text = replace_once(
        text,
        '        {viewMode === "ide" ? (\n'
        '          <IdeFileWorkspace files={nemaTasks} />\n'
        '        ) : (\n'
        '          <FileBrowser runtimeId={id} hostname={runtime.hostname} />\n'
        '        )}',
        '        <FileBrowser runtimeId={id} hostname={runtime.hostname} />',
        "Remote Files mode-dependent rendering",
    )
    text = replace_once(
        text,
        '    </div>\n'
        '    </AppShell>\n'
        '  );',
        '    </div>\n'
        '  );',
        "Remote Files AppShell close",
    )
    for forbidden in ("IdeFileWorkspace", "useNemaStore", "nemaTasks", "viewMode", "AppShell"):
        if forbidden in text:
            raise RemediationError(f"Remote Files source still references {forbidden}")
    if text.count('<FileBrowser runtimeId={id} hostname={runtime.hostname} />') != 1:
        raise RemediationError("Remote Files must render one runtime-bound FileBrowser")
    return text


def transform_source(path: str, text: str) -> str:
    if path == WORKTREE_PAGE:
        return transform_worktree(text)
    if path == REMOTE_FILES_PAGE:
        return transform_remote_files(text)
    raise RemediationError(f"unsupported source path: {path}")


def read_baseline(root: Path, base: str, path: str) -> str:
    return run_git(root, "show", f"{base}:{path}")


def rendered_outputs(root: Path, base: str) -> dict[str, str]:
    outputs: dict[str, str] = {}
    for path in OWNED_PATHS:
        baseline = read_baseline(root, base, path)
        output = transform_source(path, baseline)
        if without_cypher_block(output) == without_cypher_block(baseline):
            raise RemediationError(f"{path}: transformation produced no source change")
        outputs[path] = output
    return outputs


def apply_to_files(root: Path, base: str) -> None:
    outputs = rendered_outputs(root, base)
    for path, output in outputs.items():
        current_path = root / path
        current = current_path.read_text(encoding="utf-8")
        baseline = read_baseline(root, base, path)
        if without_cypher_block(current) != without_cypher_block(baseline):
            raise RemediationError(f"{path}: current source body is not the requested base revision")
    for path, output in outputs.items():
        (root / path).write_text(output, encoding="utf-8")
        print(f"applied {path}")


def verify_replay(root: Path, base: str) -> None:
    outputs = rendered_outputs(root, base)
    with tempfile.TemporaryDirectory(prefix="star-ui-ide-context-") as temp_name:
        scratch = Path(temp_name)
        for path, output in outputs.items():
            scratch_path = scratch / path
            scratch_path.parent.mkdir(parents=True, exist_ok=True)
            scratch_path.write_text(output, encoding="utf-8")
            replayed = scratch_path.read_text(encoding="utf-8")
            current = (root / path).read_text(encoding="utf-8")
            expected_body = without_cypher_block(replayed)
            current_body = without_cypher_block(current)
            if expected_body != current_body:
                diff = "".join(
                    difflib.unified_diff(
                        expected_body.splitlines(keepends=True),
                        current_body.splitlines(keepends=True),
                        fromfile=f"scratch/{path}",
                        tofile=f"current/{path}",
                    )
                )
                raise RemediationError(f"{path}: scratch replay differs from current source\n{diff}")
            digest = hashlib.sha256(expected_body.encode("utf-8")).hexdigest()
            print(f"replay match {path} sha256={digest}")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--apply", action="store_true", help="apply the anchors to files exactly at --base")
    mode.add_argument("--verify-replay", action="store_true", help="replay --base in scratch and compare source bodies")
    parser.add_argument("--base", default=DEFAULT_BASE, help="immutable git baseline commit")
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parents[2])
    args = parser.parse_args()
    root = args.root.resolve()

    try:
        run_git(root, "rev-parse", "--verify", f"{args.base}^{{commit}}")
        if args.verify_replay:
            verify_replay(root, args.base)
        else:
            apply_to_files(root, args.base)
    except (OSError, RemediationError) as exc:
        print(f"ui_ide_context_remediation: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
