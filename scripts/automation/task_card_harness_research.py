#!/usr/bin/env python3
# SPDX-License-Identifier: MIT OR Apache-2.0
# @cypher schema=1 source_sha256=577f20d15d7944e554ed3d0addc7f05baf84dc58ca238274bf13cb061cb94acc
# MERGE (self:File {path:"scripts/automation/task_card_harness_research.py"})
# MERGE (main:Symbol {id:"scripts/automation/task_card_harness_research.py::main",kind:"function"})
# MERGE (gitOutput:Symbol {id:"scripts/automation/task_card_harness_research.py::git_output",kind:"function"})
# MERGE (validateCheckout:Symbol {id:"scripts/automation/task_card_harness_research.py::validate_checkout",kind:"function"})
# MERGE (preflight:Symbol {id:"scripts/automation/task_card_harness_research.py::preflight",kind:"function"})
# MERGE (prepareDispatch:Symbol {id:"scripts/automation/task_card_harness_research.py::prepare_dispatch",kind:"function"})
# MERGE (checkReport:Symbol {id:"scripts/automation/task_card_harness_research.py::check_report",kind:"function"})
# MERGE (selfTest:Symbol {id:"scripts/automation/task_card_harness_research.py::self_test",kind:"function"})
# MERGE (dispatcherBrief:Symbol {id:"scripts/automation/dispatcher.py::SubagentDispatcher.brief",kind:"method"})
# MERGE (self)-[:DEFINES]->(main)
# MERGE (self)-[:DEFINES]->(gitOutput)
# MERGE (self)-[:DEFINES]->(validateCheckout)
# MERGE (self)-[:DEFINES]->(preflight)
# MERGE (self)-[:DEFINES]->(prepareDispatch)
# MERGE (self)-[:DEFINES]->(checkReport)
# MERGE (self)-[:DEFINES]->(selfTest)
# MERGE (main)-[:CALLS]->(preflight)
# MERGE (main)-[:CALLS]->(prepareDispatch)
# MERGE (main)-[:CALLS]->(checkReport)
# MERGE (main)-[:CALLS]->(selfTest)
# MERGE (preflight)-[:CALLS]->(gitOutput)
# MERGE (preflight)-[:CALLS]->(validateCheckout)
# MERGE (prepareDispatch)-[:CALLS]->(dispatcherBrief)
# @endcypher
"""Prepare the dispatch brief and validate Task Card harness research."""

from __future__ import annotations

import argparse
import importlib.util
import os
import re
import subprocess
import sys
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
EXPECTED_BRANCH = "codex/task-card-harness-research-20261204"
REPORT_RELATIVE = Path("docs/research/agent-harness-composition-20261204.md")
BRIEF_RELATIVE = Path("docs/briefs/task-card-agent-harness-research-20261204.md")
DISPATCHER_RELATIVE = Path("scripts/automation/dispatcher.py")


def git_output(root: Path, *args: str) -> str:
    """Return a bounded git value without forwarding stderr or environment data."""
    result = subprocess.run(
        ["git", "-C", str(root), *args],
        check=False,
        capture_output=True,
        text=True,
    )
    if result.returncode != 0:
        command = args[0] if args else "command"
        raise RuntimeError(f"git {command} exited with code {result.returncode}")
    return result.stdout.strip()


def validate_checkout(branch: str, git_root: Path, expected_root: Path) -> list[str]:
    """Require the registered research branch and its isolated worktree."""
    problems: list[str] = []
    if branch != EXPECTED_BRANCH:
        problems.append(f"wrong branch: {branch or '(detached)'}")
    try:
        actual = os.path.normcase(str(git_root.resolve()))
        expected = os.path.normcase(str(expected_root.resolve()))
    except OSError:
        actual = os.path.normcase(str(git_root.absolute()))
        expected = os.path.normcase(str(expected_root.absolute()))
    if actual != expected:
        problems.append("script root and git root differ")
    return problems


def preflight(root: Path = ROOT) -> list[str]:
    """Verify lane identity without modifying repository state."""
    try:
        branch = git_output(root, "branch", "--show-current")
        git_root = Path(git_output(root, "rev-parse", "--show-toplevel"))
    except (OSError, RuntimeError) as error:
        return [f"git preflight unavailable: {error}"]
    return validate_checkout(branch, git_root, root)


def check_report(report: str) -> list[str]:
    """Check citation presence and obvious unfinished placeholders."""
    problems: list[str] = []
    if len(set(re.findall(r"https://[^\s)\]>]+", report))) < 2:
        problems.append("research report needs at least two distinct HTTPS source URLs")
    if re.search(r"(?i)\bTODO\b|\bTBD\b|\[source needed\]", report):
        problems.append("research report contains an unfinished source placeholder")
    if "## Sources" not in report and "## 来源" not in report:
        problems.append("research report needs a Sources/来源 section")
    return problems


def report_inventory(root: Path = ROOT) -> list[str]:
    """Read and check the research report; this command never edits it."""
    report_path = root / REPORT_RELATIVE
    try:
        report = report_path.read_text(encoding="utf-8")
    except OSError:
        return [f"research report is not readable: {REPORT_RELATIVE.as_posix()}"]
    return check_report(report)


def prepare_dispatch(root: Path = ROOT) -> list[str]:
    """Use the repository dispatcher to stamp the durable brief before agent dispatch."""
    brief_path = root / BRIEF_RELATIVE
    dispatcher_path = root / DISPATCHER_RELATIVE
    try:
        brief = brief_path.read_text(encoding="utf-8")
    except OSError:
        return [f"research brief is not readable: {BRIEF_RELATIVE.as_posix()}"]
    if not dispatcher_path.is_file():
        return [f"dispatcher is not readable: {DISPATCHER_RELATIVE.as_posix()}"]

    content = brief.split("---", maxsplit=1)[-1].strip()
    spec = importlib.util.spec_from_file_location("star_subagent_dispatcher", dispatcher_path)
    if spec is None or spec.loader is None:
        return ["could not load scripts/automation/dispatcher.py"]
    module = importlib.util.module_from_spec(spec)
    try:
        sys.modules[spec.name] = module
        spec.loader.exec_module(module)
        dispatcher = module.SubagentDispatcher(
            phase="task-card-agent-harness-research",
            audit_log=Path(os.devnull),
            briefs_dir=brief_path.parent,
        )
        written = dispatcher.brief(
            task_id="task-card-agent-harness-research-20261204",
            content=content,
            agent="explorer",
        )
    except (OSError, RuntimeError, AttributeError, TypeError) as error:
        return [f"dispatcher brief preparation failed: {type(error).__name__}"]
    if written.resolve() != brief_path.resolve():
        return ["dispatcher wrote the brief to an unexpected path"]
    return []


def self_test() -> list[str]:
    """Exercise citation checks with in-memory fixtures only."""
    valid = "## Sources\n[One](https://example.org/one) [Two](https://example.net/two)\n"
    invalid = "## Sources\n[One](https://example.org/one) TODO\n"
    problems: list[str] = []
    if check_report(valid):
        problems.append("valid report fixture was rejected")
    if len(check_report(invalid)) < 2:
        problems.append("incomplete report fixture was accepted")
    return problems


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--preflight", action="store_true")
    parser.add_argument("--prepare-dispatch", action="store_true")
    parser.add_argument("--report-check", action="store_true")
    parser.add_argument("--self-test", action="store_true")
    args = parser.parse_args(argv)
    if not (args.preflight or args.prepare_dispatch or args.report_check or args.self_test):
        parser.error("select at least one supported operation")

    problems: list[str] = []
    if args.preflight:
        problems.extend(preflight())
    if args.prepare_dispatch:
        problems.extend(prepare_dispatch())
    if args.report_check:
        problems.extend(report_inventory())
    if args.self_test:
        problems.extend(self_test())
    if problems:
        print("\n".join(problems), file=sys.stderr)
        return 1
    print("requested read-only checks passed")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
