# @cypher schema=1 source_sha256=186a523945d36837f0679fbbddd9f4ce3786de2757f8a20138e6ffd347b1b60d
# MERGE (self:File {path:"scripts/automation/ui_app_matrix_crossbar_cards_20261206.py"})
# MERGE (main:Symbol {id:"scripts/automation/ui_app_matrix_crossbar_cards_20261206.py::main",kind:"function"})
# MERGE (makeBrief:Symbol {id:"scripts/automation/dispatcher.py::SubagentDispatcher.brief",kind:"method"})
# MERGE (target:File {path:"docs/briefs/ui-app-matrix-crossbar-cards-20261206.md"})
# MERGE (self)-[:DEFINES]->(main)
# MERGE (self)-[:IMPORTS]->(makeBrief)
# MERGE (main)-[:CALLS]->(makeBrief)
# MERGE (main)-[:WRITES]->(target)
# @endcypher
"""Record and validate the isolated App Matrix crossbar test brief."""

from __future__ import annotations

import argparse
import sys
import tempfile
from pathlib import Path

TASK_ID = "ui-app-matrix-crossbar-cards-20261206"
BRIEF_CONTENT = """## Task
Add direct regression coverage for independent sidebar and header pins in App Matrix cards.

## Owner and isolation
- Worker: this registered lane only.
- Branch: `codex/ui-app-matrix-crossbar-cards-20261206`.
- Worktree: `C:/Users/leo19/.codex/worktrees/ui-app-matrix-crossbar-cards-20261206/Star`.
- Base: `dev@6a272d119a1287d876dfab6ab9d351385ae41dd6`.
- Owned files: this brief, this automation script, and `frontend/src/components/nav/__tests__/AppMatrixDrawer.test.tsx`.
- Do not edit files outside the registered manifest. Do not rebase, merge, or clean up the lane.

## Current evidence
The baseline component already treats the destinations independently: a module remains available while either sidebar or header pin is missing, and the card exposes separate `pin-sidebar-<id>` and `pin-header-<id>` controls. Existing tests cover group header controls but do not cover the card-level cross-pin path. Preserve the current production implementation unless the new test demonstrates a concrete defect; report such a defect without editing unowned paths.

## Acceptance criteria
1. With a module pinned only in the sidebar, its card remains available; adding it to the header changes only `headerTabIds`, and the card disappears only after both destinations contain it.
2. With the same module pinned only in the header, its card remains available; adding it to the sidebar changes only `sidebarItemIds`, and the card disappears only after both destinations contain it.
3. Existing group-header control tests continue to pass.
4. Update the test file's Cypher graph header to match its actual imports, test cases, and exercised component.
5. Run the focused Vitest file, frontend typecheck, the idempotent automation `--check`, `git diff --check`, and CypherGraph Guardian for changed source files. Report each result and any limitations.

## Review and commit
- Keep the change limited to the two symmetric card-level regressions and their evidence.
- Do not use seed or mocked navigation behavior beyond the existing store setup in this test file.
- Commit author: `Ulysses <ulysses@mavis.local>`.
- Commit message must include `scripts/automation/ui_app_matrix_crossbar_cards_20261206.py` and the brief path.
- Before handoff, report current HEAD, changed files, validation output, and known gaps. Root agent performs review and integration.
"""


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parents[2])
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    root = args.root.resolve()
    brief_path = root / "docs" / "briefs" / f"{TASK_ID}.md"

    if args.check:
        if not brief_path.is_file():
            raise SystemExit(f"brief missing: {brief_path}")
        brief = brief_path.read_text(encoding="utf-8")
        required = ("## Task", "## Acceptance criteria", "## Review and commit", "Read COMMENTS")
        missing = [marker for marker in required if marker not in brief]
        if missing:
            raise SystemExit(f"brief incomplete: {', '.join(missing)}")
        print(f"brief valid: {brief_path.relative_to(root).as_posix()}")
        return 0

    automation_dir = root / "scripts" / "automation"
    sys.path.insert(0, str(automation_dir))
    from dispatcher import SubagentDispatcher

    audit_path = Path(tempfile.gettempdir()) / f"{TASK_ID}.jsonl"
    dispatcher = SubagentDispatcher(
        phase=TASK_ID,
        audit_log=audit_path,
        briefs_dir=root / "docs" / "briefs",
    )
    written = dispatcher.brief(TASK_ID, BRIEF_CONTENT, agent="worker")
    print(f"brief written: {written.relative_to(root).as_posix()}")
    print(f"dispatch audit: {audit_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())