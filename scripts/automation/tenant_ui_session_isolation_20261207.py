# @cypher schema=1 source_sha256=8c67d46b56b4fd4bd8e76787b8f30d1278a3565baa3e33a67dc04ce44ecea5c1
# MERGE (self:File {path:"scripts/automation/tenant_ui_session_isolation_20261207.py"})
# MERGE (main:Symbol {id:"scripts/automation/tenant_ui_session_isolation_20261207.py::main",kind:"function"})
# MERGE (find_guard:Symbol {id:"scripts/automation/tenant_ui_session_isolation_20261207.py::find_guard",kind:"function"})
# MERGE (run_check:Symbol {id:"scripts/automation/tenant_ui_session_isolation_20261207.py::run_check",kind:"function"})
# MERGE (subprocess:ExternalService {name:"subprocess"})
# MERGE (self)-[:DEFINES]->(main)
# MERGE (self)-[:DEFINES]->(find_guard)
# MERGE (self)-[:DEFINES]->(run_check)
# MERGE (self)-[:IMPORTS]->(subprocess)
# MERGE (main)-[:CALLS]->(find_guard)
# MERGE (main)-[:CALLS]->(run_check)
# MERGE (run_check)-[:CALLS]->(subprocess)
# @endcypher
"""Run the focused verification suite for tenant UI session isolation."""

from __future__ import annotations

import shutil
import subprocess
import sys
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
FRONTEND = ROOT / "frontend"
TEST_FILE = "src/components/auth/GoogleTenantManagement.test.tsx"


def find_guard() -> Path | None:
    candidates = (
        ROOT / ".agents/skills/cypher-graph-guardian/scripts/cgg_guard.py",
        Path.home() / ".codex/skills/CypherGraph-Guardian/skill/cypher-graph-guardian/scripts/cgg_guard.py",
    )
    return next((candidate for candidate in candidates if candidate.is_file()), None)


def run_check(name: str, command: list[str], cwd: Path) -> bool:
    print(f"== {name} ==", flush=True)
    result = subprocess.run(command, cwd=cwd, check=False)
    return result.returncode == 0


def main() -> int:
    node = shutil.which("node")
    vitest = FRONTEND / "node_modules/vitest/vitest.mjs"
    tsc = FRONTEND / "node_modules/typescript/bin/tsc"
    guard = find_guard()
    if not node or not vitest.is_file() or not tsc.is_file() or guard is None:
        print("Missing node, frontend dependencies, or CypherGraph Guardian.", file=sys.stderr)
        return 2

    checks = (
        ("focused Vitest", [node, str(vitest), "run", TEST_FILE], FRONTEND),
        ("frontend typecheck", [node, str(tsc), "--noEmit"], FRONTEND),
        ("CypherGraph Guardian", [sys.executable, str(guard), "--changed", "--stamp"], ROOT),
        ("git diff check", ["git", "diff", "--check"], ROOT),
    )
    for name, command, cwd in checks:
        if not run_check(name, command, cwd):
            return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
