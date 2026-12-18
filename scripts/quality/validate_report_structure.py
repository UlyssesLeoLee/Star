#!/usr/bin/env python3
"""Check required sections and sign-off roles in changed project reports."""

from __future__ import annotations

import argparse
import os
import re
import subprocess
import sys
from pathlib import Path
from typing import Sequence


REQUIRED_HEADINGS: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("purpose", ("目的",)),
    ("change matrix", ("改动矩阵", "任务完成矩阵", "引用扫矩阵")),
    ("verification summary", ("验证摘要",)),
    ("known gaps", ("已知缺口",)),
    ("subagent failure and handoff", ("子代理", "失败", "接手")),
    ("gate rules", ("守门规则",)),
    ("sign-off", ("签字栏",)),
    ("revision history", ("修订历史",)),
)
SIGN_OFF_ROLES: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("architecture", re.compile(r"架构(?:师|负责人)?|architect", re.IGNORECASE)),
    ("SRE lead", re.compile(r"SRE\s*Lead|SRE", re.IGNORECASE)),
    ("platform", re.compile(r"平台|platform", re.IGNORECASE)),
    ("review host", re.compile(r"评审主持|评审|review\s+host", re.IGNORECASE)),
    ("project manager", re.compile(r"项目负责人|(?:^|\W)PM(?:\W|$)|project\s+manager", re.IGNORECASE)),
)
HEADING_RE = re.compile(r"^(#{1,6})\s+(.+?)\s*#*\s*$", re.MULTILINE)
REPORT_PREFIXES = ("PHASE-", "RGS-", "STAR-")


def is_project_report(path: str | Path) -> bool:
    candidate = Path(path)
    parts = tuple(part.casefold() for part in candidate.parts)
    in_reports = any(
        parts[index : index + 2] == ("docs", "reports")
        for index in range(max(0, len(parts) - 1))
    )
    return in_reports and candidate.stem.upper().startswith(REPORT_PREFIXES)


def validate_report_text(text: str) -> list[str]:
    headings = [
        {
            "level": len(match.group(1)),
            "text": match.group(2).strip(),
            "start": match.start(),
            "end": match.end(),
        }
        for match in HEADING_RE.finditer(text)
    ]
    lowered = [(heading, heading["text"].casefold()) for heading in headings]
    errors: list[str] = []
    positions: list[tuple[str, int]] = []

    for name, fragments in REQUIRED_HEADINGS:
        match_index = next(
            (
                index
                for index, (_, heading_text) in enumerate(lowered)
                if (
                    all(fragment.casefold() in heading_text for fragment in fragments)
                    if name == "subagent failure and handoff"
                    else any(fragment.casefold() in heading_text for fragment in fragments)
                )
            ),
            None,
        )
        if match_index is None:
            errors.append(f"missing required {name} heading")
        else:
            positions.append((name, match_index))

    if len(positions) > 1:
        indices = [index for _, index in positions]
        if indices != sorted(indices):
            errors.append("required report headings must appear in the prescribed order")

    signoff_index = next((index for name, index in positions if name == "sign-off"), None)
    if signoff_index is not None:
        signoff_heading = headings[signoff_index]
        next_section = next(
            (
                heading
                for heading in headings[signoff_index + 1 :]
                if heading["level"] <= signoff_heading["level"]
            ),
            None,
        )
        signoff_end = next_section["start"] if next_section else len(text)
        signoff_body = text[signoff_heading["end"] : signoff_end]
        for role_name, pattern in SIGN_OFF_ROLES:
            if not pattern.search(signoff_body):
                errors.append(f"sign-off section is missing the {role_name} role")

    return errors


def changed_paths(base: str, head: str, root: Path) -> tuple[list[Path], str | None]:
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
                "--",
                "docs/reports",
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
        return [], f"cannot list changed report paths: {detail}"
    paths = [root / line for line in result.stdout.splitlines() if is_project_report(line)]
    return paths, None


def validate_paths(paths: Sequence[Path], root: Path) -> list[str]:
    errors: list[str] = []
    for path in paths:
        if not is_project_report(path.relative_to(root)):
            continue
        try:
            report_text = path.read_text(encoding="utf-8-sig")
        except OSError as error:
            errors.append(f"{path.relative_to(root).as_posix()}: cannot read report: {error}")
            continue
        for error in validate_report_text(report_text):
            errors.append(f"{path.relative_to(root).as_posix()}: {error}")
    return errors


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path.cwd(), help="repository root")
    parser.add_argument("--paths", nargs="*", type=Path, help="explicit report paths to validate")
    parser.add_argument("--base", default=os.environ.get("BASE_SHA"), help="base commit for changed reports")
    parser.add_argument("--head", default=os.environ.get("HEAD_SHA"), help="head commit for changed reports")
    args = parser.parse_args(argv)
    root = args.root.resolve()

    if args.paths is not None:
        paths = [path if path.is_absolute() else root / path for path in args.paths]
    elif args.base and args.head and set(args.base) == {"0"}:
        print("No parent commit is available; changed-report validation skipped.")
        return 0
    elif args.base and args.head:
        paths, error = changed_paths(args.base, args.head, root)
        if error:
            print(error, file=sys.stderr)
            return 1
    else:
        print("No base/head range supplied; report validation skipped.")
        return 0

    errors = validate_paths(paths, root)
    if errors:
        print("Report structure validation failed:", file=sys.stderr)
        for error in errors:
            print(f"- {error}", file=sys.stderr)
        return 1
    print(f"Report structure validation passed for {len(paths)} changed report path(s).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
