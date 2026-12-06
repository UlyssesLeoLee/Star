#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# @cypher schema=1 source_sha256=6f175c5f308fdd7ee21abe60242452acf651e273477f38497fbecd4a4370e4f1
# MERGE (self:File {path:"scripts/automation/ui_refactor_dialogs_main_area.py"})
# MERGE (replace_once:Function {id:"scripts/automation/ui_refactor_dialogs_main_area.py::replace_once_or_done",language:"python",visibility:"private"})
# MERGE (transform_column:Function {id:"scripts/automation/ui_refactor_dialogs_main_area.py::transform_column",language:"python",visibility:"private"})
# MERGE (transform_cards:Function {id:"scripts/automation/ui_refactor_dialogs_main_area.py::transform_cards",language:"python",visibility:"private"})
# MERGE (main:Function {id:"scripts/automation/ui_refactor_dialogs_main_area.py::main",language:"python",visibility:"private"})
# MERGE (self)-[:DEFINES]->(replace_once)
# MERGE (self)-[:DEFINES]->(transform_column)
# MERGE (self)-[:DEFINES]->(transform_cards)
# MERGE (self)-[:DEFINES]->(main)
# MERGE (transform_column)-[:CALLS]->(replace_once)
# MERGE (transform_cards)-[:CALLS]->(replace_once)
# MERGE (main)-[:CALLS]->(transform_column)
# MERGE (main)-[:CALLS]->(transform_cards)
# @endcypher
"""Move the two Refactor dialogs into the workspace main area, idempotently."""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
COLUMN_PATH = ROOT / "frontend/src/components/refactor/AddRefactorColumnDialog.tsx"
CARDS_PATH = ROOT / "frontend/src/components/refactor/AddRefactorCardsDialog.tsx"

COLUMN_HEADER = """/*\n@""" + """cypher schema=1 source_sha256=0000000000000000000000000000000000000000000000000000000000000000
MERGE (self:File {path:"frontend/src/components/refactor/AddRefactorColumnDialog.tsx"})
MERGE (component:Symbol {id:"frontend/src/components/refactor/AddRefactorColumnDialog.tsx::AddRefactorColumnDialog",kind:"component"})
MERGE (createPortal:ExternalService {name:"react-dom/createPortal"})
MERGE (appMain:Symbol {id:"frontend/src/components/AppShell.tsx::app-main",kind:"element"})
MERGE (self)-[:DEFINES]->(component)
MERGE (component)-[:CALLS]->(createPortal)
MERGE (component)-[:READS]->(appMain)
@endcypher
*/
"""

CARDS_HEADER = """/*\n@""" + """cypher schema=1 source_sha256=0000000000000000000000000000000000000000000000000000000000000000
MERGE (self:File {path:"frontend/src/components/refactor/AddRefactorCardsDialog.tsx"})
MERGE (component:Symbol {id:"frontend/src/components/refactor/AddRefactorCardsDialog.tsx::AddRefactorCardsDialog",kind:"component"})
MERGE (createPortal:ExternalService {name:"react-dom/createPortal"})
MERGE (appMain:Symbol {id:"frontend/src/components/AppShell.tsx::app-main",kind:"element"})
MERGE (self)-[:DEFINES]->(component)
MERGE (component)-[:CALLS]->(createPortal)
MERGE (component)-[:READS]->(appMain)
@endcypher
*/
"""


def replace_once_or_done(source: str, old: str, new: str, marker: str, label: str) -> str:
    if marker in source:
        return source
    if old in source:
        return source.replace(old, new, 1)
    raise ValueError(f"source drift while applying {label}")


def ensure_header(source: str, header: str, marker: str, label: str) -> str:
    if marker in source:
        return source
    if "@cypher schema=1" in source:
        raise ValueError(f"unrelated Cypher header in {label}; refusing to replace it")
    return header + source


def portal_state() -> str:
    return """  const [portalRoot, setPortalRoot] = useState<{ target: HTMLElement; inAppMain: boolean } | null>(null);
  useEffect(() => {
    const appMain = document.querySelector<HTMLElement>('[data-testid="app-main"]');
    setPortalRoot({ target: appMain ?? document.body, inAppMain: appMain !== null });
  }, []);
"""


def transform_column(source: str) -> str:
    source = ensure_header(
        source,
        COLUMN_HEADER,
        "AddRefactorColumnDialog.tsx::AddRefactorColumnDialog",
        "AddRefactorColumnDialog",
    )
    source = replace_once_or_done(
        source,
        'import { useEffect, useRef, useState } from "react";',
        'import { useEffect, useRef, useState } from "react";\nimport { createPortal } from "react-dom";',
        'import { createPortal } from "react-dom";',
        "column React DOM import",
    )
    source = replace_once_or_done(
        source,
        "  const ref = useRef<HTMLDivElement>(null);\n",
        "  const ref = useRef<HTMLDivElement>(null);\n" + portal_state(),
        "const [portalRoot, setPortalRoot]",
        "column portal host",
    )
    old_shell = """  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm"
      data-testid="add-refactor-column-dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-col-title"
    >
      <div
        ref={ref}
        className="card w-[min(440px,90vw)] border-accent/40 shadow-[0_8px_40px_rgba(0,0,0,0.5)]"
      >
"""
    new_shell = """  if (!open || !portalRoot) return null;
  return createPortal(
    <div
      className={clsx(
        "z-50 flex min-h-0 min-w-0 bg-black/60 backdrop-blur-sm p-3 sm:p-4",
        portalRoot.inAppMain ? "absolute inset-0" : "fixed inset-0",
      )}
      data-testid="add-refactor-column-dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-col-title"
    >
      <div
        ref={ref}
        data-testid="add-refactor-column-panel"
        className={clsx(
          "card min-h-0 overflow-y-auto border-accent/40 shadow-[0_8px_40px_rgba(0,0,0,0.5)]",
          portalRoot.inAppMain
            ? "h-full w-full max-w-none"
            : "h-[min(88vh,860px)] w-[min(94vw,1200px)] max-w-full",
        )}
      >
"""
    source = replace_once_or_done(source, old_shell, new_shell, 'data-testid="add-refactor-column-panel"', "column modal host")
    source = replace_once_or_done(
        source,
        'portalRoot.inAppMain ? "absolute inset-0" : "fixed inset-0",',
        'portalRoot.inAppMain ? "absolute inset-0" : "fixed inset-0 items-center justify-center",',
        'fixed inset-0 items-center justify-center',
        "fallback modal centering",
    )
    source = replace_once_or_done(
        source,
        "      </div>\n    </div>\n  );\n}\n",
        "      </div>\n    </div>,\n    portalRoot.target,\n  );\n}\n",
        "portalRoot.target,",
        "column portal mount",
    )
    return source


def transform_cards(source: str) -> str:
    source = ensure_header(
        source,
        CARDS_HEADER,
        "AddRefactorCardsDialog.tsx::AddRefactorCardsDialog",
        "AddRefactorCardsDialog",
    )
    source = replace_once_or_done(
        source,
        'import { useEffect, useRef, useState, useMemo } from "react";',
        'import { useEffect, useRef, useState, useMemo } from "react";\nimport { createPortal } from "react-dom";',
        'import { createPortal } from "react-dom";',
        "cards React DOM import",
    )
    source = replace_once_or_done(
        source,
        "  const ref = useRef<HTMLDivElement>(null);\n",
        "  const ref = useRef<HTMLDivElement>(null);\n" + portal_state(),
        "const [portalRoot, setPortalRoot]",
        "cards portal host",
    )
    old_shell = """  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm"
      data-testid="refactor-add-dialog"
    >
      <div
        ref={ref}
        className="card w-[min(640px,90vw)] max-h-[80vh] flex flex-col border-accent/40 shadow-[0_8px_40px_rgba(0,0,0,0.5)]"
      >
"""
    new_shell = """  if (!open || !portalRoot) return null;

  return createPortal(
    <div
      className={clsx(
        "z-50 flex min-h-0 min-w-0 bg-black/60 backdrop-blur-sm p-3 sm:p-4",
        portalRoot.inAppMain ? "absolute inset-0" : "fixed inset-0",
      )}
      data-testid="refactor-add-dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby="refactor-add-dialog-title"
    >
      <div
        ref={ref}
        data-testid="refactor-add-panel"
        className={clsx(
          "card flex min-h-0 flex-col overflow-hidden border-accent/40 shadow-[0_8px_40px_rgba(0,0,0,0.5)]",
          portalRoot.inAppMain
            ? "h-full w-full max-w-none"
            : "h-[min(88vh,860px)] w-[min(94vw,1200px)] max-w-full",
        )}
      >
"""
    source = replace_once_or_done(source, old_shell, new_shell, 'data-testid="refactor-add-panel"', "cards modal host")
    source = replace_once_or_done(
        source,
        'portalRoot.inAppMain ? "absolute inset-0" : "fixed inset-0",',
        'portalRoot.inAppMain ? "absolute inset-0" : "fixed inset-0 items-center justify-center",',
        'fixed inset-0 items-center justify-center',
        "fallback modal centering",
    )
    source = replace_once_or_done(
        source,
        '<div className="text-sm font-bold">{t.refactor.addCardsTitle}</div>',
        '<div id="refactor-add-dialog-title" className="text-sm font-bold">{t.refactor.addCardsTitle}</div>',
        'id="refactor-add-dialog-title"',
        "cards accessible title",
    )
    source = replace_once_or_done(
        source,
        '<div className="flex-1 overflow-y-auto space-y-1.5 pr-1 min-h-[200px] max-h-[50vh]">',
        '<div data-testid="refactor-add-list" className="min-h-0 flex-1 overflow-y-auto space-y-1.5 pr-1">',
        'data-testid="refactor-add-list"',
        "cards list sizing",
    )
    source = replace_once_or_done(
        source,
        "      </div>\n    </div>\n  );\n}\n",
        "      </div>\n    </div>,\n    portalRoot.target,\n  );\n}\n",
        "portalRoot.target,",
        "cards portal mount",
    )
    return source


def transform(path: Path, source: str) -> str:
    if path == COLUMN_PATH:
        return transform_column(source)
    if path == CARDS_PATH:
        return transform_cards(source)
    raise ValueError(f"unsupported target: {path}")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--apply", action="store_true", help="apply the guarded workspace modal change")
    mode.add_argument("--check", action="store_true", help="check that both dialogs are already adapted")
    args = parser.parse_args()

    try:
        candidates = [(path, path.read_text(encoding="utf-8")) for path in (COLUMN_PATH, CARDS_PATH)]
        transformed = [(path, source, transform(path, source)) for path, source in candidates]
    except (OSError, ValueError) as exc:
        print(str(exc), file=sys.stderr)
        return 2

    if args.check:
        stale = [str(path.relative_to(ROOT)) for path, source, updated in transformed if source != updated]
        if stale:
            print("Refactor dialog workspace adaptation is missing: " + ", ".join(stale), file=sys.stderr)
            return 1
        print("Refactor dialogs are adapted to the AppShell main area.")
        return 0

    changed = False
    for path, source, updated in transformed:
        if source == updated:
            continue
        path.write_text(updated, encoding="utf-8")
        print(f"Updated {path.relative_to(ROOT)}")
        changed = True
    if not changed:
        print("Refactor dialog workspace adaptation already applied.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
