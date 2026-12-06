#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# @cypher schema=1 source_sha256=122f9180f88ce45c4259fdb24f37a3c10830cd8b296a5359e8adea0936e07278
# MERGE (self:File {path:"scripts/automation/ui_app_matrix_mobile_top_boundary.py"})
# MERGE (apply:Symbol {id:"scripts/automation/ui_app_matrix_mobile_top_boundary.py::apply_mobile_top_boundary",kind:"function"})
# MERGE (replace:Symbol {id:"scripts/automation/ui_app_matrix_mobile_top_boundary.py::replace_exactly_once",kind:"function"})
# MERGE (digest:Symbol {id:"scripts/automation/ui_app_matrix_mobile_top_boundary.py::semantic_digest",kind:"function"})
# MERGE (main:Symbol {id:"scripts/automation/ui_app_matrix_mobile_top_boundary.py::main",kind:"function"})
# MERGE (target:File {path:"frontend/src/components/nav/AppMatrixDrawer.tsx"})
# MERGE (self)-[:DEFINES]->(apply)
# MERGE (self)-[:DEFINES]->(replace)
# MERGE (self)-[:DEFINES]->(digest)
# MERGE (self)-[:DEFINES]->(main)
# MERGE (apply)-[:READS]->(target)
# MERGE (apply)-[:WRITES]->(target)
# MERGE (apply)-[:CALLS]->(replace)
# MERGE (apply)-[:CALLS]->(digest)
# MERGE (main)-[:CALLS]->(apply)
# @endcypher
"""Apply the reviewed App Matrix viewport-boundary correction."""

from __future__ import annotations

import argparse
import hashlib
import os
import re
import sys
import tempfile
from pathlib import Path


TARGET_RELATIVE = Path("frontend/src/components/nav/AppMatrixDrawer.tsx")
EXPECTED_BASE_SEMANTIC_SHA256 = "0c7b88f5bb241542d7305b7a4a5147be7b0c64169209e1b64d9ea6dfcca5d739"

OLD_OVERLAY_INSETS = '''        "inset-x-0 top-14 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] p-2 md:top-[76px] md:bottom-0 md:right-[var(--chat-rail-w,56px)] md:p-6",'''
NEW_OVERLAY_INSETS = '''        "left-0 top-[76px] bottom-[calc(3.5rem+env(safe-area-inset-bottom))] right-[var(--chat-rail-w,56px)] p-2 md:bottom-0 md:p-6",'''


def semantic_digest(text: str) -> str:
    normalized = text.replace("\r\n", "\n")
    header_start = "@" + "cypher schema=1 source_sha256="
    header_end = "@" + "endcypher"
    canonical, count = re.subn(
        re.escape(header_start) + r"[0-9a-f]{64}\n.*?\n" + re.escape(header_end),
        header_start + "<stamp>\n" + header_end,
        normalized,
        count=1,
        flags=re.DOTALL,
    )
    if count != 1:
        raise ValueError("expected exactly one valid graph header in AppMatrixDrawer.tsx")
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def replace_exactly_once(text: str, old: str, new: str) -> str:
    count = text.count(old)
    if count != 1:
        raise ValueError(f"overlay anchor matched {count} times; expected exactly once")
    return text.replace(old, new, 1)


def apply_mobile_top_boundary(repo_root: Path) -> bool:
    root = repo_root.resolve()
    target = (root / TARGET_RELATIVE).resolve()
    if root not in target.parents:
        raise ValueError("resolved target escaped the selected repository root")
    if not target.is_file():
        raise ValueError(f"target file is missing: {target}")

    original_bytes = target.read_bytes()
    try:
        original_text = original_bytes.decode("utf-8")
    except UnicodeDecodeError as error:
        raise ValueError("target is not UTF-8; refusing to rewrite it") from error

    normalized = original_text.replace("\r\n", "\n")
    if normalized.count(NEW_OVERLAY_INSETS) == 1 and normalized.count(OLD_OVERLAY_INSETS) == 0:
        raise ValueError("App Matrix viewport boundary is already applied; refusing to reapply")

    current_digest = semantic_digest(original_text)
    if current_digest != EXPECTED_BASE_SEMANTIC_SHA256:
        raise ValueError(
            "target source does not match the recorded lane base; "
            f"expected {EXPECTED_BASE_SEMANTIC_SHA256}, got {current_digest}"
        )
    if normalized.count(OLD_OVERLAY_INSETS) != 1:
        raise ValueError("expected exactly one original App Matrix overlay inset")
    if NEW_OVERLAY_INSETS in normalized:
        raise ValueError("unexpected partial viewport-boundary patch marker")

    updated = replace_exactly_once(
        normalized,
        OLD_OVERLAY_INSETS,
        NEW_OVERLAY_INSETS,
    )
    if updated.count(NEW_OVERLAY_INSETS) != 1 or OLD_OVERLAY_INSETS in updated:
        raise ValueError("post-apply verification failed")

    newline = "\r\n" if "\r\n" in original_text else "\n"
    output_bytes = updated.replace("\n", newline).encode("utf-8")
    file_descriptor, temporary_name = tempfile.mkstemp(
        prefix=".AppMatrixDrawer.",
        dir=target.parent,
    )
    try:
        with os.fdopen(file_descriptor, "wb") as stream:
            stream.write(output_bytes)
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(temporary_name, target)
    except Exception:
        try:
            os.unlink(temporary_name)
        except OSError:
            pass
        raise
    return True


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--repo-root",
        type=Path,
        default=Path(__file__).resolve().parents[2],
        help="repository root (defaults to the root containing this script)",
    )
    args = parser.parse_args()
    try:
        apply_mobile_top_boundary(args.repo_root)
    except (OSError, ValueError) as error:
        print(f"ui_app_matrix_mobile_top_boundary: refused: {error}", file=sys.stderr)
        return 2
    print(f"ui_app_matrix_mobile_top_boundary: updated {TARGET_RELATIVE.as_posix()}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
