#!/usr/bin/env python3
# SPDX-License-Identifier: MIT OR Apache-2.0
# @cypher schema=1 source_sha256=cf94266232a2bcf3570f7596b3eae5cced179f12f95525476609ffdc5dc28371
# MERGE (self:File {path:"scripts/automation/__tests__/test_memory_home_tenant_anchor_implementation.py"})
# MERGE (scriptFile:File {path:"scripts/automation/memory_home_tenant_anchor_implementation.py"})
# MERGE (checkoutTest:Symbol {id:"scripts/automation/__tests__/test_memory_home_tenant_anchor_implementation.py::test_checkout_accepts_exact_lane_and_root",kind:"test"})
# MERGE (checkoutMismatchTest:Symbol {id:"scripts/automation/__tests__/test_memory_home_tenant_anchor_implementation.py::test_checkout_rejects_branch_or_root_mismatch",kind:"test"})
# MERGE (migrationTest:Symbol {id:"scripts/automation/__tests__/test_memory_home_tenant_anchor_implementation.py::test_inventory_accepts_complete_migration",kind:"test"})
# MERGE (missingMarkerTest:Symbol {id:"scripts/automation/__tests__/test_memory_home_tenant_anchor_implementation.py::test_inventory_rejects_missing_immutability_guard",kind:"test"})
# MERGE (transactionTest:Symbol {id:"scripts/automation/__tests__/test_memory_home_tenant_anchor_implementation.py::test_inventory_rejects_explicit_transaction_control",kind:"test"})
# MERGE (startTransactionTest:Symbol {id:"scripts/automation/__tests__/test_memory_home_tenant_anchor_implementation.py::test_inventory_rejects_start_transaction",kind:"test"})
# MERGE (pathTest:Symbol {id:"scripts/automation/__tests__/test_memory_home_tenant_anchor_implementation.py::test_inventory_reads_exact_migration_path",kind:"test"})
# MERGE (self)-[:IMPORTS]->(scriptFile)
# MERGE (self)-[:DEFINES]->(checkoutTest)
# MERGE (self)-[:DEFINES]->(checkoutMismatchTest)
# MERGE (self)-[:DEFINES]->(migrationTest)
# MERGE (self)-[:DEFINES]->(missingMarkerTest)
# MERGE (self)-[:DEFINES]->(transactionTest)
# MERGE (self)-[:DEFINES]->(startTransactionTest)
# MERGE (self)-[:DEFINES]->(pathTest)
# MERGE (checkoutTest)-[:TESTS]->(:Symbol {id:"scripts/automation/memory_home_tenant_anchor_implementation.py::validate_checkout",kind:"function"})
# MERGE (checkoutMismatchTest)-[:TESTS]->(:Symbol {id:"scripts/automation/memory_home_tenant_anchor_implementation.py::validate_checkout",kind:"function"})
# MERGE (migrationTest)-[:TESTS]->(:Symbol {id:"scripts/automation/memory_home_tenant_anchor_implementation.py::inspect_migration",kind:"function"})
# MERGE (missingMarkerTest)-[:TESTS]->(:Symbol {id:"scripts/automation/memory_home_tenant_anchor_implementation.py::inspect_migration",kind:"function"})
# MERGE (transactionTest)-[:TESTS]->(:Symbol {id:"scripts/automation/memory_home_tenant_anchor_implementation.py::inspect_migration",kind:"function"})
# MERGE (startTransactionTest)-[:TESTS]->(:Symbol {id:"scripts/automation/memory_home_tenant_anchor_implementation.py::inspect_migration",kind:"function"})
# MERGE (pathTest)-[:TESTS]->(:Symbol {id:"scripts/automation/memory_home_tenant_anchor_implementation.py::migration_inventory",kind:"function"})
# @endcypher
"""Focused tests for the home-tenant anchor preflight and inventory."""

from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import memory_home_tenant_anchor_implementation as checks


VALID_MIGRATION = """
ALTER TABLE star_identity.identity_people ADD COLUMN IF NOT EXISTS home_tenant_generation BIGINT NOT NULL DEFAULT 1 CHECK (home_tenant_generation > 0);
COMMENT ON COLUMN star_identity.identity_people.home_tenant_generation IS 'Immutable positive generation.';
CREATE OR REPLACE FUNCTION star_identity.reject_home_tenant_anchor_mutation() RETURNS TRIGGER LANGUAGE plpgsql AS $$ BEGIN IF NEW.home_tenant_id IS DISTINCT FROM OLD.home_tenant_id OR NEW.home_tenant_generation IS DISTINCT FROM OLD.home_tenant_generation THEN RAISE EXCEPTION 'immutable' USING ERRCODE='23514'; END IF; RETURN NEW; END; $$;
DROP TRIGGER IF EXISTS identity_people_home_tenant_anchor_immutable ON star_identity.identity_people;
CREATE TRIGGER identity_people_home_tenant_anchor_immutable BEFORE UPDATE OF home_tenant_id, home_tenant_generation ON star_identity.identity_people FOR EACH ROW EXECUTE FUNCTION star_identity.reject_home_tenant_anchor_mutation();
"""


class HomeTenantAnchorChecksTests(unittest.TestCase):
    def test_checkout_accepts_exact_lane_and_root(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            self.assertEqual(
                checks.validate_checkout(checks.EXPECTED_BRANCH, root, root), []
            )

    def test_checkout_rejects_branch_or_root_mismatch(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            expected = Path(directory) / "expected"
            actual = Path(directory) / "actual"
            problems = checks.validate_checkout("other-branch", actual, expected)
        self.assertIn("wrong branch: other-branch", problems)
        self.assertIn("script root and git root differ", problems)

    def test_inventory_accepts_complete_migration(self) -> None:
        self.assertEqual(checks.inspect_migration(VALID_MIGRATION), [])

    def test_inventory_rejects_missing_immutability_guard(self) -> None:
        sql = VALID_MIGRATION.replace(
            "NEW.home_tenant_generation IS DISTINCT FROM OLD.home_tenant_generation",
            "FALSE",
        )
        problems = checks.inspect_migration(sql)
        self.assertIn("migration missing required marker: generation immutability predicate", problems)

    def test_inventory_rejects_explicit_transaction_control(self) -> None:
        problems = checks.inspect_migration("BEGIN;\n" + VALID_MIGRATION + "\nCOMMIT;")
        self.assertIn(
            "migration must let the repository runner own its transaction", problems
        )

    def test_inventory_rejects_start_transaction(self) -> None:
        problems = checks.inspect_migration("START TRANSACTION;\n" + VALID_MIGRATION)
        self.assertIn(
            "migration must let the repository runner own its transaction", problems
        )

    def test_inventory_reads_exact_migration_path(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            migration = root / checks.MIGRATION_RELATIVE
            migration.parent.mkdir(parents=True)
            migration.write_text(VALID_MIGRATION, encoding="utf-8")
            self.assertEqual(checks.migration_inventory(root), [])


if __name__ == "__main__":
    unittest.main()
