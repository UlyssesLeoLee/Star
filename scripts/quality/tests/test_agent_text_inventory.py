"""Focused tests for the agent-facing text inventory utility."""

from __future__ import annotations

import csv
import gzip
import sys
import tempfile
import unittest
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SCRIPT_DIR))

import agent_text_inventory as inventory


class AgentTextInventoryTests(unittest.TestCase):
    def test_discovers_hidden_and_special_agent_documents(self) -> None:
        with tempfile.TemporaryDirectory() as temp_dir:
            root = Path(temp_dir)
            (root / "AGENTS.md").write_text("# root\n", encoding="utf-8")
            (root / ".cursorrules").write_text("rule\n", encoding="utf-8")
            (root / ".windsurfrules").write_text("rule\n", encoding="utf-8")
            cursor_rules = root / ".cursor" / "rules"
            cursor_rules.mkdir(parents=True)
            (cursor_rules / "agent.mdc").write_text("rule\n", encoding="utf-8")
            skills = root / "skills" / "sample"
            skills.mkdir(parents=True)
            (skills / "SKILL.md").write_text("# Skill\n", encoding="utf-8")
            (root / "target").mkdir()
            (root / "target" / "generated.md").write_text("ignored", encoding="utf-8")
            local_state = root / ".star-local"
            local_state.mkdir()
            (local_state / "AGENTS.md").write_text("private local instruction\n", encoding="utf-8")
            worktree_docs = root / ".worktrees" / "sample"
            worktree_docs.mkdir(parents=True)
            (worktree_docs / "duplicate.md").write_text("ignored", encoding="utf-8")

            paths = {
                path.relative_to(root).as_posix()
                for path in inventory.iter_document_paths(root)
            }

        self.assertEqual(
            paths,
            {
                "AGENTS.md",
                ".cursorrules",
                ".windsurfrules",
                ".cursor/rules/agent.mdc",
                "skills/sample/SKILL.md",
            },
        )

    def test_uses_exact_raw_bytes_for_size_and_digest(self) -> None:
        with tempfile.TemporaryDirectory() as temp_dir:
            root = Path(temp_dir)
            source = root / "AGENTS.md"
            raw = b"# Heading\r\nclaim\r\n"
            source.write_bytes(raw)

            documents, claims = inventory.inventory(root)

        self.assertEqual(documents[0]["bytes"], len(raw))
        self.assertEqual(documents[0]["sha256"], inventory.hashlib.sha256(raw).hexdigest())
        self.assertEqual(claims[0]["claim_text"], "# Heading")

    def test_excludes_fenced_code_and_keeps_candidate_line_ranges(self) -> None:
        text = """# Heading

This must stay in the candidate inventory.

```rust
fn code_is_not_prose() {}
```

The API returns a typed value.
"""

        claims = inventory.extract_claims(text)

        self.assertEqual(
            [claim.text for claim in claims],
            [
                "# Heading",
                "This must stay in the candidate inventory.",
                "The API returns a typed value.",
            ],
        )
        self.assertEqual((claims[1].start_line, claims[1].end_line), (3, 3))
        self.assertEqual(
            inventory.classify_claim(claims[1].text)[0], "mechanically_enforceable"
        )
        self.assertEqual(
            inventory.classify_claim("Review the trade-off and decide case by case.")[0],
            "irreducible_judgment_call",
        )
        self.assertEqual(
            inventory.classify_claim("`Selection` exposes the start and end fields.")[0],
            "restates_code_or_types",
        )

    def test_inventory_order_is_deterministic_and_invalid_utf8_is_reported(self) -> None:
        with tempfile.TemporaryDirectory() as temp_dir:
            root = Path(temp_dir)
            (root / "z.md").write_bytes(b"\xff")
            (root / "a.md").write_text("# A\n", encoding="utf-8")

            first, _ = inventory.inventory(root)
            second, _ = inventory.inventory(root)

        self.assertEqual([row["path"] for row in first], ["a.md", "z.md"])
        self.assertEqual(first, second)
        self.assertFalse(first[1]["valid_utf8"])

    def test_classifies_root_level_specification_documents(self) -> None:
        self.assertEqual(
            inventory.document_kind(Path("docs/requirements.md")), "architecture_or_spec"
        )
        self.assertEqual(
            inventory.document_kind(Path("docs/basic-design.md")), "architecture_or_spec"
        )
        self.assertEqual(
            inventory.document_kind(Path("docs/reports/status.md")), "other_document"
        )

    def test_classifies_common_agent_instruction_files(self) -> None:
        for name in (
            "AGENTS.md",
            "SKILL.md",
            ".cursorrules",
            ".windsurfrules",
            "CLAUDE.md",
            "GEMINI.md",
            "CODEX.md",
            "copilot-instructions.md",
            ".cursor/rules/example.mdc",
        ):
            with self.subTest(name=name):
                self.assertEqual(
                    inventory.document_kind(Path(name)), "agent_instruction"
                )

    def test_write_csv_supports_gzip_output(self) -> None:
        with tempfile.TemporaryDirectory() as temp_dir:
            output = Path(temp_dir) / "inventory.csv.gz"
            inventory.write_csv(output, [{"path": "AGENTS.md", "bytes": 8}])

            with gzip.open(output, "rt", encoding="utf-8", newline="") as stream:
                rows = list(csv.DictReader(stream))

        self.assertEqual(rows, [{"path": "AGENTS.md", "bytes": "8"}])


if __name__ == "__main__":
    unittest.main()
