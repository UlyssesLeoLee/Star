# SPDX-License-Identifier: MIT OR Apache-2.0
# @cypher schema=1 source_sha256=1dc77c2596e0dd35a6cb64b131b92810001f22c5cbd567e3f9bd9a0689457b07
# MERGE (self:File {path:"scripts/automation/google_tenant_auth_implementation.py"})
# MERGE (main:Symbol {id:"scripts/automation/google_tenant_auth_implementation.py::main",kind:"function"})
# MERGE (self)-[:DEFINES]->(main)
# @endcypher
"""Bounded preflight and migration inventory for Google tenant authentication."""

from __future__ import annotations

import argparse
import subprocess
import sys
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
EXPECTED_BRANCH = "codex/google-tenant-auth-implementation-20261204"
MIGRATION = ROOT / "db" / "migrations" / "2026-12-04-google-tenant-auth.sql"
WBS = ROOT / "docs" / "architecture" / "2026-11-15-lane-workspace" / "WBS-LANE-WORKSPACE-001.md"


def git(*args: str) -> str:
    result = subprocess.run(
        ["git", "-C", str(ROOT), *args],
        check=True,
        capture_output=True,
        text=True,
    )
    return result.stdout.strip()


def preflight() -> list[str]:
    problems: list[str] = []
    branch = git("branch", "--show-current")
    if branch != EXPECTED_BRANCH:
        problems.append(f"wrong branch: {branch}")
    git_root = Path(git("rev-parse", "--show-toplevel")).resolve()
    if git_root != ROOT.resolve():
        problems.append("script root and git root differ")
    return problems


def migration_inventory() -> list[str]:
    if not MIGRATION.is_file():
        return ["Google tenant migration is not present yet"]
    sql = MIGRATION.read_text(encoding="utf-8").lower()
    expected = (
        "identity_people",
        "identity_user_versions",
        "external_identities",
        "tenant_catalog",
        "tenant_versions",
        "tenant_memberships",
        "tenant_invitations",
        "enable row level security",
        "force row level security",
        "auth_audit",
    )
    problems = [f"migration missing required marker: {item}" for item in expected if item not in sql]
    statement_lines = [
        line.strip()
        for line in sql.splitlines()
        if line.strip() and not line.lstrip().startswith("--")
    ]
    for line_number, statement in enumerate(statement_lines, start=1):
        if not statement.endswith(";"):
            problems.append(f"migration statement line {line_number} is not terminated")
        if statement.startswith(("begin;", "commit;")):
            problems.append("migration must let the repository runner own its transaction")
    return problems


def wbs_status() -> str:
    if not WBS.is_file():
        return "Phase 11 WBS is not present on this implementation base; sync it after rebase"
    text = WBS.read_text(encoding="utf-8")
    if "AC-GTA-13" not in text:
        return "Phase 11 WBS trace is not present on this implementation base; sync it after rebase"
    return "Phase 11 is tracked; acceptance remains owner-evidence gated"


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--preflight", action="store_true")
    parser.add_argument("--migration-inventory", action="store_true")
    parser.add_argument("--wbs-status", action="store_true")
    args = parser.parse_args()

    problems: list[str] = []
    if args.preflight:
        problems.extend(preflight())
    if args.migration_inventory:
        problems.extend(migration_inventory())
    if args.wbs_status:
        print(wbs_status())
    if not any((args.preflight, args.migration_inventory, args.wbs_status)):
        parser.error("select at least one read-only check")
    if problems:
        print("\n".join(problems), file=sys.stderr)
        return 1
    print("requested preflight passed")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
