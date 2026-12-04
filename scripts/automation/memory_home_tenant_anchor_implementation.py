#!/usr/bin/env python3
# SPDX-License-Identifier: MIT OR Apache-2.0
# @cypher schema=1 source_sha256=301f0981df7fe26ac2a76d1f956be64d6a6481b934a60479a1fd266fe9f7b1f3
# MERGE (self:File {path:"scripts/automation/memory_home_tenant_anchor_implementation.py"})
# MERGE (main:Symbol {id:"scripts/automation/memory_home_tenant_anchor_implementation.py::main",kind:"function"})
# MERGE (preflight:Symbol {id:"scripts/automation/memory_home_tenant_anchor_implementation.py::preflight",kind:"function"})
# MERGE (gitOutput:Symbol {id:"scripts/automation/memory_home_tenant_anchor_implementation.py::git_output",kind:"function"})
# MERGE (validateCheckout:Symbol {id:"scripts/automation/memory_home_tenant_anchor_implementation.py::validate_checkout",kind:"function"})
# MERGE (migrationInventory:Symbol {id:"scripts/automation/memory_home_tenant_anchor_implementation.py::migration_inventory",kind:"function"})
# MERGE (inspectMigration:Symbol {id:"scripts/automation/memory_home_tenant_anchor_implementation.py::inspect_migration",kind:"function"})
# MERGE (self)-[:DEFINES]->(main)
# MERGE (self)-[:DEFINES]->(preflight)
# MERGE (self)-[:DEFINES]->(gitOutput)
# MERGE (self)-[:DEFINES]->(validateCheckout)
# MERGE (self)-[:DEFINES]->(migrationInventory)
# MERGE (self)-[:DEFINES]->(inspectMigration)
# MERGE (main)-[:CALLS]->(preflight)
# MERGE (main)-[:CALLS]->(migrationInventory)
# MERGE (preflight)-[:CALLS]->(gitOutput)
# MERGE (preflight)-[:CALLS]->(validateCheckout)
# MERGE (migrationInventory)-[:CALLS]->(inspectMigration)
# @endcypher
"""Read-only checks for the Identity Owner home-tenant anchor migration."""

from __future__ import annotations

import argparse
import os
import re
import subprocess
import sys
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
EXPECTED_BRANCH = "codex/google-home-tenant-automation-20261204"
MIGRATION_RELATIVE = Path("db/migrations/2026-12-05-google-home-tenant-anchor.sql")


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
    """Require this automation run to target its registered branch and worktree."""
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
    """Check the registered lane identity without modifying repository state."""
    try:
        branch = git_output(root, "branch", "--show-current")
        git_root = Path(git_output(root, "rev-parse", "--show-toplevel"))
    except (OSError, RuntimeError) as error:
        return [f"git preflight unavailable: {error}"]
    return validate_checkout(branch, git_root, root)


def inspect_migration(sql: str) -> list[str]:
    """Check anchor DDL markers and reject explicit migration transactions."""
    normalized = " ".join(sql.casefold().split())
    expected = {
        "identity owner table": "alter table star_identity.identity_people",
        "positive generation column": (
            "home_tenant_generation bigint not null default 1 "
            "check (home_tenant_generation > 0)"
        ),
        "immutable trigger function": (
            "create or replace function "
            "star_identity.reject_home_tenant_anchor_mutation()"
        ),
        "home tenant immutability predicate": (
            "new.home_tenant_id is distinct from old.home_tenant_id"
        ),
        "generation immutability predicate": (
            "new.home_tenant_generation is distinct from old.home_tenant_generation"
        ),
        "constraint error": "using errcode='23514'",
        "immutable update trigger": (
            "create trigger identity_people_home_tenant_anchor_immutable "
            "before update of home_tenant_id, home_tenant_generation "
            "on star_identity.identity_people"
        ),
        "trigger function binding": (
            "execute function star_identity.reject_home_tenant_anchor_mutation()"
        ),
    }
    problems = [
        f"migration missing required marker: {name}"
        for name, marker in expected.items()
        if marker not in normalized
    ]

    if sql.count("$$") % 2:
        problems.append("migration has unmatched dollar quoting")

    # Exclude dollar-quoted function bodies so PL/pgSQL BEGIN is not mistaken
    # for a migration-runner transaction boundary.
    outside_function_bodies = re.sub(r"\$\$.*?\$\$", " ", sql, flags=re.DOTALL)
    outside_function_bodies = re.sub(r"(?m)--.*$", " ", outside_function_bodies)
    outside_function_bodies = re.sub(r"'(?:''|[^'])*'", "''", outside_function_bodies)
    if re.search(
        r"(?im)(?:^|[;\n])\s*(?:begin|commit|rollback)\b[^;]*;|"
        r"(?:^|[;\n])\s*start\s+transaction\b[^;]*;",
        outside_function_bodies,
    ):
        problems.append("migration must let the repository runner own its transaction")
    return problems


def migration_inventory(root: Path = ROOT) -> list[str]:
    """Inspect the exact home-tenant migration; this never applies it."""
    migration = root / MIGRATION_RELATIVE
    try:
        sql = migration.read_text(encoding="utf-8")
    except OSError:
        return [f"home-tenant anchor migration is not readable: {MIGRATION_RELATIVE.as_posix()}"]
    return inspect_migration(sql)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--preflight", action="store_true")
    parser.add_argument("--migration-inventory", action="store_true")
    args = parser.parse_args(argv)

    if not (args.preflight or args.migration_inventory):
        parser.error("select at least one read-only check")

    problems: list[str] = []
    if args.preflight:
        problems.extend(preflight())
    if args.migration_inventory:
        problems.extend(migration_inventory())
    if problems:
        print("\n".join(problems), file=sys.stderr)
        return 1

    print(
        "requested checks passed; this tool is read-only and does not apply the "
        "migration or prove live PostgreSQL behavior"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
