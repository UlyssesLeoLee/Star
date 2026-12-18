"""Tests for stale AGENTS section-reference detection."""

from __future__ import annotations

import sys
import tempfile
import unittest
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SCRIPT_DIR))

import validate_agent_section_refs as validator


class AgentSectionReferenceTests(unittest.TestCase):
    def test_reads_current_top_level_sections(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            (root / "AGENTS.md").write_text(
                "# Agent instructions\n## 4. Current section\n### 4.1 Detail\n",
                encoding="utf-8",
            )

            self.assertEqual(validator.active_sections(root), {4})

    def test_detects_references_to_removed_sections(self) -> None:
        text = "See AGENTS.md §4.1 and AGENTS.md §7 for the old policy."

        self.assertEqual(validator.stale_references(text, set()), [4, 7])
        self.assertEqual(validator.stale_references(text, {4}), [7])

    def test_changed_document_passes_only_with_live_section_reference(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            document = root / "design.md"
            document.write_text("Follow AGENTS.md §3.", encoding="utf-8")

            errors = validator.validate_paths([document], root, set())

        self.assertEqual(errors, ["design.md: references absent AGENTS.md section §3"])


if __name__ == "__main__":
    unittest.main()
