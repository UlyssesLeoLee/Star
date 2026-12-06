#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# @cypher schema=1 source_sha256=f90ae81838aac00e878d32f50138557deab1e8a354f0b1b53ddc6271a91db35a
# MERGE (self:File {path:"scripts/automation/ui_app_matrix_group_controls.py"})
# MERGE (main:Symbol {id:"scripts/automation/ui_app_matrix_group_controls.py::main",kind:"function"})
# MERGE (runner:ExternalService {name:"subprocess.run"})
# MERGE (target:File {path:"frontend/src/components/nav/__tests__/AppMatrixDrawer.test.tsx"})
# MERGE (self)-[:DEFINES]->(main)
# MERGE (main)-[:CALLS]->(runner)
# MERGE (main)-[:TESTS]->(target)
# @endcypher
"""Run the focused App Matrix group-control test suite."""

from __future__ import annotations

import os
import subprocess
import sys
from pathlib import Path


TEST_RELATIVE = Path("src/components/nav/__tests__/AppMatrixDrawer.test.tsx")


def main() -> int:
    repo_root = Path(__file__).resolve().parents[2]
    frontend_root = repo_root / "frontend"
    test_path = frontend_root / TEST_RELATIVE
    if not test_path.is_file():
        print(f"Focused test file is missing: {test_path}", file=sys.stderr)
        return 2

    npm = "npm.cmd" if os.name == "nt" else "npm"
    result = subprocess.run(
        [npm, "test", "--", TEST_RELATIVE.as_posix()],
        cwd=frontend_root,
        check=False,
    )
    return result.returncode


if __name__ == "__main__":
    raise SystemExit(main())

