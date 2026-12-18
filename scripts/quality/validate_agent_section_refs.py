#!/usr/bin/env python3
"""Reject changed Markdown references to absent numbered AGENTS sections."""

from __future__ import annotations

import argparse
import os
import re
import subprocess
import sys
from pathlib import Path
from typing import Sequence


SECTION_RE = re.compile(r"^#{1,6}\s+(?:§\s*)?(\d+)(?:\.\d+)*\b", re.MULTILINE)
REFERENCE_RE = re.compile(r"\bAGENTS\.md\s*§\s*(\d+)(?:\.\d+)*")


def active_sections(root: Path) -> set[int]:
    try:
        text = (root / "AGENTS.md").read_text(encoding="utf-8-sig")
    except OSError:
        return set()
    return {int(match) for match in SECTION_RE.findall(text)}


def stale_references(text: str, sections: set[int]) -> list[int]:
    return [
        int(match)
        for match in REFERENCE_RE.findall(text)
        if int(match) not in sections
    ]


def changed_markdown_paths(base: str, head: str, root: Path) -> tuple[list[Path], str | None]:
    try:
        result = subprocess.run(
            [
                "git",
                "diff",
                "--name-only",
                "--no-renames",
                "--diff-filter=ACMRT",
                base,
                head,
            ],
            cwd=root,
            capture_output=True,
            text=True,
            encoding="utf-8",
            check=False,
        )
    except OSError as error:
        return [], f"cannot run git diff: {error}"
    if result.returncode != 0:
        detail = result.stderr.strip() or f"exit {result.returncode}"
        return [], f"cannot list changed Markdown paths: {detail}"
    return [root / path for path in result.stdout.splitlines() if path.casefold().endswith(".md")], None


def validate_paths(paths: Sequence[Path], root: Path, sections: set[int]) -> list[str]:
    errors = []
    for path in paths:
        try:
            text = path.read_text(encoding="utf-8-sig")
        except OSError as error:
            errors.append(f"{path.relative_to(root).as_posix()}: cannot read: {error}")
            continue
        missing = sorted(set(stale_references(text, sections)))
        for section in missing:
            errors.append(
                f"{path.relative_to(root).as_posix()}: references absent AGENTS.md section §{section}"
            )
    return errors


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path.cwd(), help="repository root")
    parser.add_argument("--paths", nargs="*", type=Path, help="explicit Markdown paths to validate")
    parser.add_argument("--base", default=os.environ.get("BASE_SHA"), help="base commit")
    parser.add_argument("--head", default=os.environ.get("HEAD_SHA"), help="head commit")
    args = parser.parse_args(argv)
    root = args.root.resolve()
    sections = active_sections(root)

    if args.paths is not None:
        paths = [path if path.is_absolute() else root / path for path in args.paths]
    elif args.base and args.head and set(args.base) != {"0"}:
        paths, error = changed_markdown_paths(args.base, args.head, root)
        if error:
            print(error, file=sys.stderr)
            return 1
    else:
        print("No usable commit range supplied; changed-reference validation skipped.")
        return 0

    errors = validate_paths(paths, root, sections)
    if errors:
        print("AGENTS section reference validation failed:", file=sys.stderr)
        for error in errors:
            print(f"- {error}", file=sys.stderr)
        return 1
    print(f"AGENTS section reference validation passed for {len(paths)} changed Markdown path(s).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
