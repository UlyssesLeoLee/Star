# @cypher schema=1 source_sha256=78371412a9673dd7d707a67febe1da2bc91210b943c57c8beda8f8f172d0b7fa
# MERGE (self:File {path:"scripts/automation/ui_app_matrix_crossbar_cards_20261206.py"})
# MERGE (main:Symbol {id:"scripts/automation/ui_app_matrix_crossbar_cards_20261206.py::main",kind:"function"})
# MERGE (dispatcherFile:File {path:"scripts/automation/dispatcher.py"})
# MERGE (dispatcherClass:Symbol {id:"scripts/automation/dispatcher.py::SubagentDispatcher",kind:"class"})
# MERGE (makeBrief:Symbol {id:"scripts/automation/dispatcher.py::SubagentDispatcher.brief",kind:"method"})
# MERGE (target:File {path:"docs/briefs/ui-app-matrix-crossbar-cards-20261206.md"})
# MERGE (argparse:ExternalService {name:"argparse"})
# MERGE (pathlib:ExternalService {name:"pathlib.Path"})
# MERGE (tempfile:ExternalService {name:"tempfile.gettempdir"})
# MERGE (sysPath:ExternalService {name:"sys.path.insert"})
# MERGE (taskId:Variable {name:"TASK_ID",type:"variable",language:"python"})
# MERGE (requiredMarkers:Variable {name:"REQUIRED_BRIEF_MARKERS",type:"variable",language:"python"})
# MERGE (briefContent:Variable {name:"BRIEF_CONTENT",type:"variable",language:"python"})
# MERGE (self)-[:DEFINES]->(main)
# MERGE (self)-[:IMPORTS]->(dispatcherFile)
# MERGE (dispatcherClass)-[:HAS_METHOD]->(makeBrief)
# MERGE (main)-[:CREATES]->(dispatcherClass)
# MERGE (main)-[:CALLS]->(makeBrief)
# MERGE (main)-[:CALLS]->(argparse)
# MERGE (main)-[:CALLS]->(pathlib)
# MERGE (main)-[:CALLS]->(tempfile)
# MERGE (main)-[:CALLS]->(sysPath)
# MERGE (main)-[:READS]->(target)
# MERGE (main)-[:USES]->(taskId)
# MERGE (main)-[:USES]->(requiredMarkers)
# MERGE (main)-[:USES]->(briefContent)
# MERGE (main)-[:USES]->(target)
# @endcypher
"""Record and validate the isolated App Matrix crossbar test brief."""

from __future__ import annotations

import argparse
import sys
import tempfile
from pathlib import Path

TASK_ID = "ui-app-matrix-crossbar-cards-20261206"
REQUIRED_BRIEF_MARKERS = (
    "## Task",
    "## Owner and isolation",
    "- Branch: `codex/ui-app-matrix-crossbar-cards-20261206`",
    "- Base: `dev@6a272d119a1287d876dfab6ab9d351385ae41dd6`",
    "## Current evidence",
    "## Acceptance criteria",
    "With a module pinned only in the sidebar",
    "With the same module pinned only in the header",
    "## Review and commit",
    "## 6. Read COMMENTS",
    "## Review follow-up",
)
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

## Review follow-up
- Pending independent post-implementation review.
"""


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parents[2])
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    root = args.root.resolve()
    brief_path = root / "docs" / "briefs" / f"{TASK_ID}.md"

    if args.check or brief_path.exists():
        if not brief_path.is_file():
            raise SystemExit(f"brief is not a regular file: {brief_path}")
        brief = brief_path.read_text(encoding="utf-8")
        missing = [marker for marker in REQUIRED_BRIEF_MARKERS if marker not in brief]
        if missing:
            raise SystemExit(f"brief incomplete; refusing to overwrite: {', '.join(missing)}")
        action = "brief valid" if args.check else "brief already valid; preserved"
        print(f"{action}: {brief_path.relative_to(root).as_posix()}")
        return 0

    automation_dir = root / "scripts" / "automation"
    dispatcher_source = automation_dir / "dispatcher.py"
    if not dispatcher_source.is_file():
        raise SystemExit(f"dispatcher source missing: {dispatcher_source}")
    sys.path.insert(0, str(automation_dir))
    from dispatcher import SubagentDispatcher

    audit_path = Path(tempfile.gettempdir()) / f"{TASK_ID}.jsonl"
    dispatcher = SubagentDispatcher(
        phase=TASK_ID,
        audit_log=audit_path,
        briefs_dir=root / "docs" / "briefs",
    )
    written = dispatcher.brief(TASK_ID, BRIEF_CONTENT, agent="worker")
    generated = written.read_text(encoding="utf-8")
    missing = [marker for marker in REQUIRED_BRIEF_MARKERS if marker not in generated]
    if missing:
        raise SystemExit(f"generated brief incomplete: {', '.join(missing)}")
    print(f"brief written: {written.relative_to(root).as_posix()}")
    print(f"dispatch audit: {audit_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
