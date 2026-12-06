#!/usr/bin/env python3
# @cypher schema=1 source_sha256=0cc0d77336cd46f46d65a65ee759a672ea021d096d283156df8b84dd52b6947c
# MERGE (self:File {path:"scripts/automation/ui_project_run_tree_modal.py"})
# MERGE (transform:Symbol {id:"scripts/automation/ui_project_run_tree_modal.py::rewrite_project_run_tree",kind:"function"})
# MERGE (indent:Symbol {id:"scripts/automation/ui_project_run_tree_modal.py::indent_portal_form",kind:"function"})
# MERGE (replay:Symbol {id:"scripts/automation/ui_project_run_tree_modal.py::verify_scratch_replay",kind:"function"})
# MERGE (main:Symbol {id:"scripts/automation/ui_project_run_tree_modal.py::main",kind:"function"})
# MERGE (target:File {path:"frontend/src/components/run/ProjectRunTree.tsx"})
# MERGE (self)-[:DEFINES]->(transform)
# MERGE (self)-[:DEFINES]->(indent)
# MERGE (self)-[:DEFINES]->(replay)
# MERGE (self)-[:DEFINES]->(main)
# MERGE (transform)-[:WRITES]->(target)
# MERGE (replay)-[:READS]->(target)
# MERGE (main)-[:CALLS]->(transform)
# MERGE (main)-[:CALLS]->(replay)
# MERGE (transform)-[:CALLS]->(indent)
# MERGE (replay)-[:CALLS]->(transform)
# MERGE (argparse:ExternalService {name:"argparse"})
# MERGE (datetime:ExternalService {name:"datetime"})
# MERGE (hashlib:ExternalService {name:"hashlib"})
# MERGE (json:ExternalService {name:"json"})
# MERGE (os:ExternalService {name:"os"})
# MERGE (timezone:ExternalService {name:"datetime.timezone"})
# MERGE (pathlib:ExternalService {name:"pathlib"})
# MERGE (re:ExternalService {name:"re"})
# MERGE (subprocess:ExternalService {name:"subprocess"})
# MERGE (sys:ExternalService {name:"sys"})
# MERGE (tempfile:ExternalService {name:"tempfile"})
# MERGE (self)-[:IMPORTS]->(argparse)
# MERGE (self)-[:IMPORTS]->(datetime)
# MERGE (self)-[:IMPORTS]->(hashlib)
# MERGE (self)-[:IMPORTS]->(json)
# MERGE (self)-[:IMPORTS]->(os)
# MERGE (self)-[:IMPORTS]->(timezone)
# MERGE (self)-[:IMPORTS]->(pathlib)
# MERGE (self)-[:IMPORTS]->(re)
# MERGE (self)-[:IMPORTS]->(subprocess)
# MERGE (self)-[:IMPORTS]->(sys)
# MERGE (self)-[:IMPORTS]->(tempfile)
# @endcypher

"""Replayable, scope-limited update for the ProjectRunTree New Lane dialog."""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path


BASE_COMMIT = "a0b881af684d4a1b2ae7d061182ddb497755240e"
EXPECTED_BASE_SHA256 = "1918d32daca357dacd90bca4596b3ff6547e8e6e5d00dca4e94102f4ef7182a4"
PRIOR_REPLAY_SEMANTIC_SHA256 = "176f0b45b41256cb122651ed2893d4f96f75532f197605daefcebb8b480b31c9"
SCRIPT_RELATIVE = Path("scripts/automation/ui_project_run_tree_modal.py")
TARGET_RELATIVE = Path("frontend/src/components/run/ProjectRunTree.tsx")
STAMP_PATTERN = re.compile(r"(?m)(@cypher schema=1 source_sha256=)[0-9a-f]{64}")

BASE_MODAL_OPEN = (
    '    {createTarget && <div role="dialog" aria-modal="true" aria-labelledby="create-lane-title" className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">\n'
    '      <form onSubmit={submitCreateLane} className="w-full max-w-md rounded-lg border border-line bg-bg p-5 shadow-xl">\n'
)
PRIOR_MODAL_OPEN = (
    '    {createTarget && typeof document !== "undefined" && createPortal(\n'
    '      <div\n'
    '        role="dialog"\n'
    '        aria-modal="true"\n'
    '        aria-labelledby="create-lane-title"\n'
    '        className={"fixed z-[10001] flex items-center justify-center bg-black/40 top-[76px] left-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] right-[var(--chat-rail-w,56px)] p-2 md:bottom-0 md:p-6 " + (sidebarFold === "collapsed" ? "md:left-16" : "md:left-64")}\n'
    '      >\n'
    '      <form onSubmit={submitCreateLane} className="h-full min-h-0 w-full max-w-none overflow-y-auto rounded-lg border border-line bg-bg p-5 shadow-xl">\n'
)
FINAL_MODAL_OPEN = (
    '    {createTarget && typeof document !== "undefined" && createPortal(\n'
    '      <div\n'
    '        role="dialog"\n'
    '        aria-modal="true"\n'
    '        aria-labelledby="create-lane-title"\n'
    '        className={"fixed z-[10001] flex items-center justify-center bg-black/40 top-[76px] left-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] right-[var(--chat-rail-w,56px)] p-2 md:bottom-0 md:p-6 " + (sidebarFold === "collapsed" ? "md:left-16" : "md:left-64")}\n'
    '      >\n'
    '        <form onSubmit={submitCreateLane} className="h-full min-h-0 w-full max-w-none overflow-y-auto rounded-lg border border-line bg-bg p-5 shadow-xl">\n'
)
BASE_MODAL_CLOSE = '      </form>\n    </div>}\n  </>;\n'
PRIOR_MODAL_CLOSE = '      </form>\n      </div>,\n      document.body,\n    )}\n  </>;\n'
FINAL_MODAL_CLOSE = '        </form>\n      </div>,\n      document.body,\n    )}\n  </>;\n'


def fail(message: str) -> None:
    raise ValueError(message)


def normalize_eol(source: bytes) -> bytes:
    crlf = source.count(b"\r\n")
    bare_lf = source.count(b"\n") - crlf
    if b"\r" in source.replace(b"\r\n", b""):
        fail("source contains unsupported bare carriage returns")
    if crlf and bare_lf:
        fail("source contains mixed line endings")
    return source.replace(b"\r\n", b"\n")


def replace_once_or_present(source: str, old: str, new: str, label: str) -> str:
    new_count = source.count(new)
    remaining_old = source.replace(new, "").count(old)
    if remaining_old == 1 and new_count == 0:
        return source.replace(old, new, 1)
    if remaining_old == 0 and new_count == 1:
        return source
    fail(f"anchor {label!r} matched old_without_new={remaining_old}, new={new_count}; expected exactly one")


def replace_one_revision(source: str, anchors: tuple[str, ...], final: str, label: str) -> str:
    unique_anchors = tuple(dict.fromkeys(anchors))
    matched = [(anchor, source.count(anchor)) for anchor in unique_anchors if source.count(anchor)]
    if not matched:
        fail(f"anchor {label!r} matched no supported revision")
    longest_length = max(len(anchor) for anchor, _ in matched)
    longest = [(anchor, count) for anchor, count in matched if len(anchor) == longest_length]
    if len(longest) != 1 or longest[0][1] != 1:
        fail(f"anchor {label!r} matched ambiguous revisions={[count for _, count in longest]}")
    anchor = longest[0][0]
    return source if anchor == final else source.replace(anchor, final, 1)


def indent_portal_form(source: str) -> str:
    lines = source.splitlines(keepends=True)
    open_indexes = [index for index, line in enumerate(lines) if "<form onSubmit={submitCreateLane}" in line]
    if len(open_indexes) != 1:
        fail(f"expected one New Lane form opener, found {len(open_indexes)}")
    open_index = open_indexes[0]
    close_indexes = [index for index in range(open_index + 1, len(lines)) if "</form>" in lines[index]]
    if len(close_indexes) < 1:
        fail("New Lane form has no closing tag")
    close_index = close_indexes[0]
    open_indent = len(lines[open_index]) - len(lines[open_index].lstrip(" "))
    close_indent = len(lines[close_index]) - len(lines[close_index].lstrip(" "))
    if open_indent != 8 or close_indent != 8:
        fail(f"unexpected New Lane form indentation: open={open_indent}, close={close_indent}")
    child_indexes = [index for index in range(open_index + 1, close_index) if lines[index].strip()]
    if not child_indexes:
        fail("New Lane form unexpectedly has no content")
    child_indent = len(lines[child_indexes[0]]) - len(lines[child_indexes[0]].lstrip(" "))
    if child_indent == 10:
        return source
    if child_indent != 8:
        fail(f"unexpected New Lane form child indentation: {child_indent}")
    for index in range(open_index + 1, close_index):
        lines[index] = "  " + lines[index]
    return "".join(lines)


def rewrite_project_run_tree(raw: bytes) -> bytes:
    bom = b"\xef\xbb\xbf" if raw.startswith(b"\xef\xbb\xbf") else b""
    payload = raw[len(bom):]
    normalized = normalize_eol(payload)
    try:
        source = normalized.decode("utf-8")
    except UnicodeDecodeError as error:
        raise ValueError("ProjectRunTree.tsx is not valid UTF-8") from error

    source = replace_once_or_present(
        source,
        'import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent, type KeyboardEvent } from "react";\n',
        'import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent, type KeyboardEvent } from "react";\nimport { createPortal } from "react-dom";\n',
        "react-dom createPortal import",
    )
    source = replace_once_or_present(
        source,
        '  const setLaneContext = useNavStore((state) => state.setLaneContext);\n',
        '  const setLaneContext = useNavStore((state) => state.setLaneContext);\n  const sidebarFold = useNavStore((state) => state.sidebarFold);\n',
        "sidebar fold subscription",
    )
    source = replace_once_or_present(
        source,
        'MERGE (pathHook:ExternalService {name:"next/navigation usePathname"})\n',
        'MERGE (pathHook:ExternalService {name:"next/navigation usePathname"})\n'
        'MERGE (portal:ExternalService {name:"react-dom createPortal"})\n'
        'MERGE (foldState:Type {id:"frontend/src/lib/nav/navStore.ts::SidebarFoldState",kind:"type"})\n',
        "portal and sidebar fold graph nodes",
    )
    source = replace_once_or_present(
        source,
        'MERGE (self)-[:IMPORTS]->(pathHook)\n',
        'MERGE (self)-[:IMPORTS]->(pathHook)\n'
        'MERGE (self)-[:IMPORTS]->(portal)\n'
        'MERGE (live)-[:CALLS]->(portal)\n'
        'MERGE (live)-[:USES_TYPE]->(foldState)\n',
        "portal graph relationships",
    )
    source = replace_one_revision(
        source,
        (BASE_MODAL_OPEN, PRIOR_MODAL_OPEN, FINAL_MODAL_OPEN),
        FINAL_MODAL_OPEN,
        "central-workspace portal and scrollable dialog",
    )
    source = replace_one_revision(
        source,
        (BASE_MODAL_CLOSE, PRIOR_MODAL_CLOSE, FINAL_MODAL_CLOSE),
        FINAL_MODAL_CLOSE,
        "body portal close",
    )
    source = indent_portal_form(source)

    newline = b"\r\n" if b"\r\n" in payload else b"\n"
    rendered = source.replace("\n", newline.decode("ascii")).encode("utf-8")
    return bom + rendered


def base_source(root: Path) -> bytes:
    result = subprocess.run(
        ["git", "-C", str(root), "show", f"{BASE_COMMIT}:{TARGET_RELATIVE.as_posix()}"],
        check=True,
        capture_output=True,
    )
    raw = result.stdout
    digest = hashlib.sha256(raw).hexdigest()
    if digest != EXPECTED_BASE_SHA256:
        fail(f"lane base source hash mismatch: expected {EXPECTED_BASE_SHA256}, got {digest}")
    return raw


def stamp_neutral(source: bytes) -> bytes:
    normalized = normalize_eol(source)
    text = normalized.decode("utf-8")
    result, count = STAMP_PATTERN.subn(r"\g<1><stamp>", text)
    if count != 1:
        fail(f"expected one Cypher source stamp, found {count}")
    return result.encode("utf-8")


def verify_scratch_replay(root: Path) -> str:
    base = base_source(root)
    expected = rewrite_project_run_tree(base)
    with tempfile.TemporaryDirectory(prefix="ui-project-run-tree-modal-") as scratch_name:
        scratch_root = Path(scratch_name)
        scratch_target = scratch_root / TARGET_RELATIVE
        scratch_target.parent.mkdir(parents=True, exist_ok=True)
        scratch_target.write_bytes(base)
        first = rewrite_project_run_tree(scratch_target.read_bytes())
        scratch_target.write_bytes(first)
        second = rewrite_project_run_tree(scratch_target.read_bytes())
        if first != second or first != expected:
            fail("scratch replay was not deterministic and idempotent")

    current = (root / TARGET_RELATIVE).read_bytes()
    current_normalized = normalize_eol(current)
    if current_normalized == base:
        return f"scratch replay passed from {BASE_COMMIT[:12]}; target is still at lane base"
    current_semantic = stamp_neutral(current)
    if current_semantic == stamp_neutral(expected):
        return f"scratch replay passed from {BASE_COMMIT[:12]}; target matches replay output"
    if hashlib.sha256(current_semantic).hexdigest() == PRIOR_REPLAY_SEMANTIC_SHA256:
        return f"scratch replay passed from {BASE_COMMIT[:12]}; target matches prior generated output, ready for the boundary correction"
    fail("current target is neither the lane base, prior generated output, nor the replay output")


def append_audit(path: Path, *, root: Path, action: str, output: list[str], error: str | None = None) -> None:
    event = {
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "phase": "UI-REVIEW-20261205-PROJECT-RUN-TREE-MODAL",
        "action": action,
        "input": BASE_COMMIT,
        "output": output,
        "error": error,
    }
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a", encoding="utf-8", newline="\n") as stream:
        stream.write(json.dumps(event, ensure_ascii=True, sort_keys=True) + "\n")


def ensure_script_location(root: Path) -> None:
    invoked = Path(__file__).resolve()
    expected = (root / SCRIPT_RELATIVE).resolve()
    if invoked != expected:
        fail(f"--repo-root must contain this script at {SCRIPT_RELATIVE.as_posix()}")


def atomic_write(path: Path, content: bytes) -> None:
    file_descriptor, temporary_name = tempfile.mkstemp(prefix=".ProjectRunTree.", dir=path.parent)
    try:
        with os.fdopen(file_descriptor, "wb") as stream:
            stream.write(content)
            stream.flush()
            os.fsync(stream.fileno())
        os.chmod(temporary_name, path.stat().st_mode)
        os.replace(temporary_name, path)
    except Exception:
        try:
            os.unlink(temporary_name)
        except OSError:
            pass
        raise


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo-root", type=Path, default=Path(__file__).resolve().parents[2])
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--apply", action="store_true", help="apply the lane-owned source transformation")
    mode.add_argument("--verify-replay", action="store_true", help="verify deterministic scratch replay without writes")
    parser.add_argument("--audit-log", type=Path, required=True, help="append a JSONL event outside the repository")
    args = parser.parse_args()

    root = args.repo_root.resolve()
    audit_log = args.audit_log.resolve()
    try:
        audit_log.relative_to(root)
    except ValueError:
        pass
    else:
        parser.error("--audit-log must be outside --repo-root")

    action = "verify-replay" if args.verify_replay else "apply"
    try:
        ensure_script_location(root)
        replay_result = verify_scratch_replay(root)
        target = root / TARGET_RELATIVE
        if args.apply:
            head = subprocess.run(
                ["git", "-C", str(root), "rev-parse", "HEAD"],
                check=True,
                capture_output=True,
                text=True,
            ).stdout.strip()
            if head != BASE_COMMIT:
                fail(f"--apply requires lane HEAD {BASE_COMMIT}, got {head}")
            base = base_source(root)
            current = target.read_bytes()
            current_is_base = normalize_eol(current) == base
            current_is_prior = hashlib.sha256(stamp_neutral(current)).hexdigest() == PRIOR_REPLAY_SEMANTIC_SHA256
            if not current_is_base and not current_is_prior:
                fail("target changed outside the registered base and prior generated output; refusing to overwrite")
            updated = rewrite_project_run_tree(current)
            if updated != current:
                atomic_write(target, updated)
            output = [TARGET_RELATIVE.as_posix()]
            print(f"applied {TARGET_RELATIVE.as_posix()}")
        else:
            output = []
            print(replay_result)
        append_audit(audit_log, root=root, action=action, output=output)
        return 0
    except Exception as error:
        try:
            append_audit(audit_log, root=root, action=action, output=[], error=f"{type(error).__name__}: {error}")
        except OSError:
            pass
        print(f"ui_project_run_tree_modal: {type(error).__name__}: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())