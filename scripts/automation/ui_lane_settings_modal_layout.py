#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Idempotently scope the Lane Settings Git result dialog to AppShell's main area."""
from __future__ import annotations

# @cypher schema=1 source_sha256=4912f2fb15b42999596bce7c5fe0c2d0bc16968e9771cf5020708e6101f70b76
# MERGE (self:File {path:"scripts/automation/ui_lane_settings_modal_layout.py"})
# MERGE (apply:Symbol {id:"scripts/automation/ui_lane_settings_modal_layout.py::apply_layout", kind:"function"})
# MERGE (verify:Symbol {id:"scripts/automation/ui_lane_settings_modal_layout.py::verify_layout", kind:"function"})
# MERGE (main:Symbol {id:"scripts/automation/ui_lane_settings_modal_layout.py::main", kind:"function"})
# MERGE (self)-[:DEFINES]->(apply)
# MERGE (self)-[:DEFINES]->(verify)
# MERGE (self)-[:DEFINES]->(main)
# MERGE (main)-[:CALLS]->(apply)
# MERGE (main)-[:CALLS]->(verify)
# @endcypher

import argparse
import hashlib
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PAGE = ROOT / "frontend" / "src" / "app" / "(app)" / "lane" / "[laneId]" / "settings" / "page.tsx"
TEST = PAGE.with_name("page.modal-layout.test.tsx")
BRIEF = ROOT / "docs" / "briefs" / "ui-lane-settings-modal-layout-20261206.md"

OLD_IMPORT = 'import Link from "next/link";'
PORTAL_IMPORT = 'import { createPortal } from "react-dom";'
MODAL_START = "function GitOperationModal({ open, onClose, title, result, loading }: GitOperationModalProps) {"
MODAL_END = "// =====================================================================\n// Main Page"
CYPHER_START_MARKER = "@" + "cypher"
CYPHER_END_MARKER = "@" + "end" + "cypher"
CYPHER_BLOCK_RE = re.compile(
    re.escape(CYPHER_START_MARKER) + r"\b(?P<body>.*?)" + re.escape(CYPHER_END_MARKER),
    re.IGNORECASE | re.DOTALL,
)
CYPHER_LINE_RE = re.compile(re.escape(CYPHER_START_MARKER) + r"[^\r\n]*", re.IGNORECASE)
STAMP_RE = re.compile(
    re.escape(CYPHER_START_MARKER) + r"[^\r\n]*source_sha256=([0-9a-f]{64})",
    re.IGNORECASE,
)
CYPHER_HEADER = "\n".join(
    (
        "/*",
        "@cypher schema=1",
        'MERGE (self:File {path:"frontend/src/app/(app)/lane/[laneId]/settings/page.tsx"})',
        'MERGE (modal:Symbol {id:"frontend/src/app/(app)/lane/[laneId]/settings/page.tsx::GitOperationModal", kind:"function"})',
        'MERGE (page:Symbol {id:"frontend/src/app/(app)/lane/[laneId]/settings/page.tsx::LaneSettingsPage", kind:"function"})',
        'MERGE (props:Symbol {id:"frontend/src/app/(app)/lane/[laneId]/settings/page.tsx::GitOperationModalProps", kind:"interface"})',
        'MERGE (portal:Symbol {id:"frontend/src/app/(app)/lane/[laneId]/settings/page.tsx::external.react-dom.createPortal", kind:"function"})',
        "MERGE (self)-[:DEFINES]->(modal)",
        "MERGE (self)-[:DEFINES]->(page)",
        "MERGE (self)-[:DEFINES]->(props)",
        "MERGE (modal)-[:USES_TYPE]->(props)",
        "MERGE (modal)-[:CALLS]->(portal)",
        "MERGE (page)-[:CALLS]->(modal)",
        CYPHER_END_MARKER,
        "*/",
    )
)
REQUIRED_PAGE_MARKERS = (
    PORTAL_IMPORT,
    "document.querySelector<HTMLElement>('[data-testid=\"app-main\"]')",
    "if (!open || !modalHost) return null;",
    "return createPortal(",
    "modalHost,",
    'className="absolute inset-0 z-50 flex min-h-0 w-full bg-black/60"',
    "anime-panel anime-chamfer flex h-full min-h-0 w-full max-w-none flex-col overflow-hidden",
    "min-h-0 flex-1 overflow-auto p-4",
    "@cypher schema=1",
    "frontend/src/app/(app)/lane/[laneId]/settings/page.tsx::external.react-dom.createPortal",
    'path:"frontend/src/app/(app)/lane/[laneId]/settings/page.tsx"',
)
FORBIDDEN_PAGE_MARKERS = ("fixed inset-0", "h-[calc(100vh-76px)]", "max-w-2xl", "max-h-[70vh]")
REQUIRED_TEST_MARKERS = (
    "portals to the central AppShell workspace",
    "fills the workspace height and keeps scrolling inside the dialog",
    "fails closed when the central host is unavailable",
    "toHaveLength(1)",
    "app-main",
    "createPortal",
    "max-w-none",
    "overflow-auto",
    "fixed inset-0",
    "source_sha256",
    "REQUIRED_AUTOMATION_MARKERS",
    "REQUIRED_BRIEF_MARKERS",
    "missing_automation",
    "missing_brief",
)

REQUIRED_AUTOMATION_MARKERS = (
    'mode.add_argument("--apply"',
    'mode.add_argument("--check"',
    "portal_import_count != 1",
    "CYPHER_HEADER",
    "def source_digest(source: str)",
    "def stamp_route_header(source: str)",
    "STAMP_RE.search(page)",
    "absolute inset-0 z-50 flex min-h-0 w-full bg-black/60",
)
REQUIRED_BRIEF_MARKERS = (
    "Base at lane creation:",
    "Integration target reviewed:",
    "## Verification limits",
    "OPEN / NOT_RUN",
)


def source_digest(source: str) -> str:
    canonical = CYPHER_BLOCK_RE.sub(
        f"{CYPHER_START_MARKER}\n{CYPHER_END_MARKER}", source
    )
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def stamp_route_header(source: str) -> str:
    blocks = list(CYPHER_BLOCK_RE.finditer(source))
    if len(blocks) != 1:
        raise ValueError(f"expected exactly one route Cypher block, found {len(blocks)}")
    digest = source_digest(source)
    stamped = CYPHER_LINE_RE.sub(
        f"{CYPHER_START_MARKER} schema=1 source_sha256={digest}", source, count=1
    )
    if stamped == source and f"source_sha256={digest}" not in source:
        raise ValueError("route Cypher header could not be stamped")
    return stamped


def transform_modal(segment: str) -> str:
    if "if (!open) return null;" in segment:
        segment = segment.replace(
            "  if (!open) return null;",
            '''  const [modalHost, setModalHost] = useState<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) {
      setModalHost(null);
      return;
    }
    setModalHost(document.querySelector<HTMLElement>('[data-testid="app-main"]'));
  }, [open]);

  if (!open || !modalHost) return null;''',
            1,
        )
    elif "if (!open || !modalHost) return null;" not in segment:
        raise ValueError("modal open guard anchor changed; refusing to edit")

    if 'return (\n    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60"' in segment:
        segment = segment.replace(
            'return (\n    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60"',
            'return createPortal(\n    <div className="absolute inset-0 z-50 flex min-h-0 w-full bg-black/60"',
            1,
        )
    elif "return createPortal(" not in segment:
        raise ValueError("modal render anchor changed; refusing to edit")

    old_panel = 'className="anime-panel anime-chamfer max-w-2xl w-full max-h-[70vh] flex flex-col"'
    new_panel = 'className="anime-panel anime-chamfer flex h-full min-h-0 w-full max-w-none flex-col overflow-hidden"'
    if old_panel in segment:
        segment = segment.replace(old_panel, new_panel, 1)
    elif new_panel not in segment:
        raise ValueError("modal panel anchor changed; refusing to edit")

    old_body = 'className="flex-1 overflow-auto p-4"'
    new_body = 'className="min-h-0 flex-1 overflow-auto p-4"'
    if old_body in segment:
        segment = segment.replace(old_body, new_body, 1)
    elif new_body not in segment:
        raise ValueError("modal scrolling anchor changed; refusing to edit")

    old_close = "      </div>\n    </div>\n  );\n}"
    new_close = "      </div>\n    </div>,\n    modalHost,\n  );\n}"
    if old_close in segment:
        segment = segment.replace(old_close, new_close, 1)
    elif "modalHost,\n  );" not in segment:
        raise ValueError("modal portal closing anchor changed; refusing to edit")
    return segment


def apply_layout() -> bool:
    content = PAGE.read_text(encoding="utf-8")
    updated = content

    import_lines = updated.splitlines(keepends=True)
    normalized_lines: list[str] = []
    portal_seen = False
    for line in import_lines:
        if line.strip() == PORTAL_IMPORT:
            if portal_seen:
                continue
            portal_seen = True
        normalized_lines.append(line)
    updated = "".join(normalized_lines)
    if not portal_seen:
        if OLD_IMPORT not in updated:
            raise ValueError("Lane Settings import anchor changed; refusing to edit")
        updated = updated.replace(OLD_IMPORT, OLD_IMPORT + "\n" + PORTAL_IMPORT, 1)

    if MODAL_START not in updated:
        raise ValueError("GitOperationModal was not found; refusing to edit")
    start = updated.index(MODAL_START)
    end = updated.find(MODAL_END, start)
    if end < 0:
        raise ValueError("GitOperationModal end anchor changed; refusing to edit")
    segment = updated[start:end]
    updated = updated[:start] + transform_modal(segment) + updated[end:]

    if "@cypher schema=1" not in updated:
        directive = '"use client";\n'
        if directive not in updated:
            raise ValueError("client directive anchor changed; refusing to add graph header")
        updated = updated.replace(directive, directive + "\n" + CYPHER_HEADER + "\n", 1)

    updated = stamp_route_header(updated)

    if updated != content:
        PAGE.write_text(updated, encoding="utf-8")
        return True
    return False


def verify_layout() -> None:
    if not PAGE.is_file() or not TEST.is_file() or not BRIEF.is_file():
        raise FileNotFoundError("expected owned source, focused test, or task brief is missing")
    page = PAGE.read_text(encoding="utf-8")
    test = TEST.read_text(encoding="utf-8")
    automation = Path(__file__).read_text(encoding="utf-8")
    brief = BRIEF.read_text(encoding="utf-8")
    portal_import_count = page.count(PORTAL_IMPORT)
    route_stamp = STAMP_RE.search(page)
    route_digest = source_digest(page)
    route_block_count = len(list(CYPHER_BLOCK_RE.finditer(page)))
    missing_page = [marker for marker in REQUIRED_PAGE_MARKERS if marker not in page]
    forbidden_page = [marker for marker in FORBIDDEN_PAGE_MARKERS if marker in page]
    missing_test = [marker for marker in REQUIRED_TEST_MARKERS if marker not in test]
    missing_automation = [marker for marker in REQUIRED_AUTOMATION_MARKERS if marker not in automation]
    missing_brief = [marker for marker in REQUIRED_BRIEF_MARKERS if marker not in brief]
    if (missing_page or forbidden_page or missing_test or missing_automation or missing_brief
            or portal_import_count != 1 or route_block_count != 1
            or route_stamp is None or route_stamp.group(1).lower() != route_digest):
        details = []
        if missing_page:
            details.append("page missing: " + ", ".join(missing_page))
        if forbidden_page:
            details.append("page contains obsolete layout: " + ", ".join(forbidden_page))
        if missing_test:
            details.append("test missing: " + ", ".join(missing_test))
        if missing_automation:
            details.append("automation missing: " + ", ".join(missing_automation))
        if missing_brief:
            details.append("brief missing: " + ", ".join(missing_brief))
        if portal_import_count != 1:
            details.append(f"expected exactly one createPortal import, found {portal_import_count}")
        if route_block_count != 1:
            details.append(f"expected exactly one route Cypher block, found {route_block_count}")
        if route_stamp is None:
            details.append("route Cypher header is missing source_sha256")
        elif route_stamp.group(1).lower() != route_digest:
            details.append("route Cypher source_sha256 is stale")
        raise ValueError("; ".join(details))


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--apply", action="store_true", help="apply the anchored, idempotent layout change")
    mode.add_argument("--check", action="store_true", help="verify the source and focused test contract")
    args = parser.parse_args()

    try:
        if args.apply:
            changed = apply_layout()
            verify_layout()
            print("[ok] Lane Settings modal layout applied" if changed else "[skip] Lane Settings modal layout already applied")
        else:
            verify_layout()
            print("[ok] Lane Settings modal source and focused-test contract verified")
    except (OSError, ValueError) as error:
        print(f"[err] {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
