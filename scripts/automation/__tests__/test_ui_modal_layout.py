# @cypher schema=1 source_sha256=ee9c0a1fe0697c961576cf47667b5da37243f5705924d11a028b470b3a1b787e
# MERGE (self:File {path:"scripts/automation/__tests__/test_ui_modal_layout.py"})
# MERGE (tests:Symbol {id:"scripts/automation/__tests__/test_ui_modal_layout.py::UiModalLayoutCliTests",kind:"class"})
# MERGE (main:Symbol {id:"scripts/automation/ui_modal_layout.py::main",kind:"function"})
# MERGE (self)-[:DEFINES]->(tests)
# MERGE (tests)-[:VALIDATES]->(main)
# @endcypher

from __future__ import annotations

import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path


REPOSITORY_ROOT = Path(__file__).resolve().parents[3]
SCRIPT = Path("scripts/automation/ui_modal_layout.py")
COMPONENTS = (
    Path("frontend/src/components/run/ProjectHierarchyManagerModal.tsx"),
    Path("frontend/src/components/project/CreateProjectDialog.tsx"),
    Path("frontend/src/components/agent-windows/AgentSettingsModal.tsx"),
    Path("frontend/src/components/settings/HooksSettingsPanel.tsx"),
    Path("frontend/src/components/sprint/SprintBoardView.tsx"),
    Path("frontend/src/components/worktree-shared/StartFromPicker.tsx"),
    Path("frontend/src/components/AppHeader.tsx"),
)


class UiModalLayoutCliTests(unittest.TestCase):
    def make_scratch_root(self, base: Path) -> Path:
        root = base / "repo"
        for relative in (SCRIPT, *COMPONENTS):
            destination = root / relative
            destination.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(REPOSITORY_ROOT / relative, destination)
        return root

    def run_script(self, root: Path, audit_log: Path, *arguments: str) -> subprocess.CompletedProcess[str]:
        return subprocess.run(
            [
                sys.executable,
                str(root / SCRIPT),
                "--root",
                str(root),
                *arguments,
                "--audit-log",
                str(audit_log),
            ],
            capture_output=True,
            text=True,
            check=False,
        )

    def test_check_is_non_mutating_and_does_not_require_mcp_panel(self) -> None:
        with tempfile.TemporaryDirectory(prefix="ui-modal-layout-") as temporary_directory:
            base = Path(temporary_directory)
            root = self.make_scratch_root(base)
            audit_log = base / "check.jsonl"
            before = {relative: (root / relative).read_bytes() for relative in (SCRIPT, *COMPONENTS)}

            result = self.run_script(root, audit_log, "--check")

            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertIn("check: 0 of 7 owned component files", result.stdout)
            self.assertNotIn("McpSettingsPanel", result.stdout)
            self.assertFalse((root / "frontend/src/components/settings/McpSettingsPanel.tsx").exists())
            self.assertEqual(before, {relative: (root / relative).read_bytes() for relative in (SCRIPT, *COMPONENTS)})
            self.assertTrue(audit_log.is_file())

    def test_check_and_write_are_mutually_exclusive(self) -> None:
        with tempfile.TemporaryDirectory(prefix="ui-modal-layout-conflict-") as temporary_directory:
            base = Path(temporary_directory)
            root = self.make_scratch_root(base)
            audit_log = base / "conflict.jsonl"

            result = self.run_script(root, audit_log, "--check", "--write")

            self.assertEqual(result.returncode, 2)
            self.assertIn("not allowed with argument", result.stderr)
            self.assertFalse(audit_log.exists())


if __name__ == "__main__":
    unittest.main()
