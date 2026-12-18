"""Tests for the root AGENTS.md byte budget."""

from __future__ import annotations

import io
import sys
import tempfile
import unittest
from contextlib import redirect_stderr
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SCRIPT_DIR))

import validate_agent_context_budget as validator


class AgentContextBudgetTests(unittest.TestCase):
    def test_limit_accepts_exact_size(self) -> None:
        self.assertIsNone(validator.validate_size(validator.MAX_AGENT_CONTEXT_BYTES))

    def test_size_above_limit_fails(self) -> None:
        self.assertEqual(
            validator.validate_size(validator.MAX_AGENT_CONTEXT_BYTES + 1),
            "AGENTS.md is 8193 bytes; limit is 8192.",
        )

    def test_missing_root_instructions_fail(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            with redirect_stderr(io.StringIO()):
                self.assertEqual(validator.main(["--root", temporary]), 1)


if __name__ == "__main__":
    unittest.main()
