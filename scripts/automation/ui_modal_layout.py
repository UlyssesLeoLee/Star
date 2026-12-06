#!/usr/bin/env python3
# @cypher schema=1 source_sha256=d83ddf7b7ddd333fcb8664f6e5f6f8d350cfdc6e28915c8fc8a444e1bb9f325e
# MERGE (self:File {path:"scripts/automation/ui_modal_layout.py"})
# MERGE (rewrite:Symbol {id:"scripts/automation/ui_modal_layout.py::rewrite_owned_sources",kind:"function"})
# MERGE (main:Symbol {id:"scripts/automation/ui_modal_layout.py::main",kind:"function"})
# MERGE (self)-[:DEFINES]->(rewrite)
# MERGE (self)-[:DEFINES]->(main)
# MERGE (argparse:ExternalService {name:"argparse"})
# MERGE (json:ExternalService {name:"json"})
# MERGE (datetime:ExternalService {name:"datetime"})
# MERGE (pathlib:ExternalService {name:"pathlib"})
# MERGE (re:ExternalService {name:"re"})
# MERGE (sys:ExternalService {name:"sys"})
# MERGE (self)-[:IMPORTS]->(argparse)
# MERGE (self)-[:IMPORTS]->(json)
# MERGE (self)-[:IMPORTS]->(datetime)
# MERGE (self)-[:IMPORTS]->(pathlib)
# MERGE (self)-[:IMPORTS]->(re)
# MERGE (self)-[:IMPORTS]->(sys)
# MERGE (main)-[:CALLS]->(rewrite)
# @endcypher

"""Apply the owned AppShell modal sizing and portal updates deterministically."""

from __future__ import annotations

import argparse
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path


SCRIPT_RELATIVE = Path("scripts/automation/ui_modal_layout.py")
CYPHER_TOKEN = "@" + "cypher"
END_CYPHER_TOKEN = "@end" + "cypher"
OWNED_SOURCE_PATHS = (
    Path("frontend/src/components/run/ProjectHierarchyManagerModal.tsx"),
    Path("frontend/src/components/project/CreateProjectDialog.tsx"),
    Path("frontend/src/components/agent-windows/AgentSettingsModal.tsx"),
    Path("frontend/src/components/settings/HooksSettingsPanel.tsx"),
    Path("frontend/src/components/settings/McpSettingsPanel.tsx"),
    Path("frontend/src/components/sprint/SprintBoardView.tsx"),
    Path("frontend/src/components/worktree-shared/StartFromPicker.tsx"),
    Path("frontend/src/components/AppHeader.tsx"),
)
ZERO_SHA256 = "0" * 64


def replace_once(source: str, old: str, new: str, *, path: Path, label: str) -> str:
    old_count = source.count(old)
    new_count = source.count(new)
    remaining_old = source.replace(new, "").count(old)
    if new_count == 1 and remaining_old == 0:
        return source
    if old_count == 1 and new_count == 0:
        return source.replace(old, new, 1)
    raise ValueError(
        f"{path.as_posix()}: expected one old or one new anchor for {label}; "
        f"found old={old_count}, new={new_count}"
    )


def replace_expected_count(
    source: str,
    old: str,
    new: str,
    *,
    expected: int,
    path: Path,
    label: str,
) -> str:
    old_count = source.count(old)
    new_count = source.count(new)
    remaining_old = source.replace(new, "").count(old)
    if old_count == expected and new_count == 0:
        return source.replace(old, new)
    if new_count == expected and remaining_old == 0:
        return source
    raise ValueError(
        f"{path.as_posix()}: expected {expected} old or new anchors for {label}; "
        f"found old={old_count}, new={new_count}"
    )


def ensure_removed(source: str, text: str, *, marker: str, path: Path, label: str) -> str:
    count = source.count(text)
    if count == 1:
        return source.replace(text, "", 1)
    if count == 0 and marker in source:
        return source
    raise ValueError(f"{path.as_posix()}: unexpected source for {label}; found={count}")


def _new_header(path: Path, statements: tuple[str, ...], *, python: bool) -> str:
    lines = [f"{CYPHER_TOKEN} schema=1 source_sha256={ZERO_SHA256}", *statements, END_CYPHER_TOKEN]
    if python:
        block = "\n".join(f"# {line}" for line in lines) + "\n\n"
    else:
        block = "/*\n" + "\n".join(lines) + "\n*/\n\n"
    return block


def ensure_cypher_statements(
    source: str,
    path: Path,
    statements: tuple[str, ...],
    *,
    create_header: bool = False,
    python: bool = False,
) -> str:
    start_pattern = re.compile(rf"(?m)^(?P<prefix>#\s*)?{re.escape(CYPHER_TOKEN)} schema=1[^\n]*$")
    starts = list(start_pattern.finditer(source))
    if len(starts) > 1:
        raise ValueError(f"{path.as_posix()}: expected at most one {CYPHER_TOKEN} block")
    if not starts:
        if not create_header:
            raise ValueError(f"{path.as_posix()}: expected an existing {CYPHER_TOKEN} block")
        header = _new_header(path, statements, python=python)
        if python and source.startswith("#!"):
            newline = source.find("\n")
            if newline < 0:
                return source + "\n" + header
            return source[: newline + 1] + header + source[newline + 1 :]
        return header + source

    start = starts[0]
    end_pattern = re.compile(rf"(?m)^(?P<prefix>#\s*)?{re.escape(END_CYPHER_TOKEN)}\s*$")
    end = end_pattern.search(source[start.end() :])
    if end is None:
        raise ValueError(f"{path.as_posix()}: {CYPHER_TOKEN} block has no {END_CYPHER_TOKEN}")
    end_start = start.end() + end.start()
    prefix = "# " if start.group("prefix") is not None else ""
    body = source[start.end() : end_start]
    existing = {line.removeprefix("# ").strip() for line in body.splitlines()}
    missing = [statement for statement in statements if statement not in existing]
    if not missing:
        return source
    additions = "".join(f"{prefix}{statement}\n" for statement in missing)
    return source[:end_start] + additions + source[end_start:]


def _portal_state() -> str:
    return (
        "  const [portalRoot, setPortalRoot] = useState<{ target: HTMLElement; inAppMain: boolean } | null>(null);\n"
        "  useEffect(() => {\n"
        "    const appMain = document.querySelector<HTMLElement>('[data-testid=\"app-main\"]');\n"
        "    setPortalRoot({ target: appMain ?? document.body, inAppMain: appMain !== null });\n"
        "  }, []);\n"
    )


def _portal_root_class(base: str) -> str:
    return f'${{portalRoot.inAppMain ? "absolute" : "fixed"}} inset-0 z-50 {base}'


def _apply_file(source: str, path: Path, operations: tuple[tuple[str, str, str], ...]) -> str:
    for old, new, label in operations:
        source = replace_once(source, old, new, path=path, label=label)
    return source


def rewrite_owned_sources(root: Path) -> dict[Path, bytes]:
    files: dict[Path, tuple[bytes, str, str]] = {}
    for relative in OWNED_SOURCE_PATHS:
        path = root / relative
        if not path.is_file():
            raise FileNotFoundError(f"required owned source is missing: {relative.as_posix()}")
        raw = path.read_bytes()
        bom = "\ufeff" if raw.startswith(b"\xef\xbb\xbf") else ""
        payload = raw[3:] if bom else raw
        crlf_count = payload.count(b"\r\n")
        lf_count = payload.count(b"\n")
        if crlf_count not in (0, lf_count):
            raise ValueError(f"{relative.as_posix()}: mixed line endings are not supported")
        newline = "\r\n" if crlf_count else "\n"
        source = payload.decode("utf-8").replace("\r\n", "\n")
        files[relative] = (raw, bom, newline)

    updates: dict[Path, str] = {}

    path = OWNED_SOURCE_PATHS[0]
    source = (root / path).read_bytes()
    source = source[3:] if source.startswith(b"\xef\xbb\xbf") else source
    content = source.decode("utf-8").replace("\r\n", "\n")
    content = _apply_file(content, path, (
        ('import { useEffect, useState } from "react";\n', 'import { useEffect, useState } from "react";\nimport { createPortal } from "react-dom";\n', "react-dom import"),
        ('  const [error, setError] = useState<string | null>(null);\n', '  const [error, setError] = useState<string | null>(null);\n' + _portal_state(), "central portal target"),
        ('  if (!open) return null;\n', '  if (!open || !portalRoot) return null;\n', "SSR-safe portal readiness"),
        ('  return (\n    <div\n      role="dialog"\n      aria-modal="true"\n      aria-label="Project · Lane · Worktree · Branch 管理与设置"\n      data-testid="project-hierarchy-manager-modal"\n      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"',
         '  return createPortal(\n    <div\n      role="dialog"\n      aria-modal="true"\n      aria-label="Project · Lane · Worktree · Branch 管理与设置"\n      data-testid="project-hierarchy-manager-modal"\n      className={`' + _portal_root_class("overflow-hidden bg-black/50 backdrop-blur-sm") + '`}', "central frame overlay"),
        ('className="divinity-3d-frame w-[min(94vw,1200px)] h-[min(88vh,860px)] flex flex-col bg-bg-card border-2 border-[var(--cel-ink)] rounded-xl shadow-soft overflow-hidden"',
         'className="divinity-3d-frame h-full min-h-0 w-full max-w-none flex flex-col bg-bg-card border-2 border-[var(--cel-ink)] rounded-xl shadow-soft overflow-hidden"', "responsive hierarchy dialog"),
        ('className="p-6 space-y-4 flex-1 overflow-y-auto"', 'className="min-h-0 p-6 space-y-4 flex-1 overflow-y-auto"', "contained hierarchy scrolling"),
        ('      </div>\n    </div>\n  );\n}', '      </div>\n    </div>,\n    portalRoot.target,\n  );\n}', "portal target"),
    ))
    content = ensure_cypher_statements(content, path, (
        'MERGE (self:File {path:"frontend/src/components/run/ProjectHierarchyManagerModal.tsx"})',
        'MERGE (props:Type {id:"frontend/src/components/run/ProjectHierarchyManagerModal.tsx::ProjectHierarchyManagerModalProps",kind:"interface"})',
        'MERGE (tab:Type {id:"frontend/src/components/run/ProjectHierarchyManagerModal.tsx::HierarchyTab",kind:"union"})',
        'MERGE (modal:Symbol {id:"frontend/src/components/run/ProjectHierarchyManagerModal.tsx::ProjectHierarchyManagerModal",kind:"component"})',
        'MERGE (reactDom:ExternalService {name:"react-dom"})',
        'MERGE (react:ExternalService {name:"react"})',
        'MERGE (lucide:ExternalService {name:"lucide-react"})',
        'MERGE (toast:ExternalService {name:"react-hot-toast"})',
        'MERGE (store:File {path:"frontend/src/lib/store.ts"})',
        'MERGE (navStore:File {path:"frontend/src/lib/nav/navStore.ts"})',
        'MERGE (runApi:File {path:"frontend/src/lib/run/runDirectoryApi.ts"})',
        'MERGE (ids:File {path:"frontend/src/types/ids.ts"})',
        'MERGE (self)-[:DEFINES]->(props)',
        'MERGE (self)-[:DEFINES]->(tab)',
        'MERGE (self)-[:DEFINES]->(modal)',
        'MERGE (modal)-[:USES_TYPE]->(props)',
        'MERGE (self)-[:IMPORTS]->(reactDom)',
        'MERGE (self)-[:IMPORTS]->(react)',
        'MERGE (self)-[:IMPORTS]->(lucide)',
        'MERGE (self)-[:IMPORTS]->(toast)',
        'MERGE (self)-[:IMPORTS]->(store)',
        'MERGE (self)-[:IMPORTS]->(navStore)',
        'MERGE (self)-[:IMPORTS]->(runApi)',
        'MERGE (self)-[:IMPORTS]->(ids)',
    ), create_header=True)
    updates[path] = content

    path = OWNED_SOURCE_PATHS[1]
    raw = (root / path).read_bytes()
    bom = "\ufeff" if raw.startswith(b"\xef\xbb\xbf") else ""
    payload = raw[3:] if bom else raw
    content = payload.decode("utf-8").replace("\r\n", "\n")
    content = _apply_file(content, path, (
        ('import { useMemo, useState } from "react";\n', 'import { useEffect, useMemo, useState } from "react";\nimport { createPortal } from "react-dom";\n', "React portal imports"),
        ('  const [showAdvanced, setShowAdvanced] = useState(false);\n', '  const [showAdvanced, setShowAdvanced] = useState(false);\n\n' + _portal_state(), "central portal target"),
        ('  if (!open) return null;\n', '  if (!open || !portalRoot) return null;\n', "SSR-safe portal readiness"),
        ('  return (\n    <div\n      className="fixed inset-0 z-50 grid place-items-center bg-black/50 backdrop-blur-sm"',
         '  return createPortal(\n    <div\n      className={`' + _portal_root_class("overflow-hidden bg-black/50 backdrop-blur-sm") + '`}', "central frame overlay"),
        ('className="card relative w-[min(720px,92vw)] max-h-[90vh] overflow-y-auto p-6 shadow-2xl"',
         'className="card h-full min-h-0 w-full max-w-none overflow-y-auto p-4 shadow-2xl sm:p-6"', "responsive create project dialog"),
        ('      </form>\n    </div>\n  );\n}', '      </form>\n    </div>,\n    portalRoot.target,\n  );\n}', "portal target"),
    ))
    content = ensure_cypher_statements(content, path, (
        'MERGE (reactDom:ExternalService {name:"react-dom"})',
        'MERGE (self)-[:IMPORTS]->(reactDom)',
    ))
    updates[path] = content

    path = OWNED_SOURCE_PATHS[2]
    raw = (root / path).read_bytes()
    payload = raw[3:] if raw.startswith(b"\xef\xbb\xbf") else raw
    content = payload.decode("utf-8").replace("\r\n", "\n")
    content = _apply_file(content, path, (
        ('  const [reveal, setReveal] = useState<Record<string, boolean>>({});\n', '  const [reveal, setReveal] = useState<Record<string, boolean>>({});\n\n' + _portal_state(), "central portal target"),
        ('  if (!open || typeof window === "undefined") return null;\n', '  if (!open || typeof window === "undefined" || !portalRoot) return null;\n', "SSR-safe portal readiness"),
        ('className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm"',
         'className={`' + _portal_root_class("overflow-hidden bg-black/70 backdrop-blur-sm") + '`}', "central frame overlay"),
        ('className="card flex flex-col shadow-2xl w-[min(720px,90vw)] max-h-[min(640px,90vh)]"',
         'className="card flex h-full min-h-0 w-full max-w-none flex-col overflow-hidden shadow-2xl"', "responsive agent settings dialog"),
        ('className="flex-1 overflow-y-auto p-4 space-y-4"', 'className="min-h-0 flex-1 overflow-y-auto p-4 space-y-4"', "contained agent settings scrolling"),
        ('    document.body,\n  );', '    portalRoot.target,\n  );', "portal target"),
    ))
    content = ensure_cypher_statements(content, path, (
        'MERGE (reactDom:ExternalService {name:"react-dom"})',
        'MERGE (self)-[:IMPORTS]->(reactDom)',
    ))
    updates[path] = content

    path = OWNED_SOURCE_PATHS[3]
    raw = (root / path).read_bytes()
    payload = raw[3:] if raw.startswith(b"\xef\xbb\xbf") else raw
    content = payload.decode("utf-8").replace("\r\n", "\n")
    content = _apply_file(content, path, (
        ('import type { ReactNode } from "react";\n', 'import type { ReactNode } from "react";\nimport { createPortal } from "react-dom";\n', "React portal import"),
        ('function ModalShell({ children, onClose }: { children: ReactNode; onClose: () => void }) {\n  return (\n    <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4">\n      <div\n        role="dialog"\n        aria-modal="true"\n        className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-xl border border-line bg-bg-card p-4 shadow-xl"\n      >\n        {children}\n      </div>\n    </div>\n  );\n}',
         'function ModalShell({ children, onClose }: { children: ReactNode; onClose: () => void }) {\n  const [portalRoot, setPortalRoot] = useState<{ target: HTMLElement; inAppMain: boolean } | null>(null);\n  useEffect(() => {\n    const appMain = document.querySelector<HTMLElement>(\'[data-testid="app-main"]\');\n    setPortalRoot({ target: appMain ?? document.body, inAppMain: appMain !== null });\n  }, []);\n  if (!portalRoot) return null;\n\n  return createPortal(\n    <div className={`' + _portal_root_class("overflow-hidden bg-black/40") + '`}>\n      <div\n        role="dialog"\n        aria-modal="true"\n        className="h-full min-h-0 w-full overflow-y-auto rounded-xl border border-line bg-bg-card p-4 shadow-xl"\n      >\n        {children}\n      </div>\n    </div>,\n    portalRoot.target,\n  );\n}', "central frame ModalShell"),
    ))
    content = ensure_cypher_statements(content, path, (
        'MERGE (reactDom:ExternalService {name:"react-dom"})',
        'MERGE (modalShell:Symbol {id:"frontend/src/components/settings/HooksSettingsPanel.tsx::ModalShell",kind:"function"})',
        'MERGE (self)-[:IMPORTS]->(reactDom)',
        'MERGE (self)-[:DEFINES]->(modalShell)',
        'MERGE (hookFormModal)-[:CALLS]->(modalShell)',
        'MERGE (hookConfigModal)-[:CALLS]->(modalShell)',
    ))
    updates[path] = content

    path = OWNED_SOURCE_PATHS[4]
    raw = (root / path).read_bytes()
    payload = raw[3:] if raw.startswith(b"\xef\xbb\xbf") else raw
    content = payload.decode("utf-8").replace("\r\n", "\n")
    content = _apply_file(content, path, (
        ('import { useEffect, useState } from "react";\n', 'import { useEffect, useState } from "react";\nimport { createPortal } from "react-dom";\n', "React portal import"),
        ('  const [errors, setErrors] = useState<DialogErrors>({});\n', '  const [errors, setErrors] = useState<DialogErrors>({});\n\n' + _portal_state(), "central portal target"),
        ('  return (\n    <div\n      data-testid="mcp-form-dialog"', '  if (!portalRoot) return null;\n\n  return createPortal(\n    <div\n      data-testid="mcp-form-dialog"', "portal render guard"),
        ('className="fixed inset-0 z-50 flex items-center justify-center p-3"', 'className={`' + _portal_root_class("overflow-hidden") + '`}', "central frame overlay"),
        ('className="popover-solid zoom-in-95 relative z-10 w-full max-w-md rounded-xl border-2 border-line p-4 shadow-soft"', 'className="popover-solid zoom-in-95 relative z-10 h-full min-h-0 w-full max-w-none overflow-y-auto rounded-xl border-2 border-line p-4 shadow-soft"', "responsive MCP dialog"),
        ('      </div>\n    </div>\n  );\n}\n\n// ── 面板', '      </div>\n    </div>,\n    portalRoot.target,\n  );\n}\n\n// ── 面板', "portal target"),
    ))
    content = ensure_cypher_statements(content, path, (
        'MERGE (reactDom:ExternalService {name:"react-dom"})',
        'MERGE (self)-[:IMPORTS]->(reactDom)',
    ))
    updates[path] = content

    path = OWNED_SOURCE_PATHS[5]
    raw = (root / path).read_bytes()
    payload = raw[3:] if raw.startswith(b"\xef\xbb\xbf") else raw
    content = payload.decode("utf-8").replace("\r\n", "\n")
    content = _apply_file(content, path, (
        ('import { useState, useMemo, useRef, useEffect, useCallback } from "react";\n', 'import { useState, useMemo, useRef, useEffect, useCallback } from "react";\nimport { createPortal } from "react-dom";\n', "React portal import"),
        ('  const [capacity, setCapacity] = useState(40);\n  if (!open) return null;\n  return (\n    <div className="fixed inset-0 z-50 flex items-center justify-center p-4"',
         '  const [capacity, setCapacity] = useState(40);\n' + _portal_state() + '  if (!open || !portalRoot) return null;\n  return createPortal(\n    <div className={`' + _portal_root_class("overflow-hidden") + '`}', "responsive create sprint dialog"),
        ('      </div>\n    </div>\n  );\n}\n\n// =====================================================================\n// 完成 Sprint Dialog', '      </div>\n    </div>,\n    portalRoot.target,\n  );\n}\n\n// =====================================================================\n// 完成 Sprint Dialog', "create sprint portal target"),
        ('  const [capacity, setCapacity] = useState(40);\n  if (!open || !sprint) return null;\n  return (\n    <div className="fixed inset-0 z-50 flex items-center justify-center p-4"',
         '  const [capacity, setCapacity] = useState(40);\n' + _portal_state() + '  if (!open || !sprint || !portalRoot) return null;\n  return createPortal(\n    <div className={`' + _portal_root_class("overflow-hidden") + '`}', "responsive complete sprint dialog"),
        ('      </div>\n    </div>\n  );\n}\n\n// =====================================================================\n// 主组件', '      </div>\n    </div>,\n    portalRoot.target,\n  );\n}\n\n// =====================================================================\n// 主组件', "complete sprint portal target"),
    ))
    content = replace_expected_count(
        content,
        'className="anime-panel anime-chamfer max-w-md w-full p-6"',
        'className="anime-panel anime-chamfer h-full min-h-0 w-full max-w-none overflow-y-auto p-6"',
        expected=2,
        path=path,
        label="responsive sprint panels",
    )
    content = ensure_cypher_statements(content, path, (
        'MERGE (reactDom:ExternalService {name:"react-dom"})',
        'MERGE (sprintBoard:Symbol {id:"frontend/src/components/sprint/SprintBoardView.tsx::SprintBoardView",kind:"component"})',
        'MERGE (createSprint:Symbol {id:"frontend/src/components/sprint/SprintBoardView.tsx::CreateSprintDialog",kind:"component"})',
        'MERGE (completeSprint:Symbol {id:"frontend/src/components/sprint/SprintBoardView.tsx::CompleteSprintDialog",kind:"component"})',
        'MERGE (self)-[:IMPORTS]->(reactDom)',
        'MERGE (self)-[:DEFINES]->(sprintBoard)',
        'MERGE (self)-[:DEFINES]->(createSprint)',
        'MERGE (self)-[:DEFINES]->(completeSprint)',
        'MERGE (sprintBoard)-[:CALLS]->(createSprint)',
        'MERGE (sprintBoard)-[:CALLS]->(completeSprint)',
    ))
    updates[path] = content

    path = OWNED_SOURCE_PATHS[6]
    raw = (root / path).read_bytes()
    payload = raw[3:] if raw.startswith(b"\xef\xbb\xbf") else raw
    content = payload.decode("utf-8").replace("\r\n", "\n")
    content = _apply_file(content, path, (
        ('import * as React from "react";\n', 'import * as React from "react";\nimport { createPortal } from "react-dom";\n', "React portal import"),
        ('  const [pickedId, setPickedId] = useState<string>("");\n', '  const [pickedId, setPickedId] = useState<string>("");\n' + _portal_state(), "central portal target"),
        ('  return (\n    <div\n      role="dialog"\n      aria-modal="true"\n      aria-label="Start-from Picker"', '  if (!portalRoot) return null;\n\n  return createPortal(\n    <div\n      role="dialog"\n      aria-modal="true"\n      aria-label="Start-from Picker"', "SSR-safe portal rendering"),
        ('className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"', 'className={`' + _portal_root_class("overflow-hidden bg-black/50") + '`}', "central frame overlay"),
        ('className="w-[28rem] max-w-[92vw] rounded-lg bg-white p-5 shadow-lg dark:bg-slate-900"', 'className="flex h-full min-h-0 w-full flex-col overflow-y-auto rounded-lg bg-white p-4 shadow-lg sm:p-6 dark:bg-slate-900"', "responsive picker panel"),
        ('className="mb-3 max-h-56 overflow-y-auto rounded border border-slate-200 dark:border-slate-700"', 'className="mb-3 min-h-0 flex-1 overflow-y-auto rounded border border-slate-200 dark:border-slate-700"', "contained picker list scrolling"),
        ('      </div>\n    </div>\n  );\n}', '      </div>\n    </div>,\n    portalRoot.target,\n  );\n}', "portal target"),
    ))
    content = ensure_cypher_statements(content, path, (
        'MERGE (self:File {path:"frontend/src/components/worktree-shared/StartFromPicker.tsx"})',
        'MERGE (props:Type {id:"frontend/src/components/worktree-shared/StartFromPicker.tsx::StartFromPickerProps",kind:"interface"})',
        'MERGE (picker:Symbol {id:"frontend/src/components/worktree-shared/StartFromPicker.tsx::StartFromPicker",kind:"component"})',
        'MERGE (reactDom:ExternalService {name:"react-dom"})',
        'MERGE (react:ExternalService {name:"react"})',
        'MERGE (pickerTypes:File {path:"frontend/src/components/worktree-shared/startFromPickerTypes.ts"})',
        'MERGE (self)-[:DEFINES]->(props)',
        'MERGE (self)-[:DEFINES]->(picker)',
        'MERGE (picker)-[:USES_TYPE]->(props)',
        'MERGE (self)-[:IMPORTS]->(reactDom)',
        'MERGE (self)-[:IMPORTS]->(react)',
        'MERGE (self)-[:IMPORTS]->(pickerTypes)',
    ), create_header=True)
    updates[path] = content

    path = OWNED_SOURCE_PATHS[7]
    raw = (root / path).read_bytes()
    payload = raw[3:] if raw.startswith(b"\xef\xbb\xbf") else raw
    content = payload.decode("utf-8").replace("\r\n", "\n")
    content = ensure_removed(content, "  ChevronDown,\n", marker='} from "lucide-react";', path=path, label="unused ChevronDown import")
    updates[path] = content

    results: dict[Path, bytes] = {}
    for relative, content in updates.items():
        original, bom, newline = files[relative]
        rendered = content.replace("\n", newline).encode("utf-8")
        results[relative] = (b"\xef\xbb\xbf" if bom else b"") + rendered
    return results


def _append_audit(path: Path, *, root: Path, action: str, files: list[str], error: str | None = None) -> None:
    event = {
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "phase": "UI-REVIEW-AUTOMATION-REMEDIATION-20261205",
        "action": action,
        "input": root.as_posix(),
        "output": files,
        "error": error,
    }
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a", encoding="utf-8", newline="\n") as handle:
        handle.write(json.dumps(event, ensure_ascii=True, sort_keys=True) + "\n")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parents[2])
    parser.add_argument("--write", action="store_true", help="write validated transformations")
    parser.add_argument("--audit-log", type=Path, required=True, help="append JSONL audit events outside the target root")
    args = parser.parse_args()

    root = args.root.resolve()
    audit_log = args.audit_log.resolve()
    script_path = Path(__file__).resolve()
    expected_script = (root / SCRIPT_RELATIVE).resolve()
    if script_path != expected_script:
        parser.error(f"--root must contain the invoked script at {SCRIPT_RELATIVE.as_posix()}")
    try:
        audit_log.relative_to(root)
    except ValueError:
        pass
    else:
        parser.error("--audit-log must be outside --root; only manifest-owned sources may be written")

    try:
        transformed = rewrite_owned_sources(root)
        changed = [relative for relative, content in transformed.items() if (root / relative).read_bytes() != content]
        if args.write:
            for relative in changed:
                (root / relative).write_bytes(transformed[relative])
            action = "write"
        else:
            action = "dry-run"
        changed_names = [relative.as_posix() for relative in changed]
        _append_audit(audit_log, root=root, action=action, files=changed_names)
        print(f"{action}: {len(changed)} of {len(OWNED_SOURCE_PATHS)} owned component files")
        for relative in changed_names:
            print(f"  {relative}")
        return 0
    except Exception as exc:  # fail closed with an auditable error record
        _append_audit(audit_log, root=root, action="error", files=[], error=f"{type(exc).__name__}: {exc}")
        print(f"ui_modal_layout: {type(exc).__name__}: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
