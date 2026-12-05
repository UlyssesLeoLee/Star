#!/usr/bin/env python3
# SPDX-License-Identifier: MIT OR Apache-2.0
# @cypher schema=1 source_sha256=e58091ef1224ca44d4f04e7cecc05a4a08253730ac92c6c9cfd8f024f2466773
# MERGE (self:File {path:"scripts/automation/task_card_harness_composition.py"})
# MERGE (main:Symbol {id:"scripts/automation/task_card_harness_composition.py::main",kind:"function"})
# MERGE (preflight:Symbol {id:"scripts/automation/task_card_harness_composition.py::preflight",kind:"function"})
# MERGE (prepare:Symbol {id:"scripts/automation/task_card_harness_composition.py::prepare_dispatch",kind:"function"})
# MERGE (check:Symbol {id:"scripts/automation/task_card_harness_composition.py::contract_check",kind:"function"})
# MERGE (selfTest:Symbol {id:"scripts/automation/task_card_harness_composition.py::self_test",kind:"function"})
# MERGE (dispatcher:Symbol {id:"scripts/automation/dispatcher.py::SubagentDispatcher.brief",kind:"method"})
# MERGE (srs:File {path:"docs/requirements/SRS-AGENT-HARNESS-COMPOSITION-001.md"})
# MERGE (basic:File {path:"docs/basic-design/BD-AGENT-HARNESS-COMPOSITION-001.md"})
# MERGE (detail:File {path:"docs/detailed-design/DD-AGENT-HARNESS-COMPOSITION-001.md"})
# MERGE (testDesign:File {path:"docs/test-design/TD-AGENT-HARNESS-COMPOSITION-001.md"})
# MERGE (wbs:File {path:"docs/WBS.md"})
# MERGE (self)-[:DEFINES]->(main)
# MERGE (self)-[:DEFINES]->(preflight)
# MERGE (self)-[:DEFINES]->(prepare)
# MERGE (self)-[:DEFINES]->(check)
# MERGE (self)-[:DEFINES]->(selfTest)
# MERGE (main)-[:CALLS]->(preflight)
# MERGE (main)-[:CALLS]->(prepare)
# MERGE (main)-[:CALLS]->(check)
# MERGE (main)-[:CALLS]->(selfTest)
# MERGE (prepare)-[:CALLS]->(dispatcher)
# MERGE (check)-[:READS]->(srs)
# MERGE (check)-[:READS]->(basic)
# MERGE (check)-[:READS]->(detail)
# MERGE (check)-[:READS]->(testDesign)
# MERGE (check)-[:READS]->(wbs)
# @endcypher
"""Prepare the durable Task Card harness brief and validate its document trace."""

from __future__ import annotations

import argparse
import importlib.util
import os
import re
import subprocess
import sys
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
EXPECTED_BRANCH = "codex/task-card-harness-composition-20261204"
BRIEF = Path("docs/briefs/task-card-harness-composition-20261204.md")
DISPATCHER = Path("scripts/automation/dispatcher.py")
REPORT = Path("docs/research/agent-harness-composition-20261204.md")
DOCUMENTS = {
    Path("docs/requirements/SRS-AGENT-HARNESS-COMPOSITION-001.md"): (
        "FR-AHC-001", "FR-AHC-010", "AC-AHC-01", "AC-AHC-08", "NOT_RUN",
    ),
    Path("docs/basic-design/BD-AGENT-HARNESS-COMPOSITION-001.md"): (
        "Agent CLI", "Agent GUI", "shared memory", "authorization", "OPEN",
    ),
    Path("docs/detailed-design/DD-AGENT-HARNESS-COMPOSITION-001.md"): (
        "provider profile", "Memory Owner", "revocation", "bounded", "fail closed",
    ),
    Path("docs/test-design/TD-AGENT-HARNESS-COMPOSITION-001.md"): (
        "AC-AHC-01", "AC-AHC-08", "OPEN", "NOT_RUN",
    ),
    Path("docs/WBS.md"): (
        "Agent GUI", "shared memory", "OPEN", "NOT_RUN",
    ),
}


def git_output(root: Path, *args: str) -> str:
    result = subprocess.run(
        ["git", "-C", str(root), *args],
        check=False,
        capture_output=True,
        text=True,
    )
    if result.returncode:
        raise RuntimeError(f"git {args[0] if args else 'command'} exited with {result.returncode}")
    return result.stdout.strip()


def preflight(root: Path = ROOT) -> list[str]:
    problems: list[str] = []
    try:
        branch = git_output(root, "branch", "--show-current")
        actual_root = Path(git_output(root, "rev-parse", "--show-toplevel")).resolve()
    except (OSError, RuntimeError) as error:
        return [f"git preflight unavailable: {type(error).__name__}"]
    if branch != EXPECTED_BRANCH:
        problems.append(f"wrong lane branch: {branch or '(detached)'}")
    if os.path.normcase(str(actual_root)) != os.path.normcase(str(root.resolve())):
        problems.append("script root and git root differ")
    return problems


def marker_problems(content: str, markers: tuple[str, ...]) -> list[str]:
    return [marker for marker in markers if marker.casefold() not in content.casefold()]


def contract_check(root: Path = ROOT) -> list[str]:
    problems: list[str] = []
    for relative, markers in DOCUMENTS.items():
        try:
            content = (root / relative).read_text(encoding="utf-8")
        except OSError:
            problems.append(f"missing or unreadable document: {relative.as_posix()}")
            continue
        absent = marker_problems(content, markers)
        if absent:
            problems.append(f"{relative.as_posix()} missing markers: {', '.join(absent)}")
    try:
        report = (root / REPORT).read_text(encoding="utf-8")
    except OSError:
        problems.append(f"missing research report: {REPORT.as_posix()}")
    else:
        if len(set(re.findall(r"https://[^\s)\]>]+", report))) < 2:
            problems.append("research report needs two distinct source URLs")
    return problems


def prepare_dispatch(root: Path = ROOT) -> list[str]:
    brief_path = root / BRIEF
    dispatcher_path = root / DISPATCHER
    try:
        content = brief_path.read_text(encoding="utf-8").split("---", maxsplit=1)[-1].strip()
        spec = importlib.util.spec_from_file_location("star_subagent_dispatcher", dispatcher_path)
    except OSError:
        return ["brief or scripts/automation/dispatcher.py is not readable"]
    if spec is None or spec.loader is None:
        return ["could not load scripts/automation/dispatcher.py"]
    module = importlib.util.module_from_spec(spec)
    try:
        sys.modules[spec.name] = module
        spec.loader.exec_module(module)
        dispatcher = module.SubagentDispatcher(
            phase="task-card-harness-composition",
            audit_log=Path(os.devnull),
            briefs_dir=brief_path.parent,
        )
        written = dispatcher.brief(
            task_id="task-card-harness-composition-20261204",
            content=content,
            agent="worker",
        )
    except (OSError, RuntimeError, AttributeError, TypeError) as error:
        return [f"dispatcher brief preparation failed: {type(error).__name__}"]
    if written.resolve() != brief_path.resolve():
        return ["dispatcher wrote the brief to an unexpected path"]
    return []


def self_test() -> list[str]:
    problems: list[str] = []
    if marker_problems("FR-AHC-001 AC-AHC-01 NOT_RUN", ("FR-AHC-001", "AC-AHC-01", "NOT_RUN")):
        problems.append("valid marker fixture was rejected")
    if len(marker_problems("FR-AHC-001", ("FR-AHC-001", "AC-AHC-01", "NOT_RUN"))) != 2:
        problems.append("incomplete marker fixture was accepted")
    return problems


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--preflight", action="store_true")
    parser.add_argument("--prepare-dispatch", action="store_true")
    parser.add_argument("--contract-check", action="store_true")
    parser.add_argument("--self-test", action="store_true")
    args = parser.parse_args(argv)
    if not (args.preflight or args.prepare_dispatch or args.contract_check or args.self_test):
        parser.error("select at least one supported operation")

    problems: list[str] = []
    if args.preflight:
        problems.extend(preflight())
    if args.prepare_dispatch:
        problems.extend(prepare_dispatch())
    if args.contract_check:
        problems.extend(contract_check())
    if args.self_test:
        problems.extend(self_test())
    if problems:
        print("\n".join(problems), file=sys.stderr)
        return 1
    print("requested checks passed")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
