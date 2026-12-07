#!/usr/bin/env python3
# @cypher schema=1 source_sha256=e87b5f4b98d858b287774eacc2ed6dd3ef072ce773d4d2ef93941d72ff2e4e1d
# MERGE (self:File {path:"scripts/automation/project_nav_parent_selection_20261207.py"})
# MERGE (main:Symbol {id:"scripts/automation/project_nav_parent_selection_20261207.py::main",kind:"function"})
# MERGE (findGuard:Symbol {id:"scripts/automation/project_nav_parent_selection_20261207.py::find_guard",kind:"function"})
# MERGE (runStep:Symbol {id:"scripts/automation/project_nav_parent_selection_20261207.py::run_step",kind:"function"})
# MERGE (tests:ExternalService {name:"Vitest"})
# MERGE (typecheck:ExternalService {name:"TypeScript typecheck"})
# MERGE (guardian:ExternalService {name:"CypherGraph Guardian"})
# MERGE (git:ExternalService {name:"git diff --check"})
# MERGE (subprocess:ExternalService {name:"subprocess"})
# MERGE (pathlib:ExternalService {name:"pathlib"})
# MERGE (sys:ExternalService {name:"sys"})
# MERGE (shutil:ExternalService {name:"shutil"})
# MERGE (node:ExternalService {name:"Node.js"})
# MERGE (self)-[:DEFINES]->(main)
# MERGE (self)-[:DEFINES]->(findGuard)
# MERGE (self)-[:DEFINES]->(runStep)
# MERGE (self)-[:IMPORTS]->(subprocess)
# MERGE (self)-[:IMPORTS]->(pathlib)
# MERGE (self)-[:IMPORTS]->(sys)
# MERGE (self)-[:IMPORTS]->(shutil)
# MERGE (main)-[:CALLS]->(findGuard)
# MERGE (main)-[:CALLS]->(runStep)
# MERGE (runStep)-[:CALLS]->(subprocess)
# MERGE (main)-[:CALLS]->(tests)
# MERGE (main)-[:CALLS]->(typecheck)
# MERGE (main)-[:CALLS]->(node)
# MERGE (main)-[:CALLS]->(guardian)
# MERGE (main)-[:CALLS]->(git)
# @endcypher

"""Run focused validation for the Project -> Lane descendant selection fix."""

from __future__ import annotations

import shutil
import subprocess
import sys
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
FRONTEND = ROOT / "frontend"


def find_guard() -> Path:
    candidates = (
        ROOT / ".agents/skills/cypher-graph-guardian/scripts/cgg_guard.py",
        Path.home()
        / ".codex/skills/CypherGraph-Guardian/skill/cypher-graph-guardian/scripts/cgg_guard.py",
    )
    for candidate in candidates:
        if candidate.is_file():
            return candidate
    raise FileNotFoundError("CypherGraph Guardian script is unavailable.")


def run_step(label: str, command: list[str], cwd: Path) -> None:
    print(f"\n== {label} ==", flush=True)
    subprocess.run(command, cwd=cwd, check=True)


def main() -> int:
    if not (ROOT / "Cargo.toml").is_file():
        raise RuntimeError("Run this script from its repository checkout.")
    if not (FRONTEND / "package.json").is_file():
        raise RuntimeError("Frontend package manifest is missing.")

    guard = find_guard()
    node = shutil.which("node")
    if not node:
        raise FileNotFoundError("Node.js executable is unavailable.")
    vitest = FRONTEND / "node_modules/vitest/vitest.mjs"
    typecheck = FRONTEND / "node_modules/typescript/bin/tsc"
    if not vitest.is_file() or not typecheck.is_file():
        raise FileNotFoundError("Frontend dependencies are missing; run npm ci first.")

    run_step(
        "ProjectRunTree focused Vitest",
        [node, str(vitest), "run", "src/components/run/ProjectRunTree.test.tsx"],
        FRONTEND,
    )
    run_step("Frontend typecheck", [node, str(typecheck), "--noEmit"], FRONTEND)
    run_step(
        "CypherGraph Guardian",
        [
            sys.executable,
            str(guard),
            "--stamp",
            "frontend/src/components/run/ProjectRunTree.tsx",
            "frontend/src/components/run/ProjectRunTree.test.tsx",
            "scripts/automation/project_nav_parent_selection_20261207.py",
        ],
        ROOT,
    )
    run_step("git diff check", ["git", "diff", "--check"], ROOT)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
